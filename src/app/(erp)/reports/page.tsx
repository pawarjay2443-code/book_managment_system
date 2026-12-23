"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, BarChart3 } from "lucide-react";
import { format, startOfYear } from "date-fns";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Author, AuthorRoyalty, Book, BookReturn, Expense, Invoice, InvoiceItem, Party, Payment } from "@/lib/types";
import { errorMessage, formatCurrencyPlain, formatDate, toInputDate } from "@/lib/format";
import { downloadTableReportPdf } from "@/lib/pdf/report-pdf";
import { exportToExcel } from "@/lib/export/excel";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

type ReportId =
  | "daily_sales"
  | "monthly_sales"
  | "yearly_sales"
  | "book_sales"
  | "author_sales"
  | "stock"
  | "low_stock"
  | "printing_cost"
  | "author_royalty"
  | "profit_loss"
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

export default function ReportsPage() {
  const [reportId, setReportId] = useState<ReportId>("profit_loss");
  const [startDate, setStartDate] = useState(format(startOfYear(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(toInputDate());
  const [loading, setLoading] = useState(true);

  const [books, setBooks] = useState<Book[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<Array<InvoiceItem & { invoice?: { invoice_date: string; status: string } | null }>>([]);
  const [royalties, setRoyalties] = useState<AuthorRoyalty[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [returns, setReturns] = useState<BookReturn[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [bRes, aRes, pRes, iRes, iiRes, rRes, payRes, eRes, retRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(name)").order("title"),
        supabase.from("authors").select("*").order("name"),
        supabase.from("parties").select("*").order("name"),
        supabase.from("invoices").select("*").order("invoice_date", { ascending: false }),
        supabase.from("invoice_items").select("*, invoice:invoices(invoice_date, status)"),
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
      setInvoiceItems(
        ((iiRes.data as unknown) as Array<InvoiceItem & { invoice?: { invoice_date: string; status: string } | null }>) || []
      );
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

  const reportData = useMemo((): {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    summary: Array<[string, string]>;
  } => {
    const confInvoices = invoices.filter((i) => i.status === "confirmed" && inRange(i.invoice_date));
    const confItems = invoiceItems.filter(
      (it) => it.invoice?.status === "confirmed" && inRange(it.invoice.invoice_date)
    );
    const rangeExpenses = expenses.filter((e) => inRange(e.expense_date));
    const rangeReturns = returns.filter((r) => inRange(r.return_date));
    const rangeRoyalties = royalties.filter((r) => inRange(r.transaction_date));

    switch (reportId) {
      case "profit_loss": {
        const salesRev = confInvoices.reduce((s, i) => s + Number(i.taxable_amount || 0), 0) - rangeReturns.reduce((s, r) => s + Number(r.refund_amount || 0), 0);
        const gstCollected = confInvoices.reduce((s, i) => s + Number(i.gst_amount || 0), 0);
        const printCost = confInvoices.reduce((s, i) => s + Number(i.total_printing_cost || 0), 0) - rangeReturns.reduce((s, r) => s + Number(r.printing_cost_reversal || 0), 0);
        const royalty = rangeRoyalties.reduce((s, r) => s + Number(r.royalty_amount || 0), 0);
        const opExp = rangeExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
        const grossProfit = salesRev - printCost - royalty;
        const netProfit = grossProfit - opExp;

        const expByCat = ["transport", "packaging", "marketing", "courier", "other"].map((cat) => [
          `Operating Expense (${cat.charAt(0).toUpperCase() + cat.slice(1)})`,
          "Deduction",
          formatCurrencyPlain(rangeExpenses.filter((e) => e.category === cat).reduce((s, e) => s + Number(e.amount || 0), 0)),
        ]);

        return {
          title: "Profit & Loss Report",
          headers: ["Particulars", "Type", "Amount (Rs.)"],
          rows: [
            ["Actual Sales Revenue (Discounted, Excl. GST)", "Income", formatCurrencyPlain(salesRev)],
            ["Printing Cost of Sold Copies (COGS)", "Direct Cost", formatCurrencyPlain(printCost)],
            ["Author Royalty Earned (MRP-based)", "Direct Cost", formatCurrencyPlain(royalty)],
            ["Gross Profit (Before Other Expenses)", "Subtotal", formatCurrencyPlain(grossProfit)],
            ...expByCat,
            ["Total Operating Expenses", "Total Deduction", formatCurrencyPlain(opExp)],
            ["Net Profit / (Loss)", "Net Result", formatCurrencyPlain(netProfit)],
            ["GST Collected (Excluded from Profit)", "Info", formatCurrencyPlain(gstCollected)],
          ],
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
        const groupMap = new Map<string, { bills: number; mrp: number; disc: number; revenue: number; gst: number; total: number }>();
        confInvoices.forEach((inv) => {
          const key =
            reportId === "daily_sales"
              ? inv.invoice_date
              : reportId === "monthly_sales"
              ? inv.invoice_date.slice(0, 7)
              : inv.invoice_date.slice(0, 4);
          const cur = groupMap.get(key) || { bills: 0, mrp: 0, disc: 0, revenue: 0, gst: 0, total: 0 };
          cur.bills += 1;
          cur.mrp += Number(inv.total_mrp_value || 0);
          cur.disc += Number(inv.discount_amount || 0);
          cur.revenue += Number(inv.taxable_amount || 0);
          cur.gst += Number(inv.gst_amount || 0);
          cur.total += Number(inv.grand_total || 0);
          groupMap.set(key, cur);
        });
        const sorted = Array.from(groupMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
        const sumTotal = sorted.reduce((s, [, v]) => s + v.total, 0);
        const sumRev = sorted.reduce((s, [, v]) => s + v.revenue, 0);
        return {
          title: reportId === "daily_sales" ? "Daily Sales Report" : reportId === "monthly_sales" ? "Monthly Sales Report" : "Yearly Sales Report",
          headers: ["Period", "Bills", "MRP Value (Rs.)", "Discount (Rs.)", "Revenue Excl. GST", "GST", "Grand Total"],
          rows: sorted.map(([k, v]) => [k, v.bills, formatCurrencyPlain(v.mrp), formatCurrencyPlain(v.disc), formatCurrencyPlain(v.revenue), formatCurrencyPlain(v.gst), formatCurrencyPlain(v.total)]),
          summary: [
            ["Total Bills", String(confInvoices.length)],
            ["Net Revenue", `Rs. ${formatCurrencyPlain(sumRev)}`],
            ["Grand Total", `Rs. ${formatCurrencyPlain(sumTotal)}`],
          ],
        };
      }

      case "book_sales": {
        const map = new Map<string, { title: string; author: string; qty: number; mrp: number; revenue: number; print: number; royalty: number }>();
        confItems.forEach((it) => {
          const cur = map.get(it.book_id) || { title: it.book_title, author: it.author_name, qty: 0, mrp: 0, revenue: 0, print: 0, royalty: 0 };
          cur.qty += Number(it.quantity);
          cur.mrp += Number(it.mrp) * Number(it.quantity);
          cur.revenue += Number(it.line_total);
          cur.print += Number(it.total_printing_cost);
          cur.royalty += Number(it.royalty_amount);
          map.set(it.book_id, cur);
        });
        const rows = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
        return {
          title: "Book-wise Sales & Profit Report",
          headers: ["Book Title", "Author", "Qty Sold", "MRP Sales", "Revenue", "Print Cost", "Royalty", "Gross Profit"],
          rows: rows.map((r) => [
            r.title,
            r.author,
            r.qty,
            formatCurrencyPlain(r.mrp),
            formatCurrencyPlain(r.revenue),
            formatCurrencyPlain(r.print),
            formatCurrencyPlain(r.royalty),
            formatCurrencyPlain(r.revenue - r.print - r.royalty),
          ]),
          summary: [
            ["Titles Sold", String(rows.length)],
            ["Total Copies", String(rows.reduce((s, r) => s + r.qty, 0))],
            ["Gross Profit", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + (r.revenue - r.print - r.royalty), 0))}`],
          ],
        };
      }

      case "author_sales": {
        const map = new Map<string, { name: string; qty: number; mrp: number; revenue: number; print: number; royalty: number }>();
        confItems.forEach((it) => {
          const key = it.author_id || it.author_name;
          const cur = map.get(key) || { name: it.author_name, qty: 0, mrp: 0, revenue: 0, print: 0, royalty: 0 };
          cur.qty += Number(it.quantity);
          cur.mrp += Number(it.mrp) * Number(it.quantity);
          cur.revenue += Number(it.line_total);
          cur.print += Number(it.total_printing_cost);
          cur.royalty += Number(it.royalty_amount);
          map.set(key, cur);
        });
        const rows = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
        return {
          title: "Author-wise Sales & Profit Report",
          headers: ["Author", "Qty Sold", "MRP Value", "Net Revenue", "Print Cost", "Royalty", "Gross Profit"],
          rows: rows.map((r) => [
            r.name,
            r.qty,
            formatCurrencyPlain(r.mrp),
            formatCurrencyPlain(r.revenue),
            formatCurrencyPlain(r.print),
            formatCurrencyPlain(r.royalty),
            formatCurrencyPlain(r.revenue - r.print - r.royalty),
          ]),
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
        const stockVal = list.reduce((s, b) => s + Number(b.current_stock) * Number(b.printing_cost), 0);
        return {
          title: reportId === "low_stock" ? "Low Stock Alert Report" : "Complete Stock Report",
          headers: ["Book Title", "Author", "ISBN", "Opening", "Sold", "Available", "Threshold", "Cost Value (Rs.)"],
          rows: list.map((b) => [
            b.title,
            b.author?.name || "—",
            b.isbn || "—",
            b.opening_stock,
            b.total_sold,
            b.current_stock,
            b.low_stock_threshold,
            formatCurrencyPlain(Number(b.current_stock) * Number(b.printing_cost)),
          ]),
          summary: [
            ["Titles", String(list.length)],
            ["Total Stock Qty", String(list.reduce((s, b) => s + Number(b.current_stock), 0))],
            ["Stock Cost Value", `Rs. ${formatCurrencyPlain(stockVal)}`],
          ],
        };
      }

      case "printing_cost": {
        return {
          title: "Printing Cost Report (COGS on Sales)",
          headers: ["Invoice #", "Date", "Customer", "MRP Value", "Revenue", "Printing Cost", "Royalty"],
          rows: confInvoices.map((i) => [
            i.invoice_number,
            formatDate(i.invoice_date),
            i.customer_name,
            formatCurrencyPlain(i.total_mrp_value),
            formatCurrencyPlain(i.taxable_amount),
            formatCurrencyPlain(i.total_printing_cost),
            formatCurrencyPlain(i.total_royalty),
          ]),
          summary: [
            ["Invoices", String(confInvoices.length)],
            ["Total Printing Cost", `Rs. ${formatCurrencyPlain(confInvoices.reduce((s, i) => s + Number(i.total_printing_cost), 0))}`],
            ["Total Revenue", `Rs. ${formatCurrencyPlain(confInvoices.reduce((s, i) => s + Number(i.taxable_amount), 0))}`],
          ],
        };
      }

      case "author_royalty": {
        const rows = authors.map((a) => {
          const earned = royalties.filter((r) => r.author_id === a.id && inRange(r.transaction_date)).reduce((s, r) => s + Number(r.royalty_amount), 0);
          const paid = payments.filter((p) => p.payment_type === "author_royalty" && p.author_id === a.id && inRange(p.payment_date)).reduce((s, p) => s + Number(p.amount), 0);
          const totalEarnedAll = royalties.filter((r) => r.author_id === a.id).reduce((s, r) => s + Number(r.royalty_amount), 0);
          const totalPaidAll = payments.filter((p) => p.payment_type === "author_royalty" && p.author_id === a.id).reduce((s, p) => s + Number(p.amount), 0);
          return [a.name, `${a.default_royalty_percent}%`, formatCurrencyPlain(earned), formatCurrencyPlain(paid), formatCurrencyPlain(totalEarnedAll - totalPaidAll)];
        });
        return {
          title: "Author Royalty Report",
          headers: ["Author Name", "Default %", "Earned (Period)", "Paid (Period)", "Current Pending (All-Time)"],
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
          const pur = invoices.filter((i) => i.status === "confirmed" && i.party_id === p.id).reduce((s, i) => s + Number(i.grand_total), 0);
          const paid = payments.filter((x) => x.payment_type === "customer_receipt" && x.party_id === p.id).reduce((s, x) => s + Number(x.amount), 0);
          const bal = Number(p.opening_balance || 0) + pur - paid;
          return [p.name, p.party_type.toUpperCase(), formatCurrencyPlain(p.opening_balance), formatCurrencyPlain(pur), formatCurrencyPlain(paid), formatCurrencyPlain(bal)];
        });
        return {
          title: "Party Ledger Summary",
          headers: ["Party Name", "Type", "Opening Bal.", "Total Billed", "Total Paid", "Outstanding"],
          rows,
          summary: [
            ["Total Parties", String(parties.length)],
            ["Total Billed", `Rs. ${formatCurrencyPlain(invoices.filter((i) => i.status === "confirmed").reduce((s, i) => s + Number(i.grand_total), 0))}`],
            ["Total Outstanding", `Rs. ${formatCurrencyPlain(rows.reduce((s, r) => s + Number(String(r[5]).replace(/,/g, "")), 0))}`],
          ],
        };
      }

      case "outstanding": {
        const due = invoices.filter((i) => i.status === "confirmed" && Number(i.balance_amount) > 0);
        return {
          title: "Outstanding Payments Report",
          headers: ["Invoice #", "Date", "Due Date", "Customer", "Mobile", "Total", "Paid", "Balance Due"],
          rows: due.map((i) => [
            i.invoice_number,
            formatDate(i.invoice_date),
            i.due_date ? formatDate(i.due_date) : "On Receipt",
            i.customer_name,
            i.customer_mobile || "—",
            formatCurrencyPlain(i.grand_total),
            formatCurrencyPlain(i.paid_amount),
            formatCurrencyPlain(i.balance_amount),
          ]),
          summary: [
            ["Pending Bills", String(due.length)],
            ["Total Receivable", `Rs. ${formatCurrencyPlain(due.reduce((s, i) => s + Number(i.balance_amount), 0))}`],
            ["Total Billed", `Rs. ${formatCurrencyPlain(due.reduce((s, i) => s + Number(i.grand_total), 0))}`],
          ],
        };
      }

      case "discount": {
        return {
          title: "Discount Report",
          headers: ["Invoice #", "Date", "Customer", "Subtotal", "Discount %", "Discount Amount", "Net Total"],
          rows: confInvoices.map((i) => [
            i.invoice_number,
            formatDate(i.invoice_date),
            i.customer_name,
            formatCurrencyPlain(i.subtotal),
            `${Number(i.discount_percent).toFixed(1)}%`,
            formatCurrencyPlain(i.discount_amount),
            formatCurrencyPlain(i.grand_total),
          ]),
          summary: [
            ["Invoices", String(confInvoices.length)],
            ["Total Discount Given", `Rs. ${formatCurrencyPlain(confInvoices.reduce((s, i) => s + Number(i.discount_amount), 0))}`],
            ["Total Net Sales", `Rs. ${formatCurrencyPlain(confInvoices.reduce((s, i) => s + Number(i.grand_total), 0))}`],
          ],
        };
      }
    }
  }, [reportId, books, authors, parties, invoices, invoiceItems, royalties, payments, expenses, returns, inRange]);

  const handleExportPdf = () => {
    downloadTableReportPdf({
      title: reportData.title,
      subtitle: `Period: ${formatDate(startDate)} to ${formatDate(endDate)}`,
      headers: reportData.headers,
      rows: reportData.rows,
      summaryLines: reportData.summary,
      filename: `${reportId}-${startDate}-to-${endDate}`,
    });
    toast.success("PDF report downloaded");
  };

  const handleExportExcel = () => {
    const excelRows = reportData.rows.map((row) => {
      const obj: Record<string, string | number> = {};
      reportData.headers.forEach((h, idx) => {
        obj[h] = row[idx];
      });
      return obj;
    });
    exportToExcel(`${reportId}-${startDate}-to-${endDate}`, reportData.title, excelRows);
    toast.success("Excel report downloaded");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Filter by date range and export any business, stock, royalty, or Profit & Loss report to PDF or Excel."
        action={
          <>
            <Button variant="outline" onClick={handleExportExcel} disabled={loading}>
              <FileSpreadsheet className="h-4 w-4" />
              Export Excel
            </Button>
            <Button onClick={handleExportPdf} disabled={loading}>
              <Download className="h-4 w-4" />
              Export PDF
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        {/* Report Selector Sidebar */}
        <Card className="xl:col-span-1 h-fit">
          <CardHeader title="Available Reports" action={<BarChart3 className="h-4 w-4 text-[#2563EB]" />} />
          <div className="p-2 space-y-0.5">
            {REPORT_LIST.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setReportId(r.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  reportId === r.id
                    ? "bg-blue-50 text-[#2563EB]"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </Card>

        {/* Report Content */}
        <div className="xl:col-span-3 space-y-4">
          <Card>
            <CardContent className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="sm:w-48">
                <Input label="From Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="sm:w-48">
                <Input label="To Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
              <div className="flex-1 flex flex-wrap gap-3 sm:justify-end">
                {reportData.summary.map(([k, v]) => (
                  <div key={k} className="px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-100 text-xs">
                    <p className="text-slate-500 text-[10px] uppercase font-medium">{k}</p>
                    <p className="font-bold text-slate-900 tabular-nums mt-0.5">{v}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title={reportData.title}
              description={`Showing live Supabase data from ${formatDate(startDate)} to ${formatDate(endDate)}`}
            />
            {loading ? (
              <LoadingState />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                      {reportData.headers.map((h) => (
                        <th key={h} className="px-4 py-3 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={reportData.headers.length} className="px-4 py-10 text-center text-xs text-slate-500">
                          No records found for this date range.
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
