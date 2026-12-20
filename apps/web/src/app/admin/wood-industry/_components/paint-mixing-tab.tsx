"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calculator,
  Scale,
  Clock,
  RefreshCw,
  Printer,
  Wifi,
  Package,
  Wand2,
  AlertTriangle,
} from "lucide-react";

import {
  getPaintBatches,
  createPaintBatch,
  getComprehensiveProductionMatrix,
  getPaintWarehouseInventory,
  readWorkshopNetworkScale,
  printWorkshopLabelDirect,
} from "@/lib/api";
import { toFa } from "@/lib/format";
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
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/lib/auth-store";

const COATING_RATIOS = {
  POLYURETHANE: { basePerSqM: 110, hardenerRatio: 0.5, thinnerRatio: 0.25, curing: 240, potLife: 180 },
  POLYESTER: { basePerSqM: 180, hardenerRatio: 0.04, thinnerRatio: 0.15, curing: 120, potLife: 35 },
  SEALER_CLEAR: { basePerSqM: 130, hardenerRatio: 0, thinnerRatio: 0.6, curing: 60, potLife: 360 },
  STAIN: { basePerSqM: 40, hardenerRatio: 0, thinnerRatio: 1.5, curing: 45, potLife: 480 },
} as const;

function parseOptionalGrams(raw: string | number): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function PaintMixingTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const currentUserName = useAuthStore((s) => s.user?.fullName || s.user?.username || "");

  // Calculator Form State
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>("");
  const [coatingType, setCoatingType] = React.useState<"POLYURETHANE" | "POLYESTER" | "SEALER_CLEAR" | "STAIN">("POLYURETHANE");
  const [colorCode, setColorCode] = React.useState("");
  const [surfaceAreaSqM, setSurfaceAreaSqM] = React.useState<number>(0);
  const [coatsCount, setCoatsCount] = React.useState<number>(2);
  const [operatorName, setOperatorName] = React.useState(currentUserName);

  // Scale & Actual Component Weights State
  const [scaleEndpoint, setScaleEndpoint] = React.useState<string>("");
  const [scaleSource, setScaleSource] = React.useState<"MANUAL" | "NETWORK_TCP" | "NETWORK_HTTP">("MANUAL");
  const [actualBaseGrams, setActualBaseGrams] = React.useState<string>("");
  const [actualHardenerGrams, setActualHardenerGrams] = React.useState<string>("");
  const [actualThinnerGrams, setActualThinnerGrams] = React.useState<string>("");
  const [actualScaleWeight, setActualScaleWeight] = React.useState<number | "">("");

  // Paint Warehouse Stock Selection (optional per component)
  const [baseSelection, setBaseSelection] = React.useState<string>("NONE");
  const [hardenerSelection, setHardenerSelection] = React.useState<string>("NONE");
  const [thinnerSelection, setThinnerSelection] = React.useState<string>("NONE");

  // Auto-print paint can label toggle (default ON) + non-blocking fallback warning
  const [autoPrintLabel, setAutoPrintLabel] = React.useState<boolean>(true);
  const [labelPrintWarning, setLabelPrintWarning] = React.useState<{
    paintBatchId: string;
    batchNumber: string;
    error: string;
  } | null>(null);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem("kardo_paint_scale_endpoint");
      if (saved) setScaleEndpoint(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Queries
  const { data: batches = [], refetch } = useQuery({
    queryKey: ["paint-batches"],
    queryFn: () => getPaintBatches(),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["wood-matrix-orders"],
    queryFn: () => getComprehensiveProductionMatrix(),
  });

  const { data: paintInventory = [] } = useQuery({
    queryKey: ["paint-warehouse-inventory"],
    queryFn: () => getPaintWarehouseInventory(),
  });

  // Dynamic Recipe Calculation
  const recipe = React.useMemo(() => {
    const spec = COATING_RATIOS[coatingType];
    const base = Math.round(surfaceAreaSqM * spec.basePerSqM * coatsCount);
    const hardener = Math.round(base * spec.hardenerRatio);
    const thinner = Math.round(base * spec.thinnerRatio);
    let desc = "";

    switch (coatingType) {
      case "POLYURETHANE":
        desc = "۱۰۰ واحد رنگ پایه + ۵۰ واحد هاردنر (۲ به ۱) + ۲۵ واحد تینر پلی‌اورتان";
        break;
      case "POLYESTER":
        desc = "۱۰۰ واحد رزین پلی‌استر + ۲ واحد کبالت + ۲ واحد اسید هاردنر + ۱۵ واحد تینر";
        break;
      case "SEALER_CLEAR":
        desc = "۱۰۰ واحد سیلر چوب + ۶۰ واحد تینر فوری ۱۵۰۰۰ (بدون هاردنر)";
        break;
      default:
        desc = "محلول تینری جوهر چوب و شاپان جهت آستری";
        break;
    }

    const total = base + hardener + thinner;
    const parsedActualBase = Number(actualBaseGrams);
    const hasOverPour = Number.isFinite(parsedActualBase) && parsedActualBase > 0 && Math.round(parsedActualBase) !== base;
    const adjustedHardener = hasOverPour ? Math.round(parsedActualBase * spec.hardenerRatio) : hardener;
    const adjustedThinner = hasOverPour ? Math.round(parsedActualBase * spec.thinnerRatio) : thinner;

    return {
      base,
      hardener,
      thinner,
      total,
      curing: spec.curing,
      potLife: spec.potLife,
      desc,
      hasOverPour,
      adjustedHardener,
      adjustedThinner,
    };
  }, [coatingType, surfaceAreaSqM, coatsCount, actualBaseGrams]);

  React.useEffect(() => {
    setActualBaseGrams(String(recipe.base));
    setActualHardenerGrams(String(recipe.hardener));
    setActualThinnerGrams(String(recipe.thinner));
    setActualScaleWeight(recipe.total);
  }, [recipe.base, recipe.hardener, recipe.thinner, recipe.total]);

  const computeTotalActual = React.useCallback(
    (b: string, h: string, t: string) => {
      const pb = parseOptionalGrams(b);
      const ph = parseOptionalGrams(h);
      const pt = parseOptionalGrams(t);
      if (pb !== null || ph !== null || pt !== null) {
        setActualScaleWeight(Math.round((pb ?? 0) + (ph ?? 0) + (pt ?? 0)));
      }
    },
    [],
  );

  // Network Scale Read Mutation
  const scaleMutation = useMutation({
    mutationFn: async (target: "BASE" | "HARDENER" | "THINNER" | "TOTAL") => {
      try {
        window.localStorage.setItem("kardo_paint_scale_endpoint", scaleEndpoint);
      } catch {
        // ignore
      }
      const reading = await readWorkshopNetworkScale(scaleEndpoint);
      return { reading, target };
    },
    onSuccess: ({ reading, target }) => {
      setScaleSource(reading.source);
      const rounded = String(Math.round(reading.weightGrams));
      if (target === "BASE") {
        setActualBaseGrams(rounded);
        computeTotalActual(rounded, actualHardenerGrams, actualThinnerGrams);
      } else if (target === "HARDENER") {
        setActualHardenerGrams(rounded);
        computeTotalActual(actualBaseGrams, rounded, actualThinnerGrams);
      } else if (target === "THINNER") {
        setActualThinnerGrams(rounded);
        computeTotalActual(actualBaseGrams, actualHardenerGrams, rounded);
      } else {
        setActualScaleWeight(Math.round(reading.weightGrams));
      }
      toast({
        title: `وزن ترازوی شبکه (${reading.stable ? "پایدار" : "در حال تثبیت"})`,
        description: `${toFa(reading.weightGrams)} گرم ثبت شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطای ترازوی شبکه", description: err.message, variant: "destructive" });
    },
  });

  // Print label mutation
  const printMutation = useMutation({
    mutationFn: (paintBatchId: string) =>
      printWorkshopLabelDirect({ kind: "PAINT_BATCH", paintBatchId }),
    onSuccess: (res) => {
      setLabelPrintWarning(null);
      toast({
        title: "لیبل قوطی رنگ ارسال شد",
        description: `بارکد ${res.label.barcode} روی ${res.target || "لیبل‌پرینتر"} چاپ شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطای چاپ لیبل", description: err.message, variant: "destructive" });
    },
  });

  const batchMutation = useMutation({
    mutationFn: createPaintBatch,
    onSuccess: (data) => {
      const printRes = data as typeof data & {
        autoLabelPrinted?: boolean;
        labelPrintError?: string | null;
      };
      queryClient.invalidateQueries({ queryKey: ["paint-batches"] });
      queryClient.invalidateQueries({ queryKey: ["paint-warehouse-inventory"] });
      queryClient.invalidateQueries({ queryKey: ["wood-matrix-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });

      if (printRes.labelPrintError) {
        setLabelPrintWarning({
          paintBatchId: data.id,
          batchNumber: data.batchNumber,
          error: printRes.labelPrintError,
        });
        toast({
          title: `بچ رنگ #${data.batchNumber} ثبت شد (خطا در چاپ خودکار لیبل)`,
          description: `تایمر خشک‌کن (${toFa(data.curingMinutes)} دقیقه) فعال شد اما چاپ خودکار لیبل انجام نشد: ${printRes.labelPrintError}`,
        });
      } else if (printRes.autoLabelPrinted) {
        setLabelPrintWarning(null);
        toast({
          title: "صدور موفق بچ رنگ و چاپ خودکار لیبل قوطی",
          description: `بچ #${data.batchNumber} صادر، تایمر خشک‌کن (${toFa(data.curingMinutes)} دقیقه) فعال و لیبل قوطی رنگ به‌صورت خودکار چاپ شد.`,
        });
      } else {
        setLabelPrintWarning(null);
        toast({
          title: "صدور موفق بچ رنگ",
          description: `بچ #${data.batchNumber} صادر و تایمر خشک‌کن (${toFa(data.curingMinutes)} دقیقه) فعال شد.`,
        });
      }
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت", description: err.message, variant: "destructive" });
    },
  });

  const parseSelection = (val: string): { productId?: string; locationId?: string } => {
    if (!val || val === "NONE") return {};
    const [productId, locationId] = val.split("::");
    return { productId, locationId };
  };

  const stockOptions = React.useMemo(() => {
    const opts: Array<{ value: string; label: string; availableGrams: number }> = [];
    for (const item of paintInventory) {
      const unitNorm = (item.unit || "").trim().toLowerCase();
      const isKg = unitNorm === "kg" || unitNorm.includes("کیلو");
      for (const loc of item.locations) {
        const availableGrams = Math.round(isKg ? loc.quantity * 1000 : loc.quantity);
        opts.push({
          value: `${item.id}::${loc.locationId}`,
          label: `${item.name} — ${loc.warehouseName}/${loc.locationCode} (${toFa(loc.quantity)} ${item.unit})`,
          availableGrams,
        });
      }
    }
    return opts;
  }, [paintInventory]);

  const stockRemainingPreview = React.useMemo(() => {
    const findAvail = (sel: string) =>
      stockOptions.find((o) => o.value === sel)?.availableGrams ?? null;
    const baseAvail = findAvail(baseSelection);
    const hardAvail = findAvail(hardenerSelection);
    const thinAvail = findAvail(thinnerSelection);
    const usedBase = parseOptionalGrams(actualBaseGrams) ?? recipe.base;
    const usedHard = parseOptionalGrams(actualHardenerGrams) ?? recipe.hardener;
    const usedThin = parseOptionalGrams(actualThinnerGrams) ?? recipe.thinner;
    const totalUsedGrams = parseOptionalGrams(actualScaleWeight) ?? usedBase + usedHard + usedThin;
    const linkedAvailList = [baseAvail, hardAvail, thinAvail].filter(
      (v): v is number => v !== null,
    );
    const totalLinkedAvailableGrams =
      linkedAvailList.length > 0 ? linkedAvailList.reduce((a, b) => a + b, 0) : null;
    const linkedUsedGrams =
      (baseAvail !== null ? usedBase : 0) +
      (hardAvail !== null ? usedHard : 0) +
      (thinAvail !== null ? usedThin : 0);
    const totalLinkedRemainingGrams =
      totalLinkedAvailableGrams !== null
        ? Math.max(0, totalLinkedAvailableGrams - linkedUsedGrams)
        : null;

    return {
      totalUsedGrams,
      baseRemaining: baseAvail !== null ? Math.max(0, baseAvail - usedBase) : null,
      hardRemaining: hardAvail !== null ? Math.max(0, hardAvail - usedHard) : null,
      thinRemaining: thinAvail !== null ? Math.max(0, thinAvail - usedThin) : null,
      totalLinkedAvailableGrams,
      totalLinkedRemainingGrams,
    };
  }, [
    stockOptions,
    baseSelection,
    hardenerSelection,
    thinnerSelection,
    actualBaseGrams,
    actualHardenerGrams,
    actualThinnerGrams,
    actualScaleWeight,
    recipe.base,
    recipe.hardener,
    recipe.thinner,
  ]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* پنل ورودی متغیرها */}
        <Card className="lg:col-span-7 p-4 border-border space-y-3.5">
          <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <Calculator className="size-4 text-pink-600" />
              <h3 className="text-xs font-bold text-foreground">ماشین‌حساب فرمولاسیون، ترازوی شبکه و انبار رنگ</h3>
            </div>
            <Badge variant="outline" className="text-[10px] text-pink-700 bg-pink-500/10 border-pink-500/20">
              دقت گرمی
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">انتخاب سفارش تولید مقصد</label>
              <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
                <SelectTrigger className="w-full mt-1 h-8 text-xs">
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

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نوع رنگ و رزین پوششی</label>
              <Select value={coatingType} onValueChange={(val: any) => setCoatingType(val)}>
                <SelectTrigger className="w-full mt-1 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="POLYURETHANE">سوپر پلی‌اورتان خودرویی / صنعتی (۲ به ۱)</SelectItem>
                  <SelectItem value="POLYESTER">پلی‌استر شفاف پولیشی (شتاب‌دهنده + اسید)</SelectItem>
                  <SelectItem value="SEALER_CLEAR">سیلر فوری سنباده‌خور زیرسازی</SelectItem>
                  <SelectItem value="STAIN">شاپان و جوهر رنگ آستری چوب</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">کد رنگ / فام نهایی</label>
              <Input
                value={colorCode}
                onChange={(e) => setColorCode(e.target.value)}
                placeholder="RAL 7035 یا گردویی تیره"
                className="mt-1 h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">مساحت قطعات (m²)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={surfaceAreaSqM}
                  onChange={(e) => setSurfaceAreaSqM(Number(e.target.value))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تعداد لایه (دست)</label>
                <Input
                  type="number"
                  value={coatsCount}
                  onChange={(e) => setCoatsCount(Number(e.target.value))}
                  className="mt-1 h-8 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">استادکار / اپراتور پاشش</label>
              <Input
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                <Wifi className="size-3 text-emerald-600" />
                آدرس ترازوی دیجیتال شبکه (IP:Port / URL)
              </label>
              <div className="flex gap-1.5 mt-1">
                <Input
                  value={scaleEndpoint}
                  onChange={(e) => setScaleEndpoint(e.target.value)}
                  placeholder="192.168.1.220:4001"
                  className="h-8 text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={scaleMutation.isPending}
                  onClick={() => scaleMutation.mutate("TOTAL")}
                  className="h-8 px-2.5 text-[11px] shrink-0 gap-1"
                >
                  <Scale className="size-3" />
                  خواندن
                </Button>
              </div>
            </div>
          </div>

          {/* توزین تک‌تک اجزا + انتخاب کالای انبار رنگ */}
          <div className="border-t border-border/60 pt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                <Package className="size-3.5 text-primary" />
                توزین اجزا روی ترازو و اتصال اختیاری به انبار رنگ (کسر گرمی)
              </span>
              {recipe.hasOverPour && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setActualHardenerGrams(String(recipe.adjustedHardener));
                    setActualThinnerGrams(String(recipe.adjustedThinner));
                    computeTotalActual(
                      actualBaseGrams,
                      String(recipe.adjustedHardener),
                      String(recipe.adjustedThinner),
                    );
                  }}
                  className="h-7 px-2 text-[10px] gap-1 text-amber-700 bg-amber-500/15 hover:bg-amber-500/25"
                >
                  <Wand2 className="size-3" />
                  تنظیم هاردنر ({toFa(recipe.adjustedHardener)}g) و تینر ({toFa(recipe.adjustedThinner)}g) طبق رنگ پایه
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg border bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">۱. رنگ پایه (g)</span>
                  <button
                    type="button"
                    onClick={() => scaleMutation.mutate("BASE")}
                    className="text-[10px] text-primary hover:underline"
                  >
                    از ترازو
                  </button>
                </div>
                <Input
                  type="number"
                  value={actualBaseGrams}
                  onChange={(e) => {
                    setActualBaseGrams(e.target.value);
                    setScaleSource("MANUAL");
                    computeTotalActual(e.target.value, actualHardenerGrams, actualThinnerGrams);
                  }}
                  className="h-7 text-xs font-mono font-bold"
                />
                <Select value={baseSelection} onValueChange={setBaseSelection}>
                  <SelectTrigger className="h-7 text-[10px]">
                    <SelectValue placeholder="کسر از انبار (اختیاری)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون اتصال به انبار</SelectItem>
                    {stockOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="p-2 rounded-lg border bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">۲. هاردنر (g)</span>
                  <button
                    type="button"
                    onClick={() => scaleMutation.mutate("HARDENER")}
                    className="text-[10px] text-primary hover:underline"
                  >
                    از ترازو
                  </button>
                </div>
                <Input
                  type="number"
                  value={actualHardenerGrams}
                  onChange={(e) => {
                    setActualHardenerGrams(e.target.value);
                    setScaleSource("MANUAL");
                    computeTotalActual(actualBaseGrams, e.target.value, actualThinnerGrams);
                  }}
                  className="h-7 text-xs font-mono font-bold"
                />
                <Select value={hardenerSelection} onValueChange={setHardenerSelection}>
                  <SelectTrigger className="h-7 text-[10px]">
                    <SelectValue placeholder="کسر از انبار (اختیاری)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون اتصال به انبار</SelectItem>
                    {stockOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="p-2 rounded-lg border bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">۳. تینر / حلال (g)</span>
                  <button
                    type="button"
                    onClick={() => scaleMutation.mutate("THINNER")}
                    className="text-[10px] text-primary hover:underline"
                  >
                    از ترازو
                  </button>
                </div>
                <Input
                  type="number"
                  value={actualThinnerGrams}
                  onChange={(e) => {
                    setActualThinnerGrams(e.target.value);
                    setScaleSource("MANUAL");
                    computeTotalActual(actualBaseGrams, actualHardenerGrams, e.target.value);
                  }}
                  className="h-7 text-xs font-mono font-bold"
                />
                <Select value={thinnerSelection} onValueChange={setThinnerSelection}>
                  <SelectTrigger className="h-7 text-[10px]">
                    <SelectValue placeholder="کسر از انبار (اختیاری)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون اتصال به انبار</SelectItem>
                    {stockOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs">
            <label htmlFor="paint-auto-print-label" className="flex items-center gap-1.5 font-semibold cursor-pointer">
              <Printer className="size-3.5 text-pink-600" />
              <span>چاپ خودکار لیبل قوطی رنگ پس از ثبت</span>
            </label>
            <Switch
              id="paint-auto-print-label"
              checked={autoPrintLabel}
              onCheckedChange={setAutoPrintLabel}
            />
          </div>

          {labelPrintWarning && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <span>
                  بچ #{labelPrintWarning.batchNumber} ثبت شد، اما چاپ خودکار لیبل انجام نشد:{" "}
                  <strong>{labelPrintWarning.error}</strong>
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={printMutation.isPending}
                onClick={() => printMutation.mutate(labelPrintWarning.paintBatchId)}
                className="h-7 px-2.5 text-xs gap-1.5 border-amber-600/40 bg-background"
              >
                <Printer className="size-3.5" />
                چاپ دستی لیبل قوطی رنگ
              </Button>
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[11px] font-semibold text-muted-foreground">وزن مصرفی روی ترازو (گرم):</span>
              <Input
                type="number"
                value={actualScaleWeight}
                onChange={(e) => {
                  const parsed = parseOptionalGrams(e.target.value);
                  setActualScaleWeight(parsed === null ? "" : parsed);
                }}
                className="w-28 h-8 text-xs font-mono font-bold"
              />
            </div>

            <Button
              size="sm"
              disabled={!selectedOrderId || batchMutation.isPending}
              onClick={() => {
                const baseStock = parseSelection(baseSelection);
                const hardStock = parseSelection(hardenerSelection);
                const thinStock = parseSelection(thinnerSelection);

                batchMutation.mutate({
                  requestId: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `web-${Date.now()}`,
                  productionOrderId: selectedOrderId,
                  coatingType,
                  colorCode,
                  surfaceAreaSqM,
                  coatsCount,
                  baseWeightGrams: recipe.base,
                  hardenerWeightGrams: recipe.hardener,
                  thinnerWeightGrams: recipe.thinner,
                  actualBaseGrams: parseOptionalGrams(actualBaseGrams) ?? recipe.base,
                  actualHardenerGrams: parseOptionalGrams(actualHardenerGrams) ?? recipe.hardener,
                  actualThinnerGrams: parseOptionalGrams(actualThinnerGrams) ?? recipe.thinner,
                  actualWeightGrams: parseOptionalGrams(actualScaleWeight) ?? recipe.total,
                  scaleSource,
                  potLifeMinutes: recipe.potLife,
                  curingMinutes: recipe.curing,
                  baseProductId: baseStock.productId,
                  baseLocationId: baseStock.locationId,
                  hardenerProductId: hardStock.productId,
                  hardenerLocationId: hardStock.locationId,
                  thinnerProductId: thinStock.productId,
                  thinnerLocationId: thinStock.locationId,
                  autoPrintLabel,
                  operatorName,
                });
              }}
              className="gap-1.5 text-xs h-8 bg-pink-600 hover:bg-pink-700 text-white"
            >
              <Scale className="size-3.5" />
              تایید وزن‌کشی و صدور بچ رنگ
            </Button>
          </div>
        </Card>

        {/* پنل نمایش فرمول و اوزان اجزا */}
        <Card className="lg:col-span-5 p-4 border-border bg-gradient-to-br from-card to-muted/40 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-xs font-bold text-foreground">دستور ترکیب دقیق آزمایشگاهی</span>
              <span className="text-[11px] text-muted-foreground font-mono">
                خشک‌کن {toFa(recipe.curing)}د • عمر پات {toFa(recipe.potLife)}د
              </span>
            </div>

            <div className="text-[11px] text-pink-700 dark:text-pink-400 bg-pink-500/10 p-2 rounded-lg mt-2.5 border border-pink-500/20 leading-relaxed">
              {recipe.desc}
            </div>

            <div className="space-y-2 mt-3.5">
              <div className="flex items-center justify-between p-2 rounded bg-background border border-border/60 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-blue-500"></span>
                  <span>رنگ پایه (Base):</span>
                </div>
                <strong className="font-mono text-sm">{toFa(recipe.base.toLocaleString())} گرم</strong>
              </div>

              <div className="flex items-center justify-between p-2 rounded bg-background border border-border/60 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-amber-500"></span>
                  <span>خشک‌کن / هاردنر (Hardener):</span>
                </div>
                <strong className="font-mono text-sm">
                  {toFa((recipe.hasOverPour ? recipe.adjustedHardener : recipe.hardener).toLocaleString())} گرم
                </strong>
              </div>

              <div className="flex items-center justify-between p-2 rounded bg-background border border-border/60 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500"></span>
                  <span>تینر فوری / حلال (Thinner):</span>
                </div>
                <strong className="font-mono text-sm">
                  {toFa((recipe.hasOverPour ? recipe.adjustedThinner : recipe.thinner).toLocaleString())} گرم
                </strong>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-border space-y-2.5">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl border border-pink-500/30 bg-pink-500/10 p-2.5">
                <div className="text-[11px] font-semibold text-pink-800 dark:text-pink-300">وزن مصرفی</div>
                <div className="text-lg font-black font-mono text-pink-600 mt-0.5">
                  {toFa(stockRemainingPreview.totalUsedGrams.toLocaleString())}{" "}
                  <span className="text-xs font-normal">گرم</span>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">وزن باقی‌مانده</div>
                <div className="text-lg font-black font-mono text-emerald-600 mt-0.5">
                  {stockRemainingPreview.totalLinkedRemainingGrams !== null ? (
                    <>
                      {toFa(stockRemainingPreview.totalLinkedRemainingGrams.toLocaleString())}{" "}
                      <span className="text-xs font-normal">گرم</span>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-muted-foreground">انبار متصل نشده</span>
                  )}
                </div>
              </div>
            </div>
            {(stockRemainingPreview.baseRemaining !== null ||
              stockRemainingPreview.hardRemaining !== null ||
              stockRemainingPreview.thinRemaining !== null) && (
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground font-mono">
                {stockRemainingPreview.baseRemaining !== null && (
                  <span>مانده پایه: {toFa(stockRemainingPreview.baseRemaining.toLocaleString())}g</span>
                )}
                {stockRemainingPreview.hardRemaining !== null && (
                  <span>مانده هاردنر: {toFa(stockRemainingPreview.hardRemaining.toLocaleString())}g</span>
                )}
                {stockRemainingPreview.thinRemaining !== null && (
                  <span>مانده تینر: {toFa(stockRemainingPreview.thinRemaining.toLocaleString())}g</span>
                )}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* جدول بچ‌های صادرشده */}
      <Card className="p-0 overflow-hidden border border-border shadow-xs">
        <div className="flex items-center justify-between border-b border-border bg-muted/40 p-3">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-primary" />
            <span className="text-xs font-bold text-foreground">بچ‌های آماده‌شده و وضعیت خشک‌کن سالن رنگ</span>
            <Badge variant="outline" className="text-[10px] font-mono">{toFa(batches.length)} بچ</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs h-7">
            <RefreshCw className="size-3" />
            تازه‌سازی
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border">
              <tr>
                <th className="py-2.5 px-3">شماره بچ</th>
                <th className="py-2.5 px-3">سفارش / پروژه</th>
                <th className="py-2.5 px-3">نوع رنگ و فام</th>
                <th className="py-2.5 px-3 text-center">مساحت سطح</th>
                <th className="py-2.5 px-3 text-center">پایه + هاردنر + تینر</th>
                <th className="py-2.5 px-3 text-center">وزن مصرفی (ترازو)</th>
                <th className="py-2.5 px-3 text-center">خشک‌کن</th>
                <th className="py-2.5 px-3 text-center">استادکار</th>
                <th className="py-2.5 px-3 text-center">وضعیت</th>
                <th className="py-2.5 px-3 text-center">لیبل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-medium">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-muted-foreground">
                    هنوز هیچ بچ رنگی صادر نشده است. با ماشین‌حساب بالا وزن رنگ را محاسبه و تایید کنید.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/40 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-pink-700 bg-pink-500/5">
                      {b.batchNumber}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-foreground">{b.productionOrder?.code}</div>
                      <div className="text-[11px] text-muted-foreground">{b.productionOrder?.customerName}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-foreground">{b.colorCode}</div>
                      <div className="text-[10px] text-muted-foreground">{b.coatingType}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">{toFa(b.surfaceAreaSqM)} m²</td>
                    <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                      {toFa(Math.round(b.actualBaseGrams ?? b.baseWeightGrams))}g +{" "}
                      {toFa(Math.round(b.actualHardenerGrams ?? b.hardenerWeightGrams))}g +{" "}
                      {toFa(Math.round(b.actualThinnerGrams ?? b.thinnerWeightGrams))}g
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-primary">
                      {toFa((b.actualWeightGrams || 0).toLocaleString())} g
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {toFa(b.curingMinutes)} دقیقه
                    </td>
                    <td className="py-2.5 px-3 text-center text-muted-foreground">
                      {b.operatorName || "سالن رنگ"}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <Badge variant="outline" className="text-[10px] text-emerald-700 bg-emerald-500/10 border-emerald-500/20">
                        {b.status === "MIXED" ? "پاشش / خشک‌کن" : b.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={printMutation.isPending}
                        onClick={() => printMutation.mutate(b.id)}
                        title="چاپ لیبل قوطی بچ رنگ"
                        className="size-7 text-pink-600 hover:bg-pink-500/10"
                      >
                        <Printer className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
