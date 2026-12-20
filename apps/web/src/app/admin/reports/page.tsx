"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Calendar, BarChart3, ExternalLink, Filter, TrendingUp, X } from "lucide-react";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";

import { WorkshopReport } from "./_components/workshop-report";
import { UnifiedOperationsReport } from "./unified-operations-report";
import { getUnifiedOperationalReport } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  JalaliDateRangePicker,
  computeJalaliPresetRange,
  type JalaliDateRange,
} from "@/components/jalali-date-range-picker";
import { toIsoLocalDate } from "@/lib/jalali";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  bounceSayadCheque,
  clearSayadCheque,
  depositSayadCheque,
  getChequesReport,
  getDebtors,
  getLowStock,
  getSuspiciousPrices,
  getPeriodicProfit,
  getPeriodicSales,
  getProductPerformance,
  getSalesByCategory,
  getSellerPerformance,
  getTreasuryAccounts,
} from "@/lib/api";
import { faDate, faToEn, money, qty, toFa } from "@/lib/format";
import { fromDisplay } from "@/lib/currency";
import { hasPermission } from "@/lib/permissions";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";

import {
  CHART_COLOR,
  ExportButton,
  NoData,
  Pagination,
  StickyTotal,
  DrillCard,
  SummaryCard,
  faDayLabel,
  sum,
  t,
} from "./_components/shared";

/**
 * مقدارِ یک کارت وقتی کوئری هنوز نیامده یا خطا خورده.
 *
 * بدون این، کارت‌ها موقعِ بارگذاری «۰» نشان می‌دادند — و صفرِ دروغ بدتر از سه
 * نقطه است: مدیر یک لحظه فکر می‌کند امروز هیچ فروشی نبوده.
 */
function kpi(
  q: { isLoading: boolean; isError: boolean },
  read: () => string,
): string {
  if (q.isLoading) return "…";
  if (q.isError) return "—";
  try {
    return read();
  } catch {
    return "—";
  }
}

const CHEQUE_STATUS_LABELS: Record<string, string> = {
  IN_HAND: "نزد ما",
  DEPOSITED: "به بانک ارائه شده",
  CASHED: "وصول شده",
  BOUNCED: "برگشتی",
};

/** جدول با ردیف جمع چسبیده. */
function ScrollTable({
  children,
  total,
}: {
  children: React.ReactNode;
  total?: { label: string; value: string };
}) {
  return (
    <Card className="relative overflow-hidden p-0">
      <div className="max-h-[420px] overflow-auto">{children}</div>
      {total && <StickyTotal label={total.label} value={total.value} />}
    </Card>
  );
}

