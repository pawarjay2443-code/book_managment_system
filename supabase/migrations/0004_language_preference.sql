-- =============================================================================
-- Lalit Publication - Book Management & Billing ERP
-- Migration: 0004_language_preference.sql
-- Adds per-user language preference ('en' default, 'mr' Marathi) to public.profiles
-- Does NOT modify or delete any existing business tables or records.
-- =============================================================================

alter table public.profiles
  add column if not exists preferred_language text not null default 'en',
  add column if not exists language_selected boolean not null default false;

-- Safely update any existing constraint or 'hi' rows if migrating from an earlier draft
update public.profiles
  set preferred_language = 'en'
  where preferred_language not in ('en', 'mr');

alter table public.profiles
  drop constraint if exists profiles_preferred_language_check;

alter table public.profiles
  add constraint profiles_preferred_language_check
  check (preferred_language in ('en', 'mr'));
