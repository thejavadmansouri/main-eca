"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  User,
  Phone,
  MapPin,
  Building2,
  Receipt,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Coins,
  CreditCard,
  FolderTree,
  ExternalLink,
  X,
  Package,
  Calendar,
  AlertCircle,
  BadgePercent,
  Check,
  Users,
} from "lucide-react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getCustomer, getProductionOrders, getCustomerBalances } from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Customer, ProductionOrderRow } from "@/lib/types";

interface CustomerDossierDialogProps {
  open: boolean;
  onClose: () => void;
  customerId: string | null;
  customer?: Customer | null;
  onSelectCustomer?: (customer: Customer) => void;
}

export function CustomerDossierDialog({
  open,
  onClose,
  customerId,
  customer: propCustomer,
  onSelectCustomer,
}: CustomerDossierDialogProps) {
  const [activeTab, setActiveTab] = React.useState<"OVERVIEW" | "ORDERS" | "REFERRED" | "FINANCIAL">("OVERVIEW");

  // دریافت اطلاعات کامل مشتری
  const { data: fetchedCustomer, isLoading: isLoadingCustomer } = useQuery<Customer>({
    queryKey: ["customer-detail", customerId],
    queryFn: () => (customerId ? getCustomer(customerId) : Promise.reject("No ID")),
    enabled: !!customerId && open,
  });

  const customer = fetchedCustomer || propCustomer;

  // دریافت سفارشات کارگاه برای بررسی سوابق مشتری
  const { data: allOrders = [], isLoading: isLoadingOrders } = useQuery<ProductionOrderRow[]>({
    queryKey: ["production-orders"],
    queryFn: () => getProductionOrders(),
    enabled: open && !!customer,
  });

  // تفکیک پروژه‌های خودش و پروژه‌هایی که معرفی کرده است (مرحله ORD-01)
  const ownOrders = React.useMemo(() => {
    if (!customer) return [];
    const custName = customer.fullName || `${customer.firstName || ""} ${customer.lastName || ""}`.trim();
    return allOrders.filter((ord: any) => {
      if (ord.customerId) {
        return ord.customerId === customer.id;
      }
      return custName && ord.customerName && ord.customerName.includes(custName);
    });
  }, [allOrders, customer]);

  const referredOrders = React.useMemo(() => {
    if (!customer) return [];
    return allOrders.filter((ord: any) => ord.referrerId === customer.id);
  }, [allOrders, customer]);

  // مجموع ارزش خریدهای قبلی
  const totalPurchaseValue = React.useMemo(() => {
    return ownOrders.reduce((sum, ord: any) => sum + (ord.totalCost ? Number(ord.totalCost) : 0), 0);
  }, [ownOrders]);

  if (!customer) return null;

  const fullName = customer.fullName || `${customer.firstName || ""} ${customer.lastName || ""}`.trim();
  const phone = customer.phones?.[0]?.phone || "—";
  const secondPhone = customer.phones?.[1]?.phone || "";
  const categoryName = (customer as any).category?.name || "مشتری عادی کاردو";
  const creditLimit = customer.creditLimit ? Number(customer.creditLimit) : 0;

  return (
    <Dialog open={open} onOpenChange={(op) => !op && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden font-sans dir-rtl rounded-3xl border-border/80 shadow-2xl">
        {/* هدر پرونده مشتری */}
        <div className="p-5 border-b bg-muted/30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-black text-lg">
              {fullName.charAt(0) || "ک"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <DialogTitle className="text-base font-black text-foreground">
                  پرونده مشتری: {fullName}
                </DialogTitle>
                <Badge variant="outline" className="font-mono text-[10px] bg-background">
                  {categoryName}
                </Badge>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1">
                <span className="flex items-center gap-1 font-mono">
                  <Phone className="size-3 text-primary" />
                  {phone}
                </span>
                {customer.nationalId && (
                  <span className="flex items-center gap-1 font-mono">
                    کد ملی: {customer.nationalId}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onSelectCustomer && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onSelectCustomer(customer);
                  onClose();
                }}
                className="gap-1.5 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs"
              >
                <Check className="size-3.5" />
                انتخاب این کارفرما
              </Button>
            )}
          </div>
        </div>

        {/* نوار تب‌های پرونده */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b bg-card text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab("OVERVIEW")}
            className={cn(
              "pb-3 border-b-2 px-2 transition-all flex items-center gap-1.5",
              activeTab === "OVERVIEW"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <FolderTree className="size-4" />
            شناسنامه و مشخصات
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ORDERS")}
            className={cn(
              "pb-3 border-b-2 px-2 transition-all flex items-center gap-1.5",
              activeTab === "ORDERS"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Package className="size-4" />
            پروژه‌های خودش ({toFa(ownOrders.length)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("REFERRED")}
            className={cn(
              "pb-3 border-b-2 px-2 transition-all flex items-center gap-1.5",
              activeTab === "REFERRED"
                ? "border-amber-600 text-amber-700 dark:text-amber-400"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="size-4" />
            پروژه‌های معرفی‌کرده ({toFa(referredOrders.length)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("FINANCIAL")}
            className={cn(
              "pb-3 border-b-2 px-2 transition-all flex items-center gap-1.5",
              activeTab === "FINANCIAL"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Coins className="size-4" />
            وضعیت مالی و اعتبار
          </button>
        </div>

        {/* محتوای تب‌ها */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {/* ─────────────── تب ۱: شناسنامه کارفرما ─────────────── */}
          {activeTab === "OVERVIEW" && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">نام و نام خانوادگی:</span>
                  <strong className="text-sm font-black text-foreground block">{fullName}</strong>
                </div>

                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">شماره همراه اصلی:</span>
                  <strong className="text-sm font-mono font-bold text-foreground block">{phone}</strong>
                  {secondPhone && (
                    <span className="text-[10px] text-muted-foreground font-mono">تماس دوم: {secondPhone}</span>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">کد ملی / شناسه اختصاصی:</span>
                  <strong className="text-sm font-mono font-bold text-foreground block">
                    {customer.nationalId || "— ثبت نشده —"}
                  </strong>
                </div>

                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">دسته‌بندی و سطح همکاری:</span>
                  <strong className="text-sm font-bold text-primary block">{categoryName}</strong>
                </div>
              </div>

              {/* نشانی پروژه و تحویل بار */}
              <div className="p-4 rounded-xl border bg-muted/10 space-y-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-semibold">
                  <MapPin className="size-3.5 text-primary" />
                  نشانی ثبت شده محل پروژه و تحویل سفارش:
                </span>
                <p className="text-xs font-semibold text-foreground leading-relaxed pt-1">
                  {customer.address || "نشانی در پرونده کارفرما قید نشده است."}
                </p>
              </div>

              {/* یادداشت‌های فنی و ترجیحات */}
              <div className="p-4 rounded-xl border bg-muted/10 space-y-1">
                <span className="text-[11px] text-muted-foreground block font-semibold">
                  نکات خوش‌حسابی و ترجیحات کارگاهی:
                </span>
                <p className="text-xs text-muted-foreground leading-relaxed pt-1">
                  {(customer as any).notes || customer.note || "هیچ یادداشت خاصی برای این مشتری ثبت نشده است."}
                </p>
              </div>
            </div>
          )}

          {/* ─────────────── تب ۲: پروژه‌های خود مشتری ─────────────── */}
          {activeTab === "ORDERS" && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>تعداد پروژه‌های ثبت‌شده به نام این مشتری: <strong className="text-foreground">{toFa(ownOrders.length)} پروژه</strong></span>
                <span>ارزش کل: <strong className="font-mono text-primary font-bold">{money(totalPurchaseValue)}</strong></span>
              </div>

              {ownOrders.length === 0 ? (
                <div className="py-8 text-center bg-muted/20 rounded-xl border border-dashed text-muted-foreground space-y-2">
                  <Package className="size-8 mx-auto opacity-40" />
                  <p className="font-semibold text-xs">تاکنون پروژه‌ای به نام این کارفرما در خط تولید ثبت نشده است.</p>
                </div>
              ) : (
                <div className="rounded-xl border overflow-hidden">
                  <table className="w-full text-xs text-start">
                    <thead>
                      <tr className="bg-muted/40 border-b text-muted-foreground">
                        <th className="p-2.5 text-start">کد سفارش</th>
                        <th className="p-2.5 text-start">عنوان پروژه</th>
                        <th className="p-2.5 text-center">منشأ / معرف</th>
                        <th className="p-2.5 text-center">مرحله جاری</th>
                        <th className="p-2.5 text-end">مبلغ کل</th>
                        <th className="p-2.5 text-center">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {ownOrders.map((ord: any) => (
                        <tr key={ord.id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-2.5 font-mono font-bold text-primary">{ord.code}</td>
                          <td className="p-2.5 font-semibold text-foreground">{ord.projectTitle || "پروژه صنایع چوب"}</td>
                          <td className="p-2.5 text-center">
                            {ord.referrer ? (
                              <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300">
                                معرف: {ord.referrer.fullName || `${ord.referrer.firstName || ""} ${ord.referrer.lastName || ""}`.trim()}
                              </Badge>
                            ) : ord.referrerId ? (
                              <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300">
                                معرفی همکار
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300">
                                مراجعه مستقیم
                              </Badge>
                            )}
                          </td>
                          <td className="p-2.5 text-center">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {ord.currentStage || "CUTTING"}
                            </Badge>
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold text-foreground">
                            {money(ord.totalCost ? Number(ord.totalCost) : 0)}
                          </td>
                          <td className="p-2.5 text-center">
                            <Badge
                              className={cn(
                                "text-[10px] font-bold",
                                ord.status === "COMPLETED"
                                  ? "bg-emerald-600 text-white"
                                  : ord.status === "IN_PROGRESS"
                                  ? "bg-blue-600 text-white"
                                  : "bg-amber-500 text-stone-950"
                              )}
                            >
                              {ord.status === "COMPLETED"
                                ? "تحویل شده"
                                : ord.status === "IN_PROGRESS"
                                ? "در حال ساخت"
                                : "در صف اجرا"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ─────────────── تب ۳: پروژه‌های معرفی‌کرده ─────────────── */}
          {activeTab === "REFERRED" && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
                این مشتری/همکار تاکنون <strong>{toFa(referredOrders.length)} پروژه</strong> از سایر کارفرمایان را به مجموعه کاردو معرفی کرده است.
                معرفی همکار صرفاً ثبت منشأ پروژه است و تعهد مالی یا بدهکاری خودکار ایجاد نمی‌کند.
              </div>

              {referredOrders.length === 0 ? (
                <div className="py-8 text-center bg-muted/20 rounded-xl border border-dashed text-muted-foreground space-y-2">
                  <Users className="size-8 mx-auto opacity-40" />
                  <p className="font-semibold text-xs">تاکنون پروژه‌ای با معرفی این همکار ثبت نشده است.</p>
                </div>
              ) : (
                <div className="rounded-xl border overflow-hidden">
                  <table className="w-full text-xs text-start">
                    <thead>
                      <tr className="bg-muted/40 border-b text-muted-foreground">
                        <th className="p-2.5 text-start">کد سفارش</th>
                        <th className="p-2.5 text-start">عنوان پروژه</th>
                        <th className="p-2.5 text-start">مشتری نهایی پروژه</th>
                        <th className="p-2.5 text-center">مرحله جاری</th>
                        <th className="p-2.5 text-end">ارزش پروژه</th>
                        <th className="p-2.5 text-center">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {referredOrders.map((ord: any) => (
                        <tr key={ord.id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-2.5 font-mono font-bold text-primary">{ord.code}</td>
                          <td className="p-2.5 font-semibold text-foreground">{ord.projectTitle || "پروژه صنایع چوب"}</td>
                          <td className="p-2.5 font-semibold text-foreground">
                            {ord.customer
                              ? (ord.customer.fullName || `${ord.customer.firstName || ""} ${ord.customer.lastName || ""}`.trim())
                              : ord.customerName || "—"}
                          </td>
                          <td className="p-2.5 text-center">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {ord.currentStage || "CUTTING"}
                            </Badge>
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold text-foreground">
                            {money(ord.totalCost ? Number(ord.totalCost) : 0)}
                          </td>
                          <td className="p-2.5 text-center">
                            <Badge
                              className={cn(
                                "text-[10px] font-bold",
                                ord.status === "COMPLETED"
                                  ? "bg-emerald-600 text-white"
                                  : ord.status === "IN_PROGRESS"
                                  ? "bg-blue-600 text-white"
                                  : "bg-amber-500 text-stone-950"
                              )}
                            >
                              {ord.status === "COMPLETED"
                                ? "تحویل شده"
                                : ord.status === "IN_PROGRESS"
                                ? "در حال ساخت"
                                : "در صف اجرا"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ─────────────── تب ۳: وضعیت مالی و اعتبار ─────────────── */}
          {activeTab === "FINANCIAL" && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">سقف اعتبار مصوب:</span>
                  <strong className="text-base font-mono font-black text-foreground block">
                    {creditLimit > 0 ? money(creditLimit) : "بدون سقف اعتباری (نقدی)"}
                  </strong>
                  <span className="text-[10px] text-muted-foreground">تایید امور مالی کارخانه</span>
                </div>

                <div className="p-4 rounded-xl border bg-emerald-500/10 border-emerald-500/30 space-y-1">
                  <span className="text-[11px] text-emerald-800 dark:text-emerald-200 block">گردش خرید تجمعی:</span>
                  <strong className="text-base font-mono font-black text-emerald-600 block">
                    {money(totalPurchaseValue)}
                  </strong>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300">مجموع تمام فاکتورها</span>
                </div>

                <div className="p-4 rounded-xl border bg-blue-500/10 border-blue-500/30 space-y-1">
                  <span className="text-[11px] text-blue-800 dark:text-blue-200 block">تخفیف همکاری مصوب:</span>
                  <strong className="text-base font-mono font-black text-blue-600 block">
                    {(customer as any).discountPercent || 5}٪
                  </strong>
                  <span className="text-[10px] text-blue-700 dark:text-blue-300">اعمال خودکار در پیش‌فاکتور</span>
                </div>
              </div>

              <div className="p-4 rounded-xl border bg-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-foreground flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-emerald-600" />
                    شاخص اعتبارسنجی کارفرما:
                  </span>
                  <Badge className="bg-emerald-600 text-white text-[10px]">خوش‌حساب ممتاز</Badge>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  تسویه به موقع بیعانه‌ها در پروژه‌های قبلی و عدم وجود چک برگشتی در سیستم مالی کاردو.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* فوتر پرونده */}
        <div className="p-4 border-t bg-muted/20 flex items-center justify-between">
          <span className="text-xs text-muted-foreground font-mono">
            شناسه پرونده: {customer.id}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs font-bold"
            >
              بستن پرونده
            </Button>
            {onSelectCustomer && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onSelectCustomer(customer);
                  onClose();
                }}
                className="gap-1.5 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs"
              >
                <Check className="size-3.5" />
                انتخاب این کارفرما
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
