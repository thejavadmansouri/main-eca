"use client";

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
  MoreHorizontal,
  ShieldCheck,
  Ruler,
  FileSpreadsheet,
  XCircle,
  Wrench,
  GitBranch,
  Plus,
  Users,
  PackagePlus,
  MessageSquare,
  History,
} from "lucide-react";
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
  ProdCard,
  StationChip,
  BigActionButton,
  StatPill,
  ProdEmptyState,
} from "@/components/production";
import {
  WORKSHOP_STATION_REGISTRY,
  normalizeWorkshopStationCode,
  stationLabelFa,
  stationShortFa,
} from "@/lib/workshop-stations";
import {
  getShopfloorMatrix,
  getPendingReleaseOrders,
  confirmOrder,
  ensureOrderProjectGroup,
} from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import {
  canRoleReleaseOrder,
  getIntakeStageActions,
  getIntakeStageMeta,
  isQuoteExpired,
  PENDING_INTAKE_STAGES,
  QUOTE_EXPIRED_LABEL,
  resolveOrderIntakeStage,
} from "@/lib/intake-stage";
import { cn } from "@/lib/utils";
import type {
  ShopfloorMatrixResponse,
  ShopfloorMatrixItem,
  ProductionOrderRow,
  OrderIntakeStage,
  WoodProductionOrderSummary,
} from "@/lib/types";
import { WorkstationsManagementDialog } from "./workstations-management-dialog";
import { OrderRouteCustomizerDialog } from "./order-route-customizer-dialog";
import { OrderStageMeasurementDialog } from "./order-stage-measurement-dialog";
import { OrderStageQuoteDialog } from "./order-stage-quote-dialog";
import { OrderStageLostDialog } from "./order-stage-lost-dialog";
import { OrderStageReleaseDialog } from "./order-stage-release-dialog";
import { OrderShortageProcurementDialog } from "./order-shortage-procurement-dialog";
import { StationHandoverDialog } from "@/components/wood/station-handover-dialog";
import { JobCostingDialog } from "./job-costing-dialog";
import { SheetReceiptsDialog } from "./sheet-receipts-dialog";
import { PartBarcodeReprintDialog } from "@/components/wood/part-barcode-reprint-dialog";
import { SmartMaterialEstimatorDialog } from "@/components/wood/smart-material-estimator-dialog";
import { CncApprovalDialog } from "@/components/wood/cnc/CncApprovalDialog";
import { ProjectContractModal } from "../contract-dialog";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";

interface Props {
  onOpenDossier: (orderId: string) => void;
  onOpenNewOrder?: () => void;
  onOpenTreeMap?: (orderId: string) => void;
  onOpenWorkstations?: () => void;
  activeOrderId?: string | null;
  onActiveOrderChange?: (orderId: string) => void;
}

export type QuickFilterType =
  | "ALL"
  | "DELAYED"
  | "CUTTING_EDGE"
  | "QC_READY"
  | "HIGH_PRIORITY";

type ExtendedMatrixItem = ShopfloorMatrixItem & {
  stationPieceCounts?: Record<string, number>;
  piecesTotal?: number;
  piecesDone?: number;
  earliestActiveStation?: string | null;
};

const controlBtn =
  "inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white dark:hover:bg-[#3a3a3c]";
const controlBtnActive =
  "inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-[#007aff] bg-[#007aff] px-3 text-[13px] font-semibold text-white transition-colors hover:bg-[#0066d6]";
const selectClass =
  "h-10 rounded-[12px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] focus:border-[#007aff] focus:outline-none dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white";

function resolveEffectiveStage(item: ExtendedMatrixItem): string {
  return normalizeWorkshopStationCode(item.earliestActiveStation || item.currentStage);
}

function resolveProgressPercent(item: ExtendedMatrixItem): number {
  if (typeof item.progressPercent === "number" && Number.isFinite(item.progressPercent)) {
    return Math.min(100, Math.max(0, item.progressPercent));
  }
  if (typeof item.piecesTotal === "number" && item.piecesTotal > 0) {
    return Math.min(
      100,
      Math.max(0, Math.round(((item.piecesDone ?? 0) / item.piecesTotal) * 100)),
    );
  }
  return 0;
}

function resolveStationPieceCount(
  item: ExtendedMatrixItem,
  stationCode: string,
): number | null {
  const counts = item.stationPieceCounts;
  if (!counts) return null;
  if (typeof counts[stationCode] === "number") return counts[stationCode];
  const norm = normalizeWorkshopStationCode(stationCode);
  for (const [k, v] of Object.entries(counts)) {
    if (normalizeWorkshopStationCode(k) === norm && typeof v === "number") {
      return v;
    }
  }
  return null;
}

