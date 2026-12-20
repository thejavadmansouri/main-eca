"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Layers,
  Plus,
  Printer,
  Scissors,
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
} from "lucide-react";

import {
  listVeneerStock,
  getVeneerSummary,
  createVeneerStock,
  planVeneerRollLayout,
  consumeVeneerStock,
  listVeneerConsumptions,
  getComprehensiveProductionMatrix,
  printWorkshopLabelDirect,
} from "@/lib/api";
import { money, toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type { VeneerStockKind } from "@/lib/types";

const STOCK_KIND_LABELS: Record<string, string> = {
  PVC_MEMBRANE_ROLL: "رول ممبران / وکیوم PVC",
  FLEECE_VENEER_ROLL: "روکش فلیس‌دار",
  NATURAL_VENEER_BUNDLE: "بندل روکش طبیعی (برگ)",
};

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

export function VeneerRollsTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [colorFilter, setColorFilter] = React.useState("");
  const [selectedOrderId, setSelectedOrderId] = React.useState("");
  const [selectedRollId, setSelectedRollId] = React.useState("");
  const [allowRotation, setAllowRotation] = React.useState(false);
  const [autoPrintLabel, setAutoPrintLabel] = React.useState(true);
  const [labelPrintWarning, setLabelPrintWarning] = React.useState<{
    veneerRollId: string;
    barcode?: string;
    error: string;
  } | null>(null);
  const [edgeAllowanceMm, setEdgeAllowanceMm] = React.useState<number>(30);
  const [partGapMm, setPartGapMm] = React.useState<number>(50);
  const [activeBedIdx, setActiveBedIdx] = React.useState<number>(0);

  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [newRoll, setNewRoll] = React.useState({
    name: "",
    stockKind: "PVC_MEMBRANE_ROLL" as VeneerStockKind,
    colorCode: "",
    colorName: "",
    widthMm: 1400,
    initialLengthMeters: 0,
    thicknessMm: 0.4,
    grainDirection: "LENGTHWISE" as "LENGTHWISE" | "NONE",
    shelfLocation: "",
    unitPricePerSqM: 0,
    lowStockThresholdMeters: 5,
  });

  const { data: stock = [], refetch: refetchStock } = useQuery({
    queryKey: ["veneer-stock", colorFilter],
    queryFn: () => listVeneerStock(colorFilter ? { q: colorFilter } : undefined),
  });

  const { data: summary } = useQuery({
    queryKey: ["veneer-summary"],
    queryFn: () => getVeneerSummary(),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["wood-matrix-orders"],
    queryFn: () => getComprehensiveProductionMatrix(),
  });

  const { data: consumptions = [] } = useQuery({
    queryKey: ["veneer-consumptions"],
    queryFn: () => listVeneerConsumptions(),
  });

  const selectedRoll = React.useMemo(
    () => stock.find((s) => s.id === selectedRollId) || null,
    [stock, selectedRollId],
  );

  React.useEffect(() => {
    if (!selectedRoll) return;
    if (selectedRoll.stockKind === "PVC_MEMBRANE_ROLL") {
      setEdgeAllowanceMm(30);
      setPartGapMm(50);
    } else if (selectedRoll.stockKind === "FLEECE_VENEER_ROLL") {
      setEdgeAllowanceMm(15);
      setPartGapMm(15);
    } else {
      setEdgeAllowanceMm(15);
      setPartGapMm(10);
    }
  }, [selectedRoll]);

  type VeneerPlanRequest = {
    veneerStockId?: string;
    productionOrderId?: string;
    edgeAllowanceMm: number;
    partGapMm: number;
    allowGrainRotation: boolean;
    stationCode?: "VACUUM" | "VENEER_PRESS";
  };

  const planMutation = useMutation({
    mutationFn: (vars: VeneerPlanRequest) => planVeneerRollLayout(vars),
    onSuccess: () => {
      setActiveBedIdx(0);
    },
    onError: (err: any) => {
      toast({ title: "خطا در محاسبه چیدمان", description: err.message, variant: "destructive" });
    },
  });

  const resetPlanRef = React.useRef(planMutation.reset);
  resetPlanRef.current = planMutation.reset;
  React.useEffect(() => {
    resetPlanRef.current();
  }, [selectedRollId, selectedOrderId, edgeAllowanceMm, partGapMm, allowRotation]);

  const createMutation = useMutation({
    mutationFn: () =>
      createVeneerStock({
        name: newRoll.name,
        stockKind: newRoll.stockKind,
        colorCode: newRoll.colorCode,
        colorName: newRoll.colorName,
        widthMm: Number(newRoll.widthMm) || 1400,
        initialLengthMm: (Number(newRoll.initialLengthMeters) || 50) * 1000,
        thicknessMm: Number(newRoll.thicknessMm) || 0.4,
        grainDirection: newRoll.grainDirection,
        shelfLocation: newRoll.shelfLocation,
        unitPricePerSqM: Number(newRoll.unitPricePerSqM) || 0,
        lowStockThresholdMm: (Number(newRoll.lowStockThresholdMeters) || 5) * 1000,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["veneer-stock"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-summary"] });
      setSelectedRollId(created.id);
      setIsAddOpen(false);
      toast({
        title: "رول روکش ثبت شد",
        description: `بارکد ${created.barcode} (${(created.remainingLengthMm / 1000).toFixed(1)} متر)`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت رول", description: err.message, variant: "destructive" });
    },
  });

  const consumeMutation = useMutation({
    mutationFn: () => {
      const currentPlan = planMutation.data;
      const currentPlanOrderId = (
        currentPlan as (typeof currentPlan & { productionOrderId?: string | null }) | undefined
      )?.productionOrderId;
      if (
        !currentPlan ||
        !selectedRollId ||
        !selectedOrderId ||
        currentPlan.veneerStock?.id !== selectedRollId ||
        (currentPlanOrderId && currentPlanOrderId !== selectedOrderId)
      ) {
        throw new Error("ابتدا رول و چیدمان را برای سفارش و رول فعلی محاسبه کنید.");
      }
      return consumeVeneerStock({
        requestId: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `vnr-${Date.now()}`,
        veneerStockId: selectedRollId,
        productionOrderId: selectedOrderId || undefined,
        usedLengthMm: currentPlan.requiredLengthMm,
        usedLeaves: currentPlan.leavesNeeded ?? undefined,
        partsCount: currentPlan.placedPiecesCount,
        netPiecesAreaSqM: currentPlan.netPiecesAreaSqM,
        layoutSnapshot: { beds: currentPlan.beds },
        autoPrintLabel,
      });
    },
    onSuccess: (log) => {
      queryClient.invalidateQueries({ queryKey: ["veneer-stock"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-summary"] });
      queryClient.invalidateQueries({ queryKey: ["veneer-consumptions"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });
      const usedMetersStr = toFa((log.usedLengthMm / 1000).toFixed(2));
      const remMetersStr = toFa((log.remainingAfterMm / 1000).toFixed(2));

      if (log.labelPrintError) {
        setLabelPrintWarning({
          veneerRollId: log.veneerStockId,
          barcode: log.veneerStock?.barcode || selectedRoll?.barcode,
          error: log.labelPrintError,
        });
        toast({
          title: "مصرف ثبت شد (خطا در چاپ خودکار لیبل ته‌رول)",
          description: `${usedMetersStr} متر کسر شد • مانده ته‌رول: ${remMetersStr} متر • چاپ خودکار انجام نشد: ${log.labelPrintError}`,
        });
      } else if (log.autoLabelPrinted) {
        setLabelPrintWarning(null);
        toast({
          title: "مصرف ثبت شد و لیبل ته‌رول چاپ گردید",
          description: `${usedMetersStr} متر کسر شد • مانده ته‌رول: ${remMetersStr} متر • لیبل ته‌رول به‌صورت خودکار چاپ شد.`,
        });
      } else {
        setLabelPrintWarning(null);
        toast({
          title: "مصرف از انبار روکش ثبت شد",
          description: `${usedMetersStr} متر کسر شد • مانده ته‌رول: ${remMetersStr} متر`,
        });
      }
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت مصرف", description: err.message, variant: "destructive" });
    },
  });

  const printRollMutation = useMutation({
    mutationFn: (veneerRollId: string) =>
      printWorkshopLabelDirect({ kind: "VENEER_ROLL", veneerRollId }),
    onSuccess: (res) => {
      setLabelPrintWarning(null);
      toast({
        title: "لیبل ته‌رول روکش ارسال شد",
        description: `بارکد ${res.label.barcode} روی ${res.target || "لیبل‌پرینتر"} چاپ شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطای چاپ لیبل", description: err.message, variant: "destructive" });
    },
  });

  const rawPlan = planMutation.data;
  const planOrderId = (
    rawPlan as (typeof rawPlan & { productionOrderId?: string | null }) | undefined
  )?.productionOrderId;
  const isPlanMatchingSelection = Boolean(
    rawPlan &&
      selectedRollId &&
      selectedOrderId &&
      rawPlan.veneerStock?.id === selectedRollId &&
      (!planOrderId || planOrderId === selectedOrderId) &&
      (!planMutation.variables ||
        (planMutation.variables.veneerStockId === selectedRollId &&
          planMutation.variables.productionOrderId === selectedOrderId &&
          planMutation.variables.edgeAllowanceMm === edgeAllowanceMm &&
          planMutation.variables.partGapMm === partGapMm &&
          planMutation.variables.allowGrainRotation === allowRotation)),
  );
  const plan = isPlanMatchingSelection ? rawPlan : undefined;
  const activeBed = plan?.beds?.[activeBedIdx] ?? plan?.beds?.[0] ?? null;

  return (
    <div className="space-y-4">
      {/* خلاصه KPI انبار روکش */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 border-border">
          <div className="text-[11px] text-muted-foreground">رول‌ها و بسته‌های فعال</div>
          <div className="text-xl font-black font-mono mt-1">{toFa(summary?.totals?.activeRolls ?? stock.length)} مورد</div>
        </Card>
        <Card className="p-3.5 border-border">
          <div className="text-[11px] text-muted-foreground">مجموع متراژ موجود در انبار روکش</div>
          <div className="text-xl font-black font-mono text-emerald-600 mt-1">
            {toFa(summary?.totals?.totalRemainingMeters ?? 0)} <span className="text-xs font-normal">متر</span>
          </div>
        </Card>
        <Card className="p-3.5 border-border">
          <div className="text-[11px] text-muted-foreground">کل متراژ مصرف‌شده</div>
          <div className="text-xl font-black font-mono text-blue-600 mt-1">
            {toFa(summary?.totals?.totalConsumedMeters ?? 0)} <span className="text-xs font-normal">متر</span>
          </div>
        </Card>
        <Card className="p-3.5 border-border">
          <div className="text-[11px] text-muted-foreground">رول‌های رو به اتمام (کسری)</div>
          <div className="text-xl font-black font-mono text-amber-600 mt-1">
            {toFa(summary?.totals?.lowStockRolls ?? 0)} رول
          </div>
        </Card>
      </div>

      {/* چیدمان هوشمند قطعات روی عرض رول و میز وکیوم */}
      <Card className="p-4 border-border space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-sky-600" />
            <h3 className="text-xs font-bold text-foreground">
              طراح چیدمان روی عرض رول (ممبران وکیوم / روکش فلیس) و کسر مصرف
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setIsAddOpen(true)} className="h-7 text-xs gap-1">
              <Plus className="size-3.5" />
              ثبت رول جدید روکش
            </Button>
            <Button size="sm" variant="outline" onClick={() => refetchStock()} className="h-7 text-xs gap-1">
              <RefreshCw className="size-3" />
              بروزرسانی
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
          <div className="md:col-span-4">
            <label className="text-[11px] font-semibold text-muted-foreground">۱. انتخاب رول / رنگ روکش از انبار</label>
            <Select value={selectedRollId} onValueChange={setSelectedRollId}>
              <SelectTrigger className="mt-1 h-8 text-xs">
                <SelectValue placeholder="یک رول روکش انتخاب کنید..." />
              </SelectTrigger>
              <SelectContent>
                {stock.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    [{r.colorCode}] {r.name} • عرض {toFa(r.widthMm)}mm • مانده {toFa((r.remainingLengthMm / 1000).toFixed(1))}م
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-4">
            <label className="text-[11px] font-semibold text-muted-foreground">۲. انتخاب سفارش تولید (قطعات برش)</label>
            <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
              <SelectTrigger className="mt-1 h-8 text-xs">
                <SelectValue placeholder="یک سفارش را انتخاب کنید..." />
              </SelectTrigger>
              <SelectContent>
                {orders.map((ord) => (
                  <SelectItem key={ord.id} value={ord.id}>
                    {ord.code} — {ord.customerName || ord.projectTitle || "پروژه"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2 grid grid-cols-2 gap-1.5">
            <div>
              <label className="text-[10px] text-muted-foreground">لبه‌برگردان (mm)</label>
              <Input
                type="number"
                value={edgeAllowanceMm}
                onChange={(e) => setEdgeAllowanceMm(Number(e.target.value))}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">فاصله بین قطعات</label>
              <Input
                type="number"
                value={partGapMm}
                onChange={(e) => setPartGapMm(Number(e.target.value))}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span>چرخش آزاد رگه</span>
              <Switch checked={allowRotation} onCheckedChange={setAllowRotation} />
            </div>
            <Button
              size="sm"
              disabled={!selectedRollId || !selectedOrderId || planMutation.isPending}
              onClick={() =>
                planMutation.mutate({
                  veneerStockId: selectedRollId || undefined,
                  productionOrderId: selectedOrderId || undefined,
                  stationCode:
                    selectedRoll?.stockKind === "PVC_MEMBRANE_ROLL" ? "VACUUM" : "VENEER_PRESS",
                  edgeAllowanceMm,
                  partGapMm,
                  allowGrainRotation: allowRotation,
                })
              }
              className="h-8 text-xs gap-1.5 bg-sky-600 hover:bg-sky-700 text-white"
            >
              <Scissors className="size-3.5" />
              محاسبه چیدمان رول
            </Button>
          </div>
        </div>

        {selectedRoll && (
          <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-2.5 text-center text-xs">
            <div>
              <div className="text-[10px] text-muted-foreground">متراژ اولیه رول</div>
              <div className="font-mono font-bold mt-0.5">
                {toFa((selectedRoll.initialLengthMm / 1000).toFixed(2))} متر
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">متراژ مصرف‌شده</div>
              <div className="font-mono font-bold text-rose-600 mt-0.5">
                {toFa((Math.max(0, selectedRoll.initialLengthMm - selectedRoll.remainingLengthMm) / 1000).toFixed(2))} متر
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">مانده ته‌رول (متر)</div>
              <div className="font-mono font-black text-emerald-600 mt-0.5">
                {toFa((selectedRoll.remainingLengthMm / 1000).toFixed(2))} متر
              </div>
            </div>
          </div>
        )}

        {labelPrintWarning && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-600 shrink-0" />
              <span>
                مصرف رول ثبت شد، اما چاپ خودکار لیبل ته‌رول انجام نشد:{" "}
                <strong>{labelPrintWarning.error}</strong>
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={printRollMutation.isPending}
              onClick={() => printRollMutation.mutate(labelPrintWarning.veneerRollId)}
              className="h-7 px-2.5 text-xs gap-1.5 border-amber-600/40 bg-background"
            >
              <Printer className="size-3.5" />
              چاپ دستی لیبل ته‌رول
            </Button>
          </div>
        )}

        {plan && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
            {/* آمار و اقدام کسر مصرف */}
            <div className="lg:col-span-4 space-y-3">
              <div className="p-3 rounded-xl border bg-muted/25 space-y-2 text-xs">
                {selectedRoll && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">متراژ اولیه رول:</span>
                    <strong className="font-mono">
                      {toFa((selectedRoll.initialLengthMm / 1000).toFixed(2))} متر
                    </strong>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">متراژ مصرف‌شده این برش:</span>
                  <strong className="font-mono text-sm text-sky-600">
                    {toFa(plan.requiredMeters)} متر ({toFa(plan.requiredLengthMm)} mm)
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">مانده ته‌رول پس از کسر (متر):</span>
                  <strong className="font-mono text-emerald-600">
                    {toFa((Math.max(0, plan.remainingAfterMm) / 1000).toFixed(2))} متر
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">تعداد قطعات چیده‌شده:</span>
                  <strong className="font-mono">
                    {toFa(plan.placedPiecesCount)} از {toFa(plan.totalPiecesRequested)} قطعه
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">تعداد میز پرس وکیوم:</span>
                  <strong className="font-mono">{toFa(plan.bedsCount)} میز</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">مساحت کل مصرفی / پرت چیدمان:</span>
                  <strong className="font-mono">
                    {toFa(plan.grossRollAreaSqM)} m² ({toFa(plan.wastePercent)}٪ پرت)
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">بهای برآوردی روکش:</span>
                  <strong className="font-mono">{money(plan.estimatedCostRials)}</strong>
                </div>
              </div>

              {!plan.isEnoughInRoll ? (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="size-4 shrink-0" />
                    متراژ این رول {toFa((plan.shortageMm / 1000).toFixed(2))} متر کم دارد!
                  </div>
                  {plan.sameColorAlternatives?.length > 0 && (
                    <div className="text-[11px]">
                      رول جایگزین هم‌رنگ:{" "}
                      {plan.sameColorAlternatives.map((alt) => `${alt.barcode} (${(alt.remainingLengthMm / 1000).toFixed(1)}م)`).join(" • ")}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>
                    موجودی رول کافی است — مانده ته‌رول پس از برش: {toFa((plan.remainingAfterMm / 1000).toFixed(2))} متر.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs">
                <label htmlFor="veneer-auto-print-remnant" className="flex items-center gap-1.5 font-semibold cursor-pointer">
                  <Printer className="size-3.5 text-sky-600" />
                  <span>چاپ خودکار لیبل ته‌رول پس از کسر</span>
                </label>
                <Switch
                  id="veneer-auto-print-remnant"
                  checked={autoPrintLabel}
                  onCheckedChange={setAutoPrintLabel}
                />
              </div>

              <Button
                className="w-full h-9 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={
                  !isPlanMatchingSelection ||
                  !plan.isEnoughInRoll ||
                  plan.requiredLengthMm <= 0 ||
                  consumeMutation.isPending
                }
                onClick={() => consumeMutation.mutate()}
              >
                <PackageCheck className="size-4" />
                ثبت برش و کسر {toFa(plan.requiredMeters)} متر از انبار روکش
              </Button>
              {plan.filteringSummary &&
                (plan.filteringSummary.excludedByStationCount > 0 ||
                  plan.filteringSummary.excludedByColorCount > 0) && (
                  <div className="p-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 text-[11px] text-sky-900 dark:text-sky-200 space-y-0.5">
                    <div className="font-bold">
                      فیلتر خودکار: {toFa(plan.filteringSummary.includedRows)} از{" "}
                      {toFa(plan.filteringSummary.totalOrderRows)} ردیف سفارش وارد چیدمان شد.
                    </div>
                    {plan.filteringSummary.excludedByStationCount > 0 && (
                      <div>
                        • {toFa(plan.filteringSummary.excludedByStationCount)} ردیف مربوط به ایستگاه دیگر حذف شد
                      </div>
                    )}
                    {plan.filteringSummary.excludedByColorCount > 0 && (
                      <div>
                        • {toFa(plan.filteringSummary.excludedByColorCount)} ردیف غیرهم‌رنگ با رول حذف شد
                      </div>
                    )}
                  </div>
                )}
            </div>

            {/* نقشه بصری SVG عرض رول و قطعات */}
            <div className="lg:col-span-8 space-y-2">
              {plan.beds.length > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {plan.beds.map((bed, idx) => (
                    <Button
                      key={bed.bedIndex}
                      size="sm"
                      variant={idx === activeBedIdx ? "default" : "outline"}
                      onClick={() => setActiveBedIdx(idx)}
                      className="h-7 text-[11px]"
                    >
                      میز پرس {toFa(bed.bedIndex)} ({toFa((bed.usedLengthMm / 1000).toFixed(2))}م)
                    </Button>
                  ))}
                </div>
              )}

              {activeBed && (
                <div className="border rounded-xl p-3 bg-slate-950/90 text-white overflow-auto">
                  <div className="flex justify-between text-[11px] text-slate-300 mb-2 font-mono">
                    <span>عرض رول: {toFa(activeBed.widthMm)} mm</span>
                    <span>طول مصرفی این میز: {toFa(activeBed.usedLengthMm)} mm</span>
                  </div>
                  <svg
                    viewBox={`0 0 ${Math.max(400, activeBed.widthMm)} ${Math.max(200, activeBed.usedLengthMm + 40)}`}
                    className="w-full max-h-[420px] rounded border border-slate-700 bg-slate-900"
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
                            fontSize={Math.max(28, Math.min(48, pl.placedWidthMm / 8))}
                            textAnchor="middle"
                            dominantBaseline="middle"
                          >
                            {pl.partName} ({Math.round(pl.rawLengthMm)}×{Math.round(pl.rawWidthMm)}){pl.rotated ? " ↻" : ""}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* آمار موجودی و مصرف به تفکیک کد رنگ */}
      {summary?.byColor && summary.byColor.length > 0 && (
        <Card className="p-0 overflow-hidden border-border">
          <div className="p-3 border-b bg-muted/40 text-xs font-bold">
            موجودی و مصرف روکش به تفکیک کد رنگ و جنس
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground border-b">
                <tr>
                  <th className="py-2 px-3">کد رنگ</th>
                  <th className="py-2 px-3">نوع روکش</th>
                  <th className="py-2 px-3 text-center">تعداد رول فعال</th>
                  <th className="py-2 px-3 text-center">موجودی فعلی (متر)</th>
                  <th className="py-2 px-3 text-center">مصرف‌شده (متر / m²)</th>
                  <th className="py-2 px-3 text-center">ارزش مصرفی</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {summary.byColor.map((row) => (
                  <tr key={`${row.colorCode}-${row.stockKind}`} className="hover:bg-muted/30">
                    <td className="py-2 px-3 font-bold">
                      {row.colorCode} {row.colorName ? `(${row.colorName})` : ""}
                    </td>
                    <td className="py-2 px-3 text-muted-foreground">
                      {STOCK_KIND_LABELS[row.stockKind] || row.stockKind}
                    </td>
                    <td className="py-2 px-3 text-center font-mono">{toFa(row.activeRollsCount)} از {toFa(row.rollsCount)}</td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-emerald-600">
                      {toFa(row.totalRemainingMeters)} متر
                    </td>
                    <td className="py-2 px-3 text-center font-mono">
                      {toFa(row.totalConsumedMeters)} م ({toFa(row.totalConsumedAreaSqM)} m²)
                    </td>
                    <td className="py-2 px-3 text-center font-mono">{money(row.totalConsumedCostRials)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* لیست رول‌های انبار روکش + فیلتر و چاپ لیبل */}
      <Card className="p-0 overflow-hidden border-border">
        <div className="p-3 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold">فهرست رول‌ها و بسته‌های انبار روکش</span>
          <Input
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            placeholder="جستجو کد رنگ، نام یا بارکد…"
            className="w-64 h-7 text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-muted/60 text-muted-foreground border-b">
              <tr>
                <th className="py-2 px-3">بارکد</th>
                <th className="py-2 px-3">نام / کد رنگ</th>
                <th className="py-2 px-3">نوع</th>
                <th className="py-2 px-3 text-center">عرض رول</th>
                <th className="py-2 px-3 text-center">متراژ اولیه (متر)</th>
                <th className="py-2 px-3 text-center">متراژ مصرف‌شده (متر)</th>
                <th className="py-2 px-3 text-center">مانده ته‌رول (متر)</th>
                <th className="py-2 px-3 text-center">قفسه</th>
                <th className="py-2 px-3 text-center">وضعیت</th>
                <th className="py-2 px-3 text-center">لیبل ته‌رول</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stock.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-muted-foreground">
                    هنوز رول روکش یا ممبرانی ثبت نشده است. با دکمه «ثبت رول جدید روکش» موجودی را وارد کنید.
                  </td>
                </tr>
              ) : (
                stock.map((item) => {
                  const consumedMeters = Math.max(0, (item.initialLengthMm - item.remainingLengthMm) / 1000);
                  return (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="py-2 px-3 font-mono font-bold text-sky-700">{item.barcode}</td>
                    <td className="py-2 px-3">
                      <div className="font-bold">{item.name}</div>
                      <div className="text-[10px] text-muted-foreground">{item.colorCode} {item.colorName ? `• ${item.colorName}` : ""}</div>
                    </td>
                    <td className="py-2 px-3 text-[11px]">{STOCK_KIND_LABELS[item.stockKind] || item.stockKind}</td>
                    <td className="py-2 px-3 text-center font-mono">{toFa(item.widthMm)} mm</td>
                    <td className="py-2 px-3 text-center font-mono">
                      {toFa((item.initialLengthMm / 1000).toFixed(2))} متر
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-rose-600">
                      {toFa(consumedMeters.toFixed(2))} متر
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {toFa((item.remainingLengthMm / 1000).toFixed(2))} متر
                    </td>
                    <td className="py-2 px-3 text-center text-muted-foreground">{item.shelfLocation || "—"}</td>
                    <td className="py-2 px-3 text-center">
                      <Badge
                        variant="outline"
                        className={
                          item.status === "DEPLETED"
                            ? "text-[10px] text-rose-700 bg-rose-500/10"
                            : item.status === "LOW"
                              ? "text-[10px] text-amber-700 bg-amber-500/10"
                              : "text-[10px] text-emerald-700 bg-emerald-500/10"
                        }
                      >
                        {item.status === "DEPLETED" ? "تمام‌شده" : item.status === "LOW" ? "کمبود" : "موجود"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={printRollMutation.isPending}
                        onClick={() => printRollMutation.mutate(item.id)}
                        className="size-7 text-sky-600"
                        title="چاپ لیبل ته‌رول روی پرینتر شبکه"
                      >
                        <Printer className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* تاریخچه مصرف اخیر */}
      {consumptions.length > 0 && (
        <Card className="p-0 overflow-hidden border-border">
          <div className="p-3 border-b bg-muted/40 text-xs font-bold">آخرین برش‌ها و مصارف ثبت‌شده رول</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground border-b">
                <tr>
                  <th className="py-2 px-3">رول / رنگ</th>
                  <th className="py-2 px-3">سفارش</th>
                  <th className="py-2 px-3 text-center">متراژ مصرف‌شده (متر)</th>
                  <th className="py-2 px-3 text-center">مانده ته‌رول (متر)</th>
                  <th className="py-2 px-3 text-center">هزینه</th>
                  <th className="py-2 px-3 text-center">اپراتور</th>
                  <th className="py-2 px-3 text-center">لیبل ته‌رول</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {consumptions.slice(0, 15).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3">
                      <span className="font-mono font-bold">{log.veneerStock?.barcode}</span> • {log.veneerStock?.colorCode}
                    </td>
                    <td className="py-2 px-3">{log.productionOrder?.code || "—"}</td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-rose-600">
                      {toFa((log.usedLengthMm / 1000).toFixed(2))} متر
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {toFa((log.remainingAfterMm / 1000).toFixed(2))} متر
                    </td>
                    <td className="py-2 px-3 text-center font-mono">{money(log.costAmount)}</td>
                    <td className="py-2 px-3 text-center text-muted-foreground">{log.operatorName}</td>
                    <td className="py-2 px-3 text-center">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={printRollMutation.isPending}
                        onClick={() => printRollMutation.mutate(log.veneerStockId)}
                        className="size-7 text-sky-600"
                        title="چاپ مجدد لیبل ته‌رول"
                      >
                        <Printer className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* دیالوگ ثبت رول جدید */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">ورود رول ممبران / روکش فلیس جدید به انبار روکش</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label className="text-[11px] font-semibold">نوع روکش</label>
              <Select
                value={newRoll.stockKind}
                onValueChange={(v: any) => setNewRoll((p) => ({ ...p, stockKind: v }))}
              >
                <SelectTrigger className="mt-1 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PVC_MEMBRANE_ROLL">رول ممبران / وکیوم PVC</SelectItem>
                  <SelectItem value="FLEECE_VENEER_ROLL">رول روکش فلیس‌دار</SelectItem>
                  <SelectItem value="NATURAL_VENEER_BUNDLE">بندل برگ روکش طبیعی</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <label className="text-[11px] font-semibold">عنوان رول</label>
              <Input
                value={newRoll.name}
                onChange={(e) => setNewRoll((p) => ({ ...p, name: e.target.value }))}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">کد رنگ</label>
              <Input
                value={newRoll.colorCode}
                onChange={(e) => setNewRoll((p) => ({ ...p, colorCode: e.target.value }))}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">نام رنگ</label>
              <Input
                value={newRoll.colorName}
                onChange={(e) => setNewRoll((p) => ({ ...p, colorName: e.target.value }))}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">عرض رول (میلی‌متر)</label>
              <Input
                type="number"
                value={newRoll.widthMm}
                onChange={(e) => setNewRoll((p) => ({ ...p, widthMm: Number(e.target.value) }))}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">طول رول (متر)</label>
              <Input
                type="number"
                value={newRoll.initialLengthMeters}
                onChange={(e) => setNewRoll((p) => ({ ...p, initialLengthMeters: Number(e.target.value) }))}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">مکان قفسه</label>
              <Input
                value={newRoll.shelfLocation}
                onChange={(e) => setNewRoll((p) => ({ ...p, shelfLocation: e.target.value }))}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold">قیمت هر متر مربع (ریال)</label>
              <Input
                type="number"
                value={newRoll.unitPricePerSqM}
                onChange={(e) => setNewRoll((p) => ({ ...p, unitPricePerSqM: Number(e.target.value) }))}
                className="mt-1 h-8 text-xs font-mono"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsAddOpen(false)}>انصراف</Button>
            <Button size="sm" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
              ثبت رول در انبار روکش
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
