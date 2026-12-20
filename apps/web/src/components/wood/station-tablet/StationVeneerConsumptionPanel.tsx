"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Layers,
  PackageCheck,
  Printer,
  AlertTriangle,
  Loader2,
  RefreshCw,
  CheckCircle2,
  Scissors,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  listVeneerStock,
  planVeneerRollLayout,
  consumeVeneerStock,
  printWorkshopLabelDirect,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import type { VeneerLayoutPlanResult } from "@/lib/types";

const PALETTE = [
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
  "#6366f1",
];

export interface StationVeneerConsumptionPanelProps {
  orderId: string;
  orderCode: string;
  partsCount: number;
  operatorName?: string;
}

export function StationVeneerConsumptionPanel({
  orderId,
  orderCode,
  partsCount,
  operatorName,
}: StationVeneerConsumptionPanelProps) {
  const queryClient = useQueryClient();
  const [selectedRollId, setSelectedRollId] = React.useState("");
  const [usedMeters, setUsedMeters] = React.useState<string>("2.5");
  const [isManualMeters, setIsManualMeters] = React.useState(false);
  const [edgeAllowanceMm, setEdgeAllowanceMm] = React.useState<number>(30);
  const [partGapMm, setPartGapMm] = React.useState<number>(50);
  const [allowRotation, setAllowRotation] = React.useState(false);
  const [activeBedIdx, setActiveBedIdx] = React.useState<number>(0);
  const [autoPrintLabel, setAutoPrintLabel] = React.useState(true);
  const [printFallback, setPrintFallback] = React.useState<{
    veneerRollId: string;
    barcode?: string;
    error: string;
  } | null>(null);

  const stockQuery = useQuery({
    queryKey: ["veneer-stock"],
    queryFn: () => listVeneerStock(),
  });

  const rolls = React.useMemo(
    () => (stockQuery.data || []).filter((r) => r.status !== "DEPLETED" && r.remainingLengthMm > 0),
    [stockQuery.data],
  );

  React.useEffect(() => {
    if (!selectedRollId && rolls.length > 0) {
      const preferred = rolls.find((r) => r.stockKind === "PVC_MEMBRANE_ROLL") ?? rolls[0];
      setSelectedRollId(preferred.id);
    }
  }, [rolls, selectedRollId]);

  const selectedRoll = rolls.find((r) => r.id === selectedRollId) || null;

  const layoutQuery = useQuery<VeneerLayoutPlanResult | null>({
    queryKey: [
      "station-vacuum-layout",
      orderId,
      selectedRollId,
      edgeAllowanceMm,
      partGapMm,
      allowRotation,
    ],
    enabled: Boolean(orderId && selectedRollId),
    queryFn: async () => {
      const res = await planVeneerRollLayout({
        veneerStockId: selectedRollId,
        productionOrderId: orderId,
        stationCode: "VACUUM",
        edgeAllowanceMm: Number.isFinite(edgeAllowanceMm) && edgeAllowanceMm >= 0 ? edgeAllowanceMm : 30,
        partGapMm: Number.isFinite(partGapMm) && partGapMm >= 0 ? partGapMm : 50,
        allowGrainRotation: allowRotation,
      });
      return res ?? null;
    },
  });

  const plan = layoutQuery.data ?? null;

  React.useEffect(() => {
    setActiveBedIdx(0);
    if (plan && plan.requiredLengthMm > 0) {
      setUsedMeters(plan.requiredMeters.toFixed(2));
      setIsManualMeters(false);
    }
  }, [plan]);

  const activeBed = plan?.beds?.[activeBedIdx] ?? plan?.beds?.[0] ?? null;

  const parsedUsedMeters = Number(usedMeters);
  const validMeters = Number.isFinite(parsedUsedMeters) && parsedUsedMeters > 0 ? parsedUsedMeters : 0;

  const initialMeters = selectedRoll ? selectedRoll.initialLengthMm / 1000 : 0;
  const remainingMeters = selectedRoll ? selectedRoll.remainingLengthMm / 1000 : 0;
  const consumedSoFarMeters = Math.max(0, initialMeters - remainingMeters);
  const projectedRemainingMeters = Math.max(0, remainingMeters - validMeters);

  const manualPrintMutation = useMutation({
    mutationFn: (veneerRollId: string) =>
      printWorkshopLabelDirect({ kind: "VENEER_ROLL", veneerRollId }),
    onSuccess: (res) => {
      setPrintFallback(null);
      toast.success(`لیبل ته‌رول ${res.label.barcode} روی ${res.target || "لیبل‌پرینتر"} چاپ شد.`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "چاپ دستی لیبل ته‌رول ناموفق بود.");
    },
  });

  const consumeMutation = useMutation({
    mutationFn: () => {
      if (!selectedRoll) throw new Error("لطفاً رول PVC / روکش را انتخاب کنید.");
      if (validMeters <= 0) throw new Error("متراژ مصرفی (متر) باید بیشتر از صفر باشد.");
      const hasPlannedBeds = Boolean(plan && plan.placedPiecesCount > 0);
      return consumeVeneerStock({
        requestId:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `vnr-tab-${Date.now()}`,
        veneerStockId: selectedRoll.id,
        productionOrderId: orderId,
        usedLengthMm: Math.round(validMeters * 1000),
        partsCount: hasPlannedBeds ? plan!.placedPiecesCount : partsCount,
        ...(hasPlannedBeds
          ? {
              netPiecesAreaSqM: plan!.netPiecesAreaSqM,
              layoutSnapshot: { beds: plan!.beds },
            }
          : {}),
        operatorName: operatorName || undefined,
        autoPrintLabel,
      });
    },
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["veneer-stock"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-summary"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-consumptions"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });
      queryClient.invalidateQueries({ queryKey: ["station-vacuum-layout", orderId] });

      const usedM = (log.usedLengthMm / 1000).toFixed(2);
      const remM = (log.remainingAfterMm / 1000).toFixed(2);

      if (log.labelPrintError) {
        setPrintFallback({
          veneerRollId: log.veneerStockId,
          barcode: log.veneerStock?.barcode || selectedRoll?.barcode,
          error: log.labelPrintError,
        });
        toast.info(
          `${toFa(usedM)} متر کسر شد (مانده ته‌رول: ${toFa(remM)} متر) — اما چاپ خودکار لیبل ناموفق بود: ${log.labelPrintError}`,
        );
      } else if (log.autoLabelPrinted) {
        setPrintFallback(null);
        toast.success(
          `${toFa(usedM)} متر کسر شد • مانده ته‌رول: ${toFa(remM)} متر • لیبل ته‌رول به‌صورت خودکار چاپ شد.`,
        );
      } else {
        setPrintFallback(null);
        toast.success(
          `${toFa(usedM)} متر از رول کسر شد • مانده ته‌رول: ${toFa(remM)} متر`,
        );
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ثبت مصرف رول روکش.");
    },
  });

  const filtering = plan?.filteringSummary;
  const hasExclusions = Boolean(
    filtering && (filtering.excludedByStationCount > 0 || filtering.excludedByColorCount > 0),
  );

  return (
    <Card
      dir="rtl"
      data-testid="station-veneer-meters-panel"
      className="p-4 sm:p-5 rounded-3xl border border-indigo-500/30 bg-card space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <div className="size-9 rounded-2xl bg-indigo-500/15 text-indigo-600 flex items-center justify-center">
            <Layers className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-foreground">
              نقشه میز وکیوم و ثبت مصرف رول PVC (بر حسب متر)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              سفارش <span className="font-mono font-bold">{orderCode}</span> · چیدمان رول، تأیید اپراتور، کسر متراژ و چاپ لیبل ته‌رول
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {plan && plan.bedsCount > 0 && (
            <Badge variant="secondary" className="font-mono text-xs">
              {toFa(plan.bedsCount)} میز وکیوم
            </Badge>
          )}
          <Badge variant="outline" className="border-indigo-500/40 text-indigo-700 dark:text-indigo-300 font-bold text-xs">
            واحد: متر
          </Badge>
        </div>
      </div>

      {rolls.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">
          رول فعال روکش PVC در انبار یافت نشد.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs">
            <div className="md:col-span-6 space-y-1">
              <label htmlFor="station-veneer-roll" className="font-bold text-muted-foreground block">
                انتخاب رول PVC / ممبران:
              </label>
              <select
                id="station-veneer-roll"
                value={selectedRollId}
                onChange={(e) => setSelectedRollId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-background border border-border text-xs font-bold outline-none"
              >
                {rolls.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.barcode}] {r.name} ({r.colorCode}) — مانده ته‌رول: {(r.remainingLengthMm / 1000).toFixed(2)} متر
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="station-veneer-meters" className="font-bold text-muted-foreground block">
                  متراژ مصرف‌شده (متر):
                </label>
                {plan && plan.requiredLengthMm > 0 && isManualMeters && (
                  <button
                    type="button"
                    onClick={() => {
                      setUsedMeters(plan.requiredMeters.toFixed(2));
                      setIsManualMeters(false);
                    }}
                    className="text-[10px] font-bold text-indigo-600 hover:underline"
                  >
                    اعمال پیشنهاد ({toFa(plan.requiredMeters.toFixed(2))} م)
                  </button>
                )}
              </div>
              <Input
                id="station-veneer-meters"
                type="number"
                step="0.01"
                min="0.1"
                value={usedMeters}
                onChange={(e) => {
                  setUsedMeters(e.target.value);
                  setIsManualMeters(true);
                }}
                className="h-10 rounded-xl font-mono font-bold text-sm"
              />
            </div>

            <div className="md:col-span-3">
              <Button
                type="button"
                disabled={!selectedRoll || validMeters <= 0 || consumeMutation.isPending}
                onClick={() => consumeMutation.mutate()}
                className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs gap-1.5"
              >
                {consumeMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <PackageCheck className="size-4" />
                )}
                تأیید و ثبت کسر {toFa(validMeters.toFixed(2))} متر
              </Button>
            </div>
          </div>

          {/* تنظیمات سریع چیدمان وکیوم برای اپراتور */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-muted/20 px-3 py-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-muted-foreground">لبه‌برگردان (mm):</span>
              <Input
                type="number"
                min={0}
                value={edgeAllowanceMm}
                onChange={(e) => setEdgeAllowanceMm(Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-16 px-2 text-xs font-mono"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-muted-foreground">فاصله قطعات (mm):</span>
              <Input
                type="number"
                min={0}
                value={partGapMm}
                onChange={(e) => setPartGapMm(Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-16 px-2 text-xs font-mono"
              />
            </label>
            <div className="flex items-center gap-1.5">
              <Switch
                id="station-vacuum-rotation"
                checked={allowRotation}
                onCheckedChange={setAllowRotation}
              />
              <label htmlFor="station-vacuum-rotation" className="cursor-pointer font-medium">
                چرخش آزاد رگه
              </label>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={layoutQuery.isFetching}
              onClick={() => layoutQuery.refetch()}
              className="h-7 px-2.5 text-xs gap-1 mr-auto"
            >
              <RefreshCw className={`size-3.5 ${layoutQuery.isFetching ? "animate-spin" : ""}`} />
              بازمحاسبه چیدمان
            </Button>
          </div>

          {layoutQuery.isLoading && (
            <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-muted/20 p-3 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-indigo-600" />
              <span>در حال محاسبه نقشه چیدمان میزهای وکیوم روی رول انتخاب‌شده...</span>
            </div>
          )}

          {plan && (
            <div data-testid="station-vacuum-layout-section" className="space-y-3">
              {hasExclusions && filtering && (
                <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Scissors className="size-3.5 shrink-0" />
                    <span>
                      فیلتر خودکار قطعات فعال است: {toFa(filtering.includedRows)} ردیف از{" "}
                      {toFa(filtering.totalOrderRows)} ردیف در این نقشه قرار گرفت.
                    </span>
                  </div>
                  <p className="text-[11px] opacity-90">
                    {filtering.excludedByStationCount > 0 && (
                      <span>
                        • {toFa(filtering.excludedByStationCount)} ردیف خارج از ایستگاه وکیوم حذف شد
                        {" "}
                      </span>
                    )}
                    {filtering.excludedByColorCount > 0 && (
                      <span>
                        • {toFa(filtering.excludedByColorCount)} ردیف با کد رنگ غیرهم‌خوان با رول (
                        {filtering.targetColorCode || "—"}) کنار گذاشته شد
                      </span>
                    )}
                  </p>
                </div>
              )}

              {plan.placedPiecesCount === 0 ? (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                  قطعه‌ای منطبق با ایستگاه وکیوم و رنگ رول انتخاب‌شده در این سفارش یافت نشد. در صورت نیاز متراژ را به‌صورت دستی وارد کنید یا رول دیگری برگزینید.
                </div>
              ) : (
                <>
                  {/* نوار خلاصه متراژ پیشنهادی و وضعیت رول */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-2">
                      <div className="text-[10px] text-muted-foreground">متراژ پیشنهادی نقشه</div>
                      <div className="font-mono font-black text-indigo-700 dark:text-indigo-300 mt-0.5">
                        {toFa(plan.requiredMeters.toFixed(2))} متر
                      </div>
                    </div>
                    <div className="rounded-2xl border border-border/70 bg-muted/25 p-2">
                      <div className="text-[10px] text-muted-foreground">تعداد میز وکیوم</div>
                      <div className="font-mono font-bold mt-0.5">{toFa(plan.bedsCount)} میز</div>
                    </div>
                    <div className="rounded-2xl border border-border/70 bg-muted/25 p-2">
                      <div className="text-[10px] text-muted-foreground">قطعات چیده‌شده</div>
                      <div className="font-mono font-bold mt-0.5">
                        {toFa(plan.placedPiecesCount)} از {toFa(plan.totalPiecesRequested)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-border/70 bg-muted/25 p-2">
                      <div className="text-[10px] text-muted-foreground">پرت چیدمان</div>
                      <div className="font-mono font-bold mt-0.5">{toFa(plan.wastePercent)}٪</div>
                    </div>
                  </div>

                  {!plan.isEnoughInRoll ? (
                    <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200 space-y-2">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>
                          موجودی این رول برای کل نقشه {toFa((plan.shortageMm / 1000).toFixed(2))} متر کم دارد!
                        </span>
                      </div>
                      {plan.sameColorAlternatives?.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px]">رول جایگزین هم‌رنگ:</span>
                          {plan.sameColorAlternatives.map((alt) => (
                            <Button
                              key={alt.id}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedRollId(alt.id)}
                              className="h-7 px-2 text-[11px] bg-background"
                            >
                              {alt.barcode} ({toFa((alt.remainingLengthMm / 1000).toFixed(1))} م)
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>
                        رول کافی است — متراژ پیشنهادی ({toFa(plan.requiredMeters.toFixed(2))} متر) در فیلد کسر قرار گرفت.
                      </span>
                    </div>
                  )}

                  {/* انتخاب میز وکیوم و نقشه بصری SVG */}
                  {plan.beds.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-border/70 bg-slate-950/95 p-3 text-white">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {plan.beds.map((bed, idx) => (
                            <Button
                              key={bed.bedIndex}
                              type="button"
                              size="sm"
                              variant={idx === activeBedIdx ? "default" : "outline"}
                              onClick={() => setActiveBedIdx(idx)}
                              className={`h-7 text-[11px] ${
                                idx === activeBedIdx
                                  ? "bg-indigo-600 text-white hover:bg-indigo-700"
                                  : "bg-slate-900 text-slate-200 border-slate-700 hover:bg-slate-800"
                              }`}
                            >
                              میز وکیوم {toFa(bed.bedIndex)} ({toFa((bed.usedLengthMm / 1000).toFixed(2))} م · {toFa(bed.piecesCount)} قطعه)
                            </Button>
                          ))}
                        </div>
                        {activeBed && (
                          <span className="text-[11px] font-mono text-slate-300">
                            عرض رول {toFa(activeBed.widthMm)} mm · طول میز {toFa(activeBed.usedLengthMm)} mm
                          </span>
                        )}
                      </div>

                      {activeBed && (
                        <>
                          <svg
                            viewBox={`0 0 ${Math.max(400, activeBed.widthMm)} ${Math.max(200, activeBed.usedLengthMm + 40)}`}
                            className="w-full max-h-[340px] rounded-xl border border-slate-800 bg-slate-900"
                            role="img"
                            aria-label={`نقشه میز وکیوم ${toFa(activeBed.bedIndex)}`}
                          >
                            {activeBed.placements.map((pl, idx) => {
                              const color = PALETTE[idx % PALETTE.length];
                              return (
                                <g key={`${pl.partName}-${pl.pieceIndex}-${idx}`}>
                                  <rect
                                    x={pl.xMm}
                                    y={pl.yInBedMm + 15}
                                    width={pl.placedWidthMm}
                                    height={pl.placedLengthMm}
                                    fill={color}
                                    fillOpacity={0.28}
                                    stroke={color}
                                    strokeWidth={6}
                                    rx={8}
                                  />
                                  <text
                                    x={pl.xMm + pl.placedWidthMm / 2}
                                    y={pl.yInBedMm + 15 + pl.placedLengthMm / 2}
                                    fill="#ffffff"
                                    fontSize={Math.max(24, Math.min(44, pl.placedWidthMm / 8))}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                  >
                                    {pl.partName} ({Math.round(pl.rawLengthMm)}×{Math.round(pl.rawWidthMm)}){pl.rotated ? " ↻" : ""}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {activeBed.placements.map((pl, idx) => (
                              <span
                                key={`chip-${pl.partName}-${pl.pieceIndex}-${idx}`}
                                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200"
                              >
                                {pl.partName} #{toFa(pl.pieceIndex)} —{" "}
                                <bdi className="font-mono">
                                  {toFa(Math.round(pl.rawLengthMm))}×{toFa(Math.round(pl.rawWidthMm))}
                                </bdi>
                                {pl.rotated ? " ↻" : ""}
                              </span>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {selectedRoll && (
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border border-border/70 bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">متراژ اولیه</div>
                <div className="text-sm font-black font-mono mt-0.5">
                  {toFa(initialMeters.toFixed(2))} متر
                </div>
              </div>
              <div className="rounded-2xl border border-border/70 bg-muted/30 p-2.5">
                <div className="text-[11px] text-muted-foreground">متراژ مصرف‌شده</div>
                <div className="text-sm font-black font-mono text-rose-600 mt-0.5">
                  {toFa(consumedSoFarMeters.toFixed(2))} متر
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300">مانده ته‌رول (متر)</div>
                <div className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {toFa(remainingMeters.toFixed(2))} متر
                  {validMeters > 0 && (
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      پس از کسر: {toFa(projectedRemainingMeters.toFixed(2))} متر
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* سوییچ چاپ خودکار لیبل ته‌رول */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-muted/20 px-3.5 py-2.5">
            <label htmlFor="station-veneer-autoprint" className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <Printer className="size-4 text-indigo-600" />
              <span>چاپ خودکار لیبل ته‌رول پس از کسر</span>
            </label>
            <Switch
              id="station-veneer-autoprint"
              checked={autoPrintLabel}
              onCheckedChange={setAutoPrintLabel}
            />
          </div>

          {/* هشدار غیرمسدودکننده در صورت خطای چاپگر حرارتی + دکمه چاپ دستی */}
          {printFallback && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <span>
                  مصرف ثبت شد، اما چاپ خودکار لیبل ته‌رول انجام نشد: <strong>{printFallback.error}</strong>
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={manualPrintMutation.isPending}
                onClick={() => manualPrintMutation.mutate(printFallback.veneerRollId)}
                className="h-8 px-3 rounded-xl border-amber-600/40 bg-background text-xs font-bold gap-1.5"
              >
                {manualPrintMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Printer className="size-3.5" />
                )}
                چاپ دستی لیبل ته‌رول
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
