// The server side of a match, in JavaScript. The offline demo uses it,
// and it mirrors supabase/g2-03-matches.sql (g2_start_room, g2_act) so
// both behave the same. Only this code touches hidden decks and other
// players' hands and bars.
window.ServerSim = (() => {
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const roundBy = (x, mode) => { const v = Math.round(x * 1e6) / 1e6; return mode === 'down' ? Math.floor(v) : mode === 'up' ? Math.ceil(v) : Math.round(v); };

  function log(pub, text) {
    pub.logSeq = (pub.logSeq || 0) + 1;
    pub.log.push({ n: pub.logSeq, text });
    if (pub.log.length > 200) pub.log.splice(0, pub.log.length - 200);
  }
  function fx(pub, e) {
    pub.fxSeq = (pub.fxSeq || 0) + 1;
    pub.fx.push({ id: pub.fxSeq, ...e });
    if (pub.fx.length > 30) pub.fx.splice(0, pub.fx.length - 30);
  }
  const win = (val, w) => { const lo = clamp(val - rnd(w + 1), 0, 100 - w); return [lo, lo + w]; };

  // seats: [{ user, name, deck: { name, pilot_id, cards, novas } }]
  // config: { balance, shared: [{ def, copies }] }, defs: { id: card }
  function start(seats, config, defs, host) {
    const B = config.balance;
    let seq = 0;
    const uid = () => 'u' + (++seq);
    const order = shuffle(seats.slice());
    const pub = { status: B.mulligans > 0 ? 'mulligan' : 'playing', seats: order.map(s => s.user), host, turn: order[0].user, round: 1, turnNo: 1,
      started: false, combo: 0, balance: B, players: {}, cards: {}, log: [], math: [], fx: [], logSeq: 0, fxSeq: 0, seed: rnd(2 ** 31), winner: null };
    const privs = {};
    const secret = { decks: {}, shared: [], cards: {} };
    order.forEach((s, i) => {
      const priv = { hand: [], shards: [], novas: [], cards: {}, battle: 0, shield: 0, temps: [], offer: null, roundDone: 0, inTurn: false };
      const deck = [];
      for (const [id, n] of Object.entries(s.deck.cards || {})) for (let k = 0; k < n; k++) { const u = uid(); secret.cards[u] = id; deck.push(u); }
      shuffle(deck);
      for (let k = 0; k < B.opening_hand && deck.length; k++) { const u = deck.shift(); priv.hand.push(u); priv.cards[u] = secret.cards[u]; delete secret.cards[u]; }
      for (const id of s.deck.novas || []) { const u = uid(); priv.novas.push(u); priv.cards[u] = id; }
      // Novas can't be put back in the mulligan: the first one comes after it.
      if (B.mulligans <= 0 && priv.novas.length) { const u = priv.novas.splice(rnd(priv.novas.length), 1)[0]; priv.hand.push(u); }
      secret.decks[s.user] = deck;
      privs[s.user] = priv;
      pub.players[s.user] = { name: s.name, deckName: s.deck.name, pilot: s.deck.pilot_id, hp: B.pilot_hp,
        stardust: i === 0 ? B.start_first : B.start_others, out: false, hand: priv.hand.length, deck: deck.length, shards: 0,
        novasLeft: priv.novas.length, discard: [], units: [], forge: [], artifacts: [], effects: [], statuses: [], hidden: false,
        ranges: { battle: win(0, B.battle_range), shield: win(0, B.shield_range) }, blocks: 0,
        mulligan: B.mulligans > 0 ? 'pending' : 'done', turns: 0, seen: new Date().toISOString() };
    });
    for (const r of config.shared || []) for (let k = 0; k < r.copies; k++) { const u = uid(); secret.cards[u] = r.def; secret.shared.push(u); }
    shuffle(secret.shared);
    pub.sharedLeft = secret.shared.length;
    pub.mods = config.modifiers || [];
    pub.shopItems = config.shop || [];
    pub.modNext = 1 + B.modifier_min + rnd(Math.max(1, B.modifier_max - B.modifier_min + 1));
    pub.cannon = [];
    pub.pending = null;
    pub.uidSeq = seq;
    log(pub, `The match begins: ${order.map(s => s.name).join(', ')}. ${order[0].name} goes first.`);
    if (pub.status === 'mulligan') log(pub, 'Everyone: keep your hand, or put cards back to draw new ones.');
    return { pub, privs, secret, defs, version: 1 };
  }

  // act: write your public and private state, then run server ops.
  function act(m, me, version, pub, priv, ops) {
    if (!m.pub.seats.includes(me)) throw new Error('You are not in this match.');
    if (version !== m.version) { const e = new Error('version_conflict'); e.conflict = true; throw e; }
    m.pub = JSON.parse(JSON.stringify(pub));
    if (priv) m.privs[me] = JSON.parse(JSON.stringify(priv));
    const results = (ops || []).map(op => apply(m, me, op));
    m.version += 1;
    return { version: m.version, results };
  }

  function apply(m, me, op) {
    const pub = m.pub, B = pub.balance, defs = m.defs;
    const P = pid => pub.players[pid];
    switch (op.op) {
      case 'draw': case 'draw_shared': {
        const priv = m.privs[me], p = P(me);
        const src = op.op === 'draw' ? m.secret.decks[me] : m.secret.shared;
        let got = 0;
        for (let k = 0; k < Math.max(1, op.n || 1); k++) {
          const u = src.shift(); if (!u) break;
          const def = m.secret.cards[u]; delete m.secret.cards[u];
          priv.cards[u] = def;
          (defs[def] && defs[def].card_type === 'shard' ? priv.shards : priv.hand).push(u);
          if (op.temp) (priv.tempDrawn = priv.tempDrawn || []).push(u);
          got++;
        }
        p.hand = priv.hand.length; p.shards = priv.shards.length; p.deck = m.secret.decks[me].length; pub.sharedLeft = m.secret.shared.length;
        if (op.op === 'draw_shared') log(pub, got ? `${p.name} draws from the shared deck.` : 'The shared deck is empty.');
        else if (!got) log(pub, `${p.name}'s deck is empty.`);
        return { drawn: got };
      }
      case 'mulligan': {
        const priv = m.privs[me], p = P(me), deck = m.secret.decks[me];
        if (p.mulligan !== 'pending') return { skipped: true };
        const back = (op.uids || []).filter(u => priv.hand.includes(u) && !priv.novas.includes(u) && defs[priv.cards[u]] && defs[priv.cards[u]].card_type !== 'nova');
        for (const u of back) { priv.hand = priv.hand.filter(x => x !== u); m.secret.cards[u] = priv.cards[u]; delete priv.cards[u]; deck.push(u); }
        shuffle(deck);
        for (let k = 0; k < back.length && deck.length; k++) { const u = deck.shift(); priv.hand.push(u); priv.cards[u] = m.secret.cards[u]; delete m.secret.cards[u]; }
        p.mulligan = 'done'; p.hand = priv.hand.length; p.deck = deck.length;
        log(pub, back.length ? `${p.name} puts back ${back.length} card${back.length === 1 ? '' : 's'} and draws new ones.` : `${p.name} keeps their hand.`);
        if (pub.seats.every(s => P(s).out || P(s).mulligan === 'done') && pub.status === 'mulligan') {
          pub.status = 'playing';
          // Everyone's first Nova arrives now.
          for (const s2 of pub.seats) {
            const q = m.privs[s2];
            if (q.novas.length) { q.hand.push(q.novas.splice(rnd(q.novas.length), 1)[0]); P(s2).hand = q.hand.length; P(s2).novasLeft = q.novas.length; }
          }
          log(pub, `Hands are set and everyone gets their first Nova. ${P(pub.turn).name} goes first.`);
        }
        return { back: back.length };
      }
      case 'hit': {
        const t = P(op.target), tp = m.privs[op.target];
        if (!t || t.out) return { skipped: true };
        if (op.attack && tp.shield >= 100) {
          tp.shield = 0;
          t.blocks += 1;
          let nova = false;
          if (t.blocks <= B.nova_blocks && tp.novas.length) {
            const u = tp.novas.splice(rnd(tp.novas.length), 1)[0];
            if (tp.offer) tp.hand.push(tp.offer);
            tp.offer = u; nova = true;
            t.novasLeft = tp.novas.length; t.hand = tp.hand.length;
          }
          t.ranges = { ...t.ranges, shield: win(0, B.shield_range) };
          fx(pub, { kind: 'block', at: { player: op.target } });
          log(pub, `${t.name}'s shield blocks the attack${nova ? ' and gives them a Nova' : ''}!`);
          return { blocked: true, nova };
        }
        const amt = Math.max(0, Math.round(op.amount || 0));
        t.hp -= amt;
        const before = tp.shield;
        const mod = pub.modifier && pub.modifier.round === pub.round ? pub.modifier : null;
        tp.shield = clamp(tp.shield + roundBy(amt * B.shield_per_damage * ((mod && mod.shield) || 1), B.rounding), 0, 100);
        const gain = tp.shield - before;
        t.ranges = { ...t.ranges, shield: win(tp.shield, B.shield_range) };
        fx(pub, { kind: 'num', at: { player: op.target }, text: '-' + amt });
        log(pub, `${t.name} takes ${amt} damage${op.source ? ` from ${op.source}` : ''} (HP ${Math.max(0, t.hp)}) and gains ${gain}% Shield.`);
        if (t.hp <= 0) {
          t.hp = 0; t.out = true;
          for (const u of [...t.units, ...(t.forge || []), ...t.artifacts]) { const c = pub.cards[u]; if (c && defs[c.def] && defs[c.def].card_type === 'token') delete pub.cards[u]; else { t.discard.push(u); if (c) { delete c.str; delete c.max; delete c.temp; delete c.exhausted; delete c.fade; delete c.rogueOffer; } } }
          t.units = []; t.forge = []; t.artifacts = [];
          // Upgrades and Downgrades on their base go to their owners' discard piles.
          for (const u of t.effects || []) { const c = pub.cards[u]; if (!c) continue; const o = pub.players[c.owner] || t; o.discard.push(u); delete c.base; delete c.fade; delete c.exhausted; }
          t.effects = [];
          if (tp.hidden) { const u = tp.hidden; pub.cards[u] = { uid: u, def: tp.cards[u], owner: op.target }; delete tp.cards[u]; t.discard.push(u); tp.hidden = null; t.hidden = false; }
          log(pub, `${t.name}'s Pilot is down!`);
          fx(pub, { kind: 'down', at: { player: op.target } });
          const alive = pub.seats.filter(s => !P(s).out);
          if (alive.length <= 1 && pub.status === 'playing') { pub.status = 'over'; pub.winner = alive[0] || null; log(pub, alive[0] ? `${P(alive[0]).name} wins the match!` : 'The match is over.'); }
        }
        return { blocked: false, damage: amt };
      }
      case 'discard': {
        const t = P(op.target), tp = m.privs[op.target];
        if (!t) return { skipped: true };
        const names = [];
        for (let k = 0; k < Math.max(1, op.n || 1) && tp.hand.length; k++) {
          const u = tp.hand.splice(rnd(tp.hand.length), 1)[0];
          const def = tp.cards[u]; delete tp.cards[u];
          pub.cards[u] = { uid: u, def, owner: op.target };
          t.discard.push(u);
          names.push(defs[def] ? defs[def].name : 'a card');
        }
        t.hand = tp.hand.length;
        log(pub, names.length ? `${t.name} discards ${names.join(', ')}${op.source ? ` (${op.source})` : ''}.` : `${t.name} has no cards to discard.`);
        return { discarded: names.length };
      }
      case 'shop_deck': {
        // The Shop shows you random cards from your own deck (only you see which).
        const priv = m.privs[me], deck = m.secret.decks[me];
        for (const k of op.slots || []) {
          const o = priv.shop && priv.shop.offers[k];
          if (!o) continue;
          if (!deck.length) { Object.assign(o, { empty: true, name: 'Your deck is empty' }); continue; }
          const u = deck[rnd(deck.length)];
          Object.assign(o, { uid: u, def: m.secret.cards[u], name: defs[m.secret.cards[u]] ? defs[m.secret.cards[u]].name : 'A card' });
        }
        return { ok: true };
      }
      case 'take': {
        const priv = m.privs[me], deck = m.secret.decks[me], p = P(me);
        const i = deck.indexOf(op.uid);
        if (i < 0) return { taken: false };
        deck.splice(i, 1);
        priv.hand.push(op.uid); priv.cards[op.uid] = m.secret.cards[op.uid]; delete m.secret.cards[op.uid];
        p.hand = priv.hand.length; p.deck = deck.length;
        return { taken: true };
      }
      default: return { error: 'unknown op' };
    }
  }

  return { start, act };
})();
