"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ClipboardList,
  ExternalLink,
  Factory,
  FileText,
  Globe,
  Info,
  Lock,
  PackageCheck,
  RefreshCw,
} from "lucide-react";

import { getReservationBreakdown } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { faDate, toFa } from "@/lib/format";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { KardoCodeChip, KardoStatusPill } from "./index";

const WORKSHOP_STATUS_FA: Record<string, string> = {
  PLANNED: "برنامه‌ریزی‌شده",
  IN_PROGRESS: "در حال تولید",
  QUALITY_CHECK: "کنترل کیفیت",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغوشده",
};

export interface KardoReservationDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string | null;
  productName?: string | null;
  productSku?: string | null;
  reservedHint?: number | null;
  warehouseFilterName?: string | null;
  returnFocusTo?: HTMLElement | null;
}

export function KardoReservationDrawer({
  open,
  onOpenChange,
  productId,
  productName,
  productSku,
  reservedHint,
  warehouseFilterName,
  returnFocusTo,
}: KardoReservationDrawerProps) {
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const canViewReserved =
    role === "ADMIN" || role === "MANAGER" || role === "SALES";
  const canOpenOnlineOrders = role === "ADMIN" || Boolean(user?.canManageSite);
  const canOpenWorkshop = role === "ADMIN" || role === "MANAGER";

  const query = useQuery({
    queryKey: ["reservation-breakdown", productId],
    queryFn: () => getReservationBreakdown(productId!),
    enabled: open && Boolean(productId) && canViewReserved,
    retry: 1,
  });

  const data = query.data;
  const pickTasks = data?.pickTasks ?? [];
  const quotations = data?.quotations ?? [];
  const onlineOrders = data?.onlineOrders ?? [];
  const workshopOrders = data?.workshopOrders ?? [];

  const totalDocs =
    pickTasks.length +
    quotations.length +
    onlineOrders.length +
    workshopOrders.length;

  const errorInfo = React.useMemo(() => {
    if (!query.isError) return null;
    const err = query.error;
    if (err instanceof ApiException) {
      if (err.status === 403) {
        return {
          title: "عدم دسترسی به جزئیات رزرو",
          message: err.message || "نقش فعلی شما مجاز به مشاهده تفکیک رزرو نیست.",
          forbidden: true,
        };
      }
      if (err.status === 404) {
        return {
          title: "کالا یافت نشد",
          message: err.message || "اطلاعات این کالا برای استعلام رزرو موجود نیست.",
          forbidden: false,
        };
      }
      return {
        title: "خطا در دریافت تفکیک رزرو",
        message: err.message,
        forbidden: false,
      };
    }
    return {
      title: "خطا در ارتباط با سرور",
      message: "بارگذاری تفکیک رزرو ناموفق بود. دوباره تلاش کنید.",
      forbidden: false,
    };
  }, [query.isError, query.error]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-[95vw] sm:max-w-lg p-0 flex flex-col"
        onCloseAutoFocus={(e) => {
          if (returnFocusTo && typeof returnFocusTo.focus === "function") {
            e.preventDefault();
            returnFocusTo.focus();
          }
        }}
      >
        <SheetHeader className="border-b border-border bg-muted/30 px-5 py-4">
          <div className="flex items-start justify-between gap-2 pe-6">
            <div className="min-w-0">
              <SheetTitle className="flex items-center gap-2 text-base font-bold">
                <PackageCheck className="size-4 shrink-0 text-primary" />
                <span className="truncate">جزئیات رزرو موجودی</span>
              </SheetTitle>
              <SheetDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  {productName || "کالای انتخابی"}
                </span>
                {productSku && <KardoCodeChip value={productSku} maxLen={16} />}
                {typeof reservedHint === "number" && reservedHint > 0 && (
                  <KardoStatusPill
                    tone="warning"
                    label={`رزرو اعلام‌شده: ${toFa(reservedHint)}`}
                  />
                )}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* اطلاعیه صادقانهٔ دامنه داده (کل کالا در سطح کل سیستم) */}
          <div className="rounded-[10px] border border-sky-500/30 bg-sky-500/8 p-3 text-xs leading-relaxed text-sky-900 dark:text-sky-200">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <div className="space-y-1">
                <p className="font-semibold">
                  دامنهٔ داده: تفکیک رزرو کل کالا در سطح کل سیستم (همهٔ انبارها)
                </p>
                <p className="text-[11px] opacity-90">
                  مقادیر رزرو از اسناد بازِ کارهای برداشت، پیش‌فاکتورهای معتبر، سفارش‌های آنلاین و سفارش‌های فعال کارگاه خوانده می‌شوند و به انبارِ قفسه محدود نیستند.
                </p>
                {warehouseFilterName && warehouseFilterName !== "همه انبارها" && (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    توجه: جدول پشت این پنجره روی انبار «{warehouseFilterName}» فیلتر شده، اما تفکیک رزرو زیر مربوط به کل موجودی این کالا در تمام انبارهاست.
                  </p>
                )}
              </div>
            </div>
          </div>

          {!canViewReserved ? (
            <div className="rounded-[10px] border border-destructive/30 bg-destructive/8 p-4 text-xs text-destructive space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <Lock className="size-4" />
                دسترسی غیرمجاز
              </div>
              <p>
                مشاهدهٔ تفکیک رزرو موجودی در بک‌اند فقط برای نقش‌های مدیر کل، مدیر و فروشنده مجاز است.
              </p>
            </div>
          ) : query.isLoading ? (
            <div className="space-y-3" data-testid="reservation-loading">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-20 animate-pulse rounded-[10px] border border-border bg-muted/50"
                />
              ))}
            </div>
          ) : errorInfo ? (
            <div className="rounded-[10px] border border-destructive/30 bg-destructive/8 p-4 text-xs space-y-3">
              <div className="flex items-center gap-2 font-bold text-destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{errorInfo.title}</span>
              </div>
              <p className="text-foreground/85">{errorInfo.message}</p>
              {!errorInfo.forbidden && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => query.refetch()}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className="size-3.5" />
                  تلاش مجدد
                </Button>
              )}
            </div>
          ) : totalDocs === 0 ? (
            <div className="rounded-[10px] border border-dashed border-border bg-muted/20 p-6 text-center space-y-1.5">
              <PackageCheck className="mx-auto size-7 text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-semibold text-foreground">
                رزرو فعالی برای این کالا ثبت نشده است
              </p>
              <p className="text-xs text-muted-foreground">
                در حال حاضر هیچ کار برداشت باز، پیش‌فاکتور معتبر، سفارش آنلاین یا سفارش کارگاهی این کالا را قفل نکرده است.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* ۱. کارهای برداشت باز */}
              <section className="rounded-[10px] border border-border bg-card">
                <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-muted/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <ClipboardList className="size-3.5 text-primary" />
                    کارهای برداشت باز انبار
                  </div>
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                    {toFa(pickTasks.length)} مورد
                  </Badge>
                </header>
                {pickTasks.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-muted-foreground">
                    کار برداشت بازی وجود ندارد.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {pickTasks.map((t) => (
                      <li
                        key={t.taskId}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                            <span>
                              {t.invoiceNumber != null
                                ? `بابت فاکتور ${toFa(t.invoiceNumber)}`
                                : "کار برداشت انبار"}
                            </span>
                            <KardoCodeChip value={t.taskId} maxLen={12} />
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {t.assignedTo ? `مسئول: ${t.assignedTo}` : "بدون مسئول"} ·{" "}
                            {faDate(t.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <KardoStatusPill
                            tone="warning"
                            label={`${toFa(t.quantity)} عدد`}
                          />
                          <Link
                            href="/admin/inbox?tab=tasks"
                            className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            مشاهده
                            <ExternalLink className="size-3" />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ۲. پیش‌فاکتورهای معتبر */}
              <section className="rounded-[10px] border border-border bg-card">
                <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-muted/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <FileText className="size-3.5 text-primary" />
                    پیش‌فاکتورهای معتبر (بدون کار برداشت)
                  </div>
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                    {toFa(quotations.length)} مورد
                  </Badge>
                </header>
                {quotations.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-muted-foreground">
                    پیش‌فاکتور فعالی وجود ندارد.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {quotations.map((q) => (
                      <li
                        key={q.quotationId}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-foreground">
                            پیش‌فاکتور #{toFa(q.number)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {q.customer || "مشتری عمومی"} · اعتبار تا{" "}
                            {faDate(q.validUntil)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <KardoStatusPill
                            tone="info"
                            label={`${toFa(q.quantity)} عدد`}
                          />
                          <Link
                            href="/admin/quotations"
                            className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            پیش‌فاکتورها
                            <ExternalLink className="size-3" />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ۳. سفارش‌های آنلاین */}
              <section className="rounded-[10px] border border-border bg-card">
                <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-muted/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <Globe className="size-3.5 text-primary" />
                    سفارش‌های آنلاین (کسر موجودی نشده)
                  </div>
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                    {toFa(onlineOrders.length)} مورد
                  </Badge>
                </header>
                {onlineOrders.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-muted-foreground">
                    سفارش آنلاینی وجود ندارد.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {onlineOrders.map((o) => (
                      <li
                        key={o.orderId}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="font-semibold text-foreground">
                          سفارش سایت #{toFa(o.number)}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <KardoStatusPill
                            tone="brand"
                            label={`${toFa(o.quantity)} عدد`}
                          />
                          {canOpenOnlineOrders && (
                            <Link
                              href="/admin/online-orders"
                              className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                            >
                              صف آنلاین
                              <ExternalLink className="size-3" />
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ۴. سفارش‌های فعال کارگاه چوب */}
              <section className="rounded-[10px] border border-border bg-card">
                <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-muted/30">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <Factory className="size-3.5 text-primary" />
                    سفارش‌های فعال کارگاه تولید
                  </div>
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                    {toFa(workshopOrders.length)} مورد
                  </Badge>
                </header>
                {workshopOrders.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-muted-foreground">
                    سفارش فعال کارگاهی این کالا را رزرو نکرده است.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {workshopOrders.map((w) => (
                      <li
                        key={w.orderId}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                            <KardoCodeChip value={w.code} maxLen={14} />
                            {w.projectTitle && (
                              <span className="truncate max-w-[160px]">
                                {w.projectTitle}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {w.customerName || "مشتری"} · وضعیت:{" "}
                            {WORKSHOP_STATUS_FA[w.status] ?? w.status}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <KardoStatusPill
                            tone="warning"
                            label={`${toFa(w.reservedQuantity)} عدد`}
                          />
                          {canOpenWorkshop && (
                            <Link
                              href={`/admin/wood-industry?order=${encodeURIComponent(w.orderId)}`}
                              className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                            >
                              پرونده سفارش
                              <ExternalLink className="size-3" />
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
