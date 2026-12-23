-- =============================================================================
-- Lalit Publication - Development Seed Data ONLY
-- DO NOT run in production unless you want sample authors/parties/books.
-- Run AFTER creating your first admin user in Supabase Auth.
-- =============================================================================

insert into public.authors (name, mobile, email, address, default_royalty_percent)
values
  ('Dr. Ramesh Kulkarni', '9822011223', 'ramesh.k@example.com', 'Pune, Maharashtra', 10),
  ('Prof. Sunita Deshmukh', '9823044556', 'sunita.d@example.com', 'Mumbai, Maharashtra', 12),
  ('Shri Prakash Joshi', '9890077889', 'prakash.j@example.com', 'Nashik, Maharashtra', 10)
on conflict do nothing;

insert into public.suppliers (name, contact_number, email, address, gst_number)
values
  ('Sahyadri Printers Pvt. Ltd.', '9822554433', 'orders@sahyadriprinters.example.com', 'MIDC Pune', '27AABCS1429B1Z1'),
  ('Deccan Offset Press', '9823998877', 'sales@deccanoffset.example.com', 'Navi Mumbai', '27AAACD2314F1Z5')
on conflict do nothing;

insert into public.parties (name, party_type, contact_number, email, address, gst_number, opening_balance)
values
  ('Vidya Book Depot', 'wholesale', '9822112233', 'vidya@example.com', 'Appa Balwant Chowk, Pune', '27ABCPV1234K1Z2', 0),
  ('National College Library', 'wholesale', '9823445566', 'library@example.com', 'Dadar, Mumbai', '', 0),
  ('Walk-in Retail Customer', 'retail', '', '', 'Pune', '', 0)
on conflict do nothing;
