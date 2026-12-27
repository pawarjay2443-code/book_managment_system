import { format, parseISO, isValid } from "date-fns";

export function formatCurrency(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatCurrencyCompact(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatCurrencyPlain(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0.00";
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumber(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat("en-IN").format(num);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const parsed = typeof dateStr === "string" ? parseISO(dateStr) : dateStr;
  if (!isValid(parsed)) return dateStr;
  return format(parsed, "dd MMM yyyy");
}

export function toInputDate(date: Date = new Date()): string {
  return format(date, "yyyy-MM-dd");
}

export function paymentMethodLabel(method: string | null | undefined): string {
  switch (method) {
    case "cash":
      return "Cash";
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "cheque":
      return "Cheque";
    case "other":
      return "Other";
    default:
      return method ? method.replace(/_/g, " ") : "—";
  }
}

export function otherIncomeSourceLabel(source: string, customSource?: string | null): string {
  switch (source) {
    case "instagram":
      return "Instagram";
    case "facebook":
      return "Facebook";
    case "youtube":
      return "YouTube";
    case "sponsorship":
      return "Sponsorship";
    case "affiliate_marketing":
      return "Affiliate Marketing";
    case "online_promotion":
      return "Online Promotion";
    case "other":
      return customSource?.trim() ? customSource.trim() : "Other";
    default:
      return source;
  }
}

export function expenseCategoryLabel(category: string): string {
  switch (category) {
    case "transport":
      return "Transport";
    case "packaging":
      return "Packaging";
    case "marketing":
      return "Marketing";
    case "courier":
      return "Courier";
    case "other":
      return "Other";
    default:
      return category;
  }
}

export function movementTypeLabel(type: string): string {
  switch (type) {
    case "opening":
      return "Opening Stock";
    case "purchase":
      return "Purchase";
    case "sale":
      return "Sale";
    case "sale_edit_reversal":
      return "Invoice Edit Reversal";
    case "sale_cancel_restore":
      return "Invoice Cancelled";
    case "purchase_cancel_reversal":
      return "Purchase Cancelled";
    case "quick_sale":
      return "Quick Sale";
    case "quick_sale_edit_reversal":
      return "Quick Sale Edit Rev.";
    case "quick_sale_cancel_restore":
      return "Quick Sale Cancelled";
    case "return":
      return "Verified Return";
    case "adjustment":
      return "Manual Adjustment";
    default:
      return type;
  }
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function errorMessage(err: unknown): string {
  if (!err) return "Something went wrong";
  if (typeof err === "string") return err;
  if (typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "An unexpected error occurred";
}

export function numberToIndianWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  const paise = Math.round((Math.abs(num) - n) * 100);
  if (n === 0 && paise === 0) return "Zero Rupees Only";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const twoDigits = (x: number): string => {
    if (x < 20) return ones[x];
    return `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`;
  };

  const threeDigits = (x: number): string => {
    if (x < 100) return twoDigits(x);
    return `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? " " + twoDigits(x % 100) : ""}`;
  };

  const parts: string[] = [];
  let rem = n;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));

  let result = `${parts.join(" ")} Rupees`;
  if (paise > 0) {
    result += ` and ${twoDigits(paise)} Paise`;
  }
  return `${result} Only`;
}
