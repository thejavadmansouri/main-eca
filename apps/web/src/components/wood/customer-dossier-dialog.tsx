"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Phone,
  MapPin,
  ShieldCheck,
  Coins,
  FolderTree,
  ExternalLink,
  Package,
  Check,
  Users,
  Copy,
  CreditCard,
} from "lucide-react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/states";
import { balanceTextClass } from "@/components/finance-badges";
import { getCustomer } from "@/lib/api";
import { amount, faDate, formatPhoneFa, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Customer } from "@/lib/types";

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

  const effectiveId = customerId || propCustomer?.id || null;

  // دریافت اطلاعات کامل مشتری (شامل پروژه‌های تولید، معرفی‌ها و خلاصه مالی)
  const { data: fetchedCustomer, isLoading: isLoadingCustomer } = useQuery<Customer>({
    queryKey: ["customer-detail", effectiveId],
    queryFn: () => (effectiveId ? getCustomer(effectiveId) : Promise.reject("No ID")),
    enabled: !!effectiveId && open,
  });

  const customer = fetchedCustomer || propCustomer;

  const ownOrders = React.useMemo(
    () => fetchedCustomer?.productionOrders ?? propCustomer?.productionOrders ?? [],
    [fetchedCustomer?.productionOrders, propCustomer?.productionOrders]
  );

  const referredOrders = React.useMemo(
    () => fetchedCustomer?.referredOrders ?? propCustomer?.referredOrders ?? [],
    [fetchedCustomer?.referredOrders, propCustomer?.referredOrders]
  );

  // مجموع ارزش خریدهای قبلی در سفارش‌های تولید
  const totalPurchaseValue = React.useMemo(() => {
    return ownOrders.reduce((sum, ord: any) => {
      const amountVal = ord.salePrice ?? ord.totalCost;
      return sum + (amountVal ? Number(amountVal) : 0);
    }, 0);
  }, [ownOrders]);

  if (!open) return null;

  if (isLoadingCustomer && !customer) {
    return (
      <Dialog open={open} onOpenChange={(op) => !op && onClose()}>
        <DialogContent dir="rtl" className="w-[min(96vw,44rem)] max-w-none p-6 rounded-3xl border-border/80 shadow-2xl">
          <DialogHeader className="sr-only">
            <DialogTitle>در حال بارگذاری پرونده مشتری</DialogTitle>
          </DialogHeader>
          <LoadingState label="در حال بارگذاری پرونده مشتری..." />
        </DialogContent>
      </Dialog>
    );
  }

  if (!customer) return null;

  const fullName = customer.fullName || `${customer.firstName || ""} ${customer.lastName || ""}`.trim();
  const rawPhone = customer.phones?.[0]?.phone || "";
  const rawSecondPhone = customer.phones?.[1]?.phone || "";
  const categoryName = customer.category?.name || "مشتری عادی کاردو";
  const creditLimit = customer.creditLimit ? Number(customer.creditLimit) : 0;
  const creditDays = customer.creditDays ? Number(customer.creditDays) : 0;
  const totalDue = customer.summary?.totalDue ?? 0;
  const totalPurchased = customer.summary?.totalPurchased ?? 0;

  const copyPhone = async (ph: string) => {
    if (!ph) return;
    try {
      await navigator.clipboard.writeText(ph);
      toast.success("شماره تماس کپی شد");
    } catch {
      toast.error("کپی شماره انجام نشد");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(op) => !op && onClose()}>
      <DialogContent dir="rtl" className="w-[min(96vw,68rem)] max-w-none flex flex-col p-0 overflow-hidden font-sans rounded-3xl border-border/80 shadow-2xl">
        {/* هدر پرونده مشتری */}
        <div className="p-5 border-b bg-muted/30 flex items-center justify-between gap-3">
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
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="size-3 text-primary" />
                  {rawPhone ? (
                    <>
                      <span dir="ltr" className="inline-block font-mono tabular-nums text-foreground/85">
                        {formatPhoneFa(rawPhone)}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyPhone(rawPhone)}
                        title="کپی شماره تماس"
                        className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Copy className="size-3" />
                      </button>
                    </>
                  ) : (
                    <span>—</span>
                  )}
                </span>
                {customer.nationalId && (
                  <span className="flex items-center gap-1 font-mono">
                    کد ملی: {toFa(customer.nationalId)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-bold"
            >
              <Link href={`/admin/customers/${customer.id}`} onClick={onClose}>
                <ExternalLink className="size-3.5" />
                بازکردن پرونده کامل
              </Link>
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
        <div className="p-5 space-y-4 text-xs">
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
                  {rawPhone ? (
                    <div className="flex items-center gap-2">
                      <strong dir="ltr" className="inline-block text-sm font-mono font-bold tabular-nums text-foreground">
                        {formatPhoneFa(rawPhone)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => copyPhone(rawPhone)}
                        title="کپی شماره"
                        className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Copy className="size-3" />
                      </button>
                    </div>
                  ) : (
                    <strong className="text-sm font-mono font-bold text-muted-foreground block">—</strong>
                  )}
                  {rawSecondPhone && (
                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span>تماس دوم:</span>
                      <span dir="ltr" className="inline-block font-mono tabular-nums">
                        {formatPhoneFa(rawSecondPhone)}
                      </span>
                    </div>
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
                  {(customer as any).createdAt && (
                    <span className="text-[10px] text-muted-foreground block">تاریخ عضویت: {faDate((customer as any).createdAt)}</span>
                  )}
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
                <div className="max-h-72 overflow-y-auto rounded-xl border">
                  <table className="w-full text-xs text-start">
                    <thead>
                      <tr className="bg-muted/40 border-b text-muted-foreground">
                        <th className="p-2.5 text-start">کد سفارش</th>
                        <th className="p-2.5 text-start">عنوان پروژه</th>
                        <th className="p-2.5 text-center">تاریخ ثبت</th>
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
                          <td className="p-2.5 text-center font-mono text-muted-foreground">{ord.createdAt ? faDate(ord.createdAt) : "—"}</td>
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
                            {money((ord.salePrice ?? ord.totalCost) ? Number(ord.salePrice ?? ord.totalCost) : 0)}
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
                            {money((ord.salePrice ?? ord.totalCost) ? Number(ord.salePrice ?? ord.totalCost) : 0)}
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

          {/* ─────────────── تب ۴: وضعیت مالی و اعتبار ─────────────── */}
          {activeTab === "FINANCIAL" && (
            <div className="space-y-4 animate-in fade-in-50">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border bg-muted/20 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">سقف اعتبار مصوب:</span>
                  <strong className="text-base font-mono font-black text-foreground block tabular-nums">
                    {creditLimit > 0 ? amount(creditLimit) : "بدون سقف اعتباری"}
                  </strong>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <CreditCard className="size-3" />
                    مهلت پیش‌فرض: {creditDays > 0 ? `${toFa(creditDays)} روز` : "نقدی (همان روز)"}
                  </span>
                </div>

                <div className="p-4 rounded-xl border bg-amber-500/10 border-amber-500/30 space-y-1">
                  <span className="text-[11px] text-muted-foreground block">مانده بدهی فعلی دفتر:</span>
                  <strong className={cn("text-base font-mono font-black block tabular-nums", balanceTextClass(totalDue))}>
                    {amount(totalDue)}
                  </strong>
                  <span className="text-[10px] text-muted-foreground">
                    بر اساس گردش حساب واقعی (دفتر کل)
                  </span>
                </div>

                <div className="p-4 rounded-xl border bg-emerald-500/10 border-emerald-500/30 space-y-1">
                  <span className="text-[11px] text-emerald-800 dark:text-emerald-200 block">کل خرید فاکتورشده:</span>
                  <strong className="text-base font-mono font-black text-emerald-600 block tabular-nums">
                    {amount(totalPurchased)}
                  </strong>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300">
                    ارزش سفارش‌های تولید: {money(totalPurchaseValue)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <span className="font-bold text-xs text-foreground flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-primary" />
                    صورتحساب تفصیلی، چک‌ها، دریافت وجه و پیامک‌ها
                  </span>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    برای مشاهده ریز فاکتورها، پیگیری چک‌های در جریان، ثبت دریافت وجه و ارسال پیامک، پرونده کامل مشتری را باز کنید.
                  </p>
                </div>
                <Button asChild size="sm" variant="default" className="gap-1.5 text-xs font-bold shrink-0">
                  <Link href={`/admin/customers/${customer.id}`} onClick={onClose}>
                    <ExternalLink className="size-3.5" />
                    ورود به پرونده کامل
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* فوتر پرونده */}
        <div className="p-4 border-t bg-muted/20 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground font-mono truncate">
            شناسه پرونده: {customer.id}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs font-bold"
            >
              بستن پرونده
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-bold"
            >
              <Link href={`/admin/customers/${customer.id}`} onClick={onClose}>
                <ExternalLink className="size-3.5" />
                بازکردن پرونده کامل
              </Link>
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
