"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { QueryClientContext } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  ChevronLeft,
  FileDown,
  FileSpreadsheet,
  FileText,
  Link2,
  Printer,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SendNotificationDialog } from "@/components/send-notification-dialog";
import { useAuthStore } from "@/lib/auth-store";
import {
  exportSectionAsPdfOrPrint,
  exportVisibleTablesToExcel,
} from "@/lib/document-export";
import { resolveNavContext, type ActiveNavContext } from "@/lib/nav";
import { cn } from "@/lib/utils";

interface DomainTone {
  iconBg: string;
  iconColor: string;
  pillBg: string;
  pillText: string;
}

function getDomainTone(sectionTitle?: string): DomainTone {
  if (!sectionTitle) {
    return {
      iconBg: "bg-[var(--apple-blue-tint)]",
      iconColor: "text-primary",
      pillBg: "bg-[var(--apple-blue-tint)]",
      pillText: "text-[#0066d6] dark:text-[#409cff]",
    };
  }
  if (sectionTitle.includes("کارگاه") || sectionTitle.includes("تولید")) {
    return {
      iconBg: "bg-[var(--apple-orange-tint)]",
      iconColor: "text-[var(--apple-orange)]",
      pillBg: "bg-[var(--apple-orange-tint)]",
      pillText: "text-[var(--apple-orange)]",
    };
  }
  if (sectionTitle.includes("انبار") || sectionTitle.includes("لجستیک")) {
    return {
      iconBg: "bg-[var(--apple-green-tint)]",
      iconColor: "text-[var(--apple-green)]",
      pillBg: "bg-[var(--apple-green-tint)]",
      pillText: "text-[var(--apple-green)]",
    };
  }
  if (sectionTitle.includes("مالی") || sectionTitle.includes("خزانه‌داری")) {
    return {
      iconBg: "bg-[var(--apple-purple-tint)]",
      iconColor: "text-[var(--apple-purple)]",
      pillBg: "bg-[var(--apple-purple-tint)]",
      pillText: "text-[var(--apple-purple)]",
    };
  }
  if (sectionTitle.includes("منابع انسانی")) {
    return {
      iconBg: "bg-[var(--apple-blue-tint)]",
      iconColor: "text-[var(--apple-teal,#0d9488)]",
      pillBg: "bg-[var(--apple-blue-tint)]",
      pillText: "text-[#0066d6] dark:text-[#409cff]",
    };
  }
  if (sectionTitle.includes("تنظیمات")) {
    return {
      iconBg: "bg-[var(--fill-quaternary)]",
      iconColor: "text-foreground/85",
      pillBg: "bg-[var(--fill-quaternary)]",
      pillText: "text-muted-foreground",
    };
  }
  return {
    iconBg: "bg-[var(--apple-blue-tint)]",
    iconColor: "text-[#0066d6] dark:text-[#409cff]",
    pillBg: "bg-[var(--apple-blue-tint)]",
    pillText: "text-[#0066d6] dark:text-[#409cff]",
  };
}

