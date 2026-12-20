"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  GitBranch,
  Layers,
  LayoutGrid,
  PackageCheck,
  RotateCcw,
  Search,
  Sparkles,
  User,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LIVE_ORDERS,
  PENDING_INTAKE_ORDERS,
  WORKSHOP_STATIONS,
  formatTomanFa,
  toFaDigits,
  type LiveOrderItem,
  type OrderSheetPiece,
  type PendingIntakeOrder,
  type PieceWorkState,
  type StationTone,
  type WorkshopStationCode,
} from "../../_data/bakeoff-data";

type WorkshopViewMode = "board" | "treemap";
type QuickFilter = "all" | "delayed" | "qc_ready" | "high_priority";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: "success" | "info";
}

const TONE_DOT: Record<StationTone, string> = {
  blue: "bg-blue-500",
  amber: "bg-amber-500",
  cyan: "bg-cyan-500",
  violet: "bg-violet-500",
  slate: "bg-slate-400",
  teal: "bg-teal-500",
  rose: "bg-rose-500",
  green: "bg-emerald-500",
};

const TONE_SUBTLE_BG: Record<StationTone, string> = {
  blue: "bg-blue-500/8 text-blue-700 dark:text-blue-300 ring-blue-500/20",
  amber: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/20",
  cyan: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 ring-cyan-500/20",
  violet: "bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/20",
  slate: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 ring-zinc-500/20",
  teal: "bg-teal-500/10 text-teal-700 dark:text-teal-300 ring-teal-500/20",
  rose: "bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-rose-500/20",
  green: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20",
};

const WORK_STATE_META: Record<
  PieceWorkState,
  { labelFa: string; pillClass: string; barClass: string; dotClass: string }
> = {
  done: {
    labelFa: "تکمیل‌شده",
    pillClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20",
    barClass: "bg-emerald-500",
    dotClass: "bg-emerald-500",
  },
  in_progress: {
    labelFa: "در حال اجرا",
    pillClass: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/20",
    barClass: "bg-sky-500",
    dotClass: "bg-sky-500",
  },
  pending: {
    labelFa: "در صف انتظار",
    pillClass: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-zinc-500/20",
    barClass: "bg-zinc-400 dark:bg-zinc-600",
    dotClass: "bg-zinc-400",
  },
  defective: {
    labelFa: "دارای ایراد",
    pillClass: "bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-rose-500/25",
    barClass: "bg-rose-500",
    dotClass: "bg-rose-500",
  },
};

const STATION_MAP = new Map(WORKSHOP_STATIONS.map((s) => [s.code, s]));

function getNextStationCode(current: WorkshopStationCode): WorkshopStationCode | null {
  const meta = STATION_MAP.get(current);
  if (!meta) return null;
  const next = WORKSHOP_STATIONS.find((s) => s.order === meta.order + 1);
  return next ? next.code : null;
}

