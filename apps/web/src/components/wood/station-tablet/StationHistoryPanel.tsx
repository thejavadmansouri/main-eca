"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Layers,
  List,
  Package,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  User,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  BigActionButton,
  ProdCard,
  ProdEmptyState,
  StationChip,
} from "@/components/production";
import { getStationHistory } from "@/lib/api";
import { formatDateTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { stationLabelFa } from "@/lib/workshop-stations";
import type {
  StationHistoryEventEntry,
  StationHistoryEventKind,
  StationHistoryOrderEntry,
  StationHistoryPieceEntry,
  StationHistoryStatusFilter,
  StationHistorySummary,
} from "@/lib/types";
import { formatDefectReasonFa } from "./piece-work-state";

type DatePreset = "ALL" | "TODAY" | "WEEK" | "MONTH";
type HistoryViewMode = "orders" | "events";

export interface StationHistoryPanelProps {
  stationCode: string;
  stationName?: string;
  compact?: boolean;
  initialOrderId?: string;
  onSummaryChange?: (summary: StationHistorySummary) => void;
}

function resolveDateRangeFromPreset(preset: DatePreset): {
  from?: string;
  to?: string;
} {
  if (preset === "ALL") return {};
  const now = new Date();
  const start = new Date(now);
  if (preset === "TODAY") {
    start.setHours(0, 0, 0, 0);
  } else if (preset === "WEEK") {
    start.setDate(start.getDate() - 7);
    start.setHours(0, 0, 0, 0);
  } else if (preset === "MONTH") {
    start.setDate(start.getDate() - 30);
    start.setHours(0, 0, 0, 0);
  }
  return { from: start.toISOString(), to: now.toISOString() };
}

function eventKindBadgeMeta(
  kind: StationHistoryEventKind,
  source?: string,
  disposition?: string | null,
): { label: string; className: string } {
  if (kind === "DEFECT") {
    return {
      label: "ایراد کیفی",
      className:
        "border-[#d70015]/25 bg-[#d70015]/10 text-[#b80012] dark:text-[#ff6961]",
    };
  }
  if (kind === "RETURNED_FOR_REWORK") {
    return {
      label: "برگشت برای اصلاح",
      className:
        "border-[#b25000]/25 bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]",
    };
  }
  if (kind === "SCAN") {
    return {
      label: "اسکن ثبت‌شده",
      className:
        "border-[#007aff]/25 bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff]",
    };
  }
  if (source === "FINAL_PACK") {
    return {
      label: "تکمیل مرحله پایانی",
      className:
        "border-[#248a3d]/25 bg-[#248a3d]/12 text-[#1d7232] dark:text-[#4cd964]",
    };
  }
  if (disposition === "REWORK_ACCEPTED") {
    return {
      label: "اصلاح و عبور کرد",
      className:
        "border-[#248a3d]/25 bg-[#248a3d]/12 text-[#1d7232] dark:text-[#4cd964]",
    };
  }
  if (disposition === "MANUAL_STAGE_OVERRIDE") {
    return {
      label: "تغییر دستی مرحله",
      className:
        "border-[#7c3aed]/25 bg-[#7c3aed]/10 text-[#6d28d9] dark:text-[#c4b5fd]",
    };
  }
  return {
    label: "عبور کرده",
    className:
      "border-[#248a3d]/25 bg-[#248a3d]/12 text-[#1d7232] dark:text-[#4cd964]",
  };
}

function StageBadgeOrReady({
  code,
  label,
}: {
  code: string | null;
  label: string | null;
}) {
  if (!code && !label) return <span className="text-[#86868b]">—</span>;
  if (code === "READY_FOR_DELIVERY" || code === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-[10px] border border-[#248a3d]/25 bg-[#248a3d]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#1d7232] dark:text-[#4cd964] whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        <span>{label || "آماده تحویل"}</span>
      </span>
    );
  }
  return <StationChip code={code} short size="sm" />;
}

export function StationHistoryPanel({
  stationCode,
  stationName,
  compact = false,
  initialOrderId,
  onSummaryChange,
}: StationHistoryPanelProps) {
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [datePreset, setDatePreset] = React.useState<DatePreset>("ALL");
  const [statusFilter, setStatusFilter] =
    React.useState<StationHistoryStatusFilter>("ALL");
  const [viewMode, setViewMode] = React.useState<HistoryViewMode>("orders");
  const [expandedOrderIds, setExpandedOrderIds] = React.useState<
    Record<string, boolean>
  >({});

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset per-station expansion when switching workstations
  React.useEffect(() => {
    setExpandedOrderIds({});
  }, [stationCode]);

  const dateRange = React.useMemo(
    () => resolveDateRangeFromPreset(datePreset),
    [datePreset],
  );

  const historyQuery = useQuery({
    queryKey: [
      "wood-station-history",
      stationCode,
      debouncedSearch,
      statusFilter,
      datePreset,
      initialOrderId ?? "",
    ],
    queryFn: () =>
      getStationHistory(stationCode, {
        q: debouncedSearch || undefined,
        orderId: initialOrderId || undefined,
        status: statusFilter,
        from: dateRange.from,
        to: dateRange.to,
        limit: compact ? 25 : 120,
      }),
    enabled: Boolean(stationCode),
    staleTime: 15_000,
  });

  const data = historyQuery.data;
  const resolvedStationLabel =
    stationName || data?.stationLabel || stationLabelFa(stationCode);
  const summary = data?.summary;
  const orders = data?.orders ?? [];
  const events = data?.events ?? [];

  React.useEffect(() => {
    if (summary && onSummaryChange) {
      onSummaryChange(summary);
    }
  }, [summary, onSummaryChange]);

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter !== "ALL" || datePreset !== "ALL",
  );

  const isOrderExpanded = React.useCallback(
    (orderId: string, index: number) => {
      if (expandedOrderIds[orderId] !== undefined) {
        return expandedOrderIds[orderId];
      }
      // Auto-expand matched orders when searching, or top 2 orders by default
      if (debouncedSearch) return true;
      return !compact && index < 2;
    },
    [expandedOrderIds, debouncedSearch, compact],
  );

  const toggleOrderExpand = (orderId: string, currentlyExpanded: boolean) => {
    setExpandedOrderIds((prev) => ({
      ...prev,
      [orderId]: !currentlyExpanded,
    }));
  };

  const resetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setDatePreset("ALL");
    setStatusFilter("ALL");
  };

  return (
    <div
      data-testid="station-history-panel"
      data-station-code={stationCode}
      className="space-y-4"
    >
      {/* ۱. کارت‌های آمار خلاصه تاریخچه ایستگاه */}
      {!compact && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ProdCard padding="md" className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>سفارش‌های عبور کرده</span>
              <Package className="h-4 w-4 text-[#007aff]" />
            </div>
            <div className="text-[22px] font-bold tabular-nums text-[#1d1d1f] dark:text-white">
              {toFa(summary?.totalOrders ?? 0)}{" "}
              <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                سفارش
              </span>
            </div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] tabular-nums">
              {toFa(summary?.completedOrders ?? 0)} کامل ·{" "}
              {toFa(summary?.partialOrders ?? 0)} جزئی
            </div>
          </ProdCard>

          <ProdCard padding="md" className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>قطعات عبور کرده</span>
              <CheckCircle2 className="h-4 w-4 text-[#248a3d]" />
            </div>
            <div className="text-[22px] font-bold tabular-nums text-[#248a3d] dark:text-[#4cd964]">
              {toFa(summary?.totalPassedPieces ?? 0)}{" "}
              <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                قطعه
              </span>
            </div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              ثبت‌شده در {resolvedStationLabel}
            </div>
          </ProdCard>

          <ProdCard padding="md" className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>عملکرد امروز</span>
              <Calendar className="h-4 w-4 text-[#007aff]" />
            </div>
            <div className="text-[22px] font-bold tabular-nums text-[#007aff] dark:text-[#66b0ff]">
              {toFa(summary?.todayPieces ?? 0)}{" "}
              <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                قطعه
              </span>
            </div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] tabular-nums">
              از {toFa(summary?.todayOrders ?? 0)} سفارش در امروز
            </div>
          </ProdCard>

          <ProdCard padding="md" className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>ایراد و برگشتی</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4",
                  (summary?.defectEventsCount ?? 0) > 0
                    ? "text-[#d70015]"
                    : "text-[#86868b]",
                )}
              />
            </div>
            <div
              className={cn(
                "text-[22px] font-bold tabular-nums",
                (summary?.defectEventsCount ?? 0) > 0
                  ? "text-[#d70015] dark:text-[#ff6961]"
                  : "text-[#1d1d1f] dark:text-white",
              )}
            >
              {toFa(summary?.defectEventsCount ?? 0)}{" "}
              <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                مورد
              </span>
            </div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] tabular-nums">
              کل رویدادها: {toFa(summary?.totalEvents ?? 0)}
            </div>
          </ProdCard>
        </div>
      )}

      {/* ۲. نوار جستجو، فیلتر بازه زمانی، وضعیت و حالت نمایش */}
      <ProdCard padding={compact ? "sm" : "md"} className="space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6e6e73]" />
            <Input
              aria-label="جستجو در تاریخچه ایستگاه"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={`جستجو در تاریخچه ${resolvedStationLabel} (کد سفارش، مشتری، نام قطعه، بارکد یا همکار)...`}
              className="h-11 min-h-[44px] rounded-[12px] border-black/[0.12] bg-[#f5f5f7] pr-10 pl-9 text-[13px] dark:border-white/[0.14] dark:bg-[#2c2c2e]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="پاک کردن جستجو"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f] dark:hover:bg-white/[0.1] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* کنترل تفکیکی اپل: به‌تفکیک سفارش / ریز رویدادها */}
            <div
              role="tablist"
              aria-label="نمای تاریخچه ایستگاه"
              className="inline-flex rounded-[11px] bg-black/[0.06] p-1 dark:bg-white/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "orders"}
                onClick={() => setViewMode("orders")}
                className={cn(
                  "inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-semibold transition-all",
                  viewMode === "orders"
                    ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>به‌تفکیک سفارش ({toFa(orders.length)})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "events"}
                onClick={() => setViewMode("events")}
                className={cn(
                  "inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-semibold transition-all",
                  viewMode === "events"
                    ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                <List className="h-3.5 w-3.5" />
                <span>ریز رویدادها ({toFa(events.length)})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => historyQuery.refetch()}
              disabled={historyQuery.isFetching}
              aria-label="تازه‌سازی تاریخچه ایستگاه"
              className="inline-flex h-11 min-h-[44px] items-center gap-1.5 rounded-[12px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] disabled:opacity-60 dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white dark:hover:bg-[#3a3a3c]"
            >
              <RefreshCw
                className={cn(
                  "h-4 w-4",
                  historyQuery.isFetching && "animate-spin",
                )}
              />
              {!compact && <span>تازه‌سازی</span>}
            </button>
          </div>
        </div>

        {/* ردیف فیلترهای سریع زمان و وضعیت */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "همه زمان‌ها" },
                { id: "TODAY", label: "امروز" },
                { id: "WEEK", label: "۷ روز اخیر" },
                { id: "MONTH", label: "۳۰ روز اخیر" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={datePreset === item.id}
                onClick={() => setDatePreset(item.id)}
                className={cn(
                  "inline-flex min-h-[34px] items-center rounded-[10px] border px-2.5 text-[12px] font-semibold transition-colors",
                  datePreset === item.id
                    ? "border-[#007aff] bg-[#007aff]/12 text-[#005ecb] dark:text-[#66b0ff]"
                    : "border-black/[0.08] bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:border-white/[0.1] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: "ALL",
                  label: "همه وضعیت‌ها",
                  count: summary?.totalEvents,
                },
                {
                  id: "PASSED",
                  label: "عبور کرده",
                  count: summary?.totalPassedPieces,
                },
                {
                  id: "DEFECT",
                  label: "ایراد / برگشتی",
                  count: summary?.defectEventsCount,
                },
                {
                  id: "SCAN",
                  label: "اسکن‌شده",
                  count: summary?.scanEventsCount,
                },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={statusFilter === st.id}
                onClick={() => setStatusFilter(st.id)}
                className={cn(
                  "inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border px-2.5 text-[12px] font-semibold transition-colors",
                  statusFilter === st.id
                    ? st.id === "DEFECT"
                      ? "border-[#d70015] bg-[#d70015]/12 text-[#b80012] dark:text-[#ff6961]"
                      : st.id === "PASSED"
                        ? "border-[#248a3d] bg-[#248a3d]/12 text-[#1d7232] dark:text-[#4cd964]"
                        : "border-[#007aff] bg-[#007aff]/12 text-[#005ecb] dark:text-[#66b0ff]"
                    : "border-black/[0.08] bg-white text-[#6e6e73] hover:text-[#1d1d1f] dark:border-white/[0.1] dark:bg-[#1c1c1e] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                <span>{st.label}</span>
                {typeof st.count === "number" && (
                  <span className="rounded-full bg-black/[0.06] px-1.5 py-0.2 text-[11px] tabular-nums dark:bg-white/[0.1]">
                    {toFa(st.count)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </ProdCard>

      {/* ۳. وضعیت بارگذاری / خطا / خالی / محتوا */}
      {historyQuery.isPending ? (
        <div className="space-y-3" role="status" aria-label="در حال بارگذاری تاریخچه ایستگاه">
          {[0, 1, 2].map((idx) => (
            <ProdCard key={idx} padding="md" className="animate-pulse space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="h-5 w-44 rounded-[8px] bg-black/[0.08] dark:bg-white/[0.1]" />
                <div className="h-6 w-28 rounded-[8px] bg-black/[0.06] dark:bg-white/[0.08]" />
              </div>
              <div className="h-12 w-full rounded-[10px] bg-black/[0.05] dark:bg-white/[0.06]" />
            </ProdCard>
          ))}
        </div>
      ) : historyQuery.isError ? (
        <ProdCard
          role="alert"
          padding="lg"
          className="border-[#d70015]/30 bg-[#d70015]/[0.05] text-center space-y-3"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#d70015]/12 text-[#d70015]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
              دریافت تاریخچهٔ {resolvedStationLabel} ناموفق بود
            </h3>
            <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {(historyQuery.error as Error)?.message ||
                "ارتباط با سرور برقرار نشد. دوباره تلاش کنید."}
            </p>
          </div>
          <BigActionButton
            variant="secondary"
            size="md"
            onClick={() => historyQuery.refetch()}
          >
            <RotateCcw className="h-4 w-4" />
            <span>تلاش مجدد</span>
          </BigActionButton>
        </ProdCard>
      ) : viewMode === "orders" ? (
        orders.length === 0 ? (
          <ProdEmptyState
            title={
              hasActiveFilters
                ? "سفارش یا قطعه‌ای با این فیلتر پیدا نشد"
                : `هنوز سفارشی از ایستگاه ${resolvedStationLabel} عبور نکرده است`
            }
            description={
              hasActiveFilters
                ? "جستجو یا فیلتر بازهٔ زمانی و وضعیت را تغییر دهید تا کل تاریخچه نمایش داده شود."
                : "به محض تحویل قطعه، ثبت اسکن بارکد یا تکمیل مرحله در این ایستگاه، سابقهٔ آن به‌صورت خودکار اینجا ثبت می‌شود."
            }
            action={
              hasActiveFilters ? (
                <BigActionButton variant="secondary" onClick={resetFilters}>
                  پاک کردن فیلترها
                </BigActionButton>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3" data-testid="station-history-orders-list">
            {orders.map((ord, idx) => (
              <OrderHistoryCard
                key={ord.orderId}
                order={ord}
                stationLabel={resolvedStationLabel}
                compact={compact}
                expanded={isOrderExpanded(ord.orderId, idx)}
                onToggle={() =>
                  toggleOrderExpand(ord.orderId, isOrderExpanded(ord.orderId, idx))
                }
              />
            ))}
          </div>
        )
      ) : events.length === 0 ? (
        <ProdEmptyState
          title={
            hasActiveFilters
              ? "رویدادی با این فیلتر در تاریخچه پیدا نشد"
              : `هنوز رویدادی برای ایستگاه ${resolvedStationLabel} ثبت نشده است`
          }
          description="با تغییر فیلترها یا ثبت تحویل و اسکن قطعات، ریز رویدادهای این ایستگاه به ترتیب زمان اینجا نمایش داده می‌شود."
          action={
            hasActiveFilters ? (
              <BigActionButton variant="secondary" onClick={resetFilters}>
                پاک کردن فیلترها
              </BigActionButton>
            ) : undefined
          }
        />
      ) : (
        <ProdCard
          padding="none"
          className="overflow-hidden"
          data-testid="station-history-events-list"
        >
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {events.map((ev) => (
              <EventHistoryRow key={ev.id} event={ev} />
            ))}
          </div>
        </ProdCard>
      )}
    </div>
  );
}

function OrderHistoryCard({
  order,
  stationLabel,
  compact,
  expanded,
  onToggle,
}: {
  order: StationHistoryOrderEntry;
  stationLabel: string;
  compact: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const ratioLabel =
    order.stationApplicablePieces > 0
      ? `${toFa(order.passedPiecesCount)} از ${toFa(order.stationApplicablePieces)} قطعه`
      : order.isStationComplete
        ? "تکمیل مرحله"
        : `${toFa(order.pieces.length)} مورد`;

  return (
    <ProdCard
      padding="none"
      className="overflow-hidden"
      data-testid={`history-order-card-${order.orderCode}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full flex-col gap-2.5 p-4 text-right transition-colors hover:bg-[#f5f5f7]/70 dark:hover:bg-[#2c2c2e]/50 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[8px] bg-[#007aff]/10 px-2.5 py-0.5 font-mono text-[13px] font-bold text-[#005ecb] dark:text-[#66b0ff] tabular-nums">
              {toFa(order.shortCode || order.orderCode)}
            </span>
            <span className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
              {order.customerName}
            </span>
            {order.projectTitle && (
              <span className="truncate text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                · {order.projectTitle}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums",
                order.isStationComplete
                  ? "border-[#248a3d]/25 bg-[#248a3d]/12 text-[#1d7232] dark:text-[#4cd964]"
                  : order.passedPiecesCount > 0
                    ? "border-[#007aff]/25 bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff]"
                    : "border-[#b25000]/25 bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]",
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                {order.isStationComplete
                  ? `عبور کامل از ${stationLabel} (${ratioLabel})`
                  : order.passedPiecesCount > 0
                    ? `عبور جزئی (${ratioLabel})`
                    : `ثبت‌شده در ${stationLabel} (${ratioLabel})`}
              </span>
            </span>

            {order.defectEventsCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#d70015]/25 bg-[#d70015]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#b80012] dark:text-[#ff6961] tabular-nums">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>{toFa(order.defectEventsCount)} ایراد/برگشتی</span>
              </span>
            )}

            {order.operators.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <User className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span>{order.operators.join("، ")}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!compact && (
            <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>وضعیت فعلی:</span>
              <StageBadgeOrReady
                code={order.currentStage}
                label={order.currentStageLabel}
              />
            </div>
          )}

          <span className="inline-flex items-center gap-1 rounded-[10px] border border-black/[0.08] bg-[#f5f5f7] px-2.5 py-1 text-[11.5px] font-medium text-[#6e6e73] dark:border-white/[0.1] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] tabular-nums">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>{formatDateTime(order.lastActivityAt)}</span>
          </span>

          <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-black/[0.08] bg-white text-[#6e6e73] dark:border-white/[0.1] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
            <ChevronDown
              className={cn(
                "h-4 w-4 transition-transform duration-150",
                expanded && "rotate-180",
              )}
            />
          </span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-black/[0.06] bg-[#fafafa] dark:border-white/[0.08] dark:bg-[#141416]">
          {order.pieces.length === 0 ? (
            <div className="px-4 py-4 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              این سفارش در سطح کل سفارش از ایستگاه {stationLabel} عبور کرده است (قطعهٔ تفکیکی ثبت نشده).
            </div>
          ) : compact ? (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {order.pieces.map((piece) => (
                <CompactPieceRow key={piece.key} piece={piece} />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#f5f5f7]/80 text-[11.5px] font-semibold text-[#6e6e73] dark:border-white/[0.08] dark:bg-[#2c2c2e]/60 dark:text-[#a1a1a6]">
                    <th className="px-4 py-2.5">قطعه و مشخصات</th>
                    <th className="px-3 py-2.5">بارکد</th>
                    <th className="px-3 py-2.5">وضعیت در ایستگاه</th>
                    <th className="px-3 py-2.5">زمان و همکار</th>
                    <th className="px-4 py-2.5">مقصد و مکان فعلی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {order.pieces.map((piece) => {
                    const badge = eventKindBadgeMeta(
                      piece.eventKind,
                      piece.source,
                      piece.disposition,
                    );
                    return (
                      <tr
                        key={piece.key}
                        className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1d1d1f] dark:text-white">
                              {piece.partName}
                            </span>
                            {piece.quantity > 1 && (
                              <span className="rounded-[6px] border border-black/[0.08] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] tabular-nums">
                                نسخه {toFa(piece.pieceIndex)} از {toFa(piece.quantity)}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            <span
                              dir="ltr"
                              className="font-mono font-medium tabular-nums text-[#1d1d1f]/80 dark:text-[#e5e5ea]"
                            >
                              {toFa(piece.lengthMm)} × {toFa(piece.widthMm)} ×{" "}
                              {toFa(piece.thicknessMm)} mm
                            </span>
                            {piece.materialType && (
                              <span className="truncate max-w-[260px]">
                                · {piece.materialType}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-3 align-top">
                          <span
                            dir="ltr"
                            className="inline-block rounded-[8px] border border-black/[0.08] bg-white px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#f5f5f7]"
                          >
                            {piece.pieceBarcode}
                          </span>
                        </td>

                        <td className="px-3 py-3 align-top space-y-1">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap",
                              badge.className,
                            )}
                          >
                            {badge.label}
                          </span>
                          {(piece.defectReason || piece.defectNotes) && (
                            <div className="text-[11.5px] text-[#b80012] dark:text-[#ff6961] max-w-[220px]">
                              {piece.defectReason
                                ? formatDefectReasonFa(piece.defectReason)
                                : null}
                              {piece.defectNotes
                                ? `${piece.defectReason ? " — " : ""}${piece.defectNotes}`
                                : null}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <div className="font-medium text-[#1d1d1f] dark:text-white tabular-nums whitespace-nowrap">
                            {formatDateTime(piece.passedAt)}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {piece.operatorName || "ثبت سیستمی"}
                          </div>
                          {piece.collaborators && piece.collaborators.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {piece.collaborators.map((c) => (
                                <span
                                  key={`${c.userId}-${c.operatorName}`}
                                  className="rounded-[6px] bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] text-[#6e6e73] dark:bg-white/[0.08] dark:text-[#a1a1a6]"
                                >
                                  {c.operatorName} ({toFa(Math.round(c.sharePercent))}٪)
                                </span>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {piece.nextStationCode && (
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#007aff]" />
                                <StageBadgeOrReady
                                  code={piece.nextStationCode}
                                  label={piece.nextStationLabel}
                                />
                              </span>
                            )}
                          </div>
                          {piece.currentStationCode &&
                            piece.currentStationCode !== piece.nextStationCode && (
                              <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                <span>الان در:</span>
                                <StageBadgeOrReady
                                  code={piece.currentStationCode}
                                  label={piece.currentStationLabel}
                                />
                              </div>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </ProdCard>
  );
}

function CompactPieceRow({ piece }: { piece: StationHistoryPieceEntry }) {
  const badge = eventKindBadgeMeta(
    piece.eventKind,
    piece.source,
    piece.disposition,
  );
  return (
    <div className="px-3.5 py-2.5 text-[12px] space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[#1d1d1f] dark:text-white truncate">
          {piece.partName}
          {piece.quantity > 1
            ? ` (نسخه ${toFa(piece.pieceIndex)}/${toFa(piece.quantity)})`
            : ""}
        </span>
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold shrink-0",
            badge.className,
          )}
        >
          {badge.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
        <span dir="ltr" className="font-mono">
          {piece.pieceBarcode} · {toFa(piece.lengthMm)}×{toFa(piece.widthMm)}
        </span>
        <span className="tabular-nums">{formatDateTime(piece.passedAt)}</span>
      </div>
    </div>
  );
}

function EventHistoryRow({ event }: { event: StationHistoryEventEntry }) {
  const badge = eventKindBadgeMeta(
    event.eventKind,
    event.source === "STAGE_UPDATE" ? "FINAL_PACK" : event.source,
    event.disposition,
  );
  return (
    <div className="flex flex-col gap-2 p-3.5 hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/50 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
              badge.className,
            )}
          >
            {event.eventKind === "SCAN" ? (
              <ScanLine className="h-3 w-3" />
            ) : event.eventKind === "PASSED" ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            <span>{badge.label}</span>
          </span>

          {event.orderCode && (
            <span className="rounded-[8px] bg-[#007aff]/10 px-2 py-0.5 font-mono text-[12px] font-bold text-[#005ecb] dark:text-[#66b0ff]">
              {toFa(event.orderCode)}
            </span>
          )}

          {event.customerName && (
            <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
              {event.customerName}
            </span>
          )}

          {event.partName && (
            <span className="text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
              · <strong>{event.partName}</strong>
              {event.pieceIndex ? ` (نسخه ${toFa(event.pieceIndex)})` : ""}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
          {event.pieceBarcode && (
            <span
              dir="ltr"
              className="rounded-[6px] border border-black/[0.08] bg-white px-1.5 py-0.5 font-mono text-[11.5px] dark:border-white/[0.1] dark:bg-[#2c2c2e]"
            >
              {event.pieceBarcode}
            </span>
          )}
          {event.dimensions && (
            <span dir="ltr" className="font-mono text-[11.5px] tabular-nums">
              {toFa(event.dimensions)}
            </span>
          )}
          {event.fromStationCode && event.toStationCode && (
            <span className="inline-flex items-center gap-1">
              <StageBadgeOrReady
                code={event.fromStationCode}
                label={event.fromStationLabel}
              />
              <ArrowLeft className="h-3.5 w-3.5 text-[#86868b]" />
              <StageBadgeOrReady
                code={event.toStationCode}
                label={event.toStationLabel}
              />
            </span>
          )}
          {event.defectReason && (
            <span className="font-semibold text-[#b80012] dark:text-[#ff6961]">
              علت: {formatDefectReasonFa(event.defectReason)}
            </span>
          )}
          {event.message && (
            <span className="truncate max-w-[420px]">{event.message}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] shrink-0">
        {event.operatorName && (
          <span className="inline-flex items-center gap-1 font-medium text-[#1d1d1f] dark:text-white">
            <User className="h-3.5 w-3.5 text-[#86868b]" />
            <span>{event.operatorName}</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-[10px] border border-black/[0.08] bg-[#f5f5f7] px-2.5 py-1 text-[11.5px] tabular-nums dark:border-white/[0.1] dark:bg-[#2c2c2e]">
          <Clock className="h-3.5 w-3.5" />
          <span>{formatDateTime(event.timestamp)}</span>
        </span>
      </div>
    </div>
  );
}
