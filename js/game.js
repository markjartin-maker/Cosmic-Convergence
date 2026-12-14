// Match rules. Every function here is pure: it takes your view of the
// match ({ pub, priv, me, defs }) and returns a new { pub, priv, ops }
// to commit, or throws a GameError with a friendly message.
//
// pub  = what everyone sees (board, discard piles, HP, Stardust, log).
// priv = only yours (hand, shards, Novas, exact bars).
// ops  = things only the server may do (draw from your hidden deck,
//        hit a rival's hidden shield, make a rival discard at random).
window.Game = (() => {
  class GameError extends Error {
    constructor(msg, canForce = false) { super(msg); this.canForce = canForce; }
  }
  const copy = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fmt = x => String(Math.round(x * 100) / 100);

  // ---------- small helpers ----------
  const defOf = (v, uid) => {
    const c = v.pub.cards[uid];
    const id = c ? c.def : v.priv && v.priv.cards ? v.priv.cards[uid] : null;
    return id ? v.defs[id] : null;
  };
  const nameOf = (v, uid) => (defOf(v, uid) || { name: 'a card' }).name;
  const P = (v, pid) => v.pub.players[pid];
  // Units in the middle (the Forge) still belong to their owner.
  const forgeOf = p => (p.forge = p.forge || []);
  const boardOf = p => [...p.units, ...forgeOf(p)];
  // Upgrades and Downgrades on a player's base.
  const effectsOf = p => (p.effects = p.effects || []);
  const isBaseCard = d => !!d && (d.card_type === 'upgrade' || d.card_type === 'downgrade');
  // Keywords the table handles by itself. A card whose text is only these
  // (like "[Guard]" or "[Warp]") needs nothing done by hand.
  const RULE_KEYWORDS = ['cloaked', 'trap', 'reflex', 'guard', 'warp', 'fading'];
  const rulesOnly = d => !!d && !!d.text && (d.keywords || []).some(k => RULE_KEYWORDS.includes(k))
    && !String(d.text).replace(/\*\([^)]*\)\*/g, '').replace(/\[([^\]\n]{1,30})\]/g, (m, t) => (RULE_KEYWORDS.includes(t.trim().toLowerCase().replace(/\s+\d+$/, '').replace(/ /g, '_')) ? '' : m)).trim();
  // The number after a keyword ([Fading 3], "[Spend] 10:"). Uses the card
  // frame's parser in the browser; a plain one elsewhere (tests).
  function kwNum(def, id) {
    if (typeof Cards !== 'undefined' && Cards.keywordNumber) return Cards.keywordNumber(def, id);
    const k = (Data.DEFAULTS.keywords || []).find(x => x.id === id); if (!k) return null;
    const m = String(def.text || '').match(new RegExp('\\[' + k.name + '(?:\\s+(\\d+))?\\](?:\\s*(\\d+)\\s*:)?', 'i'));
    return m ? Number(m[1] || m[2]) || null : null;
  }
  const isMyTurn = v => v.pub.status === 'playing' && v.pub.turn === v.me;
  const hasKeyword = (def, k) => !!def && (def.keywords || []).includes(k);
  const alive = pub => pub.seats.filter(p => !pub.players[p].out);
  const nextSeat = (pub, from) => {
    const seats = pub.seats;
    let i = seats.indexOf(from);
    for (let k = 0; k < seats.length; k++) {
      i = (i + 1) % seats.length;
      if (!pub.players[seats[i]].out) return { pid: seats[i], wrapped: i <= seats.indexOf(from) };
    }
    return { pid: from, wrapped: true };
  };

  function log(pub, text) {
    pub.logSeq = (pub.logSeq || 0) + 1;
    pub.log.push({ n: pub.logSeq, text });
    if (pub.log.length > 200) pub.log.splice(0, pub.log.length - 200);
  }
  function math(pub, who, text) {
    pub.math.push({ who, text, round: pub.round });
    if (pub.math.length > 120) pub.math.splice(0, pub.math.length - 120);
  }
  function fx(pub, e) {
    pub.fxSeq = (pub.fxSeq || 0) + 1;
    pub.fx.push({ id: pub.fxSeq, ...e });
    if (pub.fx.length > 30) pub.fx.splice(0, pub.fx.length - 30);
  }
  const roundBy = (x, pub) => Auto.roundBy(x, pub.balance.rounding);
  const rnd = n => Math.floor(Math.random() * n);

  // The round modifier in effect this round, if any.
  const activeMod = pub => (pub.modifier && pub.modifier.round === pub.round ? pub.modifier : null);
  const comboOf = (pub, combo = pub.combo || 0) => Auto.comboMult({ combo, balance: pub.balance, modifier: activeMod(pub) });

  // The Forge switches between the Shop and the Star Cannon every few rounds.
  function forgeMode(pub) {
    const B = pub.balance, rot = Math.max(1, B.forge_rotation || 3);
    const index = Math.floor((pub.round - 1) / rot);
    const start = B.forge_start === 'cannon' ? 'cannon' : 'shop';
    let mode = index % 2 === 0 ? start : (start === 'shop' ? 'cannon' : 'shop');
    if (pub.forgeFlip) mode = mode === 'shop' ? 'cannon' : 'shop'; // switched by hand (sandbox)
    return { mode, index, roundsLeft: rot - ((pub.round - 1) % rot) };
  }

  // While an attack waits for the defender's answer, the table waits too.
  const RESPONSE_MS = 30000;
  function pendingBlock(v) {
    const pd = v.pub.pending;
    if (pd) throw new GameError(`Waiting for ${v.pub.players[pd.defender].name} to answer the attack.`);
  }

  // What rivals see of your bars: a window around the true value.
  function setRanges(pub, priv, me) {
    const B = pub.balance;
    const win = (val, w) => { const lo = clamp(val - Math.floor(Math.random() * (w + 1)), 0, 100 - w); return [lo, lo + w]; };
    P({ pub }, me).ranges = { battle: win(priv.battle, B.battle_range), shield: win(priv.shield, B.shield_range) };
  }

  // The match as Auto.run expects it, from your point of view.
  function combine(v) {
    const pub = v.pub, priv = v.priv;
    const cards = copy(pub.cards);
    for (const [uid, def] of Object.entries(priv.cards || {})) cards[uid] = { uid, def, owner: v.me };
    const players = {};
    for (const pid of pub.seats) {
      const p = pub.players[pid];
      const mine = pid === v.me;
      players[pid] = {
        name: p.name, hp: p.hp, stardust: p.stardust, out: p.out, statuses: copy(p.statuses || []),
        units: boardOf(p), artifacts: [...p.artifacts], discard: [...p.discard],
        hand: mine ? [...priv.hand] : null, shards: mine ? [...priv.shards] : null, deck: null,
        battle: mine ? priv.battle : null, shield: mine ? priv.shield : null, temps: mine ? copy(priv.temps) : [],
        hidden: !mine,
      };
    }
    return { seed: pub.seed, round: pub.round, turn: pub.turn, combo: isMyTurn(v) ? pub.combo : 0, modifier: activeMod(pub),
      balance: pub.balance, shared: null, log: [], math: [], players, cards, pending: pub.pending ? copy(pub.pending) : null, triggers: copy(pub.triggers || []) };
  }
  // Writes Auto's result back into pub and priv.
  function split(v, s, pub, priv) {
    pub.seed = s.seed;
    if (isMyTurn(v)) pub.combo = s.combo;
    if (pub.pending && s.pending) {
      if (s.pending.cancelled) pub.pending.cancelled = true;
      if (s.pending.parry) pub.pending.parry = s.pending.parry;
      if (s.pending.blocked) pub.pending.blocked = s.pending.blocked;
    }
    if (s.triggers && s.triggers.length) pub.triggers = s.triggers;
    const publicUids = new Set();
    for (const pid of pub.seats) {
      const sp = s.players[pid], p = pub.players[pid];
      const inForge = new Set(forgeOf(p));
      Object.assign(p, { hp: sp.hp, stardust: sp.stardust, out: sp.out, units: sp.units.filter(u => !inForge.has(u)), forge: sp.units.filter(u => inForge.has(u)),
        artifacts: sp.artifacts, discard: sp.discard, statuses: sp.statuses });
      [...sp.units, ...sp.artifacts, ...sp.discard, ...effectsOf(p)].forEach(u => publicUids.add(u));
      if (pid === v.me) {
        Object.assign(priv, { hand: sp.hand, shards: sp.shards, battle: sp.battle, shield: sp.shield, temps: sp.temps });
        p.hand = sp.hand.length; p.shards = sp.shards.length;
      }
    }
    const cards = {};
    for (const uid of publicUids) if (s.cards[uid]) cards[uid] = { ...s.cards[uid] };
    pub.cards = cards;
    // Cards that left your hand for the table are public now.
    for (const uid of Object.keys(priv.cards)) if (publicUids.has(uid)) delete priv.cards[uid];
    for (const l of s.log) log(pub, l);
    for (const m of s.math) math(pub, P(v, v.me).name, m);
  }

  function runAuto(v, pub, priv, uid, trigger, choices) {
    const r = Auto.run(combine({ ...v, pub, priv }), v.defs, v.me, uid, trigger, choices || {});
    if (r.needs.length) return r;
    // What was on the table before, to animate hits and defeats.
    const before = {};
    for (const pid of pub.seats) for (const u of boardOf(pub.players[pid])) if (pub.cards[u]) before[u] = pub.cards[u].str;
    const colour = colourOf(defOf({ ...v, pub, priv }, uid));
    split(v, r.state, pub, priv);
    for (const a of r.aimed) fx(pub, { kind: 'shoot', from: { player: v.me }, to: a.to, colour, power: a.power });
    const now = new Set(pub.seats.flatMap(pid => boardOf(pub.players[pid])));
    for (const [u, str] of Object.entries(before)) {
      if (!now.has(u)) fx(pub, { kind: 'shatter', card: u, colour: '#ff6b7a' });
      else if (pub.cards[u] && pub.cards[u].str < str) fx(pub, { kind: 'num', at: { card: u }, text: '-' + (str - pub.cards[u].str) });
    }
    return r;
  }
  const colourOf = def => (def && def.colours && def.colours[0] ? Data.colour(def.colours[0]).hex : '#ffc85c');

  function begin(v) { return { pub: copy(v.pub), priv: copy(v.priv), ops: [] }; }
  function finish(v, out) {
    P({ pub: out.pub }, v.me).seen = new Date().toISOString();
    setRanges(out.pub, out.priv, v.me);
    checkWinner(out.pub);
    return out;
  }
  function checkWinner(pub) {
    if (pub.status !== 'playing') return;
    const a = alive(pub);
    if (a.length <= 1) { pub.status = 'over'; pub.winner = a[0] || null; log(pub, a[0] ? `${pub.players[a[0]].name} wins the match!` : 'The match is over.'); }
  }

  // ---------- turns ----------
  function startTurn(v) {
    const out = begin(v);
    const { pub, priv } = out;
    const me = P(out, v.me), B = pub.balance;
    pub.started = true;
    pub.combo = 0;
    me.turns = (me.turns || 0) + 1;
    priv.inTurn = true;
    for (const uid of [...boardOf(me), ...me.artifacts, ...myEffects(pub, v.me)]) if (pub.cards[uid]) pub.cards[uid].exhausted = false;
    priv.battle = clamp(priv.battle + B.battle_per_turn, 0, 100);
    priv.shield = clamp(priv.shield + B.shield_per_turn, 0, 100);
    const mod = activeMod(pub);
    const income = roundBy(B.per_turn * ((mod && mod.stardust) || 1), pub);
    me.stardust += income;
    log(pub, `${me.name}'s turn ${me.turns} (round ${pub.round}): +${income} Stardust, +${B.battle_per_turn}% Battle${B.shield_per_turn ? `, +${B.shield_per_turn}% Shield` : ''}.`);
    out.ops.push({ op: 'draw', n: 1 });
    if (me.turns % B.shard_every === 0) out.ops.push({ op: 'draw_shared', n: 1 });
    // "At the start of your turn" automations: your board, and every Upgrade
    // and Downgrade on your base ("you" means you, even on a rival's Downgrade).
    for (const uid of [...boardOf(me), ...me.artifacts, ...effectsOf(me)]) {
      const def = defOf({ ...v, ...out }, uid);
      if (!def || !Auto.cleanList(def.auto).some(e => e.when === 'turn_start')) continue;
      let r = runAuto(v, pub, priv, uid, 'turn_start', {});
      if (r.needs.length) { const ch = {}; r.needs.forEach(n => (ch[n.index] = n.options[0].id)); r = runAuto(v, pub, priv, uid, 'turn_start', ch); }
      out.ops.push(...r.ops);
    }
    // Rogue units in the Forge with a start-of-turn effect: you may use it this turn.
    for (const uid of forgeOf(me)) {
      const def = defOf({ ...v, ...out }, uid);
      if (hasKeyword(def, 'rogue') && Auto.cleanList(def.auto).some(e => e.when === 'forge_turn') && pub.cards[uid]) pub.cards[uid].rogueOffer = { when: 'forge_turn', turnNo: pub.turnNo };
    }
    return finish(v, out);
  }
  // Cards you own on any base (they ready with your units).
  const myEffects = (pub, me) => pub.seats.flatMap(pid => effectsOf(pub.players[pid])).filter(u => pub.cards[u] && pub.cards[u].owner === me);

  // Fading: your cards on the table count down at the end of each of your turns.
  function fadeMine(v, pub) {
    for (const pid of pub.seats) {
      const p = pub.players[pid];
      for (const uid of [...boardOf(p), ...p.artifacts, ...effectsOf(p)]) {
        const c = pub.cards[uid];
        if (!c || c.owner !== v.me || c.fade == null) continue;
        c.fade -= 1;
        if (c.fade > 0) continue;
        log(pub, `${v.defs[c.def].name} fades away.`);
        fx(pub, { kind: 'dissolve', card: uid });
        removeFromTable(v, pub, uid);
      }
    }
  }
  // Takes a card off the table into its owner's discard pile (tokens vanish).
  function removeFromTable(v, pub, uid) {
    const c = pub.cards[uid]; if (!c) return;
    for (const pid of pub.seats) {
      const p = pub.players[pid];
      p.units = p.units.filter(x => x !== uid); p.forge = forgeOf(p).filter(x => x !== uid);
      p.artifacts = p.artifacts.filter(x => x !== uid); p.effects = effectsOf(p).filter(x => x !== uid);
    }
    const o = pub.players[c.owner];
    if (v.defs[c.def] && v.defs[c.def].card_type === 'token') delete pub.cards[uid];
    else { if (o && !o.discard.includes(uid)) o.discard.push(uid); ['str', 'max', 'temp', 'exhausted', 'fade', 'base', 'rogueOffer'].forEach(k => delete c[k]); }
  }

  // Your end-of-turn cleanup on your own hidden state (bars from "this turn").
  function cleanupMine(priv) {
    priv.temps = (priv.temps || []).filter(t => {
      t.turns -= 1;
      if (t.turns > 0) return true;
      if (t.kind === 'bar') priv[t.bar] = clamp(priv[t.bar] - t.amount, 0, 100);
      return false;
    });
    priv.inTurn = false;
  }
  function healAll(pub) {
    for (const c of Object.values(pub.cards)) if (c.max !== undefined) { c.temp = 0; c.str = c.max; }
  }
  function tickStatuses(p) {
    p.statuses = (p.statuses || []).filter(s => { s.turns -= 1; return s.turns > 0; });
  }
  function advance(pub, from) {
    const n = nextSeat(pub, from);
    pub.turn = n.pid;
    pub.started = false;
    pub.turnNo = (pub.turnNo || 1) + 1;
    pub.combo = 0;
    if (n.wrapped) { pub.round += 1; log(pub, `Round ${pub.round} begins.`); }
    return n.wrapped;
  }
  function nextTurn(v, out, from) {
    const wasRound = out.pub.round;
    if (advance(out.pub, from)) roundEnd(v, out, wasRound);
  }

  // End of a round: the Star Cannon fires, units holding the Forge earn
  // Stardust, and a round modifier may appear.
  function roundEnd(v, out, endedRound) {
    const pub = out.pub, B = pub.balance;
    if ((pub.cannon || []).length) fireCannon(v, out);
    for (const pid of pub.seats) {
      const p = pub.players[pid];
      const n = forgeOf(p).length;
      if (!p.out && n && B.hold_middle) { p.stardust += n * B.hold_middle; log(pub, `${p.name} holds the Forge with ${n} unit${n === 1 ? '' : 's'}: +${n * B.hold_middle} Stardust.`); }
    }
    pub.modifier = null;
    const span = () => B.modifier_min + rnd(Math.max(1, B.modifier_max - B.modifier_min + 1));
    if (pub.modNext == null) pub.modNext = 1 + span();
    if (pub.round >= pub.modNext) {
      const pool = (pub.mods || []).filter(m => (Number(m.weight) || 0) > 0);
      if (pool.length) {
        let r = Math.random() * pool.reduce((t, m) => t + Number(m.weight), 0), m = pool[0];
        for (const x of pool) { r -= Number(x.weight); if (r <= 0) { m = x; break; } }
        pub.modifier = { ...m, round: pub.round };
        log(pub, `Round modifier: ${m.name}. ${m.text}`);
        fx(pub, { kind: 'modifier', text: m.name, sub: m.text });
      }
      pub.modNext = pub.round + span();
    }
    const before = forgeMode({ ...pub, round: endedRound }).mode, now = forgeMode(pub).mode;
    if (before !== now) { log(pub, now === 'shop' ? 'The Forge becomes the Shop.' : 'The Forge becomes the Star Cannon.'); fx(pub, { kind: 'forge', text: now === 'shop' ? 'The Shop opens' : 'The Star Cannon is ready' }); }
    else if (now === 'shop') { log(pub, `The Shop restocks for round ${pub.round}: everyone gets new offers.`); fx(pub, { kind: 'restock' }); }
  }

  function endTurn(v) {
    if (!isMyTurn(v)) throw new GameError("It isn't your turn.");
    pendingBlock(v);
    const out = begin(v);
    const { pub, priv } = out;
    // Cards drawn with the Combo Extender are discarded now.
    const temp = (priv.tempDrawn || []).filter(u => priv.hand.includes(u));
    for (const u of temp) { priv.hand = priv.hand.filter(x => x !== u); pub.cards[u] = { uid: u, def: priv.cards[u], owner: v.me }; delete priv.cards[u]; P(out, v.me).discard.push(u); }
    if (temp.length) { P(out, v.me).hand = priv.hand.length; log(pub, `${P(out, v.me).name} discards ${temp.length} Combo Extender card${temp.length === 1 ? '' : 's'}.`); }
    priv.tempDrawn = [];
    cleanupMine(priv);
    fadeMine(v, pub);
    healAll(pub);
    tickStatuses(P(out, v.me));
    log(pub, `${P(out, v.me).name} ends their turn.`);
    nextTurn(v, out, v.me);
    return finish(v, out);
  }

  // Anyone can skip a player who has gone quiet (no action for 2 minutes).
  const IDLE_MS = 2 * 60 * 1000;
  function canSkip(v, now = Date.now()) {
    const t = v.pub.turn;
    if (v.pub.status !== 'playing' || t === v.me) return false;
    const seen = Date.parse(P(v, t).seen || 0);
    return !seen || now - seen > IDLE_MS;
  }
  function skipTurn(v, force = false) {
    if (!force && !canSkip(v)) throw new GameError('You can skip a player only after 2 minutes without any action from them.', true);
    const out = begin(v);
    const t = out.pub.turn;
    healAll(out.pub);
    tickStatuses(P(out, t));
    log(out.pub, `${P(v, v.me).name} skips ${P(v, t).name}'s turn.`);
    nextTurn(v, out, t);
    return finish(v, out);
  }

  // Things your browser does by itself when the match changes:
  // start your turn, clean up after a skipped turn, end-of-round effects.
  function housekeeping(v) {
    const { pub, priv } = v;
    if (pub.status !== 'playing') return null;
    if (P(v, v.me).out) return null;
    if (priv.inTurn && pub.turn !== v.me) {
      const out = begin(v); cleanupMine(out.priv); return finish(v, out);
    }
    if ((priv.roundDone || 0) < pub.round - 1) {
      const out = begin(v);
      out.priv.roundDone = pub.round - 1;
      for (const uid of [...boardOf(P(out, v.me)), ...P(out, v.me).artifacts, ...effectsOf(P(out, v.me))]) {
        const def = defOf({ ...v, ...out }, uid);
        if (!def || !Auto.cleanList(def.auto).some(e => e.when === 'round_end')) continue;
        let r = runAuto(v, out.pub, out.priv, uid, 'round_end', {});
        if (r.needs.length) { const ch = {}; r.needs.forEach(n => (ch[n.index] = n.options[0].id)); r = runAuto(v, out.pub, out.priv, uid, 'round_end', ch); }
        out.ops.push(...r.ops);
      }
      // If your turn starts now too, do both in one step.
      if (out.pub.turn === v.me && !out.pub.started && !P(out, v.me).out) {
        const st = startTurn({ ...v, pub: out.pub, priv: out.priv });
        return { pub: st.pub, priv: st.priv, ops: [...out.ops, ...st.ops] };
      }
      return finish(v, out);
    }
    // Last Light: your defeated cards' effects run here, on your own screen.
    if ((pub.triggers || []).some(t => t.owner === v.me)) {
      const out = begin(v);
      const mine = out.pub.triggers.filter(t => t.owner === v.me);
      out.pub.triggers = out.pub.triggers.filter(t => t.owner !== v.me);
      for (const t of mine) {
        if (!out.pub.cards[t.uid]) continue;
        log(out.pub, `Last Light: ${nameOf({ ...v, ...out }, t.uid)}.`);
        fx(out.pub, { kind: 'lastlight', at: { player: v.me }, text: nameOf({ ...v, ...out }, t.uid) });
        let r = runAuto(v, out.pub, out.priv, t.uid, t.when, {});
        if (r.needs.length) { const ch = {}; r.needs.forEach(n => (ch[n.index] = n.options[0].id)); r = runAuto(v, out.pub, out.priv, t.uid, t.when, ch); }
        out.ops.push(...r.ops);
      }
      return finish(v, out);
    }
    if (pub.turn === v.me && !pub.started) return startTurn(v);
    if (P(v, pub.turn).out) { const out = begin(v); nextTurn(v, out, pub.turn); return finish(v, out); }
    return null;
  }

  // ---------- mulligan ----------
  function mulligan(v, uids) {
    if (v.pub.status !== 'mulligan' || P(v, v.me).mulligan !== 'pending') throw new GameError('The mulligan is over.');
    const out = begin(v);
    out.ops.push({ op: 'mulligan', uids: (uids || []).filter(u => v.priv.hand.includes(u)) });
    return finish(v, out);
  }

  // ---------- playing cards ----------
  function costOf(v, def) {
    if (def.card_type === 'nova') return v.pub.balance.nova_cost;
    let c = Data.TYPES[def.card_type] && Data.TYPES[def.card_type].cost ? def.cost || 0 : 0;
    const mod = activeMod(v.pub);
    if (def.card_type === 'spell' && mod && mod.spell_cost) c = Math.max(0, c + mod.spell_cost);
    return c;
  }

  // play(v, uid, { from: 'hand'|'shards'|'offer', choices, force })
  // Returns { needs } when the card's automation needs targets first.
  function play(v, uid, opts = {}) {
    const from = opts.from || (v.priv.shards.includes(uid) ? 'shards' : v.priv.offer === uid ? 'offer' : 'hand');
    const list = from === 'offer' ? [v.priv.offer] : v.priv[from];
    if (!list || !list.includes(uid)) throw new GameError("That card isn't in your hand any more.");
    const def = defOf(v, uid);
    if (!def) throw new GameError('That card is missing from this match.');
    if (v.pub.status !== 'playing') throw new GameError('The match has not started yet.');
    if (from !== 'offer') pendingBlock(v);
    const mine = isMyTurn(v);
    const reflex = from === 'offer' || hasKeyword(def, 'reflex');
    if (!mine && !reflex && !opts.force) throw new GameError("Only Reflex cards can be played on another player's turn.", true);
    const cost = from === 'offer' ? 0 : costOf(v, def);
    const me0 = P(v, v.me);
    if (me0.stardust < cost && !opts.force) throw new GameError(`${def.name} costs ${cost} Stardust; you have ${me0.stardust}.`, true);

    // Upgrades go on your base; Downgrades on a rival's (ask which).
    let base = null;
    if (isBaseCard(def)) {
      const opts2 = def.card_type === 'upgrade' ? [v.me] : alive(v.pub).filter(p => p !== v.me);
      const asked = opts.choices && opts.choices.base;
      if (asked && (opts2.includes(asked) || (opts.force && v.pub.players[asked]))) base = asked;
      else if (opts2.length === 1) base = opts2[0];
      else if (!opts2.length) throw new GameError('There is no rival base to put it on.');
      else return { needs: [{ index: 'base', kind: 'player', text: `Choose whose base ${def.name} goes on.`, options: opts2.map(p => ({ id: p, label: v.pub.players[p].name })) }] };
    }

    // Ask for targets before changing anything.
    if (Auto.has(def) && Auto.cleanList(def.auto).some(e => e.when === 'play')) {
      const cv = combine(v);
      if (base) cv.cards[uid] = { ...cv.cards[uid], base };
      const probe = Auto.run(cv, v.defs, v.me, uid, 'play', opts.choices || {});
      if (probe.empty.length && !opts.force) throw new GameError(`${def.name} has no ${probe.empty[0].kind === 'player' ? 'player' : probe.empty[0].kind === 'shard' ? 'other shard' : 'unit'} to target right now, so its effect would do nothing.`, true);
      if (probe.needs.length) return { needs: probe.needs };
    }

    const out = begin(v);
    const { pub, priv } = out;
    const me = P(out, v.me);
    me.stardust -= cost;
    if (from === 'offer') priv.offer = null;
    else priv[from] = priv[from].filter(x => x !== uid);
    const d = priv.cards[uid];
    place(out, v.me, uid, d, def, base);
    if (mine) pub.combo = (pub.combo || 0) + 1;
    // Each card you play on your turn charges the Battle Bar a little.
    const perCard = mine ? Number(pub.balance.battle_per_card) || 0 : 0;
    if (perCard) priv.battle = clamp(priv.battle + perCard, 0, 100);
    const how = from === 'offer' ? ' with Reflex, for free' : !mine ? ' (Reflex)' : '';
    const where = base ? ` on ${base === v.me ? 'their own base' : P(out, base).name + "'s base"}` : '';
    log(pub, `${me.name} plays ${def.name}${where}${how}${cost ? ` for ${cost} Stardust` : ''}.${mine ? ` Combo ×${fmt(Auto.comboMult({ combo: pub.combo, balance: pub.balance }))}${perCard ? `, +${perCard}% Battle` : ''}.` : ''}`);
    if (base && base !== v.me) fx(pub, { kind: 'shoot', from: { player: v.me }, to: { player: base }, colour: '#ff6b7a', power: 5 });
    if (def.card_type === 'nova') fx(pub, { kind: 'nova', card: uid, def: d, by: v.me, signature: !!def.signature_of });
    fx(pub, { kind: 'play', card: uid, def: d, by: v.me, from: from === 'offer' ? 'offer' : 'hand', colour: colourOf(def) });
    // Shop boosts for shards: Shard Enhancer (+20%) and Shard Longevity (no time limit).
    let vv = v;
    if (def.card_type === 'shard' && Auto.has(def) && ((priv.enhance || 0) > 0 || (priv.longevity || 0) > 0)) {
      const enh = (priv.enhance || 0) > 0, lon = (priv.longevity || 0) > 0;
      const boosted = { ...def, auto: Auto.cleanList(def.auto).map(e => e.do === 'bar' ? { ...e, amount: e.amount + (enh ? 20 : 0), duration: lon ? 'permanent' : e.duration }
        : e.do === 'shard_duration' ? { ...e, amount: e.amount + (enh ? 1 : 0) } : e) };
      vv = { ...v, defs: { ...v.defs, [d]: boosted } };
      if (enh) { priv.enhance -= 1; log(pub, 'Shard Enhancer: +20% on this shard.'); }
      if (lon) { priv.longevity -= 1; log(pub, 'Shard Longevity: this shard has no time limit.'); }
    }
    if (Auto.has(def)) {
      const r = runAuto(vv, pub, priv, uid, 'play', opts.choices || {});
      out.ops.push(...r.ops);
    } else if (def.text && !rulesOnly(def)) log(pub, `${def.name} isn't automated: apply it by hand ("${def.text.replace(/\*\(|\)\*/g, '').slice(0, 120)}").`);
    if (mine && priv.extender === pub.turnNo) out.ops.push({ op: 'draw', n: 1, temp: true });
    return finish(v, out);
  }

  // Puts a card from your hidden cards onto the table, or into your discard.
  function place(out, me, uid, d, def, base) {
    const { pub, priv } = out, p = pub.players[me];
    delete priv.cards[uid];
    pub.cards[uid] = { uid, def: d, owner: me };
    const isUnit = def.card_type === 'astral' || def.card_type === 'token';
    const fade = kwNum(def, 'fading');
    if (isUnit) { Object.assign(pub.cards[uid], { str: def.strength || 0, max: def.strength || 0, temp: 0, exhausted: !hasKeyword(def, 'warp') }); p.units.push(uid); }
    else if (def.card_type === 'artifact') { pub.cards[uid].exhausted = true; p.artifacts.push(uid); }
    else if (isBaseCard(def)) {
      const at = base && pub.players[base] ? base : me;
      Object.assign(pub.cards[uid], { base: at, exhausted: true });
      effectsOf(pub.players[at]).push(uid);
    }
    else p.discard.push(uid);
    if (fade && (isUnit || def.card_type === 'artifact' || isBaseCard(def))) pub.cards[uid].fade = fade;
    p.hand = priv.hand.length; p.shards = priv.shards.length;
  }

  // ---------- the Hidden slot ----------
  // A card hidden on one of your turns can be revealed from your next
  // turn on, at any moment. A Trap can also be revealed when you're attacked.
  function canReveal(v, pid = v.me) {
    const p = P(v, pid);
    return !!p.hidden && (p.turns || 0) > (p.hiddenAt ?? 0);
  }
  const hiddenDef = v => (v.priv.hidden ? defOf(v, v.priv.hidden) : null);

  // pay: { discard: uid } or { shard: uid }. Cloaked and Trap cards hide free.
  function hide(v, uid, pay = {}, opts = {}) {
    pendingBlock(v);
    if (!v.priv.hand.includes(uid)) throw new GameError("That card isn't in your hand.");
    if (v.priv.hidden) throw new GameError('Your Hidden slot already has a card. Reveal it first.');
    if (!isMyTurn(v) && !opts.force) throw new GameError('You can hide a card on your own turn.', true);
    const d = defOf(v, uid);
    const free = hasKeyword(d, 'cloaked') || hasKeyword(d, 'trap');
    const credit = !free && (v.priv.hiddenCredit || 0) > 0;
    if (!free && !credit && !pay.discard && !pay.shard && !opts.force) return { needsPay: true };
    const out = begin(v);
    const { pub, priv } = out, me = P(out, v.me);
    priv.hand = priv.hand.filter(x => x !== uid);
    priv.hidden = uid; me.hidden = true; me.hiddenAt = me.turns || 0;
    let how = free ? ' for free' : opts.force ? ' (sandbox)' : '';
    if (credit) { priv.hiddenCredit -= 1; how = ', paid by the Shop'; }
    else if (!free && (pay.discard || pay.shard)) {
      const x = pay.discard || pay.shard, list = pay.discard ? 'hand' : 'shards';
      if (x === uid || !priv[list].includes(x)) throw new GameError('Choose another card to pay with.');
      priv[list] = priv[list].filter(y => y !== x);
      pub.cards[x] = { uid: x, def: priv.cards[x], owner: v.me }; me.discard.push(x);
      how = pay.discard ? `, discarding ${v.defs[priv.cards[x]].name}` : `, spending a ${v.defs[priv.cards[x]].name} shard`;
      delete priv.cards[x];
    }
    me.hand = priv.hand.length; me.shards = priv.shards.length;
    log(pub, `${me.name} hides a card face down${how}.`);
    fx(pub, { kind: 'burst', at: { player: v.me }, colour: '#9b7bff' });
    return finish(v, out);
  }

  // Reveal your hidden card. Units and artifacts land on the table; spells
  // resolve. "When revealed" automations run (and "when played" ones for spells).
  function reveal(v, opts = {}) {
    if (!v.priv.hidden) throw new GameError('Your Hidden slot is empty.');
    const d = hiddenDef(v);
    const trapNow = opts.during && (hasKeyword(d, 'trap') || hasKeyword(d, 'parry'));
    if (!canReveal(v) && !trapNow && !opts.force) throw new GameError('A hidden card can be revealed from your next turn on.', true);
    const triggers = ['astral', 'artifact', 'token', 'upgrade', 'downgrade'].includes(d.card_type) ? ['reveal'] : ['reveal', 'play'];
    let base = null;
    if (isBaseCard(d)) {
      const opts2 = d.card_type === 'upgrade' ? [v.me] : alive(v.pub).filter(p => p !== v.me);
      const asked = opts.choices && opts.choices.base;
      if (asked && opts2.includes(asked)) base = asked;
      else if (opts2.length === 1) base = opts2[0];
      else if (opts2.length) return { needs: [{ index: 'base', kind: 'player', text: `Choose whose base ${d.name} goes on.`, options: opts2.map(p => ({ id: p, label: v.pub.players[p].name })) }] };
    }
    for (const trig of triggers) {
      if (!Auto.cleanList(d.auto).some(e => e.when === trig)) continue;
      const probe = Auto.run(combine(v), v.defs, v.me, v.priv.hidden, trig, opts.choices || {});
      if (probe.needs.length) return { needs: probe.needs };
    }
    const out = begin(v);
    const { pub, priv } = out, me = P(out, v.me), uid = priv.hidden;
    priv.hidden = null; me.hidden = false; delete me.hiddenAt;
    place(out, v.me, uid, priv.cards[uid], d, base);
    log(pub, `${me.name} reveals ${d.name}!${base && base !== v.me ? ` It goes on ${P(out, base).name}'s base.` : ''}`);
    fx(pub, { kind: 'reveal', card: uid, def: pub.cards[uid] ? pub.cards[uid].def : null, by: v.me, colour: colourOf(d), trap: hasKeyword(d, 'trap'), parry: hasKeyword(d, 'parry'), during: !!opts.during });
    for (const trig of triggers) {
      if (!Auto.cleanList(d.auto).some(e => e.when === trig)) continue;
      const r = runAuto(v, pub, priv, uid, trig, opts.choices || {});
      out.ops.push(...r.ops);
    }
    if (!Auto.has(d) && d.text && !rulesOnly(d)) log(pub, `${d.name} isn't automated: apply it by hand.`);
    return opts.raw ? out : finish(v, out);
  }

  // A Nova from a block that you keep instead of Reflex-playing it.
  function keepOffer(v) {
    if (!v.priv.offer) throw new GameError('There is no Nova waiting.');
    const out = begin(v);
    out.priv.hand.push(out.priv.offer);
    out.priv.offer = null;
    P(out, v.me).hand = out.priv.hand.length;
    log(out.pub, `${P(v, v.me).name} keeps their Nova in hand.`);
    return finish(v, out);
  }

  function sell(v, uid) {
    pendingBlock(v);
    if (!v.priv.hand.includes(uid)) throw new GameError("That card isn't in your hand.");
    const def = defOf(v, uid);
    const gain = roundBy(costOf(v, def) * v.pub.balance.sell_pct / 100, v.pub);
    const out = begin(v);
    const me = P(out, v.me);
    out.priv.hand = out.priv.hand.filter(x => x !== uid);
    out.pub.cards[uid] = { uid, def: out.priv.cards[uid], owner: v.me };
    delete out.priv.cards[uid];
    me.discard.push(uid);
    me.hand = out.priv.hand.length;
    me.stardust += gain;
    log(out.pub, `${me.name} sells ${def.name} for ${gain} Stardust.`);
    return finish(v, out);
  }

  // ---------- attacks ----------
  // Attacks from units in the Forge while it is the Star Cannon deal ×1.2
  // and are loaded instead of landing: the cannon fires at the end of the round.
  function attackPreview(v, attackers, target) {
    const pub = v.pub, B = pub.balance;
    const units = attackers.map(u => pub.cards[u]).filter(Boolean);
    const cost = B.attack_cost + B.attack_extra_unit * Math.max(0, units.length - 1);
    const myForge = forgeOf(P(v, v.me));
    // While the Forge is the Star Cannon, only units in the Forge load the
    // cannon; units at your base in the same attack hit right away.
    const cannon = forgeMode(pub).mode === 'cannon' && attackers.some(u => myForge.includes(u));
    const loaders = cannon ? units.filter(c => myForge.includes(c.uid)) : [];
    const hitters = cannon ? units.filter(c => !myForge.includes(c.uid)) : units;
    const cm = comboOf(pub), mod = activeMod(pub), dm = mod && mod.damage && mod.damage !== 1 ? mod.damage : 1;
    const comboText = ` × combo ${fmt(cm)} (${pub.combo || 0} card${pub.combo === 1 ? '' : 's'})${dm !== 1 ? ` × ${mod.name} ${dm}` : ''}`;
    const sumOf = (list, mult) => list.reduce((t, c) => t + Math.max(0, c.str) * mult, 0);
    const line = (list, mult) => {
      const base = sumOf(list, mult), raw = base * cm * dm, dmg = roundBy(raw, pub);
      const names = list.map(c => `${v.defs[c.def].name} ${c.str}${mult !== 1 ? ` × cannon ${mult}` : ''}`).join(' + ');
      return { dmg, text: `${names}${list.length > 1 || mult !== 1 ? ` = ${fmt(base)}` : ''}${comboText} = ${fmt(raw)} → ${dmg} damage` };
    };
    const now = hitters.length ? line(hitters, 1) : null, load = loaders.length ? line(loaders, B.cannon_mult) : null;
    const damage = (now ? now.dmg : 0) + (load ? load.dmg : 0);
    const text = !units.length ? '' : now && load ? `${now.text} now, and ${load.text} loaded into the Star Cannon`
      : load ? `${load.text}, loaded into the Star Cannon` : now.text;
    let problem = null;
    if (pub.pending) problem = `Waiting for ${pub.players[pub.pending.defender].name} to answer the attack.`;
    else if (!isMyTurn(v)) problem = "It isn't your turn.";
    else if (!units.length) problem = 'Choose at least one of your units.';
    else if (units.some(c => c.owner !== v.me)) problem = 'You can only attack with your own units.';
    else if (attackers.some(u => !onBoard(pub, u))) problem = 'You can only attack with units on the table.';
    else if (units.some(c => c.exhausted)) problem = 'An exhausted unit can\'t attack. Units ready at the start of your turn.';
    else if ((P(v, v.me).statuses || []).some(st => st.effect === 'no_attack')) problem = `You can't attack this turn (${P(v, v.me).statuses.find(st => st.effect === 'no_attack').from}).`;
    else if (v.priv.battle < cost) problem = `This attack costs ${cost}% Battle Bar; you have ${v.priv.battle}%.`;
    else if (target && target.player === v.me) problem = "You can't attack your own Pilot.";
    else if (target && target.player && P(v, target.player).out) problem = 'That Pilot is already down.';
    else if (target && target.player && guardsOf(v, target.player).length) problem = `${P(v, target.player).name} has a Guard unit (${guardsOf(v, target.player).map(u => v.defs[pub.cards[u].def].name).join(', ')}): defeat it before attacking their Pilot.`;
    else if (target && target.player && attackers.some(u => !myForge.includes(u))) {
      const away = units.filter(c => !myForge.includes(c.uid)).map(c => v.defs[c.def].name);
      problem = `Only units in the middle can attack Pilots. Move ${away.join(' and ')} to the middle first, or attack a unit in the middle.`;
    }
    else if (target && target.card && !canBeAttacked(v, target.card)) {
      const tc = pub.cards[target.card];
      problem = `${v.defs[tc.def].name} is safe at ${pub.players[tc.owner].name}'s base: only units in the middle (and Guard units) can be attacked.`;
    }
    return { cost, damage, now: now ? now.dmg : 0, loaded: load ? load.dmg : 0, text, problem, cannon, cm, dm };
  }

  // Units at their owner's base are safe from attacks, except Guard units
  // (they stand in front of the Pilot). Units in the middle can be attacked.
  function canBeAttacked(v, uid) {
    const c = v.pub.cards[uid];
    if (!c || c.str === undefined) return false;
    return forgeOf(v.pub.players[c.owner]).includes(uid) || hasKeyword(v.defs[c.def], 'guard');
  }
  // Pilots can only be attacked by units in the middle.
  const canHitPilots = (v, attackers) => attackers.length > 0 && attackers.every(u => forgeOf(P(v, v.me)).includes(u));
  const guardsOf = (v, pid) => boardOf(P(v, pid)).filter(u => v.pub.cards[u] && hasKeyword(v.defs[v.pub.cards[u].def], 'guard'));
  const HARD = /own Pilot|already down|isn't your turn|own units|at least one|Waiting for|on the table/;
  function attack(v, attackers, target, opts = {}) {
    const pv = attackPreview(v, attackers, target);
    if (pv.problem && (!opts.force || HARD.test(pv.problem))) throw new GameError(pv.problem, !HARD.test(pv.problem));
    const out = begin(v);
    const { pub, priv } = out;
    const me = P(out, v.me);
    const defender = target.player || (pub.cards[target.card] && pub.cards[target.card].owner);
    if (!defender || (target.card && !onBoard(pub, target.card))) throw new GameError('That unit is no longer on the table.');
    priv.battle = clamp(priv.battle - pv.cost, 0, 100);
    attackers.forEach(u => { pub.cards[u].exhausted = true; });
    const names = attackers.map(u => v.defs[pub.cards[u].def].name).join(' and ');
    math(pub, me.name, `Attack: ${pv.text} (cost ${pv.cost}% Battle Bar)`);
    const shot = { id: 'a' + Date.now().toString(36) + rnd(1e6).toString(36), by: v.me, attackers: [...attackers], target, cm: pv.cm, dm: pv.dm, cannon: pv.cannon, names };
    const tname = target.player ? P(out, target.player).name : v.defs[pub.cards[target.card].def].name;
    const myForge0 = forgeOf(P(v, v.me));
    const loading = pv.cannon ? attackers.filter(u => myForge0.includes(u)) : [];
    const hitting = attackers.filter(u => !loading.includes(u));
    if (hitting.length) fx(pub, { kind: 'shoot', from: { card: hitting[0] }, attackers: hitting, to: target, colour: '#ff8a5c', power: pv.now });
    if (loading.length) fx(pub, { kind: 'shoot', from: { card: loading[0] }, attackers: loading, to: { forge: true }, colour: '#ffc85c', power: pv.loaded });
    // A defender with a hidden card gets 30 seconds to answer first.
    if (defender !== v.me && P(out, defender).hidden && !P(out, defender).out) {
      pub.pending = { ...shot, defender, expires: Date.now() + RESPONSE_MS };
      log(pub, `${me.name} attacks ${tname} with ${names}. ${P(out, defender).name} may answer with their hidden card…`);
      return finish(v, out);
    }
    log(pub, `${me.name} attacks ${tname} with ${names}.`);
    land(v, out, shot);
    return finish(v, out);
  }

  // Is this unit still on the table (at a base or in the Forge)?
  function onBoard(pub, uid) {
    const c = pub.cards[uid];
    if (!c || c.str === undefined || !pub.players[c.owner]) return false;
    const p = pub.players[c.owner];
    return p.units.includes(uid) || forgeOf(p).includes(uid);
  }

  // Damage of an attack from its attackers' Strength right now (a Trap may have changed it).
  function damageNow(v, pub, shot) {
    const B = pub.balance;
    const myForge = forgeOf(pub.players[shot.by]);
    const alive = shot.attackers.filter(u => onBoard(pub, u));
    const hitting = alive.filter(u => !(shot.blocked || []).includes(u));
    const base = hitting.reduce((t, u) => t + Math.max(0, pub.cards[u].str) * (shot.cannon && myForge.includes(u) ? B.cannon_mult : 1), 0);
    if (!base && !hitting.length) return { amount: 0, alive, hitting };
    const keep = 1 - Math.min(100, shot.parry || 0) / 100;
    const raw = base * (shot.cm || 1) * (shot.dm || 1);
    const amount = roundBy(raw * keep, pub);
    if (shot.parry) math(pub, pub.players[shot.defender || shot.by].name, `Parry ${shot.parry}%: ${fmt(raw)} × ${fmt(keep)} = ${fmt(raw * keep)} → ${amount} damage`);
    return { amount, alive, hitting };
  }

  function defeatUnit(v, pub, uid, by) {
    const B = pub.balance, c = pub.cards[uid]; if (!c) return;
    const owner = pub.players[c.owner];
    owner.units = owner.units.filter(x => x !== uid); owner.forge = forgeOf(owner).filter(x => x !== uid);
    const d = v.defs[c.def];
    if (d && d.card_type === 'token') delete pub.cards[uid];
    else { owner.discard.push(uid); delete c.str; delete c.max; delete c.temp; delete c.exhausted; delete c.fade; delete c.rogueOffer; }
    log(pub, `${d ? d.name : 'A unit'} is defeated.`);
    if (d && d.card_type !== 'token' && Auto.cleanList(d.auto).some(e => e.when === 'defeated')) (pub.triggers = pub.triggers || []).push({ uid, owner: c.owner, when: 'defeated' });
    fx(pub, { kind: 'shatter', card: uid, colour: '#ff6b7a' });
    if (by && by !== c.owner && pub.players[by]) { pub.players[by].stardust += B.defeat_unit; log(pub, `${pub.players[by].name} gains ${B.defeat_unit} Stardust.`); }
  }

  // The attack lands now, or is loaded into the Star Cannon. In a mixed
  // attack during cannon rounds, the Forge units load the cannon and the
  // units at the base hit now.
  function land(v, out, shot) {
    if (shot.cannon && !shot.split) {
      const myForge = forgeOf(out.pub.players[shot.by]);
      const loaders = shot.attackers.filter(u => myForge.includes(u)), hitters = shot.attackers.filter(u => !myForge.includes(u));
      const names = list => list.map(u => out.pub.cards[u] ? v.defs[out.pub.cards[u].def].name : 'a unit').join(' and ');
      if (hitters.length) landOne(v, out, { ...shot, attackers: hitters, cannon: false, split: true, names: names(hitters) });
      if (loaders.length) landOne(v, out, { ...shot, attackers: loaders, cannon: true, split: true, names: names(loaders) });
      return;
    }
    landOne(v, out, shot);
  }
  function landOne(v, out, shot) {
    const pub = out.pub;
    const { amount, alive, hitting } = damageNow(v, pub, shot);
    if (!alive.length) { log(pub, 'The attackers are gone, so the attack fizzles.'); return; }
    if (!hitting.length || (shot.parry || 0) >= 100) {
      log(pub, 'The attack is parried completely.');
      fx(pub, { kind: 'block', at: shot.target.player ? { player: shot.target.player } : { card: shot.target.card } });
      return;
    }
    const tname = shot.target.player ? pub.players[shot.target.player].name : pub.cards[shot.target.card] ? v.defs[pub.cards[shot.target.card].def].name : 'the target';
    if (shot.cannon) {
      pub.cannon = pub.cannon || [];
      pub.cannon.push({ id: shot.id, by: shot.by, target: shot.target, amount, names: shot.names });
      log(pub, `${shot.names} load${alive.length === 1 ? 's' : ''} ${amount} damage into the Star Cannon, aimed at ${tname}. It fires at the end of the round.`);
      return;
    }
    if (shot.target.player) {
      out.ops.push({ op: 'hit', target: shot.target.player, amount, attack: true, source: shot.names });
      return;
    }
    const d = pub.cards[shot.target.card];
    if (!onBoard(pub, shot.target.card)) { log(pub, `${tname} is gone, so the attack fizzles.`); return; }
    const back = Math.max(0, d.str);
    const first = pub.cards[hitting[0]];
    log(pub, `${shot.names} deal${alive.length === 1 ? 's' : ''} ${amount} damage to ${tname}, and ${tname} hits back for ${back}.`);
    d.str -= amount;
    fx(pub, { kind: 'num', at: { card: shot.target.card }, text: '-' + amount });
    first.str -= back;
    if (back) fx(pub, { kind: 'num', at: { card: first.uid }, text: '-' + back });
    if (d.str <= 0) defeatUnit(v, pub, shot.target.card, shot.by);
    if (first.str <= 0) defeatUnit(v, pub, first.uid, d.owner);
  }

  // The defender answers: reveal their hidden card first, or let it through.
  function respond(v, doReveal, opts = {}) {
    const pd = v.pub.pending;
    if (!pd || pd.defender !== v.me) throw new GameError('There is no attack on you to answer.');
    let out;
    if (doReveal) {
      const r = reveal(v, { ...opts, during: true, raw: true });
      if (r.needs) return r;
      out = r;
    } else {
      out = begin(v);
      log(out.pub, `${P(v, v.me).name} lets the attack through.`);
    }
    settle(v, out);
    return finish(v, out);
  }
  // Anyone can settle an attack once the 30 seconds are up.
  function resolvePending(v, opts = {}) {
    const pd = v.pub.pending;
    if (!pd) throw new GameError('There is no attack waiting.');
    const left = pd.expires - Date.now();
    if (left > 0 && v.me !== pd.defender && !opts.force) throw new GameError(`${P(v, pd.defender).name} still has ${Math.ceil(left / 1000)} seconds to answer.`, true);
    const out = begin(v);
    log(out.pub, `${P(v, pd.defender).name} didn't answer, so the attack goes through.`);
    settle(v, out);
    return finish(v, out);
  }
  function settle(v, out) {
    const pd = out.pub.pending;
    out.pub.pending = null;
    if (!pd) return;
    if (pd.cancelled) { log(out.pub, 'The attack is cancelled.'); fx(out.pub, { kind: 'block', at: pd.target.player ? { player: pd.target.player } : { card: pd.target.card } }); return; }
    land(v, out, pd);
  }

  // ---------- the Star Cannon ----------
  // Sacrifice a shard to make one of your loaded shots ×1.2.
  function boostShot(v, shotId, shard) {
    const shot = (v.pub.cannon || []).find(x => x.id === shotId);
    if (!shot || shot.by !== v.me) throw new GameError('That shot is not yours.');
    if (!v.priv.shards.includes(shard)) throw new GameError("That shard isn't yours any more.");
    const out = begin(v);
    const { pub, priv } = out, me = P(out, v.me), B = pub.balance;
    priv.shards = priv.shards.filter(x => x !== shard);
    pub.cards[shard] = { uid: shard, def: priv.cards[shard], owner: v.me }; delete priv.cards[shard];
    me.discard.push(shard); me.shards = priv.shards.length;
    const s2 = pub.cannon.find(x => x.id === shotId);
    const before = s2.amount;
    s2.amount = roundBy(before * B.cannon_shard_mult, pub);
    math(pub, me.name, `Star Cannon boost: ${before} × ${B.cannon_shard_mult} = ${fmt(before * B.cannon_shard_mult)} → ${s2.amount} damage`);
    log(pub, `${me.name} sacrifices a shard: their Star Cannon shot grows to ${s2.amount} damage.`);
    fx(pub, { kind: 'boost', by: v.me });
    return finish(v, out);
  }
  function fireCannon(v, out) {
    const pub = out.pub;
    log(pub, 'The Star Cannon fires!');
    for (const shot of pub.cannon) {
      fx(pub, { kind: 'shoot', from: { forge: true }, to: shot.target, colour: '#ffc85c', big: true, swerve: true, power: shot.amount });
      if (shot.target.player) {
        if (pub.players[shot.target.player].out) continue;
        out.ops.push({ op: 'hit', target: shot.target.player, amount: shot.amount, attack: true, source: 'the Star Cannon' });
      } else {
        const d = pub.cards[shot.target.card];
        if (!onBoard(pub, shot.target.card)) { log(pub, 'A Star Cannon shot finds no target.'); continue; }
        d.str -= shot.amount;
        fx(pub, { kind: 'num', at: { card: shot.target.card }, text: '-' + shot.amount });
        log(pub, `The Star Cannon hits ${v.defs[d.def].name} for ${shot.amount}.`);
        if (d.str <= 0) defeatUnit(v, pub, shot.target.card, shot.by);
      }
    }
    pub.cannon = [];
  }

  // ---------- the Shop ----------
  function shopAccess(v) {
    const fm = forgeMode(v.pub);
    return fm.mode === 'shop' && (forgeOf(P(v, v.me)).length > 0 || (v.priv.visionUntil ?? -1) >= fm.index);
  }
  // Rolls your private offers for this round (once per round).
  function shopOpen(v) {
    pendingBlock(v);
    if (!isMyTurn(v)) throw new GameError('You can shop on your own turn.');
    if (forgeMode(v.pub).mode !== 'shop') throw new GameError('The Forge is the Star Cannon right now.');
    if (!shopAccess(v)) throw new GameError('Send a unit into the Forge to use the Shop.');
    if (v.priv.shop && v.priv.shop.round === v.pub.round) return null;
    const out = begin(v);
    const { pub, priv } = out;
    const items = (pub.shopItems || Data.DEFAULTS.shop).filter(i => i.enabled !== false && (Number(i.weight) || 0) > 0);
    const n = pub.balance.shop_offers || 4, picks = [];
    let pool = items.slice();
    for (let k = 0; k < n && items.length; k++) {
      if (!pool.length) pool = items.slice();
      let r = Math.random() * pool.reduce((t, i) => t + Number(i.weight), 0), pick = pool[0];
      for (const i of pool) { r -= Number(i.weight); if (r <= 0) { pick = i; break; } }
      picks.push(pick);
      if (!pick.deckCard) pool = pool.filter(i => i !== pick);
    }
    priv.shop = { round: pub.round, bought: [], offers: picks.map(i => i.deckCard ? { item: i.id, name: i.name, text: i.text, deck: true } : { item: i.id, name: i.name, text: i.text, price: Number(i.price) || 0 }) };
    const slots = priv.shop.offers.map((o, k) => (o.deck ? k : -1)).filter(k => k >= 0);
    if (slots.length) out.ops.push({ op: 'shop_deck', slots });
    log(pub, `${P(out, v.me).name} browses the Shop.`);
    return finish(v, out);
  }
  function offerPrice(v, o) { return o.deck ? (o.def ? costOf(v, v.defs[o.def]) : 0) : o.price; }
  function buy(v, idx, opts = {}) {
    pendingBlock(v);
    const shop = v.priv.shop;
    if (!isMyTurn(v)) throw new GameError('You can shop on your own turn.');
    if (!shop || shop.round !== v.pub.round) throw new GameError('Open the Shop first.');
    if (!shopAccess(v) && !opts.force) throw new GameError('Send a unit into the Forge to use the Shop.', true);
    const o = shop.offers[idx];
    if (!o || o.empty) throw new GameError('There is nothing to buy there.');
    if (shop.bought.includes(idx)) throw new GameError('You already bought that.');
    const price = offerPrice(v, o);
    if (P(v, v.me).stardust < price && !opts.force) throw new GameError(`${o.name} costs ${price} Stardust; you have ${P(v, v.me).stardust}.`, true);
    const out = begin(v);
    const { pub, priv } = out, me = P(out, v.me);
    me.stardust -= price;
    priv.shop.bought.push(idx);
    let note = '';
    switch (o.item) {
      case 'draw': out.ops.push({ op: 'draw', n: 1 }); break;
      case 'hidden': priv.hiddenCredit = (priv.hiddenCredit || 0) + 1; note = ' Your next hidden card is free.'; break;
      case 'vision': priv.visionUntil = forgeMode(pub).index + 2; note = ' They can use the next Shop without a unit in the Forge.'; break;
      case 'shard_enhancer': priv.enhance = (priv.enhance || 0) + 1; note = ' Their next Rage or Wisdom shard is stronger.'; break;
      case 'shard_longevity': priv.longevity = (priv.longevity || 0) + 1; note = ' Their next shard has no time limit.'; break;
      case 'combo_extender': priv.extender = pub.turnNo; note = ' They draw a card after each card they play this turn.'; break;
      case 'battle_cell': priv.battle = clamp(priv.battle + 25, 0, 100); note = ' +25% Battle Bar.'; break;
      case 'shield_cell': priv.shield = clamp(priv.shield + 25, 0, 100); note = ' +25% Shield Bar.'; break;
      case 'hull_patch': { const was = me.hp; me.hp = Math.min(pub.balance.pilot_hp, me.hp + 4); note = ` Their Pilot heals ${me.hp - was} HP.`; fx(pub, { kind: 'num', at: { player: v.me }, text: `+${me.hp - was} HP` }); break; }
      case 'shard_cache': out.ops.push({ op: 'draw_shared', n: 1 }); break;
      case 'reboot': for (const uid of boardOf(me)) if (pub.cards[uid]) pub.cards[uid].exhausted = false; note = ' Their units are ready again.'; break;
      default:
        if (o.deck) out.ops.push({ op: 'take', uid: o.uid });
        else note = ` (${o.name} isn't automated: apply it by hand.)`;
    }
    log(pub, `${me.name} buys ${o.deck ? 'a card from their deck' : o.name} for ${price} Stardust.${note}`);
    fx(pub, { kind: 'crate', by: v.me });
    return finish(v, out);
  }

  // ---------- moving units to the Forge and back ----------
  // where: 'forge' or 'base'. Moving exhausts the unit.
  function move(v, uid, where, opts = {}) {
    const c = v.pub.cards[uid], me0 = P(v, v.me);
    if (!c || c.owner !== v.me || c.str === undefined) throw new GameError('You can only move your own units.');
    const inForge = forgeOf(me0).includes(uid);
    if ((where === 'forge') === inForge) throw new GameError(where === 'forge' ? 'That unit is already in the Forge.' : 'That unit is already at your base.');
    pendingBlock(v);
    if (!opts.force) {
      if (!isMyTurn(v)) throw new GameError("You can move units on your own turn.", true);
      if (c.exhausted) throw new GameError('An exhausted unit can\'t move. Units ready at the start of your turn.', true);
    }
    const out = begin(v);
    const me = P(out, v.me), d = v.defs[c.def];
    if (where === 'forge') { me.units = me.units.filter(x => x !== uid); forgeOf(me).push(uid); }
    else { me.forge = forgeOf(me).filter(x => x !== uid); me.units.push(uid); }
    out.pub.cards[uid].exhausted = true;
    if (where === 'forge' && hasKeyword(d, 'rogue')) out.pub.cards[uid].rogueOffer = { when: 'enter_forge', turnNo: out.pub.turnNo };
    else delete out.pub.cards[uid].rogueOffer;
    log(out.pub, `${me.name} moves ${d.name} ${where === 'forge' ? 'into the Forge' : 'back to their base'}.`);
    fx(out.pub, { kind: 'play', card: uid, colour: '#ffc85c' });
    return finish(v, out);
  }

  // ---------- Spend and Rogue ----------
  // [Spend]: exhaust one of your cards on the table to use its effect.
  // "[Spend] 10:" costs 10 Stardust too.
  function spendPrice(def) { return kwNum(def, 'spend') || 0; }
  function canSpend(v, uid) {
    const c = v.pub.cards[uid], d = c && v.defs[c.def];
    return !!(d && c.owner === v.me && hasKeyword(d, 'spend') && !c.exhausted);
  }
  function spend(v, uid, opts = {}) {
    pendingBlock(v);
    const c = v.pub.cards[uid], d = c && v.defs[c.def];
    if (!d || c.owner !== v.me || !hasKeyword(d, 'spend')) throw new GameError("You can only Spend your own cards that have [Spend].");
    const onTable = boardOf(P(v, v.me)).includes(uid) || P(v, v.me).artifacts.includes(uid) || v.pub.seats.some(p => effectsOf(P(v, p)).includes(uid));
    if (!onTable) throw new GameError('That card is not on the table.');
    if (!opts.force) {
      if (!isMyTurn(v)) throw new GameError('You can Spend cards on your own turn.', true);
      if (c.exhausted) throw new GameError(`${d.name} is exhausted. It readies at the start of your turn.`, true);
    }
    const price = spendPrice(d);
    if (P(v, v.me).stardust < price && !opts.force) throw new GameError(`Spending ${d.name} costs ${price} Stardust; you have ${P(v, v.me).stardust}.`, true);
    const has = Auto.cleanList(d.auto).some(e => e.when === 'spend');
    if (has) {
      const probe = Auto.run(combine(v), v.defs, v.me, uid, 'spend', opts.choices || {});
      if (probe.empty.length && !opts.force) throw new GameError(`${d.name} has nothing to target right now.`, true);
      if (probe.needs.length) return { needs: probe.needs };
    }
    const out = begin(v);
    const { pub, priv } = out, me = P(out, v.me);
    me.stardust = Math.max(0, me.stardust - price);
    pub.cards[uid].exhausted = true;
    log(pub, `${me.name} spends ${d.name}${price ? ` (${price} Stardust)` : ''}.`);
    fx(pub, { kind: 'play', card: uid, colour: colourOf(d) });
    if (has) out.ops.push(...runAuto(v, pub, priv, uid, 'spend', opts.choices || {}).ops);
    else log(pub, `${d.name} isn't automated: apply its Spend effect by hand.`);
    return finish(v, out);
  }
  // [Rogue]: when a Rogue unit enters the middle (or starts your turn
  // there), you may use its effect once.
  const rogueOffer = (v, uid) => { const c = v.pub.cards[uid]; return c && c.rogueOffer && c.rogueOffer.turnNo === v.pub.turnNo && c.owner === v.me && forgeOf(P(v, v.me)).includes(uid) ? c.rogueOffer : null; };
  function rogue(v, uid, use, opts = {}) {
    const offer = rogueOffer(v, uid);
    if (!offer && !opts.force) throw new GameError('That Rogue effect is not available now.', true);
    const d = v.defs[v.pub.cards[uid].def];
    const when = (offer && offer.when) || 'enter_forge';
    const has = use && Auto.cleanList(d.auto).some(e => e.when === when);
    if (has) {
      const probe = Auto.run(combine(v), v.defs, v.me, uid, when, opts.choices || {});
      if (probe.needs.length) return { needs: probe.needs };
    }
    const out = begin(v);
    const { pub, priv } = out;
    delete pub.cards[uid].rogueOffer;
    if (!use) { log(pub, `${P(out, v.me).name} doesn't use ${d.name}'s Rogue effect.`); return finish(v, out); }
    log(pub, `${P(out, v.me).name} uses ${d.name}'s Rogue effect.`);
    fx(pub, { kind: 'play', card: uid, colour: colourOf(d) });
    if (has) out.ops.push(...runAuto(v, pub, priv, uid, when, opts.choices || {}).ops);
    else log(pub, `${d.name} isn't automated: apply its Rogue effect by hand.`);
    return finish(v, out);
  }

  // ---------- sandbox tools ----------
  function tool(v, kind, args = {}) {
    const out = begin(v);
    const { pub, priv } = out;
    const me = P(out, v.me);
    const who = me.name;
    switch (kind) {
      case 'hp': { const p = P(out, args.player); p.hp = Math.round(args.value); if (p.hp > 0 && p.out && pub.status !== 'over') p.out = false; log(pub, `${who} sets ${p.name}'s HP to ${p.hp} (sandbox).`); break; }
      case 'stardust': { const p = P(out, args.player); p.stardust = Math.max(0, Math.round(args.value)); log(pub, `${who} sets ${p.name}'s Stardust to ${p.stardust} (sandbox).`); break; }
      case 'bar': { priv[args.bar] = clamp(Math.round(args.value), 0, 100); log(pub, `${who} adjusts their ${args.bar === 'shield' ? 'Shield' : 'Battle'} Bar (sandbox).`); break; }
      case 'strength': { const c = pub.cards[args.card]; if (!c || c.str === undefined) throw new GameError('That unit is gone.'); c.str = Math.round(args.value); if (args.max) c.max = c.str; log(pub, `${who} sets ${v.defs[c.def].name}'s Strength to ${c.str} (sandbox).`); break; }
      case 'exhaust': { const c = pub.cards[args.card]; if (c) c.exhausted = !c.exhausted; break; }
      case 'combo': {
        pub.combo = Math.max(0, Math.round(args.value));
        log(pub, `${who} sets the combo to ${pub.combo} card${pub.combo === 1 ? '' : 's'} (×${fmt(comboOf(pub))}) (sandbox).`);
        break;
      }
      case 'round': {
        pub.round = Math.max(1, Math.round(args.value));
        log(pub, `${who} sets the round to ${pub.round}: the Forge is ${forgeMode(pub).mode === 'shop' ? 'the Shop' : 'the Star Cannon'} (sandbox).`);
        break;
      }
      case 'forge_flip': {
        pub.forgeFlip = !pub.forgeFlip;
        const now = forgeMode(pub).mode;
        log(pub, `${who} switches the Forge to ${now === 'shop' ? 'the Shop' : 'the Star Cannon'} (sandbox).`);
        fx(pub, { kind: 'forge', text: now === 'shop' ? 'The Shop opens' : 'The Star Cannon is ready' });
        break;
      }
      case 'modifier': {
        const m = (pub.mods || []).find(x => x.id === args.id);
        pub.modifier = m ? { ...m, round: pub.round } : null;
        log(pub, m ? `${who} sets this round's modifier to ${m.name}: ${m.text} (sandbox).` : `${who} clears this round's modifier (sandbox).`);
        if (m) fx(pub, { kind: 'modifier', text: m.name, sub: m.text });
        break;
      }
      case 'cannon_clear': {
        const n = (pub.cannon || []).length;
        pub.cannon = [];
        log(pub, `${who} empties the Star Cannon (${n} shot${n === 1 ? '' : 's'} removed) (sandbox).`);
        break;
      }
      case 'ready_all': {
        for (const uid of [...boardOf(me), ...me.artifacts]) if (pub.cards[uid]) pub.cards[uid].exhausted = false;
        log(pub, `${who} readies all their units and artifacts (sandbox).`);
        break;
      }
      case 'give_card': {
        const d = v.defs[args.def];
        if (!d) throw new GameError("That card isn't in this match.");
        const uid = 'sb-' + Date.now().toString(36) + rnd(1e6).toString(36);
        priv.cards[uid] = args.def;
        (d.card_type === 'shard' ? priv.shards : priv.hand).push(uid);
        me.hand = priv.hand.length; me.shards = priv.shards.length;
        log(pub, `${who} takes a card into their hand (sandbox).`);
        break;
      }
      case 'draw_shared': out.ops.push({ op: 'draw_shared', n: 1 }); break;
      case 'to_discard': {
        const uid = args.card;
        if (pub.cards[uid]) {
          const c = pub.cards[uid], o = pub.players[c.owner], name = v.defs[c.def].name;
          removeFromTable(v, pub, uid);
          log(pub, `${who} moves ${name} to ${o.name}'s discard pile (sandbox).`);
        } else if (priv.hand.includes(uid) || priv.shards.includes(uid)) {
          const d = priv.cards[uid];
          priv.hand = priv.hand.filter(x => x !== uid); priv.shards = priv.shards.filter(x => x !== uid);
          delete priv.cards[uid];
          pub.cards[uid] = { uid, def: d, owner: v.me }; me.discard.push(uid);
          me.hand = priv.hand.length; me.shards = priv.shards.length;
          log(pub, `${who} discards ${v.defs[d].name} (sandbox).`);
        }
        break;
      }
      case 'to_hand': {
        const uid = args.card, c = pub.cards[uid];
        if (!c || c.owner !== v.me) throw new GameError('You can only return your own cards to your hand.');
        me.units = me.units.filter(x => x !== uid); me.forge = forgeOf(me).filter(x => x !== uid); me.artifacts = me.artifacts.filter(x => x !== uid); me.discard = me.discard.filter(x => x !== uid);
        for (const pid of pub.seats) pub.players[pid].effects = effectsOf(pub.players[pid]).filter(x => x !== uid);
        if (v.defs[c.def].card_type === 'token') { delete pub.cards[uid]; log(pub, `${who}'s token leaves the table.`); break; }
        priv.cards[uid] = c.def; delete pub.cards[uid];
        (v.defs[c.def].card_type === 'shard' ? priv.shards : priv.hand).push(uid);
        me.hand = priv.hand.length; me.shards = priv.shards.length;
        log(pub, `${who} returns ${v.defs[c.def].name} to their hand (sandbox).`);
        break;
      }
      case 'token': {
        const d = v.defs[args.def];
        if (!d) throw new GameError('That token is missing.');
        const uid = 'tok-' + Math.random().toString(36).slice(2, 9);
        pub.cards[uid] = { uid, def: args.def, owner: v.me, str: d.strength || 0, max: d.strength || 0, temp: 0, exhausted: !hasKeyword(d, 'warp') };
        me.units.push(uid);
        log(pub, `${who} makes a ${d.name} token (sandbox).`);
        break;
      }
      case 'draw': out.ops.push({ op: 'draw', n: 1 }); log(pub, `${who} draws a card (sandbox).`); break;
      case 'concede': me.out = true; log(pub, `${who} concedes.`); if (pub.turn === v.me) { cleanupMine(priv); nextTurn(v, out, v.me); } break;
      case 'remove': { if (pub.host !== v.me) throw new GameError('Only the host can remove a player.'); const p = P(out, args.player); p.out = true; log(pub, `${who} removes ${p.name} from the match.`); if (pub.turn === args.player) nextTurn(v, out, args.player); break; }
      default: throw new GameError('Unknown tool.');
    }
    return finish(v, out);
  }

  return { canBeAttacked, canHitPilots, rulesOnly, effectsOf, isBaseCard, spend, canSpend, spendPrice, rogue, rogueOffer, guardsOf, activeMod, comboOf, forgeMode, RESPONSE_MS, canReveal, hiddenDef, hide, reveal, respond, resolvePending, boostShot, shopAccess, shopOpen, offerPrice, buy,
    move, forgeOf, boardOf, GameError, defOf, nameOf, isMyTurn, hasKeyword, costOf, combine, startTurn, endTurn, canSkip, skipTurn, housekeeping,
    mulligan, play, keepOffer, sell, attackPreview, attack, tool, alive, IDLE_MS };
})();
