// The offline demo: same interface as the Supabase backend, but
// everything lives in this browser tab. Reloading starts over.
window.DemoBackend = class DemoBackend {
  constructor() {
    this.mode = 'demo';
    this.me = null;
    this.needsSchema = false;
    this.cards = [];
    this.config = {};
    this.settings = {};
    this.decks = [];
    this.rooms = [];
    this.matches = {};
    this.watchers = new Set();
    this.friends = [{ id: 'demo-mika', name: 'Mika' }, { id: 'demo-jay', name: 'Jay' }, { id: 'demo-rin', name: 'Rin' }];
  }
  notify() { for (const f of [...this.watchers]) setTimeout(f, 0); }

  async init() { return null; }

  async signIn(_e, _p, name) {
    this.me = { id: 'demo-me', email: null, name: name || 'Player 1', allowed: true, admin: true, guest: false };
    // The demo starts with the starter cards already in the library.
    if (!this.cards.length) await this.loadStarter(Starter.CARDS);
    if (!this.decks.length) this.seedDecks();
    return this.me;
  }
  async signOut() { this.me = null; }

  async listCards() { return U.clone(this.cards); }

  async saveCard(card, imageFile, altFile) {
    const c = Cards.normalize(card);
    if (imageFile) c.image_url = URL.createObjectURL(imageFile);
    if (altFile) c.alt_image_url = URL.createObjectURL(altFile);
    c.updated_at = new Date().toISOString();
    if (c.id) {
      const i = this.cards.findIndex(x => x.id === c.id);
      if (i >= 0) this.cards[i] = { ...this.cards[i], ...c };
      return U.clone(this.cards[i]);
    }
    c.id = U.uid();
    c.created_at = c.updated_at;
    this.cards.push(c);
    return U.clone(c);
  }

  async deleteCard(id) { this.cards = this.cards.filter(c => c.id !== id); }

  // Shared notes (the Requests page), kept in memory like everything here.
  async getNote(id) {
    this.notes = this.notes || {};
    return U.clone(this.notes[id] || { id, body: '', version: 0, updated_name: null, updated_at: null });
  }
  async saveNote(id, body, version) {
    this.notes = this.notes || {};
    const now = this.notes[id];
    if ((now ? now.version : 0) !== version) return { conflict: true, note: U.clone(now) };
    this.notes[id] = { id, body: String(body).slice(0, 50000), version: version + 1, updated_name: this.me.name, updated_at: new Date().toISOString() };
    return { note: U.clone(this.notes[id]) };
  }

  async loadStarter(cards) {
    const keys = new Set(this.cards.map(c => c.starter_key).filter(Boolean));
    let added = 0, automated = 0, updated = 0;
    for (const have of this.cards) {
      const patch = have.starter_key ? Starter.updatesFor(have) : null;
      if (patch) { Object.assign(have, patch); updated++; }
      const src = cards.find(c => c.starter_key && c.starter_key === have.starter_key);
      if (src && Auto.has(src) && !Auto.has(have)) { have.auto = Auto.cleanList(src.auto); automated++; }
    }
    for (const c of cards) {
      if (keys.has(c.starter_key)) continue;
      const n = Cards.normalize(c);
      n.id = U.uid();
      n.created_at = new Date(Date.now() + added).toISOString();
      this.cards.push(n);
      added++;
    }
    return { added, skipped: cards.length - added, automated, updated };
  }

  // Ready-made decks: one for you and two from pretend friends.
  seedDecks() {
    const config = Data.resolve(this.config);
    const pilot = key => this.cards.find(c => c.starter_key === key);
    const make = (key, owner, owner_name, name) => {
      const p = pilot(key); if (!p) return;
      const d = Decks.autofill({ name, pilot_id: p.id, cards: {}, novas: [] }, p, this.cards, config);
      this.decks.push({ ...d, id: U.uid(), owner, owner_name, updated_at: new Date().toISOString() });
    };
    make('vega', 'demo-me', this.me.name, 'Vega: hide and seek');
    make('ion_warden', 'demo-mika', 'Mika', 'Warden wall');
    make('halcyon_ace', 'demo-jay', 'Jay', 'Flare rush');
    make('solar_saint', 'demo-rin', 'Rin', 'Dawn patrol');
    // A pretend friend is waiting for an opponent.
    const jay = this.decks.find(d => d.owner === 'demo-jay');
    if (jay) this.rooms.push({ id: U.uid(), host: 'demo-jay', size: 2, status: 'open', created_at: new Date().toISOString(), seats: [{ user: 'demo-jay', name: 'Jay', deck: jay.id }] });
  }

  // ----- rooms (pretend friends join your rooms right away) -----
  async listRooms() { return U.clone(this.rooms.filter(r => r.status === 'open')); }
  async createRoom(size, deckId) {
    const r = { id: U.uid(), host: this.me.id, size, status: 'open', created_at: new Date().toISOString(), seats: [{ user: this.me.id, name: this.me.name, deck: deckId }] };
    this.rooms.unshift(r);
    this.notify();
    setTimeout(() => {
      for (const f of this.friends) {
        if (r.status !== 'open' || r.seats.length >= r.size) break;
        const d = this.decks.find(x => x.owner === f.id);
        if (d) r.seats.push({ user: f.id, name: f.name, deck: d.id });
      }
      this.notify();
    }, 700);
    return U.clone(r);
  }
  async joinRoom(id, deckId) {
    const r = this.rooms.find(x => x.id === id);
    if (!r || r.status !== 'open') throw new Error('That room is no longer open.');
    const seat = { user: this.me.id, name: this.me.name, deck: deckId };
    const i = r.seats.findIndex(s => s.user === this.me.id);
    if (i >= 0) r.seats[i] = seat; else if (r.seats.length >= r.size) throw new Error('That room is full.'); else r.seats.push(seat);
    this.notify();
    // The pretend host starts as soon as the room is full.
    if (r.host !== this.me.id && r.seats.length >= r.size) setTimeout(() => this.startRoomAs(r, App.state.config), 500);
  }
  async leaveRoom(id) {
    const r = this.rooms.find(x => x.id === id); if (!r) return;
    if (r.host === this.me.id) r.status = 'closed'; else r.seats = r.seats.filter(s => s.user !== this.me.id);
    this.notify();
  }
  async startRoom(id, config) {
    const r = this.rooms.find(x => x.id === id);
    if (!r || r.status !== 'open') throw new Error('That room is no longer open.');
    if (r.host !== this.me.id) throw new Error('Only the host can start the match.');
    if (r.seats.length < 2) throw new Error('A match needs at least 2 players.');
    return this.startRoomAs(r, config);
  }
  startRoomAs(r, config) {
    const seats = r.seats.map(s => ({ ...s, deck: this.decks.find(d => d.id === s.deck) }));
    const defs = Object.fromEntries(this.cards.map(c => [c.id, U.clone(c)]));
    const shared = this.sharedList(config);
    const m = ServerSim.start(seats, { balance: config.balance, shared, modifiers: config.modifiers, shop: config.shop }, defs, r.host);
    m.id = U.uid(); m.players = r.seats.map(s => s.user); m.updated_at = new Date().toISOString();
    this.matches[m.id] = m;
    r.status = 'started'; r.match_id = m.id;
    this.notify();
    return m.id;
  }
  sharedList(config) {
    return (config.shared_deck || []).map(row => {
      const key = String(row.ref).startsWith('starter:') ? row.ref.slice(8) : null;
      const c = this.cards.find(x => (key ? x.starter_key === key : x.id === row.ref));
      return c ? { def: c.id, copies: row.copies } : null;
    }).filter(Boolean);
  }
  watchRooms(cb) { this.watchers.add(cb); return () => this.watchers.delete(cb); }

  // ----- matches -----
  async listMatches() {
    return Object.values(this.matches).filter(m => m.players.includes(this.me.id)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(m => ({
      id: m.id, status: m.pub.status, players: m.players, updated_at: m.updated_at, turn: m.pub.turn, round: m.pub.round, winner: m.pub.winner,
      pstate: U.clone(m.pub.players) }));
  }
  // In the demo you can view the match as any player ("Viewing as").
  async loadMatch(id, as) {
    const m = this.matches[id];
    if (!m) throw new Error('That match no longer exists.');
    const me = as && m.pub.seats.includes(as) ? as : this.me.id;
    return { id, version: m.version, pub: U.clone(m.pub), priv: U.clone(m.privs[me]), defs: m.defs, me };
  }
  async act(id, version, pub, priv, ops, as) {
    const m = this.matches[id];
    const r = ServerSim.act(m, as || this.me.id, version, pub, priv, ops);
    m.updated_at = new Date().toISOString();
    this.notify();
    return r;
  }
  watchMatch(id, cb) { this.watchers.add(cb); return () => this.watchers.delete(cb); }
  async listDecks() { return U.clone(this.decks); }
  async saveDeck(deck) {
    const d = { ...U.clone(deck), name: String(deck.name || '').trim().slice(0, 40) || 'Untitled deck', updated_at: new Date().toISOString() };
    if (d.id) { const i = this.decks.findIndex(x => x.id === d.id); this.decks[i] = { ...this.decks[i], ...d }; return U.clone(this.decks[i]); }
    d.id = U.uid(); d.owner = this.me.id; d.owner_name = this.me.name;
    this.decks.unshift(d);
    return U.clone(d);
  }
  async deleteDeck(id) { this.decks = this.decks.filter(d => d.id !== id); }

  async uploadImage(file) { return URL.createObjectURL(file); }
  async uploadSound(file) { return URL.createObjectURL(file); }

  async getConfig() { return U.clone(this.config); }
  async saveConfig(key, value) { this.config[key] = U.clone(value); }
  async resetConfig(key) { delete this.config[key]; }

  async getSetting(key) { return this.settings[key] ? U.clone(this.settings[key]) : null; }
  async saveSetting(key, value) { if (value == null) delete this.settings[key]; else this.settings[key] = U.clone(value); }
};
