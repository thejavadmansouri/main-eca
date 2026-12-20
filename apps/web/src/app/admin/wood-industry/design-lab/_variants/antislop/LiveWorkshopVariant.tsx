"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  PackageCheck,
  Search,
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
  type WorkshopStationCode,
} from "../../_data/bakeoff-data";

type WorkshopTab = "board" | "treemap";
type OrderFilterChip = "all" | "delayed" | "qc_ready" | "high_priority";

const STATION_MAP = Object.fromEntries(
  WORKSHOP_STATIONS.map((s) => [s.code, s])
) as Record<WorkshopStationCode, (typeof WORKSHOP_STATIONS)[number]>;

const WORK_STATE_META: Record<
  PieceWorkState,
  { labelFa: string; badgeClass: string; rowClass: string }
> = {
  done: {
    labelFa: "تکمیل",
    badgeClass: "bg-[#ECFDF5] text-[#15803D] border-[#A7F3D0]",
    rowClass: "border-[#E5E2DC] bg-white",
  },
  in_progress: {
    labelFa: "در حال اجرا",
    badgeClass: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
    rowClass: "border-[#E5E2DC] bg-white",
  },
  pending: {
    labelFa: "در صف",
    badgeClass: "bg-[#F5F4F0] text-[#57534E] border-[#D6D3CD]",
    rowClass: "border-[#E5E2DC] bg-[#FAFAF8]",
  },
  defective: {
    labelFa: "ایراد کیفی",
    badgeClass: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    rowClass: "border-[#FCA5A5] bg-[#FFF8F8]",
  },
};

function getNextStation(code: WorkshopStationCode): WorkshopStationCode | null {
  const current = STATION_MAP[code];
  const next = WORKSHOP_STATIONS.find((s) => s.order === current.order + 1);
  return next ? next.code : null;
}

function getOrderHasDefect(order: LiveOrderItem): boolean {
  return order.sheets.some((sh) =>
    sh.pieces.some((p) => p.workState === "defective")
  );
}

