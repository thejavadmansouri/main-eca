"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BookOpen,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  assetUrl,
  createShopContent,
  deleteShopContent,
  listShopContentAdmin,
  removeShopContentCover,
  replaceShopContentCover,
  updateShopContent,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import type {
  ShopContentAdminItem,
  ShopContentKind,
  ShopContentStatus,
} from "@/lib/types";

function makeAutoSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

export default function AdminContentCmsPage() {
  const queryClient = useQueryClient();

  const [kindFilter, setKindFilter] = React.useState<"ALL" | ShopContentKind>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | ShopContentStatus>("ALL");
  const [q, setQ] = React.useState("");

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ShopContentAdminItem | null>(null);

  const contentQuery = useQuery({
    queryKey: ["site-admin", "shop-content", kindFilter, statusFilter, q],
    queryFn: () =>
      listShopContentAdmin({
        kind: kindFilter === "ALL" ? undefined : kindFilter,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        q: q.trim() || undefined,
      }),
  });

  const togglePublishMutation = useMutation({
    mutationFn: (item: ShopContentAdminItem) =>
      updateShopContent(item.id, {
        status: item.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED",
      }),
    onSuccess: (updated) => {
      toast.success(
        updated.status === "PUBLISHED"
          ? `«${updated.title}» منتشر شد`
          : `«${updated.title}» به پیش‌نویس منتقل شد`
      );
      queryClient.invalidateQueries({ queryKey: ["site-admin", "shop-content"] });
      queryClient.invalidateQueries({ queryKey: ["site-admin", "overview"] });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "تغییر وضعیت ناموفق بود"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteShopContent(id),
    onSuccess: () => {
      toast.success("مطلب حذف شد");
      queryClient.invalidateQueries({ queryKey: ["site-admin", "shop-content"] });
      queryClient.invalidateQueries({ queryKey: ["site-admin", "overview"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "حذف ناموفق بود"),
  });

  const stats = contentQuery.data?.stats;
  const items = contentQuery.data?.items ?? [];

  const openNew = (defaultKind: ShopContentKind = "ARTICLE") => {
    setEditing({
      id: "",
      kind: defaultKind,
      slug: "",
      title: "",
      excerpt: "",
      body: "",
      coverImage: null,
      status: "PUBLISHED",
      publishedAt: null,
      createdAt: "",
      updatedAt: "",
    });
    setEditorOpen(true);
  };

  const openEdit = (item: ShopContentAdminItem) => {
    setEditing(item);
    setEditorOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* هدر مدیریت محتوا و مقالات */}
      <div className="kardo-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="space-y-1">
          <h1 className="text-xl font-black text-[#0C333A] dark:text-white">
            مدیریت مقالات و صفحات محتوا
          </h1>
          <p className="text-xs text-muted-foreground">
            نگارش مقالات آموزشی مجله و ویرایش صفحات ثابت سایت (درباره ما، شرایط ارسال و ضمانت).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNew("PAGE")}
            className="pc-btn pc-btn-turquoise py-2 text-xs"
          >
            <FileText className="size-4" aria-hidden />
            + صفحه ثابت جدید
          </button>

          <button
            type="button"
            onClick={() => openNew("ARTICLE")}
            className="pc-btn pc-btn-copper py-2 text-xs"
          >
            <Plus className="size-4" aria-hidden />
            + نوشتن مقاله جدید
          </button>
        </div>
      </div>

      {/* نوار شاخص‌های وضعیت محتوا */}
      <div className="apple-kpi">
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">کل مطالب ثبت‌شده</span>
          <strong className="text-2xl font-black tabular-nums text-[#0C333A]">
            {toFa(stats?.total ?? 0)}
          </strong>
        </div>
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">مقالات مجله</span>
          <strong className="text-2xl font-black tabular-nums text-[#195A63]">
            {toFa(stats?.articlesCount ?? 0)}
          </strong>
        </div>
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">صفحات ثابت سایت</span>
          <strong className="text-2xl font-black tabular-nums text-[#B8643B]">
            {toFa(stats?.pagesCount ?? 0)}
          </strong>
        </div>
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">منتشرشده / پیش‌نویس</span>
          <strong className="text-2xl font-black tabular-nums text-[#1D7A5F]">
            {toFa(stats?.publishedCount ?? 0)}{" "}
            <span className="text-sm font-semibold text-muted-foreground">
              / {toFa(stats?.draftCount ?? 0)}
            </span>
          </strong>
        </div>
      </div>

      {/* نوار فیلتر و جستجو */}
      <div className="kardo-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="apple-segmented" role="tablist" aria-label="نوع محتوا">
            {[
              { id: "ALL", label: "همه مطالب" },
              { id: "ARTICLE", label: "مقالات مجله" },
              { id: "PAGE", label: "صفحات ثابت" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={kindFilter === tab.id}
                data-active={kindFilter === tab.id}
                onClick={() => setKindFilter(tab.id as typeof kindFilter)}
                className="apple-seg-item"
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
          >
            <SelectTrigger className="h-9 w-36 rounded-xl text-xs">
              <SelectValue>
                {statusFilter === "ALL"
                  ? "همه وضعیت‌ها"
                  : statusFilter === "PUBLISHED"
                    ? "منتشرشده"
                    : "پیش‌نویس"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
              <SelectItem value="PUBLISHED">منتشرشده</SelectItem>
              <SelectItem value="DRAFT">پیش‌نویس</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجوی عنوان یا نامک (slug)…"
            className="h-9 rounded-xl pr-9 pl-7 text-xs"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="پاک کردن جستجو"
              className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {/* لیست مطالب */}
      {contentQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="pc-velvet-skeleton h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="kardo-card space-y-3 py-16 text-center">
          <BookOpen className="mx-auto size-10 text-[#5CAEB2]" aria-hidden />
          <p className="text-base font-extrabold text-[#0C333A]">
            هنوز مقاله یا صفحه‌ای ثبت نشده است
          </p>
          <p className="mx-auto max-w-md text-xs leading-6 text-muted-foreground">
            برای افزودن مقاله آموزشی یا صفحه ثابت (مانند درباره ما و شرایط ارسال) از دکمه‌های زیر استفاده کنید.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => openNew("PAGE")}
              className="pc-btn pc-btn-turquoise text-xs"
            >
              <FileText className="size-4" aria-hidden />
              ایجاد صفحه ثابت جدید
            </button>
            <button
              type="button"
              onClick={() => openNew("ARTICLE")}
              className="pc-btn pc-btn-copper text-xs"
            >
              <Plus className="size-4" aria-hidden />
              نوشتن مقاله جدید
            </button>
          </div>
        </div>
      ) : (
        <div className="kardo-table-wrapper">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-right text-xs font-extrabold text-[#0C333A]">
                <th className="p-3.5">کاور و عنوان مطلب</th>
                <th className="p-3.5">نوع</th>
                <th className="p-3.5">نامک (Slug)</th>
                <th className="p-3.5">انتشار در سایت</th>
                <th className="p-3.5">آخرین ویرایش</th>
                <th className="p-3.5 text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => {
                const publicUrl =
                  item.kind === "PAGE"
                    ? `/shop/page/${encodeURIComponent(item.slug)}`
                    : `/shop/blog/${encodeURIComponent(item.slug)}`;

                return (
                  <tr key={item.id} className="transition-colors hover:bg-[#E3F2F3]/35">
                    <td className="p-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
                          {item.coverImage ? (
                            <img
                              src={assetUrl(item.coverImage)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : item.kind === "PAGE" ? (
                            <FileText className="size-5 text-[#B8643B]" aria-hidden />
                          ) : (
                            <BookOpen className="size-5 text-[#195A63]" aria-hidden />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-extrabold text-[#0C333A] dark:text-white">
                            {item.title}
                          </p>
                          {item.excerpt && (
                            <p className="max-w-md truncate text-xs text-muted-foreground">
                              {item.excerpt}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="p-3.5">
                      <span
                        className="apple-pill"
                        data-tone={item.kind === "PAGE" ? "copper" : "turquoise"}
                      >
                        {item.kind === "PAGE" ? "صفحه ثابت" : "مقاله مجله"}
                      </span>
                    </td>

                    <td className="p-3.5">
                      <span
                        dir="ltr"
                        className="rounded-lg bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground"
                      >
                        {item.slug}
                      </span>
                    </td>

                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={item.status === "PUBLISHED"}
                          onCheckedChange={() => togglePublishMutation.mutate(item)}
                          aria-label={`تغییر وضعیت انتشار ${item.title}`}
                        />
                        <span
                          className="apple-pill"
                          data-tone={item.status === "PUBLISHED" ? "green" : "red"}
                        >
                          {item.status === "PUBLISHED" ? "منتشرشده" : "پیش‌نویس"}
                        </span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap p-3.5 text-xs text-muted-foreground">
                      {faDate(item.updatedAt)}
                    </td>

                    <td className="p-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {item.status === "PUBLISHED" && (
                          <Link
                            href={publicUrl}
                            target="_blank"
                            title="مشاهده زنده در سایت"
                            className="flex size-8 items-center justify-center rounded-xl border bg-card text-[#195A63] transition-colors hover:border-[#5CAEB2]"
                          >
                            <ExternalLink className="size-4" aria-hidden />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          title="ویرایش متن و کاور"
                          className="flex size-8 items-center justify-center rounded-xl border bg-card text-[#0C333A] transition-colors hover:border-[#B8643B]"
                        >
                          <Edit3 className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`آیا از حذف «${item.title}» مطمئن هستید؟`)) {
                              deleteMutation.mutate(item.id);
                            }
                          }}
                          title="حذف مطلب"
                          className="flex size-8 items-center justify-center rounded-xl border bg-card text-destructive transition-colors hover:bg-destructive/10"
                        >
                          <Trash2 className="size-4" aria-hidden />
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

      {/* دیالوگ ویرایشگر مقاله و صفحه با تب پیش‌نمایش زنده */}
      <ContentEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initial={editing}
      />
    </div>
  );
}

function ContentEditorDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: ShopContentAdminItem | null;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(initial?.id);

  const [mode, setMode] = React.useState<"EDIT" | "PREVIEW">("EDIT");
  const [kind, setKind] = React.useState<ShopContentKind>("ARTICLE");
  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [excerpt, setExcerpt] = React.useState("");
  const [body, setBody] = React.useState("");
  const [status, setStatus] = React.useState<ShopContentStatus>("PUBLISHED");
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [existingCover, setExistingCover] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!initial) return;
    setMode("EDIT");
    setKind(initial.kind ?? "ARTICLE");
    setTitle(initial.title ?? "");
    setSlug(initial.slug ?? "");
    setSlugTouched(Boolean(initial.id));
    setExcerpt(initial.excerpt ?? "");
    setBody(initial.body ?? "");
    setStatus(initial.status ?? "PUBLISHED");
    setCoverFile(null);
    setExistingCover(initial.coverImage ?? null);
  }, [initial, open]);

  const insertSnippet = (snippet: string) => {
    setBody((prev) => (prev.trim() ? `${prev.trim()}\n\n${snippet}` : snippet));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || body.trim().length < 10) {
      toast.error("عنوان و متن کامل مقاله را وارد کنید");
      return;
    }

    setBusy(true);
    try {
      const finalSlug = slug.trim() || makeAutoSlug(title);
      if (isEdit && initial) {
        await updateShopContent(initial.id, {
          kind,
          title: title.trim(),
          slug: finalSlug,
          excerpt: excerpt.trim(),
          body: body.trim(),
          status,
        });
        if (coverFile) {
          await replaceShopContentCover(initial.id, coverFile);
        }
        toast.success("تغییرات مطلب ذخیره شد");
      } else {
        await createShopContent(
          {
            kind,
            title: title.trim(),
            slug: finalSlug,
            excerpt: excerpt.trim() || undefined,
            body: body.trim(),
            status,
          },
          coverFile
        );
        toast.success("مطلب جدید با موفقیت ساخته شد");
      }
      queryClient.invalidateQueries({ queryKey: ["site-admin", "shop-content"] });
      queryClient.invalidateQueries({ queryKey: ["site-admin", "overview"] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ذخیره مطلب ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExistingCover = async () => {
    if (!isEdit || !initial) return;
    setBusy(true);
    try {
      await removeShopContentCover(initial.id);
      setExistingCover(null);
      queryClient.invalidateQueries({ queryKey: ["site-admin", "shop-content"] });
      toast.success("تصویر کاور حذف شد");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "حذف کاور ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const previewUrlPrefix = kind === "PAGE" ? "/shop/page/" : "/shop/blog/";
  const effectiveSlug = slug.trim() || makeAutoSlug(title) || "new-post";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl sm:max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pe-6">
            <DialogTitle className="text-lg font-black text-[#0C333A]">
              {isEdit ? `ویرایش: ${initial?.title}` : "نگارش محتوا و مقاله جدید"}
            </DialogTitle>

            <div className="apple-segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "EDIT"}
                data-active={mode === "EDIT"}
                onClick={() => setMode("EDIT")}
                className="apple-seg-item"
              >
                <Edit3 className="size-3.5" aria-hidden />
                ویرایشگر
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "PREVIEW"}
                data-active={mode === "PREVIEW"}
                onClick={() => setMode("PREVIEW")}
                className="apple-seg-item"
              >
                <Eye className="size-3.5" aria-hidden />
                پیش‌نمایش زنده
              </button>
            </div>
          </div>
        </DialogHeader>

        {mode === "PREVIEW" ? (
          <div className="space-y-4 rounded-2xl border bg-background p-5">
            <div className="pc-hero-stage rounded-2xl p-6 text-white">
              <span className="rounded-full bg-[#071F24]/70 px-3 py-1 text-xs font-bold text-[#EBAA84]">
                {kind === "PAGE" ? "صفحه رسمی فروشگاه" : "مقاله مجله تخصصی"}
              </span>
              <h2 className="mt-2 text-2xl font-black text-white">
                {title || "عنوان مقاله شما"}
              </h2>
            </div>

            {excerpt && (
              <p className="rounded-xl border border-[#5CAEB2]/40 bg-[#E3F2F3]/60 p-3.5 text-sm font-semibold text-[#0C333A]">
                {excerpt}
              </p>
            )}

            <div className="space-y-4 text-sm leading-8">
              {(body || "متن مقاله اینجا نمایش داده می‌شود…")
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean)
                .map((para, idx) =>
                  /^##\s+/.test(para) ? (
                    <h3 key={idx} className="pt-2 text-base font-black text-[#0C333A]">
                      {para.replace(/^##\s+/, "")}
                    </h3>
                  ) : (
                    <p key={idx} className="whitespace-pre-line">
                      {para}
                    </p>
                  )
                )}
            </div>
          </div>
        ) : (
          <form id="content-editor-form" onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">نوع محتوا</Label>
                <Select
                  value={kind}
                  onValueChange={(v) => setKind(v as ShopContentKind)}
                >
                  <SelectTrigger className="w-full rounded-xl text-xs">
                    <SelectValue>
                      {kind === "PAGE"
                        ? "صفحه ثابت سایت (درباره ما، قوانین، ارسال…)"
                        : "مقاله مجله و بلاگ آموزشی"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARTICLE">مقاله مجله و بلاگ آموزشی</SelectItem>
                    <SelectItem value="PAGE">
                      صفحه ثابت سایت (درباره ما، قوانین، ارسال…)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">وضعیت انتشار</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as ShopContentStatus)}
                >
                  <SelectTrigger className="w-full rounded-xl text-xs">
                    <SelectValue>
                      {status === "PUBLISHED"
                        ? "منتشرشده (قابل مشاهده در سایت)"
                        : "پیش‌نویس (مخفی از دید مشتریان)"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUBLISHED">
                      منتشرشده (قابل مشاهده در سایت)
                    </SelectItem>
                    <SelectItem value="DRAFT">
                      پیش‌نویس (مخفی از دید مشتریان)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cms-title" className="text-xs font-bold">
                عنوان مقاله یا صفحه
              </Label>
              <Input
                id="cms-title"
                required
                value={title}
                onChange={(e) => {
                  const val = e.target.value;
                  setTitle(val);
                  if (!slugTouched) {
                    setSlug(makeAutoSlug(val));
                  }
                }}
                placeholder="مثلاً: راهنمای انتخاب روکش ممبران کره‌ای و چسب هنکل"
                className="rounded-xl font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="cms-slug" className="text-xs font-bold">
                  نامک آدرس اینترنتی (Slug)
                </Label>
                <span dir="ltr" className="font-mono text-[11px] text-[#195A63]">
                  {previewUrlPrefix}
                  {effectiveSlug}
                </span>
              </div>
              <Input
                id="cms-slug"
                dir="ltr"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="membrane-buying-guide"
                className="rounded-xl font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="cms-excerpt" className="text-xs font-bold">
                  خلاصه سئو و معرفی کوتاه (Meta Description)
                </Label>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {toFa(excerpt.length)} / ۳۶۰
                </span>
              </div>
              <Textarea
                id="cms-excerpt"
                rows={2}
                maxLength={360}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="یک پاراگراف کوتاه برای نمایش روی کارت مقاله و نتایج گوگل…"
                className="rounded-xl text-xs"
              />
            </div>

            {/* آپلود کاور */}
            <div className="space-y-1.5 rounded-2xl border bg-muted/30 p-3.5">
              <Label className="flex items-center gap-1.5 text-xs font-bold">
                <ImagePlus className="size-4 text-[#B8643B]" aria-hidden />
                تصویر کاور مقاله (اختیاری — در صورت خالی بودن، کاور فیروزه‌ای برند نمایش داده می‌شود)
              </Label>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {existingCover && !coverFile && (
                  <div className="flex items-center gap-2 rounded-xl border bg-card p-1.5">
                    <img
                      src={assetUrl(existingCover)}
                      alt=""
                      className="h-10 w-16 rounded-lg object-cover"
                    />
                    <button
                      type="button"
                      onClick={handleRemoveExistingCover}
                      className="px-2 text-xs font-bold text-destructive hover:underline"
                    >
                      حذف کاور فعلی
                    </button>
                  </div>
                )}
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                  className="max-w-xs rounded-xl bg-card text-xs"
                />
              </div>
            </div>

            {/* نوار ابزار درج سریع و ویرایشگر متن کامل */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="cms-body" className="text-xs font-bold">
                  متن کامل (پاراگراف‌ها را با یک خط خالی جدا کنید)
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertSnippet("## تیتر بخش جدید")}
                    className="rounded-lg border bg-card px-2 py-0.5 text-[11px] font-bold text-[#0C333A] hover:border-[#B8643B]"
                  >
                    + تیتر بخش
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertSnippet("۱. نکته اول: توضیح کامل فنی این بخش را اینجا بنویسید.")
                    }
                    className="rounded-lg border bg-card px-2 py-0.5 text-[11px] font-bold text-[#0C333A] hover:border-[#B8643B]"
                  >
                    + سرفصل شماره‌دار
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertSnippet("نکته اجرایی کارگاه: برای جلوگیری از نفوذ رطوبت، از نوارلبه PVC دو میل استفاده کنید.")
                    }
                    className="rounded-lg border bg-card px-2 py-0.5 text-[11px] font-bold text-[#B8643B] hover:border-[#0C333A]"
                  >
                    + نکته کارگاهی
                  </button>
                </div>
              </div>
              <Textarea
                id="cms-body"
                required
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="متن کامل مقاله یا صفحه را اینجا بنویسید…"
                className="rounded-2xl text-sm leading-7"
              />
            </div>
          </form>
        )}

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="pc-btn pc-btn-outline py-2 text-xs"
          >
            انصراف
          </button>
          {mode === "PREVIEW" ? (
            <button
              type="button"
              onClick={() => setMode("EDIT")}
              className="pc-btn pc-btn-primary py-2 text-xs"
            >
              بازگشت به ویرایش
            </button>
          ) : (
            <button
              type="submit"
              form="content-editor-form"
              disabled={busy}
              className="pc-btn pc-btn-copper py-2 text-xs"
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  در حال ذخیره…
                </>
              ) : isEdit ? (
                "ذخیره تغییرات مطلب"
              ) : (
                "ثبت و انتشار مطلب"
              )}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
