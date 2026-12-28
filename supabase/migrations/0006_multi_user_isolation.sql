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
