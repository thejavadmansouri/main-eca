"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Printer,
  Search,
  RotateCcw,
  SlidersHorizontal,
  History,
  Building2,
  Package,
  Layers,
  AlertTriangle,
  Coins,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  PackageCheck,
} from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";

import { Checkbox } from "@/components/ui/checkbox";
import { LabelPrintDialog } from "@/components/labels/label-print-dialog";
import {
  apiFetch,
  getCurrentStock,
  getInventoryValuationSummary,
  getWarehouses,
  adjustStock,
} from "@/lib/api";
import type { InventoryRow, InventoryValuationSummary } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { formatNumber, money, toFa } from "@/lib/format";
import { parseStrictIntegerInput } from "./inventory-number-input";
import {
  LoadingState,
  EmptyState,
  ErrorState,
} from "@/components/states";
import { DataTablePagination } from "@/components/data-table-pagination";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import {
  KardoCodeChip,
  KardoKpiStrip,
  KardoPanel,
  KardoReservationDrawer,
  KardoStatusPill,
} from "@/components/kardo-ds";

const PAGE_SIZE = 25;
type StockFilter = "all" | "low" | "zero" | "negative";

const STOCK_FILTER_CHIPS: ReadonlyArray<{ key: StockFilter; label: string }> = [
  { key: "all", label: "همه" },
  { key: "low", label: "کم‌موجود" },
  { key: "zero", label: "صفر" },
  { key: "negative", label: "منفی" },
];

interface Props {
  onOpenKardex?: (productId: string) => void;
  onOpenReceipt?: () => void;
  canManage?: boolean;
}

