"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2, Save, ArrowLeft, BookOpen, Info } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Book, Invoice, InvoiceItem, InvoiceType, Party, PaymentMethod, PublicationSettings } from "@/lib/types";
import { computeInvoiceTotals, type DraftLineItem } from "@/lib/calculations";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatNumber, toInputDate } from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";
import { Badge } from "@/components/ui/Badge";

export default function CreateBillForm() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const duplicateId = searchParams.get("duplicate");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [settings, setSettings] = useState<PublicationSettings | null>(null);
  const [editingInvoiceNumber, setEditingInvoiceNumber] = useState<string | null>(null);

  const [invoiceType, setInvoiceType] = useState<InvoiceType>("wholesale");
  const [partyId, setPartyId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [customerGst, setCustomerGst] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(toInputDate());
  const [dueDate, setDueDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstPercent, setGstPercent] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [items, setItems] = useState<DraftLineItem[]>([]);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [originalQtyByBook, setOriginalQtyByBook] = useState<Map<string, number>>(new Map());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const [bRes, pRes, sRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(id, name)").eq("is_active", true).order("title"),
        supabase.from("parties").select("*").eq("is_active", true).order("name"),
        user
          ? supabase.from("publication_settings").select("*").eq("owner_id", user.id).maybeSingle()
          : supabase.from("publication_settings").select("*").maybeSingle(),
      ]);
      if (bRes.error) throw bRes.error;
      const loadedBooks = (bRes.data as Book[]) || [];
      const loadedParties = (pRes.data as Party[]) || [];
      const loadedSettings = (sRes.data as PublicationSettings) || null;
      setBooks(loadedBooks);
      setParties(loadedParties);
      setSettings(loadedSettings);

      if (loadedSettings && !editId && !duplicateId) {
        setGstEnabled(Boolean(loadedSettings.gst_enabled));
        setGstPercent(Number(loadedSettings.default_gst_percent || 0));
        setTerms(loadedSettings.default_payment_terms || "");
      }

      const sourceId = editId || duplicateId;
      if (sourceId) {
        const [invRes, itemsRes] = await Promise.all([
          supabase.from("invoices").select("*").eq("id", sourceId).single(),
          supabase.from("invoice_items").select("*").eq("invoice_id", sourceId),
        ]);
        if (invRes.error) throw invRes.error;
        const inv = invRes.data as Invoice;
        const invItems = (itemsRes.data as InvoiceItem[]) || [];

        if (editId) {
          setEditingInvoiceNumber(inv.invoice_number);
          const origMap = new Map<string, number>();
          invItems.forEach((it) => {
            origMap.set(it.book_id, (origMap.get(it.book_id) || 0) + Number(it.quantity));
          });
          setOriginalQtyByBook(origMap);
          setPaidAmount(Number(inv.paid_amount || 0));
        } else {
          setPaidAmount(0);
        }

        setInvoiceType(inv.invoice_type);
        setPartyId(inv.party_id || "");
        setCustomerName(inv.customer_name);
        setCustomerMobile(inv.customer_mobile || "");
        setCustomerGst(inv.customer_gst || "");
        setCustomerAddress(inv.customer_address || "");
        setInvoiceDate(editId ? inv.invoice_date : toInputDate());
        setDueDate(editId ? inv.due_date || "" : "");
        setPaymentMethod(inv.payment_method);
        setGstEnabled(Boolean(inv.gst_enabled));
        setGstPercent(Number(inv.gst_percent || 0));
        setNotes(inv.notes || "");
        setTerms(inv.terms || loadedSettings?.default_payment_terms || "");

        const draftItems: DraftLineItem[] = invItems.map((it) => {
          const master = loadedBooks.find((b) => b.id === it.book_id);
          const extraAvail = editId ? Number(it.quantity) : 0;
          return {
            book_id: it.book_id,
            book_title: master?.title || it.book_title,
            author_name: master?.author?.name || it.author_name,
            isbn: master?.isbn || it.isbn || "",
            category: master?.category || it.category || "",
            cover_url: master?.cover_url || it.cover_url || null,
            available_stock: Number(master?.current_stock ?? 0) + extraAvail,
            mrp: Number(master?.mrp ?? it.mrp),
            printing_cost: Number(master?.printing_cost ?? it.printing_cost_per_copy),
            royalty_percent: Number(master?.royalty_percent ?? it.royalty_percent),
            unit_price: Number(it.unit_price),
            quantity: Number(it.quantity),
            discount_percent: Number(it.discount_percent),
          };
        });
        setItems(draftItems);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [editId, duplicateId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePartyChange = (newPartyId: string) => {
    setPartyId(newPartyId);
    const found = parties.find((p) => p.id === newPartyId);
    if (found) {
      setInvoiceType(found.party_type);
      setCustomerName(found.name);
      setCustomerMobile(found.contact_number || "");
      setCustomerGst(found.gst_number || "");
      setCustomerAddress(found.address || "");
    }
  };

  const addBookToBill = (bookId: string) => {
    const book = books.find((b) => b.id === bookId);
    if (!book) return;
    const effectiveAvail = Number(book.current_stock) + (editId ? originalQtyByBook.get(book.id) || 0 : 0);
    if (effectiveAvail <= 0) {
      toast.error(`"${book.title}" is out of stock.`);
      return;
    }

    const existingIdx = items.findIndex((i) => i.book_id === book.id);
    if (existingIdx >= 0) {
      const updated = [...items];
      const nextQty = updated[existingIdx].quantity + 1;
      if (nextQty > effectiveAvail) {
        toast.error(`Only ${effectiveAvail} copies available for "${book.title}".`);
        return;
      }
      updated[existingIdx] = { ...updated[existingIdx], quantity: nextQty };
      setItems(updated);
    } else {
      setItems((prev) => [
        ...prev,
        {
          book_id: book.id,
          book_title: book.title,
          author_name: book.author?.name || "Unknown Author",
          isbn: book.isbn || "",
          category: book.category,
          cover_url: book.cover_url,
          available_stock: effectiveAvail,
          mrp: Number(book.mrp),
          printing_cost: Number(book.printing_cost),
          royalty_percent: Number(book.royalty_percent),
          unit_price: Number(book.mrp),
          quantity: 1,
          discount_percent: Number(settings?.default_discount_percent || 0),
        },
      ]);
    }
    setSelectedBookId("");
  };

  const updateItem = (idx: number, patch: Partial<DraftLineItem>) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if (patch.quantity !== undefined) {
          const q = Math.max(1, Math.floor(Number(patch.quantity || 1)));
          if (q > item.available_stock) {
            toast.error(`Max available stock for "${item.book_title}" is ${item.available_stock}`);
            next.quantity = item.available_stock;
          } else {
            next.quantity = q;
          }
        }
        return next;
      })
    );
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const totals = useMemo(
    () => computeInvoiceTotals(items, gstEnabled, gstPercent, paidAmount),
    [items, gstEnabled, gstPercent, paidAmount]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      toast.error("Please select a party or enter customer name.");
      return;
    }
    if (items.length === 0) {
      toast.error("Please add at least one book from the master catalog.");
      return;
    }
    for (const item of items) {
      if (item.quantity <= 0 || item.quantity > item.available_stock) {
        toast.error(`Invalid quantity for "${item.book_title}". Available: ${item.available_stock}`);
        return;
      }
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const payloadItems = items.map((i) => ({
        book_id: i.book_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
        discount_percent: i.discount_percent,
      }));

      if (editId) {
        const { data: updatedId, error } = await supabase.rpc("update_invoice_atomic", {
          p_invoice_id: editId,
          p_invoice_type: invoiceType,
          p_party_id: partyId || null,
          p_customer_name: customerName.trim(),
          p_customer_address: customerAddress.trim(),
          p_customer_mobile: customerMobile.trim(),
          p_customer_gst: customerGst.trim(),
          p_invoice_date: invoiceDate,
          p_due_date: dueDate || null,
          p_payment_method: paymentMethod,
          p_gst_enabled: gstEnabled,
          p_gst_percent: gstPercent,
          p_notes: notes.trim(),
          p_terms: terms.trim(),
          p_items: payloadItems,
        });
        if (error) throw error;
        toast.success(`Invoice ${editingInvoiceNumber || ""} updated with stock & royalty adjusted`);
        router.push(`/bills/${updatedId || editId}`);
      } else {
        const { data: createdId, error } = await supabase.rpc("create_invoice_atomic", {
          p_invoice_type: invoiceType,
          p_party_id: partyId || null,
          p_customer_name: customerName.trim(),
          p_customer_address: customerAddress.trim(),
          p_customer_mobile: customerMobile.trim(),
          p_customer_gst: customerGst.trim(),
          p_invoice_date: invoiceDate,
          p_due_date: dueDate || null,
          p_payment_method: paymentMethod,
          p_gst_enabled: gstEnabled,
          p_gst_percent: gstPercent,
          p_paid_amount: Math.min(totals.grandTotal, Math.max(0, Number(paidAmount || 0))),
          p_notes: notes.trim(),
          p_terms: terms.trim(),
          p_items: payloadItems,
        });
        if (error) throw error;
        toast.success("Invoice created! Stock deducted and royalty recorded.");
        router.push(`/bills/${createdId}`);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label={t.common.loading} />;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        title={editId ? `${t.bills.editTitle} ${editingInvoiceNumber || ""}` : duplicateId ? t.bills.duplicateTitle : t.bills.createTitle}
        description={t.bills.createDesc}
        action={
          <>
            <Link href="/bills">
              <Button type="button" variant="outline">
                <ArrowLeft className="h-4 w-4" />
                {t.bills.title}
              </Button>
            </Link>
            <Button type="submit" loading={saving}>
              <Save className="h-4 w-4" />
              {editId ? t.bills.updateInvoice : t.bills.saveAndGenerate}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader title={t.bills.billTo} />
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Select Saved Party" value={partyId} onChange={(e) => handlePartyChange(e.target.value)}>
              <option value="">-- Walk-in / Custom Customer --</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.party_type})</option>
              ))}
            </Select>
            <Select label="Billing Type" value={invoiceType} onChange={(e) => setInvoiceType(e.target.value as InvoiceType)}>
              <option value="wholesale">Wholesale Billing</option>
              <option value="retail">Retail Billing</option>
            </Select>
            <Input label="Party / Customer Name" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Vidya Book Depot" />
            <Input label="Mobile Number" value={customerMobile} onChange={(e) => setCustomerMobile(e.target.value)} placeholder="+91 98XXXXXXXX" />
            <Input label="Customer GST Number (Optional)" value={customerGst} onChange={(e) => setCustomerGst(e.target.value)} />
            <Input label="Address" value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="City, State" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader title={t.bills.invoiceInfo} />
          <CardContent className="space-y-3.5">
            <Input label="Invoice Date" type="date" required value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
            <Input label="Due Date (Optional)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <Select label="Payment Method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
            </Select>
            <div className="pt-1 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} className="h-4 w-4 accent-[#2563EB] rounded" />
                Apply GST
              </label>
              {gstEnabled && (
                <div className="w-28">
                  <Input type="number" step="0.01" min={0} max={100} value={gstPercent} onChange={(e) => setGstPercent(Number(e.target.value || 0))} placeholder="GST %" />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Invoice Items"
          description="Select books directly from Book Management. Prices, stock, and internal printing costs populate automatically."
          action={
            <select
              value={selectedBookId}
              onChange={(e) => addBookToBill(e.target.value)}
              className="h-11 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#2563EB] w-full sm:w-80"
            >
              <option value="">+ Select a Book to Add...</option>
              {books.map((b) => {
                const avail = Number(b.current_stock) + (editId ? originalQtyByBook.get(b.id) || 0 : 0);
                return (
                  <option key={b.id} value={b.id} disabled={avail <= 0}>
                    {b.title} — {formatCurrency(b.mrp)} (Stock: {avail})
                  </option>
                );
              })}
            </select>
          }
        />

        {items.length === 0 ? (
          <div className="p-12 text-center">
            <div className="h-12 w-12 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-3">
              <BookOpen className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">No books added yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Use the &ldquo;Select a Book to Add&rdquo; dropdown above to add items from your master catalog.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3 min-w-[230px]">Book Title / Author</th>
                  <th className="px-3 py-3 text-center w-24">Stock</th>
                  <th className="px-3 py-3 text-right w-28">Unit Price (₹)</th>
                  <th className="px-3 py-3 text-center w-24">Qty</th>
                  <th className="px-3 py-3 text-right w-24">Disc %</th>
                  <th className="px-3 py-3 text-right w-24">Disc (₹)</th>
                  <th className="px-3 py-3 text-right w-28">Final Amount</th>
                  <th className="px-3 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {totals.items.map((item, idx) => (
                  <tr key={item.book_id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {item.cover_url ? (
                          <div className="w-8 h-11 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.cover_url} alt={item.book_title} className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <div className="w-8 h-11 rounded bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                            <BookOpen className="h-3.5 w-3.5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{item.book_title}</p>
                          <p className="text-[11px] text-slate-500">{item.author_name}</p>
                          <p className="text-[10px] text-slate-400">MRP: {formatCurrency(item.mrp)} • Royalty: {item.royalty_percent}%</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Badge tone={item.available_stock <= 10 ? "amber" : "green"}>{formatNumber(item.available_stock)}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <input type="number" inputMode="decimal" step="0.01" min={0} value={item.unit_price} onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value || 0) })} className="w-full min-w-[78px] h-10 sm:h-8.5 px-2 text-right text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]" />
                    </td>
                    <td className="px-3 py-3">
                      <input type="number" inputMode="numeric" min={1} max={item.available_stock} value={item.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value || 1) })} className="w-full min-w-[64px] h-10 sm:h-8.5 px-2 text-center text-base sm:text-xs font-medium border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]" />
                    </td>
                    <td className="px-3 py-3">
                      <input type="number" inputMode="decimal" step="0.01" min={0} max={100} value={item.discount_percent} onChange={(e) => updateItem(idx, { discount_percent: Number(e.target.value || 0) })} className="w-full min-w-[70px] h-10 sm:h-8.5 px-2 text-right text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]" />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs text-slate-600 whitespace-nowrap">{formatCurrency(item.discount_amount)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs font-bold text-slate-900 whitespace-nowrap">{formatCurrency(item.line_total)}</td>
                    <td className="px-3 py-3 text-right">
                      <button type="button" onClick={() => removeItem(idx)} aria-label="Remove book" className="p-2 sm:p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer touch-manipulation">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader title="Notes & Terms" />
            <CardContent className="space-y-4">
              <Textarea label="Invoice Notes (Optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Textarea label="Terms & Conditions" value={terms} onChange={(e) => setTerms(e.target.value)} />
            </CardContent>
          </Card>

          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] mb-3">
              <Info className="h-4 w-4" />
              Internal Calculation Only (Hidden from Printed Invoice)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div><p className="text-slate-500">Total MRP Value</p><p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(totals.totalMrpValue)}</p></div>
              <div><p className="text-slate-500">Printing Cost</p><p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(totals.totalPrintingCost)}</p></div>
              <div><p className="text-slate-500">Author Royalty (on MRP)</p><p className="font-bold text-[#2563EB] mt-0.5 tabular-nums">{formatCurrency(totals.totalRoyalty)}</p></div>
              <div><p className="text-slate-500">Gross Profit (before exp.)</p><p className={`font-bold mt-0.5 tabular-nums ${totals.profitBeforeExpenses >= 0 ? "text-emerald-700" : "text-red-600"}`}>{formatCurrency(totals.profitBeforeExpenses)}</p></div>
            </div>
          </div>
        </div>

        <Card>
          <CardHeader title="Invoice Summary" />
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between text-slate-600"><span>Subtotal</span><span className="tabular-nums font-medium">{formatCurrency(totals.subtotal)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Total Discount ({totals.totalDiscountPercent.toFixed(1)}%)</span><span className="tabular-nums text-red-600">- {formatCurrency(totals.totalDiscountAmount)}</span></div>
            {gstEnabled && (
              <>
                <div className="flex justify-between text-slate-600"><span>Taxable Amount</span><span className="tabular-nums">{formatCurrency(totals.taxableAmount)}</span></div>
                <div className="flex justify-between text-slate-600"><span>GST ({gstPercent.toFixed(1)}%)</span><span className="tabular-nums">{formatCurrency(totals.gstAmount)}</span></div>
              </>
            )}
            <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
              <span className="font-bold text-slate-900">Grand Total</span>
              <span className="text-lg font-bold text-[#2563EB] tabular-nums">{formatCurrency(totals.grandTotal)}</span>
            </div>

            {!editId ? (
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700">Paid Amount (₹)</label>
                  <button type="button" onClick={() => setPaidAmount(totals.grandTotal)} className="text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer">
                    Mark Full Paid
                  </button>
                </div>
                <input type="number" inputMode="decimal" step="0.01" min={0} max={totals.grandTotal} value={paidAmount} onChange={(e) => setPaidAmount(Number(e.target.value || 0))} className="w-full h-11 sm:h-9.5 px-3 text-right font-semibold text-base sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]" />
              </div>
            ) : (
              <p className="text-xs text-slate-500 pt-1">Paid amount ({formatCurrency(paidAmount)}) is preserved from recorded payments.</p>
            )}

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between items-center">
              <span className="text-xs font-semibold text-slate-700">Remaining Balance</span>
              <span className={`text-sm font-bold tabular-nums ${totals.balanceAmount > 0 ? "text-red-600" : "text-emerald-700"}`}>{formatCurrency(totals.balanceAmount)}</span>
            </div>

            <Button type="submit" className="w-full mt-2" size="lg" loading={saving}>
              <Plus className="h-4 w-4" />
              {editId ? "Update Invoice" : "Save & Generate Bill"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
