-- =====================================================================
-- Cosmic Convergence — update 02: card automation
-- Run once in Supabase → SQL Editor → New query → Run.
-- Needed if you ran g2-schema.sql before this update. Safe to run again.
-- =====================================================================
alter table public.g2_cards add column if not exists auto jsonb not null default '[]';
alter table public.g2_cards drop constraint if exists g2_cards_auto_check;
alter table public.g2_cards add constraint g2_cards_auto_check
  check (jsonb_typeof(auto) = 'array' and jsonb_array_length(auto) <= 8);