function parseOptionalInputNum(raw: string): number | undefined {
  const cleaned = faToEn(raw).trim();
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function isoRangeFromJalali(range: JalaliDateRange): { startDate: string; endDate: string } {
  const todayIso = toIsoLocalDate(new Date());
  const fromStr = range.from || todayIso;
  const toStr = range.to || fromStr;
  const [fy, fm, fd] = fromStr.split("-").map(Number);
  const [ty, tm, td] = toStr.split("-").map(Number);
  const start = new Date(fy, (fm || 1) - 1, fd || 1, 0, 0, 0, 0);
  const end = new Date(ty, (tm || 1) - 1, td || 1, 23, 59, 59, 999);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

export default function ReportsPage() {
  const canManage = useAuthStore((st) => st.hasRole("ADMIN", "MANAGER"));
  const canViewTreasury = useAuthStore(
    (st) =>
      st.hasRole("ADMIN") ||
      (st.user ? hasPermission(st.user, "treasury:view") : st.hasRole("MANAGER")),
  );
  const canManageTreasury = useAuthStore(
    (st) =>
      st.hasRole("ADMIN") ||
      (st.user ? hasPermission(st.user, "treasury:manage") : st.hasRole("MANAGER")),
  );
  const canViewUnifiedOps = useAuthStore(
    (st) =>
      st.hasRole("ADMIN", "MANAGER") ||
      Boolean(st.user?.permissions?.includes("*")) ||
      Boolean(st.user?.permissions?.includes("reports:view")),
  );
  const [tab, setTab] = React.useState(() => (canManage ? "overview" : "unified_ops"));
  React.useEffect(() => {
    if (!canManage && canViewUnifiedOps && tab !== "unified_ops") {
      setTab("unified_ops");
    }
  }, [canManage, canViewUnifiedOps, tab]);
  const [dateRange, setDateRange] = React.useState<JalaliDateRange>(() =>
    computeJalaliPresetRange("today"),
  );
  const [page, setPage] = React.useState(1);
  const [chequeStatus, setChequeStatus] = React.useState("UPCOMING");
  const [perfType, setPerfType] = React.useState("TOP_SELLING");

  // فیلترهای عددی/آستانه‌ای گزارش‌ها
  const [minProfitInput, setMinProfitInput] = React.useState("");
  const [maxProfitInput, setMaxProfitInput] = React.useState("");
  const [minMarginInput, setMinMarginInput] = React.useState("");
  const [maxMarginInput, setMaxMarginInput] = React.useState("");
  const [minDebtInput, setMinDebtInput] = React.useState("");
  const [overdueOnly, setOverdueOnly] = React.useState(false);
  const [minShortageInput, setMinShortageInput] = React.useState("");
  const [minRatioInput, setMinRatioInput] = React.useState("");
  const [maxRatioInput, setMaxRatioInput] = React.useState("");

  const profitFilters = React.useMemo(
    () => ({
      minProfit: (() => {
        const n = parseOptionalInputNum(minProfitInput);
        return n !== undefined ? fromDisplay(n) : undefined;
      })(),
      maxProfit: (() => {
        const n = parseOptionalInputNum(maxProfitInput);
        return n !== undefined ? fromDisplay(n) : undefined;
      })(),
      minMargin: parseOptionalInputNum(minMarginInput),
      maxMargin: parseOptionalInputNum(maxMarginInput),
    }),
    [minProfitInput, maxProfitInput, minMarginInput, maxMarginInput],
  );
  const debtorFilters = React.useMemo(
    () => ({
      minDebt: (() => {
        const n = parseOptionalInputNum(minDebtInput);
        return n !== undefined ? fromDisplay(n) : undefined;
      })(),
      overdueOnly: overdueOnly || undefined,
    }),
    [minDebtInput, overdueOnly],
  );
  const lowStockFilters = React.useMemo(
    () => ({
      minShortage: parseOptionalInputNum(minShortageInput),
    }),
    [minShortageInput],
  );
  const suspiciousFilters = React.useMemo(
    () => ({
      minRatio: parseOptionalInputNum(minRatioInput),
      maxRatio: parseOptionalInputNum(maxRatioInput),
    }),
    [minRatioInput, maxRatioInput],
  );

  // فیلترها عوض شد → صفحه به ۱ برمی‌گردد؛ با reset-in-render، نه effect.
  const filterKey = JSON.stringify({
    tab,
    dateRange,
    chequeStatus,
    perfType,
    profitFilters,
    debtorFilters,
    lowStockFilters,
    suspiciousFilters,
  });
  const [prevFilterKey, setPrevFilterKey] = React.useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }

  const dates = React.useMemo(() => isoRangeFromJalali(dateRange), [dateRange]);
  const widen = () => setDateRange(computeJalaliPresetRange("this_month"));
  const limit = 15;

  const sales = useQuery({
    queryKey: ["rep", "sales", dates, page],
    queryFn: () => getPeriodicSales({ ...dates, page, limit }),
    enabled: canManage && (tab === "sales" || tab === "overview"),
  });
  const profit = useQuery({
    queryKey: ["rep", "profit", dates, profitFilters, page],
    queryFn: () => getPeriodicProfit({ ...dates, ...profitFilters, page, limit }),
    enabled: canManage && (tab === "profit" || tab === "overview"),
  });
  const debtors = useQuery({
    queryKey: ["rep", "debtors", debtorFilters, page],
    queryFn: () => getDebtors({ ...debtorFilters, page, limit }),
    enabled: canManage && (tab === "debtors" || tab === "overview"),
  });
  const cheques = useQuery({
    queryKey: ["rep", "cheques", chequeStatus, page],
    queryFn: () => getChequesReport({ status: chequeStatus, page, limit }),
    enabled: canManage && (tab === "cheques" || tab === "overview"),
  });

  /*
   * چرخه‌ی چک.
   *
   * وضعیتِ چک پول جابه‌جا می‌کند: برگشت، بدهیِ مشتری را برمی‌گرداند. پس فقط مدیر
   * می‌بیندش، و بعد از هر عمل مانده‌ی مشتری و مطالبات هم باید تازه شوند — نه فقط
   * خودِ فهرستِ چک‌ها.
   */
  const qc = useQueryClient();

  const treasuryAccounts = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
    enabled: tab === "cheques" && canViewTreasury,
  });

  const [chequeAccountModal, setChequeAccountModal] = React.useState<{
    mode: "deposit" | "clear";
    cheque: {
      id: string;
      number: string;
      amount: number;
      status: string;
      source?: string;
      chequeType?: string;
    };
    targetAccountId: string;
  } | null>(null);

  const afterChequeAction = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ["rep"] });
    qc.invalidateQueries({ queryKey: ["customer"] });
    qc.invalidateQueries({ queryKey: ["statement"] });
    qc.invalidateQueries({ queryKey: ["sayad-cheques"] });
    qc.invalidateQueries({ queryKey: ["cheque-analytics"] });
    qc.invalidateQueries({ queryKey: ["treasury-accounts"] });
  };

  const onError = (e: unknown) =>
    toast.error(
      e instanceof ApiException ? e.message : "ثبت وضعیت چک ناموفق بود",
    );

  const deposit = useMutation({
    mutationFn: (v: { id: string; targetAccountId: string }) =>
      depositSayadCheque(v.id, { targetAccountId: v.targetAccountId }),
    onSuccess: () => {
      setChequeAccountModal(null);
      afterChequeAction("چک به بانک سپرده شد");
    },
    onError,
  });

  const cash = useMutation({
    mutationFn: (v: { id: string; targetAccountId?: string }) =>
      clearSayadCheque(v.id, { targetAccountId: v.targetAccountId }),
    onSuccess: () => {
      setChequeAccountModal(null);
      afterChequeAction("چک وصول شد و موجودی حساب به‌روزرسانی شد");
    },
    onError,
  });

  const bounce = useMutation({
    mutationFn: (v: { id: string; bounceReason: string }) =>
      bounceSayadCheque(v.id, { bounceReason: v.bounceReason }),
    onSuccess: () => afterChequeAction("چک برگشتی ثبت شد — بدهی مشتری برگشت"),
    onError,
  });

  const chequeBusy = deposit.isPending || cash.isPending || bounce.isPending;
  const overviewTopProduct = useQuery({
    queryKey: ["rep", "products", "TOP_SELLING", dates, 1, "overview"],
    queryFn: () =>
      getProductPerformance({ ...dates, type: "TOP_SELLING", page: 1, limit: 1 }),
    enabled: canManage && tab === "overview",
  });
  const products = useQuery({
    queryKey: ["rep", "products", perfType, dates, page],
    queryFn: () =>
      getProductPerformance({ ...dates, type: perfType, page, limit }),
    enabled: canManage && tab === "products",
  });
  const lowStock = useQuery({
    queryKey: ["rep", "low-stock", lowStockFilters, page],
    queryFn: () => getLowStock({ ...lowStockFilters, page, limit }),
    enabled: canManage && (tab === "low-stock" || tab === "overview"),
  });
  const suspicious = useQuery({
    queryKey: ["rep", "suspicious-prices", suspiciousFilters, page],
    queryFn: () => getSuspiciousPrices({ ...suspiciousFilters, page, limit }),
    enabled: canManage && tab === "suspicious-prices",
  });
  const sellers = useQuery({
    queryKey: ["rep", "sellers", dates, page],
    queryFn: () => getSellerPerformance({ ...dates, page, limit }),
    enabled: canManage && (tab === "sellers" || tab === "overview"),
  });
  const byCategory = useQuery({
    queryKey: ["rep", "by-category", dates],
    queryFn: () => getSalesByCategory(dates),
    enabled: canManage && tab === "categories",
  });

  const timeBased =
    tab !== "debtors" &&
    tab !== "cheques" &&
    tab !== "low-stock" &&
    tab !== "suspicious-prices";

  const isProposed = useKardoDesignMode() === "proposed";

  if (!canManage && !canViewUnifiedOps) {
    return (
      <div className="space-y-6" dir="rtl">
        <PageHeader
          title="گزارش‌ها"
          description="مشاهدهٔ گزارش‌های عملیاتی و مدیریتی"
          icon={BarChart3}
        />
        <Card className="border-rose-500/30 bg-rose-500/5">
          <CardContent className="p-6 text-sm font-medium text-rose-700 dark:text-rose-300">
            دسترسی به بخش گزارش‌ها مجاز نیست. برای مشاهدهٔ گزارش عملکرد و کیفیت، مجوز{" "}
            <code className="font-mono text-xs">reports:view</code> یا نقش مدیریتی لازم است.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="گزارش‌ها"
        description={
          canManage
            ? "فروش، سود، مطالبات، چک، موجودی و عملکرد فروشندگان"
            : "عملکرد، کیفیت، SLA کارتابل و انطباق ابلاغ‌ها"
        }
        icon={BarChart3}
        actions={
          canManage && isProposed ? (
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs font-semibold">
              <Link href="/admin/bi">
                <TrendingUp className="size-3.5 text-primary" />
                <span>داشبورد هوش تجاری (BI)</span>
                <ExternalLink className="size-3" />
              </Link>
            </Button>
          ) : undefined
        }
      />

      {/* بازه‌ی تاریخ شمسی تعاملی */}
      {timeBased && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Calendar className="size-4 text-muted-foreground" />
              بازه‌ی گزارش (شمسی)
            </span>
            <JalaliDateRangePicker
              from={dateRange.from}
              to={dateRange.to}
              onChange={(next) =>
                setDateRange(next.from || next.to ? next : computeJalaliPresetRange("today"))
              }
              className="min-w-[260px]"
            />
          </CardContent>
        </Card>
      )}

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex h-auto w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto whitespace-nowrap p-1">
          {canManage && (
            <>
              <TabsTrigger value="overview" className="shrink-0 whitespace-nowrap py-2 text-xs font-semibold">
                یک نگاه
              </TabsTrigger>
              <TabsTrigger value="sales" className="shrink-0 whitespace-nowrap py-2 text-xs">
                فروش
              </TabsTrigger>
              <TabsTrigger value="profit" className="shrink-0 whitespace-nowrap py-2 text-xs">
                سود
              </TabsTrigger>
              <TabsTrigger value="categories" className="shrink-0 whitespace-nowrap py-2 text-xs">
                دسته مشتری
              </TabsTrigger>
              <TabsTrigger value="debtors" className="shrink-0 whitespace-nowrap py-2 text-xs">
                بدهکاران
              </TabsTrigger>
              <TabsTrigger value="cheques" className="shrink-0 whitespace-nowrap py-2 text-xs">
                چک‌ها
              </TabsTrigger>
              <TabsTrigger value="products" className="shrink-0 whitespace-nowrap py-2 text-xs">
                پرفروش/راکد
              </TabsTrigger>
              <TabsTrigger value="low-stock" className="shrink-0 whitespace-nowrap py-2 text-xs">
                موجودی زیر حد
              </TabsTrigger>
              <TabsTrigger value="suspicious-prices" className="shrink-0 whitespace-nowrap py-2 text-xs">
                قیمت‌های مشکوک
              </TabsTrigger>
              <TabsTrigger value="sellers" className="shrink-0 whitespace-nowrap py-2 text-xs">
                فروشندگان
              </TabsTrigger>
              <TabsTrigger value="workshop" className="shrink-0 whitespace-nowrap py-2 text-xs">
                کارگاه و CRM
              </TabsTrigger>
            </>
          )}
          {canViewUnifiedOps && (
            <TabsTrigger value="unified_ops" className="shrink-0 whitespace-nowrap py-2 text-xs">
              عملکرد، کیفیت و کارتابل
            </TabsTrigger>
          )}
        </TabsList>
        {canManage && <TabsContent value="workshop"><WorkshopReport dates={dates} /></TabsContent>}
        {canViewUnifiedOps && (
          <TabsContent value="unified_ops">
            <UnifiedOperationsReportTab dates={dates} />
          </TabsContent>
        )}

        {canManage && (
          <>
        {/* ۱ — فروش دوره‌ای */}
        {/* ---------- ۰ — یک نگاه ---------- */}
        <TabsContent value="overview" className="space-y-4">
          {/*
            همه‌ی اعدادِ روز در یک صفحه، و هر کارت یک درِ ورودی.
            تفاوتش با داشبوردِ قدیمی این است که کارت‌ها بن‌بست نیستند: کلیک روی
            هرکدام همان فهرست را با **همین بازه‌ی تاریخِ بالای صفحه** باز می‌کند،
            پس عددی که دیدی و فهرستی که می‌بینی همیشه یکی‌اند.
          */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <DrillCard
              label="فروش خالص"
              value={kpi(sales, () => t(sales.data!.summary.netAmount))}
              hint={
                sales.data
                  ? `${toFa(sales.data.summary.invoiceCount)} فاکتور`
                  : undefined
              }
              onClick={() => setTab("sales")}
            />
            <DrillCard
              label="سود کالا"
              tone="success"
              value={kpi(profit, () => t(profit.data!.summary.grossProfit))}
              hint={
                profit.data
                  ? `حاشیه ٪${toFa(profit.data.summary.profitMarginPercent)}`
                  : undefined
              }
              onClick={() => setTab("profit")}
            />
            <DrillCard
              label="تفاوت فروش مدت‌دار"
              value={kpi(profit, () => t(profit.data!.summary.financeCharge))}
              hint="سودِ چک — جدا از حاشیه‌ی کالا"
              onClick={() => setTab("profit")}
            />
            <DrillCard
              label="میانگین هر فاکتور"
              value={kpi(sales, () =>
                t(sales.data!.summary.averageInvoiceAmount),
              )}
              onClick={() => setTab("sales")}
            />

            <DrillCard
              label="مرجوعی"
              value={kpi(sales, () => t(sales.data!.summary.returnsAmount))}
              hint={
                sales.data
                  ? `${toFa(sales.data.summary.returnCount)} سند`
                  : undefined
              }
              onClick={() => setTab("sales")}
            />
            <DrillCard
              label="بدهی مشتریان"
              tone="warning"
              value={kpi(debtors, () =>
                t(debtors.data!.summary.totalCreditBalance),
              )}
              onClick={() => setTab("debtors")}
            />
            <DrillCard
              label="سررسید گذشته"
              tone={
                !debtors.isLoading && (debtors.data?.summary.overdue ?? 0) > 0
                  ? "danger"
                  : "default"
              }
              value={kpi(debtors, () => t(debtors.data!.summary.overdue))}
              onClick={() => setTab("debtors")}
            />
            <DrillCard
              label="چک در جریان"
              value={kpi(cheques, () => t(cheques.data!.summary.totalAmount))}
              hint={
                cheques.data
                  ? `${toFa(cheques.data.summary.totalCount)} فقره`
                  : undefined
              }
              onClick={() => setTab("cheques")}
            />

            <DrillCard
              label="اقلام زیر حد سفارش"
              tone={
                !lowStock.isLoading &&
                (lowStock.data?.summary.totalLowStockItems ?? 0) > 0
                  ? "warning"
                  : "default"
              }
              value={kpi(lowStock, () =>
                toFa(lowStock.data!.summary.totalLowStockItems),
              )}
              onClick={() => setTab("low-stock")}
            />
            <DrillCard
              label="پرفروش‌ترین"
              value={
                overviewTopProduct.isLoading
                  ? "…"
                  : overviewTopProduct.data?.products.data[0]?.productName ?? "—"
              }
              small
              onClick={() => {
                setPerfType("TOP_SELLING");
                setTab("products");
              }}
            />
            <DrillCard
              label="بدهکارترین مشتری"
              value={
                debtors.isLoading
                  ? "…"
                  : debtors.data?.debtors.data[0]?.customerName ?? "—"
              }
              small
              onClick={() => setTab("debtors")}
            />
            <DrillCard
              label="فروشندگان"
              value={
                sellers.isLoading
                  ? "…"
                  : sellers.data
                    ? `${toFa(sellers.data.sellers.meta.total)} نفر`
                    : "—"
              }
              small
              onClick={() => setTab("sellers")}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            همه‌ی این اعداد بر اساس بازه‌ی انتخاب‌شده‌ی بالای صفحه‌اند. روی هر
            کارت بزنید تا فهرستِ پشتش با همان بازه باز شود.
          </p>
        </TabsContent>

        <TabsContent value="sales" className="space-y-4">
          {sales.isLoading ? (
            <LoadingState />
          ) : sales.isError ? (
            <ErrorState onRetry={() => sales.refetch()} />
          ) : !sales.data?.invoices.data.length ? (
            <NoData onWiden={widen} />
          ) : (
            <>
              <div className="flex justify-end">
                <ExportButton
                  endpoint="/reports/periodic-sales"
                  params={dates}
                  fileName="فروش"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <SummaryCard
                  label="فروش ناخالص"
                  value={t(sales.data.summary.totalAmount)}
                />
                <SummaryCard
                  label="برگشت از فروش"
                  value={t(sales.data.summary.returnsAmount)}
                />
                <SummaryCard
                  label="فروش خالص"
                  value={t(sales.data.summary.netAmount)}
                />
                <SummaryCard
                  label="تعداد فاکتور"
                  value={toFa(sales.data.summary.invoiceCount)}
                />
                <SummaryCard
                  label="تعداد مرجوعی"
                  value={toFa(sales.data.summary.returnCount)}
                />
                <SummaryCard
                  label="میانگین هر فاکتور"
                  value={t(sales.data.summary.averageInvoiceAmount)}
                />
                {/*
                  تفکیکِ سودِ مدت از بهای کالا. تا وقتی صفر است نشان داده نمی‌شود
                  تا کارتِ خالی صفحه را شلوغ نکند.
                */}
                {sales.data.summary.financeCharge > 0 && (
                  <SummaryCard
                    label="تفاوت فروش مدت‌دار"
                    value={t(sales.data.summary.financeCharge)}
                  />
                )}
              </div>

              {sales.data.chartData.length > 1 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">فروش روزانه</CardTitle>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={sales.data.chartData.map((d) => ({
                          ...d,
                          label: faDayLabel(d.date),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" fontSize={12} />
                        <YAxis
                          fontSize={12}
                          tickFormatter={(v) => money(Number(v) / 1_000_000)}
                        />
                        <Tooltip
                          formatter={(v) => [t(Number(v)), "فروش"]}
                          labelFormatter={(l) => `تاریخ: ${l}`}
                        />
                        <Bar
                          dataKey="amount"
                          fill={CHART_COLOR}
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <ScrollTable
                total={{
                  label: "جمع این صفحه",
                  value: t(sum(sales.data.invoices.data.map((i) => i.amount))),
                }}
              >
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>شماره</TableHead>
                      <TableHead>مشتری</TableHead>
                      <TableHead>فروشنده</TableHead>
                      <TableHead>تاریخ</TableHead>
                      <TableHead className="text-start">مبلغ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sales.data.invoices.data.map((i) => (
                      <TableRow key={i.id}>
                        <TableCell className="font-medium tabular-nums">
                          <Link
                            href={`/admin/invoices/${i.id}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            {toFa(i.number)}
                            <ExternalLink className="size-3 opacity-60" />
                          </Link>
                        </TableCell>
                        <TableCell>{i.customerName ?? "نقدی گذری"}</TableCell>
                        <TableCell>{i.sellerName ?? "—"}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {faDate(i.createdAt)}
                        </TableCell>
                        <TableCell className="font-bold tabular-nums">
                          {money(i.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={sales.data.invoices.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۲ — سود */}
        <TabsContent value="profit" className="space-y-4">
          <Card className="p-3">
            <div className="flex flex-wrap items-end gap-2.5 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-muted-foreground self-center me-1">
                <Filter className="size-3.5" />
                فیلتر سود و حاشیه:
              </div>
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">حداقل سود (بالای)</span>
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="مثلاً 0"
                  value={minProfitInput}
                  onChange={(e) => setMinProfitInput(e.target.value)}
                  className="h-8 w-28 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">حداکثر سود (زیر)</span>
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="مثلاً 1000000"
                  value={maxProfitInput}
                  onChange={(e) => setMaxProfitInput(e.target.value)}
                  className="h-8 w-28 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">حداقل حاشیه ٪</span>
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  placeholder="مثلاً 15"
                  value={minMarginInput}
                  onChange={(e) => setMinMarginInput(e.target.value)}
                  className="h-8 w-24 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-muted-foreground">حداکثر حاشیه ٪</span>
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  placeholder="مثلاً 10"
                  value={maxMarginInput}
                  onChange={(e) => setMaxMarginInput(e.target.value)}
                  className="h-8 w-24 text-xs font-mono"
                />
              </label>
              <div className="flex flex-wrap items-center gap-1.5 ms-auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-[11px]"
                  onClick={() => {
                    setMinProfitInput("");
                    setMaxProfitInput("0");
                    setMinMarginInput("");
                    setMaxMarginInput("");
                  }}
                >
                  سود منفی / زیان‌ده
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-[11px]"
                  onClick={() => {
                    setMinProfitInput("");
                    setMaxProfitInput("");
                    setMinMarginInput("");
                    setMaxMarginInput("10");
                  }}
                >
                  حاشیه زیر ۱۰٪
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-[11px]"
                  onClick={() => {
                    setMinProfitInput("");
                    setMaxProfitInput("");
                    setMinMarginInput("25");
                    setMaxMarginInput("");
                  }}
                >
                  حاشیه بالای ۲۵٪
                </Button>
                {(minProfitInput || maxProfitInput || minMarginInput || maxMarginInput) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-[11px] text-muted-foreground"
                    onClick={() => {
                      setMinProfitInput("");
                      setMaxProfitInput("");
                      setMinMarginInput("");
                      setMaxMarginInput("");
                    }}
                  >
                    <X className="size-3.5 me-1" />
                    پاک کردن
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {profit.isLoading ? (
            <LoadingState />
          ) : profit.isError ? (
            <ErrorState onRetry={() => profit.refetch()} />
          ) : !profit.data?.items.data.length ? (
            <NoData onWiden={widen} />
          ) : (
            <>
              <div className="flex justify-end">
                <ExportButton
                  endpoint="/reports/periodic-profit"
                  params={{ ...dates, ...profitFilters }}
                  fileName="سود"
                />
              </div>

              {/*
                حاشیه‌ی کالا و سودِ مدت جدا نشان داده می‌شوند.
                بدونِ تفکیک معلوم نیست پول از خرید و فروشِ قطعه درمی‌آید یا از
                فروشِ مدت‌دار — و آن دو تصمیم‌های کاملاً متفاوتی می‌سازند.
                «فروش کالا» پایه‌ی درصدِ حاشیه است، نه کلِ فاکتور.
              */}
              <div className="grid gap-4 md:grid-cols-4">
                <SummaryCard
                  label="فروش کالا"
                  value={t(profit.data.summary.goodsRevenue)}
                />
                <SummaryCard
                  label="بهای تمام‌شده"
                  value={t(profit.data.summary.totalCost)}
                />
                <SummaryCard
                  label="سود کالا"
                  value={t(profit.data.summary.grossProfit)}
                  tone="success"
                />
                <SummaryCard
                  label="حاشیه سود کالا"
                  value={`٪${toFa(profit.data.summary.profitMarginPercent)}`}
                />
              </div>

              {profit.data.summary.financeCharge > 0 && (
                <div className="grid gap-4 md:grid-cols-3">
                  <SummaryCard
                    label="تفاوت فروش مدت‌دار"
                    value={t(profit.data.summary.financeCharge)}
                  />
                  <SummaryCard
                    label="فروش کل"
                    value={t(profit.data.summary.totalRevenue)}
                  />
                  <SummaryCard
                    label="سود کل"
                    value={t(profit.data.summary.totalProfit)}
                    tone="success"
                  />
                </div>
              )}

              {profit.data.costIsApproximate && (
                <p className="rounded-md border-e-4 border-e-amber-600 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
                  سود کل از قیمت خرید <b>لحظه‌ی فروش</b> محاسبه شده و دقیق است.
                  اما تفکیک به‌ازای کالا ناچار از <b>آخرین</b> قیمت خرید استفاده
                  می‌کند، چون لجر قیمت خرید هر ردیف را جدا نگه نمی‌دارد. برای
                  مقایسه‌ی کالاها خوب است، برای حسابداری نه.
                </p>
              )}

              <ScrollTable
                total={{
                  label: "جمع سود این صفحه",
                  value: t(sum(profit.data.items.data.map((i) => i.profit))),
                }}
              >
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>کالا</TableHead>
                      <TableHead className="text-center">فروش‌رفته</TableHead>
                      <TableHead className="text-start">فروش</TableHead>
                      <TableHead className="text-start">بهای خرید</TableHead>
                      <TableHead className="text-start">سود</TableHead>
                      <TableHead className="text-center">حاشیه</TableHead>
                      <TableHead className="text-center">مسیر سریع</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {profit.data.items.data.map((i) => (
                      <TableRow key={i.productId}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/admin/products?q=${encodeURIComponent(i.sku || i.productName)}`}
                            className="block max-w-[22rem] truncate text-primary hover:underline font-semibold"
                          >
                            {i.productName}
                          </Link>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {toFa(i.sku)}
                          </div>
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {qty(i.quantitySold)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {money(i.totalRevenue)}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {money(i.totalCost)}
                        </TableCell>
                        <TableCell
                          className={`font-bold tabular-nums ${i.profit < 0 ? "text-destructive" : "text-emerald-600"}`}
                        >
                          {money(i.profit)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          ٪{toFa(i.marginPercent)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Link
                            href={`/admin/inventory?q=${encodeURIComponent(i.sku || i.productName)}`}
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            موجودی
                            <ExternalLink className="size-3" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={profit.data.items.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۳ — سهم دسته‌ی مشتری */}
        <TabsContent value="categories" className="space-y-4">
          {byCategory.isLoading ? (
            <LoadingState />
          ) : byCategory.isError ? (
            <ErrorState onRetry={() => byCategory.refetch()} />
          ) : !byCategory.data?.categories.length ? (
            <NoData onWiden={widen} />
          ) : (
            <>
              <div className="flex justify-end">
                <ExportButton
                  endpoint="/reports/sales-by-category"
                  params={dates}
                  fileName="سهم-دسته-مشتری"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-4">
                <SummaryCard
                  label="فروش کل"
                  value={t(byCategory.data.summary.totalSales)}
                />
                <SummaryCard
                  label="فروش دسته‌بندی‌شده"
                  value={t(byCategory.data.summary.categorizedSales)}
                  tone="success"
                />
                <SummaryCard
                  label="فروش بدون دسته"
                  value={t(byCategory.data.summary.uncategorizedSales)}
                  tone={
                    byCategory.data.summary.uncategorizedSales > 0
                      ? "warning"
                      : "default"
                  }
                />
                <SummaryCard
                  label="پرفروش‌ترین دسته"
                  value={byCategory.data.summary.topCategory?.name ?? "—"}
                />
              </div>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    سهم هر دسته از فروش
                  </CardTitle>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={byCategory.data.categories}
                      layout="vertical"
                      margin={{ left: 8, right: 16 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis
                        type="number"
                        fontSize={12}
                        tickFormatter={(v) => `٪${toFa(Number(v))}`}
                      />
                      <YAxis
                        type="category"
                        dataKey="categoryName"
                        width={110}
                        fontSize={12}
                      />
                      <Tooltip
                        formatter={(v) => [
                          `٪${toFa(Number(v))}`,
                          "سهم از فروش",
                        ]}
                        labelFormatter={(l) => `دسته: ${l}`}
                      />
                      <Bar dataKey="sharePercent" radius={[0, 4, 4, 0]}>
                        {byCategory.data.categories.map((c) => (
                          <Cell key={c.categoryId ?? "none"} fill={c.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <ScrollTable
                total={{
                  label: "جمع فروش",
                  value: t(
                    sum(byCategory.data.categories.map((c) => c.totalAmount)),
                  ),
                }}
              >
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>دسته</TableHead>
                      <TableHead className="text-center">فاکتور</TableHead>
                      <TableHead className="text-start">فروش</TableHead>
                      <TableHead className="text-start">سود</TableHead>
                      <TableHead>سهم از فروش</TableHead>
                      <TableHead className="text-start">
                        میانگین فاکتور
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byCategory.data.categories.map((c) => (
                      <TableRow key={c.categoryId ?? "none"}>
                        <TableCell className="font-bold">
                          <span className="flex items-center gap-2">
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: c.color }}
                            />
                            {c.categoryName}
                          </span>
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {toFa(c.invoiceCount)}
                        </TableCell>
                        <TableCell className="font-bold tabular-nums">
                          {money(c.totalAmount)}
                        </TableCell>
                        <TableCell className="tabular-nums text-emerald-600">
                          {money(c.totalProfit)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, c.sharePercent)}%`,
                                  backgroundColor: c.color,
                                }}
                              />
                            </div>
                            <span className="text-xs tabular-nums">
                              ٪{toFa(c.sharePercent)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {money(c.averageInvoiceAmount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>
            </>
          )}
        </TabsContent>

        {/* ۴ — بدهکاران */}
        <TabsContent value="debtors" className="space-y-4">
          <Card className="p-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                <Filter className="size-3.5" />
                فیلتر بدهکاران:
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">حداقل بدهی:</span>
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="مثلاً 10000000"
                  value={minDebtInput}
                  onChange={(e) => setMinDebtInput(e.target.value)}
                  className="h-8 w-36 text-xs font-mono"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={overdueOnly}
                  onCheckedChange={(checked) => setOverdueOnly(Boolean(checked))}
                />
                <span>فقط دارای بدهی معوق</span>
              </label>
              {(minDebtInput || overdueOnly) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-[11px] text-muted-foreground ms-auto"
                  onClick={() => {
                    setMinDebtInput("");
                    setOverdueOnly(false);
                  }}
                >
                  <X className="size-3.5 me-1" />
                  پاک کردن
                </Button>
              )}
            </div>
          </Card>

          {debtors.isLoading ? (
            <LoadingState />
          ) : debtors.isError ? (
            <ErrorState onRetry={() => debtors.refetch()} />
          ) : !debtors.data?.debtors.data.length ? (
            <NoData />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-4 text-sm">
                  <span>
                    بدهکاران:{" "}
                    <b className="tabular-nums">
                      {toFa(debtors.data.summary.totalDebtors)}
                    </b>{" "}
                    نفر
                  </span>
                  <span>
                    مانده‌ی کل:{" "}
                    <b className="tabular-nums text-amber-600">
                      {t(debtors.data.summary.totalCreditBalance)}
                    </b>
                  </span>
                </div>
                <ExportButton
                  endpoint="/reports/debtors"
                  params={debtorFilters}
                  fileName="بدهکاران"
                />
              </div>

              {/* سن بدهی — تفکیک مانده به جاری / سررسید امروز / معوق */}
              <div className="grid gap-4 md:grid-cols-3">
                <SummaryCard
                  label="جاری (سررسید نرسیده)"
                  value={t(debtors.data.summary.current)}
                />
                <SummaryCard
                  label="سررسید امروز"
                  value={t(debtors.data.summary.dueToday)}
                  tone="warning"
                />
                <SummaryCard
                  label="معوق (گذشته از سررسید)"
                  value={t(debtors.data.summary.overdue)}
                  tone={
                    debtors.data.summary.overdue > 0 ? "warning" : "default"
                  }
                />
              </div>
              {!!(debtors.data.summary.accountCredit ?? 0) && (
                <p className="text-xs text-muted-foreground">
                  اعتبار حساب (مرجوعی و پیش‌پرداختِ روی فاکتور ننشسته):{" "}
                  <b className="tabular-nums text-emerald-600 dark:text-emerald-400">
                    {t(debtors.data.summary.accountCredit ?? 0)}
                  </b>{" "}
                  — جمعِ سه سطل + این عدد = مانده‌ی کل.
                </p>
              )}

              <ScrollTable
                total={{
                  label: "جمع این صفحه",
                  value: t(
                    sum(debtors.data.debtors.data.map((d) => d.creditBalance)),
                  ),
                }}
              >
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>مشتری</TableHead>
                      <TableHead>شماره تماس</TableHead>
                      <TableHead>نزدیک‌ترین سررسید</TableHead>
                      <TableHead className="text-start">معوق</TableHead>
                      <TableHead className="text-start">مانده‌ی بدهی</TableHead>
                      <TableHead className="text-center">اقدام سریع</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {debtors.data.debtors.data.map((d) => (
                      <TableRow key={d.customerId}>
                        <TableCell className="font-bold">
                          <Link
                            href={`/admin/customers/${d.customerId}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            {d.customerName}
                            <ExternalLink className="size-3 opacity-60" />
                          </Link>
                        </TableCell>
                        <TableCell className="tabular-nums" dir="ltr">
                          {d.phone ? toFa(d.phone) : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {d.nextDueDate ? faDate(d.nextDueDate) : "—"}
                        </TableCell>
                        {/* معوق ستون جداست، نه یک برچسب کنار مبلغ: مدیر این
                            صفحه را برای پیدا کردن همین ستون باز می‌کند. */}
                        <TableCell className="font-bold tabular-nums">
                          {d.overdue > 0 ? (
                            <span className="text-destructive">
                              {money(d.overdue)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="font-bold tabular-nums text-amber-600">
                          {money(d.creditBalance)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Link
                            href={`/admin/receipts?customerId=${d.customerId}`}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                          >
                            ثبت دریافت
                            <ExternalLink className="size-3" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={debtors.data.debtors.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۴ — چک‌ها */}
        <TabsContent value="cheques" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <Select value={chequeStatus} onValueChange={setChequeStatus}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="UPCOMING">در جریان (سررسید نشده)</SelectItem>
                <SelectItem value="CASHED">وصول‌شده</SelectItem>
                <SelectItem value="BOUNCED">برگشتی</SelectItem>
              </SelectContent>
            </Select>
            <ExportButton
              endpoint="/reports/cheques"
              params={{ status: chequeStatus }}
              fileName="چک‌ها"
            />
          </div>

          {cheques.isLoading ? (
            <LoadingState />
          ) : cheques.isError ? (
            <ErrorState onRetry={() => cheques.refetch()} />
          ) : !cheques.data?.cheques.data.length ? (
            <NoData />
          ) : (
            <>
              <ScrollTable
                total={{
                  label: "جمع این صفحه",
                  value: t(sum(cheques.data.cheques.data.map((c) => c.amount))),
                }}
              >
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>شماره چک</TableHead>
                      <TableHead>بانک</TableHead>
                      <TableHead>صاحب چک</TableHead>
                      <TableHead>سررسید</TableHead>
                      <TableHead>وضعیت</TableHead>
                      <TableHead className="text-start">مبلغ</TableHead>
                      {canManage && (
                        <TableHead className="text-start">عملیات</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cheques.data.cheques.data.map((c) => {
                      const cExt = c as typeof c & {
                        targetAccountId?: string | null;
                        chequeType?: string;
                        source?: string;
                      };
                      const isPayable = cExt.chequeType === "PAYABLE";
                      const isTreasury = cExt.source === "TREASURY";
                      const canClear =
                        c.status === "DEPOSITED" ||
                        (c.status === "BOUNCED" && !isPayable) ||
                        (c.status === "IN_HAND" && (isTreasury || isPayable));
                      return (
                      <TableRow key={c.id}>
                        <TableCell className="font-bold tabular-nums">
                          {toFa(c.number)}
                        </TableCell>
                        <TableCell>{c.bankName ?? "—"}</TableCell>
                        <TableCell>{c.holderName ?? "—"}</TableCell>
                        <TableCell className="tabular-nums text-xs">
                          {faDate(c.dueDate)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              c.status === "BOUNCED" ? "destructive" : "outline"
                            }
                          >
                            {CHEQUE_STATUS_LABELS[c.status] ?? c.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-bold tabular-nums">
                          {money(c.amount)}
                        </TableCell>

                        {canManageTreasury && (
                          <TableCell>
                            {/*
                              فقط عملیاتی که از این وضعیت ممکن است نشان داده
                              می‌شود؛ دکمه‌ی غیرفعال یعنی فروشنده باید حدس بزند
                              چرا کار نمی‌کند. سرور هم همین قواعد را دوباره
                              بررسی می‌کند.
                            */}
                            <div className="flex items-center gap-1">
                              {c.status === "IN_HAND" && !isPayable && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  disabled={chequeBusy}
                                  onClick={() => {
                                    const firstBank = (treasuryAccounts.data ?? []).find(
                                      (a) => a.isActive && a.type === "BANK",
                                    );
                                    setChequeAccountModal({
                                      mode: "deposit",
                                      cheque: {
                                        id: c.id,
                                        number: c.number,
                                        amount: c.amount,
                                        status: c.status,
                                        source: cExt.source,
                                        chequeType: cExt.chequeType,
                                      },
                                      targetAccountId: firstBank?.id ?? "",
                                    });
                                  }}
                                >
                                  به بانک
                                </Button>
                              )}

                              {canClear && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-emerald-600 hover:text-emerald-700"
                                  disabled={chequeBusy}
                                  onClick={() => {
                                    if (cExt.targetAccountId) {
                                      const extra =
                                        c.status === "BOUNCED"
                                          ? " این چک برگشتی است؛ با وصول، بدهی دوباره کم می‌شود."
                                          : "";
                                      if (
                                        !window.confirm(
                                          `چک ${toFa(c.number)} به مبلغ ${money(c.amount)} وصول شد؟${extra}`,
                                        )
                                      )
                                        return;
                                      cash.mutate({
                                        id: c.id,
                                        targetAccountId: cExt.targetAccountId,
                                      });
                                      return;
                                    }
                                    const activeAccounts = (treasuryAccounts.data ?? []).filter(
                                      (a) =>
                                        a.isActive &&
                                        (!(!isTreasury && c.status === "DEPOSITED") ||
                                          a.type === "BANK"),
                                    );
                                    setChequeAccountModal({
                                      mode: "clear",
                                      cheque: {
                                        id: c.id,
                                        number: c.number,
                                        amount: c.amount,
                                        status: c.status,
                                        source: cExt.source,
                                        chequeType: cExt.chequeType,
                                      },
                                      targetAccountId: activeAccounts[0]?.id ?? "",
                                    });
                                  }}
                                >
                                  وصول شد
                                </Button>
                              )}

                              {(c.status === "IN_HAND" ||
                                c.status === "DEPOSITED") && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                  disabled={chequeBusy}
                                  onClick={() => {
                                    const debtMsg = isPayable
                                      ? " این چک پرداختی است."
                                      : ` بدهی ${money(c.amount)} به حساب مشتری برمی‌گردد.`;
                                    const reason = window.prompt(
                                      `چک ${toFa(c.number)} برگشت خورد.${debtMsg}\n\nدلیل (اختیاری):`,
                                      "کسر موجودی",
                                    );
                                    // لغوِ پنجره یعنی «نه» — رشته‌ی خالی یعنی «کسر موجودی».
                                    if (reason === null) return;
                                    bounce.mutate({
                                      id: c.id,
                                      bounceReason: reason.trim() || "کسر موجودی",
                                    });
                                  }}
                                >
                                  برگشت خورد
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={cheques.data.cheques.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۵ — پرفروش / راکد */}
        <TabsContent value="products" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <Select value={perfType} onValueChange={setPerfType}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TOP_SELLING">پرفروش‌ترین‌ها</SelectItem>
                <SelectItem value="STAGNANT">
                  راکد (موجودی دارد، فروش ندارد)
                </SelectItem>
              </SelectContent>
            </Select>
            <ExportButton
              endpoint="/reports/product-performance"
              params={{ ...dates, type: perfType }}
              fileName="عملکرد-کالا"
            />
          </div>

          {products.isLoading ? (
            <LoadingState />
          ) : products.isError ? (
            <ErrorState onRetry={() => products.refetch()} />
          ) : !products.data?.products.data.length ? (
            <NoData onWiden={widen} />
          ) : (
            <>
              <ScrollTable>
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>کالا</TableHead>
                      <TableHead className="text-center">موجودی</TableHead>
                      <TableHead className="text-center">فروش‌رفته</TableHead>
                      <TableHead className="text-start">مبلغ فروش</TableHead>
                      <TableHead>آخرین فروش</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {products.data.products.data.map((p) => (
                      <TableRow key={p.productId}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/admin/products?q=${encodeURIComponent(p.sku || p.productName)}`}
                            className="block max-w-[22rem] truncate text-primary hover:underline font-semibold"
                          >
                            {p.productName}
                          </Link>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {toFa(p.sku)}
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold tabular-nums">
                          {qty(p.currentStock)}
                        </TableCell>
                        <TableCell className="text-center font-bold tabular-nums">
                          {qty(p.quantitySold)}
                        </TableCell>
                        <TableCell className="font-bold tabular-nums">
                          {money(p.totalSalesAmount)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {p.lastSoldAt ? faDate(p.lastSoldAt) : "هیچ‌وقت"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={products.data.products.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۶ — موجودی زیر حد */}
        <TabsContent value="low-stock" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="flex items-center gap-1 font-semibold text-muted-foreground">
                <Filter className="size-3.5" />
                حداقل کسری:
              </span>
              <Input
                dir="ltr"
                inputMode="numeric"
                placeholder="مثلاً 5"
                value={minShortageInput}
                onChange={(e) => setMinShortageInput(e.target.value)}
                className="h-8 w-28 text-xs font-mono"
              />
              {minShortageInput && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-[11px] text-muted-foreground"
                  onClick={() => setMinShortageInput("")}
                >
                  پاک کردن
                </Button>
              )}
            </div>
            <ExportButton
              endpoint="/reports/low-stock"
              params={lowStockFilters}
              fileName="موجودی-زیر-حد"
            />
          </div>

          {lowStock.isLoading ? (
            <LoadingState />
          ) : lowStock.isError ? (
            <ErrorState onRetry={() => lowStock.refetch()} />
          ) : !lowStock.data?.items.data.length ? (
            <div className="rounded-xl border border-dashed bg-card p-12 text-center">
              <h3 className="text-base font-bold text-emerald-600">
                وضعیت موجودی مطلوب است
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                هیچ کالایی با این شرط زیر حد سفارش نیست.
              </p>
            </div>
          ) : (
            <>
              <ScrollTable>
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>کالا</TableHead>
                      <TableHead className="text-center">موجودی فعلی</TableHead>
                      <TableHead className="text-center">حد سفارش</TableHead>
                      <TableHead className="text-center">کسری</TableHead>
                      <TableHead className="text-center">اقدام سریع</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStock.data.items.data.map((i) => (
                      <TableRow key={i.productId}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/admin/inventory?q=${encodeURIComponent(i.sku || i.productName)}`}
                            className="block max-w-[24rem] truncate text-primary hover:underline font-semibold"
                          >
                            {i.productName}
                          </Link>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {toFa(i.sku)}
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold tabular-nums text-destructive">
                          {qty(i.currentStock)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {qty(i.minStock)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className="tabular-nums">
                            {qty(i.shortage)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <Link
                            href="/admin/inventory?tab=operations"
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5"
                          >
                            ورودی انبار
                            <ExternalLink className="size-3" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={lowStock.data.items.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۷ — قیمت‌های مشکوک.
            گاردِ ثبتِ فاکتور خرید جلوی خرابیِ آینده را می‌گیرد؛ این فهرست برای
            خرابیِ موجود است. ترتیب بر اساس نسبت است نه مبلغ، چون نسبتِ ~۱۰
            امضای واردکردنِ تومان به‌جای ریال است. */}
        <TabsContent value="suspicious-prices" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="flex items-center gap-1 font-semibold text-muted-foreground">
                <Filter className="size-3.5" />
                نسبت خرید به فروش:
              </span>
              <Input
                dir="ltr"
                inputMode="decimal"
                placeholder="حداقل (مثلاً 1.5)"
                value={minRatioInput}
                onChange={(e) => setMinRatioInput(e.target.value)}
                className="h-8 w-28 text-xs font-mono"
              />
              <Input
                dir="ltr"
                inputMode="decimal"
                placeholder="حداکثر (مثلاً 12)"
                value={maxRatioInput}
                onChange={(e) => setMaxRatioInput(e.target.value)}
                className="h-8 w-28 text-xs font-mono"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-[11px]"
                onClick={() => {
                  setMinRatioInput("8");
                  setMaxRatioInput("12");
                }}
              >
                نسبت ~۱۰× (تومان/ریال)
              </Button>
              {(minRatioInput || maxRatioInput) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-[11px] text-muted-foreground"
                  onClick={() => {
                    setMinRatioInput("");
                    setMaxRatioInput("");
                  }}
                >
                  پاک کردن
                </Button>
              )}
            </div>
            <ExportButton
              endpoint="/reports/suspicious-prices"
              params={suspiciousFilters}
              fileName="قیمت-های-مشکوک"
            />
          </div>

          {suspicious.isLoading ? (
            <LoadingState />
          ) : suspicious.isError ? (
            <ErrorState onRetry={() => suspicious.refetch()} />
          ) : !suspicious.data?.items.data.length ? (
            <div className="rounded-xl border border-dashed bg-card p-12 text-center">
              <h3 className="text-base font-bold text-emerald-600">
                قیمت مشکوکی پیدا نشد
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                هیچ کالایی با این شرط قیمت خریدش از قیمت فروشش بیشتر نیست.
              </p>
            </div>
          ) : (
            <>
              <ScrollTable>
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                    <TableRow>
                      <TableHead>کالا</TableHead>
                      <TableHead className="text-center">قیمت خرید</TableHead>
                      <TableHead className="text-center">قیمت فروش</TableHead>
                      <TableHead className="text-center">نسبت</TableHead>
                      <TableHead className="text-center">اصلاح / بررسی</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {suspicious.data.items.data.map((i) => (
                      <TableRow key={i.productId}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/admin/pricing?q=${encodeURIComponent(i.sku || i.productName)}`}
                            className="block max-w-[24rem] truncate text-primary hover:underline font-semibold"
                          >
                            {i.productName}
                          </Link>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            {toFa(i.sku)}
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold tabular-nums text-destructive">
                          {money(i.purchasePrice)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {money(i.salePrice)}
                        </TableCell>
                        <TableCell className="text-center">
                          {/* نسبتِ نزدیک به ۱۰ برجسته می‌شود: همان الگویی که
                              تقریباً همیشه یعنی واحد پول اشتباه وارد شده. */}
                          <Badge
                            variant={
                              i.ratio >= 8 && i.ratio <= 12
                                ? "destructive"
                                : "outline"
                            }
                            className="tabular-nums"
                          >
                            {toFa(i.ratio)}×
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex items-center justify-center gap-2 text-xs">
                            <Link
                              href={`/admin/pricing?q=${encodeURIComponent(i.sku || i.productName)}`}
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              قیمت‌گذاری
                              <ExternalLink className="size-3" />
                            </Link>
                            <Link
                              href="/admin/purchases"
                              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                            >
                              خریدها
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollTable>

              <Pagination
                page={page}
                lastPage={suspicious.data.items.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>

        {/* ۷ — فروشندگان */}
        <TabsContent value="sellers" className="space-y-4">
          <div className="flex justify-end">
            <ExportButton
              endpoint="/reports/seller-performance"
              params={dates}
              fileName="فروشندگان"
            />
          </div>

          {sellers.isLoading ? (
            <LoadingState />
          ) : sellers.isError ? (
            <ErrorState onRetry={() => sellers.refetch()} />
          ) : !sellers.data?.sellers.data.length ? (
            <NoData onWiden={widen} />
          ) : (
            <>
              <ScrollTable
              total={{
                label: "جمع فروش",
                value: t(
                  sum(sellers.data.sellers.data.map((s) => s.totalSalesAmount)),
                ),
              }}
            >
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                  <TableRow>
                    <TableHead>فروشنده</TableHead>
                    <TableHead className="text-center">فاکتور</TableHead>
                    <TableHead className="text-start">فروش کل</TableHead>
                    <TableHead className="text-start">سود</TableHead>
                    <TableHead className="text-start">میانگین فاکتور</TableHead>
                    <TableHead className="text-start">مرجوعی</TableHead>
                    <TableHead className="text-center">باطل‌شده</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sellers.data.sellers.data.map((s) => (
                    <TableRow key={s.sellerId}>
                      <TableCell className="font-bold">
                        {s.sellerName}
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {toFa(s.totalInvoices)}
                      </TableCell>
                      <TableCell className="font-bold tabular-nums">
                        {money(s.totalSalesAmount)}
                      </TableCell>
                      <TableCell className="tabular-nums text-emerald-600">
                        {money(s.totalProfit)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {money(s.averageInvoiceAmount)}
                      </TableCell>
                      <TableCell className="tabular-nums text-amber-600">
                        {s.returnsAmount > 0 ? money(s.returnsAmount) : "—"}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={
                            s.cancelledInvoicesCount > 0
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {toFa(s.cancelledInvoicesCount)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollTable>

              <Pagination
                page={page}
                lastPage={sellers.data.sellers.meta.lastPage}
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>
          </>
        )}
      </Tabs>

      <Dialog
        open={!!chequeAccountModal}
        onOpenChange={(open) => !open && setChequeAccountModal(null)}
      >
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {chequeAccountModal?.mode === "deposit"
                ? "واگذاری چک به حساب بانکی"
                : "انتخاب حساب خزانه برای وصول چک"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              چک شماره {chequeAccountModal ? toFa(chequeAccountModal.cheque.number) : ""} به مبلغ{" "}
              {chequeAccountModal ? money(chequeAccountModal.cheque.amount) : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2 text-xs">
            <label className="font-bold block">حساب خزانه</label>
            <select
              value={chequeAccountModal?.targetAccountId ?? ""}
              onChange={(e) =>
                setChequeAccountModal((prev) =>
                  prev ? { ...prev, targetAccountId: e.target.value } : null,
                )
              }
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
            >
              <option value="">-- انتخاب حساب --</option>
              {(treasuryAccounts.data ?? [])
                .filter((a) => {
                  if (!a.isActive) return false;
                  if (chequeAccountModal?.mode === "deposit") return a.type === "BANK";
                  const isSalesDeposited =
                    chequeAccountModal?.cheque.source !== "TREASURY" &&
                    chequeAccountModal?.cheque.status === "DEPOSITED";
                  return !isSalesDeposited || a.type === "BANK";
                })
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({money(a.balance)})
                  </option>
                ))}
            </select>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setChequeAccountModal(null)}
              disabled={chequeBusy}
            >
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={chequeBusy || !chequeAccountModal?.targetAccountId}
              onClick={() => {
                if (!chequeAccountModal?.targetAccountId) return;
                if (chequeAccountModal.mode === "deposit") {
                  deposit.mutate({
                    id: chequeAccountModal.cheque.id,
                    targetAccountId: chequeAccountModal.targetAccountId,
                  });
                } else {
                  cash.mutate({
                    id: chequeAccountModal.cheque.id,
                    targetAccountId: chequeAccountModal.targetAccountId,
                  });
                }
              }}
            >
              {chequeAccountModal?.mode === "deposit" ? "ثبت واگذاری" : "ثبت وصول"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UnifiedOperationsReportTab({
  dates,
}: {
  dates: { startDate?: string; endDate?: string };
}) {
  const q = useQuery({
    queryKey: ["unified-operational-report", dates.startDate, dates.endDate],
    queryFn: () =>
      getUnifiedOperationalReport({ from: dates.startDate, to: dates.endDate }),
    retry: false,
  });

  return (
    <UnifiedOperationsReport
      report={q.data}
      isLoading={q.isLoading}
      isError={q.isError}
      errorMessage={(q.error as any)?.message}
      onRetry={() => q.refetch()}
    />
  );
}
