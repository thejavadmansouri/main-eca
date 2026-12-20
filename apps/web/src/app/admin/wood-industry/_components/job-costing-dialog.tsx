"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  Calculator,
  CheckCircle,
  TrendingUp,
  Percent,
  Layers,
  Sparkles,
  Scissors,
  Wrench,
  Flame,
  BadgePercent,
  ArrowRight,
} from "lucide-react";

import { getOrderCosting } from "@/lib/api";
import { money, toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface JobCostingDialogProps {
  orderId: string | null;
  onClose: () => void;
}

export function JobCostingDialog({ orderId, onClose }: JobCostingDialogProps) {
  const { data: costing, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["order-costing", orderId],
    queryFn: () => (orderId ? getOrderCosting(orderId) : null),
    enabled: !!orderId,
  });

  if (!orderId) return null;

  const errorStatus = (error as any)?.status;

  return (
    <Dialog open={!!orderId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-6 dir-rtl border border-border shadow-2xl">
        <DialogHeader className="border-b border-border pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={onClose}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2">
                <Calculator className="size-5 text-emerald-600" />
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    برآورد هزینه تولید سفارش
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    محاسبه بر پایه لیست برش، مصرف واقعی و نرخ‌های مصوب ثبت‌شده در دیتابیس است.
                  </DialogDescription>
                </div>
              </div>
            </div>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-muted-foreground">در حال دریافت برآورد هزینه…</div>
        ) : isError ? (
          <div role="alert" className="py-10 text-center text-xs space-y-2">
            <p className="font-bold text-rose-600">
              {errorStatus === 403
                ? "شما مجوز مشاهده آنالیز بهای تمام‌شده را ندارید."
                : "خطا در دریافت برآورد هزینه سفارش از سرور."}
            </p>
            {errorStatus !== 403 && (
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                تلاش مجدد
              </Button>
            )}
          </div>
        ) : !costing ? (
          <div role="alert" className="py-12 text-center text-xs">هنوز اطلاعات هزینه‌ای برای این سفارش ثبت نشده است.</div>
        ) : (
          <div className="space-y-4 py-1 text-xs">
            {costing.costStatus && costing.costStatus !== "COMPLETE" && (
              <div role="alert" className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 space-y-1">
                <div className="font-bold">
                  {costing.costStatus === "NO_RATES"
                    ? "نرخ‌های هزینه در تنظیمات کارگاه ثبت نشده است — محاسبه انجام نشد."
                    : "محاسبه هزینه ناقص است؛ برخی نرخ‌های زیر ثبت نشده‌اند:"}
                </div>
                {costing.missingCostItems && costing.missingCostItems.length > 0 && (
                  <div className="text-[11px]">{costing.missingCostItems.join("، ")}</div>
                )}
              </div>
            )}
            {/* سربرگ مشخصات پروژه */}
            <div className="p-3 bg-muted/40 rounded-xl border border-border flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                  {costing.orderCode}
                </span>
                <span className="font-bold text-foreground mr-2">
                  {costing.customerName || costing.projectTitle || "سفارش کارگاهی"}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                {toFa(costing.partsCount)} قطعه · {toFa(costing.totalAreaSqM)} m² متریال · {toFa(costing.totalEdgeMeters)} m نوار
              </div>
            </div>

            {/* کارت‌های خلاصه سود و درآمد */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-card border border-border">
                <div className="text-[10px] text-muted-foreground">مبلغ قرارداد</div>
                <div className="text-base font-black text-foreground mt-0.5 font-mono">
                  {costing.revenue === null ? "قرارداد ثبت نشده" : money(costing.revenue)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-card border border-border">
                <div className="text-[10px] text-muted-foreground">هزینه برآوردی تولید</div>
                <div className="text-base font-black text-red-600 dark:text-red-400 mt-0.5 font-mono">
                  {money(costing.breakdown.totalCost)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-card border border-border">
                <div className="text-[10px] text-muted-foreground">سود ناخالص برآوردی</div>
                <div className="text-base font-black mt-0.5 font-mono flex items-center justify-between">
                  <span>
                    {costing.grossProfit !== null
                      ? money(costing.grossProfit)
                      : costing.revenue === null
                        ? "قرارداد ثبت نشده"
                        : "ناقص (نرخ‌ها کامل نیست)"}
                  </span>
                  {costing.profitMarginPercent !== null && (
                    <Badge variant="outline">{toFa(costing.profitMarginPercent)}٪</Badge>
                  )}
                </div>
              </div>
            </div>

            {/* تفکیک ریز هزینه‌ها */}
            <div className="border border-border rounded-xl overflow-hidden">
              <div className="bg-muted/60 p-2.5 font-bold text-muted-foreground text-[11px] border-b border-border">
                آنالیز عوامل تشکیل‌دهنده بهای تمام‌شده و سود:
              </div>

              <div className="divide-y divide-border/60 text-xs">
                {/* متریال */}
                <div className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                  <div className="space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5 text-foreground">
                      <Layers className="size-3.5 text-blue-600" />
                      شیت‌های خام MDF و ورق‌ها
                    </div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      بر مبنای {toFa(costing.totalAreaSqM)} مترمربع قطعات برش‌خورده
                    </div>
                  </div>
                  <strong className="font-mono">{money(costing.breakdown.rawSheetsCost)}</strong>
                </div>

                {/* نوار و چسب */}
                <div className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                  <div className="space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5 text-foreground">
                      <Scissors className="size-3.5 text-amber-600" />
                      نوار لبه PVC و چسب گرانول
                    </div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      {toFa(costing.totalEdgeMeters)} متر نوار + {toFa(costing.glueWeightGrams)} گرم چسب گرانول
                    </div>
                  </div>
                  <strong className="font-mono">{money(costing.breakdown.pvcCost + costing.breakdown.glueCost)}</strong>
                </div>

                {/* رنگ */}
                {costing.breakdown.paintCost > 0 && (
                  <div className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                    <div className="space-y-0.5">
                      <div className="font-bold flex items-center gap-1.5 text-foreground">
                        <Flame className="size-3.5 text-pink-600" />
                        رنگ، هاردنر و تینر سالن پاشش
                      </div>
                      <div className="text-[10px] text-muted-foreground">مصرف واقعی ثبت‌شده در بچ‌های رنگ</div>
                    </div>
                    <strong className="font-mono">{money(costing.breakdown.paintCost)}</strong>
                  </div>
                )}

                {/* صرفه‌جویی پرتی */}
                {costing.breakdown.offcutSavings > 0 && (
                  <div className="p-2.5 flex items-center justify-between bg-emerald-500/5 text-emerald-800 dark:text-emerald-300">
                    <div className="space-y-0.5">
                      <div className="font-bold flex items-center gap-1.5">
                        <Sparkles className="size-3.5 text-emerald-600" />
                        صرفه‌جویی با مصرف پرتی مفید (Offcut Credit)
                      </div>
                      <div className="text-[10px] text-muted-foreground">ارزش قطعات بازیافت‌شده از انبار پرتی</div>
                    </div>
                    <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                      − {money(costing.breakdown.offcutSavings)}
                    </strong>
                  </div>
                )}

                {/* دستمزد مستقیم */}
                <div className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                  <div className="space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5 text-foreground">
                      <Wrench className="size-3.5 text-indigo-600" />
                      دستمزد مستقیم اپراتورها
                    </div>
                    <div className="text-[10px] text-muted-foreground">کاتینگ، لبه‌چسبان، CNC و پرداخت نهایی</div>
                  </div>
                  <strong className="font-mono">{money(costing.breakdown.directLaborCost)}</strong>
                </div>

                {/* هزینه خرابی‌های تأییدشده */}
                {(costing.breakdown.confirmedDefectCost ?? 0) > 0 && (
                  <div className="p-2.5 flex items-center justify-between bg-rose-500/5 hover:bg-rose-500/10">
                    <div className="space-y-0.5">
                      <div className="font-bold text-rose-700 dark:text-rose-400">
                        هزینه خرابی و دوباره‌کاری تأییدشده
                      </div>
                      <div className="text-[10px] text-muted-foreground">مبتنی بر پرونده‌های خرابی تأییدشده سفارش</div>
                    </div>
                    <strong className="font-mono text-rose-600">{money(costing.breakdown.confirmedDefectCost ?? 0)}</strong>
                  </div>
                )}

                {/* استهلاک و سربار */}
                <div className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                  <div className="space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5 text-foreground">
                      <TrendingUp className="size-3.5 text-teal-600" />
                      استهلاک ابزار، تیغه‌ها و برق سه‌فاز
                    </div>
                    <div className="text-[10px] text-muted-foreground">سهم جذب‌شده استهلاک تیغ‌اره و ماشین‌آلات</div>
                  </div>
                  <strong className="font-mono">{money(costing.breakdown.machineDepreciationCost)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} className="gap-2 text-xs font-bold">
            <ArrowRight className="size-4" />
            بازگشت
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
