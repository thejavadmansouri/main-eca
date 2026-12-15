"use client";

// صفحه لیست محصولات — طبق بخش ۶.۳ سند
// شامل جستجوی debounce، جدول، export CSV، ویرایش، حذف و ایجاد محصول
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  Package,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  ArrowLeft,
  Loader2,
  Printer,
  BadgeDollarSign,
  Globe,
  FolderTree,
} from "lucide-react";

import {
  getProductsPaged,
  searchProducts,
  exportProductsCsv,
  deleteProduct,
  assetUrl,
  bulkSetOnline,
  getCategories,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { money, toFa } from "@/lib/format";
import { toDisplay, unitLabel } from "@/lib/currency";

import { PageHeader } from "@/components/page-header";
import { TableExportMenu } from "@/components/table-export-menu";
import { LoadingState, EmptyState, ErrorState } from "@/components/states";
import {
  ActiveFilters,
  ListMoreMenu,
  ListToolbar,
  type ActiveFilter,
} from "@/components/list-toolbar";
import { DataTablePagination } from "@/components/data-table-pagination";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LabelPrintDialog } from "@/components/labels/label-print-dialog";
import { ProductFormDialog } from "./_components/product-form-dialog";
import { CategoryManagerDialog } from "./_components/category-manager-dialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Product } from "@/lib/types";

type SortKey = "name" | "sku" | "salePrice" | "updatedAt";

function productSalePrice(p: Product): number | null {
  return p.prices?.[0]?.salePrice ?? p.salePrice ?? null;
}

