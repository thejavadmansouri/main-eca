"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  Calculator,
  Scale,
  Clock,
  Layers,
  CheckCircle,
  Plus,
  RefreshCw,
  Flame,
  Droplet,
  ShieldAlert,
} from "lucide-react";

import {
  calculatePaintRecipe,
  getPaintBatches,
  createPaintBatch,
  getComprehensiveProductionMatrix,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export function PaintMixingTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Calculator Form State
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>("");
  const [coatingType, setCoatingType] = React.useState<"POLYURETHANE" | "POLYESTER" | "SEALER_CLEAR" | "STAIN">("POLYURETHANE");
  const [colorCode, setColorCode] = React.useState("RAL 7035 طوسی مات صنعتی");
  const [surfaceAreaSqM, setSurfaceAreaSqM] = React.useState<number>(12.5);
  const [coatsCount, setCoatsCount] = React.useState<number>(2);
  const [actualScaleWeight, setActualScaleWeight] = React.useState<number | "">("");
  const [operatorName, setOperatorName] = React.useState("استادکار سالن رنگ (مرادی)");

  // Queries
  const { data: batches = [], isLoading, refetch } = useQuery({
    queryKey: ["paint-batches"],
    queryFn: () => getPaintBatches(),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["wood-matrix-orders"],
    queryFn: () => getComprehensiveProductionMatrix(),
  });

  // Dynamic Recipe Calculation
  const recipe = React.useMemo(() => {
    let base = 0;
    let hardener = 0;
    let thinner = 0;
    let curing = 180;
    let desc = "";

    switch (coatingType) {
      case "POLYURETHANE":
        base = Math.round(surfaceAreaSqM * 110 * coatsCount);
        hardener = Math.round(base * 0.5);
        thinner = Math.round(base * 0.25);
        curing = 240;
        desc = "۱۰۰ واحد رنگ پایه + ۵۰ واحد هاردنر (۲ به ۱) + ۲۵ واحد تینر پلی‌اورتان";
        break;
      case "POLYESTER":
        base = Math.round(surfaceAreaSqM * 180 * coatsCount);
        hardener = Math.round(base * 0.04);
        thinner = Math.round(base * 0.15);
        curing = 120;
        desc = "۱۰۰ واحد رزین پلی‌استر + ۲ واحد کبالت + ۲ واحد اسید هاردنر + ۱۵ واحد تینر";
        break;
      case "SEALER_CLEAR":
        base = Math.round(surfaceAreaSqM * 130 * coatsCount);
        hardener = 0;
        thinner = Math.round(base * 0.6);
        curing = 60;
        desc = "۱۰۰ واحد سیلر چوب + ۶۰ واحد تینر فوری ۱۵۰۰۰ (بدون هاردنر)";
        break;
      case "STAIN":
      default:
        base = Math.round(surfaceAreaSqM * 40 * coatsCount);
        hardener = 0;
        thinner = Math.round(base * 1.5);
        curing = 45;
        desc = "محلول تینری جوهر چوب و شاپان جهت آستری";
        break;
    }

    const total = base + hardener + thinner;
    return { base, hardener, thinner, total, curing, desc };
  }, [coatingType, surfaceAreaSqM, coatsCount]);

  // Set default actual weight when calculated
  React.useEffect(() => {
    setActualScaleWeight(recipe.total);
  }, [recipe.total]);

  // Mutation
  const batchMutation = useMutation({
    mutationFn: createPaintBatch,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["paint-batches"] });
      queryClient.invalidateQueries({ queryKey: ["wood-matrix-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });
      toast({
        title: "صدور موفق بچ رنگ",
        description: `بچ #${data.batchNumber} صادر و تایمر خشک‌کن (${data.curingMinutes} دقیقه) فعال شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4">
      {/* ماشین‌حساب فرمول ترکیب و وزن‌کشی */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* پنل ورودی متغیرها */}
        <Card className="lg:col-span-7 p-4 border-border space-y-3.5">
          <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <Calculator className="size-4 text-pink-600" />
              <h3 className="text-xs font-bold text-foreground">ماشین‌حساب فرمولاسیون و نسبت ترکیب رنگ (ATEX Standard)</h3>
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
              <Select
                value={coatingType}
                onValueChange={(val: any) => setCoatingType(val)}
              >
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
                <Scale className="size-3 text-primary" />
                وزن خوانده‌شده از ترازوی دیجیتال (گرم)
              </label>
              <Input
                type="number"
                value={actualScaleWeight}
                onChange={(e) => setActualScaleWeight(Number(e.target.value))}
                placeholder="وزن نهایی قوطی روی ترازو"
                className="mt-1 h-8 text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              size="sm"
              disabled={!selectedOrderId || batchMutation.isPending}
              onClick={() => {
                batchMutation.mutate({
                  productionOrderId: selectedOrderId,
                  coatingType,
                  colorCode,
                  surfaceAreaSqM,
                  coatsCount,
                  baseWeightGrams: recipe.base,
                  hardenerWeightGrams: recipe.hardener,
                  thinnerWeightGrams: recipe.thinner,
                  actualWeightGrams: Number(actualScaleWeight) || recipe.total,
                  curingMinutes: recipe.curing,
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
              <span className="text-[11px] text-muted-foreground font-mono">{recipe.curing} دقیقه خشک‌کن</span>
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
                <strong className="font-mono text-sm">{toFa(recipe.hardener.toLocaleString())} گرم</strong>
              </div>

              <div className="flex items-center justify-between p-2 rounded bg-background border border-border/60 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500"></span>
                  <span>تینر فوری / حلال (Thinner):</span>
                </div>
                <strong className="font-mono text-sm">{toFa(recipe.thinner.toLocaleString())} گرم</strong>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between">
            <span className="text-xs font-bold text-foreground">وزن کل مخلوط آماده پاشش:</span>
            <div className="text-xl font-black font-mono text-pink-600">
              {toFa(recipe.total.toLocaleString())} <span className="text-xs font-normal">گرم</span>
            </div>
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
                <th className="py-2.5 px-3 text-center">وزن رنگ + هاردنر</th>
                <th className="py-2.5 px-3 text-center">وزن ترازو</th>
                <th className="py-2.5 px-3 text-center">زمان خشک‌کن</th>
                <th className="py-2.5 px-3 text-center">استادکار</th>
                <th className="py-2.5 px-3 text-center">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-medium">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-muted-foreground">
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
                    <td className="py-2.5 px-3 text-center font-mono">
                      {toFa(b.baseWeightGrams)}g + {toFa(b.hardenerWeightGrams)}g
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
