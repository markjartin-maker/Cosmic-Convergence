// The card library and the card maker.
window.CardViews = (() => {
  const { h } = U;
  const S = () => App.state;
  const filters = { type: 'all', colour: 'all', q: '', auto: false };

  const sortCards = list => list.slice().sort((a, b) =>
    Data.TYPE_ORDER.indexOf(a.card_type) - Data.TYPE_ORDER.indexOf(b.card_type)
    || colourRank(a) - colourRank(b)
    || (a.cost ?? -1) - (b.cost ?? -1)
    || a.name.localeCompare(b.name));
  const colourRank = c => (c.colours && c.colours.length ? Data.COLOURS.findIndex(x => x.id === c.colours[0]) : 99);

  async function loadStarter() {
    try {
      const r = await S().backend.loadStarter(Starter.CARDS);
      await App.loadData();
      const bits = [];
      if (r.added) bits.push(`Added ${r.added} starter cards`);
      if (r.updated) bits.push(`updated ${r.updated} to their newest version`);
      if (r.automated) bits.push(`turned on automation for ${r.automated}`);
      const msg = bits.join(', ').replace(/, ([^,]*)$/, ' and $1');
      U.toast(bits.length ? msg.charAt(0).toUpperCase() + msg.slice(1) + '.' : 'The starter cards are already in the library and up to date.', 'good');
      if (r.needsAutoSql) setTimeout(() => U.toast('To save automation, run supabase/g2-02-automation.sql in Supabase, then load the starter cards again.', 'error'), 3400);
      App.go('cards');
    } catch (e) { U.toast(e.message, 'error'); }
  }

  // ---------- library ----------
  function renderLibrary(el) {
    const admin = S().me.admin;
    const grid = h('div', { class: 'card-grid' });
    const count = h('p', { class: 'muted count' });
    const search = h('input', { type: 'search', placeholder: 'Search names and text', value: filters.q, 'aria-label': 'Search cards',
      on: { input: e => { filters.q = e.target.value; paint(); } } });

    const typeSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Card type' });
    const colourSeg = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Colour' });
    const paintFilters = () => {
      typeSeg.replaceChildren(...[['all', 'All'], ...Data.TYPE_ORDER.map(t => [t, Data.TYPES[t].plural])].map(([id, label]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(filters.type === id), class: 'seg-btn' + (filters.type === id ? ' on' : ''),
          on: { click: () => { filters.type = id; paintFilters(); paint(); } } }, label)));
      colourSeg.replaceChildren(...[{ id: 'all', name: 'All colours' }, ...Data.COLOURS, Data.COLOURLESS].map(c =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(filters.colour === c.id), class: 'chip' + (filters.colour === c.id ? ' on' : ''),
          on: { click: () => { filters.colour = c.id; paintFilters(); paint(); } } },
          c.hex ? h('span', { class: 'swatch', style: { background: c.hex } }) : null, c.name)),
        h('button', { type: 'button', 'aria-pressed': String(filters.auto), class: 'chip auto-chip' + (filters.auto ? ' on' : ''),
          on: { click: () => { filters.auto = !filters.auto; paintFilters(); paint(); } } }, h('span', { class: 'mini-a', 'aria-hidden': 'true' }, 'A'), 'Automated only'));
    };

    function paint() {
      const q = filters.q.trim().toLowerCase();
      const list = sortCards(S().cards).filter(c =>
        (filters.type === 'all' || c.card_type === filters.type)
        && (filters.colour === 'all' || (filters.colour === 'none' ? !(c.colours || []).length : (c.colours || []).includes(filters.colour)))
        && (!filters.auto || Auto.has(c))
        && (!q || (c.name + ' ' + (c.subtitle || '') + ' ' + (c.text || '')).toLowerCase().includes(q)));
      count.textContent = `${list.length} of ${S().cards.length} cards`;
      if (!S().cards.length) {
        grid.replaceChildren(h('div', { class: 'empty' },
          h('h2', null, 'Start the library'),
          h('p', null, admin ? `Load the ${Starter.CARDS.length} starter cards, or make your first card from scratch.` : 'No cards yet. An admin can load the starter cards.'),
          admin ? h('div', { class: 'row center' },
            h('button', { class: 'btn primary', on: { click: loadStarter } }, 'Load starter cards'),
            h('button', { class: 'btn', on: { click: () => App.go('maker') } }, 'Make a card')) : null));
        return;
      }
      if (!list.length) { grid.replaceChildren(h('p', { class: 'empty muted' }, 'No cards match. Try another filter.')); return; }
      grid.replaceChildren(...list.map(c => h('button', { class: 'card-btn', 'aria-label': Cards.describe(c), on: { click: () => showCard(c) } },
        Cards.render(c, { width: 196 }))));
    }

    el.append(h('section', { class: 'page' },
      h('div', { class: 'page-head' },
        h('h1', null, 'Cards'),
        admin ? h('div', { class: 'row wrap' },
          h('button', { class: 'btn', on: { click: loadStarter }, title: 'Adds any starter cards the library is missing and updates older versions (cards your group edited keep your edits)' }, 'Load and update starter cards'),
          h('button', { class: 'btn primary', on: { click: () => App.go('maker') } }, 'New card')) : null),
      h('div', { class: 'filters' }, typeSeg, colourSeg, h('div', { class: 'row' }, search, count)),
      grid));
    paintFilters();
    paint();
  }

  // Big view of one card, with its keywords explained.
  function showCard(card) {
    const admin = S().me.admin;
    let alt = false;
    const holder = h('div', { class: 'card-zoom' });
    const paintCard = () => holder.replaceChildren(Cards.render(card, { width: 300, alt }));
    paintCard();
    const kws = (card.keywords || []).map(id => S().config.keywords.find(k => k.id === id)).filter(Boolean);
    const m = U.modal(card.name, h('div', { class: 'card-detail' },
      holder,
      h('div', { class: 'stack' },
        h('p', { class: 'muted' }, Data.TYPES[card.card_type].help),
        kws.length ? h('dl', { class: 'kw-list' }, kws.map(k => [h('dt', null, Cards.richText('[' + k.name + ']')), h('dd', null, k.reminder)])) : null,
        autoSummary(card),
        Auto.has(card) ? h('details', { class: 'try-details' }, h('summary', null, 'Try it on a sample table'), benchPanel(card)) : null,
        card.alt_image_url ? h('button', { class: 'btn', on: { click: () => { alt = !alt; paintCard(); } } }, 'Switch art') : null,
        admin ? h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', on: { click: () => { m.close(); App.go('maker', card.id); } } }, 'Edit'),
          h('button', { class: 'btn', on: { click: () => { m.close(); App.go('maker', { duplicate: card.id }); } } }, 'Duplicate')) : null)),
      { wide: true });
  }

  // ---------- automation helpers ----------
  const tokenRef = c => (c.starter_key ? 'starter:' + c.starter_key : c.id);
  const tokenName = ref => { const c = S().cards.find(x => tokenRef(x) === ref || x.id === ref); return c ? c.name : 'missing'; };

  function autoSummary(card) {
    if (!Auto.has(card)) return h('p', { class: 'hint' }, 'Not automated: players apply this card by hand.');
    return h('div', { class: 'auto-summary' },
      h('p', { class: 'auto-head' }, h('span', { class: 'mini-a', 'aria-hidden': 'true' }, 'A'), 'Automated. The table will do this for you:'),
      h('ul', null, Auto.cleanList(card.auto).map(e => h('li', null, Auto.describe(e, tokenName)))));
  }

  // Runs the card on a sample table and shows exactly what happens.
  function benchPanel(card) {
    if (!Auto.has(card)) return h('p', { class: 'hint' }, 'Add an effect to see what it does on a sample table.');
    let b;
    try { b = Auto.bench(Cards.normalize(card), S().cards, S().config.balance); }
    catch (e) { console.error(e); return h('p', { class: 'form-error' }, 'This automation could not run: ' + e.message); }
    return h('div', { class: 'bench' },
      h('p', { class: 'hint' }, b.start),
      b.results.map(r => h('div', { class: 'bench-run' },
        h('p', { class: 'bench-title' }, r.trigger),
        r.picks.length ? h('p', { class: 'hint' }, 'Picked: ' + r.picks.join(', ')) : null,
        h('ul', null, r.log.map(l => h('li', null, l))),
        r.math.length ? h('div', { class: 'bench-math' }, r.math.map(m => h('div', null, m))) : null)));
  }

  // ---------- card maker ----------
  function renderMaker(el, arg) {
    if (!S().me.admin) { el.append(h('p', { class: 'page' }, 'Only admins can make cards.')); return; }
    const source = arg && typeof arg === 'object' ? S().cards.find(c => c.id === arg.duplicate) : S().cards.find(c => c.id === arg);
    let card = source ? U.clone(source) : Cards.blank('astral');
    if (arg && arg.duplicate && source) { delete card.id; delete card.starter_key; card.name = source.name + ' (copy)'; }
    let artFile = null, altFile = null;

    const preview = h('div', { class: 'maker-preview' });
    const bench = h('div', { class: 'maker-bench' });
    const paintBench = () => bench.replaceChildren(h('h2', null, 'Try it'), benchPanel(card));
    const problemsEl = h('ul', { class: 'problems', role: 'alert' });
    const form = h('form', { class: 'maker-form', novalidate: true, on: { submit: e => { e.preventDefault(); save(); } } });
    const paintPreview = () => preview.replaceChildren(...[
      Cards.render(card, { width: 300 }),
      card.alt_image_url ? h('div', { class: 'alt-preview' }, h('p', { class: 'muted' }, 'Alternate art'), Cards.render(card, { width: 140, alt: true })) : null].filter(Boolean)) || paintBench();

    // Re-draw the form when the type changes (fields differ by type).
    function paintForm() {
      const t = Data.TYPES[card.card_type];
      const field = (label, input, hint, id) => h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint' }, hint) : null);
      const bind = (key, attrs = {}) => {
        const id = 'mk-' + key;
        return h(attrs.tag || 'input', { id, ...attrs, tag: null, value: card[key] ?? '',
          on: { input: e => { card[key] = e.target.value; paintPreview(); } } });
      };

      const typeSeg = h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': 'Card type' },
        Data.TYPE_ORDER.map(id => h('button', { type: 'button', role: 'radio', 'aria-checked': String(card.card_type === id), class: 'seg-btn' + (card.card_type === id ? ' on' : ''),
          on: { click: () => setType(id) } }, Data.TYPES[id].name)));

      const [cmin, cmax] = t.colours;
      const colourPick = h('div', { class: 'chips', role: 'group', 'aria-label': 'Colours' },
        Data.COLOURS.map(c => {
          const on = (card.colours || []).includes(c.id);
          return h('button', { type: 'button', 'aria-pressed': String(on), class: 'chip' + (on ? ' on' : ''),
            on: { click: () => toggleColour(c.id) } }, h('span', { class: 'swatch', style: { background: c.hex } }), c.name);
        }));
      const colourHint = cmax === 0 ? 'Shards have no colour.'
        : cmin === cmax ? `Pick exactly ${cmin}. They become the colours of any deck it leads.`
        : cmax === 1 ? 'Pick one, or none for a colourless card that fits any deck.'
        : 'Pick up to two, or none for colourless.';

      const textArea = bind('text', { tag: 'textarea', rows: 5, maxlength: 800, placeholder: 'When played, draw a card.' });
      const insert = str => {
        const s = textArea.selectionStart ?? textArea.value.length, e2 = textArea.selectionEnd ?? s;
        textArea.setRangeText(str, s, e2, 'end');
        card.text = textArea.value;
        textArea.focus();
        paintPreview();
      };
      // Keyword helper: insert a keyword (with its short reminder, if you
      // like), and see what each keyword in the text means.
      const kws = S().config.keywords;
      const withReminder = () => { try { return localStorage.getItem('g2-kw-reminder') !== 'off'; } catch (e) { return true; } };
      const shortFor = (k, n) => {
        const t = (k.short || k.reminder || '').trim();
        return n != null ? t.replace(/\bN\b/, n) : t.replace(/\bN\b/, '3');
      };
      const tagText = k => (k.id === 'fading' ? '[' + k.name + ' 3]' : '[' + k.name + ']');
      const kwBar = h('div', { class: 'kw-bar', 'aria-label': 'Insert a keyword' },
        kws.map(k => h('button', { type: 'button', class: 'kw-insert', title: `${k.reminder}${k.short ? `\nOn cards: (${k.short})` : ''}`,
          on: { click: () => insertAndHelp(tagText(k) + (withReminder() && shortFor(k) ? ` *(${shortFor(k)})*` : '') + ' ') } }, Cards.richText(tagText(k)))),
        h('label', { class: 'check small kw-rem-toggle', title: 'Also write the short reminder after the keyword' },
          h('input', { type: 'checkbox', checked: withReminder(), on: { change: e => { try { localStorage.setItem('g2-kw-reminder', e.target.checked ? 'on' : 'off'); } catch (er) { /* private mode */ } } } }),
          'With reminder'));
      // Keywords used in the text, what they mean, and their reminders.
      const kwHelp = h('div', { class: 'kw-help', 'aria-live': 'polite' });
      const findKw = name => kws.find(k => k.name.toLowerCase() === name.toLowerCase());
      const tagsIn = text => [...String(text || '').matchAll(/\[([^\]]+)\](\s*:?\s*\*\()?/g)].map(m => {
        const raw = m[1].trim(), num = (raw.match(/\s(\d+)$/) || [])[1];
        return { raw, k: findKw(raw.replace(/\s+\d+$/, '')), num, has: !!m[2], at: m.index + m[0].length - (m[2] ? m[2].length : 0) };
      }).filter(x => x.k);
      const addReminder = tag => {
        const text = textArea.value;
        const t = tagsIn(text).find(x => x.raw === tag.raw && !x.has);
        if (!t) return;
        const ins = ` *(${shortFor(t.k, t.num)})*`;
        textArea.value = text.slice(0, t.at) + ins + text.slice(t.at);
        card.text = textArea.value; paintPreview(); paintHelp();
      };
      const paintHelp = () => {
        const tags = tagsIn(textArea.value);
        const seen = new Set();
        const rows = tags.filter(x => !seen.has(x.raw) && seen.add(x.raw));
        const missing = rows.filter(x => !x.has && shortFor(x.k, x.num));
        kwHelp.replaceChildren(...(rows.length ? [
          h('div', { class: 'kw-help-head' }, h('strong', null, 'Keyword helper'),
            missing.length > 1 ? h('button', { type: 'button', class: 'btn ghost sm', on: { click: () => { missing.forEach(addReminder); } } }, 'Add all reminders') : null),
          h('ul', null, rows.map(x => h('li', null,
            h('span', { class: 'kw-help-tag' }, Cards.richText('[' + x.raw + ']')),
            h('span', { class: 'kw-help-text' }, x.k.reminder || 'No reminder yet (Editors → Keywords).'),
            !x.has && shortFor(x.k, x.num) ? h('button', { type: 'button', class: 'btn ghost sm', title: 'Writes the short reminder on the card', on: { click: () => addReminder(x) } }, `Add (${shortFor(x.k, x.num)})`) : h('span', { class: 'kw-help-ok' }, x.has ? 'Reminder on card' : '')))),
        ] : [h('p', { class: 'hint' }, 'Keyword helper: click a keyword above to add it. Keywords in your text are explained here.')]));
      };
      textArea.addEventListener('input', paintHelp);
      const insert0 = insert;
      const insertAndHelp = str => { insert0(str); paintHelp(); };

      const artBox = (label, key, isAlt) => {
        const has = !!card[key];
        const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: e => e.target.files[0] && cropThen(e.target.files[0], isAlt) } });
        return h('div', { class: 'art-box', on: {
          dragover: e => { e.preventDefault(); e.currentTarget.classList.add('drag'); },
          dragleave: e => e.currentTarget.classList.remove('drag'),
          drop: e => { e.preventDefault(); e.currentTarget.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) cropThen(f, isAlt); },
        } },
          h('span', { class: 'art-label' }, label),
          h('p', { class: 'hint' }, has ? 'Art is set.' : 'No art yet: the card uses the placeholder look.', ' Drop an image here, or:'),
          h('div', { class: 'row wrap' }, pick,
            h('button', { type: 'button', class: 'btn sm', on: { click: () => pick.click() } }, has ? 'Replace image' : 'Upload image'),
            h('button', { type: 'button', class: 'btn ghost sm', on: { click: () => pasteImage(isAlt) } }, 'Paste image'),
            has ? h('button', { type: 'button', class: 'btn ghost sm', on: { click: () => { card[key] = null; if (isAlt) altFile = null; else artFile = null; paintForm(); paintPreview(); } } }, 'Remove') : null));
      };

      form.replaceChildren(...[
        h('div', { class: 'field' }, h('span', { class: 'label' }, 'Type'), typeSeg, h('p', { class: 'hint' }, t.help)),
        field('Name', bind('name', { maxlength: 60, placeholder: 'Nebula Scout', autocomplete: 'off' }), null, 'mk-name'),
        field('Subtitle', bind('subtitle', { maxlength: 60, placeholder: card.card_type === 'pilot' ? 'Rider of the outer dark' : 'Optional', autocomplete: 'off' }),
          'A smaller line under the name.', 'mk-subtitle'),
        cmax > 0 ? h('div', { class: 'field' }, h('span', { class: 'label' }, 'Colours'), colourPick, h('p', { class: 'hint' }, colourHint)) : null,
        h('div', { class: 'row wrap fields-inline' },
          t.cost ? field('Stardust cost', bind('cost', { type: 'number', min: 0, max: 99, inputmode: 'numeric' }), null, 'mk-cost') : null,
          t.strength ? field('Strength', bind('strength', { type: 'number', min: 0, max: 99, inputmode: 'numeric' }), t.strength === 'optional' ? 'Leave empty if it isn\'t a unit.' : 'Its attack and its health.', 'mk-strength') : null,
          card.card_type === 'artifact' ? h('div', { class: 'field' }, h('span', { class: 'label' }, 'Artifact kind'),
            h('div', { class: 'seg', role: 'radiogroup' }, [['gear', 'Gear'], ['trainer', 'Trainer']].map(([id, lbl]) =>
              h('button', { type: 'button', role: 'radio', 'aria-checked': String(card.artifact_kind === id), class: 'seg-btn' + (card.artifact_kind === id ? ' on' : ''),
                on: { click: () => { card.artifact_kind = id; paintForm(); paintPreview(); } } }, lbl)))) : null,
          card.card_type === 'nova' ? h('div', { class: 'field' }, h('label', { for: 'mk-sig' }, 'Signature of'),
            h('select', { id: 'mk-sig', on: { change: e => { card.signature_of = e.target.value || null; paintForm(); paintPreview(); } } },
              h('option', { value: '', selected: !card.signature_of }, 'No one (any deck)'),
              S().cards.filter(c => c.card_type === 'pilot').map(p => {
                const val = p.starter_key && card.signature_of === 'starter:' + p.starter_key ? card.signature_of : p.id;
                return h('option', { value: val, selected: Decks.signatureOk(card, p) && !!card.signature_of }, p.name);
              }))) : null,
          h('div', { class: 'field' }, h('label', { for: 'mk-rarity' }, 'Rarity'),
            h('select', { id: 'mk-rarity', on: { change: e => { card.rarity = e.target.value; paintPreview(); } } },
              Data.RARITIES.map(r => h('option', { value: r.id, selected: card.rarity === r.id }, r.name))))),
        h('div', { class: 'field' }, h('label', { for: 'mk-text' }, card.card_type === 'pilot' ? 'Passive' : 'Card text'), kwBar, textArea,
          h('p', { class: 'hint' }, 'Write [Keyword] for a keyword tag and *(text)* for italic reminder text. Keywords are managed in Editors → Keywords.'), kwHelp),
        (paintHelp(), null),
        h('div', { class: 'art-grid' },
          artBox('Art', 'image_url', false),
          artBox('Alternate art', 'alt_image_url', true)),
        card.card_type !== 'pilot' ? h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: !!card.full_art, on: { change: e => { card.full_art = e.target.checked; paintPreview(); } } }),
          'Full art (the art fills the whole card)') : h('p', { class: 'hint' }, 'Pilots always use the full-art frame.'),
        autoEditor(),
        h('details', { class: 'advanced' },
          h('summary', null, 'Card code (for later)'),
          h('p', { class: 'hint' }, 'Reserved for card automation in a later phase. Nothing reads this yet, so the table ignores it.'),
          bind('code', { tag: 'textarea', rows: 3, maxlength: 4000, spellcheck: 'false', class: 'mono' })),
        problemsEl,
        h('div', { class: 'row wrap maker-actions' },
          h('button', { type: 'submit', class: 'btn primary' }, card.id ? 'Save changes' : 'Save card'),
          h('button', { type: 'button', class: 'btn', on: { click: () => App.go('maker') } }, 'New card'),
          card.id ? h('button', { type: 'button', class: 'btn', on: { click: () => App.go('maker', { duplicate: card.id }) } }, 'Duplicate') : null,
          card.id ? h('button', { type: 'button', class: 'btn danger', on: { click: remove } }, 'Delete') : null)].filter(Boolean));
    }

    // The Automation builder: "When …" + "Do …" rows, no code.
    function autoEditor() {
      card.auto = Array.isArray(card.auto) ? card.auto : [];
      const list = h('div', { class: 'auto-list' });
      const tokens = S().cards.filter(c => c.card_type === 'token');
      const changed = () => { paintRows(); paintPreview(); };
      const sel = (value, options, label, onChange) => h('select', { 'aria-label': label, on: { change: e => onChange(e.target.value) } },
        options.map(([v, l]) => h('option', { value: v, selected: String(value) === String(v) }, l)));
      function paintRows() {
        list.replaceChildren(...card.auto.map((e, i) => {
          const a = Auto.ACTIONS[e.do];
          const set = (k, v) => { card.auto[i] = Auto.clean({ ...e, [k]: v }); changed(); };
          const f = a.fields;
          return h('div', { class: 'auto-row' },
            h('div', { class: 'auto-controls' },
              sel(e.when, Auto.TRIGGERS, 'When', v => set('when', v)),
              sel(e.do, Object.entries(Auto.ACTIONS).map(([k, x]) => [k, x.label]), 'Do', v => { card.auto[i] = Auto.clean({ when: e.when, do: v }); changed(); }),
              f.includes('amount') ? h('label', { class: 'mini-field' }, h('span', null, a.amountLabel || (e.do === 'bar' ? 'Percent' : 'Amount')),
                h('input', { type: 'number', class: 'num', value: e.amount, min: -99, max: 99, on: { change: ev => set('amount', ev.target.value) } })) : null,
              f.includes('bar') ? sel(e.bar, [['battle', 'Battle Bar'], ['shield', 'Shield Bar']], 'Bar', v => set('bar', v)) : null,
              f.includes('target') ? sel(e.target, a.targets.map(t => [t, Auto.TARGETS[t]]), 'Target', v => set('target', v)) : null,
              f.includes('duration') ? sel(e.duration, [['permanent', 'Stays'], ['turn', 'This turn only']], 'How long', v => set('duration', v)) : null,
              f.includes('from') ? sel(e.from, [['deck', 'From your deck'], ['shared', 'From the shared deck']], 'Draw from', v => set('from', v)) : null,
              f.includes('token') ? sel(e.token, (tokens.length ? tokens : [{ id: e.token, name: 'No tokens yet' }]).map(t => [t.id === e.token ? e.token : tokenRef(t), t.name]), 'Token', v => set('token', v)) : null,
              f.includes('combo') ? h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: !!e.combo, on: { change: ev => set('combo', ev.target.checked) } }), 'Combo multiplies it') : null,
              h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove this effect', on: { click: () => { card.auto.splice(i, 1); changed(); } } }, '×')),
            h('p', { class: 'auto-say' }, Auto.describe(e, tokenName)));
        }));
      }
      paintRows();
      return h('div', { class: 'field auto-editor' },
        h('span', { class: 'label' }, h('span', { class: 'mini-a', 'aria-hidden': 'true' }, 'A'), 'Automation'),
        h('p', { class: 'hint' }, 'Effects the table carries out for you, from Phase 3. Cards with automation get the A badge. Leave this empty to play the card by hand. The card text is still what players read, so keep the two matching.'),
        list,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', on: { click: () => {
          if (card.auto.length >= 8) { U.toast('A card can have up to 8 effects.', 'error'); return; }
          card.auto.push(Auto.clean({ when: 'play', do: card.card_type === 'shard' ? 'bar' : 'stardust' })); changed();
        } } }, 'Add effect')));
    }

    function setType(id) {
      const t = Data.TYPES[id];
      card.card_type = id;
      card.colours = (card.colours || []).slice(0, t.colours[1]);
      if (id === 'pilot' && card.colours.length < 2) card.colours = ['nebula', 'space'].filter(c => !card.colours.includes(c)).slice(0, 2 - card.colours.length).concat(card.colours);
      if (t.cost && (card.cost == null || card.cost === '')) card.cost = t.defaultCost ?? 5;
      if (t.strength === true && (card.strength == null || card.strength === '')) card.strength = 3;
      if (id === 'pilot') card.full_art = true;
      paintForm(); paintPreview();
    }

    function toggleColour(id) {
      const [, max] = Data.TYPES[card.card_type].colours;
      let cols = (card.colours || []).slice();
      if (cols.includes(id)) cols = cols.filter(c => c !== id);
      else { cols.push(id); if (cols.length > max) cols = cols.slice(cols.length - max); }
      card.colours = cols;
      paintForm(); paintPreview();
    }

    async function cropThen(file, isAlt) {
      const r = await Cropper.open(file, { fullArt: !!card.full_art || card.card_type === 'pilot' });
      if (!r) return;
      if (isAlt) { altFile = r.file; card.alt_image_url = r.url; } else { artFile = r.file; card.image_url = r.url; }
      paintForm(); paintPreview();
    }

    async function pasteImage(isAlt) {
      try {
        const items = await navigator.clipboard.read();
        for (const it of items) {
          const type = it.types.find(t => t.startsWith('image/'));
          if (type) { const blob = await it.getType(type); return cropThen(new File([blob], 'pasted.' + type.split('/')[1], { type }), isAlt); }
        }
        U.toast('There is no image on the clipboard. Copy an image first.', 'error');
      } catch (e) { U.toast('Your browser blocked reading the clipboard. Press Ctrl+V (⌘V on Mac) on this page instead.', 'error'); }
    }
    // Ctrl+V anywhere on the maker pastes card art.
    const onPaste = e => {
      if (!document.body.contains(form)) { document.removeEventListener('paste', onPaste); return; }
      if (/^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)) return;
      const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); cropThen(f, false); }
    };
    document.addEventListener('paste', onPaste);

    async function save() {
      const p = Cards.problems(card);
      problemsEl.replaceChildren(...p.map(x => h('li', null, x)));
      if (p.length) { problemsEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const toSave = { ...card };
        if (artFile) toSave.image_url = null;
        if (altFile) toSave.alt_image_url = null;
        // Keep already-uploaded art when no new file was chosen.
        if (!artFile && card.image_url && card.image_url.startsWith('blob:') && S().backend.mode !== 'demo') toSave.image_url = null;
        const saved = await S().backend.saveCard(toSave, artFile, altFile);
        artFile = altFile = null;
        card = saved;
        await App.loadData();
        U.toast('Card saved', 'good');
        paintForm(); paintPreview();
      } catch (e) { U.toast(e.message, 'error'); }
      btn.disabled = false;
    }

    async function remove() {
      if (!(await U.ask(`Delete ${card.name}? Matches already in progress keep their copy.`, 'Delete', true))) return;
      try {
        await S().backend.deleteCard(card.id);
        await App.loadData();
        U.toast('Card deleted', 'good');
        App.go('cards');
      } catch (e) { U.toast(e.message, 'error'); }
    }

    el.append(h('section', { class: 'page maker' },
      h('div', { class: 'page-head' }, h('h1', null, card.id ? 'Edit card' : 'Card maker')),
      h('div', { class: 'maker-grid' }, form, h('aside', { class: 'maker-side' }, preview, bench))));
    paintForm();
    paintPreview();
  }

  return { renderLibrary, renderMaker, loadStarter, showCard };
})();
