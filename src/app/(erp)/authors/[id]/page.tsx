"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Wallet, BookOpen, TrendingUp, Clock } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Author, AuthorRoyalty, Book, Payment, PaymentMethod } from "@/lib/types";
import {
  errorMessage,
  formatCurrency,
  formatCurrencyPlain,
  formatDate,
  formatNumber,
  paymentMethodLabel,
  toInputDate,
} from "@/lib/format";
import { usePublication } from "@/lib/settings/PublicationContext";
import { downloadTableReportPdf } from "@/lib/pdf/report-pdf";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

export default function AuthorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { publicationName, logoUrl } = usePublication();
  const [author, setAuthor] = useState<Author | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [royalties, setRoyalties] = useState<AuthorRoyalty[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(toInputDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>("bank_transfer");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [aRes, bRes, rRes, pRes] = await Promise.all([
        supabase.from("authors").select("*").eq("id", id).single(),
        supabase.from("books").select("*").eq("author_id", id).order("title"),
        supabase
          .from("author_royalties")
          .select("*, book:books(title), invoice:invoices(invoice_number)")
          .eq("author_id", id)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("payments")
          .select("*")
          .eq("author_id", id)
          .eq("payment_type", "author_royalty")
          .order("payment_date", { ascending: false }),
      ]);
      if (aRes.error) throw aRes.error;
      setAuthor(aRes.data as Author);
      setBooks((bRes.data as Book[]) || []);
      setRoyalties((rRes.data as AuthorRoyalty[]) || []);
      setPayments((pRes.data as Payment[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalSold = books.reduce((s, b) => s + Number(b.total_sold || 0), 0);
  const totalEarned = royalties.reduce((s, r) => s + Number(r.royalty_amount || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const pending = totalEarned - totalPaid;

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid payout amount");
      return;
    }
    setSavingPay(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("record_payment_atomic", {
        p_payment_type: "author_royalty",
        p_amount: amt,
        p_payment_date: payDate,
        p_payment_method: payMethod,
        p_author_id: id,
        p_reference_number: payRef,
        p_notes: payNotes || `Royalty payout to ${author?.name}`,
      });
      if (error) throw error;
      toast.success("Royalty payment recorded");
      setPayOpen(false);
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPay(false);
    }
  };

  const exportStatement = async () => {
    if (!author) return;
    try {
      await downloadTableReportPdf({
        title: `Author Royalty Statement — ${author.name}`,
        subtitle: `Default Royalty: ${author.default_royalty_percent}%`,
        publicationName,
        logoUrl,
        headers: ["Date", "Type", "Book", "Invoice", "Qty", "MRP", "Royalty %", "Amount"],
        rows: royalties.map((r) => [
          formatDate(r.transaction_date),
          r.entry_type.toUpperCase(),
          r.book?.title || "—",
          r.invoice?.invoice_number || "—",
          r.quantity,
          `Rs. ${formatCurrencyPlain(r.mrp)}`,
          `${Number(r.royalty_percent).toFixed(1)}%`,
          `Rs. ${formatCurrencyPlain(r.royalty_amount)}`,
        ]),
        summaryLines: [
          ["Total Sold", String(totalSold)],
          ["Total Earned", `Rs. ${formatCurrencyPlain(totalEarned)}`],
          ["Total Paid", `Rs. ${formatCurrencyPlain(totalPaid)}`],
          ["Pending Balance", `Rs. ${formatCurrencyPlain(pending)}`],
        ],
        filename: `royalty-${author.name.toLowerCase().replace(/\s+/g, "-")}`,
      });
      toast.success("PDF statement downloaded");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <LoadingState label="Loading author royalty ledger..." />;
  if (!author) {
    return (
      <div className="p-8 text-center">
        <p className="text-slate-600">Author not found.</p>
        <Link href="/authors" className="text-[#2563EB] text-sm mt-2 inline-block hover:underline">
          Back to Authors
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={author.name}
        description={`Mobile: ${author.mobile || "—"} • Default Royalty: ${author.default_royalty_percent}% (calculated on original MRP)`}
        action={
          <>
            <Link href="/authors">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            </Link>
            <Button variant="outline" onClick={exportStatement}>
              <Download className="h-4 w-4" />
              Export PDF
            </Button>
            <Button
              onClick={() => {
                setPayAmount(pending > 0 ? pending.toFixed(2) : "");
                setPayOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              Pay Royalty
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label="Books Sold" value={formatNumber(totalSold)} icon={BookOpen} subtext={`${books.length} title(s)`} />
        <StatCard label="Total Royalty Earned" value={formatCurrency(totalEarned)} icon={TrendingUp} />
        <StatCard label="Royalty Paid" value={formatCurrency(totalPaid)} icon={Wallet} />
        <StatCard label="Pending Royalty" value={formatCurrency(pending)} icon={Clock} highlight />
      </div>

      {/* Associated Books */}
      <Card>
        <CardHeader title="Associated Books" description="All books linked to this author from Book Management." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">Book Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">MRP</th>
                <th className="px-4 py-3 text-center">Royalty %</th>
                <th className="px-4 py-3 text-right">Royalty/Copy</th>
                <th className="px-4 py-3 text-right">Sold</th>
                <th className="px-4 py-3 text-right">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {books.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                    No books associated with this author yet.
                  </td>
                </tr>
              ) : (
                books.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{b.title}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{b.category}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(b.mrp)}</td>
                    <td className="px-4 py-3 text-center tabular-nums">{Number(b.royalty_percent).toFixed(1)}%</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#2563EB] font-medium">
                      {formatCurrency((Number(b.mrp) * Number(b.royalty_percent)) / 100)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(b.total_sold)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(b.current_stock)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Royalty Earnings Ledger */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="Royalty Calculation Ledger"
            description="Every sale creates an earned entry; edits, cancellations & returns create reversing entries so royalty is never double-counted."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Book / Note</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">MRP Sales</th>
                  <th className="px-4 py-3 text-right">Royalty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {royalties.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      No royalty entries yet.
                    </td>
                  </tr>
                ) : (
                  royalties.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(r.transaction_date)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={r.entry_type === "earned" ? "blue" : "red"}>
                          {r.entry_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <p className="font-medium text-slate-900">{r.book?.title || "—"}</p>
                        <p className="text-slate-500">{r.notes}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs">{r.quantity}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-xs">
                        {formatCurrency(r.gross_mrp_sales)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums font-semibold text-xs ${
                          Number(r.royalty_amount) < 0 ? "text-red-600" : "text-slate-900"
                        }`}
                      >
                        {formatCurrency(r.royalty_amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Payout History */}
        <Card>
          <CardHeader title="Royalty Payment History" />
          <div className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">No royalty payouts recorded yet.</p>
            ) : (
              payments.map((p) => (
                <div key={p.id} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{p.payment_number}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatDate(p.payment_date)} • {paymentMethodLabel(p.payment_method)}
                    </p>
                    {p.reference_number && (
                      <p className="text-[11px] text-slate-400">Ref: {p.reference_number}</p>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-emerald-700 tabular-nums">
                    {formatCurrency(p.amount)}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Pay Royalty — ${author.name}`} size="sm">
        <form onSubmit={handleRecordPayout} className="space-y-4">
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min={0.01}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            required
          />
          <Input
            label="Payment Date"
            type="date"
            value={payDate}
            onChange={(e) => setPayDate(e.target.value)}
            required
          />
          <Select
            label="Payment Method"
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
          >
            <option value="bank_transfer">Bank Transfer</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
          </Select>
          <Input
            label="Reference / Transaction ID"
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
          />
          <Textarea label="Notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingPay}>
              Record Payout
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
