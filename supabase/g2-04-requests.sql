-- =====================================================================
-- Cosmic Convergence — update 04: the Requests page (a shared text box
-- where friends list cards they'd like automated).
-- Run once in Supabase → SQL Editor → New query → Run. Safe to run again.
-- Needs g2-schema.sql first. (g2-schema.sql also contains this, so a
-- fresh setup only needs g2-schema.sql.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Shared notes: the Requests page (one text box everyone can edit,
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
