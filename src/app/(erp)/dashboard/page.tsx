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
  Zap,
  ReceiptText,
  Percent,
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
import type { AuthorRoyalty, Book, BookReturn, Expense, Invoice, Payment, QuickSale } from "@/lib/types";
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
  const [quickSales, setQuickSales] = useState<QuickSale[]>([]);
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
      const [bRes, iRes, qsRes, eRes, rRes, retRes, payRes, pCountRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(name)").order("total_sold", { ascending: false }),
        supabase.from("invoices").select("*").order("invoice_date", { ascending: false }).order("created_at", { ascending: false }),
        supabase.from("quick_sales").select("*").order("sale_date", { ascending: false }),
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
      setQuickSales((qsRes.data as QuickSale[]) || []);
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

  const stats = useMemo(() => {
    const confInvoices = invoices.filter((i) => i.status === "confirmed");
    const confQuick = quickSales.filter((s) => s.status === "confirmed");

    const totalBooks = books.length;
    const totalStock = books.reduce((s, b) => s + Number(b.current_stock || 0), 0);
    const totalSold = books.reduce((s, b) => s + Number(b.total_sold || 0), 0);

    // Separate revenue streams — NO double-counting
    const returnedRevenue = returns.reduce((s, r) => s + Number(r.refund_amount || 0), 0);
    const regularInvoiceSales = confInvoices.reduce((s, i) => s + Number(i.taxable_amount || 0), 0) - returnedRevenue;
    const quickSaleRevenue = confQuick.reduce((s, q) => s + Number(q.grand_total || 0), 0);
    const totalRevenue = regularInvoiceSales + quickSaleRevenue;

    const totalDiscounts =
      confInvoices.reduce((s, i) => s + Number(i.discount_amount || 0), 0) +
      confQuick.reduce((s, q) => s + Number(q.total_discount || 0), 0);

    const printingCost =
      confInvoices.reduce((s, i) => s + Number(i.total_printing_cost || 0), 0) +
      confQuick.reduce((s, q) => s + Number(q.total_printing_cost || 0), 0) -
      returns.reduce((s, r) => s + Number(r.printing_cost_reversal || 0), 0);

    const authorRoyalty = royalties.reduce((s, r) => s + Number(r.royalty_amount || 0), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const netProfit = totalRevenue - printingCost - authorRoyalty - totalExpenses;
    const pendingPayments = confInvoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);

    return {
      totalBooks,
      totalStock,
      totalSold,
      regularInvoiceSales,
      quickSaleRevenue,
      totalRevenue,
      totalDiscounts,
      printingCost,
      authorRoyalty,
      totalExpenses,
      netProfit,
      pendingPayments,
      totalParties: partiesCount,
    };
  }, [books, invoices, quickSales, expenses, royalties, returns, partiesCount]);

  // Last 6 months combined chart data (Invoices + Quick Sales kept separately identifiable)
  const monthlyChartData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const dt = startOfMonth(subMonths(new Date(), 5 - i));
      return {
        key: format(dt, "yyyy-MM"),
        label: format(dt, "MMM yy"),
        invoiceSales: 0,
        quickSales: 0,
        sales: 0,
        costs: 0,
      };
    });
    const map = new Map(months.map((m) => [m.key, m]));

    invoices
      .filter((i) => i.status === "confirmed")
      .forEach((inv) => {
        const bucket = map.get((inv.invoice_date || "").slice(0, 7));
        if (bucket) {
          const amt = Number(inv.taxable_amount || 0);
          bucket.invoiceSales += amt;
          bucket.sales += amt;
          bucket.costs += Number(inv.total_printing_cost || 0) + Number(inv.total_royalty || 0);
        }
      });

    quickSales
      .filter((q) => q.status === "confirmed")
      .forEach((q) => {
        const bucket = map.get((q.sale_date || "").slice(0, 7));
        if (bucket) {
          const amt = Number(q.grand_total || 0);
          bucket.quickSales += amt;
          bucket.sales += amt;
          bucket.costs += Number(q.total_printing_cost || 0) + Number(q.total_royalty || 0);
        }
      });

    expenses.forEach((exp) => {
      const bucket = map.get((exp.expense_date || "").slice(0, 7));
      if (bucket) bucket.costs += Number(exp.amount || 0);
    });

    return months;
  }, [invoices, quickSales, expenses]);

  const topSellingBooks = useMemo(() => books.filter((b) => Number(b.total_sold) > 0).slice(0, 6), [books]);
  const lowStockBooks = useMemo(
    () => books.filter((b) => b.current_stock <= b.low_stock_threshold).sort((a, b) => a.current_stock - b.current_stock).slice(0, 6),
    [books]
  );
  const recentBills = useMemo(() => invoices.slice(0, 6), [invoices]);

  if (loading) return <LoadingState label="Calculating live business metrics..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Real-time overview combining Regular Invoice Sales and Quick Sales with zero double-counting."
        action={
          <>
            <Link href="/quick-sales/new">
              <Button variant="outline">
                <Zap className="h-4 w-4" />
                Quick Sale Entry
              </Button>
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

      {/* Revenue Split */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Regular Invoice Sales" value={formatCurrencyCompact(stats.regularInvoiceSales)} icon={ReceiptText} subtext="Excl. GST, after returns" />
        <StatCard label="Quick Sale Revenue" value={formatCurrencyCompact(stats.quickSaleRevenue)} icon={Zap} subtext="Direct sales (no invoice)" />
        <StatCard label="Combined Total Revenue" value={formatCurrencyCompact(stats.totalRevenue)} icon={IndianRupee} highlight subtext="Invoices + Quick Sales" />
        <StatCard label="Net Profit" value={formatCurrencyCompact(stats.netProfit)} icon={TrendingUp} subtext="After print, royalty & exp." />
      </div>

      {/* Business KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Books" value={formatNumber(stats.totalBooks)} icon={BookOpen} />
        <StatCard label="Total Stock" value={formatNumber(stats.totalStock)} icon={Boxes} subtext={`${lowStockBooks.length} low-stock alert(s)`} />
        <StatCard label="Total Books Sold" value={formatNumber(stats.totalSold)} icon={ShoppingCart} subtext="Invoices + Quick Sales" />
        <StatCard label="Total Discounts" value={formatCurrencyCompact(stats.totalDiscounts)} icon={Percent} subtext="Invoices + Quick Sales" />
        <StatCard label="Printing Cost" value={formatCurrencyCompact(stats.printingCost)} icon={Printer} subtext="COGS of copies sold" />
        <StatCard label="Author Royalty" value={formatCurrencyCompact(stats.authorRoyalty)} icon={PenTool} subtext="MRP-based ledger total" />
        <StatCard label="Total Expenses" value={formatCurrencyCompact(stats.totalExpenses)} icon={CreditCard} subtext="Operating expenses" />
        <StatCard label="Pending Payments" value={formatCurrencyCompact(stats.pendingPayments)} icon={Clock} subtext={`${formatNumber(stats.totalParties)} total parties`} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Monthly Sales Trend" description="Combined Regular Invoice Sales + Quick Sales (last 6 months)." />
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
                  formatter={(value, name) => [
                    formatCurrency(Number(value ?? 0)),
                    name === "sales" ? "Total Revenue" : String(name),
                  ]}
                  contentStyle={{ borderRadius: 10, borderColor: "#E2E8F0", fontSize: 12 }}
                />
                <Area type="monotone" dataKey="sales" stroke="#2563EB" strokeWidth={2.5} fill="url(#salesFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Revenue vs Costs & Expenses" description="Combined revenue compared to printing, royalty & operating expenses." />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + "k" : v}`} />
                <Tooltip
                  formatter={(value, name) => [formatCurrency(Number(value ?? 0)), name === "sales" ? "Revenue" : "Costs & Expenses"]}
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
              <p className="p-8 text-center text-xs text-slate-500">Book sales will appear here once recorded.</p>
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
