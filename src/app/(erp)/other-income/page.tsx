"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, Coins, CalendarDays, CalendarCheck2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { otherIncomeSchema } from "@/lib/validators";
import type { OtherIncome, OtherIncomeSource } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  errorMessage,
  formatCurrency,
  formatDate,
  toInputDate,
} from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

type OtherIncomeForm = z.infer<typeof otherIncomeSchema>;

const SOURCE_VALUES: OtherIncomeSource[] = [
  "instagram",
  "facebook",
  "youtube",
  "sponsorship",
  "affiliate_marketing",
  "online_promotion",
  "other",
];

export default function OtherIncomePage() {
  const { t } = useLanguage();
  const [records, setRecords] = useState<OtherIncome[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | OtherIncomeSource>("all");
  const [dateFilter, setDateFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OtherIncome | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OtherIncome | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<OtherIncomeForm>({
    resolver: zodResolver(otherIncomeSchema),
    defaultValues: {
      title: "",
      source: "instagram",
      custom_source: "",
      amount: 0,
      income_date: toInputDate(),
      payment_method: "upi",
      transaction_id: "",
      description: "",
    },
  });

  const watchedSource = form.watch("source");

  const getSourceLabel = useCallback(
    (source: OtherIncomeSource, custom?: string | null) => {
      if (source === "other" && custom?.trim()) return custom.trim();
      return t.incomeSources[source];
    },
    [t]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("other_income")
        .select("*")
        .order("income_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      setRecords((data as OtherIncome[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    const today = toInputDate();
    const currentMonth = format(new Date(), "yyyy-MM");
    const total = records.reduce((s, r) => s + Number(r.amount || 0), 0);
    const thisMonth = records
      .filter((r) => (r.income_date || "").slice(0, 7) === currentMonth)
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    const todayAmt = records
      .filter((r) => r.income_date === today)
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    return { total, thisMonth, todayAmt };
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      const matchSource = sourceFilter === "all" || r.source === sourceFilter;
      const matchDate = !dateFilter || r.income_date === dateFilter;
      const sourceText = getSourceLabel(r.source, r.custom_source).toLowerCase();
      const matchQ =
        !q ||
        r.title.toLowerCase().includes(q) ||
        sourceText.includes(q) ||
        (r.custom_source || "").toLowerCase().includes(q) ||
        (r.transaction_id || "").toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q);
      return matchSource && matchDate && matchQ;
    });
  }, [records, search, sourceFilter, dateFilter, getSourceLabel]);

  const filteredTotal = useMemo(
    () => filtered.reduce((s, r) => s + Number(r.amount || 0), 0),
    [filtered]
  );

  const openAdd = () => {
    setEditing(null);
    form.reset({
      title: "",
      source: "instagram",
      custom_source: "",
      amount: 0,
      income_date: toInputDate(),
      payment_method: "upi",
      transaction_id: "",
      description: "",
    });
    setModalOpen(true);
  };

  const openEdit = (record: OtherIncome) => {
    setEditing(record);
    form.reset({
      title: record.title,
      source: record.source,
      custom_source: record.custom_source || "",
      amount: Number(record.amount),
      income_date: record.income_date,
      payment_method: record.payment_method,
      transaction_id: record.transaction_id || "",
      description: record.description || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: OtherIncomeForm) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        title: values.title.trim(),
        source: values.source,
        custom_source: values.custom_source.trim(),
        amount: values.amount,
        income_date: values.income_date,
        payment_method: values.payment_method,
        transaction_id: values.transaction_id.trim(),
        description: values.description.trim(),
      };

      if (editing) {
        const { error } = await supabase
          .from("other_income")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
        toast.success(t.otherIncome.updatedSuccess);
      } else {
        const { error } = await supabase.from("other_income").insert(payload);
        if (error) throw error;
        toast.success(t.otherIncome.addedSuccess);
      }
      setModalOpen(false);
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
      const { error } = await supabase
        .from("other_income")
        .delete()
        .eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success(t.otherIncome.deletedSuccess);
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
        title={t.otherIncome.title}
        description={t.otherIncome.description}
        action={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            {t.otherIncome.addButton}
          </Button>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
        <StatCard
          label={t.dashboard.totalOtherIncome}
          value={formatCurrency(summary.total)}
          icon={Coins}
          highlight
          subtext={`${records.length} ${t.common.entries}`}
        />
        <StatCard
          label={t.dashboard.thisMonthOtherIncome}
          value={formatCurrency(summary.thisMonth)}
          icon={CalendarDays}
          subtext={format(new Date(), "MMMM yyyy")}
        />
        <StatCard
          label={t.dashboard.todayOtherIncome}
          value={formatCurrency(summary.todayAmt)}
          icon={CalendarCheck2}
          subtext={formatDate(toInputDate())}
        />
      </div>

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t.otherIncome.searchPlaceholder}
              className="sm:w-72"
            />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as "all" | OtherIncomeSource)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#2563EB]"
              aria-label={t.otherIncome.source}
            >
              <option value="all">{t.otherIncome.allSources}</option>
              {SOURCE_VALUES.map((val) => (
                <option key={val} value={val}>
                  {t.incomeSources[val]}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#2563EB] w-full sm:w-auto"
              aria-label={t.common.date}
            />
            {dateFilter && (
              <Button variant="ghost" size="sm" onClick={() => setDateFilter("")}>
                {t.common.clearDate}
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500 whitespace-nowrap">
            {filtered.length} {t.common.entries} •{" "}
            <strong className="text-slate-900 tabular-nums">{formatCurrency(filteredTotal)}</strong>
          </p>
        </div>

        {loading ? (
          <LoadingState label={t.otherIncome.loading} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Coins}
            title={t.otherIncome.emptyTitle}
            description={t.otherIncome.emptyDesc}
            action={
              <Button onClick={openAdd}>
                <Plus className="h-4 w-4" />
                {t.otherIncome.addButton}
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">{t.otherIncome.colDate}</th>
                  <th className="px-4 py-3">{t.otherIncome.colTitle}</th>
                  <th className="px-4 py-3">{t.otherIncome.colSource}</th>
                  <th className="px-4 py-3">{t.otherIncome.colPayment}</th>
                  <th className="px-4 py-3 text-right">{t.otherIncome.colAmount}</th>
                  <th className="px-4 py-3 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(row.income_date)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-slate-900">{row.title}</p>
                      {(row.description || row.transaction_id) && (
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[280px]">
                          {row.transaction_id ? `ID: ${row.transaction_id}` : ""}
                          {row.transaction_id && row.description ? " • " : ""}
                          {row.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="blue">{getSourceLabel(row.source, row.custom_source)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {t.paymentMethods[row.payment_method]}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-xs font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          title={t.common.edit}
                          aria-label={t.common.edit}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title={t.common.delete}
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.otherIncome.editTitle : t.otherIncome.addTitle}
        description={t.otherIncome.modalDesc}
        size="md"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label={t.otherIncome.incomeTitle}
            required
            {...form.register("title")}
            placeholder={t.otherIncome.incomeTitlePlaceholder}
            error={form.formState.errors.title?.message}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label={t.otherIncome.source} required {...form.register("source")}>
              {SOURCE_VALUES.map((val) => (
                <option key={val} value={val}>
                  {t.incomeSources[val]}
                </option>
              ))}
            </Select>

            <Input
              label={
                watchedSource === "other"
                  ? t.otherIncome.customSource
                  : t.otherIncome.customSourceOptional
              }
              required={watchedSource === "other"}
              {...form.register("custom_source")}
              placeholder={t.otherIncome.customSourcePlaceholder}
              error={form.formState.errors.custom_source?.message}
            />

            <Input
              label={t.otherIncome.amountLabel}
              type="number"
              step="0.01"
              min={0.01}
              required
              {...form.register("amount")}
              error={form.formState.errors.amount?.message}
            />

            <Input
              label={t.common.date}
              type="date"
              required
              {...form.register("income_date")}
              error={form.formState.errors.income_date?.message}
            />

            <Select label={t.common.method} required {...form.register("payment_method")}>
              <option value="upi">{t.paymentMethods.upi}</option>
              <option value="bank_transfer">{t.paymentMethods.bank_transfer}</option>
              <option value="cash">{t.paymentMethods.cash}</option>
              <option value="other">{t.paymentMethods.other}</option>
            </Select>

            <Input
              label={t.otherIncome.transactionId}
              {...form.register("transaction_id")}
              placeholder={t.otherIncome.transactionIdPlaceholder}
            />
          </div>

          <Textarea
            label={t.otherIncome.descriptionNotes}
            {...form.register("description")}
            placeholder={t.otherIncome.descriptionPlaceholder}
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? t.otherIncome.updateIncome : t.otherIncome.saveIncome}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.otherIncome.deleteTitle}
        message={`"${deleteTarget?.title}" (${formatCurrency(deleteTarget?.amount)}) — ${t.otherIncome.deleteMessage}`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
