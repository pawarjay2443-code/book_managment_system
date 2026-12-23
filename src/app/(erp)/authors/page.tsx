"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, Eye, PenTool } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { authorSchema } from "@/lib/validators";
import type { Author, AuthorRoyalty, Book, Payment } from "@/lib/types";
import { errorMessage, formatCurrency, formatNumber } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

type AuthorForm = z.infer<typeof authorSchema>;

interface AuthorStats {
  booksCount: number;
  soldQty: number;
  royaltyEarned: number;
  royaltyPaid: number;
  royaltyPending: number;
}

export default function AuthorsPage() {
  const [authors, setAuthors] = useState<Author[]>([]);
  const [books, setBooks] = useState<Pick<Book, "id" | "author_id" | "total_sold">[]>([]);
  const [royalties, setRoyalties] = useState<Pick<AuthorRoyalty, "author_id" | "royalty_amount" | "quantity">[]>([]);
  const [payments, setPayments] = useState<Pick<Payment, "author_id" | "amount">[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Author | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Author | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<AuthorForm>({
    resolver: zodResolver(authorSchema),
    defaultValues: {
      name: "",
      mobile: "",
      email: "",
      address: "",
      bank_details: "",
      default_royalty_percent: 10,
      notes: "",
    },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [aRes, bRes, rRes, pRes] = await Promise.all([
        supabase.from("authors").select("*").order("name"),
        supabase.from("books").select("id, author_id, total_sold"),
        supabase.from("author_royalties").select("author_id, royalty_amount, quantity"),
        supabase.from("payments").select("author_id, amount").eq("payment_type", "author_royalty"),
      ]);
      if (aRes.error) throw aRes.error;
      setAuthors((aRes.data as Author[]) || []);
      setBooks((bRes.data as Pick<Book, "id" | "author_id" | "total_sold">[]) || []);
      setRoyalties((rRes.data as Pick<AuthorRoyalty, "author_id" | "royalty_amount" | "quantity">[]) || []);
      setPayments((pRes.data as Pick<Payment, "author_id" | "amount">[]) || []);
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
    const map = new Map<string, AuthorStats>();
    authors.forEach((a) => {
      map.set(a.id, { booksCount: 0, soldQty: 0, royaltyEarned: 0, royaltyPaid: 0, royaltyPending: 0 });
    });
    books.forEach((b) => {
      const s = map.get(b.author_id);
      if (s) {
        s.booksCount += 1;
        s.soldQty += Number(b.total_sold || 0);
      }
    });
    royalties.forEach((r) => {
      const s = map.get(r.author_id);
      if (s) s.royaltyEarned += Number(r.royalty_amount || 0);
    });
    payments.forEach((p) => {
      if (!p.author_id) return;
      const s = map.get(p.author_id);
      if (s) s.royaltyPaid += Number(p.amount || 0);
    });
    map.forEach((s) => {
      s.royaltyPending = s.royaltyEarned - s.royaltyPaid;
    });
    return map;
  }, [authors, books, royalties, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.mobile.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q)
    );
  }, [authors, search]);

  const openAdd = () => {
    setEditing(null);
    form.reset({
      name: "",
      mobile: "",
      email: "",
      address: "",
      bank_details: "",
      default_royalty_percent: 10,
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (author: Author) => {
    setEditing(author);
    form.reset({
      name: author.name,
      mobile: author.mobile || "",
      email: author.email || "",
      address: author.address || "",
      bank_details: author.bank_details || "",
      default_royalty_percent: Number(author.default_royalty_percent ?? 10),
      notes: author.notes || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: AuthorForm) => {
    setSaving(true);
    try {
      const supabase = createClient();
      if (editing) {
        const { error } = await supabase.from("authors").update(values).eq("id", editing.id);
        if (error) throw error;
        toast.success("Author updated successfully");
      } else {
        const { error } = await supabase.from("authors").insert(values);
        if (error) throw error;
        toast.success("Author added successfully");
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
      const { error } = await supabase.from("authors").delete().eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success("Author deleted");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(
        errorMessage(err).includes("foreign key")
          ? "Cannot delete author with associated books or royalty records."
          : errorMessage(err)
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Author Management"
        description="Manage authors, default royalty rates, MRP-based royalty earnings, and payout balances."
        action={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Author
          </Button>
        }
      />

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search author by name, mobile, or email..."
            className="sm:w-80"
          />
          <p className="text-xs text-slate-500">
            {filtered.length} author{filtered.length === 1 ? "" : "s"}
          </p>
        </div>

        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={PenTool}
            title="No authors found"
            description="Add your first author before creating master book entries."
            action={
              <Button onClick={openAdd}>
                <Plus className="h-4 w-4" />
                Add Author
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-center">Books</th>
                  <th className="px-4 py-3 text-center">Default %</th>
                  <th className="px-4 py-3 text-right">Copies Sold</th>
                  <th className="px-4 py-3 text-right">Earned</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Pending</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((author) => {
                  const s = statsMap.get(author.id) || {
                    booksCount: 0,
                    soldQty: 0,
                    royaltyEarned: 0,
                    royaltyPaid: 0,
                    royaltyPending: 0,
                  };
                  return (
                    <tr key={author.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <Link
                          href={`/authors/${author.id}`}
                          className="font-semibold text-slate-900 hover:text-[#2563EB]"
                        >
                          {author.name}
                        </Link>
                        {author.address && (
                          <p className="text-xs text-slate-500 truncate max-w-[200px]">{author.address}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>{author.mobile || "—"}</p>
                        {author.email && <p className="text-slate-400">{author.email}</p>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge tone="blue">{s.booksCount}</Badge>
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-xs font-medium text-slate-700">
                        {Number(author.default_royalty_percent).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatNumber(s.soldQty)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-900">
                        {formatCurrency(s.royaltyEarned)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                        {formatCurrency(s.royaltyPaid)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#2563EB]">
                        {formatCurrency(s.royaltyPending)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/authors/${author.id}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50"
                            title="View Royalty Ledger"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(author)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Edit Author"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(author)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Author"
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Author" : "Add New Author"}
        description="Royalty is calculated on the original book MRP before discounts."
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Author Name"
              required
              {...form.register("name")}
              error={form.formState.errors.name?.message}
            />
            <Input
              label="Default Royalty Percentage (%)"
              type="number"
              step="0.01"
              min={0}
              max={100}
              {...form.register("default_royalty_percent")}
            />
            <Input label="Mobile Number" {...form.register("mobile")} />
            <Input
              label="Email Address"
              type="email"
              {...form.register("email")}
              error={form.formState.errors.email?.message}
            />
          </div>
          <Textarea label="Address" {...form.register("address")} />
          <Input label="Bank / UPI Details (for royalty payouts)" {...form.register("bank_details")} />
          <Textarea label="Notes" {...form.register("notes")} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Update Author" : "Add Author"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Author"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Authors linked to books cannot be deleted.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
