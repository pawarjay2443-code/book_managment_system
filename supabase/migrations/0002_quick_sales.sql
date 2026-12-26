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
