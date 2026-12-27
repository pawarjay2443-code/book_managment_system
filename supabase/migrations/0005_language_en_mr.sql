-- =============================================================================
-- Lalit Publication - Book Management & Billing ERP
-- Migration: 0005_language_en_mr.sql
-- Safe upgrade script for databases that previously ran 0004 with ('en', 'hi').
-- Converts any 'hi' preference to 'en' and restricts options to ('en', 'mr').
-- =============================================================================

alter table public.profiles
  add column if not exists preferred_language text not null default 'en',
  add column if not exists language_selected boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_preferred_language_check;

update public.profiles
  set preferred_language = 'en'
  where preferred_language not in ('en', 'mr');

alter table public.profiles
  add constraint profiles_preferred_language_check
  check (preferred_language in ('en', 'mr'));
