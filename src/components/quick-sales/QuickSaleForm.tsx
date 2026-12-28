"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2, Save, ArrowLeft, Zap, Info } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Book, PaymentMethod, QuickSale, QuickSaleItem } from "@/lib/types";
import { round2 } from "@/lib/calculations";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatNumber, toInputDate } from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { Badge } from "@/components/ui/Badge";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

interface DraftQuickSaleItem {
  book_id: string;
  book_title_snapshot: string;
  author_name_snapshot: string;
  available_stock: number;
  original_mrp: number;
  printing_cost: number;
  royalty_percent: number;
  quantity: number;
  discount_percentage: number;
  final_unit_price: number;
}

export default function QuickSaleForm() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [saleDate, setSaleDate] = useState(toInputDate());
  const [saleNumber, setSaleNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"" | PaymentMethod>("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftQuickSaleItem[]>([]);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [origQtyByBook, setOrigQtyByBook] = useState<Map<string, number>>(new Map());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: bData, error: bErr } = await supabase
        .from("books")
        .select("*, author:authors(id, name)")
        .eq("is_active", true)
        .order("title");
      if (bErr) throw bErr;
      const loadedBooks = (bData as Book[]) || [];
      setBooks(loadedBooks);

      if (editId) {
        const [sRes, iRes] = await Promise.all([
          supabase.from("quick_sales").select("*").eq("id", editId).single(),
          supabase.from("quick_sale_items").select("*").eq("quick_sale_id", editId).order("created_at"),
        ]);
        if (sRes.error) throw sRes.error;
        const sale = sRes.data as QuickSale;
        const saleItems = (iRes.data as QuickSaleItem[]) || [];

        const origMap = new Map<string, number>();
        saleItems.forEach((it) => {
          origMap.set(it.book_id, (origMap.get(it.book_id) || 0) + Number(it.quantity));
        });
        setOrigQtyByBook(origMap);

        setSaleDate(sale.sale_date);
        setSaleNumber(sale.sale_number || "");
        setPaymentMethod(sale.payment_method || "");
        setNotes(sale.notes || "");
        setItems(
          saleItems.map((it) => {
            const master = loadedBooks.find((b) => b.id === it.book_id);
            return {
              book_id: it.book_id,
              book_title_snapshot: master?.title || it.book_title_snapshot,
              author_name_snapshot: master?.author?.name || it.author_name_snapshot,
              available_stock: Number(master?.current_stock ?? 0) + Number(it.quantity),
              original_mrp: Number(master?.mrp ?? it.original_mrp),
              printing_cost: Number(master?.printing_cost ?? it.printing_cost_per_copy),
              royalty_percent: Number(master?.royalty_percent ?? it.royalty_percent),
              quantity: Number(it.quantity),
              discount_percentage: Number(it.discount_percentage),
              final_unit_price: Number(it.final_unit_price),
            };
          })
        );
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [editId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addBook = (bookId: string) => {
    if (!bookId) return;
    const book = books.find((b) => b.id === bookId);
    if (!book) return;
    const avail = Number(book.current_stock) + (editId ? origQtyByBook.get(book.id) || 0 : 0);
    if (avail <= 0) {
      toast.error(`"${book.title}" is out of stock.`);
      return;
    }

    const existingIdx = items.findIndex((i) => i.book_id === book.id);
    if (existingIdx >= 0) {
      const next = [...items];
      if (next[existingIdx].quantity + 1 > avail) {
        toast.error(`Only ${avail} copies available for "${book.title}".`);
        return;
      }
      next[existingIdx] = { ...next[existingIdx], quantity: next[existingIdx].quantity + 1 };
      setItems(next);
    } else {
      setItems((prev) => [
        ...prev,
        {
          book_id: book.id,
          book_title_snapshot: book.title,
          author_name_snapshot: book.author?.name || "Unknown Author",
          available_stock: avail,
          original_mrp: Number(book.mrp),
          printing_cost: Number(book.printing_cost),
          royalty_percent: Number(book.royalty_percent),
          quantity: 1,
          discount_percentage: 0,
          final_unit_price: Number(book.mrp),
        },
      ]);
    }
    setSelectedBookId("");
  };

  const updateQuantity = (idx: number, rawQty: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const q = Math.max(1, Math.floor(Number(rawQty || 1)));
        if (q > it.available_stock) {
          toast.error(`Max available stock for "${it.book_title_snapshot}" is ${it.available_stock}`);
          return { ...it, quantity: it.available_stock };
        }
        return { ...it, quantity: q };
      })
    );
  };

  const updateDiscountPct = (idx: number, rawPct: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const pct = Math.min(100, Math.max(0, Number(rawPct || 0)));
        const finalUnit = round2(it.original_mrp * (1 - pct / 100));
        return { ...it, discount_percentage: pct, final_unit_price: finalUnit };
      })
    );
  };

  const updateFinalUnitPrice = (idx: number, rawPrice: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const price = Math.max(0, Number(rawPrice || 0));
        const pct =
          it.original_mrp > 0 && price <= it.original_mrp
            ? round2(((it.original_mrp - price) / it.original_mrp) * 100)
            : 0;
        return { ...it, final_unit_price: price, discount_percentage: pct };
      })
    );
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const computed = useMemo(() => {
    const rows = items.map((it) => {
      const mrpTotal = round2(it.original_mrp * it.quantity);
      const lineTotal = round2(it.final_unit_price * it.quantity);
      const discountAmount = round2(Math.max(0, mrpTotal - lineTotal));
      const royaltyAmount = round2(mrpTotal * (it.royalty_percent / 100));
      const printCost = round2(it.printing_cost * it.quantity);
      return { ...it, mrpTotal, discountAmount, lineTotal, royaltyAmount, printCost };
    });
    const subtotal = round2(rows.reduce((s, r) => s + r.mrpTotal, 0));
    const totalDiscount = round2(rows.reduce((s, r) => s + r.discountAmount, 0));
    const grandTotal = round2(rows.reduce((s, r) => s + r.lineTotal, 0));
    const totalRoyalty = round2(rows.reduce((s, r) => s + r.royaltyAmount, 0));
    const totalPrintCost = round2(rows.reduce((s, r) => s + r.printCost, 0));
    return { rows, subtotal, totalDiscount, grandTotal, totalRoyalty, totalPrintCost };
  }, [items]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      toast.error("Please select at least one book from the master catalog.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = items.map((it) => ({
        book_id: it.book_id,
        quantity: it.quantity,
        discount_percentage: it.discount_percentage,
        final_unit_price: it.final_unit_price,
      }));

      if (editId) {
        const { error } = await supabase.rpc("update_quick_sale_atomic", {
          p_sale_id: editId,
          p_sale_date: saleDate,
          p_payment_method: paymentMethod || null,
          p_notes: notes.trim(),
          p_sale_number: saleNumber.trim() || null,
          p_items: payload,
        });
        if (error) throw error;
        toast.success(t.quickSales.updatedMsg);
      } else {
        const { error } = await supabase.rpc("create_quick_sale_atomic", {
          p_sale_date: saleDate,
          p_payment_method: paymentMethod || null,
          p_notes: notes.trim(),
          p_sale_number: saleNumber.trim() || null,
          p_items: payload,
        });
        if (error) throw error;
        toast.success(t.quickSales.savedMsg);
      }
      router.push("/quick-sales");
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
        title={editId ? t.quickSales.editTitle : t.quickSales.entryTitle}
        description={t.quickSales.entryDesc}
        action={
          <>
            <Link href="/quick-sales">
              <Button type="button" variant="outline">
                <ArrowLeft className="h-4 w-4" />
                {t.quickSales.historyTitle}
              </Button>
            </Link>
            <Button type="submit" loading={saving}>
              <Save className="h-4 w-4" />
              {editId ? t.quickSales.updateBtn : t.quickSales.saveBtn}
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader title={t.quickSales.saleInfo} />
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Input
            label={t.quickSales.saleDate}
            type="date"
            required
            value={saleDate}
            onChange={(e) => setSaleDate(e.target.value)}
          />
          <Select
            label={t.quickSales.paymentOptional}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as "" | PaymentMethod)}
          >
            <option value="">— {t.quickSales.notSpecified} —</option>
            <option value="cash">{t.paymentMethods.cash}</option>
            <option value="upi">{t.paymentMethods.upi}</option>
            <option value="bank_transfer">{t.paymentMethods.bank_transfer}</option>
            <option value="cheque">{t.paymentMethods.cheque}</option>
          </Select>
          <Input
            label={t.quickSales.internalRef}
            value={saleNumber}
            onChange={(e) => setSaleNumber(e.target.value)}
          />
          <Input
            label={`${t.common.notes} (${t.common.optional})`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={t.quickSales.selectBooks}
          description={t.quickSales.selectBooksDesc}
          action={
            <select
              value={selectedBookId}
              onChange={(e) => addBook(e.target.value)}
              className="h-11 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#2563EB] w-full sm:w-80"
            >
              <option value="">{t.quickSales.selectBookPlaceholder}</option>
              {books.map((b) => {
                const avail = Number(b.current_stock) + (editId ? origQtyByBook.get(b.id) || 0 : 0);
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
              <Zap className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">{t.quickSales.noBooksTitle}</p>
            <p className="text-xs text-slate-500 mt-1">{t.quickSales.noBooksDesc}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3 min-w-[210px]">{t.quickSales.colBookAuthor}</th>
                  <th className="px-3 py-3 text-center">{t.quickSales.colStock}</th>
                  <th className="px-3 py-3 text-right">{t.quickSales.colMrp}</th>
                  <th className="px-3 py-3 text-center w-22">{t.quickSales.colQty}</th>
                  <th className="px-3 py-3 text-right w-24">{t.quickSales.colDiscPct}</th>
                  <th className="px-3 py-3 text-right">{t.quickSales.colDiscAmt}</th>
                  <th className="px-3 py-3 text-right w-28">{t.quickSales.colFinalPrice}</th>
                  <th className="px-3 py-3 text-right">{t.quickSales.colTotal}</th>
                  <th className="px-3 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computed.rows.map((row, idx) => (
                  <tr key={row.book_id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 text-xs">{row.book_title_snapshot}</p>
                      <p className="text-[11px] text-slate-500">{row.author_name_snapshot}</p>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Badge tone={row.available_stock <= 10 ? "amber" : "green"}>
                        {formatNumber(row.available_stock)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs text-slate-700 font-medium">
                      {formatCurrency(row.original_mrp)}
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={row.available_stock}
                        value={row.quantity}
                        onChange={(e) => updateQuantity(idx, Number(e.target.value))}
                        className="w-full min-w-[64px] h-10 sm:h-8.5 px-2 text-center text-base sm:text-xs font-medium border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min={0}
                        max={100}
                        value={row.discount_percentage}
                        onChange={(e) => updateDiscountPct(idx, Number(e.target.value))}
                        className="w-full min-w-[72px] h-10 sm:h-8.5 px-2 text-right text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatCurrency(row.discountAmount)}
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min={0}
                        value={row.final_unit_price}
                        onChange={(e) => updateFinalUnitPrice(idx, Number(e.target.value))}
                        className="w-full min-w-[82px] h-10 sm:h-8.5 px-2 text-right text-base sm:text-xs font-medium border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.lineTotal)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        aria-label="Remove book"
                        className="p-2 sm:p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer touch-manipulation"
                      >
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
        <div className="lg:col-span-2 p-4 rounded-xl bg-blue-50/70 border border-blue-200 h-fit">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB] mb-2">
            <Info className="h-4 w-4" />
            {t.quickSales.previewTitle}
          </div>
          <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-slate-500">{t.dashboard.printingCost}</p>
              <p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(computed.totalPrintCost)}</p>
            </div>
            <div>
              <p className="text-slate-500">{t.dashboard.authorRoyalty}</p>
              <p className="font-bold text-[#2563EB] mt-0.5 tabular-nums">{formatCurrency(computed.totalRoyalty)}</p>
            </div>
            <div>
              <p className="text-slate-500">{t.dashboard.bookSalesNetProfit}</p>
              <p className="font-bold text-emerald-700 mt-0.5 tabular-nums">
                {formatCurrency(computed.grandTotal - computed.totalPrintCost - computed.totalRoyalty)}
              </p>
            </div>
          </div>
        </div>

        <Card>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t.common.subtotal}</span>
              <span className="tabular-nums font-medium">{formatCurrency(computed.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t.quickSales.discountsCard}</span>
              <span className="tabular-nums text-red-600">- {formatCurrency(computed.totalDiscount)}</span>
            </div>
            <div className="pt-2.5 border-t border-slate-200 flex justify-between items-center">
              <span className="font-bold text-slate-900">{t.quickSales.colTotal}</span>
              <span className="text-lg font-bold text-[#2563EB] tabular-nums">{formatCurrency(computed.grandTotal)}</span>
            </div>
            <Button type="submit" className="w-full mt-2" size="lg" loading={saving}>
              <Plus className="h-4 w-4" />
              {editId ? t.quickSales.updateBtn : t.quickSales.saveBtn}
            </Button>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
