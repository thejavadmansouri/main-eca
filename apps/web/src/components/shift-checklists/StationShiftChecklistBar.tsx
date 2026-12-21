"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Moon, Sun } from "lucide-react";

import { getMyActiveShiftChecklists } from "@/lib/shift-checklists-api";
import { useAuthStore } from "@/lib/auth-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ShiftChecklistRunnerModal,
  type ChecklistModalFilter,
} from "./ShiftChecklistRunnerModal";

export function StationShiftChecklistBar({
  stationCode,
  openEndRequestToken = 0,
  onEndChecklistCompleteOrSkip,
  endContinueLabel,
  onPendingEndChange,
}: {
  stationCode?: string | null;
  openEndRequestToken?: number;
  onEndChecklistCompleteOrSkip?: () => void;
  endContinueLabel?: string;
  onPendingEndChange?: (hasPendingEnd: boolean) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const kioskOperator = useKioskOperatorStore((s) => s.operator);
  const kioskStationUserId = useKioskOperatorStore((s) => s.stationUserId);

  const activeKioskEmployeeId =
    user?.id && kioskStationUserId === user.id
      ? kioskOperator?.employeeId ?? null
      : null;

  const actorIdentityKey = activeKioskEmployeeId
    ? `emp:${activeKioskEmployeeId}`
    : `user:${user?.id ?? "anon"}`;

  const canFetch = typeof getMyActiveShiftChecklists === "function" && Boolean(user?.id);

  const checklistsQuery = useQuery({
    queryKey: [
      "shift-checklists-my-active",
      "STATION_TABLET",
      stationCode ?? "",
      actorIdentityKey,
    ],
    queryFn: () =>
      getMyActiveShiftChecklists({
        stationCode: stationCode || undefined,
        deviceType: "STATION_TABLET",
      }),
    enabled: canFetch,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });

  const data = checklistsQuery.data;
  const [modalOpen, setModalOpen] = React.useState(false);
  const [modalFilter, setModalFilter] = React.useState<ChecklistModalFilter>("SHIFT_START");
  const [isEndFlow, setIsEndFlow] = React.useState(false);
  const lastEndTokenRef = React.useRef(openEndRequestToken);

  React.useEffect(() => {
    onPendingEndChange?.((data?.summary?.pendingEnd ?? 0) > 0);
  }, [data?.summary?.pendingEnd, onPendingEndChange]);

  // نمایش خودکار چک‌لیست شروع شیفت یک‌بار برای هر (تاریخ، اپراتور، ایستگاه)
  React.useEffect(() => {
    if (!data?.summary || data.summary.pendingStart <= 0) return;
    if (typeof window === "undefined") return;
    const promptKey = `kardo_sc_start_${data.workDate}_${data.actor?.actorKey ?? ""}_${stationCode ?? "ALL"}`;
    if (window.sessionStorage.getItem(promptKey) === "1") return;
    window.sessionStorage.setItem(promptKey, "1");
    setModalFilter("SHIFT_START");
    setIsEndFlow(false);
    setModalOpen(true);
  }, [data, stationCode]);

  // درخواست بیرونی برای بازکردن چک‌لیست پایان شیفت (مثلاً هنگام پایان نوبت اپراتور کیوسک)
  React.useEffect(() => {
    if (openEndRequestToken <= lastEndTokenRef.current) return;
    lastEndTokenRef.current = openEndRequestToken;
    if (data?.summary && data.summary.pendingEnd > 0) {
      setModalFilter("SHIFT_END");
      setIsEndFlow(true);
      setModalOpen(true);
    } else if (onEndChecklistCompleteOrSkip) {
      onEndChecklistCompleteOrSkip();
    }
  }, [openEndRequestToken, data, onEndChecklistCompleteOrSkip]);

  if (!canFetch || !data?.summary || !Array.isArray(data.checklists) || data.summary.total === 0) {
    return null;
  }

  const { summary, checklists } = data;
  const startAllDone = summary.totalStart > 0 && summary.pendingStart === 0;
  const endAllDone = summary.totalEnd > 0 && summary.pendingEnd === 0;

  return (
    <>
      <div
        data-testid="station-shift-checklist-bar"
        className="flex flex-wrap items-center gap-2 rounded-[14px] border border-black/[0.08] bg-white px-3 py-2 shadow-sm dark:border-white/[0.12] dark:bg-[#1c1c1e]"
      >
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1d1d1f] dark:text-[#f5f5f7] me-1">
          <ClipboardCheck className="size-4 text-[#007aff]" />
          <span>چک‌لیست‌های شیفت:</span>
        </div>

        {summary.totalStart > 0 && (
          <button
            type="button"
            onClick={() => {
              setModalFilter("SHIFT_START");
              setIsEndFlow(false);
              setModalOpen(true);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-xs font-semibold min-h-[38px] transition-colors",
              startAllDone
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300 animate-pulse",
            )}
          >
            {startAllDone ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <Sun className="size-3.5" />
            )}
            <span>شروع شیفت</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums dark:bg-white/15">
              {startAllDone ? "تکمیل" : `${toFa(summary.pendingStart)} مانده`}
            </span>
          </button>
        )}

        {summary.totalEnd > 0 && (
          <button
            type="button"
            onClick={() => {
              setModalFilter("SHIFT_END");
              setIsEndFlow(false);
              setModalOpen(true);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-xs font-semibold min-h-[38px] transition-colors",
              endAllDone
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20",
            )}
          >
            {endAllDone ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <Moon className="size-3.5" />
            )}
            <span>پایان شیفت</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums dark:bg-white/15">
              {endAllDone ? "تکمیل" : `${toFa(summary.pendingEnd)} مانده`}
            </span>
          </button>
        )}

        {summary.pendingOther > 0 && (
          <button
            type="button"
            onClick={() => {
              setModalFilter("ALL");
              setIsEndFlow(false);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#007aff]/30 bg-[#007aff]/10 px-3 py-1.5 text-xs font-semibold text-[#007aff] min-h-[38px]"
          >
            <ClipboardCheck className="size-3.5" />
            <span>سایر ({toFa(summary.pendingOther)})</span>
          </button>
        )}
      </div>

      <ShiftChecklistRunnerModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        workDate={data.workDate}
        actorName={data.actor.actorName}
        stationCode={stationCode}
        deviceType="STATION_TABLET"
        triggerFilter={modalFilter}
        checklists={checklists}
        onCompletedAndContinue={
          isEndFlow ? onEndChecklistCompleteOrSkip : undefined
        }
        continueLabel={isEndFlow ? endContinueLabel ?? "ادامه بدون تکمیل" : undefined}
      />
    </>
  );
}
