"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Wallet, ArrowDownLeft, ArrowUpRight, Clock } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Author, Invoice, Party, Payment, PaymentMethod, PaymentType, PurchaseEntry, Supplier } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatDate, paymentMethodLabel, toInputDate } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

export default function PaymentsPage() {
  const { t } = useLanguage();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pendingInvoices, setPendingInvoices] = useState<Invoice[]>([]);
  const [pendingPurchases, setPendingPurchases] = useState<PurchaseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<"all" | PaymentType>("all");
  const [search, setSearch] = useState("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [paymentType, setPaymentType] = useState<PaymentType>("customer_receipt");
  const [partyId, setPartyId] = useState("");
  const [authorId, setAuthorId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [purchaseId, setPurchaseId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(toInputDate());
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [refNo, setRefNo] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [payRes, pRes, aRes, sRes, invRes, purRes] = await Promise.all([
        supabase
          .from("payments")
          .select("*, party:parties(name), author:authors(name), supplier:suppliers(name), invoice:invoices(invoice_number), purchase_entry:purchase_entries(purchase_number)")
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase.from("parties").select("id, name").order("name"),
        supabase.from("authors").select("id, name").order("name"),
        supabase.from("suppliers").select("id, name").order("name"),
        supabase.from("invoices").select("*").eq("status", "confirmed").gt("balance_amount", 0).order("invoice_date", { ascending: false }),
        supabase.from("purchase_entries").select("*").eq("status", "confirmed").gt("balance_amount", 0).order("purchase_date", { ascending: false }),
      ]);
      if (payRes.error) throw payRes.error;
      setPayments((payRes.data as Payment[]) || []);
      setParties((pRes.data as Party[]) || []);
      setAuthors((aRes.data as Author[]) || []);
      setSuppliers((sRes.data as Supplier[]) || []);
      setPendingInvoices((invRes.data as Invoice[]) || []);
      setPendingPurchases((purRes.data as PurchaseEntry[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalReceived = payments
    .filter((p) => p.payment_type === "customer_receipt")
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalRoyaltyPaid = payments
    .filter((p) => p.payment_type === "author_royalty")
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalSupplierPaid = payments
    .filter((p) => p.payment_type === "supplier_payment")
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalReceivable = pendingInvoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      const matchType = filterType === "all" || p.payment_type === filterType;
      const partyName = p.party?.name || p.author?.name || p.supplier?.name || "";
      const matchQ =
        !q ||
        p.payment_number.toLowerCase().includes(q) ||
        partyName.toLowerCase().includes(q) ||
        (p.reference_number || "").toLowerCase().includes(q);
      return matchType && matchQ;
    });
  }, [payments, filterType, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid positive amount");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("record_payment_atomic", {
        p_payment_type: paymentType,
        p_amount: amt,
        p_payment_date: paymentDate,
        p_payment_method: method,
        p_party_id: paymentType === "customer_receipt" ? partyId || null : null,
        p_author_id: paymentType === "author_royalty" ? authorId || null : null,
        p_supplier_id: paymentType === "supplier_payment" ? supplierId || null : null,
        p_invoice_id: paymentType === "customer_receipt" ? invoiceId || null : null,
        p_purchase_entry_id: paymentType === "supplier_payment" ? purchaseId || null : null,
        p_reference_number: refNo,
        p_notes: notes,
      });
      if (error) throw error;
      toast.success("Payment recorded & balances updated");
      setModalOpen(false);
      setAmount("");
      setRefNo("");
      setNotes("");
      setInvoiceId("");
      setPurchaseId("");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("delete_payment_atomic", { p_payment_id: deleteTarget.id });
      if (error) throw error;
      toast.success("Payment deleted & linked balances recalculated");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.payments.title}
        description={t.payments.description}
        action={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            {t.payments.recordButton}
          </Button>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label={t.payments.customerReceipts} value={formatCurrency(totalReceived)} icon={ArrowDownLeft} />
        <StatCard label={t.payments.pendingReceivables} value={formatCurrency(totalReceivable)} icon={Clock} highlight={totalReceivable > 0} />
        <StatCard label={t.payments.royaltiesPaid} value={formatCurrency(totalRoyaltyPaid)} icon={ArrowUpRight} />
        <StatCard label={t.payments.supplierPayments} value={formatCurrency(totalSupplierPaid)} icon={Wallet} />
      </div>

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <SearchInput value={search} onChange={setSearch} placeholder={t.payments.searchPlaceholder} className="sm:w-72" />
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as "all" | PaymentType)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{t.payments.allTypes}</option>
              <option value="customer_receipt">{t.payments.customerReceipts}</option>
              <option value="author_royalty">{t.payments.royaltiesPaid}</option>
              <option value="supplier_payment">{t.payments.supplierPayments}</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">{filtered.length} {t.common.records}</p>
        </div>

        {loading ? (
          <LoadingState label={t.common.loading} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Wallet} title={t.payments.emptyTitle} description={t.payments.emptyDesc} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Payment #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Party / Author / Supplier</th>
                  <th className="px-4 py-3">Method / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isIn = p.payment_type === "customer_receipt";
                  const entityName = p.party?.name || p.author?.name || p.supplier?.name || "—";
                  const linkedDoc = p.invoice?.invoice_number || p.purchase_entry?.purchase_number;
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-semibold text-xs text-slate-900">{p.payment_number}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={isIn ? "green" : p.payment_type === "author_royalty" ? "blue" : "amber"}>
                          {isIn ? "Receipt" : p.payment_type === "author_royalty" ? "Royalty" : "Supplier"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-900">{entityName}</p>
                        {linkedDoc && <p className="text-[11px] text-slate-500">Ref: {linkedDoc}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>{paymentMethodLabel(p.payment_method)}</p>
                        {p.reference_number && <p className="text-[11px] text-slate-400">{p.reference_number}</p>}
                      </td>
                      <td className={`px-4 py-3 text-right tabular-nums text-xs font-bold ${isIn ? "text-emerald-700" : "text-slate-900"}`}>
                        {isIn ? "+" : "-"} {formatCurrency(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete Payment"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Payment" size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <Select label="Payment Type" value={paymentType} onChange={(e) => setPaymentType(e.target.value as PaymentType)}>
            <option value="customer_receipt">Customer Payment Receipt (Money In)</option>
            <option value="author_royalty">Author Royalty Payout (Money Out)</option>
            <option value="supplier_payment">Supplier / Printer Payment (Money Out)</option>
          </Select>

          {paymentType === "customer_receipt" && (
            <>
              <Select label="Party / Customer" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
                <option value="">— Select Party —</option>
                {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Select
                label="Link Pending Invoice (Optional)"
                value={invoiceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setInvoiceId(id);
                  const inv = pendingInvoices.find((i) => i.id === id);
                  if (inv) {
                    if (inv.party_id) setPartyId(inv.party_id);
                    setAmount(String(inv.balance_amount));
                  }
                }}
              >
                <option value="">— General Receipt —</option>
                {pendingInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.customer_name} (Due: {formatCurrency(inv.balance_amount)})
                  </option>
                ))}
              </Select>
            </>
          )}

          {paymentType === "author_royalty" && (
            <Select label="Author" value={authorId} onChange={(e) => setAuthorId(e.target.value)} required>
              <option value="">— Select Author —</option>
              {authors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          )}

          {paymentType === "supplier_payment" && (
            <>
              <Select label="Supplier / Printer" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">— Select Supplier —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <Select
                label="Link Pending Purchase (Optional)"
                value={purchaseId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPurchaseId(id);
                  const pur = pendingPurchases.find((p) => p.id === id);
                  if (pur) {
                    setSupplierId(pur.supplier_id);
                    setAmount(String(pur.balance_amount));
                  }
                }}
              >
                <option value="">— General Payment —</option>
                {pendingPurchases.map((pur) => (
                  <option key={pur.id} value={pur.id}>
                    {pur.purchase_number} (Due: {formatCurrency(pur.balance_amount)})
                  </option>
                ))}
              </Select>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Amount (₹)" type="number" step="0.01" min={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Input label="Payment Date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />
            <Select label="Payment Method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
            </Select>
            <Input label="Reference / UTR / Cheque No." value={refNo} onChange={(e) => setRefNo(e.target.value)} />
          </div>
          <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Record Payment</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Payment"
        message={`Delete payment ${deleteTarget?.payment_number}? Linked invoice or purchase balances will be recalculated automatically.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
