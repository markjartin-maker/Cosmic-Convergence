-- =====================================================================
-- Cosmic Convergence: Worlds Collide — Supabase setup (new tables only)
--
-- Run this in the SAME Supabase project as Uma TCG:
--   Supabase → SQL Editor → New query → paste this whole file → Run.
--
-- It only ADDS tables whose names start with g2_. It never changes or
-- deletes anything from Uma TCG. Safe to run more than once.
--
-- It reuses from Uma TCG: logins and guests, profiles, allowed_emails,
-- admin_emails, is_allowed(), is_admin(), the card-art and sounds
-- buckets, and app_settings. Uma TCG's schema.sql must already be run.
-- =====================================================================

-- Stop early with a clear message if Uma TCG's helpers aren't there.
do $$
begin
  if to_regprocedure('public.is_allowed()') is null or to_regprocedure('public.is_admin()') is null then
    raise exception 'Run Uma TCG''s supabase/schema.sql first (this game reuses its friends list and admins).';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. Cards (one shared library). Friends can see them; admins make them.
-- ---------------------------------------------------------------------
create table if not exists public.g2_cards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  card_type text not null check (card_type in ('pilot', 'astral', 'spell', 'nova', 'upgrade', 'downgrade', 'artifact', 'shard', 'token')),
  -- nebula, star, ion, solar, crimson, space. Empty = colourless.
  colours text[] not null default '{}',
  cost int check (cost between 0 and 99),
  strength int check (strength between 0 and 99),
  subtitle text check (char_length(subtitle) <= 60),
  artifact_kind text check (artifact_kind in ('gear', 'trainer')),
  text text not null default '' check (char_length(text) <= 800),
  keywords text[] not null default '{}',
  image_url text,
  full_art boolean not null default false,
  alt_image_url text,
  rarity text not null default 'common' check (rarity in ('common', 'rare', 'ultimate')),
  -- Reserved for card automation later. Not used by the table yet.
  code text check (char_length(code) <= 4000),
  -- Set on starter cards so loading them twice never makes copies.
  starter_key text unique,
  owner uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Card types (Upgrade and Downgrade joined later; safe to rerun).
alter table public.g2_cards drop constraint if exists g2_cards_card_type_check;
alter table public.g2_cards add constraint g2_cards_card_type_check
  check (card_type in ('pilot', 'astral', 'spell', 'nova', 'upgrade', 'downgrade', 'artifact', 'shard', 'token'));
alter table public.g2_cards drop constraint if exists g2_cards_colours_check;
alter table public.g2_cards add constraint g2_cards_colours_check
  check (colours <@ array['nebula', 'star', 'ion', 'solar', 'crimson', 'space'] and cardinality(colours) <= 2);
alter table public.g2_cards enable row level security;

drop policy if exists "friends can see g2 cards" on public.g2_cards;
create policy "friends can see g2 cards" on public.g2_cards
  for select using (public.is_allowed());
drop policy if exists "admins add g2 cards" on public.g2_cards;
create policy "admins add g2 cards" on public.g2_cards
  for insert with check (public.is_admin());
drop policy if exists "admins edit g2 cards" on public.g2_cards;
create policy "admins edit g2 cards" on public.g2_cards
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete g2 cards" on public.g2_cards;
create policy "admins delete g2 cards" on public.g2_cards
  for delete using (public.is_admin());