export function AntislopLiveWorkshop() {
  const [activeTab, setActiveTab] = useState<WorkshopTab>("board");
  const [orders, setOrders] = useState<LiveOrderItem[]>(LIVE_ORDERS);
  const [pendingOrders, setPendingOrders] = useState<PendingIntakeOrder[]>(
    PENDING_INTAKE_ORDERS
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [filterChip, setFilterChip] = useState<OrderFilterChip>("all");
  const [stationFilter, setStationFilter] = useState<WorkshopStationCode | "ALL">("ALL");
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    LIVE_ORDERS[0]?.id ?? ""
  );
  const [intakeExpanded, setIntakeExpanded] = useState<boolean>(true);
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [handoffBusy, setHandoffBusy] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [newDefectNote, setNewDefectNote] = useState<string>("");

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const stationLiveCounts = useMemo(() => {
    const counts: Record<WorkshopStationCode, number> = {
      SAW: 0,
      VENEER_PRESS: 0,
      EDGE: 0,
      CNC: 0,
      DRILL: 0,
      SANDING: 0,
      VACUUM: 0,
      PAINT: 0,
      ASSM: 0,
      QC_PACK: 0,
    };
    for (const order of orders) {
      for (const st of WORKSHOP_STATIONS) {
        counts[st.code] += order.stationPieceCounts[st.code] ?? 0;
      }
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (filterChip === "delayed" && !order.delayed) return false;
      if (
        filterChip === "qc_ready" &&
        order.currentStage !== "QC_PACK" &&
        (order.stationPieceCounts.QC_PACK ?? 0) === 0
      ) {
        return false;
      }
      if (filterChip === "high_priority" && order.priority !== "HIGH") {
        return false;
      }
      if (
        stationFilter !== "ALL" &&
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
  }, [orders, searchQuery, filterChip, stationFilter]);

  const selectedOrder = useMemo(() => {
    return (
      filteredOrders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      orders.find((o) => o.id === selectedOrderId) ??
      null
    );
  }, [filteredOrders, orders, selectedOrderId]);

  const delayedCount = useMemo(
    () => orders.filter((o) => o.delayed).length,
    [orders]
  );

  const handleClearFilters = () => {
    setSearchQuery("");
    setFilterChip("all");
    setStationFilter("ALL");
  };

  const handleAdvanceStation = (order: LiveOrderItem) => {
    const nextCode = getNextStation(order.currentStage);
    if (!nextCode) {
      setActionFeedback({
        tone: "error",
        text: `سفارش ${order.code} در ایستگاه پایانی (${STATION_MAP[order.currentStage].nameFa}) قرار دارد و مرحله بعدی ندارد.`,
      });
      return;
    }
    if (getOrderHasDefect(order)) {
      setActionFeedback({
        tone: "error",
        text: `انتقال سفارش ${order.code} به ایستگاه بعد ممکن نیست: ابتدا قطعه معیوب را در نقشه درختی تعیین تکلیف کنید.`,
      });
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setHandoffBusy(true);
    setActionFeedback(null);

    timerRef.current = setTimeout(() => {
      setOrders((prev) =>
        prev.map((item) => {
          if (item.id !== order.id) return item;
          const nextDone = Math.min(item.piecesTotal, item.piecesDone + 3);
          const nextPct = Math.min(
            100,
            Math.round((nextDone / Math.max(1, item.piecesTotal)) * 100)
          );
          const currentCount = item.stationPieceCounts[item.currentStage] ?? 0;
          const nextCounts = {
            ...item.stationPieceCounts,
            [item.currentStage]: Math.max(0, currentCount - 3),
            [nextCode]: (item.stationPieceCounts[nextCode] ?? 0) + 3,
          };
          return {
            ...item,
            currentStage: nextCode,
            delayed: false,
            delayReasonFa: undefined,
            piecesDone: nextDone,
            progressPercent: nextPct,
            stationPieceCounts: nextCounts,
          };
        })
      );
      setHandoffBusy(false);
      setActionFeedback({
        tone: "success",
        text: `تحویل ایستگاه برای ${order.code} ثبت شد و به ایستگاه «${STATION_MAP[nextCode].nameFa}» منتقل شد.`,
      });
    }, 220);
  };

  const handleReleasePending = (pending: PendingIntakeOrder) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setReleasingId(pending.id);
    setActionFeedback(null);

    timerRef.current = setTimeout(() => {
      const newOrder: LiveOrderItem = {
        id: `live-${pending.id}`,
        code: pending.code,
        projectTitle: pending.projectTitle,
        customerName: pending.customerName,
        productSummary: `آزادسازی شده از صف پیش‌تولید (${pending.stageLabelFa})`,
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
            materialName: "ورق استاندارد پروژه (تخصیص اولیه برش)",
            dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
            pieces: [
              {
                id: `p-${pending.id}-1`,
                code: "NEW-01",
                nameFa: "بسته قطعات اولیه سفارش",
                lengthMm: 2200,
                widthMm: 600,
                thicknessMm: 18,
                qty: pending.piecesEstimate,
                edgeBands: "طبق برگه سفارش",
                hasCnc: pending.stageCode === "CNC_APPROVAL",
                currentStation: "SAW",
                workState: "pending",
              },
            ],
          },
        ],
      };

      setPendingOrders((prev) => prev.filter((p) => p.id !== pending.id));
      setOrders((prev) => [newOrder, ...prev]);
      setSelectedOrderId(newOrder.id);
      setReleasingId(null);
      setActionFeedback({
        tone: "success",
        text: `سفارش ${pending.code} به ایستگاه برش ورق کارگاه آزادسازی شد.`,
      });
    }, 240);
  };

  const handleUpdatePieceState = (
    orderId: string,
    sheetId: string,
    piece: OrderSheetPiece,
    nextState: PieceWorkState,
    reason?: string
  ) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const updatedSheets = order.sheets.map((sheet) => {
          if (sheet.sheetId !== sheetId) return sheet;
          return {
            ...sheet,
            pieces: sheet.pieces.map((p) => {
              if (p.id !== piece.id) return p;
              return {
                ...p,
                workState: nextState,
                defectReasonFa:
                  nextState === "defective"
                    ? reason?.trim() || "نیاز به بررسی و بازبرش در ایستگاه"
                    : undefined,
              };
            }),
          };
        });
        const allPieces = updatedSheets.flatMap((s) => s.pieces);
        const doneQty = allPieces
          .filter((p) => p.workState === "done")
          .reduce((sum, p) => sum + p.qty, 0);
        const totalSheetQty = allPieces.reduce((sum, p) => sum + p.qty, 0);
        const ratio =
          totalSheetQty > 0
            ? Math.round((doneQty / totalSheetQty) * order.piecesTotal)
            : order.piecesDone;
        return {
          ...order,
          piecesDone: Math.min(order.piecesTotal, ratio),
          progressPercent: Math.min(
            100,
            Math.round((Math.min(order.piecesTotal, ratio) / Math.max(1, order.piecesTotal)) * 100)
          ),
          sheets: updatedSheets,
        };
      })
    );
    setNewDefectNote("");
    setActionFeedback({
      tone: "success",
      text: `وضعیت قطعه ${piece.code} به «${WORK_STATE_META[nextState].labelFa}» تغییر یافت.`,
    });
  };

  return (
    <section
      dir="rtl"
      aria-label="تابلوی عملیات کارگاه زنده"
      className="min-h-[680px] rounded-lg border border-[#E5E2DC] bg-[#F6F5F1] text-[#1C1917] overflow-x-hidden"
    >
      {/* Top operational header */}
      <header className="border-b border-[#E5E2DC] bg-white px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-bold tracking-tight text-[#1C1917] sm:text-xl">
                خط تولید و کارگاه زنده کاردو
              </h2>
              {delayedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-medium text-[#B91C1C] nums-fa">
                  <span
                    className="h-2 w-2 rounded-full bg-[#B91C1C]"
                    aria-hidden="true"
                  />
                  {toFaDigits(delayedCount)} سفارش دارای تاخیر
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[#57534E]">
              پایش ایستگاه‌های ده‌گانه تولید، وضعیت قطعات ورق و آزادسازی سفارش‌های جدید به خط برش
            </p>
          </div>

          {/* Primary view switcher */}
          <div
            role="tablist"
            aria-label="نمای کارگاه"
            className="inline-flex self-start rounded-md border border-[#D6D3CD] bg-[#F6F5F1] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "board"}
              onClick={() => setActiveTab("board")}
              className={cn(
                "min-h-[38px] cursor-pointer rounded px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                activeTab === "board"
                  ? "bg-[#292524] text-white"
                  : "text-[#57534E] hover:bg-white hover:text-[#1C1917]"
              )}
            >
              تابلوی زنده مراحل
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "treemap"}
              onClick={() => setActiveTab("treemap")}
              className={cn(
                "min-h-[38px] cursor-pointer rounded px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                activeTab === "treemap"
                  ? "bg-[#292524] text-white"
                  : "text-[#57534E] hover:bg-white hover:text-[#1C1917]"
              )}
            >
              نقشه درختی سفارش
            </button>
          </div>
        </div>

        {/* Search + Filter Bar */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#EEECE7] pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <label htmlFor="antislop-workshop-search" className="sr-only">
              جستجوی سفارش، مشتری یا اپراتور
            </label>
            <Search
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]"
              aria-hidden="true"
            />
            <input
              id="antislop-workshop-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی کد سفارش، پروژه، مشتری یا اپراتور..."
              className="min-h-[42px] w-full rounded-md border border-[#D6D3CD] bg-[#FAFAF8] pr-9 pl-9 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C2410C]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="پاک کردن متن جستجو"
                onClick={() => setSearchQuery("")}
                className="absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#57534E] hover:bg-[#E5E2DC] hover:text-[#1C1917] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="فیلترهای سریع سفارش"
          >
            {(
              [
                { id: "all", label: "همه", count: orders.length },
                { id: "delayed", label: "دارای تاخیر", count: delayedCount },
                {
                  id: "qc_ready",
                  label: "آماده QC",
                  count: orders.filter(
                    (o) =>
                      o.currentStage === "QC_PACK" ||
                      (o.stationPieceCounts.QC_PACK ?? 0) > 0
                  ).length,
                },
                {
                  id: "high_priority",
                  label: "اولویت بالا",
                  count: orders.filter((o) => o.priority === "HIGH").length,
                },
              ] as const
            ).map((chip) => {
              const active = filterChip === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilterChip(chip.id)}
                  className={cn(
                    "min-h-[38px] cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors nums-fa focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                    active
                      ? "border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]"
                      : "border-[#D6D3CD] bg-white text-[#44403C] hover:border-[#A8A29E] hover:bg-[#FAFAF8]"
                  )}
                >
                  {chip.label} ({toFaDigits(chip.count)})
                </button>
              );
            })}

            {stationFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setStationFilter("ALL")}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-md border border-[#292524] bg-[#292524] px-2.5 py-1 text-xs font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
              >
                <span>ایستگاه: {STATION_MAP[stationFilter].shortFa}</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Action Feedback Banner */}
      {actionFeedback && (
        <div
          role="status"
          className={cn(
            "mx-4 mt-4 flex items-center justify-between gap-3 rounded-md border px-4 py-2.5 text-sm sm:mx-6",
            actionFeedback.tone === "success"
              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#14532D]"
              : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
          )}
        >
          <span>{actionFeedback.text}</span>
          <button
            type="button"
            aria-label="بستن پیام"
            onClick={() => setActionFeedback(null)}
            className="cursor-pointer rounded p-1 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#C2410C]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 10-Station Production Line Bar */}
      <div className="border-b border-[#E5E2DC] bg-[#FAFAF8] px-4 py-3 sm:px-6">
        <div className="mb-2 flex items-center justify-between text-xs text-[#57534E]">
          <span className="font-medium text-[#1C1917]">
            خط جریان ده ایستگاه کارگاه (برای فیلتر روی ایستگاه کلیک کنید)
          </span>
          <span className="nums-fa">
            مجموع قطعات فعال در خط: {toFaDigits(
              WORKSHOP_STATIONS.reduce(
                (acc, st) => acc + stationLiveCounts[st.code],
                0
              )
            )}{" "}
            قطعه
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {WORKSHOP_STATIONS.map((st) => {
            const isSelected = stationFilter === st.code;
            const liveCount = stationLiveCounts[st.code];
            return (
              <button
                key={st.code}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  setStationFilter((prev) =>
                    prev === st.code ? "ALL" : st.code
                  )
                }
                className={cn(
                  "flex min-w-[96px] shrink-0 cursor-pointer flex-col justify-between rounded-md border px-2.5 py-2 text-right transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                  isSelected
                    ? "border-[#C2410C] bg-[#FFF7ED]"
                    : "border-[#E5E2DC] bg-white hover:border-[#A8A29E]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#78716C] nums-fa">
                    {toFaDigits(st.order)}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-bold nums-fa",
                      liveCount > 0 ? "text-[#1C1917]" : "text-[#A8A29E]"
                    )}
                  >
                    {toFaDigits(liveCount)}
                  </span>
                </div>
                <span className="mt-1 truncate text-xs font-medium text-[#1C1917]">
                  {st.shortFa}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-4 sm:p-6">
        {filteredOrders.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#D6D3CD] bg-white px-6 py-12 text-center">
            <p className="text-base font-semibold text-[#1C1917]">
              سفارشی با فیلترهای فعلی در کارگاه یافت نشد
            </p>
            <p className="mt-1.5 text-sm text-[#57534E]">
              عبارت جستجو یا فیلتر ایستگاه انتخاب‌شده نتیجه فعالی ندارد.
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-4 inline-flex min-h-[42px] cursor-pointer items-center rounded-md bg-[#292524] px-4 py-2 text-sm font-medium text-white hover:bg-[#1C1917] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
            >
              پاک کردن فیلترها و نمایش همه سفارش‌ها
            </button>
          </div>
        ) : activeTab === "board" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Orders List Column (Primary Work Queue) */}
            <div className="space-y-2.5 lg:col-span-7">
              <div className="flex items-center justify-between px-1 text-xs text-[#57534E]">
                <span>سفارش‌های فعال کارگاه</span>
                <span className="nums-fa">
                  {toFaDigits(filteredOrders.length)} سفارش
                </span>
              </div>

              {filteredOrders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const stageMeta = STATION_MAP[order.currentStage];
                return (
                  <button
                    key={order.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedOrderId(order.id)}
                    className={cn(
                      "w-full cursor-pointer rounded-lg border p-4 text-right transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                      isSelected
                        ? "border-[#C2410C] bg-white ring-1 ring-[#C2410C]"
                        : order.delayed
                        ? "border-[#FECACA] bg-white hover:border-[#EF4444]"
                        : "border-[#E5E2DC] bg-white hover:border-[#A8A29E]"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#57534E] nums-fa">
                            {order.code}
                          </span>
                          {order.priority === "HIGH" && (
                            <span className="rounded border border-[#FED7AA] bg-[#FFF7ED] px-1.5 py-0.5 text-[11px] font-medium text-[#C2410C]">
                              اولویت بالا
                            </span>
                          )}
                          {order.delayed && (
                            <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-medium text-[#B91C1C]">
                              <AlertTriangle
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              دارای تاخیر
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-sm font-bold text-[#1C1917] sm:text-base">
                          {order.projectTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#57534E]">
                          مشتری: {order.customerName} | {order.productSummary}
                        </p>
                      </div>

                      <div className="text-left">
                        <span className="inline-block rounded border border-[#D6D3CD] bg-[#F6F5F1] px-2 py-1 text-xs font-semibold text-[#1C1917]">
                          {stageMeta.nameFa}
                        </span>
                        <div className="mt-1 text-[11px] text-[#57534E] nums-fa">
                          تحویل: {order.dueDateFa}
                        </div>
                      </div>
                    </div>

                    {/* Progress & Operator footer */}
                    <div className="mt-3.5 border-t border-[#F1EFEA] pt-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#57534E]">
                          اپراتور مسئول:{" "}
                          <strong className="font-medium text-[#1C1917]">
                            {order.operatorName}
                          </strong>
                        </span>
                        <span className="font-semibold text-[#1C1917] nums-fa">
                          {toFaDigits(order.piecesDone)} از{" "}
                          {toFaDigits(order.piecesTotal)} قطعه (
                          {toFaDigits(order.progressPercent)}٪)
                        </span>
                      </div>
                      <div
                        className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-[#E5E2DC]"
                        aria-hidden="true"
                      >
                        <div
                          className={cn(
                            "h-full transition-all duration-300",
                            order.delayed ? "bg-[#B91C1C]" : "bg-[#292524]"
                          )}
                          style={{ width: `${order.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Order Inspector Pane */}
            <div className="lg:col-span-5">
              {selectedOrder ? (
                <aside
                  aria-label="جزئیات سفارش انتخاب‌شده"
                  className="sticky top-4 rounded-lg border border-[#D6D3CD] bg-white p-4 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-[#EEECE7] pb-4">
                    <div>
                      <span className="font-mono text-xs font-semibold text-[#78716C]">
                        {selectedOrder.code}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-[#1C1917]">
                        {selectedOrder.projectTitle}
                      </h3>
                      <p className="mt-1 text-xs text-[#57534E]">
                        {selectedOrder.customerName} | مسئول فعلی:{" "}
                        {selectedOrder.operatorName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("treemap")}
                      className="min-h-[36px] shrink-0 cursor-pointer rounded-md border border-[#D6D3CD] bg-[#FAFAF8] px-2.5 py-1 text-xs font-medium text-[#1C1917] hover:bg-[#F1EFEA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                    >
                      مشاهده ورق‌ها و قطعات
                    </button>
                  </div>

                  {/* Delay Notice if delayed */}
                  {selectedOrder.delayed && selectedOrder.delayReasonFa && (
                    <div
                      role="alert"
                      className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]"
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>هشدار توقف یا تاخیر ایستگاه</span>
                      </div>
                      <p className="mt-1 leading-relaxed">
                        {selectedOrder.delayReasonFa}
                      </p>
                    </div>
                  )}

                  {/* Station Breakdown */}
                  <div className="mt-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <h4 className="text-xs font-bold text-[#1C1917]">
                        پراکندگی قطعات در ایستگاه‌ها
                      </h4>
                      <span className="text-xs text-[#57534E] nums-fa">
                        پیشرفت کل: {toFaDigits(selectedOrder.progressPercent)}٪
                      </span>
                    </div>

                    <div className="divide-y divide-[#F1EFEA] rounded-md border border-[#E5E2DC]">
                      {WORKSHOP_STATIONS.map((station) => {
                        const count =
                          selectedOrder.stationPieceCounts[station.code] ?? 0;
                        const isCurrent =
                          selectedOrder.currentStage === station.code;
                        if (count === 0 && !isCurrent) return null;
                        return (
                          <div
                            key={station.code}
                            className={cn(
                              "flex items-center justify-between px-3 py-2.5 text-xs",
                              isCurrent ? "bg-[#FFF7ED]" : "bg-white"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-5 text-[#78716C] nums-fa">
                                {toFaDigits(station.order)}.
                              </span>
                              <span
                                className={cn(
                                  "font-medium",
                                  isCurrent
                                    ? "font-bold text-[#9A3412]"
                                    : "text-[#1C1917]"
                                )}
                              >
                                {station.nameFa}
                              </span>
                              {isCurrent && (
                                <span className="rounded bg-[#C2410C] px-1.5 py-0.5 text-[10px] font-medium text-white">
                                  ایستگاه فعلی
                                </span>
                              )}
                            </div>
                            <span className="font-bold text-[#1C1917] nums-fa">
                              {toFaDigits(count)} قطعه
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Handoff Action */}
                  <div className="mt-5 border-t border-[#EEECE7] pt-4">
                    <button
                      type="button"
                      disabled={handoffBusy}
                      onClick={() => handleAdvanceStation(selectedOrder)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                    >
                      <PackageCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {handoffBusy
                          ? "در حال ثبت تحویل ایستگاه..."
                          : getNextStation(selectedOrder.currentStage)
                          ? `ثبت تحویل به ایستگاه ${
                              STATION_MAP[
                                getNextStation(selectedOrder.currentStage)!
                              ].shortFa
                            }`
                          : "تکمیل مرحله پایانی کنترل کیفیت"}
                      </span>
                    </button>
                  </div>
                </aside>
              ) : null}
            </div>
          </div>
        ) : (
          /* TreeMap Mode: Order -> Sheets -> Pieces */
          <div className="space-y-5">
            {/* Order selector strip for TreeMap */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#57534E]">
                انتخاب سفارش برای نقشه درختی:
              </span>
              {filteredOrders.map((order) => {
                const active = selectedOrder?.id === order.id;
                const hasDefect = getOrderHasDefect(order);
                return (
                  <button
                    key={order.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedOrderId(order.id);
                      setSelectedPieceId(null);
                    }}
                    className={cn(
                      "min-h-[38px] cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                      active
                        ? "border-[#292524] bg-[#292524] text-white"
                        : "border-[#D6D3CD] bg-white text-[#1C1917] hover:border-[#8B5E34]"
                    )}
                  >
                    <span className="font-mono">{order.code}</span>
                    <span className="mx-1.5 text-[#A8A29E]">|</span>
                    <span>{order.customerName}</span>
                    {hasDefect && (
                      <span
                        className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#EF4444]"
                        title="دارای قطعه معیوب"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedOrder && (
              <div className="rounded-lg border border-[#D6D3CD] bg-white p-4 sm:p-5">
                {/* Order root summary */}
                <div className="flex flex-col justify-between gap-3 border-b border-[#E5E2DC] pb-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <Layers
                        className="h-4 w-4 text-[#8B5E34]"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-xs font-bold text-[#57534E]">
                        {selectedOrder.code}
                      </span>
                      <h3 className="text-base font-bold text-[#1C1917]">
                        {selectedOrder.projectTitle}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-[#57534E]">
                      {selectedOrder.productSummary} | ایستگاه فعلی:{" "}
                      <strong className="text-[#1C1917]">
                        {STATION_MAP[selectedOrder.currentStage].nameFa}
                      </strong>
                    </p>
                  </div>
                  <div className="text-xs text-[#57534E] nums-fa">
                    {toFaDigits(selectedOrder.sheets.length)} گروه ورق |{" "}
                    {toFaDigits(selectedOrder.piecesDone)} از{" "}
                    {toFaDigits(selectedOrder.piecesTotal)} قطعه تکمیل
                  </div>
                </div>

                {/* Sheets & Pieces Tree */}
                <div className="mt-4 space-y-5">
                  {selectedOrder.sheets.map((sheet) => (
                    <div
                      key={sheet.sheetId}
                      className="rounded-md border border-[#E5E2DC] bg-[#FAFAF8] p-3.5 sm:p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2DC] pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-[#292524] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                              {sheet.sheetCode}
                            </span>
                            <span className="text-sm font-bold text-[#1C1917]">
                              {sheet.materialName}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#57534E] nums-fa">
                            ابعاد ورق خام: {sheet.dimensionsLabel}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-[#57534E] nums-fa">
                          {toFaDigits(sheet.pieces.length)} ردیف قطعه
                        </span>
                      </div>

                      <div className="mt-3 space-y-2.5">
                        {sheet.pieces.map((piece) => {
                          const stateMeta = WORK_STATE_META[piece.workState];
                          const isExpanded = selectedPieceId === piece.id;
                          return (
                            <div
                              key={piece.id}
                              className={cn(
                                "rounded-md border p-3 transition-colors",
                                stateMeta.rowClass
                              )}
                            >
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-bold text-[#1C1917]">
                                      {piece.code}
                                    </span>
                                    <span className="text-sm font-semibold text-[#1C1917]">
                                      {piece.nameFa}
                                    </span>
                                    <span
                                      className={cn(
                                        "rounded border px-2 py-0.5 text-[11px] font-medium",
                                        stateMeta.badgeClass
                                      )}
                                    >
                                      {stateMeta.labelFa}
                                    </span>
                                    {piece.hasCnc && (
                                      <span className="inline-flex items-center gap-1 rounded border border-[#D6D3CD] bg-[#F5F4F0] px-1.5 py-0.5 text-[11px] text-[#44403C]">
                                        <Wrench
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                        CNC
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#57534E] nums-fa">
                                    <span>
                                      ابعاد: {toFaDigits(piece.lengthMm)} ×{" "}
                                      {toFaDigits(piece.widthMm)} ×{" "}
                                      {toFaDigits(piece.thicknessMm)} میل
                                    </span>
                                    <span>تعداد: {toFaDigits(piece.qty)}</span>
                                    <span>نوار: {piece.edgeBands}</span>
                                    <span>
                                      ایستگاه:{" "}
                                      {STATION_MAP[piece.currentStation].nameFa}
                                    </span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setSelectedPieceId((prev) =>
                                      prev === piece.id ? null : piece.id
                                    )
                                  }
                                  className="min-h-[38px] shrink-0 cursor-pointer rounded-md border border-[#D6D3CD] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                                >
                                  {isExpanded
                                    ? "بستن کنترل وضعیت"
                                    : "تغییر وضعیت قطعه"}
                                </button>
                              </div>

                              {/* Defect Reason Box */}
                              {piece.workState === "defective" &&
                                piece.defectReasonFa && (
                                  <div className="mt-2.5 flex items-start gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                                    <AlertTriangle
                                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>علت ایراد: {piece.defectReasonFa}</span>
                                  </div>
                                )}

                              {/* Expanded interactive piece controls */}
                              {isExpanded && (
                                <div className="mt-3 border-t border-[#E5E2DC] pt-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {(
                                      [
                                        "pending",
                                        "in_progress",
                                        "done",
                                        "defective",
                                      ] as PieceWorkState[]
                                    ).map((st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => {
                                          if (
                                            st === "defective" &&
                                            !newDefectNote.trim() &&
                                            !piece.defectReasonFa
                                          ) {
                                            handleUpdatePieceState(
                                              selectedOrder.id,
                                              sheet.sheetId,
                                              piece,
                                              "defective",
                                              "ثبت ایراد کیفی توسط ناظر کارگاه"
                                            );
                                            return;
                                          }
                                          handleUpdatePieceState(
                                            selectedOrder.id,
                                            sheet.sheetId,
                                            piece,
                                            st,
                                            newDefectNote
                                          );
                                        }}
                                        className={cn(
                                          "min-h-[36px] cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                                          piece.workState === st
                                            ? "border-[#292524] bg-[#292524] text-white"
                                            : "border-[#D6D3CD] bg-white text-[#1C1917] hover:bg-[#F5F4F0]"
                                        )}
                                      >
                                        {WORK_STATE_META[st].labelFa}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                    <label
                                      htmlFor={`defect-${piece.id}`}
                                      className="sr-only"
                                    >
                                      یادداشت علت ایراد قطعه
                                    </label>
                                    <input
                                      id={`defect-${piece.id}`}
                                      type="text"
                                      value={newDefectNote}
                                      onChange={(e) =>
                                        setNewDefectNote(e.target.value)
                                      }
                                      placeholder="در صورت ثبت ایراد، دلیل فنی را بنویسید (مثلا لب‌پریدگی نوار)..."
                                      className="min-h-[38px] flex-1 rounded border border-[#D6D3CD] bg-white px-3 text-xs text-[#1C1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdatePieceState(
                                          selectedOrder.id,
                                          sheet.sheetId,
                                          piece,
                                          "defective",
                                          newDefectNote
                                        )
                                      }
                                      className="min-h-[38px] cursor-pointer rounded border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                                    >
                                      ثبت ایراد با یادداشت
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Pre-Production / Release Queue */}
        <div className="mt-6 rounded-lg border border-[#D6D3CD] bg-white">
          <button
            type="button"
            aria-expanded={intakeExpanded}
            onClick={() => setIntakeExpanded((prev) => !prev)}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-3 text-right hover:bg-[#FAFAF8] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#C2410C] sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-bold text-[#1C1917]">
                صف پیش‌تولید و آزادسازی به کارگاه
              </h3>
              <span className="rounded border border-[#D6D3CD] bg-[#F6F5F1] px-2 py-0.5 text-xs font-medium text-[#1C1917] nums-fa">
                {toFaDigits(pendingOrders.length)} پرونده
              </span>
            </div>
            {intakeExpanded ? (
              <ChevronUp className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="h-4 w-4 text-[#57534E]"
                aria-hidden="true"
              />
            )}
          </button>

          {intakeExpanded && (
            <div className="border-t border-[#E5E2DC] p-4 sm:p-5">
              {pendingOrders.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-[#E5E2DC] bg-[#FAFAF8] px-4 py-4 text-sm text-[#57534E]">
                  <Check
                    className="h-4 w-4 text-[#15803D]"
                    aria-hidden="true"
                  />
                  <span>
                    همه سفارش‌های تاییدشده صف پیش‌تولید به کارگاه آزادسازی
                    شده‌اند.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-[#EEECE7]">
                  {pendingOrders.map((pending) => {
                    const isReady = pending.stageCode === "READY_RELEASE";
                    const isReleasing = releasingId === pending.id;
                    return (
                      <div
                        key={pending.id}
                        className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 md:flex-row md:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#57534E]">
                              {pending.code}
                            </span>
                            <span className="text-sm font-bold text-[#1C1917]">
                              {pending.projectTitle}
                            </span>
                            <span
                              className={cn(
                                "rounded border px-2 py-0.5 text-[11px] font-medium",
                                isReady
                                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D]"
                                  : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                              )}
                            >
                              {pending.stageLabelFa}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#57534E] nums-fa">
                            <span>مشتری: {pending.customerName}</span>
                            <span>
                              برآورد قطعات: {toFaDigits(pending.piecesEstimate)}{" "}
                              عدد
                            </span>
                            <span>
                              ارزش: {formatTomanFa(pending.estimatedAmountToman)}
                            </span>
                            <span>بروزرسانی: {pending.updatedAtFa}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isReleasing}
                          onClick={() => handleReleasePending(pending)}
                          className={cn(
                            "inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                            isReady
                              ? "bg-[#C2410C] text-white hover:bg-[#9A3412]"
                              : "border border-[#292524] bg-white text-[#1C1917] hover:bg-[#292524] hover:text-white"
                          )}
                        >
                          <span>
                            {isReleasing
                              ? "در حال انتقال به خط برش..."
                              : isReady
                              ? "آزادسازی به کارگاه"
                              : "تایید و آزادسازی به برش"}
                          </span>
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