function NavContextResolver({
  pathname,
  onResolve,
}: {
  pathname: string | null;
  onResolve: (ctx: ActiveNavContext | null) => void;
}) {
  const searchParams = useSearchParams();
  const tab = searchParams?.get("tab");
  const ctx = React.useMemo(() => resolveNavContext(pathname, tab), [pathname, tab]);

  React.useEffect(() => {
    onResolve(ctx);
  }, [ctx, onResolve]);

  return null;
}

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** نشان یا برچسب وضعیت کنار عنوان بخش */
  badge?: React.ReactNode;
  /** دکمهٔ بازگشت برای زیرصفحه‌ها */
  backHref?: string;
  backLabel?: string;
  /** امکانات و دکمه‌های اختصاصی همین صفحه */
  actions?: React.ReactNode;
  /** نوار زیرمنو یا تب‌های افقی بخش که یکپارچه زیر سربرگ می‌نشیند */
  subnav?: React.ReactNode;
  /** سفارشی‌سازی چاپ در صفحاتی که چاپ اختصاصی دارند */
  onPrint?: () => void;
  /** سفارشی‌سازی خروجی PDF در صفحاتی که موتور PDF اختصاصی دارند */
  onExportPdf?: (orientation: "portrait" | "landscape") => void;
  /** سفارشی‌سازی خروجی اکسل در صفحاتی که خروجی ساختاریافتهٔ اختصاصی دارند */
  onExportExcel?: () => unknown;
  /** سفارشی‌سازی دکمهٔ به‌روزرسانی داده‌ها */
  onRefresh?: () => unknown;
  /** مخفی‌سازی نوار امکانات کلی در موارد خاص */
  hideUniversalActions?: boolean;
  className?: string;
  /**
   * صفحه داخلِ صفحه‌ی دیگری (مثلاً یک تبِ کارتابل یا اسناد) رندر شده:
   * عنوان و سربرگ کلی را میزبان نشان می‌دهد، پس فقط دکمه‌های اختصاصی می‌مانند.
   */
  compact?: boolean;
}

/**
 * سربرگ و سرمنوی یکپارچهٔ تمام بخش‌های کاردو ERP.
 *
 * ترکیبِ:
 *   ۱. هویت و مسیر منو (آیکون دامنه، مسیر سرگروه منو، عنوان و توضیح بخش)
 *   ۲. امکانات خاص هر صفحه (`actions`)
 *   ۳. امکانات کلی مشترک در تمام صفحات (به‌روزرسانی زنده، چاپ مستقیم، خروجی PDF عمودی/افقی، خروجی اکسل جدول، ارسال اعلان بخش و کپی لینک)
 */
