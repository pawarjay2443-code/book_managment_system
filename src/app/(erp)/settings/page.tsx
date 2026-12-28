"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, Upload, Building2, Landmark, FileText, QrCode, ImageIcon, Languages, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { uploadPublicAsset } from "@/lib/supabase/storage";
import { settingsSchema } from "@/lib/validators";
import type { PublicationSettings } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { usePublication } from "@/lib/settings/PublicationContext";
import type { AppLocale } from "@/lib/i18n/types";
import { buildUpiUri, generateQrDataUrl } from "@/lib/qr";
import { errorMessage } from "@/lib/format";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { LoadingState, PageHeader } from "@/components/ui/Feedback";

type SettingsFormValues = z.infer<typeof settingsSchema>;

export default function SettingsPage() {
  const router = useRouter();
  const { locale, t, setLanguage, savingLanguage } = useLanguage();
  const { updateBranding } = usePublication();
  const [selectedLocale, setSelectedLocale] = useState<AppLocale>(locale);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [previewQr, setPreviewQr] = useState<string | null>(null);
  const [nextSeq, setNextSeq] = useState(1);

  useEffect(() => {
    setSelectedLocale(locale);
  }, [locale]);

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      publication_name: "",
      tagline: "",
      address: "",
      mobile: "",
      email: "",
      website: "",
      gst_number: "",
      gst_enabled: false,
      default_gst_percent: 0,
      bank_name: "",
      account_holder_name: "",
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
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data, error } = await supabase
          .from("publication_settings")
          .select("*")
          .eq("owner_id", user.id)
          .maybeSingle();

        if (error) throw error;
        if (data) {
          const s = data as PublicationSettings;
          setLogoUrl(s.logo_url);
          setSignatureUrl(s.signature_url);
          setQrCodeUrl(s.qr_code_url);
          setNextSeq(s.next_invoice_seq || 1);
          form.reset({
            publication_name: s.publication_name || "",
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
        payeeName: watchedHolder || watchedPubName || "",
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

  const handleUpload = async (field: "logo" | "signature" | "qr", file: File | undefined) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const publicUrl = await uploadPublicAsset("publication-assets", file, field);
      if (field === "logo") setLogoUrl(publicUrl);
      if (field === "signature") setSignatureUrl(publicUrl);
      if (field === "qr") setQrCodeUrl(publicUrl);
      toast.success("Image uploaded. Click Save Changes to apply.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveLanguage = async () => {
    await setLanguage(selectedLocale, true);
  };

  const onSubmit = async (values: SettingsFormValues) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser();
      if (authErr || !user) {
        throw new Error("You must be signed in to update settings.");
      }
      const { error } = await supabase
        .from("publication_settings")
        .upsert(
          {
            owner_id: user.id,
            ...values,
            logo_url: logoUrl,
            signature_url: signatureUrl,
            qr_code_url: qrCodeUrl,
          },
          { onConflict: "owner_id" }
        );
      if (error) throw error;
      // Immediately update global branding across Sidebar, Header, Dashboard, Bills & PDFs
      updateBranding({
        publicationName: values.publication_name.trim(),
        logoUrl,
      });
      if (selectedLocale !== locale) {
        await setLanguage(selectedLocale, true);
      }
      router.refresh();
      toast.success(t.settings.savedSuccess);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label={t.settings.loading} />;

  const previewInvoiceNum = (form.watch("invoice_number_format") || "{PREFIX}-{YYYY}-{SEQ}")
    .replace("{PREFIX}", form.watch("invoice_prefix") || "LP")
    .replace("{YYYY}", String(new Date().getFullYear()))
    .replace("{SEQ}", String(nextSeq).padStart(4, "0"));

  const pubInitials = (() => {
    const words = (watchedPubName || "BM").trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
    return (words[0] || "BM").slice(0, 2).toUpperCase();
  })();

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <PageHeader
        title={t.settings.title}
        description={t.settings.description}
        action={
          <Button type="submit" loading={saving}>
            <Save className="h-4 w-4" />
            {t.common.saveChanges}
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {/* Dedicated Language Settings Section */}
          <Card>
            <CardHeader
              title={t.settings.languageSectionTitle}
              description={t.settings.languageSectionDesc}
              action={<Languages className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="flex-1 max-w-sm">
                <Select
                  label={t.settings.languagePreference}
                  value={selectedLocale}
                  onChange={(e) => setSelectedLocale(e.target.value as AppLocale)}
                >
                  <option value="en">English</option>
                  <option value="mr">मराठी (Marathi)</option>
                </Select>
              </div>
              <Button
                type="button"
                variant="secondary"
                loading={savingLanguage}
                onClick={handleSaveLanguage}
              >
                <Save className="h-4 w-4" />
                {t.common.saveChanges}
              </Button>
            </CardContent>
          </Card>

          {/* Publication Profile */}
          <Card>
            <CardHeader
              title={t.settings.publicationProfile}
              description={t.settings.publicationProfileDesc}
              action={<Building2 className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={t.settings.publicationName}
                required
                {...form.register("publication_name")}
                error={form.formState.errors.publication_name?.message}
              />
              <Input label={t.settings.tagline} {...form.register("tagline")} />
              <Input label={t.settings.mobile} {...form.register("mobile")} />
              <Input
                label={t.settings.email}
                type="email"
                {...form.register("email")}
                error={form.formState.errors.email?.message}
              />
              <Input label={t.settings.website} {...form.register("website")} />
              <Input label={t.settings.gstNumber} {...form.register("gst_number")} />
              <div className="sm:col-span-2">
                <Textarea label={t.settings.fullAddress} {...form.register("address")} />
              </div>
            </CardContent>
          </Card>

          {/* Bank & UPI Details */}
          <Card>
            <CardHeader
              title={t.settings.bankUpiTitle}
              description={t.settings.bankUpiDesc}
              action={<Landmark className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label={t.settings.bankName} {...form.register("bank_name")} />
              <Input label={t.settings.accountHolderName} {...form.register("account_holder_name")} />
              <Input label={t.settings.accountNumber} {...form.register("account_number")} />
              <Input label={t.settings.ifscCode} {...form.register("ifsc_code")} />
              <div className="sm:col-span-2">
                <Input
                  label={t.settings.upiId}
                  {...form.register("upi_id")}
                  hint={t.settings.upiHint}
                />
              </div>
            </CardContent>
          </Card>

          {/* Invoice & Billing Defaults */}
          <Card>
            <CardHeader
              title={t.settings.invoiceDefaultsTitle}
              description={t.settings.invoiceDefaultsDesc}
              action={<FileText className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input label={t.settings.invoicePrefix} required {...form.register("invoice_prefix")} />
                <Input
                  label={t.settings.numberFormat}
                  required
                  {...form.register("invoice_number_format")}
                  hint={previewInvoiceNum}
                />
                <Input
                  label={t.settings.lowStockThreshold}
                  type="number"
                  min={0}
                  {...form.register("low_stock_threshold")}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <Input
                  label={t.settings.defaultDiscount}
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  {...form.register("default_discount_percent")}
                />
                <Input
                  label={t.settings.defaultRoyalty}
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  {...form.register("default_royalty_percent")}
                />
                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2.5 h-11 sm:h-9.5 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer touch-manipulation">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-[#2563EB]"
                      {...form.register("gst_enabled")}
                    />
                    <span className="text-xs font-medium text-slate-800">{t.settings.enableGst}</span>
                  </label>
                </div>
              </div>

              {watchedGstEnabled && (
                <div className="max-w-xs">
                  <Input
                    label={t.settings.defaultGstPercent}
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    {...form.register("default_gst_percent")}
                  />
                </div>
              )}

              <Textarea label={t.settings.defaultTerms} {...form.register("default_payment_terms")} />
              <Input label={t.settings.invoiceFooter} {...form.register("invoice_footer")} />
            </CardContent>
          </Card>
        </div>

        {/* Brand Assets & QR Preview */}
        <div className="space-y-6">
          <Card>
            <CardHeader
              title={t.settings.assetsTitle}
              description={t.settings.assetsDesc}
              action={<ImageIcon className="h-4 w-4 text-[#2563EB]" />}
            />
            <CardContent className="space-y-5">
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">{t.settings.logoLabel}</p>
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-white border border-slate-200 p-1.5 flex items-center justify-center">
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logoUrl}
                        alt={t.settings.logoLabel}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-bold text-base">
                        {pubInitials}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 touch-manipulation">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingField === "logo" ? t.settings.uploading : t.settings.uploadLogo}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleUpload("logo", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline w-fit cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">{t.settings.signatureLabel}</p>
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <div className="h-16 w-40 shrink-0 overflow-hidden rounded-lg bg-white border border-slate-200 p-1.5 flex items-center justify-center">
                    {signatureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={signatureUrl}
                        alt={t.settings.signatureLabel}
                        className="max-h-full max-w-full object-contain object-bottom"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">—</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 touch-manipulation">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingField === "signature" ? t.settings.uploading : t.settings.uploadSign}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleUpload("signature", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {signatureUrl && (
                      <button
                        type="button"
                        onClick={() => setSignatureUrl(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline w-fit cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">{t.settings.staticQrLabel}</p>
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-white border border-slate-200 p-1.5 flex items-center justify-center">
                    {qrCodeUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrCodeUrl}
                        alt={t.settings.staticQrLabel}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <QrCode className="h-6 w-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 touch-manipulation">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingField === "qr" ? t.settings.uploading : t.settings.uploadQr}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleUpload("qr", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {qrCodeUrl && (
                      <button
                        type="button"
                        onClick={() => setQrCodeUrl(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline w-fit cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title={t.settings.qrPreviewTitle}
              description={t.settings.qrPreviewDesc}
            />
            <CardContent className="flex flex-col items-center text-center py-6">
              {previewQr ? (
                <>
                  <div className="h-44 w-44 rounded-xl border border-slate-200 p-2 bg-white overflow-hidden flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewQr}
                      alt={t.settings.qrPreviewTitle}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <p className="text-xs font-medium text-slate-900 mt-3 break-all">{watchedUpi}</p>
                </>
              ) : (
                <div className="py-6 text-slate-400">
                  <QrCode className="h-12 w-12 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">{t.settings.qrEmpty}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
