"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, FileSpreadsheet, Wallet, ReceiptText, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Invoice, Party, Payment, PaymentMethod } from "@/lib/types";
import { errorMessage, formatCurrency, formatCurrencyPlain, formatDate, paymentMethodLabel, toInputDate } from "@/lib/format";
import { usePublication } from "@/lib/settings/PublicationContext";
import { downloadTableReportPdf } from "@/lib/pdf/report-pdf";
import { exportToExcel } from "@/lib/export/excel";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { Badge, paymentStatusBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

export default function PartyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { publicationName, logoUrl } = usePublication();
  const [party, setParty] = useState<Party | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(toInputDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payInvoiceId, setPayInvoiceId] = useState("");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [pRes, iRes, payRes] = await Promise.all([
        supabase.from("parties").select("*").eq("id", id).single(),
        supabase.from("invoices").select("*").eq("party_id", id).order("invoice_date", { ascending: false }),
        supabase
          .from("payments")
          .select("*, invoice:invoices(invoice_number)")
          .eq("party_id", id)
          .eq("payment_type", "customer_receipt")
          .order("payment_date", { ascending: false }),
      ]);
      if (pRes.error) throw pRes.error;
      setParty(pRes.data as Party);
      setInvoices((iRes.data as Invoice[]) || []);
      setPayments((payRes.data as Payment[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const confirmedInvoices = invoices.filter((i) => i.status === "confirmed");
  const totalPurchases = confirmedInvoices.reduce((s, i) => s + Number(i.grand_total || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const outstanding = Number(party?.opening_balance || 0) + totalPurchases - totalPaid;

  const ledgerEntries = useMemo(() => {
    type Row = { date: string; type: string; ref: string; debit: number; credit: number; desc: string };
    const rows: Row[] = [];
    if (party && Number(party.opening_balance || 0) !== 0) {
      rows.push({
        date: party.created_at.slice(0, 10),
        type: "OPENING",
        ref: "—",
        debit: Math.max(0, Number(party.opening_balance)),
        credit: Math.max(0, -Number(party.opening_balance)),
        desc: "Opening balance",
      });
    }
    confirmedInvoices.forEach((inv) => {
      rows.push({
        date: inv.invoice_date,
        type: "INVOICE",
        ref: inv.invoice_number,
        debit: Number(inv.grand_total || 0),
        credit: 0,
        desc: `Sales bill (${inv.invoice_type})`,
      });
    });
    payments.forEach((pay) => {
      rows.push({
        date: pay.payment_date,
        type: "PAYMENT",
        ref: pay.payment_number,
        debit: 0,
        credit: Number(pay.amount || 0),
        desc: `${paymentMethodLabel(pay.payment_method)}${pay.invoice?.invoice_number ? ` • Against ${pay.invoice.invoice_number}` : ""}`,
      });
    });
    rows.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    return rows.map((r) => {
      running += r.debit - r.credit;
      return { ...r, balance: running };
    });
  }, [party, confirmedInvoices, payments]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setSavingPay(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("record_payment_atomic", {
        p_payment_type: "customer_receipt",
        p_amount: amt,
        p_payment_date: payDate,
        p_payment_method: payMethod,
        p_party_id: id,
        p_invoice_id: payInvoiceId || null,
        p_reference_number: payRef,
        p_notes: payNotes,
      });
      if (error) throw error;
      toast.success("Customer payment recorded");
      setPayOpen(false);
      setPayAmount("");
      setPayInvoiceId("");
      setPayRef("");
      setPayNotes("");
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPay(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!party) return;
    try {
      await downloadTableReportPdf({
        title: `Party Statement / Ledger — ${party.name}`,
        subtitle: `${party.address || ""} ${party.gst_number ? `| GST: ${party.gst_number}` : ""}`.trim(),
        publicationName,
        logoUrl,
        headers: ["Date", "Type", "Reference", "Description", "Debit (Rs.)", "Credit (Rs.)", "Balance (Rs.)"],
        rows: ledgerEntries.map((r) => [
          formatDate(r.date),
          r.type,
          r.ref,
          r.desc,
          r.debit ? formatCurrencyPlain(r.debit) : "—",
          r.credit ? formatCurrencyPlain(r.credit) : "—",
          formatCurrencyPlain(r.balance),
        ]),
        summaryLines: [
          ["Opening Balance", `Rs. ${formatCurrencyPlain(party.opening_balance)}`],
          ["Total Purchases", `Rs. ${formatCurrencyPlain(totalPurchases)}`],
          ["Total Paid", `Rs. ${formatCurrencyPlain(totalPaid)}`],
          ["Outstanding", `Rs. ${formatCurrencyPlain(outstanding)}`],
        ],
        filename: `party-ledger-${party.name.toLowerCase().replace(/\s+/g, "-")}`,
      });
      toast.success("PDF statement downloaded");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleDownloadExcel = () => {
    if (!party) return;
    exportToExcel(
      `party-ledger-${party.name.toLowerCase().replace(/\s+/g, "-")}`,
      "Ledger",
      ledgerEntries.map((r) => ({
        Date: r.date,
        Type: r.type,
        Reference: r.ref,
        Description: r.desc,
        Debit: r.debit,
        Credit: r.credit,
        Balance: r.balance,
      }))
    );
  };

  if (loading) return <LoadingState label="Loading party ledger..." />;
  if (!party) {
    return (
      <div className="p-8 text-center">
        <p className="text-slate-600">Party not found.</p>
        <Link href="/parties" className="text-[#2563EB] text-sm mt-2 inline-block hover:underline">
          Back to Parties
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={party.name}
        description={`${party.contact_number || "No phone"} ${party.gst_number ? `• GST: ${party.gst_number}` : ""} • ${party.party_type.toUpperCase()}`}
        action={
          <>
            <Link href="/parties">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            </Link>
            <Button variant="outline" onClick={handleDownloadExcel}>
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </Button>
            <Button variant="outline" onClick={handleDownloadPdf}>
              <Download className="h-4 w-4" />
              PDF Statement
            </Button>
            <Button
              onClick={() => {
                setPayAmount(outstanding > 0 ? outstanding.toFixed(2) : "");
                setPayOpen(true);
              }}
            >
              <Wallet className="h-4 w-4" />
              Receive Payment
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label="Opening Balance" value={formatCurrency(party.opening_balance)} icon={ReceiptText} />
        <StatCard label="Total Purchases" value={formatCurrency(totalPurchases)} icon={ReceiptText} subtext={`${confirmedInvoices.length} invoice(s)`} />
        <StatCard label="Total Paid" value={formatCurrency(totalPaid)} icon={CheckCircle2} />
        <StatCard label="Outstanding Balance" value={formatCurrency(outstanding)} icon={AlertCircle} highlight={outstanding > 0} />
      </div>

      {/* Party Ledger */}
      <Card>
        <CardHeader title="Running Party Ledger" description="Chronological statement of opening balance, invoices, and received payments." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Debit</th>
                <th className="px-4 py-3 text-right">Credit</th>
                <th className="px-4 py-3 text-right">Running Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledgerEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                    No ledger transactions yet.
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{formatDate(row.date)}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={row.type === "INVOICE" ? "blue" : row.type === "PAYMENT" ? "green" : "slate"}>
                        {row.type}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-900">{row.ref}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{row.desc}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs">
                      {row.debit ? formatCurrency(row.debit) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-emerald-700">
                      {row.credit ? formatCurrency(row.credit) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs font-semibold text-slate-900">
                      {formatCurrency(row.balance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Invoice History */}
      <Card>
        <CardHeader title="Invoice History" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                    No invoices for this party.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-2.5">
                      <Link href={`/bills/${inv.id}`} className="font-semibold text-[#2563EB] hover:underline text-xs">
                        {inv.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{formatDate(inv.invoice_date)}</td>
                    <td className="px-4 py-2.5">{paymentStatusBadge(inv.payment_status)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs">{formatCurrency(inv.grand_total)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-emerald-700">{formatCurrency(inv.paid_amount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs font-semibold">{formatCurrency(inv.balance_amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Receive Payment — ${party.name}`} size="sm">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <Select
            label="Link to Invoice (Optional)"
            value={payInvoiceId}
            onChange={(e) => {
              const invId = e.target.value;
              setPayInvoiceId(invId);
              const inv = confirmedInvoices.find((x) => x.id === invId);
              if (inv && inv.balance_amount > 0) setPayAmount(String(inv.balance_amount));
            }}
          >
            <option value="">General Account Receipt</option>
            {confirmedInvoices
              .filter((i) => Number(i.balance_amount) > 0)
              .map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} (Due: {formatCurrency(inv.balance_amount)})
                </option>
              ))}
          </Select>
          <Input label="Amount (₹)" type="number" step="0.01" min={0.01} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
          <Input label="Payment Date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
          <Select label="Payment Method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cheque">Cheque</option>
          </Select>
          <Input label="Reference / UTR / Cheque No." value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          <Textarea label="Notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingPay}>Record Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
