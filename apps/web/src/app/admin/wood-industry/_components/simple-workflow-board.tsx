"use client";

import { bomItemsErrorAction } from "@/components/wood/bom-items-error-action";

import Link from "next/link";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Factory,
  Tablet,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Compass,
  ChevronLeft,
  UserCheck,
  FileText,
  DollarSign,
  LayoutGrid,
  Columns,
  Minimize2,
  Maximize2,
  ClipboardList,
  Play,
  Check,
  Printer,
  Boxes,
  Truck,
  Sparkles,
  MoreVertical,
  ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getShopfloorMatrix,
  getPendingReleaseOrders,
  authorizeProductionRelease,
  getWoodWorkstations,
  updateOrderCustomRoute,
  getComprehensiveProductionMatrix,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ShopfloorMatrixResponse,
  ShopfloorMatrixItem,
  WorkstationRow,
  ProductionOrderRow,
  ProductionMatrixRow,
} from "@/lib/types";
import { WorkstationsManagementDialog } from "./workstations-management-dialog";
import { OrderRouteCustomizerDialog } from "./order-route-customizer-dialog";
import { StationHandoverDialog } from "@/components/wood/station-handover-dialog";
import { JobCostingDialog } from "./job-costing-dialog";
import { SheetReceiptsDialog } from "./sheet-receipts-dialog";
import { PartBarcodeReprintDialog } from "@/components/wood/part-barcode-reprint-dialog";
import { SmartMaterialEstimatorDialog } from "@/components/wood/smart-material-estimator-dialog";
import { ProjectContractModal } from "../contract-dialog";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";

interface Props {
  onOpenDossier: (orderId: string) => void;
  onOpenNewOrder?: () => void;
  /** سفارش فعال که ایستگاه جاری‌اش با هاله پالسی و بج «در حال کار» برجسته می‌شود */
  activeOrderId?: string | null;
  onActiveOrderChange?: (orderId: string) => void;
}

export type QuickFilterType = "ALL" | "DELAYED" | "CUTTING_EDGE" | "QC_READY" | "HIGH_PRIORITY";

// ─── زبان بصری مشترک با نقشه کارگاه: پالت خنثی، خطوط نازک، آیکون تک‌رنگ ───
const surface = "rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const control =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800";
const controlActive =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-900 bg-slate-900 px-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:border-white dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100";
const selectClass =
  "h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";
const divider = "hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:block";
const chip =
  "inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";

