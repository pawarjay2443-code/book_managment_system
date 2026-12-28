"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Eye, Pencil, Copy, XCircle, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Invoice } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatDate } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge, docStatusBadge, paymentStatusBadge } from "@/components/ui/Badge";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

export default function AllBillsPage() {
  const { t } = useLanguage();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("invoices")
        .select("*")
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      setInvoices((data as Invoice[]) || []);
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
    return invoices.filter((inv) => {
      const matchStatus = statusFilter === "all" || inv.status === statusFilter;
      const matchPay = paymentFilter === "all" || inv.payment_status === paymentFilter;
      const matchQ =
        !q ||
        inv.invoice_number.toLowerCase().includes(q) ||
        inv.customer_name.toLowerCase().includes(q) ||
        (inv.customer_mobile || "").toLowerCase().includes(q);
      return matchStatus && matchPay && matchQ;
    });
  }, [invoices, search, statusFilter, paymentFilter]);

  const handleCancelInvoice = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_invoice_atomic", {
        p_invoice_id: cancelTarget.id,
        p_reason: "Cancelled by admin",
      });
      if (error) throw error;
      toast.success(`Invoice ${cancelTarget.invoice_number} cancelled. Stock & royalties restored.`);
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
        title={t.bills.title}
        description={t.bills.description}
        action={
          <Link href="/billing/new">
            <Button>
              <Plus className="h-4 w-4" />
              {t.bills.createTitle}
            </Button>
          </Link>
        }
      />

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t.bills.searchPlaceholder}
              className="sm:w-72"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="all">{t.bills.allStatuses}</option>
              <option value="confirmed">{t.status.confirmed}</option>
              <option value="cancelled">{t.status.cancelled}</option>
            </select>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="all">{t.bills.allPayments}</option>
              <option value="paid">{t.status.paid}</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">{filtered.length} invoice(s)</p>
        </div>

        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No invoices found"
            description="Create your first sales invoice from the Create New Bill page."
            action={
              <Link href="/billing/new">
                <Button>
                  <Plus className="h-4 w-4" />
                  Create New Bill
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Party / Customer</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Grand Total</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3">
                      <Link
                        href={`/bills/${inv.id}`}
                        className="font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
                      >
                        {inv.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(inv.invoice_date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{inv.customer_name}</p>
                      {inv.customer_mobile && (
                        <p className="text-[11px] text-slate-500">{inv.customer_mobile}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={inv.invoice_type === "wholesale" ? "blue" : "slate"}>
                        {inv.invoice_type}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">{docStatusBadge(inv.status)}</td>
                    <td className="px-4 py-3">{paymentStatusBadge(inv.payment_status)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrency(inv.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-xs font-semibold">
                      <span className={inv.balance_amount > 0 && inv.status !== "cancelled" ? "text-red-600" : "text-slate-500"}>
                        {inv.status === "cancelled" ? "—" : formatCurrency(inv.balance_amount)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-0.5 sm:gap-1">
                        <Link
                          href={`/bills/${inv.id}`}
                          className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 touch-manipulation"
                          title="View / PDF / Print"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        {inv.status !== "cancelled" && (
                          <Link
                            href={`/billing/new?edit=${inv.id}`}
                            className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 touch-manipulation"
                            title="Edit Invoice"
                          >
                            <Pencil className="h-4 w-4" />
                          </Link>
                        )}
                        <Link
                          href={`/billing/new?duplicate=${inv.id}`}
                          className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 touch-manipulation"
                          title="Duplicate Invoice"
                        >
                          <Copy className="h-4 w-4" />
                        </Link>
                        {inv.status !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(inv)}
                            className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer touch-manipulation"
                            title="Cancel Invoice"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Invoice"
        message={`Cancel invoice "${cancelTarget?.invoice_number}"? Stock quantities will be restored to Book Management and earned author royalties will be reversed automatically.`}
        confirmLabel="Cancel Invoice"
        loading={cancelling}
        onConfirm={handleCancelInvoice}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
