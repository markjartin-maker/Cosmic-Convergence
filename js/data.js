// Built-in game data: colours, card types, and the defaults for every
// Editors tab. Admins' saved settings (g2_config) replace these.
window.Data = (() => {
  const COLOURS = [
    { id: 'nebula', name: 'Nebula', hex: '#9b7bff', ink: '#1b1040' },
    { id: 'star', name: 'Star', hex: '#f1eeff', ink: '#2a2550' },
    { id: 'ion', name: 'Ion', hex: '#4fa8ff', ink: '#06213f' },
    { id: 'solar', name: 'Solar', hex: '#ffc233', ink: '#3a2600' },
    { id: 'crimson', name: 'Crimson', hex: '#ff4d5e', ink: '#3d0710' },
    { id: 'space', name: 'Space', hex: '#2b2148', ink: '#e9e4ff' },
  ];
  const COLOURLESS = { id: 'none', name: 'Colourless', hex: '#9aa0b8', ink: '#1a1c26' };
  const colour = id => COLOURS.find(c => c.id === id) || COLOURLESS;

  // What each card type has. colours: [min, max].
  const TYPES = {
    pilot: { name: 'Pilot', plural: 'Pilots', cost: false, strength: false, colours: [2, 2], fullArt: true,
      help: 'Your leader. It sits face up at your seat all game and has its own passive. It sets the 2 colours of your deck.' },
    astral: { name: 'Astral', plural: 'Astrals', cost: true, strength: true, colours: [0, 1],
      help: 'A unit. Strength is both its attack and its health.' },
    spell: { name: 'Spell', plural: 'Spells', cost: true, strength: false, colours: [0, 1],
      help: 'A one-off effect.' },
    nova: { name: 'Nova', plural: 'Novas', cost: true, strength: false, colours: [0, 2], defaultCost: 5,
      help: 'A strong, superpower-like card. Each deck chooses 4. They can be any colours, even two.' },
    upgrade: { name: 'Upgrade', plural: 'Upgrades', cost: true, strength: false, colours: [0, 1],
      help: 'Goes on your own base and stays there unless the card says otherwise. You can have several.' },
    downgrade: { name: 'Downgrade', plural: 'Downgrades', cost: true, strength: false, colours: [0, 1],
      help: "Goes on a rival's base and stays there unless the card says otherwise. A base can hold several." },
    artifact: { name: 'Artifact', plural: 'Artifacts', cost: true, strength: false, colours: [0, 1],
      help: 'Stays on the board. Gears give a lasting effect; Trainers attach to a unit.' },
    shard: { name: 'Shard', plural: 'Shards', cost: false, strength: false, colours: [0, 0],
      help: 'A buff from the shared deck. Free to use; held to the right of your hand.' },
    token: { name: 'Token', plural: 'Tokens', cost: false, strength: 'optional', colours: [0, 2],
      help: 'Made by effects during a game. Never goes in a deck. Give it Strength if it is a unit.' },
  };
  const TYPE_ORDER = ['pilot', 'astral', 'spell', 'nova', 'upgrade', 'downgrade', 'artifact', 'shard', 'token'];

  const RARITIES = [
    { id: 'common', name: 'Common' },
    { id: 'rare', name: 'Rare' },
    { id: 'ultimate', name: 'Ultimate' },
  ];

  // Keyword tag colours admins can pick from.
  const TAG_COLOURS = [
    { id: 'violet', name: 'Violet', bg: '#7b5cff', fg: '#ffffff' },
    { id: 'cyan', name: 'Cyan', bg: '#1fc8d6', fg: '#03252a' },
    { id: 'gold', name: 'Gold', bg: '#ffc233', fg: '#3a2600' },
    { id: 'red', name: 'Red', bg: '#ff4d5e', fg: '#ffffff' },
    { id: 'green', name: 'Green', bg: '#3ccf8e', fg: '#05301c' },
    { id: 'grey', name: 'Grey', bg: '#5d5a7a', fg: '#ffffff' },
  ];

  // ---------- Balance: every rule number ----------
  // type: 'int' | 'pct' (stored as a whole percent) | 'mult' | 'select'
  const BALANCE_FIELDS = [
    { group: 'Players', key: 'pilot_hp', label: 'Pilot HP', type: 'int', def: 25, min: 1, max: 200 },
    { group: 'Players', key: 'deck_size', label: 'Deck size', type: 'int', def: 40, min: 10, max: 100 },
    { group: 'Players', key: 'max_copies', label: 'Copies per card', type: 'int', def: 3, min: 1, max: 10 },
    { group: 'Players', key: 'nova_count', label: 'Nova cards per deck', type: 'int', def: 4, min: 0, max: 10 },
    { group: 'Players', key: 'opening_hand', label: 'Opening hand', type: 'int', def: 4, min: 0, max: 10 },
    { group: 'Players', key: 'mulligans', label: 'Mulligans allowed', type: 'int', def: 1, min: 0, max: 5 },

    { group: 'Stardust', key: 'start_first', label: 'Starting Stardust, first player', type: 'int', def: 15, min: 0, max: 999 },
    { group: 'Stardust', key: 'start_others', label: 'Starting Stardust, everyone else', type: 'int', def: 20, min: 0, max: 999 },
    { group: 'Stardust', key: 'per_turn', label: 'Stardust at the start of your turn', type: 'int', def: 12, min: 0, max: 999 },
    { group: 'Stardust', key: 'defeat_unit', label: 'Stardust for defeating a unit', type: 'int', def: 6, min: 0, max: 999 },
    { group: 'Stardust', key: 'hold_middle', label: 'Stardust per unit holding the Forge, end of round', type: 'int', def: 3, min: 0, max: 999 },
    { group: 'Stardust', key: 'sell_pct', label: 'Selling a card gives this much of its cost', type: 'pct', def: 50, min: 0, max: 100 },

    { group: 'Bars', key: 'battle_per_turn', label: 'Battle Bar per turn', type: 'pct', def: 25, min: 0, max: 100 },
    { group: 'Bars', key: 'battle_per_card', label: 'Battle Bar per card you play', type: 'pct', def: 5, min: 0, max: 100 },
    { group: 'Bars', key: 'shield_per_turn', label: 'Shield Bar per turn', type: 'pct', def: 0, min: 0, max: 100 },
    { group: 'Bars', key: 'shield_per_damage', label: 'Shield Bar per point of damage taken', type: 'pct', def: 2, min: 0, max: 100 },
    { group: 'Bars', key: 'attack_cost', label: 'Attack cost (Battle Bar)', type: 'pct', def: 50, min: 0, max: 100 },
    { group: 'Bars', key: 'attack_extra_unit', label: 'Extra cost per additional attacker', type: 'pct', def: 5, min: 0, max: 100 },
    { group: 'Bars', key: 'battle_range', label: 'Battle Bar range rivals see (width)', type: 'pct', def: 25, min: 0, max: 100 },
    { group: 'Bars', key: 'shield_range', label: 'Shield Bar range rivals see (width)', type: 'pct', def: 40, min: 0, max: 100 },

    { group: 'Shield and Novas', key: 'nova_blocks', label: 'Blocks that give a Nova card', type: 'int', def: 3, min: 0, max: 10 },
    { group: 'Shield and Novas', key: 'nova_cost', label: 'Nova cost from your hand', type: 'int', def: 5, min: 0, max: 99 },

    { group: 'Combo and multipliers', key: 'combo_mult', label: 'Combo multiplier per card', type: 'mult', def: 1.1, min: 1, max: 3, step: 0.01 },
    { group: 'Combo and multipliers', key: 'cannon_mult', label: 'Star Cannon damage multiplier', type: 'mult', def: 1.2, min: 1, max: 5, step: 0.01 },
    { group: 'Combo and multipliers', key: 'cannon_shard_mult', label: 'Star Cannon multiplier for a sacrificed shard', type: 'mult', def: 1.2, min: 1, max: 5, step: 0.01 },
    { group: 'Combo and multipliers', key: 'rounding', label: 'Rounding', type: 'select', def: 'nearest',
      options: [['nearest', 'Nearest whole number'], ['down', 'Always down'], ['up', 'Always up']] },

    { group: 'Rounds and the Forge', key: 'shard_every', label: 'Draw a shard every … turns', type: 'int', def: 2, min: 1, max: 10 },
    { group: 'Rounds and the Forge', key: 'forge_rotation', label: 'The Forge switches every … rounds', type: 'int', def: 3, min: 1, max: 20 },
    { group: 'Rounds and the Forge', key: 'forge_start', label: 'The Forge starts as', type: 'select', def: 'shop',
      options: [['shop', 'The Shop'], ['cannon', 'The Star Cannon']] },
    { group: 'Rounds and the Forge', key: 'shop_offers', label: 'Shop offers per player', type: 'int', def: 4, min: 1, max: 10 },
    { group: 'Rounds and the Forge', key: 'modifier_min', label: 'A round modifier every … rounds, at least', type: 'int', def: 2, min: 1, max: 20 },
    { group: 'Rounds and the Forge', key: 'modifier_max', label: '… and at most', type: 'int', def: 3, min: 1, max: 20 },
  ];
  const BALANCE = Object.fromEntries(BALANCE_FIELDS.map(f => [f.key, f.def]));

  // ---------- Shop ----------
  const SHOP = [
    { id: 'draw', name: 'Draw', text: 'Draw a card.', price: 10, weight: 3, enabled: true },
    { id: 'hidden', name: 'Hidden', text: 'Pays the cost of filling your Hidden slot.', price: 8, weight: 2, enabled: true },
    { id: 'vision', name: 'Vision', text: 'See the next Forge offer, even without a unit in the Forge.', price: 6, weight: 2, enabled: true },
    { id: 'shard_enhancer', name: 'Shard Enhancer', text: 'A Rage or Wisdom shard gives an extra +20%.', price: 12, weight: 2, enabled: true },
    { id: 'shard_longevity', name: 'Shard Longevity', text: "Removes a shard's duration.", price: 12, weight: 1, enabled: true },
    { id: 'combo_extender', name: 'Combo Extender', text: 'Draw a card after each card you play this turn. Those cards are discarded at the end of the turn.', price: 20, weight: 1, enabled: true },
    { id: 'battle_cell', name: 'Battle Cell', text: '+25% Battle Bar.', price: 10, weight: 2, enabled: true },
    { id: 'shield_cell', name: 'Shield Cell', text: '+25% Shield Bar.', price: 10, weight: 2, enabled: true },
    { id: 'hull_patch', name: 'Hull Patch', text: 'Your Pilot heals 4 HP.', price: 14, weight: 1, enabled: true },
    { id: 'shard_cache', name: 'Shard Cache', text: 'Draw a shard from the shared deck.', price: 8, weight: 2, enabled: true },
    { id: 'reboot', name: 'Reboot', text: 'Ready all your units.', price: 15, weight: 1, enabled: true },
    { id: 'deck_card', name: 'Deck card', text: 'A card from your own deck shows up for sale, at its cost.', price: 0, weight: 3, enabled: true, deckCard: true },
  ];

  // ---------- Keywords ----------
  const KEYWORDS = [
    { id: 'cloaked', name: 'Cloaked', colour: 'violet', short: 'Hide for free.', reminder: 'Can go in the Hidden slot for free.' },
    { id: 'trap', name: 'Trap', colour: 'red', short: 'Hide for free. Spring it when attacked.', reminder: 'Can go in the Hidden slot for free. Can be revealed early in response to an attack.' },
    { id: 'reflex', name: 'Reflex', colour: 'cyan', short: 'Play any time.', reminder: "Can be played right away, even on another player's turn." },
    { id: 'attach', name: 'Attach', colour: 'gold', short: 'Attach to a unit.', reminder: 'Attaches to a unit and leaves when that unit is defeated.' },
    { id: 'spend', name: 'Spend', colour: 'gold', short: 'Exhaust to use.', reminder: 'Exhaust this card to use the effect after it. "[Spend] 10:" also costs 10 Stardust.' },
    { id: 'rogue', name: 'Rogue', colour: 'violet', short: 'Usable while in the middle.', reminder: 'While this unit is in the middle (the Forge), you may use the effect.' },
    { id: 'parry', name: 'Parry', colour: 'cyan', short: 'Answer an attack from hiding.', reminder: 'Can answer an attack from your Hidden slot as soon as you end the turn you hid it. Blocks damage as the card says.' },
    { id: 'guard', name: 'Guard', colour: 'green', short: 'Protects your Pilot.', reminder: 'Rivals must defeat this unit before they can attack your Pilot. It can be attacked even at your base.' },
    { id: 'warp', name: 'Warp', colour: 'cyan', short: 'Arrives ready.', reminder: 'This unit arrives ready, so it can attack or move the turn it is played.' },
    { id: 'fading', name: 'Fading', colour: 'grey', short: 'Leaves after N of your turns.', reminder: '"[Fading 3]": this card leaves the table at the end of your 3rd turn with it (counting the turn it arrives).' },
    { id: 'last_light', name: 'Last Light', colour: 'red', short: 'When defeated.', reminder: 'Does the effect after it when this unit is defeated.' },
  ];

  // ---------- Round modifiers ----------
  // Multipliers are 1 when unused; spell_cost is added to spell costs.
  const MODIFIERS = [
    { id: 'double_damage', name: 'Supercharged', text: 'All damage is doubled this round.', weight: 2, damage: 2, shield: 1, stardust: 1, spell_cost: 0, combo: 0 },
    { id: 'double_shield', name: 'Aurora', text: 'Shield gains are doubled this round.', weight: 2, damage: 1, shield: 2, stardust: 1, spell_cost: 0, combo: 0 },
    { id: 'double_income', name: 'Gold rush', text: 'Stardust income is doubled this round.', weight: 2, damage: 1, shield: 1, stardust: 2, spell_cost: 0, combo: 0 },
    { id: 'cheap_spells', name: 'Low gravity', text: 'Spells cost 3 less this round.', weight: 2, damage: 1, shield: 1, stardust: 1, spell_cost: -3, combo: 0 },
    { id: 'combo_surge', name: 'Convergence', text: 'Combo grows by ×1.2 per card instead of ×1.1 this round.', weight: 1, damage: 1, shield: 1, stardust: 1, spell_cost: 0, combo: 1.2 },
  ];

  // ---------- Shared deck ----------
  // ref: 'starter:<key>' for a starter card, or a card id.
  const SHARED_DECK = [
    { ref: 'starter:rage', copies: 6 },
    { ref: 'starter:stance', copies: 6 },
    { ref: 'starter:wisdom', copies: 4 },
    { ref: 'starter:swift', copies: 4 },
    { ref: 'starter:fortune', copies: 3 },
    { ref: 'starter:focus', copies: 3 },
    { ref: 'starter:troop', copies: 6 },
  ];

  const DEFAULTS = { balance: BALANCE, shop: SHOP, keywords: KEYWORDS, modifiers: MODIFIERS, shared_deck: SHARED_DECK };

  // Saved settings on top of the defaults. Balance merges field by field
  // (so new fields get their default); lists replace the default list.
  function resolve(saved) {
    saved = saved || {};
    return {
      balance: { ...BALANCE, ...(saved.balance || {}) },
      // Built-in Shop items added in later updates join a saved list too.
      shop: Array.isArray(saved.shop) ? [...saved.shop, ...SHOP.filter(i => !saved.shop.some(x => x.id === i.id))] : SHOP,
      // Built-in keywords added in later updates join a saved list.
      // (A saved keyword without a short reminder borrows the built-in one.)
      keywords: Array.isArray(saved.keywords) ? [...saved.keywords.map(k => (k.short != null ? k : { ...k, short: (KEYWORDS.find(x => x.id === k.id) || {}).short || '' })), ...KEYWORDS.filter(k => !saved.keywords.some(x => x.id === k.id))] : KEYWORDS,
      modifiers: Array.isArray(saved.modifiers) ? saved.modifiers : MODIFIERS,
      shared_deck: Array.isArray(saved.shared_deck) ? saved.shared_deck : SHARED_DECK,
    };
  }

  return { COLOURS, COLOURLESS, colour, TYPES, TYPE_ORDER, RARITIES, TAG_COLOURS, BALANCE_FIELDS, DEFAULTS, resolve };
})();
