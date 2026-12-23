# Lalit Publication – Book Management & Billing ERP

A production-ready Book Publishing Management and Billing ERP built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Supabase** (PostgreSQL, Authentication, Storage, Row Level Security, and atomic RPC transactions).

Designed with a clean **White + Blue (`#2563EB`)** commercial accounting interface inspired by Vyapar billing software.

## Modules Included

1. **Dashboard** – Real-time KPIs calculated from Supabase (Total Books, Stock, Sold, Sales Revenue, Printing Cost, Author Royalty, Expenses, Net Profit, Pending Payments, Total Parties), Recharts Monthly Sales & Revenue-vs-Costs charts, Top Selling Books, Recent Bills, Low Stock Alerts, and Recent Payments.
2. **Create New Bill / Billing System** – Pulls books directly from Book Management (single source of truth), auto-populates MRP/author/ISBN/stock/internal printing cost, supports Retail & Wholesale billing, optional GST, multi-item invoices, dynamic UPI QR codes, Edit (reverses previous stock & royalties atomically), Duplicate, Cancel (restores stock & reverses royalty), A4 PDF download, Print, and WhatsApp sharing.
3. **All Bills** – Filter by status & payment state, quick actions to view, edit, duplicate, or cancel.
4. **Book Management** – Master catalog with cover uploads to Supabase Storage, author linking, ISBN, category filter, MRP, printing cost per copy, royalty %, opening stock, and live unit-economics preview.
5. **Stock Management** – Opening, purchased, sold, returned, and available stock overview, immutable stock movement audit ledger, manual adjustments (never allows negative stock), low-stock alerts, and return logging with verification workflow.
6. **Party Management** – Customers, bookstores & distributors with running ledgers, opening balance, invoice history, payment history, and downloadable PDF/Excel statements.
7. **Author Management & Royalty** – MRP-based author royalty calculation (before discount) using an append-only earned/reversal ledger so edits, cancellations, and returns never double-count royalty.
8. **Purchase Management** – Printing batch entries and supplier directory; confirming a batch automatically increases stock while preserving per-batch printing cost.
9. **Payment Management** – Customer receipts (full/partial), author royalty payouts, and supplier payments across Cash, UPI, Bank Transfer, and Cheque with automatic invoice/purchase balance recalculation.
10. **Expenses** – Transport, packaging, marketing, courier, and other operating expenses tracked separately from printing COGS and royalties.
11. **Reports & Analytics** – 13 date-filterable reports (Daily/Monthly/Yearly Sales, Book-wise & Author-wise Sales & Profit, Stock, Low Stock, Printing Cost, Author Royalty, Profit & Loss, Party Ledger, Outstanding Payments, Discount Report) with **PDF** and **Excel** exports.
12. **Settings** – Publication profile, logo & signature upload, bank details, UPI ID with live dynamic QR preview, GST toggle, invoice prefix/numbering format, default discount/royalty, terms, and footer.

## Accounting Accuracy Rules

- **Sales Revenue** = Actual discounted selling amount (excluding GST).
- **Printing Cost (COGS)** = Printing cost of **sold** copies minus verified returns (purchase batches are NOT subtracted again in Profit & Loss, preventing double-counting).
- **Author Royalty** = Calculated on **original MRP × quantity × royalty %** before discounts. Edits, cancellations, and verified returns create reversing ledger entries.
- **Net Profit** = Sales Revenue − Printing Cost (COGS) − Author Royalty Earned − Operating Expenses.
- All stock and financial mutations execute inside **PostgreSQL transactional RPC functions** (`SECURITY DEFINER`) with row-level locks (`FOR UPDATE`) and strict negative-stock constraints.

## Project Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Supabase

1. Create a new project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard.
3. Run the entire script from [`supabase/schema.sql`](./supabase/schema.sql) (also mirrored at [`supabase/migrations/0001_init_erp.sql`](./supabase/migrations/0001_init_erp.sql)).
   - This creates all tables, indexes, constraints, RLS policies, atomic RPC functions, the `handle_new_user` trigger, and Storage buckets (`publication-assets` and `book-covers`).
4. Go to **Authentication → Users → Add User** and create your first Admin account (email + password).
   - The `handle_new_user` trigger automatically assigns the **first user** the `admin` role in `public.profiles`.
   - Future users default to `staff` so role-based permissions can be expanded cleanly.
5. *(Optional, development only)* Run [`supabase/seed.sql`](./supabase/seed.sql) in the SQL Editor if you want sample authors, suppliers, and parties.

### 3. Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-or-publishable-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

> Never put your Supabase `service_role` key in client-side code or `NEXT_PUBLIC_*` variables.

### 4. Run Locally

```bash
npm run dev
```

Visit `http://localhost:3000` and sign in with the Admin account you created in Supabase Auth.

### 5. Build Check

```bash
npm run typecheck
npm run build
```

## Deploying to Vercel

1. Push this repository to GitHub / GitLab / Bitbucket.
2. Import the project in [vercel.com](https://vercel.com).
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (your deployed Vercel URL, e.g. `https://lalit-erp.vercel.app`)
4. Click **Deploy**.
5. In Supabase Dashboard → **Authentication → URL Configuration**, add your Vercel URL to **Site URL** and **Redirect URLs** (`https://your-domain.vercel.app/auth/callback`) so password resets work cleanly.
