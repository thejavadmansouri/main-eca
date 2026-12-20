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
  decideAdvanceWorkflow,
  decideLeaveWorkflow,
  getAssetImageUrl,
  getWorkshopControlCenter,
  markAdvancePaid,
  resolveControlCenterQc,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { useFallbackPoll } from "@/lib/use-live-events";
import { convert, currencyConfig, unitLabel } from "@/lib/currency";
import { faDate, formatNumberFa, toFa } from "@/lib/format";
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
  const user = useAuthStore((s) => s.user);
  const perms = user?.permissions ?? [];
  const isAdmin = user?.role === "ADMIN" || perms.includes("*");
  const fallbackPoll = useFallbackPoll(10_000);
  const [activeTab, setActiveTab] = React.useState("qc");
  const [notesMap, setNotesMap] = React.useState<Record<string, string>>({});
  const panelUnit = currencyConfig().panel;
  const formatAdvanceMoney = (rialValue: number) =>
    formatNumberFa(Math.round(convert(rialValue, "RIAL", panelUnit)));

  const dataQ = useQuery({
    queryKey: ["workshop-control-center"],
    queryFn: getWorkshopControlCenter,
    refetchInterval: fallbackPoll,
    retry: false,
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
    mutationFn: ({
      id,
      action,
      comment,
    }: {
      id: string;
      action: "APPROVE" | "REJECT";
      comment?: string;
    }) => decideLeaveWorkflow(id, { action, comment }),
    onSuccess: () => {
      toast({ title: "وضعیت مرخصی به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
      qc.invalidateQueries({ queryKey: ["hr-leaves"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
    },
  });

  const advanceDecideMutation = useMutation({
    mutationFn: ({
      id,
      action,
      comment,
    }: {
      id: string;
      action: "APPROVE" | "REJECT";
      comment?: string;
    }) => decideAdvanceWorkflow(id, { action, comment }),
    onSuccess: () => {
      toast({ title: "وضعیت بررسی مساعده ثبت شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
      qc.invalidateQueries({ queryKey: ["hr-advances"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
    },
  });

  const advancePayMutation = useMutation({
    mutationFn: ({ id, managerNotes }: { id: string; managerNotes?: string }) =>
      markAdvancePaid(id, {
        paidDate: new Date().toISOString(),
        managerNotes,
      }),
    onSuccess: () => {
      toast({ title: "پرداخت خزانه مساعده با موفقیت ثبت شد" });
      qc.invalidateQueries({ queryKey: ["workshop-control-center"] });
      qc.invalidateQueries({ queryKey: ["hr-advances"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message });
    },
  });

  const isForbidden =
    dataQ.error instanceof ApiException && dataQ.error.status === 403;
  const summary = dataQ.data?.summary;
  const caps = dataQ.data?.capabilities;
  const canApproveHr =
    caps?.canApproveHr ?? (isAdmin || perms.includes("hr:manage") || perms.includes("hr:approve"));
  const canPayTreasury =
    caps?.canPayTreasury ?? (isAdmin || perms.includes("treasury:payroll_pay") || perms.includes("treasury:manage"));
  const hrAccessDenied = Boolean(caps?.hrAccessDenied);
  const qcItems = dataQ.data?.qcItems ?? [];
  const pendingLeaves = dataQ.data?.pendingLeaves ?? [];
  const pendingAdvances = dataQ.data?.pendingAdvances ?? [];

  if (dataQ.isLoading) {
    return (
      <div className="flex flex-col gap-4 select-none" dir="rtl">
        <PageHeader
          title="مرکز کنترل یکپارچه کارگاه و پرسنل"
          description="در حال بارگذاری اطلاعات کنترل کیفی و کارگزینی..."
          icon={ShieldCheck}
        />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Card key={idx} className="p-4 rounded-2xl h-20 animate-pulse bg-muted/40" />
          ))}
        </div>
        <Card className="p-10 text-center text-sm font-bold text-muted-foreground rounded-2xl">
          در حال دریافت داده‌های زنده از سرور...
        </Card>
      </div>
    );
  }

  if (dataQ.isError) {
    return (
      <div className="flex flex-col gap-4 select-none" dir="rtl">
        <PageHeader
          title="مرکز کنترل یکپارچه کارگاه و پرسنل"
          description="مدیریت ارجاعات کنترل کیفی قطعات، مرخصی و مساعده"
          icon={ShieldCheck}
          onRefresh={() => dataQ.refetch()}
        />
        <Card className="p-8 rounded-2xl border-destructive/40 bg-destructive/5 text-center space-y-3">
          <p className="text-sm font-bold text-destructive">
            {isForbidden
              ? "شما مجوز مشاهده مرکز کنترل یکپارچه را ندارید (عدم دسترسی ۴۰۳)."
              : `خطا در دریافت اطلاعات مرکز کنترل: ${dataQ.error?.message || "خطای ارتباط با سرور"}`}
          </p>
          {!isForbidden && (
            <Button size="sm" variant="outline" onClick={() => dataQ.refetch()}>
              <RefreshCw className="size-3.5 ml-1.5" />
              تلاش مجدد
            </Button>
          )}
        </Card>
      </div>
    );
  }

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
          {hrAccessDenied ? (
            <Card className="p-8 text-center text-sm font-bold text-amber-700 border-amber-500/40 bg-amber-500/5 rounded-2xl">
              برای مشاهده یا بررسی درخواست‌های مرخصی پرسنل، مجوز کارگزینی (`hr:view` / `hr:approve`) لازم است.
            </Card>
          ) : pendingLeaves.length === 0 ? (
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
                      {canApproveHr ? (
                        <>
                          <Button
                            size="sm"
                            disabled={leaveMutation.isPending}
                            onClick={() =>
                              leaveMutation.mutate({ id: leave.id, action: "APPROVE", comment: noteVal || undefined })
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
                              leaveMutation.mutate({
                                id: leave.id,
                                action: "REJECT",
                                comment: noteVal.trim() || "رد از مرکز کنترل",
                              })
                            }
                            className="flex-1 text-xs font-bold text-rose-600 border-rose-500/40 gap-1"
                          >
                            <XCircle className="size-3.5" />
                            رد درخواست
                          </Button>
                        </>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          فقط قابل مشاهده (نیازمند مجوز تایید کارگزینی)
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="advances" className="mt-4 space-y-3">
          {hrAccessDenied ? (
            <Card className="p-8 text-center text-sm font-bold text-amber-700 border-amber-500/40 bg-amber-500/5 rounded-2xl">
              برای مشاهده یا پرداخت درخواست‌های مساعده، مجوز کارگزینی یا پرداخت خزانه لازم است.
            </Card>
          ) : pendingAdvances.length === 0 ? (
            <Card className="p-10 text-center text-sm font-bold text-muted-foreground rounded-2xl">
              هیچ درخواست مساعده‌ای در انتظار بررسی یا واریز نیست.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingAdvances.map((adv: any) => {
                const empName = adv.employee
                  ? `${adv.employee.firstName} ${adv.employee.lastName}`
                  : "پرسنل";
                const isApprovedAwaitingPay = adv.status === "APPROVED";
                const noteVal = notesMap[`adv:${adv.id}`] || "";

                return (
                  <Card key={adv.id} className="p-4 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black">{empName}</span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold",
                            isApprovedAwaitingPay
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-700",
                          )}
                        >
                          {isApprovedAwaitingPay ? "تأییدشده — در انتظار واریز خزانه" : "در انتظار تأیید کارگزینی"}
                        </Badge>
                      </div>
                      <span className="text-base font-black text-emerald-700 font-mono">
                        {formatAdvanceMoney(adv.amount)} {unitLabel(panelUnit)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      دوره فیش: <strong>{PERSIAN_MONTHS[(adv.periodMonth || 1) - 1]} {toFa(adv.periodYear)}</strong>
                    </p>
                    {adv.reason && <p className="text-xs">توضیحات: {adv.reason}</p>}
                    <Input
                      value={noteVal}
                      onChange={(e) => setNotesMap((m) => ({ ...m, [`adv:${adv.id}`]: e.target.value }))}
                      placeholder="یادداشت / شرح تصمیم (اختیاری)..."
                      className="h-9 text-xs rounded-xl"
                    />
                    <div className="flex items-center gap-2">
                      {!isApprovedAwaitingPay && canApproveHr && (
                        <>
                          <Button
                            size="sm"
                            disabled={advanceDecideMutation.isPending}
                            onClick={() =>
                              advanceDecideMutation.mutate({
                                id: adv.id,
                                action: "APPROVE",
                                comment: noteVal || undefined,
                              })
                            }
                            className="flex-1 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white"
                          >
                            موافقت کارگزینی
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={advanceDecideMutation.isPending}
                            onClick={() =>
                              advanceDecideMutation.mutate({
                                id: adv.id,
                                action: "REJECT",
                                comment: noteVal.trim() || "رد از مرکز کنترل",
                              })
                            }
                            className="flex-1 text-xs font-bold text-rose-600 border-rose-500/40"
                          >
                            رد درخواست
                          </Button>
                        </>
                      )}
                      {isApprovedAwaitingPay && canPayTreasury && (
                        <Button
                          size="sm"
                          disabled={advancePayMutation.isPending}
                          onClick={() =>
                            advancePayMutation.mutate({
                              id: adv.id,
                              managerNotes: noteVal || undefined,
                            })
                          }
                          className="flex-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          ثبت واریز خزانه
                        </Button>
                      )}
                      {((!isApprovedAwaitingPay && !canApproveHr) ||
                        (isApprovedAwaitingPay && !canPayTreasury)) && (
                        <span className="text-[11px] text-muted-foreground">
                          {isApprovedAwaitingPay
                            ? "نیازمند مجوز پرداخت خزانه (`treasury:payroll_pay`)"
                            : "نیازمند مجوز تأیید کارگزینی (`hr:approve`)"}
                        </span>
                      )}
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
