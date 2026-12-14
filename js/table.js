// The match table: seats around the Forge, your fanned hand, attacks,
// targeting, the log, the Math panel and the sandbox tools.
window.Table = (() => {
  const { h } = U;
  const S = () => App.state;
  let T = null; // the open table
  // replaceChildren that skips empty parts (null, false) and flattens lists.
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));

  // ---------- view settings (per browser) ----------
  const VIEW_KEY = 'g2-table-view', FACE_KEY = 'g2-table-face', SIDE_KEY = 'g2-table-side';
  const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  const settings = {
    view: load(VIEW_KEY, window.innerWidth >= 900 ? '3d' : 'flat'),   // '3d' (tilted table) or 'flat'
    face: load(FACE_KEY, 'me'),                                       // rivals' cards face 'me' or 'them'
    side: load(SIDE_KEY, 'show'),                                     // the Log / Math / Tools panel: 'show' or 'hide'
  };

  // ---------- opening and closing ----------
  async function open(el, matchId) {
    close();
    T = { id: matchId, el, v: null, as: null, follow: true, sel: null, lastFx: null, undo: [], side: 'log', busy: false, timers: [] };
    Hud.startAmbient();
    const t = T;
    el.append(h('div', { class: 'table-loading' }, 'Setting up the table…'));
    await refresh(true);
    if (t !== T) return;
    const unwatch = S().backend.watchMatch(matchId, () => refresh());
    const tick = setInterval(() => T === t && paintTurnbar(), 10000);
    const fast = setInterval(() => T === t && pendingTick(), 1000);
    App.onCleanup(() => { unwatch(); clearInterval(tick); clearInterval(fast); if (T === t) close(); });
  }
  function close() {
    if (!T) return;
    hidePreview(); closeMenu();
    Hud.stopAmbient();
    T = null;
  }

  let refreshing = false, again = false;
  async function refresh(first) {
    if (!T) return;
    if (refreshing) { again = true; return; }
    refreshing = true;
    const t = T;
    try {
      const v = await S().backend.loadMatch(t.id, t.as);
      if (t !== T) return;
      const want = v.pub.pending ? v.pub.pending.defender : v.pub.turn;
      if (S().backend.mode === 'demo' && t.follow && v.pub.status === 'playing' && v.me !== want && !first) {
        t.as = want; refreshing = false; return refresh();
      }
      // Where everything was before this repaint, for flights and shatters.
      const prev = first ? null : { rects: snapRects(), turn: t.v && t.v.pub.turn, status: t.v && t.v.pub.status, me: t.v && t.v.me };
      t.v = v; t.as = v.me;
      paint();
      playFx(first, prev && prev.rects);
      if (prev) {
        // In the offline demo you play every seat, so the sweep names the seat.
        const demo = S().backend.mode === 'demo';
        if (v.pub.status === 'playing' && v.pub.turn === v.me && (prev.turn !== v.pub.turn || prev.status !== 'playing') && (prev.me === v.me || demo))
          Anim.sweep(demo ? `${P(v.me).name}'s turn` : 'Your turn');
        if (prev.status === 'playing' && v.pub.status === 'over') celebrate();
      }
      await chores();
    } catch (e) {
      console.error(e);
      if (t === T && first) fill(t.el, h('section', { class: 'page' }, h('p', null, e.message), h('button', { class: 'btn', on: { click: () => App.go('play') } }, 'Back to Play')));
      else U.toast(e.message, 'error');
    } finally {
      refreshing = false;
      if (again) { again = false; refresh(); }
    }
  }

  // Your browser starts your turn, cleans up and runs end-of-round effects.
  // In the demo it does this for every seat, since all of them are here.
  async function chores() {
    const b = S().backend;
    const seats = b.mode === 'demo' ? T.v.pub.seats : [T.v.me];
    for (const pid of seats) {
      const v = pid === T.v.me ? T.v : await b.loadMatch(T.id, pid);
      let r = Game.housekeeping(v);
      // Pretend friends in the demo keep their starting hands.
      if (!r && b.mode === 'demo' && pid !== b.me.id && v.pub.status === 'mulligan' && v.pub.players[pid].mulligan === 'pending') r = Game.mulligan(v, []);
      if (r) {
        try { await b.act(T.id, v.version, r.pub, r.priv, r.ops, pid); }
        catch (e) { if (!e.conflict) U.toast(e.message, 'error'); }
        return refresh();
      }
    }
  }

  // ---------- committing moves ----------
  // fn(view) returns { pub, priv, ops } or { needs }. Retries if someone
  // else moved first; asks "do it anyway?" for sandbox-overridable rules.
  async function commit(fn, { label, undoable = true } = {}) {
    if (!T || T.busy) return null;
    const t = T;
    t.busy = true;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const v = t.v;
        let r;
        try { r = fn(v, false); }
        catch (e) {
          if (e instanceof Game.GameError && e.canForce) {
            if (!(await U.ask(e.message + ' The game is a sandbox: do it anyway?', 'Do it anyway'))) return null;
            r = fn(v, true);
          } else throw e;
        }
        if (!r) return null;
        if (r.needs || r.needsPay) return r;
        try {
          const res = await S().backend.act(t.id, v.version, r.pub, r.priv, r.ops, v.me);
          if (undoable) t.undo.push({ version: res.version, pub: v.pub, priv: v.priv, ops: (r.ops || []).length, label: label || 'that' });
          else t.undo = [];
          if (t.undo.length > 20) t.undo.shift();
          await refresh();
          return res;
        } catch (e) {
          if (e.conflict || /version_conflict/.test(e.message)) { await refresh(); continue; }
          throw e;
        }
      }
      U.toast('The table kept changing. Try again.', 'error');
    } catch (e) {
      console.error(e);
      U.toast(e.message, 'error');
    } finally { t.busy = false; }
    return null;
  }

  async function undo() {
    const u = T.undo[T.undo.length - 1];
    if (!u || u.version !== T.v.version) { U.toast('Someone has acted since, so that can\'t be undone.', 'error'); T.undo = []; return; }
    if (u.ops) { U.toast("That move revealed hidden cards (a draw or a hit), so it can't be undone.", 'error'); return; }
    T.undo.pop();
    const pub = U.clone(u.pub);
    pub.logSeq = (pub.logSeq || 0) + 1;
    pub.log.push({ n: pub.logSeq, text: `${pub.players[T.v.me].name} undoes ${u.label}.` });
    pub.fx = T.v.pub.fx; pub.fxSeq = T.v.pub.fxSeq;
    try { await S().backend.act(T.id, T.v.version, pub, u.priv, [], T.v.me); await refresh(); }
    catch (e) { U.toast(e.message, 'error'); }
  }
  const canUndo = () => { const u = T.undo[T.undo.length - 1]; return !!u && u.version === T.v.version && !u.ops; };

  // ---------- layout ----------
  const P = pid => T.v.pub.players[pid];
  const def = uid => Game.defOf(T.v, uid);
  const myTurn = () => Game.isMyTurn(T.v);
  // Rivals around you, in turn order after you.
  function placements() {
    const seats = T.v.pub.seats, i = seats.indexOf(T.v.me);
    const others = seats.slice(i + 1).concat(seats.slice(0, i));
    const spots = { 1: ['n'], 2: ['w', 'e'], 3: ['w', 'n', 'e'] }[others.length] || [];
    return others.map((pid, k) => ({ pid, spot: spots[k] }));
  }

  function paint() {
    hidePreview(); closeMenu();
    if (settings.view === '3d') return paint3d();
    const v = T.v, pub = v.pub;
    const board = h('div', { class: 'board seats-' + pub.seats.length },
      placements().map(({ pid, spot }) => seatEl(pid, spot)),
      forgeEl(),
      mySeatEl());
    const main = h('div', { class: 'table-main' }, h('div', { class: 'turnbar', id: 'turnbar' }), selBanner(), board, handEl(), comboHud());
    fill(T.el, h('div', { class: 'table-wrap' + wrapClass(), style: { '--clock': Hud.clock() } }, main, sideAside(), dangerEl()), overlays());
    afterPaint();
    paintTurnbar();
  }

  function paintTurnbar() {
    const bar = document.getElementById('turnbar'); if (!bar || !T) return;
    const v = T.v, pub = v.pub;
    const status = pub.status === 'mulligan' ? 'Choose your starting hand'
      : pub.status === 'over' ? (pub.winner ? `${P(pub.winner).name} wins!` : 'Match over')
      : myTurn() ? `Round ${pub.round} · Your turn` : `Round ${pub.round} · ${P(pub.turn).name}'s turn`;
    const demo = S().backend.mode === 'demo';
    fill(bar, 
      h('button', { class: 'btn ghost sm', on: { click: () => App.go('play') } }, '← Play'),
      h('strong', { class: 'turn-text' + (myTurn() ? ' mine' : '') }, status),
      modChip(),
      Game.canSkip(v) ? h('button', { class: 'btn sm', title: `${P(pub.turn).name} hasn't done anything for 2 minutes`, on: { click: () => commit(Game.skipTurn, { undoable: false }) } }, `Skip ${P(pub.turn).name}'s turn`) : null,
      h('span', { class: 'grow' }),
      demo ? h('label', { class: 'viewing-as' }, 'Viewing as',
        h('select', { on: { change: e => { T.as = e.target.value; T.follow = false; T.undo = []; refresh(); } } },
          pub.seats.map(pid => h('option', { value: pid, selected: pid === v.me }, P(pid).name))),
        h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: T.follow, on: { change: e => { T.follow = e.target.checked; refresh(); } } }), 'Follow the turn')) : null,
      h('button', { class: 'btn ghost sm sound-toggle', 'aria-pressed': String(!Sound.isMuted()), title: Sound.isMuted() ? 'Sound is off' : 'Sound is on',
        on: { click: () => { Sound.setMuted(!Sound.isMuted()); paintTurnbar(); } } }, Sound.isMuted() ? 'Sound off' : 'Sound on'),
      myTurn() ? h('button', { class: 'btn primary', title: 'Shortcut: Space', on: { click: endTurn } }, 'End turn') : null);
  }

  function modChip() {
    const mod = Game.activeMod(T.v.pub);
    return mod ? h('span', { class: 'mod-chip', title: `This round: ${mod.text}` }, h('span', { 'aria-hidden': 'true' }, '✦ '), mod.name) : null;
  }

  async function endTurn() {
    T.sel = null;
    await commit(Game.endTurn, { undoable: false });
    T.undo = [];
  }

  // ---------- seats ----------
  function statusChips(p) {
    return (p.statuses || []).length ? h('div', { class: 'statuses' }, p.statuses.map(s => h('span', {
      class: 'status-chip' + (s.effect === 'no_attack' ? ' bad' : ''),
      title: `${s.from}: ${s.effect === 'no_attack' ? "can't attack" : s.label} for ${s.turns} more turn${s.turns === 1 ? '' : 's'}`,
    }, h('span', { class: 'status-star', 'aria-hidden': 'true' }, '✦'), s.effect === 'no_attack' ? "Can't attack" : s.label, h('small', null, ' ' + s.turns)))) : null;
  }
  function pilotEl(pid, width) {
    const p = P(pid), d = T.v.defs[p.pilot];
    const targetable = isTarget({ player: pid });
    return h('div', { class: 'seat-pilot' + (targetable ? ' targetable' : '') + (p.out ? ' is-out' : ''), dataset: { player: pid, drop: 'player:' + pid },
      on: { click: () => clickPlayer(pid) } },
      settings.view === '3d' ? h('span', { class: 'holo-name', 'aria-hidden': 'true' }, p.name) : null,
      d ? zoomable(Cards.render(d, { width }), d) : h('div', { class: 'deck-empty-pilot' }, p.name),
      hpDial(p));
  }
  // HP as a small dial: an arc around the number (celestial things are round).
  function hpDial(p) {
    const max = T.v.pub.balance.pilot_hp || 25, ratio = Math.max(0, Math.min(1, p.hp / max));
    const R = 15, C = 2 * Math.PI * R;
    const tone = ratio > 0.6 ? '#6fd39a' : ratio > 0.3 ? '#e0bc63' : '#e5533d';
    const el = h('div', { class: 'hp-badge hp-dial', title: `HP ${p.hp} of ${max}`, style: { '--tone': tone } });
    el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${R}" class="d-back"/><circle cx="20" cy="20" r="${R}" class="d-arc" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - ratio)).toFixed(1)}"/></svg>`;
    el.append(h('b', null, String(p.hp)));
    return el;
  }
  function rangeBar(label, rg, cls) {
    return h('div', { class: 'mini-bar ' + cls, title: `${label}: somewhere between ${rg[0]}% and ${rg[1]}%` },
      h('span', null, label), h('div', { class: 'track' }, h('i', { style: { left: rg[0] + '%', width: (rg[1] - rg[0]) + '%' } })), h('small', null, `${rg[0]}–${rg[1]}%`));
  }
  function exactBar(label, val, cls) {
    return h('div', { class: 'mini-bar exact ' + cls, title: `${label}: ${val}%` },
      h('span', null, label), h('div', { class: 'track' }, h('i', { style: { width: val + '%' } })), h('small', null, val + '%'));
  }
  function counts(pid) {
    const p = P(pid);
    return h('div', { class: 'counts' },
      h('span', { title: 'Cards in hand' }, h('i', { class: 'ic-hand', 'aria-hidden': 'true' }), p.hand),
      h('span', { title: 'Cards left in deck' }, h('i', { class: 'ic-deck', 'aria-hidden': 'true' }), p.deck),
      h('span', { title: 'Shards' }, h('i', { class: 'ic-shard', 'aria-hidden': 'true' }), p.shards),
      h('span', { title: 'Novas left to earn from blocks' }, '✦ ', p.novasLeft),
      h('button', { class: 'linkish discard-btn', on: { click: () => showDiscard(pid) } }, `Discard ${p.discard.length}`));
  }
  function unitsRow(pid, width, cls = 'units') {
    const p = P(pid);
    const list = cls === 'units' ? p.units : p.artifacts;
    return h('div', { class: 'row-cards ' + cls }, list.length ? list.map(uid => unitEl(uid, width)) : h('span', { class: 'hint empty-row' }, cls === 'units' ? 'No units' : ''));
  }
  // Upgrades and Downgrades on a base (flat view).
  function baseRow(pid, width) {
    const list = Game.effectsOf(P(pid));
    if (!list.length) return null;
    return h('div', { class: 'row-cards base-cards' }, h('span', { class: 'row-label' }, 'On this base'), list.map(uid => unitEl(uid, width)));
  }
  function unitEl(uid, width) {
    const c = T.v.pub.cards[uid], d = def(uid);
    if (!c || !d) return null;
    const isUnit = c.str !== undefined;
    const picked = T.sel && T.sel.mode === 'attack' && T.sel.attackers.includes(uid);
    const cls = ['unit', isUnit ? 'is-unit' : '', c.exhausted ? 'exhausted' : '', isTarget({ card: uid }) ? 'targetable' : '', picked ? 'picked' : '',
      T.sel && T.sel.mode === 'attack' && c.owner === T.v.me && !c.exhausted && isUnit && !picked ? 'addable' : ''].join(' ');
    const el = h('div', { class: cls, style: { '--uw': width + 'px' }, dataset: { uid, drop: 'unit:' + uid }, on: { click: e => clickUnit(uid, e) } },
      zoomable(Cards.render(d, { width }), d),
      isUnit ? h('span', { class: 'str-badge' + (c.str < c.max ? ' hurt' : c.str > c.max ? ' up' : ''), title: `Strength ${c.str} of ${c.max}` }, c.str < c.max || c.str > c.max ? `${c.str}/${c.max}` : String(c.str)) : null,
      c.fade != null ? h('span', { class: 'fade-badge', title: `Fading: leaves at the end of ${c.fade === 1 ? "its owner's next turn" : `${c.fade} of its owner's turns`}` }, '⧗' + c.fade) : null,
      c.owner === T.v.me && Game.canSpend(T.v, uid) && myTurn() ? h('span', { class: 'spend-badge', title: 'Ready to Spend: click it' }, 'Spend') : null,
      Game.rogueOffer(T.v, uid) ? h('span', { class: 'spend-badge rogue', title: 'Rogue effect available: click it' }, 'Rogue') : null);
    if (c.owner === T.v.me && isUnit) draggable(el, { kind: 'unit', uid });
    return el;
  }

  function seatEl(pid, spot) {
    const p = P(pid);
    return h('section', { class: 'seat seat-' + spot + (T.v.pub.turn === pid ? ' active' : '') + (p.out ? ' out' : ''), dataset: { seat: pid, drop: 'zone:' + pid }, 'aria-label': p.name },
      h('div', { class: 'seat-top' },
        pilotEl(pid, 76),
        h('div', { class: 'seat-info' },
          h('div', { class: 'seat-name' }, p.name, T.v.pub.turn === pid ? h('span', { class: 'turn-dot', title: 'Their turn' }) : null, p.out ? h('span', { class: 'pill' }, 'Out') : null),
          h('div', { class: 'stardust', title: 'Stardust' }, h('i', { class: 'ic-dust', 'aria-hidden': 'true' }), p.stardust),
          rangeBar('Battle', p.ranges.battle, 'battle'),
          rangeBar('Shield', p.ranges.shield, 'shield'),
          counts(pid),
          statusChips(p))),
      h('div', { class: 'seat-row' }, hiddenPile(pid, 48), unitsRow(pid, 64)),
      p.artifacts.length ? unitsRow(pid, 52, 'artifacts') : null,
      baseRow(pid, 48));
  }

  function mySeatEl() {
    const v = T.v, pid = v.me, p = P(pid);
    const cm = Auto.comboMult({ combo: v.pub.combo || 0, balance: v.pub.balance });
    return h('section', { class: 'seat seat-s mine' + (myTurn() ? ' active' : '') + (p.out ? ' out' : ''), dataset: { seat: pid, drop: 'zone:' + pid }, 'aria-label': 'You' },
      h('div', { class: 'seat-top' },
        pilotEl(pid, 92),
        h('div', { class: 'seat-info' },
          h('div', { class: 'seat-name' }, p.name, h('span', { class: 'hint' }, ' (you)'), p.out ? h('span', { class: 'pill' }, 'Out') : null),
          h('div', { class: 'row wrap my-stats' },
            h('div', { class: 'stardust big', title: 'Stardust' }, h('i', { class: 'ic-dust', 'aria-hidden': 'true' }), p.stardust),
            myTurn() ? h('div', { class: 'combo-pill' + (v.pub.combo >= 5 ? ' hot' : v.pub.combo >= 3 ? ' warm' : ''), title: 'Every card you play this turn multiplies your output' },
              'Combo ×' + (Math.round(cm * 100) / 100), h('small', null, ` ${v.pub.combo || 0} card${v.pub.combo === 1 ? '' : 's'}`)) : null),
          (() => { const prev = T.hud && T.hud.me === pid ? T.hud : {}; T.hud = { me: pid, battle: v.priv.battle, shield: v.priv.shield, hp: p.hp, dust: p.stardust };
            return h('div', { class: 'flat-gauges' }, h('div', { class: 'battle-row' }, Hud.battleGauge(v.priv.battle, prev.battle, v.pub.balance.attack_cost, { compact: true }), attackButton()),
              Hud.shieldMatrix(v.priv.shield, prev.shield, { compact: true })); })(),
          counts(pid),
          statusChips(p),
          myTurn() ? endTurnBtn(true) : null)),
      h('div', { class: 'seat-row' }, hiddenPile(pid, 56), unitsRow(pid, 78)),
      p.artifacts.length ? unitsRow(pid, 60, 'artifacts') : null,
      baseRow(pid, 56));
  }

  function forgeEl() {
    const pub = T.v.pub;
    const inForge = pub.seats.flatMap(pid => P(pid).forge || []);
    return h('section', { class: 'forge-panel', 'aria-label': 'The Forge', dataset: { drop: 'forge' } },
      h('div', { class: 'forge-orb', 'aria-hidden': 'true' }),
      h('h3', null, 'The Forge'),
      h('div', { class: 'forge-object-flat' }, forgeObject()),
      inForge.length ? h('div', { class: 'forge-groups' }, pub.seats.filter(pid => (P(pid).forge || []).length).map(pid => {
        const pc = pilotColours(pid);
        return h('div', { class: 'forge-group', style: { '--pc1': pc[0], '--pc2': pc[1] || pc[0] } },
          h('span', { class: 'forge-group-name' }, pid === T.v.me ? 'You' : P(pid).name),
          h('div', { class: 'row-cards forge-units' }, P(pid).forge.map(uid => unitEl(uid, 60))));
      })) : h('p', { class: 'hint' }, 'Drag a unit here to send it into the Forge.'),
      forgeBar(),
      h('p', { class: 'hint' }, `Shared deck: ${pub.sharedLeft ?? 0} cards`));
  }

  // ---------- your hand ----------
  function handEl() {
    const v = T.v, priv = v.priv;
    const n = priv.hand.length;
    const fan = h('div', { class: 'fan', style: { '--n': n } }, priv.hand.map((uid, i) => {
      const d = def(uid); if (!d) return null;
      const o = i - (n - 1) / 2;
      const cost = Game.costOf(v, d);
      const playable = Game.isMyTurn(v) || Game.hasKeyword(d, 'reflex');
      const afford = P(v.me).stardust >= cost;
      return draggable(h('button', { class: 'fan-card' + (playable && afford ? ' can' : ''), style: { '--o': o, '--i': i },
        'aria-label': `${d.name}, costs ${cost}. Open options, or drag it onto the table`, dataset: { uid }, on: { click: e => handMenu(uid, e) } },
        zoomable(Cards.render(d, { width: 118 }), d)), { kind: 'hand', uid });
    }));
    const shards = h('div', { class: 'shard-tray', 'aria-label': 'Your shards' },
      priv.shards.length ? priv.shards.map(uid => draggable(h('button', { class: 'shard-card', dataset: { uid }, 'aria-label': def(uid).name + '. Open options, or drag it onto the table', on: { click: e => shardMenu(uid, e) } },
        zoomable(Cards.render(def(uid), { width: 84 }), def(uid))), { kind: 'shard', uid })) : h('p', { class: 'hint' }, 'No shards yet. You draw one every few turns.'));
    return h('div', { class: 'hand-zone' }, n ? fan : h('p', { class: 'hint empty-hand' }, 'Your hand is empty.'), shards);
  }

  // ---------- the tilted (2.5D) table ----------
  // A tabletop seen at an angle: your side near you, the Forge in the
  // middle, rivals across and beside it. Your hand stays upright below.
  const DESIGN = { w: 1000, h: 760 }, TILT = 34;
  function spotGeom(spot, seats) {
    const face = settings.face === 'me';
    if (spot === 's') return { x: 500, y: 655, w: 880, h: 190, r: 0 };
    if (spot === 'n') return { x: 500, y: 100, w: seats === 2 ? 860 : 600, h: 180, r: face ? 0 : 180 };
    if (spot === 'w') return face ? { x: 128, y: 372, w: 236, h: 330, r: 0, tall: true } : { x: 122, y: 372, w: 330, h: 220, r: 90 };
    return face ? { x: 872, y: 372, w: 236, h: 330, r: 0, tall: true } : { x: 878, y: 372, w: 330, h: 220, r: -90 };
  }

  function paint3d() {
    const v = T.v, pub = v.pub;
    const spots = placements();
    const top = h('div', { class: 'tabletop' },
      h('div', { class: 'felt', 'aria-hidden': 'true' }),
      constellations(spots),
      edgeGlow(spots),
      ringEl(spots),
      spots.map(({ pid, spot }) => zone3d(pid, spot)),
      zone3d(v.me, 's'));
    // The cannon and the Shop stand in their own 3D layer over the table, so
    // the table itself stays flat and every card on it can be clicked.
    const layer = h('div', { class: 'forge-layer' }, h('div', { class: 'forge-anchor' }, forgeObject()));
    // The Forge bar floats in the table's empty top corner, so the table
    // itself gets that height.
    const stage = h('div', { class: 'stage3d' }, Hud.backdrop(), h('div', { class: 'scene3d' }, top, layer), h('div', { class: 'stage-corner' }, forgeBar()));
    const main = h('div', { class: 'table-main' }, h('div', { class: 'turnbar', id: 'turnbar' }), selBanner(), stage, myHud(), handEl(), comboHud());
    fill(T.el, h('div', { class: 'table-wrap view-3d' + wrapClass(), style: { '--clock': Hud.clock() } }, main, sideAside(), dangerEl()), overlays());
    afterPaint();
    fitStage(stage, top);
    paintTurnbar();
  }

  // Faint constellation lines that join the seats, with a few bright stars.
  function constellations(spots) {
    const pts = [{ spot: 's' }, ...spots].map(({ spot }) => spotGeom(spot, T.v.pub.seats.length)).map(g => [g.x, g.y]);
    const order = pts.slice().sort((a, b) => Math.atan2(a[1] - 380, a[0] - 500) - Math.atan2(b[1] - 380, b[0] - 500));
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'constellations'); svg.setAttribute('viewBox', '0 0 1000 760'); svg.setAttribute('aria-hidden', 'true');
    let body = '';
    const seeded = (i, k) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    order.forEach((a, i) => {
      const b = order[(i + 1) % order.length];
      if (order.length < 3 && i > 0) return;
      // Bend each line through two stars, so it looks like a constellation.
      const m1 = [a[0] + (b[0] - a[0]) * 0.33 + (seeded(i, 1) - 0.5) * 60, a[1] + (b[1] - a[1]) * 0.33 + (seeded(i, 2) - 0.5) * 60];
      const m2 = [a[0] + (b[0] - a[0]) * 0.66 + (seeded(i, 3) - 0.5) * 60, a[1] + (b[1] - a[1]) * 0.66 + (seeded(i, 4) - 0.5) * 60];
      body += `<polyline points="${[a, m1, m2, b].map(p => p.map(n => n.toFixed(0)).join(',')).join(' ')}"/>`;
      body += `<circle cx="${m1[0].toFixed(0)}" cy="${m1[1].toFixed(0)}" r="2.6"/><circle cx="${m2[0].toFixed(0)}" cy="${m2[1].toFixed(0)}" r="2"/>`;
    });
    svg.innerHTML = body;
    return svg;
  }
  // A warm glow on the table's edge in front of whoever's turn it is.
  function edgeGlow(spots) {
    const pub = T.v.pub;
    const spot = pub.turn === T.v.me ? 's' : (spots.find(x => x.pid === pub.turn) || {}).spot;
    const at = { s: [500, 760, 0], n: [500, 0, 180], w: [0, 380, 90], e: [1000, 380, -90] }[spot];
    if (!at || pub.status !== 'playing') return null;
    return h('div', { class: 'edge-glow', 'aria-hidden': 'true', style: { left: at[0] + 'px', top: at[1] + 'px', transform: `translate(-50%, -50%) rotate(${at[2]}deg)` } });
  }

  // Scale the tabletop so its near edge fits the width, then size the stage.
  function fitStage(stage, top) {
    const fit = () => {
      if (!document.body.contains(stage)) { window.removeEventListener('resize', fit); return; }
      const W = stage.clientWidth;
      let k = W / DESIGN.w;
      const layer = stage.querySelector('.forge-layer');
      const apply = () => { top.style.transform = `translateX(-50%) scale(${k.toFixed(4)}) rotateX(${TILT}deg)`; if (layer) layer.style.transform = top.style.transform; };
      for (let i = 0; i < 3; i++) { apply(); const r = top.getBoundingClientRect(); k = Math.min(1.25, k * (W - 6) / r.width); }
      // Also fit the height, so your stats and hand stay on screen below it.
      const stageTop = stage.getBoundingClientRect().top + window.scrollY;
      const availH = Math.max(300, window.innerHeight - stageTop - 250);
      for (let i = 0; i < 2; i++) { apply(); const r = top.getBoundingClientRect(); if (r.height > availH) k *= availH / r.height; }
      apply();
      const r = top.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      stage.style.height = Math.ceil(r.bottom - sr.top + 6) + 'px';
    };
    fit();
    window.addEventListener('resize', fit);
  }

  function zone3d(pid, spot) {
    const p = P(pid), mine = pid === T.v.me, g = spotGeom(spot, T.v.pub.seats.length);
    const pc = pilotColours(pid);
    return h('div', { class: `zone3d z-${spot}${g.tall ? ' tall' : ''}${T.v.pub.turn === pid ? ' active' : ''}${p.out ? ' out' : ''}`, dataset: { seat: pid, drop: 'zone:' + pid },
      style: { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px', transform: `translate(-50%, -50%) rotate(${g.r}deg)`, '--pc1': pc[0], '--pc2': pc[1] || pc[0] } },
      h('div', { class: 'piles' }, pilotEl(pid, mine ? 78 : g.tall ? 58 : 66), [deckPile, discardPile, hiddenPile].map(f => f(pid, mine ? 58 : g.tall ? 42 : 50))),
      h('div', { class: 'zone-body' },
        mine ? null : plate(pid),
        // Units, then artifacts after a thin divider, in one row so the zone keeps its height.
        h('div', { class: 'row-cards units' },
          p.units.map(u => unitEl(u, mine ? 70 : 60)),
          p.artifacts.length ? h('span', { class: 'row-sep', 'aria-hidden': 'true' }) : null,
          p.artifacts.map(u => unitEl(u, mine ? 54 : 46)),
          Game.effectsOf(p).length ? h('span', { class: 'row-sep base-sep', title: 'Upgrades and Downgrades on this base', 'aria-hidden': 'true' }) : null,
          Game.effectsOf(p).map(u => unitEl(u, mine ? 50 : 42)),
          p.units.length || p.artifacts.length || Game.effectsOf(p).length ? null : h('span', { class: 'zone-empty' }, mine ? 'Drag cards from your hand here' : ''))));
  }

  // A rival's details, printed on the table at their seat.
  function plate(pid) {
    const p = P(pid);
    return h('div', { class: 'plate' },
      h('div', { class: 'plate-top' },
        h('strong', null, p.name), T.v.pub.turn === pid ? h('span', { class: 'turn-dot', title: 'Their turn' }) : null, p.out ? h('span', { class: 'pill' }, 'Out') : null,
        h('span', { class: 'stardust', title: 'Stardust' }, h('i', { class: 'ic-dust', 'aria-hidden': 'true' }), p.stardust),
        h('span', { class: 'backs', title: `${p.hand} card${p.hand === 1 ? '' : 's'} in hand` }, Array.from({ length: Math.min(p.hand, 7) }, () => h('i')), h('small', null, String(p.hand))),
        h('span', { class: 'mini-count', title: 'Shards' }, '◆ ' + p.shards),
        h('span', { class: 'mini-count', title: 'Novas left to earn from blocks' }, '✦ ' + p.novasLeft)),
      rangeBar('Battle', p.ranges.battle, 'battle'),
      rangeBar('Shield', p.ranges.shield, 'shield'),
      statusChips(p));
  }

  const backUrl = () => S().cardBack && S().cardBack.url;
  function deckPile(pid, w) {
    const p = P(pid);
    return h('div', { class: 'pile deck-pile', title: `${p.name}'s deck: ${p.deck} card${p.deck === 1 ? '' : 's'}` },
      p.deck ? h('div', { class: 'stack3' }, thick(Cards.back(backUrl(), w), p.deck)) : h('div', { class: 'pile-empty', style: { width: w + 'px' } }, 'Empty'),
      h('span', { class: 'pile-count' }, String(p.deck)), h('small', { class: 'pile-label' }, 'Deck'));
  }
  // A deck pile is as thick as the cards left in it.
  function thick(el, n) {
    const layers = Math.max(1, Math.min(9, Math.ceil(n / 5)));
    const sh = [];
    for (let i = 1; i <= layers; i++) sh.push(`${(i * 1.1).toFixed(1)}px ${(i * 1.6).toFixed(1)}px 0 ${i % 2 ? '#0a0f1e' : '#273c6c'}`);
    sh.push(`0 ${8 + layers * 2}px 18px rgba(0, 0, 0, .55)`);
    el.style.boxShadow = sh.join(', ');
    return el;
  }
  function discardPile(pid, w) {
    const p = P(pid), topUid = p.discard[p.discard.length - 1], d = topUid && def(topUid);
    return h('button', { class: 'pile discard-pile', dataset: { drop: 'discard:' + pid }, title: `${p.name}'s discard pile: ${p.discard.length} card${p.discard.length === 1 ? '' : 's'}. Click to look through it.`,
      on: { click: () => { if (!justDragged()) showDiscard(pid); } } },
      d ? h('div', { class: 'messy' }, p.discard.slice(-3, -1).map((u, i) => def(u) ? h('div', { class: 'messy-under', style: { '--r': (i ? -7 : 6) + 'deg', '--x': (i ? -4 : 5) + 'px' } }, Cards.render(def(u), { width: w })) : null),
        zoomable(Cards.render(d, { width: w }), d)) : h('div', { class: 'pile-empty', style: { width: w + 'px' } }, 'Discard'),
      h('span', { class: 'pile-count' }, String(p.discard.length)), h('small', { class: 'pile-label' }, 'Discard'));
  }

  // The Forge ring in the middle. The orb on the ring points at whoever's turn it is.
  const ANGLE = { e: 0, s: 90, w: 180, n: 270 };
  function ringEl(spots) {
    const pub = T.v.pub;
    const spot = pub.turn === T.v.me ? 's' : (spots.find(x => x.pid === pub.turn) || {}).spot;
    const target = ANGLE[spot] ?? 90;
    const prev = T.orb ?? target;
    const next = prev + ((((target - prev) % 360) + 540) % 360 - 180);
    T.orb = next;
    const arm = h('div', { class: 'orb-arm', style: { transform: `rotate(${prev}deg)` } }, h('div', { class: 'turn-orb', title: `${P(pub.turn).name}'s turn` }));
    if (next !== prev) requestAnimationFrame(() => requestAnimationFrame(() => { arm.style.transform = `rotate(${next}deg)`; }));
    const inForge = pub.seats.flatMap(pid => P(pid).forge || []);
    const fm = Game.forgeMode(pub);
    const label = fm.mode === 'shop' ? 'The Shop' : 'Star Cannon';
    return [
      h('div', { class: 'ring3d mode-' + fm.mode, dataset: { drop: 'forge' }, title: `The Forge is ${fm.mode === 'shop' ? 'the Shop' : 'the Star Cannon'} for ${fm.roundsLeft} more round${fm.roundsLeft === 1 ? '' : 's'}` },
        h('div', { class: 'ring-runes', 'aria-hidden': 'true' }), h('div', { class: 'ring-sparks', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        h('div', { class: 'ring-line', 'aria-hidden': 'true' }), h('div', { class: 'ring-line inner', 'aria-hidden': 'true' }), arm,
        h('div', { class: 'forge-platform', 'aria-hidden': 'true' }),
        !(T.firing > 0) && fm.mode === 'shop' ? h('div', { class: 'shop-shadow', 'aria-hidden': 'true' }) : null,
        h('div', { class: 'ring-core', on: { click: () => { if (!justDragged() && canShop()) openShop(); } } },
          forgeSides(spots),
          h('p', { class: 'ring-tag' }, `${label} · ${fm.roundsLeft} round${fm.roundsLeft === 1 ? '' : 's'} left`))),
      h('div', { class: 'pile shared-pile', title: `Shared deck: ${pub.sharedLeft ?? 0} cards` },
        h('div', { class: 'stack3' }, thick(Cards.back(backUrl(), 54), pub.sharedLeft || 0)), h('span', { class: 'pile-count' }, String(pub.sharedLeft ?? 0)), h('small', { class: 'pile-label' }, 'Shared')),
    ];
  }

  // Each player's units in the middle stand on their own side of it,
  // on a soft pad in their Pilot's colours.
  function forgeSides(spots) {
    return [{ pid: T.v.me, spot: 's' }, ...spots].map(({ pid, spot }) => {
      const list = P(pid).forge || [];
      if (!list.length) return null;
      const pc = pilotColours(pid), tall = spot === 'w' || spot === 'e';
      const w = list.length > 3 || (tall && list.length > 2) ? 44 : 56;
      return h('div', { class: `row-cards forge-units side-${spot}${tall && list.length > 1 ? ' stacked' : ''}`, dataset: { seat: pid }, title: `${P(pid).name}'s units in the middle`,
        style: { '--pc1': pc[0], '--pc2': pc[1] || pc[0] } }, list.map(u => unitEl(u, w)));
    });
  }

  // The object standing in the Forge: the Star Cannon (with its loaded
  // shots in the drum) or the Shop. While a volley fires, the cannon stays.
  function forgeObject() {
    const pub = T.v.pub, fm = Game.forgeMode(pub);
    const firing = T.firing || 0;
    const showCannon = firing > 0 || fm.mode === 'cannon';
    const rounds = firing > 0 ? firing : (pub.cannon || []).length;
    let obj;
    // Mid-volley repaints keep the same cannon, so its aim and drum carry on.
    if (showCannon && firing > 0 && T.cannonEl && T.cannonEl.classList.contains('cannon')) { T.lastObj = 'cannon'; return T.cannonEl; }
    if (showCannon) {
      // On the tilted table it's a real 3D object; in the flat view, a picture.
      obj = (settings.view === '3d' ? ForgeArt.cannon3d : ForgeArt.cannon)({ rounds: Math.min(6, rounds), extra: Math.max(0, rounds - 6) });
      T.cannonEl = obj;
      if (!firing && rounds > (T.lastRounds ?? rounds)) { const on = obj.querySelectorAll('.cn-round.on, .c3-round.on'); if (on.length) on[on.length - 1].classList.add('new'); }
      T.lastRounds = rounds;
      obj.title = rounds ? `${rounds} shot${rounds === 1 ? '' : 's'} loaded. The cannon fires at the end of the round.` : 'Attack with a unit in the Forge to load a shot.';
    } else {
      const open = canShop();
      obj = ForgeArt.shop({ open });
      obj.title = open ? 'Open the Shop' : 'The Shop: send a unit into the Forge to shop on your turn.';
      if (open) { obj.classList.add('clickable'); obj.addEventListener('click', () => { if (!justDragged()) openShop(); }); }
      T.lastRounds = 0;
    }
    const kind = showCannon ? 'cannon' : 'shop';
    if (T.lastObj && T.lastObj !== kind) obj.classList.add('rise');
    T.lastObj = kind;
    return obj;
  }

  // The combo, big on screen for everyone: it crackles with static, grows
  // hotter with each card, and pops (with a rising zap) when a card is played.
  function comboHud() {
    const pub = T.v.pub, n = pub.combo || 0;
    const same = T.comboTurn === pub.turnNo;
    const pop = same && n > (T.comboSeen || 0);
    T.comboSeen = n; T.comboTurn = pub.turnNo;
    if (pub.status !== 'playing' || n < 1) return null;
    const mult = Math.round(Game.comboOf(pub) * 100) / 100;
    const tier = n >= 6 ? 'c6' : n >= 4 ? 'c4' : n >= 2 ? 'c2' : 'c1';
    const pc = pilotColours(pub.turn);
    const arcs = n >= 6 ? 5 : n >= 4 ? 4 : n >= 2 ? 3 : 2;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ch-arcs'); svg.setAttribute('viewBox', '0 0 220 120'); svg.setAttribute('preserveAspectRatio', 'none');
    let body = '';
    for (let i = 0; i < arcs; i++) {
      // A jagged bolt along one edge of the panel.
      const edge = i % 4, pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, j = (Math.random() - 0.5) * 14;
        pts.push(edge === 0 ? [10 + t * 200, 6 + j] : edge === 1 ? [214 + j / 2, 10 + t * 100] : edge === 2 ? [210 - t * 200, 114 + j] : [6 + j / 2, 110 - t * 100]);
      }
      body += `<polyline style="animation-delay:${(i * 0.17).toFixed(2)}s" points="${pts.map(p => p.map(x => x.toFixed(1)).join(',')).join(' ')}"/>`;
    }
    svg.innerHTML = body;
    const el = h('div', { class: `combo-hud ${tier}${pop ? ' pop' : ''}`, role: 'status', 'aria-live': 'polite',
      style: { '--c1': pc[0], '--c2': pc[1] || pc[0] }, title: `${P(pub.turn).name}'s combo: ${n} card${n === 1 ? '' : 's'} played this turn, ×${mult} on combo effects and attacks` },
      svg,
      h('span', { class: 'ch-who' }, pub.turn === T.v.me ? 'Your combo' : `${P(pub.turn).name}'s combo`),
      h('strong', { class: 'ch-mult' }, '×' + mult),
      h('span', { class: 'ch-count' }, `${n}-card chain`));
    if (pop) requestAnimationFrame(() => { Anim.burst(el, pc[0]); Sound.play('combo', { level: n }); });
    return el;
  }

  function comboPill() {
    const v = T.v, cm = Auto.comboMult({ combo: v.pub.combo || 0, balance: v.pub.balance });
    return h('div', { class: 'combo-pill' + (v.pub.combo >= 5 ? ' hot' : v.pub.combo >= 3 ? ' warm' : ''), title: 'Every card you play this turn multiplies your output' },
      'Combo ×' + (Math.round(cm * 100) / 100), h('small', null, ` ${v.pub.combo || 0} card${v.pub.combo === 1 ? '' : 's'}`));
  }
  // Your numbers, flat and readable under the table.
  function myHud() {
    const v = T.v, p = P(v.me), B = v.pub.balance;
    const prev = T.hud && T.hud.me === v.me ? T.hud : {};
    T.hud = { me: v.me, battle: v.priv.battle, shield: v.priv.shield, hp: p.hp, dust: p.stardust, mine: myTurn() };
    const powerUp = prev.mine === false && myTurn();
    if (prev.dust != null && p.stardust > prev.dust) setTimeout(() => Hud.dustTrail(document.querySelector('.zone3d.z-s .seat-pilot, .seat-s .seat-pilot'), Math.min(18, 6 + Math.round((p.stardust - prev.dust) / 3))), 80);
    const pc = pilotColours(v.me);
    return h('div', { class: 'cockpit' + (myTurn() ? ' active' : '') + (p.out ? ' out' : '') + (v.priv.battle >= B.attack_cost ? ' armed-battle' : ''), style: { '--pc1': pc[0], '--pc2': pc[1] || pc[0] }, dataset: powerUp ? { power: '1' } : {} },
      h('div', { class: 'ck-deco', 'aria-hidden': 'true' },
        h('i', { class: 'ck-corner tl' }), h('i', { class: 'ck-corner tr' }), h('i', { class: 'ck-corner bl' }), h('i', { class: 'ck-corner br' }),
        h('i', { class: 'ck-scan' }), h('i', { class: 'ck-energy' }), h('i', { class: 'ck-grid' })),
      Hud.pilotRing(p, v.defs[p.pilot], pc, B.pilot_hp, prev.hp),
      h('div', { class: 'ck-name' },
        h('strong', null, p.name),
        p.out ? h('span', { class: 'pill' }, 'Out') : myTurn() ? h('span', { class: 'ck-turn' }, 'Your turn') : h('span', { class: 'ck-wait' }, `${P(v.pub.turn) ? P(v.pub.turn).name : 'Someone'}'s turn`),
        statusChips(p)),
      h('div', { class: 'ck-gauges' },
        h('div', { class: 'battle-row' }, Hud.battleGauge(v.priv.battle, prev.battle, B.attack_cost), attackButton()),
        Hud.shieldMatrix(v.priv.shield, prev.shield)),
      h('div', { class: 'ck-side' }, Hud.dust(p.stardust, prev.dust), myTurn() ? comboPill() : null, counts(v.me)),
      myTurn() ? endTurnBtn() : null);
  }
  function endTurnBtn(small) {
    return h('button', { class: 'btn primary end-turn-btn' + (small ? ' sm' : ''), title: 'Shortcut: Space', on: { click: endTurn } },
      h('span', null, 'End turn'), h('span', { class: 'chev', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('kbd', null, 'Space'));
  }

  // ---------- the Hidden slot ----------
  // Yours shows your card under a veil (only you see it); rivals' show a card back.
  function hiddenPile(pid, w) {
    const p = P(pid), mine = pid === T.v.me;
    const uid = mine ? T.v.priv.hidden : null, d = uid && def(uid);
    const ready = !!(mine && d && Game.canReveal(T.v));
    const face = d ? h('div', { class: 'hidden-face' }, zoomable(Cards.render(d, { width: w }), d), h('span', { class: 'hidden-veil', 'aria-hidden': 'true' }, 'Hidden'))
      : p.hidden ? Cards.back(backUrl(), w) : h('div', { class: 'pile-empty', style: { width: w + 'px' } }, mine ? 'Hide a card' : 'Hidden');
    const title = mine
      ? (d ? (ready ? `Your hidden card: ${d.name}. Click to reveal it.` : `Your hidden card: ${d.name}. You can reveal it from your next turn on.`) : 'Your Hidden slot. Drag a card from your hand here to hide it face down.')
      : (p.hidden ? `${p.name} has a card hidden face down.` : `${p.name}'s Hidden slot is empty.`);
    return h('button', { class: 'pile hidden-pile' + (p.hidden ? ' filled' : '') + (ready ? ' ready' : ''), dataset: mine ? { drop: 'hidden:' + pid } : null, title,
      on: { click: e => { if (!justDragged() && mine) hiddenMenu(e); } } },
      face, h('small', { class: 'pile-label' }, ready ? 'Ready' : 'Hidden'));
  }
  function hiddenMenu(e) {
    const v = T.v, d = Game.hiddenDef(v);
    if (!d) { U.toast('Drag a card from your hand onto your Hidden slot, or choose "Hide it face down" on a card.'); return; }
    menu(e, [
      [`Reveal ${d.name}`, () => revealHidden(), Game.canReveal(v) ? (Auto.has(d) ? 'automated' : '') : 'from your next turn on'],
      ['Look at it', () => zoomCard(d)],
    ], 'Your hidden card');
  }
  async function hideCard(uid) {
    const r = await commit((x, force) => Game.hide(x, uid, {}, { force }), { label: 'hiding a card' });
    if (r && r.needsPay) askHidePay(uid);
  }
  // Hiding costs another card from your hand or a shard (Cloaked and Trap cards are free).
  function askHidePay(uid) {
    const v = T.v, d = def(uid);
    const others = v.priv.hand.filter(x => x !== uid);
    const pick = pay => { m.close(); commit((x, force) => Game.hide(x, uid, pay, { force }), { label: 'hiding a card' }); };
    const choice = (x, pay, w) => h('button', { class: 'pay-card', 'aria-label': `Pay with ${def(x).name}`, on: { click: () => pick(pay) } }, Cards.render(def(x), { width: w }));
    const m = U.modal(`Hide ${d.name} face down`, h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Filling your Hidden slot costs one more card: discard one from your hand, or spend a shard. Cloaked and Trap cards hide for free.'),
      others.length ? h('h3', null, 'Discard a card from your hand') : null,
      others.length ? h('div', { class: 'pay-grid' }, others.map(x => choice(x, { discard: x }, 96))) : null,
      v.priv.shards.length ? h('h3', null, 'Or spend a shard') : null,
      v.priv.shards.length ? h('div', { class: 'pay-grid' }, v.priv.shards.map(x => choice(x, { shard: x }, 80))) : null,
      !others.length && !v.priv.shards.length ? h('p', { class: 'warn-line' }, 'You have nothing to pay with right now.') : null), { wide: true });
  }
  async function revealHidden(choices = {}) {
    const uid = T.v.priv.hidden;
    const r = await commit((x, force) => Game.reveal(x, { force, choices }), { label: 'the reveal' });
    if (r && r.needs) { T.sel = { mode: 'target', kind: 'reveal', uid, needs: r.needs, i: 0, choices: { ...choices } }; paint(); }
  }

  // ---------- answering an attack ----------
  const secsLeft = pd => Math.max(0, Math.ceil((pd.expires - Date.now()) / 1000));
  function pendingInfo(pd) {
    const t = pd.target, tname = t.player ? (t.player === T.v.me ? 'you' : P(t.player).name) : (def(t.card) || {}).name || 'a unit';
    return `${P(pd.by).name} attacks ${tname} with ${pd.names}`;
  }
  function countdownEl(pd) {
    return h('div', { class: 'countdown', dataset: { countdown: pd.id }, role: 'timer' },
      h('div', { class: 'cd-track' }, h('i', { style: { width: Math.min(100, secsLeft(pd) / (Game.RESPONSE_MS / 1000) * 100) + '%' } })),
      h('span', { class: 'cd-text' }, secsLeft(pd) + 's'));
  }
  function responseEl() {
    const v = T.v, pd = v.pub.pending, d = Game.hiddenDef(v);
    const parry = !!d && Game.hasKeyword(d, 'parry');
    const trap = !!d && (Game.hasKeyword(d, 'trap') || parry);
    if (!d || !(Game.canReveal(v) || trap)) {
      autoPass(pd);
      return h('div', { class: 'toast-strip' }, `${pendingInfo(pd)}. Your hidden card can't be revealed until your next turn, so it goes through.`);
    }
    return h('div', { class: 'overlay respond' }, h('div', { class: 'overlay-card respond-card' + (trap ? ' trap' : '') },
      h('p', { class: 'hint' }, 'Incoming attack'),
      h('h2', null, parry ? 'Parry the attack?' : trap ? 'Spring your Trap?' : 'Reveal your hidden card?'),
      h('p', { class: 'muted' }, pendingInfo(pd) + '.'),
      Cards.render(d, { width: 190 }),
      countdownEl(pd),
      h('div', { class: 'row center wrap' },
        h('button', { class: 'btn primary', on: { click: () => answer(true) } }, parry ? `Parry with ${d.name}` : trap ? `Spring ${d.name}` : `Reveal ${d.name}`),
        h('button', { class: 'btn', on: { click: () => answer(false) } }, 'Let it through')),
      h('p', { class: 'hint' }, "If time runs out, the attack goes through.")));
  }
  async function answer(yes, choices = {}) {
    const uid = T.v.priv.hidden;
    const r = await commit((x, force) => Game.respond(x, yes, { choices, force }), { label: 'the answer', undoable: false });
    if (r && r.needs) { T.sel = { mode: 'target', kind: 'respond', uid, needs: r.needs, i: 0, choices: { ...choices } }; paint(); }
  }
  // A defender who can't reveal yet passes after a short, random pause,
  // so the attacker can't tell a Trap from a card that isn't ready.
  function autoPass(pd) {
    if (T.autoPass === pd.id) return;
    T.autoPass = pd.id;
    const t = T;
    setTimeout(() => {
      if (T !== t || !T.v.pub.pending || T.v.pub.pending.id !== pd.id || T.v.me !== pd.defender) return;
      commit(x => Game.respond(x, false), { undoable: false });
    }, 1500 + Math.random() * 1500);
  }
  function waitingEl() {
    const pd = T.v.pub.pending;
    return h('div', { class: 'toast-strip waiting', role: 'status' }, `${pendingInfo(pd)}. Waiting for ${P(pd.defender).name} to answer…`, countdownEl(pd));
  }
  // Every second while an attack waits: update the countdowns; once time is
  // up, the attacker (or anyone, a little later) lets the attack through.
  function pendingTick() {
    const pd = T.v && T.v.pub.pending;
    if (!pd) return;
    document.querySelectorAll('[data-countdown]').forEach(el => {
      const i = el.querySelector('.cd-track i'), txt = el.querySelector('.cd-text');
      if (i) i.style.width = Math.min(100, secsLeft(pd) / (Game.RESPONSE_MS / 1000) * 100) + '%';
      if (txt) txt.textContent = secsLeft(pd) + 's';
    });
    if (Date.now() < pd.expires || T.busy || T.settling === pd.id) return;
    const v = T.v, late = Date.now() >= pd.expires + 4000;
    if (!(S().backend.mode === 'demo' || v.me === pd.by || v.me === pd.defender || late)) return;
    T.settling = pd.id;
    commit(x => Game.resolvePending(x), { undoable: false }).finally(() => { if (T) T.settling = null; });
  }

  // ---------- the Forge: Shop, Star Cannon, round modifier ----------
  const canShop = () => Game.forgeMode(T.v.pub).mode === 'shop' && myTurn() && Game.shopAccess(T.v);
  function forgeBar() {
    const v = T.v, pub = v.pub, fm = Game.forgeMode(pub), mod = Game.activeMod(pub);
    const left = `${fm.roundsLeft} round${fm.roundsLeft === 1 ? '' : 's'} left`;
    const next = fm.mode === 'shop' ? 'then the Star Cannon' : 'then the Shop';
    const shots = pub.cannon || [];
    const opened = v.priv.shop && v.priv.shop.round === pub.round;
    return h('div', { class: 'forge-bar mode-' + fm.mode },
      h('div', { class: 'fb-mode' },
        h('span', { class: 'fb-icon', 'aria-hidden': 'true' }),
        h('div', null, h('strong', null, fm.mode === 'shop' ? 'The Forge is the Shop' : 'The Forge is the Star Cannon'), h('small', null, `${left}, ${next}`))),
      fm.mode === 'shop'
        ? h('div', { class: 'fb-body' }, canShop()
          ? h('button', { class: 'btn sm gold', on: { click: openShop } }, opened ? 'Back to the Shop' : 'Open the Shop')
          : h('span', { class: 'hint' }, myTurn() ? 'Send a unit into the Forge to shop this turn.' : 'Players with a unit in the Forge can shop on their turn.'))
        : h('div', { class: 'fb-body fb-shots' }, shots.length ? shots.map(shotChip)
          : h('span', { class: 'hint' }, `Attack with a unit in the Forge to load a shot (×${pub.balance.cannon_mult}). The cannon fires at the end of the round.`)),
      mod ? h('div', { class: 'fb-mod', title: 'Round modifier' }, h('strong', null, '✦ ' + mod.name), h('small', null, mod.text)) : null);
  }
  function shotChip(s) {
    const tname = s.target.player ? P(s.target.player).name : (def(s.target.card) || {}).name || 'a unit';
    const mine = s.by === T.v.me;
    return h('span', { class: 'shot-chip' + (mine ? ' mine' : '') },
      h('span', null, `${P(s.by).name} → ${tname}`), h('b', { title: 'Damage when it fires' }, String(s.amount)),
      mine && T.v.priv.shards.length ? h('button', { class: 'linkish', on: { click: e => boostMenu(s, e) } }, 'Boost') : null);
  }
  function boostMenu(s, e) {
    const B = T.v.pub.balance;
    menu(e, T.v.priv.shards.map(x => [`Sacrifice ${def(x).name}`, () => commit(v => Game.boostShot(v, s.id, x), { label: 'the boost' }), `shot ×${B.cannon_shard_mult}`]), 'Boost your shot with a shard');
  }
  async function openShop() {
    const v = T.v;
    if (!(v.priv.shop && v.priv.shop.round === v.pub.round)) {
      const r = await commit((x, force) => Game.shopOpen(x, { force }), { label: 'opening the Shop', undoable: false });
      if (!r) return;
    }
    showShop();
  }
  function showShop() {
    const body = h('div', { class: 'shop' });
    const paintShop = () => {
      const v = T.v, shop = v.priv.shop; if (!shop) return;
      const dust = P(v.me).stardust;
      fill(body,
        h('p', { class: 'muted shop-intro' }, h('span', { class: 'stock-chip' }, `Round ${v.pub.round} stock`), ' Only you can see these offers. The Shop restocks every round. You have ', h('strong', null, `${dust} Stardust`), '.'),
        h('div', { class: 'shop-grid' }, shop.offers.map((o, i) => {
          const price = Game.offerPrice(v, o), bought = shop.bought.includes(i), d = o.def && v.defs[o.def];
          return h('div', { class: 'shop-offer' + (bought ? ' bought' : '') + (o.deck ? ' deck' : '') },
            d ? zoomable(Cards.render(d, { width: 132 }), d) : h('div', { class: 'shop-art item-' + o.item, 'aria-hidden': 'true' }, h('span', null)),
            h('strong', null, d ? d.name : o.name),
            h('p', { class: 'hint' }, o.deck ? (o.empty ? 'Your deck is empty.' : 'A card from your own deck, at its cost. It goes to your hand.') : o.text),
            h('button', { class: 'btn sm' + (bought ? '' : ' primary'), disabled: bought || !!o.empty,
              on: { click: async () => { const r = await commit((x, force) => Game.buy(x, i, { force }), { label: 'buying ' + (d ? d.name : o.name) }); if (r) Sound.play('buy'); paintShop(); } } },
              bought ? 'Bought' : `Buy for ${price}`));
        })));
    };
    paintShop();
    U.modal('The Shop', body, { wide: true });
  }

  // ---------- drag and drop ----------
  // Hand cards and shards: onto your side to play, onto a target to play
  // it on that target, onto your discard pile to sell or discard.
  // Your units: onto a rival's Pilot or unit to attack, into the Forge
  // and back, or onto your discard pile.
  let drag = null, dragEndedAt = 0;
  const justDragged = () => Date.now() - dragEndedAt < 300;
  function draggable(el, src) {
    el.addEventListener('dragstart', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if ((e.button !== undefined && e.button !== 0) || !T || T.busy) return;
      if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while dragging
      const start = { x: e.clientX, y: e.clientY };
      const onMove = ev => {
        if (!drag) { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return; beginDrag(el, src); }
        dragMove(ev);
      };
      const onUp = ev => {
        window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
        if (drag) endDrag(ev, ev.type === 'pointercancel');
      };
      window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
    });
    return el;
  }

  function dropActions(src) {
    const v = T.v, acts = new Map();
    const els = [...document.querySelectorAll('[data-drop]')];
    const parts = el => el.dataset.drop.split(':');
    if (src.kind === 'hand' || src.kind === 'shard') {
      const from = src.kind === 'shard' ? 'shards' : 'hand';
      const d = def(src.uid);
      const myShot = (v.pub.cannon || []).find(x => x.by === v.me);
      let need = null;
      if (Auto.has(d)) { try { need = Auto.run(Game.combine(v), v.defs, v.me, src.uid, 'play', {}).needs[0] || null; } catch (e) { need = null; } }
      for (const el of els) {
        const [k, id] = parts(el);
        if (d.card_type === 'downgrade' && (k === 'zone' || k === 'player') && id !== v.me && !P(id).out) acts.set(el, { label: `Put ${d.name} on ${P(id).name}'s base`, run: () => playCard(src.uid, from, { base: id }) });
        else if (d.card_type === 'downgrade' && k === 'zone') continue;
        else if (k === 'zone' && id === v.me) acts.set(el, { label: src.kind === 'shard' ? `Use ${d.name}` : d.card_type === 'upgrade' ? `Put ${d.name} on your base` : `Play ${d.name}`, run: () => playCard(src.uid, from) });
        else if (k === 'discard' && id === v.me) acts.set(el, { label: src.kind === 'shard' ? 'Discard' : 'Sell or discard', run: () => discardOrSell(src, el) });
        else if ((k === 'player' || k === 'unit') && need && need.options.some(o => o.id === id)) acts.set(el, { label: `${d.name} on this`, run: () => playCard(src.uid, from, { [need.index]: id }) });
        else if (k === 'hidden' && id === v.me && src.kind === 'hand' && !v.priv.hidden) acts.set(el, { label: `Hide ${d.name} face down`, run: () => hideCard(src.uid) });
        else if (k === 'forge' && src.kind === 'shard' && myShot) acts.set(el, { label: `Boost your Star Cannon shot (×${v.pub.balance.cannon_shard_mult})`, run: () => commit(x => Game.boostShot(x, myShot.id, src.uid), { label: 'the boost' }) });
      }
    } else {
      const c = v.pub.cards[src.uid];
      if (!c) return acts;
      const inForge = Game.forgeOf(P(v.me)).includes(src.uid);
      const group = T.sel && T.sel.mode === 'attack' && T.sel.attackers.includes(src.uid) ? T.sel.attackers.slice() : [src.uid];
      const attack = target => () => { T.sel = null; return commit((x, force) => Game.attack(x, group, target, { force }), { label: 'the attack' }); };
      for (const el of els) {
        const [k, id] = parts(el);
        if (k === 'player' && id !== v.me && !P(id).out && Game.canHitPilots(v, group)) acts.set(el, { label: `Attack ${P(id).name}`, run: attack({ player: id }) });
        else if (k === 'unit' && v.pub.cards[id] && v.pub.cards[id].owner !== v.me && Game.canBeAttacked(v, id)) acts.set(el, { label: `Attack ${def(id).name}`, run: attack({ card: id }) });
        else if (k === 'forge' && !inForge) acts.set(el, { label: 'Move into the Forge', run: () => moveUnit(src.uid, 'forge') });
        else if (k === 'zone' && id === v.me && inForge) acts.set(el, { label: 'Move back to your base', run: () => moveUnit(src.uid, 'base') });
        else if (k === 'discard' && id === v.me) acts.set(el, { label: 'Move to your discard pile', run: () => commit(x => Game.tool(x, 'to_discard', { card: src.uid }), { label: 'the discard' }) });
      }
    }
    return acts;
  }

  function beginDrag(el, src) {
    hidePreview(); closeMenu(); clearTimeout(previewTimer);
    const d = def(src.uid);
    const label = h('span', { class: 'drag-label' }, 'Drag onto a glowing spot');
    const ghost = h('div', { class: 'drag-ghost' }, Cards.render(d, { width: 112 }), label);
    document.body.append(ghost);
    const acts = dropActions(src);
    acts.forEach((_, t) => t.classList.add('drop-ok'));
    el.classList.add('dragging');
    document.body.classList.add('is-dragging');
    drag = { el, src, ghost, label, acts, over: null };
  }
  function targetAt(x, y, acts) {
    for (const hit of document.elementsFromPoint(x, y)) {
      for (let n = hit; n && n !== document.body; n = n.parentElement) if (acts.has(n)) return n;
    }
    return null;
  }
  function dragMove(ev) {
    if (!drag) return;
    drag.ghost.style.left = ev.clientX + 'px';
    drag.ghost.style.top = ev.clientY + 'px';
    const t = targetAt(ev.clientX, ev.clientY, drag.acts);
    if (t !== drag.over) {
      if (drag.over) drag.over.classList.remove('drop-hover');
      if (t) t.classList.add('drop-hover');
      drag.over = t;
      drag.label.textContent = t ? drag.acts.get(t).label : 'Drag onto a glowing spot';
      drag.ghost.classList.toggle('will-drop', !!t);
    }
  }
  function endDrag(ev, cancelled) {
    const d = drag; drag = null;
    dragEndedAt = Date.now();
    d.ghost.remove();
    d.el.classList.remove('dragging');
    document.body.classList.remove('is-dragging');
    d.acts.forEach((_, t) => t.classList.remove('drop-ok', 'drop-hover'));
    if (cancelled) return;
    const t = targetAt(ev.clientX, ev.clientY, d.acts);
    if (t) d.acts.get(t).run(t);
  }
  function discardOrSell(src, el) {
    const d = def(src.uid), v = T.v;
    const sell = Math.round(Game.costOf(v, d) * v.pub.balance.sell_pct / 100);
    menu({ currentTarget: el }, [
      src.kind === 'hand' && d.card_type !== 'nova' ? [`Sell for ${sell} Stardust`, () => commit(x => Game.sell(x, src.uid), { label: 'selling ' + d.name })] : null,
      ['Discard it', () => commit(x => Game.tool(x, 'to_discard', { card: src.uid }), { label: 'the discard' }), 'sandbox'],
    ], d.name);
  }

  // ---------- menus ----------
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('mousedown', outside, true); } }
  function outside(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
  function menu(e, items, title) {
    closeMenu();
    hidePreview();
    const list = items.filter(Boolean);
    menuEl = h('div', { class: 'pop-menu', role: 'menu' },
      title ? h('p', { class: 'pop-title' }, title) : null,
      list.map(([label, fn, hint]) => h('button', { role: 'menuitem', on: { click: () => { closeMenu(); fn(); } } }, label, hint ? h('small', null, hint) : null)));
    document.body.append(menuEl);
    const r = (e.currentTarget || e.target).getBoundingClientRect();
    const w = 230;
    menuEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    const below = r.bottom + 6, hgt = menuEl.offsetHeight;
    menuEl.style.top = (below + hgt > window.innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : below) + 'px';
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    const first = menuEl.querySelector('button'); if (first) first.focus();
    menuEl.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeMenu(); });
  }

  function handMenu(uid, e) {
    if (justDragged()) return;
    const v = T.v, d = def(uid), cost = Game.costOf(v, d);
    const sell = Math.round(cost * v.pub.balance.sell_pct / 100);
    menu(e, [
      [`Play ${d.name}`, () => playCard(uid, 'hand'), cost ? `${cost} Stardust` + (Auto.has(d) ? ' · automated' : '') : Auto.has(d) ? 'automated' : ''],
      d.card_type !== 'nova' ? [`Sell for ${sell} Stardust`, () => commit(x => Game.sell(x, uid), { label: 'selling ' + d.name })] : null,
      !v.priv.hidden ? ['Hide it face down', () => hideCard(uid), Game.hasKeyword(d, 'cloaked') || Game.hasKeyword(d, 'trap') ? 'free' : 'costs a card or a shard'] : null,
      ['Look at it', () => zoomCard(d)],
      ['Discard it', () => commit(x => Game.tool(x, 'to_discard', { card: uid }), { label: 'the discard' }), 'sandbox'],
    ], d.name);
  }
  function shardMenu(uid, e) {
    if (justDragged()) return;
    const d = def(uid);
    menu(e, [
      [`Use ${d.name}`, () => playCard(uid, 'shards'), Auto.has(d) ? 'automated' : ''],
      ['Look at it', () => zoomCard(d)],
      ['Discard it', () => commit(x => Game.tool(x, 'to_discard', { card: uid }), { label: 'the discard' }), 'sandbox'],
    ], d.name);
  }

  function clickUnit(uid, e) {
    e.stopPropagation();
    if (justDragged()) return;
    const v = T.v, c = v.pub.cards[uid], d = def(uid);
    if (T.sel) {
      if (T.sel.mode === 'target' && isTarget({ card: uid })) return chooseTarget(uid);
      if (T.sel.mode === 'attack') {
        if (c.owner === v.me && c.str !== undefined && !c.exhausted) { toggleAttacker(uid); return; }
        if (T.sel.phase === 'aim' && c.owner !== v.me && c.str !== undefined) return doAttack({ card: uid });
      }
      return;
    }
    const mine = c.owner === v.me, isUnit = c.str !== undefined;
    menu(e, [
      mine && isUnit && myTurn() && !c.exhausted ? ['Attack', () => startAttack(uid), 'choose a target next, or drag it'] : null,
      mine && Game.hasKeyword(d, 'spend') ? [`Spend ${d.name}`, () => spendCard(uid), Game.spendPrice(d) ? `exhausts it, ${Game.spendPrice(d)} Stardust` : 'exhausts it'] : null,
      Game.rogueOffer(v, uid) ? ['Use its Rogue effect', () => useRogue(uid, true), Auto.has(d) ? 'automated' : 'by hand'] : null,
      Game.rogueOffer(v, uid) ? ["Don't use it", () => useRogue(uid, false)] : null,
      mine && isUnit ? (Game.forgeOf(P(c.owner)).includes(uid)
        ? ['Move back to your base', () => moveUnit(uid, 'base'), 'exhausts it']
        : ['Move into the Forge', () => moveUnit(uid, 'forge'), 'exhausts it']) : null,
      ['Look at it', () => zoomCard(d)],
      isUnit ? ['Set Strength…', () => askNumber(`Strength of ${d.name}`, c.str, val => commit(x => Game.tool(x, 'strength', { card: uid, value: val }), { label: 'the Strength change' })), 'sandbox'] : null,
      mine ? [c.exhausted ? 'Ready it' : 'Exhaust it', () => commit(x => Game.tool(x, 'exhaust', { card: uid }), { label: 'that' }), 'sandbox'] : null,
      mine ? ['Return to your hand', () => commit(x => Game.tool(x, 'to_hand', { card: uid }), { label: 'returning it' }), 'sandbox'] : null,
      ['Move to the discard pile', () => commit(x => Game.tool(x, 'to_discard', { card: uid }), { label: 'the discard' }), 'sandbox'],
    ], `${d.name} (${P(c.owner).name})`);
  }

  function clickPlayer(pid) {
    if (!T.sel) return;
    if (T.sel.mode === 'target' && isTarget({ player: pid })) chooseTarget(pid);
    else if (T.sel.mode === 'attack' && T.sel.phase === 'aim' && pid !== T.v.me && !P(pid).out) doAttack({ player: pid });
  }

  // ---------- playing cards and choosing targets ----------
  async function playCard(uid, from, choices = {}) {
    const r = await commit((x, force) => Game.play(x, uid, { from, force, choices }), { label: 'playing ' + def(uid).name });
    if (r && r.needs) { T.sel = { mode: 'target', uid, from, needs: r.needs, i: 0, choices: { ...choices } }; paint(); }
  }
  const moveUnit = (uid, where) => commit((x, force) => Game.move(x, uid, where, { force }), { label: 'the move' });
  async function spendCard(uid, choices = {}) {
    const r = await commit((x, force) => Game.spend(x, uid, { force, choices }), { label: 'spending ' + def(uid).name });
    if (r && r.needs) { T.sel = { mode: 'target', kind: 'spend', uid, needs: r.needs, i: 0, choices: { ...choices } }; paint(); }
  }
  async function useRogue(uid, use, choices = {}) {
    const r = await commit((x, force) => Game.rogue(x, uid, use, { force, choices }), { label: 'the Rogue effect' });
    if (r && r.needs) { T.sel = { mode: 'target', kind: 'rogue', uid, needs: r.needs, i: 0, choices: { ...choices } }; paint(); }
  }
  function isTarget(t) {
    if (!T.sel) return false;
    if (T.sel.mode === 'target') {
      const n = T.sel.needs[T.sel.i];
      return !!n && n.options.some(o => o.id === (t.player || t.card));
    }
    if (T.sel.mode === 'attack') {
      if (T.sel.phase !== 'aim') return false;
      if (t.player) return t.player !== T.v.me && !P(t.player).out && Game.canHitPilots(T.v, T.sel.attackers);
      const c = T.v.pub.cards[t.card];
      return !!c && c.owner !== T.v.me && Game.canBeAttacked(T.v, t.card);
    }
    return false;
  }
  async function chooseTarget(id) {
    const s = T.sel;
    s.choices[s.needs[s.i].index] = id;
    s.i += 1;
    if (s.i < s.needs.length) { paint(); return; }
    T.sel = null;
    if (s.kind === 'reveal') return revealHidden(s.choices);
    if (s.kind === 'respond') return answer(true, s.choices);
    if (s.kind === 'spend') return spendCard(s.uid, s.choices);
    if (s.kind === 'rogue') return useRogue(s.uid, true, s.choices);
    const r = await commit((x, force) => Game.play(x, s.uid, { from: s.from, force, choices: s.choices }), { label: 'playing ' + def(s.uid).name });
    if (r && r.needs) { T.sel = { mode: 'target', uid: s.uid, from: s.from, needs: r.needs, i: 0, choices: { ...s.choices } }; }
    paint();
  }

  // ---------- attacks ----------
  // Attacking: Commence an attack (or Attack on a unit) → choose your units
  // → Fire → choose a target.
  const readyUnits = () => Game.boardOf(P(T.v.me)).filter(u => T.v.pub.cards[u] && !T.v.pub.cards[u].exhausted);
  function startAttack(uid) { T.sel = { mode: 'attack', phase: 'pick', attackers: uid ? [uid] : [] }; paint(); }
  function commenceAttack() {
    if (!myTurn()) { U.toast("You can attack on your own turn.", 'error'); return; }
    if (!readyUnits().length) { U.toast('You have no ready units. Units ready at the start of your turn.', 'error'); return; }
    startAttack(null);
  }
  function attackButton() {
    if (!myTurn() || T.v.pub.status !== 'playing') return null;
    const B = T.v.pub.balance, on = T.sel && T.sel.mode === 'attack';
    return h('button', { class: 'btn sm attack-cta' + (on ? ' on' : ''), title: `Costs ${B.attack_cost}% Battle Bar, +${B.attack_extra_unit}% for each extra unit`,
      on: { click: () => (on ? (T.sel = null, paint()) : commenceAttack()) } }, on ? 'Cancel attack' : 'Commence attack');
  }
  function toggleAttacker(uid) {
    const a = T.sel.attackers;
    T.sel.attackers = a.includes(uid) ? a.filter(x => x !== uid) : [...a, uid];
    if (!T.sel.attackers.length) T.sel.phase = 'pick';
    paint();
  }
  async function doAttack(target) {
    const attackers = T.sel.attackers;
    T.sel = null;
    await commit((x, force) => Game.attack(x, attackers, target, { force }), { label: 'the attack' });
    paint();
  }

  // A Rogue unit just entered the middle (or started your turn there): offer its effect.
  function rogueBanner() {
    const v = T.v;
    if (v.pub.status !== 'playing' || v.pub.pending) return null;
    const uid = Game.forgeOf(P(v.me)).find(u => Game.rogueOffer(v, u));
    if (!uid) return null;
    const d = def(uid), text = String(d.text || '').replace(/\[Rogue\]:?\s*/i, '').replace(/\*\(|\)\*/g, '');
    return h('div', { class: 'sel-banner rogue', role: 'status' },
      h('div', null, h('strong', null, `${d.name}: Rogue`), h('p', { class: 'hint' }, text || 'Use its effect?')),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn sm primary', on: { click: () => useRogue(uid, true) } }, 'Use it'),
        h('button', { class: 'btn ghost sm', on: { click: () => useRogue(uid, false) } }, 'Not now')));
  }
  function selBanner() {
    const s = T.sel; if (!s) return rogueBanner();
    const cancel = h('button', { class: 'btn ghost sm', on: { click: () => { T.sel = null; paint(); } } }, 'Cancel');
    if (s.mode === 'target') {
      const n = s.needs[s.i];
      return h('div', { class: 'sel-banner', role: 'status' },
        h('div', null, h('strong', null, def(s.uid).name + ': '), 'choose ', n.kind === 'player' ? 'a player' : n.kind === 'shard' ? 'a shard' : 'a unit',
          h('p', { class: 'hint' }, n.text)),
        h('div', { class: 'row wrap' }, n.options.map(o => h('button', { class: 'btn sm', on: { click: () => chooseTarget(o.id) } }, o.label)), cancel));
    }
    const pv = Game.attackPreview(T.v, s.attackers, null);
    const n = s.attackers.length, ready = readyUnits();
    const costLine = n ? `Costs ${pv.cost}% Battle Bar (you have ${T.v.priv.battle}%). ${pv.text}.` : `An attack costs ${T.v.pub.balance.attack_cost}% Battle Bar, +${T.v.pub.balance.attack_extra_unit}% for each extra unit (you have ${T.v.priv.battle}%).`;
    const warn = pv.problem && !/target|at least one/.test(pv.problem) ? h('p', { class: 'warn-line' }, pv.problem) : null;
    if (s.phase === 'aim') {
      return h('div', { class: 'sel-banner attack aim', role: 'status' },
        h('div', null, h('strong', null, 'Fire: '), Game.canHitPilots(T.v, s.attackers)
          ? 'click a rival Pilot or an enemy unit in the middle to attack it.'
          : 'click an enemy unit in the middle (or a Guard) to attack it. To attack a Pilot, every attacker has to be in the middle.', h('p', { class: 'hint' }, costLine), warn),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn ghost sm', on: { click: () => { s.phase = 'pick'; paint(); } } }, 'Back'), cancel));
    }
    return h('div', { class: 'sel-banner attack', role: 'status' },
      h('div', null, h('strong', null, 'Commence an attack: '), `choose the units that attack (${n} of ${ready.length} ready chosen).`, h('p', { class: 'hint' }, costLine), warn),
      h('div', { class: 'row wrap' },
        ready.length > n ? h('button', { class: 'btn ghost sm', on: { click: () => { s.attackers = ready.slice(); paint(); } } }, 'All ready units') : null,
        h('button', { class: 'btn primary sm fire-btn', disabled: !n, on: { click: () => { s.phase = 'aim'; paint(); } } }, n ? `Fire with ${n}` : 'Fire'),
        cancel));
  }

  // ---------- overlays: mulligan, Nova offer, match over ----------
  function overlays() {
    const v = T.v, pub = v.pub, me = P(v.me);
    if (pub.status === 'mulligan' && me.mulligan === 'pending') return mulliganEl();
    if (pub.status === 'mulligan') {
      const waiting = pub.seats.filter(p => P(p).mulligan === 'pending').map(p => P(p).name);
      return h('div', { class: 'toast-strip' }, `Waiting for ${waiting.join(', ')} to choose their starting hand…`);
    }
    if (pub.status === 'playing' && pub.pending) {
      if (pub.pending.defender === v.me) return T.sel && T.sel.kind === 'respond' ? null : responseEl();
      return waitingEl();
    }
    if (v.priv.offer) return offerEl();
    if (pub.status === 'over') {
      return h('div', { class: 'overlay' }, h('div', { class: 'overlay-card victory' },
        h('p', { class: 'hint' }, 'Match over'),
        h('h2', null, pub.winner ? (pub.winner === v.me ? 'You win!' : `${P(pub.winner).name} wins!`) : 'Nobody wins'),
        pub.winner && T.v.defs[P(pub.winner).pilot] ? Cards.render(T.v.defs[P(pub.winner).pilot], { width: 180, className: 'victory-card' }) : null,
        h('div', { class: 'row center' }, h('button', { class: 'btn primary', on: { click: () => App.go('play') } }, 'Back to Play'),
          h('button', { class: 'btn', on: { click: e => e.target.closest('.overlay').remove() } }, 'Look at the table'))));
    }
    return null;
  }

  function mulliganEl() {
    const back = new Set();
    const grid = h('div', { class: 'mull-grid' });
    const btn = h('button', { class: 'btn primary' });
    const paintM = () => {
      fill(grid, ...T.v.priv.hand.map(uid => {
        const d = def(uid), nova = d.card_type === 'nova';
        return h('button', { class: 'mull-card' + (back.has(uid) ? ' back' : ''), disabled: nova, title: nova ? 'Your first Nova stays in your hand' : back.has(uid) ? 'Goes back' : 'Click to put it back',
          'aria-pressed': String(back.has(uid)), on: { click: () => { back.has(uid) ? back.delete(uid) : back.add(uid); paintM(); } } },
          Cards.render(d, { width: 150 }), back.has(uid) ? h('span', { class: 'mull-tag' }, 'Put back') : null);
      }));
      btn.textContent = back.size ? `Put back ${back.size} and draw new ones` : 'Keep this hand';
    };
    btn.addEventListener('click', () => commit(x => Game.mulligan(x, [...back]), { undoable: false }));
    paintM();
    return h('div', { class: 'overlay' }, h('div', { class: 'overlay-card' },
      h('h2', null, 'Your starting hand'),
      h('p', { class: 'muted' }, `Click any cards you want to put back. You draw the same number of new ones, once. Your first Nova arrives after everyone has chosen.`),
      grid, h('div', { class: 'row center' }, btn)));
  }

  function offerEl() {
    const uid = T.v.priv.offer, d = def(uid);
    return h('div', { class: 'overlay' }, h('div', { class: 'overlay-card offer' },
      h('p', { class: 'hint' }, 'Your shield blocked an attack'),
      h('h2', null, 'A Nova for you'),
      Cards.render(d, { width: 200 }),
      h('p', { class: 'muted' }, 'Play it right now for free with Reflex, or keep it in your hand for later (it then costs ' + T.v.pub.balance.nova_cost + ' Stardust).'),
      h('div', { class: 'row center wrap' },
        h('button', { class: 'btn primary', on: { click: () => playCard(uid, 'offer') } }, 'Play it now, free'),
        h('button', { class: 'btn', on: { click: () => commit(Game.keepOffer, { label: 'keeping the Nova' }) } }, 'Keep it in my hand'))));
  }

  // ---------- side panel: log, Math, tools ----------
  // Low HP: the edges of the screen pulse red.
  const dangerEl = () => { const p = P(T.v.me); return p && !p.out && p.hp > 0 && p.hp <= T.v.pub.balance.pilot_hp * 0.3 ? h('div', { class: 'danger-vignette', 'aria-hidden': 'true' }) : null; };
  // After the stage is sized (fitStage), so floaters start in the right place.
  function afterPaint() { const el = T.el; requestAnimationFrame(() => { if (T && T.el === el) { Hud.play(el); Hud.tiltHand(el); } }); }
  const wrapClass = () => (T.sel ? ' selecting sel-' + T.sel.mode : '') + (settings.side === 'hide' ? ' side-hidden' : '');
  const setSide = val => { settings.side = val; save(SIDE_KEY, val); paint(); };
  // The Log / Math / Tools panel, or (hidden) a slim tab to bring it back.
  function sideAside() {
    if (settings.side === 'hide') return h('button', { class: 'side-reveal', title: 'Show the Log, Math and Tools panel', 'aria-label': 'Show the Log, Math and Tools panel', on: { click: () => setSide('show') } }, h('span', null, 'Log · Math · Tools'));
    return h('aside', { class: 'table-side' }, sideEl());
  }
  function sideEl() {
    const tabs = [['log', 'Log'], ['math', 'Math'], ['tools', 'Tools']];
    const body = h('div', { class: 'side-body' }, T.side === 'log' ? logEl() : T.side === 'math' ? mathEl() : toolsEl());
    setTimeout(() => { const l = document.querySelector('.log-list'); if (l) l.scrollTop = l.scrollHeight; }, 0);
    return [h('div', { class: 'side-head' }, h('div', { class: 'seg side-tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', { role: 'tab', 'aria-selected': String(T.side === id), class: 'seg-btn' + (T.side === id ? ' on' : ''),
      on: { click: () => { T.side = id; paint(); } } }, label))),
      h('button', { class: 'btn ghost sm side-hide', title: 'Hide this panel to make the table bigger', 'aria-label': 'Hide this panel', on: { click: () => setSide('hide') } }, '⟩')), body];
  }
  function logEl() {
    return h('ol', { class: 'log-list' }, T.v.pub.log.map(l => h('li', null, l.text)));
  }
  function mathEl() {
    const v = T.v, B = v.pub.balance, combo = v.pub.combo || 0;
    const cm = Auto.comboMult({ combo, balance: B }), next = Auto.comboMult({ combo: combo + 1, balance: B });
    const rounding = { nearest: 'to the nearest whole number', down: 'down', up: 'up' }[B.rounding] || 'to the nearest whole number';
    return h('div', { class: 'math-panel' },
      h('div', { class: 'math-live' },
        h('p', null, h('strong', null, 'Combo now: '), `×${Math.round(cm * 100) / 100} (${combo} card${combo === 1 ? '' : 's'} this turn)`),
        h('p', null, h('strong', null, 'One more card: '), `×${Math.round(next * 100) / 100}`),
        h('p', { class: 'hint' }, `Each card multiplies output by ×${B.combo_mult}. Results round ${rounding}, at the very end.`)),
      h('h3', null, 'Calculations'),
      v.pub.math.length ? h('ol', { class: 'math-list' }, v.pub.math.slice().reverse().map(m => h('li', null, h('span', { class: 'hint' }, `${m.who}, round ${m.round}`), h('code', null, m.text))))
        : h('p', { class: 'hint' }, 'Attacks, combos and automated effects show their maths here.'));
  }
  function toolsEl() {
    const v = T.v, pub = v.pub;
    const tokens = Object.values(v.defs).filter(d => d.card_type === 'token');
    const playerSel = h('select', { 'aria-label': 'Player' }, pub.seats.map(pid => h('option', { value: pid }, P(pid).name)));
    const tool = (kind, args, label, opts = {}) => commit(x => Game.tool(x, kind, args), { label, ...opts });
    const btn = (text, onClick, title) => h('button', { class: 'btn sm', title, on: { click: onClick } }, text);
    // −/+ steps for a number, plus "Set…" to type one.
    const stepper = (name, get, set, steps = [-5, -1, 1, 5]) => h('div', { class: 'tool-steps', role: 'group', 'aria-label': name },
      steps.map(n => h('button', { class: 'btn ghost sm step', 'aria-label': `${n > 0 ? 'Add' : 'Take away'} ${Math.abs(n)} ${name}`, on: { click: () => set(get() + n) } }, (n > 0 ? '+' : '−') + Math.abs(n))),
      h('button', { class: 'btn ghost sm', on: { click: () => askNumber(name, get(), set) } }, 'Set…'));
    const fm = Game.forgeMode(pub), mods = pub.mods || [], mod = Game.activeMod(pub);
    const shots = (pub.cannon || []).length;
    // Any card in this match (everyone's decks, the shared deck, tokens), by name.
    const pool = Object.entries(v.defs).filter(([, d]) => d.card_type !== 'pilot').sort((a, b) => a[1].name.localeCompare(b[1].name));
    const cardSel = h('select', { 'aria-label': 'Card to take' }, pool.map(([id, d]) => h('option', { value: id }, `${d.name} (${(Data.TYPES[d.card_type] || {}).name || d.card_type})`)));
    const modSel = h('select', { 'aria-label': 'Round modifier' }, h('option', { value: '' }, 'No modifier'), mods.map(m => h('option', { value: m.id, selected: !!mod && mod.id === m.id }, m.name)));
    return h('div', { class: 'tools' },
      h('p', { class: 'hint' }, 'The table is a sandbox: fix anything by hand. Everyone sees what you change in the log.'),
      h('div', { class: 'tool-row' },
        h('button', { class: 'btn sm', on: { click: undo } }, 'Undo'), h('span', { class: 'hint' }, canUndo() ? `Undo ${T.undo[T.undo.length - 1].label}` : 'Nothing to undo right now')),

      h('h3', null, 'Combo and rounds'),
      h('div', { class: 'tool-line' }, h('span', null, `Combo: ${pub.combo || 0} (×${Math.round(Game.comboOf(pub) * 100) / 100})`),
        stepper('combo', () => pub.combo || 0, val => tool('combo', { value: val }, 'the combo change'), [-1, 1, 3])),
      h('div', { class: 'tool-line' }, h('span', null, `Round ${pub.round}`),
        stepper('round', () => pub.round, val => tool('round', { value: val }, 'the round change'), [-1, 1])),
      h('div', { class: 'tool-row' },
        btn(fm.mode === 'shop' ? 'Forge: switch to Cannon' : 'Forge: switch to Shop', () => tool('forge_flip', {}, 'the Forge switch'), 'Switches the Forge between the Shop and the Star Cannon')),
      mods.length ? h('div', { class: 'tool-row' }, modSel, btn('Apply', () => tool('modifier', { id: modSel.value }, 'the modifier'))) : null,
      shots ? h('div', { class: 'tool-row' }, btn(`Empty the Star Cannon (${shots} shot${shots === 1 ? '' : 's'})`, () => tool('cannon_clear', {}, 'emptying the cannon'))) : null,

      h('h3', null, 'Cards'),
      h('div', { class: 'tool-row' },
        btn('Draw a card', () => tool('draw', {}, 'the draw', { undoable: false })),
        btn('Draw a shard', () => tool('draw_shared', {}, 'the draw', { undoable: false }), 'Draws from the shared deck'),
        btn('Ready all my units', () => tool('ready_all', {}, 'readying'))),
      h('div', { class: 'tool-row' }, cardSel, btn('Take into my hand', () => tool('give_card', { def: cardSel.value }, 'the card'))),
      tokens.length ? h('div', { class: 'tool-row' },
        h('select', { 'aria-label': 'Token', id: 'tok-sel' }, tokens.map(t => h('option', { value: t.id }, `${t.name}${t.strength != null ? ` (${t.strength})` : ''}`))),
        btn('Make a token', () => { const id = document.getElementById('tok-sel').value; tool('token', { def: id }, 'the token'); })) : null,
      h('p', { class: 'hint' }, 'To take a card back from your discard pile, open the pile and press To my hand.'),

      h('h3', null, 'Bars'),
      h('div', { class: 'tool-line' }, h('span', null, `Battle ${v.priv.battle}%`), stepper('Battle Bar (%)', () => v.priv.battle, val => tool('bar', { bar: 'battle', value: val }, 'the bar change'), [-25, -5, 5, 25])),
      h('div', { class: 'tool-line' }, h('span', null, `Shield ${v.priv.shield}%`), stepper('Shield Bar (%)', () => v.priv.shield, val => tool('bar', { bar: 'shield', value: val }, 'the bar change'), [-25, -5, 5, 25])),

      h('h3', null, 'Players'),
      h('div', { class: 'tool-row' }, playerSel),
      h('div', { class: 'tool-line' }, h('span', null, 'HP'), stepper('HP', () => P(playerSel.value).hp, val => tool('hp', { player: playerSel.value, value: val }, 'the HP change'))),
      h('div', { class: 'tool-line' }, h('span', null, 'Stardust'), stepper('Stardust', () => P(playerSel.value).stardust, val => tool('stardust', { player: playerSel.value, value: val }, 'the Stardust change'), [-10, -5, 5, 10])),
      h('h3', null, 'Table view'),
      h('div', { class: 'seg' }, [['3d', 'Tilted (2.5D)'], ['flat', 'Flat']].map(([id, label]) => h('button', { class: 'seg-btn' + (settings.view === id ? ' on' : ''), 'aria-pressed': String(settings.view === id),
        on: { click: () => { settings.view = id; save(VIEW_KEY, id); paint(); } } }, label))),
      h('p', { class: 'hint' }, "Rivals' cards face:"),
      h('div', { class: 'seg' }, [['me', 'Me (easy to read)'], ['them', 'Them (like a real table)']].map(([id, label]) => h('button', { class: 'seg-btn' + (settings.face === id ? ' on' : ''), 'aria-pressed': String(settings.face === id),
        on: { click: () => { settings.face = id; save(FACE_KEY, id); paint(); } } }, label))),
      h('h3', null, 'Animations'),
      h('div', { class: 'seg' }, [['full', 'Full'], ['fast', 'Fast'], ['off', 'Off']].map(([id, label]) => h('button', { class: 'seg-btn' + (Anim.getSpeed() === id ? ' on' : ''), 'aria-pressed': String(Anim.getSpeed() === id),
        on: { click: () => { Anim.setSpeed(id); paint(); } } }, label))),
      h('div', { class: 'tool-row' },
        h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: Anim.getShake(), on: { change: e => Anim.setShake(e.target.checked) } }), 'Screen shake on big hits')),
      window.Sound ? Sound.controls() : null,
      h('h3', null, 'Leaving'),
      h('div', { class: 'tool-row' },
        !P(v.me).out && pub.status !== 'over' ? h('button', { class: 'btn danger sm', on: { click: async () => { if (await U.ask('Concede this match? Your Pilot leaves the game.', 'Concede', true)) commit(x => Game.tool(x, 'concede'), { undoable: false }); } } }, 'Concede') : null,
        pub.host === v.me && pub.status !== 'over' ? h('button', { class: 'btn ghost sm', on: { click: async () => {
          const pid = playerSel.value;
          if (pid === v.me) { U.toast('Pick another player in the list first.', 'error'); return; }
          if (await U.ask(`Remove ${P(pid).name} from the match?`, 'Remove', true)) commit(x => Game.tool(x, 'remove', { player: pid }), { undoable: false });
        } } }, 'Remove player…') : null));
  }

  // ---------- small dialogs ----------
  function askNumber(title, value, onOk) {
    const input = h('input', { type: 'number', value, inputmode: 'numeric', 'aria-label': title });
    const m = U.modal(title, h('form', { class: 'stack', on: { submit: e => { e.preventDefault(); const n = Number(input.value); if (!Number.isFinite(n)) return; m.close(); onOk(n); } } },
      input, h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, 'Set'))));
    setTimeout(() => input.select(), 0);
  }
  function zoomCard(d) { U.modal(d.name, h('div', { class: 'card-zoom' }, Cards.render(d, { width: 300 }), Auto.has(d) ? h('ul', { class: 'auto-list-small' }, Auto.cleanList(d.auto).map(e => h('li', null, Auto.describe(e)))) : null)); }
  function showDiscard(pid) {
    const p = P(pid), mine = pid === T.v.me;
    U.modal(`${p.name}'s discard pile (${p.discard.length})`, p.discard.length
      ? h('div', { class: 'discard-grid' }, p.discard.slice().reverse().map(uid => {
        const d = def(uid); if (!d) return null;
        return h('div', { class: 'discard-item' }, Cards.render(d, { width: 130 }),
          mine ? h('button', { class: 'btn ghost sm', on: { click: e => { e.target.closest('.modal-backdrop').remove(); commit(x => Game.tool(x, 'to_hand', { card: uid }), { label: 'returning it' }); } } }, 'To my hand') : null);
      }))
      : h('p', { class: 'hint' }, 'Nothing here yet.'), { wide: true });
  }

  // Hovering a card shows a big readable copy beside it.
  let preview = null, previewTimer = null;
  function zoomable(el, d) {
    el.addEventListener('mouseenter', () => { clearTimeout(previewTimer); previewTimer = setTimeout(() => showPreview(el, d), 280); });
    el.addEventListener('mouseleave', () => { clearTimeout(previewTimer); hidePreview(); });
    return el;
  }
  function showPreview(el, d) {
    hidePreview();
    if (!document.body.contains(el) || menuEl) return;
    preview = h('div', { class: 'card-preview' }, Cards.render(d, { width: 250 }));
    document.body.append(preview);
    const r = el.getBoundingClientRect(), w = 250, hh = 350;
    let x = r.right + 12; if (x + w > window.innerWidth - 8) x = r.left - w - 12;
    const y = Math.max(8, Math.min(window.innerHeight - hh - 8, r.top + r.height / 2 - hh / 2));
    preview.style.left = Math.max(8, x) + 'px'; preview.style.top = y + 'px';
  }
  function hidePreview() { if (preview) { preview.remove(); preview = null; } }

  // ---------- animations from the match state ----------
  function locate(at) {
    if (!at) return null;
    if (at.card) { const el = document.querySelector(`[data-uid="${at.card}"]`); if (el) return el; const c = T.v.pub.cards[at.card]; if (c) at = { player: c.owner }; else return null; }
    if (at.forge) return document.querySelector('.ring3d .ring-core') || document.querySelector('.forge-panel');
    if (at.player) return document.querySelector(`.seat-pilot[data-player="${at.player}"]`) || document.querySelector(`[data-seat="${at.player}"]`);
    return null;
  }
  // Screen boxes of every card on the table and in your hand, keyed by uid.
  function snapRects() {
    const out = {};
    for (const el of document.querySelectorAll('[data-uid]')) { const r = el.getBoundingClientRect(); if (r.width) out[el.dataset.uid] = { left: r.left, top: r.top, width: r.width, height: r.height }; }
    return out;
  }
  // Where a card played by someone comes from: your hand, or their seat.
  function sourceRect(e, prevRects) {
    if (prevRects && prevRects[e.card]) return prevRects[e.card];
    const el = e.by === T.v.me ? document.querySelector('.hand-zone, .fan') : document.querySelector(`.zone3d[data-seat="${e.by}"] .plate, [data-seat="${e.by}"] .seat-info, [data-seat="${e.by}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left + r.width / 2 - 45, top: r.top + (e.by === T.v.me ? 0 : r.height / 2 - 63), width: 90, height: 126 };
  }
  const pilotColours = pid => {
    const d = P(pid) && T.v.defs[P(pid).pilot];
    const cols = ((d && d.colours) || []).map(c => Data.colour(c).hex);
    return cols.length ? cols : ['#79c5d6', '#88a8f2'];
  };
  // One Star Cannon shot: the turret turns to the target, charges, recoils
  // and fires from the muzzle. After the last shot it settles back.
  // Where something is on the table (design units), for aiming the 3D cannon.
  function tablePos(at) {
    const pid = at.player || (T.v.pub.cards[at.card] && T.v.pub.cards[at.card].owner);
    const spot = pid === T.v.me ? 's' : ((placements().find(x => x.pid === pid) || {}).spot || 'n');
    const g = spotGeom(spot, T.v.pub.seats.length);
    // Aim at the Pilot's end of the seat for Pilots, the middle for units.
    const lean = at.player ? -0.28 : 0;
    const rad = g.r * Math.PI / 180;
    return [g.x + Math.cos(rad) * g.w * lean, g.y + Math.sin(rad) * g.w * lean];
  }
  async function cannonShot(e) {
    if (!T) return;
    const obj = document.querySelector('.forge-object.cannon');
    let from;
    if (obj && obj.classList.contains('c3')) {
      // The turret swivels on the table, the reticle locks on, it charges and fires.
      Anim.lockOnAt(locate(e.to));
      const [x, y] = tablePos(e.to);
      await ForgeArt.aim3d(obj, x - 500, y - 372);
      if (!T) return;
      const tip = await ForgeArt.fire3d(obj);
      if (!T) return;
      ForgeArt.spend3d(obj);
      from = tip && tip.isConnected ? tip : document.querySelector('.c3-tip');
      Anim.tracer(from, locate(e.to));
      Anim.shake(0.5);
    } else {
      Sound.play('cannon_charge');
      const tip = obj ? await ForgeArt.fire(obj, locate(e.to)) : null;
      if (!T) return;
      Sound.play('cannon');
      if (obj) ForgeArt.spend(obj);
      // The table may have repainted while the cannon turned: find things again.
      from = tip && tip.isConnected ? tip : document.querySelector('.forge-object.cannon .cn-tip');
    }
    Anim.shoot(from || locate(e.from), locate(e.to), e.colour, { power: e.power, big: true, swerve: true, noReticle: !!(obj && obj.classList.contains('c3')) });
    T.firing = Math.max(0, (T.firing || 1) - 1);
    if (!T.firing) setTimeout(() => {
      if (!T || T.firing) return;
      Anim.cinema(false);
      const c = document.querySelector('.forge-object.cannon');
      if (c && c.classList.contains('c3')) { ForgeArt.vent(c); ForgeArt.rest3d(c); }
      if (Game.forgeMode(T.v.pub).mode !== 'cannon') setTimeout(() => T && !T.firing && paint(), 700);
      else if (c && !c.classList.contains('c3')) ForgeArt.restPose(c);
    }, 1600);
  }
  function celebrate() {
    const w = T.v.pub.winner;
    Anim.fireworks(w ? [...pilotColours(w), '#dbb764', '#ffffff'] : undefined, 12);
    if (window.Sound) Sound.play(w === T.v.me ? 'win' : 'lose');
  }
  function playFx(first, prevRects) {
    const fx = T.v.pub.fx || [];
    const top = fx.length ? fx[fx.length - 1].id : 0;
    if (first || T.lastFx == null) { T.lastFx = top; return; }
    const fresh = fx.filter(e => e.id > T.lastFx);
    T.lastFx = top;
    let delay = 0;
    const fast = Anim.getSpeed() === 'fast';
    // A Star Cannon volley: keep the cannon up and fire one shot at a time.
    const volley = fresh.filter(e => e.kind === 'shoot' && e.swerve).length;
    if (volley) { T.firing = volley; paint(); Anim.cinema(true); delay += fast ? 250 : 500; }
    for (const e of fresh) {
      if (e.kind === 'shoot' && e.swerve) {
        setTimeout(() => cannonShot(e), delay);
        delay += fast ? 1150 : 2300;
        // Let the last shot land before anything else (banners) plays.
        if (e === fresh.filter(x => x.kind === 'shoot' && x.swerve).pop()) delay += fast ? 900 : 1800;
        continue;
      }
      setTimeout(() => {
        if (!T) return;
        switch (e.kind) {
          case 'shoot': {
            const from = locate(e.from), to = locate(e.to);
            if (e.from && e.from.card) Anim.lunge(from, to);
            Anim.shoot(from, to, e.colour, { power: e.power, big: e.big, swerve: e.swerve });
            break;
          }
          case 'num': Anim.num(locate(e.at), e.text); break;
          case 'block': {
            // A full shield: crystals in the Pilot's colours across their side.
            const pid = e.at && e.at.player;
            if (pid) Anim.crystals(document.querySelector(`.zone3d[data-seat="${pid}"]`) || document.querySelector(`[data-seat="${pid}"]`), locate(e.at), pilotColours(pid));
            else Anim.block(locate(e.at));
            break;
          }
          case 'burst': Anim.burst(locate(e.at), e.colour); break;
          case 'down': Anim.down(locate(e.at)); break;
          case 'shatter': Anim.shatter(prevRects && prevRects[e.card], e.colour); break;
          case 'dissolve': Anim.dissolve(prevRects && prevRects[e.card]); break;
          case 'lastlight': { const el = locate(e.at); Anim.burst(el, '#dbb764'); Anim.num(el, 'Last Light', '#dbb764'); break; }
          case 'play': {
            if (!e.from) { Anim.burst(locate({ card: e.card }), e.colour); break; }
            const d = T.v.defs[e.def]; if (!d) break;
            const ghost = Cards.render(d, { width: 100 });
            const onTable = document.querySelector(`.unit[data-uid="${e.card}"]`);
            if (onTable) Anim.fly(ghost, sourceRect(e, prevRects), onTable, e.colour);
            else if (d.card_type !== 'nova') Anim.cast(ghost, sourceRect(e, prevRects), document.querySelector('.ring3d .ring-core, .forge-panel'), e.colour);
            break;
          }
          case 'nova': {
            const d = T.v.defs[e.def]; if (!d) break;
            const pilot = T.v.defs[P(e.by).pilot];
            const cols = (d.colours && d.colours.length ? d.colours : (pilot && pilot.colours) || []).map(c => Data.colour(c).hex);
            Anim.nova({ cardEl: Cards.render(d, { width: e.signature ? 300 : 250 }), pilotEl: pilot ? Cards.render(pilot, { width: 230 }) : null,
              colours: e.signature && pilot ? pilot.colours.map(c => Data.colour(c).hex) : cols.length ? cols : undefined,
              title: d.name, sub: e.signature ? `${P(e.by).name}'s signature Nova` : `${P(e.by).name} plays a Nova`, signature: e.signature });
            break;
          }
          case 'reveal': {
            const el = locate({ card: e.card });
            Anim.flash(el, 'fx-reveal'); Anim.burst(el, e.colour);
            if (window.Sound) Sound.play('reveal');
            if (e.during && T.v.pub.pending == null) {
              const shooterSide = locate({ player: e.by });
              if (e.parry) Anim.parryShield(shooterSide);
              else if (e.trap) Anim.snap(shooterSide);
            }
            break;
          }
          case 'boost': { const c = document.querySelector('.forge-object.cannon'); if (c && c.classList.contains('c3')) ForgeArt.flare3d(c); else ForgeArt.flare(c); Sound.play('reveal'); break; }
          case 'crate': ForgeArt.crate(document.querySelector('.forge-object.shop') || document.querySelector('.ring3d, .forge-panel'), locate({ player: e.by })); break;
          case 'modifier': Anim.banner(e.text, e.sub, 'modifier'); break;
          case 'forge': Anim.banner(e.text, '', 'forge'); break;
          case 'restock': {
            // New offers for everyone: crates rain onto the Shop.
            const shopEl = document.querySelector('.forge-object.shop') || document.querySelector('.ring3d, .forge-panel');
            if (shopEl) { shopEl.classList.remove('restocking'); void shopEl.offsetWidth; shopEl.classList.add('restocking'); setTimeout(() => shopEl.classList.remove('restocking'), 1800); }
            const r = shopEl && shopEl.getBoundingClientRect();
            const sky = k => ({ getBoundingClientRect: () => ({ left: r.left + (k - 1) * 110, top: r.top - 240, width: r.width, height: 20, right: r.right + (k - 1) * 110, bottom: r.top - 220 }) });
            if (r) for (let k = 0; k < 3; k++) setTimeout(() => ForgeArt.crate(sky(k), shopEl), k * 180);
            Hud.toast('The Shop restocks', 'New offers for everyone this round');
            break;
          }
        }
      }, delay);
      delay += e.kind === 'shoot' ? (e.swerve ? (fast ? 500 : 1000) : fast ? 300 : 650)
        : e.kind === 'nova' ? (e.signature ? 2700 : 1300) * (fast ? 0.5 : 1)
        : e.kind === 'modifier' || e.kind === 'forge' ? 1400 : e.kind === 'play' && e.from ? (fast ? 280 : 560) : 120;
    }
  }

  // Keys: Esc cancels targeting. Space fires a chosen attack, or ends your
  // turn. Nothing happens while you type or have a dialog open.
  document.addEventListener('keydown', e => {
    if (!T || !T.v || !document.body.contains(T.el)) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (e.key === 'Escape' && T.sel) { T.sel = null; paint(); return; }
    if (e.code !== 'Space' && e.key !== ' ') return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat || T.busy) return;
    const pub = T.v.pub;
    if (pub.status !== 'playing' || !myTurn() || pub.pending || T.v.priv.offer) return;
    if (T.sel && T.sel.mode === 'attack') {
      if (T.sel.phase === 'pick' && T.sel.attackers.length) { T.sel.phase = 'aim'; paint(); }
      return;
    }
    if (T.sel) return;
    U.toast('Turn ended (Space).');
    endTurn();
  });

  return { open, close };
})();
