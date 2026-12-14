// Card frames, card text, and card checks.
window.Cards = (() => {
  const { h } = U;
  let keywordList = Data.DEFAULTS.keywords;

  function setKeywords(list) { keywordList = list || []; }
  // "[Fading 3]" is the Fading keyword with the number 3.
  const splitTag = name => { const m = String(name).trim().match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], n: Number(m[2]) } : { name: String(name).trim(), n: null }; };
  const findKeyword = name => { const t = splitTag(name).name.toLowerCase(); return keywordList.find(k => k.name.toLowerCase() === t); };
  // The number after a keyword: [Fading 3] → 3, "[Spend] 10:" → 10.
  function keywordNumber(card, id) {
    const text = String((card && card.text) || '');
    for (const m of text.matchAll(/\[([^\]\n]{1,30})\](\s*\d+\s*:)?/g)) {
      const k = findKeyword(m[1]); if (!k || k.id !== id) continue;
      const inside = splitTag(m[1]).n;
      if (inside != null) return inside;
      if (m[2]) return Number(m[2].replace(/\D/g, ''));
      return null;
    }
    return null;
  }

  // ---------- card text: [Keyword] tags and *(italic reminder)* ----------
  function richText(text) {
    const out = [];
    const parts = String(text || '').split(/(\[[^\]\n]{1,30}\]|\*\([^)\n]*\)\*|\n)/);
    for (const part of parts) {
      if (!part) continue;
      if (part === '\n') { out.push(h('br')); continue; }
      const tag = part.match(/^\[([^\]]+)\]$/);
      if (tag) {
        const k = findKeyword(tag[1]);
        const c = Data.TAG_COLOURS.find(t => t.id === (k ? k.colour : 'grey')) || Data.TAG_COLOURS[5];
        const num = splitTag(tag[1]).n;
        out.push(h('span', { class: 'kw-tag', style: { '--kw-bg': c.bg, '--kw-fg': c.fg }, title: k ? k.reminder : 'Custom keyword' }, k ? k.name + (num != null ? ' ' + num : '') : tag[1].trim()));
        continue;
      }
      const it = part.match(/^\*\((.*)\)\*$/);
      if (it) { out.push(h('i', { class: 'reminder' }, '(' + it[1] + ')')); continue; }
      out.push(part);
    }
    return out;
  }

  // Keyword names written as [Name] in the text.
  function keywordsIn(text) {
    const found = new Set();
    for (const m of String(text || '').matchAll(/\[([^\]\n]{1,30})\]/g)) {
      const k = findKeyword(m[1]);
      found.add(k ? k.id : m[1].trim().toLowerCase());
    }
    return [...found];
  }

  function typeLine(card) {
    const t = Data.TYPES[card.card_type] || Data.TYPES.spell;
    let name = t.name;
    if (card.card_type === 'artifact' && card.artifact_kind) name += ' (' + (card.artifact_kind === 'gear' ? 'Gear' : 'Trainer') + ')';
    if (card.card_type === 'shard') return name + ' · Shared deck';
    if (card.card_type === 'nova' && card.signature_of) name = 'Signature Nova';
    const cols = (card.colours || []).map(id => Data.colour(id).name);
    if (card.card_type === 'token') return cols.length ? name + ' · ' + cols.join(' / ') : name;
    return name + ' · ' + (cols.length ? cols.join(' / ') : 'Colourless');
  }

  const initials = name => String(name || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const hasCost = card => !!(Data.TYPES[card.card_type] || {}).cost && card.cost != null && card.cost !== '';
  const hasStrength = card => {
    const s = (Data.TYPES[card.card_type] || {}).strength;
    return (s === true || s === 'optional') && card.strength != null && card.strength !== '';
  };

  // render(card, { width: 220, alt: false })
  function render(card, opts = {}) {
    const cols = (card.colours || []).map(Data.colour);
    const shard = card.card_type === 'shard';
    const c1 = shard ? { hex: '#5ce1e6', ink: '#04252a' } : cols[0] || Data.COLOURLESS;
    const c2 = shard ? { hex: '#ffc85c' } : cols[1] || c1;
    const img = opts.alt && card.alt_image_url ? card.alt_image_url : card.image_url;
    const full = !!card.full_art || card.card_type === 'pilot';
    const art = h('div', { class: 'cc-art' },
      img ? h('img', { src: img, alt: '', loading: 'lazy', draggable: 'false' })
        : h('div', { class: 'cc-placeholder', 'aria-hidden': 'true' }, initials(card.name)));
    const el = h('div', {
      class: ['cc-card', 'type-' + card.card_type, card.card_type === 'nova' && card.signature_of ? 'signature' : '', full ? 'full-art' : '', img ? '' : 'no-art', 'rarity-' + (card.rarity || 'common'), opts.className || ''].join(' '),
      style: { '--w': (opts.width || 220) + 'px', '--c1': c1.hex, '--c2': c2.hex, '--c1-ink': c1.ink },
      role: 'img', 'aria-label': describe(card),
    },
      card.card_type === 'nova' ? novaFrame(!!card.signature_of) : null,
      card.card_type === 'nova' && card.signature_of ? h('div', { class: 'cc-sig', title: "Signature Nova: only its Pilot can use it" }, 'Signature') : null,
      card.card_type === 'upgrade' || card.card_type === 'downgrade'
        ? h('div', { class: 'cc-mark', title: card.card_type === 'upgrade' ? 'Upgrade: goes on your base' : "Downgrade: goes on a rival's base", 'aria-hidden': 'true' }, card.card_type === 'upgrade' ? '▲' : '▼') : null,
      art,
      hasCost(card) ? h('div', { class: 'cc-cost', title: 'Stardust cost' }, String(card.cost)) : null,
      hasStrength(card) ? h('div', { class: 'cc-str', title: 'Strength' }, String(card.strength)) : null,
      h('div', { class: 'cc-body' },
        h('div', { class: 'cc-typeline' }, typeLine(card)),
        h('div', { class: 'cc-name' }, card.name || 'Unnamed card'),
        card.subtitle ? h('div', { class: 'cc-sub' }, card.subtitle) : null,
        h('div', { class: 'cc-text' }, richText(card.text))),
      Auto.has(card) || (window.Game && Game.rulesOnly(card)) ? h('span', { class: 'cc-auto', title: 'Automated: the table does this card\'s effect for you' }, 'A') : null,
      h('div', { class: 'cc-foot' },
        h('div', { class: 'cc-gems' }, (cols.length ? cols : [Data.COLOURLESS]).map(c => h('span', { class: 'cc-gem', style: { '--g': c.hex }, title: c.name }))),
        h('span', { class: 'cc-rarity', title: (Data.RARITIES.find(r => r.id === card.rarity) || Data.RARITIES[0]).name }, { common: '●', rare: '◆', ultimate: '★' }[card.rarity || 'common'])));
    return el;
  }

  // Nova cards get a frame of jagged crystal shards breaking out past the
  // card's edges. Drawn in card units: the card is 100 × 140.
  const NOVA_SHARDS = [
    [[-13, -12], [16, 4], [4, 18]], [[4, -9], [-1, 6], [13, 3]], [[40, -7], [33, 2], [46, 2]],
    [[-9, 14], [3, 9], [3, 25]], [[111, -10], [84, 3], [97, 16]], [[93, -8], [85, 4], [99, 6]],
    [[112, 9], [97, 4], [98, 19]], [[108, 52], [98, 40], [98, 63]], [[111, 97], [98, 85], [98, 105]],
    [[-8, 70], [3, 59], [3, 81]], [[-10, 119], [3, 107], [4, 127]], [[-12, 151], [3, 123], [19, 137]],
    [[8, 153], [4, 136], [17, 138]], [[56, 149], [48, 138], [63, 138]], [[113, 152], [83, 137], [97, 123]],
    [[110, 132], [97, 121], [97, 136]],
  ];
  let novaSeq = 0;
  // Signature Novas: longer spikes and a gold core.
  const SIG_SHARDS = [
    [[-22, -20], [18, 4], [4, 20]], [[50, -16], [40, 2], [60, 2]], [[122, -18], [82, 4], [97, 18]],
    [[124, 70], [98, 56], [98, 84]], [[-24, 70], [2, 56], [2, 84]], [[-22, 160], [3, 120], [20, 137]],
    [[50, 158], [40, 138], [60, 138]], [[122, 160], [80, 137], [97, 120]],
  ];
  function novaFrame(signature) {
    const id = 'nv' + (++novaSeq);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'cc-nova-frame');
    svg.setAttribute('viewBox', '-14 -14 128 168');
    svg.setAttribute('aria-hidden', 'true');
    const poly = pts => pts.map(p => p.join(',')).join(' ');
    let body = `<defs>
      <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:#fff"/><stop offset=".55" style="stop-color:var(--c1)"/><stop offset="1" style="stop-color:var(--c2)"/></linearGradient>
      <linearGradient id="${id}d" x1="1" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb, var(--c1) 55%, #0d0828)"/><stop offset="1" style="stop-color:color-mix(in srgb, var(--c2) 45%, #0d0828)"/></linearGradient>
      <linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--c1)"/><stop offset=".48" style="stop-color:color-mix(in srgb, var(--c1) 40%, #120d30)"/><stop offset=".52" style="stop-color:color-mix(in srgb, var(--c2) 40%, #120d30)"/><stop offset="1" style="stop-color:var(--c2)"/></linearGradient>
    </defs><g class="nv-shards">`;
    if (signature) {
      body = body.replace('<defs>', `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:#fff6d0"/><stop offset=".5" style="stop-color:#ffc85c"/><stop offset="1" style="stop-color:#b8741a"/></linearGradient>`);
      for (const [tip, a, b] of SIG_SHARDS) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        body += `<polygon points="${poly([tip, a, m])}" fill="url(#${id}g)"/><polygon points="${poly([tip, m, b])}" fill="url(#${id}d)"/>`
          + `<polygon points="${poly([tip, a, b])}" fill="none" stroke="rgba(255,246,208,.85)" stroke-width=".8" stroke-linejoin="round"/>`;
      }
    }
    for (const [tip, a, b] of NOVA_SHARDS) {
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      body += `<polygon points="${poly([tip, a, m])}" fill="url(#${id}l)"/><polygon points="${poly([tip, m, b])}" fill="url(#${id}d)"/>`
        + `<polygon points="${poly([tip, a, b])}" fill="none" stroke="rgba(255,255,255,.7)" stroke-width=".7" stroke-linejoin="round"/>`;
    }
    body += `</g><rect x="0" y="0" width="100" height="140" rx="5.7" fill="url(#${id}f)" stroke="${signature ? '#ffd77e' : 'rgba(255,255,255,.55)'}" stroke-width="${signature ? 1.6 : 0.8}"/>`;
    svg.innerHTML = body;
    return svg;
  }

  function describe(card) {
    const bits = [card.name || 'Unnamed card', typeLine(card)];
    if (hasCost(card)) bits.push('costs ' + card.cost + ' Stardust');
    if (hasStrength(card)) bits.push('Strength ' + card.strength);
    if (card.text) bits.push(card.text.replace(/\*\(|\)\*/g, ''));
    if (Auto.has(card)) bits.push('Automated');
    return bits.join('. ');
  }

  // Clean a card for saving: drop fields its type doesn't use.
  function normalize(card) {
    const t = Data.TYPES[card.card_type];
    const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Math.round(Number(v)));
    const out = {
      ...card,
      name: String(card.name || '').trim(),
      subtitle: String(card.subtitle || '').trim() || null,
      text: String(card.text || '').trim(),
      colours: (card.colours || []).slice(0, t.colours[1]),
      cost: t.cost ? num(card.cost) : null,
      strength: t.strength ? num(card.strength) : null,
      artifact_kind: card.card_type === 'artifact' ? (card.artifact_kind || 'gear') : null,
      signature_of: card.card_type === 'nova' ? (card.signature_of || null) : null,
      full_art: card.card_type === 'pilot' ? true : !!card.full_art,
      rarity: card.rarity || 'common',
    };
    out.keywords = keywordsIn(out.text);
    out.auto = Auto.cleanList(card.auto);
    return out;
  }

  // Problems that stop a card from saving. Returns a list of messages.
  function problems(card) {
    const t = Data.TYPES[card.card_type];
    const p = [];
    if (!t) return ['Pick a card type.'];
    if (!String(card.name || '').trim()) p.push('Give the card a name.');
    const n = (card.colours || []).length;
    if (n < t.colours[0] || n > t.colours[1]) {
      if (t.colours[0] === t.colours[1]) p.push(`A ${t.name} needs exactly ${t.colours[0]} colours.`);
      else if (t.colours[1] === 0) p.push(`A ${t.name} has no colour.`);
      else p.push(`A ${t.name} can have at most ${t.colours[1]} colour${t.colours[1] > 1 ? 's' : ''}.`);
    }
    if (t.cost && (card.cost === '' || card.cost == null)) p.push('Set a Stardust cost (0 is fine).');
    if (t.strength === true && (card.strength === '' || card.strength == null)) p.push('Set a Strength.');
    for (const [k, label] of [['cost', 'Cost'], ['strength', 'Strength']]) {
      const v = card[k];
      if (v !== '' && v != null && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > 99)) p.push(`${label} must be between 0 and 99.`);
    }
    if (String(card.text || '').length > 800) p.push('Card text is too long (800 characters max).');
    return p;
  }

  function blank(type = 'astral') {
    return { card_type: type, name: '', subtitle: '', colours: type === 'pilot' ? ['nebula', 'space'] : [], cost: Data.TYPES[type].defaultCost ?? (Data.TYPES[type].cost ? 5 : null),
      strength: Data.TYPES[type].strength === true ? 3 : null, artifact_kind: 'gear', text: '', rarity: 'common', full_art: type === 'pilot', image_url: null, alt_image_url: null, code: '', auto: [] };
  }

  // The back of a card: an uploaded image, or the built-in design.
  function back(url, width = 200) {
    return h('div', { class: 'cc-back' + (url ? ' custom' : ''), style: { '--w': width + 'px' }, role: 'img', 'aria-label': 'Card back' },
      url ? h('img', { src: url, alt: '', draggable: 'false' })
        : [h('span', { class: 'orbit o1' }), h('span', { class: 'orbit o2' }), h('span', { class: 'orbit o3' }),
          h('span', { class: 'back-world a' }), h('span', { class: 'back-world b' })]);
  }

  return { back, setKeywords, richText, keywordsIn, keywordNumber, findKeyword, typeLine, render, describe, normalize, problems, blank, hasCost, hasStrength };
})();
