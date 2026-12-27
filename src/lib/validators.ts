import { z } from "zod";

export const authorSchema = z.object({
  name: z.string().min(2, "Author name is required"),
  mobile: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  address: z.string(),
  bank_details: z.string(),
  default_royalty_percent: z.coerce.number().min(0).max(100),
  notes: z.string(),
});

export const bookSchema = z.object({
  title: z.string().min(1, "Book name is required"),
  author_id: z.string().uuid("Please select an author"),
  isbn: z.string(),
  category: z.string().min(1, "Category is required"),
  mrp: z.coerce.number().min(0, "MRP must be 0 or greater"),
  printing_cost: z.coerce.number().min(0, "Printing cost must be 0 or greater"),
  royalty_percent: z.coerce.number().min(0).max(100),
  opening_stock: z.coerce.number().int().min(0),
  low_stock_threshold: z.coerce.number().int().min(0),
  description: z.string(),
  publication_date: z.string(),
});

export const partySchema = z.object({
  name: z.string().min(2, "Party name is required"),
  party_type: z.enum(["retail", "wholesale"]),
  contact_number: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  address: z.string(),
  gst_number: z.string(),
  opening_balance: z.coerce.number(),
  notes: z.string(),
});

export const supplierSchema = z.object({
  name: z.string().min(2, "Supplier name is required"),
  contact_number: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  address: z.string(),
  gst_number: z.string(),
  opening_balance: z.coerce.number(),
  notes: z.string(),
});

export const expenseSchema = z.object({
  expense_date: z.string().min(1, "Date is required"),
  category: z.enum(["transport", "packaging", "marketing", "courier", "other"]),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  payment_method: z.enum(["cash", "upi", "bank_transfer", "cheque"]),
  vendor_name: z.string(),
  reference_number: z.string(),
  description: z.string(),
});

export const otherIncomeSchema = z
  .object({
    title: z.string().min(1, "Income title is required"),
    source: z.enum([
      "instagram",
      "facebook",
      "youtube",
      "sponsorship",
      "affiliate_marketing",
      "online_promotion",
      "other",
    ]),
    custom_source: z.string(),
    amount: z.coerce.number().positive("Amount must be greater than 0"),
    income_date: z.string().min(1, "Date is required"),
    payment_method: z.enum(["upi", "bank_transfer", "cash", "other"]),
    transaction_id: z.string(),
    description: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.source === "other" && !data.custom_source.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["custom_source"],
        message: "Please enter a custom source when Source is Other",
      });
    }
  });

export const settingsSchema = z.object({
  publication_name: z.string().min(1, "Publication name is required"),
  tagline: z.string(),
  address: z.string(),
  mobile: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  website: z.string(),
  gst_number: z.string(),
  gst_enabled: z.boolean(),
  default_gst_percent: z.coerce.number().min(0).max(100),
  bank_name: z.string(),
  account_holder_name: z.string(),
  account_number: z.string(),
  ifsc_code: z.string(),
  upi_id: z.string(),
  invoice_prefix: z.string().min(1).max(12),
  invoice_number_format: z.string().min(3),
  default_discount_percent: z.coerce.number().min(0).max(100),
  default_royalty_percent: z.coerce.number().min(0).max(100),
  default_payment_terms: z.string(),
  invoice_footer: z.string(),
  low_stock_threshold: z.coerce.number().int().min(0),
});
