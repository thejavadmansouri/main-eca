"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Compass,
  Factory,
  Layers,
  MoveDown,
  MoveUp,
  PackageCheck,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  UserCheck,
  Wrench,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { getWoodWorkstations, updateOrderCustomRoute, getCuttingList } from "@/lib/api";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WorkstationRow, ProductionOrderRow } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: ProductionOrderRow | null;
}


export function OrderRouteCustomizerDialog({ open, onOpenChange, order }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: workstations = [], isLoading } = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: getWoodWorkstations,
    enabled: open,
  });

  const { data: cuttingItems = [] } = useQuery({
    queryKey: ["order-cutting-list", order?.id],
    queryFn: () => (order?.id ? getCuttingList(order.id) : []),
    enabled: open && !!order?.id,
  });

  const [routeCodes, setRouteCodes] = React.useState<string[]>([]);
  const [stepDurations, setStepDurations] = React.useState<Record<string, number>>({});
  const [stepNotes, setStepNotes] = React.useState<Record<string, string>>({});
  const [estimatedMinutes, setEstimatedMinutes] = React.useState<number>(180);
  const [routeNotes, setRouteNotes] = React.useState<string>("");
  const initializedOrderRef = React.useRef<string | null>(null);

  // حالت حذف ایستگاه با قطعات فعال (قاعده ۳: اقدام آگاهانه مدیر)
  const [stationPendingRemoval, setStationPendingRemoval] = React.useState<{
    index: number;
    code: string;
    stationName: string;
    pieceCount: number;
  } | null>(null);
  const [migrationDestination, setMigrationDestination] = React.useState<string>("");
  const [migrationReason, setMigrationReason] = React.useState<string>("انتقال قطعات به علت حذف ایستگاه از خط سیر توسط مدیریت");

  const [pendingTransferDestination, setPendingTransferDestination] = React.useState<string>("");
  const [pendingTransferReason, setPendingTransferReason] = React.useState<string>("");

  React.useEffect(() => {
    if (!open || !order) {
      initializedOrderRef.current = null;
      return;
    }
    const existingRoute = Array.isArray(order.customRoute) ? order.customRoute.filter(Boolean) : [];
    if (existingRoute.length > 0) {
      if (initializedOrderRef.current !== order.id) {
        setRouteCodes(existingRoute);
        setEstimatedMinutes(order.estimatedMinutes || existingRoute.length * 35);
        setRouteNotes((order as any).notes || "");
        setStepDurations({});
        setStepNotes({});
        setStationPendingRemoval(null);
        setPendingTransferDestination("");
        setPendingTransferReason("");
        initializedOrderRef.current = order.id;
      }
      return;
    }

    // وقتی customRoute خالی است: بعد از دریافت ایستگاه‌های فعال کارگاه، توالی پیش‌فرض را پر کن
    if (!isLoading) {
      const activeSorted = [...workstations]
        .filter((w) => w.isActive !== false && !w.isDedicatedMachineStation)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((w) => w.code);
      const fallbackRoute = activeSorted.length > 0 ? activeSorted : ["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"];
      if (initializedOrderRef.current !== `${order.id}:default`) {
        setRouteCodes(fallbackRoute);
        setEstimatedMinutes(order.estimatedMinutes || fallbackRoute.length * 35);
        setRouteNotes((order as any).notes || "");
        setStepDurations({});
        setStepNotes({});
        setStationPendingRemoval(null);
        setPendingTransferDestination("");
        setPendingTransferReason("");
        initializedOrderRef.current = `${order.id}:default`;
      }
    }
  }, [order, open, isLoading, workstations]);

  // پیدا کردن مشخصات ایستگاه بر اساس کد
  const getStationInfo = (code: string): WorkstationRow | undefined => {
    return workstations.find((w) => w.code.toUpperCase() === code.toUpperCase());
  };

  // محاسبه تعداد قطعات فعال حاضر در یک ایستگاه
  const getPiecesAtStation = (stationCode: string): number => {
    let count = 0;
    const targetCode = stationCode.toUpperCase();
    for (const item of cuttingItems as any[]) {
      if (Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0) {
        for (const p of item.pieceStatuses as any[]) {
          const pSt = (p.currentStationCode || item.currentStationCode || "").toUpperCase();
          if (pSt === targetCode) count++;
        }
      } else if ((item.currentStationCode || "").toUpperCase() === targetCode) {
        count += Math.max(1, item.quantity || 1);
      }
    }
    return count;
  };

  const moveUp = (index: number) => {
    if (index === 0) return;
    setRouteCodes((prev) => {
      const next = [...prev];
      const temp = next[index - 1];
      next[index - 1] = next[index];
      next[index] = temp;
      return next;
    });
  };

  const moveDown = (index: number) => {
    if (index === routeCodes.length - 1) return;
    setRouteCodes((prev) => {
      const next = [...prev];
      const temp = next[index + 1];
      next[index + 1] = next[index];
      next[index] = temp;
      return next;
    });
  };

  const removeStation = (index: number) => {
    if (routeCodes.length <= 1) {
      toast({
        title: "حداقل یک ایستگاه الزامی است",
        description: "مسیر تولید سفارش نمی‌تواند کاملاً خالی باشد.",
        variant: "destructive",
      });
      return;
    }

    const code = routeCodes[index];
    const piecesCount = getPiecesAtStation(code);

    if (piecesCount > 0) {
      const info = getStationInfo(code);
      const remainingStations = routeCodes.filter((c) => c !== code);
      setMigrationDestination(remainingStations[0] || "");
      setStationPendingRemoval({
        index,
        code,
        stationName: info?.name || code,
        pieceCount: piecesCount,
      });
      return;
    }

    setRouteCodes((prev) => prev.filter((_, i) => i !== index));
  };

  const confirmMigrationAndRemove = () => {
    if (!stationPendingRemoval) return;
    if (!migrationDestination) {
      toast({
        title: "انتخاب ایستگاه مقصد الزامی است",
        description: "لطفاً ایستگاه مقصد را برای انتقال قطعات فعال مشخص کنید.",
        variant: "destructive",
      });
      return;
    }
    setPendingTransferDestination(migrationDestination);
    setPendingTransferReason(migrationReason);
    setRouteCodes((prev) => prev.filter((_, i) => i !== stationPendingRemoval.index));
    toast({
      title: "تأیید انتقال قطعات",
      description: `${toFa(stationPendingRemoval.pieceCount)} قطعه به ایستگاه ${migrationDestination} منتقل خواهند شد.`,
    });
    setStationPendingRemoval(null);
  };

  const addStation = (code: string) => {
    if (routeCodes.includes(code)) {
      toast({
        title: "این ایستگاه در مسیر وجود دارد",
        description: "هر ایستگاه تنها یک‌بار در توالی پیش‌فرض قرار می‌گیرد.",
      });
      return;
    }
    setRouteCodes((prev) => [...prev, code]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!order) return;
      const stepDetailLines = routeCodes
        .map((code) => {
          const mins = stepDurations[code];
          const note = stepNotes[code]?.trim();
          if (!mins && !note) return null;
          return `${code}: ${mins ? `${mins}m` : ""}${mins && note ? " - " : ""}${note || ""}`;
        })
        .filter(Boolean);
      const combinedNotes = [routeNotes.trim(), stepDetailLines.length ? `[مراحل] ${stepDetailLines.join(" | ")}` : ""]
        .filter(Boolean)
        .join("\n");
      return updateOrderCustomRoute(order.id, {
        customRoute: routeCodes,
        estimatedMinutes: Number(estimatedMinutes) || routeCodes.length * 35,
        notes: combinedNotes || undefined,
        expectedUpdatedAt: order.updatedAt,
        expectedRoute: order.customRoute,
        transferDestinationStationCode: pendingTransferDestination || undefined,
        transferReason: pendingTransferReason || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-order-detail", order?.id] });
      queryClient.invalidateQueries({ queryKey: ["order-cutting-list", order?.id] });
      toast({
        title: "مسیر تولید با موفقیت ذخیره شد",
        description: `توالی جدید ${toFa(routeCodes.length)} ایستگاه برای سفارش ${order?.code} اعمال شد.`,
      });
      onOpenChange(false);
    },
    onError: (err: any) => {
      if (err?.data?.error === "ROUTE_STALE_CONFLICT" || err?.status === 409) {
        toast({
          title: "تعارض هم‌زمانی در خط سیر سفارش",
          description: "مسیر سفارش یا قطعات در حین باز بودن فرم تغییر کرده است. اطلاعات به‌روزرسانی شد.",
          variant: "destructive",
        });
        queryClient.invalidateQueries({ queryKey: ["production-orders"] });
        queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-order-detail", order?.id] });
        if (err?.data?.latestRoute) {
          setRouteCodes(err.data.latestRoute);
        }
        return;
      }
      if (err?.data?.error === "ACTIVE_PIECES_AT_REMOVED_STATION") {
        toast({
          title: "حضور قطعات فعال در ایستگاه حذف‌شده",
          description: err?.data?.message || err?.message,
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "خطا در بروزرسانی مسیر تولید",
        description: err?.data?.message || err?.message || "امکان ثبت توالی جدید وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const availableToAdd = workstations.filter((w) => !routeCodes.includes(w.code));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-5xl h-[92vh] max-h-[92vh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card/95 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به سفارشات
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-indigo-600/10 text-indigo-600 flex items-center justify-center">
                  <Compass className="size-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    سفارشی‌سازی مسیر تولید و توالی ایستگاه‌ها (Custom Routing)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    سفارش: <span className="font-mono font-bold text-foreground">{order?.code}</span> | کارفرما:{" "}
                    <span className="font-semibold text-foreground">{order?.customerName || "سفارش چوب"}</span>
                  </DialogDescription>
                </div>
              </div>
            </div>
            <Badge variant="outline" className="text-xs font-mono">
              {toFa(routeCodes.length)} مرحله کاری
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* راهنمای فرآیند */}
          <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
            <ShieldCheck className="size-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">انعطاف‌پذیری ۱۰۰٪ در روتینگ کارگاه:</p>
              <p className="text-[11px] opacity-90 leading-relaxed mt-0.5">
                می‌توانید ترتیب مراحل را جا‌به‌جا کنید (قطعه ابتدا به CNC برود سپس به رنگ)، مراحلی که مورد نیاز نیست
                (مانند نوار لبه یا پرداخت) را حذف کرده و ایستگاه‌های سفارشی جدید را وارد مسیر کارگاه کنید. سیستم زمان و تاخیرها را
                بر اساس این توالی پایش می‌کند.
              </p>
            </div>
          </div>

          {(routeCodes.includes("VENEER_PRESS") || routeCodes.includes("VACUUM")) &&
            routeCodes.includes("PAINT") && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 flex items-start justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="size-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">قانون کارگاه: قطعهٔ روکش‌دار به رنگ نمی‌رود</p>
                    <p className="text-[11px] opacity-90 leading-relaxed mt-0.5">
                      قطعاتی که از ایستگاه پرس روکش یا وکیوم عبور می‌کنند، به‌طور خودکار به ایستگاه رنگ ارسال نمی‌شوند. اگر این سفارش فقط روکش‌کاری دارد، ایستگاه رنگ را حذف کنید.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 h-7 text-[11px] border-amber-500/40"
                  onClick={() => {
                    const paintIdx = routeCodes.indexOf("PAINT");
                    if (paintIdx >= 0) removeStation(paintIdx);
                  }}
                >
                  حذف ایستگاه رنگ
                </Button>
              </div>
            )}

          {/* لیست توالی کنونی */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-foreground px-1">
              <span>توالی گام‌به‌گام خط تولید:</span>
              <span className="text-muted-foreground text-[11px]">با دکمه‌های بالا/پایین اولویت اجرا را تنظیم کنید</span>
            </div>

            <div className="space-y-2">
              {isLoading && routeCodes.length === 0 ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-xs text-muted-foreground">
                  <RefreshCw className="size-4 animate-spin" />
                  <span>در حال دریافت لیست ایستگاه‌های کارگاه و ساخت مسیر پیش‌فرض...</span>
                </div>
              ) : null}
              {routeCodes.map((code, index) => {
                const info = getStationInfo(code);
                const isCurrentStage = order?.currentStage === code;

                return (
                  <Card
                    key={`${code}-${index}`}
                    className={cn(
                      "p-3 border border-border bg-card shadow-xs flex flex-col gap-2 transition-all",
                      isCurrentStage && "ring-2 ring-primary border-primary bg-primary/5"
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="size-6 rounded-full bg-muted flex items-center justify-center text-xs font-mono font-bold text-muted-foreground">
                          {toFa(index + 1)}
                        </div>

                        <div
                          className="size-8 rounded-md flex items-center justify-center shrink-0 text-white font-bold text-xs"
                          style={{ backgroundColor: info?.color || "#3b82f6" }}
                        >
                          {code.slice(0, 3)}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-foreground">
                              {info?.name || `ایستگاه ${code}`}
                            </span>
                            <Badge variant="outline" className="text-[9px] font-mono px-1 h-3.5">
                              {code}
                            </Badge>
                            {isCurrentStage && (
                              <Badge className="text-[9px] bg-primary text-primary-foreground h-4">
                                مرحله فعال کنونی
                              </Badge>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-muted-foreground mt-0.5">
                            <span className="flex items-center gap-1">
                              <UserCheck className="size-3 text-emerald-600" />
                              اپراتور: <strong className="text-foreground">{info?.assignedUserName || "عمومی"}</strong>
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="size-3 text-muted-foreground" />
                              نرخ: {info?.hourlyRate ? `${toFa(info.hourlyRate.toLocaleString())} ریال/ساعت` : "پیش‌فرض"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={index === 0}
                          onClick={() => moveUp(index)}
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="انتقال به مرحله قبل"
                        >
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={index === routeCodes.length - 1}
                          onClick={() => moveDown(index)}
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="انتقال به مرحله بعد"
                        >
                          <ArrowDown className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeStation(index)}
                          className="size-7 text-muted-foreground hover:text-destructive"
                          title="حذف از مسیر این سفارش"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1.5 border-t border-border/50">
                      <Input
                        type="number"
                        min={0}
                        placeholder="زمان (دقیقه)"
                        aria-label={`زمان تخمینی ${info?.name || code}`}
                        value={stepDurations[code] ?? ""}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : 0;
                          const nextDurations = { ...stepDurations, [code]: val };
                          setStepDurations(nextDurations);
                          const sum = routeCodes.reduce((acc, c) => acc + (nextDurations[c] || 35), 0);
                          if (sum > 0) setEstimatedMinutes(sum);
                        }}
                        className="h-7 text-[11px] font-mono"
                      />
                      <Input
                        placeholder={`یادداشت فنی مرحله ${info?.name || code}...`}
                        aria-label={`یادداشت مرحله ${info?.name || code}`}
                        value={stepNotes[code] ?? ""}
                        onChange={(e) => setStepNotes((prev) => ({ ...prev, [code]: e.target.value }))}
                        className="h-7 text-[11px] sm:col-span-3"
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* افزودن ایستگاه دیگر به مسیر */}
          {availableToAdd.length > 0 && (
            <div className="pt-2 border-t border-border space-y-2">
              <Label className="text-xs font-semibold text-muted-foreground">
                افزودن سایر ایستگاه‌های کارگاهی به مسیر این سفارش:
              </Label>
              <div className="flex flex-wrap gap-2">
                {availableToAdd.map((st) => (
                  <Button
                    key={st.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => addStation(st.code)}
                    className="gap-1.5 h-7 text-xs border-dashed hover:border-primary"
                  >
                    <Plus className="size-3" />
                    <span>{st.name}</span>
                    <Badge variant="secondary" className="text-[9px] font-mono px-1 h-3.5">
                      {st.code}
                    </Badge>
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* تخمین زمان کل و توضیحات */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-border">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">تخمین کل زمان تولید در کارگاه (دقیقه)</Label>
              <div className="relative">
                <Input
                  type="number"
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="text-xs font-mono"
                />
                <span className="absolute left-3 top-2 text-[10px] text-muted-foreground">
                  معادل {toFa((estimatedMinutes / 60).toFixed(1))} ساعت
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground">
                میانگین هر مرحله: {toFa(Math.round(estimatedMinutes / Math.max(1, routeCodes.length)))} دقیقه
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">یادداشت فنی مدیریت یا بخش اداری</Label>
              <Input
                placeholder="مثال: اولویت با مونتاژ بدنه است؛ قطعات درب پس از CNC رنگ شود."
                value={routeNotes}
                onChange={(e) => setRouteNotes(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
        </div>

        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex items-center justify-between sm:justify-between shrink-0">
          <div className="text-xs text-muted-foreground">
            تعداد کل مراحل: <strong className="text-foreground font-mono">{toFa(routeCodes.length)}</strong> ایستگاه
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold h-8">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs gap-1.5"
            >
              {saveMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
              ذخیره مسیر سفارشی سفارش
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      {/* مودال هشدار و انتقال قطعات هنگام حذف ایستگاه فعال (قاعده ۳) */}
      <Dialog
        open={!!stationPendingRemoval}
        onOpenChange={(isOpen) => {
          if (!isOpen) setStationPendingRemoval(null);
        }}
      >
        <DialogContent className="max-w-md border-amber-500/40 shadow-2xl dir-rtl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="size-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-sm font-bold text-foreground">
                  ایستگاه دارای قطعات فعال در حال ساخت است
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  حذف این مرحله مستلزم انتقال آگاهانه قطعات توسط مدیریت است.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {stationPendingRemoval && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 space-y-1">
                <div className="flex items-center justify-between font-bold text-amber-900 dark:text-amber-200">
                  <span>ایستگاه انتخابی:</span>
                  <Badge variant="outline" className="font-mono">{stationPendingRemoval.code} - {stationPendingRemoval.stationName}</Badge>
                </div>
                <div className="flex items-center justify-between text-amber-800 dark:text-amber-300">
                  <span>تعداد قطعات فعال حاضر در این ایستگاه:</span>
                  <strong className="font-mono text-sm">{toFa(stationPendingRemoval.pieceCount)} قطعه</strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">ایستگاه مقصد برای انتقال قطعات *</Label>
                <select
                  value={migrationDestination}
                  onChange={(e) => setMigrationDestination(e.target.value)}
                  className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs font-semibold"
                >
                  {routeCodes
                    .filter((c) => c !== stationPendingRemoval.code)
                    .map((code) => {
                      const info = getStationInfo(code);
                      return (
                        <option key={code} value={code}>
                          {info?.name || code} ({code})
                        </option>
                      );
                    })}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  قطعات با حفظ کامل وضعیت کیفی و دوباره‌کاری به ایستگاه مقصد منتقل می‌شوند.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">دلیل انتقال توسط مدیر</Label>
                <Input
                  value={migrationReason}
                  onChange={(e) => setMigrationReason(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-between gap-2 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStationPendingRemoval(null)}
              className="text-xs"
            >
              انصراف (حفظ ایستگاه در مسیر)
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={confirmMigrationAndRemove}
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
            >
              <CheckCircle2 className="size-3.5" />
              تأیید انتقال قطعات و حذف ایستگاه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