export function WmsStockTable({ onOpenKardex, onOpenReceipt, canManage = true }: Props) {
  const isProposed = useKardoDesignMode() === "proposed";
  const canViewReservation = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER", "SALES"));
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [reserveTarget, setReserveTarget] = React.useState<{
    productId: string;
    productName: string;
    productSku?: string | null;
    triggerEl: HTMLElement | null;
  } | null>(null);

  const [page, setPage] = React.useState(1);
  const [warehouseId, setWarehouseId] = React.useState<string>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [activeSearch, setActiveSearch] = React.useState("");
  const [stockFilter, setStockFilter] = React.useState<StockFilter>("all");
  const hasActiveFilters =
    warehouseId !== "ALL" || Boolean(activeSearch) || stockFilter !== "all";

  const applyStockFilter = (next: StockFilter) => {
    setStockFilter(next);
    setPage(1);
  };

  // آمار کلی و خلاصه تجمیع انبار (هم‌دامنه با فیلتر انبار)
  const valuationQ = useQuery({
    queryKey: ["inventory", "valuation-summary", warehouseId],
    queryFn: () =>
      warehouseId === "ALL"
        ? getInventoryValuationSummary()
        : apiFetch<InventoryValuationSummary>(
            `/inventory/valuation-summary?warehouseId=${encodeURIComponent(warehouseId)}`,
          ),
    staleTime: 60_000,
  });

  // لیست انبارها
  const warehousesQ = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
    staleTime: 120_000,
  });

  // لیست موجودی
  const stockQ = useQuery({
    queryKey: [
      "inventory",
      "current-stock",
      page,
      PAGE_SIZE,
      warehouseId,
      activeSearch,
      stockFilter,
    ],
    queryFn: () =>
      getCurrentStock(
        page,
        PAGE_SIZE,
        warehouseId === "ALL" ? undefined : warehouseId,
        activeSearch || undefined,
        stockFilter === "all" ? undefined : stockFilter,
      ),
  });

  const meta = stockQ.data?.meta;
  const rows = stockQ.data?.data ?? [];
  const totalPages = meta?.totalPages ?? 1;

  // انتخاب ردیف‌ها برای چاپ لیبل
  const [selected, setSelected] = React.useState<
    Map<string, { productId: string; quantity: number }>
  >(new Map());

  const rowKey = (r: InventoryRow) => `${r.productId}-${r.locationId}`;

  const toggleRow = (r: InventoryRow) =>
    setSelected((prev) => {
      const n = new Map(prev);
      const k = rowKey(r);
      if (n.has(k)) n.delete(k);
      else n.set(k, { productId: r.productId, quantity: r.quantity });
      return n;
    });

  const visibleKeys = rows.map(rowKey);
  const allSelected =
    visibleKeys.length > 0 && visibleKeys.every((k) => selected.has(k));
  const someSelected =
    !allSelected && visibleKeys.some((k) => selected.has(k));

  const toggleAll = (checked: boolean) =>
    setSelected((prev) => {
      const n = new Map(prev);
      for (const r of rows) {
        if (checked) {
          n.set(rowKey(r), { productId: r.productId, quantity: r.quantity });
        } else {
          n.delete(rowKey(r));
        }
      }
      return n;
    });

  // دیالوگ چاپ لیبل
  const [printOpen, setPrintOpen] = React.useState(false);
  const [printItems, setPrintItems] = React.useState<
    { productId: string; quantity: number }[]
  >([]);
  const [printAll, setPrintAll] = React.useState(false);

  const openSelectedPrint = () => {
    setPrintAll(false);
    setPrintItems(Array.from(selected.values()));
    setPrintOpen(true);
  };

  const openRowPrint = (r: InventoryRow) => {
    setPrintAll(false);
    setPrintItems([{ productId: r.productId, quantity: Math.max(0, r.quantity) }]);
    setPrintOpen(true);
  };

  const openAllPrint = () => {
    setPrintItems([]);
    setPrintAll(true);
    setPrintOpen(true);
  };

  // دیالوگ تعدیل سریع موجودی
  const [adjustTarget, setAdjustTarget] = React.useState<InventoryRow | null>(
    null,
  );
  const [newTargetQty, setNewTargetQty] = React.useState<string>("");
  const [adjustNote, setAdjustNote] = React.useState<string>("");

  const openAdjustDialog = (r: InventoryRow) => {
    setAdjustTarget(r);
    setNewTargetQty(String(r.quantity));
    setAdjustNote("تعدیل و انبارگردانی دوره‌ای");
  };

  const closeAdjustDialog = () => {
    setAdjustTarget(null);
    setNewTargetQty("");
    setAdjustNote("");
  };

  const adjustMut = useMutation({
    mutationFn: (dto: {
      productId: string;
      locationId: string;
      targetQuantity: number;
      note?: string;
    }) => adjustStock(dto),
    onSuccess: () => {
      toast({
        title: "تعدیل موجودی ثبت شد",
        description: `موجودی کالا با موفقیت به ${toFa(newTargetQty)} اصلاح شد.`,
      });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      closeAdjustDialog();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت تعدیل",
        description: err?.message || "امکان ثبت تعدیل موجودی وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const parsedTarget = parseStrictIntegerInput(newTargetQty, {
      allowZero: true,
    });
    if (!parsedTarget.ok) {
      toast({
        title: "تعداد نامعتبر",
        description: parsedTarget.message,
        variant: "destructive",
      });
      return;
    }
    adjustMut.mutate({
      productId: adjustTarget.productId,
      locationId: adjustTarget.locationId,
      targetQuantity: parsedTarget.value,
      note: adjustNote,
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSearch(searchInput.trim());
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setActiveSearch("");
    setWarehouseId("ALL");
    setStockFilter("all");
    setPage(1);
  };

  const valuation = valuationQ.data;
  const displayedRows = rows;
  const kpiScopeHint =
    warehouseId === "ALL"
      ? "کل انبارهای مجاز"
      : warehousesQ.data?.find((w) => w.id === warehouseId)?.name ?? "انبار انتخاب‌شده";

  if (isProposed) {
    return (
      <div className="space-y-3.5">
        {valuationQ.isError ? (
          <ErrorState
            error={valuationQ.error}
            message="خطا در دریافت خلاصه موجودی انبار."
            onRetry={() => valuationQ.refetch()}
          />
        ) : (
          <KardoKpiStrip
            items={[
              {
                id: "qty",
                label: "مجموع موجودی فیزیکی",
                value: valuationQ.isLoading
                  ? "..."
                  : toFa(valuation?.totalQuantity ?? 0),
                unit: "واحد",
                hint: valuationQ.isLoading
                  ? "در حال بارگذاری..."
                  : `در ${toFa(valuation?.totalPositions ?? 0)} موقعیت (${kpiScopeHint})`,
                icon: Package,
                tone: "brand",
              },
              {
                id: "sku",
                label: "تنوع اقلام (SKU)",
                value: valuationQ.isLoading
                  ? "..."
                  : toFa(valuation?.uniqueProductCount ?? 0),
                unit: "قلم کالا",
                hint: valuationQ.isLoading ? "در حال بارگذاری..." : "دارای موجودی فعال",
                icon: Boxes,
                tone: "success",
              },
              {
                id: "low",
                label: "نقطه سفارش و کسری",
                value: valuationQ.isLoading
                  ? "..."
                  : toFa(valuation?.lowStockCount ?? 0),
                unit: "قلم",
                hint: valuationQ.isLoading
                  ? "در حال بارگذاری..."
                  : stockFilter === "low"
                    ? "فیلتر کسری فعال است"
                    : "کلیک برای فیلتر کم‌موجود",
                icon: AlertTriangle,
                tone: (valuation?.lowStockCount ?? 0) > 0 ? "warning" : "neutral",
                active: stockFilter === "low",
                onClick: () =>
                  applyStockFilter(stockFilter === "low" ? "all" : "low"),
              },
              {
                id: "wh",
                label: "انبارهای فعال",
                value: valuationQ.isLoading
                  ? "..."
                  : toFa(valuation?.warehouses?.length ?? 0),
                unit: "انبار",
                hint: valuationQ.isLoading
                  ? "در حال بارگذاری..."
                  : valuation?.warehouses
                      ?.slice(0, 3)
                      .map((w) => w.name)
                      .join(" · ") || "—",
                icon: Building2,
                tone: "info",
              },
            ]}
          />
        )}

        {warehousesQ.isError ? (
          <ErrorState
            error={warehousesQ.error}
            message="خطا در دریافت فهرست انبارها."
            onRetry={() => warehousesQ.refetch()}
          />
        ) : null}

        <KardoPanel noPadding>
          {/* نوار جستجو و فیلتر فشرده متصل به جدول */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--kardo-surface-subtle,var(--muted))] px-3.5 py-2.5"
          >
            <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[260px]">
              <div className="w-48">
                <Select
                  value={warehouseId}
                  onValueChange={(v) => {
                    setWarehouseId(v);
                    setSelected(new Map());
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-card">
                    <SelectValue placeholder="همه انبارها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">همه انبارها</SelectItem>
                    {warehousesQ.data?.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="relative min-w-[200px] flex-1 max-w-sm">
                <Search className="absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="جستجوی نام کالا، کد یا بارکد..."
                  className="h-8 ps-8 text-xs"
                />
              </div>

              <Button type="submit" size="sm" className="h-8 text-xs">
                جستجو
              </Button>

              <div className="inline-flex items-center rounded-[8px] border border-border bg-card p-0.5">
                {STOCK_FILTER_CHIPS.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => applyStockFilter(chip.key)}
                    className={`rounded-[6px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      stockFilter === chip.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {(activeSearch || warehouseId !== "ALL" || stockFilter !== "all") && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-8 gap-1 text-xs text-muted-foreground"
                >
                  <RotateCcw className="size-3.5" />
                  پاک‌کردن
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground tabular-nums hidden xl:inline">
                {toFa(meta?.total ?? 0)} ردیف
              </span>
              {selected.size > 0 && (
                <Button type="button" size="sm" onClick={openSelectedPrint} className="h-8 gap-1 text-xs">
                  <Printer className="size-3.5" />
                  چاپ لیبل ({toFa(selected.size)})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={openAllPrint}
                className="h-8 gap-1 text-xs"
              >
                <Printer className="size-3.5" />
                چاپ لیبل صفحه
              </Button>
            </div>
          </form>

          {stockQ.isLoading ? (
            <div className="p-4">
              <LoadingState label="در حال دریافت داده‌های موجودی انبار..." />
            </div>
          ) : stockQ.isError ? (
            <div className="p-4">
              <ErrorState
                error={stockQ.error}
                message="خطا در دریافت موجودی انبار."
                onRetry={() => stockQ.refetch()}
              />
            </div>
          ) : displayedRows.length === 0 ? (
            <div className="p-4">
              {page > 1 ? (
                <EmptyState
                  title="این صفحه دیگر ردیفی ندارد"
                  icon={Boxes}
                  action={
                    <Button type="button" variant="outline" onClick={() => setPage(1)}>
                      بازگشت به صفحه اول
                    </Button>
                  }
                />
              ) : hasActiveFilters || stockFilter !== "all" ? (
                <EmptyState
                  title="نتیجه‌ای با این فیلترها پیدا نشد"
                  description="برای دیدن موجودی همه انبارها، فیلترها را پاک کنید."
                  icon={Boxes}
                  action={
                    <Button type="button" variant="outline" onClick={handleResetFilters}>
                      پاک‌کردن فیلترها
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title="هنوز موجودی ثبت نشده است"
                  description={
                    canManage && onOpenReceipt
                      ? "برای ثبت مستقیم موجودی کالاها از «ورودی / ثبت موجودی» استفاده کنید."
                      : "برای ثبت ورود کالا با مسئول انبار هماهنگ کنید."
                  }
                  icon={Boxes}
                  action={
                    canManage && onOpenReceipt ? (
                      <Button type="button" onClick={onOpenReceipt}>
                        ورودی / ثبت موجودی
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={
                          allSelected
                            ? true
                            : someSelected
                            ? "indeterminate"
                            : false
                        }
                        onCheckedChange={(v) => toggleAll(Boolean(v))}
                        aria-label="انتخاب همه"
                      />
                    </TableHead>
                    <TableHead>کالا و مشخصات</TableHead>
                    <TableHead>انبار و قفسه</TableHead>
                    <TableHead className="text-center">موجودی و وضعیت</TableHead>
                    <TableHead className="text-end">فی فروش / ارزش به نرخ فروش</TableHead>
                    <TableHead className="w-[144px] text-center">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedRows.map((row) => {
                    const minStock = row.product?.minStock ?? 0;
                    const isNegative = row.quantity < 0;
                    const isLowStock =
                      isNegative || (minStock > 0 && row.quantity <= minStock);
                    const isNearMin =
                      minStock > 0 &&
                      !isLowStock &&
                      row.quantity <= minStock * 1.5;
                    const latestPrice = row.product?.prices?.[0]?.salePrice ?? null;
                    const rowValue =
                      latestPrice != null ? latestPrice * row.quantity : null;
                    const prodExtra = row.product as {
                      category?: { name: string } | null;
                      dimensions?: string | null;
                    } | null;

                    return (
                      <TableRow
                        key={rowKey(row)}
                        className={
                          isLowStock
                            ? "bg-destructive/[0.04] hover:bg-destructive/[0.08]"
                            : undefined
                        }
                      >
                        <TableCell>
                          <Checkbox
                            checked={selected.has(rowKey(row))}
                            onCheckedChange={() => toggleRow(row)}
                            aria-label="انتخاب ردیف"
                          />
                        </TableCell>

                        <TableCell className="max-w-[290px] whitespace-normal">
                          <div className="flex flex-col gap-0.5">
                            {onOpenKardex ? (
                              <button
                                type="button"
                                onClick={() => onOpenKardex(row.productId)}
                                title="مشاهده کاردکس کالا"
                                className="group inline-flex items-center gap-1 text-start text-[13px] font-semibold text-foreground hover:text-primary hover:underline cursor-pointer"
                              >
                                <span className="truncate max-w-[235px]">
                                  {row.product?.name ?? "محصول بدون نام"}
                                </span>
                                <History className="size-3.5 shrink-0 text-primary/70 opacity-75 group-hover:opacity-100" />
                              </button>
                            ) : (
                              <span className="truncate max-w-[250px] text-[13px] font-semibold text-foreground">
                                {row.product?.name ?? "محصول بدون نام"}
                              </span>
                            )}
                            <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                              {row.product?.sku && (
                                <KardoCodeChip value={row.product.sku} maxLen={14} />
                              )}
                              {row.product?.unit && (
                                <span className="rounded bg-muted px-1.5 py-0.2 text-[10.5px]">
                                  {row.product.unit}
                                </span>
                              )}
                              {prodExtra?.category?.name && (
                                <span className="truncate max-w-[110px] text-[10.5px]">
                                  {prodExtra.category.name}
                                </span>
                              )}
                              {prodExtra?.dimensions && (
                                <span className="text-[10.5px]" dir="ltr">
                                  {prodExtra.dimensions}
                                </span>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="max-w-[190px] whitespace-normal">
                          <div className="flex flex-col">
                            <span className="truncate text-[12.5px] font-medium text-foreground">
                              {row.location?.warehouse?.name ??
                                (row.location ? "انبار اصلی" : "بدون قفسه")}
                            </span>
                            <span className="truncate text-[11px] text-muted-foreground">
                              {row.location?.name ?? "فاقد رکورد قفسه"}
                              {row.location?.code ? ` (${row.location.code})` : ""}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-center">
                          <div className="inline-flex items-center justify-center gap-2">
                            <span
                              dir="ltr"
                              className={`text-[15px] font-bold tabular-nums ${
                                isNegative ? "text-destructive" : "text-foreground"
                              }`}
                            >
                              {toFa(row.quantity)}
                            </span>
                            {isNegative ? (
                              <KardoStatusPill
                                tone="danger"
                                icon={AlertTriangle}
                                label="موجودی منفی"
                              />
                            ) : isLowStock ? (
                              <KardoStatusPill
                                tone="danger"
                                icon={AlertTriangle}
                                label={`کسری (حد ${toFa(minStock)})`}
                              />
                            ) : isNearMin ? (
                              <KardoStatusPill
                                tone="warning"
                                label={`نزدیک حد (${toFa(minStock)})`}
                              />
                            ) : minStock > 0 ? (
                              <KardoStatusPill tone="success" label="مطلوب" />
                            ) : (
                              <KardoStatusPill tone="neutral" dot={false} label="بدون حد" />
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-end">
                          <div className="flex flex-col items-end tabular-nums">
                            <span className="font-mono text-[12.5px] font-semibold text-foreground">
                              {latestPrice != null ? money(latestPrice) : "قیمت نامشخص"}
                            </span>
                            {rowValue != null && (
                              <span className="font-mono text-[10.5px] text-primary">
                                جمع: {money(rowValue)}
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center justify-center gap-0.5">
                            {onOpenKardex && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-8 text-muted-foreground hover:text-primary"
                                title="کاردکس کالا"
                                aria-label="مشاهده کاردکس کالا"
                                onClick={() => onOpenKardex(row.productId)}
                              >
                                <History className="size-4" />
                              </Button>
                            )}
                            {canViewReservation && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-8 text-muted-foreground hover:text-amber-700 dark:hover:text-amber-400"
                                title="جزئیات رزرو کالا"
                                aria-label="جزئیات رزرو کالا"
                                onClick={(e) =>
                                  setReserveTarget({
                                    productId: row.productId,
                                    productName: row.product?.name ?? "کالا",
                                    productSku: row.product?.sku ?? null,
                                    triggerEl: e.currentTarget,
                                  })
                                }
                              >
                                <PackageCheck className="size-4" />
                              </Button>
                            )}
                            {canManage && row.locationId && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-8 text-muted-foreground hover:text-foreground"
                                title="تعدیل موجودی"
                                aria-label="تعدیل موجودی"
                                onClick={() => openAdjustDialog(row)}
                              >
                                <SlidersHorizontal className="size-4" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8 text-muted-foreground hover:text-foreground"
                              title="چاپ برچسب"
                              aria-label="چاپ برچسب قفسه"
                              onClick={() => openRowPrint(row)}
                            >
                              <Printer className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="border-t border-border px-3.5 py-2.5">
                <DataTablePagination
                  page={page}
                  totalPages={totalPages}
                  onChange={(p) => setPage(p)}
                />
              </div>
            </>
          )}
        </KardoPanel>

        <LabelPrintDialog
          open={printOpen}
          onOpenChange={setPrintOpen}
          mode="product"
          ids={printItems.map((i) => i.productId)}
          items={printAll ? undefined : printItems}
          allStock={printAll}
        />

        <KardoReservationDrawer
          open={reserveTarget !== null}
          onOpenChange={(open) => {
            if (!open) setReserveTarget(null);
          }}
          productId={reserveTarget?.productId ?? null}
          productName={reserveTarget?.productName ?? null}
          productSku={reserveTarget?.productSku ?? null}
          warehouseFilterName={
            warehouseId !== "ALL"
              ? warehousesQ.data?.find((w) => w.id === warehouseId)?.name ?? null
              : null
          }
          returnFocusTo={reserveTarget?.triggerEl ?? null}
        />

        <Dialog
          open={adjustTarget !== null}
          onOpenChange={(open) => !open && closeAdjustDialog()}
        >
          <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
            <DialogHeader className="border-b pb-3">
              <DialogTitle className="text-base font-bold">تعدیل و انبارگردانی سریع</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                ثبت موجودی واقعی فیزیکی شمرده‌شده برای رفع مغایرت کاردکس انبار.
              </DialogDescription>
            </DialogHeader>

            {adjustTarget && (
              <form onSubmit={handleAdjustSubmit} className="space-y-4 pt-2 text-xs">
                <div className="rounded-xl border bg-muted/40 p-3.5 text-sm">
                  <div className="font-bold text-foreground">
                    {adjustTarget.product?.name ?? "کالا"}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>موقعیت: {adjustTarget.location?.name ?? "—"}</span>
                    <span>
                      موجودی فعلی:{" "}
                      <strong className="text-foreground">
                        {toFa(adjustTarget.quantity)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="target-qty" className="text-xs font-bold">
                    موجودی شمارش‌شده واقعی (تعداد جدید)
                  </Label>
                  <Input
                    id="target-qty"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={newTargetQty}
                    onChange={(e) => setNewTargetQty(e.target.value)}
                    className="font-mono text-lg font-bold h-10"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="adjust-note" className="text-xs font-bold">
                    علت و توضیحات تعدیل
                  </Label>
                  <Textarea
                    id="adjust-note"
                    rows={3}
                    value={adjustNote}
                    onChange={(e) => setAdjustNote(e.target.value)}
                    placeholder="مثال: مغایرت شمارش پایان دوره، ضایعات یا آسیب‌دیدگی"
                    className="text-xs rounded-lg"
                  />
                </div>

                <DialogFooter className="gap-2 border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={closeAdjustDialog}
                  >
                    انصراف
                  </Button>
                  <Button type="submit" size="sm" disabled={adjustMut.isPending}>
                    {adjustMut.isPending ? "در حال ثبت..." : "تأیید و اعمال تعدیل"}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards — خلاصه ارزش و تجمیع کل انبار */}
      {valuationQ.isError ? (
        <ErrorState
          error={valuationQ.error}
          message="خطا در دریافت خلاصه موجودی انبار."
          onRetry={() => valuationQ.refetch()}
        />
      ) : (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              مجموع موجودی فیزیکی
            </CardTitle>
            <Package className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {valuationQ.isLoading ? "..." : toFa(valuation?.totalQuantity ?? 0)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                واحد / قطعه
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {valuationQ.isLoading
                ? "در حال بارگذاری..."
                : `در ${toFa(valuation?.totalPositions ?? 0)} موقعیت (${kpiScopeHint})`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              تنوع اقلام موجود (SKU)
            </CardTitle>
            <Boxes className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {valuationQ.isLoading ? "..." : toFa(valuation?.uniqueProductCount ?? 0)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                قلم کالا
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {valuationQ.isLoading ? "در حال بارگذاری..." : "دارای موجودی فعال در قفسه‌ها"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              اقلام در نقطه سفارش و کسری
            </CardTitle>
            <AlertTriangle
              className={`h-4 w-4 ${
                (valuation?.lowStockCount ?? 0) > 0
                  ? "text-amber-500 animate-pulse"
                  : "text-muted-foreground"
              }`}
            />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold tracking-tight text-foreground">
                {valuationQ.isLoading ? "..." : toFa(valuation?.lowStockCount ?? 0)}
              </span>
              {!valuationQ.isLoading && (valuation?.lowStockCount ?? 0) > 0 && (
                <Badge variant="destructive" className="text-xs font-normal">
                  نیازمند تأمین
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {valuationQ.isLoading ? "در حال بارگذاری..." : "کالاهای در حد ایمن یا کمتر (≤ minStock)"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              انبارهای فعال کاردو
            </CardTitle>
            <Building2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {valuationQ.isLoading ? "..." : toFa(valuation?.warehouses?.length ?? 0)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                انبار فیزیکی
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
              {valuation?.warehouses?.slice(0, 3).map((w) => (
                <span
                  key={w.id}
                  className="rounded bg-muted px-1.5 py-0.5"
                  title={`${w.name}: ${w.totalQuantity} موجودی`}
                >
                  {w.name}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
      )}

      {warehousesQ.isError ? (
        <ErrorState
          error={warehousesQ.error}
          message="خطا در دریافت فهرست انبارها."
          onRetry={() => warehousesQ.refetch()}
        />
      ) : null}

      {/* نوار فیلتر و جستجو */}
      <Card className="border-border/60 shadow-sm">
        <CardContent className="pt-5">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              {/* فیلتر انبار */}
              <div className="w-full sm:w-56">
                <Select
                  value={warehouseId}
                  onValueChange={(v) => {
                    setWarehouseId(v);
                    setSelected(new Map());
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="همه انبارها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">همه انبارها</SelectItem>
                    {warehousesQ.data?.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* کادر جستجو */}
              <div className="relative flex-1">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="جستجوی نام کالا، کد، SKU یا بارکد..."
                  className="ps-9"
                />
              </div>

              <Button type="submit" size="sm" className="h-9">
                اعمال جستجو
              </Button>

              <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
                {STOCK_FILTER_CHIPS.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => applyStockFilter(chip.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      stockFilter === chip.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-9 gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  حذف فیلترها
                </Button>
              )}
            </div>

            {/* دکمه‌های پرینت برچسب */}
            <div className="flex items-center gap-2">
              {selected.size > 0 && (
                <Button size="sm" onClick={openSelectedPrint} className="gap-1">
                  <Printer className="h-4 w-4" />
                  چاپ لیبل ({toFa(selected.size)})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={openAllPrint}
                className="gap-1"
              >
                <Printer className="h-4 w-4" />
                چاپ لیبل کل صفحه
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* جدول اصلی موجودی */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader className="flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-bold">
              فهرست موجودی فیزیکی و ارزش به نرخ فروش
            </CardTitle>
            <CardDescription>
              مجموع {toFa(meta?.total ?? 0)} رکورد قفسه و انبار
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {stockQ.isLoading ? (
            <LoadingState label="در حال دریافت داده‌های موجودی انبار..." />
          ) : stockQ.isError ? (
            <ErrorState
              error={stockQ.error}
              message="خطا در دریافت موجودی انبار."
              onRetry={() => stockQ.refetch()}
            />
          ) : rows.length === 0 ? (
            page > 1 ? (
              <EmptyState
                title="این صفحه دیگر ردیفی ندارد"
                icon={Boxes}
                action={
                  <Button type="button" variant="outline" onClick={() => setPage(1)}>
                    بازگشت به صفحه اول
                  </Button>
                }
              />
            ) : hasActiveFilters ? (
              <EmptyState
                title="نتیجه‌ای با این فیلترها پیدا نشد"
                description="برای دیدن موجودی همه انبارها، فیلترها را پاک کنید."
                icon={Boxes}
                action={
                  <Button type="button" variant="outline" onClick={handleResetFilters}>
                    پاک‌کردن فیلترها
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="هنوز موجودی ثبت نشده است"
                description={canManage && onOpenReceipt
                  ? "برای ثبت مستقیم موجودی کالاها، از بخش «ورودی انبار / ثبت موجودی انبار» استفاده کنید. تأیید فاکتور خرید نیز به‌صورت خودکار موجودی را افزایش می‌دهد."
                  : "برای ثبت ورود کالا با مسئول انبار هماهنگ کنید."}
                icon={Boxes}
                action={canManage && onOpenReceipt ? (
                  <Button type="button" onClick={onOpenReceipt}>
                    ورودی انبار / ثبت موجودی انبار
                  </Button>
                ) : undefined}
              />
            )
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={
                            allSelected
                              ? true
                              : someSelected
                              ? "indeterminate"
                              : false
                          }
                          onCheckedChange={(v) => toggleAll(Boolean(v))}
                          aria-label="انتخاب همه"
                        />
                      </TableHead>
                      <TableHead className="min-w-[220px]">کالا و مشخصات فنی</TableHead>
                      <TableHead className="min-w-[160px]">موقعیت و انبار</TableHead>
                      <TableHead className="text-center">وضعیت حد سفارش</TableHead>
                      <TableHead className="text-end">موجودی فیزیکی</TableHead>
                      <TableHead className="text-end">آخرین فی فروش</TableHead>
                      <TableHead className="text-end">ارزش کل به نرخ فروش</TableHead>
                      <TableHead className="w-28 text-center">عملیات انبار</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const minStock = row.product?.minStock ?? 0;
                      const isNegative = row.quantity < 0;
                      const isLowStock =
                        isNegative || (minStock > 0 && row.quantity <= minStock);
                      const isNearMin =
                        minStock > 0 &&
                        !isLowStock &&
                        row.quantity <= minStock * 1.5;

                      const latestPrice =
                        row.product?.prices?.[0]?.salePrice ?? null;
                      const rowValue =
                        latestPrice != null ? latestPrice * row.quantity : null;

                      return (
                        <TableRow
                          key={rowKey(row)}
                          className={
                            isLowStock
                              ? "bg-destructive/5 hover:bg-destructive/10"
                              : undefined
                          }
                        >
                          <TableCell>
                            <Checkbox
                              checked={selected.has(rowKey(row))}
                              onCheckedChange={() => toggleRow(row)}
                              aria-label="انتخاب ردیف"
                            />
                          </TableCell>

                          <TableCell>
                            <div className="flex flex-col">
                              {onOpenKardex ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenKardex(row.productId)}
                                  title="مشاهده کاردکس کالا"
                                  className="group inline-flex items-center gap-1.5 text-start font-semibold text-foreground hover:text-primary hover:underline cursor-pointer"
                                >
                                  <span>{row.product?.name ?? "محصول بدون نام"}</span>
                                  <History className="h-3.5 w-3.5 shrink-0 text-primary/70 opacity-75 group-hover:opacity-100" />
                                </button>
                              ) : (
                                <span className="font-semibold text-foreground">
                                  {row.product?.name ?? "محصول بدون نام"}
                                </span>
                              )}
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                {row.product?.sku && (
                                  <span className="font-mono">
                                    SKU: {row.product.sku}
                                  </span>
                                )}
                                {row.product?.unit && (
                                  <Badge
                                    variant="outline"
                                    className="px-1.5 py-0 text-[10px]"
                                  >
                                    {row.product.unit}
                                  </Badge>
                                )}
                                {(row.product as { category?: { name: string } | null } | null)?.category?.name && (
                                  <Badge
                                    variant="secondary"
                                    className="px-1.5 py-0 text-[10px]"
                                  >
                                    {(row.product as { category?: { name: string } | null }).category!.name}
                                  </Badge>
                                )}
                                {(row.product as { dimensions?: string | null; material?: string | null; color?: string | null; thicknessMm?: number | null } | null)?.dimensions && (
                                  <span className="text-[11px]">
                                    ابعاد: {(row.product as { dimensions?: string }).dimensions}
                                  </span>
                                )}
                                {(row.product as { thicknessMm?: number | null } | null)?.thicknessMm != null && (
                                  <span className="text-[11px]">
                                    ضخامت: {toFa((row.product as { thicknessMm?: number }).thicknessMm!)} میل
                                  </span>
                                )}
                                {(row.product as { material?: string | null } | null)?.material && (
                                  <span className="text-[11px]">
                                    جنس: {(row.product as { material?: string }).material}
                                  </span>
                                )}
                                {(row.product as { color?: string | null } | null)?.color && (
                                  <span className="text-[11px]">
                                    رنگ: {(row.product as { color?: string }).color}
                                  </span>
                                )}
                              </div>
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium text-foreground">
                                {row.location?.warehouse?.name ??
                                  (row.location ? "انبار اصلی" : "بدون قفسه")}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {row.location?.name
                                  ? `قفسه: ${row.location.name} ${row.location?.code ? `(${row.location.code})` : ""}`
                                  : "فاقد رکورد قفسه"}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="text-center">
                            {isNegative ? (
                              <Badge
                                variant="destructive"
                                className="gap-1 text-xs"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                موجودی منفی
                              </Badge>
                            ) : isLowStock ? (
                              <Badge
                                variant="destructive"
                                className="gap-1 text-xs"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                کسری انبار (حد: {toFa(minStock)})
                              </Badge>
                            ) : isNearMin ? (
                              <Badge
                                variant="secondary"
                                className="border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                              >
                                نزدیک حد ({toFa(minStock)})
                              </Badge>
                            ) : minStock > 0 ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400"
                              >
                                مطلوب
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                نامشخص
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="text-end">
                            <span
                              dir="ltr"
                              className={`inline-block text-xl font-bold tabular-nums ${
                                isNegative ? "text-destructive" : "text-foreground"
                              }`}
                            >
                              {toFa(row.quantity)}
                            </span>
                          </TableCell>

                          <TableCell className="text-end font-mono text-sm">
                            {latestPrice != null ? (
                              money(latestPrice)
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="text-end font-mono text-sm font-semibold text-primary">
                            {rowValue != null ? (
                              money(rowValue)
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center justify-center gap-1">
                              {/* دکمه کاردکس کالا */}
                              {onOpenKardex && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-muted-foreground hover:text-primary"
                                  title="مشاهده کاردکس و گردش کالا"
                                  onClick={() =>
                                    onOpenKardex(row.productId)
                                  }
                                >
                                  <History className="h-4 w-4" />
                                </Button>
                              )}

                              {/* دکمه تعدیل دستی */}
                              {canManage && row.locationId && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                  title="تعدیل و اصلاح موجودی"
                                  onClick={() => openAdjustDialog(row)}
                                >
                                  <SlidersHorizontal className="h-4 w-4" />
                                </Button>
                              )}

                              {/* دکمه چاپ لیبل */}
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                title="چاپ برچسب قفسه/کالا"
                                onClick={() => openRowPrint(row)}
                              >
                                <Printer className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-4">
                <DataTablePagination
                  page={page}
                  totalPages={totalPages}
                  onChange={(p) => setPage(p)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* دیالوگ چاپ برچسب */}
      <LabelPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        mode="product"
        ids={printItems.map((i) => i.productId)}
        items={printAll ? undefined : printItems}
        allStock={printAll}
      />

      {/* دیالوگ تعدیل سریع موجودی */}
      <Dialog
        open={adjustTarget !== null}
        onOpenChange={(open) => !open && closeAdjustDialog()}
      >
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="text-base font-bold">تعدیل و انبارگردانی سریع</DialogTitle>
            <DialogDescription className="text-xs pt-1">
              ثبت موجودی واقعی فیزیکی شمرده شده برای رفع مغایرت کاردکس انبار.
            </DialogDescription>
          </DialogHeader>

          {adjustTarget && (
            <form onSubmit={handleAdjustSubmit} className="space-y-4 pt-2 text-xs">
              <div className="rounded-xl border bg-muted/40 p-3.5 text-sm">
                <div className="font-bold text-foreground">
                  {adjustTarget.product?.name ?? "کالا"}
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>موقعیت: {adjustTarget.location?.name ?? "—"}</span>
                  <span>
                    موجودی فعلی در سیستم:{" "}
                    <strong className="text-foreground">
                      {toFa(adjustTarget.quantity)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="target-qty" className="text-xs font-bold">موجودی شمارش‌شده واقعی (تعداد جدید)</Label>
                <Input
                  id="target-qty"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  value={newTargetQty}
                  onChange={(e) => setNewTargetQty(e.target.value)}
                  className="font-mono text-lg font-bold h-10"
                />
                {newTargetQty !== "" && (() => {
                  const parsed = parseStrictIntegerInput(newTargetQty, {
                    allowZero: true,
                  });
                  if (!parsed.ok) {
                    return (
                      <p className="text-xs text-destructive font-medium">
                        {parsed.message}
                      </p>
                    );
                  }
                  const diff = parsed.value - adjustTarget.quantity;
                  return (
                    <p className="text-xs text-muted-foreground">
                      اختلاف تعدیل:{" "}
                      {diff > 0 ? (
                        <span className="font-bold text-emerald-600">
                          +{toFa(diff)} (افزایش)
                        </span>
                      ) : diff < 0 ? (
                        <span className="font-bold text-destructive">
                          {toFa(diff)} (کسری/کاهش)
                        </span>
                      ) : (
                        <span className="text-muted-foreground">بدون تغییر</span>
                      )}
                    </p>
                  );
                })()}
              </div>

              <div className="space-y-2">
                <Label htmlFor="adjust-note" className="text-xs font-bold">علت و توضیحات تعدیل</Label>
                <Textarea
                  id="adjust-note"
                  rows={3}
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="مثال: مغایرت شمارش پایان دوره، ضایعات یا آسیب‌دیدگی"
                  className="text-xs rounded-lg"
                />
              </div>

              <DialogFooter className="gap-2 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeAdjustDialog}
                  className="gap-1.5 text-xs font-bold"
                >
                  انصراف
                </Button>
                <Button type="submit" size="sm" disabled={adjustMut.isPending} className="gap-1.5 text-xs font-bold">
                  {adjustMut.isPending ? "در حال ثبت..." : "تأیید و اعمال تعدیل"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
