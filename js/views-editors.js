// Editors (admins): Balance, Shop, Keywords, Round modifiers,
// Shared deck and Card back. Saved to g2_config; missing = defaults.
window.EditorViews = (() => {
  const { h } = U;
  const S = () => App.state;
  const TABS = [
    ['balance', 'Balance'], ['shop', 'Shop'], ['keywords', 'Keywords'],
    ['modifiers', 'Round modifiers'], ['shared_deck', 'Shared deck'], ['card_back', 'Card back'], ['sounds', 'Sounds'],
  ];
  let current = 'balance';

  function render(el, arg) {
    if (!S().me.admin) { el.append(h('p', { class: 'page' }, 'Only admins can open the Editors.')); return; }
    if (arg) current = arg;
    const panel = h('div', { class: 'editor-panel' });
    const tabs = h('div', { class: 'seg wrap editor-tabs', role: 'tablist', 'aria-label': 'Editors' });
    const paintTabs = () => tabs.replaceChildren(...TABS.map(([id, label]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(current === id), class: 'seg-btn' + (current === id ? ' on' : ''),
        on: { click: () => { current = id; paintTabs(); paint(); } } }, label,
        S().saved[id] !== undefined || (id === 'card_back' && S().cardBack) || (id === 'sounds' && Object.keys(S().sounds || {}).length) ? h('span', { class: 'dot', title: 'Changed from the default' }) : null)));
    const paint = () => {
      panel.replaceChildren();
      ({ balance, shop, keywords, modifiers, shared_deck: sharedDeck, card_back: cardBack, sounds })[current](panel);
    };
    el.append(h('section', { class: 'page' },
      h('div', { class: 'page-head' }, h('h1', null, 'Editors'),
        h('p', { class: 'muted' }, 'Changes apply to matches that start after you save. Matches in progress keep their settings.')),
      tabs, panel));
    paintTabs();
    paint();
  }

  // Save / reset buttons shared by the list editors.
  function actions(key, getValue, extra) {
    return h('div', { class: 'row wrap editor-actions' },
      h('button', { class: 'btn primary', on: { click: async () => {
        try {
          const v = getValue();
          if (v === null) return;
          await S().backend.saveConfig(key, v);
          await App.loadData();
          U.toast('Saved', 'good');
          App.go('editors', key);
        } catch (e) { U.toast(e.message, 'error'); }
      } } }, 'Save'),
      extra || null,
      S().saved[key] !== undefined ? h('button', { class: 'btn ghost', on: { click: async () => {
        if (!(await U.ask('Go back to the built-in defaults for this tab? Your changes here are removed.', 'Use defaults', true))) return;
        try { await S().backend.resetConfig(key); await App.loadData(); U.toast('Back to the defaults', 'good'); App.go('editors', key); }
        catch (e) { U.toast(e.message, 'error'); }
      } } }, 'Reset to defaults') : null);
  }

  const num = (value, attrs, onInput) => h('input', { type: 'number', value, inputmode: 'decimal', ...attrs, on: { input: e => onInput(e.target.value === '' ? '' : Number(e.target.value)) } });
  const txt = (value, attrs, onInput) => h('input', { value: value ?? '', ...attrs, on: { input: e => onInput(e.target.value) } });
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || U.uid().slice(0, 8);

  // ---------- Balance ----------
  function balance(panel) {
    const draft = { ...S().config.balance };
    const groups = [...new Set(Data.BALANCE_FIELDS.map(f => f.group))];
    const fieldEl = f => {
      const id = 'bal-' + f.key;
      const defNote = h('span', { class: 'hint' });
      const paintNote = () => {
        const changed = String(draft[f.key]) !== String(f.def);
        defNote.replaceChildren(...(changed ? [h('button', { type: 'button', class: 'linkish', on: { click: () => { draft[f.key] = f.def; input.value = f.def; paintNote(); } } }, 'Use the default (' + show(f, f.def) + ')')] : []));
      };
      let input;
      if (f.type === 'select') {
        input = h('select', { id, on: { change: e => { draft[f.key] = e.target.value; paintNote(); } } },
          f.options.map(([v, l]) => h('option', { value: v, selected: draft[f.key] === v }, l)));
      } else {
        input = num(draft[f.key], { id, min: f.min, max: f.max, step: f.step || 1, class: 'num' }, v => { draft[f.key] = v; paintNote(); });
      }
      paintNote();
      return h('div', { class: 'bal-row' },
        h('label', { for: id }, f.label),
        h('div', { class: 'bal-input' }, input, f.type === 'pct' ? h('span', { class: 'unit' }, '%') : f.type === 'mult' ? h('span', { class: 'unit' }, '×') : null),
        defNote);
    };
    panel.append(
      h('p', { class: 'muted' }, 'Every rule number in one place. Percent values are of a full bar (100%).'),
      h('div', { class: 'bal-groups' }, groups.map(g => h('fieldset', { class: 'bal-group' }, h('legend', null, g),
        Data.BALANCE_FIELDS.filter(f => f.group === g).map(fieldEl)))),
      actions('balance', () => {
        for (const f of Data.BALANCE_FIELDS) {
          if (f.type === 'select') continue;
          const v = draft[f.key];
          if (v === '' || isNaN(v) || v < f.min || v > f.max) { U.toast(`${f.label}: use a number from ${f.min} to ${f.max}.`, 'error'); return null; }
        }
        if (draft.modifier_max < draft.modifier_min) { U.toast('Round modifiers: "at most" must be at least "at least".', 'error'); return null; }
        // Only store values that differ from the defaults.
        return Object.fromEntries(Object.entries(draft).filter(([k, v]) => { const f = Data.BALANCE_FIELDS.find(x => x.key === k); return f && String(v) !== String(f.def); }));
      }));
  }
  const show = (f, v) => f.type === 'pct' ? v + '%' : f.type === 'mult' ? '×' + v : f.type === 'select' ? (f.options.find(o => o[0] === v) || [, v])[1] : String(v);

  // ---------- Shop ----------
  function shop(panel) {
    const draft = U.clone(S().config.shop);
    const body = h('tbody');
    const paint = () => body.replaceChildren(...draft.map((it, i) => h('tr', null,
      h('td', null, txt(it.name, { 'aria-label': 'Item name', maxlength: 30 }, v => (it.name = v))),
      h('td', { class: 'wide' }, txt(it.text, { 'aria-label': 'What it does', maxlength: 200 }, v => (it.text = v))),
      h('td', null, it.deckCard ? h('span', { class: 'hint' }, "Card's cost") : num(it.price, { 'aria-label': 'Price', min: 0, max: 999, class: 'num' }, v => (it.price = v))),
      h('td', null, num(it.weight, { 'aria-label': 'How often', min: 0, max: 10, class: 'num' }, v => (it.weight = v))),
      h('td', null, h('input', { type: 'checkbox', checked: it.enabled !== false, 'aria-label': 'In the shop', on: { change: e => (it.enabled = e.target.checked) } })),
      h('td', null, it.deckCard ? null : h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + it.name, on: { click: () => { draft.splice(i, 1); paint(); } } }, '×')))));
    paint();
    panel.append(
      h('p', { class: 'muted' }, 'Each player with a unit in the Forge sees random offers from this list. "How often" weights the draw: 2 shows up twice as often as 1, and 0 never.'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'edit-table' },
        h('thead', null, h('tr', null, ['Item', 'What it does', 'Price', 'How often', 'On', ''].map(t => h('th', null, t)))), body)),
      actions('shop', () => {
        if (draft.some(it => !String(it.name).trim())) { U.toast('Every item needs a name.', 'error'); return null; }
        return draft.map(it => ({ ...it, name: it.name.trim(), price: Number(it.price) || 0, weight: Number(it.weight) || 0 }));
      }, h('button', { class: 'btn', on: { click: () => { draft.push({ id: 'item_' + U.uid().slice(0, 8), name: 'New item', text: '', price: 10, weight: 1, enabled: true }); paint(); } } }, 'Add item')));
  }

  // ---------- Keywords ----------
  function keywords(panel) {
    const draft = U.clone(S().config.keywords);
    const list = h('div', { class: 'kw-editor' });
    const paint = () => list.replaceChildren(...draft.map((k, i) => {
      const preview = h('span', { class: 'kw-preview' });
      const paintTag = () => { Cards.setKeywords(draft); preview.replaceChildren(...Cards.richText('[' + (k.name || '?') + ']')); Cards.setKeywords(S().config.keywords); };
      paintTag();
      return h('div', { class: 'kw-row' },
        preview,
        txt(k.name, { 'aria-label': 'Keyword name', maxlength: 24 }, v => { k.name = v; paintTag(); }),
        h('select', { 'aria-label': 'Tag colour', on: { change: e => { k.colour = e.target.value; paintTag(); } } },
          Data.TAG_COLOURS.map(c => h('option', { value: c.id, selected: k.colour === c.id }, c.name))),
        txt(k.reminder, { 'aria-label': 'Reminder text', maxlength: 200, class: 'grow', placeholder: 'What the keyword means' }, v => (k.reminder = v)),
        txt(k.short || '', { 'aria-label': 'Short reminder for card text', maxlength: 60, placeholder: 'Short, for cards' }, v => (k.short = v)),
        h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + k.name, on: { click: () => { draft.splice(i, 1); paint(); } } }, '×'));
    }));
    paint();
    panel.append(
      h('p', { class: 'muted' }, 'Card text finds keywords by name: [Trap] becomes the Trap tag. If you rename a keyword, update the cards that use the old name. The short reminder is what the Card maker\'s keyword helper writes on cards, like [Reflex] (Play any time.).'),
      list,
      actions('keywords', () => {
        const names = draft.map(k => k.name.trim().toLowerCase());
        if (names.some(n => !n)) { U.toast('Every keyword needs a name.', 'error'); return null; }
        if (new Set(names).size !== names.length) { U.toast('Two keywords have the same name.', 'error'); return null; }
        return draft.map(k => ({ ...k, name: k.name.trim(), id: k.id || slug(k.name) }));
      }, h('button', { class: 'btn', on: { click: () => { draft.push({ id: '', name: 'New keyword', colour: 'grey', reminder: '', short: '' }); paint(); } } }, 'Add keyword')));
  }

  // ---------- Round modifiers ----------
  function modifiers(panel) {
    const draft = U.clone(S().config.modifiers);
    const list = h('div', { class: 'mod-list' });
    const paint = () => list.replaceChildren(...draft.map((m, i) => h('fieldset', { class: 'mod-card' },
      h('legend', { class: 'sr-only' }, m.name),
      h('div', { class: 'row' }, txt(m.name, { 'aria-label': 'Name', maxlength: 30, class: 'mod-name' }, v => (m.name = v)),
        h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + m.name, on: { click: () => { draft.splice(i, 1); paint(); } } }, '×')),
      txt(m.text, { 'aria-label': 'What players see', maxlength: 200, placeholder: 'What players see when it is revealed' }, v => (m.text = v)),
      h('div', { class: 'mod-nums' },
        [['damage', 'Damage ×'], ['shield', 'Shield gain ×'], ['stardust', 'Stardust income ×'], ['spell_cost', 'Spell cost +/−'], ['combo', 'Combo per card'], ['weight', 'How often']].map(([k, label]) =>
          h('label', { class: 'mini-field' }, h('span', null, label), num(m[k], { min: k === 'spell_cost' ? -20 : 0, max: 20, step: k === 'spell_cost' || k === 'weight' ? 1 : 0.1, class: 'num' }, v => (m[k] = v))))))));
    paint();
    panel.append(
      h('p', { class: 'muted' }, 'Every few rounds (set in Balance), one of these is picked at random for the round. The numbers are what the table will apply in Phase 4; until then, the text is what players follow. Combo per card 0 means the normal combo.'),
      list,
      actions('modifiers', () => {
        if (draft.some(m => !String(m.name).trim())) { U.toast('Every modifier needs a name.', 'error'); return null; }
        return draft.map(m => ({ ...m, name: m.name.trim(), id: m.id || slug(m.name),
          damage: Number(m.damage) || 1, shield: Number(m.shield) || 1, stardust: Number(m.stardust) || 1,
          spell_cost: Number(m.spell_cost) || 0, combo: Number(m.combo) || 0, weight: Number(m.weight) || 0 }));
      }, h('button', { class: 'btn', on: { click: () => { draft.push({ id: '', name: 'New modifier', text: '', weight: 1, damage: 1, shield: 1, stardust: 1, spell_cost: 0, combo: 0 }); paint(); } } }, 'Add modifier')));
  }

  // ---------- Shared deck ----------
  // Shards and colourless cards can go in. Starter cards are saved by
  // their starter key so the list survives reloading the starter set.
  function sharedDeck(panel) {
    const draft = U.clone(S().config.shared_deck);
    const pool = S().cards.filter(c => c.card_type === 'shard' || (!(c.colours || []).length && ['astral', 'spell', 'artifact'].includes(c.card_type)));
    const refOf = c => (c.starter_key ? 'starter:' + c.starter_key : c.id);
    const cardOf = ref => S().cards.find(c => refOf(c) === ref || c.id === ref);
    const body = h('tbody');
    const total = h('p', { class: 'stat-line' });
    const paint = () => {
      body.replaceChildren(...draft.map((row, i) => {
        const c = cardOf(row.ref);
        return h('tr', null,
          h('td', { class: 'wide' }, h('select', { 'aria-label': 'Card', on: { change: e => { row.ref = e.target.value; paint(); } } },
            !c ? h('option', { value: row.ref, selected: true }, 'Missing card (load the starter cards)') : null,
            pool.map(p => h('option', { value: refOf(p), selected: c && refOf(c) === refOf(p) }, `${p.name} (${Data.TYPES[p.card_type].name})`)))),
          h('td', null, num(row.copies, { 'aria-label': 'Copies', min: 0, max: 40, class: 'num' }, v => { row.copies = v; paintTotal(); })),
          h('td', null, h('button', { class: 'icon-btn', 'aria-label': 'Remove', on: { click: () => { draft.splice(i, 1); paint(); } } }, '×')));
      }));
      paintTotal();
    };
    const paintTotal = () => { const n = draft.reduce((s, r) => s + (Number(r.copies) || 0), 0); total.replaceChildren(h('strong', null, String(n)), ' cards in the shared deck.'); };
    paint();
    panel.append(
      h('p', { class: 'muted' }, 'Everyone draws from this one deck (a shard every couple of turns). Shards and colourless cards can go in.'),
      total,
      h('div', { class: 'table-wrap' }, h('table', { class: 'edit-table' }, h('thead', null, h('tr', null, ['Card', 'Copies', ''].map(t => h('th', null, t)))), body)),
      actions('shared_deck', () => draft.filter(r => r.ref).map(r => ({ ref: r.ref, copies: Math.max(0, Number(r.copies) || 0) })),
        h('button', { class: 'btn', on: { click: () => {
          if (!pool.length) { U.toast('Make a Shard or a colourless card first.', 'error'); return; }
          draft.push({ ref: refOf(pool[0]), copies: 1 }); paint();
        } } }, 'Add card')));
  }

  // ---------- Card back ----------
  function cardBack(panel) {
    const back = S().cardBack;
    const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: async e => {
      const f = e.target.files[0];
      if (!f) return;
      const r = await Cropper.open(f, { fullArt: true });
      if (!r) return;
      try {
        const url = await S().backend.uploadImage(r.file);
        await S().backend.saveSetting('g2_card_back', { url });
        await App.loadData();
        U.toast('Card back saved', 'good');
        App.go('editors', 'card_back');
      } catch (err) { U.toast(err.message, 'error'); }
    } } });
    panel.append(
      h('p', { class: 'muted' }, 'The back of every card in this game: hands, decks and face-down Hidden cards. Separate from Uma TCG\'s card back.'),
      h('div', { class: 'back-row' },
        Cards.back(back && back.url, 200),
        h('div', { class: 'stack' },
          h('p', null, back ? 'Using your uploaded image.' : 'Using the built-in back.'),
          h('div', { class: 'row wrap' }, pick,
            h('button', { class: 'btn primary', on: { click: () => pick.click() } }, back ? 'Replace image' : 'Upload image'),
            back ? h('button', { class: 'btn ghost', on: { click: async () => {
              try { await S().backend.saveSetting('g2_card_back', null); await App.loadData(); U.toast('Back to the built-in card back', 'good'); App.go('editors', 'card_back'); }
              catch (err) { U.toast(err.message, 'error'); }
            } } }, 'Use the built-in back') : null))));
  }

  // ---------- Sounds ----------
  // Every moment has a built-in sound; upload a file to replace one.
  function sounds(panel) {
    const map = { ...(S().sounds || {}) };
    const save = async (next, msg) => {
      try { await S().backend.saveSetting('g2_sounds', Object.keys(next).length ? next : null); await App.loadData(); U.toast(msg, 'good'); App.go('editors', 'sounds'); }
      catch (err) { U.toast(err.message, 'error'); }
    };
    const row = ([id, label]) => {
      const pick = h('input', { type: 'file', accept: 'audio/*', hidden: true, on: { change: async e => {
        const f = e.target.files[0];
        if (!f) return;
        if (f.size > 1024 * 1024) { U.toast('Sound files can be at most 1 MB.', 'error'); return; }
        try { const url = await S().backend.uploadSound(f); await save({ ...map, [id]: url }, `${label}: sound saved`); }
        catch (err) { U.toast(err.message, 'error'); }
      } } });
      return h('div', { class: 'sound-row' },
        h('div', null, h('strong', null, label), h('p', { class: 'hint' }, map[id] ? 'Your file' : 'Built-in sound')),
        h('div', { class: 'row wrap' }, pick,
          h('button', { class: 'btn sm', on: { click: () => Sound.test(id, map[id]) } }, 'Play'),
          h('button', { class: 'btn sm', on: { click: () => pick.click() } }, map[id] ? 'Replace file' : 'Upload a file'),
          map[id] ? h('button', { class: 'btn ghost sm', on: { click: () => { const next = { ...map }; delete next[id]; save(next, `${label}: back to the built-in sound`); } } }, 'Use built-in') : null));
    };
    panel.append(
      h('p', { class: 'muted' }, 'Each moment on the table has a built-in sound. Upload an audio file (MP3, WAV or OGG, up to 1 MB) to replace one. Each player chooses their own volume, or mutes, in the table\'s Tools tab.'),
      h('div', { class: 'sound-list' }, Sound.SLOTS.map(row)));
  }

  return { render };
})();
