"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  Printer,
  Share2,
  Pencil,
  Copy,
  XCircle,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Invoice, InvoiceItem, PaymentMethod, PublicationSettings } from "@/lib/types";
import {
  errorMessage,
  formatCurrency,
  formatDate,
  numberToIndianWords,
  paymentMethodLabel,
  toInputDate,
} from "@/lib/format";
import { buildUpiUri, generateQrDataUrl } from "@/lib/qr";
import { usePublication } from "@/lib/settings/PublicationContext";
import { downloadInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { Button } from "@/components/ui/Button";
import { Badge, docStatusBadge, paymentStatusBadge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { LoadingState } from "@/components/ui/Feedback";

export default function BillDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { publicationName, logoUrl } = usePublication();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [settings, setSettings] = useState<PublicationSettings | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(toInputDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const [invRes, itemsRes, sRes] = await Promise.all([
        supabase.from("invoices").select("*").eq("id", id).single(),
        supabase.from("invoice_items").select("*").eq("invoice_id", id).order("created_at"),
        user
          ? supabase.from("publication_settings").select("*").eq("owner_id", user.id).maybeSingle()
          : supabase.from("publication_settings").select("*").maybeSingle(),
      ]);
      if (invRes.error) throw invRes.error;
      const inv = invRes.data as Invoice;
      const s = (sRes.data as PublicationSettings) || {
        id: 1,
        publication_name: publicationName,
        tagline: "",
        logo_url: logoUrl,
        signature_url: null,
        qr_code_url: null,
        address: "",
        mobile: "",
        email: "",
        website: "",
        gst_number: "",
        gst_enabled: false,
        default_gst_percent: 0,
        bank_name: "",
        account_holder_name: publicationName,
        account_number: "",
        ifsc_code: "",
        upi_id: "",
        invoice_prefix: "LP",
        invoice_number_format: "{PREFIX}-{YYYY}-{SEQ}",
        next_invoice_seq: 1,
        next_purchase_seq: 1,
        next_payment_seq: 1,
        next_expense_seq: 1,
        next_return_seq: 1,
        default_discount_percent: 0,
        default_royalty_percent: 10,
        default_payment_terms: "",
        invoice_footer: `Thank you for your business with ${publicationName}!`,
        low_stock_threshold: 10,
        updated_at: "",
      };

      setInvoice(inv);
      setItems((itemsRes.data as InvoiceItem[]) || []);
      setSettings(s);

      if (s.upi_id) {
        const payAmt = Number(inv.balance_amount) > 0 ? Number(inv.balance_amount) : Number(inv.grand_total);
        const uri = buildUpiUri({
          upiId: s.upi_id,
          payeeName: s.account_holder_name || s.publication_name,
          amount: payAmt,
          note: `Inv ${inv.invoice_number}`,
        });
        const qr = await generateQrDataUrl(uri);
        setQrDataUrl(qr);
      } else {
        setQrDataUrl(s.qr_code_url || null);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDownloadPdf = async () => {
    if (!invoice || !settings) return;
    setDownloading(true);
    try {
      await downloadInvoicePdf(invoice, items, settings);
      toast.success("PDF invoice downloaded");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (!invoice || !settings) return;
    // Also trigger PDF download so user can attach it straight away in WhatsApp
    const msg = [
      `*${settings.publication_name}*`,
      `Invoice: *${invoice.invoice_number}*`,
      `Date: ${formatDate(invoice.invoice_date)}`,
      `Customer: ${invoice.customer_name}`,
      `Grand Total: *${formatCurrency(invoice.grand_total)}*`,
      `Paid: ${formatCurrency(invoice.paid_amount)}`,
      `Balance Due: *${formatCurrency(invoice.balance_amount)}*`,
      settings.upi_id ? `Pay via UPI: ${settings.upi_id}` : "",
      "Thank you for your business!",
    ]
      .filter(Boolean)
      .join("\n");

    const cleanPhone = (invoice.customer_mobile || "").replace(/\D/g, "");
    const phoneParam = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const url = `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    toast.info("WhatsApp opened. Use 'Download PDF' to attach the invoice PDF.");
  };

  const handleCancel = async () => {
    if (!invoice) return;
    setCancelling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_invoice_atomic", {
        p_invoice_id: invoice.id,
        p_reason: "Cancelled by admin",
      });
      if (error) throw error;
      toast.success("Invoice cancelled. Stock restored & royalties reversed.");
      setCancelOpen(false);
      loadData();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid payment amount");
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
        p_party_id: invoice.party_id,
        p_invoice_id: invoice.id,
        p_reference_number: payRef,
        p_notes: payNotes || `Receipt against ${invoice.invoice_number}`,
      });
      if (error) throw error;
      toast.success("Payment recorded & invoice balance updated");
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

  if (loading) return <LoadingState label="Loading invoice preview..." />;
  if (!invoice || !settings) {
    return (
      <div className="p-8 text-center">
        <p className="text-slate-600">Invoice not found.</p>
        <Link href="/bills" className="text-[#2563EB] text-sm mt-2 inline-block hover:underline">
          Back to All Bills
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar (hidden on print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3 sm:p-4">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <Link href="/bills" className="shrink-0">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 break-all">{invoice.invoice_number}</h1>
              {docStatusBadge(invoice.status)}
              {paymentStatusBadge(invoice.payment_status)}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {invoice.customer_name} • {formatDate(invoice.invoice_date)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {invoice.status !== "cancelled" && invoice.balance_amount > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPayAmount(String(invoice.balance_amount));
                setPayOpen(true);
              }}
            >
              <Wallet className="h-3.5 w-3.5" />
              Record Payment
            </Button>
          )}
          <Button size="sm" onClick={handleDownloadPdf} loading={downloading}>
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print A4
          </Button>
          <Button size="sm" variant="outline" onClick={handleWhatsAppShare}>
            <Share2 className="h-3.5 w-3.5" />
            WhatsApp
          </Button>
          {invoice.status !== "cancelled" && (
            <Link href={`/billing/new?edit=${invoice.id}`}>
              <Button size="sm" variant="outline">
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            </Link>
          )}
          <Link href={`/billing/new?duplicate=${invoice.id}`}>
            <Button size="sm" variant="outline">
              <Copy className="h-3.5 w-3.5" />
              Duplicate
            </Button>
          </Link>
          {invoice.status !== "cancelled" && (
            <Button size="sm" variant="danger" onClick={() => setCancelOpen(true)}>
              <XCircle className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Printable Premium A4 Invoice */}
      <div className="print-only-area max-w-[210mm] mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Top blue bar */}
        <div className="h-2 bg-[#2563EB]" />

        <div className="p-4 sm:p-10 space-y-5 sm:space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-6 pb-5 sm:pb-6 border-b border-slate-200">
            <div className="flex items-start gap-3 sm:gap-4 min-w-0">
              {settings.logo_url ? (
                <div className="h-20 max-w-[140px] rounded-xl border border-slate-200 p-1.5 bg-white shrink-0 overflow-hidden flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={settings.logo_url}
                    alt={settings.publication_name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="h-18 w-18 rounded-xl bg-[#2563EB] text-white flex items-center justify-center font-bold text-2xl shrink-0">
                  {(() => {
                    const words = (settings.publication_name || "BM").trim().split(/\s+/).filter(Boolean);
                    if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
                    return (words[0] || "BM").slice(0, 2).toUpperCase();
                  })()}
                </div>
              )}
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {settings.publication_name}
                </h2>
                {settings.tagline && (
                  <p className="text-xs font-medium text-[#2563EB] mt-0.5">{settings.tagline}</p>
                )}
                {settings.address && (
                  <p className="text-xs text-slate-600 mt-1.5 max-w-sm leading-relaxed">
                    {settings.address}
                  </p>
                )}
                <p className="text-xs text-slate-600 mt-1">
                  {[settings.mobile ? `Mob: ${settings.mobile}` : "", settings.email]
                    .filter(Boolean)
                    .join("  •  ")}
                </p>
                {settings.gst_number && (
                  <p className="text-xs font-semibold text-slate-800 mt-1">
                    GSTIN: {settings.gst_number}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3.5 text-center sm:min-w-[200px]">
              <p className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
                {invoice.gst_enabled ? "Tax Invoice" : "Sales Invoice"}
              </p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{invoice.invoice_number}</p>
              <div className="flex items-center justify-center gap-1.5 mt-1.5">
                <Badge tone="blue">{invoice.invoice_type}</Badge>
                {paymentStatusBadge(invoice.payment_status)}
              </div>
            </div>
          </div>

          {/* Bill To & Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#2563EB] mb-1.5">
                Bill To
              </p>
              <p className="text-sm font-bold text-slate-900">{invoice.customer_name}</p>
              {invoice.customer_address && (
                <p className="text-xs text-slate-600 mt-1">{invoice.customer_address}</p>
              )}
              {invoice.customer_mobile && (
                <p className="text-xs text-slate-600 mt-1">Mob: {invoice.customer_mobile}</p>
              )}
              {invoice.customer_gst && (
                <p className="text-xs font-medium text-slate-800 mt-1">GSTIN: {invoice.customer_gst}</p>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-xs">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#2563EB] mb-1.5">
                Invoice Details
              </p>
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Date</span>
                <span className="font-semibold text-slate-900">{formatDate(invoice.invoice_date)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Due Date</span>
                <span className="font-semibold text-slate-900">
                  {invoice.due_date ? formatDate(invoice.due_date) : "On Receipt"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-semibold text-slate-900">{paymentMethodLabel(invoice.payment_method)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold uppercase text-slate-900">{invoice.status}</span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[520px]">
              <thead>
                <tr className="bg-[#2563EB] text-white text-left">
                  <th className="px-3 py-2.5 text-center w-10">#</th>
                  <th className="px-3 py-2.5">Book Title / Author</th>
                  <th className="px-3 py-2.5 text-center">Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit Price</th>
                  <th className="px-3 py-2.5 text-right">Discount</th>
                  <th className="px-3 py-2.5 text-right">Final Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item, idx) => (
                  <tr key={item.id} className={idx % 2 === 1 ? "bg-slate-50/60" : "bg-white"}>
                    <td className="px-3 py-2.5 text-center text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{item.book_title}</p>
                      <p className="text-[11px] text-slate-500">{item.author_name}</p>
                    </td>
                    <td className="px-3 py-2.5 text-center font-medium tabular-nums">{item.quantity}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(item.unit_price)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {item.discount_percent > 0 ? (
                        <div>
                          <span>{Number(item.discount_percent).toFixed(1)}%</span>
                          <span className="block text-[10px] text-slate-500">
                            ({formatCurrency(item.discount_amount)})
                          </span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900">
                      {formatCurrency(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          </div>

          {/* Totals & Bank Details */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            <div className="sm:col-span-7 space-y-4">
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[#2563EB]">
                  Amount in Words
                </p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">
                  {numberToIndianWords(Number(invoice.grand_total || 0))}
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="text-xs space-y-1 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#2563EB] mb-1.5">
                    Bank & UPI Payment Details
                  </p>
                  <p>
                    <span className="text-slate-500">Bank:</span>{" "}
                    <strong className="text-slate-900">{settings.bank_name || "—"}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">A/C Name:</span>{" "}
                    <strong className="text-slate-900">
                      {settings.account_holder_name || settings.publication_name}
                    </strong>
                  </p>
                  <p>
                    <span className="text-slate-500">A/C No:</span>{" "}
                    <strong className="text-slate-900">{settings.account_number || "—"}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">IFSC:</span>{" "}
                    <strong className="text-slate-900">{settings.ifsc_code || "—"}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">UPI ID:</span>{" "}
                    <strong className="text-[#2563EB]">{settings.upi_id || "—"}</strong>
                  </p>
                </div>

                {qrDataUrl && (
                  <div className="text-center shrink-0">
                    <div className="h-24 w-24 rounded-lg border border-slate-200 p-1 bg-white overflow-hidden flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrDataUrl}
                        alt="UPI Payment QR"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <p className="text-[10px] font-medium text-slate-600 mt-1">Scan to Pay</p>
                  </div>
                )}
              </div>
            </div>

            <div className="sm:col-span-5 border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-medium tabular-nums">{formatCurrency(invoice.subtotal)}</span>
              </div>
              <div className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                <span className="text-slate-600">
                  Discount ({Number(invoice.discount_percent || 0).toFixed(1)}%)
                </span>
                <span className="font-medium text-red-600 tabular-nums">
                  - {formatCurrency(invoice.discount_amount)}
                </span>
              </div>
              {invoice.gst_enabled && (
                <>
                  <div className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                    <span className="text-slate-600">Taxable Value</span>
                    <span className="font-medium tabular-nums">{formatCurrency(invoice.taxable_amount)}</span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                    <span className="text-slate-600">GST ({Number(invoice.gst_percent || 0).toFixed(1)}%)</span>
                    <span className="font-medium tabular-nums">{formatCurrency(invoice.gst_amount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between px-4 py-3 bg-[#2563EB] text-white font-bold text-sm">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatCurrency(invoice.grand_total)}</span>
              </div>
              <div className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                <span className="text-slate-600">Paid Amount</span>
                <span className="font-semibold text-emerald-700 tabular-nums">
                  {formatCurrency(invoice.paid_amount)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5 bg-blue-50 text-[#2563EB] font-bold">
                <span>Remaining Balance</span>
                <span className="tabular-nums">{formatCurrency(invoice.balance_amount)}</span>
              </div>
            </div>
          </div>

          {/* Terms & Authorized Signature */}
          <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-6 items-end">
            <div className="max-w-md text-xs space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#2563EB]">
                Terms & Conditions
              </p>
              <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                {invoice.terms || settings.default_payment_terms}
              </p>
              {invoice.notes && (
                <p className="text-slate-500 pt-1">
                  <strong className="text-slate-700">Note:</strong> {invoice.notes}
                </p>
              )}
            </div>

            <div className="text-center min-w-[180px]">
              <div className="h-14 w-40 mx-auto mb-1 overflow-hidden flex items-end justify-center">
                {settings.signature_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={settings.signature_url}
                    alt="Authorized Signature"
                    className="max-h-full max-w-full object-contain object-bottom"
                  />
                )}
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="text-xs font-bold text-slate-900">Authorized Signatory</p>
                <p className="text-[11px] text-slate-500">For {settings.publication_name}</p>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400 pt-2">
            {settings.invoice_footer || `Thank you for your business with ${settings.publication_name}!`}
          </p>
        </div>
      </div>

      {/* Modals */}
      <ConfirmDialog
        open={cancelOpen}
        title="Cancel Invoice"
        message={`Are you sure you want to cancel ${invoice.invoice_number}? Stock will be restored and author royalties reversed atomically.`}
        confirmLabel="Cancel Invoice"
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setCancelOpen(false)}
      />

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Receive Payment — ${invoice.invoice_number}`} size="sm">
        <form onSubmit={handleReceivePayment} className="space-y-4">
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
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingPay}>Save Receipt</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
