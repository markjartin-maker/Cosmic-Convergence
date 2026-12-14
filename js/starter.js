// The starter card set. Admins load it with Cards → Load starter cards.
// Loading twice never makes copies (each card has a starter key).
// In card text, [Name] becomes a keyword tag and *(text)* is italic.
window.Starter = (() => {
  const P = (key, name, colours, text, subtitle) => ({ starter_key: key, card_type: 'pilot', name, colours, text, subtitle, full_art: true, rarity: 'rare' });
  const A = (key, name, colour, cost, strength, text = '') => ({ starter_key: key, card_type: 'astral', name, colours: colour ? [colour] : [], cost, strength, text });
  const S = (key, name, colour, cost, text) => ({ starter_key: key, card_type: 'spell', name, colours: colour ? [colour] : [], cost, text });
  const R = (key, name, colour, cost, kind, text) => ({ starter_key: key, card_type: 'artifact', name, colours: colour ? [colour] : [], cost, artifact_kind: kind, text });
  const N = (key, name, colours, text) => ({ starter_key: key, card_type: 'nova', name, colours, cost: 5, text, rarity: 'rare' });
  // Signature Novas: stronger Novas only their Pilot can use.
  const SIG = (key, pilot, name, colours, text, subtitle) => ({ starter_key: key, card_type: 'nova', name, colours, cost: 5, text, subtitle, rarity: 'ultimate', signature_of: 'starter:' + pilot });
  const SH = (key, name, text) => ({ starter_key: key, card_type: 'shard', name, colours: [], text });
  const T = (key, name, strength, text = '') => ({ starter_key: key, card_type: 'token', name, colours: [], strength, text });
  const UP = (key, name, colour, cost, text) => ({ starter_key: key, card_type: 'upgrade', name, colours: colour ? [colour] : [], cost, text });
  const DN = (key, name, colour, cost, text) => ({ starter_key: key, card_type: 'downgrade', name, colours: colour ? [colour] : [], cost, text });

  const CARDS = [
    // Pilots
    P('vega', 'Vega, the Drifter', ['nebula', 'space'], 'Your first Astral each turn costs 3 less.', 'Rider of the outer dark'),
    P('nebula_oracle', 'Nebula Oracle', ['nebula', 'ion'], 'Once per turn, look at the top card of the shared deck.', 'Reader of the drift'),
    P('ion_warden', 'Ion Warden', ['ion', 'star'], 'When your shield blocks, gain 10 Stardust.', 'Keeper of the grid'),
    P('solar_saint', 'Solar Saint', ['solar', 'star'], 'At the start of your turn, if you have 3 or more units, gain +5% Shield Bar.', 'Light of the long dawn'),
    P('halcyon_ace', 'Halcyon Ace', ['crimson', 'solar'], 'Your first attack each turn costs 10% less Battle Bar.', 'First to the flare'),
    P('crimson_ace', 'Crimson Ace', ['crimson', 'space'], 'Your units in the Forge get +2 Strength.', 'Hunter at the convergence'),

    // Nebula: hides and draws
    A('nebula_scout', 'Nebula Scout', 'nebula', 15, 6, "[Cloaked] When I'm revealed, draw a card."),
    A('mistwalker', 'Mistwalker', 'nebula', 21, 8, "[Cloaked] When I'm revealed, an enemy unit gets -3 Strength this turn."),
    A('dream_weaver', 'Dream Weaver', 'nebula', 12, 3, "When played, look at a rival's Hidden card."),
    S('stellar_map', 'Stellar Map', 'nebula', 9, 'Look at the next round modifier.'),
    R('veil_lantern', 'Veil Lantern', 'nebula', 18, 'gear', 'Filling your Hidden slot costs nothing.'),

    // Star: shields
    A('starlit_guard', 'Starlit Guard', 'star', 18, 9),
    A('halo_sentry', 'Halo Sentry', 'star', 14, 5, 'When played, +10% Shield Bar.'),
    A('beacon_keeper', 'Beacon Keeper', 'star', 24, 8, 'Your other units get +2 maximum Strength.'),
    S('guiding_light', 'Guiding Light', 'star', 12, '+15% Shield Bar.'),
    R('aegis_trainer', 'Aegis Trainer', 'star', 15, 'trainer', '[Attach] The attached unit takes 3 less damage from each attack.'),

    // Ion: speed and bars
    A('ion_drone', 'Ion Drone', 'ion', 9, 3, '[Reflex]'),
    A('arc_runner', 'Arc Runner', 'ion', 17, 6, "Moving me doesn't exhaust me."),
    A('static_lancer', 'Static Lancer', 'ion', 23, 9),
    S('overcharge', 'Overcharge', 'ion', 11, '+20% Battle Bar.'),
    R('capacitor', 'Capacitor', 'ion', 21, 'gear', 'At the start of your turn, +5% Battle Bar.'),

    // Solar: Stardust
    A('solar_ray', 'Solar Ray', 'solar', 14, 5, 'When I defeat a unit, gain 5 more Stardust.'),
    A('sunforge_smith', 'Sunforge Smith', 'solar', 20, 6, 'Shop items cost you 5 less.'),
    S('cash_out', 'Cash Out', 'solar', 8, 'Gain 15 Stardust. *(The combo multiplies this.)*'),
    S('solar_flare', 'Solar Flare', 'solar', 15, 'Deal 6 damage to a unit.'),
    R('prospector_rig', 'Prospector Rig', 'solar', 23, 'gear', 'At the end of each round, gain 5 Stardust.'),

    // Crimson: attacks
    A('crimson_bolt', 'Crimson Bolt', 'crimson', 12, 5, "Can attack the turn it's played."),
    A('blaze_raider', 'Blaze Raider', 'crimson', 18, 8, 'When I attack a Pilot, deal 3 more.'),
    A('inferno_titan', 'Inferno Titan', 'crimson', 36, 14),
    S('rage_spike', 'Rage Spike', 'crimson', 9, 'A unit gets +5 Strength this turn.'),
    R('war_trainer', 'War Trainer', 'crimson', 15, 'trainer', '[Attach] The attached unit gets +3 Strength.'),

    // Space: disruption
    S('void_snare', 'Void Snare', 'space', 5, "[Trap] When you're attacked, the first enemy unit gets -5 Strength."),
    S('event_horizon', 'Event Horizon', 'space', 18, '[Trap] Cancel an attack on you.'),
    S('black_hole', 'Black Hole', 'space', 27, 'Defeat a unit with 6 or less Strength.'),
    A('dark_matter_wisp', 'Dark Matter Wisp', 'space', 11, 3, "[Cloaked] When I'm revealed, a rival discards a random card."),
    R('gravity_well', 'Gravity Well', 'space', 21, 'gear', 'Enemy units in the Forge get -2 Strength.'),

    // Colourless deck cards
    A('scrap_drone', 'Scrap Drone', null, 8, 3),
    A('cargo_hauler', 'Cargo Hauler', null, 15, 5, 'When played, draw a card.'),
    S('signal_flare', 'Signal Flare', null, 5, 'Draw a card.'),
    S('salvage', 'Salvage', null, 6, 'Sell up to 2 cards from your hand at their full cost.'),

    // Upgrades and Downgrades
    UP('orbital_shipyard', 'Orbital Shipyard', 'solar', 21, 'At the start of your turn, gain 5 Stardust.'),
    UP('aegis_array', 'Aegis Array', 'star', 18, 'At the start of your turn, +5% Shield Bar.'),
    UP('war_drums', 'War Drums', 'crimson', 15, 'At the start of your turn, +5% Battle Bar. [Fading 3]'),
    DN('solar_leech', 'Solar Leech', 'crimson', 18, 'At the start of your turn, lose 5 Stardust.'),
    DN('static_field', 'Static Field', 'ion', 12, 'When played, that player discards a random card. [Fading 2]'),
    DN('null_beacon', 'Null Beacon', 'space', 15, 'At the start of your turn, -5% Shield Bar.'),

    // New keywords
    A('relay_engineer', 'Relay Engineer', 'nebula', 9, 3, '[Spend]: Draw a card.'),
    R('star_charts', 'Star Charts', null, 9, 'trainer', '[Spend] 10: Draw a card.'),
    A('void_raider', 'Void Raider', 'space', 12, 5, '[Rogue]: When I enter the middle, draw a card.'),
    A('forge_scavenger', 'Forge Scavenger', 'solar', 9, 3, "[Rogue]: At the start of your turn, if I'm in the middle, gain 10 Stardust."),
    S('deflector_pulse', 'Deflector Pulse', 'star', 6, "[Parry] Block 50% of the attack's damage."),
    S('mirror_ward', 'Mirror Ward', 'ion', 8, "[Parry] Block one attacking unit's damage."),
    A('bastion_sentinel', 'Bastion Sentinel', 'star', 14, 8, '[Guard]'),
    A('blink_raider', 'Blink Raider', 'crimson', 9, 5, '[Warp]'),
    A('dying_star', 'Dying Star', 'solar', 11, 5, '[Last Light]: Draw 2 cards.'),

    // Signature Novas
    SIG('sig_vega', 'vega', "Drifter's Wake", ['nebula', 'space'], 'Make 3 Drone tokens. Add 2 to your combo.', "Vega's signature"),
    SIG('sig_oracle', 'nebula_oracle', 'The All-Seeing Drift', ['nebula', 'ion'], 'Draw 3 cards. +30% Shield Bar.', "Nebula Oracle's signature"),
    SIG('sig_warden', 'ion_warden', 'Grid Lockdown', ['ion', 'star'], "Every rival can't attack on their next turn. +40% Shield Bar.", "Ion Warden's signature"),
    SIG('sig_saint', 'solar_saint', 'Dawn Everlasting', ['solar', 'star'], 'Your Pilot heals 12 HP. Each of your units gets +3 Strength.', "Solar Saint's signature"),
    SIG('sig_halcyon', 'halcyon_ace', 'Flare Barrage', ['crimson', 'solar'], 'Deal 8 damage to every enemy unit and 9 damage to a rival Pilot, multiplied by the combo.', "Halcyon Ace's signature"),
    SIG('sig_crimson', 'crimson_ace', 'Convergence Strike', ['crimson', 'space'], '+50% Battle Bar this turn. Each of your units gets +5 Strength this turn.', "Crimson Ace's signature"),
    SIG('sig_rook', 'rook', 'The Big Score', ['ion', 'solar'], 'Gain 40 Stardust, multiplied by the combo. Draw 2 cards.', "Rook's signature"),

    // Novas
    N('supernova', 'Supernova', ['crimson', 'solar'], 'Deal 12 damage to a Pilot.'),
    N('wormhole', 'Wormhole', ['nebula', 'space'], "Return every unit in the Forge to its owner's hand."),
    N('starfall', 'Starfall', ['star'], 'Your Pilot heals 6 HP.'),
    N('ion_storm', 'Ion Storm', ['ion'], 'Every enemy unit gets -3 Strength this turn.'),
    N('big_bang', 'Big Bang', [], 'Add 4 to your combo.'),
    N('gravity_lock', 'Gravity Lock', ['space'], "A rival can't attack on their next turn."),

    // Added later
    P('rook', 'Rook, Star Smuggler', ['ion', 'solar'], 'When you sell a card, gain 5 more Stardust.', 'Smuggler of the stardust lanes'),
    A('comet_courier', 'Comet Courier', 'ion', 11, 5, '[Reflex] When played, +10% Battle Bar.'),
    S('twin_moons', 'Twin Moons', 'nebula', 14, 'Draw 2 cards.'),
    A('ember_caller', 'Ember Caller', 'crimson', 15, 5, 'When played, make an Ember token.'),
    R('shield_generator', 'Shield Generator', 'star', 18, 'gear', 'At the start of your turn, +5% Shield Bar.'),
    A('bulwark_colossus', 'Bulwark Colossus', 'star', 27, 12),
    S('quiet_void', 'Quiet Void', 'space', 8, 'An enemy unit gets -3 Strength this turn.'),
    S('stardust_siphon', 'Stardust Siphon', 'solar', 6, 'Gain 8 Stardust. *(The combo multiplies this.)*'),
    R('drone_bay', 'Drone Bay', null, 18, 'gear', 'At the start of your turn, make a Drone token.'),
    N('solar_wind', 'Solar Wind', ['solar', 'ion'], '+30% Battle Bar and +30% Shield Bar.'),
    SH('fortune', 'Fortune', 'Gain 10 Stardust. *(The combo multiplies this.)*'),
    SH('focus', 'Focus', 'Draw a card.'),

    // Shared deck
    SH('rage', 'Rage', '+20% Battle Bar this turn.'),
    SH('stance', 'Stance', '+20% Shield Bar this turn.'),
    SH('wisdom', 'Wisdom', 'Give an unused shard 1 more turn of duration.'),
    SH('swift', 'Swift', 'Give a shard [Reflex] this turn.'),
    { ...A('troop', 'Troop', null, 0, 8, 'Comes from the shared deck. Free to play.') },

    // Tokens
    T('drone', 'Drone', 2),
    T('ember', 'Ember', 3),
  ];

  // Automation: what the table does for these cards (the "A" badge).
  const bar = (b, amount, duration = 'permanent', combo = false, when = 'play') => ({ when, do: 'bar', bar: b, amount, duration, combo });
  const AUTO = {
    rage: [bar('battle', 20, 'turn', true)],
    stance: [bar('shield', 20, 'turn', true)],
    wisdom: [{ when: 'play', do: 'shard_duration', amount: 1 }],
    swift: [{ when: 'play', do: 'shard_reflex' }],
    fortune: [{ when: 'play', do: 'stardust', amount: 10, combo: true }],
    focus: [{ when: 'play', do: 'draw', amount: 1, from: 'deck' }],
    nebula_scout: [{ when: 'reveal', do: 'draw', amount: 1, from: 'deck' }],
    mistwalker: [{ when: 'reveal', do: 'strength', amount: -3, target: 'chosen_enemy_unit', duration: 'turn' }],
    twin_moons: [{ when: 'play', do: 'draw', amount: 2, from: 'deck' }],
    halo_sentry: [bar('shield', 10)],
    guiding_light: [bar('shield', 15)],
    shield_generator: [bar('shield', 5, 'permanent', false, 'turn_start')],
    comet_courier: [bar('battle', 10)],
    overcharge: [bar('battle', 20)],
    capacitor: [bar('battle', 5, 'permanent', false, 'turn_start')],
    cash_out: [{ when: 'play', do: 'stardust', amount: 15, combo: true }],
    stardust_siphon: [{ when: 'play', do: 'stardust', amount: 8, combo: true }],
    prospector_rig: [{ when: 'round_end', do: 'stardust', amount: 5, combo: false }],
    solar_flare: [{ when: 'play', do: 'damage', amount: 6, target: 'chosen_unit', combo: true }],
    rage_spike: [{ when: 'play', do: 'strength', amount: 5, target: 'chosen_unit', duration: 'turn' }],
    ember_caller: [{ when: 'play', do: 'token', amount: 1, token: 'starter:ember' }],
    drone_bay: [{ when: 'turn_start', do: 'token', amount: 1, token: 'starter:drone' }],
    quiet_void: [{ when: 'play', do: 'strength', amount: -3, target: 'chosen_enemy_unit', duration: 'turn' }],
    black_hole: [{ when: 'play', do: 'defeat', amount: 6, target: 'chosen_unit' }],
    dark_matter_wisp: [{ when: 'reveal', do: 'discard', amount: 1, target: 'chosen_rival' }],
    cargo_hauler: [{ when: 'play', do: 'draw', amount: 1, from: 'deck' }],
    signal_flare: [{ when: 'play', do: 'draw', amount: 1, from: 'deck' }],
    supernova: [{ when: 'play', do: 'damage', amount: 12, target: 'chosen_enemy_pilot', combo: true }],
    starfall: [{ when: 'play', do: 'heal', amount: 6 }],
    ion_storm: [{ when: 'play', do: 'strength', amount: -3, target: 'all_enemy_units', duration: 'turn' }],
    big_bang: [{ when: 'play', do: 'combo', amount: 4 }],
    solar_wind: [bar('battle', 30), bar('shield', 30)],
    void_snare: [{ when: 'reveal', do: 'strength', amount: -5, target: 'attacking_unit', duration: 'turn' }],
    event_horizon: [{ when: 'reveal', do: 'cancel_attack' }],
    orbital_shipyard: [{ when: 'turn_start', do: 'stardust', amount: 5, combo: false }],
    aegis_array: [bar('shield', 5, 'permanent', false, 'turn_start')],
    war_drums: [bar('battle', 5, 'permanent', false, 'turn_start')],
    solar_leech: [{ when: 'turn_start', do: 'stardust', amount: -5, combo: false }],
    static_field: [{ when: 'play', do: 'discard', amount: 1, target: 'base_player' }],
    null_beacon: [bar('shield', -5, 'permanent', false, 'turn_start')],
    relay_engineer: [{ when: 'spend', do: 'draw', amount: 1, from: 'deck' }],
    star_charts: [{ when: 'spend', do: 'draw', amount: 1, from: 'deck' }],
    void_raider: [{ when: 'enter_forge', do: 'draw', amount: 1, from: 'deck' }],
    forge_scavenger: [{ when: 'forge_turn', do: 'stardust', amount: 10, combo: false }],
    deflector_pulse: [{ when: 'reveal', do: 'parry', amount: 50 }],
    mirror_ward: [{ when: 'reveal', do: 'parry_unit', target: 'chosen_attacker' }],
    dying_star: [{ when: 'defeated', do: 'draw', amount: 2, from: 'deck' }],
    sig_vega: [{ when: 'play', do: 'token', amount: 3, token: 'starter:drone' }, { when: 'play', do: 'combo', amount: 2 }],
    sig_oracle: [{ when: 'play', do: 'draw', amount: 3, from: 'deck' }, bar('shield', 30)],
    sig_warden: [{ when: 'play', do: 'status', target: 'each_rival', effect: 'no_attack', label: "Can't attack", turns: 1 }, bar('shield', 40)],
    sig_saint: [{ when: 'play', do: 'heal', amount: 12 }, { when: 'play', do: 'strength', amount: 3, target: 'all_friendly_units', duration: 'permanent' }],
    sig_halcyon: [{ when: 'play', do: 'damage', amount: 8, target: 'all_enemy_units', combo: true }, { when: 'play', do: 'damage', amount: 9, target: 'chosen_enemy_pilot', combo: true }],
    sig_crimson: [bar('battle', 50, 'turn'), { when: 'play', do: 'strength', amount: 5, target: 'all_friendly_units', duration: 'turn' }],
    sig_rook: [{ when: 'play', do: 'stardust', amount: 40, combo: true }, { when: 'play', do: 'draw', amount: 2, from: 'deck' }],
    gravity_lock: [{ when: 'play', do: 'status', target: 'chosen_rival', effect: 'no_attack', label: "Can't attack", turns: 1 }],
  };
  for (const c of CARDS) c.auto = AUTO[c.starter_key] || [];

  // Older printings of starter cards. "Load starter cards" updates a card in
  // the library to the current printing only where a field still matches an
  // older one, so changes your group made by hand are kept.
  // v2 (December 2026): unit Strength and Strength/damage effects ×1.5.
  const PREVIOUS = [{
    crimson_ace: {"text": "Your units in the Forge get +1 Strength."},
    nebula_scout: {"strength": 4},
    mistwalker: {"strength": 5, "text": "[Cloaked] When I'm revealed, an enemy unit gets -2 Strength this turn.", "auto": [{"when": "reveal", "do": "strength", "amount": -2, "target": "chosen_enemy_unit", "duration": "turn"}]},
    dream_weaver: {"strength": 2},
    starlit_guard: {"strength": 6},
    halo_sentry: {"strength": 3},
    beacon_keeper: {"strength": 5, "text": "Your other units get +1 maximum Strength."},
    aegis_trainer: {"text": "[Attach] The attached unit takes 2 less damage from each attack."},
    ion_drone: {"strength": 2},
    arc_runner: {"strength": 4},
    static_lancer: {"strength": 6},
    solar_ray: {"strength": 3},
    sunforge_smith: {"strength": 4},
    solar_flare: {"text": "Deal 4 damage to a unit.", "auto": [{"when": "play", "do": "damage", "amount": 4, "target": "chosen_unit", "combo": true}]},
    crimson_bolt: {"strength": 3},
    blaze_raider: {"strength": 5, "text": "When I attack a Pilot, deal 2 more."},
    inferno_titan: {"strength": 9},
    rage_spike: {"text": "A unit gets +3 Strength this turn.", "auto": [{"when": "play", "do": "strength", "amount": 3, "target": "chosen_unit", "duration": "turn"}]},
    war_trainer: {"text": "[Attach] The attached unit gets +2 Strength."},
    void_snare: {"text": "[Trap] When you're attacked, the first enemy unit gets -3 Strength.", "auto": [{"when": "reveal", "do": "strength", "amount": -3, "target": "attacking_unit", "duration": "turn"}]},
    black_hole: {"text": "Defeat a unit with 4 or less Strength.", "auto": [{"when": "play", "do": "defeat", "amount": 4, "target": "chosen_unit"}]},
    dark_matter_wisp: {"strength": 2},
    gravity_well: {"text": "Enemy units in the Forge get -1 Strength."},
    scrap_drone: {"strength": 2},
    cargo_hauler: {"strength": 3},
    relay_engineer: {"strength": 2},
    void_raider: {"strength": 3},
    forge_scavenger: {"strength": 2},
    bastion_sentinel: {"strength": 5},
    blink_raider: {"strength": 3},
    dying_star: {"strength": 3},
    sig_saint: {"text": "Your Pilot heals 12 HP. Each of your units gets +2 Strength.", "auto": [{"when": "play", "do": "heal", "amount": 12}, {"when": "play", "do": "strength", "amount": 2, "target": "all_friendly_units", "duration": "permanent"}]},
    sig_halcyon: {"text": "Deal 5 damage to every enemy unit and 6 damage to a rival Pilot, multiplied by the combo.", "auto": [{"when": "play", "do": "damage", "amount": 5, "target": "all_enemy_units", "combo": true}, {"when": "play", "do": "damage", "amount": 6, "target": "chosen_enemy_pilot", "combo": true}]},
    sig_crimson: {"text": "+50% Battle Bar this turn. Each of your units gets +3 Strength this turn.", "auto": [{"when": "play", "do": "bar", "bar": "battle", "amount": 50, "duration": "turn", "combo": false}, {"when": "play", "do": "strength", "amount": 3, "target": "all_friendly_units", "duration": "turn"}]},
    supernova: {"text": "Deal 8 damage to a Pilot.", "auto": [{"when": "play", "do": "damage", "amount": 8, "target": "chosen_enemy_pilot", "combo": true}]},
    ion_storm: {"text": "Every enemy unit gets -2 Strength this turn.", "auto": [{"when": "play", "do": "strength", "amount": -2, "target": "all_enemy_units", "duration": "turn"}]},
    comet_courier: {"strength": 3},
    ember_caller: {"strength": 3},
    bulwark_colossus: {"strength": 8},
    quiet_void: {"text": "An enemy unit gets -2 Strength this turn.", "auto": [{"when": "play", "do": "strength", "amount": -2, "target": "chosen_enemy_unit", "duration": "turn"}]},
    troop: {"strength": 5},
    drone: {"strength": 1},
    ember: {"strength": 2}
  }];

  // Key-order-proof comparison (the database reorders JSON keys).
  const canon = x => JSON.stringify(x, (k, val) => val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.keys(val).sort().map(key => [key, val[key]])) : val);
  const clean = list => (window.Auto && Auto.cleanList ? Auto.cleanList(list || []) : list || []);
  // The changes that bring a library copy of a starter card up to date:
  // { strength: 6, text: '…', auto: […] }, or null if nothing to change.
  function updatesFor(card) {
    const now = CARDS.find(c => c.starter_key === card.starter_key);
    if (!now) return null;
    const patch = {};
    for (const old of PREVIOUS) {
      const was = old[card.starter_key];
      if (!was) continue;
      for (const f of Object.keys(was)) {
        if (f in patch) continue;
        const same = f === 'auto' ? canon(clean(card.auto)) === canon(clean(was.auto)) : canon(card[f] ?? null) === canon(was[f] ?? null);
        if (same && canon(was[f]) !== canon(now[f])) patch[f] = f === 'auto' ? clean(now.auto) : now[f];
      }
    }
    return Object.keys(patch).length ? patch : null;
  }

  return { CARDS, AUTO, PREVIOUS, updatesFor };
})();
