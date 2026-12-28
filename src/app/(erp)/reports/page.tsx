"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, BarChart3 } from "lucide-react";
import { format, startOfYear } from "date-fns";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type {
  Author,
  AuthorRoyalty,
  Book,
  BookReturn,
  Expense,
  Invoice,
  InvoiceItem,
  Party,
  Payment,
  QuickSale,
  QuickSaleItem,
} from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { usePublication } from "@/lib/settings/PublicationContext";
import { errorMessage, formatCurrencyPlain, formatDate, toInputDate } from "@/lib/format";
import { downloadTableReportPdf } from "@/lib/pdf/report-pdf";
import { exportToExcel } from "@/lib/export/excel";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

type SalesSourceFilter = "all" | "invoice" | "quick_sale";

type ReportId =
  | "profit_loss"
  | "daily_sales"
  | "monthly_sales"
  | "yearly_sales"
  | "book_sales"
  | "author_sales"
  | "stock"
  | "low_stock"
  | "printing_cost"
  | "author_royalty"
  | "party_ledger"
  | "outstanding"
  | "discount";

const REPORT_LIST: Array<{ id: ReportId; label: string }> = [
  { id: "profit_loss", label: "Profit & Loss Report" },
  { id: "daily_sales", label: "Daily Sales" },
  { id: "monthly_sales", label: "Monthly Sales" },
  { id: "yearly_sales", label: "Yearly Sales" },
  { id: "book_sales", label: "Book-wise Sales & Profit" },
  { id: "author_sales", label: "Author-wise Sales & Profit" },
  { id: "stock", label: "Stock Report" },
  { id: "low_stock", label: "Low Stock Report" },
  { id: "printing_cost", label: "Printing Cost Report" },
  { id: "author_royalty", label: "Author Royalty Report" },
  { id: "party_ledger", label: "Party Ledger Summary" },
  { id: "outstanding", label: "Outstanding Payments" },
  { id: "discount", label: "Discount Report" },
];

interface UnifiedSaleRow {
  source: "invoice" | "quick_sale";
  sourceLabel: string;
  ref: string;
  date: string;
  customer: string;
  mobile: string;
  subtotal: number;
  mrpValue: number;
  discountPercent: number;
  discountAmount: number;
  revenueExclGst: number;
  gstAmount: number;
  grandTotal: number;
  paidAmount: number;
  balanceAmount: number;
  printingCost: number;
  royalty: number;
}

interface UnifiedItemRow {
  source: "invoice" | "quick_sale";
  bookKey: string;
  bookTitle: string;
  authorKey: string;
  authorName: string;
  quantity: number;
  mrpTotal: number;
  revenue: number;
  printingCost: number;
  royalty: number;
}

