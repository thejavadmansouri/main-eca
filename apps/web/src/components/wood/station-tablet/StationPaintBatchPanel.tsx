"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Palette,
  Scale,
  Printer,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { createPaintBatch, printWorkshopLabelDirect } from "@/lib/api";
import { toFa } from "@/lib/format";

const RATIOS = {
  POLYURETHANE: { basePerSqM: 110, hardenerRatio: 0.5, thinnerRatio: 0.25, curing: 240, potLife: 180 },
  POLYESTER: { basePerSqM: 180, hardenerRatio: 0.04, thinnerRatio: 0.15, curing: 120, potLife: 35 },
  SEALER_CLEAR: { basePerSqM: 130, hardenerRatio: 0, thinnerRatio: 0.6, curing: 60, potLife: 360 },
  STAIN: { basePerSqM: 40, hardenerRatio: 0, thinnerRatio: 1.5, curing: 45, potLife: 480 },
} as const;

export interface StationPaintBatchPanelProps {
  orderId: string;
  orderCode: string;
  operatorName: string;
  estimatedAreaSqM?: number;
  defaultColorCode?: string;
  defaultCoatingType?: keyof typeof RATIOS;
}

export function StationPaintBatchPanel({
  orderId,
  orderCode,
  operatorName,
  estimatedAreaSqM = 6,
  defaultColorCode,
  defaultCoatingType,
}: StationPaintBatchPanelProps) {
  const queryClient = useQueryClient();
  const [coatingType, setCoatingType] = React.useState<keyof typeof RATIOS>(
    defaultCoatingType || "POLYURETHANE",
  );
  const [colorCode, setColorCode] = React.useState(
    defaultColorCode?.trim() || "RAL 9003 سفید مات",
  );
  const userEditedColorRef = React.useRef(false);
  const lastOrderIdRef = React.useRef(orderId);
  React.useEffect(() => {
    if (lastOrderIdRef.current !== orderId) {
      lastOrderIdRef.current = orderId;
      userEditedColorRef.current = false;
    }
    if (!userEditedColorRef.current) {
      setColorCode(defaultColorCode?.trim() || "RAL 9003 سفید مات");
      if (defaultCoatingType) {
        setCoatingType(defaultCoatingType);
      }
    }
  }, [orderId, defaultColorCode, defaultCoatingType]);
  const [canInitialGrams, setCanInitialGrams] = React.useState<string>("4000");
  const [consumedWeightGrams, setConsumedWeightGrams] = React.useState<string>(
    String(Math.max(500, Math.round(estimatedAreaSqM * 110 * 1.75))),
  );
  const [autoPrintLabel, setAutoPrintLabel] = React.useState(true);
  const [printFallback, setPrintFallback] = React.useState<{
    paintBatchId: string;
    batchNumber: string;
    error: string;
  } | null>(null);

  const parsedInitial = Math.max(0, Number(canInitialGrams) || 0);
  const parsedConsumed = Math.max(0, Number(consumedWeightGrams) || 0);
  const remainingGrams = Math.max(0, parsedInitial - parsedConsumed);

  const spec = RATIOS[coatingType];
  const baseWeight = Math.round(
    parsedConsumed / (1 + spec.hardenerRatio + spec.thinnerRatio),
  );
  const hardenerWeight = Math.round(baseWeight * spec.hardenerRatio);
  const thinnerWeight = Math.max(0, parsedConsumed - baseWeight - hardenerWeight);

  const manualPrintMutation = useMutation({
    mutationFn: (paintBatchId: string) =>
      printWorkshopLabelDirect({ kind: "PAINT_BATCH", paintBatchId }),
    onSuccess: (res) => {
      setPrintFallback(null);
      toast.success(`لیبل قوطی رنگ ${res.label.barcode} چاپ شد.`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "چاپ دستی لیبل قوطی رنگ ناموفق بود.");
    },
  });

  const batchMutation = useMutation({
    mutationFn: () => {
      if (parsedConsumed <= 0) {
        throw new Error("وزن مصرفی رنگ روی ترازو (گرم) باید بیشتر از صفر باشد.");
      }
      return createPaintBatch({
        requestId:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `pnt-tab-${Date.now()}`,
        productionOrderId: orderId,
        coatingType,
        colorCode: colorCode.trim() || "رنگ کارگاهی",
        surfaceAreaSqM: Math.max(0.5, Number(estimatedAreaSqM.toFixed(2))),
        coatsCount: 2,
        baseWeightGrams: baseWeight,
        hardenerWeightGrams: hardenerWeight,
        thinnerWeightGrams: thinnerWeight,
        actualBaseGrams: baseWeight,
        actualHardenerGrams: hardenerWeight,
        actualThinnerGrams: thinnerWeight,
        actualWeightGrams: parsedConsumed,
        scaleSource: "MANUAL",
        potLifeMinutes: spec.potLife,
        curingMinutes: spec.curing,
        autoPrintLabel,
        operatorName,
      });
    },
    onSuccess: (data) => {
      const printRes = data as typeof data & {
        autoLabelPrinted?: boolean;
        labelPrintError?: string | null;
      };
      queryClient.invalidateQueries({ queryKey: ["paint-batches"] });
      queryClient.invalidateQueries({ queryKey: ["paint-warehouse-inventory"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });

      if (printRes.labelPrintError) {
        setPrintFallback({
          paintBatchId: data.id,
          batchNumber: data.batchNumber,
          error: printRes.labelPrintError,
        });
        toast.info(
          `بچ رنگ #${data.batchNumber} (${toFa(parsedConsumed)} گرم) ثبت شد — اما چاپ خودکار لیبل انجام نشد: ${printRes.labelPrintError}`,
        );
      } else if (printRes.autoLabelPrinted) {
        setPrintFallback(null);
        toast.success(
          `بچ رنگ #${data.batchNumber} (${toFa(parsedConsumed)} گرم) ثبت و لیبل قوطی رنگ به‌صورت خودکار چاپ شد.`,
        );
      } else {
        setPrintFallback(null);
        toast.success(
          `بچ رنگ #${data.batchNumber} با وزن مصرفی ${toFa(parsedConsumed)} گرم ثبت شد.`,
        );
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ثبت بچ رنگ.");
    },
  });

  return (
    <Card
      dir="rtl"
      data-testid="station-paint-weight-panel"
      className="p-4 sm:p-5 rounded-3xl border border-amber-500/30 bg-card space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <div className="size-9 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
            <Palette className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-foreground">
              ثبت توزین و مصرف رنگ روی ترازو (واحد: گرم)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              سفارش <span className="font-mono font-bold">{orderCode}</span> · کنترل وزن مصرفی، وزن باقی‌مانده قوطی و چاپ لیبل
            </p>
          </div>
        </div>
        <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold text-xs gap-1">
          <Scale className="size-3.5" />
          ترازو / گرم
        </Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="space-y-1">
          <label htmlFor="station-paint-type" className="font-bold text-muted-foreground block">
            نوع رنگ / رزین:
          </label>
          <select
            id="station-paint-type"
            value={coatingType}
            onChange={(e) => setCoatingType(e.target.value as keyof typeof RATIOS)}
            className="w-full h-10 px-3 rounded-xl bg-background border border-border text-xs font-bold outline-none"
          >
            <option value="POLYURETHANE">پلی‌اورتان (۲ به ۱)</option>
            <option value="POLYESTER">پلی‌استر</option>
            <option value="SEALER_CLEAR">سیلر / کیلر فوری</option>
            <option value="STAIN">شاپان / جوهر چوب</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="station-paint-color" className="font-bold text-muted-foreground block">
            کد رنگ:
          </label>
          <Input
            id="station-paint-color"
            value={colorCode}
            onChange={(e) => {
              userEditedColorRef.current = true;
              setColorCode(e.target.value);
            }}
            className="h-10 rounded-xl text-xs font-bold"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="station-paint-initial" className="font-bold text-muted-foreground block">
            وزن اولیه قوطی (گرم):
          </label>
          <Input
            id="station-paint-initial"
            type="number"
            min="0"
            value={canInitialGrams}
            onChange={(e) => setCanInitialGrams(e.target.value)}
            className="h-10 rounded-xl font-mono font-bold text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="station-paint-consumed" className="font-bold text-muted-foreground block">
            وزن مصرفی روی ترازو (گرم):
          </label>
          <Input
            id="station-paint-consumed"
            type="number"
            min="1"
            value={consumedWeightGrams}
            onChange={(e) => setConsumedWeightGrams(e.target.value)}
            className="h-10 rounded-xl font-mono font-bold text-sm"
          />
        </div>
      </div>

      {/* نمایش شفاف وزن مصرفی و وزن باقی‌مانده */}
      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3">
          <div className="text-[11px] text-rose-800 dark:text-rose-300 font-semibold">وزن مصرفی</div>
          <div className="text-base font-black font-mono text-rose-700 dark:text-rose-300 mt-0.5">
            {toFa(parsedConsumed.toLocaleString())} گرم
          </div>
          <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
            پایه {toFa(baseWeight)}g · هاردنر {toFa(hardenerWeight)}g · تینر {toFa(thinnerWeight)}g
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3">
          <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">وزن باقی‌مانده</div>
          <div className="text-base font-black font-mono text-emerald-700 dark:text-emerald-300 mt-0.5">
            {toFa(remainingGrams.toLocaleString())} گرم
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            مانده قوطی پس از توزین این بچ
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/20 px-3.5 py-2.5">
        <label htmlFor="station-paint-autoprint" className="flex items-center gap-2 text-xs font-bold cursor-pointer">
          <Printer className="size-4 text-amber-600" />
          <span>چاپ خودکار لیبل قوطی رنگ پس از ثبت</span>
        </label>
        <div className="flex items-center gap-3">
          <Switch
            id="station-paint-autoprint"
            checked={autoPrintLabel}
            onCheckedChange={setAutoPrintLabel}
          />
          <Button
            type="button"
            disabled={parsedConsumed <= 0 || batchMutation.isPending}
            onClick={() => batchMutation.mutate()}
            className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs gap-1.5"
          >
            {batchMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Scale className="size-4" />
            )}
            ثبت توزین و صدور بچ رنگ
          </Button>
        </div>
      </div>

      {printFallback && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-600 shrink-0" />
            <span>
              بچ #{printFallback.batchNumber} ثبت شد، اما چاپ خودکار لیبل انجام نشد:{" "}
              <strong>{printFallback.error}</strong>
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={manualPrintMutation.isPending}
            onClick={() => manualPrintMutation.mutate(printFallback.paintBatchId)}
            className="h-8 px-3 rounded-xl border-amber-600/40 bg-background text-xs font-bold gap-1.5"
          >
            {manualPrintMutation.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Printer className="size-3.5" />
            )}
            چاپ دستی لیبل قوطی رنگ
          </Button>
        </div>
      )}
    </Card>
  );
}
