"use client";

// نوار وضعیت عملیاتی زنده — کارت داشبورد با KPIهای حیاتی
// فروش امروز، سفارش روی خط، دستگاه خراب، دستور کار باز، سرویس سررسید، کسری، انقضا نزدیک
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ShoppingBag,
  Route,
  Wrench,
  AlertTriangle,
  Coins,
  Clock,
  Box,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  TriangleAlert,
  CalendarX,
} from "lucide-react";

import {
  getAdminDashboard,
  downloadExport,
  runReorderCycle,
  startCycleCount,
} from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { toFa, money, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/states";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import { useToast } from "@/hooks/use-toast";

export function LiveOpsCard() {
  const isProposed = useKardoDesignMode() === "proposed";
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: d, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => getAdminDashboard(),
    refetchInterval: 30_000, // هر ۳۰ ثانیه تازه شود
  });

  const reorderMutation = useMutation({
    mutationFn: runReorderCycle,
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast({
        title: "نقطه سفارش اجرا شد",
        description: `بررسی ${toFa(r.checked)} کالا — جدید: ${toFa(r.created)}، بسته: ${toFa(r.resolved)}`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "اجرا نشد", variant: "destructive" });
    },
  });

  const cycleMutation = useMutation({
    mutationFn: () => startCycleCount({ count: 10 }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["inventory-counts"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast({
        title: "انبارگردانی چرخشی آماده شد",
        description: `${toFa(r.pickedCount)} قفسه انتخاب شد — در صفحه انبارگردانی شمارش کنید.`,
      });
      router.push(
        r.sessionId
          ? `/admin/inventory-count?sessionId=${encodeURIComponent(r.sessionId)}`
          : "/admin/inventory-count",
      );
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "اجرا نشد", variant: "destructive" });
    },
  });

  const exportMutation = useMutation({
    mutationFn: (path: "maintenance" | "inventory") => downloadExport(path),
    onSuccess: () => {
      toast({ title: "فایل اکسل دانلود شد" });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "دانلود نشد", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <Card className="p-4 border-border flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> در حال خواندن وضعیت عملیاتی…
      </Card>
    );
  }

  if (isError || !d) {
    return (
      <ErrorState
        message="خطا در دریافت وضعیت عملیاتی زنده از سرور"
        error={error}
        onRetry={() => refetch()}
        className="py-6"
      />
    );
  }

  const expiringCount =
    (d as { expiringLotsCount?: number }).expiringLotsCount ?? d.expiringLots.length;

  return (
    <Card className="p-4 border-primary/25 bg-gradient-to-br from-card via-card to-primary/5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
            <Coins className="size-4" />
          </div>
          <div>
            <span className="text-xs font-black">وضعیت عملیاتی امروز</span>
            <div className="text-[10px] text-muted-foreground">
              آخرین به‌روزرسانی: {formatDateTime(d.at)} — هر ۳۰ ثانیه
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => refetch()}>
            <RefreshCw className={cnSpin(isFetching)} />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[10px]"
            disabled={reorderMutation.isPending}
            onClick={() => reorderMutation.mutate()}
            title="بررسی کالاهای زیر حداقل و ثبت کسری خودکار"
          >
            {reorderMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : null}
            نقطه سفارش
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[10px]"
            disabled={cycleMutation.isPending}
            onClick={() => cycleMutation.mutate()}
            title="انتخاب خودکار ۱۰ قفسه برای شمارش"
          >
            {cycleMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : null}
            شمارش چرخشی
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[10px]"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate("inventory")}
            title="خروجی اکسل موجودی کل انبار"
          >
            {exportMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <FileSpreadsheet className="size-3" />}
            اکسل موجودی
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[10px]"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate("maintenance")}
            title="خروجی اکسل گزارش نگهداری (۳۰ روز اخیر)"
          >
            <FileSpreadsheet className="size-3" />
            اکسل نگهداری
          </Button>
        </div>
      </div>

      {/* شاخص‌های اصلی */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile
          icon={ShoppingBag}
          label={`فروش امروز (${unitLabel()})`}
          value={money(d.salesToday.total)}
          sub={`${toFa(d.salesToday.count)} فاکتور`}
          href="/admin/invoices"
          color="text-emerald-600"
        />
        <KpiTile
          icon={Route}
          label="سفارش روی خط"
          value={toFa(d.ordersInProgress)}
          sub="در تولید"
          href="/admin/orders/tracking"
          color="text-blue-600"
        />
        <KpiTile
          icon={Wrench}
          label="دستگاه خراب/در تعمیر"
          value={toFa(d.machinesDown)}
          sub={`${toFa(d.openWorkOrders)} دستور کار باز`}
          href="/admin/machines"
          color={d.machinesDown > 0 ? "text-red-600" : "text-muted-foreground"}
          alert={d.machinesDown > 0}
        />
        <KpiTile
          icon={Clock}
          label="سرویس سررسید"
          value={toFa(d.dueServiceCount)}
          sub="دستگاه + ابزار"
          href="/admin/machines"
          color={d.dueServiceCount > 0 ? "text-amber-600" : "text-muted-foreground"}
          alert={d.dueServiceCount > 0}
        />
        <KpiTile
          icon={AlertTriangle}
          label="کسری باز"
          value={toFa(d.openShortages)}
          sub={`${toFa(d.lowStockCount)} زیر حداقل`}
          href="/admin/shortages"
          color={d.openShortages > 0 ? "text-amber-600" : "text-muted-foreground"}
          alert={d.openShortages > 0}
        />
        <KpiTile
          icon={Box}
          label="انقضای نزدیک (۳۰ روز)"
          value={toFa(expiringCount)}
          sub="بچ/لو"
          href="/admin/inventory?tab=lots"
          color={expiringCount > 0 ? "text-amber-600" : "text-muted-foreground"}
          alert={expiringCount > 0}
        />
      </div>

      {/* سررسیدهای فوری */}
      {d.dueServiceItems.length > 0 ? (
        <div className="mt-3">
          <div className="text-[11px] font-bold mb-1.5 flex items-center gap-1.5">
            <TriangleAlert className="size-3 text-amber-500" /> سررسیدهای فوری:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d.dueServiceItems.map((item) => (
              <Link
                key={`${item.kind}-${item.id}`}
                href={item.link}
                className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-2 py-1 text-[10px] hover:border-primary/40 transition-colors"
              >
                <b>{item.title}</b>
                <span className="text-muted-foreground"> — {item.target}</span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {/* انقضای نزدیک */}
      {d.expiringLots.length > 0 ? (
        <div className="mt-3">
          <div className="text-[11px] font-bold mb-1.5 flex items-center gap-1.5">
            <CalendarX className="size-3 text-amber-500" /> نزدیک انقضا:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d.expiringLots.slice(0, 6).map((lot) => (
              <span
                key={lot.id}
                className="rounded-lg border border-red-500/30 bg-red-500/5 px-2 py-1 text-[10px]"
              >
                <b>{lot.productName}</b>
                <span className="text-muted-foreground font-mono"> — بچ {lot.lotNumber}</span>
                <span className="text-red-600"> — انقضا {formatDateTime(lot.expiryDate)}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function KpiTile({
  icon: Icon,
  label,
  value,
  sub,
  href,
  color,
  alert,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  href: string;
  color?: string;
  alert?: boolean;
}) {
  return (
    <Link href={href} className="block group">
      <div
        className={`rounded-xl border p-2.5 transition-colors h-full ${
          alert
            ? "border-amber-500/30 bg-amber-500/5 group-hover:border-amber-500/60"
            : "border-border bg-card group-hover:border-primary/40"
        }`}
      >
        <div className={`flex items-center gap-1.5 ${color ?? "text-muted-foreground"}`}>
          <Icon className="size-3.5" />
          <span className="text-[10px] font-bold">{label}</span>
        </div>
        <div className={`text-lg font-black mt-0.5 ${color ?? ""}`}>{value}</div>
        <div className="text-[10px] text-muted-foreground">{sub}</div>
      </div>
    </Link>
  );
}

function cnSpin(spinning: boolean) {
  return spinning ? "size-3 animate-spin" : "size-3";
}