export default function ReportsPage() {
  const { t } = useLanguage();
  const { publicationName, logoUrl } = usePublication();
  const [reportId, setReportId] = useState<ReportId>("profit_loss");
  const [salesSource, setSalesSource] = useState<SalesSourceFilter>("all");
  const [startDate, setStartDate] = useState(format(startOfYear(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(toInputDate());
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [books, setBooks] = useState<Book[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<Array<InvoiceItem & { invoice?: { invoice_date: string; status: string } | null }>>([]);
  const [quickSales, setQuickSales] = useState<QuickSale[]>([]);
  const [quickSaleItems, setQuickSaleItems] = useState<Array<QuickSaleItem & { sale?: { sale_date: string; status: string } | null }>>([]);
  const [royalties, setRoyalties] = useState<AuthorRoyalty[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [returns, setReturns] = useState<BookReturn[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [bRes, aRes, pRes, iRes, iiRes, qsRes, qsiRes, rRes, payRes, eRes, retRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(name)").order("title"),
        supabase.from("authors").select("*").order("name"),
        supabase.from("parties").select("*").order("name"),
        supabase.from("invoices").select("*").order("invoice_date", { ascending: false }),
        supabase.from("invoice_items").select("*, invoice:invoices(invoice_date, status)"),
        supabase.from("quick_sales").select("*").order("sale_date", { ascending: false }),
        supabase.from("quick_sale_items").select("*, sale:quick_sales(sale_date, status)"),
        supabase.from("author_royalties").select("*, author:authors(name)"),
        supabase.from("payments").select("*"),
        supabase.from("expenses").select("*").order("expense_date", { ascending: false }),
        supabase.from("book_returns").select("*").eq("status", "verified"),
      ]);
      if (bRes.error) throw bRes.error;
      setBooks((bRes.data as Book[]) || []);
      setAuthors((aRes.data as Author[]) || []);
      setParties((pRes.data as Party[]) || []);
      setInvoices((iRes.data as Invoice[]) || []);
      setInvoiceItems(((iiRes.data as unknown) as Array<InvoiceItem & { invoice?: { invoice_date: string; status: string } | null }>) || []);
      setQuickSales((qsRes.data as QuickSale[]) || []);
      setQuickSaleItems(((qsiRes.data as unknown) as Array<QuickSaleItem & { sale?: { sale_date: string; status: string } | null }>) || []);
      setRoyalties((rRes.data as AuthorRoyalty[]) || []);
      setPayments((payRes.data as Payment[]) || []);
      setExpenses((eRes.data as Expense[]) || []);
      setReturns((retRes.data as BookReturn[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const inRange = useCallback(
    (dateStr: string | null | undefined) => {
      if (!dateStr) return false;
      const d = dateStr.slice(0, 10);
      return (!startDate || d >= startDate) && (!endDate || d <= endDate);
    },
    [startDate, endDate]
  );

  const matchesSource = useCallback(
    (src: "invoice" | "quick_sale") => salesSource === "all" || salesSource === src,
    [salesSource]
  );

  const unifiedSales = useMemo((): UnifiedSaleRow[] => {
    const out: UnifiedSaleRow[] = [];
    if (matchesSource("invoice")) {
      invoices
        .filter((i) => i.status === "confirmed" && inRange(i.invoice_date))
        .forEach((i) => {
          out.push({
            source: "invoice",
            sourceLabel: "Invoice",
            ref: i.invoice_number,
            date: i.invoice_date,
            customer: i.customer_name,
            mobile: i.customer_mobile || "—",
            subtotal: Number(i.subtotal || 0),
            mrpValue: Number(i.total_mrp_value || 0),
            discountPercent: Number(i.discount_percent || 0),
            discountAmount: Number(i.discount_amount || 0),
            revenueExclGst: Number(i.taxable_amount || 0),
            gstAmount: Number(i.gst_amount || 0),
            grandTotal: Number(i.grand_total || 0),
            paidAmount: Number(i.paid_amount || 0),
            balanceAmount: Number(i.balance_amount || 0),
            printingCost: Number(i.total_printing_cost || 0),
            royalty: Number(i.total_royalty || 0),
          });
        });
    }
    if (matchesSource("quick_sale")) {
      quickSales
        .filter((q) => q.status === "confirmed" && inRange(q.sale_date))
        .forEach((q) => {
          const discPct = q.subtotal > 0 ? (Number(q.total_discount || 0) / Number(q.subtotal)) * 100 : 0;
          out.push({
            source: "quick_sale",
            sourceLabel: "Quick Sale",
            ref: q.sale_number || "Direct Sale",
            date: q.sale_date,
            customer: "Quick Sale Buyer",
            mobile: "—",
            subtotal: Number(q.subtotal || 0),
            mrpValue: Number(q.total_mrp_value || 0),
            discountPercent: discPct,
            discountAmount: Number(q.total_discount || 0),
            revenueExclGst: Number(q.grand_total || 0),
            gstAmount: 0,
            grandTotal: Number(q.grand_total || 0),
            paidAmount: Number(q.grand_total || 0),
            balanceAmount: 0,
            printingCost: Number(q.total_printing_cost || 0),
            royalty: Number(q.total_royalty || 0),
          });
        });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [invoices, quickSales, inRange, matchesSource]);

  const unifiedItems = useMemo((): UnifiedItemRow[] => {
    const out: UnifiedItemRow[] = [];
    if (matchesSource("invoice")) {
      invoiceItems
        .filter((it) => it.invoice?.status === "confirmed" && inRange(it.invoice.invoice_date))
        .forEach((it) => {
          out.push({
            source: "invoice",
            bookKey: it.book_id,
            bookTitle: it.book_title,
            authorKey: it.author_id || it.author_name,
            authorName: it.author_name,
            quantity: Number(it.quantity),
            mrpTotal: Number(it.mrp) * Number(it.quantity),
            revenue: Number(it.line_total),
            printingCost: Number(it.total_printing_cost),
            royalty: Number(it.royalty_amount),
          });
        });
    }
    if (matchesSource("quick_sale")) {
      quickSaleItems
        .filter((it) => it.sale?.status === "confirmed" && inRange(it.sale.sale_date))
        .forEach((it) => {
          out.push({
            source: "quick_sale",
            bookKey: it.book_id,
            bookTitle: it.book_title_snapshot,
            authorKey: it.author_id || it.author_name_snapshot,
            authorName: it.author_name_snapshot,
            quantity: Number(it.quantity),
            mrpTotal: Number(it.original_mrp) * Number(it.quantity),
            revenue: Number(it.line_total),
            printingCost: Number(it.total_printing_cost),
            royalty: Number(it.royalty_amount),
          });
        });
    }
    return out;
  }, [invoiceItems, quickSaleItems, inRange, matchesSource]);

  const sourceLabelText =
    salesSource === "all"
      ? "All Sales (Regular Invoices + Quick Sales)"
      : salesSource === "invoice"
      ? "Regular Invoices Only"
      : "Quick Sales Only";

  const reportData = useMemo((): {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    summary: Array<[string, string]>;
  } => {
    const rangeExpenses = expenses.filter((e) => inRange(e.expense_date));
    const rangeReturns = returns.filter((r) => inRange(r.return_date));
    const returnDeduction = matchesSource("invoice") ? rangeReturns.reduce((s, r) => s + Number(r.refund_amount || 0), 0) : 0;
    const returnPrintRev = matchesSource("invoice") ? rangeReturns.reduce((s, r) => s + Number(r.printing_cost_reversal || 0), 0) : 0;
    const rangeRoyalties = royalties.filter((r) => {
      if (!inRange(r.transaction_date)) return false;
      if (salesSource === "all") return true;
      if (salesSource === "invoice") return Boolean(r.invoice_id || r.return_id);
      return Boolean(r.quick_sale_id);
    });

    switch (reportId) {
      case "profit_loss": {
        const invRev = invoices.filter((i) => i.status === "confirmed" && inRange(i.invoice_date)).reduce((s, i) => s + Number(i.taxable_amount || 0), 0) - rangeReturns.reduce((s, r) => s + Number(r.refund_amount || 0), 0);
        const qsRev = quickSales.filter((q) => q.status === "confirmed" && inRange(q.sale_date)).reduce((s, q) => s + Number(q.grand_total || 0), 0);
        const salesRev = unifiedSales.reduce((s, x) => s + x.revenueExclGst, 0) - returnDeduction;
        const gstCollected = unifiedSales.reduce((s, x) => s + x.gstAmount, 0);
        const printCost = unifiedSales.reduce((s, x) => s + x.printingCost, 0) - returnPrintRev;
        const royalty = rangeRoyalties.reduce((s, r) => s + Number(r.royalty_amount || 0), 0);
        const opExp = rangeExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
        const grossProfit = salesRev - printCost - royalty;
        const netProfit = grossProfit - opExp;

        const rows: Array<Array<string | number>> = [];
        if (salesSource === "all") {
          rows.push(["Regular Invoice Sales (Excl. GST, after returns)", "Income", formatCurrencyPlain(invRev)]);
          rows.push(["Quick Sale Revenue", "Income", formatCurrencyPlain(qsRev)]);
        }
        rows.push(["Total Sales Revenue", "Total Income", formatCurrencyPlain(salesRev)]);
        rows.push(["Printing Cost of Sold Copies (COGS)", "Direct Cost", formatCurrencyPlain(printCost)]);
        rows.push(["Author Royalty Earned (MRP-based)", "Direct Cost", formatCurrencyPlain(royalty)]);
        rows.push(["Gross Profit (Before Other Expenses)", "Subtotal", formatCurrencyPlain(grossProfit)]);

        ["transport", "packaging", "marketing", "courier", "other"].forEach((cat) => {
          rows.push([
            `Operating Expense (${cat.charAt(0).toUpperCase() + cat.slice(1)})`,
            "Deduction",
            formatCurrencyPlain(rangeExpenses.filter((e) => e.category === cat).reduce((s, e) => s + Number(e.amount || 0), 0)),
          ]);
        });
        rows.push(["Total Operating Expenses", "Total Deduction", formatCurrencyPlain(opExp)]);
        rows.push(["Net Profit / (Loss)", "Net Result", formatCurrencyPlain(netProfit)]);
        rows.push(["GST Collected (Excluded from Profit)", "Info", formatCurrencyPlain(gstCollected)]);

        return {
          title: "Profit & Loss Report",
          headers: ["Particulars", "Type", "Amount (Rs.)"],
          rows,
          summary: [
            ["Sales Revenue", `Rs. ${formatCurrencyPlain(salesRev)}`],
            ["Gross Profit", `Rs. ${formatCurrencyPlain(grossProfit)}`],
            ["Net Profit", `Rs. ${formatCurrencyPlain(netProfit)}`],
          ],
        };
      }

      case "daily_sales":
      case "monthly_sales":
      case "yearly_sales": {
        const groupMap = new Map<string, { inv: number; qs: number; count: number; mrp: number; disc: number; revenue: number; gst: number; total: number }>();
        unifiedSales.forEach((s) => {
          const key = reportId === "daily_sales" ? s.date : reportId === "monthly_sales" ? s.date.slice(0, 7) : s.date.slice(0, 4);
          const cur = groupMap.get(key) || { inv: 0, qs: 0, count: 0, mrp: 0, disc: 0, revenue: 0, gst: 0, total: 0 };
          cur.count += 1;
          if (s.source === "invoice") cur.inv += s.revenueExclGst;
          else cur.qs += s.revenueExclGst;
          cur.mrp += s.mrpValue;
          cur.disc += s.discountAmount;
          cur.revenue += s.revenueExclGst;
          cur.gst += s.gstAmount;
          cur.total += s.grandTotal;
          groupMap.set(key, cur);
        });
        const sorted = Array.from(groupMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
        return {
          title: reportId === "daily_sales" ? "Daily Sales Report" : reportId === "monthly_sales" ? "Monthly Sales Report" : "Yearly Sales Report",
          headers: ["Period", "Entries", "Invoice Sales", "Quick Sales", "Discount", "Revenue Excl. GST", "Grand Total"],
          rows: sorted.map(([k, v]) => [k, v.count, formatCurrencyPlain(v.inv), formatCurrencyPlain(v.qs), formatCurrencyPlain(v.disc), formatCurrencyPlain(v.revenue), formatCurrencyPlain(v.total)]),
          summary: [
            ["Entries", String(unifiedSales.length)],
            ["Revenue", `Rs. ${formatCurrencyPlain(sorted.reduce((s, [, v]) => s + v.revenue, 0))}`],
            ["Grand Total", `Rs. ${formatCurrencyPlain(sorted.reduce((s, [, v]) => s + v.total, 0))}`],
          ],
        };
      }

      case "book_sales": {
        const map = new Map<string, { title: string; author: string; invQty: number; qsQty: number; qty: number; mrp: number; revenue: number; print: number; royalty: number }>();
        unifiedItems.forEach((it) => {
          const cur = map.get(it.bookKey) || { title: it.bookTitle, author: it.authorName, invQty: 0, qsQty: 0, qty: 0, mrp: 0, revenue: 0, print: 0, royalty: 0 };
          if (it.source === "invoice") cur.invQty += it.quantity;
          else cur.qsQty += it.quantity;
          cur.qty += it.quantity;
          cur.mrp += it.mrpTotal;
          cur.revenue += it.revenue;
          cur.print += it.printingCost;
          cur.royalty += it.royalty;
          map.set(it.bookKey, cur);
        });
        const rows = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
        return {
          title: "Book-wise Sales & Profit Report",
          headers: ["Book Title", "Author", "Inv Qty", "QS Qty", "Total Qty", "Revenue", "Print Cost", "Royalty", "Gross Profit"],
          rows: rows.map((r) => [r.title, r.author, r.invQty, r.qsQty, r.qty, formatCurrencyPlain(r.revenue), formatCurrencyPlain(r.print), formatCurrencyPlain(r.royalty), formatCurrencyPlain(r.revenue - r.print - r.royalty)]),
          summary: [
            ["Titles", String(rows.length)],
            ["Copies Sold", String(rows.reduce((s, r) => s + r.qty, 0))],
            ["Gross Profit", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + (r.revenue - r.print - r.royalty), 0))}`],
          ],
        };
      }

      case "author_sales": {
        const map = new Map<string, { name: string; invQty: number; qsQty: number; qty: number; mrp: number; revenue: number; print: number; royalty: number }>();
        unifiedItems.forEach((it) => {
          const cur = map.get(it.authorKey) || { name: it.authorName, invQty: 0, qsQty: 0, qty: 0, mrp: 0, revenue: 0, print: 0, royalty: 0 };
          if (it.source === "invoice") cur.invQty += it.quantity;
          else cur.qsQty += it.quantity;
          cur.qty += it.quantity;
          cur.mrp += it.mrpTotal;
          cur.revenue += it.revenue;
          cur.print += it.printingCost;
          cur.royalty += it.royalty;
          map.set(it.authorKey, cur);
        });
        const rows = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
        return {
          title: "Author-wise Sales & Profit Report",
          headers: ["Author", "Inv Qty", "QS Qty", "Total Qty", "Net Revenue", "Print Cost", "Royalty", "Gross Profit"],
          rows: rows.map((r) => [r.name, r.invQty, r.qsQty, r.qty, formatCurrencyPlain(r.revenue), formatCurrencyPlain(r.print), formatCurrencyPlain(r.royalty), formatCurrencyPlain(r.revenue - r.print - r.royalty)]),
          summary: [
            ["Authors", String(rows.length)],
            ["Total Royalty", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + r.royalty, 0))}`],
            ["Total Profit", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + (r.revenue - r.print - r.royalty), 0))}`],
          ],
        };
      }

      case "stock":
      case "low_stock": {
        const list = reportId === "low_stock" ? books.filter((b) => b.current_stock <= b.low_stock_threshold) : books;
        return {
          title: reportId === "low_stock" ? "Low Stock Alert Report" : "Complete Stock Report",
          headers: ["Book Title", "Author", "ISBN", "Opening", "Sold", "Available", "Threshold", "Cost Value (Rs.)"],
          rows: list.map((b) => [b.title, b.author?.name || "—", b.isbn || "—", b.opening_stock, b.total_sold, b.current_stock, b.low_stock_threshold, formatCurrencyPlain(Number(b.current_stock) * Number(b.printing_cost))]),
          summary: [
            ["Titles", String(list.length)],
            ["Stock Qty", String(list.reduce((s, b) => s + Number(b.current_stock), 0))],
            ["Cost Value", `Rs. ${formatCurrencyPlain(list.reduce((s, b) => s + Number(b.current_stock) * Number(b.printing_cost), 0))}`],
          ],
        };
      }

      case "printing_cost": {
        return {
          title: "Printing Cost Report (COGS)",
          headers: ["Source", "Reference", "Date", "Customer", "Revenue", "Printing Cost", "Royalty"],
          rows: unifiedSales.map((s) => [s.sourceLabel, s.ref, formatDate(s.date), s.customer, formatCurrencyPlain(s.revenueExclGst), formatCurrencyPlain(s.printingCost), formatCurrencyPlain(s.royalty)]),
          summary: [
            ["Records", String(unifiedSales.length)],
            ["Printing Cost", `Rs. ${formatCurrencyPlain(unifiedSales.reduce((s, x) => s + x.printingCost, 0))}`],
            ["Revenue", `Rs. ${formatCurrencyPlain(unifiedSales.reduce((s, x) => s + x.revenueExclGst, 0))}`],
          ],
        };
      }

      case "author_royalty": {
        const rows = authors.map((a) => {
          const earned = rangeRoyalties.filter((r) => r.author_id === a.id).reduce((s, r) => s + Number(r.royalty_amount), 0);
          const paid = payments.filter((p) => p.payment_type === "author_royalty" && p.author_id === a.id && inRange(p.payment_date)).reduce((s, p) => s + Number(p.amount), 0);
          const earnedAll = royalties.filter((r) => r.author_id === a.id).reduce((s, r) => s + Number(r.royalty_amount), 0);
          const paidAll = payments.filter((p) => p.payment_type === "author_royalty" && p.author_id === a.id).reduce((s, p) => s + Number(p.amount), 0);
          return [a.name, `${a.default_royalty_percent}%`, formatCurrencyPlain(earned), formatCurrencyPlain(paid), formatCurrencyPlain(earnedAll - paidAll)];
        });
        return {
          title: "Author Royalty Report",
          headers: ["Author Name", "Default %", "Earned (Period)", "Paid (Period)", "Pending (All-Time)"],
          rows,
          summary: [
            ["Authors", String(authors.length)],
            ["Period Earned", `Rs. ${formatCurrencyPlain(rangeRoyalties.reduce((s, r) => s + Number(r.royalty_amount), 0))}`],
            ["Total Pending", `Rs. ${formatCurrencyPlain(royalties.reduce((s, r) => s + Number(r.royalty_amount), 0) - payments.filter((p) => p.payment_type === "author_royalty").reduce((s, p) => s + Number(p.amount), 0))}`],
          ],
        };
      }

      case "party_ledger": {
        const rows = parties.map((p) => {
          const invTotal = invoices.filter((i) => i.status === "confirmed" && i.party_id === p.id).reduce((s, i) => s + Number(i.grand_total), 0);
          const paid = payments.filter((x) => x.payment_type === "customer_receipt" && x.party_id === p.id).reduce((s, x) => s + Number(x.amount), 0);
          return [p.name, p.party_type.toUpperCase(), formatCurrencyPlain(p.opening_balance), formatCurrencyPlain(invTotal), formatCurrencyPlain(paid), formatCurrencyPlain(Number(p.opening_balance || 0) + invTotal - paid)];
        });
        return {
          title: "Party Ledger Summary",
          headers: ["Party Name", "Type", "Opening Bal.", "Total Billed", "Total Paid", "Outstanding"],
          rows,
          summary: [
            ["Parties", String(parties.length)],
            ["Total Outstanding", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + Number(String(r[5]).replace(/,/g, "")), 0))}`],
          ],
        };
      }

      case "outstanding": {
        const due = invoices.filter((i) => i.status === "confirmed" && Number(i.balance_amount) > 0 && inRange(i.invoice_date));
        return {
          title: "Outstanding Payments Report",
          headers: ["Invoice #", "Date", "Due Date", "Customer", "Mobile", "Total", "Paid", "Balance Due"],
          rows: due.map((i) => [i.invoice_number, formatDate(i.invoice_date), i.due_date ? formatDate(i.due_date) : "On Receipt", i.customer_name, i.customer_mobile || "—", formatCurrencyPlain(i.grand_total), formatCurrencyPlain(i.paid_amount), formatCurrencyPlain(i.balance_amount)]),
          summary: [
            ["Pending Bills", String(due.length)],
            ["Total Receivable", `Rs. ${formatCurrencyPlain(due.reduce((s, i) => s + Number(i.balance_amount), 0))}`],
          ],
        };
      }

      case "discount": {
        return {
          title: "Discount Report",
          headers: ["Source", "Reference", "Date", "Customer", "Subtotal", "Disc %", "Discount Amt", "Net Total"],
          rows: unifiedSales.map((s) => [s.sourceLabel, s.ref, formatDate(s.date), s.customer, formatCurrencyPlain(s.subtotal), `${s.discountPercent.toFixed(1)}%`, formatCurrencyPlain(s.discountAmount), formatCurrencyPlain(s.grandTotal)]),
          summary: [
            ["Entries", String(unifiedSales.length)],
            ["Total Discount", `Rs. ${formatCurrencyPlain(unifiedSales.reduce((s, x) => s + x.discountAmount, 0))}`],
            ["Net Total", `Rs. ${formatCurrencyPlain(unifiedSales.reduce((s, x) => s + x.grandTotal, 0))}`],
          ],
        };
      }
    }
  }, [reportId, salesSource, books, authors, parties, invoices, quickSales, royalties, payments, expenses, returns, unifiedSales, unifiedItems, inRange, matchesSource]);

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadTableReportPdf({
        title: reportData.title,
        subtitle: `${sourceLabelText} | Period: ${formatDate(startDate)} to ${formatDate(endDate)}`,
        publicationName,
        logoUrl,
        headers: reportData.headers,
        rows: reportData.rows,
        summaryLines: reportData.summary,
        filename: `${reportId}-${salesSource}-${startDate}-to-${endDate}`,
      });
      toast.success("PDF report downloaded");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    const excelRows = reportData.rows.map((row) => {
      const obj: Record<string, string | number> = {};
      reportData.headers.forEach((h, idx) => {
        obj[h] = row[idx];
      });
      return obj;
    });
    exportToExcel(`${reportId}-${salesSource}-${startDate}-to-${endDate}`, reportData.title, excelRows);
    toast.success("Excel report downloaded");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.reports.title}
        description={t.reports.description}
        action={
          <>
            <Button variant="outline" onClick={handleExportExcel} disabled={loading}>
              <FileSpreadsheet className="h-4 w-4" />
              {t.common.exportExcel}
            </Button>
            <Button onClick={handleExportPdf} disabled={loading} loading={exportingPdf}>
              <Download className="h-4 w-4" />
              {t.common.exportPdf}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4 sm:gap-6">
        {/* Mobile dropdown report picker */}
        <div className="xl:hidden">
          <Select
            label={t.reports.availableReports}
            value={reportId}
            onChange={(e) => setReportId(e.target.value as ReportId)}
          >
            {REPORT_LIST.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        </div>

        {/* Desktop sidebar report list */}
        <Card className="hidden xl:block xl:col-span-1 h-fit">
          <CardHeader title={t.reports.availableReports} action={<BarChart3 className="h-4 w-4 text-[#2563EB]" />} />
          <div className="p-2 space-y-0.5">
            {REPORT_LIST.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setReportId(r.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  reportId === r.id ? "bg-blue-50 text-[#2563EB]" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </Card>

        <div className="xl:col-span-3 space-y-4 min-w-0">
          <Card>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <Select
                label={t.reports.salesSourceFilter}
                value={salesSource}
                onChange={(e) => setSalesSource(e.target.value as SalesSourceFilter)}
              >
                <option value="all">{t.reports.allSales}</option>
                <option value="invoice">{t.reports.invoicesOnly}</option>
                <option value="quick_sale">{t.reports.quickSalesOnly}</option>
              </Select>
              <Input label={t.common.fromDate} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <Input label={t.common.toDate} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </CardContent>
            <div className="px-3.5 sm:px-5 pb-3.5 sm:pb-4 flex flex-wrap gap-2 sm:gap-3">
              {reportData.summary.map(([k, v]) => (
                <div key={k} className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-100 text-xs flex-1 min-w-[120px] sm:flex-initial">
                  <p className="text-slate-500 text-[10px] uppercase font-medium">{k}</p>
                  <p className="font-bold text-slate-900 tabular-nums mt-0.5">{v}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title={reportData.title}
              description={`${sourceLabelText} • ${formatDate(startDate)} to ${formatDate(endDate)}`}
            />
            {loading ? (
              <LoadingState />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                      {reportData.headers.map((h) => (
                        <th key={h} className="px-4 py-3 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={reportData.headers.length} className="px-4 py-10 text-center text-xs text-slate-500">
                          No records found for this filter and date range.
                        </td>
                      </tr>
                    ) : (
                      reportData.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/60">
                          {row.map((cell, ci) => (
                            <td key={ci} className="px-4 py-2.5 text-xs text-slate-800 whitespace-nowrap tabular-nums">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
