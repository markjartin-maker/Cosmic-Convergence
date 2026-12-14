// Card automation. A card's `auto` is a list of effects, each
// { when, do, amount, … }. The table runs them for you (from Phase 3);
// cards without automation stay manual, as in a sandbox.
//
// Auto.run() is pure: it takes a match state and returns a new one, so
// the table can apply it straight away and undo it like any other move.
window.Auto = (() => {
  const TRIGGERS = [
    ['play', 'When played or used'],
    ['reveal', 'When revealed from the Hidden slot'],
    ['turn_start', 'At the start of your turn'],
    ['round_end', 'At the end of each round'],
    ['spend', 'When you Spend it'],
    ['enter_forge', 'When it enters the middle (Rogue)'],
    ['forge_turn', 'At the start of your turn, while in the middle (Rogue)'],
    ['defeated', 'When it is defeated (Last Light)'],
  ];
  const TRIGGER_SHORT = { play: 'When played', reveal: 'When revealed', turn_start: 'At the start of your turn', round_end: 'At the end of each round',
    spend: 'Spend', enter_forge: 'Rogue, entering the middle', forge_turn: 'Rogue, at the start of your turn in the middle', defeated: 'Last Light' };

  const TARGETS = {
    self: 'this unit',
    chosen_unit: 'a unit you choose',
    chosen_enemy_unit: 'an enemy unit you choose',
    chosen_friendly_unit: 'one of your units you choose',
    all_enemy_units: 'every enemy unit',
    all_friendly_units: 'each of your units',
    chosen_enemy_pilot: 'a rival Pilot you choose',
    chosen_rival: 'a rival you choose',
    each_rival: 'each rival',
    self_player: 'you',
    attacking_unit: 'the first unit attacking you',
    base_player: 'the player whose base it is on',
    chosen_attacker: 'an attacking unit you choose',
  };

  // What each action needs. `fields` drives the card maker's form.
  const ACTIONS = {
    bar: { label: 'Change a bar', fields: ['amount', 'bar', 'duration', 'combo'], def: { amount: 20, bar: 'battle', duration: 'permanent', combo: false } },
    stardust: { label: 'Gain Stardust', fields: ['amount', 'combo'], def: { amount: 10, combo: true } },
    draw: { label: 'Draw cards', fields: ['amount', 'from'], def: { amount: 1, from: 'deck' } },
    heal: { label: 'Heal your Pilot', fields: ['amount'], def: { amount: 5 } },
    combo: { label: 'Add to your combo', fields: ['amount'], def: { amount: 1 } },
    strength: { label: 'Change Strength', fields: ['amount', 'target', 'duration'], def: { amount: 2, target: 'chosen_friendly_unit', duration: 'turn' },
      targets: ['self', 'chosen_unit', 'chosen_enemy_unit', 'chosen_friendly_unit', 'all_enemy_units', 'all_friendly_units', 'attacking_unit'] },
    damage: { label: 'Deal damage', fields: ['amount', 'target', 'combo'], def: { amount: 3, target: 'chosen_enemy_unit', combo: true },
      targets: ['chosen_unit', 'chosen_enemy_unit', 'chosen_enemy_pilot', 'all_enemy_units', 'attacking_unit', 'base_player'] },
    defeat: { label: 'Defeat a unit', fields: ['amount', 'target'], amountLabel: 'Up to Strength', def: { amount: 4, target: 'chosen_enemy_unit' },
      targets: ['chosen_unit', 'chosen_enemy_unit'] },
    token: { label: 'Make tokens', fields: ['amount', 'token'], def: { amount: 1, token: 'starter:drone' } },
    discard: { label: 'Random discard', fields: ['amount', 'target'], def: { amount: 1, target: 'chosen_rival' }, targets: ['chosen_rival', 'each_rival', 'base_player'] },
    shard_duration: { label: 'Extend a shard', fields: ['amount'], def: { amount: 1 } },
    shard_reflex: { label: 'Give a shard Reflex', fields: [], def: {} },
    cancel_attack: { label: 'Cancel the attack on you', fields: [], def: {} },
    parry: { label: 'Parry: block part of the attack', fields: ['amount'], amountLabel: 'Percent blocked', def: { amount: 50 } },
    parry_unit: { label: "Parry: block one attacker's damage", fields: ['target'], def: { target: 'chosen_attacker' }, targets: ['chosen_attacker', 'attacking_unit'] },
    status: { label: 'Give a status', fields: ['target', 'effect', 'label', 'turns'], def: { target: 'chosen_rival', effect: 'no_attack', label: '', turns: 1 },
      targets: ['chosen_rival', 'each_rival', 'self_player', 'base_player'] },
  };
  // What a status does on the table. 'none' is a reminder only.
  const STATUS_EFFECTS = {
    no_attack: "can't attack",
    none: 'reminder only (players apply it)',
  };

  const plural = (n, one, many) => n + ' ' + (Math.abs(n) === 1 ? one : (many || one + 's'));
  const signed = n => (n > 0 ? '+' : '') + n;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  // Plain English for one effect. tokenName(ref) names a token card.
  function describe(e, tokenName) {
    const n = Number(e.amount) || 0;
    const comboNote = e.combo ? ', multiplied by the combo' : '';
    const t = TARGETS[e.target] || 'a unit';
    let what;
    switch (e.do) {
      case 'bar': what = `${signed(n)}% ${e.bar === 'shield' ? 'Shield' : 'Battle'} Bar${e.duration === 'turn' ? ' this turn' : ''}${comboNote}`; break;
      case 'stardust': what = n < 0 ? `lose ${-n} Stardust` : `gain ${n} Stardust${comboNote}`; break;
      case 'draw': what = `draw ${plural(n, 'card')}${e.from === 'shared' ? ' from the shared deck' : ''}`; break;
      case 'heal': what = `your Pilot heals ${n} HP`; break;
      case 'combo': what = `add ${n} to your combo`; break;
      case 'strength': what = `${t} gets ${signed(n)} Strength${e.duration === 'turn' ? ' this turn' : ''}`; break;
      case 'damage': what = `deal ${n} damage to ${t}${comboNote}`; break;
      case 'defeat': what = `defeat ${t} with ${n} or less Strength`; break;
      case 'token': what = `make ${plural(n, (tokenName ? tokenName(e.token) : 'token') + ' token')}`; break;
      case 'discard': what = `${t} discards ${plural(n, 'random card')}`; break;
      case 'shard_duration': what = `give one of your unused shards ${plural(n, 'more turn')} of duration`; break;
      case 'shard_reflex': what = 'give one of your other shards Reflex this turn'; break;
      case 'cancel_attack': what = 'cancel the attack on you'; break;
      case 'parry': what = `block ${n}% of the attack's damage`; break;
      case 'parry_unit': what = `block the damage of ${e.target === 'attacking_unit' ? 'the first attacking unit' : 'an attacking unit you choose'}`; break;
      case 'status': {
        const turns = plural(Math.max(1, n || Number(e.turns) || 1), e.target === 'self_player' ? 'of your turns' : 'of their turns', e.target === 'self_player' ? 'of your turns' : 'of their turns');
        const eff = e.effect === 'no_attack' ? "can't attack" : `get "${e.label || 'a status'}"`;
        what = `${t} ${eff} for ${turns.replace(/^1 of (their|your) turns$/, 'their next turn').replace('their next turn', e.target === 'self_player' ? 'your next turn' : 'their next turn')}`;
        break;
      }
      default: what = 'do nothing (unknown effect)';
    }
    return `${TRIGGER_SHORT[e.when] || 'When played'}: ${what}.`;
  }

  // Remove fields an effect's action doesn't use; fill missing ones.
  function clean(e) {
    const a = ACTIONS[e.do];
    if (!a) return null;
    const out = { when: TRIGGERS.some(t => t[0] === e.when) ? e.when : 'play', do: e.do };
    for (const f of a.fields) out[f] = e[f] !== undefined && e[f] !== '' ? e[f] : a.def[f];
    if ('amount' in out) out.amount = Math.round(Number(out.amount) || 0);
    if ('combo' in out) out.combo = !!out.combo;
    if ('turns' in out) out.turns = Math.max(1, Math.min(9, Math.round(Number(out.turns) || 1)));
    if ('label' in out) out.label = String(out.label || '').slice(0, 40);
    if ('effect' in out && !STATUS_EFFECTS[out.effect]) out.effect = 'none';
    if (a.targets && !a.targets.includes(out.target)) out.target = a.def.target;
    return out;
  }
  const cleanList = list => (Array.isArray(list) ? list.map(clean).filter(Boolean) : []);
  const has = card => !!(card && Array.isArray(card.auto) && card.auto.length);

  // =================================================================
  // The engine. Match state (the table will use the same shape):
  // { seed, round, turn, combo, modifier, balance,
  //   players: { [pid]: { name, hp, battle, shield, stardust, out,
  //     hand, deck, discard, shards, units, artifacts: [uid…], temps: [] } },
  //   cards: { [uid]: { uid, def, owner, str, max, temp, exhausted, duration, reflex } },
  //   shared: [uid…], log: [], math: [] }
  // =================================================================
  const copy = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function rand(s) {
    let t = (s.seed = ((s.seed >>> 0) + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function roundBy(x, mode) {
    const v = Math.round(x * 1e6) / 1e6; // 14.999999 → 15
    return mode === 'down' ? Math.floor(v) : mode === 'up' ? Math.ceil(v) : Math.round(v);
  }
  const fmt = x => String(Math.round(x * 100) / 100);
  const comboMult = s => Math.pow((s.modifier && s.modifier.combo) || s.balance.combo_mult, s.combo || 0);
  const defOf = (s, defs, uid) => defs[s.cards[uid].def];
  const nameOf = (s, defs, uid) => (defOf(s, defs, uid) || {}).name || 'a card';
  const findDef = (defs, ref) => {
    if (!ref) return null;
    if (defs[ref]) return { id: ref, def: defs[ref] };
    const key = String(ref).replace(/^starter:/, '');
    const id = Object.keys(defs).find(k => defs[k].starter_key === key);
    return id ? { id, def: defs[id] } : null;
  };
  // "You draw" / "Mika draws", "Your Pilot" / "Mika's Pilot".
  const say = (pl, verb) => (pl.name === 'You' ? 'You ' + verb.replace(/s$/, '').replace(/ie$/, 'y').replace(/^take$/, 'take') : pl.name + ' ' + verb);
  const poss = pl => (pl.name === 'You' ? 'Your' : pl.name + "'s");
  const rivals = (s, me) => Object.keys(s.players).filter(p => p !== me && !s.players[p].out);
  const unitsOf = (s, pid) => s.players[pid].units.slice();

  // Who or what an effect can pick. Returns { kind, options: [{id, label}] }.
  function candidates(s, defs, me, uid, e) {
    const unitOpt = u => ({ id: u, label: `${nameOf(s, defs, u)} (${s.players[s.cards[u].owner].name}, ${s.cards[u].str} Strength)` });
    const pilotOpt = p => ({ id: p, label: s.players[p].name });
    switch (e.do === 'shard_duration' || e.do === 'shard_reflex' ? 'shard' : e.target) {
      case 'chosen_unit': return { kind: 'unit', options: Object.keys(s.players).flatMap(p => unitsOf(s, p)).map(unitOpt) };
      case 'chosen_enemy_unit': return { kind: 'unit', options: rivals(s, me).flatMap(p => unitsOf(s, p)).map(unitOpt) };
      case 'chosen_friendly_unit': return { kind: 'unit', options: unitsOf(s, me).map(unitOpt) };
      case 'chosen_enemy_pilot': case 'chosen_rival': return { kind: 'player', options: rivals(s, me).map(pilotOpt) };
      case 'shard': return { kind: 'shard', options: s.players[me].shards.filter(x => x !== uid).map(x => ({ id: x, label: nameOf(s, defs, x) })) };
      case 'chosen_attacker': return { kind: 'unit', options: s.pending && s.pending.defender === me ? s.pending.attackers.filter(u => s.cards[u] && s.cards[u].str !== undefined && !(s.pending.blocked || []).includes(u)).map(unitOpt) : [] };
      default: return null; // no choice needed
    }
  }

  // run(state, defs, me, uid, trigger, choices) → { state, needs, log, math }
  // choices: { [effect index]: picked id }. If a choice is missing, nothing
  // changes and `needs` lists what to ask the player.
  function run(state, defs, me, uid, trigger, choices = {}) {
    const card = defOf(state, defs, uid);
    const effects = cleanList(card && card.auto).map((e, i) => ({ e, i })).filter(x => x.e.when === trigger);
    const needs = [], empty = [];
    for (const { e, i } of effects) {
      const c = candidates(state, defs, me, uid, e);
      if (c && c.options.length && choices[i] === undefined) needs.push({ index: i, kind: c.kind, text: describe(e), options: c.options });
      if (c && !c.options.length) empty.push({ index: i, kind: c.kind, text: describe(e) });
    }
    if (needs.length) return { state, needs, empty, log: [], math: [], ops: [], aimed: [] };

    const s = copy(state);
    const log = [], math = [], ops = [], aimed = [];
    // On the real table, a rival's hand and bars are hidden from you, and
    // decks live on the server: those effects become server ops instead.
    const B = s.balance, mode = B.rounding;
    const p = s.players[me];
    const cm = comboMult(s);
    const comboText = `combo ${fmt(cm)} (${plural(s.combo || 0, 'card')})`;
    const who = card.name;

    const defeat = (u, by) => {
      const cu = s.cards[u]; if (!cu) return;
      const owner = s.players[cu.owner];
      owner.units = owner.units.filter(x => x !== u);
      const d = defs[cu.def];
      if (!d || d.card_type !== 'token') { owner.discard.push(u); delete cu.str; delete cu.max; delete cu.temp; delete cu.exhausted; delete cu.fade; } else delete s.cards[u];
      log.push(`${d ? d.name : 'A unit'} is defeated.`);
      // Last Light runs on its owner's own screen (they may hold hidden cards).
      if (d && d.card_type !== 'token' && cleanList(d.auto).some(x => x.when === 'defeated')) (s.triggers = s.triggers || []).push({ uid: u, owner: cu.owner, when: 'defeated' });
      if (cu.owner !== by) { s.players[by].stardust += B.defeat_unit; log.push(`${say(s.players[by], 'gains')} ${B.defeat_unit} Stardust for defeating it.`); }
    };
    const hurtPilot = (pid, amt) => {
      const t = s.players[pid];
      if (t.hidden) { ops.push({ op: 'hit', target: pid, amount: amt, attack: false, source: who }); return; }
      t.hp -= amt;
      const gain = roundBy(amt * B.shield_per_damage * ((s.modifier && s.modifier.shield) || 1), mode);
      t.shield = clamp(t.shield + gain, 0, 100);
      log.push(`${poss(t)} Pilot takes ${amt} damage (HP ${t.hp}) and gains ${gain}% Shield Bar.`);
      if (t.hp <= 0) { t.out = true; log.push(`${poss(t)} Pilot is down.`); }
    };
    const targetsFor = (e, i) => {
      switch (e.target) {
        case 'self': return s.cards[uid] && p.units.includes(uid) ? [uid] : [];
        case 'all_enemy_units': return rivals(s, me).flatMap(x => s.players[x].units);
        case 'all_friendly_units': return p.units.slice();
        case 'each_rival': return rivals(s, me);
        case 'self_player': return [me];
        case 'base_player': { const b = s.cards[uid] && s.cards[uid].base; return b && s.players[b] && !s.players[b].out ? [b] : []; }
        case 'attacking_unit': return s.pending && s.pending.defender === me ? s.pending.attackers.filter(u => s.cards[u] && s.cards[u].str !== undefined).slice(0, 1) : [];
        default:
          if (choices[i] === undefined) return [];
          aimed.push({ index: i, to: s.players[choices[i]] ? { player: choices[i] } : { card: choices[i] }, power: e.do === 'damage' ? Math.round((Number(e.amount) || 0) * (e.combo ? cm : 1)) : e.do === 'status' || e.do === 'defeat' ? 6 : Math.abs(Number(e.amount) || 0) || 4 });
          return [choices[i]];
      }
    };

    for (const { e, i } of effects) {
      const n = e.amount;
      switch (e.do) {
        case 'bar': {
          let amt = n;
          const parts = [`${who}: ${n}%`];
          if (e.combo) { amt *= cm; parts.push(`× ${comboText}`); }
          if (e.bar === 'shield' && n > 0 && s.modifier && s.modifier.shield && s.modifier.shield !== 1) { amt *= s.modifier.shield; parts.push(`× modifier ${fmt(s.modifier.shield)}`); }
          const r = roundBy(amt, mode);
          if (parts.length > 1) math.push(`${parts.join(' ')} = ${fmt(amt)} → ${r}%`);
          const before = p[e.bar];
          p[e.bar] = clamp(before + r, 0, 100);
          const applied = p[e.bar] - before;
          if (e.duration === 'turn' && applied) p.temps.push({ kind: 'bar', bar: e.bar, amount: applied, turns: (s.cards[uid] && s.cards[uid].duration) || 1, from: who });
          log.push(`${poss(p)} ${e.bar === 'shield' ? 'Shield' : 'Battle'} Bar ${before}% → ${p[e.bar]}%${e.duration === 'turn' ? ' (this turn)' : ''}.`);
          break;
        }
        case 'stardust': {
          const amt = e.combo ? n * cm : n;
          const r = roundBy(amt, mode);
          if (e.combo) math.push(`${who}: ${n} × ${comboText} = ${fmt(amt)} → ${r} Stardust`);
          const before = p.stardust;
          p.stardust = Math.max(0, p.stardust + r);
          log.push(r < 0 ? `${say(p, 'loses')} ${before - p.stardust} Stardust (now ${p.stardust}).` : `${say(p, 'gains')} ${r} Stardust (now ${p.stardust}).`);
          break;
        }
        case 'draw': {
          let got = 0;
          if (e.from === 'shared' ? !Array.isArray(s.shared) : !Array.isArray(p.deck)) { ops.push({ op: e.from === 'shared' ? 'draw_shared' : 'draw', n }); break; }
          for (let k = 0; k < n; k++) {
            if (e.from === 'shared') {
              const x = s.shared.shift(); if (!x) break;
              s.cards[x].owner = me;
              (defs[s.cards[x].def] && defs[s.cards[x].def].card_type === 'shard' ? p.shards : p.hand).push(x);
            } else { const x = p.deck.shift(); if (!x) break; p.hand.push(x); }
            got++;
          }
          log.push(`${say(p, 'draws')} ${plural(got, 'card')}${e.from === 'shared' ? ' from the shared deck' : ''}${got < n ? ' (the deck ran out)' : ''}.`);
          break;
        }
        case 'heal': {
          const before = p.hp;
          p.hp = Math.min(B.pilot_hp, p.hp + n);
          log.push(`${poss(p)} Pilot heals ${p.hp - before} HP (HP ${p.hp}).`);
          break;
        }
        case 'combo': s.combo = (s.combo || 0) + n; log.push(`Combo +${n}: now ×${fmt(comboMult(s))}.`); break;
        case 'strength': {
          const ts = targetsFor(e, i);
          if (!ts.length) { log.push(`${who}: no unit to change.`); break; }
          for (const u of ts) {
            const cu = s.cards[u]; if (!cu) continue;
            cu.str += n;
            if (e.duration === 'turn') cu.temp = (cu.temp || 0) + n; else cu.max = Math.max(0, cu.max + n);
            log.push(`${nameOf(s, defs, u)}: ${signed(n)} Strength${e.duration === 'turn' ? ' this turn' : ''} (now ${cu.str}).`);
            if (cu.str <= 0) defeat(u, me);
          }
          break;
        }
        case 'damage': {
          let amt = n;
          const parts = [`${who}: ${n}`];
          if (e.combo) { amt *= cm; parts.push(`× ${comboText}`); }
          if (s.modifier && s.modifier.damage && s.modifier.damage !== 1) { amt *= s.modifier.damage; parts.push(`× modifier ${fmt(s.modifier.damage)}`); }
          const r = roundBy(amt, mode);
          if (parts.length > 1) math.push(`${parts.join(' ')} = ${fmt(amt)} → ${r} damage`);
          const ts = targetsFor(e, i);
          if (!ts.length) { log.push(`${who}: no target.`); break; }
          for (const t of ts) {
            if (s.players[t]) { hurtPilot(t, r); continue; }
            const cu = s.cards[t]; if (!cu) continue;
            cu.str -= r;
            log.push(`${nameOf(s, defs, t)} takes ${r} damage (${Math.max(0, cu.str)} Strength left).`);
            if (cu.str <= 0) defeat(t, me);
          }
          break;
        }
        case 'defeat': {
          const [t] = targetsFor(e, i);
          if (!t || !s.cards[t]) { log.push(`${who}: no target.`); break; }
          if (s.cards[t].str <= n) defeat(t, me);
          else log.push(`${nameOf(s, defs, t)} has ${s.cards[t].str} Strength, more than ${n}, so nothing happens.`);
          break;
        }
        case 'token': {
          const f = findDef(defs, e.token);
          if (!f) { log.push(`${who}: the token card is missing.`); break; }
          for (let k = 0; k < n; k++) {
            const t = 'tok-' + Math.floor(rand(s) * 1e9).toString(36);
            const str = f.def.strength || 0;
            s.cards[t] = { uid: t, def: f.id, owner: me, str, max: str, temp: 0, exhausted: !(f.def.keywords || []).includes('warp') };
            p.units.push(t);
          }
          log.push(`${say(p, 'makes')} ${plural(n, f.def.name + ' token')}.`);
          break;
        }
        case 'discard': {
          const ts = targetsFor(e, i);
          if (!ts.length) log.push(`${who}: no player to discard.`);
          for (const t of ts) {
            const r = s.players[t]; if (!r) continue;
            if (r.hidden) { ops.push({ op: 'discard', target: t, n, source: who }); continue; }
            let k = 0;
            for (; k < n && r.hand.length; k++) r.discard.push(r.hand.splice(Math.floor(rand(s) * r.hand.length), 1)[0]);
            log.push(`${say(r, 'discards')} ${plural(k, 'random card')}.`);
          }
          break;
        }
        case 'shard_duration': {
          const t = choices[i];
          if (!t || !s.cards[t]) { log.push(`${who}: no other shard to extend.`); break; }
          s.cards[t].duration = (s.cards[t].duration || 1) + n;
          log.push(`${nameOf(s, defs, t)} now lasts ${plural(s.cards[t].duration, 'turn')} when used.`);
          break;
        }
        case 'parry': {
          if (!(s.pending && s.pending.defender === me)) { log.push(`${who}: there is no attack on you to parry.`); break; }
          s.pending.parry = Math.min(100, (s.pending.parry || 0) + n);
          log.push(`${who} parries: ${s.pending.parry}% of the attack's damage is blocked.`);
          break;
        }
        case 'parry_unit': {
          if (!(s.pending && s.pending.defender === me)) { log.push(`${who}: there is no attack on you to parry.`); break; }
          const [t] = targetsFor(e, i);
          if (!t) { log.push(`${who}: no attacking unit to block.`); break; }
          s.pending.blocked = [...(s.pending.blocked || []), t];
          log.push(`${who} blocks ${nameOf(s, defs, t)}'s damage.`);
          break;
        }
        case 'cancel_attack': {
          if (s.pending && s.pending.defender === me) { s.pending.cancelled = true; log.push(`${who} cancels the attack.`); }
          else log.push(`${who}: there is no attack on you to cancel.`);
          break;
        }
        case 'status': {
          for (const t of targetsFor(e, i)) {
            const r = s.players[t]; if (!r || r.out) continue;
            r.statuses = r.statuses || [];
            r.statuses.push({ id: 'st' + Math.floor(rand(s) * 1e9).toString(36), label: e.label || who, effect: e.effect, turns: e.turns, from: who });
            log.push(e.effect === 'no_attack'
              ? `${r.name} can't attack ${e.turns === 1 ? (r.name === 'You' ? 'on your next turn' : 'on their next turn') : `for ${e.turns} turns`} (${who}).`
              : `${say(r, 'gets')} "${e.label || who}" for ${plural(e.turns, 'turn')} (${who}).`);
          }
          break;
        }
        case 'shard_reflex': {
          const t = choices[i];
          if (!t || !s.cards[t]) { log.push(`${who}: no other shard to give Reflex.`); break; }
          s.cards[t].reflex = true;
          p.temps.push({ kind: 'reflex', uid: t, turns: 1, from: who });
          log.push(`${nameOf(s, defs, t)} has Reflex this turn.`);
          break;
        }
      }
    }
    if (Array.isArray(s.log)) s.log.push(...log);
    if (Array.isArray(s.math)) s.math.push(...math);
    return { state: s, needs: [], empty, log, math, ops, aimed };
  }

  // End of a player's turn: "this turn" effects run out, and every unit
  // heals back to its maximum Strength.
  function endTurn(state, pid) {
    const s = copy(state);
    const p = s.players[pid];
    p.temps = p.temps.filter(t => {
      t.turns -= 1;
      if (t.turns > 0) return true;
      if (t.kind === 'bar') p[t.bar] = clamp(p[t.bar] - t.amount, 0, 100);
      if (t.kind === 'reflex' && s.cards[t.uid]) s.cards[t.uid].reflex = false;
      return false;
    });
    for (const c of Object.values(s.cards)) if (c.max !== undefined) { c.temp = 0; c.str = c.max; }
    return s;
  }

  // =================================================================
  // "Try it": run a card on a sample table and report what changed.
  // =================================================================
  function bench(card, library, balance) {
    const defs = {};
    for (const c of library) defs[c.id] = c;
    defs.__test = { ...card, id: '__test' };
    defs.__filler = { id: '__filler', name: 'A card', card_type: 'spell' };
    defs.__lancer = { id: '__lancer', name: 'Star Lancer', card_type: 'astral', strength: 5 };
    defs.__drone = { id: '__drone', name: 'Ion Drone', card_type: 'astral', strength: 2 };
    defs.__guard = { id: '__guard', name: 'Starlit Guard', card_type: 'astral', strength: 6 };
    defs.__shard = { id: '__shard', name: 'Rage', card_type: 'shard' };
    const cards = {};
    const mk = (uid, def, owner, str) => (cards[uid] = { uid, def, owner, str, max: str, temp: 0, exhausted: false });
    const fill = (pfx, n, owner) => Array.from({ length: n }, (_, k) => (mk(pfx + k, '__filler', owner), pfx + k));
    mk('lancer', '__lancer', 'me', 5); mk('drone', '__drone', 'rival', 2); mk('guard', '__guard', 'rival', 6); mk('rage', '__shard', 'me');
    const onBoard = card.card_type === 'astral' || card.card_type === 'artifact' || card.card_type === 'token';
    mk('test', '__test', 'me', card.strength || 0);
    if (card.card_type === 'downgrade') cards.test.base = 'rival';
    if (card.card_type === 'upgrade') cards.test.base = 'me';
    const base = {
      seed: 7, round: 3, turn: 'me', combo: 2, modifier: null, balance, shared: [], log: [], math: [],
      players: {
        me: { name: 'You', hp: 24, battle: 40, shield: 20, stardust: 30, hand: fill('h', 3, 'me'), deck: fill('d', 8, 'me'), discard: [], shards: ['rage'], units: ['lancer'], artifacts: [], temps: [] },
        rival: { name: 'Mika', hp: 30, battle: 55, shield: 10, stardust: 40, hand: fill('r', 4, 'rival'), deck: fill('q', 8, 'rival'), discard: [], shards: [], units: ['drone', 'guard'], artifacts: [], temps: [] },
      },
      cards,
    };
    // Shards and cards in hand are used from the hand; units sit on the board.
    if (card.card_type === 'shard') base.players.me.shards.push('test');
    else if (onBoard) base.players.me.units.push('test');
    else base.players.me.hand.push('test');

    const results = [];
    const triggers = [...new Set(cleanList(card.auto).map(e => e.when))];
    for (const trig of triggers) {
      let r = run(base, defs, 'me', 'test', trig, {});
      const picks = [];
      if (r.needs.length) {
        const ch = {};
        for (const nd of r.needs) { ch[nd.index] = nd.options[0].id; picks.push(nd.options[0].label); }
        r = run(base, defs, 'me', 'test', trig, ch);
      }
      results.push({ trigger: TRIGGER_SHORT[trig], picks, log: r.log, math: r.math });
    }
    return { start: 'Sample table: you have 24 HP, 40% Battle, 20% Shield, 30 Stardust, Star Lancer (5) and a Rage shard, with 2 cards played this turn (combo ×' + fmt(Math.pow(balance.combo_mult, 2)) + '). Mika has Ion Drone (2) and Starlit Guard (6).', results };
  }

  return { STATUS_EFFECTS, comboMult, TRIGGERS, TARGETS, ACTIONS, describe, clean, cleanList, has, run, endTurn, bench, roundBy };
})();