export function EmilLiveWorkshop() {
  const [viewMode, setViewMode] = useState<WorkshopViewMode>("board");
  const [orders, setOrders] = useState<LiveOrderItem[]>(() => LIVE_ORDERS);
  const [pendingOrders, setPendingOrders] = useState<PendingIntakeOrder[]>(
    () => PENDING_INTAKE_ORDERS
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string>(LIVE_ORDERS[0]?.id ?? "");
  const [selectedStationFilter, setSelectedStationFilter] = useState<WorkshopStationCode | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [intakeOpen, setIntakeOpen] = useState(true);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(
    LIVE_ORDERS[0]?.sheets[0]?.pieces[1]?.id ?? null
  );
  const [pieceStateFilter, setPieceStateFilter] = useState<PieceWorkState | "all">("all");
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [toastHovered, setToastHovered] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const showToast = (title: string, description?: string, tone: "success" | "info" = "success") => {
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, title, description, tone }));
  };

  useEffect(() => {
    if (!toast || toastHovered) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toast, toastHovered]);

  const filterCounts = useMemo(() => {
    return {
      all: orders.length,
      delayed: orders.filter((o) => o.delayed).length,
      qc_ready: orders.filter(
        (o) => o.currentStage === "QC_PACK" || (o.stationPieceCounts.QC_PACK ?? 0) > 0
      ).length,
      high_priority: orders.filter((o) => o.priority === "HIGH").length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (quickFilter === "delayed" && !order.delayed) return false;
      if (
        quickFilter === "qc_ready" &&
        order.currentStage !== "QC_PACK" &&
        (order.stationPieceCounts.QC_PACK ?? 0) === 0
      ) {
        return false;
      }
      if (quickFilter === "high_priority" && order.priority !== "HIGH") return false;
      if (
        selectedStationFilter &&
        order.currentStage !== selectedStationFilter &&
        (order.stationPieceCounts[selectedStationFilter] ?? 0) === 0
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${order.code} ${order.projectTitle} ${order.customerName} ${order.operatorName} ${order.productSummary}`.toLowerCase();
      return hay.includes(q);
    });
  }, [orders, quickFilter, selectedStationFilter, searchQuery]);

  const selectedOrder = useMemo(() => {
    return (
      orders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      orders[0] ??
      null
    );
  }, [orders, filteredOrders, selectedOrderId]);

  const stationLiveTotals = useMemo(() => {
    const totals: Partial<Record<WorkshopStationCode, number>> = {};
    for (const station of WORKSHOP_STATIONS) {
      let sum = 0;
      for (const order of orders) {
        sum += order.stationPieceCounts[station.code] ?? 0;
      }
      totals[station.code] = sum > 0 ? sum : station.activePiecesCount;
    }
    return totals;
  }, [orders]);

  const selectedOrderPieces = useMemo(() => {
    if (!selectedOrder) return [];
    const list: Array<{ sheetCode: string; materialName: string; piece: OrderSheetPiece }> = [];
    for (const sheet of selectedOrder.sheets) {
      for (const piece of sheet.pieces) {
        list.push({
          sheetCode: sheet.sheetCode,
          materialName: sheet.materialName,
          piece,
        });
      }
    }
    return list;
  }, [selectedOrder]);

  const selectedPieceEntry = useMemo(() => {
    if (selectedOrderPieces.length === 0) return null;
    return (
      selectedOrderPieces.find((entry) => entry.piece.id === selectedPieceId) ??
      selectedOrderPieces[0] ??
      null
    );
  }, [selectedOrderPieces, selectedPieceId]);

  const handleSelectOrder = (order: LiveOrderItem) => {
    setSelectedOrderId(order.id);
    const firstPiece = order.sheets[0]?.pieces[0];
    setSelectedPieceId(firstPiece?.id ?? null);
  };

  const handleAdvanceStation = (order: LiveOrderItem) => {
    const nextCode = getNextStationCode(order.currentStage);
    const currentMeta = STATION_MAP.get(order.currentStage);
    const nextMeta = nextCode ? STATION_MAP.get(nextCode) : null;

    setOrders((prev) =>
      prev.map((item) => {
        if (item.id !== order.id) return item;
        const nextDone = Math.min(item.piecesTotal, item.piecesDone + Math.max(2, Math.round(item.piecesTotal * 0.14)));
        const nextPercent = Math.min(100, Math.round((nextDone / item.piecesTotal) * 100));
        const nextStage = nextCode ?? item.currentStage;
        const updatedCounts = { ...item.stationPieceCounts };
        const currentCount = updatedCounts[item.currentStage] ?? 0;
        if (nextCode && currentCount > 0) {
          const moved = Math.max(1, Math.ceil(currentCount / 2));
          updatedCounts[item.currentStage] = Math.max(0, currentCount - moved);
          updatedCounts[nextCode] = (updatedCounts[nextCode] ?? 0) + moved;
        }
        return {
          ...item,
          currentStage: nextStage,
          piecesDone: nextDone,
          progressPercent: nextPercent,
          delayed: nextCode ? false : item.delayed,
          delayReasonFa: nextCode ? undefined : item.delayReasonFa,
          stationPieceCounts: updatedCounts,
        };
      })
    );

    if (nextMeta && currentMeta) {
      showToast(
        `تحویل به ایستگاه ${nextMeta.nameFa} ثبت شد`,
        `سفارش ${order.code} از ${currentMeta.shortFa} به ${nextMeta.shortFa} منتقل شد.`
      );
    } else {
      showToast(`کنترل نهایی ${order.code} به‌روزرسانی شد`, "تعداد قطعات تکمیل‌شده افزایش یافت.");
    }
  };

  const handleReleasePendingOrder = (pending: PendingIntakeOrder) => {
    const newOrder: LiveOrderItem = {
      id: `ord-rel-${pending.id}`,
      code: pending.code,
      projectTitle: pending.projectTitle,
      customerName: pending.customerName,
      productSummary: "آزادسازی شده از صف پیش‌تولید — آماده برش و کدگذاری",
      currentStage: "SAW",
      operatorName: "رضا نوروزی",
      dueDateFa: "۱۴۰۵/۱۰/۱۰",
      delayed: false,
      priority: pending.stageCode === "READY_RELEASE" ? "HIGH" : "NORMAL",
      piecesTotal: pending.piecesEstimate,
      piecesDone: 0,
      progressPercent: 4,
      stationPieceCounts: {
        SAW: pending.piecesEstimate,
      },
      sheets: [
        {
          sheetId: `sh-rel-${pending.id}`,
          sheetCode: "SH-01",
          materialName: "ام‌دی‌اف خام ۱۸ میل آرین‌سینا",
          dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
          pieces: [
            {
              id: `p-rel-${pending.id}-1`,
              code: "REL-01",
              nameFa: "قطعات اولیه چیدمان برش",
              lengthMm: 2100,
              widthMm: 580,
              thicknessMm: 18,
              qty: Math.max(2, Math.round(pending.piecesEstimate / 4)),
              edgeBands: "۲ طرف ۲ میل",
              hasCnc: pending.stageCode === "CNC_APPROVAL",
              currentStation: "SAW",
              workState: "in_progress",
            },
          ],
        },
      ],
    };

    setPendingOrders((prev) => prev.filter((item) => item.id !== pending.id));
    setOrders((prev) => [newOrder, ...prev]);
    setSelectedOrderId(newOrder.id);
    setSelectedPieceId(newOrder.sheets[0]?.pieces[0]?.id ?? null);
    setSelectedStationFilter(null);
    setQuickFilter("all");
    showToast(
      `سفارش ${pending.code} به کارگاه آزادسازی شد`,
      `${toFaDigits(pending.piecesEstimate)} قطعه وارد صف ایستگاه برش ورق شد.`
    );
  };

  const handleUpdatePieceState = (
    orderId: string,
    pieceId: string,
    nextState: PieceWorkState,
    customToastTitle?: string
  ) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        let doneDelta = 0;
        const nextSheets = order.sheets.map((sheet) => ({
          ...sheet,
          pieces: sheet.pieces.map((p) => {
            if (p.id !== pieceId) return p;
            if (p.workState !== "done" && nextState === "done") doneDelta = p.qty;
            if (p.workState === "done" && nextState !== "done") doneDelta = -p.qty;
            return {
              ...p,
              workState: nextState,
              defectReasonFa: nextState === "defective" ? p.defectReasonFa : undefined,
            };
          }),
        }));
        const piecesDone = Math.max(0, Math.min(order.piecesTotal, order.piecesDone + doneDelta));
        const progressPercent = Math.round((piecesDone / order.piecesTotal) * 100);
        return {
          ...order,
          sheets: nextSheets,
          piecesDone,
          progressPercent,
        };
      })
    );
    showToast(
      customToastTitle ?? `وضعیت قطعه به «${WORK_STATE_META[nextState].labelFa}» تغییر یافت`
    );
  };

  const handleResetDemo = () => {
    setOrders(LIVE_ORDERS);
    setPendingOrders(PENDING_INTAKE_ORDERS);
    setSelectedOrderId(LIVE_ORDERS[0]?.id ?? "");
    setSelectedPieceId(LIVE_ORDERS[0]?.sheets[0]?.pieces[1]?.id ?? null);
    setSelectedStationFilter(null);
    setQuickFilter("all");
    setSearchQuery("");
    showToast("داده‌های کارگاه بازنشانی شد", undefined, "info");
  };

  const totalWorkshopPieces = useMemo(
    () => orders.reduce((acc, o) => acc + o.piecesTotal, 0),
    [orders]
  );
  const totalWorkshopDone = useMemo(
    () => orders.reduce((acc, o) => acc + o.piecesDone, 0),
    [orders]
  );

  return (
    <div
      dir="rtl"
      className="emil-workshop relative w-full space-y-5 text-zinc-900 dark:text-zinc-100 antialiased"
    >
      <style>{`
        .emil-workshop {
          --emil-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
          --emil-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
        }
        .emil-num {
          font-variant-numeric: tabular-nums;
        }
        .emil-press {
          transition: transform 150ms var(--emil-ease-out), background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
        }
        .emil-press:active {
          transform: scale(0.98);
        }
        .emil-clip-tabs {
          transition: clip-path 240ms var(--emil-ease-in-out);
        }
        .emil-collapse {
          display: grid;
          grid-template-rows: 0fr;
          opacity: 0;
          transition: grid-template-rows 200ms var(--emil-ease-out), opacity 180ms var(--emil-ease-out);
        }
        .emil-collapse[data-open="true"] {
          grid-template-rows: 1fr;
          opacity: 1;
        }
        .emil-collapse-inner {
          overflow: hidden;
        }
        .emil-toast {
          opacity: 1;
          transform: translateY(0) scale(1);
          transition: opacity 400ms ease, transform 400ms ease;
        }
        @starting-style {
          .emil-toast {
            opacity: 0;
            transform: translateY(14px) scale(0.97);
          }
        }
        @media (hover: hover) and (pointer: fine) {
          .emil-hover-card {
            transition: background-color 150ms ease, box-shadow 160ms var(--emil-ease-out), transform 160ms var(--emil-ease-out);
          }
          .emil-hover-card:hover {
            background-color: rgb(244 244 245 / 0.72);
          }
          .dark .emil-hover-card:hover {
            background-color: rgb(39 39 42 / 0.55);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .emil-press:active {
            transform: none;
          }
          .emil-clip-tabs {
            transition: opacity 150ms ease;
          }
          .emil-collapse {
            transition: opacity 150ms ease;
          }
          .emil-toast {
            transition: opacity 200ms ease;
            transform: none;
          }
        }
      `}</style>

      {/* Top Header & Segmented View Switcher */}
      <header className="flex flex-col gap-4 rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-4 sm:p-5 ring-1 ring-black/[0.07] dark:ring-white/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                خط تولید فعال
              </span>
              <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-zinc-950 dark:text-zinc-50">
                کارگاه زنده و رهگیری ایستگاهی کاردو
              </h2>
            </div>
            <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 max-w-[65ch]">
              پایش لحظه‌ای جریان قطعات در ۱۰ ایستگاه تولید، کشف گلوگاه‌ها و کنترل درختی ورق‌ها
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Compact Live Telemetry Pills */}
            <div className="hidden sm:flex items-center gap-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 px-3 py-1.5 ring-1 ring-black/[0.06] dark:ring-white/[0.07] text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-500 dark:text-zinc-400">سفارش فعال:</span>
                <span className="emil-num font-semibold text-zinc-900 dark:text-zinc-100">
                  {toFaDigits(orders.length)}
                </span>
              </div>
              <span className="h-3 w-px bg-zinc-200 dark:bg-zinc-700" />
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-500 dark:text-zinc-400">پیشرفت قطعات:</span>
                <span className="emil-num font-semibold text-zinc-900 dark:text-zinc-100">
                  {toFaDigits(totalWorkshopDone)} / {toFaDigits(totalWorkshopPieces)}
                </span>
              </div>
            </div>

            {/* Emil Clip-Path Segmented Control */}
            <div
              role="tablist"
              aria-label="نمای کارگاه"
              className="relative grid grid-cols-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 p-1 ring-1 ring-black/[0.06] dark:ring-white/[0.08] select-none"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "board"}
                onClick={() => setViewMode("board")}
                className="emil-press relative z-10 flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span>تابلوی زنده مراحل</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "treemap"}
                onClick={() => setViewMode("treemap")}
                className="emil-press relative z-10 flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                <GitBranch className="h-3.5 w-3.5 shrink-0" />
                <span>نقشه درختی سفارش</span>
              </button>

              {/* Clipped Active Layer (Emil RECIPES.md tab indicator) */}
              <div
                aria-hidden="true"
                className="emil-clip-tabs pointer-events-none absolute inset-1 z-20 grid grid-cols-2 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
                style={{
                  clipPath:
                    viewMode === "board" ? "inset(0 0 0 50% round 8px)" : "inset(0 50% 0 0 round 8px)",
                }}
              >
                <div className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium">
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>تابلوی زنده مراحل</span>
                </div>
                <div className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium">
                  <GitBranch className="h-3.5 w-3.5 shrink-0" />
                  <span>نقشه درختی سفارش</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              title="بازنشانی وضعیت کارگاه"
              className="emil-press inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.08] dark:ring-white/[0.1] hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">بازنشانی</span>
            </button>
          </div>
        </div>

        {/* Search & Quick Filter Bar */}
        <div className="flex flex-col gap-3 pt-1 border-t border-black/[0.05] dark:border-white/[0.06] md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو کد سفارش، پروژه، مشتری یا اپراتور..."
              className="w-full rounded-xl bg-zinc-50/90 dark:bg-zinc-900/70 py-2 pr-9 pl-8 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 ring-1 ring-black/[0.07] dark:ring-white/[0.08] focus:outline-none focus:ring-2 focus:ring-[#38B2AC]/60 transition-[box-shadow,background-color] duration-150"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="پاک کردن جستجو"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                className="emil-press absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "همه", count: filterCounts.all },
                { id: "delayed", label: "دارای تاخیر", count: filterCounts.delayed },
                { id: "qc_ready", label: "آماده QC", count: filterCounts.qc_ready },
                { id: "high_priority", label: "اولویت بالا", count: filterCounts.high_priority },
              ] as const
            ).map((chip) => {
              const active = quickFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setQuickFilter(chip.id)}
                  className={cn(
                    "emil-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer",
                    active
                      ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-[0_1px_2px_rgba(0,0,0,0.1)]"
                      : "bg-zinc-100/70 dark:bg-zinc-900/60 text-zinc-600 dark:text-zinc-400 ring-1 ring-black/[0.06] dark:ring-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100"
                  )}
                >
                  <span>{chip.label}</span>
                  <span
                    className={cn(
                      "emil-num rounded-full px-1.5 py-0.2 text-[10px]",
                      active
                        ? "bg-white/15 dark:bg-black/15 text-current"
                        : "bg-black/[0.05] dark:bg-white/[0.08] text-zinc-500 dark:text-zinc-400"
                    )}
                  >
                    {toFaDigits(chip.count)}
                  </span>
                </button>
              );
            })}
            {selectedStationFilter && (
              <button
                type="button"
                onClick={() => setSelectedStationFilter(null)}
                className="emil-press inline-flex items-center gap-1 rounded-full bg-[#38B2AC]/12 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 ring-1 ring-[#38B2AC]/30 cursor-pointer"
              >
                <span>ایستگاه: {STATION_MAP.get(selectedStationFilter)?.shortFa}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area: Live Stage Board OR Order TreeMap */}
      {viewMode === "board" ? (
        <div className="space-y-5">
          {/* 10-Station Production Pipeline Strip */}
          <section className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-3.5 ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <Layers className="h-3.5 w-3.5 text-zinc-400" />
                <span>جریان ۱۰ ایستگاه کارگاه</span>
                <span className="text-[11px] font-normal text-zinc-400">
                  (برای فیلتر روی ایستگاه کلیک کنید)
                </span>
              </div>
              {selectedStationFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedStationFilter(null)}
                  className="emil-press text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                >
                  نمایش همه ایستگاه‌ها
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 xl:grid-cols-10">
              {WORKSHOP_STATIONS.map((station) => {
                const isSelected = selectedStationFilter === station.code;
                const isCurrentOfSelectedOrder = selectedOrder?.currentStage === station.code;
                const activeCount = stationLiveTotals[station.code] ?? station.activePiecesCount;

                return (
                  <button
                    key={station.code}
                    type="button"
                    onClick={() =>
                      setSelectedStationFilter((prev) =>
                        prev === station.code ? null : station.code
                      )
                    }
                    className={cn(
                      "emil-press emil-hover-card group relative flex flex-col justify-between rounded-xl p-2.5 text-right cursor-pointer",
                      isSelected
                        ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 ring-1 ring-zinc-900 dark:ring-zinc-100 shadow-xs"
                        : isCurrentOfSelectedOrder
                        ? "bg-[#38B2AC]/[0.07] dark:bg-[#38B2AC]/10 ring-1 ring-[#38B2AC]/40"
                        : "bg-zinc-50/70 dark:bg-zinc-900/50 ring-1 ring-black/[0.05] dark:ring-white/[0.06]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          "emil-num text-[10px] font-medium",
                          isSelected ? "text-white/70 dark:text-zinc-600" : "text-zinc-400"
                        )}
                      >
                        {toFaDigits(station.order)}
                      </span>
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full shrink-0",
                          TONE_DOT[station.tone]
                        )}
                      />
                    </div>
                    <div className="mt-1.5 text-[12px] font-medium leading-snug truncate">
                      {station.shortFa}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10px]">
                      <span
                        className={cn(
                          "emil-num font-semibold",
                          isSelected
                            ? "text-white dark:text-zinc-950"
                            : "text-zinc-700 dark:text-zinc-300"
                        )}
                      >
                        {toFaDigits(activeCount)} قطعه
                      </span>
                      <span
                        className={cn(
                          "emil-num",
                          isSelected ? "text-white/75 dark:text-zinc-600" : "text-zinc-400"
                        )}
                      >
                        {toFaDigits(station.operatorCount)} نفر
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Split Workspace: Order List + Sticky Inspector */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
            {/* Orders List */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between px-1 text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  سفارش‌های در جریان ({toFaDigits(filteredOrders.length)})
                </span>
                <span>مرتب‌سازی: اولویت و تاخیر</span>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-10 text-center ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    سفارشی با این فیلتر یافت نشد
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    عبارت جستجو یا فیلتر ایستگاه را تغییر دهید.
                  </p>
                </div>
              ) : (
                filteredOrders.map((order) => {
                  const isSelected = selectedOrder?.id === order.id;
                  const stageMeta = STATION_MAP.get(order.currentStage);

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => handleSelectOrder(order)}
                      className={cn(
                        "emil-press emil-hover-card w-full rounded-2xl p-4 text-right cursor-pointer",
                        isSelected
                          ? "bg-white dark:bg-zinc-950 ring-2 ring-zinc-900 dark:ring-zinc-200 shadow-[0_6px_20px_rgba(0,0,0,0.06)]"
                          : "bg-white/90 dark:bg-zinc-950/75 ring-1 ring-black/[0.07] dark:ring-white/[0.08]"
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="emil-num font-mono text-xs font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                              {order.code}
                            </span>
                            {order.priority === "HIGH" && (
                              <span className="inline-flex items-center rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25">
                                اولویت بالا
                              </span>
                            )}
                            {order.delayed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/25">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                تاخیر
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {order.projectTitle}
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {order.customerName} · {order.productSummary}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {stageMeta && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1",
                                TONE_SUBTLE_BG[stageMeta.tone]
                              )}
                            >
                              <span className={cn("h-1.5 w-1.5 rounded-full", TONE_DOT[stageMeta.tone])} />
                              {stageMeta.nameFa}
                            </span>
                          )}
                          <span className="emil-num text-[11px] text-zinc-400">
                            تحویل {order.dueDateFa}
                          </span>
                        </div>
                      </div>

                      {/* Progress + Operator Footer */}
                      <div className="mt-3.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-3 text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3 w-3 shrink-0" />
                              {order.operatorName}
                            </span>
                            <span className="emil-num">
                              {toFaDigits(order.piecesDone)} از {toFaDigits(order.piecesTotal)} قطعه
                            </span>
                          </div>
                          <span className="emil-num font-semibold text-zinc-800 dark:text-zinc-200">
                            {toFaDigits(order.progressPercent)}٪
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800/80">
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                              order.delayed ? "bg-rose-500" : "bg-[#38B2AC]"
                            )}
                            style={{ width: `${order.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Order Inspector */}
            <aside className="lg:col-span-5 lg:sticky lg:top-4">
              {selectedOrder ? (
                <div className="rounded-2xl bg-white dark:bg-zinc-950 p-5 ring-1 ring-black/[0.08] dark:ring-white/[0.09] shadow-[0_8px_24px_rgba(0,0,0,0.05)] space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="emil-num font-mono text-xs font-semibold text-zinc-500">
                          {selectedOrder.code}
                        </span>
                        <span className="text-zinc-300 dark:text-zinc-700">/</span>
                        <span className="text-xs text-zinc-500">{selectedOrder.customerName}</span>
                      </div>
                      <h3 className="text-base font-semibold tracking-[-0.015em] text-zinc-950 dark:text-zinc-50">
                        {selectedOrder.projectTitle}
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {selectedOrder.productSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewMode("treemap")}
                      className="emil-press shrink-0 inline-flex items-center gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 ring-1 ring-black/[0.06] dark:ring-white/[0.08] cursor-pointer"
                    >
                      <GitBranch className="h-3 w-3" />
                      <span>درختی</span>
                    </button>
                  </div>

                  {/* Operator & Due Date Grid */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-zinc-50/90 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] text-xs">
                    <div>
                      <div className="text-[10px] text-zinc-400">اپراتور فعلی</div>
                      <div className="mt-0.5 font-medium text-zinc-800 dark:text-zinc-200 truncate">
                        {selectedOrder.operatorName}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-400">موعد تحویل</div>
                      <div className="emil-num mt-0.5 font-medium text-zinc-800 dark:text-zinc-200">
                        {selectedOrder.dueDateFa}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-400">تکمیل کل</div>
                      <div className="emil-num mt-0.5 font-semibold text-zinc-900 dark:text-zinc-100">
                        {toFaDigits(selectedOrder.piecesDone)}/{toFaDigits(selectedOrder.piecesTotal)} قطعه
                      </div>
                    </div>
                  </div>

                  {/* Delay Notice */}
                  {selectedOrder.delayed && selectedOrder.delayReasonFa && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/[0.07] p-3 text-xs text-rose-800 dark:text-rose-200 ring-1 ring-rose-500/20">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <div className="space-y-0.5">
                        <div className="font-semibold">اعلان تاخیر ایستگاهی</div>
                        <p className="text-[11px] leading-relaxed opacity-90">
                          {selectedOrder.delayReasonFa}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Station Breakdown */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        توزیع قطعات در ایستگاه‌ها
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        ایستگاه فعال: {STATION_MAP.get(selectedOrder.currentStage)?.shortFa}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {WORKSHOP_STATIONS.map((station) => {
                        const count = selectedOrder.stationPieceCounts[station.code] ?? 0;
                        const isCurrent = selectedOrder.currentStage === station.code;
                        if (count === 0 && !isCurrent) return null;
                        const ratio = Math.min(
                          100,
                          Math.round((count / Math.max(1, selectedOrder.piecesTotal)) * 100)
                        );
                        return (
                          <div
                            key={station.code}
                            className={cn(
                              "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs",
                              isCurrent
                                ? "bg-[#38B2AC]/[0.08] ring-1 ring-[#38B2AC]/30"
                                : "bg-zinc-50/70 dark:bg-zinc-900/50 ring-1 ring-black/[0.04] dark:ring-white/[0.05]"
                            )}
                          >
                            <span
                              className={cn("h-2 w-2 rounded-full shrink-0", TONE_DOT[station.tone])}
                            />
                            <span className="w-24 shrink-0 font-medium text-zinc-800 dark:text-zinc-200 truncate">
                              {station.nameFa}
                            </span>
                            <div className="flex-1 h-1.5 rounded-full bg-zinc-200/70 dark:bg-zinc-800 overflow-hidden">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                                  TONE_DOT[station.tone]
                                )}
                                style={{ width: `${Math.max(8, ratio)}%` }}
                              />
                            </div>
                            <span className="emil-num w-14 text-left font-semibold text-zinc-700 dark:text-zinc-300">
                              {toFaDigits(count)} قطعه
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Station Action */}
                  <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdvanceStation(selectedOrder)}
                      className="emil-press flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 dark:bg-zinc-100 px-4 py-2.5 text-xs font-medium text-white dark:text-zinc-950 shadow-xs cursor-pointer"
                    >
                      <PackageCheck className="h-4 w-4 shrink-0" />
                      <span>
                        {getNextStationCode(selectedOrder.currentStage)
                          ? `ثبت تحویل به ${STATION_MAP.get(getNextStationCode(selectedOrder.currentStage)!)?.shortFa}`
                          : "ثبت تکمیل کنترل کیفیت"}
                      </span>
                    </button>
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </div>
      ) : (
        /* Order TreeMap Mode */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Compact Order Selector Column */}
          <div className="lg:col-span-4 space-y-2">
            <div className="px-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              انتخاب سفارش برای درخت قطعه ({toFaDigits(filteredOrders.length)})
            </div>
            <div className="space-y-1.5">
              {filteredOrders.map((order) => {
                const active = selectedOrder?.id === order.id;
                const defectiveCount = order.sheets.reduce(
                  (acc, s) => acc + s.pieces.filter((p) => p.workState === "defective").length,
                  0
                );
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => handleSelectOrder(order)}
                    className={cn(
                      "emil-press emil-hover-card w-full rounded-xl p-3 text-right cursor-pointer",
                      active
                        ? "bg-white dark:bg-zinc-950 ring-2 ring-zinc-900 dark:ring-zinc-200 shadow-xs"
                        : "bg-white/80 dark:bg-zinc-950/70 ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="emil-num font-mono text-xs font-semibold">{order.code}</span>
                      <div className="flex items-center gap-1.5">
                        {defectiveCount > 0 && (
                          <span className="emil-num rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-300 ring-1 ring-rose-500/20">
                            {toFaDigits(defectiveCount)} ایراد
                          </span>
                        )}
                        <span className="emil-num text-[11px] font-medium text-zinc-500">
                          {toFaDigits(order.progressPercent)}٪
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      {order.projectTitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TreeMap Workspace */}
          <div className="lg:col-span-8 space-y-4">
            {selectedOrder && (
              <>
                {/* Root Order Node + Proportional Status Bar */}
                <div className="rounded-2xl bg-white dark:bg-zinc-950 p-4 sm:p-5 ring-1 ring-black/[0.07] dark:ring-white/[0.08] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <span className="emil-num font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {selectedOrder.code}
                        </span>
                        <span>·</span>
                        <span>{selectedOrder.customerName}</span>
                        <span>·</span>
                        <span>{toFaDigits(selectedOrder.sheets.length)} ورق تعریف‌شده</span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                        نقشه درختی ورق‌ها و وضعیت قطعات — {selectedOrder.projectTitle}
                      </h3>
                    </div>

                    {/* Piece WorkState Filter */}
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: "all", label: "همه قطعات" },
                          { id: "done", label: "تکمیل" },
                          { id: "in_progress", label: "در اجرا" },
                          { id: "pending", label: "در صف" },
                          { id: "defective", label: "دارای ایراد" },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setPieceStateFilter(st.id)}
                          className={cn(
                            "emil-press rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                            pieceStateFilter === st.id
                              ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                              : "bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900"
                          )}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Visual TreeMap Proportional Blocks */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-zinc-400">
                      توزیع مساحت/تعداد قطعات بر اساس وضعیت اجرا
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-900 ring-1 ring-black/[0.05] dark:ring-white/[0.06]">
                      {selectedOrderPieces.map(({ piece }) => {
                        const weight = Math.max(1, piece.qty);
                        const meta = WORK_STATE_META[piece.workState];
                        const isSelected = selectedPieceEntry?.piece.id === piece.id;
                        return (
                          <button
                            key={piece.id}
                            type="button"
                            title={`${piece.code} — ${piece.nameFa} (${meta.labelFa})`}
                            onClick={() => setSelectedPieceId(piece.id)}
                            style={{ flexGrow: weight }}
                            className={cn(
                              "h-full border-l border-white/60 dark:border-zinc-950/80 transition-opacity duration-150 cursor-pointer",
                              meta.barClass,
                              isSelected ? "opacity-100 ring-1 ring-inset ring-white/80" : "opacity-75 hover:opacity-100"
                            )}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Sheets & Pieces Tree */}
                <div className="space-y-3">
                  {selectedOrder.sheets.map((sheet) => {
                    const visiblePieces = sheet.pieces.filter((p) =>
                      pieceStateFilter === "all" ? true : p.workState === pieceStateFilter
                    );
                    return (
                      <div
                        key={sheet.sheetId}
                        className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-4 ring-1 ring-black/[0.07] dark:ring-white/[0.08] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/[0.05] dark:border-white/[0.06]">
                          <div className="flex items-center gap-2.5">
                            <span className="emil-num rounded-lg bg-zinc-900 dark:bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-white dark:text-zinc-950">
                              {sheet.sheetCode}
                            </span>
                            <div>
                              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {sheet.materialName}
                              </div>
                              <div className="emil-num text-[11px] text-zinc-500">
                                ابعاد ورق: {sheet.dimensionsLabel}
                              </div>
                            </div>
                          </div>
                          <span className="emil-num text-xs text-zinc-500">
                            {toFaDigits(visiblePieces.length)} ردیف قطعه
                          </span>
                        </div>

                        {visiblePieces.length === 0 ? (
                          <div className="py-4 text-center text-xs text-zinc-400">
                            قطعه‌ای با این وضعیت در این ورق ثبت نشده است.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {visiblePieces.map((piece) => {
                              const stateMeta = WORK_STATE_META[piece.workState];
                              const stationMeta = STATION_MAP.get(piece.currentStation);
                              const isSelected = selectedPieceEntry?.piece.id === piece.id;

                              return (
                                <button
                                  key={piece.id}
                                  type="button"
                                  onClick={() => setSelectedPieceId(piece.id)}
                                  className={cn(
                                    "emil-press emil-hover-card flex flex-col justify-between rounded-xl p-3 text-right cursor-pointer",
                                    isSelected
                                      ? "bg-zinc-50 dark:bg-zinc-900 ring-2 ring-zinc-900 dark:ring-zinc-200"
                                      : "bg-zinc-50/60 dark:bg-zinc-900/40 ring-1 ring-black/[0.06] dark:ring-white/[0.07]"
                                  )}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="emil-num font-mono text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                                          {piece.code}
                                        </span>
                                        {piece.hasCnc && (
                                          <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
                                            <Cpu className="h-2.5 w-2.5" />
                                            CNC
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                        {piece.nameFa}
                                      </div>
                                    </div>
                                    <span
                                      className={cn(
                                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1",
                                        stateMeta.pillClass
                                      )}
                                    >
                                      <span className={cn("h-1.5 w-1.5 rounded-full", stateMeta.dotClass)} />
                                      {stateMeta.labelFa}
                                    </span>
                                  </div>

                                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                    <span className="emil-num">
                                      {toFaDigits(piece.lengthMm)} × {toFaDigits(piece.widthMm)} ×{" "}
                                      {toFaDigits(piece.thicknessMm)} mm
                                    </span>
                                    <span className="emil-num font-medium text-zinc-700 dark:text-zinc-300">
                                      {toFaDigits(piece.qty)} عدد · {stationMeta?.shortFa}
                                    </span>
                                  </div>

                                  {piece.workState === "defective" && piece.defectReasonFa && (
                                    <div className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/20">
                                      {piece.defectReasonFa}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Selected Piece Action Bar */}
                {selectedPieceEntry && (
                  <div className="rounded-2xl bg-white dark:bg-zinc-950 p-4 ring-1 ring-black/[0.08] dark:ring-white/[0.09] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="emil-num font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {selectedPieceEntry.piece.code}
                        </span>
                        <span className="text-zinc-400">·</span>
                        <span className="font-medium">{selectedPieceEntry.piece.nameFa}</span>
                        <span className="text-zinc-400">·</span>
                        <span className="text-zinc-500">نوار: {selectedPieceEntry.piece.edgeBands}</span>
                      </div>
                      {selectedPieceEntry.piece.defectReasonFa ? (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          علت توقف: {selectedPieceEntry.piece.defectReasonFa}
                        </p>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          ورق {selectedPieceEntry.sheetCode} ({selectedPieceEntry.materialName})
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedPieceEntry.piece.workState === "defective" ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdatePieceState(
                              selectedOrder.id,
                              selectedPieceEntry.piece.id,
                              "in_progress",
                              `قطعه ${selectedPieceEntry.piece.code} برای برش مجدد به خط برگشت`
                            )
                          }
                          className="emil-press inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs cursor-pointer"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          <span>ثبت برش مجدد و رفع ایراد</span>
                        </button>
                      ) : (
                        (["pending", "in_progress", "done"] as const).map((stateKey) => {
                          const active = selectedPieceEntry.piece.workState === stateKey;
                          return (
                            <button
                              key={stateKey}
                              type="button"
                              disabled={active}
                              onClick={() =>
                                handleUpdatePieceState(
                                  selectedOrder.id,
                                  selectedPieceEntry.piece.id,
                                  stateKey
                                )
                              }
                              className={cn(
                                "emil-press rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer",
                                active
                                  ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 cursor-default"
                                  : "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
                              )}
                            >
                              {WORK_STATE_META[stateKey].labelFa}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Pre-Production Intake / Release Queue */}
      <section className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 ring-1 ring-black/[0.07] dark:ring-white/[0.08] overflow-hidden">
        <button
          type="button"
          aria-expanded={intakeOpen}
          onClick={() => setIntakeOpen((prev) => !prev)}
          className="emil-press w-full flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 text-right hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#38B2AC]/12 text-teal-700 dark:text-teal-300 ring-1 ring-[#38B2AC]/25">
              <Clock className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  صف پیش‌تولید / آزادسازی
                </span>
                <span className="emil-num rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                  {toFaDigits(pendingOrders.length)} سفارش
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                سفارش‌های منتظر تایید نقشه CNC، اندازه‌گیری یا آماده ورود به ایستگاه برش
              </p>
            </div>
          </div>

          <ChevronDown
            className={cn(
              "h-4 w-4 text-zinc-400 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
              intakeOpen ? "rotate-180" : "rotate-0"
            )}
          />
        </button>

        <div className="emil-collapse" data-open={intakeOpen}>
          <div className="emil-collapse-inner">
            <div className="border-t border-black/[0.05] dark:border-white/[0.06] p-4 sm:p-5">
              {pendingOrders.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-zinc-500">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>تمام سفارش‌های صف پیش‌تولید به کارگاه آزادسازی شدند.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {pendingOrders.map((pending) => {
                    const isReady = pending.stageCode === "READY_RELEASE";
                    return (
                      <div
                        key={pending.id}
                        className="flex flex-col justify-between rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3.5 ring-1 ring-black/[0.06] dark:ring-white/[0.07] space-y-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="emil-num font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {pending.code}
                            </span>
                            <span className="text-[11px] text-zinc-400">{pending.updatedAtFa}</span>
                          </div>
                          <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                            {pending.projectTitle}
                          </h4>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {pending.customerName}
                          </div>
                          <div
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ring-1",
                              isReady
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/20"
                            )}
                          >
                            <Sparkles className="h-3 w-3 shrink-0" />
                            <span>{pending.stageLabelFa}</span>
                          </div>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="emil-num text-zinc-500">
                              {toFaDigits(pending.piecesEstimate)} قطعه تخمینی
                            </span>
                            <span className="emil-num font-semibold text-zinc-800 dark:text-zinc-200">
                              {formatTomanFa(pending.estimatedAmountToman)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleReleasePendingOrder(pending)}
                            className={cn(
                              "emil-press w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer",
                              isReady
                                ? "bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-xs"
                                : "bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 ring-1 ring-black/[0.08] dark:ring-white/[0.1]"
                            )}
                          >
                            <span>آزادسازی به کارگاه</span>
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Sonner-style Tactile Toast */}
      {toast && (
        <div
          key={toast.id}
          onMouseEnter={() => setToastHovered(true)}
          onMouseLeave={() => setToastHovered(false)}
          role="status"
          aria-live="polite"
          className="emil-toast fixed bottom-5 left-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl bg-zinc-950 dark:bg-zinc-100 px-4 py-3 text-white dark:text-zinc-950 shadow-[0_12px_32px_rgba(0,0,0,0.2)] ring-1 ring-white/10 dark:ring-black/10"
        >
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 dark:text-emerald-600">
            <Check className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-semibold">{toast.title}</div>
            {toast.description && (
              <div className="text-[11px] text-zinc-300 dark:text-zinc-600 leading-relaxed">
                {toast.description}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="بستن اعلان"
            onClick={() => setToast(null)}
            className="emil-press rounded-md p-1 text-zinc-400 hover:text-white dark:hover:text-zinc-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