export default function ProductsListPage() {
  const user = useAuthStore((s) => s.user);
  const canCreate = user?.role === "ADMIN" || user?.role === "MANAGER";
  const canDelete = user?.role === "ADMIN";

  const { toast } = useToast();
  const qc = useQueryClient();

  // --- جستجوی debounce ---
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
    }, 400);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [searchInput]);

  const hasQuery = debouncedQ.length > 0;

  // صفحه‌بندی مرور کل کاتالوگ (فقط وقتی جستجو نیست)
  const PAGE_SIZE = 50;
  const [page, setPage] = React.useState(1);
  /*
   * با تغییر/شروع جستجو به صفحه‌ی ۱ برگرد — همان الگوی «تطبیق state در رندر»
   * (نه setState داخل effect، که رندر آبشاری می‌سازد و lint هم می‌گیرد).
   */
  const [pageQueryKey, setPageQueryKey] = React.useState(debouncedQ);
  if (pageQueryKey !== debouncedQ) {
    setPageQueryKey(debouncedQ);
    setPage(1);
  }

  // GET /products?page=&limit= (بدون جستجو) — صفحه‌بندی‌شده با meta
  const productsQ = useQuery({
    queryKey: ["products", "page", page],
    queryFn: () => getProductsPaged(page, PAGE_SIZE),
    enabled: !hasQuery,
  });

  // طبق بخش ۶.۳ — GET /products/search?q=
  const searchQ = useQuery({
    queryKey: ["products", "search", debouncedQ],
    queryFn: () => searchProducts(debouncedQ),
    enabled: hasQuery,
  });

  // ایمن‌سازی کامل داده‌ها برای جلوگیری از ارور iterable
  const searchResults = Array.isArray(searchQ.data) ? searchQ.data : [];
  const productsResults = Array.isArray(productsQ.data?.data) ? productsQ.data!.data : [];
  const totalCount = hasQuery ? searchResults.length : (productsQ.data?.meta.total ?? 0);
  const lastPage = productsQ.data?.meta.lastPage ?? 1;

  const rawProducts: Product[] = hasQuery ? searchResults : productsResults;

  const isLoading = hasQuery ? searchQ.isLoading : productsQ.isLoading;
  const isError = hasQuery ? searchQ.isError : productsQ.isError;
  const error = hasQuery ? searchQ.error : productsQ.error;
  const refetch = hasQuery ? () => searchQ.refetch() : () => productsQ.refetch();

  // --- فیلتر/مرتب‌سازی سمت کلاینت ---
  const [sortKey, setSortKey] = React.useState<SortKey>("updatedAt");
  const [activeFilter, setActiveFilter] = React.useState<
    "all" | "active" | "inactive"
  >("all");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [categoryManagerOpen, setCategoryManagerOpen] = React.useState(false);

  // دسته‌بندی‌های محصولات
  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
  });
  const categories = categoriesQ.data ?? [];

  const products = React.useMemo(() => {
    let list = Array.isArray(rawProducts) ? [...rawProducts] : [];

    if (activeFilter === "active") list = list.filter((p) => p.isActive);
    if (activeFilter === "inactive") list = list.filter((p) => !p.isActive);
    if (categoryFilter !== "all") list = list.filter((p) => p.categoryId === categoryFilter);
    
    list.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return (a.name ?? "").localeCompare(b.name ?? "", "fa");
        case "sku":
          return (a.sku ?? "").localeCompare(b.sku ?? "", "en");
        case "salePrice":
          return (productSalePrice(a) ?? 0) - (productSalePrice(b) ?? 0);
        case "updatedAt":
        default: {
          const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          return tb - ta;
        }
      }
    });
    return list;
  }, [rawProducts, sortKey, activeFilter, categoryFilter]);

  // --- export CSV ---
  const exportM = useMutation({
    mutationFn: () => exportProductsCsv(),
    onSuccess: () => {
      toast({
        title: "خروجی CSV آماده شد",
        description: "فایل products.csv دانلود شد.",
      });
    },
    onError: (e) => {
      toast({
        title: "خطا در export",
        description: e instanceof ApiException ? e.message : "خطای غیرمنتظره",
        variant: "destructive",
      });
    },
  });

  // --- حذف محصول ---
  const [deleteTarget, setDeleteTarget] = React.useState<Product | null>(null);
  /**
   * روشن/خاموش کردنِ گروهیِ «نمایش در سایت» برای ردیف‌های انتخاب‌شده.
   *
   * انتخاب صریح است و روی صفحه دیده می‌شود، پس دیالوگ تأیید ندارد؛ برگرداندنش
   * هم یک کلیک است. عددی که سرور برمی‌گرداند «چند تا واقعاً عوض شدند» است، نه
   * تعداد انتخاب‌شده‌ها — کالایی که از قبل روی سایت بوده دوباره شمرده نمی‌شود.
   */
  const bulkOnline = useMutation({
    mutationFn: (showOnline: boolean) =>
      bulkSetOnline({
        select: { productIds: Array.from(selectedIds) },
        showOnline,
      }),
    onSuccess: (res, showOnline) => {
      toast({
        title: showOnline ? "روی سایت قرار گرفت" : "از سایت برداشته شد",
        description:
          res.affected > 0
            ? `${toFa(res.affected)} کالا تغییر کرد`
            : "هیچ کالایی تغییر نکرد — از قبل همین وضعیت را داشتند",
      });
      qc.invalidateQueries({ queryKey: ["products"] });
      clearSelection();
    },
    onError: (e) => {
      toast({
        title: "تغییر وضعیت سایت ناموفق بود",
        description: e instanceof ApiException ? e.message : "خطای غیرمنتظره",
        variant: "destructive",
      });
    },
  });

  const deleteM = useMutation({
    mutationFn: (id: string) => deleteProduct(id),
    onSuccess: () => {
      toast({
        title: "محصول حذف شد",
        description: deleteTarget?.name,
      });
      qc.invalidateQueries({ queryKey: ["products"] });
      setDeleteTarget(null);
    },
    onError: (e) => {
      toast({
        title: "خطا در حذف",
        description: e instanceof ApiException ? e.message : "خطای غیرمنتظره",
        variant: "destructive",
      });
    },
  });

  // --- انتخاب چندتایی برای چاپ لیبل ---
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [printIds, setPrintIds] = React.useState<string[]>([]);
  const [printOpen, setPrintOpen] = React.useState(false);

  const visibleIds = React.useMemo(() => new Set(products.map((p) => p.id)), [
    products,
  ]);
  const allVisibleSelected =
    visibleIds.size > 0 &&
    Array.from(visibleIds).every((id) => selectedIds.has(id));
  const someVisibleSelected =
    !allVisibleSelected &&
    Array.from(visibleIds).some((id) => selectedIds.has(id));

  const toggleAllVisible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of visibleIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const openBulkPrint = () => {
    const list = Array.from(selectedIds);
    if (list.length === 0) return;
    setPrintIds(list);
    setPrintOpen(true);
  };

  // --- دیالوگ فرم ایجاد/ویرایش ---
  const [formOpen, setFormOpen] = React.useState(false);
  const [formMode, setFormMode] = React.useState<"create" | "edit">("create");
  const [editTarget, setEditTarget] = React.useState<Product | undefined>(
    undefined
  );

  const openCreate = () => {
    setEditTarget(undefined);
    setFormMode("create");
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditTarget(p);
    setFormMode("edit");
    setFormOpen(true);
  };

  const activeFilterChips: ActiveFilter[] = [];
  if (searchInput) {
    activeFilterChips.push({
      key: "q",
      label: `جستجو: ${searchInput}`,
      onRemove: () => setSearchInput(""),
    });
  }
  if (activeFilter !== "all") {
    activeFilterChips.push({
      key: "status",
      label: activeFilter === "active" ? "وضعیت: فقط فعال" : "وضعیت: فقط غیرفعال",
      onRemove: () => setActiveFilter("all"),
    });
  }
  if (categoryFilter !== "all") {
    const catName =
      categories.find((c) => c.id === categoryFilter)?.name ?? categoryFilter;
    activeFilterChips.push({
      key: "category",
      label: `دسته‌بندی: ${catName}`,
      onRemove: () => setCategoryFilter("all"),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="محصولات و کالاها"
        description="کاتالوگ کالاهای استاندارد، مواد اولیه، یراق‌آلات و اقلام مصرفی"
        icon={Package}
      />

      {/* نوار ابزار: جستجو + فیلتر | اکشن‌ها */}
      <div className="flex flex-col gap-2">
        <ListToolbar
          actions={
            <>
              {canCreate ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/pricing">
                    <BadgeDollarSign className="h-4 w-4" />
                    قیمت‌گذاری گروهی
                  </Link>
                </Button>
              ) : null}
              {canCreate ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCategoryManagerOpen(true)}
                  className="gap-1.5 font-bold text-xs border-primary/30 hover:bg-primary/5 text-primary"
                >
                  <FolderTree className="h-4 w-4" />
                  دسته‌بندی‌های کالا
                </Button>
              ) : null}
              {canCreate ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  محصول جدید
                </Button>
              ) : null}

              <TableExportMenu
                filename="کاتالوگ_کالاهای_کاردو"
                title="فهرست کاتالوگ محصولات و کالاها"
                columns={[
                  { header: "نام کالا", key: "name" },
                  { header: "SKU", key: "sku" },
                  { header: "کد فنی", key: "partNumber" },
                  { header: "دسته‌بندی", key: "category" },
                  { header: "برند", key: "brand" },
                  { header: `قیمت فروش (${unitLabel()})`, key: "price" },
                  { header: "وضعیت", key: "status" },
                ]}
                data={products.map((p) => {
                  const sp = productSalePrice(p);
                  return {
                    name: p.name,
                    sku: p.sku,
                    partNumber: p.partNumber || "—",
                    category: p.category?.name || "—",
                    brand: p.brand?.name || "—",
                    price: sp != null ? toDisplay(sp) : "—",
                    status: p.isActive ? "فعال" : "غیرفعال",
                  };
                })}
              />
            </>
          }
        >
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجو بر اساس نام کالا، کد SKU، بارکد یا مشخصات..."
              className="ps-9 pe-9"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="پاک کردن جستجو"
              >
                ✕
              </button>
            ) : null}
          </div>
          <Select
            dir="rtl"
            value={activeFilter}
            onValueChange={(v) =>
              setActiveFilter(v as "all" | "active" | "inactive")
            }
          >
            <SelectTrigger className="w-[140px]" size="sm">
              <SelectValue placeholder="وضعیت" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="active">فقط فعال</SelectItem>
              <SelectItem value="inactive">فقط غیرفعال</SelectItem>
            </SelectContent>
          </Select>
          <Select
            dir="rtl"
            value={categoryFilter}
            onValueChange={(v) => setCategoryFilter(v)}
          >
            <SelectTrigger className="w-[150px]" size="sm">
              <SelectValue placeholder="دسته‌بندی" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه دسته‌ها</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            dir="rtl"
            value={sortKey}
            onValueChange={(v) => setSortKey(v as SortKey)}
          >
            <SelectTrigger className="w-[150px]" size="sm">
              <SelectValue placeholder="مرتب‌سازی" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="updatedAt">جدیدترین</SelectItem>
              <SelectItem value="name">نام</SelectItem>
              <SelectItem value="sku">SKU</SelectItem>
              <SelectItem value="salePrice">قیمت فروش</SelectItem>
            </SelectContent>
          </Select>
        </ListToolbar>
        <ActiveFilters
          filters={activeFilterChips}
          onClearAll={() => {
            setSearchInput("");
            setActiveFilter("all");
            setCategoryFilter("all");
          }}
        />
      </div>

      {/* نوار ابزار انتخاب */}
      {selectedIds.size > 0 ? (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
          <div className="flex items-center gap-3">
            <Badge className="gap-1 bg-primary text-primary-foreground hover:bg-primary">
              {selectedIds.size} مورد انتخاب‌شده
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={clearSelection}
            >
              لغو انتخاب
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/*
              بدون این دکمه، `showOnline` فقط در دیتابیس وجود داشت و سایت برای
              همیشه خالی می‌ماند. تک‌تک زدن برای چند صد کالا واقع‌بینانه نیست.
            */}
            <Button
              size="sm"
              variant="outline"
              disabled={bulkOnline.isPending}
              onClick={() => bulkOnline.mutate(true)}
            >
              <Globe className="h-4 w-4" />
              نمایش در سایت
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkOnline.isPending}
              onClick={() => bulkOnline.mutate(false)}
            >
              برداشتن از سایت
            </Button>
            <Button size="sm" onClick={openBulkPrint}>
              <Printer className="h-4 w-4" />
              چاپ لیبل‌ها
            </Button>
          </div>
        </div>
      ) : null}

      {/* جدول محصولات */}
      <div className="no-print rounded-lg border bg-card shadow-sm">
        {isLoading ? (
          <LoadingState label="در حال بارگذاری محصولات..." />
        ) : isError ? (
          <ErrorState
            message={
              error instanceof ApiException
                ? error.message
                : "بارگذاری محصولات ناموفق بود"
            }
            onRetry={() => refetch()}
          />
        ) : products.length === 0 ? (
          <EmptyState
            title={
              hasQuery ? "نتیجه‌ای یافت نشد" : "هنوز محصولی ثبت نشده است"
            }
            description={
              hasQuery
                ? `برای «${debouncedQ}» محصولی پیدا نشد. عبارت دیگری را امتحان کنید.`
                : "برای افزودن اولین محصول روی «محصول جدید» بزنید."
            }
            icon={hasQuery ? Search : Package}
            action={
              hasQuery ? (
                <Button variant="outline" size="sm" onClick={() => setSearchInput("")}>
                  پاک کردن جستجو
                </Button>
              ) : canCreate ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  محصول جدید
                </Button>
              ) : null
            }
          />
        ) : (
          <Table containerClassName="max-h-[calc(100vh-16rem)] overflow-y-auto scroll-thin rounded-t-lg">
              <TableHeader sticky>
                <TableRow>
                  <TableHead className="w-10 text-center">
                    <Checkbox
                      checked={
                        allVisibleSelected
                          ? true
                          : someVisibleSelected
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={(v) =>
                        toggleAllVisible(v === true)
                      }
                      aria-label="انتخاب همه"
                    />
                  </TableHead>
                  <TableHead>محصول و دسته‌بندی</TableHead>
                  <TableHead className="w-36">شناسه فنی و SKU</TableHead>
                  <TableHead className="w-40 text-end">قیمت فروش ({unitLabel()})</TableHead>
                  <TableHead className="w-28 text-center">وضعیت</TableHead>
                  <TableHead className="w-24 text-center">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => (
                  <TableRow
                    key={p.id}
                    data-state={selectedIds.has(p.id) ? "selected" : undefined}
                    className="hover:bg-muted/20"
                  >
                    <TableCell className="text-center">
                      <Checkbox
                        checked={selectedIds.has(p.id)}
                        onCheckedChange={(v) =>
                          toggleOne(p.id, v === true)
                        }
                        aria-label={`انتخاب ${p.name}`}
                      />
                    </TableCell>
                    <TableCell className="min-w-[220px]">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/admin/products/${encodeURIComponent(p.id)}`}
                          className="shrink-0 block"
                        >
                          {p.image ? (
                            <img
                              src={assetUrl(p.image)}
                              alt={p.name}
                              className="h-10 w-10 rounded-lg border object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg border bg-muted text-muted-foreground">
                              <Package className="h-5 w-5" />
                            </div>
                          )}
                        </Link>
                        <div>
                          <Link
                            href={`/admin/products/${encodeURIComponent(p.id)}`}
                            className="text-sm font-bold text-foreground hover:text-primary hover:underline line-clamp-1"
                          >
                            {p.name}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {p.category?.name && (
                              <Badge variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
                                {p.category.name}
                              </Badge>
                            )}
                            {p.brand?.name && (
                              <span className="text-[11px] text-muted-foreground">• {p.brand.name}</span>
                            )}
                            {p.thicknessMm != null && (
                              <span className="text-[11px] text-muted-foreground">• {toFa(p.thicknessMm)} میل</span>
                            )}
                            {p.material && (
                              <span className="text-[11px] text-muted-foreground">• {p.material}</span>
                            )}
                            {p.color && (
                              <span className="text-[11px] text-muted-foreground">• {p.color}</span>
                            )}
                            {p.dimensions && (
                              <span className="text-[11px] text-muted-foreground font-mono">• {p.dimensions}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div dir="ltr" className="font-mono text-xs font-bold text-foreground bg-muted/60 px-1.5 py-0.5 rounded w-fit">
                        {p.sku}
                      </div>
                      {p.partNumber && (
                        <div dir="ltr" className="font-mono text-[11px] text-muted-foreground mt-0.5">
                          {p.partNumber}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      <span
                        dir="ltr"
                        className="inline-block font-mono text-sm font-bold tabular-nums tracking-tight text-foreground"
                      >
                        {money(productSalePrice(p))}
                      </span>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-1">
                        {p.isActive ? (
                          <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 text-[10px]">
                            فعال
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="bg-muted text-muted-foreground text-[10px]"
                          >
                            غیرفعال
                          </Badge>
                        )}
                        {p.showOnline ? (
                          <Badge
                            variant="secondary"
                            className="gap-0.5 bg-sky-100 text-sky-700 text-[10px] dark:bg-sky-500/15 dark:text-sky-400"
                          >
                            <Globe className="size-2.5" />
                            سایت
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        {canCreate ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-foreground"
                            onClick={() => openEdit(p)}
                            aria-label="ویرایش"
                            title="ویرایش"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        ) : null}
                        {canDelete ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setDeleteTarget(p)}
                            aria-label="حذف"
                            title="حذف"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
        )}

        {/* فوتر جدول + صفحه‌بندی */}
        {!isLoading && !isError && products.length > 0 ? (
          <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row">
            <p>
              {hasQuery
                ? `${products.length} نتیجه برای «${debouncedQ}»`
                : `مجموع ${totalCount.toLocaleString("fa-IR")} محصول`}
            </p>
            {!hasQuery && lastPage > 1 ? (
              <DataTablePagination
                page={page}
                totalPages={lastPage}
                onChange={setPage}
                className="mx-0 mt-0 w-auto"
              />
            ) : (
              <p className="text-xs">
                برای دیدن جزئیات روی هر محصول کلیک کنید
                <ArrowLeft className="ms-1 inline h-3 w-3" />
              </p>
            )}
          </div>
        ) : null}
      </div>

      {/* دیالوگ فرم ایجاد/ویرایش */}
      <ProductFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={formMode}
        initial={formMode === "edit" ? editTarget : undefined}
      />

      {/* دیالوگ تایید حذف */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="حذف محصول"
        description={
          <>
            آیا از غیرفعال‌سازی محصول{" "}
            <span className="font-semibold text-foreground">
              {deleteTarget?.name}
            </span>{" "}
            اطمینان دارید. با تأیید این عملیات، محصول از فروش خارج می‌شود و سابقه‌ی خرید، فروش و موجودی آن حفظ خواهد شد.
          </>
        }
        confirmText="حذف"
        cancelText="انصراف"
        destructive
        loading={deleteM.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteM.mutate(deleteTarget.id);
        }}
      />

      {/* دیالوگ چاپ لیبل محصول */}
      <LabelPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        mode="product"
        ids={printIds}
      />

      {/* دیالوگ مدیریت دسته‌بندی‌های کالا */}
      <CategoryManagerDialog
        open={categoryManagerOpen}
        onOpenChange={setCategoryManagerOpen}
      />
    </div>
  );
}
