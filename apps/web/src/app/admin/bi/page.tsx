"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  Factory,
  Layers,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

import {
  getBiExecutiveMetrics,
  getInventoryValuationSummary,
  getPeriodicProfit,
  getPeriodicSales,
  getSalesByCategory,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { unitLabel } from "@/lib/currency";
import { money, qty, toFa } from "@/lib/format";
import { toGregorian, toJalali } from "@/lib/jalali";
import { cn } from "@/lib/utils";

import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type BiRange = "this_year" | "this_month" | "this_week";

const TEHRAN_OFFSET_MS = 210 * 60_000;

function tehranDateStart(gy: number, gm0: number, gd: number): Date {
  return new Date(Date.UTC(gy, gm0, gd) - TEHRAN_OFFSET_MS);
}

function tehranDateEnd(gy: number, gm0: number, gd: number): Date {
  return new Date(Date.UTC(gy, gm0, gd) - TEHRAN_OFFSET_MS + 86_400_000 - 1);
}

function rangeDates(range: BiRange): { startDate: string; endDate: string } {
  const now = new Date();
  const tehranWall = new Date(now.getTime() + TEHRAN_OFFSET_MS);
  const ty = tehranWall.getUTCFullYear();
  const tm0 = tehranWall.getUTCMonth();
  const td = tehranWall.getUTCDate();
  const end = tehranDateEnd(ty, tm0, td);

  if (range === "this_week") {
    const back = (tehranWall.getUTCDay() + 1) % 7;
    const startWall = new Date(Date.UTC(ty, tm0, td - back));
    return {
      startDate: tehranDateStart(
        startWall.getUTCFullYear(),
        startWall.getUTCMonth(),
        startWall.getUTCDate(),
      ).toISOString(),
      endDate: end.toISOString(),
    };
  }

  const { jy, jm } = toJalali(new Date(ty, tm0, td));
  const startGreg =
    range === "this_month" ? toGregorian(jy, jm, 1) : toGregorian(jy, 1, 1);

  return {
    startDate: tehranDateStart(
      startGreg.getFullYear(),
      startGreg.getMonth(),
      startGreg.getDate(),
    ).toISOString(),
    endDate: end.toISOString(),
  };
}

function isForbiddenQueryError(err: unknown): boolean {
  return (err as { status?: number } | null)?.status === 403;
}

function QueryCardBodyFallback({
  isLoading,
  isError,
  error,
  onRetry,
}: {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div className="mt-4 text-xs text-muted-foreground">
        در حال بارگذاری...
      </div>
    );
  }
  if (isError) {
    const forbidden = isForbiddenQueryError(error);
    return (
      <div className="mt-4 space-y-2">
        <div className="text-xs font-semibold text-destructive">
          {forbidden ? "عدم دسترسی (۴۰۳)" : "خطا در دریافت اطلاعات"}
        </div>
        {!forbidden && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="h-7 text-xs"
          >
            تلاش مجدد
          </Button>
        )}
      </div>
    );
  }
  return null;
}

