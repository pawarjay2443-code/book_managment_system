"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Eye, Pencil, XCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { QuickSale } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { docStatusBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

export default function QuickSalesPage() {
  const { t } = useLanguage();
  const [sales, setSales] = useState<QuickSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [viewing, setViewing] = useState<QuickSale | null>(null);
  const [cancelTarget, setCancelTarget] = useState<QuickSale | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("quick_sales")
        .select("*, items:quick_sale_items(*)")
        .order("sale_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      setSales((data as QuickSale[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const matchStart = !startDate || s.sale_date >= startDate;
      const matchEnd = !endDate || s.sale_date <= endDate;
      const itemsMatch = (s.items || []).some(
        (it) =>
          it.book_title_snapshot.toLowerCase().includes(q) ||
          it.author_name_snapshot.toLowerCase().includes(q)
      );
      const matchQ =
        !q ||
        itemsMatch ||
        (s.sale_number || "").toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q) ||
        s.sale_date.includes(q);
      return matchStart && matchEnd && matchQ;
    });
  }, [sales, search, startDate, endDate]);

  const confirmed = sales.filter((s) => s.status === "confirmed");
  const totalSales = confirmed.reduce((s, x) => s + Number(x.grand_total || 0), 0);
  const totalBooks = confirmed.reduce(
    (s, x) => s + (x.items || []).reduce((k, i) => k + Number(i.quantity || 0), 0),
    0
  );
  const totalDiscount = confirmed.reduce((s, x) => s + Number(x.total_discount || 0), 0);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_quick_sale_atomic", {
        p_sale_id: cancelTarget.id,
        p_reason: "Cancelled by admin",
      });
      if (error) throw error;
      toast.success(t.quickSales.cancelledMsg);
      setCancelTarget(null);
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.quickSales.historyTitle}
        description={t.quickSales.historyDesc}
        action={
          <Link href="/quick-sales/new">
            <Button>
              <Plus className="h-4 w-4" />
              {t.quickSales.newButton}
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label={t.quickSales.entriesCard} value={formatNumber(confirmed.length)} icon={Zap} />
        <StatCard label={t.quickSales.revenueCard} value={formatCurrency(totalSales)} icon={Zap} highlight />
        <StatCard label={t.quickSales.totalQtyCard} value={formatNumber(totalBooks)} icon={Zap} />
        <StatCard label={t.quickSales.discountsCard} value={formatCurrency(totalDiscount)} icon={Zap} />
      </div>

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t.quickSales.searchPlaceholder}
              className="sm:w-72"
            />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800 w-full sm:w-auto"
              aria-label={t.common.fromDate}
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800 w-full sm:w-auto"
              aria-label={t.common.toDate}
            />
            {(startDate || endDate) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                }}
              >
                {t.common.clearDates}
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {filtered.length} {t.common.records}
          </p>
        </div>

        {loading ? (
          <LoadingState label={t.common.loading} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Zap}
            title={t.quickSales.emptyTitle}
            description={t.quickSales.emptyDesc}
            action={
              <Link href="/quick-sales/new">
                <Button>
                  <Plus className="h-4 w-4" />
                  {t.quickSales.newButton}
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">{t.quickSales.saleDate}</th>
                  <th className="px-4 py-3">{t.quickSales.colBookAuthor}</th>
                  <th className="px-4 py-3 text-center">{t.quickSales.colQty}</th>
                  <th className="px-4 py-3 text-right">{t.common.discount}</th>
                  <th className="px-4 py-3 text-right">{t.quickSales.colTotal}</th>
                  <th className="px-4 py-3">{t.common.method}</th>
                  <th className="px-4 py-3">{t.common.status}</th>
                  <th className="px-4 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const totalQty = (s.items || []).reduce((k, it) => k + Number(it.quantity || 0), 0);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{formatDate(s.sale_date)}</p>
                        {s.sale_number && (
                          <p className="text-[11px] text-slate-400">#{s.sale_number}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs space-y-0.5 max-w-[300px]">
                        {(s.items || []).map((it) => (
                          <div key={it.id} className="truncate">
                            <span className="font-medium text-slate-900">{it.book_title_snapshot}</span>{" "}
                            <span className="text-slate-500">× {it.quantity}</span>
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-xs font-semibold text-slate-800">
                        {formatNumber(totalQty)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-600">
                        {formatCurrency(s.total_discount)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs font-bold text-slate-900">
                        {formatCurrency(s.grand_total)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {s.payment_method ? t.paymentMethods[s.payment_method] : "—"}
                      </td>
                      <td className="px-4 py-3">{docStatusBadge(s.status)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewing(s)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                            title={t.common.view}
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {s.status !== "cancelled" && (
                            <>
                              <Link
                                href={`/quick-sales/new?edit=${s.id}`}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                title={t.common.edit}
                              >
                                <Pencil className="h-4 w-4" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => setCancelTarget(s)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title={t.common.cancel}
                              >
                                <XCircle className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`${t.quickSales.detailsTitle}${viewing?.sale_number ? ` — ${viewing.sale_number}` : ""}`}
        size="lg"
      >
        {viewing && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div><p className="text-slate-500">{t.quickSales.saleDate}</p><p className="font-semibold text-slate-900">{formatDate(viewing.sale_date)}</p></div>
              <div><p className="text-slate-500">{t.common.method}</p><p className="font-semibold text-slate-900">{viewing.payment_method ? t.paymentMethods[viewing.payment_method] : t.quickSales.notSpecified}</p></div>
              <div><p className="text-slate-500">{t.common.status}</p><div className="mt-0.5">{docStatusBadge(viewing.status)}</div></div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[520px]">
                <thead className="bg-[#2563EB] text-white">
                  <tr>
                    <th className="px-3 py-2 text-left">{t.quickSales.colBookAuthor}</th>
                    <th className="px-3 py-2 text-right">{t.quickSales.colMrp}</th>
                    <th className="px-3 py-2 text-center">{t.quickSales.colQty}</th>
                    <th className="px-3 py-2 text-right">{t.common.discount}</th>
                    <th className="px-3 py-2 text-right">{t.quickSales.colFinalPrice}</th>
                    <th className="px-3 py-2 text-right">{t.quickSales.colTotal}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewing.items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-slate-900">{it.book_title_snapshot}</p>
                        <p className="text-[11px] text-slate-500">{it.author_name_snapshot}</p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(it.original_mrp)}</td>
                      <td className="px-3 py-2 text-center tabular-nums font-medium">{it.quantity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {Number(it.discount_percentage).toFixed(1)}% ({formatCurrency(it.discount_amount)})
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(it.final_unit_price)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold">{formatCurrency(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2.5 sm:gap-3 text-center">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">{t.common.subtotal}</p>
                <p className="font-bold text-sm text-slate-900 tabular-nums">{formatCurrency(viewing.subtotal)}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">{t.quickSales.discountsCard}</p>
                <p className="font-bold text-sm text-red-600 tabular-nums">{formatCurrency(viewing.total_discount)}</p>
              </div>
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                <p className="text-slate-500">{t.bills.grandTotal}</p>
                <p className="font-bold text-sm text-[#2563EB] tabular-nums">{formatCurrency(viewing.grand_total)}</p>
              </div>
            </div>

            {viewing.notes && <p className="text-slate-600 bg-slate-50 p-3 rounded-lg">{viewing.notes}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={t.quickSales.cancelTitle}
        message={t.quickSales.cancelMessage}
        confirmLabel={t.quickSales.cancelConfirm}
        cancelLabel={t.common.cancel}
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
