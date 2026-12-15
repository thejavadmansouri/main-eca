"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Coins,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import {
  getAssetImageUrl,
  getWorkshopControlCenter,
  resolveControlCenterQc,
  updateLeaveStatus,
  updateSalaryAdvanceStatus,
} from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { useToast } from "@/hooks/use-toast";
import { stationLabelFa } from "@/lib/workshop-stations";

const STATION_LABELS: Record<string, string> = {
  SAW: "برش ورق",
  CUTTING: "برش ورق",
  VENEER_PRESS: "پرس روکش",
  EDGE: "نوار لبه",
  CNC: "سی‌ان‌سی",
  MITER: "فارسی‌بر",
  SANDING: "سنباده و زیرکار",
  GLUE: "چسب‌کاری",
  PAINT: "سالن رنگ",
  VACUUM: "روکش و پرس وکیوم",
  TRIM: "تریم و برش دور",
  GLASS: "شیشه و آینه",
  ASSM: "مونتاژ",
  QC_PACK: "کنترل و بسته‌بندی",
  LOAD: "بارگیری",
  INST: "اعزام و نصب",
};

function labelForStation(code?: string | null): string {
  if (!code) return "—";
  return STATION_LABELS[code] || stationLabelFa(code) || code;
}

const DEFECT_REASON_LABELS: Record<string, string> = {
  SAW_CHIP: "لب‌پریدگی یا پریدگی دندانه در برش",
  DIMENSION_ERROR: "مغایرت ابعاد با نقشه",
  PVC_DEFECT: "ایراد نوار لبه PVC",
  CNC_OFFSET: "خطای سوراخ‌کاری یا افست CNC",
  SCRATCH_WARP: "خط و خش روکش یا تابیدگی ورق",
  PAINT_DEFECT: "ایراد سطح رنگ",
  OTHER: "سایر عیوب کیفی",
};

const PERSIAN_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

