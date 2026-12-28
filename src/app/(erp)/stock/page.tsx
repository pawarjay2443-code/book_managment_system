"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, AlertTriangle, RotateCcw, SlidersHorizontal, History, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Book, BookReturn, Invoice, Party, PurchaseItem, StockMovement } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatDate, formatNumber, movementTypeLabel, toInputDate } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, docStatusBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { StatCard } from "@/components/ui/StatCard";
import { LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

export default function StockPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"summary" | "movements" | "returns">("summary");
  const [books, setBooks] = useState<Book[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [returns, setReturns] = useState<BookReturn[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<Array<{ book_id: string; quantity: number; entry?: { status: string } | null }>>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Pick<Invoice, "id" | "invoice_number" | "party_id">[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjBookId, setAdjBookId] = useState("");
  const [adjQty, setAdjQty] = useState("0");
  const [adjNotes, setAdjNotes] = useState("");
  const [savingAdj, setSavingAdj] = useState(false);

  // Return modal
  const [retOpen, setRetOpen] = useState(false);
  const [retBookId, setRetBookId] = useState("");
  const [retInvoiceId, setRetInvoiceId] = useState("");
  const [retPartyId, setRetPartyId] = useState("");
  const [retQty, setRetQty] = useState("1");
  const [retDate, setRetDate] = useState(toInputDate());
  const [retReason, setRetReason] = useState("");
  const [savingRet, setSavingRet] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [bRes, mRes, rRes, piRes, pRes, iRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(name)").order("title"),
        supabase
          .from("stock_movements")
          .select("*, book:books(title, isbn)")
          .order("created_at", { ascending: false })
          .limit(300),
        supabase.from("book_returns").select("*").order("created_at", { ascending: false }),
        supabase
          .from("purchase_items")
          .select("book_id, quantity, entry:purchase_entries(status)"),
        supabase.from("parties").select("id, name").order("name"),
        supabase.from("invoices").select("id, invoice_number, party_id").eq("status", "confirmed").order("invoice_date", { ascending: false }),
      ]);
      if (bRes.error) throw bRes.error;
      setBooks((bRes.data as Book[]) || []);
      setMovements((mRes.data as StockMovement[]) || []);
      setReturns((rRes.data as BookReturn[]) || []);
      // Supabase nested join typing
      setPurchaseItems(
        ((piRes.data as unknown) as Array<{ book_id: string; quantity: number; entry?: { status: string } | null }>) || []
      );
      setParties((pRes.data as Party[]) || []);
      setInvoices((iRes.data as Pick<Invoice, "id" | "invoice_number" | "party_id">[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const purchasedByBook = useMemo(() => {
    const map = new Map<string, number>();
    purchaseItems.forEach((pi) => {
      if (pi.entry && pi.entry.status === "cancelled") return;
      map.set(pi.book_id, (map.get(pi.book_id) || 0) + Number(pi.quantity || 0));
    });
    return map;
  }, [purchaseItems]);

  const returnedByBook = useMemo(() => {
    const map = new Map<string, number>();
    returns
      .filter((r) => r.status === "verified")
      .forEach((r) => {
        map.set(r.book_id, (map.get(r.book_id) || 0) + Number(r.quantity || 0));
      });
    return map;
  }, [returns]);

  const totalStock = books.reduce((s, b) => s + Number(b.current_stock || 0), 0);
  const lowStockBooks = books.filter((b) => b.current_stock <= b.low_stock_threshold);
  const outOfStockBooks = books.filter((b) => b.current_stock === 0);
  const pendingReturns = returns.filter((r) => r.status === "pending");

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      const matchLow = !lowStockOnly || b.current_stock <= b.low_stock_threshold;
      const matchQ =
        !q ||
        b.title.toLowerCase().includes(q) ||
        (b.isbn || "").toLowerCase().includes(q) ||
        (b.author?.name || "").toLowerCase().includes(q);
      return matchLow && matchQ;
    });
  }, [books, search, lowStockOnly]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.trunc(Number(adjQty));
    if (!adjBookId || !qty) {
      toast.error("Select a book and enter a non-zero quantity change.");
      return;
    }
    setSavingAdj(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("adjust_book_stock", {
        p_book_id: adjBookId,
        p_quantity_change: qty,
        p_notes: adjNotes || "Manual stock adjustment",
      });
      if (error) throw error;
      toast.success("Stock adjusted & recorded in movement history");
      setAdjOpen(false);
      setAdjQty("0");
      setAdjNotes("");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingAdj(false);
    }
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.trunc(Number(retQty));
    if (!retBookId || qty <= 0) {
      toast.error("Select a book and enter a valid return quantity.");
      return;
    }
    setSavingRet(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("create_book_return", {
        p_book_id: retBookId,
        p_quantity: qty,
        p_invoice_id: retInvoiceId || null,
        p_party_id: retPartyId || null,
        p_return_date: retDate,
        p_reason: retReason,
      });
      if (error) throw error;
      toast.success("Return logged as Pending. Verify it to restore stock.");
      setRetOpen(false);
      setRetQty("1");
      setRetReason("");
      setTab("returns");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingRet(false);
    }
  };

  const handleVerifyReturn = async (retId: string) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("verify_book_return_atomic", {
        p_return_id: retId,
      });
      if (error) throw error;
      toast.success("Return verified! Stock restored and royalty reversed.");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleRejectReturn = async (retId: string) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.from("book_returns").update({ status: "rejected" }).eq("id", retId);
      if (error) throw error;
      toast.success("Return marked as rejected");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Prevent unused import warning
  void ({} as PurchaseItem);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.stock.title}
        description={t.stock.description}
        action={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setRetBookId(books[0]?.id || "");
                setRetOpen(true);
              }}
              disabled={books.length === 0}
            >
              <RotateCcw className="h-4 w-4" />
              {t.stock.logReturn}
            </Button>
            <Button
              onClick={() => {
                setAdjBookId(books[0]?.id || "");
                setAdjOpen(true);
              }}
              disabled={books.length === 0}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {t.stock.adjustStock}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label={t.stock.totalAvailable} value={formatNumber(totalStock)} icon={Boxes} />
        <StatCard label={t.stock.lowStockAlerts} value={formatNumber(lowStockBooks.length)} icon={AlertTriangle} highlight={lowStockBooks.length > 0} />
        <StatCard label={t.stock.outOfStock} value={formatNumber(outOfStockBooks.length)} icon={Boxes} />
        <StatCard label={t.stock.pendingReturns} value={formatNumber(pendingReturns.length)} icon={RotateCcw} />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-fit max-w-full overflow-x-auto">
        {[
          { key: "summary", label: t.stock.tabOverview, icon: Boxes },
          { key: "movements", label: t.stock.tabMovements, icon: History },
          { key: "returns", label: `${t.stock.tabReturns} (${returns.length})`, icon: RotateCcw },
        ].map((tabItem) => {
          const Icon = tabItem.icon;
          return (
            <button
              key={tabItem.key}
              type="button"
              onClick={() => setTab(tabItem.key as "summary" | "movements" | "returns")}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer touch-manipulation shrink-0 ${
                tab === tabItem.key ? "bg-[#2563EB] text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tabItem.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <Card>
          <LoadingState />
        </Card>
      ) : tab === "summary" ? (
        <Card>
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search books..."
              className="sm:w-72"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="h-4 w-4 accent-[#2563EB] rounded"
              />
              Show Low Stock Only ({lowStockBooks.length})
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Book</th>
                  <th className="px-4 py-3 text-right">Opening Stock</th>
                  <th className="px-4 py-3 text-right">Purchased</th>
                  <th className="px-4 py-3 text-right">Sold</th>
                  <th className="px-4 py-3 text-right">Returned</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBooks.map((b) => {
                  const isOut = b.current_stock === 0;
                  const isLow = b.current_stock <= b.low_stock_threshold;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{b.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {b.author?.name || "—"} {b.isbn ? `• ${b.isbn}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">{formatNumber(b.opening_stock)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-emerald-700">
                        {formatNumber(purchasedByBook.get(b.id) || 0)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-700">
                        {formatNumber(b.total_sold)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-[#2563EB]">
                        {formatNumber(returnedByBook.get(b.id) || 0)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                        {formatNumber(b.current_stock)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge tone={isOut ? "red" : isLow ? "amber" : "green"}>
                          {isOut ? "Out of Stock" : isLow ? "Low Stock" : "Healthy"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === "movements" ? (
        <Card>
          <CardHeader title="Stock Movement Audit Ledger" description="Immutable log of every opening, purchase, sale, reversal, return, and manual adjustment." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Book</th>
                  <th className="px-4 py-3">Movement</th>
                  <th className="px-4 py-3 text-right">Change</th>
                  <th className="px-4 py-3 text-right">Before → After</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(m.created_at)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-slate-900">
                        {m.book?.title || "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={m.quantity_change > 0 ? "green" : "amber"}>
                          {movementTypeLabel(m.movement_type)}
                        </Badge>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums text-xs font-bold ${
                          m.quantity_change > 0 ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs text-slate-600">
                        {m.stock_before} → <strong className="text-slate-900">{m.stock_after}</strong>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">{m.notes || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Book Returns" description="Returns restore stock and reverse author royalties only after verification." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Return #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Book</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {returns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                      No book returns logged.
                    </td>
                  </tr>
                ) : (
                  returns.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 text-xs font-semibold text-slate-900">{r.return_number}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{formatDate(r.return_date)}</td>
                      <td className="px-4 py-2.5 text-xs font-medium text-slate-900">{r.book_title}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs font-semibold">{r.quantity}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">{r.reason || "—"}</td>
                      <td className="px-4 py-2.5">{docStatusBadge(r.status)}</td>
                      <td className="px-4 py-2.5 text-right">
                        {r.status === "pending" && (
                          <div className="inline-flex gap-1.5">
                            <Button size="sm" onClick={() => handleVerifyReturn(r.id)}>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Verify
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => handleRejectReturn(r.id)}>
                              Reject
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Manual Adjust Stock Modal */}
      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Adjust Book Stock" size="sm">
        <form onSubmit={handleAdjust} className="space-y-4">
          <Select label="Book" value={adjBookId} onChange={(e) => setAdjBookId(e.target.value)} required>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} (Current: {b.current_stock})
              </option>
            ))}
          </Select>
          <Input
            label="Quantity Change (+ to add, - to remove)"
            type="number"
            value={adjQty}
            onChange={(e) => setAdjQty(e.target.value)}
            required
            hint="Stock can never drop below zero."
          />
          <Textarea
            label="Reason / Notes"
            value={adjNotes}
            onChange={(e) => setAdjNotes(e.target.value)}
            placeholder="Physical stock audit, damaged copies, etc."
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingAdj}>Apply Adjustment</Button>
          </div>
        </form>
      </Modal>

      {/* Log Return Modal */}
      <Modal open={retOpen} onClose={() => setRetOpen(false)} title="Log Book Return" size="md">
        <form onSubmit={handleCreateReturn} className="space-y-4">
          <Select label="Book" value={retBookId} onChange={(e) => setRetBookId(e.target.value)} required>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Party (Optional)" value={retPartyId} onChange={(e) => setRetPartyId(e.target.value)}>
              <option value="">— None —</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            <Select label="Related Invoice (Optional)" value={retInvoiceId} onChange={(e) => setRetInvoiceId(e.target.value)}>
              <option value="">— None —</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>{inv.invoice_number}</option>
              ))}
            </Select>
            <Input label="Return Quantity" type="number" min={1} value={retQty} onChange={(e) => setRetQty(e.target.value)} required />
            <Input label="Return Date" type="date" value={retDate} onChange={(e) => setRetDate(e.target.value)} required />
          </div>
          <Textarea label="Return Reason" value={retReason} onChange={(e) => setRetReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRetOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingRet}>Log Pending Return</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
