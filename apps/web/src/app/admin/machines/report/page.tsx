"use client";

// گزارش ماهانهٔ نگهداری — هزینه و تعداد سرویس به‌تفکیک دستگاه و ایستگاه
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  Coins,
  Wrench,
  Bell,
  Loader2,
  MapPin,
  RefreshCw,
  FileSpreadsheet,
} from "lucide-react";

import { getMaintenanceReport, runMaintenanceReminders, downloadExport } from "@/lib/api";
import { toFa, formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

const STATION_LABELS: Record<string, string> = {
  SAW: "برش پانل",
  EDGE: "لبه‌چسبان",
  CNC: "CNC و سوراخ‌کاری",
  ASSM: "مونتاژ",
  PACK: "بسته‌بندی",
  PAINT: "رنگ و پرداخت",
  INST: "نصب",
  NONE: "بدون ایستگاه",
};

function toLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function defaultFrom(): string {
  return toLocalYmd(new Date(Date.now() - 30 * 86_400_000));
}
function defaultTo(): string {
  return toLocalYmd(new Date());
}
function buildRangeIso(fromYmd: string, toYmd: string) {
  return {
    fromIso: fromYmd ? new Date(`${fromYmd}T00:00:00`).toISOString() : undefined,
    toIso: toYmd ? new Date(`${toYmd}T23:59:59.999`).toISOString() : undefined,
  };
}

export default function MaintenanceReportPage() {
  const { toast } = useToast();
  const [from, setFrom] = React.useState(defaultFrom);
  const [to, setTo] = React.useState(defaultTo);
  const [appliedRange, setAppliedRange] = React.useState(() =>
    buildRangeIso(defaultFrom(), defaultTo()),
  );
  const { fromIso, toIso } = appliedRange;

  const { data: report, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["maintenance-report", fromIso, toIso],
    queryFn: () => getMaintenanceReport(fromIso, toIso),
  });

  const applyRange = () => {
    setAppliedRange(buildRangeIso(from, to));
  };

  const reminderMutation = useMutation({
    mutationFn: runMaintenanceReminders,
    onSuccess: (r) => {
      toast({
        title: "چرخهٔ یادآور اجرا شد",
        description: `دستگاه: ${toFa(r.machineReminders)} — ابزار: ${toFa(r.toolReminders)} — پیامک: ${toFa(r.smsSent)}`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "اجرا نشد", variant: "destructive" });
    },
  });

  const exportMutation = useMutation({
    mutationFn: () => {
      const next = buildRangeIso(from, to);
      setAppliedRange(next);
      return downloadExport("maintenance", { from: next.fromIso, to: next.toIso });
    },
    onSuccess: () => {
      toast({ title: "فایل اکسل دانلود شد" });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "دانلود نشد", variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="گزارش نگهداری و سرویس دوره‌ای دستگاه‌ها"
        description="تاریخچه سرویس‌ها، هزینه‌های تعمیرات و وضعیت آماده‌به‌کاری خطوط تولید"
        backHref="/admin/machines"
        backLabel="بازگشت به لیست دستگاه‌ها"
        onExportExcel={() => {
          exportMutation.mutate();
        }}
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
              title="دانلود اکسل این گزارش"
            >
              {exportMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="size-3.5" />
              )}
              اکسل
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              disabled={reminderMutation.isPending}
              onClick={() => reminderMutation.mutate()}
              title="بررسی سررسیدها و ارسال اعلان/پیامک"
            >
            {reminderMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
            اجرای یادآور سررسیدها
          </Button>
        </div>
        }
      />

      {/* بازهٔ زمانی */}
      <Card className="p-3.5 border-border flex flex-wrap items-end gap-3">
        <div>
          <label className="text-[11px] font-bold block">از تاریخ</label>
          <div className="mt-1">
            <JalaliDateInput value={from} onChange={setFrom} />
          </div>
        </div>
        <div>
          <label className="text-[11px] font-bold block">تا تاریخ</label>
          <div className="mt-1">
            <JalaliDateInput value={to} onChange={setTo} />
          </div>
        </div>
        <Button size="sm" onClick={applyRange} className="gap-1.5 text-xs h-9">
          <RefreshCw className={cnRefresh(isFetching)} /> اعمال بازه
        </Button>
      </Card>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="size-4 animate-spin" /> در حال خواندن گزارش…
        </div>
      ) : !report ? (
        <div className="py-12 text-center text-xs text-muted-foreground">بازه را اعمال کنید.</div>
      ) : (
        <>
          {/* شاخص‌ها */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="p-3.5 border-blue-500/20 bg-blue-500/5">
              <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                <Wrench className="size-3.5" /> تعداد سرویس انجام‌شده
              </div>
              <div className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1">{toFa(report.serviceCount)}</div>
            </Card>
            <Card className="p-3.5 border-amber-500/20 bg-amber-500/5">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <Coins className="size-3.5" /> هزینهٔ کل نگهداری دستگاه‌ها
              </div>
              <div className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
                {formatPrice(report.totalCost)}
              </div>
            </Card>
            <Card className="p-3.5 border-border">
              <div className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                <Coins className="size-3.5" /> هزینهٔ نگهداری/تعمیر ابزار (تیغ‌ها)
              </div>
              <div className="text-2xl font-black mt-1">{formatPrice(report.toolCosts.totalCost)}</div>
            </Card>
          </div>

          {/* به‌تفکیک دستگاه */}
          <Card className="p-4 border-border">
            <h3 className="text-xs font-bold mb-3">به‌تفکیک دستگاه</h3>
            {report.byMachine.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-muted-foreground">در این بازه سرویسی ثبت نشده است.</p>
            ) : (
              <div className="divide-y divide-border/60">
                {report.byMachine.map((row) => (
                  <Link
                    key={row.machineId}
                    href={`/admin/machines/${row.machineId}`}
                    className="flex items-center justify-between py-2.5 hover:bg-muted/40 px-1 -mx-1 rounded"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                        {row.code}
                      </span>
                      <span className="text-xs font-bold">{row.name}</span>
                      {row.stationCode ? (
                        <Badge variant="outline" className="text-[9px]">
                          <MapPin className="size-2.5" />
                          {STATION_LABELS[row.stationCode] ?? row.stationCode}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-4 text-[11px]">
                      <span className="text-muted-foreground">{toFa(row.runs)} سرویس</span>
                      <span className="font-mono font-bold">{formatPrice(row.cost)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* به‌تفکیک ایستگاه */}
          <Card className="p-4 border-border">
            <h3 className="text-xs font-bold mb-3">به‌تفکیک ایستگاه</h3>
            {report.byStation.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-muted-foreground">موردی نیست.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {report.byStation.map((row) => (
                  <div key={row.stationCode} className="rounded-lg border border-border bg-card p-3">
                    <div className="text-[11px] font-bold">
                      {STATION_LABELS[row.stationCode] ?? row.stationCode}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{toFa(row.runs)} سرویس</span>
                      <span className="font-mono font-bold text-foreground">{formatPrice(row.cost)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* ابزار (تیغ‌ها) */}
          {report.toolCosts.byTool.length > 0 ? (
            <Card className="p-4 border-border">
              <h3 className="text-xs font-bold mb-3">هزینهٔ نگهداری/تعمیر ابزار (تیغ‌ها)</h3>
              <div className="divide-y divide-border/60">
                {report.toolCosts.byTool.map((row) => (
                  <Link
                    key={row.toolId}
                    href={`/admin/wood-industry/tools/${row.toolId}`}
                    className="flex items-center justify-between py-2.5 hover:bg-muted/40 px-1 -mx-1 rounded"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                        {row.code}
                      </span>
                      <span className="text-xs font-bold">{row.name}</span>
                    </div>
                    <div className="flex items-center gap-4 text-[11px]">
                      <span className="text-muted-foreground">{toFa(row.events)} رویداد</span>
                      <span className="font-mono font-bold">{formatPrice(row.cost)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}

function cnRefresh(spinning: boolean) {
  return spinning ? "size-3.5 animate-spin" : "size-3.5";
}
