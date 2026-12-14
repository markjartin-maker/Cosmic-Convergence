// Decks: your decks and friends' decks, the Pilot picker, and the
// deck builder (pick a Pilot, 40 cards in its colours, 4 Novas).
window.DeckViews = (() => {
  const { h } = U;
  const S = () => App.state;
  const byId = () => Object.fromEntries(S().cards.map(c => [c.id, c]));
  const pilots = () => S().cards.filter(c => c.card_type === 'pilot').sort((a, b) => a.name.localeCompare(b.name));

  // ---------- list ----------
  async function renderList(el) {
    const wrap = h('section', { class: 'page' });
    el.append(wrap);
    let decks = [];
    try { decks = await S().backend.listDecks(); }
    catch (e) { U.toast(e.message, 'error'); }
    const mine = decks.filter(d => d.owner === S().me.id);
    const theirs = decks.filter(d => d.owner !== S().me.id);

    const tile = (d, own) => {
      const pilot = byId()[d.pilot_id];
      const r = Decks.check(d, S().cards, S().config);
      return h('article', { class: 'deck-tile' },
        h('div', { class: 'deck-tile-card' }, pilot ? Cards.render(pilot, { width: 116 }) : h('div', { class: 'deck-empty-pilot' }, 'No Pilot')),
        h('div', { class: 'deck-tile-text' },
          h('h3', null, d.name),
          own ? null : h('p', { class: 'hint' }, 'By ' + (d.owner_name || 'a friend')),
          h('p', { class: 'hint' }, pilot ? pilot.name : 'Pick a Pilot', ' · ', `${r.total}/${S().config.balance.deck_size} cards`),
          r.ok ? h('p', { class: 'deck-ok' }, 'Ready to play')
            : h('p', { class: 'deck-warn' }, r.problems.length === 1 ? r.problems[0] : `${r.problems.length} things to fix`),
          h('div', { class: 'row wrap' }, own
            ? [h('button', { class: 'btn primary sm', on: { click: () => App.go('deck', d.id) } }, 'Edit'),
              h('button', { class: 'btn sm', on: { click: () => copyDeck(d) } }, 'Duplicate')]
            : [h('button', { class: 'btn sm', on: { click: () => viewDeck(d) } }, 'View'),
              h('button', { class: 'btn sm', on: { click: () => copyDeck(d) } }, 'Copy to my decks')])));
    };

    wrap.append(...[
      h('div', { class: 'page-head' }, h('h1', null, 'Decks'),
        h('button', { class: 'btn primary', on: { click: newDeck } }, 'New deck')),
      h('h2', null, 'Your decks'),
      mine.length ? h('div', { class: 'deck-grid' }, mine.map(d => tile(d, true)))
        : h('div', { class: 'empty' }, h('p', null, pilots().length ? 'No decks yet. Pick a Pilot to start one.' : 'There are no Pilots in the library yet. An admin can load the starter cards first.'),
          pilots().length ? h('button', { class: 'btn primary', on: { click: newDeck } }, 'New deck') : null),
      theirs.length ? [h('h2', null, "Friends' decks"), h('div', { class: 'deck-grid' }, theirs.map(d => tile(d, false)))] : null].flat().filter(Boolean));
  }

  async function copyDeck(d) {
    try {
      const saved = await S().backend.saveDeck({ name: (d.name + ' (copy)').slice(0, 40), pilot_id: d.pilot_id, cards: { ...d.cards }, novas: [...(d.novas || [])] });
      U.toast('Deck copied', 'good');
      App.go('deck', saved.id);
    } catch (e) { U.toast(e.message, 'error'); }
  }

  function viewDeck(d) {
    const map = byId();
    const pilot = map[d.pilot_id];
    U.modal(d.name, h('div', { class: 'deck-view' },
      pilot ? Cards.render(pilot, { width: 160 }) : null,
      h('div', { class: 'stack' },
        h('p', { class: 'hint' }, 'By ' + (d.owner_name || 'a friend')),
        cardList(d, map, false),
        h('p', null, h('strong', null, 'Novas: '), (d.novas || []).map(id => (map[id] || { name: 'deleted card' }).name).join(', ') || 'none'))),
      { wide: true });
  }

  // Pick a Pilot, then open the builder with an empty deck.
  function newDeck() {
    pickPilot(null, async p => {
      try {
        const saved = await S().backend.saveDeck({ name: p.name.split(',')[0] + ' deck', pilot_id: p.id, cards: {}, novas: [] });
        App.go('deck', saved.id);
      } catch (e) { U.toast(e.message, 'error'); }
    });
  }

  function pickPilot(current, onPick) {
    const list = pilots();
    if (!list.length) { U.toast('There are no Pilots in the library yet.', 'error'); return; }
    const m = U.modal('Choose a Pilot', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, "Your Pilot leads the deck and sets its 2 colours. You can change it later."),
      h('div', { class: 'pilot-grid' }, list.map(p => h('button', { class: 'card-btn' + (current === p.id ? ' picked' : ''), 'aria-label': 'Choose ' + p.name,
        on: { click: () => { m.close(); onPick(p); } } }, Cards.render(p, { width: 176 }))))), { wide: true });
  }

  // Deck contents grouped by type, with optional − / + steppers.
  function cardList(deck, map, editable, onChange) {
    const groups = Decks.DECK_TYPES.concat(['other']).map(t => ({ t, rows: [] }));
    for (const [id, n] of Object.entries(deck.cards || {})) {
      const c = map[id];
      const g = groups.find(x => x.t === (c && Decks.DECK_TYPES.includes(c.card_type) ? c.card_type : 'other'));
      g.rows.push({ id, n, c });
    }
    return h('div', { class: 'deck-list' }, groups.filter(g => g.rows.length).map(g => {
      g.rows.sort((a, b) => ((a.c && a.c.cost) || 0) - ((b.c && b.c.cost) || 0) || String(a.c && a.c.name).localeCompare(String(b.c && b.c.name)));
      const count = g.rows.reduce((s, r) => s + r.n, 0);
      return h('div', { class: 'deck-group' },
        h('h3', null, (g.t === 'other' ? 'Not allowed here' : Data.TYPES[g.t].plural) + ' ', h('span', { class: 'muted' }, String(count))),
        g.rows.map(r => h('div', { class: 'deck-row' + (r.c ? '' : ' missing') },
          h('span', { class: 'deck-cost' }, r.c && r.c.cost != null ? String(r.c.cost) : '–'),
          h('span', { class: 'deck-gem', style: { background: r.c && r.c.colours && r.c.colours[0] ? Data.colour(r.c.colours[0]).hex : Data.COLOURLESS.hex } }),
          h('span', { class: 'deck-name' }, r.c ? r.c.name : 'Deleted card', r.c && Auto.has(r.c) ? h('span', { class: 'mini-a', title: 'Automated', 'aria-label': 'Automated' }, 'A') : null),
          editable
            ? h('span', { class: 'stepper' },
              h('button', { type: 'button', 'aria-label': 'One less ' + (r.c ? r.c.name : 'card'), on: { click: () => onChange(r.id, -1) } }, '−'),
              h('span', { class: 'n' }, String(r.n)),
              h('button', { type: 'button', 'aria-label': 'One more ' + (r.c ? r.c.name : 'card'), on: { click: () => onChange(r.id, +1) } }, '+'))
            : h('span', { class: 'n' }, '×' + r.n))));
    }));
  }

  // ---------- builder ----------
  async function renderBuilder(el, id) {
    let decks = [];
    try { decks = await S().backend.listDecks(); } catch (e) { U.toast(e.message, 'error'); }
    const found = decks.find(d => d.id === id);
    if (!found) { el.append(h('section', { class: 'page' }, h('p', null, 'That deck no longer exists.'), h('button', { class: 'btn', on: { click: () => App.go('decks') } }, 'Back to decks'))); return; }
    if (found.owner !== S().me.id) { viewDeck(found); App.go('decks'); return; }

    const B = S().config.balance;
    let deck = U.clone(found);
    deck.cards = deck.cards || {}; deck.novas = deck.novas || [];
    let dirty = false;
    let mode = 'cards';
    const f = { type: 'all', colour: 'all', q: '' };

    const poolEl = h('div', { class: 'pool-grid' });
    const poolHead = h('div', { class: 'filters' });
    const side = h('aside', { class: 'deck-side' });
    const saveBtn = h('button', { class: 'btn primary', on: { click: save } }, 'Save deck');

    const pilot = () => byId()[deck.pilot_id];
    const touch = () => { dirty = true; paintPool(); paintSide(); };

    function change(cardId, delta) {
      const n = (deck.cards[cardId] || 0) + delta;
      if (delta > 0 && n > B.max_copies) { U.toast(`At most ${B.max_copies} copies of a card.`, 'error'); return; }
      if (n <= 0) delete deck.cards[cardId]; else deck.cards[cardId] = n;
      touch();
    }
    function toggleNova(cardId) {
      if (deck.novas.includes(cardId)) deck.novas = deck.novas.filter(x => x !== cardId);
      else if (deck.novas.length >= B.nova_count) { U.toast(`You already have ${B.nova_count} Novas. Remove one first.`, 'error'); return; }
      else if (!Decks.signatureOk(byId()[cardId], pilot())) { U.toast("That's another Pilot's signature Nova.", 'error'); return; }
      else deck.novas.push(cardId);
      touch();
    }

    function paintPoolHead() {
      const p = pilot();
      const cols = p ? (p.colours || []).map(Data.colour) : [];
      poolHead.replaceChildren(
        h('div', { class: 'row wrap' },
          h('div', { class: 'seg', role: 'tablist', 'aria-label': 'What to add' }, [['cards', 'Deck cards'], ['novas', `Novas (${deck.novas.length}/${B.nova_count})`]].map(([id, label]) =>
            h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === id), class: 'seg-btn' + (mode === id ? ' on' : ''), on: { click: () => { mode = id; paintPoolHead(); paintPool(); } } }, label))),
          mode === 'cards' ? h('div', { class: 'seg' }, [['all', 'All'], ['astral', 'Astrals'], ['spell', 'Spells'], ['artifact', 'Artifacts']].map(([id, label]) =>
            h('button', { type: 'button', class: 'seg-btn' + (f.type === id ? ' on' : ''), 'aria-pressed': String(f.type === id), on: { click: () => { f.type = id; paintPoolHead(); paintPool(); } } }, label))) : null),
        mode === 'cards' ? h('div', { class: 'chips' }, [{ id: 'all', name: 'All' }, ...cols, Data.COLOURLESS].map(c =>
          h('button', { type: 'button', class: 'chip' + (f.colour === c.id ? ' on' : ''), 'aria-pressed': String(f.colour === c.id), on: { click: () => { f.colour = c.id; paintPoolHead(); paintPool(); } } },
            c.hex ? h('span', { class: 'swatch', style: { background: c.hex } }) : null, c.name))) : null,
        h('input', { type: 'search', placeholder: 'Search names and text', value: f.q, 'aria-label': 'Search', on: { input: e => { f.q = e.target.value; paintPool(); } } }));
    }

    function paintPool() {
      const p = pilot();
      const q = f.q.trim().toLowerCase();
      const match = c => !q || (c.name + ' ' + (c.text || '')).toLowerCase().includes(q);
      let list;
      // Your Pilot's signature Nova first; other Pilots' signatures are hidden.
      if (mode === 'novas') list = S().cards.filter(c => c.card_type === 'nova' && match(c) && Decks.signatureOk(c, p)).sort((a, b) => !!b.signature_of - !!a.signature_of);
      else list = Decks.pool(p, S().cards, S().config).filter(c =>
        (f.type === 'all' || c.card_type === f.type)
        && (f.colour === 'all' || (f.colour === 'none' ? !(c.colours || []).length : (c.colours || []).includes(f.colour)))
        && match(c));
      list.sort((a, b) => Data.TYPE_ORDER.indexOf(a.card_type) - Data.TYPE_ORDER.indexOf(b.card_type) || (a.cost ?? 0) - (b.cost ?? 0) || a.name.localeCompare(b.name));
      if (!list.length) { poolEl.replaceChildren(h('p', { class: 'empty muted' }, mode === 'novas' ? 'There are no Novas in the library yet.' : 'No cards match. Try another filter.')); return; }
      poolEl.replaceChildren(...list.map(c => {
        const n = mode === 'novas' ? (deck.novas.includes(c.id) ? 1 : 0) : (deck.cards[c.id] || 0);
        const full = mode === 'cards' && n >= B.max_copies;
        return h('div', { class: 'pool-card' + (n ? ' in' : '') + (full ? ' full' : '') },
          h('button', { class: 'card-btn', 'aria-label': (mode === 'novas' ? (n ? 'Remove ' : 'Add ') : 'Add ') + c.name, title: mode === 'novas' ? (n ? 'Click to remove' : 'Click to choose') : full ? 'Already at the limit' : 'Click to add',
            on: { click: () => (mode === 'novas' ? toggleNova(c.id) : full ? U.toast(`At most ${B.max_copies} copies of a card.`, 'error') : change(c.id, 1)),
              contextmenu: e => { if (mode === 'cards' && n) { e.preventDefault(); change(c.id, -1); } } } },
            Cards.render(c, { width: 150 })),
          n ? h('div', { class: 'pool-count' },
            mode === 'cards' ? h('button', { type: 'button', class: 'pool-minus', 'aria-label': 'One less ' + c.name, on: { click: () => change(c.id, -1) } }, '−') : null,
            h('span', null, mode === 'novas' ? 'Chosen' : '×' + n)) : null);
      }));
    }

    function paintSide() {
      const p = pilot();
      const map = byId();
      const r = Decks.check(deck, S().cards, S().config);
      const bands = Decks.curve(deck, S().cards);
      const peak = Math.max(1, ...bands.map(b => b.n));
      const pct = Math.min(100, Math.round(r.total / B.deck_size * 100));
      const slots = Array.from({ length: B.nova_count }, (_, i) => deck.novas[i]);
      side.replaceChildren(
        h('div', { class: 'field' }, h('label', { for: 'deck-name' }, 'Deck name'),
          h('input', { id: 'deck-name', maxlength: 40, value: deck.name, on: { input: e => { deck.name = e.target.value; dirty = true; } } })),
        h('div', { class: 'deck-pilot' },
          p ? Cards.render(p, { width: 120 }) : h('div', { class: 'deck-empty-pilot' }, 'No Pilot'),
          h('div', { class: 'stack' },
            h('p', { class: 'hint' }, 'Pilot'),
            h('strong', null, p ? p.name : 'None yet'),
            p ? h('p', { class: 'hint' }, (p.colours || []).map(c => Data.colour(c).name).join(' and ') + ' cards, plus colourless') : null,
            h('button', { class: 'btn sm', on: { click: () => pickPilot(deck.pilot_id, np => {
              deck.pilot_id = np.id;
              const removed = Decks.dropOffColour(deck, np, S().cards, S().config);
              if (removed) U.toast(`Removed ${removed} card${removed === 1 ? '' : 's'} outside ${np.name}'s colours.`);
              f.colour = 'all';
              dirty = true; paintPoolHead(); paintPool(); paintSide();
            }) } }, 'Change Pilot'))),
        h('div', { class: 'deck-count' },
          h('div', { class: 'row between' }, h('span', { class: 'big-num' + (r.total === B.deck_size ? ' good' : '') }, `${r.total}`, h('small', null, ` / ${B.deck_size} cards`)),
            h('span', { class: 'hint' }, `${Object.keys(deck.cards).length} different`)),
          h('div', { class: 'meter', role: 'img', 'aria-label': `${r.total} of ${B.deck_size} cards` }, h('i', { style: { width: pct + '%' } }))),
        h('div', { class: 'curve', role: 'img', 'aria-label': 'Cards by Stardust cost: ' + bands.map(b => `${b.label}: ${b.n}`).join(', ') },
          bands.map(b => h('div', { class: 'curve-col' },
            h('span', { class: 'curve-n' }, b.n ? String(b.n) : ''),
            h('div', { class: 'curve-bar' }, h('i', { style: { height: Math.round(b.n / peak * 100) + '%' } })),
            h('span', { class: 'curve-label' }, b.label)))),
        h('p', { class: 'hint curve-cap' }, 'Cards by Stardust cost'),
        h('div', { class: 'nova-slots' },
          h('h3', null, 'Novas ', h('span', { class: 'muted' }, `${deck.novas.length}/${B.nova_count}`)),
          slots.map(nid => nid
            ? h('div', { class: 'nova-slot filled' },
              h('span', null, (map[nid] || { name: 'Deleted card' }).name),
              h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove ' + (map[nid] || { name: 'Nova' }).name, on: { click: () => toggleNova(nid) } }, '×'))
            : h('button', { type: 'button', class: 'nova-slot', on: { click: () => { mode = 'novas'; paintPoolHead(); paintPool(); } } }, 'Choose a Nova'))),
        r.problems.length
          ? h('ul', { class: 'deck-problems', 'aria-live': 'polite' }, r.problems.map(x => h('li', null, x)))
          : h('p', { class: 'deck-ok' }, 'Ready to play.'),
        h('div', { class: 'row wrap' }, saveBtn,
          h('button', { class: 'btn', title: 'Adds cards and Novas until the deck is full', on: { click: () => {
            if (!p) { U.toast('Pick a Pilot first.', 'error'); return; }
            const before = r.total;
            deck = Decks.autofill(deck, p, S().cards, S().config);
            U.toast(Decks.total(deck) > before ? `Added ${Decks.total(deck) - before} cards.` : 'The deck is already full.');
            touch(); paintPoolHead();
          } } }, 'Fill the rest for me')),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn ghost sm', on: { click: async () => {
            if (!(await U.ask('Remove every card and Nova from this deck? Nothing is saved until you press Save deck.', 'Clear deck', true))) return;
            deck.cards = {}; deck.novas = []; touch(); paintPoolHead();
          } } }, 'Clear'),
          h('button', { class: 'btn danger sm', on: { click: remove } }, 'Delete deck')),
        r.total ? cardList(deck, map, true, change) : h('p', { class: 'hint' }, 'Click cards on the left to add them. Right-click a card (or press −) to take one out.'));
    }

    async function save() {
      saveBtn.disabled = true;
      try {
        const saved = await S().backend.saveDeck(deck);
        deck = { ...deck, ...saved };
        dirty = false;
        U.toast('Deck saved', 'good');
        paintSide();
      } catch (e) { U.toast(e.message, 'error'); }
      saveBtn.disabled = false;
    }
    async function remove() {
      if (!(await U.ask(`Delete ${deck.name}?`, 'Delete', true))) return;
      try { await S().backend.deleteDeck(deck.id); U.toast('Deck deleted', 'good'); dirty = false; App.go('decks'); }
      catch (e) { U.toast(e.message, 'error'); }
    }

    // Ask before leaving with unsaved changes.
    App.onLeave(() => dirty, 'This deck has unsaved changes. Leave without saving?');

    el.append(h('section', { class: 'page builder' },
      h('div', { class: 'page-head' },
        h('div', { class: 'row' }, h('button', { class: 'btn ghost sm', on: { click: () => App.go('decks') } }, '← Decks'), h('h1', null, 'Deck builder'))),
      h('div', { class: 'builder-grid' }, h('div', { class: 'builder-pool' }, poolHead, poolEl), side)));
    paintPoolHead(); paintPool(); paintSide();
  }

  return { renderList, renderBuilder };
})();
