"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  PackageCheck,
  Search,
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
  type WorkshopStationCode,
} from "../../_data/bakeoff-data";

type WorkshopViewMode = "board" | "treemap";
type QuickFilter = "ALL" | "DELAYED" | "QC_READY" | "HIGH_PRIORITY";

const WORK_STATE_META: Record<
  PieceWorkState,
  { labelFa: string; dotClass: string; badgeClass: string }
> = {
  done: {
    labelFa: "تکمیل‌شده",
    dotClass: "bg-[#16a34a]",
    badgeClass: "bg-[#16a34a]/10 text-[#15803d] border-[#16a34a]/20",
  },
  in_progress: {
    labelFa: "در حال اجرا",
    dotClass: "bg-[#9a4710]",
    badgeClass: "bg-[#9a4710]/10 text-[#9a4710] border-[#9a4710]/20",
  },
  pending: {
    labelFa: "در صف ایستگاه",
    dotClass: "bg-[#766f65]",
    badgeClass: "bg-[#1c1915]/[0.05] text-[#575148] border-[#1c1915]/[0.1]",
  },
  defective: {
    labelFa: "ایراد کیفی",
    dotClass: "bg-[#dc2626]",
    badgeClass: "bg-[#dc2626]/10 text-[#b91c1c] border-[#dc2626]/25",
  },
};

const QUICK_FILTERS: { id: QuickFilter; labelFa: string }[] = [
  { id: "ALL", labelFa: "همه" },
  { id: "DELAYED", labelFa: "دارای تاخیر" },
  { id: "QC_READY", labelFa: "آماده QC" },
  { id: "HIGH_PRIORITY", labelFa: "اولویت بالا" },
];