export function PageHeader({
  title,
  description,
  icon: PropIcon,
  badge,
  backHref,
  backLabel = "بازگشت",
  actions,
  subnav,
  onPrint,
  onExportPdf,
  onExportExcel,
  onRefresh,
  hideUniversalActions = false,
  className,
  compact,
}: PageHeaderProps) {
  const pathname = usePathname();
  const queryClient = React.useContext(QueryClientContext);
  const user = useAuthStore((s) => (s && "user" in s ? s.user : undefined));

  const fallbackCtx = React.useMemo(() => resolveNavContext(pathname, null), [pathname]);
  const [navCtx, setNavCtx] = React.useState<ActiveNavContext | null>(fallbackCtx);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isExporting, setIsExporting] = React.useState(false);
  const [notifyOpen, setNotifyOpen] = React.useState(false);

  React.useEffect(() => {
    setNavCtx(resolveNavContext(pathname, null));
  }, [pathname]);

  if (compact) {
    if (!actions) return null;
    return (
      <div
        data-no-print="true"
        className={cn("flex flex-wrap items-center justify-end gap-2", className)}
      >
        {actions}
      </div>
    );
  }

  const effectiveCtx = navCtx ?? fallbackCtx;
  const Icon = PropIcon ?? effectiveCtx?.icon;
  const tone = getDomainTone(effectiveCtx?.sectionTitle);

  const plainTitle =
    typeof title === "string"
      ? title
      : effectiveCtx?.itemTitle || "گزارش بخش کاردو";

  const sectionTrail = effectiveCtx
    ? [effectiveCtx.sectionTitle, effectiveCtx.parentTitle, effectiveCtx.itemTitle]
        .filter(Boolean)
        .join(" › ")
    : undefined;

  const canSendNotify =
    !user?.role || user.role === "ADMIN" || user.role === "MANAGER";

  const handleUniversalRefresh = async () => {
    try {
      setIsRefreshing(true);
      if (onRefresh) {
        await onRefresh();
      } else if (queryClient) {
        await queryClient.invalidateQueries({ type: "active" });
      }
      toast.success("داده‌های این بخش به‌روزرسانی شد");
    } finally {
      window.setTimeout(() => setIsRefreshing(false), 350);
    }
  };

  const handleUniversalPrint = async () => {
    if (onPrint) {
      onPrint();
      return;
    }
    await exportSectionAsPdfOrPrint(null, {
      title: plainTitle,
      subtitle: description,
      sectionTrail,
      printedBy: user?.fullName || user?.username,
      orientation: "portrait",
    });
  };

  const handleUniversalPdf = async (orientation: "portrait" | "landscape") => {
    if (onExportPdf) {
      onExportPdf(orientation);
      return;
    }
    await exportSectionAsPdfOrPrint(null, {
      title: plainTitle,
      subtitle: description,
      sectionTrail,
      printedBy: user?.fullName || user?.username,
      orientation,
    });
  };

  const handleUniversalExcel = async () => {
    try {
      setIsExporting(true);
      if (onExportExcel) {
        await onExportExcel();
        return;
      }
      const count = await exportVisibleTablesToExcel(null, {
        title: plainTitle,
        subtitle: description,
      });
      if (count > 0) {
        toast.success(`فایل اکسل با ${count.toLocaleString("fa-IR")} ردیف دانلود شد`);
      } else {
        toast.info(
          "جدول داده‌ای در نمای فعلی یافت نشد؛ برای ذخیرهٔ کل صفحه از گزینهٔ خروجی PDF استفاده کنید.",
        );
      }
    } catch (err: any) {
      toast.error(err?.message || "خطا در تولید فایل اکسل");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("پیوند مستقیم این بخش کپی شد");
    } catch {
      toast.error("کپی پیوند ممکن نشد");
    }
  };

  return (
    <header
      dir="rtl"
      data-page-header="true"
      className={cn(
        "rounded-[16px] border border-[var(--separator-strong)] bg-card/95 px-4 py-3.5 shadow-2xs backdrop-blur-md transition-colors sm:px-5",
        className,
      )}
    >
      <React.Suspense fallback={null}>
        <NavContextResolver pathname={pathname} onResolve={setNavCtx} />
      </React.Suspense>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* ── سمت راست: هویت بخش، مسیر سرمنو، عنوان و توضیح ── */}
        <div className="flex min-w-0 items-start gap-3">
          {backHref && (
            <Button
              asChild
              variant="outline"
              size="icon"
              data-no-print="true"
              className="mt-0.5 size-9 shrink-0 rounded-[10px]"
              title={backLabel}
              aria-label={backLabel}
            >
              <Link href={backHref}>
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          )}

          {Icon ? (
            <div
              className={cn(
                "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[11px] ring-1 ring-black/[0.04] dark:ring-white/[0.06]",
                tone.iconBg,
                tone.iconColor,
              )}
            >
              <Icon className="size-5" />
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            {effectiveCtx && (
              <div className="mb-0.5 flex flex-wrap items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <span
                  className={cn(
                    "inline-flex items-center rounded-md px-1.5 py-0.2 text-[10.5px] font-semibold",
                    tone.pillBg,
                    tone.pillText,
                  )}
                >
                  {effectiveCtx.sectionTitle}
                </span>
                {effectiveCtx.parentTitle && (
                  <>
                    <ChevronLeft className="size-3 shrink-0 opacity-60" />
                    <span className="truncate">{effectiveCtx.parentTitle}</span>
                  </>
                )}
                {typeof title === "string" &&
                  effectiveCtx.itemTitle &&
                  effectiveCtx.itemTitle !== title && (
                    <>
                      <ChevronLeft className="size-3 shrink-0 opacity-60" />
                      <span className="truncate">{effectiveCtx.itemTitle}</span>
                    </>
                  )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[18px] font-bold leading-snug tracking-[-0.02em] text-foreground sm:text-[20px]">
                {title}
              </h1>
              {badge}
            </div>

            {description ? (
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
        </div>

        {/* ── سمت چپ: امکانات اختصاصی صفحه + امکانات کلی مشترک همهٔ صفحات ── */}
        <div
          data-no-print="true"
          data-page-header-toolbar="true"
          className="flex min-w-0 flex-wrap items-center gap-2 lg:justify-end"
        >
          {actions ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2 [&>div]:max-w-full [&>div.flex]:flex-wrap">
              {actions}
            </div>
          ) : null}

          {actions && !hideUniversalActions ? (
            <span
              aria-hidden="true"
              className="mx-0.5 hidden h-6 w-px bg-[var(--separator-strong)] sm:inline-block"
            />
          ) : null}

          {!hideUniversalActions && (
            <div
              role="toolbar"
              aria-label="ابزارهای عمومی بخش"
              className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--separator)] bg-[var(--fill-quaternary)]/55 p-0.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleUniversalRefresh}
                disabled={isRefreshing}
                title="به‌روزرسانی داده‌های این بخش"
                aria-label="به‌روزرسانی بخش"
                className="h-7 w-7 rounded-[8px] p-0 text-muted-foreground hover:bg-card hover:text-foreground"
              >
                <RefreshCw
                  className={cn("size-3.5", isRefreshing && "animate-spin text-primary")}
                />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleUniversalPrint}
                title="چاپ مستقیم این صفحه"
                aria-label="چاپ صفحه"
                className="h-7 gap-1 rounded-[8px] px-2 text-[11.5px] font-medium text-muted-foreground hover:bg-card hover:text-foreground"
              >
                <Printer className="size-3.5 text-primary" />
                <span className="hidden sm:inline">چاپ</span>
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isExporting}
                    title="خروجی PDF، اکسل و ابزارهای بخش"
                    aria-label="خروجی و ابزارهای بخش"
                    className="h-7 gap-1 rounded-[8px] px-2 text-[11.5px] font-medium text-muted-foreground hover:bg-card hover:text-foreground"
                  >
                    <FileDown className="size-3.5 text-rose-600 dark:text-rose-400" />
                    <span className="hidden sm:inline">خروجی / PDF</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-56 rounded-[12px] p-1.5 text-xs"
                >
                  <DropdownMenuLabel className="px-2 py-1 text-[11px] font-bold text-muted-foreground">
                    خروجی و چاپ این بخش
                  </DropdownMenuLabel>

                  <DropdownMenuItem
                    onClick={() => handleUniversalPdf("portrait")}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <FileText className="size-3.5 text-rose-600" />
                    <span>خروجی PDF استاندارد (A4 عمودی)</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => handleUniversalPdf("landscape")}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <FileText className="size-3.5 text-amber-600" />
                    <span>خروجی PDF عریض جداول (A4 افقی)</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleUniversalExcel}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <FileSpreadsheet className="size-3.5 text-emerald-600" />
                    <span>خروجی اکسل جدول صفحه (.xlsx)</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem
                    onClick={handleUniversalPrint}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <Printer className="size-3.5 text-primary" />
                    <span>چاپ مستقیم صفحه</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleCopyLink}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <Link2 className="size-3.5 text-muted-foreground" />
                    <span>کپی پیوند مستقیم این بخش</span>
                  </DropdownMenuItem>

                  {canSendNotify && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setNotifyOpen(true)}
                        className="cursor-pointer gap-2 rounded-[8px] font-medium text-primary"
                      >
                        <Bell className="size-3.5 text-primary" />
                        <span>ارسال اعلان یا ارجاع این بخش</span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>

      {subnav ? (
        <div
          data-no-print="true"
          className="mt-3 border-t border-[var(--separator)] pt-2.5"
        >
          {subnav}
        </div>
      ) : null}

      {notifyOpen && (
        <SendNotificationDialog
          open={notifyOpen}
          onOpenChange={setNotifyOpen}
          defaultLinkUrl={effectiveCtx?.activeHref || pathname || undefined}
          defaultTitle={`بررسی بخش «${plainTitle}»`}
        />
      )}
    </header>
  );
}