function AuthenticatedPhotoPreview({ url, alt }: { url?: string | null; alt: string }) {
  const [resolvedSrc, setResolvedSrc] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!url) {
      setResolvedSrc(null);
      return;
    }
    if (url.startsWith("data:image/") || url.startsWith("http")) {
      setResolvedSrc(url);
      return;
    }
    const assetId = url.replace(/^.*\/uploads\/photo\//, "").split("?")[0];
    if (!assetId) return;
    let active = true;
    getAssetImageUrl(assetId, "full")
      .then((blobUrl) => {
        if (active) setResolvedSrc(blobUrl);
      })
      .catch(() => {
        if (active) setResolvedSrc(null);
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (!url || !resolvedSrc) return null;

  return (
    <a
      href={resolvedSrc}
      target="_blank"
      rel="noreferrer"
      className="block overflow-hidden rounded-xl border border-border/80 bg-black/5 max-h-52"
    >
      <img src={resolvedSrc} alt={alt} className="w-full h-44 object-cover hover:opacity-90 transition-opacity" />
    </a>
  );
}

export default function WorkshopControlCenterPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = React.useState("qc");
  const [notesMap, setNotesMap] = React.useState<Record<string, string>>({});

  const dataQ = useQuery({
    queryKey: ["workshop-control-center"],
    queryFn: getWorkshopControlCenter,
    refetchInterval: 8000,
  });

  const qcResolveMutation = useMutation({
    mutationFn: ({
      logId,
      decision,
      managerNotes,
    }: {
      logId: string;
      decision: "RETURN_TO_PREVIOUS" | "APPROVE_TO_NEXT" | "SCRAP_REMAKE";
      managerNotes?: string;
    }) => resolveControlCenterQc(logId, { decision, managerNotes }),
    onSuccess: () => {
      toast({ title: "تصمیم کنترل کیفی ثبت شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
      qc.invalidateQueries({ queryKey: ["wood-station-queue"] });
      qc.invalidateQueries({ queryKey: ["wood-station-history"] });
      qc.invalidateQueries({ queryKey: ["wood-production-matrix"] });
      qc.invalidateQueries({ queryKey: ["wood-shopfloor-matrix"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: ({ id, status, managerNotes }: { id: string; status: string; managerNotes?: string }) =>
      updateLeaveStatus(id, { status, managerNotes }),
    onSuccess: () => {
      toast({ title: "وضعیت مرخصی به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
    },
  });

  const advanceMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      updateSalaryAdvanceStatus(id, {
        status,
        paidDate: status === "PAID" ? new Date().toISOString() : undefined,
      }),
    onSuccess: () => {
      toast({ title: "وضعیت مساعده به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
    },
  });

  const summary = dataQ.data?.summary;
  const qcItems = dataQ.data?.qcItems ?? [];
  const pendingLeaves = dataQ.data?.pendingLeaves ?? [];
  const pendingAdvances = dataQ.data?.pendingAdvances ?? [];

  return (
    <div className="flex flex-col gap-4 select-none" dir="rtl">
      <PageHeader
        title="مرکز کنترل یکپارچه کارگاه و پرسنل"
        description="مدیریت ارجاعات کنترل کیفی قطعات (همراه با عکس و علت)، درخواست‌های مرخصی و درخواست‌های مساعده"
        icon={ShieldCheck}
        onRefresh={() => dataQ.refetch()}
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4 rounded-2xl border-rose-500/30 bg-rose-500/5">
          <p className="text-xs text-muted-foreground">ارجاع مستقیم کیفی به مدیر</p>
          <p className="text-2xl font-black text-rose-600 mt-1">{toFa(summary?.escalatedQcCount ?? 0)}</p>
        </Card>
        <Card className="p-4 rounded-2xl border-amber-500/30 bg-amber-500/5">
          <p className="text-xs text-muted-foreground">قطعات برگشتی به مرحله قبل</p>
          <p className="text-2xl font-black text-amber-600 mt-1">{toFa(summary?.returnedToPrevQcCount ?? 0)}</p>
        </Card>
        <Card className="p-4 rounded-2xl border-sky-500/30 bg-sky-500/5">
          <p className="text-xs text-muted-foreground">دستور ساخت مجدد در صف برش</p>
          <p className="text-2xl font-black text-sky-600 mt-1">{toFa(summary?.scrapRemakeOrderedCount ?? 0)}</p>
        </Card>
        <Card className="p-4 rounded-2xl border-violet-500/30 bg-violet-500/5">
          <p className="text-xs text-muted-foreground">درخواست مرخصی منتظر تایید</p>
          <p className="text-2xl font-black text-violet-600 mt-1">{toFa(summary?.pendingLeavesCount ?? 0)}</p>
        </Card>
        <Card className="p-4 rounded-2xl border-emerald-500/30 bg-emerald-500/5">
          <p className="text-xs text-muted-foreground">درخواست مساعده منتظر بررسی</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{toFa(summary?.pendingAdvancesCount ?? 0)}</p>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="h-auto w-full justify-start overflow-x-auto bg-card border border-border rounded-xl p-1 gap-1">
          <TabsTrigger value="qc" className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2">
            <ShieldAlert className="size-3.5" />
            کنترل کیفی و ارجاعات کارگاه ({toFa(qcItems.length)})
          </TabsTrigger>
          <TabsTrigger value="leaves" className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2">
            <Calendar className="size-3.5" />
            درخواست‌های مرخصی ({toFa(pendingLeaves.length)})
          </TabsTrigger>
          <TabsTrigger value="advances" className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2">
            <Coins className="size-3.5" />
            درخواست‌های مساعده ({toFa(pendingAdvances.length)})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="qc" className="mt-4 space-y-3">
          {qcItems.length === 0 ? (
            <Card className="p-10 text-center text-sm font-bold text-muted-foreground rounded-2xl">
              هیچ مورد عدم تایید کیفی یا ارجاع باز در خط تولید وجود ندارد.
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {qcItems.map((item) => {
                const curLabel = labelForStation(item.currentStationCode);
                const canReturnPrev =
                  item.canReturnToPrevious !== undefined
                    ? item.canReturnToPrevious
                    : Boolean(
                        item.previousStationCode &&
                          item.previousStationCode !== item.currentStationCode,
                      );
                const prevLabel = canReturnPrev ? labelForStation(item.previousStationCode) : "—";
                const nextLabel = labelForStation(item.nextStationCode);
                const noteVal = notesMap[item.handoverLogId] || "";
                const isEscalated =
                  item.qcState === "ESCALATED_TO_MANAGER" || item.isEscalatedToManager;

                return (
                  <Card key={item.handoverLogId} className="p-4 rounded-2xl space-y-3 border-border/80">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs font-bold",
                          isEscalated
                            ? "border-rose-500/40 bg-rose-500/10 text-rose-700"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-700",
                        )}
                      >
                        {isEscalated ? "ارجاع مستقیم به مدیر" : "برگشتی در صف اصلاح"}
                      </Badge>
                      <span className="text-xs font-mono font-bold text-primary">سفارش {item.orderCode}</span>
                    </div>

                    <div>
                      <p className="text-sm font-black">
                        {item.partName} (نسخه {toFa(item.pieceIndex)}) • {toFa(Math.round(item.lengthMm))}×{toFa(Math.round(item.widthMm))} mm
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        ایستگاه فعلی: <strong>{curLabel}</strong> • مرحله قبل: <strong>{prevLabel}</strong> • مرحله بعد:{" "}
                        <strong>{nextLabel}</strong> • گزارش توسط: {item.operatorName}
                      </p>
                    </div>

                    <div className="rounded-xl bg-rose-500/5 border border-rose-500/20 p-3 text-xs space-y-1">
                      <p className="font-bold text-rose-700 flex items-center gap-1.5">
                        <AlertTriangle className="size-3.5" />
                        {DEFECT_REASON_LABELS[item.defectReason] || item.defectReason}
                      </p>
                      {item.defectNotes && <p className="text-foreground/90">{item.defectNotes}</p>}
                    </div>

                    <AuthenticatedPhotoPreview url={item.photoUrl} alt={item.partName} />

                    <Input
                      value={noteVal}
                      onChange={(e) => setNotesMap((m) => ({ ...m, [item.handoverLogId]: e.target.value }))}
                      placeholder="دستور یا یادداشت مدیر برای اپراتور..."
                      className="h-9 text-xs rounded-xl"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      {canReturnPrev && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={qcResolveMutation.isPending}
                          onClick={() =>
                            qcResolveMutation.mutate({
                              logId: item.handoverLogId,
                              decision: "RETURN_TO_PREVIOUS",
                              managerNotes: noteVal,
                            })
                          }
                          className="text-xs font-bold gap-1 border-amber-500/40 text-amber-700 hover:bg-amber-500/10"
                        >
                          <RotateCcw className="size-3.5" />
                          برگشت به {prevLabel}
                        </Button>
                      )}

                      <Button
                        size="sm"
                        disabled={qcResolveMutation.isPending}
                        onClick={() =>
                          qcResolveMutation.mutate({
                            logId: item.handoverLogId,
                            decision: "APPROVE_TO_NEXT",
                            managerNotes: noteVal,
                          })
                        }
                        className="text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <CheckCircle2 className="size-3.5" />
                        تایید و عبور به {nextLabel}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={qcResolveMutation.isPending}
                        onClick={() =>
                          qcResolveMutation.mutate({
                            logId: item.handoverLogId,
                            decision: "SCRAP_REMAKE",
                            managerNotes: noteVal,
                          })
                        }
                        className="text-xs font-bold gap-1 border-rose-500/40 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Scissors className="size-3.5" />
                        برش و ساخت مجدد
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="leaves" className="mt-4 space-y-3">
          {pendingLeaves.length === 0 ? (
            <Card className="p-10 text-center text-sm font-bold text-muted-foreground rounded-2xl">
              هیچ درخواست مرخصی در انتظار تایید نیست.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingLeaves.map((leave: any) => {
                const noteVal = notesMap[`leave:${leave.id}`] || "";
                const empName = leave.employee
                  ? `${leave.employee.firstName} ${leave.employee.lastName}`
                  : "پرسنل";

                return (
                  <Card key={leave.id} className="p-4 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black">{empName}</span>
                      <Badge variant="outline" className="text-xs font-bold">
                        {leave.leaveType === "HOURLY" ? `${toFa(leave.hours)} ساعت` : `${toFa(leave.days)} روز`}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      از <strong>{faDate(leave.startDate)}</strong> تا <strong>{faDate(leave.endDate)}</strong>
                    </p>
                    {leave.reason && <p className="text-xs">علت: {leave.reason}</p>}
                    <AuthenticatedPhotoPreview url={leave.medicalCertUrl} alt="گواهی پزشکی" />
                    <Input
                      value={noteVal}
                      onChange={(e) => setNotesMap((m) => ({ ...m, [`leave:${leave.id}`]: e.target.value }))}
                      placeholder="یادداشت مدیر (اختیاری)..."
                      className="h-9 text-xs rounded-xl"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={leaveMutation.isPending}
                        onClick={() =>
                          leaveMutation.mutate({ id: leave.id, status: "APPROVED", managerNotes: noteVal })
                        }
                        className="flex-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      >
                        <CheckCircle2 className="size-3.5" />
                        تایید مرخصی
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={leaveMutation.isPending}
                        onClick={() =>
                          leaveMutation.mutate({ id: leave.id, status: "REJECTED", managerNotes: noteVal })
                        }
                        className="flex-1 text-xs font-bold text-rose-600 border-rose-500/40 gap-1"
                      >
                        <XCircle className="size-3.5" />
                        رد درخواست
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="advances" className="mt-4 space-y-3">
          {pendingAdvances.length === 0 ? (
            <Card className="p-10 text-center text-sm font-bold text-muted-foreground rounded-2xl">
              هیچ درخواست مساعده‌ای در انتظار بررسی نیست.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingAdvances.map((adv: any) => {
                const empName = adv.employee
                  ? `${adv.employee.firstName} ${adv.employee.lastName}`
                  : "پرسنل";

                return (
                  <Card key={adv.id} className="p-4 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black">{empName}</span>
                      <span className="text-base font-black text-emerald-700 font-mono">
                        {money(adv.amount)} {unitLabel()}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      دوره فیش: <strong>{PERSIAN_MONTHS[(adv.periodMonth || 1) - 1]} {toFa(adv.periodYear)}</strong>
                    </p>
                    {adv.reason && <p className="text-xs">توضیحات: {adv.reason}</p>}
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={advanceMutation.isPending}
                        onClick={() => advanceMutation.mutate({ id: adv.id, status: "APPROVED" })}
                        className="flex-1 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white"
                      >
                        موافقت
                      </Button>
                      <Button
                        size="sm"
                        disabled={advanceMutation.isPending}
                        onClick={() => advanceMutation.mutate({ id: adv.id, status: "PAID" })}
                        className="flex-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        ثبت واریز
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={advanceMutation.isPending}
                        onClick={() => advanceMutation.mutate({ id: adv.id, status: "REJECTED" })}
                        className="flex-1 text-xs font-bold text-rose-600 border-rose-500/40"
                      >
                        رد
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
