"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Boxes,
  ShoppingCart,
  IndianRupee,
  Printer,
  PenTool,
  CreditCard,
  TrendingUp,
  Clock,
  Users,
  AlertTriangle,
  Plus,
  ArrowRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { format, subMonths, startOfMonth } from "date-fns";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { AuthorRoyalty, Book, BookReturn, Expense, Invoice, Party, Payment } from "@/lib/types";
import {
  errorMessage,
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatNumber,
  paymentMethodLabel,
} from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { Badge, paymentStatusBadge } from "@/components/ui/Badge";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

export default function DashboardPage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [royalties, setRoyalties] = useState<AuthorRoyalty[]>([]);
  const [returns, setReturns] = useState<BookReturn[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [partiesCount, setPartiesCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [bRes, iRes, eRes, rRes, retRes, payRes, pCountRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(name)").order("total_sold", { ascending: false }),
        supabase.from("invoices").select("*").order("invoice_date", { ascending: false }).order("created_at", { ascending: false }),
        supabase.from("expenses").select("*").order("expense_date", { ascending: false }),
        supabase.from("author_royalties").select("*"),
        supabase.from("book_returns").select("*").eq("status", "verified"),
        supabase
          .from("payments")
          .select("*, party:parties(name), author:authors(name), supplier:suppliers(name)")
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(8),
        supabase.from("parties").select("id", { count: "exact", head: true }),
      ]);
      if (bRes.error) throw bRes.error;
      setBooks((bRes.data as Book[]) || []);
      setInvoices((iRes.data as Invoice[]) || []);
      setExpenses((eRes.data as Expense[]) || []);
      setRoyalties((rRes.data as AuthorRoyalty[]) || []);
      setReturns((retRes.data as BookReturn[]) || []);
      setPayments((payRes.data as Payment[]) || []);
      setPartiesCount(pCountRes.count ?? 0);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Suppress unused type notice
  void ({} as Party);

  const stats = useMemo(() => {
    const confirmedInvoices = invoices.filter((i) => i.status === "confirmed");
    const totalBooks = books.length;
    const totalStock = books.reduce((s, b) => s + Number(b.current_stock || 0), 0);
    const totalSold = books.reduce((s, b) => s + Number(b.total_sold || 0), 0);

    // Sales Revenue = actual discounted selling amount (taxable_amount excl. GST) minus verified returns
    const grossSalesRevenue = confirmedInvoices.reduce((s, i) => s + Number(i.taxable_amount || 0), 0);
    const returnedRevenue = returns.reduce((s, r) => s + Number(r.refund_amount || 0), 0);
    const salesRevenue = grossSalesRevenue - returnedRevenue;

    // Printing Cost of goods sold (COGS) minus verified returns — NO double-counting with purchases!
    const printingCost =
      confirmedInvoices.reduce((s, i) => s + Number(i.total_printing_cost || 0), 0) -
      returns.reduce((s, r) => s + Number(r.printing_cost_reversal || 0), 0);

    // Author Royalty net from immutable royalty ledger (already reverses edits, cancels & returns)
    const authorRoyalty = royalties.reduce((s, r) => s + Number(r.royalty_amount || 0), 0);

    // Other operating expenses
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

    // True Net Profit
    const netProfit = salesRevenue - printingCost - authorRoyalty - totalExpenses;

    // Pending customer receivables
    const pendingPayments = confirmedInvoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);

    return {
      totalBooks,
      totalStock,
      totalSold,
      salesRevenue,
      printingCost,
      authorRoyalty,
      totalExpenses,
      netProfit,
      pendingPayments,
      totalParties: partiesCount,
    };
  }, [books, invoices, expenses, royalties, returns, partiesCount]);

  // Last 6 months chart data calculated from real Supabase rows
  const monthlyChartData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const dt = startOfMonth(subMonths(new Date(), 5 - i));
      return {
        key: format(dt, "yyyy-MM"),
        label: format(dt, "MMM yy"),
        sales: 0,
        costs: 0,
        expenses: 0,
      };
    });
    const map = new Map(months.map((m) => [m.key, m]));

    invoices
      .filter((i) => i.status === "confirmed")
      .forEach((inv) => {
        const key = (inv.invoice_date || "").slice(0, 7);
        const bucket = map.get(key);
        if (bucket) {
          bucket.sales += Number(inv.taxable_amount || 0);
          bucket.costs += Number(inv.total_printing_cost || 0) + Number(inv.total_royalty || 0);
        }
      });

    expenses.forEach((exp) => {
      const key = (exp.expense_date || "").slice(0, 7);
      const bucket = map.get(key);
      if (bucket) {
        bucket.expenses += Number(exp.amount || 0);
        bucket.costs += Number(exp.amount || 0);
      }
    });

    return months;
  }, [invoices, expenses]);

  const topSellingBooks = useMemo(
    () => books.filter((b) => Number(b.total_sold) > 0).slice(0, 6),
    [books]
  );

  const lowStockBooks = useMemo(
    () =>
      books
        .filter((b) => b.current_stock <= b.low_stock_threshold)
        .sort((a, b) => a.current_stock - b.current_stock)
        .slice(0, 6),
    [books]
  );

  const recentBills = useMemo(() => invoices.slice(0, 6), [invoices]);

  if (loading) return <LoadingState label="Calculating live business metrics..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Real-time overview of sales, inventory, royalties, expenses, and net profit from Supabase."
        action={
          <>
            <Link href="/reports">
              <Button variant="outline">View Reports</Button>
            </Link>
            <Link href="/billing/new">
              <Button>
                <Plus className="h-4 w-4" />
                Create New Bill
              </Button>
            </Link>
          </>
        }
      />

      {/* 10 Real-Time KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard label="Total Books" value={formatNumber(stats.totalBooks)} icon={BookOpen} />
        <StatCard label="Total Stock" value={formatNumber(stats.totalStock)} icon={Boxes} subtext={`${lowStockBooks.length} low-stock alert(s)`} />
        <StatCard label="Total Books Sold" value={formatNumber(stats.totalSold)} icon={ShoppingCart} />
        <StatCard label="Sales Revenue" value={formatCurrencyCompact(stats.salesRevenue)} icon={IndianRupee} subtext="Discounted sales (excl. GST)" />
        <StatCard label="Net Profit" value={formatCurrencyCompact(stats.netProfit)} icon={TrendingUp} highlight subtext="After print, royalty & expenses" />

        <StatCard label="Printing Cost" value={formatCurrencyCompact(stats.printingCost)} icon={Printer} subtext="COGS of copies sold" />
        <StatCard label="Author Royalty" value={formatCurrencyCompact(stats.authorRoyalty)} icon={PenTool} subtext="MRP-based earned royalty" />
        <StatCard label="Total Expenses" value={formatCurrencyCompact(stats.totalExpenses)} icon={CreditCard} subtext="Operating expenses" />
        <StatCard label="Pending Payments" value={formatCurrencyCompact(stats.pendingPayments)} icon={Clock} subtext="Receivable from parties" />
        <StatCard label="Total Parties" value={formatNumber(stats.totalParties)} icon={Users} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Monthly Sales Trend" description="Discounted sales revenue over the last 6 months." />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + "k" : v}`} />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value ?? 0)), "Sales Revenue"]}
                  contentStyle={{ borderRadius: 10, borderColor: "#E2E8F0", fontSize: 12 }}
                />
                <Area type="monotone" dataKey="sales" stroke="#2563EB" strokeWidth={2.5} fill="url(#salesFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Revenue vs Total Costs & Expenses" description="Sales revenue compared to printing, royalty & operating expenses." />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + "k" : v}`} />
                <Tooltip
                  formatter={(value, name) => [formatCurrency(Number(value ?? 0)), name === "sales" ? "Revenue" : "Total Costs"]}
                  contentStyle={{ borderRadius: 10, borderColor: "#E2E8F0", fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sales" name="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="costs" name="Costs & Expenses" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Lists Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Recent Bills */}
        <Card>
          <CardHeader
            title="Recent Bills"
            action={
              <Link href="/bills" className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {recentBills.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No invoices created yet.</p>
            ) : (
              recentBills.map((inv) => (
                <Link
                  key={inv.id}
                  href={`/bills/${inv.id}`}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-[#2563EB]">{inv.invoice_number}</p>
                      {paymentStatusBadge(inv.payment_status)}
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {inv.customer_name} • {formatDate(inv.invoice_date)}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatCurrency(inv.grand_total)}
                  </p>
                </Link>
              ))
            )}
          </div>
        </Card>

        {/* Top Selling Books */}
        <Card>
          <CardHeader
            title="Top Selling Books"
            action={
              <Link href="/books" className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1">
                Catalog <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {topSellingBooks.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">Book sales will appear here once invoices are created.</p>
            ) : (
              topSellingBooks.map((b) => (
                <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                    <p className="text-[11px] text-slate-500">{b.author?.name || "—"} • MRP: {formatCurrency(b.mrp)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-[#2563EB] tabular-nums">{formatNumber(b.total_sold)} sold</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">{formatNumber(b.current_stock)} in stock</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Low Stock Alerts */}
        <Card>
          <CardHeader
            title="Low Stock Alerts"
            action={
              <Link href="/stock" className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1">
                Manage stock <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {lowStockBooks.length === 0 ? (
              <p className="p-8 text-center text-xs text-emerald-700">All books have healthy stock levels.</p>
            ) : (
              lowStockBooks.map((b) => (
                <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className={`h-4 w-4 shrink-0 ${b.current_stock === 0 ? "text-red-500" : "text-amber-500"}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                      <p className="text-[11px] text-slate-500">Alert threshold: {b.low_stock_threshold}</p>
                    </div>
                  </div>
                  <Badge tone={b.current_stock === 0 ? "red" : "amber"}>
                    {b.current_stock} left
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Recent Payments */}
        <Card>
          <CardHeader
            title="Recent Payments"
            action={
              <Link href="/payments" className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1">
                All payments <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No payments recorded yet.</p>
            ) : (
              payments.map((p) => {
                const isIn = p.payment_type === "customer_receipt";
                const name = p.party?.name || p.author?.name || p.supplier?.name || "—";
                return (
                  <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{name}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatDate(p.payment_date)} • {paymentMethodLabel(p.payment_method)}
                      </p>
                    </div>
                    <p className={`text-xs font-bold tabular-nums shrink-0 ${isIn ? "text-emerald-700" : "text-slate-800"}`}>
                      {isIn ? "+" : "-"} {formatCurrency(p.amount)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