export default function BiDashboardPage() {
  const canView = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER"));
  const [range, setRange] = React.useState<BiRange>("this_year");
  const dates = React.useMemo(() => rangeDates(range), [range]);

  const metricsQ = useQuery({
    queryKey: ["bi-metrics", dates],
    queryFn: () => getBiExecutiveMetrics(dates),
    enabled: canView,
  });

  const salesQ = useQuery({
    queryKey: ["bi-sales", dates],
    queryFn: () => getPeriodicSales({ ...dates, page: 1, limit: 1 }),
    enabled: canView,
  });

  const profitQ = useQuery({
    queryKey: ["bi-profit", dates],
    queryFn: () => getPeriodicProfit({ ...dates, page: 1, limit: 1 }),
    enabled: canView,
  });

  const byCategoryQ = useQuery({
    queryKey: ["bi-by-category", dates],
    queryFn: () => getSalesByCategory(dates),
    enabled: canView,
  });

  const inventoryQ = useQuery({
    queryKey: ["bi-inventory"],
    queryFn: getInventoryValuationSummary,
    enabled: canView,
  });

  if (!canView) {
    return (
      <div className="flex flex-col gap-6 p-6" dir="rtl">
        <PageHeader
          title="هوش تجاری و داشبورد تصمیم‌گیری مدیران (Executive BI)"
          description="شاخص‌های کلیدی عملکرد (KPIs)، تحلیل حاشیه سود، بازدهی تولید، گردش انبار و هوش مالی کاردو ERP"
          icon={BarChart3}
        />
        <Card className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
          <ShieldAlert className="size-5 shrink-0 text-amber-600" />
          <span>
            دسترسی به داشبورد هوش تجاری تنها برای مدیران ارشد (ADMIN / MANAGER) مجاز است.
          </span>
        </Card>
      </div>
    );
  }

  const allLoading =
    metricsQ.isLoading &&
    salesQ.isLoading &&
    profitQ.isLoading &&
    byCategoryQ.isLoading &&
    inventoryQ.isLoading;

  const isFetching =
    metricsQ.isFetching ||
    salesQ.isFetching ||
    profitQ.isFetching ||
    byCategoryQ.isFetching ||
    inventoryQ.isFetching;

  const allFailed =
    metricsQ.isError &&
    salesQ.isError &&
    profitQ.isError &&
    byCategoryQ.isError &&
    inventoryQ.isError;

  const refetchAll = () => {
    metricsQ.refetch();
    salesQ.refetch();
    profitQ.refetch();
    byCategoryQ.refetch();
    inventoryQ.refetch();
  };

  const metrics = metricsQ.data;
  const sales = salesQ.data;
  const profit = profitQ.data;
  const categories = byCategoryQ.data?.categories ?? [];
  const inventory = inventoryQ.data;

  const hasSalesData = !salesQ.isLoading && !salesQ.isError && Boolean(sales);
  const periodRevenue = hasSalesData ? (sales?.summary.netAmount ?? 0) : null;
  const hasPayrollData = metrics
    ? (metrics.payrollMeta ? metrics.payrollMeta.hasData : metrics.payrollExpense > 0)
    : false;
  const payrollRatio =
    metrics && hasPayrollData && periodRevenue !== null && periodRevenue > 0
      ? Number(((metrics.payrollExpense / periodRevenue) * 100).toFixed(1))
      : null;

  const unit = unitLabel();

  return (
    <div className="flex flex-col gap-6 p-6" dir="rtl">
      <PageHeader
        title="هوش تجاری و داشبورد تصمیم‌گیری مدیران (Executive BI)"
        description="شاخص‌های کلیدی عملکرد (KPIs)، تحلیل حاشیه سود، بازدهی تولید، گردش انبار و هوش مالی کاردو ERP"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs">
              {(
                [
                  { id: "this_week", label: "این هفته" },
                  { id: "this_month", label: "این ماه" },
                  { id: "this_year", label: "امسال" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-semibold transition-colors",
                    range === opt.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <Button variant="outline" onClick={refetchAll} className="gap-2">
              <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
              به‌روزرسانی آنی شاخص‌ها
            </Button>
          </div>
        }
      />

      {allLoading ? (
        <LoadingState label="در حال دریافت شاخص‌های واقعی هوش تجاری..." />
      ) : allFailed ? (
        <ErrorState
          error={metricsQ.error ?? salesQ.error}
          onRetry={refetchAll}
        />
      ) : (
        <>
          {(metricsQ.isError ||
            salesQ.isError ||
            profitQ.isError ||
            byCategoryQ.isError ||
            inventoryQ.isError) && (
            <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
              <span>دریافت بخشی از داده‌های تحلیلی با خطا مواجه شد.</span>
              <Button variant="outline" size="sm" onClick={refetchAll} className="h-7 text-xs">
                تلاش مجدد
              </Button>
            </div>
          )}

          {/* ردیف ۱: کارت‌های کلیدی عملکرد مالی و سودآوری */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="flex flex-col justify-between p-5 bg-gradient-to-br from-card to-blue-500/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  فروش خالص دوره ({unit})
                </span>
                <div className="rounded-xl bg-blue-500/10 p-2 text-blue-600">
                  <TrendingUp className="size-5" />
                </div>
              </div>
              {salesQ.isLoading || salesQ.isError || !sales ? (
                <QueryCardBodyFallback
                  isLoading={salesQ.isLoading}
                  isError={salesQ.isError}
                  error={salesQ.error}
                  onRetry={() => salesQ.refetch()}
                />
              ) : (
                <div className="mt-4">
                  <div className="text-2xl font-bold tabular-nums">
                    {money(sales.summary.netAmount)}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-600 font-semibold">
                    <ArrowUpRight className="size-3.5" />
                    <span>
                      {`${toFa(sales.summary.invoiceCount)} فاکتور · ${toFa(sales.summary.returnCount)} مرجوعی`}
                    </span>
                  </div>
                </div>
              )}
            </Card>

            <Card className="flex flex-col justify-between p-5 bg-gradient-to-br from-card to-emerald-500/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  سود ناخالص واقعی کالا ({unit})
                </span>
                <div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-600">
                  <Wallet className="size-5" />
                </div>
              </div>
              {profitQ.isLoading || profitQ.isError || !profit ? (
                <QueryCardBodyFallback
                  isLoading={profitQ.isLoading}
                  isError={profitQ.isError}
                  error={profitQ.error}
                  onRetry={() => profitQ.refetch()}
                />
              ) : (
                <div className="mt-4">
                  <div className="text-2xl font-bold text-emerald-600 tabular-nums">
                    {money(profit.summary.grossProfit)}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <span>حاشیه سود واقعی: </span>
                    <strong className="text-emerald-700 font-mono">
                      {`٪${toFa(profit.summary.profitMarginPercent)}`}
                    </strong>
                  </div>
                </div>
              )}
            </Card>

            <Card className="flex flex-col justify-between p-5 bg-gradient-to-br from-card to-indigo-500/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  میانگین هر فاکتور ({unit})
                </span>
                <div className="rounded-xl bg-indigo-500/10 p-2 text-indigo-600">
                  <BarChart3 className="size-5" />
                </div>
              </div>
              {salesQ.isLoading || salesQ.isError || !sales ? (
                <QueryCardBodyFallback
                  isLoading={salesQ.isLoading}
                  isError={salesQ.isError}
                  error={salesQ.error}
                  onRetry={() => salesQ.refetch()}
                />
              ) : (
                <div className="mt-4">
                  <div className="text-2xl font-bold tabular-nums">
                    {money(sales.summary.averageInvoiceAmount)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    برگشت از فروش دوره:{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {`${money(sales.summary.returnsAmount)} ${unit}`}
                    </span>
                  </div>
                </div>
              )}
            </Card>

            <Card className="flex flex-col justify-between p-5 bg-gradient-to-br from-card to-amber-500/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  وضعیت موجودی انبار
                </span>
                <div className="rounded-xl bg-amber-500/10 p-2 text-amber-600">
                  <Boxes className="size-5" />
                </div>
              </div>
              {inventoryQ.isLoading || inventoryQ.isError || !inventory ? (
                <QueryCardBodyFallback
                  isLoading={inventoryQ.isLoading}
                  isError={inventoryQ.isError}
                  error={inventoryQ.error}
                  onRetry={() => inventoryQ.refetch()}
                />
              ) : (
                <div className="mt-4">
                  <div className="text-2xl font-bold tabular-nums">
                    {qty(inventory.totalQuantity)}{" "}
                    <span className="text-xs font-normal text-muted-foreground">واحد</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {`${toFa(inventory.uniqueProductCount)} کالای موجود · ${toFa(inventory.lowStockCount)} قلم زیر حد سفارش`}
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* ردیف ۲: عملکرد زنجیره تولید، خدمات پس از فروش و منابع انسانی */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* کارت بهره‌وری خطوط تولید */}
            <Card className="p-5">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Factory className="size-4 text-primary" />
                  بهره‌وری و تحقق برنامه ساخت (MRP)
                </h3>
                {metrics && !metricsQ.isError && !metricsQ.isLoading ? (
                  <Badge className="bg-primary/10 text-primary font-mono text-xs">
                    {metrics.productionFulfillmentRate != null
                      ? `٪${toFa(metrics.productionFulfillmentRate)}`
                      : "بدون داده"}
                  </Badge>
                ) : null}
              </div>

              {metricsQ.isLoading || metricsQ.isError || !metrics ? (
                <QueryCardBodyFallback
                  isLoading={metricsQ.isLoading}
                  isError={metricsQ.isError}
                  error={metricsQ.error}
                  onRetry={() => metricsQ.refetch()}
                />
              ) : (
                <div className="mt-4 flex flex-col gap-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">کل دستورات کار تولید:</span>
                    <span className="font-bold">
                      {`${toFa(metrics.prodOrdersCount)} سفارش`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">کالاهای فعال کاتالوگ:</span>
                    <span className="font-bold">
                      {`${toFa(metrics.productsCount)} کالا در ${toFa(metrics.categoriesCount)} دسته`}
                    </span>
                  </div>

                  {/* نوار پیشرفت */}
                  <div className="mt-2 flex flex-col gap-1.5">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>نرخ تکمیل سفارشات تولید</span>
                      <span className="font-mono">
                        {metrics.productionFulfillmentRate != null
                          ? `٪${toFa(metrics.productionFulfillmentRate)}`
                          : "بدون داده"}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.max(0, metrics.productionFulfillmentRate ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="pt-2 border-t border-border/60 flex items-center justify-between">
                    <span className="text-muted-foreground">گردش سالانه موجودی (واقعی):</span>
                    <span className="font-bold font-mono">
                      {metrics.inventoryTurnoverRatio !== null &&
                      metrics.inventoryTurnoverRatio !== undefined
                        ? `${toFa(metrics.inventoryTurnoverRatio)}×`
                        : "اطلاعات کافی نیست"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">نرخ بازگشت مشتریان دوره:</span>
                    <span className="font-bold font-mono">
                      {metrics.customerRetentionRate !== null &&
                      metrics.customerRetentionRate !== undefined
                        ? `٪${toFa(metrics.customerRetentionRate)}`
                        : "اطلاعات کافی نیست"}
                    </span>
                  </div>
                </div>
              )}
            </Card>

            {/* کارت خدمات، تعمیرگاه و درآمد پشتیبانی */}
            <Card className="p-5">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Wrench className="size-4 text-amber-600" />
                  خدمات پس از فروش و تعمیرگاه
                </h3>
                {metrics && !metricsQ.isError && !metricsQ.isLoading ? (
                  <Badge variant="outline" className="text-xs">
                    {`${toFa(metrics.repairOrdersCount)} پذیرش فعال/تحویلی`}
                  </Badge>
                ) : null}
              </div>

              {metricsQ.isLoading || metricsQ.isError || !metrics ? (
                <QueryCardBodyFallback
                  isLoading={metricsQ.isLoading}
                  isError={metricsQ.isError}
                  error={metricsQ.error}
                  onRetry={() => metricsQ.refetch()}
                />
              ) : (
                <div className="mt-4 flex flex-col gap-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">درآمد تحقق‌یافته (تحویل‌شده) ({unit}):</span>
                    <span className="font-bold text-amber-600 font-mono">
                      {money(metrics.repairRevenue)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">برآورد پرونده‌های در جریان / آماده ({unit}):</span>
                    <span className="font-bold font-mono">
                      {money(metrics.repairEstimatedRevenue ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">میانگین پرونده تحویل‌شده:</span>
                    <span className="font-bold font-mono">
                      {(metrics.repairCompletedCount ?? 0) > 0
                        ? `${money(Math.round(metrics.repairRevenue / (metrics.repairCompletedCount ?? 1)))} ${unit}`
                        : "اطلاعات کافی نیست"}
                    </span>
                  </div>
                  <div className="mt-1 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
                    پرونده‌های لغوشده از درآمد و تعداد پذیرش تعمیرگاه حذف شده‌اند.
                  </div>
                </div>
              )}
            </Card>

            {/* کارت حقوق و دستمزد و کل فروش تجمعی */}
            <Card className="p-5">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Users className="size-4 text-indigo-600" />
                  هزینه منابع انسانی و فروش دوره
                </h3>
                {metrics && !metricsQ.isError && !metricsQ.isLoading ? (
                  <Badge variant="outline" className="text-xs font-mono">
                    {salesQ.isLoading
                      ? "در حال بارگذاری..."
                      : salesQ.isError
                        ? isForbiddenQueryError(salesQ.error)
                          ? "عدم دسترسی (۴۰۳)"
                          : "خطا در فروش"
                        : payrollRatio !== null
                          ? `٪${toFa(payrollRatio)}`
                          : "اطلاعات کافی نیست"}
                  </Badge>
                ) : null}
              </div>

              {metricsQ.isLoading || metricsQ.isError || !metrics ? (
                <QueryCardBodyFallback
                  isLoading={metricsQ.isLoading}
                  isError={metricsQ.isError}
                  error={metricsQ.error}
                  onRetry={() => metricsQ.refetch()}
                />
              ) : (
                <div className="mt-4 flex flex-col gap-3 text-xs">
                  {metrics.payrollMeta?.isProrated ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">هزینه حقوق ماهانه ثبت‌شده ({unit}):</span>
                        <span className="font-bold font-mono">
                          {money(metrics.payrollMeta.registeredExpense)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">
                          هزینه حقوق برآوردی بازه ({toFa(metrics.payrollMeta.calculatedDays)} روز):
                        </span>
                        <span className="font-bold text-indigo-600 font-mono">
                          {money(metrics.payrollMeta.periodExpense)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">هزینه حقوق بازه انتخابی ({unit}):</span>
                      <span className="font-bold font-mono">
                        {hasPayrollData ? money(metrics.payrollExpense) : "اطلاعات کافی نیست"}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">نسبت حقوق به فروش خالص بازه:</span>
                    {salesQ.isLoading ? (
                      <span className="text-muted-foreground">در حال بارگذاری...</span>
                    ) : salesQ.isError ? (
                      <span className="flex items-center gap-1.5 text-destructive font-semibold">
                        <span>
                          {isForbiddenQueryError(salesQ.error)
                            ? "عدم دسترسی (۴۰۳)"
                            : "خطا در دریافت فروش"}
                        </span>
                        {!isForbiddenQueryError(salesQ.error) && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => salesQ.refetch()}
                            className="h-6 px-2 text-[11px]"
                          >
                            تلاش مجدد
                          </Button>
                        )}
                      </span>
                    ) : (
                      <span className="font-bold text-indigo-600 font-mono">
                        {payrollRatio !== null ? `٪${toFa(payrollRatio)}` : "اطلاعات کافی نیست"}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">فروش خالص همین بازه ({unit}):</span>
                    <span className="font-bold font-mono">
                      {`${money(metrics.totalRevenue)} (${toFa(metrics.invoiceCount)} فاکتور)`}
                    </span>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* ردیف ۳: سهم واقعی فروش به تفکیک دسته‌بندی مشتریان */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Layers className="size-4 text-primary" />
                سهم واقعی فروش به تفکیک دسته‌بندی مشتریان
              </h3>
              {byCategoryQ.data && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  جمع فروش دوره: {money(byCategoryQ.data.summary.totalSales)} {unit}
                </span>
              )}
            </div>

            {byCategoryQ.isLoading ? (
              <LoadingState label="در حال دریافت سهم دسته‌بندی‌ها..." className="py-8" />
            ) : byCategoryQ.isError ? (
              <ErrorState
                error={byCategoryQ.error}
                onRetry={() => byCategoryQ.refetch()}
              />
            ) : categories.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-xs text-muted-foreground">
                در این بازه زمانی، فروشی برای محاسبه سهم دسته‌بندی‌ها ثبت نشده است.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {categories.map((cat) => (
                  <div
                    key={cat.categoryId ?? "uncategorized"}
                    className="rounded-xl border p-4 bg-muted/20 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.categoryName}
                      </span>
                      <Badge variant="outline" className="font-mono">
                        ٪{toFa(cat.sharePercent)}
                      </Badge>
                    </div>
                    <div className="text-lg font-bold text-primary tabular-nums">
                      {money(cat.totalAmount)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">{unit}</span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>{toFa(cat.invoiceCount)} فاکتور</span>
                      <span>سود: {money(cat.totalProfit)} {unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