-- ---------------------------------------------------------------------
-- 2. Game settings from the Editors tabs (Balance, Shop, Keywords,
--    Round modifiers, Shared deck). Missing rows = the built-in defaults.
-- ---------------------------------------------------------------------
create table if not exists public.g2_config (
  key text primary key check (key in ('balance', 'shop', 'keywords', 'modifiers', 'shared_deck')),
  value jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.g2_config enable row level security;

drop policy if exists "friends can read g2 config" on public.g2_config;
create policy "friends can read g2 config" on public.g2_config
  for select using (public.is_allowed());
drop policy if exists "admins add g2 config" on public.g2_config;
create policy "admins add g2 config" on public.g2_config
  for insert with check (public.is_admin());
drop policy if exists "admins change g2 config" on public.g2_config;
create policy "admins change g2 config" on public.g2_config
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete g2 config" on public.g2_config;
create policy "admins delete g2 config" on public.g2_config
  for delete using (public.is_admin());

-- ---------------------------------------------------------------------
-- 3. Decks (used from Phase 2). Friends can see all decks; each friend
--    edits their own.
-- ---------------------------------------------------------------------
create table if not exists public.g2_decks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  pilot_id uuid references public.g2_cards on delete set null,
  -- { "<card id>": copies }
  cards jsonb not null default '{}',
  -- [ "<nova card id>", … ] (4 of them)
  novas jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.g2_decks enable row level security;

drop policy if exists "friends can see g2 decks" on public.g2_decks;
create policy "friends can see g2 decks" on public.g2_decks
  for select using (public.is_allowed());
drop policy if exists "add own g2 decks" on public.g2_decks;
create policy "add own g2 decks" on public.g2_decks
  for insert with check (public.is_allowed() and owner = auth.uid());
drop policy if exists "edit own g2 decks" on public.g2_decks;
create policy "edit own g2 decks" on public.g2_decks
  for update using (public.is_allowed() and owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "delete own g2 decks" on public.g2_decks;
create policy "delete own g2 decks" on public.g2_decks
  for delete using (owner = auth.uid());

-- Card back and sounds for this game live in Uma TCG's app_settings,
-- under keys starting with g2_ (for example g2_card_back).

-- ---------------------------------------------------------------------
-- 4. Card automation (also in g2-02-automation.sql for older setups).
--    A list of effects the table carries out for the card.
-- ---------------------------------------------------------------------
alter table public.g2_cards add column if not exists auto jsonb not null default '[]';
alter table public.g2_cards drop constraint if exists g2_cards_auto_check;
alter table public.g2_cards add constraint g2_cards_auto_check
  check (jsonb_typeof(auto) = 'array' and jsonb_array_length(auto) <= 8);

-- ---------------------------------------------------------------------
-- 5. Signature Novas: a Nova that only one Pilot can use. Holds the
--    Pilot's card id, or "starter:key" for starter Pilots.
-- ---------------------------------------------------------------------
alter table public.g2_cards add column if not exists signature_of text;

-- =====================================================================
-- Rooms and matches (also in g2-03-matches.sql)
-- =====================================================================
-- ---------------------------------------------------------------------
-- 1. Rooms: a host opens one, friends join with a deck, the host starts.
-- ---------------------------------------------------------------------
create table if not exists public.g2_rooms (
  id uuid primary key default gen_random_uuid(),
  host uuid not null default auth.uid() references auth.users on delete cascade,
  size int not null check (size between 2 and 4),
  -- [{ "user": uuid, "name": text, "deck": uuid }]
  seats jsonb not null default '[]',
  status text not null default 'open' check (status in ('open', 'started', 'closed')),
  match_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.g2_rooms enable row level security;
drop policy if exists "friends can see g2 rooms" on public.g2_rooms;
create policy "friends can see g2 rooms" on public.g2_rooms for select using (public.is_allowed());
drop policy if exists "open a g2 room" on public.g2_rooms;
create policy "open a g2 room" on public.g2_rooms for insert with check (public.is_allowed() and host = auth.uid());
drop policy if exists "host closes a g2 room" on public.g2_rooms;
create policy "host closes a g2 room" on public.g2_rooms for update using (host = auth.uid()) with check (host = auth.uid());
drop policy if exists "host deletes a g2 room" on public.g2_rooms;
create policy "host deletes a g2 room" on public.g2_rooms for delete using (host = auth.uid());

-- ---------------------------------------------------------------------
-- 2. Matches
-- ---------------------------------------------------------------------
create table if not exists public.g2_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.g2_rooms on delete set null,
  players uuid[] not null,
  state jsonb not null,
  defs jsonb not null,           -- the cards, copied when the match started
  version int not null default 1,
  status text not null default 'mulligan',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.g2_matches enable row level security;
drop policy if exists "players see their g2 matches" on public.g2_matches;
create policy "players see their g2 matches" on public.g2_matches for select using (auth.uid() = any(players));

create table if not exists public.g2_match_private (
  match_id uuid not null references public.g2_matches on delete cascade,
  player uuid not null,
  state jsonb not null,
  primary key (match_id, player)
);
alter table public.g2_match_private enable row level security;
drop policy if exists "players see their own hand" on public.g2_match_private;
create policy "players see their own hand" on public.g2_match_private for select using (player = auth.uid());

create table if not exists public.g2_match_secret (
  match_id uuid primary key references public.g2_matches on delete cascade,
  decks jsonb not null,          -- { player: [uid, …] } top first
  shared jsonb not null,         -- [uid, …]
  cards jsonb not null           -- { uid: card id } for cards nobody holds yet
);
alter table public.g2_match_secret enable row level security;
-- (No policies on purpose: only the functions below can read it.)

-- ---------------------------------------------------------------------
-- 3. Small helpers
-- ---------------------------------------------------------------------
create or replace function public.g2__log(pub jsonb, msg text) returns jsonb language plpgsql as $$
declare n int := coalesce((pub->>'logSeq')::int, 0) + 1; lg jsonb := coalesce(pub->'log', '[]');
begin
  lg := lg || jsonb_build_array(jsonb_build_object('n', n, 'text', msg));
  while jsonb_array_length(lg) > 200 loop lg := lg - 0; end loop;
  return jsonb_set(jsonb_set(pub, '{log}', lg), '{logSeq}', to_jsonb(n));
end $$;

create or replace function public.g2__fx(pub jsonb, e jsonb) returns jsonb language plpgsql as $$
declare n int := coalesce((pub->>'fxSeq')::int, 0) + 1; f jsonb := coalesce(pub->'fx', '[]');
begin
  f := f || jsonb_build_array(jsonb_build_object('id', n) || e);
  while jsonb_array_length(f) > 30 loop f := f - 0; end loop;
  return jsonb_set(jsonb_set(pub, '{fx}', f), '{fxSeq}', to_jsonb(n));
end $$;

-- The range rivals see around a bar's true value.
create or replace function public.g2__win(val int, w int) returns jsonb language sql volatile as $$
  select jsonb_build_array(lo, lo + w) from (
    select greatest(0, least(100 - w, val - floor(random() * (w + 1))::int)) as lo) x $$;

create or replace function public.g2__round(x numeric, mode text) returns int language sql immutable as $$
  select case coalesce(mode, 'nearest') when 'down' then floor(round(x, 6)) when 'up' then ceil(round(x, 6)) else round(round(x, 6)) end::int $$;

create or replace function public.g2__shuffle(arr jsonb) returns jsonb language sql volatile as $$
  select coalesce(jsonb_agg(x order by random()), '[]') from jsonb_array_elements(arr) x $$;

create or replace function public.g2__without(arr jsonb, item jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(arr) x where x <> item $$;

-- A player's first Nova: a random one moves from their Novas to their hand.
create or replace function public.g2__first_nova(priv jsonb) returns jsonb language plpgsql volatile as $$
declare k int;
begin
  if jsonb_array_length(coalesce(priv->'novas', '[]')) = 0 then return priv; end if;
  k := floor(random() * jsonb_array_length(priv->'novas'))::int;
  priv := jsonb_set(priv, '{hand}', (priv->'hand') || (priv->'novas'->k));
  return jsonb_set(priv, '{novas}', (priv->'novas') - k);
end $$;

-- ---------------------------------------------------------------------
-- 4. Joining and leaving rooms
-- ---------------------------------------------------------------------
create or replace function public.g2_join_room(p_room uuid, p_deck uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.g2_rooms; nm text; me uuid := auth.uid(); seat jsonb;
begin
  if not public.is_allowed() then raise exception 'This game is friends only.'; end if;
  select * into r from public.g2_rooms where id = p_room for update;
  if not found or r.status <> 'open' then raise exception 'That room is no longer open.'; end if;
  if not exists (select 1 from public.g2_decks where id = p_deck and owner = me) then raise exception 'Pick one of your own decks.'; end if;
  select display_name into nm from public.profiles where id = me;
  seat := jsonb_build_object('user', me, 'name', coalesce(nm, 'Player'), 'deck', p_deck);
  if exists (select 1 from jsonb_array_elements(r.seats) s where s->>'user' = me::text) then
    update public.g2_rooms set seats = (select jsonb_agg(case when s->>'user' = me::text then seat else s end) from jsonb_array_elements(r.seats) s),
      updated_at = now() where id = p_room;
  elsif jsonb_array_length(r.seats) >= r.size then
    raise exception 'That room is full.';
  else
    update public.g2_rooms set seats = r.seats || jsonb_build_array(seat), updated_at = now() where id = p_room;
  end if;
end $$;

create or replace function public.g2_leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.g2_rooms; me uuid := auth.uid();
begin
  select * into r from public.g2_rooms where id = p_room for update;
  if not found or r.status <> 'open' then return; end if;
  if r.host = me then
    update public.g2_rooms set status = 'closed', updated_at = now() where id = p_room;
  else
    update public.g2_rooms set seats = (select coalesce(jsonb_agg(s), '[]') from jsonb_array_elements(r.seats) s where s->>'user' <> me::text),
      updated_at = now() where id = p_room;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Starting a match: the server deals, so nobody sees another hand.
--    p_config: { "balance": {…}, "shared": [{ "def": card id, "copies": n }] }
-- ---------------------------------------------------------------------
create or replace function public.g2_start_room(p_room uuid, p_config jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.g2_rooms; me uuid := auth.uid(); b jsonb := p_config->'balance';
  seats_ordered jsonb; seat jsonb; i int := 0; seq int := 0; u text; d public.g2_decks;
  mid uuid := gen_random_uuid(); defs jsonb; pub jsonb; players jsonb := '{}'; player_ids uuid[] := '{}';
  sec_decks jsonb := '{}'; sec_cards jsonb := '{}'; shared jsonb := '[]'; privs jsonb := '{}';
  deck jsonb; hand jsonb; novas jsonb; pcards jsonb; k int; cid text; cnt int; pick int; names text := '';
  mull int := coalesce((b->>'mulligans')::int, 1);
begin
  select * into r from public.g2_rooms where id = p_room for update;
  if not found or r.status <> 'open' then raise exception 'That room is no longer open.'; end if;
  if r.host <> me then raise exception 'Only the host can start the match.'; end if;
  if jsonb_array_length(r.seats) < 2 then raise exception 'A match needs at least 2 players.'; end if;
  if b is null then raise exception 'Missing game settings.'; end if;

  select coalesce(jsonb_object_agg(c.id::text, to_jsonb(c) - 'owner' - 'code'), '{}') into defs from public.g2_cards c;
  seats_ordered := public.g2__shuffle(r.seats);

  for seat in select * from jsonb_array_elements(seats_ordered) loop
    select * into d from public.g2_decks where id = (seat->>'deck')::uuid;
    if not found then raise exception 'A deck in this room was deleted. Ask % to pick another.', seat->>'name'; end if;
    deck := '[]'; pcards := '{}'; novas := '[]';
    for cid, cnt in select key, value::int from jsonb_each_text(d.cards) loop
      for k in 1..greatest(cnt, 0) loop
        seq := seq + 1; u := 'u' || seq;
        sec_cards := sec_cards || jsonb_build_object(u, cid);
        deck := deck || to_jsonb(u);
      end loop;
    end loop;
    deck := public.g2__shuffle(deck);
    hand := '[]';
    for k in 1..coalesce((b->>'opening_hand')::int, 4) loop
      exit when jsonb_array_length(deck) = 0;
      u := deck->>0; deck := deck - 0;
      hand := hand || to_jsonb(u);
      pcards := pcards || jsonb_build_object(u, sec_cards->u);
      sec_cards := sec_cards - u;
    end loop;
    for cid in select x from jsonb_array_elements_text(d.novas) x loop
      seq := seq + 1; u := 'u' || seq;
      novas := novas || to_jsonb(u);
      pcards := pcards || jsonb_build_object(u, cid);
    end loop;
    -- Novas can't be put back in the mulligan: the first one comes after it.
    if mull = 0 and jsonb_array_length(novas) > 0 then
      pick := floor(random() * jsonb_array_length(novas))::int;
      hand := hand || (novas->pick);
      novas := novas - pick;
    end if;
    privs := privs || jsonb_build_object(seat->>'user', jsonb_build_object(
      'hand', hand, 'shards', '[]'::jsonb, 'novas', novas, 'cards', pcards, 'battle', 0, 'shield', 0, 'temps', '[]'::jsonb,
      'offer', null, 'roundDone', 0, 'inTurn', false));
    sec_decks := sec_decks || jsonb_build_object(seat->>'user', deck);
    players := players || jsonb_build_object(seat->>'user', jsonb_build_object(
      'name', seat->>'name', 'deckName', d.name, 'pilot', d.pilot_id, 'hp', coalesce((b->>'pilot_hp')::int, 30),
      'stardust', case when i = 0 then coalesce((b->>'start_first')::int, 20) else coalesce((b->>'start_others')::int, 30) end,
      'out', false, 'hand', jsonb_array_length(hand), 'deck', jsonb_array_length(deck), 'shards', 0, 'novasLeft', jsonb_array_length(novas),
      'discard', '[]'::jsonb, 'units', '[]'::jsonb, 'forge', '[]'::jsonb, 'artifacts', '[]'::jsonb, 'effects', '[]'::jsonb, 'statuses', '[]'::jsonb, 'hidden', false,
      'ranges', jsonb_build_object('battle', public.g2__win(0, coalesce((b->>'battle_range')::int, 25)), 'shield', public.g2__win(0, coalesce((b->>'shield_range')::int, 40))),
      'blocks', 0, 'mulligan', case when mull > 0 then 'pending' else 'done' end, 'turns', 0, 'seen', now()));
    player_ids := player_ids || (seat->>'user')::uuid;
    names := names || case when i = 0 then '' else ', ' end || (seat->>'name');
    i := i + 1;
  end loop;

  for cid, cnt in select x->>'def', (x->>'copies')::int from jsonb_array_elements(coalesce(p_config->'shared', '[]')) x loop
    for k in 1..greatest(cnt, 0) loop
      seq := seq + 1; u := 'u' || seq;
      sec_cards := sec_cards || jsonb_build_object(u, cid);
      shared := shared || to_jsonb(u);
    end loop;
  end loop;
  shared := public.g2__shuffle(shared);

  pub := jsonb_build_object('status', case when mull > 0 then 'mulligan' else 'playing' end, 'seats', to_jsonb(player_ids), 'host', me,
    'turn', player_ids[1], 'round', 1, 'turnNo', 1, 'started', false, 'combo', 0, 'balance', b, 'players', players, 'cards', '{}'::jsonb,
    'log', '[]'::jsonb, 'math', '[]'::jsonb, 'fx', '[]'::jsonb, 'logSeq', 0, 'fxSeq', 0, 'seed', floor(random() * 2147483647)::int,
    'winner', null, 'sharedLeft', jsonb_array_length(shared), 'uidSeq', seq,
    'mods', coalesce(p_config->'modifiers', '[]'::jsonb), 'shopItems', coalesce(p_config->'shop', '[]'::jsonb),
    'modNext', 1 + coalesce((b->>'modifier_min')::int, 2) + floor(random() * greatest(1, coalesce((b->>'modifier_max')::int, 3) - coalesce((b->>'modifier_min')::int, 2) + 1))::int,
    'cannon', '[]'::jsonb, 'pending', null);
  pub := public.g2__log(pub, 'The match begins: ' || names || '. ' || (seats_ordered->0->>'name') || ' goes first.');
  if mull > 0 then pub := public.g2__log(pub, 'Everyone: keep your hand, or put cards back to draw new ones.'); end if;

  insert into public.g2_matches (id, room_id, players, state, defs, version, status)
    values (mid, p_room, player_ids, pub, defs, 1, pub->>'status');
  insert into public.g2_match_private (match_id, player, state) select mid, key::uuid, value from jsonb_each(privs);
  insert into public.g2_match_secret (match_id, decks, shared, cards) values (mid, sec_decks, shared, sec_cards);
  update public.g2_rooms set status = 'started', match_id = mid, updated_at = now() where id = p_room;
  return mid;
end $$;

-- ---------------------------------------------------------------------
-- 6. Acting in a match. Writes your public and private state (only if
--    nobody else acted since you loaded it), then runs server ops:
--    draw, draw_shared, mulligan, hit, discard, shop_deck, take.
-- ---------------------------------------------------------------------
create or replace function public.g2_act(p_match uuid, p_version int, p_public jsonb, p_private jsonb, p_ops jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.g2_matches; me uuid := auth.uid(); pub jsonb := p_public; s public.g2_match_secret;
  mypriv jsonb; tpriv jsonb; op jsonb; results jsonb := '[]'; res jsonb; b jsonb;
  k int; n int; u text; def text; got int; src jsonb; tgt text; t jsonb; amt int; gain int; idx int;
  names text; nova boolean; alive jsonb; deckarr jsonb; back jsonb; eowner text; pr record; nst jsonb;
begin
  select * into m from public.g2_matches where id = p_match for update;
  if not found then raise exception 'That match no longer exists.'; end if;
  if not (me = any(m.players)) then raise exception 'You are not in this match.'; end if;
  if m.version <> p_version then raise exception 'version_conflict'; end if;
  if pub is null or jsonb_typeof(pub) <> 'object' then raise exception 'Missing match state.'; end if;
  b := pub->'balance';

  if p_private is not null then
    update public.g2_match_private set state = p_private where match_id = p_match and player = me;
  end if;
  select state into mypriv from public.g2_match_private where match_id = p_match and player = me for update;
  select * into s from public.g2_match_secret where match_id = p_match for update;

  for op in select * from jsonb_array_elements(coalesce(p_ops, '[]')) loop
    res := '{}';
    case op->>'op'
    when 'draw', 'draw_shared' then
      got := 0;
      n := greatest(1, coalesce((op->>'n')::int, 1));
      for k in 1..n loop
        if op->>'op' = 'draw' then src := s.decks->(me::text); else src := s.shared; end if;
        exit when src is null or jsonb_array_length(src) = 0;
        u := src->>0;
        if op->>'op' = 'draw' then s.decks := jsonb_set(s.decks, array[me::text], src - 0); else s.shared := src - 0; end if;
        def := s.cards->>u; s.cards := s.cards - u;
        mypriv := jsonb_set(mypriv, '{cards}', (mypriv->'cards') || jsonb_build_object(u, def));
        if (m.defs->def->>'card_type') = 'shard' then mypriv := jsonb_set(mypriv, '{shards}', (mypriv->'shards') || to_jsonb(u));
        else mypriv := jsonb_set(mypriv, '{hand}', (mypriv->'hand') || to_jsonb(u)); end if;
        if coalesce((op->>'temp')::boolean, false) then
          mypriv := jsonb_set(mypriv, '{tempDrawn}', coalesce(mypriv->'tempDrawn', '[]'::jsonb) || to_jsonb(u));
        end if;
        got := got + 1;
      end loop;
      pub := jsonb_set(pub, array['players', me::text, 'hand'], to_jsonb(jsonb_array_length(mypriv->'hand')));
      pub := jsonb_set(pub, array['players', me::text, 'shards'], to_jsonb(jsonb_array_length(mypriv->'shards')));
      pub := jsonb_set(pub, array['players', me::text, 'deck'], to_jsonb(jsonb_array_length(s.decks->(me::text))));
      pub := jsonb_set(pub, '{sharedLeft}', to_jsonb(jsonb_array_length(s.shared)));
      if op->>'op' = 'draw_shared' then
        pub := public.g2__log(pub, case when got > 0 then (pub->'players'->me::text->>'name') || ' draws from the shared deck.' else 'The shared deck is empty.' end);
      elsif got = 0 then
        pub := public.g2__log(pub, (pub->'players'->me::text->>'name') || '''s deck is empty.');
      end if;
      res := jsonb_build_object('drawn', got);

    when 'mulligan' then
      if pub->'players'->me::text->>'mulligan' = 'pending' then
        deckarr := s.decks->(me::text);
        select coalesce(jsonb_agg(x), '[]') into back from jsonb_array_elements(coalesce(op->'uids', '[]')) x
          where (mypriv->'hand') @> jsonb_build_array(x) and (m.defs->(mypriv->'cards'->>(x #>> '{}'))->>'card_type') is distinct from 'nova';
        for u in select x from jsonb_array_elements_text(back) x loop
          mypriv := jsonb_set(mypriv, '{hand}', public.g2__without(mypriv->'hand', to_jsonb(u)));
          s.cards := s.cards || jsonb_build_object(u, mypriv->'cards'->u);
          mypriv := jsonb_set(mypriv, '{cards}', (mypriv->'cards') - u);
          deckarr := deckarr || to_jsonb(u);
        end loop;
        deckarr := public.g2__shuffle(deckarr);
        for k in 1..jsonb_array_length(back) loop
          exit when jsonb_array_length(deckarr) = 0;
          u := deckarr->>0; deckarr := deckarr - 0;
          mypriv := jsonb_set(mypriv, '{hand}', (mypriv->'hand') || to_jsonb(u));
          mypriv := jsonb_set(mypriv, '{cards}', (mypriv->'cards') || jsonb_build_object(u, s.cards->u));
          s.cards := s.cards - u;
        end loop;
        s.decks := jsonb_set(s.decks, array[me::text], deckarr);
        pub := jsonb_set(pub, array['players', me::text, 'mulligan'], '"done"');
        pub := jsonb_set(pub, array['players', me::text, 'hand'], to_jsonb(jsonb_array_length(mypriv->'hand')));
        pub := jsonb_set(pub, array['players', me::text, 'deck'], to_jsonb(jsonb_array_length(deckarr)));
        pub := public.g2__log(pub, (pub->'players'->me::text->>'name') || case when jsonb_array_length(back) > 0
          then ' puts back ' || jsonb_array_length(back) || case when jsonb_array_length(back) = 1 then ' card' else ' cards' end || ' and draws new ones.'
          else ' keeps their hand.' end);
        if pub->>'status' = 'mulligan' and not exists (
          select 1 from jsonb_each(pub->'players') p where (p.value->>'out')::boolean is not true and p.value->>'mulligan' <> 'done') then
          pub := jsonb_set(pub, '{status}', '"playing"');
          -- Everyone's first Nova arrives now.
          mypriv := public.g2__first_nova(mypriv);
          pub := jsonb_set(pub, array['players', me::text, 'hand'], to_jsonb(jsonb_array_length(mypriv->'hand')));
          pub := jsonb_set(pub, array['players', me::text, 'novasLeft'], to_jsonb(jsonb_array_length(mypriv->'novas')));
          for pr in select player, state from public.g2_match_private where match_id = p_match and player <> me for update loop
            update public.g2_match_private set state = public.g2__first_nova(pr.state) where match_id = p_match and player = pr.player
              returning state into nst;
            pub := jsonb_set(pub, array['players', pr.player::text, 'hand'], to_jsonb(jsonb_array_length(nst->'hand')));
            pub := jsonb_set(pub, array['players', pr.player::text, 'novasLeft'], to_jsonb(jsonb_array_length(nst->'novas')));
          end loop;
          pub := public.g2__log(pub, 'Hands are set and everyone gets their first Nova. ' || (pub->'players'->(pub->>'turn')->>'name') || ' goes first.');
        end if;
        res := jsonb_build_object('back', jsonb_array_length(back));
      else
        res := '{"skipped": true}';
      end if;

    when 'hit' then
      tgt := op->>'target';
      t := pub->'players'->tgt;
      if t is null or (t->>'out')::boolean then res := '{"skipped": true}';
      else
        if tgt = me::text then tpriv := mypriv;
        else select state into tpriv from public.g2_match_private where match_id = p_match and player = tgt::uuid for update; end if;
        if coalesce((op->>'attack')::boolean, false) and (tpriv->>'shield')::int >= 100 then
          tpriv := jsonb_set(tpriv, '{shield}', '0');
          t := jsonb_set(t, '{blocks}', to_jsonb((t->>'blocks')::int + 1));
          nova := false;
          if (t->>'blocks')::int <= coalesce((b->>'nova_blocks')::int, 3) and jsonb_array_length(tpriv->'novas') > 0 then
            idx := floor(random() * jsonb_array_length(tpriv->'novas'))::int;
            if tpriv->'offer' is not null and jsonb_typeof(tpriv->'offer') = 'string' then
              tpriv := jsonb_set(tpriv, '{hand}', (tpriv->'hand') || (tpriv->'offer'));
            end if;
            tpriv := jsonb_set(tpriv, '{offer}', tpriv->'novas'->idx);
            tpriv := jsonb_set(tpriv, '{novas}', (tpriv->'novas') - idx);
            nova := true;
            t := jsonb_set(t, '{novasLeft}', to_jsonb(jsonb_array_length(tpriv->'novas')));
            t := jsonb_set(t, '{hand}', to_jsonb(jsonb_array_length(tpriv->'hand')));
          end if;
          t := jsonb_set(t, '{ranges,shield}', public.g2__win(0, coalesce((b->>'shield_range')::int, 40)));
          pub := jsonb_set(pub, array['players', tgt], t);
          pub := public.g2__fx(pub, jsonb_build_object('kind', 'block', 'at', jsonb_build_object('player', tgt)));
          pub := public.g2__log(pub, (t->>'name') || '''s shield blocks the attack' || case when nova then ' and gives them a Nova!' else '!' end);
          res := jsonb_build_object('blocked', true, 'nova', nova);
        else
          amt := greatest(0, round(coalesce((op->>'amount')::numeric, 0))::int);
          gain := public.g2__round(amt * coalesce((b->>'shield_per_damage')::numeric, 5)
            * case when (pub->'modifier'->>'round')::int = (pub->>'round')::int then coalesce((pub->'modifier'->>'shield')::numeric, 1) else 1 end, b->>'rounding');
          gain := least(100, (tpriv->>'shield')::int + gain) - (tpriv->>'shield')::int;
          tpriv := jsonb_set(tpriv, '{shield}', to_jsonb((tpriv->>'shield')::int + gain));
          t := jsonb_set(t, '{hp}', to_jsonb((t->>'hp')::int - amt));
          t := jsonb_set(t, '{ranges,shield}', public.g2__win((tpriv->>'shield')::int, coalesce((b->>'shield_range')::int, 40)));
          pub := public.g2__fx(pub, jsonb_build_object('kind', 'num', 'at', jsonb_build_object('player', tgt), 'text', '-' || amt));
          pub := public.g2__log(pub, (t->>'name') || ' takes ' || amt || ' damage' || coalesce(' from ' || (op->>'source'), '')
            || ' (HP ' || greatest(0, (t->>'hp')::int) || ') and gains ' || gain || '% Shield.');
          if (t->>'hp')::int <= 0 then
            t := jsonb_set(jsonb_set(t, '{hp}', '0'), '{out}', 'true');
            for u in select x from jsonb_array_elements_text((t->'units') || coalesce(t->'forge', '[]') || (t->'artifacts')) x loop
              if (m.defs->(pub->'cards'->u->>'def')->>'card_type') = 'token' then
                pub := jsonb_set(pub, '{cards}', (pub->'cards') - u);
              else
                t := jsonb_set(t, '{discard}', (t->'discard') || to_jsonb(u));
                pub := jsonb_set(pub, array['cards', u], (pub->'cards'->u) - 'str' - 'max' - 'temp' - 'exhausted' - 'fade' - 'rogueOffer');
              end if;
            end loop;
            t := jsonb_set(jsonb_set(jsonb_set(t, '{units}', '[]'), '{artifacts}', '[]'), '{forge}', '[]');
            -- Upgrades and Downgrades on their base go to their owners' discard piles.
            for u in select x from jsonb_array_elements_text(coalesce(t->'effects', '[]')) x loop
              eowner := pub->'cards'->u->>'owner';
              pub := jsonb_set(pub, array['cards', u], (pub->'cards'->u) - 'base' - 'fade' - 'exhausted');
              if eowner is null or eowner = tgt or pub->'players'->eowner is null then
                t := jsonb_set(t, '{discard}', (t->'discard') || to_jsonb(u));
              else
                pub := jsonb_set(pub, array['players', eowner, 'discard'], (pub->'players'->eowner->'discard') || to_jsonb(u));
              end if;
            end loop;
            t := jsonb_set(t, '{effects}', '[]');
            if jsonb_typeof(tpriv->'hidden') = 'string' then
              u := tpriv->>'hidden';
              pub := jsonb_set(pub, array['cards', u], jsonb_build_object('uid', u, 'def', tpriv->'cards'->u, 'owner', tgt));
              t := jsonb_set(jsonb_set(t, '{discard}', (t->'discard') || to_jsonb(u)), '{hidden}', 'false');
              tpriv := jsonb_set(jsonb_set(tpriv, '{cards}', (tpriv->'cards') - u), '{hidden}', 'null');
            end if;
            pub := public.g2__log(pub, (t->>'name') || '''s Pilot is down!');
            pub := public.g2__fx(pub, jsonb_build_object('kind', 'down', 'at', jsonb_build_object('player', tgt)));
          end if;
          pub := jsonb_set(pub, array['players', tgt], t);
          if (t->>'out')::boolean and pub->>'status' = 'playing' then
            select coalesce(jsonb_agg(p.key), '[]') into alive from jsonb_each(pub->'players') p where (p.value->>'out')::boolean is not true;
            if jsonb_array_length(alive) <= 1 then
              pub := jsonb_set(jsonb_set(pub, '{status}', '"over"'), '{winner}', coalesce(alive->0, 'null'));
              pub := public.g2__log(pub, coalesce((pub->'players'->(alive->>0)->>'name') || ' wins the match!', 'The match is over.'));
            end if;
          end if;
          res := jsonb_build_object('blocked', false, 'damage', amt);
        end if;
        if tgt = me::text then mypriv := tpriv;
        else update public.g2_match_private set state = tpriv where match_id = p_match and player = tgt::uuid; end if;
      end if;

    when 'discard' then
      tgt := op->>'target';
      t := pub->'players'->tgt;
      if t is null then res := '{"skipped": true}';
      else
        if tgt = me::text then tpriv := mypriv;
        else select state into tpriv from public.g2_match_private where match_id = p_match and player = tgt::uuid for update; end if;
        names := ''; got := 0;
        for k in 1..greatest(1, coalesce((op->>'n')::int, 1)) loop
          exit when jsonb_array_length(tpriv->'hand') = 0;
          idx := floor(random() * jsonb_array_length(tpriv->'hand'))::int;
          u := tpriv->'hand'->>idx;
          def := tpriv->'cards'->>u;
          tpriv := jsonb_set(jsonb_set(tpriv, '{hand}', (tpriv->'hand') - idx), '{cards}', (tpriv->'cards') - u);
          pub := jsonb_set(pub, array['cards', u], jsonb_build_object('uid', u, 'def', def, 'owner', tgt));
          t := jsonb_set(t, '{discard}', (t->'discard') || to_jsonb(u));
          names := names || case when got = 0 then '' else ', ' end || coalesce(m.defs->def->>'name', 'a card');
          got := got + 1;
        end loop;
        t := jsonb_set(t, '{hand}', to_jsonb(jsonb_array_length(tpriv->'hand')));
        pub := jsonb_set(pub, array['players', tgt], t);
        pub := public.g2__log(pub, case when got > 0 then (t->>'name') || ' discards ' || names || coalesce(' (' || (op->>'source') || ')', '') || '.'
          else (t->>'name') || ' has no cards to discard.' end);
        if tgt = me::text then mypriv := tpriv;
        else update public.g2_match_private set state = tpriv where match_id = p_match and player = tgt::uuid; end if;
        res := jsonb_build_object('discarded', got);
      end if;

    when 'shop_deck' then
      -- The Shop shows you random cards from your own deck (only you see which).
      deckarr := s.decks->(me::text);
      for k in select (x #>> '{}')::int from jsonb_array_elements(coalesce(op->'slots', '[]')) x loop
        continue when mypriv->'shop'->'offers'->k is null;
        if jsonb_array_length(deckarr) = 0 then
          mypriv := jsonb_set(mypriv, array['shop', 'offers', k::text], (mypriv->'shop'->'offers'->k) || '{"empty": true, "name": "Your deck is empty"}'::jsonb);
        else
          u := deckarr->>floor(random() * jsonb_array_length(deckarr))::int;
          mypriv := jsonb_set(mypriv, array['shop', 'offers', k::text], (mypriv->'shop'->'offers'->k)
            || jsonb_build_object('uid', u, 'def', s.cards->u, 'name', coalesce(m.defs->(s.cards->>u)->>'name', 'A card')));
        end if;
      end loop;
      res := '{"ok": true}';

    when 'take' then
      u := op->>'uid';
      deckarr := s.decks->(me::text);
      if deckarr @> jsonb_build_array(u) then
        s.decks := jsonb_set(s.decks, array[me::text], public.g2__without(deckarr, to_jsonb(u)));
        mypriv := jsonb_set(mypriv, '{hand}', (mypriv->'hand') || to_jsonb(u));
        mypriv := jsonb_set(mypriv, '{cards}', (mypriv->'cards') || jsonb_build_object(u, s.cards->u));
        s.cards := s.cards - u;
        pub := jsonb_set(pub, array['players', me::text, 'hand'], to_jsonb(jsonb_array_length(mypriv->'hand')));
        pub := jsonb_set(pub, array['players', me::text, 'deck'], to_jsonb(jsonb_array_length(s.decks->(me::text))));
        res := '{"taken": true}';
      else
        res := '{"taken": false}';
      end if;

    else
      res := '{"error": "unknown op"}';
    end case;
    results := results || jsonb_build_array(res);
  end loop;

  update public.g2_match_private set state = mypriv where match_id = p_match and player = me;
  update public.g2_match_secret set decks = s.decks, shared = s.shared, cards = s.cards where match_id = p_match;
  update public.g2_matches set state = pub, version = m.version + 1, status = coalesce(pub->>'status', status), updated_at = now() where id = p_match;
  return jsonb_build_object('version', m.version + 1, 'results', results);
end $$;

-- Only signed-in players call these; the helpers stay internal.
revoke all on function public.g2__first_nova(jsonb) from public, anon, authenticated;
revoke all on function public.g2_join_room(uuid, uuid), public.g2_leave_room(uuid), public.g2_start_room(uuid, jsonb),
  public.g2_act(uuid, int, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.g2_join_room(uuid, uuid), public.g2_leave_room(uuid), public.g2_start_room(uuid, jsonb),
  public.g2_act(uuid, int, jsonb, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Live updates (Supabase Realtime) for rooms, matches and your hand.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['g2_rooms', 'g2_matches', 'g2_match_private'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 8. Shared notes: the Requests page (one text box everyone can edit,
--    for asking which cards should be automated next).
--    The database stamps who saved and counts versions, so two friends
--    saving at once can't silently overwrite each other.
-- ---------------------------------------------------------------------
create table if not exists public.g2_notes (
  id text primary key check (id ~ '^[a-z_]{1,40}$'),
  body text not null default '' check (char_length(body) <= 50000),
  version int not null default 1,
  updated_by uuid default auth.uid(),
  updated_name text check (char_length(updated_name) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.g2_notes enable row level security;

drop policy if exists "friends can read g2 notes" on public.g2_notes;
create policy "friends can read g2 notes" on public.g2_notes
  for select using (public.is_allowed());
drop policy if exists "friends add g2 notes" on public.g2_notes;
create policy "friends add g2 notes" on public.g2_notes
  for insert with check (public.is_allowed());
drop policy if exists "friends edit g2 notes" on public.g2_notes;
create policy "friends edit g2 notes" on public.g2_notes
  for update using (public.is_allowed()) with check (public.is_allowed());
drop policy if exists "admins delete g2 notes" on public.g2_notes;
create policy "admins delete g2 notes" on public.g2_notes
  for delete using (public.is_admin());

create or replace function public.g2__note_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.version := old.version + 1; else new.version := 1; end if;
  return new;
end $$;
revoke all on function public.g2__note_stamp() from public, anon, authenticated;
drop trigger if exists g2_notes_stamp on public.g2_notes;
create trigger g2_notes_stamp before insert or update on public.g2_notes
  for each row execute function public.g2__note_stamp();
