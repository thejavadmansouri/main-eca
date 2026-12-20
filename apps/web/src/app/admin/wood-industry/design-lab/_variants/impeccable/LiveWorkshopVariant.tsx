"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  FolderTree,
  Kanban,
  Layers,
  PackageCheck,
  Play,
  Search,
  ShieldAlert,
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
type QuickFilter = "ALL" | "DELAYED" | "QC_READY" | "HIGH_PRIORITY";

const STATION_TONE_BADGE: Record<StationTone, string> = {
  blue: "bg-[#E8F1FA] text-[#174E86] border-[#BDD6F0]",
  amber: "bg-[#FDF3E3] text-[#8A4D09] border-[#F2D5A7]",
  cyan: "bg-[#E6F6F8] text-[#0E5A68] border-[#B6E2E8]",
  violet: "bg-[#F2ECFA] text-[#562B91] border-[#D8C7F0]",
  slate: "bg-[#ECEFF3] text-[#334155] border-[#CFD6E0]",
  teal: "bg-[#E6F4F1] text-[#0F5E57] border-[#B2DFD8]",
  rose: "bg-[#FCECEC] text-[#9A2128] border-[#F4C2C5]",
  green: "bg-[#E8F6EC] text-[#166534] border-[#B7E2C4]",
};

const WORK_STATE_META: Record<
  PieceWorkState,
  { labelFa: string; badgeClass: string }
> = {
  done: {
    labelFa: "تکمیل‌شده",
    badgeClass: "bg-[#E8F6EC] text-[#166534] border-[#B7E2C4]",
  },
  in_progress: {
    labelFa: "در حال اجرا",
    badgeClass: "bg-[#E6F4F1] text-[#0F5E57] border-[#B2DFD8]",
  },
  pending: {
    labelFa: "در صف ایستگاه",
    badgeClass: "bg-[#ECEFF3] text-[#3B4758] border-[#CFD6E0]",
  },
  defective: {
    labelFa: "نقص فنی / دوباره‌کاری",
    badgeClass: "bg-[#FCECEC] text-[#991B1B] border-[#F5BDBD]",
  },
};

const STATION_BY_CODE = Object.fromEntries(
  WORKSHOP_STATIONS.map((s) => [s.code, s]),
) as Record<WorkshopStationCode, (typeof WORKSHOP_STATIONS)[number]>;

function getNextStationCode(
  current: WorkshopStationCode,
): WorkshopStationCode | null {
  const idx = WORKSHOP_STATIONS.findIndex((s) => s.code === current);
  if (idx < 0 || idx >= WORKSHOP_STATIONS.length - 1) return null;
  return WORKSHOP_STATIONS[idx + 1].code;
}

