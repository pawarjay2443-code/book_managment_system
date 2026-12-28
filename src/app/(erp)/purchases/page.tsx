"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, ShoppingBag, Building2, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { supplierSchema } from "@/lib/validators";
import type { Book, PaymentMethod, PurchaseEntry, Supplier } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatDate, formatNumber, toInputDate } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { docStatusBadge, paymentStatusBadge } from "@/components/ui/Badge";
import { EmptyState, LoadingState, PageHeader } from "@/components/ui/Feedback";

type SupplierForm = z.infer<typeof supplierSchema>;

interface DraftPurchaseItem {
  book_id: string;
  quantity: number;
  printing_cost_per_copy: number;
}

export default function PurchasesPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"purchases" | "suppliers">("purchases");
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);

  // Purchase modal
  const [purOpen, setPurOpen] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(toInputDate());
  const [paidAmount, setPaidAmount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [updateBookCost, setUpdateBookCost] = useState(false);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftPurchaseItem[]>([]);
  const [savingPur, setSavingPur] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PurchaseEntry | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Supplier modal
  const [supOpen, setSupOpen] = useState(false);
  const [savingSup, setSavingSup] = useState(false);
  const supForm = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { name: "", contact_number: "", email: "", address: "", gst_number: "", opening_balance: 0, notes: "" },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [purRes, supRes, bRes] = await Promise.all([
        supabase
          .from("purchase_entries")
          .select("*, supplier:suppliers(id, name), items:purchase_items(*)")
          .order("purchase_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase.from("suppliers").select("*").order("name"),
        supabase.from("books").select("*").order("title"),
      ]);
      if (purRes.error) throw purRes.error;
      setPurchases((purRes.data as PurchaseEntry[]) || []);
      setSuppliers((supRes.data as Supplier[]) || []);
      setBooks((bRes.data as Book[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewPurchase = () => {
    setSupplierId(suppliers[0]?.id || "");
    setPurchaseDate(toInputDate());
    setPaidAmount("0");
    setPaymentMethod("bank_transfer");
    setUpdateBookCost(false);
    setNotes("");
    setItems(
      books[0]
        ? [{ book_id: books[0].id, quantity: 100, printing_cost_per_copy: Number(books[0].printing_cost || 0) }]
        : []
    );
    setPurOpen(true);
  };

  const addPurchaseRow = () => {
    if (!books.length) return;
    const b = books[0];
    setItems((prev) => [...prev, { book_id: b.id, quantity: 100, printing_cost_per_copy: Number(b.printing_cost || 0) }]);
  };

  const totalCost = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.printing_cost_per_copy || 0), 0);

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      toast.error("Select a supplier / printer");
      return;
    }
    if (items.length === 0) {
      toast.error("Add at least one book batch");
      return;
    }
    setSavingPur(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("create_purchase_entry", {
        p_supplier_id: supplierId,
        p_purchase_date: purchaseDate,
        p_items: items,
        p_paid_amount: Number(paidAmount || 0),
        p_payment_method: paymentMethod,
        p_notes: notes,
        p_update_book_cost: updateBookCost,
      });
      if (error) throw error;
      toast.success("Purchase confirmed! Stock increased automatically.");
      setPurOpen(false);
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPur(false);
    }
  };

  const handleCancelPurchase = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_purchase_entry", { p_purchase_id: cancelTarget.id });
      if (error) throw error;
      toast.success("Purchase cancelled and stock reversed");
      setCancelTarget(null);
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  const onSaveSupplier = async (values: SupplierForm) => {
    setSavingSup(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("suppliers").insert(values);
      if (error) throw error;
      toast.success("Supplier / printer added");
      setSupOpen(false);
      supForm.reset();
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingSup(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.purchases.title}
        description={t.purchases.description}
        action={
          <>
            <Button variant="outline" onClick={() => setSupOpen(true)}>
              <Building2 className="h-4 w-4" />
              {t.purchases.addSupplier}
            </Button>
            <Button onClick={openNewPurchase} disabled={suppliers.length === 0 || books.length === 0}>
              <Plus className="h-4 w-4" />
              {t.purchases.newPurchase}
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab("purchases")}
          className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${tab === "purchases" ? "bg-[#2563EB] text-white" : "text-slate-600 hover:bg-slate-50"}`}
        >
          {t.purchases.tabBatches} ({purchases.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("suppliers")}
          className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${tab === "suppliers" ? "bg-[#2563EB] text-white" : "text-slate-600 hover:bg-slate-50"}`}
        >
          {t.purchases.tabSuppliers} ({suppliers.length})
        </button>
      </div>

      {loading ? (
        <Card><LoadingState label={t.common.loading} /></Card>
      ) : tab === "purchases" ? (
        <Card>
          {purchases.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title={t.purchases.emptyTitle}
              description={t.purchases.emptyDesc}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">Purchase #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Supplier / Printer</th>
                    <th className="px-4 py-3">Items (Batch Cost)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Total Cost</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 text-xs">{p.purchase_number}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDate(p.purchase_date)}</td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{p.supplier?.name || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {(p.items || []).map((it) => (
                          <div key={it.id}>
                            {it.book_title} × {formatNumber(it.quantity)} @ {formatCurrency(it.printing_cost_per_copy)}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3">{docStatusBadge(p.status)}</td>
                      <td className="px-4 py-3">{paymentStatusBadge(p.payment_status)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs font-semibold">{formatCurrency(p.total_cost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs font-semibold text-red-600">
                        {p.status === "cancelled" ? "—" : formatCurrency(p.balance_amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.status !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(p)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Cancel Purchase"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader title="Suppliers & Printers" />
          {suppliers.length === 0 ? (
            <EmptyState icon={Building2} title="No suppliers added" description="Add printing presses and paper vendors." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">Supplier Name</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">GST</th>
                    <th className="px-4 py-3">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{s.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.contact_number || "—"} {s.email ? `• ${s.email}` : ""}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.gst_number || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.address || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* New Purchase Modal */}
      <Modal open={purOpen} onClose={() => setPurOpen(false)} title="Record Printing / Purchase Batch" size="xl">
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Supplier / Printer" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input label="Purchase Date" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">Books in Printing Batch</p>
              <Button type="button" size="sm" variant="secondary" onClick={addPurchaseRow}>
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
            </div>
            {items.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="col-span-5">
                  <Select
                    label="Book"
                    value={row.book_id}
                    onChange={(e) => {
                      const b = books.find((x) => x.id === e.target.value);
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, book_id: e.target.value, printing_cost_per_copy: Number(b?.printing_cost || 0) } : it
                        )
                      );
                    }}
                  >
                    {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
                  </Select>
                </div>
                <div className="col-span-3">
                  <Input
                    label="Quantity"
                    type="number"
                    min={1}
                    value={row.quantity}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => i === idx ? { ...it, quantity: Number(e.target.value || 1) } : it))}
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label="Cost / Copy (₹)"
                    type="number"
                    step="0.01"
                    min={0}
                    value={row.printing_cost_per_copy}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => i === idx ? { ...it, printing_cost_per_copy: Number(e.target.value || 0) } : it))}
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
              <p className="text-[11px] text-slate-600">Total Batch Cost</p>
              <p className="text-lg font-bold text-[#2563EB] tabular-nums">{formatCurrency(totalCost)}</p>
            </div>
            <Input label="Paid Now (₹)" type="number" step="0.01" min={0} max={totalCost} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
            <Select label="Payment Method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
            </Select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={updateBookCost} onChange={(e) => setUpdateBookCost(e.target.checked)} className="h-4 w-4 accent-[#2563EB] rounded" />
            Also update the master book&rsquo;s default printing cost per copy to this batch rate
          </label>

          <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPurOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingPur}>Confirm Purchase & Add Stock</Button>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Modal */}
      <Modal open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier / Printer" size="md">
        <form onSubmit={supForm.handleSubmit(onSaveSupplier)} className="space-y-4">
          <Input label="Supplier / Press Name" required {...supForm.register("name")} error={supForm.formState.errors.name?.message} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Contact Number" {...supForm.register("contact_number")} />
            <Input label="Email" type="email" {...supForm.register("email")} />
            <Input label="GST Number" {...supForm.register("gst_number")} />
            <Input label="Opening Balance (₹)" type="number" step="0.01" {...supForm.register("opening_balance")} />
          </div>
          <Textarea label="Address" {...supForm.register("address")} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSupOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingSup}>Save Supplier</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Purchase Batch"
        message={`Cancel ${cancelTarget?.purchase_number}? Stock added by this batch will be deducted back (fails safely if stock would go negative).`}
        confirmLabel="Cancel Purchase"
        loading={cancelling}
        onConfirm={handleCancelPurchase}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
