"use client";

// لیست دستگاه‌های کارگاه — وضعیت، سرویس سررسید (PM)، ایستگاه اختصاصی و هزینهٔ چرخهٔ عمر
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Wrench,
  TriangleAlert,
  Coins,
  MapPin,
  Loader2,
  Bell,
  CheckCircle2,
  RefreshCw,
  Factory,
  Droplets,
  Clock,
} from "lucide-react";

import {
  apiFetch,
  completeMachineService,
  getMachines,
  runMaintenanceReminders,
} from "@/lib/api";
import { toFa, formatPrice } from "@/lib/format";
import { getStationMeta } from "@/lib/workshop-stations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { useToast } from "@/hooks/use-toast";
import type { MachineRow, MachineServicePlanRow } from "@/lib/types";

type PlanWithResponsible = MachineServicePlanRow & {
  dueStatus?: string;
  responsible?: { id: string; firstName: string; lastName: string; mobile?: string | null } | null;
};

const MACHINE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "فعال",
  DOWN: "خراب",
  MAINTENANCE: "در تعمیر/سرویس",
  RETIRED: "بازنشسته",
};

function formatUsage(value: number | null | undefined, unit?: string | null): string {
  const safe = Number(value ?? 0);
  const rounded = unit === "METERS" ? Math.round(safe * 10) / 10 : Math.round(safe * 100) / 100;
  return `${toFa(rounded.toLocaleString("en-US"))} ${unit === "METERS" ? "متر" : "ساعت"}`;
}

type PmFilter = "ALL" | "OVERDUE" | "DUE_SOON" | "DOWN";