export function UnslopLiveWorkshop() {
  const [viewMode, setViewMode] = useState<WorkshopViewMode>("board");
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [stationFilter, setStationFilter] = useState<WorkshopStationCode | null>(
    null,
  );

  const [orders, setOrders] = useState<LiveOrderItem[]>(LIVE_ORDERS);
  const [pendingOrders, setPendingOrders] = useState<PendingIntakeOrder[]>(
    PENDING_INTAKE_ORDERS,
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    LIVE_ORDERS[0]?.id ?? "",
  );
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(
    LIVE_ORDERS[0]?.sheets[0]?.pieces[0]?.id ?? null,
  );
  const [intakeOpen, setIntakeOpen] = useState<boolean>(true);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const stationNameMap = useMemo(() => {
    const map = new Map<WorkshopStationCode, string>();
    for (const s of WORKSHOP_STATIONS) {
      map.set(s.code, s.nameFa);
    }
    return map;
  }, []);

  const stationShortMap = useMemo(() => {
    const map = new Map<WorkshopStationCode, string>();
    for (const s of WORKSHOP_STATIONS) {
      map.set(s.code, s.shortFa);
    }
    return map;
  }, []);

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
  }, [orders, quickFilter, searchQuery, stationFilter]);

  const selectedOrder = useMemo(() => {
    return (
      filteredOrders.find((o) => o.id === selectedOrderId) ??
      orders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      orders[0] ??
      null
    );
  }, [filteredOrders, orders, selectedOrderId]);

  const selectedPiece: OrderSheetPiece | null = useMemo(() => {
    if (!selectedOrder) return null;
    for (const sh of selectedOrder.sheets) {
      const found = sh.pieces.find((p) => p.id === selectedPieceId);
      if (found) return found;
    }
    return selectedOrder.sheets[0]?.pieces[0] ?? null;
  }, [selectedOrder, selectedPieceId]);

  const metrics = useMemo(() => {
    const totalActive = orders.length;
    const delayedCount = orders.filter((o) => o.delayed).length;
    const totalPieces = orders.reduce((sum, o) => sum + o.piecesTotal, 0);
    const donePieces = orders.reduce((sum, o) => sum + o.piecesDone, 0);
    const qcReadyCount = orders.filter(
      (o) => o.currentStage === "QC_PACK" || (o.stationPieceCounts.QC_PACK ?? 0) > 0,
    ).length;
    return {
      totalActive,
      delayedCount,
      totalPieces,
      donePieces,
      qcReadyCount,
    };
  }, [orders]);

  function handleSelectOrder(order: LiveOrderItem) {
    setSelectedOrderId(order.id);
    setSelectedPieceId(order.sheets[0]?.pieces[0]?.id ?? null);
  }

  function handleAdvanceStation(order: LiveOrderItem) {
    const currentIndex = WORKSHOP_STATIONS.findIndex(
      (s) => s.code === order.currentStage,
    );
    if (currentIndex < 0 || currentIndex >= WORKSHOP_STATIONS.length - 1) {
      setActionNotice(
        `سفارش ${toFaDigits(order.code)} در ایستگاه پایانی کنترل کیفیت قرار دارد`,
      );
      return;
    }
    const nextStation = WORKSHOP_STATIONS[currentIndex + 1];
    setOrders((prev) =>
      prev.map((item) => {
        if (item.id !== order.id) return item;
        const nextDone = Math.min(item.piecesTotal, item.piecesDone + 3);
        const nextProgress = Math.min(
          100,
          Math.round((nextDone / Math.max(1, item.piecesTotal)) * 100),
        );
        return {
          ...item,
          currentStage: nextStation.code,
          piecesDone: nextDone,
          progressPercent: nextProgress,
          delayed: false,
          delayReasonFa: undefined,
        };
      }),
    );
    setActionNotice(
      `تحویل ایستگاه برای ${order.code} ثبت و به «${nextStation.nameFa}» منتقل شد`,
    );
  }

  function handleCyclePieceState(pieceId: string, nextState: PieceWorkState) {
    if (!selectedOrder) return;
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== selectedOrder.id) return ord;
        return {
          ...ord,
          sheets: ord.sheets.map((sh) => ({
            ...sh,
            pieces: sh.pieces.map((p) => {
              if (p.id !== pieceId) return p;
              return {
                ...p,
                workState: nextState,
                defectReasonFa:
                  nextState === "defective"
                    ? p.defectReasonFa ?? "نیاز به بازبینی لبه‌ها پیش از رنگ"
                    : undefined,
              };
            }),
          })),
        };
      }),
    );
    setActionNotice(`وضعیت قطعه به «${WORK_STATE_META[nextState].labelFa}» به‌روزرسانی شد`);
  }

  function handlePendingAction(intake: PendingIntakeOrder) {
    if (intake.stageCode !== "READY_RELEASE") {
      setPendingOrders((prev) =>
        prev.map((item) =>
          item.id === intake.id
            ? {
                ...item,
                stageCode: "READY_RELEASE",
                stageLabelFa: "تایید شد — آماده آزادسازی به کارگاه",
                updatedAtFa: "اکنون",
              }
            : item,
        ),
      );
      setActionNotice(`سفارش ${intake.code} تایید فنی شد و آماده آزادسازی است`);
      return;
    }

    const newLiveOrder: LiveOrderItem = {
      id: `live-${intake.id}`,
      code: intake.code,
      projectTitle: intake.projectTitle,
      customerName: intake.customerName,
      productSummary: "آزادسازی‌شده از صف پیش‌تولید — ام‌دی‌اف ۱۸ میل",
      currentStage: "SAW",
      operatorName: "رضا نوروزی",
      dueDateFa: "۱۴۰۵/۱۰/۱۲",
      delayed: false,
      priority: "NORMAL",
      piecesTotal: intake.piecesEstimate,
      piecesDone: 0,
      progressPercent: 4,
      stationPieceCounts: {
        SAW: intake.piecesEstimate,
      },
      sheets: [
        {
          sheetId: `sh-${intake.id}-1`,
          sheetCode: "SH-01",
          materialName: "ام‌دی‌اف خام ۱۸ میل آرین‌سینا",
          dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
          pieces: [
            {
              id: `p-${intake.id}-1`,
              code: "PN-01",
              nameFa: "قطعه اصلی برش اولیه",
              lengthMm: 2100,
              widthMm: 580,
              thicknessMm: 18,
              qty: Math.max(2, Math.floor(intake.piecesEstimate / 4)),
              edgeBands: "۲ طرف ۲ میل",
              hasCnc: true,
              currentStation: "SAW",
              workState: "pending",
            },
          ],
        },
      ],
    };

    setPendingOrders((prev) => prev.filter((item) => item.id !== intake.id));
    setOrders((prev) => [newLiveOrder, ...prev]);
    setSelectedOrderId(newLiveOrder.id);
    setSelectedPieceId(newLiveOrder.sheets[0]?.pieces[0]?.id ?? null);
    setActionNotice(`سفارش ${intake.code} به ایستگاه «برش ورق» آزادسازی شد`);
  }

  return (
    <section
      dir="rtl"
      lang="fa"
      className="w-full rounded-2xl border border-[#1c1915]/[0.09] bg-[#f7f5f0] p-4 sm:p-6 text-[#1c1915] tracking-normal"
    >
      {/* Top Header Row */}
      <header className="flex flex-col gap-4 border-b border-[#1c1915]/[0.09] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[13px] text-[#766f65]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#16a34a]" />
            <span>خط تولید کارگاه چوب</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {toFaDigits(WORKSHOP_STATIONS.length)} ایستگاه فعال
            </span>
          </div>
          <h2 className="text-[20px] font-medium leading-[1.35] text-[#1c1915]">
            کارگاه زنده و رهگیری قطعات
          </h2>
        </div>

        {/* Segmented Mode Switcher */}
        <div
          role="tablist"
          aria-label="حالت نمایش کارگاه"
          className="inline-flex items-center gap-1 rounded-xl border border-[#1c1915]/[0.09] bg-[#efece5] p-1 self-start lg:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "board"}
            onClick={() => setViewMode("board")}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
              viewMode === "board"
                ? "bg-[#fdfcf9] text-[#1c1915] shadow-[0_1px_2px_rgba(28,25,21,0.06)] border border-[#1c1915]/[0.08]"
                : "text-[#575148] hover:text-[#1c1915]",
            )}
          >
            <Wrench className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>تابلوی زنده مراحل</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "treemap"}
            onClick={() => setViewMode("treemap")}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
              viewMode === "treemap"
                ? "bg-[#fdfcf9] text-[#1c1915] shadow-[0_1px_2px_rgba(28,25,21,0.06)] border border-[#1c1915]/[0.08]"
                : "text-[#575148] hover:text-[#1c1915]",
            )}
          >
            <Layers className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>نقشه درختی سفارش</span>
          </button>
        </div>
      </header>

      {/* Action Feedback Bar */}
      {actionNotice ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#9a4710]/20 bg-[#9a4710]/[0.06] px-4 py-2.5 text-[13px] text-[#1c1915]">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-[#9a4710]" strokeWidth={1.5} />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="بستن پیام"
            className="rounded-md p-1 text-[#766f65] hover:bg-[#1c1915]/[0.06] hover:text-[#1c1915] transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      ) : null}

      {/* Compact Metric Row — Numbers Only, No Sparkline Noise */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[13px] text-[#766f65]">سفارش‌های فعال خط</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-[28px] font-medium leading-none tabular-nums text-[#1c1915]">
              {toFaDigits(metrics.totalActive)}
            </span>
            <span className="text-[13px] text-[#575148] tabular-nums">
              {toFaDigits(pendingOrders.length)} در صف پیش‌تولید
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[13px] text-[#766f65]">پیشرفت کل قطعات</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-[28px] font-medium leading-none tabular-nums text-[#1c1915]">
              {toFaDigits(metrics.donePieces)}
            </span>
            <span className="text-[13px] text-[#575148] tabular-nums">
              از {toFaDigits(metrics.totalPieces)} قطعه کل
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[13px] text-[#766f65]">سفارش‌های دارای تاخیر</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "text-[28px] font-medium leading-none tabular-nums",
                metrics.delayedCount > 0 ? "text-[#dc2626]" : "text-[#1c1915]",
              )}
            >
              {toFaDigits(metrics.delayedCount)}
            </span>
            <span className="text-[13px] text-[#575148]">نیازمند پیگیری ایستگاه</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[13px] text-[#766f65]">آماده کنترل کیفیت</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-[28px] font-medium leading-none tabular-nums text-[#9a4710]">
              {toFaDigits(metrics.qcReadyCount)}
            </span>
            <span className="text-[13px] text-[#575148]">ایستگاه پایانی بسته</span>
          </div>
        </div>
      </div>

      {/* 10-Station Production Route Bar */}
      <div className="mt-4 rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2 text-[14px] font-medium text-[#1c1915]">
            <span>زنجیره ایستگاه‌های کارگاه</span>
            <span className="text-[13px] font-normal text-[#766f65]">
              (برای فیلتر سفارش روی ایستگاه کلیک کنید)
            </span>
          </div>
          {stationFilter ? (
            <button
              type="button"
              onClick={() => setStationFilter(null)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1c1915]/[0.1] bg-[#efece5] px-3 text-[13px] text-[#1c1915] hover:bg-[#e5e1d8] transition-colors duration-150"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>حذف فیلتر {stationShortMap.get(stationFilter)}</span>
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
          {WORKSHOP_STATIONS.map((station) => {
            const isFiltered = stationFilter === station.code;
            const isOrderCurrent = selectedOrder?.currentStage === station.code;
            const selectedOrderPieces =
              selectedOrder?.stationPieceCounts[station.code] ?? 0;

            return (
              <button
                key={station.code}
                type="button"
                onClick={() =>
                  setStationFilter((curr) =>
                    curr === station.code ? null : station.code,
                  )
                }
                className={cn(
                  "flex flex-col items-start justify-between rounded-lg border p-2.5 text-start transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
                  isFiltered
                    ? "border-[#9a4710] bg-[#9a4710]/[0.08]"
                    : isOrderCurrent
                      ? "border-[#9a4710]/50 bg-[#efece5]"
                      : "border-[#1c1915]/[0.08] bg-[#f7f5f0] hover:bg-[#efece5]",
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-[12px] tabular-nums text-[#766f65]">
                    {toFaDigits(station.order)}
                  </span>
                  {isOrderCurrent ? (
                    <span
                      className="h-2 w-2 rounded-full bg-[#9a4710]"
                      title="ایستگاه فعلی سفارش انتخاب‌شده"
                    />
                  ) : null}
                </div>
                <div className="mt-1.5 text-[13px] font-medium leading-[1.35] text-[#1c1915]">
                  {station.shortFa}
                </div>
                <div className="mt-2 flex w-full items-center justify-between text-[12px] tabular-nums text-[#575148]">
                  <span>{toFaDigits(station.activePiecesCount)} قطعه</span>
                  {selectedOrderPieces > 0 ? (
                    <span className="text-[#9a4710] font-medium">
                      +{toFaDigits(selectedOrderPieces)}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Quick Filter Bar */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#766f65]"
            strokeWidth={1.5}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو در کد، پروژه یا مشتری"
            className="h-10 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#fdfcf9] ps-9 pe-3 text-[14px] text-[#1c1915] placeholder:text-[#766f65] focus:border-[#9a4710] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {QUICK_FILTERS.map((f) => {
            const active = quickFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setQuickFilter(f.id)}
                className={cn(
                  "h-9 rounded-lg border px-3 text-[13px] font-medium transition-colors duration-150 active:scale-[0.98]",
                  active
                    ? "border-[#1c1915] bg-[#1c1915] text-[#fdfcf9]"
                    : "border-[#1c1915]/[0.1] bg-[#fdfcf9] text-[#575148] hover:bg-[#efece5] hover:text-[#1c1915]",
                )}
              >
                {f.labelFa}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area: Master-Detail Split */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Orders List Column */}
        <div className="lg:col-span-5 space-y-2">
          {filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-6 text-center text-[14px] text-[#575148]">
              سفارشی با این فیلتر یافت نشد
            </div>
          ) : (
            filteredOrders.map((order) => {
              const isSelected = selectedOrder?.id === order.id;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => handleSelectOrder(order)}
                  className={cn(
                    "w-full rounded-xl border p-4 text-start transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    isSelected
                      ? "border-[#9a4710] bg-[#fdfcf9] shadow-[0_1px_2px_rgba(28,25,21,0.06)]"
                      : "border-[#1c1915]/[0.09] bg-[#fdfcf9] hover:bg-[#efece5]/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-[#1c1915]/[0.1] bg-[#efece5] px-2 py-0.5 text-[12px] font-medium text-[#1c1915] tabular-nums">
                        <bdi dir="ltr">{toFaDigits(order.code)}</bdi>
                      </span>
                      {order.priority === "HIGH" ? (
                        <span className="text-[12px] font-medium text-[#9a4710]">
                          اولویت بالا
                        </span>
                      ) : null}
                    </div>
                    {order.delayed ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#dc2626]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        <span>دارای تاخیر</span>
                      </span>
                    ) : (
                      <span className="text-[12px] text-[#575148]">
                        {stationShortMap.get(order.currentStage)}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 text-[15px] font-medium leading-[1.4] text-[#1c1915]">
                    {order.projectTitle}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#575148]">
                    <span>{order.customerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>مسئول: {order.operatorName}</span>
                  </div>

                  {/* RTL Progress Bar (fills from right edge) */}
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[12px] text-[#766f65] tabular-nums">
                      <span>
                        {toFaDigits(order.piecesDone)} از {toFaDigits(order.piecesTotal)} قطعه
                      </span>
                      <span className="font-medium text-[#1c1915]">
                        {toFaDigits(order.progressPercent)}٪
                      </span>
                    </div>
                    <div className="mt-1.5 flex h-1.5 w-full justify-start overflow-hidden rounded-full bg-[#1c1915]/[0.08]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-300",
                          order.delayed ? "bg-[#dc2626]" : "bg-[#9a4710]",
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

        {/* Selected Order Detail / TreeMap Inspector */}
        <div className="lg:col-span-7">
          {selectedOrder ? (
            viewMode === "board" ? (
              <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-5 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
                <div className="flex flex-col gap-3 border-b border-[#1c1915]/[0.08] pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#766f65]">
                      <bdi dir="ltr" className="font-medium text-[#1c1915]">
                        {toFaDigits(selectedOrder.code)}
                      </bdi>
                      <span aria-hidden="true">·</span>
                      <span>موعد تحویل: {selectedOrder.dueDateFa}</span>
                    </div>
                    <h3 className="text-[18px] font-medium leading-[1.35] text-[#1c1915]">
                      {selectedOrder.projectTitle}
                    </h3>
                    <p className="text-[14px] leading-[1.6] text-[#575148]">
                      {selectedOrder.productSummary}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdvanceStation(selectedOrder)}
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#9a4710] px-4 text-[13px] font-medium text-[#fdfcf9] hover:bg-[#823b0c] transition-colors duration-150 active:scale-[0.98]"
                    >
                      <PackageCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      <span>ثبت تحویل ایستگاه</span>
                    </button>
                  </div>
                </div>

                {/* Operator & Current Stage Strip */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#f7f5f0] p-3">
                    <div className="text-[12px] text-[#766f65]">ایستگاه فعلی</div>
                    <div className="mt-1 text-[14px] font-medium text-[#1c1915]">
                      {stationNameMap.get(selectedOrder.currentStage)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#f7f5f0] p-3">
                    <div className="text-[12px] text-[#766f65]">اپراتور مسئول</div>
                    <div className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-[#1c1915]">
                      <User className="h-4 w-4 shrink-0 text-[#766f65]" strokeWidth={1.5} />
                      <span>{selectedOrder.operatorName}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#f7f5f0] p-3">
                    <div className="text-[12px] text-[#766f65]">مشتری</div>
                    <div className="mt-1 text-[14px] font-medium text-[#1c1915]">
                      {selectedOrder.customerName}
                    </div>
                  </div>
                </div>

                {/* Delay Notice */}
                {selectedOrder.delayed && selectedOrder.delayReasonFa ? (
                  <div className="mt-4 flex items-start gap-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/[0.06] p-3.5 text-[13px] leading-[1.6] text-[#991b1b]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#dc2626]" strokeWidth={1.5} />
                    <div>
                      <span className="font-medium">علت تاخیر: </span>
                      <span>{selectedOrder.delayReasonFa}</span>
                    </div>
                  </div>
                ) : null}

                {/* Station Breakdown */}
                <div className="mt-5">
                  <div className="flex items-center justify-between pb-2.5">
                    <h4 className="text-[14px] font-medium text-[#1c1915]">
                      توزیع قطعات در ایستگاه‌ها
                    </h4>
                    <button
                      type="button"
                      onClick={() => setViewMode("treemap")}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#9a4710] hover:underline"
                    >
                      <span>مشاهده نقشه درختی ورق‌ها</span>
                      <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="divide-y divide-[#1c1915]/[0.07] rounded-lg border border-[#1c1915]/[0.08] bg-[#f7f5f0]">
                    {WORKSHOP_STATIONS.map((station) => {
                      const count =
                        selectedOrder.stationPieceCounts[station.code] ?? 0;
                      const isCurrent =
                        selectedOrder.currentStage === station.code;
                      if (count === 0 && !isCurrent) return null;
                      const sharePct = Math.round(
                        (count / Math.max(1, selectedOrder.piecesTotal)) * 100,
                      );
                      return (
                        <div
                          key={station.code}
                          className="flex h-11 items-center gap-3 px-3.5 text-[13px]"
                        >
                          <div className="flex w-36 shrink-0 items-center gap-2">
                            <span
                              className={cn(
                                "h-2 w-2 shrink-0 rounded-full",
                                isCurrent ? "bg-[#9a4710]" : "bg-[#766f65]/50",
                              )}
                            />
                            <span
                              className={cn(
                                "truncate",
                                isCurrent
                                  ? "font-medium text-[#1c1915]"
                                  : "text-[#575148]",
                              )}
                            >
                              {station.nameFa}
                            </span>
                          </div>
                          <div className="flex flex-1 items-center justify-start">
                            <div className="flex h-2 w-full justify-start overflow-hidden rounded-full bg-[#1c1915]/[0.08]">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  isCurrent ? "bg-[#9a4710]" : "bg-[#575148]/60",
                                )}
                                style={{ width: `${Math.max(4, sharePct)}%` }}
                              />
                            </div>
                          </div>
                          <div className="w-20 shrink-0 text-end tabular-nums text-[#1c1915]">
                            {toFaDigits(count)} قطعه
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              /* Order TreeMap Mode */
              <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-5 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
                <div className="flex flex-col gap-2 border-b border-[#1c1915]/[0.08] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-[13px] text-[#766f65]">
                      <span>نقشه درختی ورق و قطعات</span>
                      <span aria-hidden="true">·</span>
                      <bdi dir="ltr" className="font-medium text-[#1c1915]">
                        {toFaDigits(selectedOrder.code)}
                      </bdi>
                    </div>
                    <h3 className="mt-0.5 text-[17px] font-medium text-[#1c1915]">
                      {selectedOrder.projectTitle}
                    </h3>
                  </div>

                  {/* State Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#575148]">
                    {(
                      Object.entries(WORK_STATE_META) as [
                        PieceWorkState,
                        (typeof WORK_STATE_META)[PieceWorkState],
                      ][]
                    ).map(([key, meta]) => (
                      <span key={key} className="inline-flex items-center gap-1.5">
                        <span className={cn("h-2 w-2 rounded-full", meta.dotClass)} />
                        <span>{meta.labelFa}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Sheets & Proportional TreeMap Blocks */}
                <div className="mt-4 space-y-4">
                  {selectedOrder.sheets.map((sheet) => {
                    const totalSheetArea = sheet.pieces.reduce(
                      (sum, p) => sum + p.lengthMm * p.widthMm * p.qty,
                      0,
                    );
                    return (
                      <div
                        key={sheet.sheetId}
                        className="rounded-xl border border-[#1c1915]/[0.09] bg-[#f7f5f0] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md border border-[#1c1915]/[0.12] bg-[#fdfcf9] px-2 py-0.5 text-[12px] font-medium text-[#1c1915]">
                              <bdi dir="ltr">{sheet.sheetCode}</bdi>
                            </span>
                            <span className="text-[14px] font-medium text-[#1c1915]">
                              {sheet.materialName}
                            </span>
                          </div>
                          <span className="text-[12px] tabular-nums text-[#766f65]">
                            {sheet.dimensionsLabel}
                          </span>
                        </div>

                        {/* Proportional TreeMap Grid */}
                        <div className="flex flex-wrap gap-2">
                          {sheet.pieces.map((piece) => {
                            const pieceArea =
                              piece.lengthMm * piece.widthMm * piece.qty;
                            const weightPct = Math.max(
                              24,
                              Math.round(
                                (pieceArea / Math.max(1, totalSheetArea)) * 100,
                              ),
                            );
                            const meta = WORK_STATE_META[piece.workState];
                            const isPieceActive = selectedPiece?.id === piece.id;

                            return (
                              <button
                                key={piece.id}
                                type="button"
                                onClick={() => setSelectedPieceId(piece.id)}
                                style={{ flexBasis: `${weightPct}%`, flexGrow: 1 }}
                                className={cn(
                                  "min-w-[170px] rounded-lg border p-3 text-start transition-colors duration-150",
                                  isPieceActive
                                    ? "border-[#9a4710] bg-[#fdfcf9] shadow-[0_1px_2px_rgba(28,25,21,0.06)]"
                                    : "border-[#1c1915]/[0.1] bg-[#fdfcf9] hover:bg-[#efece5]",
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12px] font-medium text-[#1c1915] tabular-nums">
                                    <bdi dir="ltr">{toFaDigits(piece.code)}</bdi>
                                  </span>
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]",
                                      meta.badgeClass,
                                    )}
                                  >
                                    <span
                                      className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)}
                                    />
                                    <span>{meta.labelFa}</span>
                                  </span>
                                </div>
                                <div className="mt-1.5 text-[13px] font-medium text-[#1c1915]">
                                  {piece.nameFa}
                                </div>
                                <div className="mt-1 flex items-center justify-between text-[12px] tabular-nums text-[#575148]">
                                  <span>
                                    <bdi dir="ltr">
                                      {toFaDigits(piece.lengthMm)} × {toFaDigits(piece.widthMm)}
                                    </bdi>
                                  </span>
                                  <span>{toFaDigits(piece.qty)} عدد</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Selected Piece Inspector */}
                {selectedPiece ? (
                  <div className="mt-4 rounded-xl border border-[#1c1915]/[0.1] bg-[#f7f5f0] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex items-center gap-2 text-[12px] text-[#766f65]">
                          <span>جزئیات قطعه انتخاب‌شده</span>
                          <span aria-hidden="true">·</span>
                          <bdi dir="ltr" className="font-medium text-[#1c1915]">
                            {toFaDigits(selectedPiece.code)}
                          </bdi>
                        </div>
                        <h4 className="mt-1 text-[15px] font-medium text-[#1c1915]">
                          {selectedPiece.nameFa}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          ["pending", "in_progress", "done", "defective"] as PieceWorkState[]
                        ).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleCyclePieceState(selectedPiece.id, st)}
                            className={cn(
                              "h-8 rounded-md border px-2.5 text-[12px] font-medium transition-colors duration-150",
                              selectedPiece.workState === st
                                ? "border-[#1c1915] bg-[#1c1915] text-[#fdfcf9]"
                                : "border-[#1c1915]/[0.1] bg-[#fdfcf9] text-[#575148] hover:text-[#1c1915]",
                            )}
                          >
                            {WORK_STATE_META[st].labelFa}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 text-[13px]">
                      <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#fdfcf9] px-3 py-2">
                        <div className="text-[12px] text-[#766f65]">ابعاد (میلی‌متر)</div>
                        <div className="mt-0.5 font-medium tabular-nums text-[#1c1915]">
                          <bdi dir="ltr">
                            {toFaDigits(selectedPiece.lengthMm)} ×{" "}
                            {toFaDigits(selectedPiece.widthMm)} ×{" "}
                            {toFaDigits(selectedPiece.thicknessMm)}
                          </bdi>
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#fdfcf9] px-3 py-2">
                        <div className="text-[12px] text-[#766f65]">نوار لبه</div>
                        <div className="mt-0.5 font-medium text-[#1c1915]">
                          {selectedPiece.edgeBands}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#fdfcf9] px-3 py-2">
                        <div className="text-[12px] text-[#766f65]">ایستگاه فعلی</div>
                        <div className="mt-0.5 font-medium text-[#1c1915]">
                          {stationNameMap.get(selectedPiece.currentStation)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#1c1915]/[0.08] bg-[#fdfcf9] px-3 py-2">
                        <div className="text-[12px] text-[#766f65]">عملیات CNC</div>
                        <div className="mt-0.5 font-medium text-[#1c1915]">
                          {selectedPiece.hasCnc ? "دارد" : "بدون CNC"}
                        </div>
                      </div>
                    </div>

                    {selectedPiece.workState === "defective" &&
                    selectedPiece.defectReasonFa ? (
                      <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/[0.06] p-3 text-[13px] text-[#991b1b]">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#dc2626]"
                          strokeWidth={1.5}
                        />
                        <span>{selectedPiece.defectReasonFa}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          ) : null}
        </div>
      </div>

      {/* Collapsible Pending Intake / Release Queue */}
      <div className="mt-5 rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
        <button
          type="button"
          onClick={() => setIntakeOpen((v) => !v)}
          aria-expanded={intakeOpen}
          className="flex w-full items-center justify-between px-4 py-3.5 text-start hover:bg-[#efece5]/50 transition-colors duration-150 rounded-xl"
        >
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 shrink-0 text-[#766f65]" strokeWidth={1.5} />
            <span className="text-[15px] font-medium text-[#1c1915]">
              صف پیش‌تولید و آزادسازی به کارگاه
            </span>
            <span className="rounded-md border border-[#1c1915]/[0.1] bg-[#efece5] px-2 py-0.5 text-[12px] tabular-nums text-[#575148]">
              {toFaDigits(pendingOrders.length)} سفارش
            </span>
          </div>
          {intakeOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#766f65]" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#766f65]" strokeWidth={1.5} />
          )}
        </button>

        {intakeOpen ? (
          <div className="border-t border-[#1c1915]/[0.08] p-4">
            {pendingOrders.length === 0 ? (
              <div className="py-4 text-center text-[14px] text-[#575148]">
                تمام سفارش‌های صف پیش‌تولید به کارگاه آزادسازی شده‌اند
              </div>
            ) : (
              <div className="divide-y divide-[#1c1915]/[0.07]">
                {pendingOrders.map((item) => {
                  const isReady = item.stageCode === "READY_RELEASE";
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-[#1c1915]/[0.1] bg-[#efece5] px-2 py-0.5 text-[12px] font-medium text-[#1c1915] tabular-nums">
                            <bdi dir="ltr">{toFaDigits(item.code)}</bdi>
                          </span>
                          <span className="text-[14px] font-medium text-[#1c1915]">
                            {item.projectTitle}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#575148]">
                          <span>{item.customerName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.stageLabelFa}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {toFaDigits(item.piecesEstimate)} قطعه
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-[#1c1915]">
                            {formatTomanFa(item.estimatedAmountToman)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#766f65]">{item.updatedAtFa}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePendingAction(item)}
                        className={cn(
                          "inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-colors duration-150 active:scale-[0.98]",
                          isReady
                            ? "bg-[#9a4710] text-[#fdfcf9] hover:bg-[#823b0c]"
                            : "border border-[#1c1915]/[0.12] bg-[#efece5] text-[#1c1915] hover:bg-[#e4dfd6]",
                        )}
                      >
                        <span>
                          {isReady ? "آزادسازی به کارگاه" : "تایید و آماده‌سازی"}
                        </span>
                        <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
