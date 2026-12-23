"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, Eye, Users } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { partySchema } from "@/lib/validators";
import type { Invoice, Party, Payment } from "@/lib/types";
import { errorMessage, formatCurrency } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

type PartyForm = z.infer<typeof partySchema>;

export default function PartiesPage() {
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Pick<Invoice, "party_id" | "grand_total" | "status">[]>([]);
  const [payments, setPayments] = useState<Pick<Payment, "party_id" | "amount">[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Party | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<PartyForm>({
    resolver: zodResolver(partySchema),
    defaultValues: {
      name: "",
      party_type: "wholesale",
      contact_number: "",
      email: "",
      address: "",
      gst_number: "",
      opening_balance: 0,
      notes: "",
    },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [pRes, iRes, payRes] = await Promise.all([
        supabase.from("parties").select("*").order("name"),
        supabase.from("invoices").select("party_id, grand_total, status").eq("status", "confirmed"),
        supabase.from("payments").select("party_id, amount").eq("payment_type", "customer_receipt"),
      ]);
      if (pRes.error) throw pRes.error;
      setParties((pRes.data as Party[]) || []);
      setInvoices((iRes.data as Pick<Invoice, "party_id" | "grand_total" | "status">[]) || []);
      setPayments((payRes.data as Pick<Payment, "party_id" | "amount">[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const statsMap = useMemo(() => {
    const map = new Map<string, { purchases: number; paid: number; outstanding: number }>();
    parties.forEach((p) => {
      map.set(p.id, { purchases: 0, paid: 0, outstanding: Number(p.opening_balance || 0) });
    });
    invoices.forEach((inv) => {
      if (!inv.party_id) return;
      const s = map.get(inv.party_id);
      if (s) s.purchases += Number(inv.grand_total || 0);
    });
    payments.forEach((pay) => {
      if (!pay.party_id) return;
      const s = map.get(pay.party_id);
      if (s) s.paid += Number(pay.amount || 0);
    });
    parties.forEach((p) => {
      const s = map.get(p.id);
      if (s) s.outstanding = Number(p.opening_balance || 0) + s.purchases - s.paid;
    });
    return map;
  }, [parties, invoices, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.contact_number.toLowerCase().includes(q) ||
        p.gst_number.toLowerCase().includes(q)
    );
  }, [parties, search]);

  const openAdd = () => {
    setEditing(null);
    form.reset({
      name: "",
      party_type: "wholesale",
      contact_number: "",
      email: "",
      address: "",
      gst_number: "",
      opening_balance: 0,
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (party: Party) => {
    setEditing(party);
    form.reset({
      name: party.name,
      party_type: party.party_type,
      contact_number: party.contact_number || "",
      email: party.email || "",
      address: party.address || "",
      gst_number: party.gst_number || "",
      opening_balance: Number(party.opening_balance || 0),
      notes: party.notes || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: PartyForm) => {
    setSaving(true);
    try {
      const supabase = createClient();
      if (editing) {
        const { error } = await supabase.from("parties").update(values).eq("id", editing.id);
        if (error) throw error;
        toast.success("Party updated");
      } else {
        const { error } = await supabase.from("parties").insert(values);
        if (error) throw error;
        toast.success("Party added");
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
      const { error } = await supabase.from("parties").delete().eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success("Party deleted");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(
        errorMessage(err).includes("foreign key")
          ? "Cannot delete party with existing invoices."
          : errorMessage(err)
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Party Management"
        description="Track customers, bookstores, distributors, outstanding balances, and ledgers."
        action={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Party
          </Button>
        }
      />

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search party by name, mobile, or GST..."
            className="sm:w-80"
          />
          <p className="text-xs text-slate-500">
            {filtered.length} part{filtered.length === 1 ? "y" : "ies"}
          </p>
        </div>

        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No parties found"
            description="Add bookstores, schools, libraries, or retail customers to link invoices and ledgers."
            action={
              <Button onClick={openAdd}>
                <Plus className="h-4 w-4" />
                Add Party
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Party Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Contact / GST</th>
                  <th className="px-4 py-3 text-right">Total Purchases</th>
                  <th className="px-4 py-3 text-right">Total Paid</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((party) => {
                  const s = statsMap.get(party.id) || { purchases: 0, paid: 0, outstanding: 0 };
                  return (
                    <tr key={party.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <Link
                          href={`/parties/${party.id}`}
                          className="font-semibold text-slate-900 hover:text-[#2563EB]"
                        >
                          {party.name}
                        </Link>
                        {party.address && (
                          <p className="text-xs text-slate-500 truncate max-w-[220px]">{party.address}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={party.party_type === "wholesale" ? "blue" : "slate"}>
                          {party.party_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>{party.contact_number || "—"}</p>
                        {party.gst_number && <p className="text-slate-400">GST: {party.gst_number}</p>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-800">
                        {formatCurrency(s.purchases)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                        {formatCurrency(s.paid)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        <span className={s.outstanding > 0 ? "text-red-600" : "text-slate-700"}>
                          {formatCurrency(s.outstanding)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/parties/${party.id}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50"
                            title="View Ledger"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(party)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Edit Party"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(party)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Party"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Party" : "Add New Party"}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Party Name" required {...form.register("name")} error={form.formState.errors.name?.message} />
            <Select label="Party Type" {...form.register("party_type")}>
              <option value="wholesale">Wholesale / Distributor</option>
              <option value="retail">Retail Customer</option>
            </Select>
            <Input label="Contact Number" {...form.register("contact_number")} />
            <Input label="Email" type="email" {...form.register("email")} error={form.formState.errors.email?.message} />
            <Input label="GST Number (Optional)" {...form.register("gst_number")} />
            <Input label="Opening Balance (₹)" type="number" step="0.01" {...form.register("opening_balance")} />
          </div>
          <Textarea label="Address" {...form.register("address")} />
          <Textarea label="Notes" {...form.register("notes")} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Update Party" : "Add Party"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Party"
        message={`Delete "${deleteTarget?.name}"? Parties linked to invoices cannot be deleted.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