export default function MachinesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<PmFilter>("ALL");

  const { data: machines = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["machines"],
    queryFn: () => getMachines(),
  });

  const reminderMutation = useMutation({
    mutationFn: runMaintenanceReminders,
    onSuccess: (res) => {
      toast({
        title: "یادآورهای PM بررسی شد",
        description: `هشدار دستگاه: ${toFa(res.machineReminders)} مورد — ابزار: ${toFa(res.toolReminders)} مورد`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "اجرای یادآور ناموفق بود", variant: "destructive" });
    },
  });

  const syncWorkstationsMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ syncedCount: number }>("/wood-industry/machines/sync-workstations", {
        method: "POST",
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["machines"] });
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      toast({
        title: "همگام‌سازی ایستگاه‌های اختصاصی",
        description:
          res.syncedCount > 0
            ? `${toFa(res.syncedCount)} ایستگاه کاری مستقل برای دستگاه‌های تولیدی ایجاد شد.`
            : "همهٔ دستگاه‌های تولیدی دارای ایستگاه کاری مستقل هستند.",
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "همگام‌سازی ناموفق بود", variant: "destructive" });
    },
  });

  const quickCompleteMutation = useMutation({
    mutationFn: (planId: string) => completeMachineService(planId, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["machines"] });
      toast({ title: "سرویس PM ثبت شد", description: "سرویس دوره‌ای با یک کلیک تکمیل و کنتور دوره بازنشانی شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ثبت سرویس ناموفق بود", variant: "destructive" });
    },
  });

  const overdueMachines = machines.filter((m) => (m.dueServiceCount ?? 0) > 0);
  const dueSoonMachines = machines.filter((m) => ((m as any).dueSoonCount ?? 0) > 0);
  const dedicatedWsMachines = machines.filter((m) => Boolean(m.workstationId));

  const filteredMachines = React.useMemo(() => {
    if (filter === "OVERDUE") return overdueMachines;
    if (filter === "DUE_SOON") return dueSoonMachines;
    if (filter === "DOWN") return machines.filter((m) => m.status === "DOWN" || m.status === "MAINTENANCE");
    return machines;
  }, [filter, machines, overdueMachines, dueSoonMachines]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="دستگاه‌ها و سرویس دوره‌ای (PM)"
        description="پایش وضعیت ماشین‌آلات تولید، کنتور سرویس‌های دوره‌ای، ایستگاه‌های اختصاصی و هزینه چرخه عمر"
        icon={Wrench}
        onRefresh={() => queryClient.invalidateQueries({ queryKey: ["machines"] })}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
              <Link href="/admin/machines/report">گزارش نگهداری</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
              disabled={reminderMutation.isPending}
              onClick={() => reminderMutation.mutate()}
            >
              <Bell className="size-3.5" /> یادآور PM
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
              disabled={syncWorkstationsMutation.isPending}
              onClick={() => syncWorkstationsMutation.mutate()}
            >
              <RefreshCw className={`size-3.5 ${syncWorkstationsMutation.isPending ? "animate-spin" : ""}`} />
              همگام‌سازی ایستگاه‌ها
            </Button>
            <Button asChild size="sm" className="h-8 gap-1 text-xs font-bold">
              <Link href="/admin/machines/new">
                <Plus className="size-3.5" /> دستگاه جدید
              </Link>
            </Button>
          </div>
        }
      />

      {/* شاخص‌های PM و ایستگاه‌های مستقل */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 border-border bg-blue-500/5 border-blue-500/20">
          <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">کل دستگاه‌ها</div>
          <div className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1">
            {isLoading || isError ? "—" : toFa(machines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {isLoading || isError ? "در انتظار داده معتبر" : `${toFa(dedicatedWsMachines.length)} دستگاه با ایستگاه کاری مستقل`}
          </div>
        </Card>

        <Card className={`p-3.5 border transition-all ${isLoading || isError ? "border-border bg-muted/20" : overdueMachines.length > 0 ? "bg-rose-500/10 border-rose-500/30" : "bg-emerald-500/5 border-emerald-500/20"}`}>
          <div className={`text-[11px] font-semibold ${isLoading || isError ? "text-muted-foreground" : overdueMachines.length > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            سررسید / معوق PM
          </div>
          <div className={`text-2xl font-black mt-1 ${isLoading || isError ? "text-muted-foreground" : overdueMachines.length > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            {isLoading || isError ? "—" : toFa(overdueMachines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {isLoading || isError ? "وضعیت نامشخص" : overdueMachines.length > 0 ? "نیازمند تعویض روغن یا قطعه" : "هیچ سرویس معوقی وجود ندارد"}
          </div>
        </Card>

        <Card className={`p-3.5 border transition-all ${!isLoading && !isError && dueSoonMachines.length > 0 ? "bg-amber-500/10 border-amber-500/30" : "border-border"}`}>
          <div className={`text-[11px] font-semibold ${!isLoading && !isError && dueSoonMachines.length > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
            نزدیک سررسید (≥۸۰٪)
          </div>
          <div className={`text-2xl font-black mt-1 ${!isLoading && !isError && dueSoonMachines.length > 0 ? "text-amber-700 dark:text-amber-400" : "text-foreground"}`}>
            {isLoading || isError ? "—" : toFa(dueSoonMachines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            در آستانهٔ زمان تعویض روغن / بازبینی
          </div>
        </Card>

        <Card className="p-3.5 border-border bg-muted/20">
          <div className="text-[11px] font-semibold text-muted-foreground">ایستگاه‌های فعال متصل</div>
          <div className="text-2xl font-black text-foreground mt-1">
            {isLoading || isError ? "—" : toFa(dedicatedWsMachines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            متصل به صف تولید و تبلت کارگاه
          </div>
        </Card>
      </div>

      {/* فیلتر وضعیت PM */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "ALL", label: `همه (${toFa(machines.length)})` },
            { id: "OVERDUE", label: `سرویس معوق (${toFa(overdueMachines.length)})` },
            { id: "DUE_SOON", label: `نزدیک سررسید (${toFa(dueSoonMachines.length)})` },
            { id: "DOWN", label: "خراب / در تعمیر" },
          ] as Array<{ id: PmFilter; label: string }>
        ).map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={filter === item.id ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {/* لیست دستگاه‌ها */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="size-4 animate-spin" /> در حال خواندن دستگاه‌ها…
        </div>
      ) : isError ? (
        <ErrorState
          message="خطا در دریافت لیست دستگاه‌ها و سرویس‌های دوره‌ای"
          error={error}
          onRetry={() => refetch()}
        />
      ) : filteredMachines.length === 0 ? (
        <Card className="p-10 text-center border-dashed">
          <Wrench className="size-8 mx-auto text-muted-foreground/40" />
          <p className="mt-3 text-xs text-muted-foreground">
            {machines.length === 0
              ? "هنوز دستگاهی تعریف نشده — با «دستگاه جدید» اولین دستگاه را تعریف کنید."
              : "دستگاهی با این فیلتر پیدا نشد."}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredMachines.map((m: MachineRow) => {
            const isDue = (m.dueServiceCount ?? 0) > 0;
            const dueSoonCount = (m as any).dueSoonCount ?? 0;
            const status = m.status;
            const plansWithMeta = (m.servicePlans ?? []) as PlanWithResponsible[];
            const firstDuePlan = plansWithMeta.find((p) => p.due);
            const responsiblePlan = plansWithMeta.find((p) => p.responsible);
            return (
              <Card
                key={m.id}
                className={`p-4 border transition-all ${
                  isDue
                    ? "border-rose-500/40 bg-rose-500/5"
                    : dueSoonCount > 0
                    ? "border-amber-500/40 bg-amber-500/5"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                        {m.code}
                      </span>
                      <Link href={`/admin/machines/${m.id}`} className="text-xs font-bold truncate hover:underline">
                        {m.name}
                      </Link>
                      {m.workstation ? (
                        <Badge variant="outline" className="text-[9px] font-mono gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700">
                          <Factory className="size-2.5" />
                          {m.workstation.code}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {m.stationCode ? (
                        <span className="flex items-center gap-1">
                          <MapPin className="size-3" />
                          {getStationMeta(m.stationCode).nameFa}
                        </span>
                      ) : null}
                      {m.location ? <span>• {m.location}</span> : null}
                      <span>• تیغ‌ها: {toFa(m.tools?.length ?? 0)}</span>
                      {responsiblePlan?.responsible ? (
                        <span>
                          • مسئول PM: {responsiblePlan.responsible.firstName} {responsiblePlan.responsible.lastName}
                        </span>
                      ) : m.workstation?.assignedUserName ? (
                        <span>• اپراتور: {m.workstation.assignedUserName}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        status === "ACTIVE"
                          ? "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
                          : status === "DOWN"
                          ? "text-red-700 bg-red-500/10 border-red-500/30"
                          : status === "MAINTENANCE"
                          ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
                          : "text-gray-600 bg-gray-500/10 border-gray-500/30"
                      }`}
                    >
                      {MACHINE_STATUS_LABELS[status] ?? status}
                    </Badge>
                    {isDue ? (
                      <Badge variant="outline" className="text-[10px] text-rose-700 bg-rose-500/10 border-rose-500/30">
                        <TriangleAlert className="size-3" />
                        {toFa(m.dueServiceCount ?? 0)} سرویس معوق
                      </Badge>
                    ) : dueSoonCount > 0 ? (
                      <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                        <Clock className="size-3" />
                        {toFa(dueSoonCount)} نزدیک سررسید
                      </Badge>
                    ) : null}
                  </div>
                </div>

                {firstDuePlan ? (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-background/80 px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-bold text-rose-800 dark:text-rose-300">{firstDuePlan.title}</span>
                      {firstDuePlan.oilSpec ? (
                        <span className="ms-2 inline-flex items-center gap-0.5 text-[10px] text-sky-700">
                          <Droplets className="size-3" /> {firstDuePlan.oilSpec}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="h-6 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      disabled={quickCompleteMutation.isPending}
                      onClick={() => quickCompleteMutation.mutate(firstDuePlan.id)}
                    >
                      <CheckCircle2 className="size-3" /> تکمیل یک‌کلیک PM
                    </Button>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t border-border/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground">
                      کارکرد: <strong className="font-mono">{formatUsage(m.currentUsage, m.usageUnit)}</strong>
                    </span>
                    {m.stationWorkload && m.stationWorkload.queuedPiecesCount > 0 ? (
                      <Badge
                        variant="outline"
                        className="text-[10px] font-mono border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-300"
                      >
                        صف ایستگاه: {toFa(Math.round(m.stationWorkload.queuedMeters * 10) / 10)} متر ≈ {toFa(m.stationWorkload.estimatedHours)} ساعت
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Coins className="size-3" />
                      <strong className="font-mono">{formatPrice(m.lifetimeCost ?? 0)}</strong>
                    </span>
                    <Link href={`/admin/machines/${m.id}`} className="text-primary font-bold hover:underline">
                      پرونده و PM ←
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
