# Cosmic Convergence: Worlds Collide

A friends-only card game for 2 to 4 players: Pilots, Astrals and Novas
fighting over the Forge. Plain HTML/CSS/JavaScript, no build step, hosted
on GitHub Pages, with the **same Supabase project as Uma TCG**.

Uma TCG keeps working exactly as before. This game only adds new tables
whose names start with `g2_`.

## What's in this version (Phases 1 to 5: everything in the plan)

- **Cards**: the shared card library, with filters by type and colour and a
  search. Click a card to see it big, with its keywords explained.
- **Card maker** (admins): every card type (Pilot, Astral, Spell, Nova,
  Artifact, Shard, Token), a live preview in the real frame, art upload with
  cropping (or paste an image with Ctrl+V / ⌘V), alternate art, rarity,
  full art, and keyword tags.
- **Editors** (admins): Balance (every rule number), Shop, Keywords, Round
  modifiers, Shared deck and Card back.
- **Starter cards**: 87 cards to start with: 7 Pilots, the colour and
  colourless cards, 3 Upgrades, 3 Downgrades, a card for each new keyword,
  7 Novas, a signature Nova for each of the 7 Pilots, 6 shards and Troop for
  the shared deck, and 2 tokens. 58 of them are automated.
- **Automation**: cards can carry effects the table will do for you (the
  **A** badge). Build them from menus in the card maker; no code.
- **Decks**: pick a Pilot, build a 40-card deck in its colours (plus
  colourless cards), choose 4 Novas, and see the cost curve and anything
  that still needs fixing. Friends can see each other's decks and copy them.
- **Play**: open a room for 2 to 4 players, friends join with their decks,
  and you play full matches on a live table: turns, Stardust, Battle and
  Shield Bars, attacks, shield blocks with Nova cards, combos, statuses, a
  discard pile per player, the Math panel and sandbox tools. Automated cards
  run themselves. Hands and decks stay secret: nobody's browser ever gets
  another player's hidden cards.
