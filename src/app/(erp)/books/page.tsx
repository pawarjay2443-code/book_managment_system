"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Pencil, Trash2, Eye, BookOpen, Upload, AlertTriangle, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { uploadPublicAsset } from "@/lib/supabase/storage";
import { bookSchema } from "@/lib/validators";
import type { Author, Book } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage, formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, LoadingState, PageHeader, SearchInput } from "@/components/ui/Feedback";

type BookForm = z.infer<typeof bookSchema>;

const DEFAULT_CATEGORIES = [
  "Textbook",
  "Competitive Exam",
  "Fiction",
  "Non-Fiction",
  "Poetry",
  "Biography",
  "Academic",
  "Children",
  "Religious",
  "General",
];

export default function BooksPage() {
  const { t } = useLanguage();
  const [books, setBooks] = useState<Book[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [viewing, setViewing] = useState<Book | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<BookForm>({
    resolver: zodResolver(bookSchema),
    defaultValues: {
      title: "",
      author_id: "",
      isbn: "",
      category: "General",
      mrp: 0,
      printing_cost: 0,
      royalty_percent: 10,
      opening_stock: 0,
      low_stock_threshold: 10,
      description: "",
      publication_date: "",
    },
  });

  const watchedAuthorId = form.watch("author_id");
  const watchedMrp = Number(form.watch("mrp") || 0);
  const watchedCost = Number(form.watch("printing_cost") || 0);
  const watchedRoyalty = Number(form.watch("royalty_percent") || 0);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [bRes, aRes] = await Promise.all([
        supabase.from("books").select("*, author:authors(id, name, default_royalty_percent)").order("title"),
        supabase.from("authors").select("*").order("name"),
      ]);
      if (bRes.error) throw bRes.error;
      setBooks((bRes.data as Book[]) || []);
      setAuthors((aRes.data as Author[]) || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-fill royalty from author default when adding a new book
  useEffect(() => {
    if (!editing && watchedAuthorId) {
      const found = authors.find((a) => a.id === watchedAuthorId);
      if (found) {
        form.setValue("royalty_percent", Number(found.default_royalty_percent ?? 10));
      }
    }
  }, [watchedAuthorId, authors, editing, form]);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    books.forEach((b) => {
      if (b.category) set.add(b.category);
    });
    return Array.from(set).sort();
  }, [books]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      const matchCat = categoryFilter === "all" || b.category === categoryFilter;
      const matchQ =
        !q ||
        b.title.toLowerCase().includes(q) ||
        (b.isbn || "").toLowerCase().includes(q) ||
        (b.author?.name || "").toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [books, search, categoryFilter]);

  const openAdd = () => {
    setEditing(null);
    setCoverUrl(null);
    form.reset({
      title: "",
      author_id: authors[0]?.id || "",
      isbn: "",
      category: "General",
      mrp: 0,
      printing_cost: 0,
      royalty_percent: authors[0]?.default_royalty_percent ?? 10,
      opening_stock: 0,
      low_stock_threshold: 10,
      description: "",
      publication_date: "",
    });
    setModalOpen(true);
  };

  const openEdit = (book: Book) => {
    setEditing(book);
    setCoverUrl(book.cover_url);
    form.reset({
      title: book.title,
      author_id: book.author_id,
      isbn: book.isbn || "",
      category: book.category,
      mrp: Number(book.mrp),
      printing_cost: Number(book.printing_cost),
      royalty_percent: Number(book.royalty_percent),
      opening_stock: Number(book.opening_stock),
      low_stock_threshold: Number(book.low_stock_threshold ?? 10),
      description: book.description || "",
      publication_date: book.publication_date || "",
    });
    setModalOpen(true);
  };

  const handleCoverUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const url = await uploadPublicAsset("book-covers", file, "covers");
      setCoverUrl(url);
      toast.success("Cover image uploaded");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploadingCover(false);
    }
  };

  const onSubmit = async (values: BookForm) => {
    setSaving(true);
    try {
      const supabase = createClient();
      if (editing) {
        const { error } = await supabase
          .from("books")
          .update({
            title: values.title.trim(),
            author_id: values.author_id,
            isbn: values.isbn?.trim() || null,
            category: values.category.trim() || "General",
            cover_url: coverUrl,
            mrp: values.mrp,
            printing_cost: values.printing_cost,
            royalty_percent: values.royalty_percent,
            low_stock_threshold: values.low_stock_threshold,
            description: values.description || "",
            publication_date: values.publication_date || null,
          })
          .eq("id", editing.id);
        if (error) throw error;
        toast.success("Book updated. Existing invoices remain unchanged.");
      } else {
        const { error } = await supabase.rpc("create_book_with_opening_stock", {
          p_title: values.title.trim(),
          p_author_id: values.author_id,
          p_isbn: values.isbn?.trim() || null,
          p_category: values.category.trim() || "General",
          p_cover_url: coverUrl,
          p_mrp: values.mrp,
          p_printing_cost: values.printing_cost,
          p_royalty_percent: values.royalty_percent,
          p_opening_stock: values.opening_stock,
          p_low_stock_threshold: values.low_stock_threshold,
          p_description: values.description || "",
          p_publication_date: values.publication_date || null,
        });
        if (error) throw error;
        toast.success("Book added to master catalog");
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
      const { error } = await supabase.from("books").delete().eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success("Book deleted");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(
        errorMessage(err).includes("foreign key")
          ? "Cannot delete this book because it is referenced by invoices or purchase entries."
          : errorMessage(err)
      );
    } finally {
      setDeleting(false);
    }
  };

  const estRoyaltyPerCopy = (watchedMrp * watchedRoyalty) / 100;
  const estProfitPerCopy = watchedMrp - watchedCost - estRoyaltyPerCopy;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.books.title}
        description={t.books.description}
        action={
          <Button onClick={openAdd} disabled={authors.length === 0}>
            <Plus className="h-4 w-4" />
            {t.books.addButton}
          </Button>
        }
      />

      {authors.length === 0 && !loading && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3 text-sm text-slate-800">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4.5 w-4.5 text-[#2563EB] shrink-0" />
            <span>{t.books.needAuthorMsg}</span>
          </div>
          <Link href="/authors">
            <Button size="sm">{t.books.goToAuthors}</Button>
          </Link>
        </div>
      )}

      <Card>
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t.books.searchPlaceholder}
              className="sm:w-80"
            />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10.5 sm:h-9.5 px-3 text-base sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#2563EB]"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-slate-500 whitespace-nowrap">
            {filtered.length} book{filtered.length === 1 ? "" : "s"}
          </p>
        </div>

        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No books found"
            description="Create your master book catalog to start billing and tracking stock."
            action={
              authors.length > 0 && (
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" />
                  Add Book
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Book</th>
                  <th className="px-4 py-3">Author / Category</th>
                  <th className="px-4 py-3 text-right">MRP</th>
                  <th className="px-4 py-3 text-right">Print Cost</th>
                  <th className="px-4 py-3 text-center">Royalty</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Sold</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((book) => {
                  const isLow = book.current_stock <= book.low_stock_threshold;
                  return (
                    <tr key={book.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {book.cover_url ? (
                            <div className="w-9 h-12 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={book.cover_url}
                                alt={book.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : (
                            <div className="w-9 h-12 rounded bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                              <BookOpen className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate max-w-[240px]">
                              {book.title}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              ISBN: {book.isbn || "—"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-slate-800">{book.author?.name || "—"}</p>
                        <Badge tone="slate" className="mt-1">
                          {book.category}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                        {formatCurrency(book.mrp)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-600">
                        {formatCurrency(book.printing_cost)}
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-xs font-medium text-[#2563EB]">
                        {Number(book.royalty_percent).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge tone={book.current_stock === 0 ? "red" : isLow ? "amber" : "green"}>
                          {formatNumber(book.current_stock)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatNumber(book.total_sold)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-0.5 sm:gap-1">
                          <button
                            type="button"
                            onClick={() => setViewing(book)}
                            className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 cursor-pointer touch-manipulation"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(book)}
                            className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer touch-manipulation"
                            title="Edit Book"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(book)}
                            className="p-2 sm:p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer touch-manipulation"
                            title="Delete Book"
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

      {/* Add / Edit Book Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Master Book" : "Add New Book"}
        description="Billing automatically pulls pricing, stock, printing cost, and royalty from this master record."
        size="xl"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Cover upload */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">Book Cover Image</p>
              <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50 flex flex-col items-center justify-center gap-3 min-h-[220px]">
                <div className="w-28 h-40 overflow-hidden rounded-lg bg-white border border-slate-200 shadow-xs flex items-center justify-center shrink-0">
                  {coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coverUrl}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BookOpen className="h-8 w-8 text-slate-300" />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingCover ? "Uploading..." : coverUrl ? "Change Cover" : "Upload Cover"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleCoverUpload(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl(null)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Form fields */}
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Book Name"
                  required
                  {...form.register("title")}
                  error={form.formState.errors.title?.message}
                />
              </div>
              <Select
                label="Author"
                required
                {...form.register("author_id")}
                error={form.formState.errors.author_id?.message}
              >
                <option value="">Select Author</option>
                {authors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Input label="ISBN Number" {...form.register("isbn")} placeholder="978-..." />
              <Input
                label="Category"
                list="book-categories"
                required
                {...form.register("category")}
                error={form.formState.errors.category?.message}
              />
              <datalist id="book-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <Input label="Publication Date (Optional)" type="date" {...form.register("publication_date")} />
              <Input
                label="MRP / Selling Price (₹)"
                type="number"
                step="0.01"
                min={0}
                required
                {...form.register("mrp")}
                error={form.formState.errors.mrp?.message}
              />
              <Input
                label="Printing Cost Per Copy (₹)"
                type="number"
                step="0.01"
                min={0}
                required
                {...form.register("printing_cost")}
                error={form.formState.errors.printing_cost?.message}
              />
              <Input
                label="Author Royalty (%)"
                type="number"
                step="0.01"
                min={0}
                max={100}
                {...form.register("royalty_percent")}
              />
              <Input
                label="Low Stock Alert Threshold"
                type="number"
                min={0}
                {...form.register("low_stock_threshold")}
              />
              {!editing && (
                <div className="sm:col-span-2">
                  <Input
                    label="Opening Stock"
                    type="number"
                    min={0}
                    {...form.register("opening_stock")}
                    hint="To add new printed batches later, use Purchase Management so cost history is preserved."
                  />
                </div>
              )}
            </div>
          </div>

          {/* Live Unit Economics Preview */}
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <p className="text-slate-500">MRP</p>
              <p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(watchedMrp)}</p>
            </div>
            <div>
              <p className="text-slate-500">Printing Cost</p>
              <p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(watchedCost)}</p>
            </div>
            <div>
              <p className="text-slate-500">Royalty/Copy ({watchedRoyalty}%)</p>
              <p className="font-bold text-[#2563EB] mt-0.5 tabular-nums">{formatCurrency(estRoyaltyPerCopy)}</p>
            </div>
            <div>
              <p className="text-slate-500">Margin at MRP (before exp.)</p>
              <p className="font-bold text-slate-900 mt-0.5 tabular-nums">{formatCurrency(estProfitPerCopy)}</p>
            </div>
          </div>

          <Textarea label="Book Description (Optional)" {...form.register("description")} />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Save Changes" : "Create Book"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Book Details Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.title || "Book Details"}
        size="md"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex gap-4">
              {viewing.cover_url ? (
                <div className="w-24 h-36 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={viewing.cover_url}
                    alt={viewing.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-24 h-36 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                  <BookOpen className="h-8 w-8" />
                </div>
              )}
              <div className="space-y-1 text-sm">
                <p className="text-slate-600">
                  <strong className="text-slate-900">Author:</strong> {viewing.author?.name || "—"}
                </p>
                <p className="text-slate-600">
                  <strong className="text-slate-900">ISBN:</strong> {viewing.isbn || "—"}
                </p>
                <p className="text-slate-600">
                  <strong className="text-slate-900">Category:</strong> {viewing.category}
                </p>
                <p className="text-slate-600">
                  <strong className="text-slate-900">Published:</strong>{" "}
                  {viewing.publication_date ? formatDate(viewing.publication_date) : "—"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {[
                ["MRP", formatCurrency(viewing.mrp)],
                ["Printing Cost", formatCurrency(viewing.printing_cost)],
                ["Author Royalty", `${viewing.royalty_percent}% (${formatCurrency((viewing.mrp * viewing.royalty_percent) / 100)}/copy)`],
                ["Opening Stock", formatNumber(viewing.opening_stock)],
                ["Current Stock", formatNumber(viewing.current_stock)],
                ["Total Sold", formatNumber(viewing.total_sold)],
              ].map(([k, v]) => (
                <div key={k} className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <p className="text-slate-500">{k}</p>
                  <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">{v}</p>
                </div>
              ))}
            </div>

            {viewing.description && (
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100">
                {viewing.description}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Book"
        message={`Delete "${deleteTarget?.title}"? Books already used in invoices or purchase batches cannot be deleted to preserve financial integrity.`}
        confirmLabel="Delete Book"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
