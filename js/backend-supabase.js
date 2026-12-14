// The online backend: the same Supabase project as Uma TCG.
// Reuses its logins, friends list, admins, card-art bucket and
// app_settings; this game's own data lives in g2_ tables.
window.SupabaseBackend = class SupabaseBackend {
  constructor(url, key) {
    this.mode = 'online';
    this.sb = window.supabase.createClient(url, key);
    this.me = null;
    this.needsSchema = false;
    this.hasAutoColumn = true; // false until supabase/g2-02-automation.sql is run
    this.hasSignatureColumn = true; // false until g2-schema.sql adds signature_of
  }

  check({ data, error }) {
    if (error) {
      const msg = error.message || '';
      if (/g2_notes/.test(msg) && /does not exist|schema cache|could not find/i.test(msg)) {
        throw new Error('The Requests page needs a database update: in Supabase, open SQL Editor and run supabase/g2-04-requests.sql, then try again.');
      }
      if (/g2_[a-z_]+/.test(msg) && /does not exist|schema cache|could not find/i.test(msg)) {
        this.needsSchema = true;
        throw new Error(`This game's tables aren't in your database yet: in Supabase, open SQL Editor and run ${CONFIG.SCHEMA_FILE}, then reload.`);
      }
      if (/'auto' column|g2_cards\.auto|column "auto"/.test(msg)) {
        this.hasAutoColumn = false;
        throw new Error('Your database needs the latest update to save automation: in Supabase, open SQL Editor and run supabase/g2-02-automation.sql, then try again.');
      }
      if (/g2_rooms|g2_matches|g2_act|g2_join_room|g2_start_room|g2_match_private/.test(msg) && /does not exist|schema cache|could not find/i.test(msg)) {
        throw new Error('Your database needs the latest update to play matches: in Supabase, open SQL Editor and run supabase/g2-03-matches.sql, then try again.');
      }
      if (/version_conflict/.test(msg)) { const e = new Error('Someone else moved first.'); e.conflict = true; throw e; }
      if (/row-level security|violates row-level/i.test(msg)) throw new Error('Only admins can do that.');
      if (/signature_of/.test(msg)) { this.hasSignatureColumn = false; throw new Error('Your database needs the latest update for signature Novas: in Supabase, open SQL Editor and run supabase/g2-schema.sql again (it is safe to rerun), then try again.'); }
      if (/g2_cards_card_type_check/.test(msg)) throw new Error('Your database needs the latest update for Upgrades and Downgrades: in Supabase, open SQL Editor and run supabase/g2-schema.sql again, then try again.');
      if (/g2_cards_colours_check/.test(msg)) throw new Error('That colour choice isn\'t allowed for this card.');
      if (/duplicate key|unique/i.test(msg)) throw new Error('That already exists.');
      throw new Error(msg);
    }
    return data;
  }

  async init() {
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return null;
    return this.loadMe(data.session.user);
  }

  async loadMe(user) {
    const allowed = this.check(await this.sb.rpc('is_allowed'));
    let name = (user.user_metadata && user.user_metadata.display_name) || (user.email ? user.email.split('@')[0] : 'Guest');
    let admin = false;
    if (allowed) {
      const prof = this.check(await this.sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
      if (prof) name = prof.display_name;
      else this.check(await this.sb.from('profiles').insert({ id: user.id, display_name: name.slice(0, 32) }));
      try { admin = !!this.check(await this.sb.rpc('is_admin')); } catch (e) { /* admins not set up */ }
      const probe = await this.sb.from('g2_cards').select('id').limit(1);
      this.needsSchema = !!probe.error;
      if (!this.needsSchema) this.hasAutoColumn = !(await this.sb.from('g2_cards').select('auto').limit(1)).error;
      if (!this.needsSchema) this.hasSignatureColumn = !(await this.sb.from('g2_cards').select('signature_of').limit(1)).error;
    }
    this.me = { id: user.id, email: user.email || null, name, allowed, admin, guest: !!user.is_anonymous };
    return this.me;
  }

  async signIn(email, password) {
    const data = this.check(await this.sb.auth.signInWithPassword({ email, password }));
    return this.loadMe(data.user);
  }

  async signUp(email, password, displayName) {
    const data = this.check(await this.sb.auth.signUp({ email, password, options: { data: { display_name: displayName },
      emailRedirectTo: location.origin + location.pathname } }));
    if (!data.session) return { needsConfirm: true };
    return this.loadMe(data.user);
  }

  async signOut() { await this.sb.auth.signOut(); this.me = null; }

  // ----- cards -----
  async listCards() {
    return this.check(await this.sb.from('g2_cards').select('*').order('created_at', { ascending: true }));
  }

  cardRow(card) {
    const c = Cards.normalize(card);
    const row = {
      name: c.name, card_type: c.card_type, colours: c.colours, cost: c.cost, strength: c.strength,
      subtitle: c.subtitle, artifact_kind: c.artifact_kind, text: c.text, keywords: c.keywords,
      image_url: c.image_url || null, full_art: c.full_art, alt_image_url: c.alt_image_url || null,
      rarity: c.rarity, code: (c.code || '').trim() || null, updated_at: new Date().toISOString(),
    };
    if (c.starter_key) row.starter_key = c.starter_key;
    // Only sent when used (or the database has it), so older databases keep working.
    if (c.auto.length || this.hasAutoColumn) row.auto = c.auto;
    // Signature Novas (needs the signature_of column from g2-schema.sql).
    if (c.signature_of) row.signature_of = c.signature_of;
    else if (c.card_type === 'nova' && this.hasSignatureColumn) row.signature_of = null;
    return row;
  }

  async saveCard(card, imageFile, altFile) {
    const row = this.cardRow(card);
    if (imageFile) row.image_url = await this.uploadImage(imageFile);
    if (altFile) row.alt_image_url = await this.uploadImage(altFile);
    if (card.id) return this.check(await this.sb.from('g2_cards').update(row).eq('id', card.id).select().single());
    return this.check(await this.sb.from('g2_cards').insert(row).select().single());
  }

  async deleteCard(id) { this.check(await this.sb.from('g2_cards').delete().eq('id', id)); }

  // Adds the starter cards that aren't in the library yet, and gives
  // starter cards already there their automation if they have none.
  async loadStarter(cards) {
    const auto = this.hasAutoColumn;
    const have = this.check(await this.sb.from('g2_cards').select(auto ? 'id, starter_key, strength, text, auto' : 'id, starter_key, strength, text').not('starter_key', 'is', null));
    const keys = new Set(have.map(r => r.starter_key));
    const rows = cards.filter(c => !keys.has(c.starter_key)).map(c => { const r = this.cardRow(c); if (!auto) delete r.auto; if (!this.hasSignatureColumn) delete r.signature_of; return r; });
    if (rows.length) this.check(await this.sb.from('g2_cards').insert(rows));
    let automated = 0, updated = 0;
    // Bring older printings up to date (only fields nobody has changed by hand).
    for (const r of have) {
      const patch = Starter.updatesFor(r);
      if (!patch) continue;
      if (!auto) delete patch.auto;
      if (!Object.keys(patch).length) continue;
      this.check(await this.sb.from('g2_cards').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', r.id));
      if (patch.auto) r.auto = patch.auto;
      updated++;
    }
    if (auto) {
      for (const r of have) {
        const src = cards.find(c => c.starter_key === r.starter_key);
        if (src && src.auto && src.auto.length && !(r.auto && r.auto.length)) {
          this.check(await this.sb.from('g2_cards').update({ auto: Auto.cleanList(src.auto) }).eq('id', r.id));
          automated++;
        }
      }
    }
    return { added: rows.length, skipped: cards.length - rows.length, automated, updated, needsAutoSql: !auto };
  }

  async uploadImage(file) {
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${this.me.id}/${U.uid()}.${ext}`;
    this.check(await this.sb.storage.from('card-art').upload(path, file, { contentType: file.type }));
    return this.sb.storage.from('card-art').getPublicUrl(path).data.publicUrl;
  }

  // Sound files go in Uma TCG's "sounds" bucket.
  async uploadSound(file) {
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `g2/${U.uid()}.${ext}`;
    this.check(await this.sb.storage.from('sounds').upload(path, file, { contentType: file.type || 'audio/mpeg' }));
    return this.sb.storage.from('sounds').getPublicUrl(path).data.publicUrl;
  }

  // ----- decks -----
  // Everyone's decks (friends can see them), newest first, with owner names.
  async listDecks() {
    const [decks, profs] = await Promise.all([
      this.sb.from('g2_decks').select('*').order('updated_at', { ascending: false }),
      this.sb.from('profiles').select('id, display_name'),
    ]);
    const names = Object.fromEntries((this.check(profs) || []).map(p => [p.id, p.display_name]));
    return this.check(decks).map(d => ({ ...d, owner_name: names[d.owner] || 'A friend' }));
  }
  async saveDeck(deck) {
    const row = { name: String(deck.name || '').trim().slice(0, 40) || 'Untitled deck', pilot_id: deck.pilot_id || null,
      cards: deck.cards || {}, novas: deck.novas || [], updated_at: new Date().toISOString() };
    const saved = deck.id
      ? this.check(await this.sb.from('g2_decks').update(row).eq('id', deck.id).select().single())
      : this.check(await this.sb.from('g2_decks').insert(row).select().single());
    return { ...saved, owner_name: this.me.name };
  }
  async deleteDeck(id) { this.check(await this.sb.from('g2_decks').delete().eq('id', id)); }

  // ----- rooms -----
  async listRooms() {
    const since = new Date(Date.now() - 2 * 86400000).toISOString();
    return this.check(await this.sb.from('g2_rooms').select('*').eq('status', 'open').gt('created_at', since).order('created_at', { ascending: false }));
  }
  async createRoom(size, deckId) {
    const seat = { user: this.me.id, name: this.me.name, deck: deckId };
    return this.check(await this.sb.from('g2_rooms').insert({ size, seats: [seat] }).select().single());
  }
  async joinRoom(id, deckId) { this.check(await this.sb.rpc('g2_join_room', { p_room: id, p_deck: deckId })); }
  async leaveRoom(id) { this.check(await this.sb.rpc('g2_leave_room', { p_room: id })); }
  async startRoom(id, config) { return this.check(await this.sb.rpc('g2_start_room', { p_room: id, p_config: config })); }
  watchRooms(cb) {
    const ch = this.sb.channel('g2-rooms-' + U.uid())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'g2_rooms' }, () => cb())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'g2_matches' }, () => cb())
      .subscribe();
    return () => this.sb.removeChannel(ch);
  }

  // ----- matches -----
  async listMatches() {
    return this.check(await this.sb.from('g2_matches').select('id, status, players, updated_at, pstate:state->players, turn:state->>turn, round:state->round, winner:state->>winner')
      .order('updated_at', { ascending: false }).limit(20));
  }
  async loadMatch(id) {
    const [m, p] = await Promise.all([
      this.sb.from('g2_matches').select('id, version, state, defs').eq('id', id).single(),
      this.sb.from('g2_match_private').select('state').eq('match_id', id).eq('player', this.me.id).maybeSingle(),
    ]);
    const mm = this.check(m), pp = this.check(p);
    if (!pp) throw new Error('You are not a player in this match.');
    return { id: mm.id, version: mm.version, pub: mm.state, priv: pp.state, defs: mm.defs, me: this.me.id };
  }
  async act(id, version, pub, priv, ops) {
    return this.check(await this.sb.rpc('g2_act', { p_match: id, p_version: version, p_public: pub, p_private: priv, p_ops: ops || [] }));
  }
  watchMatch(id, cb) {
    const ch = this.sb.channel('g2-match-' + id + '-' + U.uid())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'g2_matches', filter: 'id=eq.' + id }, () => cb())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'g2_match_private', filter: 'match_id=eq.' + id }, () => cb())
      .subscribe();
    // Safety net if a live update is missed.
    const poll = setInterval(cb, 15000);
    return () => { clearInterval(poll); this.sb.removeChannel(ch); };
  }

  // ----- Editors (g2_config) -----
  async getConfig() {
    const rows = this.check(await this.sb.from('g2_config').select('key, value'));
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
  }
  async saveConfig(key, value) {
    this.check(await this.sb.from('g2_config').upsert({ key, value, updated_at: new Date().toISOString() }));
  }
  async resetConfig(key) { this.check(await this.sb.from('g2_config').delete().eq('key', key)); }

  // ----- shared notes (the Requests page) -----
  // { body, version, updated_name, updated_at }, or an empty note (version 0).
  async getNote(id) {
    const row = this.check(await this.sb.from('g2_notes').select('id, body, version, updated_name, updated_at').eq('id', id).maybeSingle());
    return row || { id, body: '', version: 0, updated_name: null, updated_at: null };
  }
  // Saves only if nobody saved since `version`; otherwise { conflict, note }.
  async saveNote(id, body, version) {
    const name = this.me.name;
    if (!version) {
      const { data, error } = await this.sb.from('g2_notes').insert({ id, body, updated_name: name }).select('id, body, version, updated_name, updated_at').single();
      if (error && /duplicate key|unique/i.test(error.message || '')) return { conflict: true, note: await this.getNote(id) };
      return { note: this.check({ data, error }) };
    }
    const rows = this.check(await this.sb.from('g2_notes').update({ body, updated_name: name }).eq('id', id).eq('version', version).select('id, body, version, updated_name, updated_at'));
    if (!rows.length) return { conflict: true, note: await this.getNote(id) };
    return { note: rows[0] };
  }

  // ----- site settings shared with Uma TCG (keys start with g2_) -----
  async getSetting(key) {
    const { data, error } = await this.sb.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (error) return null;
    return data ? data.value : null;
  }
  async saveSetting(key, value) {
    if (value == null) { this.check(await this.sb.from('app_settings').delete().eq('key', key)); return; }
    this.check(await this.sb.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() }));
  }
};
