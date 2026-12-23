"use client";

import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, Upload, Building2, Landmark, FileText, QrCode, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { uploadPublicAsset } from "@/lib/supabase/storage";
import { settingsSchema } from "@/lib/validators";
import type { PublicationSettings } from "@/lib/types";
import { buildUpiUri, generateQrDataUrl } from "@/lib/qr";
import { errorMessage } from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";
import { z } from "zod";

type SettingsFormValues = z.infer<typeof settingsSchema>;

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [previewQr, setPreviewQr] = useState<string | null>(null);
  const [nextSeq, setNextSeq] = useState(1);

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      publication_name: "Lalit Publication",
      tagline: "",
      address: "",
      mobile: "",
      email: "",
      website: "",
      gst_number: "",
      gst_enabled: false,
      default_gst_percent: 0,
      bank_name: "",
      account_holder_name: "Lalit Publication",
      account_number: "",
      ifsc_code: "",
      upi_id: "",
      invoice_prefix: "LP",
      invoice_number_format: "{PREFIX}-{YYYY}-{SEQ}",
      default_discount_percent: 0,
      default_royalty_percent: 10,
      default_payment_terms: "",
      invoice_footer: "",
      low_stock_threshold: 10,
    },
  });

  const watchedUpi = form.watch("upi_id");
  const watchedHolder = form.watch("account_holder_name");
  const watchedPubName = form.watch("publication_name");
  const watchedGstEnabled = form.watch("gst_enabled");

  useEffect(() => {
    const load = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("publication_settings")
          .select("*")
          .eq("id", 1)
          .maybeSingle();

        if (error) throw error;
        if (data) {
          const s = data as PublicationSettings;
          setLogoUrl(s.logo_url);
          setSignatureUrl(s.signature_url);
          setQrCodeUrl(s.qr_code_url);
          setNextSeq(s.next_invoice_seq || 1);
          form.reset({
            publication_name: s.publication_name || "Lalit Publication",
            tagline: s.tagline || "",
            address: s.address || "",
            mobile: s.mobile || "",
            email: s.email || "",
            website: s.website || "",
            gst_number: s.gst_number || "",
            gst_enabled: Boolean(s.gst_enabled),
            default_gst_percent: Number(s.default_gst_percent || 0),
            bank_name: s.bank_name || "",
            account_holder_name: s.account_holder_name || "",
            account_number: s.account_number || "",
            ifsc_code: s.ifsc_code || "",
            upi_id: s.upi_id || "",
            invoice_prefix: s.invoice_prefix || "LP",
            invoice_number_format: s.invoice_number_format || "{PREFIX}-{YYYY}-{SEQ}",
            default_discount_percent: Number(s.default_discount_percent || 0),
            default_royalty_percent: Number(s.default_royalty_percent || 10),
            default_payment_terms: s.default_payment_terms || "",
            invoice_footer: s.invoice_footer || "",
            low_stock_threshold: Number(s.low_stock_threshold ?? 10),
          });
        }
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [form]);

  useEffect(() => {
    let active = true;
    const gen = async () => {
      if (!watchedUpi) {
        setPreviewQr(null);
        return;
      }
      const uri = buildUpiUri({
        upiId: watchedUpi,
        payeeName: watchedHolder || watchedPubName || "Lalit Publication",
        amount: 500,
        note: "Sample Invoice QR",
      });
      const url = await generateQrDataUrl(uri);
      if (active) setPreviewQr(url);
    };
    gen();
    return () => {
      active = false;
    };
  }, [watchedUpi, watchedHolder, watchedPubName]);

  const handleUpload = async (
    field: "logo" | "signature" | "qr",
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const publicUrl = await uploadPublicAsset("publication-assets", file, field);
      if (field === "logo") setLogoUrl(publicUrl);
      if (field === "signature") setSignatureUrl(publicUrl);
      if (field === "qr") setQrCodeUrl(publicUrl);
      toast.success("Image uploaded. Click Save Settings to apply.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploadingField(null);
    }
  };

  const onSubmit = async (values: SettingsFormValues) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("publication_settings")
        .upsert(
          {
            id: 1,
            ...values,
            logo_url: logoUrl,
            signature_url: signatureUrl,
            qr_code_url: qrCodeUrl,
          },
          { onConflict: "id" }
        );
      if (error) throw error;
      toast.success("Publication settings saved successfully");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading publication settings..." />;

  const previewInvoiceNum = (form.watch("invoice_number_format") || "{PREFIX}-{YYYY}-{SEQ}")
    .replace("{PREFIX}", form.watch("invoice_prefix") || "LP")
    .replace("{YYYY}", String(new Date().getFullYear()))
    .replace("{SEQ}", String(nextSeq).padStart(4, "0"));

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <PageHeader
        title="Settings"
        description="Configure publication profile, logo, bank details, dynamic UPI QR, GST, and invoice defaults."
        action={
          <Button type="submit" loading={saving}>
            <Save className="h-4 w-4" />
            Save Settings
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {/* Publication Profile */}
          <Card>
            <CardHeader
              title="Publication Profile"
              description="Printed prominently on the header of every invoice and report."
              action={<Building2 className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Publication Name"
                required
                {...form.register("publication_name")}
                error={form.formState.errors.publication_name?.message}
              />
              <Input label="Tagline" {...form.register("tagline")} placeholder="Books & Educational Publishing" />
              <Input label="Mobile Number" {...form.register("mobile")} placeholder="+91 98XXXXXXXX" />
              <Input label="Email Address" type="email" {...form.register("email")} error={form.formState.errors.email?.message} />
              <Input label="Website" {...form.register("website")} placeholder="https://lalitpublication.com" />
              <Input label="GST Number (Optional)" {...form.register("gst_number")} placeholder="27XXXXX1234X1Z5" />
              <div className="sm:col-span-2">
                <Textarea label="Full Address" {...form.register("address")} placeholder="Street, City, State, PIN" />
              </div>
            </CardContent>
          </Card>

          {/* Bank & UPI Details */}
          <Card>
            <CardHeader
              title="Bank & UPI Details"
              description="Shown in the invoice footer for customer bank transfers & dynamic UPI QR codes."
              action={<Landmark className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Bank Name" {...form.register("bank_name")} placeholder="State Bank of India" />
              <Input label="Account Holder Name" {...form.register("account_holder_name")} />
              <Input label="Account Number" {...form.register("account_number")} />
              <Input label="IFSC Code" {...form.register("ifsc_code")} placeholder="SBIN0000000" />
              <div className="sm:col-span-2">
                <Input
                  label="UPI ID (for Dynamic QR Code)"
                  {...form.register("upi_id")}
                  placeholder="lalitpublication@upi"
                  hint="When configured, every invoice automatically generates a scannable UPI QR pre-filled with the exact balance due."
                />
              </div>
            </CardContent>
          </Card>

          {/* Invoice & Billing Defaults */}
          <Card>
            <CardHeader
              title="Invoice, Tax & Business Defaults"
              description="Control automatic invoice numbering, optional GST, and default royalty/discount."
              action={<FileText className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Invoice Prefix"
                  required
                  {...form.register("invoice_prefix")}
                />
                <Input
                  label="Number Format"
                  required
                  {...form.register("invoice_number_format")}
                  hint={`Next: ${previewInvoiceNum}`}
                />
                <Input
                  label="Low Stock Alert Threshold"
                  type="number"
                  min={0}
                  {...form.register("low_stock_threshold")}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <Input
                  label="Default Discount (%)"
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  {...form.register("default_discount_percent")}
                />
                <Input
                  label="Default Author Royalty (%)"
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  {...form.register("default_royalty_percent")}
                />
                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2.5 h-9.5 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[#2563EB]"
                      {...form.register("gst_enabled")}
                    />
                    <span className="text-xs font-medium text-slate-800">Enable GST on Bills</span>
                  </label>
                </div>
              </div>

              {watchedGstEnabled && (
                <div className="max-w-xs">
                  <Input
                    label="Default GST Percentage (%)"
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    {...form.register("default_gst_percent")}
                  />
                </div>
              )}

              <Textarea
                label="Default Payment Terms & Conditions"
                {...form.register("default_payment_terms")}
              />
              <Input
                label="Invoice Footer Message"
                {...form.register("invoice_footer")}
                placeholder="Thank you for your business with Lalit Publication!"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right column: Brand Assets & QR Preview */}
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Logo & Authorized Signature"
              description="Stored securely in Supabase Storage."
              action={<ImageIcon className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="space-y-5">
              {/* Logo */}
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">Publication Logo</p>
                <div className="flex items-center gap-4 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUrl}
                      alt="Publication Logo"
                      className="h-16 w-16 rounded-lg object-contain bg-white border border-slate-200 p-1"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-bold text-lg">
                      LP
                    </div>
                  )}
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingField === "logo" ? "Uploading..." : "Upload Logo"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUpload("logo", e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              {/* Signature */}
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">Authorized Signature Image</p>
                <div className="flex items-center gap-4 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  {signatureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={signatureUrl}
                      alt="Signature"
                      className="h-14 w-28 rounded-lg object-contain bg-white border border-slate-200 p-1"
                    />
                  ) : (
                    <div className="h-14 w-28 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                      No signature
                    </div>
                  )}
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingField === "signature" ? "Uploading..." : "Upload Sign"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUpload("signature", e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              {/* Optional static QR */}
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">Fallback Static QR (Optional)</p>
                <div className="flex items-center gap-4 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  {qrCodeUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrCodeUrl}
                      alt="Static QR"
                      className="h-16 w-16 rounded-lg object-contain bg-white border border-slate-200 p-1"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-400">
                      <QrCode className="h-6 w-6" />
                    </div>
                  )}
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingField === "qr" ? "Uploading..." : "Upload QR"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUpload("qr", e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Dynamic UPI QR Preview"
              description="Live preview generated from your UPI ID."
            />
            <CardContent className="flex flex-col items-center text-center py-6">
              {previewQr ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewQr}
                    alt="Dynamic UPI QR Preview"
                    className="h-44 w-44 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                  <p className="text-xs font-medium text-slate-900 mt-3">{watchedUpi}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Invoice QR auto-fills exact balance due
                  </p>
                </>
              ) : (
                <div className="py-6 text-slate-400">
                  <QrCode className="h-12 w-12 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">Enter a UPI ID to preview dynamic QR code</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
