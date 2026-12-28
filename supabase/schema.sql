-- =============================================================================
-- Lalit Publication - Book Management & Billing ERP
-- Complete PostgreSQL Schema, RLS Policies, Storage Buckets & Atomic RPCs
-- Migration: 0001_init_erp.sql
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Helper Functions
-- -----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

-- Profiles (linked to Supabase Auth users; ready for future staff roles)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null,
  role text not null default 'admin' check (role in ('admin', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper: check if caller is an active ERP user (admin or staff)
create or replace function public.is_erp_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active = true
      and role in ('admin', 'staff')
  );
$$;

-- Helper: check if caller is an active admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active = true
      and role = 'admin'
  );
$$;

-- Trigger: auto-create profile on Supabase Auth signup (first user = admin)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if exists (select 1 from public.profiles limit 1) then
    v_role := 'staff';
  else
    v_role := 'admin';
  end if;

  insert into public.profiles (id, full_name, email, role, is_active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    v_role,
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Publication Settings (singleton table)
create table if not exists public.publication_settings (
  id integer primary key default 1 check (id = 1),
  publication_name text not null default 'Lalit Publication',
  tagline text default 'Books & Educational Publishing',
  logo_url text,
  signature_url text,
  qr_code_url text,
  address text default '',
  mobile text default '',
  email text default '',
  website text default '',
  gst_number text default '',
  gst_enabled boolean not null default false,
  default_gst_percent numeric(5, 2) not null default 0 check (default_gst_percent >= 0 and default_gst_percent <= 100),
  bank_name text default '',
  account_holder_name text default 'Lalit Publication',
  account_number text default '',
  ifsc_code text default '',
  upi_id text default '',
  invoice_prefix text not null default 'LP',
  invoice_number_format text not null default '{PREFIX}-{YYYY}-{SEQ}',
  next_invoice_seq integer not null default 1 check (next_invoice_seq >= 1),
  next_purchase_seq integer not null default 1 check (next_purchase_seq >= 1),
  next_payment_seq integer not null default 1 check (next_payment_seq >= 1),
  next_expense_seq integer not null default 1 check (next_expense_seq >= 1),
  next_return_seq integer not null default 1 check (next_return_seq >= 1),
  default_discount_percent numeric(5, 2) not null default 0 check (default_discount_percent >= 0 and default_discount_percent <= 100),
  default_royalty_percent numeric(5, 2) not null default 10 check (default_royalty_percent >= 0 and default_royalty_percent <= 100),
  default_payment_terms text default 'Payment is due within 30 days from invoice date. Goods once sold will not be taken back without prior approval.',
  invoice_footer text default 'Thank you for your business with Lalit Publication!',
  low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_publication_settings_updated_at
  before update on public.publication_settings
  for each row execute function public.set_updated_at();

insert into public.publication_settings (id, publication_name)
values (1, 'Lalit Publication')
on conflict (id) do nothing;

-- Authors
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mobile text default '',
  email text default '',
  address text default '',
  bank_details text default '',
  default_royalty_percent numeric(5, 2) not null default 10 check (default_royalty_percent >= 0 and default_royalty_percent <= 100),
  notes text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_authors_name on public.authors (name);
create trigger trg_authors_updated_at
  before update on public.authors
  for each row execute function public.set_updated_at();

-- Books (SINGLE SOURCE OF TRUTH)
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author_id uuid not null references public.authors (id) on delete restrict,
  isbn text unique,
  category text not null default 'General',
  cover_url text,
  mrp numeric(12, 2) not null check (mrp >= 0),
  printing_cost numeric(12, 2) not null default 0 check (printing_cost >= 0),
  royalty_percent numeric(5, 2) not null default 10 check (royalty_percent >= 0 and royalty_percent <= 100),
  opening_stock integer not null default 0 check (opening_stock >= 0),
  current_stock integer not null default 0 check (current_stock >= 0),
  total_sold integer not null default 0 check (total_sold >= 0),
  low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0),
  description text default '',
  publication_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_books_title on public.books (title);
create index if not exists idx_books_author on public.books (author_id);
create index if not exists idx_books_category on public.books (category);
create index if not exists idx_books_stock on public.books (current_stock);
create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

-- Parties (Customers / Bookstores / Distributors)
create table if not exists public.parties (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  party_type text not null default 'wholesale' check (party_type in ('retail', 'wholesale')),
  contact_number text default '',
  email text default '',
  address text default '',
  gst_number text default '',
  opening_balance numeric(12, 2) not null default 0,
  notes text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_parties_name on public.parties (name);
create trigger trg_parties_updated_at
  before update on public.parties
  for each row execute function public.set_updated_at();

-- Suppliers (Printers / Paper Vendors)
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_number text default '',
  email text default '',
  address text default '',
  gst_number text default '',
  opening_balance numeric(12, 2) not null default 0,
  notes text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_suppliers_name on public.suppliers (name);
create trigger trg_suppliers_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

-- Purchase Entries (Printing batches)
create table if not exists public.purchase_entries (
  id uuid primary key default gen_random_uuid(),
  purchase_number text not null unique,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  purchase_date date not null default current_date,
  total_cost numeric(12, 2) not null default 0 check (total_cost >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  balance_amount numeric(12, 2) not null default 0,
  payment_status text not null default 'pending' check (payment_status in ('paid', 'partial', 'pending')),
  status text not null default 'confirmed' check (status in ('draft', 'confirmed', 'cancelled')),
  notes text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_purchase_entries_date on public.purchase_entries (purchase_date desc);
create index if not exists idx_purchase_entries_supplier on public.purchase_entries (supplier_id);
create trigger trg_purchase_entries_updated_at
  before update on public.purchase_entries
  for each row execute function public.set_updated_at();

-- Purchase Items (per-batch printing cost history)
create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_entry_id uuid not null references public.purchase_entries (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete restrict,
  book_title text not null,
  quantity integer not null check (quantity > 0),
  printing_cost_per_copy numeric(12, 2) not null check (printing_cost_per_copy >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_purchase_items_entry on public.purchase_items (purchase_entry_id);
create index if not exists idx_purchase_items_book on public.purchase_items (book_id);

-- Invoices
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  invoice_type text not null default 'wholesale' check (invoice_type in ('retail', 'wholesale')),
  party_id uuid references public.parties (id) on delete restrict,
  customer_name text not null,
  customer_address text default '',
  customer_mobile text default '',
  customer_gst text default '',
  invoice_date date not null default current_date,
  due_date date,
  status text not null default 'confirmed' check (status in ('draft', 'confirmed', 'cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('paid', 'partial', 'unpaid')),
  payment_method text default 'cash' check (payment_method in ('cash', 'upi', 'bank_transfer', 'cheque')),
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  taxable_amount numeric(12, 2) not null default 0 check (taxable_amount >= 0),
  gst_enabled boolean not null default false,
  gst_percent numeric(5, 2) not null default 0 check (gst_percent >= 0 and gst_percent <= 100),
  gst_amount numeric(12, 2) not null default 0 check (gst_amount >= 0),
  grand_total numeric(12, 2) not null default 0 check (grand_total >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  balance_amount numeric(12, 2) not null default 0,
  total_mrp_value numeric(12, 2) not null default 0,
  total_printing_cost numeric(12, 2) not null default 0,
  total_royalty numeric(12, 2) not null default 0,
  notes text default '',
  terms text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_invoices_date on public.invoices (invoice_date desc);
create index if not exists idx_invoices_party on public.invoices (party_id);
create index if not exists idx_invoices_status on public.invoices (status);
create index if not exists idx_invoices_payment_status on public.invoices (payment_status);
create trigger trg_invoices_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

-- Invoice Items (stores historical snapshot so edits to books never alter old invoices)
create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete restrict,
  book_title text not null,
  author_id uuid references public.authors (id) on delete set null,
  author_name text not null,
  isbn text default '',
  category text default '',
  cover_url text,
  quantity integer not null check (quantity > 0),
  mrp numeric(12, 2) not null check (mrp >= 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  final_unit_price numeric(12, 2) not null check (final_unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  printing_cost_per_copy numeric(12, 2) not null default 0 check (printing_cost_per_copy >= 0),
  total_printing_cost numeric(12, 2) not null default 0 check (total_printing_cost >= 0),
  royalty_percent numeric(5, 2) not null default 10 check (royalty_percent >= 0 and royalty_percent <= 100),
  royalty_amount numeric(12, 2) not null default 0 check (royalty_amount >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_invoice_items_invoice on public.invoice_items (invoice_id);
create index if not exists idx_invoice_items_book on public.invoice_items (book_id);
create index if not exists idx_invoice_items_author on public.invoice_items (author_id);

-- Book Returns (Verified returns restore stock & reverse royalty/cost)
create table if not exists public.book_returns (
  id uuid primary key default gen_random_uuid(),
  return_number text not null unique,
  invoice_id uuid references public.invoices (id) on delete set null,
  party_id uuid references public.parties (id) on delete set null,
  book_id uuid not null references public.books (id) on delete restrict,
  book_title text not null,
  author_id uuid references public.authors (id) on delete set null,
  quantity integer not null check (quantity > 0),
  mrp numeric(12, 2) not null default 0,
  unit_price numeric(12, 2) not null default 0,
  refund_amount numeric(12, 2) not null default 0,
  printing_cost_reversal numeric(12, 2) not null default 0,
  royalty_percent numeric(5, 2) not null default 10,
  royalty_reversal numeric(12, 2) not null default 0,
  return_date date not null default current_date,
  reason text default '',
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  verified_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_book_returns_book on public.book_returns (book_id);
create index if not exists idx_book_returns_status on public.book_returns (status);

-- Stock Movements (Immutable audit ledger)
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  movement_type text not null check (
    movement_type in (
      'opening',
      'purchase',
      'sale',
      'sale_edit_reversal',
      'sale_cancel_restore',
      'purchase_cancel_reversal',
      'return',
      'adjustment'
    )
  ),
  quantity_change integer not null,
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  reference_type text,
  reference_id uuid,
  unit_cost numeric(12, 2),
  notes text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_book on public.stock_movements (book_id, created_at desc);
create index if not exists idx_stock_movements_created on public.stock_movements (created_at desc);

-- Author Royalties (Ledger: positive for earned, negative for reversals)
create table if not exists public.author_royalties (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.authors (id) on delete restrict,
  book_id uuid references public.books (id) on delete set null,
  invoice_id uuid references public.invoices (id) on delete set null,
  invoice_item_id uuid references public.invoice_items (id) on delete set null,
  return_id uuid references public.book_returns (id) on delete set null,
  entry_type text not null check (entry_type in ('earned', 'reversal', 'adjustment')),
  quantity integer not null,
  mrp numeric(12, 2) not null default 0,
  gross_mrp_sales numeric(12, 2) not null default 0,
  royalty_percent numeric(5, 2) not null default 10,
  royalty_amount numeric(12, 2) not null,
  notes text default '',
  transaction_date date not null default current_date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_author_royalties_author on public.author_royalties (author_id, transaction_date desc);
create index if not exists idx_author_royalties_invoice on public.author_royalties (invoice_id);
create index if not exists idx_author_royalties_book on public.author_royalties (book_id);

-- Payments (Customer Receipts, Author Royalty Payments, Supplier Payments)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_number text not null unique,
  payment_type text not null check (payment_type in ('customer_receipt', 'author_royalty', 'supplier_payment')),
  party_id uuid references public.parties (id) on delete set null,
  author_id uuid references public.authors (id) on delete set null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  invoice_id uuid references public.invoices (id) on delete set null,
  purchase_entry_id uuid references public.purchase_entries (id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi', 'bank_transfer', 'cheque')),
  reference_number text default '',
  notes text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_date on public.payments (payment_date desc);
create index if not exists idx_payments_type on public.payments (payment_type);
create index if not exists idx_payments_party on public.payments (party_id);
create index if not exists idx_payments_author on public.payments (author_id);
create index if not exists idx_payments_supplier on public.payments (supplier_id);
create index if not exists idx_payments_invoice on public.payments (invoice_id);

-- Expenses (Other operating expenses; printing cost & royalties tracked separately)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_number text not null unique,
  expense_date date not null default current_date,
  category text not null check (category in ('transport', 'packaging', 'marketing', 'courier', 'other')),
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'upi', 'bank_transfer', 'cheque')),
  vendor_name text default '',
  reference_number text default '',
  description text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_expenses_date on public.expenses (expense_date desc);
create index if not exists idx_expenses_category on public.expenses (category);
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Atomic RPC Functions (Server-side validation + transactional integrity)
-- -----------------------------------------------------------------------------

-- Sequence generator helper (internal)
create or replace function public.generate_doc_number(p_doc_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.publication_settings%rowtype;
  v_seq integer;
  v_year text := to_char(current_date, 'YYYY');
  v_result text;
begin
  select * into v_settings
  from public.publication_settings
  where id = 1
  for update;

  if not found then
    insert into public.publication_settings (id, publication_name)
    values (1, 'Lalit Publication')
    returning * into v_settings;
  end if;

  if p_doc_type = 'invoice' then
    v_seq := v_settings.next_invoice_seq;
    update public.publication_settings set next_invoice_seq = v_seq + 1 where id = 1;
    v_result := replace(
      replace(
        replace(v_settings.invoice_number_format, '{PREFIX}', v_settings.invoice_prefix),
        '{YYYY}', v_year
      ),
      '{SEQ}', lpad(v_seq::text, 4, '0')
    );
  elsif p_doc_type = 'purchase' then
    v_seq := v_settings.next_purchase_seq;
    update public.publication_settings set next_purchase_seq = v_seq + 1 where id = 1;
    v_result := 'PUR-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'payment' then
    v_seq := v_settings.next_payment_seq;
    update public.publication_settings set next_payment_seq = v_seq + 1 where id = 1;
    v_result := 'PAY-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'expense' then
    v_seq := v_settings.next_expense_seq;
    update public.publication_settings set next_expense_seq = v_seq + 1 where id = 1;
    v_result := 'EXP-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'return' then
    v_seq := v_settings.next_return_seq;
    update public.publication_settings set next_return_seq = v_seq + 1 where id = 1;
    v_result := 'RET-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  else
    raise exception 'Unknown document type: %', p_doc_type;
  end if;

  return v_result;
end;
$$;

-- Create book with opening stock movement atomically
create or replace function public.create_book_with_opening_stock(
  p_title text,
  p_author_id uuid,
  p_isbn text default null,
  p_category text default 'General',
  p_cover_url text default null,
  p_mrp numeric default 0,
  p_printing_cost numeric default 0,
  p_royalty_percent numeric default 10,
  p_opening_stock integer default 0,
  p_low_stock_threshold integer default 10,
  p_description text default '',
  p_publication_date date default null
)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books%rowtype;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if p_opening_stock < 0 then
    raise exception 'Opening stock cannot be negative';
  end if;
  if p_mrp < 0 or p_printing_cost < 0 then
    raise exception 'MRP and printing cost cannot be negative';
  end if;

  insert into public.books (
    title, author_id, isbn, category, cover_url,
    mrp, printing_cost, royalty_percent,
    opening_stock, current_stock, total_sold,
    low_stock_threshold, description, publication_date
  ) values (
    trim(p_title),
    p_author_id,
    nullif(trim(coalesce(p_isbn, '')), ''),
    coalesce(nullif(trim(p_category), ''), 'General'),
    p_cover_url,
    p_mrp,
    p_printing_cost,
    p_royalty_percent,
    p_opening_stock,
    p_opening_stock,
    0,
    coalesce(p_low_stock_threshold, 10),
    coalesce(p_description, ''),
    p_publication_date
  )
  returning * into v_book;

  if p_opening_stock > 0 then
    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'opening', p_opening_stock, 0, p_opening_stock,
      'book', v_book.id, p_printing_cost, 'Opening stock entry', auth.uid()
    );
  end if;

  return v_book;
end;
$$;

-- Manual stock adjustment atomically (never allows negative stock)
create or replace function public.adjust_book_stock(
  p_book_id uuid,
  p_quantity_change integer,
  p_notes text default ''
)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books%rowtype;
  v_new_stock integer;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if p_quantity_change = 0 then
    raise exception 'Quantity change cannot be zero';
  end if;

  select * into v_book from public.books where id = p_book_id for update;
  if not found then
    raise exception 'Book not found';
  end if;

  v_new_stock := v_book.current_stock + p_quantity_change;
  if v_new_stock < 0 then
    raise exception 'Stock cannot become negative. Available: %, requested change: %', v_book.current_stock, p_quantity_change;
  end if;

  update public.books
  set current_stock = v_new_stock
  where id = p_book_id
  returning * into v_book;

  insert into public.stock_movements (
    book_id, movement_type, quantity_change, stock_before, stock_after,
    reference_type, reference_id, unit_cost, notes, created_by
  ) values (
    v_book.id, 'adjustment', p_quantity_change, v_new_stock - p_quantity_change, v_new_stock,
    'adjustment', v_book.id, v_book.printing_cost, coalesce(p_notes, 'Manual stock adjustment'), auth.uid()
  );

  return v_book;
end;
$$;

-- Create Purchase Entry atomically (increases book stock & writes movements)
create or replace function public.create_purchase_entry(
  p_supplier_id uuid,
  p_purchase_date date,
  p_items jsonb,
  p_paid_amount numeric default 0,
  p_payment_method text default 'bank_transfer',
  p_notes text default '',
  p_update_book_cost boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase_id uuid;
  v_purchase_number text;
  v_item jsonb;
  v_book public.books%rowtype;
  v_qty integer;
  v_cost numeric(12, 2);
  v_line_total numeric(12, 2);
  v_total_cost numeric(12, 2) := 0;
  v_paid numeric(12, 2) := greatest(coalesce(p_paid_amount, 0), 0);
  v_balance numeric(12, 2);
  v_payment_status text;
  v_payment_number text;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Purchase must contain at least one book item';
  end if;

  v_purchase_number := public.generate_doc_number('purchase');

  insert into public.purchase_entries (
    purchase_number, supplier_id, purchase_date,
    total_cost, paid_amount, balance_amount,
    payment_status, status, notes, created_by
  ) values (
    v_purchase_number, p_supplier_id, coalesce(p_purchase_date, current_date),
    0, 0, 0, 'pending', 'confirmed', coalesce(p_notes, ''), auth.uid()
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    v_cost := round(((v_item ->> 'printing_cost_per_copy')::numeric), 2);
    if v_qty <= 0 then
      raise exception 'Purchase item quantity must be greater than zero';
    end if;
    if v_cost < 0 then
      raise exception 'Printing cost cannot be negative';
    end if;

    select * into v_book
    from public.books
    where id = (v_item ->> 'book_id')::uuid
    for update;

    if not found then
      raise exception 'Book not found: %', v_item ->> 'book_id';
    end if;

    v_line_total := round(v_qty * v_cost, 2);
    v_total_cost := v_total_cost + v_line_total;

    insert into public.purchase_items (
      purchase_entry_id, book_id, book_title, quantity, printing_cost_per_copy, line_total
    ) values (
      v_purchase_id, v_book.id, v_book.title, v_qty, v_cost, v_line_total
    );

    update public.books
    set
      current_stock = current_stock + v_qty,
      printing_cost = case when p_update_book_cost then v_cost else printing_cost end
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'purchase', v_qty, v_book.current_stock, v_book.current_stock + v_qty,
      'purchase', v_purchase_id, v_cost, 'Purchase ' || v_purchase_number, auth.uid()
    );
  end loop;

  if v_paid > v_total_cost then
    v_paid := v_total_cost;
  end if;
  v_balance := round(v_total_cost - v_paid, 2);

  if v_balance <= 0 and v_total_cost > 0 then
    v_payment_status := 'paid';
  elsif v_paid > 0 then
    v_payment_status := 'partial';
  else
    v_payment_status := 'pending';
  end if;

  update public.purchase_entries
  set
    total_cost = v_total_cost,
    paid_amount = v_paid,
    balance_amount = v_balance,
    payment_status = v_payment_status
  where id = v_purchase_id;

  if v_paid > 0 then
    v_payment_number := public.generate_doc_number('payment');
    insert into public.payments (
      payment_number, payment_type, supplier_id, purchase_entry_id,
      amount, payment_date, payment_method, notes, created_by
    ) values (
      v_payment_number, 'supplier_payment', p_supplier_id, v_purchase_id,
      v_paid, coalesce(p_purchase_date, current_date),
      coalesce(p_payment_method, 'bank_transfer'),
      'Payment for purchase ' || v_purchase_number, auth.uid()
    );
  end if;

  return v_purchase_id;
end;
$$;

-- Cancel Purchase Entry atomically (reverses stock safely)
create or replace function public.cancel_purchase_entry(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchase_entries%rowtype;
  v_item public.purchase_items%rowtype;
  v_book public.books%rowtype;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;

  select * into v_purchase
  from public.purchase_entries
  where id = p_purchase_id
  for update;

  if not found then
    raise exception 'Purchase entry not found';
  end if;
  if v_purchase.status = 'cancelled' then
    raise exception 'Purchase entry is already cancelled';
  end if;

  for v_item in
    select * from public.purchase_items where purchase_entry_id = p_purchase_id
  loop
    select * into v_book from public.books where id = v_item.book_id for update;
    if v_book.current_stock < v_item.quantity then
      raise exception 'Cannot cancel purchase: insufficient stock for "%". Available: %, Required to reverse: %',
        v_book.title, v_book.current_stock, v_item.quantity;
    end if;

    update public.books
    set current_stock = current_stock - v_item.quantity
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'purchase_cancel_reversal', -v_item.quantity,
      v_book.current_stock, v_book.current_stock - v_item.quantity,
      'purchase', p_purchase_id, v_item.printing_cost_per_copy,
      'Cancelled purchase ' || v_purchase.purchase_number, auth.uid()
    );
  end loop;

  update public.purchase_entries
  set status = 'cancelled', balance_amount = 0
  where id = p_purchase_id;
end;
$$;

-- Create Invoice Atomically (stock deduction + historical snapshot + MRP-based royalty)
create or replace function public.create_invoice_atomic(
  p_invoice_type text,
  p_party_id uuid,
  p_customer_name text,
  p_customer_address text default '',
  p_customer_mobile text default '',
  p_customer_gst text default '',
  p_invoice_date date default current_date,
  p_due_date date default null,
  p_payment_method text default 'cash',
  p_gst_enabled boolean default false,
  p_gst_percent numeric default 0,
  p_paid_amount numeric default 0,
  p_notes text default '',
  p_terms text default '',
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice_id uuid;
  v_invoice_number text;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_invoice_item_id uuid;

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_taxable numeric(12, 2) := 0;
  v_gst_pct numeric(5, 2) := case when coalesce(p_gst_enabled, false) then greatest(least(coalesce(p_gst_percent, 0), 100), 0) else 0 end;
  v_gst_amt numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
  v_overall_disc_pct numeric(5, 2) := 0;
  v_paid numeric(12, 2) := greatest(coalesce(p_paid_amount, 0), 0);
  v_balance numeric(12, 2) := 0;
  v_payment_status text := 'unpaid';
  v_payment_number text;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Invoice must contain at least one book item';
  end if;
  if trim(coalesce(p_customer_name, '')) = '' then
    raise exception 'Customer / Party name is required';
  end if;

  v_invoice_number := public.generate_doc_number('invoice');

  insert into public.invoices (
    invoice_number, invoice_type, party_id,
    customer_name, customer_address, customer_mobile, customer_gst,
    invoice_date, due_date, status, payment_status, payment_method,
    gst_enabled, gst_percent, notes, terms, created_by
  ) values (
    v_invoice_number,
    case when p_invoice_type in ('retail', 'wholesale') then p_invoice_type else 'wholesale' end,
    p_party_id,
    trim(p_customer_name),
    coalesce(p_customer_address, ''),
    coalesce(p_customer_mobile, ''),
    coalesce(p_customer_gst, ''),
    coalesce(p_invoice_date, current_date),
    p_due_date,
    'confirmed',
    'unpaid',
    case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else 'cash' end,
    coalesce(p_gst_enabled, false),
    v_gst_pct,
    coalesce(p_notes, ''),
    coalesce(p_terms, ''),
    auth.uid()
  )
  returning id into v_invoice_id;

  -- Process each item with row lock on book
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then
      raise exception 'Item quantity must be greater than zero';
    end if;

    select * into v_book
    from public.books
    where id = (v_item ->> 'book_id')::uuid
    for update;

    if not found then
      raise exception 'Book not found: %', v_item ->> 'book_id';
    end if;

    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %',
        v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    -- Unit price defaults to book MRP if not supplied
    v_unit_price := round(coalesce(nullif((v_item ->> 'unit_price'), '')::numeric, v_book.mrp), 2);
    v_disc_pct := round(greatest(least(coalesce(nullif((v_item ->> 'discount_percent'), '')::numeric, 0), 100), 0), 2);
    v_disc_amt := round((v_unit_price * v_qty) * (v_disc_pct / 100.0), 2);
    v_final_unit_price := round(v_unit_price * (1 - v_disc_pct / 100.0), 2);
    v_line_total := round((v_unit_price * v_qty) - v_disc_amt, 2);

    -- Internal financial calculations (MRP-based royalty BEFORE discount!)
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);
    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.invoice_items (
      invoice_id, book_id, book_title, author_id, author_name, isbn, category, cover_url,
      quantity, mrp, unit_price, discount_percent, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      v_invoice_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      coalesce(v_book.isbn, ''), v_book.category, v_book.cover_url,
      v_qty, v_book.mrp, v_unit_price, v_disc_pct, v_disc_amt, v_final_unit_price, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    )
    returning id into v_invoice_item_id;

    -- Deduct stock & increment sold atomically
    update public.books
    set
      current_stock = current_stock - v_qty,
      total_sold = total_sold + v_qty
    where id = v_book.id;

    -- Record stock movement
    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'invoice', v_invoice_id, v_book.printing_cost, 'Invoice ' || v_invoice_number, auth.uid()
    );

    -- Record author royalty ledger entry (earned)
    insert into public.author_royalties (
      author_id, book_id, invoice_id, invoice_item_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_book.author_id, v_book.id, v_invoice_id, v_invoice_item_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Earned on invoice ' || v_invoice_number, coalesce(p_invoice_date, current_date), auth.uid()
    );

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_total_discount := v_total_discount + v_disc_amt;
    v_taxable := v_taxable + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  if v_subtotal > 0 then
    v_overall_disc_pct := round((v_total_discount / v_subtotal) * 100.0, 2);
  end if;

  if coalesce(p_gst_enabled, false) then
    v_gst_amt := round(v_taxable * (v_gst_pct / 100.0), 2);
  end if;
  v_grand_total := round(v_taxable + v_gst_amt, 2);

  if v_paid > v_grand_total then
    v_paid := v_grand_total;
  end if;
  v_balance := round(v_grand_total - v_paid, 2);

  if v_balance <= 0 and v_grand_total > 0 then
    v_payment_status := 'paid';
  elsif v_paid > 0 then
    v_payment_status := 'partial';
  else
    v_payment_status := 'unpaid';
  end if;

  update public.invoices
  set
    subtotal = v_subtotal,
    discount_percent = v_overall_disc_pct,
    discount_amount = v_total_discount,
    taxable_amount = v_taxable,
    gst_amount = v_gst_amt,
    grand_total = v_grand_total,
    paid_amount = v_paid,
    balance_amount = v_balance,
    payment_status = v_payment_status,
    total_mrp_value = v_total_mrp,
    total_printing_cost = v_total_print_cost,
    total_royalty = v_total_royalty
  where id = v_invoice_id;

  -- Record initial customer receipt if paid > 0
  if v_paid > 0 then
    v_payment_number := public.generate_doc_number('payment');
    insert into public.payments (
      payment_number, payment_type, party_id, invoice_id,
      amount, payment_date, payment_method, notes, created_by
    ) values (
      v_payment_number, 'customer_receipt', p_party_id, v_invoice_id,
      v_paid, coalesce(p_invoice_date, current_date),
      case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else 'cash' end,
      'Payment received for invoice ' || v_invoice_number, auth.uid()
    );
  end if;

  return v_invoice_id;
end;
$$;

-- Update Invoice Atomically (reverses old stock & royalties cleanly before applying new ones)
create or replace function public.update_invoice_atomic(
  p_invoice_id uuid,
  p_invoice_type text,
  p_party_id uuid,
  p_customer_name text,
  p_customer_address text default '',
  p_customer_mobile text default '',
  p_customer_gst text default '',
  p_invoice_date date default current_date,
  p_due_date date default null,
  p_payment_method text default 'cash',
  p_gst_enabled boolean default false,
  p_gst_percent numeric default 0,
  p_notes text default '',
  p_terms text default '',
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_old_item public.invoice_items%rowtype;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_new_item_id uuid;

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_taxable numeric(12, 2) := 0;
  v_gst_pct numeric(5, 2) := case when coalesce(p_gst_enabled, false) then greatest(least(coalesce(p_gst_percent, 0), 100), 0) else 0 end;
  v_gst_amt numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
  v_overall_disc_pct numeric(5, 2) := 0;
  v_paid numeric(12, 2) := 0;
  v_balance numeric(12, 2) := 0;
  v_payment_status text := 'unpaid';
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Invoice must contain at least one book item';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'Cancelled invoices cannot be edited';
  end if;

  -- Step 1: Reverse old stock deductions & old royalties
  for v_old_item in select * from public.invoice_items where invoice_id = p_invoice_id
  loop
    select * into v_book from public.books where id = v_old_item.book_id for update;

    update public.books
    set
      current_stock = current_stock + v_old_item.quantity,
      total_sold = greatest(total_sold - v_old_item.quantity, 0)
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'sale_edit_reversal', v_old_item.quantity,
      v_book.current_stock, v_book.current_stock + v_old_item.quantity,
      'invoice', p_invoice_id, v_old_item.printing_cost_per_copy,
      'Edit reversal for invoice ' || v_invoice.invoice_number, auth.uid()
    );

    if v_old_item.author_id is not null then
      insert into public.author_royalties (
        author_id, book_id, invoice_id, invoice_item_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_old_item.author_id, v_old_item.book_id, p_invoice_id, null, 'reversal',
        -v_old_item.quantity, v_old_item.mrp, -(v_old_item.mrp * v_old_item.quantity),
        v_old_item.royalty_percent, -v_old_item.royalty_amount,
        'Edit reversal for invoice ' || v_invoice.invoice_number, current_date, auth.uid()
      );
    end if;
  end loop;

  -- Remove old items
  delete from public.invoice_items where invoice_id = p_invoice_id;

  -- Step 2: Apply new items, deduct stock, insert new royalties
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then
      raise exception 'Item quantity must be greater than zero';
    end if;

    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid for update;
    if not found then
      raise exception 'Book not found: %', v_item ->> 'book_id';
    end if;

    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %',
        v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    v_unit_price := round(coalesce(nullif((v_item ->> 'unit_price'), '')::numeric, v_book.mrp), 2);
    v_disc_pct := round(greatest(least(coalesce(nullif((v_item ->> 'discount_percent'), '')::numeric, 0), 100), 0), 2);
    v_disc_amt := round((v_unit_price * v_qty) * (v_disc_pct / 100.0), 2);
    v_final_unit_price := round(v_unit_price * (1 - v_disc_pct / 100.0), 2);
    v_line_total := round((v_unit_price * v_qty) - v_disc_amt, 2);

    v_line_mrp_total := round(v_book.mrp * v_qty, 2);
    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.invoice_items (
      invoice_id, book_id, book_title, author_id, author_name, isbn, category, cover_url,
      quantity, mrp, unit_price, discount_percent, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      p_invoice_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      coalesce(v_book.isbn, ''), v_book.category, v_book.cover_url,
      v_qty, v_book.mrp, v_unit_price, v_disc_pct, v_disc_amt, v_final_unit_price, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    )
    returning id into v_new_item_id;

    update public.books
    set
      current_stock = current_stock - v_qty,
      total_sold = total_sold + v_qty
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'invoice', p_invoice_id, v_book.printing_cost,
      'Updated invoice ' || v_invoice.invoice_number, auth.uid()
    );

    insert into public.author_royalties (
      author_id, book_id, invoice_id, invoice_item_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_book.author_id, v_book.id, p_invoice_id, v_new_item_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Updated invoice ' || v_invoice.invoice_number, coalesce(p_invoice_date, v_invoice.invoice_date), auth.uid()
    );

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_total_discount := v_total_discount + v_disc_amt;
    v_taxable := v_taxable + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  if v_subtotal > 0 then
    v_overall_disc_pct := round((v_total_discount / v_subtotal) * 100.0, 2);
  end if;
  if coalesce(p_gst_enabled, false) then
    v_gst_amt := round(v_taxable * (v_gst_pct / 100.0), 2);
  end if;
  v_grand_total := round(v_taxable + v_gst_amt, 2);

  select coalesce(sum(amount), 0) into v_paid
  from public.payments
  where invoice_id = p_invoice_id and payment_type = 'customer_receipt';

  v_balance := round(greatest(v_grand_total - v_paid, 0), 2);
  if v_balance <= 0 and v_grand_total > 0 then
    v_payment_status := 'paid';
  elsif v_paid > 0 then
    v_payment_status := 'partial';
  else
    v_payment_status := 'unpaid';
  end if;

  update public.invoices
  set
    invoice_type = case when p_invoice_type in ('retail', 'wholesale') then p_invoice_type else v_invoice.invoice_type end,
    party_id = p_party_id,
    customer_name = trim(p_customer_name),
    customer_address = coalesce(p_customer_address, ''),
    customer_mobile = coalesce(p_customer_mobile, ''),
    customer_gst = coalesce(p_customer_gst, ''),
    invoice_date = coalesce(p_invoice_date, v_invoice.invoice_date),
    due_date = p_due_date,
    payment_method = case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else v_invoice.payment_method end,
    gst_enabled = coalesce(p_gst_enabled, false),
    gst_percent = v_gst_pct,
    subtotal = v_subtotal,
    discount_percent = v_overall_disc_pct,
    discount_amount = v_total_discount,
    taxable_amount = v_taxable,
    gst_amount = v_gst_amt,
    grand_total = v_grand_total,
    paid_amount = v_paid,
    balance_amount = v_balance,
    payment_status = v_payment_status,
    total_mrp_value = v_total_mrp,
    total_printing_cost = v_total_print_cost,
    total_royalty = v_total_royalty,
    notes = coalesce(p_notes, ''),
    terms = coalesce(p_terms, '')
  where id = p_invoice_id;

  return p_invoice_id;
end;
$$;

-- Cancel Invoice Atomically (restores stock & reverses royalty)
create or replace function public.cancel_invoice_atomic(
  p_invoice_id uuid,
  p_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_item public.invoice_items%rowtype;
  v_book public.books%rowtype;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'Invoice is already cancelled';
  end if;

  for v_item in select * from public.invoice_items where invoice_id = p_invoice_id
  loop
    select * into v_book from public.books where id = v_item.book_id for update;

    update public.books
    set
      current_stock = current_stock + v_item.quantity,
      total_sold = greatest(total_sold - v_item.quantity, 0)
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'sale_cancel_restore', v_item.quantity,
      v_book.current_stock, v_book.current_stock + v_item.quantity,
      'invoice', p_invoice_id, v_item.printing_cost_per_copy,
      'Cancelled invoice ' || v_invoice.invoice_number || case when p_reason <> '' then ' (' || p_reason || ')' else '' end,
      auth.uid()
    );

    if v_item.author_id is not null then
      insert into public.author_royalties (
        author_id, book_id, invoice_id, invoice_item_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_item.author_id, v_item.book_id, p_invoice_id, v_item.id, 'reversal',
        -v_item.quantity, v_item.mrp, -(v_item.mrp * v_item.quantity),
        v_item.royalty_percent, -v_item.royalty_amount,
        'Cancelled invoice ' || v_invoice.invoice_number, current_date, auth.uid()
      );
    end if;
  end loop;

  update public.invoices
  set
    status = 'cancelled',
    balance_amount = 0,
    notes = case when p_reason <> '' then coalesce(notes, '') || E'\nCancelled: ' || p_reason else notes end
  where id = p_invoice_id;
end;
$$;

-- Create & optionally verify Book Return atomically
create or replace function public.create_book_return(
  p_book_id uuid,
  p_quantity integer,
  p_invoice_id uuid default null,
  p_party_id uuid default null,
  p_return_date date default current_date,
  p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books%rowtype;
  v_return_id uuid;
  v_return_number text;
  v_unit_price numeric(12, 2);
  v_refund numeric(12, 2);
  v_print_rev numeric(12, 2);
  v_royalty_rev numeric(12, 2);
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if p_quantity <= 0 then
    raise exception 'Return quantity must be greater than zero';
  end if;

  select * into v_book from public.books where id = p_book_id;
  if not found then
    raise exception 'Book not found';
  end if;

  v_return_number := public.generate_doc_number('return');
  v_unit_price := v_book.mrp;
  if p_invoice_id is not null then
    select final_unit_price into v_unit_price
    from public.invoice_items
    where invoice_id = p_invoice_id and book_id = p_book_id
    limit 1;
    v_unit_price := coalesce(v_unit_price, v_book.mrp);
  end if;

  v_refund := round(v_unit_price * p_quantity, 2);
  v_print_rev := round(v_book.printing_cost * p_quantity, 2);
  v_royalty_rev := round((v_book.mrp * p_quantity) * (v_book.royalty_percent / 100.0), 2);

  insert into public.book_returns (
    return_number, invoice_id, party_id, book_id, book_title, author_id,
    quantity, mrp, unit_price, refund_amount, printing_cost_reversal,
    royalty_percent, royalty_reversal, return_date, reason, status, created_by
  ) values (
    v_return_number, p_invoice_id, p_party_id, v_book.id, v_book.title, v_book.author_id,
    p_quantity, v_book.mrp, v_unit_price, v_refund, v_print_rev,
    v_book.royalty_percent, v_royalty_rev, coalesce(p_return_date, current_date),
    coalesce(p_reason, ''), 'pending', auth.uid()
  )
  returning id into v_return_id;

  return v_return_id;
end;
$$;

-- Verify Book Return atomically (increases stock & reverses royalty)
create or replace function public.verify_book_return_atomic(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ret public.book_returns%rowtype;
  v_book public.books%rowtype;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;

  select * into v_ret from public.book_returns where id = p_return_id for update;
  if not found then
    raise exception 'Return record not found';
  end if;
  if v_ret.status <> 'pending' then
    raise exception 'Return is already %', v_ret.status;
  end if;

  select * into v_book from public.books where id = v_ret.book_id for update;

  update public.books
  set
    current_stock = current_stock + v_ret.quantity,
    total_sold = greatest(total_sold - v_ret.quantity, 0)
  where id = v_book.id;

  insert into public.stock_movements (
    book_id, movement_type, quantity_change, stock_before, stock_after,
    reference_type, reference_id, unit_cost, notes, created_by
  ) values (
    v_book.id, 'return', v_ret.quantity,
    v_book.current_stock, v_book.current_stock + v_ret.quantity,
    'return', v_ret.id, v_book.printing_cost,
    'Verified return ' || v_ret.return_number, auth.uid()
  );

  if v_ret.author_id is not null then
    insert into public.author_royalties (
      author_id, book_id, invoice_id, return_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_ret.author_id, v_ret.book_id, v_ret.invoice_id, v_ret.id, 'reversal',
      -v_ret.quantity, v_ret.mrp, -(v_ret.mrp * v_ret.quantity),
      v_ret.royalty_percent, -v_ret.royalty_reversal,
      'Return reversal ' || v_ret.return_number, current_date, auth.uid()
    );
  end if;

  update public.book_returns
  set status = 'verified', verified_at = now()
  where id = p_return_id;
end;
$$;

-- Record Payment Atomically
create or replace function public.record_payment_atomic(
  p_payment_type text,
  p_amount numeric,
  p_payment_date date default current_date,
  p_payment_method text default 'upi',
  p_party_id uuid default null,
  p_author_id uuid default null,
  p_supplier_id uuid default null,
  p_invoice_id uuid default null,
  p_purchase_entry_id uuid default null,
  p_reference_number text default '',
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_id uuid;
  v_payment_number text;
  v_invoice public.invoices%rowtype;
  v_purchase public.purchase_entries%rowtype;
  v_sum numeric(12, 2);
  v_bal numeric(12, 2);
  v_status text;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  v_payment_number := public.generate_doc_number('payment');

  insert into public.payments (
    payment_number, payment_type, party_id, author_id, supplier_id,
    invoice_id, purchase_entry_id, amount, payment_date, payment_method,
    reference_number, notes, created_by
  ) values (
    v_payment_number, p_payment_type, p_party_id, p_author_id, p_supplier_id,
    p_invoice_id, p_purchase_entry_id, round(p_amount, 2),
    coalesce(p_payment_date, current_date), p_payment_method,
    coalesce(p_reference_number, ''), coalesce(p_notes, ''), auth.uid()
  )
  returning id into v_payment_id;

  -- Recalculate linked invoice balance
  if p_invoice_id is not null and p_payment_type = 'customer_receipt' then
    select * into v_invoice from public.invoices where id = p_invoice_id for update;
    if found and v_invoice.status <> 'cancelled' then
      select coalesce(sum(amount), 0) into v_sum
      from public.payments
      where invoice_id = p_invoice_id and payment_type = 'customer_receipt';

      v_bal := round(greatest(v_invoice.grand_total - v_sum, 0), 2);
      if v_bal <= 0 and v_invoice.grand_total > 0 then
        v_status := 'paid';
      elsif v_sum > 0 then
        v_status := 'partial';
      else
        v_status := 'unpaid';
      end if;

      update public.invoices
      set paid_amount = v_sum, balance_amount = v_bal, payment_status = v_status
      where id = p_invoice_id;
    end if;
  end if;

  -- Recalculate linked purchase balance
  if p_purchase_entry_id is not null and p_payment_type = 'supplier_payment' then
    select * into v_purchase from public.purchase_entries where id = p_purchase_entry_id for update;
    if found and v_purchase.status <> 'cancelled' then
      select coalesce(sum(amount), 0) into v_sum
      from public.payments
      where purchase_entry_id = p_purchase_entry_id and payment_type = 'supplier_payment';

      v_bal := round(greatest(v_purchase.total_cost - v_sum, 0), 2);
      if v_bal <= 0 and v_purchase.total_cost > 0 then
        v_status := 'paid';
      elsif v_sum > 0 then
        v_status := 'partial';
      else
        v_status := 'pending';
      end if;

      update public.purchase_entries
      set paid_amount = v_sum, balance_amount = v_bal, payment_status = v_status
      where id = p_purchase_entry_id;
    end if;
  end if;

  return v_payment_id;
end;
$$;

-- Delete Payment Atomically & recalculate linked invoice/purchase
create or replace function public.delete_payment_atomic(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments%rowtype;
  v_sum numeric(12, 2);
  v_bal numeric(12, 2);
  v_grand numeric(12, 2);
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found';
  end if;

  delete from public.payments where id = p_payment_id;

  if v_pay.invoice_id is not null and v_pay.payment_type = 'customer_receipt' then
    select grand_total into v_grand from public.invoices where id = v_pay.invoice_id for update;
    select coalesce(sum(amount), 0) into v_sum
    from public.payments
    where invoice_id = v_pay.invoice_id and payment_type = 'customer_receipt';

    v_bal := round(greatest(coalesce(v_grand, 0) - v_sum, 0), 2);
    update public.invoices
    set
      paid_amount = v_sum,
      balance_amount = v_bal,
      payment_status = case when v_bal <= 0 and coalesce(v_grand, 0) > 0 then 'paid' when v_sum > 0 then 'partial' else 'unpaid' end
    where id = v_pay.invoice_id;
  end if;

  if v_pay.purchase_entry_id is not null and v_pay.payment_type = 'supplier_payment' then
    select total_cost into v_grand from public.purchase_entries where id = v_pay.purchase_entry_id for update;
    select coalesce(sum(amount), 0) into v_sum
    from public.payments
    where purchase_entry_id = v_pay.purchase_entry_id and payment_type = 'supplier_payment';

    v_bal := round(greatest(coalesce(v_grand, 0) - v_sum, 0), 2);
    update public.purchase_entries
    set
      paid_amount = v_sum,
      balance_amount = v_bal,
      payment_status = case when v_bal <= 0 and coalesce(v_grand, 0) > 0 then 'paid' when v_sum > 0 then 'partial' else 'pending' end
    where id = v_pay.purchase_entry_id;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.publication_settings enable row level security;
alter table public.authors enable row level security;
alter table public.books enable row level security;
alter table public.parties enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchase_entries enable row level security;
alter table public.purchase_items enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.book_returns enable row level security;
alter table public.stock_movements enable row level security;
alter table public.author_royalties enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;

-- Profiles policies
create policy "Users can view own profile or admins view all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- Generic ERP table policies (authenticated active admin/staff users)
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'publication_settings', 'authors', 'books', 'parties', 'suppliers',
    'purchase_entries', 'purchase_items', 'invoices', 'invoice_items',
    'book_returns', 'stock_movements', 'author_royalties', 'payments', 'expenses'
  ]
  loop
    execute format('drop policy if exists "erp_select_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_insert_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_update_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_delete_%s" on public.%I', v_table, v_table);

    execute format('create policy "erp_select_%s" on public.%I for select using (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_insert_%s" on public.%I for insert with check (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_update_%s" on public.%I for update using (public.is_erp_user()) with check (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_delete_%s" on public.%I for delete using (public.is_admin())', v_table, v_table);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Supabase Storage Buckets & Policies
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('publication-assets', 'publication-assets', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('book-covers', 'book-covers', true)
on conflict (id) do nothing;

drop policy if exists "Public read publication assets" on storage.objects;
create policy "Public read publication assets"
  on storage.objects for select
  using (bucket_id in ('publication-assets', 'book-covers'));

drop policy if exists "ERP users upload assets" on storage.objects;
create policy "ERP users upload assets"
  on storage.objects for insert
  with check (bucket_id in ('publication-assets', 'book-covers') and public.is_erp_user());

drop policy if exists "ERP users update assets" on storage.objects;
create policy "ERP users update assets"
  on storage.objects for update
  using (bucket_id in ('publication-assets', 'book-covers') and public.is_erp_user());

drop policy if exists "Admin delete assets" on storage.objects;
create policy "Admin delete assets"
  on storage.objects for delete
  using (bucket_id in ('publication-assets', 'book-covers') and public.is_admin());



-- =============================================================================
-- Lalit Publication - Book Management & Billing ERP
-- Migration: 0002_quick_sales.sql
-- Adds Quick Sale Entry module (book sales without generating an invoice or PDF)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend stock_movements movement_type check constraint
-- -----------------------------------------------------------------------------

alter table public.stock_movements
  drop constraint if exists stock_movements_movement_type_check;

alter table public.stock_movements
  add constraint stock_movements_movement_type_check check (
    movement_type in (
      'opening',
      'purchase',
      'sale',
      'sale_edit_reversal',
      'sale_cancel_restore',
      'purchase_cancel_reversal',
      'quick_sale',
      'quick_sale_edit_reversal',
      'quick_sale_cancel_restore',
      'return',
      'adjustment'
    )
  );

-- -----------------------------------------------------------------------------
-- 2. Quick Sales Tables
-- -----------------------------------------------------------------------------

create table if not exists public.quick_sales (
  id uuid primary key default gen_random_uuid(),
  sale_number text unique,
  sale_date date not null default current_date,
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  total_discount numeric(12, 2) not null default 0 check (total_discount >= 0),
  grand_total numeric(12, 2) not null default 0 check (grand_total >= 0),
  payment_method text check (payment_method in ('cash', 'upi', 'bank_transfer', 'cheque')),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  total_mrp_value numeric(12, 2) not null default 0,
  total_printing_cost numeric(12, 2) not null default 0,
  total_royalty numeric(12, 2) not null default 0,
  notes text default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quick_sales_date on public.quick_sales (sale_date desc);
create index if not exists idx_quick_sales_status on public.quick_sales (status);

drop trigger if exists trg_quick_sales_updated_at on public.quick_sales;
create trigger trg_quick_sales_updated_at
  before update on public.quick_sales
  for each row execute function public.set_updated_at();

create table if not exists public.quick_sale_items (
  id uuid primary key default gen_random_uuid(),
  quick_sale_id uuid not null references public.quick_sales (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete restrict,
  book_title_snapshot text not null,
  author_id uuid references public.authors (id) on delete set null,
  author_name_snapshot text not null,
  original_mrp numeric(12, 2) not null check (original_mrp >= 0),
  quantity integer not null check (quantity > 0),
  discount_percentage numeric(5, 2) not null default 0 check (discount_percentage >= 0 and discount_percentage <= 100),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  final_unit_price numeric(12, 2) not null check (final_unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  printing_cost_per_copy numeric(12, 2) not null default 0 check (printing_cost_per_copy >= 0),
  total_printing_cost numeric(12, 2) not null default 0 check (total_printing_cost >= 0),
  royalty_percent numeric(5, 2) not null default 10 check (royalty_percent >= 0 and royalty_percent <= 100),
  royalty_amount numeric(12, 2) not null default 0 check (royalty_amount >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_quick_sale_items_sale on public.quick_sale_items (quick_sale_id);
create index if not exists idx_quick_sale_items_book on public.quick_sale_items (book_id);
create index if not exists idx_quick_sale_items_author on public.quick_sale_items (author_id);

-- -----------------------------------------------------------------------------
-- 3. Link author_royalties to quick_sales (additive nullable FK)
-- -----------------------------------------------------------------------------

alter table public.author_royalties
  add column if not exists quick_sale_id uuid references public.quick_sales (id) on delete set null;

create index if not exists idx_author_royalties_quick_sale on public.author_royalties (quick_sale_id);

-- -----------------------------------------------------------------------------
-- 4. Atomic PostgreSQL RPC Functions for Quick Sales
-- -----------------------------------------------------------------------------

create or replace function public.create_quick_sale_atomic(
  p_sale_date date default current_date,
  p_payment_method text default null,
  p_notes text default '',
  p_sale_number text default null,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Quick Sale must contain at least one book';
  end if;

  insert into public.quick_sales (
    sale_number, sale_date, payment_method, status, notes, created_by
  ) values (
    nullif(trim(coalesce(p_sale_number, '')), ''),
    coalesce(p_sale_date, current_date),
    case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else null end,
    'confirmed',
    coalesce(p_notes, ''),
    auth.uid()
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    -- Lock book row to prevent duplicate stock deduction & race conditions
    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid for update;
    if not found then
      raise exception 'Book not found in master catalog: %', v_item ->> 'book_id';
    end if;

    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %',
        v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    -- Optional final_unit_price override if user edits selling price directly; otherwise derive from MRP & discount %
    v_disc_pct := round(greatest(least(coalesce(nullif(v_item ->> 'discount_percentage', '')::numeric, 0), 100), 0), 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);

    if nullif(v_item ->> 'final_unit_price', '') is not null then
      v_final_unit := round(greatest((v_item ->> 'final_unit_price')::numeric, 0), 2);
      v_line_total := round(v_final_unit * v_qty, 2);
      v_disc_amt := round(greatest(v_line_mrp_total - v_line_total, 0), 2);
      if v_line_mrp_total > 0 then
        v_disc_pct := round(least((v_disc_amt / v_line_mrp_total) * 100.0, 100), 2);
      end if;
    else
      v_disc_amt := round(v_line_mrp_total * (v_disc_pct / 100.0), 2);
      v_final_unit := round(v_book.mrp * (1 - v_disc_pct / 100.0), 2);
      v_line_total := round(v_line_mrp_total - v_disc_amt, 2);
    end if;

    -- Author royalty ALWAYS calculated on ORIGINAL MRP before discount
    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.quick_sale_items (
      quick_sale_id, book_id, book_title_snapshot, author_id, author_name_snapshot,
      original_mrp, quantity, discount_percentage, discount_amount,
      final_unit_price, line_total, printing_cost_per_copy, total_printing_cost,
      royalty_percent, royalty_amount
    ) values (
      v_sale_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      v_book.mrp, v_qty, v_disc_pct, v_disc_amt,
      v_final_unit, v_line_total, v_book.printing_cost, v_line_print_cost,
      v_royalty_pct, v_line_royalty
    );

    -- Deduct stock & increment sold atomically
    update public.books
    set
      current_stock = current_stock - v_qty,
      total_sold = total_sold + v_qty
    where id = v_book.id;

    -- Immutable stock movement ledger entry
    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'quick_sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'quick_sale', v_sale_id, v_book.printing_cost,
      'Quick Sale' || case when nullif(trim(coalesce(p_sale_number, '')), '') is not null then ' ' || trim(p_sale_number) else '' end,
      auth.uid()
    );

    -- Author royalty ledger entry (earned)
    insert into public.author_royalties (
      author_id, book_id, quick_sale_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_book.author_id, v_book.id, v_sale_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Earned on Quick Sale' || case when nullif(trim(coalesce(p_sale_number, '')), '') is not null then ' ' || trim(p_sale_number) else '' end,
      coalesce(p_sale_date, current_date), auth.uid()
    );

    v_subtotal := v_subtotal + v_line_mrp_total;
    v_total_discount := v_total_discount + v_disc_amt;
    v_grand_total := v_grand_total + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  update public.quick_sales
  set
    subtotal = v_subtotal,
    total_discount = v_total_discount,
    grand_total = v_grand_total,
    total_mrp_value = v_total_mrp,
    total_printing_cost = v_total_print_cost,
    total_royalty = v_total_royalty
  where id = v_sale_id;

  return v_sale_id;
end;
$$;

create or replace function public.update_quick_sale_atomic(
  p_sale_id uuid,
  p_sale_date date default current_date,
  p_payment_method text default null,
  p_notes text default '',
  p_sale_number text default null,
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.quick_sales%rowtype;
  v_old_item public.quick_sale_items%rowtype;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Quick Sale must contain at least one book';
  end if;

  select * into v_sale from public.quick_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Quick Sale not found';
  end if;
  if v_sale.status = 'cancelled' then
    raise exception 'Cancelled Quick Sales cannot be edited';
  end if;

  -- Step 1: Reverse previous stock deductions & previous royalties
  for v_old_item in select * from public.quick_sale_items where quick_sale_id = p_sale_id
  loop
    select * into v_book from public.books where id = v_old_item.book_id for update;

    update public.books
    set
      current_stock = current_stock + v_old_item.quantity,
      total_sold = greatest(total_sold - v_old_item.quantity, 0)
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'quick_sale_edit_reversal', v_old_item.quantity,
      v_book.current_stock, v_book.current_stock + v_old_item.quantity,
      'quick_sale', p_sale_id, v_old_item.printing_cost_per_copy,
      'Edit reversal for Quick Sale', auth.uid()
    );

    if v_old_item.author_id is not null then
      insert into public.author_royalties (
        author_id, book_id, quick_sale_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_old_item.author_id, v_old_item.book_id, p_sale_id, 'reversal',
        -v_old_item.quantity, v_old_item.original_mrp,
        -(v_old_item.original_mrp * v_old_item.quantity),
        v_old_item.royalty_percent, -v_old_item.royalty_amount,
        'Edit reversal for Quick Sale', current_date, auth.uid()
      );
    end if;
  end loop;

  delete from public.quick_sale_items where quick_sale_id = p_sale_id;

  -- Step 2: Apply new items exactly once
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid for update;
    if not found then
      raise exception 'Book not found in master catalog: %', v_item ->> 'book_id';
    end if;

    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %',
        v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    v_disc_pct := round(greatest(least(coalesce(nullif(v_item ->> 'discount_percentage', '')::numeric, 0), 100), 0), 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);

    if nullif(v_item ->> 'final_unit_price', '') is not null then
      v_final_unit := round(greatest((v_item ->> 'final_unit_price')::numeric, 0), 2);
      v_line_total := round(v_final_unit * v_qty, 2);
      v_disc_amt := round(greatest(v_line_mrp_total - v_line_total, 0), 2);
      if v_line_mrp_total > 0 then
        v_disc_pct := round(least((v_disc_amt / v_line_mrp_total) * 100.0, 100), 2);
      end if;
    else
      v_disc_amt := round(v_line_mrp_total * (v_disc_pct / 100.0), 2);
      v_final_unit := round(v_book.mrp * (1 - v_disc_pct / 100.0), 2);
      v_line_total := round(v_line_mrp_total - v_disc_amt, 2);
    end if;

    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.quick_sale_items (
      quick_sale_id, book_id, book_title_snapshot, author_id, author_name_snapshot,
      original_mrp, quantity, discount_percentage, discount_amount,
      final_unit_price, line_total, printing_cost_per_copy, total_printing_cost,
      royalty_percent, royalty_amount
    ) values (
      p_sale_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      v_book.mrp, v_qty, v_disc_pct, v_disc_amt,
      v_final_unit, v_line_total, v_book.printing_cost, v_line_print_cost,
      v_royalty_pct, v_line_royalty
    );

    update public.books
    set
      current_stock = current_stock - v_qty,
      total_sold = total_sold + v_qty
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'quick_sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'quick_sale', p_sale_id, v_book.printing_cost,
      'Updated Quick Sale', auth.uid()
    );

    insert into public.author_royalties (
      author_id, book_id, quick_sale_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_book.author_id, v_book.id, p_sale_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Updated Quick Sale', coalesce(p_sale_date, v_sale.sale_date), auth.uid()
    );

    v_subtotal := v_subtotal + v_line_mrp_total;
    v_total_discount := v_total_discount + v_disc_amt;
    v_grand_total := v_grand_total + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  update public.quick_sales
  set
    sale_number = nullif(trim(coalesce(p_sale_number, '')), ''),
    sale_date = coalesce(p_sale_date, v_sale.sale_date),
    payment_method = case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else null end,
    subtotal = v_subtotal,
    total_discount = v_total_discount,
    grand_total = v_grand_total,
    total_mrp_value = v_total_mrp,
    total_printing_cost = v_total_print_cost,
    total_royalty = v_total_royalty,
    notes = coalesce(p_notes, '')
  where id = p_sale_id;

  return p_sale_id;
end;
$$;

create or replace function public.cancel_quick_sale_atomic(
  p_sale_id uuid,
  p_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.quick_sales%rowtype;
  v_item public.quick_sale_items%rowtype;
  v_book public.books%rowtype;
begin
  if not public.is_erp_user() then
    raise exception 'Unauthorized';
  end if;

  select * into v_sale from public.quick_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Quick Sale not found';
  end if;
  if v_sale.status = 'cancelled' then
    raise exception 'Quick Sale is already cancelled';
  end if;

  for v_item in select * from public.quick_sale_items where quick_sale_id = p_sale_id
  loop
    select * into v_book from public.books where id = v_item.book_id for update;

    update public.books
    set
      current_stock = current_stock + v_item.quantity,
      total_sold = greatest(total_sold - v_item.quantity, 0)
    where id = v_book.id;

    insert into public.stock_movements (
      book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_book.id, 'quick_sale_cancel_restore', v_item.quantity,
      v_book.current_stock, v_book.current_stock + v_item.quantity,
      'quick_sale', p_sale_id, v_item.printing_cost_per_copy,
      'Cancelled Quick Sale', auth.uid()
    );

    if v_item.author_id is not null then
      insert into public.author_royalties (
        author_id, book_id, quick_sale_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_item.author_id, v_item.book_id, p_sale_id, 'reversal',
        -v_item.quantity, v_item.original_mrp,
        -(v_item.original_mrp * v_item.quantity),
        v_item.royalty_percent, -v_item.royalty_amount,
        'Cancelled Quick Sale', current_date, auth.uid()
      );
    end if;
  end loop;

  update public.quick_sales
  set
    status = 'cancelled',
    notes = case when p_reason <> '' then coalesce(notes, '') || E'\nCancelled: ' || p_reason else notes end
  where id = p_sale_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- -----------------------------------------------------------------------------

alter table public.quick_sales enable row level security;
alter table public.quick_sale_items enable row level security;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['quick_sales', 'quick_sale_items']
  loop
    execute format('drop policy if exists "erp_select_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_insert_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_update_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_delete_%s" on public.%I', v_table, v_table);

    execute format('create policy "erp_select_%s" on public.%I for select using (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_insert_%s" on public.%I for insert with check (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_update_%s" on public.%I for update using (public.is_erp_user()) with check (public.is_erp_user())', v_table, v_table);
    execute format('create policy "erp_delete_%s" on public.%I for delete using (public.is_admin())', v_table, v_table);
  end loop;
end;
$$;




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




-- =============================================================================
-- Book Management System (Multi-Publisher SaaS)
-- Migration: 0006_multi_user_isolation.sql
--
-- Isolates EVERY publisher's data, settings, document sequences, stock,
-- royalties, and uploaded storage paths by owner_id = auth.uid().
--
-- SAFETY:
-- - Preserves ALL existing Lalit Publication data by assigning existing rows
--   to the first existing user account (earliest created_at in public.profiles).
-- - Does NOT delete or truncate any tables or rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add owner_id column to every business table & backfill existing records
-- -----------------------------------------------------------------------------

do $$
declare
  v_primary_owner uuid;
  v_table text;
  v_tables text[] := array[
    'publication_settings',
    'authors',
    'books',
    'parties',
    'suppliers',
    'purchase_entries',
    'purchase_items',
    'invoices',
    'invoice_items',
    'book_returns',
    'stock_movements',
    'author_royalties',
    'payments',
    'expenses',
    'quick_sales',
    'quick_sale_items',
    'other_income'
  ];
begin
  select id into v_primary_owner
  from public.profiles
  order by created_at asc
  limit 1;

  if v_primary_owner is null then
    select id into v_primary_owner
    from auth.users
    order by created_at asc
    limit 1;
  end if;

  foreach v_table in array v_tables
  loop
    execute format(
      'alter table public.%I add column if not exists owner_id uuid references auth.users (id) on delete cascade',
      v_table
    );

    if v_primary_owner is not null then
      execute format(
        'update public.%I set owner_id = %L where owner_id is null',
        v_table,
        v_primary_owner
      );
    end if;

    execute format(
      'alter table public.%I alter column owner_id set default auth.uid()',
      v_table
    );

    -- Only enforce NOT NULL when no orphaned rows remain
    if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = v_table) then
      continue;
    end if;
    execute format(
      'create index if not exists idx_%s_owner_id on public.%I (owner_id)',
      v_table,
      v_table
    );
  end loop;
end;
$$;

-- Enforce NOT NULL safely after backfill if a primary owner existed
do $$
declare
  v_table text;
  v_nulls integer;
  v_tables text[] := array[
    'publication_settings', 'authors', 'books', 'parties', 'suppliers',
    'purchase_entries', 'purchase_items', 'invoices', 'invoice_items',
    'book_returns', 'stock_movements', 'author_royalties', 'payments',
    'expenses', 'quick_sales', 'quick_sale_items', 'other_income'
  ];
begin
  foreach v_table in array v_tables
  loop
    execute format('select count(*) from public.%I where owner_id is null', v_table) into v_nulls;
    if v_nulls = 0 then
      execute format('alter table public.%I alter column owner_id set not null', v_table);
    end if;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Convert publication_settings from singleton (id=1) to per-user (unique owner_id)
-- -----------------------------------------------------------------------------

alter table public.publication_settings
  drop constraint if exists publication_settings_id_check;

-- Ensure id can auto-increment for new publishers
do $$
declare
  v_max_id integer;
begin
  select coalesce(max(id), 0) into v_max_id from public.publication_settings;
  create sequence if not exists public.publication_settings_id_seq;
  perform setval('public.publication_settings_id_seq', greatest(v_max_id, 1), true);
  alter table public.publication_settings
    alter column id set default nextval('public.publication_settings_id_seq');
end;
$$;

create unique index if not exists idx_publication_settings_owner_unique
  on public.publication_settings (owner_id);

-- -----------------------------------------------------------------------------
-- 3. Replace global UNIQUE constraints with per-owner composite UNIQUE indexes
-- -----------------------------------------------------------------------------

alter table public.books drop constraint if exists books_isbn_key;
create unique index if not exists idx_books_owner_isbn_unique
  on public.books (owner_id, isbn)
  where isbn is not null and isbn <> '';

alter table public.invoices drop constraint if exists invoices_invoice_number_key;
create unique index if not exists idx_invoices_owner_number_unique
  on public.invoices (owner_id, invoice_number);

alter table public.purchase_entries drop constraint if exists purchase_entries_purchase_number_key;
create unique index if not exists idx_purchase_entries_owner_number_unique
  on public.purchase_entries (owner_id, purchase_number);

alter table public.book_returns drop constraint if exists book_returns_return_number_key;
create unique index if not exists idx_book_returns_owner_number_unique
  on public.book_returns (owner_id, return_number);

alter table public.payments drop constraint if exists payments_payment_number_key;
create unique index if not exists idx_payments_owner_number_unique
  on public.payments (owner_id, payment_number);

alter table public.expenses drop constraint if exists expenses_expense_number_key;
create unique index if not exists idx_expenses_owner_number_unique
  on public.expenses (owner_id, expense_number);

alter table public.quick_sales drop constraint if exists quick_sales_sale_number_key;
create unique index if not exists idx_quick_sales_owner_number_unique
  on public.quick_sales (owner_id, sale_number)
  where sale_number is not null and sale_number <> '';

-- -----------------------------------------------------------------------------
-- 4. Update handle_new_user() trigger so each new publisher gets their own
--    admin profile AND their own isolated publication_settings row
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pub_name text;
begin
  v_pub_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'publication_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    'My Publication'
  );

  insert into public.profiles (
    id, full_name, email, role, is_active, preferred_language, language_selected
  ) values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    'admin',
    true,
    'en',
    false
  )
  on conflict (id) do nothing;

  insert into public.publication_settings (
    owner_id,
    publication_name,
    tagline,
    account_holder_name,
    invoice_prefix,
    invoice_footer
  ) values (
    new.id,
    v_pub_name,
    'Books & Publishing',
    v_pub_name,
    'INV',
    'Thank you for your business with ' || v_pub_name || '!'
  )
  on conflict (owner_id) do nothing;

  return new;
end;
$$;

-- Ensure existing profiles have a publication_settings row
insert into public.publication_settings (owner_id, publication_name, account_holder_name, invoice_prefix)
select
  p.id,
  coalesce(nullif(trim(p.full_name), ''), 'My Publication'),
  coalesce(nullif(trim(p.full_name), ''), 'My Publication'),
  'INV'
from public.profiles p
where not exists (
  select 1 from public.publication_settings s where s.owner_id = p.id
);

-- -----------------------------------------------------------------------------
-- 5. Strict Per-User Row Level Security (RLS) on ALL business tables
-- -----------------------------------------------------------------------------

do $$
declare
  v_table text;
  v_tables text[] := array[
    'publication_settings', 'authors', 'books', 'parties', 'suppliers',
    'purchase_entries', 'purchase_items', 'invoices', 'invoice_items',
    'book_returns', 'stock_movements', 'author_royalties', 'payments',
    'expenses', 'quick_sales', 'quick_sale_items', 'other_income'
  ];
begin
  foreach v_table in array v_tables
  loop
    execute format('alter table public.%I enable row level security', v_table);

    execute format('drop policy if exists "erp_select_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_insert_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_update_%s" on public.%I', v_table, v_table);
    execute format('drop policy if exists "erp_delete_%s" on public.%I', v_table, v_table);

    execute format(
      'create policy "erp_select_%s" on public.%I for select using (owner_id = auth.uid())',
      v_table, v_table
    );
    execute format(
      'create policy "erp_insert_%s" on public.%I for insert with check (owner_id = auth.uid())',
      v_table, v_table
    );
    execute format(
      'create policy "erp_update_%s" on public.%I for update using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      v_table, v_table
    );
    execute format(
      'create policy "erp_delete_%s" on public.%I for delete using (owner_id = auth.uid())',
      v_table, v_table
    );
  end loop;
end;
$$;

-- Profiles: each user can only view & update their own profile
drop policy if exists "Users can view own profile or admins view all" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- -----------------------------------------------------------------------------
-- 6. Storage Policies: isolate uploads by user folder (<auth.uid()>/...)
-- -----------------------------------------------------------------------------

drop policy if exists "ERP users upload assets" on storage.objects;
drop policy if exists "ERP users update assets" on storage.objects;
drop policy if exists "Admin delete assets" on storage.objects;
drop policy if exists "Owner upload assets" on storage.objects;
drop policy if exists "Owner update assets" on storage.objects;
drop policy if exists "Owner delete assets" on storage.objects;

create policy "Owner upload assets"
  on storage.objects for insert
  with check (
    bucket_id in ('publication-assets', 'book-covers')
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Owner update assets"
  on storage.objects for update
  using (
    bucket_id in ('publication-assets', 'book-covers')
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Owner delete assets"
  on storage.objects for delete
  using (
    bucket_id in ('publication-assets', 'book-covers')
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- -----------------------------------------------------------------------------
-- 7. Per-Owner Scoped Atomic RPC Functions
-- -----------------------------------------------------------------------------

create or replace function public.generate_doc_number(p_doc_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_settings public.publication_settings%rowtype;
  v_seq integer;
  v_year text := to_char(current_date, 'YYYY');
  v_result text;
begin
  if v_owner is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_settings
  from public.publication_settings
  where owner_id = v_owner
  for update;

  if not found then
    insert into public.publication_settings (owner_id, publication_name, invoice_prefix)
    values (v_owner, 'My Publication', 'INV')
    returning * into v_settings;
  end if;

  if p_doc_type = 'invoice' then
    v_seq := v_settings.next_invoice_seq;
    update public.publication_settings set next_invoice_seq = v_seq + 1 where owner_id = v_owner;
    v_result := replace(
      replace(
        replace(v_settings.invoice_number_format, '{PREFIX}', v_settings.invoice_prefix),
        '{YYYY}', v_year
      ),
      '{SEQ}', lpad(v_seq::text, 4, '0')
    );
  elsif p_doc_type = 'purchase' then
    v_seq := v_settings.next_purchase_seq;
    update public.publication_settings set next_purchase_seq = v_seq + 1 where owner_id = v_owner;
    v_result := 'PUR-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'payment' then
    v_seq := v_settings.next_payment_seq;
    update public.publication_settings set next_payment_seq = v_seq + 1 where owner_id = v_owner;
    v_result := 'PAY-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'expense' then
    v_seq := v_settings.next_expense_seq;
    update public.publication_settings set next_expense_seq = v_seq + 1 where owner_id = v_owner;
    v_result := 'EXP-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  elsif p_doc_type = 'return' then
    v_seq := v_settings.next_return_seq;
    update public.publication_settings set next_return_seq = v_seq + 1 where owner_id = v_owner;
    v_result := 'RET-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  else
    raise exception 'Unknown document type: %', p_doc_type;
  end if;

  return v_result;
end;
$$;

create or replace function public.create_book_with_opening_stock(
  p_title text,
  p_author_id uuid,
  p_isbn text default null,
  p_category text default 'General',
  p_cover_url text default null,
  p_mrp numeric default 0,
  p_printing_cost numeric default 0,
  p_royalty_percent numeric default 10,
  p_opening_stock integer default 0,
  p_low_stock_threshold integer default 10,
  p_description text default '',
  p_publication_date date default null
)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_book public.books%rowtype;
begin
  if v_owner is null then
    raise exception 'Unauthorized';
  end if;
  if not exists (select 1 from public.authors where id = p_author_id and owner_id = v_owner) then
    raise exception 'Author not found';
  end if;
  if p_opening_stock < 0 then
    raise exception 'Opening stock cannot be negative';
  end if;

  insert into public.books (
    owner_id, title, author_id, isbn, category, cover_url,
    mrp, printing_cost, royalty_percent,
    opening_stock, current_stock, total_sold,
    low_stock_threshold, description, publication_date
  ) values (
    v_owner, trim(p_title), p_author_id,
    nullif(trim(coalesce(p_isbn, '')), ''),
    coalesce(nullif(trim(p_category), ''), 'General'),
    p_cover_url, p_mrp, p_printing_cost, p_royalty_percent,
    p_opening_stock, p_opening_stock, 0,
    coalesce(p_low_stock_threshold, 10),
    coalesce(p_description, ''), p_publication_date
  )
  returning * into v_book;

  if p_opening_stock > 0 then
    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'opening', p_opening_stock, 0, p_opening_stock,
      'book', v_book.id, p_printing_cost, 'Opening stock entry', v_owner
    );
  end if;

  return v_book;
end;
$$;

create or replace function public.adjust_book_stock(
  p_book_id uuid,
  p_quantity_change integer,
  p_notes text default ''
)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_book public.books%rowtype;
  v_new_stock integer;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if p_quantity_change = 0 then raise exception 'Quantity change cannot be zero'; end if;

  select * into v_book from public.books where id = p_book_id and owner_id = v_owner for update;
  if not found then raise exception 'Book not found'; end if;

  v_new_stock := v_book.current_stock + p_quantity_change;
  if v_new_stock < 0 then
    raise exception 'Stock cannot become negative. Available: %, requested change: %', v_book.current_stock, p_quantity_change;
  end if;

  update public.books set current_stock = v_new_stock where id = p_book_id and owner_id = v_owner returning * into v_book;

  insert into public.stock_movements (
    owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
    reference_type, reference_id, unit_cost, notes, created_by
  ) values (
    v_owner, v_book.id, 'adjustment', p_quantity_change, v_new_stock - p_quantity_change, v_new_stock,
    'adjustment', v_book.id, v_book.printing_cost, coalesce(p_notes, 'Manual stock adjustment'), v_owner
  );

  return v_book;
end;
$$;

create or replace function public.create_purchase_entry(
  p_supplier_id uuid,
  p_purchase_date date,
  p_items jsonb,
  p_paid_amount numeric default 0,
  p_payment_method text default 'bank_transfer',
  p_notes text default '',
  p_update_book_cost boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_purchase_id uuid;
  v_purchase_number text;
  v_item jsonb;
  v_book public.books%rowtype;
  v_qty integer;
  v_cost numeric(12, 2);
  v_line_total numeric(12, 2);
  v_total_cost numeric(12, 2) := 0;
  v_paid numeric(12, 2) := greatest(coalesce(p_paid_amount, 0), 0);
  v_balance numeric(12, 2);
  v_payment_status text;
  v_payment_number text;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id and owner_id = v_owner) then
    raise exception 'Supplier not found';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Purchase must contain at least one book item';
  end if;

  v_purchase_number := public.generate_doc_number('purchase');

  insert into public.purchase_entries (
    owner_id, purchase_number, supplier_id, purchase_date,
    total_cost, paid_amount, balance_amount,
    payment_status, status, notes, created_by
  ) values (
    v_owner, v_purchase_number, p_supplier_id, coalesce(p_purchase_date, current_date),
    0, 0, 0, 'pending', 'confirmed', coalesce(p_notes, ''), v_owner
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    v_cost := round(((v_item ->> 'printing_cost_per_copy')::numeric), 2);
    if v_qty <= 0 then raise exception 'Purchase item quantity must be greater than zero'; end if;
    if v_cost < 0 then raise exception 'Printing cost cannot be negative'; end if;

    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid and owner_id = v_owner for update;
    if not found then raise exception 'Book not found'; end if;

    v_line_total := round(v_qty * v_cost, 2);
    v_total_cost := v_total_cost + v_line_total;

    insert into public.purchase_items (
      owner_id, purchase_entry_id, book_id, book_title, quantity, printing_cost_per_copy, line_total
    ) values (
      v_owner, v_purchase_id, v_book.id, v_book.title, v_qty, v_cost, v_line_total
    );

    update public.books
    set
      current_stock = current_stock + v_qty,
      printing_cost = case when p_update_book_cost then v_cost else printing_cost end
    where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'purchase', v_qty, v_book.current_stock, v_book.current_stock + v_qty,
      'purchase', v_purchase_id, v_cost, 'Purchase ' || v_purchase_number, v_owner
    );
  end loop;

  if v_paid > v_total_cost then v_paid := v_total_cost; end if;
  v_balance := round(v_total_cost - v_paid, 2);
  v_payment_status := case when v_balance <= 0 and v_total_cost > 0 then 'paid' when v_paid > 0 then 'partial' else 'pending' end;

  update public.purchase_entries
  set total_cost = v_total_cost, paid_amount = v_paid, balance_amount = v_balance, payment_status = v_payment_status
  where id = v_purchase_id and owner_id = v_owner;

  if v_paid > 0 then
    v_payment_number := public.generate_doc_number('payment');
    insert into public.payments (
      owner_id, payment_number, payment_type, supplier_id, purchase_entry_id,
      amount, payment_date, payment_method, notes, created_by
    ) values (
      v_owner, v_payment_number, 'supplier_payment', p_supplier_id, v_purchase_id,
      v_paid, coalesce(p_purchase_date, current_date), coalesce(p_payment_method, 'bank_transfer'),
      'Payment for purchase ' || v_purchase_number, v_owner
    );
  end if;

  return v_purchase_id;
end;
$$;

create or replace function public.cancel_purchase_entry(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_purchase public.purchase_entries%rowtype;
  v_item public.purchase_items%rowtype;
  v_book public.books%rowtype;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;

  select * into v_purchase from public.purchase_entries where id = p_purchase_id and owner_id = v_owner for update;
  if not found then raise exception 'Purchase entry not found'; end if;
  if v_purchase.status = 'cancelled' then raise exception 'Purchase entry is already cancelled'; end if;

  for v_item in select * from public.purchase_items where purchase_entry_id = p_purchase_id and owner_id = v_owner
  loop
    select * into v_book from public.books where id = v_item.book_id and owner_id = v_owner for update;
    if v_book.current_stock < v_item.quantity then
      raise exception 'Cannot cancel purchase: insufficient stock for "%".', v_book.title;
    end if;

    update public.books set current_stock = current_stock - v_item.quantity where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'purchase_cancel_reversal', -v_item.quantity,
      v_book.current_stock, v_book.current_stock - v_item.quantity,
      'purchase', p_purchase_id, v_item.printing_cost_per_copy,
      'Cancelled purchase ' || v_purchase.purchase_number, v_owner
    );
  end loop;

  update public.purchase_entries set status = 'cancelled', balance_amount = 0 where id = p_purchase_id and owner_id = v_owner;
end;
$$;

create or replace function public.create_invoice_atomic(
  p_invoice_type text,
  p_party_id uuid,
  p_customer_name text,
  p_customer_address text default '',
  p_customer_mobile text default '',
  p_customer_gst text default '',
  p_invoice_date date default current_date,
  p_due_date date default null,
  p_payment_method text default 'cash',
  p_gst_enabled boolean default false,
  p_gst_percent numeric default 0,
  p_paid_amount numeric default 0,
  p_notes text default '',
  p_terms text default '',
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_invoice_id uuid;
  v_invoice_number text;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_invoice_item_id uuid;

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_taxable numeric(12, 2) := 0;
  v_gst_pct numeric(5, 2) := case when coalesce(p_gst_enabled, false) then greatest(least(coalesce(p_gst_percent, 0), 100), 0) else 0 end;
  v_gst_amt numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
  v_overall_disc_pct numeric(5, 2) := 0;
  v_paid numeric(12, 2) := greatest(coalesce(p_paid_amount, 0), 0);
  v_balance numeric(12, 2) := 0;
  v_payment_status text := 'unpaid';
  v_payment_number text;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Invoice must contain at least one book item'; end if;
  if trim(coalesce(p_customer_name, '')) = '' then raise exception 'Customer / Party name is required'; end if;

  v_invoice_number := public.generate_doc_number('invoice');

  insert into public.invoices (
    owner_id, invoice_number, invoice_type, party_id,
    customer_name, customer_address, customer_mobile, customer_gst,
    invoice_date, due_date, status, payment_status, payment_method,
    gst_enabled, gst_percent, notes, terms, created_by
  ) values (
    v_owner, v_invoice_number,
    case when p_invoice_type in ('retail', 'wholesale') then p_invoice_type else 'wholesale' end,
    p_party_id, trim(p_customer_name), coalesce(p_customer_address, ''), coalesce(p_customer_mobile, ''), coalesce(p_customer_gst, ''),
    coalesce(p_invoice_date, current_date), p_due_date, 'confirmed', 'unpaid',
    case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else 'cash' end,
    coalesce(p_gst_enabled, false), v_gst_pct, coalesce(p_notes, ''), coalesce(p_terms, ''), v_owner
  )
  returning id into v_invoice_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then raise exception 'Item quantity must be greater than zero'; end if;

    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid and owner_id = v_owner for update;
    if not found then raise exception 'Book not found'; end if;
    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %', v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id and owner_id = v_owner;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    v_unit_price := round(coalesce(nullif((v_item ->> 'unit_price'), '')::numeric, v_book.mrp), 2);
    v_disc_pct := round(greatest(least(coalesce(nullif((v_item ->> 'discount_percent'), '')::numeric, 0), 100), 0), 2);
    v_disc_amt := round((v_unit_price * v_qty) * (v_disc_pct / 100.0), 2);
    v_final_unit_price := round(v_unit_price * (1 - v_disc_pct / 100.0), 2);
    v_line_total := round((v_unit_price * v_qty) - v_disc_amt, 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);
    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.invoice_items (
      owner_id, invoice_id, book_id, book_title, author_id, author_name, isbn, category, cover_url,
      quantity, mrp, unit_price, discount_percent, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      v_owner, v_invoice_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      coalesce(v_book.isbn, ''), v_book.category, v_book.cover_url,
      v_qty, v_book.mrp, v_unit_price, v_disc_pct, v_disc_amt, v_final_unit_price, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    )
    returning id into v_invoice_item_id;

    update public.books set current_stock = current_stock - v_qty, total_sold = total_sold + v_qty where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'invoice', v_invoice_id, v_book.printing_cost, 'Invoice ' || v_invoice_number, v_owner
    );

    insert into public.author_royalties (
      owner_id, author_id, book_id, invoice_id, invoice_item_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_owner, v_book.author_id, v_book.id, v_invoice_id, v_invoice_item_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Earned on invoice ' || v_invoice_number, coalesce(p_invoice_date, current_date), v_owner
    );

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_total_discount := v_total_discount + v_disc_amt;
    v_taxable := v_taxable + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  if v_subtotal > 0 then v_overall_disc_pct := round((v_total_discount / v_subtotal) * 100.0, 2); end if;
  if coalesce(p_gst_enabled, false) then v_gst_amt := round(v_taxable * (v_gst_pct / 100.0), 2); end if;
  v_grand_total := round(v_taxable + v_gst_amt, 2);
  if v_paid > v_grand_total then v_paid := v_grand_total; end if;
  v_balance := round(v_grand_total - v_paid, 2);
  v_payment_status := case when v_balance <= 0 and v_grand_total > 0 then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;

  update public.invoices set
    subtotal = v_subtotal, discount_percent = v_overall_disc_pct, discount_amount = v_total_discount,
    taxable_amount = v_taxable, gst_amount = v_gst_amt, grand_total = v_grand_total,
    paid_amount = v_paid, balance_amount = v_balance, payment_status = v_payment_status,
    total_mrp_value = v_total_mrp, total_printing_cost = v_total_print_cost, total_royalty = v_total_royalty
  where id = v_invoice_id and owner_id = v_owner;

  if v_paid > 0 then
    v_payment_number := public.generate_doc_number('payment');
    insert into public.payments (
      owner_id, payment_number, payment_type, party_id, invoice_id,
      amount, payment_date, payment_method, notes, created_by
    ) values (
      v_owner, v_payment_number, 'customer_receipt', p_party_id, v_invoice_id,
      v_paid, coalesce(p_invoice_date, current_date),
      case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else 'cash' end,
      'Payment received for invoice ' || v_invoice_number, v_owner
    );
  end if;

  return v_invoice_id;
end;
$$;

create or replace function public.update_invoice_atomic(
  p_invoice_id uuid,
  p_invoice_type text,
  p_party_id uuid,
  p_customer_name text,
  p_customer_address text default '',
  p_customer_mobile text default '',
  p_customer_gst text default '',
  p_invoice_date date default current_date,
  p_due_date date default null,
  p_payment_method text default 'cash',
  p_gst_enabled boolean default false,
  p_gst_percent numeric default 0,
  p_notes text default '',
  p_terms text default '',
  p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_invoice public.invoices%rowtype;
  v_old_item public.invoice_items%rowtype;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_unit_price numeric(12, 2);
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit_price numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_new_item_id uuid;

  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_taxable numeric(12, 2) := 0;
  v_gst_pct numeric(5, 2) := case when coalesce(p_gst_enabled, false) then greatest(least(coalesce(p_gst_percent, 0), 100), 0) else 0 end;
  v_gst_amt numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
  v_overall_disc_pct numeric(5, 2) := 0;
  v_paid numeric(12, 2) := 0;
  v_balance numeric(12, 2) := 0;
  v_payment_status text := 'unpaid';
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_invoice from public.invoices where id = p_invoice_id and owner_id = v_owner for update;
  if not found then raise exception 'Invoice not found'; end if;
  if v_invoice.status = 'cancelled' then raise exception 'Cancelled invoices cannot be edited'; end if;

  for v_old_item in select * from public.invoice_items where invoice_id = p_invoice_id and owner_id = v_owner
  loop
    select * into v_book from public.books where id = v_old_item.book_id and owner_id = v_owner for update;
    update public.books set current_stock = current_stock + v_old_item.quantity, total_sold = greatest(total_sold - v_old_item.quantity, 0) where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'sale_edit_reversal', v_old_item.quantity,
      v_book.current_stock, v_book.current_stock + v_old_item.quantity,
      'invoice', p_invoice_id, v_old_item.printing_cost_per_copy,
      'Edit reversal for invoice ' || v_invoice.invoice_number, v_owner
    );

    if v_old_item.author_id is not null then
      insert into public.author_royalties (
        owner_id, author_id, book_id, invoice_id, invoice_item_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_owner, v_old_item.author_id, v_old_item.book_id, p_invoice_id, null, 'reversal',
        -v_old_item.quantity, v_old_item.mrp, -(v_old_item.mrp * v_old_item.quantity),
        v_old_item.royalty_percent, -v_old_item.royalty_amount,
        'Edit reversal for invoice ' || v_invoice.invoice_number, current_date, v_owner
      );
    end if;
  end loop;

  delete from public.invoice_items where invoice_id = p_invoice_id and owner_id = v_owner;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then raise exception 'Item quantity must be greater than zero'; end if;
    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid and owner_id = v_owner for update;
    if not found then raise exception 'Book not found'; end if;
    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %', v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id and owner_id = v_owner;
    v_author_name := coalesce(v_author_name, 'Unknown Author');

    v_unit_price := round(coalesce(nullif((v_item ->> 'unit_price'), '')::numeric, v_book.mrp), 2);
    v_disc_pct := round(greatest(least(coalesce(nullif((v_item ->> 'discount_percent'), '')::numeric, 0), 100), 0), 2);
    v_disc_amt := round((v_unit_price * v_qty) * (v_disc_pct / 100.0), 2);
    v_final_unit_price := round(v_unit_price * (1 - v_disc_pct / 100.0), 2);
    v_line_total := round((v_unit_price * v_qty) - v_disc_amt, 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);
    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.invoice_items (
      owner_id, invoice_id, book_id, book_title, author_id, author_name, isbn, category, cover_url,
      quantity, mrp, unit_price, discount_percent, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      v_owner, p_invoice_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      coalesce(v_book.isbn, ''), v_book.category, v_book.cover_url,
      v_qty, v_book.mrp, v_unit_price, v_disc_pct, v_disc_amt, v_final_unit_price, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    )
    returning id into v_new_item_id;

    update public.books set current_stock = current_stock - v_qty, total_sold = total_sold + v_qty where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'invoice', p_invoice_id, v_book.printing_cost, 'Updated invoice ' || v_invoice.invoice_number, v_owner
    );

    insert into public.author_royalties (
      owner_id, author_id, book_id, invoice_id, invoice_item_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_owner, v_book.author_id, v_book.id, p_invoice_id, v_new_item_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Updated invoice ' || v_invoice.invoice_number, coalesce(p_invoice_date, v_invoice.invoice_date), v_owner
    );

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_total_discount := v_total_discount + v_disc_amt;
    v_taxable := v_taxable + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  if v_subtotal > 0 then v_overall_disc_pct := round((v_total_discount / v_subtotal) * 100.0, 2); end if;
  if coalesce(p_gst_enabled, false) then v_gst_amt := round(v_taxable * (v_gst_pct / 100.0), 2); end if;
  v_grand_total := round(v_taxable + v_gst_amt, 2);

  select coalesce(sum(amount), 0) into v_paid from public.payments where invoice_id = p_invoice_id and payment_type = 'customer_receipt' and owner_id = v_owner;
  v_balance := round(greatest(v_grand_total - v_paid, 0), 2);
  v_payment_status := case when v_balance <= 0 and v_grand_total > 0 then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;

  update public.invoices set
    invoice_type = case when p_invoice_type in ('retail', 'wholesale') then p_invoice_type else v_invoice.invoice_type end,
    party_id = p_party_id, customer_name = trim(p_customer_name),
    customer_address = coalesce(p_customer_address, ''), customer_mobile = coalesce(p_customer_mobile, ''), customer_gst = coalesce(p_customer_gst, ''),
    invoice_date = coalesce(p_invoice_date, v_invoice.invoice_date), due_date = p_due_date,
    payment_method = case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else v_invoice.payment_method end,
    gst_enabled = coalesce(p_gst_enabled, false), gst_percent = v_gst_pct,
    subtotal = v_subtotal, discount_percent = v_overall_disc_pct, discount_amount = v_total_discount,
    taxable_amount = v_taxable, gst_amount = v_gst_amt, grand_total = v_grand_total,
    paid_amount = v_paid, balance_amount = v_balance, payment_status = v_payment_status,
    total_mrp_value = v_total_mrp, total_printing_cost = v_total_print_cost, total_royalty = v_total_royalty,
    notes = coalesce(p_notes, ''), terms = coalesce(p_terms, '')
  where id = p_invoice_id and owner_id = v_owner;

  return p_invoice_id;
end;
$$;

create or replace function public.cancel_invoice_atomic(p_invoice_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_invoice public.invoices%rowtype;
  v_item public.invoice_items%rowtype;
  v_book public.books%rowtype;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_invoice from public.invoices where id = p_invoice_id and owner_id = v_owner for update;
  if not found then raise exception 'Invoice not found'; end if;
  if v_invoice.status = 'cancelled' then raise exception 'Invoice is already cancelled'; end if;

  for v_item in select * from public.invoice_items where invoice_id = p_invoice_id and owner_id = v_owner
  loop
    select * into v_book from public.books where id = v_item.book_id and owner_id = v_owner for update;
    update public.books set current_stock = current_stock + v_item.quantity, total_sold = greatest(total_sold - v_item.quantity, 0) where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'sale_cancel_restore', v_item.quantity,
      v_book.current_stock, v_book.current_stock + v_item.quantity,
      'invoice', p_invoice_id, v_item.printing_cost_per_copy,
      'Cancelled invoice ' || v_invoice.invoice_number, v_owner
    );

    if v_item.author_id is not null then
      insert into public.author_royalties (
        owner_id, author_id, book_id, invoice_id, invoice_item_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
        notes, transaction_date, created_by
      ) values (
        v_owner, v_item.author_id, v_item.book_id, p_invoice_id, v_item.id, 'reversal',
        -v_item.quantity, v_item.mrp, -(v_item.mrp * v_item.quantity),
        v_item.royalty_percent, -v_item.royalty_amount,
        'Cancelled invoice ' || v_invoice.invoice_number, current_date, v_owner
      );
    end if;
  end loop;

  update public.invoices set status = 'cancelled', balance_amount = 0 where id = p_invoice_id and owner_id = v_owner;
end;
$$;

create or replace function public.create_book_return(
  p_book_id uuid, p_quantity integer, p_invoice_id uuid default null,
  p_party_id uuid default null, p_return_date date default current_date, p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_book public.books%rowtype;
  v_return_id uuid;
  v_return_number text;
  v_unit_price numeric(12, 2);
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if p_quantity <= 0 then raise exception 'Return quantity must be greater than zero'; end if;

  select * into v_book from public.books where id = p_book_id and owner_id = v_owner;
  if not found then raise exception 'Book not found'; end if;

  v_return_number := public.generate_doc_number('return');
  v_unit_price := v_book.mrp;
  if p_invoice_id is not null then
    select final_unit_price into v_unit_price from public.invoice_items where invoice_id = p_invoice_id and book_id = p_book_id and owner_id = v_owner limit 1;
    v_unit_price := coalesce(v_unit_price, v_book.mrp);
  end if;

  insert into public.book_returns (
    owner_id, return_number, invoice_id, party_id, book_id, book_title, author_id,
    quantity, mrp, unit_price, refund_amount, printing_cost_reversal,
    royalty_percent, royalty_reversal, return_date, reason, status, created_by
  ) values (
    v_owner, v_return_number, p_invoice_id, p_party_id, v_book.id, v_book.title, v_book.author_id,
    p_quantity, v_book.mrp, v_unit_price, round(v_unit_price * p_quantity, 2), round(v_book.printing_cost * p_quantity, 2),
    v_book.royalty_percent, round((v_book.mrp * p_quantity) * (v_book.royalty_percent / 100.0), 2),
    coalesce(p_return_date, current_date), coalesce(p_reason, ''), 'pending', v_owner
  )
  returning id into v_return_id;

  return v_return_id;
end;
$$;

create or replace function public.verify_book_return_atomic(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_ret public.book_returns%rowtype;
  v_book public.books%rowtype;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_ret from public.book_returns where id = p_return_id and owner_id = v_owner for update;
  if not found then raise exception 'Return record not found'; end if;
  if v_ret.status <> 'pending' then raise exception 'Return is already %', v_ret.status; end if;

  select * into v_book from public.books where id = v_ret.book_id and owner_id = v_owner for update;
  update public.books set current_stock = current_stock + v_ret.quantity, total_sold = greatest(total_sold - v_ret.quantity, 0) where id = v_book.id and owner_id = v_owner;

  insert into public.stock_movements (
    owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
    reference_type, reference_id, unit_cost, notes, created_by
  ) values (
    v_owner, v_book.id, 'return', v_ret.quantity, v_book.current_stock, v_book.current_stock + v_ret.quantity,
    'return', v_ret.id, v_book.printing_cost, 'Verified return ' || v_ret.return_number, v_owner
  );

  if v_ret.author_id is not null then
    insert into public.author_royalties (
      owner_id, author_id, book_id, invoice_id, return_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount,
      notes, transaction_date, created_by
    ) values (
      v_owner, v_ret.author_id, v_ret.book_id, v_ret.invoice_id, v_ret.id, 'reversal',
      -v_ret.quantity, v_ret.mrp, -(v_ret.mrp * v_ret.quantity),
      v_ret.royalty_percent, -v_ret.royalty_reversal, 'Return reversal ' || v_ret.return_number, current_date, v_owner
    );
  end if;

  update public.book_returns set status = 'verified', verified_at = now() where id = p_return_id and owner_id = v_owner;
end;
$$;

create or replace function public.record_payment_atomic(
  p_payment_type text, p_amount numeric, p_payment_date date default current_date,
  p_payment_method text default 'upi', p_party_id uuid default null, p_author_id uuid default null,
  p_supplier_id uuid default null, p_invoice_id uuid default null, p_purchase_entry_id uuid default null,
  p_reference_number text default '', p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_payment_id uuid;
  v_payment_number text;
  v_invoice public.invoices%rowtype;
  v_purchase public.purchase_entries%rowtype;
  v_sum numeric(12, 2);
  v_bal numeric(12, 2);
  v_status text;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if p_amount <= 0 then raise exception 'Payment amount must be greater than zero'; end if;

  v_payment_number := public.generate_doc_number('payment');

  insert into public.payments (
    owner_id, payment_number, payment_type, party_id, author_id, supplier_id,
    invoice_id, purchase_entry_id, amount, payment_date, payment_method,
    reference_number, notes, created_by
  ) values (
    v_owner, v_payment_number, p_payment_type, p_party_id, p_author_id, p_supplier_id,
    p_invoice_id, p_purchase_entry_id, round(p_amount, 2),
    coalesce(p_payment_date, current_date), p_payment_method,
    coalesce(p_reference_number, ''), coalesce(p_notes, ''), v_owner
  )
  returning id into v_payment_id;

  if p_invoice_id is not null and p_payment_type = 'customer_receipt' then
    select * into v_invoice from public.invoices where id = p_invoice_id and owner_id = v_owner for update;
    if found and v_invoice.status <> 'cancelled' then
      select coalesce(sum(amount), 0) into v_sum from public.payments where invoice_id = p_invoice_id and payment_type = 'customer_receipt' and owner_id = v_owner;
      v_bal := round(greatest(v_invoice.grand_total - v_sum, 0), 2);
      v_status := case when v_bal <= 0 and v_invoice.grand_total > 0 then 'paid' when v_sum > 0 then 'partial' else 'unpaid' end;
      update public.invoices set paid_amount = v_sum, balance_amount = v_bal, payment_status = v_status where id = p_invoice_id and owner_id = v_owner;
    end if;
  end if;

  if p_purchase_entry_id is not null and p_payment_type = 'supplier_payment' then
    select * into v_purchase from public.purchase_entries where id = p_purchase_entry_id and owner_id = v_owner for update;
    if found and v_purchase.status <> 'cancelled' then
      select coalesce(sum(amount), 0) into v_sum from public.payments where purchase_entry_id = p_purchase_entry_id and payment_type = 'supplier_payment' and owner_id = v_owner;
      v_bal := round(greatest(v_purchase.total_cost - v_sum, 0), 2);
      v_status := case when v_bal <= 0 and v_purchase.total_cost > 0 then 'paid' when v_sum > 0 then 'partial' else 'pending' end;
      update public.purchase_entries set paid_amount = v_sum, balance_amount = v_bal, payment_status = v_status where id = p_purchase_entry_id and owner_id = v_owner;
    end if;
  end if;

  return v_payment_id;
end;
$$;

create or replace function public.delete_payment_atomic(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_pay public.payments%rowtype;
  v_sum numeric(12, 2);
  v_bal numeric(12, 2);
  v_grand numeric(12, 2);
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_pay from public.payments where id = p_payment_id and owner_id = v_owner for update;
  if not found then raise exception 'Payment not found'; end if;

  delete from public.payments where id = p_payment_id and owner_id = v_owner;

  if v_pay.invoice_id is not null and v_pay.payment_type = 'customer_receipt' then
    select grand_total into v_grand from public.invoices where id = v_pay.invoice_id and owner_id = v_owner for update;
    select coalesce(sum(amount), 0) into v_sum from public.payments where invoice_id = v_pay.invoice_id and payment_type = 'customer_receipt' and owner_id = v_owner;
    v_bal := round(greatest(coalesce(v_grand, 0) - v_sum, 0), 2);
    update public.invoices set paid_amount = v_sum, balance_amount = v_bal,
      payment_status = case when v_bal <= 0 and coalesce(v_grand, 0) > 0 then 'paid' when v_sum > 0 then 'partial' else 'unpaid' end
    where id = v_pay.invoice_id and owner_id = v_owner;
  end if;

  if v_pay.purchase_entry_id is not null and v_pay.payment_type = 'supplier_payment' then
    select total_cost into v_grand from public.purchase_entries where id = v_pay.purchase_entry_id and owner_id = v_owner for update;
    select coalesce(sum(amount), 0) into v_sum from public.payments where purchase_entry_id = v_pay.purchase_entry_id and payment_type = 'supplier_payment' and owner_id = v_owner;
    v_bal := round(greatest(coalesce(v_grand, 0) - v_sum, 0), 2);
    update public.purchase_entries set paid_amount = v_sum, balance_amount = v_bal,
      payment_status = case when v_bal <= 0 and coalesce(v_grand, 0) > 0 then 'paid' when v_sum > 0 then 'partial' else 'pending' end
    where id = v_pay.purchase_entry_id and owner_id = v_owner;
  end if;
end;
$$;

create or replace function public.create_quick_sale_atomic(
  p_sale_date date default current_date, p_payment_method text default null,
  p_notes text default '', p_sale_number text default null, p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_sale_id uuid;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Quick Sale must contain at least one book'; end if;

  insert into public.quick_sales (owner_id, sale_number, sale_date, payment_method, status, notes, created_by)
  values (
    v_owner, nullif(trim(coalesce(p_sale_number, '')), ''), coalesce(p_sale_date, current_date),
    case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else null end,
    'confirmed', coalesce(p_notes, ''), v_owner
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then raise exception 'Quantity must be greater than zero'; end if;
    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid and owner_id = v_owner for update;
    if not found then raise exception 'Book not found'; end if;
    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %', v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id and owner_id = v_owner;
    v_author_name := coalesce(v_author_name, 'Unknown Author');
    v_disc_pct := round(greatest(least(coalesce(nullif(v_item ->> 'discount_percentage', '')::numeric, 0), 100), 0), 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);

    if nullif(v_item ->> 'final_unit_price', '') is not null then
      v_final_unit := round(greatest((v_item ->> 'final_unit_price')::numeric, 0), 2);
      v_line_total := round(v_final_unit * v_qty, 2);
      v_disc_amt := round(greatest(v_line_mrp_total - v_line_total, 0), 2);
      if v_line_mrp_total > 0 then v_disc_pct := round(least((v_disc_amt / v_line_mrp_total) * 100.0, 100), 2); end if;
    else
      v_disc_amt := round(v_line_mrp_total * (v_disc_pct / 100.0), 2);
      v_final_unit := round(v_book.mrp * (1 - v_disc_pct / 100.0), 2);
      v_line_total := round(v_line_mrp_total - v_disc_amt, 2);
    end if;

    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.quick_sale_items (
      owner_id, quick_sale_id, book_id, book_title_snapshot, author_id, author_name_snapshot,
      original_mrp, quantity, discount_percentage, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      v_owner, v_sale_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      v_book.mrp, v_qty, v_disc_pct, v_disc_amt, v_final_unit, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    );

    update public.books set current_stock = current_stock - v_qty, total_sold = total_sold + v_qty where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'quick_sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'quick_sale', v_sale_id, v_book.printing_cost, 'Quick Sale', v_owner
    );

    insert into public.author_royalties (
      owner_id, author_id, book_id, quick_sale_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount, notes, transaction_date, created_by
    ) values (
      v_owner, v_book.author_id, v_book.id, v_sale_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Earned on Quick Sale', coalesce(p_sale_date, current_date), v_owner
    );

    v_subtotal := v_subtotal + v_line_mrp_total;
    v_total_discount := v_total_discount + v_disc_amt;
    v_grand_total := v_grand_total + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  update public.quick_sales set
    subtotal = v_subtotal, total_discount = v_total_discount, grand_total = v_grand_total,
    total_mrp_value = v_total_mrp, total_printing_cost = v_total_print_cost, total_royalty = v_total_royalty
  where id = v_sale_id and owner_id = v_owner;

  return v_sale_id;
end;
$$;

create or replace function public.update_quick_sale_atomic(
  p_sale_id uuid, p_sale_date date default current_date, p_payment_method text default null,
  p_notes text default '', p_sale_number text default null, p_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_sale public.quick_sales%rowtype;
  v_old_item public.quick_sale_items%rowtype;
  v_item jsonb;
  v_book public.books%rowtype;
  v_author_name text;
  v_qty integer;
  v_disc_pct numeric(5, 2);
  v_disc_amt numeric(12, 2);
  v_final_unit numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_mrp_total numeric(12, 2);
  v_line_print_cost numeric(12, 2);
  v_royalty_pct numeric(5, 2);
  v_line_royalty numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_total_discount numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_total_mrp numeric(12, 2) := 0;
  v_total_print_cost numeric(12, 2) := 0;
  v_total_royalty numeric(12, 2) := 0;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_sale from public.quick_sales where id = p_sale_id and owner_id = v_owner for update;
  if not found then raise exception 'Quick Sale not found'; end if;
  if v_sale.status = 'cancelled' then raise exception 'Cancelled Quick Sales cannot be edited'; end if;

  for v_old_item in select * from public.quick_sale_items where quick_sale_id = p_sale_id and owner_id = v_owner
  loop
    select * into v_book from public.books where id = v_old_item.book_id and owner_id = v_owner for update;
    update public.books set current_stock = current_stock + v_old_item.quantity, total_sold = greatest(total_sold - v_old_item.quantity, 0) where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'quick_sale_edit_reversal', v_old_item.quantity,
      v_book.current_stock, v_book.current_stock + v_old_item.quantity,
      'quick_sale', p_sale_id, v_old_item.printing_cost_per_copy, 'Edit reversal for Quick Sale', v_owner
    );

    if v_old_item.author_id is not null then
      insert into public.author_royalties (
        owner_id, author_id, book_id, quick_sale_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount, notes, transaction_date, created_by
      ) values (
        v_owner, v_old_item.author_id, v_old_item.book_id, p_sale_id, 'reversal',
        -v_old_item.quantity, v_old_item.original_mrp, -(v_old_item.original_mrp * v_old_item.quantity),
        v_old_item.royalty_percent, -v_old_item.royalty_amount, 'Edit reversal for Quick Sale', current_date, v_owner
      );
    end if;
  end loop;

  delete from public.quick_sale_items where quick_sale_id = p_sale_id and owner_id = v_owner;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty <= 0 then raise exception 'Quantity must be greater than zero'; end if;
    select * into v_book from public.books where id = (v_item ->> 'book_id')::uuid and owner_id = v_owner for update;
    if not found then raise exception 'Book not found'; end if;
    if v_book.current_stock < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, Requested: %', v_book.title, v_book.current_stock, v_qty;
    end if;

    select name into v_author_name from public.authors where id = v_book.author_id and owner_id = v_owner;
    v_author_name := coalesce(v_author_name, 'Unknown Author');
    v_disc_pct := round(greatest(least(coalesce(nullif(v_item ->> 'discount_percentage', '')::numeric, 0), 100), 0), 2);
    v_line_mrp_total := round(v_book.mrp * v_qty, 2);

    if nullif(v_item ->> 'final_unit_price', '') is not null then
      v_final_unit := round(greatest((v_item ->> 'final_unit_price')::numeric, 0), 2);
      v_line_total := round(v_final_unit * v_qty, 2);
      v_disc_amt := round(greatest(v_line_mrp_total - v_line_total, 0), 2);
      if v_line_mrp_total > 0 then v_disc_pct := round(least((v_disc_amt / v_line_mrp_total) * 100.0, 100), 2); end if;
    else
      v_disc_amt := round(v_line_mrp_total * (v_disc_pct / 100.0), 2);
      v_final_unit := round(v_book.mrp * (1 - v_disc_pct / 100.0), 2);
      v_line_total := round(v_line_mrp_total - v_disc_amt, 2);
    end if;

    v_line_print_cost := round(v_book.printing_cost * v_qty, 2);
    v_royalty_pct := coalesce(v_book.royalty_percent, 10);
    v_line_royalty := round(v_line_mrp_total * (v_royalty_pct / 100.0), 2);

    insert into public.quick_sale_items (
      owner_id, quick_sale_id, book_id, book_title_snapshot, author_id, author_name_snapshot,
      original_mrp, quantity, discount_percentage, discount_amount, final_unit_price, line_total,
      printing_cost_per_copy, total_printing_cost, royalty_percent, royalty_amount
    ) values (
      v_owner, p_sale_id, v_book.id, v_book.title, v_book.author_id, v_author_name,
      v_book.mrp, v_qty, v_disc_pct, v_disc_amt, v_final_unit, v_line_total,
      v_book.printing_cost, v_line_print_cost, v_royalty_pct, v_line_royalty
    );

    update public.books set current_stock = current_stock - v_qty, total_sold = total_sold + v_qty where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'quick_sale', -v_qty, v_book.current_stock, v_book.current_stock - v_qty,
      'quick_sale', p_sale_id, v_book.printing_cost, 'Updated Quick Sale', v_owner
    );

    insert into public.author_royalties (
      owner_id, author_id, book_id, quick_sale_id, entry_type,
      quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount, notes, transaction_date, created_by
    ) values (
      v_owner, v_book.author_id, v_book.id, p_sale_id, 'earned',
      v_qty, v_book.mrp, v_line_mrp_total, v_royalty_pct, v_line_royalty,
      'Updated Quick Sale', coalesce(p_sale_date, v_sale.sale_date), v_owner
    );

    v_subtotal := v_subtotal + v_line_mrp_total;
    v_total_discount := v_total_discount + v_disc_amt;
    v_grand_total := v_grand_total + v_line_total;
    v_total_mrp := v_total_mrp + v_line_mrp_total;
    v_total_print_cost := v_total_print_cost + v_line_print_cost;
    v_total_royalty := v_total_royalty + v_line_royalty;
  end loop;

  update public.quick_sales set
    sale_number = nullif(trim(coalesce(p_sale_number, '')), ''),
    sale_date = coalesce(p_sale_date, v_sale.sale_date),
    payment_method = case when p_payment_method in ('cash', 'upi', 'bank_transfer', 'cheque') then p_payment_method else null end,
    subtotal = v_subtotal, total_discount = v_total_discount, grand_total = v_grand_total,
    total_mrp_value = v_total_mrp, total_printing_cost = v_total_print_cost, total_royalty = v_total_royalty,
    notes = coalesce(p_notes, '')
  where id = p_sale_id and owner_id = v_owner;

  return p_sale_id;
end;
$$;

create or replace function public.cancel_quick_sale_atomic(p_sale_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_sale public.quick_sales%rowtype;
  v_item public.quick_sale_items%rowtype;
  v_book public.books%rowtype;
begin
  if v_owner is null then raise exception 'Unauthorized'; end if;
  select * into v_sale from public.quick_sales where id = p_sale_id and owner_id = v_owner for update;
  if not found then raise exception 'Quick Sale not found'; end if;
  if v_sale.status = 'cancelled' then raise exception 'Quick Sale is already cancelled'; end if;

  for v_item in select * from public.quick_sale_items where quick_sale_id = p_sale_id and owner_id = v_owner
  loop
    select * into v_book from public.books where id = v_item.book_id and owner_id = v_owner for update;
    update public.books set current_stock = current_stock + v_item.quantity, total_sold = greatest(total_sold - v_item.quantity, 0) where id = v_book.id and owner_id = v_owner;

    insert into public.stock_movements (
      owner_id, book_id, movement_type, quantity_change, stock_before, stock_after,
      reference_type, reference_id, unit_cost, notes, created_by
    ) values (
      v_owner, v_book.id, 'quick_sale_cancel_restore', v_item.quantity,
      v_book.current_stock, v_book.current_stock + v_item.quantity,
      'quick_sale', p_sale_id, v_item.printing_cost_per_copy, 'Cancelled Quick Sale', v_owner
    );

    if v_item.author_id is not null then
      insert into public.author_royalties (
        owner_id, author_id, book_id, quick_sale_id, entry_type,
        quantity, mrp, gross_mrp_sales, royalty_percent, royalty_amount, notes, transaction_date, created_by
      ) values (
        v_owner, v_item.author_id, v_item.book_id, p_sale_id, 'reversal',
        -v_item.quantity, v_item.original_mrp, -(v_item.original_mrp * v_item.quantity),
        v_item.royalty_percent, -v_item.royalty_amount, 'Cancelled Quick Sale', current_date, v_owner
      );
    end if;
  end loop;

  update public.quick_sales set status = 'cancelled' where id = p_sale_id and owner_id = v_owner;
end;
$$;

