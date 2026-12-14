// Deck rules: what can go in a deck, what's wrong with one, and
// "fill the rest for me". The game is a sandbox, so problems are
// warnings: a deck with problems still saves.
window.Decks = (() => {
  const DECK_TYPES = ['astral', 'spell', 'upgrade', 'downgrade', 'artifact'];

  // Card ids that live in the shared deck (they can't go in your deck).
  function sharedIds(cards, config) {
    const ids = new Set();
    for (const r of config.shared_deck || []) {
      const key = String(r.ref).startsWith('starter:') ? String(r.ref).slice(8) : null;
      const c = cards.find(x => (key ? x.starter_key === key : x.id === r.ref));
      if (c) ids.add(c.id);
    }
    return ids;
  }

  // Why a card can't go in this Pilot's deck, or null if it can.
  function whyNot(card, pilot, shared) {
    if (!card) return 'This card was deleted from the library.';
    if (card.card_type === 'nova') return 'Novas go in the 4 Nova slots, not the deck.';
    if (!DECK_TYPES.includes(card.card_type)) return `${Data.TYPES[card.card_type].plural} don't go in decks.`;
    if (shared && shared.has(card.id)) return 'This card belongs to the shared deck.';
    const cols = card.colours || [];
    if (pilot && cols.some(c => !(pilot.colours || []).includes(c))) {
      return `${cols.map(c => Data.colour(c).name).join(' / ')} is outside ${pilot.name}'s colours.`;
    }
    return null;
  }

  // A signature Nova belongs to one Pilot (by id, or "starter:key" for starter cards).
  const signatureOk = (card, pilot) => !card || !card.signature_of || (!!pilot && (card.signature_of === pilot.id || card.signature_of === 'starter:' + pilot.starter_key));
  const signaturePilot = (card, cards) => (card && card.signature_of ? cards.find(p => p.card_type === 'pilot' && signatureOk(card, p)) || null : null);

  const total = deck => Object.values(deck.cards || {}).reduce((s, n) => s + (Number(n) || 0), 0);

  // Everything wrong with a deck, as plain sentences.
  function check(deck, cards, config) {
    const B = config.balance;
    const byId = Object.fromEntries(cards.map(c => [c.id, c]));
    const shared = sharedIds(cards, config);
    const pilot = byId[deck.pilot_id];
    const problems = [];
    if (!pilot || pilot.card_type !== 'pilot') problems.push('Pick a Pilot.');
    const n = total(deck);
    if (n !== B.deck_size) problems.push(n < B.deck_size ? `${n} of ${B.deck_size} cards: add ${B.deck_size - n} more.` : `${n} of ${B.deck_size} cards: remove ${n - B.deck_size}.`);
    for (const [id, count] of Object.entries(deck.cards || {})) {
      const c = byId[id];
      const why = whyNot(c, pilot, shared);
      if (why) problems.push(c ? `${c.name}: ${why}` : `${count} ${count === 1 ? 'copy' : 'copies'} of a deleted card.`);
      else if (count > B.max_copies) problems.push(`${c.name}: ${count} copies (at most ${B.max_copies}).`);
    }
    const novas = deck.novas || [];
    if (novas.length !== B.nova_count) problems.push(`Choose ${B.nova_count} Novas (${novas.length} so far).`);
    if (new Set(novas).size !== novas.length) problems.push('Each Nova can only be chosen once.');
    for (const id of novas) {
      if (!byId[id]) problems.push('A chosen Nova was deleted from the library.');
      else if (byId[id].card_type !== 'nova') problems.push(`${byId[id].name} isn't a Nova.`);
      else if (!signatureOk(byId[id], pilot)) problems.push(`${byId[id].name} is another Pilot's signature Nova.`);
    }
    return { total: n, problems, ok: !problems.length };
  }

  // The cards a Pilot's deck can use, own colours first.
  function pool(pilot, cards, config) {
    const shared = sharedIds(cards, config);
    return cards.filter(c => !whyNot(c, pilot, shared));
  }

  // Tops a deck up to the deck size (3 of each, own colours first, cheap
  // and automated cards slightly preferred) and fills empty Nova slots.
  function autofill(deck, pilot, cards, config) {
    const B = config.balance;
    const out = { ...deck, cards: { ...(deck.cards || {}) }, novas: [...(deck.novas || [])] };
    const list = pool(pilot, cards, config).sort((a, b) =>
      ((b.colours || []).length - (a.colours || []).length)
      || (Auto.has(b) - Auto.has(a))
      || ((a.cost ?? 0) - (b.cost ?? 0)));
    let n = total(out);
    for (const c of list) {
      while (n < B.deck_size && (out.cards[c.id] || 0) < B.max_copies) { out.cards[c.id] = (out.cards[c.id] || 0) + 1; n++; }
      if (n >= B.deck_size) break;
    }
    const cols = (pilot && pilot.colours) || [];
    const novas = cards.filter(c => c.card_type === 'nova' && !out.novas.includes(c.id) && signatureOk(c, pilot)).sort((a, b) => score(b) - score(a));
    function score(c) { if (c.signature_of) return 3; const cc = c.colours || []; return cc.length ? (cc.every(x => cols.includes(x)) ? 2 : cc.some(x => cols.includes(x)) ? 1 : 0) : 1.5; }
    for (const c of novas) { if (out.novas.length >= B.nova_count) break; out.novas.push(c.id); }
    return out;
  }

  // Removes cards a new Pilot can't use. Returns the number removed.
  function dropOffColour(deck, pilot, cards, config) {
    const shared = sharedIds(cards, config);
    const byId = Object.fromEntries(cards.map(c => [c.id, c]));
    let removed = 0;
    for (const [id, n] of Object.entries(deck.cards)) if (whyNot(byId[id], pilot, shared)) { removed += n; delete deck.cards[id]; }
    return removed;
  }

  // Cards per Stardust cost band, for the curve.
  const BANDS = [[0, 5, '0–5'], [6, 10, '6–10'], [11, 15, '11–15'], [16, 20, '16–20'], [21, 999, '21+']];
  function curve(deck, cards) {
    const byId = Object.fromEntries(cards.map(c => [c.id, c]));
    const bands = BANDS.map(([lo, hi, label]) => ({ label, n: 0, lo, hi }));
    for (const [id, n] of Object.entries(deck.cards || {})) {
      const c = byId[id]; if (!c) continue;
      const b = bands.find(x => (c.cost || 0) >= x.lo && (c.cost || 0) <= x.hi);
      if (b) b.n += n;
    }
    return bands;
  }

  // The shared deck as the server needs it: [{ def: card id, copies }].
  function sharedConfig(cards, config) {
    return (config.shared_deck || []).map(r => {
      const key = String(r.ref).startsWith('starter:') ? String(r.ref).slice(8) : null;
      const c = cards.find(x => (key ? x.starter_key === key : x.id === r.ref));
      return c && r.copies > 0 ? { def: c.id, copies: r.copies } : null;
    }).filter(Boolean);
  }

  return { sharedConfig, DECK_TYPES, sharedIds, whyNot, signatureOk, signaturePilot, total, check, pool, autofill, dropOffColour, curve };
})();
