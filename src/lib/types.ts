export type UserRole = "admin" | "staff";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "cheque";
export type InvoiceType = "retail" | "wholesale";
export type InvoiceStatus = "draft" | "confirmed" | "cancelled";
export type InvoicePaymentStatus = "paid" | "partial" | "unpaid";
export type PurchaseStatus = "draft" | "confirmed" | "cancelled";
export type PurchasePaymentStatus = "paid" | "partial" | "pending";
export type PaymentType = "customer_receipt" | "author_royalty" | "supplier_payment";
export type ExpenseCategory = "transport" | "packaging" | "marketing" | "courier" | "other";
export type OtherIncomeSource =
  | "instagram"
  | "facebook"
  | "youtube"
  | "sponsorship"
  | "affiliate_marketing"
  | "online_promotion"
  | "other";
export type OtherIncomePaymentMethod = "upi" | "bank_transfer" | "cash" | "other";
export type StockMovementType =
  | "opening"
  | "purchase"
  | "sale"
  | "sale_edit_reversal"
  | "sale_cancel_restore"
  | "purchase_cancel_reversal"
  | "quick_sale"
  | "quick_sale_edit_reversal"
  | "quick_sale_cancel_restore"
  | "return"
  | "adjustment";
export type ReturnStatus = "pending" | "verified" | "rejected";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  preferred_language?: "en" | "mr";
  language_selected?: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicationSettings {
  id: number;
  publication_name: string;
  tagline: string;
  logo_url: string | null;
  signature_url: string | null;
  qr_code_url: string | null;
  address: string;
  mobile: string;
  email: string;
  website: string;
  gst_number: string;
  gst_enabled: boolean;
  default_gst_percent: number;
  bank_name: string;
  account_holder_name: string;
  account_number: string;
  ifsc_code: string;
  upi_id: string;
  invoice_prefix: string;
  invoice_number_format: string;
  next_invoice_seq: number;
  next_purchase_seq: number;
  next_payment_seq: number;
  next_expense_seq: number;
  next_return_seq: number;
  default_discount_percent: number;
  default_royalty_percent: number;
  default_payment_terms: string;
  invoice_footer: string;
  low_stock_threshold: number;
  updated_at: string;
}

