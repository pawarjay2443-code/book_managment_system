-- =============================================================================
-- Lalit Publication - Book Management & Billing ERP
-- Migration: 0003_other_income.sql
-- Adds independent Other Income Management table, indexes, trigger & RLS
-- Does NOT modify or delete any existing tables or records.
-- =============================================================================

create table if not exists public.other_income (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source text not null check (
    source in (
      'instagram',
      'facebook',
      'youtube',
      'sponsorship',
      'affiliate_marketing',
      'online_promotion',
      'other'
    )
  ),
  custom_source text not null default '',
  amount numeric(12, 2) not null check (amount > 0),
  income_date date not null default current_date,
  payment_method text not null default 'upi' check (
    payment_method in ('upi', 'bank_transfer', 'cash', 'other')
  ),
  transaction_id text not null default '',
  description text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_other_income_date on public.other_income (income_date desc);
create index if not exists idx_other_income_source on public.other_income (source);
create index if not exists idx_other_income_payment_method on public.other_income (payment_method);

drop trigger if exists trg_other_income_updated_at on public.other_income;
create trigger trg_other_income_updated_at
  before update on public.other_income
  for each row execute function public.set_updated_at();

alter table public.other_income enable row level security;

drop policy if exists "erp_select_other_income" on public.other_income;
drop policy if exists "erp_insert_other_income" on public.other_income;
drop policy if exists "erp_update_other_income" on public.other_income;
drop policy if exists "erp_delete_other_income" on public.other_income;

create policy "erp_select_other_income"
  on public.other_income for select
  using (public.is_erp_user());

create policy "erp_insert_other_income"
  on public.other_income for insert
  with check (public.is_erp_user());

create policy "erp_update_other_income"
  on public.other_income for update
  using (public.is_erp_user())
  with check (public.is_erp_user());

create policy "erp_delete_other_income"
  on public.other_income for delete
  using (public.is_admin());