export function SimpleWorkflowBoard({
  onOpenDossier,
  onOpenNewOrder,
  onOpenTreeMap,
  onOpenWorkstations,
  activeOrderId = null,
  onActiveOrderChange,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const isManager = canRoleReleaseOrder(user?.role);

  const [paymentOrderId, setPaymentOrderId] = React.useState<string | null>(null);
  const [releaseOrderId, setReleaseOrderId] = React.useState<string | null>(null);
  const [measurementOrder, setMeasurementOrder] =
    React.useState<WoodProductionOrderSummary | null>(null);
  const [quoteOrderTarget, setQuoteOrderTarget] =
    React.useState<WoodProductionOrderSummary | null>(null);
  const [lostOrder, setLostOrder] = React.useState<WoodProductionOrderSummary | null>(null);
  const [pendingStageFilter, setPendingStageFilter] = React.useState<"ALL" | OrderIntakeStage>("ALL");
  const [sheetOrder, setSheetOrder] = React.useState<{ id: string; code: string } | null>(null);
  const [cncApprovalOrder, setCncApprovalOrder] = React.useState<{
    id: string;
    code?: string | null;
  } | null>(null);
  const [shortageOrder, setShortageOrder] = React.useState<{
    id: string;
    code?: string | null;
    customerName?: string | null;
    status?: string | null;
  } | null>(null);

  const pendingOrdersQuery = useQuery({
    queryKey: ["workshop-pending-orders"],
    queryFn: getPendingReleaseOrders,
    staleTime: 15_000,
    refetchInterval: 20_000,
  });
  const pendingOrders = pendingOrdersQuery.data ?? [];
  const releaseOrder = React.useMemo(
    () => pendingOrders.find((o) => o.id === releaseOrderId) ?? null,
    [pendingOrders, releaseOrderId],
  );

  const pendingStageCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const stage of PENDING_INTAKE_STAGES) counts[stage] = 0;
    for (const order of pendingOrders) {
      const stage = resolveOrderIntakeStage(order);
      counts[stage] = (counts[stage] ?? 0) + 1;
    }
    return counts;
  }, [pendingOrders]);

  const filteredPendingOrders = React.useMemo(() => {
    if (pendingStageFilter === "ALL") return pendingOrders;
    return pendingOrders.filter(
      (order) => resolveOrderIntakeStage(order) === pendingStageFilter,
    );
  }, [pendingOrders, pendingStageFilter]);

  const confirmMutation = useMutation({
    mutationFn: (orderId: string) => confirmOrder(orderId),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      if (result.quoteExpired || result.quoteWarning) {
        toast({
          title: "سفارش تأیید شد (پیش‌فاکتور منقضی بود)",
          description:
            result.quoteWarning ||
            "مهلت اعتبار این پیش‌فاکتور به پایان رسیده بود؛ تأیید سفارش با موفقیت انجام شد.",
        });
      } else {
        toast({
          title: "تأیید مشتری ثبت شد",
          description: "سفارش به مرحله «تأییدشده (منتظر آزادسازی)» منتقل گردید.",
        });
      }
    },
    onError: (error: Error) =>
      toast({
        title: "تأیید سفارش انجام نشد",
        description: error.message,
        variant: "destructive",
      }),
  });

  const [viewMode, setViewMode] = React.useState<"cards" | "columns">("cards");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [quickFilter, setQuickFilter] = React.useState<QuickFilterType>("ALL");
  const [selectedStationFilter, setSelectedStationFilter] = React.useState<string>("ALL");
  const [isDenseView, setIsDenseView] = React.useState<boolean>(false);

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

  const [isWorkstationsOpen, setIsWorkstationsOpen] = React.useState(false);
  const [isEstimatorOpen, setIsEstimatorOpen] = React.useState(false);
  const [routeOrder, setRouteOrder] = React.useState<ProductionOrderRow | null>(null);
  const [handoverOrder, setHandoverOrder] = React.useState<ProductionOrderRow | null>(null);
  const [costingOrderId, setCostingOrderId] = React.useState<string | null>(null);
  const [reprintPart, setReprintPart] = React.useState<any | null>(null);
  const [openingGroupOrderId, setOpeningGroupOrderId] = React.useState<string | null>(null);

  const handleOpenProjectGroup = async (orderId: string, existingChannelId?: string | null) => {
    if (existingChannelId) {
      window.location.assign(`/admin/chat?channel=${encodeURIComponent(existingChannelId)}`);
      return;
    }
    setOpeningGroupOrderId(orderId);
    try {
      const created = await ensureOrderProjectGroup(orderId);
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      window.location.assign(`/admin/chat?channel=${encodeURIComponent(created.channelId)}`);
    } catch (err: any) {
      toast({
        title: "خطا در باز کردن گروه پروژه",
        description: err?.message || "امکان ایجاد یا باز کردن گروه وجود ندارد.",
        variant: "destructive",
      });
    } finally {
      setOpeningGroupOrderId(null);
    }
  };

  const {
    data: matrixData,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery<ShopfloorMatrixResponse>({
    queryKey: ["shopfloor-matrix"],
    queryFn: getShopfloorMatrix,
    staleTime: 15_000,
    refetchInterval: 20_000,
  });

  const workstations = matrixData?.workstations || [];
  const matrix = (matrixData?.matrix || []) as ExtendedMatrixItem[];

  // فهرست کامل ایستگاه‌ها (همه ۱۵ ایستگاه استاندارد + ایستگاه‌های اختصاصی دستگاه)
  const unifiedStations = React.useMemo(() => {
    const byNorm = new Map<string, (typeof workstations)[number]>();
    for (const ws of workstations) {
      byNorm.set(normalizeWorkshopStationCode(ws.code), ws);
    }
    const list = WORKSHOP_STATION_REGISTRY.map((meta) => {
      const configured = byNorm.get(meta.code);
      return {
        id: configured?.id ?? meta.code,
        code: meta.code,
        name: configured?.name || meta.nameFa,
        assignedUserName: configured?.assignedUserName ?? null,
      };
    });
    const canonicalSet = new Set<string>(WORKSHOP_STATION_REGISTRY.map((m) => m.code));
    for (const ws of workstations) {
      const norm = normalizeWorkshopStationCode(ws.code);
      if (!canonicalSet.has(norm)) {
        list.push({
          id: ws.id,
          code: ws.code,
          name: ws.name,
          assignedUserName: ws.assignedUserName ?? null,
        });
      }
    }
    return list;
  }, [workstations]);

  const trackedOrder = React.useMemo(
    () =>
      activeOrderId
        ? matrix.find((item) => item.orderId === activeOrderId || item.orderCode === activeOrderId) ?? null
        : null,
    [matrix, activeOrderId],
  );
  const isTrackedOrderOf = (orderId: string, orderCode?: string) =>
    !!activeOrderId && (orderId === activeOrderId || (!!orderCode && orderCode === activeOrderId));

  const allCount = matrix.length;
  const delayedCount = React.useMemo(() => matrix.filter((m) => m.isDelayed).length, [matrix]);
  const cuttingEdgeCount = React.useMemo(
    () =>
      matrix.filter((m) =>
        ["SAW", "VENEER_PRESS", "EDGE", "GLUE"].includes(resolveEffectiveStage(m)),
      ).length,
    [matrix],
  );
  const qcReadyCount = React.useMemo(
    () =>
      matrix.filter((m) =>
        ["QC_PACK", "LOAD", "INST"].includes(resolveEffectiveStage(m)),
      ).length,
    [matrix],
  );
  const highPriorityCount = React.useMemo(
    () => matrix.filter((m) => (m.priority && m.priority >= 2) || m.isDelayed).length,
    [matrix],
  );

  const filteredOrders = React.useMemo(() => {
    return matrix.filter((item) => {
      const effectiveStage = resolveEffectiveStage(item);
      if (quickFilter === "DELAYED" && !item.isDelayed) return false;
      if (
        quickFilter === "CUTTING_EDGE" &&
        !["SAW", "VENEER_PRESS", "EDGE", "GLUE"].includes(effectiveStage)
      )
        return false;
      if (
        quickFilter === "QC_READY" &&
        !["QC_PACK", "LOAD", "INST"].includes(effectiveStage)
      )
        return false;
      if (
        quickFilter === "HIGH_PRIORITY" &&
        !(item.priority && item.priority >= 2) &&
        !item.isDelayed
      )
        return false;

      if (
        selectedStationFilter !== "ALL" &&
        effectiveStage !== normalizeWorkshopStationCode(selectedStationFilter)
      )
        return false;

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
    <div className="space-y-4 font-sans" dir="rtl">
      {/* ───────── دسترسی سریع مدیر کارگاه ───────── */}
      <section aria-label="دسترسی سریع مدیر کارگاه" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ProdCard
          interactive
          padding="md"
          onClick={() => onOpenNewOrder?.()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenNewOrder?.();
            }
          }}
          className={cn(!onOpenNewOrder && "pointer-events-none opacity-60")}
        >
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#007aff] text-white">
              <Plus className="size-5 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                ثبت سفارش جدید
              </div>
              <p className="mt-0.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                ثبت سفارش ساخت، قطعات برش و شروع کار
              </p>
            </div>
          </div>
        </ProdCard>

        <ProdCard
          interactive
          padding="md"
          onClick={() => onOpenTreeMap?.(activeOrderId || matrix[0]?.orderId || "")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenTreeMap?.(activeOrderId || matrix[0]?.orderId || "");
            }
          }}
        >
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#248a3d] text-white">
              <GitBranch className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                نمای درختی پیشرفت سفارش
              </div>
              <p className="mt-0.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                مشاهده مسیر ورق‌ها، شاخه‌های ساخت و تیم ایستگاه‌ها
              </p>
            </div>
          </div>
        </ProdCard>

        <ProdCard
          interactive
          padding="md"
          onClick={() => (onOpenWorkstations ? onOpenWorkstations() : setIsWorkstationsOpen(true))}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              if (onOpenWorkstations) onOpenWorkstations();
              else setIsWorkstationsOpen(true);
            }
          }}
        >
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-[#7c3aed] text-white">
              <Users className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                تیم ایستگاه‌ها و همکاری ساخت
              </div>
              <p className="mt-0.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                معرفی همکاران هر ایستگاه و تنظیم سهم همکاری
              </p>
            </div>
          </div>
        </ProdCard>
      </section>

      {pendingOrdersQuery.isError && (
        <ProdCard padding="sm" className="flex items-center gap-2 text-[13px] text-[#9c4500] dark:text-[#ffb340]">
          <AlertTriangle className="size-4 shrink-0" />
          <span>دریافت سفارش‌های منتظر شروع ناموفق بود.</span>
          <button
            type="button"
            onClick={() => pendingOrdersQuery.refetch()}
            className="font-semibold text-[#007aff] underline"
          >
            تلاش دوباره
          </button>
        </ProdCard>
      )}

      {/* ───────── سفارش‌های منتظر شروع تولید ───────── */}
      {pendingOrders.length > 0 && (
        <ProdCard padding="none" className="overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-[#f5f5f7] px-4 py-3 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-[#b25000]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                سفارش‌های منتظر شروع تولید
              </h2>
              <StatPill label="تعداد" value={toFa(pendingOrders.length)} tone="warning" />
            </div>
            <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              پس از تعیین مسیر ساخت و تأیید مشتری یا مجوز مدیر به اولین ایستگاه فرستاده می‌شود.
            </span>
          </header>

          {/* چیپ‌های فیلتر مرحله پذیرش سفارش */}
          <div
            role="group"
            aria-label="فیلتر مرحله سفارش‌های منتظر"
            className="flex flex-wrap items-center gap-1.5 border-b border-black/[0.06] bg-white px-4 py-2.5 dark:border-white/[0.08] dark:bg-[#1c1c1e]"
          >
            <button
              type="button"
              aria-pressed={pendingStageFilter === "ALL"}
              onClick={() => setPendingStageFilter("ALL")}
              className={pendingStageFilter === "ALL" ? controlBtnActive : controlBtn}
            >
              <span>همه</span>
              <span className="font-mono text-[12px] tabular-nums opacity-85">
                ({toFa(pendingOrders.length)})
              </span>
            </button>
            {PENDING_INTAKE_STAGES.map((st) => {
              const meta = getIntakeStageMeta(st);
              const count = pendingStageCounts[st] ?? 0;
              const isSelected = pendingStageFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setPendingStageFilter(st)}
                  className={isSelected ? controlBtnActive : controlBtn}
                >
                  <span>{meta.label}</span>
                  <span className="font-mono text-[12px] tabular-nums opacity-85">
                    ({toFa(count)})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {filteredPendingOrders.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <span>سفارشی در این مرحله منتظر نیست.</span>
                <button
                  type="button"
                  onClick={() => setPendingStageFilter("ALL")}
                  className={controlBtn}
                >
                  نمایش همه مراحل
                </button>
              </div>
            ) : (
              filteredPendingOrders.map((order) => {
                const stage = resolveOrderIntakeStage(order);
                const stageMeta = getIntakeStageMeta(stage);
                const stageActions = getIntakeStageActions(stage);
                const isManager = canRoleReleaseOrder(user?.role);
                const quoteExpired = Boolean(order.quoteExpired) || isQuoteExpired(order);

                return (
                  <div key={order.id} className="space-y-2.5 px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDossier(order.id)}
                            className="text-[14px] font-semibold text-[#1d1d1f] underline-offset-2 hover:text-[#007aff] hover:underline dark:text-white"
                          >
                            {order.projectTitle || order.code}
                          </button>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-[12px] border px-2.5 py-0.5 text-[12px] font-medium",
                              stageMeta.badgeClass,
                            )}
                          >
                            {stageMeta.label}
                          </span>
                          {quoteExpired && (
                            <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#d70015]/25 bg-[#d70015]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#b80012] dark:text-[#ff6961]">
                              <AlertTriangle className="size-3.5" />
                              {QUOTE_EXPIRED_LABEL}
                            </span>
                          )}
                          {(order.cncPendingApprovalCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#7c3aed]/25 bg-[#7c3aed]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#6d28d9] dark:text-[#c4b5fd]">
                              <Wrench className="size-3.5" />
                              تأیید فنی CNC: {toFa(order.cncPendingApprovalCount!)}
                            </span>
                          )}
                        </div>

                        <p className="font-mono text-[12px] tabular-nums text-[#6e6e73] dark:text-[#a1a1a6] flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>{order.code}</span>
                          <span>|</span>
                          <span className="font-sans text-[#1d1d1f] dark:text-white">
                            {order.customerName}
                          </span>
                          {order.salePrice != null && order.salePrice > 0 ? (
                            <span className="font-sans text-[#1d1d1f] dark:text-white">
                              · مبلغ: {money(order.salePrice)}
                            </span>
                          ) : null}
                          {order.depositRequired != null && order.depositRequired > 0 ? (
                            <span className="font-sans">
                              · بیعانه: {money(order.depositRequired)}
                            </span>
                          ) : null}
                          {!order.customRoute?.length ? (
                            <span className="font-sans text-[#9c4500] dark:text-[#ffb340]">
                              · در انتظار تعیین مسیر ساخت
                            </span>
                          ) : null}
                          {order.designPending ? (
                            <span className="font-sans text-[#9c4500] dark:text-[#ffb340]">
                              · در انتظار طراحی و اندازه
                            </span>
                          ) : null}
                          {(order.openShortageCount ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setShortageOrder({
                                  id: order.id,
                                  code: order.code,
                                  customerName: order.customerName,
                                  status: order.status ?? "DRAFT",
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-[12px] border border-[#d70015]/30 bg-[#d70015]/10 px-2.5 py-0.5 font-sans text-[12px] font-semibold text-[#b80012] transition-colors hover:bg-[#d70015]/15 dark:text-[#ff6961]"
                            >
                              <PackagePlus className="size-3.5" />
                              {toFa(order.openShortageCount!)} قلم کسری — تأمین و ورود به انبار
                            </button>
                          ) : null}
                        </p>
                      </div>

                      {/* حداکثر ۱ دکمه اصلی + ۲ دکمه فرعی در معرض دید، بقیه داخل «⋯ بیشتر» */}
                      <div className="flex flex-wrap items-center gap-2">
                        {isManager && stageActions.canRelease && (
                          <button
                            type="button"
                            onClick={() => setReleaseOrderId(order.id)}
                            disabled={!!order.designPending}
                            title={
                              order.designPending
                                ? "پیش از آزادسازی، طراحی و اندازه‌ها را تکمیل کنید"
                                : "شروع کار حتی با کسری مواد مجاز است"
                            }
                            className={cn(
                              controlBtnActive,
                              order.designPending && "pointer-events-none opacity-50",
                            )}
                          >
                            <UserCheck className="size-4" />
                            {order.designPending ? "در انتظار طراحی" : "شروع کار / آزادسازی"}
                          </button>
                        )}

                        {stageActions.canRecordMeasurement && (
                          <button
                            type="button"
                            onClick={() => setMeasurementOrder(order)}
                            className={controlBtn}
                          >
                            <Ruler className="size-4" />
                            ثبت اندازه‌گیری
                          </button>
                        )}

                        {stageActions.canQuote && (
                          <button
                            type="button"
                            onClick={() => setQuoteOrderTarget(order)}
                            className={controlBtn}
                          >
                            <FileSpreadsheet className="size-4" />
                            {stage === "QUOTED" ? "به‌روزرسانی پیش‌فاکتور" : "صدور پیش‌فاکتور"}
                          </button>
                        )}

                        {stageActions.canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmMutation.mutate(order.id)}
                            disabled={confirmMutation.isPending}
                            className={controlBtn}
                          >
                            <CheckCircle2 className="size-4 text-[#248a3d]" />
                            تأیید مشتری
                          </button>
                        )}

                        {(order.cncPendingApprovalCount ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => setCncApprovalOrder({ id: order.id, code: order.code })}
                            className={controlBtn}
                          >
                            <Wrench className="size-4 text-[#7c3aed]" />
                            تأیید فنی CNC
                          </button>
                        )}

                        {stageActions.canMarkLost && (
                          <button
                            type="button"
                            onClick={() => setLostOrder(order)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-[#d70015]/25 bg-white px-3 text-[13px] font-medium text-[#b80012] transition-colors hover:bg-[#d70015]/10 dark:border-[#d70015]/40 dark:bg-[#2c2c2e] dark:text-[#ff6961]"
                          >
                            <XCircle className="size-4" />
                            از دست رفته
                          </button>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button type="button" className={controlBtn} title="اقدامات بیشتر">
                              <MoreHorizontal className="size-4" />
                              <span>بیشتر</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="w-56 rounded-[14px] border-black/[0.08] text-[13px] dark:border-white/[0.12]"
                          >
                            <DropdownMenuItem
                              onClick={() => setPaymentOrderId(order.id)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <FileText className="size-4 text-[#6e6e73]" />
                              <span>قرارداد و ثبت دریافت</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                setRouteOrder(order as unknown as ProductionOrderRow)
                              }
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Compass className="size-4 text-[#6e6e73]" />
                              <span>بررسی مسیر ساخت</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                setShortageOrder({
                                  id: order.id,
                                  code: order.code,
                                  customerName: order.customerName,
                                  status: order.status ?? "DRAFT",
                                })
                              }
                              className="cursor-pointer gap-2 py-2"
                            >
                              <PackagePlus className="size-4 text-[#6e6e73]" />
                              <span>
                                {(order.openShortageCount ?? 0) > 0
                                  ? "تأمین کسری مواد"
                                  : "مواد اولیه و انبار"}
                              </span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ProdCard>
      )}

      <ProjectContractModal
        orderId={paymentOrderId}
        order={pendingOrders.find((o) => o.id === paymentOrderId) ?? null}
        open={!!paymentOrderId}
        onOpenChange={(open) => {
          if (!open) {
            setPaymentOrderId(null);
            pendingOrdersQuery.refetch();
            refetch();
          }
        }}
      />

      <OrderStageMeasurementDialog
        open={!!measurementOrder}
        onOpenChange={(open) => !open && setMeasurementOrder(null)}
        order={measurementOrder}
      />

      <OrderStageQuoteDialog
        open={!!quoteOrderTarget}
        onOpenChange={(open) => !open && setQuoteOrderTarget(null)}
        order={quoteOrderTarget}
      />

      <OrderStageLostDialog
        open={!!lostOrder}
        onOpenChange={(open) => !open && setLostOrder(null)}
        order={lostOrder}
      />

      <OrderStageReleaseDialog
        open={!!releaseOrder}
        onOpenChange={(open) => !open && setReleaseOrderId(null)}
        order={releaseOrder}
        workstations={workstations}
        onOpenRouteCustomizer={(ord) => setRouteOrder(ord as unknown as ProductionOrderRow)}
      />

      <OrderShortageProcurementDialog
        open={!!shortageOrder}
        onOpenChange={(open) => {
          if (!open) {
            setShortageOrder(null);
            pendingOrdersQuery.refetch();
            refetch();
          }
        }}
        orderId={shortageOrder?.id ?? null}
        orderCode={shortageOrder?.code}
        customerName={shortageOrder?.customerName}
        orderStatus={shortageOrder?.status}
        onSuccess={() => {
          pendingOrdersQuery.refetch();
          refetch();
        }}
      />

      {/* ───────── نوار ابزار و آمار خط تولید ───────── */}
      <ProdCard padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
              <ClipboardList className="size-4 text-[#007aff]" />
              سفارش‌های در جریان کارگاه
            </span>
            <StatPill label="سفارش" value={toFa(matrix.length)} tone="neutral" />
            <StatPill label="ایستگاه" value={toFa(unifiedStations.length)} tone="blue" />
            <StatPill
              label="تاخیر"
              value={toFa(delayedCount)}
              tone={delayedCount > 0 ? "warning" : "success"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/wood-industry/station" className={controlBtn}>
              <Tablet className="size-4" />
              تبلت ایستگاه کارگاه
            </Link>
            <button type="button" onClick={() => setIsEstimatorOpen(true)} className={controlBtn}>
              <Sparkles className="size-4" />
              تخمین ابعاد و پرتی
            </button>
            <button type="button" onClick={() => setIsWorkstationsOpen(true)} className={controlBtn}>
              <Layers className="size-4" />
              ایستگاه‌ها و همکاران
            </button>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isRefetching}
              aria-label="بروزرسانی داده‌ها"
              title="بروزرسانی داده‌ها"
              className={controlBtn}
            >
              <RefreshCw className={cn("size-4", isRefetching && "animate-spin")} />
            </button>
          </div>
        </div>

        {/* فیلترها و حالت نمایش */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            {onActiveOrderChange && (
              <label className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  سفارش فعال
                </span>
                <select
                  aria-label="انتخاب سفارش فعال برای ردیابی در خط تولید"
                  value={trackedOrder?.orderId ?? ""}
                  onChange={(event) => onActiveOrderChange(event.target.value)}
                  className={cn(selectClass, "max-w-[220px]")}
                >
                  <option value="">بدون انتخاب</option>
                  {matrix.map((item) => (
                    <option key={item.orderId} value={item.orderId}>
                      {item.orderCode} · {item.customerName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="relative">
              <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
              <Input
                aria-label="جستجو در سفارش‌ها"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی کد سفارش، مشتری یا پروژه..."
                className="h-10 w-60 rounded-[12px] border-black/[0.1] bg-white pe-9 text-[13px] dark:border-white/[0.14] dark:bg-[#2c2c2e]"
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
              <option value="CUTTING_EDGE">برش، پرس و نوار ({toFa(cuttingEdgeCount)})</option>
              <option value="QC_READY">کنترل کیفیت، بارگیری و نصب ({toFa(qcReadyCount)})</option>
              <option value="HIGH_PRIORITY">سفارش‌های فوری ({toFa(highPriorityCount)})</option>
            </select>

            <select
              aria-label="فیلتر ایستگاه خط تولید"
              value={selectedStationFilter}
              onChange={(e) => setSelectedStationFilter(e.target.value)}
              className={selectClass}
            >
              <option value="ALL">همه ایستگاه‌ها</option>
              {unifiedStations.map((st) => (
                <option key={st.id} value={st.code}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleDenseView}
              aria-pressed={isDenseView}
              title={isDenseView ? "خروج از نمای فشرده" : "نمای فشرده"}
              className={isDenseView ? controlBtnActive : controlBtn}
            >
              {isDenseView ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>

            <div className="flex items-center gap-1 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-1 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                aria-pressed={viewMode === "cards"}
                title="نمای کارتی"
                className={cn(
                  "flex size-8 items-center justify-center rounded-[10px] transition-colors",
                  viewMode === "cards"
                    ? "bg-[#007aff] text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("columns")}
                aria-pressed={viewMode === "columns"}
                title="نمای ستونی ایستگاه‌ها"
                className={cn(
                  "flex size-8 items-center justify-center rounded-[10px] transition-colors",
                  viewMode === "columns"
                    ? "bg-[#007aff] text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                <Columns className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </ProdCard>

      {/* ───────── حالت ۱: کارت‌های رهگیری گام‌به‌گام ───────── */}
      {viewMode === "cards" && (
        <div className="space-y-3">
          {isLoading ? (
            <ProdCard padding="lg" className="text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              در حال دریافت وضعیت زنده کارگاه...
            </ProdCard>
          ) : filteredOrders.length === 0 ? (
            <ProdEmptyState
              title={
                matrix.length === 0
                  ? "هنوز سفارشی در جریان تولید کارگاه نیست"
                  : "سفارشی با این فیلتر یافت نشد"
              }
              description={
                matrix.length === 0
                  ? "اولین سفارش ساخت را ثبت کنید تا مراحل ساخت آن از برش تا نصب پیگیری شود."
                  : "فیلترهای بالا را پاک کنید تا همه سفارش‌های در جریان نمایش داده شوند."
              }
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {matrix.length > 0 && (
                    <BigActionButton
                      variant="secondary"
                      onClick={() => {
                        setSearchQuery("");
                        setQuickFilter("ALL");
                        setSelectedStationFilter("ALL");
                      }}
                    >
                      پاک کردن فیلترها
                    </BigActionButton>
                  )}
                  {onOpenNewOrder && (
                    <BigActionButton variant="primary" onClick={onOpenNewOrder}>
                      <Plus className="size-4" />
                      ثبت سفارش جدید
                    </BigActionButton>
                  )}
                </div>
              }
            />
          ) : (
            filteredOrders.map((ord) => {
              const isTrackedOrder = isTrackedOrderOf(ord.orderId, ord.orderCode);
              const effectiveStage = resolveEffectiveStage(ord);
              const progressPct = resolveProgressPercent(ord);
              const currentStationInfo = workstations.find(
                (w) => normalizeWorkshopStationCode(w.code) === effectiveStage,
              );
              const currentIdx = ord.stationStatuses.findIndex(
                (s) =>
                  s.isCurrent ||
                  normalizeWorkshopStationCode(s.stationCode) === effectiveStage,
              );
              const nextStation =
                currentIdx !== -1
                  ? ord.stationStatuses
                      .slice(currentIdx + 1)
                      .find((s) => s.inRoute && !s.isCompleted)
                  : null;
              const stageMeta = getIntakeStageMeta(
                resolveOrderIntakeStage({
                  intakeStage: ord.intakeStage,
                  status: "IN_PROGRESS",
                  isProforma: ord.isProforma,
                }),
              );
              const quoteExpired = isQuoteExpired(ord);
              const piecesLabel =
                typeof ord.piecesTotal === "number" && ord.piecesTotal > 0
                  ? `${toFa(ord.piecesDone ?? 0)} از ${toFa(ord.piecesTotal)} قطعه`
                  : `${toFa(ord.totalParts)} قطعه`;

              const hasCncApproval = (ord.cncPendingApprovalCount ?? 0) > 0;
              // حداکثر ۲ دکمه فرعی کنار ۱ دکمه اصلی: اگر CNC لازم است + نقشه درختی، هر دو (۲ دکمه فرعی) نمایش داده می‌شوند؛ در غیر این صورت نقشه درختی + پرونده
              const showTreeBtn = Boolean(onOpenTreeMap);
              const showDossierBtn = !hasCncApproval && !showTreeBtn;

              return (
                <ProdCard
                  key={ord.orderId}
                  padding="none"
                  className={cn(
                    "overflow-hidden",
                    isTrackedOrder && "ring-2 ring-[#007aff]/35",
                    ord.isDelayed && "border-[#b25000]/45",
                  )}
                >
                  {/* نوار وضعیت جاری */}
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-[13px]",
                      ord.isDelayed
                        ? "border-[#b25000]/20 bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]"
                        : "border-black/[0.06] bg-[#f5f5f7] text-[#1d1d1f] dark:border-white/[0.08] dark:bg-[#2c2c2e] dark:text-white",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        ایستگاه کنونی:
                      </span>
                      <StationChip code={effectiveStage || "SAW"} size="sm" />
                      <ChevronLeft className="size-4 text-[#6e6e73]" />
                      <span className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        مرحله بعد:
                        <strong className="font-semibold text-[#1d1d1f] dark:text-white">
                          {nextStation
                            ? stationLabelFa(nextStation.stationCode)
                            : stationLabelFa("LOAD")}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isTrackedOrder && (
                        <span className="inline-flex items-center gap-1.5 rounded-[12px] bg-[#007aff] px-2.5 py-0.5 text-[12px] font-semibold text-white">
                          در حال کار
                        </span>
                      )}
                      {currentStationInfo?.assignedUserName && (
                        <span className="hidden items-center gap-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] sm:inline-flex">
                          <Compass className="size-3.5" />
                          همکار: {currentStationInfo.assignedUserName}
                        </span>
                      )}
                      {ord.isDelayed ? (
                        <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#b25000]/30 bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#9c4500] dark:bg-[#1c1c1e] dark:text-[#ffb340]">
                          <AlertTriangle className="size-3.5" />
                          تاخیر خط
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#248a3d]/25 bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#1d7232] dark:bg-[#1c1c1e] dark:text-[#4cd964]">
                          <CheckCircle2 className="size-3.5" />
                          طبق برنامه
                        </span>
                      )}
                      <span className="font-mono text-[13px] font-bold tabular-nums text-[#1d1d1f] dark:text-white">
                        {toFa(progressPct)}٪
                      </span>
                    </div>
                  </div>

                  <div className={cn("space-y-3", isDenseView ? "p-3" : "p-4")}>
                    {/* هویت سفارش */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="flex h-9 min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-black/[0.08] bg-[#f5f5f7] px-2 font-mono text-[12px] font-semibold tabular-nums text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white">
                          {ord.orderCode.split("-").slice(-1)[0]}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="font-mono text-[13px] font-semibold tabular-nums text-[#007aff] underline-offset-2 hover:underline"
                            >
                              {ord.orderCode}
                            </button>
                            <span className="truncate text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                              {ord.customerName}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center rounded-[12px] border px-2 py-0.5 text-[12px] font-medium",
                                stageMeta.badgeClass,
                              )}
                            >
                              {stageMeta.label}
                            </span>
                            {quoteExpired && (
                              <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#d70015]/25 bg-[#d70015]/10 px-2 py-0.5 text-[12px] font-medium text-[#b80012] dark:text-[#ff6961]">
                                <AlertTriangle className="size-3.5" />
                                {QUOTE_EXPIRED_LABEL}
                              </span>
                            )}
                            {ord.priority && ord.priority >= 2 && (
                              <span className="rounded-[12px] border border-[#d70015]/30 bg-[#d70015]/10 px-2 py-0.5 text-[12px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                                فوری
                              </span>
                            )}
                            {hasCncApproval && (
                              <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#7c3aed]/25 bg-[#7c3aed]/10 px-2 py-0.5 text-[12px] font-medium text-[#6d28d9] dark:text-[#c4b5fd]">
                                <Wrench className="size-3.5" />
                                تأیید فنی CNC: {toFa(ord.cncPendingApprovalCount!)}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            <span className="font-medium text-[#1d1d1f] dark:text-white">
                              {ord.projectTitle}
                            </span>
                            <span className="mx-1.5 opacity-50">|</span>
                            <span className="font-mono tabular-nums">{piecesLabel}</span>
                            {ord.dueDate && (
                              <>
                                <span className="mx-1.5 opacity-50">|</span>
                                تحویل:{" "}
                                <span className="font-mono tabular-nums text-[#1d1d1f] dark:text-white">
                                  {faDate(ord.dueDate)}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[13px] font-semibold tabular-nums text-[#1d1d1f] dark:text-white">
                          {toFa(progressPct)}٪
                        </span>
                        <Progress
                          value={progressPct}
                          className={cn(
                            "h-2 bg-black/[0.08] dark:bg-white/[0.12]",
                            isDenseView ? "w-20" : "w-24",
                          )}
                        />
                      </div>
                    </div>

                    {/* مسیر عبور قطعات */}
                    <div className="rounded-[12px] border border-black/[0.06] bg-[#f5f5f7] px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#2c2c2e]">
                      <div className="mb-2 flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        <span>مسیر ساخت در کارگاه</span>
                        <span>
                          {stationLabelFa(effectiveStage)} ·{" "}
                          {currentStationInfo?.assignedUserName || "همکار ایستگاه"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
                        {ord.stationStatuses.map((st, idx) => {
                          const isLast = idx === ord.stationStatuses.length - 1;
                          const normCode = normalizeWorkshopStationCode(st.stationCode);
                          const isCurrentStep =
                            st.isCurrent || normCode === effectiveStage;
                          const pieceCount = resolveStationPieceCount(ord, normCode);
                          const shortLabel = stationShortFa(normCode);

                          return (
                            <div
                              key={`${st.stationCode}-${idx}`}
                              className="flex shrink-0 items-center gap-1.5"
                            >
                              <div className="flex flex-col items-center gap-1">
                                {!st.inRoute ? (
                                  <div className="flex size-8 items-center justify-center rounded-full border border-dashed border-black/[0.14] font-mono text-[12px] text-[#6e6e73] dark:border-white/[0.2]">
                                    —
                                  </div>
                                ) : st.isCompleted ? (
                                  <div className="flex size-8 items-center justify-center rounded-full bg-[#248a3d] text-white">
                                    <Check className="size-4" />
                                  </div>
                                ) : isCurrentStep ? (
                                  <div className="flex size-8 items-center justify-center rounded-full bg-[#007aff] text-white ring-2 ring-[#007aff]/25">
                                    <Play className="ms-0.5 size-3.5 fill-current" />
                                  </div>
                                ) : (
                                  <div className="flex size-8 items-center justify-center rounded-full border border-black/[0.12] bg-white font-mono text-[12px] tabular-nums text-[#6e6e73] dark:border-white/[0.16] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]">
                                    {toFa(idx + 1)}
                                  </div>
                                )}
                                <span
                                  className={cn(
                                    "max-w-20 truncate text-center text-[12px]",
                                    !st.inRoute
                                      ? "text-[#6e6e73]/50 line-through"
                                      : st.isCompleted
                                        ? "font-medium text-[#248a3d] dark:text-[#4cd964]"
                                        : isCurrentStep
                                          ? "font-semibold text-[#007aff]"
                                          : "text-[#6e6e73] dark:text-[#a1a1a6]",
                                  )}
                                >
                                  {shortLabel}
                                  {pieceCount !== null && pieceCount > 0
                                    ? ` (${toFa(pieceCount)})`
                                    : ""}
                                </span>
                              </div>
                              {!isLast && (
                                <span
                                  className={cn(
                                    "h-px w-5",
                                    st.isCompleted
                                      ? "bg-[#248a3d]/50"
                                      : "bg-black/[0.1] dark:bg-white/[0.12]",
                                  )}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* اقدام‌های سفارش: حداکثر ۱ دکمه اصلی + ۲ دکمه فرعی + «⋯ بیشتر» */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                      <div className="flex flex-wrap items-center gap-2">
                        <BigActionButton
                          variant="primary"
                          onClick={() =>
                            setHandoverOrder({
                              id: ord.orderId,
                              code: ord.orderCode,
                              customerName: ord.customerName,
                              projectTitle: ord.projectTitle,
                              currentStage: effectiveStage,
                              customRoute: ord.customRoute,
                            } as any)
                          }
                        >
                          <ShieldCheck className="size-4" />
                          تأیید مرحله و تحویل به ایستگاه بعد
                        </BigActionButton>

                        {showTreeBtn && (
                          <button
                            type="button"
                            onClick={() => onOpenTreeMap?.(ord.orderId)}
                            className={controlBtn}
                          >
                            <GitBranch className="size-4 text-[#248a3d]" />
                            نقشه درختی
                          </button>
                        )}

                        {hasCncApproval && (
                          <button
                            type="button"
                            onClick={() =>
                              setCncApprovalOrder({ id: ord.orderId, code: ord.orderCode })
                            }
                            className={controlBtn}
                          >
                            <Wrench className="size-4 text-[#7c3aed]" />
                            تأیید فنی CNC
                          </button>
                        )}

                        {showDossierBtn && (
                          <button
                            type="button"
                            onClick={() => onOpenDossier(ord.orderId)}
                            className={controlBtn}
                          >
                            <FileText className="size-4 text-[#007aff]" />
                            پرونده سفارش
                          </button>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className={controlBtn}
                              title="سایر اقدامات سفارش"
                            >
                              <MoreHorizontal className="size-4" />
                              <span>بیشتر</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="w-56 rounded-[14px] border-black/[0.08] text-[13px] dark:border-white/[0.12]"
                          >
                            <DropdownMenuLabel className="font-mono text-[12px] font-medium tabular-nums text-[#6e6e73]">
                              {ord.orderCode}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />

                            <DropdownMenuItem
                              onClick={() =>
                                setRouteOrder({
                                  customRoute: ord.customRoute,
                                  id: ord.orderId,
                                  code: ord.orderCode,
                                  customerName: ord.customerName,
                                  projectTitle: ord.projectTitle,
                                  currentStage: effectiveStage,
                                } as any)
                              }
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Compass className="size-4 text-[#6e6e73]" />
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
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Printer className="size-4 text-[#6e6e73]" />
                              <span>چاپ مجدد بارکد</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => setCostingOrderId(ord.orderId)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <DollarSign className="size-4 text-[#6e6e73]" />
                              <span>بهای تمام‌شده و سود</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() =>
                                setSheetOrder({ id: ord.orderId, code: ord.orderCode })
                              }
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Boxes className="size-4 text-[#6e6e73]" />
                              <span>حواله و مصرف ورق</span>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />
                            {(ord.chatGroup?.channelId || isManager) && (
                              <DropdownMenuItem
                                disabled={openingGroupOrderId === ord.orderId}
                                onClick={() =>
                                  handleOpenProjectGroup(ord.orderId, ord.chatGroup?.channelId)
                                }
                                className="cursor-pointer gap-2 py-2"
                              >
                                <MessageSquare className="size-4 text-[#007aff]" />
                                <span>
                                  {ord.chatGroup?.channelId ? "گروه چت پروژه" : "ایجاد و ورود به گروه پروژه"}
                                </span>
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <FileText className="size-4 text-[#6e6e73]" />
                              <span>پرونده کامل سفارش</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      <span className="font-mono text-[12px] tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                        {toFa(ord.stationStatuses.filter((s) => s.isCompleted).length)}/
                        {toFa(ord.stationStatuses.filter((s) => s.inRoute).length)} ایستگاه
                        تکمیل‌شده
                      </span>
                    </div>
                  </div>
                </ProdCard>
              );
            })
          )}
        </div>
      )}

      {/* ───────── حالت ۲: ستون‌های ایستگاه (همه ۱۵ ایستگاه + دستگاه‌ها) ───────── */}
      {viewMode === "columns" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {unifiedStations.map((st) => {
            const normColCode = normalizeWorkshopStationCode(st.code);
            const stationOrders = filteredOrders.filter(
              (o) => resolveEffectiveStage(o) === normColCode,
            );
            const isActiveStation =
              !!trackedOrder && resolveEffectiveStage(trackedOrder) === normColCode;

            return (
              <ProdCard
                key={st.id}
                padding="sm"
                className={cn(
                  "flex flex-col gap-2.5",
                  isActiveStation && "border-[#007aff] ring-2 ring-[#007aff]/20",
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
                  <div className="min-w-0 space-y-1">
                    <StationChip code={st.code} size="sm" />
                    <p className="truncate text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      همکار: {st.assignedUserName || "عمومی"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      href={`/admin/wood-industry/station?station=${encodeURIComponent(normColCode)}&tab=history`}
                      title={`تاریخچه عبور از ${st.name}`}
                      className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-black/[0.08] bg-[#f5f5f7] px-2 text-[11.5px] font-semibold text-[#1d1d1f] transition-colors hover:border-[#007aff]/40 hover:text-[#007aff] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white"
                    >
                      <History className="size-3.5" />
                      <span>تاریخچه</span>
                    </Link>
                    <StatPill
                      label="کار"
                      value={toFa(stationOrders.length)}
                      tone={stationOrders.length > 0 ? "primary" : "neutral"}
                    />
                  </div>
                </div>

                <div className="max-h-[480px] flex-1 space-y-2 overflow-y-auto">
                  {stationOrders.length === 0 ? (
                    <div className="py-8 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      سفارشی در صف این ایستگاه نیست
                    </div>
                  ) : (
                    stationOrders.map((ord) => {
                      const isTrackedOrder = isTrackedOrderOf(ord.orderId, ord.orderCode);
                      const progressPct = resolveProgressPercent(ord);
                      const currentIdx = ord.stationStatuses.findIndex(
                        (s) =>
                          s.isCurrent ||
                          normalizeWorkshopStationCode(s.stationCode) === normColCode,
                      );
                      const nextStation =
                        currentIdx !== -1
                          ? ord.stationStatuses
                              .slice(currentIdx + 1)
                              .find((s) => s.inRoute && !s.isCompleted)
                          : null;

                      return (
                        <div
                          key={ord.orderId}
                          className={cn(
                            "space-y-2 rounded-[12px] border bg-[#f5f5f7] p-3 dark:bg-[#2c2c2e]",
                            isTrackedOrder && "border-[#007aff] ring-1 ring-[#007aff]/25",
                            ord.isDelayed
                              ? "border-[#b25000]/45"
                              : "border-black/[0.08] dark:border-white/[0.12]",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1 border-b border-black/[0.06] pb-1.5 text-[12px] dark:border-white/[0.08]">
                            <button
                              type="button"
                              onClick={() => onOpenDossier(ord.orderId)}
                              className="font-mono font-semibold tabular-nums text-[#007aff] underline-offset-2 hover:underline"
                            >
                              {ord.orderCode}
                            </button>
                            {ord.isDelayed ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#9c4500] dark:text-[#ffb340]">
                                <AlertTriangle className="size-3.5" />
                                تاخیر
                              </span>
                            ) : (
                              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                بعد:{" "}
                                {nextStation
                                  ? stationShortFa(nextStation.stationCode)
                                  : stationShortFa("LOAD")}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                              {ord.customerName}
                            </div>
                            <div className="truncate text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {ord.projectTitle}
                            </div>
                            {(ord.cncPendingApprovalCount ?? 0) > 0 && (
                              <span className="mt-1 inline-flex items-center gap-1 rounded-[10px] border border-[#7c3aed]/25 bg-[#7c3aed]/10 px-2 py-0.5 text-[12px] font-medium text-[#6d28d9] dark:text-[#c4b5fd]">
                                <Wrench className="size-3.5" />
                                تأیید فنی CNC: {toFa(ord.cncPendingApprovalCount!)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2 dark:border-white/[0.08]">
                            <span className="font-mono text-[12px] font-semibold tabular-nums text-[#1d1d1f] dark:text-white">
                              {toFa(progressPct)}٪
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setHandoverOrder({
                                    id: ord.orderId,
                                    code: ord.orderCode,
                                    customerName: ord.customerName,
                                    projectTitle: ord.projectTitle,
                                    currentStage: normColCode,
                                    customRoute: ord.customRoute,
                                  } as any)
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-[10px] bg-[#007aff] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0066d6]"
                              >
                                <ShieldCheck className="size-3.5" />
                                تحویل
                              </button>

                              {onOpenTreeMap && (
                                <button
                                  type="button"
                                  onClick={() => onOpenTreeMap(ord.orderId)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-[10px] border border-black/[0.1] bg-white px-2.5 text-[12px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                                >
                                  <GitBranch className="size-3.5 text-[#248a3d]" />
                                  درختی
                                </button>
                              )}

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className="inline-flex min-h-[34px] items-center justify-center rounded-[10px] border border-black/[0.1] bg-white px-2 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]"
                                    title="بیشتر"
                                  >
                                    <MoreHorizontal className="size-4" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-48 rounded-[14px] text-[13px]">
                                  {(ord.cncPendingApprovalCount ?? 0) > 0 && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setCncApprovalOrder({
                                          id: ord.orderId,
                                          code: ord.orderCode,
                                        })
                                      }
                                      className="cursor-pointer gap-2 py-2"
                                    >
                                      <Wrench className="size-4 text-[#7c3aed]" />
                                      <span>تأیید فنی CNC</span>
                                    </DropdownMenuItem>
                                  )}
                                  <DropdownMenuItem
                                    onClick={() =>
                                      setSheetOrder({ id: ord.orderId, code: ord.orderCode })
                                    }
                                    className="cursor-pointer gap-2 py-2"
                                  >
                                    <Boxes className="size-4 text-[#6e6e73]" />
                                    <span>حواله و مصرف ورق</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => onOpenDossier(ord.orderId)}
                                    className="cursor-pointer gap-2 py-2"
                                  >
                                    <FileText className="size-4 text-[#6e6e73]" />
                                    <span>پرونده سفارش</span>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </ProdCard>
            );
          })}
        </div>
      )}

      {/* ───────── مودال‌ها و پنجره‌های فرآیند ───────── */}
      <WorkstationsManagementDialog
        open={isWorkstationsOpen}
        onOpenChange={setIsWorkstationsOpen}
        initialOrderId={activeOrderId || matrix[0]?.orderId || null}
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

      <CncApprovalDialog
        open={!!cncApprovalOrder}
        onOpenChange={(op) => !op && setCncApprovalOrder(null)}
        orderId={cncApprovalOrder?.id ?? null}
        orderCode={cncApprovalOrder?.code}
        onApproved={() => refetch()}
      />
    </div>
  );
}