- **The Forge, the Hidden slot and round modifiers**: the Forge takes turns
  being the Shop and the Star Cannon, each player has a Hidden slot (with
  Traps that spring when you're attacked), and random round modifiers shake
  things up every few rounds.
- **Offline demo**: with no keys, the site runs as a demo with the starter
  cards loaded. Nothing is saved.

- **Home** is a little solar system: each page is a planet. Click one to
  fly in. The top menu is still on every page, and the logo brings you
  back.
- **Animations and sound** (Phase 5): see "Animations and sound" below.
- **Requests** (the green planet, and in the top menu): one shared text box
  where everyone lists cards they'd like automated, one per line:
  `[Card name]: what it should do`. **Add this card** writes the name for
  you, the page warns about names that aren't in the library, and **Copy
  all** copies the list to send to Claude. If two people save at once, the
  second one chooses: keep both, replace with theirs, or use the other's.
  Needs `supabase/g2-04-requests.sql` (or `g2-schema.sql`) run once.

Champion cards are on hold for now.

---

## Set it up (about 10 minutes)

### 1. Make the new GitHub repo

1. On GitHub: **+ → New repository**. Name it `cosmic-convergence`, leave
   it **Public**, and click **Create repository**.
2. Click **uploading an existing file**. Open the unzipped
   `cosmic-convergence` folder and drag in **everything inside it**
   (`index.html`, `README.md`, and the `css`, `js` and `supabase` folders).
   Click **Commit changes**.
3. **Add your keys**: upload your `keys.js` from Uma TCG into this repo's
   `js` folder (on GitHub, open the `js` folder → **Add file → Upload
   files**). It's the same file with the same Supabase URL and publishable
   key. This zip never includes it, so updates never overwrite it.
4. **Settings → Pages**: Source **Deploy from a branch**, Branch **main**,
   folder **/ (root)**, **Save**. After a minute or two the page shows your
   link, like `https://yourname.github.io/cosmic-convergence/`.

### 2. Supabase (same project as Uma TCG)

1. **SQL Editor → New query**: paste all of `supabase/g2-schema.sql` and
   press **Run**. It adds everything this game needs (tables starting with
   `g2_` and functions starting with `g2_`), with the same friends-only rules
   as Uma TCG, and turns on live updates for matches. Safe to run more than
   once. The numbered files (`g2-02-…`, `g2-03-…`) are only for databases
   set up before those updates; a fresh setup needs only `g2-schema.sql`.
2. **Authentication → URL Configuration → Redirect URLs**: **add** your new
   link (keep Uma TCG's link and the Site URL as they are).

### 3. First run

1. Open the new link and sign in with your usual Uma TCG account. If you're
   already signed in to Uma TCG in the same browser, you may already be
   signed in here too (both sites share your Supabase login).
2. Go to **Cards → Load starter cards**.
3. Your friends sign in with their Uma TCG accounts. Everyone on the
   friends list can see the cards; only admins see the Card maker and
   Editors.

### If something goes wrong

- **"One setup step left"** banner: run `supabase/g2-schema.sql` (step 2.1),
  then reload.
- **"Only admins can do that"** when saving a card or a setting: your email
  isn't in `admin_emails`. Add it the same way as for Uma TCG.
- **The site says "Offline demo"**: `js/keys.js` is missing from this repo.
  Upload it (step 1.3), wait a minute, then hard-refresh (Ctrl+Shift+R).
- **"Not on the list yet"**: that email isn't in `allowed_emails`.

---

## Making cards

- **Type** decides the fields. A Pilot has 2 colours, a subtitle and a
  passive, and always uses the full-art frame. A Nova can have up to 2
  colours, and **Signature of** links it to one Pilot: only that Pilot's
  decks can use it, and it gets the gold signature frame and the big
  cinematic. A Shard has no colour or cost. A Token has optional Strength.
- **Card types**: Pilot, Astral (units), Spell, Nova (with the shard
  border), **Upgrade** (goes on your own base and stays), **Downgrade**
  (goes on a rival's base and stays), Artifact (Gear or Trainer), Shard and
  Token. Upgrades and Downgrades stay unless the card says otherwise (or has
  Fading), and a base can hold several.
- **Card text**: write `[Trap]` for a keyword tag, and `*(like this)*` for
  italic reminder text. The keyword buttons above the text box insert them;
  with **With reminder** ticked they also write the keyword's short reminder,
  like `[Reflex] *(Play any time.)*`. The **Keyword helper** under the text
  box explains every keyword in your text and has **Add (…)** buttons (or
  **Add all reminders**) for any that don't have their reminder yet. Short
  reminders are editable in Editors → Keywords.
  Unknown keywords show as grey tags. Some keywords take a number:
  `[Fading 3]`, or `[Spend] 10:` for a Spend that also costs 10 Stardust.
- **Keywords the table understands**:
  - **Cloaked**, **Trap**: hide for free. A Trap can answer an attack right
    away.
  - **Parry**: can answer an attack from your Hidden slot as soon as you end
    the turn you hid it. With automation it blocks a percent of the damage
    or one attacker's damage.
  - **Reflex**: can be played on other players' turns.
  - **Spend**: click the card → Spend. It exhausts the card (and pays any
    Stardust price), then the effect happens.
  - **Rogue**: when the unit enters the middle (and, for start-of-turn Rogue
    effects, each turn it starts there), a banner asks if you want to use it.
  - **Guard**: rivals have to defeat it before attacking your Pilot.
  - **Warp**: the unit arrives ready.
  - **Fading N**: the card leaves at the end of its owner's Nth turn with it.
  - **Last Light**: the effect runs when the unit is defeated, on its
    owner's screen.
  - **Attach**: a reminder for now (attach by hand).
  Cards whose text is only Guard, Warp, Fading or the hiding keywords get
  the **A** badge too, since the table handles them.
- **Art**: upload, paste (Ctrl+V / ⌘V anywhere on the page) or drop an
  image, then drag and zoom it in the cropper. Max 2 MB after cropping.
  Cards without art use the placeholder look.
- **Card code** is reserved for card automation in a later phase. Nothing
  reads it yet.
- Editing or deleting a card won't affect matches in progress once matches
  exist: each match keeps its own copy of the cards.

## Playing a match

- **Play → New match**: pick 1v1, 3 or 4 players and your deck. Friends see
  the room in their Play tab and press **Join**. When everyone is in, the
  host presses **Start** (or **Start with 2/3** early).
- **The table** is tilted, like looking down at a real table: your side is
  nearest, rivals sit across and beside you in turn order (North in 1v1;
  West and East for 3 players; West, North and East for 4), and the Forge
  ring is in the middle. A glowing orb on the ring travels to whoever's turn
  it is. Each player has their Pilot, deck and discard pile on the table;
  the shared deck sits beside the ring. Your exact numbers are in the bar
  under the table, and your hand is below it.
- **Hover** any card on the table to see a big copy right beside it.
- **Drag and drop**:
  - a card from your hand (or a shard) onto your side of the table plays it;
    onto a glowing unit or Pilot plays it on that target; onto your discard
    pile sells or discards it;
  - your unit onto a rival's Pilot or unit attacks; onto the Forge ring
    moves it into the Forge; from the Forge back onto your side moves it
    home; moving exhausts it.
  Everything also works by clicking a card, which is easier on phones.
- **Tools → Table view**: Tilted (2.5D) or Flat (the flat layout is the
  default on small screens). **Rivals' cards face**: you (easy to read) or
  them (like a real table).
- **Starting hand**: click cards to put back, then draw the same number,
  once. Novas can't be put back: your first Nova arrives after everyone has
  chosen their starting hand.
- **Your turn starts by itself**: units ready, you draw, +25% Battle Bar,
  +12 Stardust, a shard every second turn, and "start of your turn"
  automations run. Each card you play on your turn adds +5% Battle Bar.
  The Shield Bar doesn't fill by itself: it grows by 2% for each point of
  damage you take (and from Shield cards).
- **Space** ends your turn (while you choose attackers, it fires instead).
  **Esc** cancels. Neither does anything while you're typing.
- **Your hand** is the fan at the bottom (hover to lift, click for options:
  Play, Sell, Look at it, Discard). Shards sit on the right.
- **Automated cards** ask you to pick a target when they need one (the
  options glow and are listed in the banner). If an effect targets a player,
  a star shoots from your Pilot to theirs. A card with no target asks first.
- **Attack** (costs 50% Battle Bar, +5% for each extra unit): press
  **Commence attack** next to your Battle Bar (or click a ready unit →
  **Attack**). Click your ready units to choose which attack (or **All
  ready units**), press **Fire** (or Space), then click a glowing target.
  The banner shows the cost and the damage first. You can also drag a unit
  onto a target.
- **Who can attack what**: only units in the middle (the Forge) can attack
  Pilots. Units at their own base are safe from attacks, except Guard
  units; units in the middle can be attacked by anyone. So base units
  defend, and you have to step into the middle (and become a target) to hit
  a Pilot. The sandbox can still force an attack.
- **Your middle**: each player's units in the middle stand on their side of
  it, on a pad in their Pilot's colours.
- **Star Cannon rounds**: in an attack that mixes units in the Forge with
  units at your base, only the Forge units load the Star Cannon (×1.2,
  fires at the end of the round); the base units hit right away.
- **Shields**: a full Shield Bar blocks the next attack by itself. Each of
  your first 3 blocks offers a Nova: play it right away for free (Reflex) or
  keep it.
- **Statuses** (like Gravity Lock's "can't attack") show as chips under the
  player, with how many of their turns are left.
- **Rivals' bars** show as ranges. Hands show as counts. Discard piles are
  public: click **Discard N** under any player.
- **Side panel**: **Log** (everything that happened), **Math** (every
  calculation, step by step, plus your combo now and after one more card)
  and **Tools**. The **⟩** button hides the panel for a bigger table; the
  slim tab on the right brings it back.
- **Tools** (sandbox): undo; the combo (−1, +1, +3 or type a number); the
  round; switch the Forge between Shop and Star Cannon; pick or clear the
  round modifier; empty the Star Cannon; draw a card or a shard; ready all
  your units; take any card in the match into your hand; make a token;
  −/+ buttons for your bars and anyone's HP and Stardust; then animation
  speed, screen shake, sound, concede, and remove a player if you're the
  host. Every change shows in the log.
- **Sandbox**: when a rule would stop you (not enough Stardust, an
  exhausted unit, a Reflex-only moment), the table asks "do it anyway?".
- **A friend goes quiet**: after 2 minutes without any action from them,
  anyone can press **Skip their turn**.
- **Undo** works for your own moves this turn, as long as nobody acted since
  and nothing hidden was revealed (a draw or a hit can't be undone).
- **Hidden slot** (next to your discard pile): drag a card from your hand
  onto it, or choose **Hide it face down** on the card. It costs one more
  card: discard one from your hand or spend a shard (Cloaked and Trap cards
  hide for free, and the Shop's Hidden item pays once). Rivals see a card
  back; you see your card under a veil. From your next turn on it glows
  **Ready**: click it to reveal, any time, even on a rival's turn. Units and
  artifacts land on the table; spells resolve. "When revealed" automations
  run.
- **Answering an attack**: if you're attacked while you have a hidden card,
  the attack waits up to 30 seconds and you're asked "Reveal your hidden
  card?" (or "Spring your Trap?"). A Trap can be sprung right away; other
  cards once they're ready. Not answering in time means no. If your card
  can't be revealed yet, the table passes for you after a short pause, so
  the attacker can't tell. Everyone else sees a countdown.
- **The Forge** (the ring) is the Shop for 3 rounds, then the Star Cannon
  for 3, and so on (both numbers are in Editors → Balance). The panel in
  the table's top-left corner says which and how many rounds are left.
  - **Shop**: with one of your units in the Forge, press **Open the Shop**
    on your turn (or click the ring). You get 4 private offers for the
    round: Draw, Hidden, Vision, Shard Enhancer, Shard Longevity, Combo
    Extender, Battle Cell (+25% Battle), Shield Cell (+25% Shield), Hull
    Patch (heal 4), Shard Cache (draw a shard), Reboot (ready all your
    units), or a card from your own deck at its cost. The Shop **restocks
    every round** (once everyone has had a turn): crates drop onto it, a
    notice says so, and your next visit rolls new offers. Items and prices
    are in Editors → Shop (new built-in items join a saved list).
  - **Star Cannon**: attacking with a unit that's in the Forge loads the
    shot (×1.2) instead of hitting now. Loaded shots glow on the ring and
    are listed under the table; they all fire at the end of the round.
    Sacrifice a shard to boost your own shot (×1.2): press **Boost**, or
    drag the shard onto the ring.
  - **Holding the middle**: at the end of each round, every unit you have
    in the Forge earns you 3 Stardust.
- **Round modifiers**: every 2 to 3 rounds a random modifier takes over for
  one round (Supercharged, Aurora, Gold rush, Low gravity, Convergence).
  It's announced across the screen and shown in the top bar. Edit them in
  Editors → Round modifiers.
- **In the offline demo**, pretend friends Mika, Jay and Rin join your rooms.
  Use **Viewing as** to play any seat; **Follow the turn** switches seats
  for you (and to the defender when an attack waits for an answer).

## Look and feel: "Convergence instrument"

The table is a star-navigation instrument: part brass orrery, part
freighter console. Everything moves on orbits.

- **Colours**: abyss ink `#0A1026`, chart blue `#17284F`, brass `#C9A24A`,
  starlight `#F2E9D0`, and two signals that only ever mean one thing:
  red `#E5533D` (Battle and damage) and ice `#8FD8E8` (Shield and defence).
- **Fonts** (in `fonts/`, served by the site itself, no Google Fonts):
  Big Shoulders Display for numbers and headings, Big Shoulders Stencil
  Display for words stamped on machines, Atkinson Hyperlegible for reading.
  Card faces keep Unbounded and Manrope for now.
- **Shapes**: cards are rounded; machinery (buttons, panels, the console,
  inputs) has cut corners; celestial things (HP dials, the Forge ring,
  planets) are round. Cut corners need a recent Chrome/Edge; other browsers
  show nearly square corners.
- **Motion**: shots and played cards fly on curved paths and trace a thin
  orbit line; big hits crack a brass ring; your turn opens with a brass and
  an ice orbit sweeping in and meeting where the words appear.

## Animations and sound

Everyone at the table sees the same moments, at the speed they chose in
Tools (Full, Fast or Off; reduced motion on your device is respected).
**Off** also stops every looping animation below.

- **The cockpit** (your console under the table): your Pilot's portrait in
  an HP ring (green, then amber, then red with a "Hull critical" alarm and
  red screen edges at 30% or less); the **Battle reactor**, 20 cells with
  plasma flowing through them, a notch at the attack cost, sparks and an
  "Attack ready" flare when you cross it, and a glowing Commence attack
  button; the **Shield matrix**, 10 crystal hexes that fill and shine, and
  arm with a flash at 100%; **Stardust** that counts up as glitter flies in;
  and End turn with a Space keycap. Every change slides and pops a +/−
  number. When your turn starts, the console flickers on and a light runs
  along its top edge.
- **The table is alive**: three layers of stars and drifting nebulae move
  with your mouse (parallax), a distant ringed planet, shooting stars now
  and then, an aurora drifting over the felt, runes turning around the
  Forge ring with sparks in orbit, a scan line over the active player's
  side, units that glow softly while ready, hand cards that tilt toward
  your pointer with a glare, and a faint comet trail behind your pointer.

- **Targeting star**: its size follows the impact. Small effects (1–3) get
  a thin quick star, medium ones a bigger star with sparks, and big ones
  (10+) a comet with a shockwave and a short screen shake (you can turn
  the shake off in Tools).
- **Cards** fly from the hand to where they land; spells rise over the
  table and burst. **Attacking units** lunge at their target. **Defeated
  units** shatter, **Fading** cards dissolve, and **Last Light** flashes.
- **Shield block**: crystals in the Pilot's two colours burst up across
  their side of the table, shine, and shatter.
- **Novas**: a short cinematic. **Signature Novas** get the big one: the
  Pilot sweeps in, the card's crystal frame cracks open and light floods
  the screen in the Pilot's colours. Click to skip.
- **The Forge objects**: a platform in the middle of the ring holds the
  **Shop** (a floating market stall; its pods light up when you can shop,
  and you can click it to open the Shop; a crate flies to whoever buys
  something) or the **Star Cannon**. When the Forge rotates, one sinks away
  and the other rises.
- **Star Cannon**: on the tilted table it's a real 3D turret sitting on
  the platform. Every loaded shot glows in the ammo drum at the back.
  Boosting a shot with a shard makes the crystal core flare. At the end of
  the round it fires one shot at a time, in the order they were loaded,
  with cinema bars and a vignette: the turret swivels to the target and a
  reticle locks on, the coils charge with a rising whine, then a railgun
  crack, recoil, muzzle flash and tracer, and the shot weaves in for a
  heavy impact. Afterwards the drum vents steam.
- **Reveals** flip the card over; a **Trap** snaps shut and a **Parry**
  raises a hex shield. A **Pilot going down** explodes and their side of
  the table goes dark. The winner gets fireworks.
- **Combo**: while someone plays cards, a combo panel crackling with static
  sits at the top right of the table for everyone: the multiplier, how many
  cards are in the chain, and their Pilot's colours. Each card makes it pop
  with a zap that climbs in pitch; at 4 and 6 cards it gets hotter and
  glitchier.
- **Your turn**: a gold sweep across the screen, and the table's edge
  glows in front of whoever's turn it is.
- **The table**: a starfield under glass with faint constellation lines
  between the seats; each side is tinted in its Pilot's colours with a
  holographic nameplate; decks get thinner as they're drawn; discard piles
  are messy stacks; units cast shadows, ready units glow and exhausted
  units turn sideways; energy flows through the Battle and Shield bars.
- **Rare and ultimate cards** catch the light where your mouse is.
- **Sound**: built-in space sounds for all of these (made in code, so no
  files are needed). **Sound on/off** is in the top bar of the table, and
  volume is in Tools. Admins can swap in their own files in Editors →
  Sounds.

## Decks

- **Decks → New deck**: choose a Pilot. It sets your 2 colours; the card
  list on the left then shows only cards your deck can use.
- **Click** a card to add a copy, **right-click** it (or press **−**) to take
  one out. At most 3 copies (set in Editors → Balance).
- **Novas** tab: choose your 4 Novas. They can be any colours. Your
  Pilot's **signature Nova** (if it has one) is listed first; other Pilots'
  signatures don't show. A signature Nova takes a normal Nova slot and is
  drawn like any other Nova; it's just stronger, with a bigger moment.
- The panel on the right shows the count (40 / 40), the cost curve, your
  Novas, the deck list with − / + buttons, and anything still to fix.
- **Fill the rest for me** tops the deck up to 40 (your colours first) and
  fills empty Nova slots. Handy for a quick test deck.
- **Change Pilot** keeps the cards that still fit and removes the rest.
- Problems are warnings, not blocks: a deck saves even if it isn't legal
  yet, and the list shows "Ready to play" once it is.
- Cards that belong to the shared deck (shards, Troop and anything else in
  Editors → Shared deck), Pilots, Novas and tokens don't go in decks.
- **Friends' decks**: View or Copy to my decks. You can only edit your own.
- Leaving the builder with unsaved changes asks first.

## Automation (the A badge)

A card with automation shows a small **A** in its bottom-right corner. The
table will carry out its effects for you once matches exist (Phase 3); cards
without automation are played by hand, like a sandbox.

- In the card maker, **Automation → Add effect**, then pick **When**
  (when played or used, when revealed, at the start of your turn, at the end
  of each round, when you Spend it, Rogue on entering the middle or at the
  start of your turn there, Last Light when defeated) and **Do** (change a
  bar, gain or lose Stardust, draw, heal, add to the combo, change Strength,
  deal damage, defeat a unit, make tokens, random discard, extend a shard,
  give a shard Reflex, cancel an attack, Parry a percent or one attacker,
  give a status). For Downgrades, "the player whose base it is on" is a
  target, and their "at the start of your turn" effects happen to that
  player. The line under each effect
  says in plain English what it does.
- **Combo multiplies it** applies the combo multiplier, as the rules do for
  damage, Cash Out and shard gains.
- **Try it** (next to the card preview, and in each card's big view) runs the
  card on a sample table and shows exactly what changes, with the maths.
- The printed card text is still what players read. Keep it matching the
  automation.
- **Cards → Automated only** shows just the automated cards.
- **Load and update starter cards** also turns on automation for starter
  cards you loaded before (it never changes cards that already have some),
  and brings starter cards up to their newest version: for example the
  December 2026 rebalance (unit Strength and Strength/damage effects about
  ×1.5). It only changes a field your group hasn't edited by hand, so your
  own changes are kept.

**Database update:** run `supabase/g2-02-automation.sql` once in Supabase
(SQL Editor → New query → Run). If you haven't run `g2-schema.sql` yet, just
run that: it includes this update.

## Editors

Every tab has **Save** and **Reset to defaults**. A dot on a tab means it
differs from the defaults. Changes apply to matches that start after you
save.

- **Balance**: every rule number: Pilot HP, deck size, Stardust, bars,
  attack costs, combo and Star Cannon multipliers, rounding, the Forge
  rotation and round modifier timing. Changed values show a link back to
  the default. The December 2026 defaults: 25 HP, +25% Battle a turn and
  +5% per card played, attacks 50%, no Shield a turn and 2% per damage
  taken, 12 Stardust a turn (start 15 / 20), 6 for a defeat, 3 per unit
  holding the middle. If your group saved Balance before then, press
  **Reset to defaults** to switch to these numbers.
- **Shop**: items, prices and how often each shows up (0 = never).
- **Keywords**: name, tag colour and reminder text. Card text finds
  keywords by name, so if you rename one, update the cards that use it.
- **Round modifiers**: name, the text players see, the numbers the table
  will apply (from Phase 4), and how often each is picked.
- **Shared deck**: which shards and colourless cards are in it, and how
  many of each.
- **Card back**: upload an image for this game's card back, or use the
  built-in one. Separate from Uma TCG's card back.
- **Sounds**: every table moment has a built-in sound. Press **Play** to
  hear it, or **Upload a file** (MP3, WAV or OGG, up to 1 MB) to replace it.
  Files go in Uma TCG's `sounds` bucket. The Star Cannon has two slots:
  **Star Cannon charges** (the build-up) and **Star Cannon fires** (the
  shot). In the offline demo an upload only lasts until you reload.

## Updating the site later

Same as Uma TCG: unzip the update, then on the repo page **Add file → Upload
files** and drag in everything inside the folder. If an update comes with a
new SQL file, run it once in Supabase. Your `js/keys.js` is never in an
update.

## Files

- `index.html`: the page. `?v=…` on each file makes browsers fetch updates.
- `css/style.css`: all the styles, including the card frames.
- `js/config.js`: site name and which SQL file to run. Keys are in `keys.js`.
- `js/data.js`: colours, card types, and the defaults for every Editors tab.
- `js/starter.js`: the starter card set.
- `js/automation.js`: card automation: the effects, their plain-English
  descriptions, the engine the table will use, and Try it.
- `js/cards.js`: card frames, card text and card checks.
- `js/decks.js`: deck rules: what fits a deck, problems, the cost curve and
  Fill the rest for me.
- `js/views-decks.js`: the Decks list, the Pilot picker and the deck builder.
- `js/game.js`: the match rules (turns, playing cards, attacks, tools).
- `js/server-sim.js`: the server's part of a match, for the offline demo
  (the same rules as `supabase/g2-03-matches.sql`).
- `js/table.js`: the match table. `js/views-play.js`: the Play lobby.
- `js/anim.js`: the table animations (stars and comets, crystals, Nova
  cinematics, flights, shatters, explosions, banners).
- `js/forge-art.js`: the Star Cannon and Shop objects and their movements.
- `js/sound.js`: built-in sounds, volume and mute, and custom sound files.
- `js/views-home.js`: the solar system Home.
- `js/backend-supabase.js` / `js/backend-demo.js`: online and offline data.
- `js/views-cards.js`: the card library and card maker.
- `js/views-editors.js`: the Editors tabs.
- `js/app.js`: login, navigation and the holo shimmer.
- `js/util.js`, `js/cropper.js`: helpers carried over from Uma TCG.
- `supabase/g2-schema.sql`: this game's tables (everything, for a fresh setup).
- `supabase/g2-02-automation.sql`: adds automation to an older setup.
- `supabase/g2-03-matches.sql`: adds rooms and matches to an older setup.
- `supabase/g2-04-requests.sql`: adds the Requests page to an older setup.
- `js/views-requests.js`: the Requests page.
- `js/hud.js`: the cockpit under the table and the living backdrop.
- `css/fonts.css`, `fonts/`: the self-hosted fonts and their licences.