export function ImpeccableLiveWorkshop() {
  const [viewMode, setViewMode] = useState<WorkshopViewMode>("board");
  const [orders, setOrders] = useState<LiveOrderItem[]>(() => LIVE_ORDERS);
  const [pendingOrders, setPendingOrders] = useState<PendingIntakeOrder[]>(
    () => PENDING_INTAKE_ORDERS,
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    LIVE_ORDERS[0]?.id ?? "",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [stationFilter, setStationFilter] = useState<WorkshopStationCode | null>(
    null,
  );
  const [intakeOpen, setIntakeOpen] = useState(true);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "success" | "info";
    message: string;
  } | null>(null);

  const filterCounts = useMemo(() => {
    const delayed = orders.filter((o) => o.delayed).length;
    const qcReady = orders.filter(
      (o) =>
        o.currentStage === "QC_PACK" || (o.stationPieceCounts.QC_PACK ?? 0) > 0,
    ).length;
    const highPriority = orders.filter((o) => o.priority === "HIGH").length;
    return {
      ALL: orders.length,
      DELAYED: delayed,
      QC_READY: qcReady,
      HIGH_PRIORITY: highPriority,
    };
  }, [orders]);

  const totalTelemetry = useMemo(() => {
    const activePieces = orders.reduce(
      (sum, o) => sum + (o.piecesTotal - o.piecesDone),
      0,
    );
    const totalPieces = orders.reduce((sum, o) => sum + o.piecesTotal, 0);
    return {
      activeOrders: orders.length,
      activePieces,
      totalPieces,
      delayedCount: filterCounts.DELAYED,
    };
  }, [orders, filterCounts.DELAYED]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (quickFilter === "DELAYED" && !order.delayed) return false;
      if (
        quickFilter === "QC_READY" &&
        order.currentStage !== "QC_PACK" &&
        (order.stationPieceCounts.QC_PACK ?? 0) === 0
      ) {
        return false;
      }
      if (quickFilter === "HIGH_PRIORITY" && order.priority !== "HIGH") {
        return false;
      }
      if (
        stationFilter &&
        order.currentStage !== stationFilter &&
        (order.stationPieceCounts[stationFilter] ?? 0) === 0
      ) {
        return false;
      }
      if (!q) return true;
      return (
        order.code.toLowerCase().includes(q) ||
        order.projectTitle.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.operatorName.toLowerCase().includes(q) ||
        order.productSummary.toLowerCase().includes(q)
      );
    });
  }, [orders, quickFilter, stationFilter, searchQuery]);

  const selectedOrder = useMemo(() => {
    return (
      filteredOrders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      orders.find((o) => o.id === selectedOrderId) ??
      orders[0] ??
      null
    );
  }, [filteredOrders, orders, selectedOrderId]);

  const handleAdvanceOrderStation = (order: LiveOrderItem) => {
    const nextStation = getNextStationCode(order.currentStage);
    const currentMeta = STATION_BY_CODE[order.currentStage];
    if (!nextStation) {
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                piecesDone: item.piecesTotal,
                progressPercent: 100,
                delayed: false,
                delayReasonFa: undefined,
              }
            : item,
        ),
      );
      setStatusNotice({
        tone: "success",
        message: `سفارش ${order.code} در ایستگاه ${currentMeta.nameFa} با ۱۰۰٪ تکمیل قطعات ثبت نهایی شد.`,
      });
      return;
    }

    const nextMeta = STATION_BY_CODE[nextStation];
    setOrders((prev) =>
      prev.map((item) => {
        if (item.id !== order.id) return item;
        const nextDone = Math.min(
          item.piecesTotal,
          item.piecesDone + Math.max(2, Math.round(item.piecesTotal * 0.12)),
        );
        const nextPct = Math.min(
          100,
          Math.round((nextDone / Math.max(1, item.piecesTotal)) * 100),
        );
        const currentCount = item.stationPieceCounts[item.currentStage] ?? 0;
        const movedCount = Math.min(
          currentCount > 0 ? currentCount : 4,
          Math.max(2, Math.ceil(currentCount / 2)),
        );
        const updatedCounts = {
          ...item.stationPieceCounts,
          [item.currentStage]: Math.max(0, currentCount - movedCount),
          [nextStation]:
            (item.stationPieceCounts[nextStation] ?? 0) + movedCount,
        };
        return {
          ...item,
          currentStage: nextStation,
          piecesDone: nextDone,
          progressPercent: nextPct,
          delayed: false,
          delayReasonFa: undefined,
          stationPieceCounts: updatedCounts,
        };
      }),
    );

    setStatusNotice({
      tone: "success",
      message: `تحویل ایستگاه «${currentMeta.nameFa}» برای سفارش ${order.code} ثبت شد و به ایستگاه «${nextMeta.nameFa}» منتقل گردید.`,
    });
  };

  const handleCyclePieceState = (
    orderId: string,
    sheetId: string,
    piece: OrderSheetPiece,
  ) => {
    const nextState: PieceWorkState =
      piece.workState === "defective"
        ? "in_progress"
        : piece.workState === "pending"
          ? "in_progress"
          : piece.workState === "in_progress"
            ? "done"
            : "done";

    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const updatedSheets = order.sheets.map((sheet) => {
          if (sheet.sheetId !== sheetId) return sheet;
          return {
            ...sheet,
            pieces: sheet.pieces.map((p) =>
              p.id === piece.id
                ? {
                    ...p,
                    workState: nextState,
                    defectReasonFa: undefined,
                  }
                : p,
            ),
          };
        });
        const bumpedDone =
          piece.workState !== "done" && nextState === "done"
            ? Math.min(order.piecesTotal, order.piecesDone + piece.qty)
            : order.piecesDone;
        return {
          ...order,
          piecesDone: bumpedDone,
          progressPercent: Math.min(
            100,
            Math.round((bumpedDone / Math.max(1, order.piecesTotal)) * 100),
          ),
          sheets: updatedSheets,
        };
      }),
    );

    setStatusNotice({
      tone: "info",
      message:
        piece.workState === "defective"
          ? `نقص قطعه ${piece.code} (${piece.nameFa}) برطرف و به چرخه اجرا بازگردانده شد.`
          : `وضعیت قطعه ${piece.code} (${piece.nameFa}) به «${WORK_STATE_META[nextState].labelFa}» به‌روزرسانی شد.`,
    });
  };

  const handleReleasePendingOrder = (pending: PendingIntakeOrder) => {
    const newLiveOrder: LiveOrderItem = {
      id: `live-${pending.id}`,
      code: pending.code,
      projectTitle: pending.projectTitle,
      customerName: pending.customerName,
      productSummary: "آزادسازی‌شده از صف پیش‌تولید — برش ورق و آماده‌سازی",
      currentStage: "SAW",
      operatorName: "رضا نوروزی",
      dueDateFa: "۱۴۰۵/۱۰/۱۲",
      delayed: false,
      priority: pending.stageCode === "READY_RELEASE" ? "HIGH" : "NORMAL",
      piecesTotal: pending.piecesEstimate,
      piecesDone: 0,
      progressPercent: 0,
      stationPieceCounts: {
        SAW: pending.piecesEstimate,
      },
      sheets: [
        {
          sheetId: `sh-${pending.id}-1`,
          sheetCode: "SH-01",
          materialName: "ام‌دی‌اف ۱۸ میل استاندارد کارگاهی",
          dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
          pieces: [
            {
              id: `p-${pending.id}-1`,
              code: "A-01",
              nameFa: "قطعات اولیه برش سفارش آزادسازی‌شده",
              lengthMm: 2100,
              widthMm: 580,
              thicknessMm: 18,
              qty: pending.piecesEstimate,
              edgeBands: "بر اساس نقشه کارگاهی",
              hasCnc: pending.stageCode === "CNC_APPROVAL",
              currentStation: "SAW",
              workState: "in_progress",
            },
          ],
        },
      ],
    };

    setPendingOrders((prev) => prev.filter((item) => item.id !== pending.id));
    setOrders((prev) => [newLiveOrder, ...prev]);
    setSelectedOrderId(newLiveOrder.id);
    setQuickFilter("ALL");
    setStationFilter(null);
    setStatusNotice({
      tone: "success",
      message: `سفارش ${pending.code} (${pending.projectTitle}) به خط برش کارگاه آزادسازی شد.`,
    });
  };

  const resetFilters = () => {
    setSearchQuery("");
    setQuickFilter("ALL");
    setStationFilter(null);
  };

  return (
    <section
      dir="rtl"
      className="rounded-xl border border-[#D8D2C5] bg-[#F5F3ED] text-[#181C22] shadow-xs overflow-hidden"
    >
      {/* Committed Dark Industrial Command Header */}
      <header className="bg-[#1A212B] text-[#F5F3ED] px-4 py-3.5 sm:px-5 border-b border-[#2B3544]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#FFFFFF]">
                کارگاه زنده — پایش خط تولید
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#24303F] border border-[#36465C] px-2.5 py-0.5 text-xs text-[#C7D4E4] tabular-nums">
                <span className="size-1.5 rounded-full bg-[#38B2AC]" />
                {toFaDigits(totalTelemetry.activeOrders)} سفارش فعال
                <span className="text-[#6F829B]">·</span>
                {toFaDigits(totalTelemetry.activePieces)} قطعه در جریان
                {totalTelemetry.delayedCount > 0 ? (
                  <>
                    <span className="text-[#6F829B]">·</span>
                    <span className="text-[#FCA5A5]">
                      {toFaDigits(totalTelemetry.delayedCount)} تاخیر
                    </span>
                  </>
                ) : null}
              </span>
            </div>
            <p className="text-xs text-[#A9B7C9]">
              توزیع لحظه‌ای قطعات در ۱۰ ایستگاه، وضعیت اپراتورها و کنترل نقص
              ورق‌ها
            </p>
          </div>

          {/* Standard Segmented Mode Switcher */}
          <div
            role="tablist"
            aria-label="نمای کارگاه زنده"
            className="inline-flex self-start lg:self-auto rounded-lg bg-[#11161D] p-1 border border-[#2C3747]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "board"}
              onClick={() => setViewMode("board")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                viewMode === "board"
                  ? "bg-[#0F766E] text-white"
                  : "text-[#B6C3D4] hover:text-white hover:bg-[#1E2733]",
              )}
            >
              <Kanban className="size-3.5" />
              تابلوی زنده مراحل
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "treemap"}
              onClick={() => setViewMode("treemap")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                viewMode === "treemap"
                  ? "bg-[#0F766E] text-white"
                  : "text-[#B6C3D4] hover:text-white hover:bg-[#1E2733]",
              )}
            >
              <FolderTree className="size-3.5" />
              نقشه درختی سفارش
            </button>
          </div>
        </div>
      </header>

      {/* Signature Move: 10-Station Production Line Sequence Strip */}
      <div className="bg-[#ECE8DF] border-b border-[#D8D2C5] px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#3D4652]">
            <Layers className="size-3.5 text-[#0F766E]" />
            <span>جریان ۱۰ ایستگاهه خط تولید</span>
            {selectedOrder ? (
              <span className="text-[#5C6674] font-normal">
                — ردپای سفارش{" "}
                <span className="font-mono font-semibold text-[#181C22]">
                  {selectedOrder.code}
                </span>
              </span>
            ) : null}
          </div>
          {stationFilter ? (
            <button
              type="button"
              onClick={() => setStationFilter(null)}
              className="inline-flex items-center gap-1 rounded-md bg-white border border-[#C9C2B4] px-2 py-0.5 text-[11px] font-medium text-[#181C22] hover:bg-[#FAF8F4] cursor-pointer"
            >
              <X className="size-3" />
              حذف فیلتر ایستگاه {STATION_BY_CODE[stationFilter].shortFa}
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5">
          {WORKSHOP_STATIONS.map((station) => {
            const isSelectedFilter = stationFilter === station.code;
            const orderCountAtStation =
              selectedOrder?.stationPieceCounts[station.code] ?? 0;
            const isOrderCurrent = selectedOrder?.currentStage === station.code;

            return (
              <button
                key={station.code}
                type="button"
                onClick={() =>
                  setStationFilter((prev) =>
                    prev === station.code ? null : station.code,
                  )
                }
                className={cn(
                  "text-start rounded-lg border px-2.5 py-2 transition-colors cursor-pointer flex flex-col justify-between gap-1.5",
                  isSelectedFilter
                    ? "bg-[#1A212B] text-white border-[#1A212B]"
                    : isOrderCurrent
                      ? "bg-[#E6F4F1] border-[#0F766E] text-[#0B3B37]"
                      : "bg-white border-[#D8D2C5] text-[#181C22] hover:border-[#ABA393]",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "font-mono text-[10px] font-semibold tabular-nums",
                      isSelectedFilter
                        ? "text-[#94A3B8]"
                        : isOrderCurrent
                          ? "text-[#0F766E]"
                          : "text-[#6B7280]",
                    )}
                  >
                    {toFaDigits(station.order)}
                  </span>
                  {orderCountAtStation > 0 ? (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                        isSelectedFilter
                          ? "bg-[#0F766E] text-white"
                          : "bg-[#1A212B] text-white",
                      )}
                    >
                      {toFaDigits(orderCountAtStation)}
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "text-[10px] tabular-nums",
                        isSelectedFilter ? "text-[#64748B]" : "text-[#9CA3AF]",
                      )}
                    >
                      —
                    </span>
                  )}
                </div>

                <div className="text-xs font-semibold truncate">
                  {station.shortFa}
                </div>

                <div
                  className={cn(
                    "flex items-center justify-between text-[10px] tabular-nums",
                    isSelectedFilter ? "text-[#CBD5E1]" : "text-[#5C6674]",
                  )}
                >
                  <span>{toFaDigits(station.activePiecesCount)} ق</span>
                  <span>{toFaDigits(station.operatorCount)} نفر</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Quick Filters Toolbar */}
      <div className="bg-white border-b border-[#D8D2C5] px-4 py-2.5 sm:px-5 flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="size-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو با کد سفارش، نام پروژه، مشتری یا اپراتور..."
            aria-label="جستجوی سفارش‌های کارگاه"
            className="w-full rounded-lg border border-[#D4CEC2] bg-[#FAF9F6] ps-9 pe-3 py-1.5 text-xs text-[#181C22] placeholder:text-[#6B7280] focus:outline-none focus:border-[#0F766E] focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ALL", label: "همه" },
              { id: "DELAYED", label: "دارای تاخیر" },
              { id: "QC_READY", label: "آماده QC" },
              { id: "HIGH_PRIORITY", label: "اولویت بالا" },
            ] as const
          ).map((chip) => {
            const active = quickFilter === chip.id;
            const count = filterCounts[chip.id];
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setQuickFilter(chip.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? chip.id === "DELAYED"
                      ? "bg-[#991B1B] text-white border-[#991B1B]"
                      : "bg-[#0F766E] text-white border-[#0F766E]"
                    : "bg-[#FAF8F4] text-[#333B48] border-[#D8D2C5] hover:bg-[#EFECE4]",
                )}
              >
                <span>{chip.label}</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.2 text-[10px] tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-[#E7E2D8] text-[#333B48]",
                  )}
                >
                  {toFaDigits(count)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Action Feedback Banner */}
      {statusNotice ? (
        <div
          role="status"
          className={cn(
            "mx-4 mt-3 sm:mx-5 rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs font-medium",
            statusNotice.tone === "success"
              ? "bg-[#E8F6EC] border-[#A7DFB9] text-[#14532D]"
              : "bg-[#E6F4F1] border-[#A4DCD4] text-[#0B4F4A]",
          )}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{statusNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="بستن پیام وضعیت"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="p-4 sm:p-5">
        {filteredOrders.length === 0 ? (
          <div className="rounded-lg border border-[#D8D2C5] bg-white p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[#181C22]">
              سفارشی مطابق با فیلترهای فعلی یافت نشد
            </p>
            <p className="text-xs text-[#5C6674]">
              عبارت جستجو یا فیلتر ایستگاه و وضعیت را تغییر دهید تا فهرست
              سفارش‌ها نمایش داده شود.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0D655E] cursor-pointer"
            >
              پاک‌سازی فیلترها
            </button>
          </div>
        ) : viewMode === "board" ? (
          /* VIEW 1: LIVE STAGE BOARD (Master-Detail Split) */
          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.95fr] gap-4 items-start">
            {/* Master List: Active Workshop Orders */}
            <div className="rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#FAF8F4] border-b border-[#E5E0D5]">
                <h3 className="text-xs font-semibold text-[#333B48]">
                  فهرست سفارش‌های در حال ساخت ({toFaDigits(filteredOrders.length)})
                </h3>
                <span className="text-[11px] text-[#5C6674]">
                  برای بررسی جزئیات ایستگاه روی ردیف کلیک کنید
                </span>
              </div>

              <div className="divide-y divide-[#ECE7DC]">
                {filteredOrders.map((order) => {
                  const isSelected = selectedOrder?.id === order.id;
                  const stageMeta = STATION_BY_CODE[order.currentStage];
                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      className={cn(
                        "w-full text-start px-3.5 py-3 transition-colors cursor-pointer block",
                        isSelected
                          ? "bg-[#EDF6F5] ring-1 ring-inset ring-[#0F766E]"
                          : "bg-white hover:bg-[#FAF8F4]",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#181C22] bg-[#EFECE4] px-2 py-0.5 rounded">
                            {order.code}
                          </span>
                          {order.priority === "HIGH" ? (
                            <span className="inline-flex items-center rounded border border-[#F2C799] bg-[#FEF4E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#9A4D09]">
                              اولویت بالا
                            </span>
                          ) : null}
                          {order.delayed ? (
                            <span className="inline-flex items-center gap-1 rounded border border-[#F4B8B8] bg-[#FCECEC] px-1.5 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                              <AlertTriangle className="size-3" />
                              دارای تاخیر
                            </span>
                          ) : null}
                        </div>

                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium",
                            STATION_TONE_BADGE[stageMeta.tone],
                          )}
                        >
                          {stageMeta.nameFa}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-[#181C22] leading-snug mb-1">
                        {order.projectTitle}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525B68] mb-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>مشتری: {order.customerName}</span>
                          <span className="inline-flex items-center gap-1">
                            <User className="size-3 text-[#64748B]" />
                            {order.operatorName}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[11px]">
                          <Clock className="size-3 text-[#64748B]" />
                          موعد: {order.dueDateFa}
                        </span>
                      </div>

                      {/* Piece Progress Row */}
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-1.5 rounded-full bg-[#E8E3D9] overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              order.delayed ? "bg-[#C2410C]" : "bg-[#0F766E]",
                            )}
                            style={{ width: `${order.progressPercent}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-[#333B48] tabular-nums shrink-0">
                          {toFaDigits(order.piecesDone)} از{" "}
                          {toFaDigits(order.piecesTotal)} قطعه (
                          {toFaDigits(order.progressPercent)}٪)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detail Inspector: Station Breakdown, Operator & Actions */}
            {selectedOrder ? (
              <div className="rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
                <div className="px-4 py-3 bg-[#FAF8F4] border-b border-[#E5E0D5] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F766E]">
                        {selectedOrder.code}
                      </span>
                      <span className="text-xs text-[#5C6674]">·</span>
                      <span className="text-xs font-medium text-[#333B48]">
                        {selectedOrder.customerName}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#181C22] mt-0.5">
                      {selectedOrder.projectTitle}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewMode("treemap")}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CFC8B9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#181C22] hover:bg-[#F3F0E8] cursor-pointer"
                  >
                    <FolderTree className="size-3.5 text-[#0F766E]" />
                    نقشه درختی ورق‌ها
                  </button>
                </div>

                <div className="p-4 space-y-4">
                  {/* Specification & Active Operator Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-3 py-2">
                      <div className="text-[#5C6674] mb-0.5">مشخصات متریال</div>
                      <div className="font-medium text-[#181C22]">
                        {selectedOrder.productSummary}
                      </div>
                    </div>
                    <div className="rounded-md border border-[#E5E0D5] bg-[#FAF8F4] px-3 py-2">
                      <div className="text-[#5C6674] mb-0.5">
                        اپراتور مسئول و موعد تحویل
                      </div>
                      <div className="font-medium text-[#181C22] flex items-center justify-between gap-2">
                        <span>{selectedOrder.operatorName}</span>
                        <span className="tabular-nums text-[#475569]">
                          {selectedOrder.dueDateFa}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Delay Notice (Full Border & Tint, No One-Sided Bar) */}
                  {selectedOrder.delayed && selectedOrder.delayReasonFa ? (
                    <div className="rounded-lg border border-[#F2B8B5] bg-[#FEF2F2] p-3 text-xs text-[#8C1D18]">
                      <div className="flex items-center gap-1.5 font-semibold mb-1">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>گزارش تاخیر ایستگاه</span>
                      </div>
                      <p className="leading-relaxed">
                        {selectedOrder.delayReasonFa}
                      </p>
                    </div>
                  ) : null}

                  {/* Station-by-Station Breakdown */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold text-[#333B48]">
                        توزیع قطعات در ایستگاه‌ها
                      </h4>
                      <span className="text-[11px] text-[#5C6674] tabular-nums">
                        مجموع {toFaDigits(selectedOrder.piecesTotal)} قطعه
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {WORKSHOP_STATIONS.map((station) => {
                        const qty =
                          selectedOrder.stationPieceCounts[station.code] ?? 0;
                        const isActiveStage =
                          selectedOrder.currentStage === station.code;
                        return (
                          <div
                            key={station.code}
                            className={cn(
                              "flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs",
                              isActiveStage
                                ? "border-[#0F766E] bg-[#E6F4F1] text-[#0B3B37] font-semibold"
                                : qty > 0
                                  ? "border-[#D8D2C5] bg-white text-[#181C22]"
                                  : "border-[#ECE7DC] bg-[#FAF9F6] text-[#788291]",
                            )}
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-mono text-[10px] opacity-70 tabular-nums">
                                {toFaDigits(station.order)}
                              </span>
                              <span className="truncate">{station.nameFa}</span>
                            </div>
                            <span className="tabular-nums font-semibold shrink-0">
                              {qty > 0 ? `${toFaDigits(qty)} ق` : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Station Handoff Action */}
                  <div className="pt-2 border-t border-[#ECE7DC] flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-[#525B68]">
                      ایستگاه فعلی:{" "}
                      <strong className="text-[#181C22]">
                        {STATION_BY_CODE[selectedOrder.currentStage].nameFa}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdvanceOrderStation(selectedOrder)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0C625B] transition-colors cursor-pointer"
                    >
                      <PackageCheck className="size-4" />
                      <span>
                        {getNextStationCode(selectedOrder.currentStage)
                          ? "ثبت تحویل ایستگاه و انتقال بعدی"
                          : "ثبت کنترل نهایی (۱۰۰٪)"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          /* VIEW 2: ORDER TREE MAP (Order -> Sheets -> Pieces & Work States) */
          <div className="space-y-3">
            {/* Horizontal Order Picker inside TreeMap */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {filteredOrders.map((order) => {
                const active = selectedOrder?.id === order.id;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setSelectedOrderId(order.id)}
                    className={cn(
                      "shrink-0 rounded-lg border px-3 py-1.5 text-xs transition-colors cursor-pointer flex items-center gap-2",
                      active
                        ? "bg-[#1A212B] text-white border-[#1A212B]"
                        : "bg-white text-[#181C22] border-[#D8D2C5] hover:bg-[#FAF8F4]",
                    )}
                  >
                    <span className="font-mono font-semibold">{order.code}</span>
                    <span className="max-w-[180px] truncate opacity-85">
                      {order.projectTitle}
                    </span>
                    {order.delayed ? (
                      <AlertTriangle
                        className={cn(
                          "size-3.5",
                          active ? "text-[#FCA5A5]" : "text-[#B91C1C]",
                        )}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {selectedOrder ? (
              <div className="rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
                {/* Tree Root: Order Summary */}
                <div className="bg-[#FAF8F4] border-b border-[#E5E0D5] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold bg-[#1A212B] text-white px-2 py-0.5 rounded">
                        {selectedOrder.code}
                      </span>
                      <h3 className="text-sm font-semibold text-[#181C22]">
                        {selectedOrder.projectTitle}
                      </h3>
                    </div>
                    <p className="text-xs text-[#525B68] mt-1">
                      مشتری: {selectedOrder.customerName} · اپراتور:{" "}
                      {selectedOrder.operatorName} · {selectedOrder.productSummary}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <div className="rounded-md border border-[#D8D2C5] bg-white px-3 py-1.5">
                      <span className="text-[#5C6674]">پیشرفت کل: </span>
                      <strong className="text-[#0F766E]">
                        {toFaDigits(selectedOrder.piecesDone)} /{" "}
                        {toFaDigits(selectedOrder.piecesTotal)} (
                        {toFaDigits(selectedOrder.progressPercent)}٪)
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Sheets & Pieces Hierarchy */}
                <div className="p-4 space-y-4">
                  {selectedOrder.sheets.map((sheet) => (
                    <div
                      key={sheet.sheetId}
                      className="rounded-lg border border-[#D8D2C5] overflow-hidden"
                    >
                      {/* Sheet Level Header */}
                      <div className="bg-[#F2EFE8] border-b border-[#DDD7C9] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#181C22] bg-white border border-[#CFC8B9] px-2 py-0.5 rounded">
                            {sheet.sheetCode}
                          </span>
                          <span className="font-semibold text-[#181C22]">
                            {sheet.materialName}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[#475569] tabular-nums">
                          <span>ابعاد ورق: {sheet.dimensionsLabel}</span>
                          <span className="font-medium text-[#181C22]">
                            {toFaDigits(sheet.pieces.length)} ردیف قطعه
                          </span>
                        </div>
                      </div>

                      {/* Pieces Level Rows */}
                      <div className="divide-y divide-[#ECE7DC] bg-white">
                        {sheet.pieces.map((piece) => {
                          const stateMeta = WORK_STATE_META[piece.workState];
                          const pieceStation =
                            STATION_BY_CODE[piece.currentStation];
                          return (
                            <div
                              key={piece.id}
                              className={cn(
                                "px-3.5 py-3 space-y-2",
                                piece.workState === "defective"
                                  ? "bg-[#FFF8F8]"
                                  : "bg-white",
                              )}
                            >
                              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <span className="font-mono text-xs font-semibold text-[#181C22] bg-[#F2EFE8] px-2 py-0.5 rounded">
                                    {piece.code}
                                  </span>
                                  <span className="text-sm font-semibold text-[#181C22]">
                                    {piece.nameFa}
                                  </span>
                                  <span className="text-xs font-mono text-[#475569] tabular-nums">
                                    {toFaDigits(piece.lengthMm)} ×{" "}
                                    {toFaDigits(piece.widthMm)} ×{" "}
                                    {toFaDigits(piece.thicknessMm)} میل
                                  </span>
                                  <span className="text-xs font-medium text-[#181C22] tabular-nums">
                                    ({toFaDigits(piece.qty)} عدد)
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11px] text-[#525B68] bg-[#FAF8F4] border border-[#E2DDD2] rounded px-2 py-0.5">
                                    نوار: {piece.edgeBands}
                                  </span>
                                  {piece.hasCnc ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-[#F2ECFA] text-[#562B91] border border-[#D8C7F0] rounded px-2 py-0.5">
                                      <Cpu className="size-3" />
                                      CNC
                                    </span>
                                  ) : null}
                                  <span
                                    className={cn(
                                      "text-[11px] font-medium border rounded px-2 py-0.5",
                                      STATION_TONE_BADGE[pieceStation.tone],
                                    )}
                                  >
                                    {pieceStation.shortFa}
                                  </span>
                                  <span
                                    className={cn(
                                      "text-[11px] font-semibold border rounded px-2 py-0.5",
                                      stateMeta.badgeClass,
                                    )}
                                  >
                                    {stateMeta.labelFa}
                                  </span>

                                  {piece.workState !== "done" ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCyclePieceState(
                                          selectedOrder.id,
                                          sheet.sheetId,
                                          piece,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded border border-[#0F766E] bg-white px-2 py-0.5 text-[11px] font-medium text-[#0F766E] hover:bg-[#E6F4F1] cursor-pointer"
                                    >
                                      {piece.workState === "defective" ? (
                                        <>
                                          <Wrench className="size-3" />
                                          تایید اصلاح
                                        </>
                                      ) : piece.workState === "pending" ? (
                                        <>
                                          <Play className="size-3" />
                                          شروع کار
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle2 className="size-3" />
                                          تکمیل قطعه
                                        </>
                                      )}
                                    </button>
                                  ) : null}
                                </div>
                              </div>

                              {piece.workState === "defective" &&
                              piece.defectReasonFa ? (
                                <div className="rounded-md border border-[#F3B7B7] bg-[#FCECEC] px-3 py-2 text-xs text-[#8C1D18] flex items-center gap-2">
                                  <ShieldAlert className="size-4 shrink-0" />
                                  <span>
                                    <strong>علت نقص:</strong>{" "}
                                    {piece.defectReasonFa}
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Collapsible Pre-Production / Release Intake Queue */}
        <div className="mt-5 rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setIntakeOpen((prev) => !prev)}
            aria-expanded={intakeOpen}
            className="w-full px-4 py-3 bg-[#FAF8F4] hover:bg-[#F3EFE6] flex items-center justify-between gap-3 text-start transition-colors cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs sm:text-sm font-semibold text-[#181C22]">
                صف پیش‌تولید / آزادسازی به کارگاه
              </span>
              <span className="rounded-full bg-[#1A212B] text-white px-2 py-0.5 text-[11px] font-medium tabular-nums">
                {toFaDigits(pendingOrders.length)} سفارش در انتظار
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#525B68]">
              <span>{intakeOpen ? "بستن صف" : "مشاهده صف"}</span>
              {intakeOpen ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
            </div>
          </button>

          {intakeOpen ? (
            <div className="border-t border-[#E5E0D5]">
              {pendingOrders.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#5C6674]">
                  تمام سفارش‌های صف پیش‌تولید به خط برش کارگاه آزادسازی شدند.
                </div>
              ) : (
                <div className="divide-y divide-[#ECE7DC]">
                  {pendingOrders.map((item) => {
                    const isReady = item.stageCode === "READY_RELEASE";
                    return (
                      <div
                        key={item.id}
                        className="px-4 py-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold bg-[#EFECE4] text-[#181C22] px-2 py-0.5 rounded">
                              {item.code}
                            </span>
                            <span className="text-sm font-semibold text-[#181C22]">
                              {item.projectTitle}
                            </span>
                            <span
                              className={cn(
                                "rounded border px-2 py-0.5 text-[11px] font-medium",
                                isReady
                                  ? "bg-[#E8F6EC] text-[#166534] border-[#B7E2C4]"
                                  : "bg-[#FDF3E3] text-[#8A4D09] border-[#F2D5A7]",
                              )}
                            >
                              {item.stageLabelFa}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-4 text-xs text-[#525B68] tabular-nums">
                            <span>مشتری: {item.customerName}</span>
                            <span>
                              تعداد تقریبی: {toFaDigits(item.piecesEstimate)} قطعه
                            </span>
                            <span>
                              مبلغ برآورد: {formatTomanFa(item.estimatedAmountToman)}
                            </span>
                            <span>بروزرسانی: {item.updatedAtFa}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleReleasePendingOrder(item)}
                          className={cn(
                            "inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer shrink-0",
                            isReady
                              ? "bg-[#0F766E] text-white hover:bg-[#0C625B]"
                              : "bg-white text-[#181C22] border border-[#C9C2B4] hover:bg-[#FAF8F4]",
                          )}
                        >
                          <span>آزادسازی به کارگاه</span>
                          <ArrowLeft className="size-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
