"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { expenseSchema } from "@/lib/validators";
import type { Expense, ExpenseCategory } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  errorMessage,
  expenseCategoryLabel,
  formatCurrency,
  formatDate,
  paymentMethodLabel,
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

type ExpenseForm = z.infer<typeof expenseSchema>;

export default function ExpensesPage() {
  const { t } = useLanguage();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ExpenseCategory>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      expense_date: toInputDate(),
      category: "transport",
      amount: 0,
      payment_method: "cash",
      vendor_name: "",
      reference_number: "",
      description: "",
    },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("expenses")
        .select("*")
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      setExpenses((data as Expense[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      const matchCat = categoryFilter === "all" || e.category === categoryFilter;
      const matchQ =
        !q ||
        e.expense_number.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.vendor_name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [expenses, search, categoryFilter]);

  const totalAmount = filtered.reduce((s, e) => s + Number(e.amount || 0), 0);

  const openAdd = () => {
    setEditing(null);
    form.reset({
      expense_date: toInputDate(),
      category: "transport",
      amount: 0,
      payment_method: "cash",
      vendor_name: "",
      reference_number: "",
      description: "",
    });
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    form.reset({
      expense_date: exp.expense_date,
      category: exp.category,
      amount: Number(exp.amount),
      payment_method: exp.payment_method,
      vendor_name: exp.vendor_name || "",
      reference_number: exp.reference_number || "",
      description: exp.description || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: ExpenseForm) => {
    setSaving(true);
    try {
      const supabase = createClient();
      if (editing) {
        const { error } = await supabase.from("expenses").update(values).eq("id", editing.id);
        if (error) throw error;
        toast.success("Expense updated");
      } else {
        const { data: expNo, error: seqErr } = await supabase.rpc("generate_doc_number", {
          p_doc_type: "expense",
        });
        if (seqErr) throw seqErr;
        const { error } = await supabase.from("expenses").insert({
          ...values,
          expense_number: expNo || `EXP-${Date.now()}`,
        });
        if (error) throw error;
        toast.success("Expense recorded");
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
      const { error } = await supabase.from("expenses").delete().eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success("Expense deleted");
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
        title={t.expenses.title}
        description={t.expenses.description}
        action={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            {t.expenses.addButton}
          </Button>
        }
      />

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard label={t.expenses.totalShown} value={formatCurrency(totalAmount)} icon={CreditCard} highlight />
        <StatCard label={`${t.expenseCategories.transport} & ${t.expenseCategories.courier}`} value={formatCurrency(expenses.filter((e) => e.category === "transport" || e.category === "courier").reduce((s, e) => s + Number(e.amount), 0))} icon={CreditCard} />
        <StatCard label={t.expenseCategories.packaging} value={formatCurrency(expenses.filter((e) => e.category === "packaging").reduce((s, e) => s + Number(e.amount), 0))} icon={CreditCard} />
        <StatCard label={t.expenseCategories.marketing} value={formatCurrency(expenses.filter((e) => e.category === "marketing").reduce((s, e) => s + Number(e.amount), 0))} icon={CreditCard} />
      </div>

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <SearchInput value={search} onChange={setSearch} placeholder={t.expenses.searchPlaceholder} className="sm:w-72" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "all" | ExpenseCategory)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{t.expenses.allCategories}</option>
              <option value="transport">{t.expenseCategories.transport}</option>
              <option value="packaging">{t.expenseCategories.packaging}</option>
              <option value="marketing">{t.expenseCategories.marketing}</option>
              <option value="courier">{t.expenseCategories.courier}</option>
              <option value="other">{t.expenseCategories.other}</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">{filtered.length} {t.common.entries}</p>
        </div>

        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState icon={CreditCard} title="No expenses recorded" description="Record operating costs here so Net Profit reports stay accurate." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Expense #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description / Vendor</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((exp) => (
                  <tr key={exp.id}>
                    <td className="px-4 py-3 font-semibold text-xs text-slate-900">{exp.expense_number}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDate(exp.expense_date)}</td>
                    <td className="px-4 py-3"><Badge tone="blue">{expenseCategoryLabel(exp.category)}</Badge></td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-900">{exp.description || "—"}</p>
                      {exp.vendor_name && <p className="text-[11px] text-slate-500">{exp.vendor_name}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{paymentMethodLabel(exp.payment_method)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-xs font-bold text-slate-900">{formatCurrency(exp.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => openEdit(exp)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => setDeleteTarget(exp)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer">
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Expense" : "Add Expense"} size="md">
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Date" type="date" required {...form.register("expense_date")} />
            <Select label="Category" {...form.register("category")}>
              <option value="transport">Transport</option>
              <option value="packaging">Packaging</option>
              <option value="marketing">Marketing</option>
              <option value="courier">Courier</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Amount (₹)" type="number" step="0.01" min={0.01} required {...form.register("amount")} error={form.formState.errors.amount?.message} />
            <Select label="Payment Method" {...form.register("payment_method")}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
            </Select>
            <Input label="Vendor / Payee" {...form.register("vendor_name")} />
            <Input label="Reference No." {...form.register("reference_number")} />
          </div>
          <Textarea label="Description" {...form.register("description")} placeholder="Details about this expense..." />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? "Update Expense" : "Save Expense"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense"
        message={`Delete expense ${deleteTarget?.expense_number} (${formatCurrency(deleteTarget?.amount)})?`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
