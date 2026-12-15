"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Layers,
  PackageCheck,
  Printer,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  listVeneerStock,
  consumeVeneerStock,
  printWorkshopLabelDirect,
} from "@/lib/api";
import { toFa } from "@/lib/format";

export interface StationVeneerConsumptionPanelProps {
  orderId: string;
  orderCode: string;
  partsCount: number;
}

export function StationVeneerConsumptionPanel({
  orderId,
  orderCode,
  partsCount,
}: StationVeneerConsumptionPanelProps) {
  const queryClient = useQueryClient();
  const [selectedRollId, setSelectedRollId] = React.useState("");
  const [usedMeters, setUsedMeters] = React.useState<string>("2.5");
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
      setSelectedRollId(rolls[0].id);
    }
  }, [rolls, selectedRollId]);

  const selectedRoll = rolls.find((r) => r.id === selectedRollId) || null;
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
      return consumeVeneerStock({
        requestId:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `vnr-tab-${Date.now()}`,
        veneerStockId: selectedRoll.id,
        productionOrderId: orderId,
        usedLengthMm: Math.round(validMeters * 1000),
        partsCount,
        autoPrintLabel,
      });
    },
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["veneer-stock"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-summary"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-consumptions"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });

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
              ثبت مصرف رول وکیوم / روکش PVC (فقط بر حسب متر)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              سفارش <span className="font-mono font-bold">{orderCode}</span> · محاسبه صرفاً بر اساس متراژ رول و صدور لیبل ته‌رول
            </p>
          </div>
        </div>
        <Badge variant="outline" className="border-indigo-500/40 text-indigo-700 dark:text-indigo-300 font-bold text-xs">
          واحد: متر
        </Badge>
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
              <label htmlFor="station-veneer-meters" className="font-bold text-muted-foreground block">
                متراژ مصرف‌شده (متر):
              </label>
              <Input
                id="station-veneer-meters"
                type="number"
                step="0.1"
                min="0.1"
                value={usedMeters}
                onChange={(e) => setUsedMeters(e.target.value)}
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
                ثبت کسر {toFa(validMeters.toFixed(2))} متر
              </Button>
            </div>
          </div>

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