export interface Author {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  bank_details: string;
  default_royalty_percent: number;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Book {
  id: string;
  title: string;
  author_id: string;
  isbn: string | null;
  category: string;
  cover_url: string | null;
  mrp: number;
  printing_cost: number;
  royalty_percent: number;
  opening_stock: number;
  current_stock: number;
  total_sold: number;
  low_stock_threshold: number;
  description: string;
  publication_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  author?: Author | null;
}

export interface Party {
  id: string;
  name: string;
  party_type: InvoiceType;
  contact_number: string;
  email: string;
  address: string;
  gst_number: string;
  opening_balance: number;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_number: string;
  email: string;
  address: string;
  gst_number: string;
  opening_balance: number;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PurchaseItem {
  id: string;
  purchase_entry_id: string;
  book_id: string;
  book_title: string;
  quantity: number;
  printing_cost_per_copy: number;
  line_total: number;
  created_at: string;
}

export interface PurchaseEntry {
  id: string;
  purchase_number: string;
  supplier_id: string;
  purchase_date: string;
  total_cost: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: PurchasePaymentStatus;
  status: PurchaseStatus;
  notes: string;
  created_at: string;
  updated_at: string;
  supplier?: Supplier | null;
  items?: PurchaseItem[];
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  book_id: string;
  book_title: string;
  author_id: string | null;
  author_name: string;
  isbn: string;
  category: string;
  cover_url: string | null;
  quantity: number;
  mrp: number;
  unit_price: number;
  discount_percent: number;
  discount_amount: number;
  final_unit_price: number;
  line_total: number;
  printing_cost_per_copy: number;
  total_printing_cost: number;
  royalty_percent: number;
  royalty_amount: number;
  created_at: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  invoice_type: InvoiceType;
  party_id: string | null;
  customer_name: string;
  customer_address: string;
  customer_mobile: string;
  customer_gst: string;
  invoice_date: string;
  due_date: string | null;
  status: InvoiceStatus;
  payment_status: InvoicePaymentStatus;
  payment_method: PaymentMethod;
  subtotal: number;
  discount_percent: number;
  discount_amount: number;
  taxable_amount: number;
  gst_enabled: boolean;
  gst_percent: number;
  gst_amount: number;
  grand_total: number;
  paid_amount: number;
  balance_amount: number;
  total_mrp_value: number;
  total_printing_cost: number;
  total_royalty: number;
  notes: string;
  terms: string;
  created_at: string;
  updated_at: string;
  items?: InvoiceItem[];
  party?: Party | null;
}

export interface BookReturn {
  id: string;
  return_number: string;
  invoice_id: string | null;
  party_id: string | null;
  book_id: string;
  book_title: string;
  author_id: string | null;
  quantity: number;
  mrp: number;
  unit_price: number;
  refund_amount: number;
  printing_cost_reversal: number;
  royalty_percent: number;
  royalty_reversal: number;
  return_date: string;
  reason: string;
  status: ReturnStatus;
  verified_at: string | null;
  created_at: string;
}

export interface StockMovement {
  id: string;
  book_id: string;
  movement_type: StockMovementType;
  quantity_change: number;
  stock_before: number;
  stock_after: number;
  reference_type: string | null;
  reference_id: string | null;
  unit_cost: number | null;
  notes: string;
  created_at: string;
  book?: { title: string; isbn: string | null } | null;
}

export interface AuthorRoyalty {
  id: string;
  author_id: string;
  book_id: string | null;
  invoice_id: string | null;
  invoice_item_id: string | null;
  quick_sale_id: string | null;
  return_id: string | null;
  entry_type: "earned" | "reversal" | "adjustment";
  quantity: number;
  mrp: number;
  gross_mrp_sales: number;
  royalty_percent: number;
  royalty_amount: number;
  notes: string;
  transaction_date: string;
  created_at: string;
  author?: { name: string } | null;
  book?: { title: string } | null;
  invoice?: { invoice_number: string } | null;
}

export interface Payment {
  id: string;
  payment_number: string;
  payment_type: PaymentType;
  party_id: string | null;
  author_id: string | null;
  supplier_id: string | null;
  invoice_id: string | null;
  purchase_entry_id: string | null;
  amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_number: string;
  notes: string;
  created_at: string;
  party?: { name: string } | null;
  author?: { name: string } | null;
  supplier?: { name: string } | null;
  invoice?: { invoice_number: string } | null;
  purchase_entry?: { purchase_number: string } | null;
}

export interface Expense {
  id: string;
  expense_number: string;
  expense_date: string;
  category: ExpenseCategory;
  amount: number;
  payment_method: PaymentMethod;
  vendor_name: string;
  reference_number: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface QuickSaleItem {
  id: string;
  quick_sale_id: string;
  book_id: string;
  book_title_snapshot: string;
  author_id: string | null;
  author_name_snapshot: string;
  original_mrp: number;
  quantity: number;
  discount_percentage: number;
  discount_amount: number;
  final_unit_price: number;
  line_total: number;
  printing_cost_per_copy: number;
  total_printing_cost: number;
  royalty_percent: number;
  royalty_amount: number;
  created_at: string;
}

export interface QuickSale {
  id: string;
  sale_number: string | null;
  sale_date: string;
  subtotal: number;
  total_discount: number;
  grand_total: number;
  payment_method: PaymentMethod | null;
  status: "confirmed" | "cancelled";
  total_mrp_value: number;
  total_printing_cost: number;
  total_royalty: number;
  notes: string;
  created_at: string;
  updated_at: string;
  items?: QuickSaleItem[];
}

export interface OtherIncome {
  id: string;
  title: string;
  source: OtherIncomeSource;
  custom_source: string;
  amount: number;
  income_date: string;
  payment_method: OtherIncomePaymentMethod;
  transaction_id: string;
  description: string;
  created_at: string;
  updated_at: string;
}