export function SimpleWorkflowBoard({
  onOpenDossier,
  onOpenNewOrder,
  activeOrderId = null,
  onActiveOrderChange,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [paymentOrderId, setPaymentOrderId] = React.useState<string | null>(null);
  const [releaseOrderId, setReleaseOrderId] = React.useState<string | null>(null);
  const [releaseReason, setReleaseReason] = React.useState("");
  const [sheetOrder, setSheetOrder] = React.useState<{ id: string; code: string } | null>(null);
  const pendingOrdersQuery = useQuery({
    queryKey: ["workshop-pending-orders"],
    queryFn: getPendingReleaseOrders,
    refetchInterval: 10000,
  });
  const pendingOrders = pendingOrdersQuery.data ?? [];
  const releaseMutation = useMutation({
    mutationFn: (orderId: string) => authorizeProductionRelease(orderId, {
      authorizedBy: user?.username || "مدیر",
      reason: releaseReason.trim(),
    }),
    onSuccess: (result) => {
      setReleaseOrderId(null);
      setReleaseReason("");
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      const shortage = result.shortageReport;
      const shortageCount = shortage?.materials?.length ?? 0;
      toast({
        title: shortage?.hasShortage
          ? "سفارش با کسری مواد به کارگاه آزاد شد"
          : "سفارش وارد صف اولین ایستگاه شد",
        description: shortage?.hasShortage
          ? `${toFa(shortageCount)} قلم کسری در فهرست کسری‌ها ثبت شد؛ کار جزئی از ایستگاه اول شروع می‌شود.`
          : shortage?.cutlistPending
            ? "لیست برش هنوز ثبت نشده؛ کسری اقلام فرمول بعداً دوباره محاسبه می‌شود."
            : undefined,
      });
    },
    onError: (error: Error) => toast({ title: "آزادسازی انجام نشد", action: bomItemsErrorAction(error), description: error.message, variant: "destructive" }),
  });


  const [viewMode, setViewMode] = React.useState<"cards" | "columns">("cards");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [quickFilter, setQuickFilter] = React.useState<QuickFilterType>("ALL");
  const [selectedStationFilter, setSelectedStationFilter] = React.useState<string>("ALL");
  const [isDenseView, setIsDenseView] = React.useState<boolean>(false);

  // بازیابی تنظیمات حالت متراکم از حافظه محلی
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("kardo_workshop_dense_mode");
      if (saved === "true") setIsDenseView(true);
    } catch {}
  }, []);

  const toggleDenseView = () => {
    setIsDenseView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("kardo_workshop_dense_mode", String(next));
      } catch {}
      return next;
    });
  };

  // دیالوگ‌ها
  const [isWorkstationsOpen, setIsWorkstationsOpen] = React.useState(false);
  const [isEstimatorOpen, setIsEstimatorOpen] = React.useState(false);
  const [routeOrder, setRouteOrder] = React.useState<ProductionOrderRow | null>(null);
  const [handoverOrder, setHandoverOrder] = React.useState<ProductionOrderRow | null>(null);
  const [costingOrderId, setCostingOrderId] = React.useState<string | null>(null);
  const [reprintPart, setReprintPart] = React.useState<any | null>(null);

  // واکشی داده‌های زنده ماتریس و خط تولید
  const {
    data: matrixData,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery<ShopfloorMatrixResponse>({
    queryKey: ["shopfloor-matrix"],
    queryFn: getShopfloorMatrix,
    refetchInterval: 10000,
  });

  const workstations = matrixData?.workstations || [];
  const matrix = matrixData?.matrix || [];

  // سفارش فعال: ایستگاه جاری این سفارش در نمای زنده خط تولید برجسته می‌شود
  const trackedOrder = React.useMemo(
    () =>
      activeOrderId
        ? matrix.find((item) => item.orderId === activeOrderId || item.orderCode === activeOrderId) ?? null
        : null,
    [matrix, activeOrderId]
  );
  const isTrackedOrderOf = (orderId: string, orderCode?: string) =>
    !!activeOrderId && (orderId === activeOrderId || (!!orderCode && orderCode === activeOrderId));

  // شمارنده‌های فیلتر سریع کارتابلی
  const allCount = matrix.length;
  const delayedCount = React.useMemo(() => matrix.filter((m) => m.isDelayed).length, [matrix]);
  const cuttingEdgeCount = React.useMemo(
    () =>
      matrix.filter((m) =>
        ["SAW", "CUTTING", "EDGE", "EDGE_BANDING"].includes(m.currentStage || "")
      ).length,
    [matrix]
  );
  const qcReadyCount = React.useMemo(
    () =>
      matrix.filter((m) =>
        ["QC_PACK", "QC_PACKING", "INST", "INSTALLATION"].includes(m.currentStage || "")
      ).length,
    [matrix]
  );
  const highPriorityCount = React.useMemo(
    () => matrix.filter((m) => (m.priority && m.priority >= 2) || m.isDelayed).length,
    [matrix]
  );

  // فیلتر هوشمند سفارشات
  const filteredOrders = React.useMemo(() => {
    return matrix.filter((item) => {
      // فیلتر سریع کارتابلی
      if (quickFilter === "DELAYED" && !item.isDelayed) return false;
      if (
        quickFilter === "CUTTING_EDGE" &&
        !["SAW", "CUTTING", "EDGE", "EDGE_BANDING"].includes(item.currentStage || "")
      )
        return false;
      if (
        quickFilter === "QC_READY" &&
        !["QC_PACK", "QC_PACKING", "INST", "INSTALLATION"].includes(item.currentStage || "")
      )
        return false;
      if (
        quickFilter === "HIGH_PRIORITY" &&
        !(item.priority && item.priority >= 2) &&
        !item.isDelayed
      )
        return false;

      // فیلتر ایستگاه انتخابی
      if (selectedStationFilter !== "ALL" && item.currentStage !== selectedStationFilter)
        return false;

      // جستجوی متنی
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchCode = item.orderCode?.toLowerCase().includes(q);
        const matchCustomer = item.customerName?.toLowerCase().includes(q);
        const matchTitle = item.projectTitle?.toLowerCase().includes(q);
        if (!matchCode && !matchCustomer && !matchTitle) return false;
      }
      return true;
    });
  }, [matrix, quickFilter, selectedStationFilter, searchQuery]);

  return (
    <div className="space-y-3 font-sans">
      {pendingOrdersQuery.isError && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <AlertTriangle className="size-3.5 text-amber-600" />
          دریافت سفارش‌های منتظر شروع ناموفق بود.
          <button type="button" onClick={() => pendingOrdersQuery.refetch()} className="font-semibold text-slate-900 underline dark:text-white">
            تلاش دوباره
          </button>
        </p>
      )}

      {/* ───────── سفارش‌های منتظر آزادسازی ───────── */}
      {pendingOrders.length > 0 && (
        <section className={cn(surface, "overflow-hidden")}>
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
                سفارش‌های منتظر شروع تولید
              </h2>
              <span className={cn(chip, "font-mono tabular-nums")}>{toFa(pendingOrders.length)}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              پس از تعیین مسیر ساخت و دریافت وجه یا مجوز مدیر به اولین ایستگاه فرستاده می‌شود.
            </span>
          </header>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingOrders.map((order) => (
              <div key={order.id} className="space-y-2 px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDossier(order.id)}
                      className="text-xs font-semibold text-slate-900 underline-offset-2 hover:underline dark:text-white"
                    >
                      {order.projectTitle || order.code}
                    </button>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {order.code}
                      <span className="mx-1.5 text-slate-300 dark:text-slate-600">|</span>
                      <span className="font-sans">{order.customerName}</span>
                      {order.customRoute?.length ? null : (
                        <span className="ms-2 font-sans text-amber-700 dark:text-amber-400">· در انتظار تعیین مسیر تولید</span>
                      )}
                      {order.designPending ? (
                        <span className="ms-2 font-sans text-amber-700 dark:text-amber-400">· در انتظار طراحی/اندازه‌گیری</span>
                      ) : null}
                      {(order.openShortageCount ?? 0) > 0 ? (
                        <span className="ms-2 font-sans text-rose-700 dark:text-rose-400">· {toFa(order.openShortageCount!)} قلم کسری</span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => setPaymentOrderId(order.id)} className={control}>
                      قرارداد و ثبت دریافت
                    </button>
                    <button type="button" onClick={() => setRouteOrder(order as unknown as ProductionOrderRow)} className={control}>
                      <Compass className="size-3.5" />
                      بررسی مسیر ساخت
                    </button>
                    {(user?.role === "ADMIN" || user?.role === "MANAGER") && (
                      <button
                        type="button"
                        onClick={() => setReleaseOrderId(order.id)}
                        disabled={!!order.designPending}
                        title={order.designPending ? "پیش از آزادسازی، طراحی و اندازه‌ها را تکمیل کنید" : "شروع کار جزئی حتی با کسری مواد مجاز است"}
                        className={cn(controlActive, order.designPending && "pointer-events-none opacity-50")}
                      >
                        <UserCheck className="size-3.5" />
                        {order.designPending ? "در انتظار طراحی" : "شروع کار / آزادسازی"}
                      </button>
                    )}
                  </div>
                </div>

                {releaseOrderId === order.id && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                    <Input
                      aria-label="دلیل مجوز شروع تولید"
                      placeholder="دلیل شروع بدون دریافت وجه"
                      value={releaseReason}
                      onChange={(event) => setReleaseReason(event.target.value)}
                      className="h-8 min-w-48 flex-1 rounded-md border-slate-200 bg-white text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <Button
                      size="sm"
                      disabled={!releaseReason.trim() || releaseMutation.isPending}
                      onClick={() => releaseMutation.mutate(order.id)}
                      className="h-8 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                    >
                      تأیید و ارسال به کارگاه
                    </Button>
                    <button type="button" onClick={() => setReleaseOrderId(null)} className={control}>
                      انصراف
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <ProjectContractModal
        orderId={paymentOrderId}
        open={!!paymentOrderId}
        onOpenChange={(open) => {
          if (!open) {
            setPaymentOrderId(null);
            pendingOrdersQuery.refetch();
            refetch();
          }
        }}
      />

      {/* ───────── نوار ابزار و آمار خط تولید ───────── */}
      <div className={cn(surface, "p-3 space-y-3")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <ClipboardList className="size-4 text-slate-500 dark:text-slate-400" />
              سفارش‌های در جریان خط
            </span>
            <span className={divider} />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <strong className="font-mono text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">
                {toFa(matrix.length)}
              </strong>{" "}
              سفارش
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <strong className="font-mono text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">
                {toFa(workstations.length)}
              </strong>{" "}
              ایستگاه
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <strong
                className={cn(
                  "font-mono text-[13px] font-semibold tabular-nums",
                  delayedCount > 0 ? "text-amber-700 dark:text-amber-400" : "text-slate-900 dark:text-white"
                )}
              >
                {toFa(delayedCount)}
              </strong>{" "}
              تاخیر
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Link href="/admin/wood-industry/station" className={control}>
              <Tablet className="size-3.5" />
              تبلت کارگاه
            </Link>
            <button type="button" onClick={() => setIsEstimatorOpen(true)} className={control}>
              <Sparkles className="size-3.5" />
              محاسبه ابعاد و پرتی
            </button>
            <button type="button" onClick={() => setIsWorkstationsOpen(true)} className={control}>
              <Layers className="size-3.5" />
              ایستگاه‌ها و اپراتورها
            </button>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isRefetching}
              aria-label="بروزرسانی داده‌ها"
              title="بروزرسانی داده‌ها"
              className="flex size-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={cn("size-3.5", isRefetching && "animate-spin")} />
            </button>
          </div>
        </div>

        {/* فیلترها و حالت نمایش */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {onActiveOrderChange && (
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">سفارش فعال</span>
                <select
                  aria-label="انتخاب سفارش فعال برای ردیابی در خط تولید"
                  value={trackedOrder?.orderId ?? ""}
                  onChange={(event) => onActiveOrderChange(event.target.value)}
                  className={cn(selectClass, "max-w-[210px]")}
                >
                  <option value="">بدون ردیابی</option>
                  {matrix.map((item) => (
                    <option key={item.orderId} value={item.orderId}>
                      {item.orderCode} · {item.customerName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="relative">
              <Search className="absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                aria-label="جستجو در سفارش‌ها"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی کد سفارش، کارفرما یا پروژه..."
                className="h-8 w-56 rounded-md border-slate-200 bg-white pe-8 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="فیلتر وضعیت کارتابل"
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value as QuickFilterType)}
              className={selectClass}
            >
              <option value="ALL">همه سفارش‌ها ({toFa(allCount)})</option>
              <option value="DELAYED">دارای تاخیر ({toFa(delayedCount)})</option>
              <option value="CUTTING_EDGE">برش و نوار لبه ({toFa(cuttingEdgeCount)})</option>
              <option value="QC_READY">کنترل کیفی و اعزام ({toFa(qcReadyCount)})</option>
              <option value="HIGH_PRIORITY">سفارش‌های فوری ({toFa(highPriorityCount)})</option>
            </select>

            <select
              aria-label="فیلتر ایستگاه خط تولید"
              value={selectedStationFilter}
              onChange={(e) => setSelectedStationFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">همه ایستگاه‌ها</option>
              {workstations.map((st) => (
                <option key={st.id} value={st.code}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleDenseView}
              aria-pressed={isDenseView}
              title={isDenseView ? "خروج از نمای متراکم" : "نمای متراکم"}
              className={cn(
                "flex size-8 items-center justify-center rounded-md border transition-colors",
                isDenseView
                  ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              )}
            >
              {isDenseView ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>

            <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                aria-pressed={viewMode === "cards"}
                title="نمای کارتی گام‌به‌گام"
                className={cn(
                  "flex size-7 items-center justify-center rounded transition-colors",
                  viewMode === "cards"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                <LayoutGrid className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("columns")}
                aria-pressed={viewMode === "columns"}
                title="نمای ستونی ایستگاه‌ها"
                className={cn(
                  "flex size-7 items-center justify-center rounded transition-colors",
                  viewMode === "columns"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                )}
              >
                <Columns className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ───────── حالت ۱: کارت‌های رهگیری گام‌به‌گام ───────── */}
      {viewMode === "cards" && (
        <div className="space-y-2.5">
          {isLoading ? (
            <div className={cn(surface, "p-8 text-center text-xs text-slate-500 dark:text-slate-400")}>
              در حال دریافت وضعیت خط تولید...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className={cn(surface, "border-dashed p-10 text-center")}>
              <Factory className="mx-auto mb-2 size-8 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">سفارشی مطابق این فیلتر یافت نشد</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                فیلترها را بازنشانی کنید یا سفارش ساخت جدیدی ثبت کنید.
              </p>
            </div>
          ) : (
            filteredOrders.map((ord) => {
              const isTrackedOrder = isTrackedOrderOf(ord.orderId, ord.orderCode);
              const currentStationInfo = workstations.find((w) => w.code === ord.currentStage);
              const currentIdx = ord.stationStatuses.findIndex((s) => s.isCurrent);
              const nextStation = currentIdx !== -1
                ? ord.stationStatuses.slice(currentIdx + 1).find((s) => s.inRoute && !s.isCompleted)
                : null;

              return (
                <Card
                  key={ord.orderId}
                  className={cn(
                    "overflow-hidden rounded-xl border bg-white shadow-none transition-colors dark:bg-slate-900",
                    isTrackedOrder && "ring-2 ring-blue-900/25 dark:ring-blue-400/30",
                    ord.isDelayed
                      ? "border-amber-300 dark:border-amber-700/70"
                      : "border-slate-200 dark:border-slate-700"
                  )}
                >
                  {/* نوار وضعیت جاری */}
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 border-b px-3",
                      isDenseView ? "py-1.5 text-[11px]" : "py-2 text-xs",
                      ord.isDelayed
                        ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                        : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300"
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn("inline-flex size-2 rounded-full", ord.isDelayed ? "bg-amber-500" : "bg-blue-900 dark:bg-blue-400")}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        ایستگاه کنونی: {currentStationInfo?.name || "در صف تولید"}
                      </span>
                      <ChevronLeft className="size-3.5 text-slate-400" />
                      <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        مرحله بعد:
                        <strong className="flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                          {nextStation ? (
                            nextStation.stationName
                          ) : (
                            <>
                              <Truck className="size-3.5" />
                              بارگیری و تحویل نهایی
                            </>
                          )}
                        </strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isTrackedOrder && (
                        <span className="inline-flex items-center gap-1 rounded border border-blue-900 bg-blue-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-900">
                          <span
                            aria-hidden="true"
                            className="size-1 animate-pulse rounded-full bg-white motion-reduce:animate-none dark:bg-slate-900"
                          />
                          در حال کار
                        </span>
                      )}
                      {currentStationInfo?.assignedUserName && (
                        <span className="hidden items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 sm:inline-flex">
                          <Compass className="size-3" />
                          اپراتور: {currentStationInfo.assignedUserName}
                        </span>
                      )}
                      {ord.isDelayed ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300">
                          <AlertTriangle className="size-3" />
                          تاخیر خط
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                          <CheckCircle2 className="size-3" />
                          طبق زمان‌بندی
                        </span>
                      )}
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-900 dark:text-white">
                        {toFa(ord.progressPercent)}٪
                      </span>
                    </div>
                  </div>

                  <div className={cn("space-y-3", isDenseView ? "p-2.5" : "p-3")}>
                    {/* هویت سفارش */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-slate-200 font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          {ord.orderCode.split("-").slice(-1)[0]}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="font-mono text-xs font-semibold tabular-nums text-blue-900 underline-offset-2 hover:underline dark:text-blue-300"
                            >
                              {ord.orderCode}
                            </button>
                            <span className={cn("truncate text-slate-900 dark:text-white", isDenseView ? "text-xs" : "text-[13px]")}>
                              {ord.customerName}
                            </span>
                            {ord.priority && ord.priority >= 2 && (
                              <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-600 dark:text-slate-300">
                                فوری
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="text-slate-900 dark:text-slate-200">{ord.projectTitle}</span>
                            <span className="mx-1.5 text-slate-300 dark:text-slate-600">|</span>
                            <span className="font-mono tabular-nums">{toFa(ord.totalParts)}</span> قطعه
                            {ord.dueDate && (
                              <>
                                <span className="mx-1.5 text-slate-300 dark:text-slate-600">|</span>
                                موعد تحویل:{" "}
                                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">{faDate(ord.dueDate)}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                          {toFa(ord.progressPercent)}٪
                        </span>
                        <Progress
                          value={ord.progressPercent}
                          className={cn("h-1 bg-slate-200 dark:bg-slate-700", isDenseView ? "w-14" : "w-20")}
                        />
                      </div>
                    </div>

                    {/* مسیر عبور قطعات */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-950/40">
                      <div className={cn("mb-1.5 flex items-center justify-between gap-2 px-0.5 text-slate-500 dark:text-slate-400", isDenseView ? "text-[10px]" : "text-[11px]")}>
                        <span>مسیر عبور قطعات در خط تولید</span>
                        {currentStationInfo && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                            <Play className="size-3 fill-current" />
                            {currentStationInfo.name} · {currentStationInfo.assignedUserName || "عمومی"}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
                        {ord.stationStatuses.map((st, idx) => {
                          const isLast = idx === ord.stationStatuses.length - 1;
                          const circleSize = isDenseView ? "size-6 text-[9px]" : "size-7 text-[10px]";
                          const label = st.stationName.split(" ")[0];

                          return (
                            <div key={st.stationCode} className="flex shrink-0 items-center gap-1.5">
                              <div className="flex flex-col items-center gap-0.5">
                                {!st.inRoute ? (
                                  <div className={cn("flex items-center justify-center rounded-full border border-dashed border-slate-300 font-mono text-slate-400 dark:border-slate-700 dark:text-slate-600", circleSize)}>
                                    —
                                  </div>
                                ) : st.isCompleted ? (
                                  <div className={cn("flex items-center justify-center rounded-full bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900", circleSize)}>
                                    <Check className={isDenseView ? "size-3" : "size-3.5"} />
                                  </div>
                                ) : st.isCurrent ? (
                                  <div
                                    className={cn(
                                      "flex items-center justify-center rounded-full bg-blue-900 text-white ring-2 ring-blue-900/15 dark:bg-blue-400 dark:text-slate-900 dark:ring-blue-400/25",
                                      circleSize,
                                      isTrackedOrder && "animate-pulse ring-4 ring-blue-900/25 motion-reduce:animate-none dark:ring-blue-400/30"
                                    )}
                                  >
                                    <Play className={cn("ms-0.5 fill-current", isDenseView ? "size-2.5" : "size-3")} />
                                  </div>
                                ) : (
                                  <div className={cn("flex items-center justify-center rounded-full border border-slate-200 bg-white font-mono tabular-nums text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400", circleSize)}>
                                    {toFa(idx + 1)}
                                  </div>
                                )}
                                <span
                                  className={cn(
                                    "max-w-14 truncate text-center",
                                    isDenseView ? "text-[9px]" : "text-[10px]",
                                    !st.inRoute
                                      ? "text-slate-300 line-through dark:text-slate-600"
                                      : st.isCompleted
                                      ? "font-medium text-slate-500 dark:text-slate-400"
                                      : st.isCurrent
                                      ? "font-semibold text-slate-900 dark:text-white"
                                      : "text-slate-500 dark:text-slate-400"
                                  )}
                                >
                                  {label}
                                </span>
                              </div>
                              {!isLast && (
                                <span
                                  className={cn(
                                    "h-px",
                                    isDenseView ? "w-4" : "w-6",
                                    st.isCompleted ? "bg-slate-400 dark:bg-slate-500" : "bg-slate-200 dark:bg-slate-700"
                                  )}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* اقدام‌های سفارش */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          onClick={() =>
                            setHandoverOrder({
                              id: ord.orderId,
                              code: ord.orderCode,
                              customerName: ord.customerName,
                              projectTitle: ord.projectTitle,
                              currentStage: ord.currentStage,
                            } as any)
                          }
                          className={cn(
                            "gap-1.5 rounded-md bg-slate-900 font-semibold text-white shadow-none hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100",
                            isDenseView ? "h-7 px-2.5 text-[11px]" : "h-8 px-3 text-xs"
                          )}
                        >
                          <ShieldCheck className={isDenseView ? "size-3.5" : "size-4"} />
                          تأیید مرحله و تحویل به ایستگاه بعد
                        </Button>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              className={cn(
                                "shrink-0 rounded-md border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white",
                                isDenseView ? "size-7" : "size-8"
                              )}
                              title="سایر اقدامات سفارش"
                            >
                              <MoreVertical className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-52 rounded-lg border-slate-200 text-xs shadow-md dark:border-slate-700">
                            <DropdownMenuLabel className="font-mono text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                              {ord.orderCode}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator className="bg-slate-100 dark:bg-slate-800" />

                            <DropdownMenuItem
                              onClick={() =>
                                setRouteOrder({
                                  customRoute: ord.customRoute,
                                  id: ord.orderId,
                                  code: ord.orderCode,
                                  customerName: ord.customerName,
                                  projectTitle: ord.projectTitle,
                                  currentStage: ord.currentStage,
                                } as any)
                              }
                              className="cursor-pointer gap-2 rounded font-medium"
                            >
                              <Compass className="size-3.5 text-slate-500 dark:text-slate-400" />
                              <span>تنظیم مسیر تولید</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => {
                                setReprintPart({
                                  id: "part-" + ord.orderId,
                                  barcode: `${ord.orderCode}-P1`,
                                  partName: `قطعات سفارش ${ord.orderCode}`,
                                  materialType: "ام‌دی‌اف ۱۶ میل",
                                  productionOrderId: ord.orderId,
                                  lengthMm: 720,
                                  widthMm: 450,
                                  thicknessMm: 16,
                                  quantity: 1,
                                  grainDirection: "طول",
                                  status: "IN_PROGRESS",
                                  isCut: true,
                                  isEdged: false,
                                  isCncDone: false,
                                  isAssembled: false,
                                  printCount: 1,
                                  createdAt: new Date().toISOString(),
                                });
                              }}
                              className="cursor-pointer gap-2 rounded font-medium"
                            >
                              <Printer className="size-3.5 text-slate-500 dark:text-slate-400" />
                              <span>چاپ مجدد بارکد</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => setCostingOrderId(ord.orderId)}
                              className="cursor-pointer gap-2 rounded font-medium"
                            >
                              <DollarSign className="size-3.5 text-slate-500 dark:text-slate-400" />
                              <span>بهای تمام‌شده و سود</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => setSheetOrder({ id: ord.orderId, code: ord.orderCode })}
                              className="cursor-pointer gap-2 rounded font-medium"
                            >
                              <Boxes className="size-3.5 text-slate-500 dark:text-slate-400" />
                              <span>حواله و مصرف ورق</span>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator className="bg-slate-100 dark:bg-slate-800" />
                            <DropdownMenuItem
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="cursor-pointer gap-2 rounded font-medium"
                            >
                              <FileText className="size-3.5 text-slate-500 dark:text-slate-400" />
                              <span>پرونده کامل سفارش</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {toFa(ord.stationStatuses.filter((s) => s.isCompleted).length)}/
                        {toFa(ord.stationStatuses.filter((s) => s.inRoute).length)} ایستگاه تکمیل‌شده
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ───────── حالت ۲: ستون‌های ایستگاه ───────── */}
      {viewMode === "columns" && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
          {workstations.map((st) => {
            const stationOrders = matrix.filter((o) => o.currentStage === st.code);
            const isActiveStation = !!trackedOrder && trackedOrder.currentStage === st.code;

            return (
              <div
                key={st.id}
                className={cn(
                  surface,
                  "flex flex-col gap-2 p-2.5",
                  isActiveStation &&
                    "border-blue-900/50 ring-1 ring-blue-900/25 dark:border-blue-400/50 dark:ring-blue-400/30"
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Layers className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                    <div className="min-w-0">
                      <h4 className="truncate text-xs font-semibold text-slate-900 dark:text-white">{st.name}</h4>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        مسئول: {st.assignedUserName || "عمومی"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {isActiveStation && (
                      <span className="inline-flex items-center gap-1 rounded border border-blue-900 bg-blue-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-900">
                        <span
                          aria-hidden="true"
                          className="size-1 animate-pulse rounded-full bg-white motion-reduce:animate-none dark:bg-slate-900"
                        />
                        در حال کار
                      </span>
                    )}
                    <span className={cn(chip, "font-mono tabular-nums")}>{toFa(stationOrders.length)} کار</span>
                  </div>
                </div>

                <div className="max-h-[480px] flex-1 space-y-1.5 overflow-y-auto">
                  {stationOrders.length === 0 ? (
                    <div className="py-8 text-center text-[11px] text-slate-400 dark:text-slate-500">
                      سفارشی در صف این ایستگاه نیست
                    </div>
                  ) : (
                    stationOrders.map((ord) => {
                      const isTrackedOrder = isTrackedOrderOf(ord.orderId, ord.orderCode);
                      const currentIdx = ord.stationStatuses.findIndex((s) => s.isCurrent);
                      const nextStation = currentIdx !== -1
                        ? ord.stationStatuses.slice(currentIdx + 1).find((s) => s.inRoute && !s.isCompleted)
                        : null;

                      return (
                        <div
                          key={ord.orderId}
                          className={cn(
                            "space-y-1.5 rounded-lg border bg-white p-2 dark:bg-slate-950/40",
                            isTrackedOrder && "border-blue-900/60 ring-1 ring-blue-900/20 dark:border-blue-400/60 dark:ring-blue-400/25",
                            ord.isDelayed
                              ? "border-amber-300 dark:border-amber-700/70"
                              : "border-slate-200 dark:border-slate-800"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1 border-b border-slate-100 pb-1 text-[10px] dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="font-mono font-semibold tabular-nums text-blue-900 underline-offset-2 hover:underline dark:text-blue-300"
                            >
                              {ord.orderCode}
                            </button>
                            {ord.isDelayed ? (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                                تاخیر
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                بعد: {nextStation ? nextStation.stationName.split(" ")[0] : "بارگیری"}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className={cn("truncate font-semibold text-slate-900 dark:text-white", isDenseView ? "text-[11px]" : "text-xs")}>
                              {ord.customerName}
                            </div>
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">{ord.projectTitle}</div>
                          </div>

                          <div className="flex items-center justify-between gap-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                            <div className="flex items-center gap-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                              <span>{toFa(ord.progressPercent)}٪</span>
                              <Progress value={ord.progressPercent} className="h-1 w-8 bg-slate-200 dark:bg-slate-700" />
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSheetOrder({ id: ord.orderId, code: ord.orderCode })}
                                className={cn(
                                  "gap-0.5 rounded border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
                                  isDenseView ? "h-5 px-1 text-[9px]" : "h-6 px-1.5 text-[10px]"
                                )}
                                title="حواله و مصرف ورق"
                              >
                                <Boxes className="size-3" />
                                ورق
                              </Button>
                              <Button
                                size="sm"
                                onClick={() =>
                                  setHandoverOrder({
                                    id: ord.orderId,
                                    code: ord.orderCode,
                                    customerName: ord.customerName,
                                    projectTitle: ord.projectTitle,
                                    currentStage: ord.currentStage,
                                  } as any)
                                }
                                className={cn(
                                  "gap-1 rounded bg-slate-900 font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100",
                                  isDenseView ? "h-5 px-1.5 text-[9px]" : "h-6 px-2 text-[10px]"
                                )}
                              >
                                <ShieldCheck className="size-3" />
                                تحویل
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ───────── مودال‌ها و پنجره‌های فرآیند ───────── */}
      <WorkstationsManagementDialog
        open={isWorkstationsOpen}
        onOpenChange={setIsWorkstationsOpen}
      />

      <SmartMaterialEstimatorDialog
        open={isEstimatorOpen}
        onOpenChange={setIsEstimatorOpen}
      />

      <OrderRouteCustomizerDialog
        open={!!routeOrder}
        onOpenChange={(op) => !op && setRouteOrder(null)}
        order={routeOrder}
      />

      <StationHandoverDialog
        open={!!handoverOrder}
        onOpenChange={(op) => !op && setHandoverOrder(null)}
        order={handoverOrder}
        currentStationCode={handoverOrder?.currentStage || "SAW"}
        workstations={workstations}
        onSuccess={() => refetch()}
      />

      {costingOrderId && (
        <JobCostingDialog
          orderId={costingOrderId}
          onClose={() => setCostingOrderId(null)}
        />
      )}

      {sheetOrder && (
        <SheetReceiptsDialog
          order={sheetOrder}
          onClose={() => setSheetOrder(null)}
        />
      )}

      <PartBarcodeReprintDialog
        open={!!reprintPart}
        onOpenChange={(op) => !op && setReprintPart(null)}
        part={reprintPart}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
