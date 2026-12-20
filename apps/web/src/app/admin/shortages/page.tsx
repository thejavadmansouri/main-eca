"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  Boxes,
  Layers,
  ArrowRight,
  TrendingDown,
  Building2,
  User,
  Check,
  X,
  FileText,
  Filter,
  ShoppingCart,
  ShieldAlert,
} from "lucide-react";

import {
  getShortages,
  createShortage,
  resolveShortage,
  reconcileAllWoodShortages,
  getLowStock,
  getWarehouses,
  getProducts,
  searchCustomers,
} from "@/lib/api";
import type { ProductShortage, LowStockReport, Warehouse, Product, Customer } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/states";
import { toFa, faDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ShortagesPage() {
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<"reorder_points" | "shortages_list">("reorder_points");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [lowStockPage, setLowStockPage] = React.useState(1);

  React.useEffect(() => {
    setLowStockPage(1);
  }, [searchQuery]);

  // Create Shortage Modal State
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [newShortage, setNewShortage] = React.useState({
    productId: "",
    productName: "",
    quantity: 1,
    warehouseId: "",
    customerId: "",
    note: "",
  });

  // Queries
  const shortagesQ = useQuery({
    queryKey: ["shortages", statusFilter],
    queryFn: () => getShortages({ status: statusFilter === "ALL" ? undefined : statusFilter }),
  });

  const lowStockQ = useQuery({
    queryKey: ["low-stock-report", lowStockPage, searchQuery],
    queryFn: () =>
      getLowStock({
        page: lowStockPage,
        limit: 50,
        search: searchQuery.trim() || undefined,
      }),
  });

  const lowStockGlobalCountQ = useQuery({
    queryKey: ["low-stock-report-total"],
    queryFn: () => getLowStock({ page: 1, limit: 1 }),
  });

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
  });

  const productsQ = useQuery({
    queryKey: ["products-list-shortages"],
    queryFn: getProducts,
  });

  const customersQ = useQuery({
    queryKey: ["customers-list-shortages"],
    queryFn: () => searchCustomers("", 50),
  });

  // Auto-set first warehouse
  React.useEffect(() => {
    if (!newShortage.warehouseId && warehousesQ.data && warehousesQ.data.length > 0) {
      setNewShortage((s) => ({ ...s, warehouseId: warehousesQ.data[0].id }));
    }
  }, [warehousesQ.data, newShortage.warehouseId]);

  // Mutations
  const createMut = useMutation({
    mutationFn: () =>
      createShortage({
        productId: newShortage.productId || undefined,
        productName: newShortage.productName.trim(),
        quantity: Number(newShortage.quantity) || 1,
        warehouseId: newShortage.warehouseId,
        customerId: newShortage.customerId || undefined,
        note: newShortage.note.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shortages"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-shortages-dashboard"] });
      setCreateModalOpen(false);
      setNewShortage({
        productId: "",
        productName: "",
        quantity: 1,
        warehouseId: warehousesQ.data?.[0]?.id || "",
        customerId: "",
        note: "",
      });
      toast({
        title: "کسری با موفقیت ثبت شد",
        description: "تقاضای متریال در صف پایش تدارکات و خرید قرار گرفت.",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت کسری",
        description: err.message || "اطلاعات ارسالی نامعتبر است.",
        variant: "destructive",
      });
    },
  });

  const resolveMut = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: "ORDERED" | "DISMISSED"; note?: string }) =>
      resolveShortage(id, { status, note }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["shortages"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-shortages-dashboard"] });
      toast({
        title: vars.status === "ORDERED" ? "وضعیت به «سفارش خرید داده شد» تغییر یافت" : "کسری مختومه گردید",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تغییر وضعیت",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const reconcileAllMut = useMutation({
    mutationFn: reconcileAllWoodShortages,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["shortages"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-shortages-dashboard"] });
      toast({
        title: "کسری سفارش‌های کارگاه دوباره محاسبه شد",
        description: `${toFa(result.reconciled)} سفارش بررسی شد؛ ${toFa(result.skipped)} مورد در انتظار طراحی یا بدون فرمول بود.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "محاسبهٔ دوبارهٔ کسری ناموفق بود", description: err.message, variant: "destructive" });
    },
  });

  const lowStockItems = lowStockQ.data?.items?.data || [];
  const lowStockMeta = lowStockQ.data?.items?.meta;
  const totalLowStockCount =
    lowStockGlobalCountQ.data?.summary?.totalLowStockItems ??
    lowStockQ.data?.summary?.totalLowStockItems ??
    lowStockMeta?.total ??
    lowStockItems.length;
  const shortages = shortagesQ.data || [];

  // فیلتر جستجو (نقطه سفارش از سمت سرور روی کل صفحات فیلتر می‌شود)
  const filteredLowStock = lowStockItems;

  const filteredShortages = shortages.filter((s) =>
    s.productName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const openShortagesCount = shortages.filter((s) => s.status === "OPEN").length;
  const orderedShortagesCount = shortages.filter((s) => s.status === "ORDERED").length;

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6 select-none max-w-7xl mx-auto w-full bg-background text-foreground font-sans" dir="rtl">
      {/* ───────────────────────── هدر صفحه ───────────────────────── */}
      <PageHeader
        title="کسری‌ها و نقطه سفارش انبار (Shortages & Reorder Point)"
        description="پایش لحظه‌ای اقلام زیر حد مجاز موجودی (Min Stock)، تقاضاهای بی‌پاسخ و مدیریت سیگنال‌های خرید متریال"
        icon={AlertTriangle}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => reconcileAllMut.mutate()}
              disabled={reconcileAllMut.isPending}
              className="gap-1.5 text-xs h-8 bg-card border-border shadow-2xs"
              title="محاسبهٔ دوبارهٔ کسری همهٔ سفارش‌های باز کارگاه"
            >
              <RefreshCw className={cn("size-3.5", reconcileAllMut.isPending && "animate-spin")} />
              محاسبهٔ دوبارهٔ کسری کارگاه
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                shortagesQ.refetch();
                lowStockQ.refetch();
                lowStockGlobalCountQ.refetch();
              }}
              className="gap-1.5 text-xs h-8 bg-card border-border shadow-2xs"
            >
              <RefreshCw className="size-3.5" />
              به‌روزرسانی
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/admin/purchases/new")}
              className="gap-1.5 text-xs h-8 bg-card border-border shadow-2xs hover:border-primary/40"
            >
              <PackagePlus className="size-3.5 text-primary" />
              صدور فاکتور خرید
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateModalOpen(true)}
              className="gap-1.5 text-xs h-8 bg-primary text-primary-foreground font-bold shadow-xs"
            >
              <Plus className="size-3.5" />
              ثبت دستی کسری متریال
            </Button>
          </div>
        }
      />

      {/* ───────────────────────── کارت‌های وضعیت خلاصه (KPI Cards) ───────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs flex items-center gap-3.5">
          <div className="size-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <TrendingDown className="size-5.5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">اقلام زیر نقطه سفارش (Min Stock)</p>
            <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5 font-mono">
              {lowStockQ.isLoading || lowStockQ.isError || lowStockGlobalCountQ.isError
                ? "—"
                : `${toFa(totalLowStockCount)} قلم کالا`}
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">نیازمند تأمین فوری توسط تدارکات</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs flex items-center gap-3.5">
          <div className="size-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock className="size-5.5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">تقاضاهای باز کسری (OPEN)</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5 font-mono">
              {shortagesQ.isLoading || shortagesQ.isError ? "—" : `${toFa(openShortagesCount)} تقاضا`}
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">اعلام‌شده توسط صندوق و کارگاه</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs flex items-center gap-3.5">
          <div className="size-11 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <PackagePlus className="size-5.5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">سفارش خرید صادرشده (ORDERED)</p>
            <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-0.5 font-mono">
              {shortagesQ.isLoading || shortagesQ.isError ? "—" : `${toFa(orderedShortagesCount)} مورد`}
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">در انتظار تحویل تأمین‌کننده</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs flex items-center gap-3.5">
          <div className="size-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="size-5.5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">کل رکوردهای کسری پایش‌شده</p>
            <p className="text-xl font-black text-foreground mt-0.5 font-mono">
              {shortagesQ.isLoading || shortagesQ.isError ? "—" : `${toFa(shortages.length)} رکورد`}
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">ثبت تاریخچه نیازهای متریال</p>
          </div>
        </div>
      </div>

      {/* ───────────────────────── تب‌بار و کادر جستجو ───────────────────────── */}
      <div className="bg-card border border-border/80 rounded-2xl p-3 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border/60">
          <button
            onClick={() => setActiveTab("reorder_points")}
            className={cn(
              "flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all",
              activeTab === "reorder_points"
                ? "bg-card text-foreground shadow-2xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <TrendingDown className="size-3.5 text-rose-500" />
            اقلام بحرانی زیر نقطه سفارش ({lowStockQ.isLoading || lowStockQ.isError ? "—" : toFa(totalLowStockCount)})
          </button>

          <button
            onClick={() => setActiveTab("shortages_list")}
            className={cn(
              "flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all",
              activeTab === "shortages_list"
                ? "bg-card text-foreground shadow-2xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <AlertTriangle className="size-3.5 text-amber-500" />
            فهرست تقاضاهای کسری ({shortagesQ.isLoading || shortagesQ.isError ? "—" : toFa(shortages.length)})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === "shortages_list" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">همه وضعیت‌ها</option>
              <option value="OPEN">باز / نیازمند اقدام</option>
              <option value="ORDERED">سفارش خرید صادرشده</option>
              <option value="DISMISSED">مختومه / رد شده</option>
            </select>
          )}

          <div className="relative w-56">
            <Search className="size-3.5 absolute right-3 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="جستجوی نام کالا یا SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-muted/40 border border-border/80 rounded-xl pr-8 pl-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* ───────────────────────── تب ۱: اقلام بحرانی زیر نقطه سفارش (Min Stock) ───────────────────────── */}
      {activeTab === "reorder_points" && (
        <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/50 border-b border-border/80 text-muted-foreground font-semibold">
                <tr>
                  <th className="py-3 px-4">نام کالا / متریال چوب</th>
                  <th className="py-3 px-4">کد فنی (SKU)</th>
                  <th className="py-3 px-4 text-center">موجودی فعلی انبار</th>
                  <th className="py-3 px-4 text-center">نقطه سفارش (Min Stock)</th>
                  <th className="py-3 px-4 text-center">کسری تا حد ایمن</th>
                  <th className="py-3 px-4 text-center">سطح هشدار</th>
                  <th className="py-3 px-4 text-center">اقدام فوری تدارکات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredLowStock.map((item) => (
                  <tr key={item.productId} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-bold text-foreground">
                      <div className="flex items-center gap-2">
                        <Boxes className="size-4 text-rose-500 shrink-0" />
                        <span>{item.productName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-muted-foreground">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold">
                      <span className={item.currentStock <= 0 ? "text-rose-600 dark:text-rose-400" : "text-amber-600"}>
                        {toFa(item.currentStock)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-foreground font-semibold">
                      {toFa(item.minStock)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-black text-rose-600 dark:text-rose-400">
                      -{toFa(item.shortage)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                        {item.currentStock <= 0 ? "🚨 موجودی صفر / بحرانی" : "⚠️ زیر حد سفارش"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setNewShortage({
                              productId: item.productId,
                              productName: item.productName,
                              quantity: item.shortage,
                              warehouseId: warehousesQ.data?.[0]?.id || "",
                              customerId: "",
                              note: `کسری خودکار به دلیل افت موجودی زیر نقطه سفارش (${item.minStock})`,
                            });
                            setCreateModalOpen(true);
                          }}
                          className="h-7 px-2.5 text-[11px] font-bold border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
                        >
                          ثبت سیگنال کسری
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => router.push("/admin/purchases/new")}
                          className="h-7 px-2.5 text-[11px] font-bold bg-primary text-primary-foreground"
                        >
                          سفارش خرید
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {lowStockQ.isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground text-xs">
                      در حال بررسی موجودی و نقطه سفارش انبار…
                    </td>
                  </tr>
                ) : lowStockQ.isError ? (
                  <tr>
                    <td colSpan={7} className="p-4">
                      <ErrorState
                        message="خطا در دریافت اقلام زیر نقطه سفارش از سرور"
                        error={lowStockQ.error}
                        onRetry={() => lowStockQ.refetch()}
                        className="py-6"
                      />
                    </td>
                  </tr>
                ) : filteredLowStock.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground text-xs">
                      هیچ کالایی زیر نقطه سفارش قرار ندارد. موجودی تمام اقلام در سطح ایمن است.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {lowStockMeta && lowStockMeta.lastPage > 1 && (
            <div className="flex items-center justify-between border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                نمایش صفحه {toFa(lowStockMeta.page)} از {toFa(lowStockMeta.lastPage)} (کل: {toFa(lowStockMeta.total)} قلم)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={lowStockPage <= 1 || lowStockQ.isFetching}
                  onClick={() => setLowStockPage((p) => Math.max(1, p - 1))}
                >
                  صفحه قبلی
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={lowStockPage >= lowStockMeta.lastPage || lowStockQ.isFetching}
                  onClick={() => setLowStockPage((p) => Math.min(lowStockMeta.lastPage, p + 1))}
                >
                  صفحه بعدی
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ───────────────────────── تب ۲: فهرست تقاضاهای کسری ثبت‌شده ───────────────────────── */}
      {activeTab === "shortages_list" && (
        <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/50 border-b border-border/80 text-muted-foreground font-semibold">
                <tr>
                  <th className="py-3 px-4">نام کالا و متریال</th>
                  <th className="py-3 px-4 text-center">تعداد کسری</th>
                  <th className="py-3 px-4 text-center">دفعات تکرار تقاضا</th>
                  <th className="py-3 px-4">مشتری متقاضی</th>
                  <th className="py-3 px-4">انبار / موقعیت</th>
                  <th className="py-3 px-4">شرح و یادداشت</th>
                  <th className="py-3 px-4 text-center">وضعیت</th>
                  <th className="py-3 px-4 text-center">تصمیم تدارکات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredShortages.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-bold text-foreground">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="size-4 text-amber-500 shrink-0" />
                        <span>{s.productName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-black text-rose-600 dark:text-rose-400">
                      {toFa(s.quantity)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-foreground">
                      <span className="bg-muted px-2 py-0.5 rounded-full text-[10px]">
                        {toFa(s.timesRequested || 1)} بار
                      </span>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">
                      {s.customer ? (
                        <span className="font-medium text-foreground">
                          {s.customer.firstName} {s.customer.lastName || ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">
                      {warehousesQ.data?.find((w) => w.id === s.warehouseId)?.name || "انبار مرکزی"}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground max-w-xs" title={s.note || ""}>
                      <div className="truncate">{s.note || "—"}</div>
                      {s.sourceOrderId ? (
                        <Link
                          href={`/admin/wood-industry?order=${encodeURIComponent(s.sourceOrderId)}`}
                          className="mt-0.5 inline-block font-mono text-[10px] text-primary underline-offset-2 hover:underline"
                        >
                          سفارش {s.sourceOrderCode || s.sourceOrderId}
                        </Link>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[10px] font-bold border",
                          s.status === "OPEN"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                            : s.status === "ORDERED"
                            ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                            : "bg-muted text-muted-foreground border-border/80"
                        )}
                      >
                        {s.status === "OPEN"
                          ? "در انتظار خرید"
                          : s.status === "ORDERED"
                          ? "سفارش خرید صادر شد"
                          : "مختومه / رد شده"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {s.status === "OPEN" ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => resolveMut.mutate({ id: s.id, status: "ORDERED" })}
                            disabled={resolveMut.isPending}
                            title="تایید و علامت‌گذاری به عنوان در حال خرید"
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 font-bold text-[11px] transition-colors"
                          >
                            سفارش خرید داده شد
                          </button>
                          <button
                            onClick={() => resolveMut.mutate({ id: s.id, status: "DISMISSED" })}
                            disabled={resolveMut.isPending}
                            title="رد درخواست کسری"
                            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">بررسی شده</span>
                      )}
                    </td>
                  </tr>
                ))}
                {shortagesQ.isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground text-xs">
                      در حال دریافت فهرست تقاضاهای کسری…
                    </td>
                  </tr>
                ) : shortagesQ.isError ? (
                  <tr>
                    <td colSpan={8} className="p-4">
                      <ErrorState
                        message="خطا در دریافت تقاضاهای کسری از سرور"
                        error={shortagesQ.error}
                        onRetry={() => shortagesQ.refetch()}
                        className="py-6"
                      />
                    </td>
                  </tr>
                ) : filteredShortages.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground text-xs">
                      هیچ تقاضای کسری با این شرایط ثبت نشده است.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {lowStockMeta && lowStockMeta.lastPage > 1 && (
            <div className="flex items-center justify-between border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                نمایش صفحه {toFa(lowStockMeta.page)} از {toFa(lowStockMeta.lastPage)} (کل: {toFa(lowStockMeta.total)} قلم)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={lowStockPage <= 1 || lowStockQ.isFetching}
                  onClick={() => setLowStockPage((p) => Math.max(1, p - 1))}
                >
                  صفحه قبلی
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={lowStockPage >= lowStockMeta.lastPage || lowStockQ.isFetching}
                  onClick={() => setLowStockPage((p) => Math.min(lowStockMeta.lastPage, p + 1))}
                >
                  صفحه بعدی
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ───────────────────────── مدال ثبت کسری جدید ───────────────────────── */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
                <AlertTriangle className="size-5 text-amber-500" />
                ثبت سیگنال کسری متریال و کالا
              </h3>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="text-foreground block mb-1 font-bold">انتخاب از کاتالوگ (یا تایپ دستی در زیر):</label>
                <select
                  value={newShortage.productId}
                  onChange={(e) => {
                    const prod = productsQ.data?.find((p) => p.id === e.target.value);
                    setNewShortage({
                      ...newShortage,
                      productId: e.target.value,
                      productName: prod ? prod.name : newShortage.productName,
                    });
                  }}
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">کالای سفارشی / متفرقه (تایپ دستی نام)</option>
                  {(productsQ.data || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">نام کالا یا متریال چوب / یراق:</label>
                <Input
                  value={newShortage.productName}
                  onChange={(e) => setNewShortage({ ...newShortage, productName: e.target.value })}
                  placeholder="ورق MDF ۱۶ میل واناچای یا لولا آرام‌بند"
                  className="bg-muted/40 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">تعداد / متراژ کسری:</label>
                  <Input
                    type="number"
                    min="1"
                    value={newShortage.quantity}
                    onChange={(e) => setNewShortage({ ...newShortage, quantity: Number(e.target.value) })}
                    className="bg-muted/40 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-foreground block mb-1 font-bold">انبار مقصد:</label>
                  <select
                    value={newShortage.warehouseId}
                    onChange={(e) => setNewShortage({ ...newShortage, warehouseId: e.target.value })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  >
                    {(warehousesQ.data || []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">مشتری مرتبط (اختیاری):</label>
                <select
                  value={newShortage.customerId}
                  onChange={(e) => setNewShortage({ ...newShortage, customerId: e.target.value })}
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">بدون اتصال به مشتری خاص</option>
                  {(customersQ.data || []).map((c: Customer) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName || c.firstName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">علت و یادداشت فوریت:</label>
                <textarea
                  rows={3}
                  value={newShortage.note}
                  onChange={(e) => setNewShortage({ ...newShortage, note: e.target.value })}
                  placeholder="دلیل کسری، نام پروژه نیازمند متریال و غیره..."
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreateModalOpen(false)}
                className="gap-1.5 text-xs font-bold"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <Button
                size="sm"
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending || !newShortage.productName.trim()}
                className="bg-primary text-primary-foreground font-bold"
              >
                {createMut.isPending ? "در حال ثبت..." : "ثبت کسری"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
