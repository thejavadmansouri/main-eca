"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { QueryClientContext } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  ClipboardCopy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Link2,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Pin,
  PinOff,
  Printer,
  RefreshCw,
  Timer,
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
import { SharePageChatDialog } from "@/components/share-page-chat-dialog";
import { useAuthStore } from "@/lib/auth-store";
import {
  copyVisibleTableToClipboard,
  exportSectionAsPdfOrPrint,
  exportVisibleTablesToExcel,
  hasVisibleDataTable,
} from "@/lib/document-export";
import { resolveNavContext, type ActiveNavContext } from "@/lib/nav";
import { useSidebarPins } from "@/lib/sidebar-pins";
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
 *   ۳. نوار باریک و مینیمال ابزارهای عمومی در بالا سمت چپ (رفرش، چاپ، اکسل هوشمند، سنجاق به منو، کپی لینک، ارسال پیام، ارسال اعلان و ابزارهای بیشتر)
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
  const userKey = user?.id ?? "guest";
  const { pinnedSet, togglePin } = useSidebarPins(userKey);

  const fallbackCtx = React.useMemo(() => resolveNavContext(pathname, null), [pathname]);
  const [navCtx, setNavCtx] = React.useState<ActiveNavContext | null>(fallbackCtx);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isExporting, setIsExporting] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [autoRefresh, setAutoRefresh] = React.useState(false);
  const [hasTable, setHasTable] = React.useState(false);
  const [notifyOpen, setNotifyOpen] = React.useState(false);
  const [chatShareOpen, setChatShareOpen] = React.useState(false);

  React.useEffect(() => {
    setNavCtx(resolveNavContext(pathname, null));
    setAutoRefresh(false);
  }, [pathname]);

  // تشخیص هوشمند وجود جدول/فرم داده‌ای در نمای فعلی برای نمایش دکمه اکسل و کپی جدول
  React.useEffect(() => {
    if (compact || hideUniversalActions || typeof document === "undefined") {
      setHasTable(false);
      return;
    }

    const checkTable = () => setHasTable(hasVisibleDataTable());
    checkTable();

    const target =
      document.querySelector<HTMLElement>('[data-section-printable="true"]') ??
      document.querySelector<HTMLElement>("main");
    if (!target || typeof MutationObserver === "undefined") return;

    const observer = new MutationObserver(() => {
      checkTable();
    });
    observer.observe(target, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [compact, hideUniversalActions, pathname]);

  const handleUniversalRefresh = React.useCallback(
    async (quiet = false) => {
      try {
        setIsRefreshing(true);
        if (onRefresh) {
          await onRefresh();
        } else if (queryClient) {
          await queryClient.invalidateQueries({ type: "active" });
        }
        if (!quiet) {
          toast.success("داده‌های این بخش به‌روزرسانی شد");
        }
      } finally {
        window.setTimeout(() => setIsRefreshing(false), 350);
      }
    },
    [onRefresh, queryClient],
  );

  // رفرش خودکار هر ۳۰ ثانیه در صورت فعال‌سازی کاربر
  React.useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void handleUniversalRefresh(true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, handleUniversalRefresh]);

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

  const pinTargetHref = effectiveCtx?.activeHref || pathname || "";
  const isPinned = Boolean(pinTargetHref && pinnedSet.has(pinTargetHref));
  const showExcelAction = Boolean(onExportExcel) || hasTable;

  const currentPageUrl =
    typeof window !== "undefined" ? window.location.href : pinTargetHref;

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

  const handleCopyTable = async () => {
    try {
      const count = await copyVisibleTableToClipboard(null);
      if (count > 0) {
        toast.success(`${count.toLocaleString("fa-IR")} ردیف جدول در کلیپ‌بورد کپی شد`);
      } else {
        toast.info("جدول داده‌ای برای کپی در نمای فعلی یافت نشد");
      }
    } catch {
      toast.error("کپی جدول در کلیپ‌بورد ممکن نشد");
    }
  };

  const handleTogglePin = () => {
    if (!pinTargetHref) return;
    const res = togglePin(pinTargetHref);
    toast.success(
      res.pinned
        ? `«${plainTitle}» به بالای منوی کناری سنجاق شد`
        : `«${plainTitle}» از سنجاق‌شده‌ها حذف شد`,
    );
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      toast.success("پیوند مستقیم این بخش کپی شد");
      window.setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      toast.error("کپی پیوند ممکن نشد");
    }
  };

  const handleOpenInNewTab = () => {
    if (typeof window === "undefined") return;
    window.open(window.location.href, "_blank", "noopener,noreferrer");
  };

  const handleToggleFocusMode = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("kardo:toggle-sidebar-collapse"));
  };

  return (
    <header
      dir="rtl"
      data-page-header="true"
      className={cn(
        "rounded-[12px] border border-[var(--separator-strong)] bg-card/95 px-3.5 py-2.5 shadow-2xs backdrop-blur-md transition-colors sm:px-4",
        className,
      )}
    >
      <React.Suspense fallback={null}>
        <NavContextResolver pathname={pathname} onResolve={setNavCtx} />
      </React.Suspense>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* ── سمت راست: هویت بخش، مسیر سرمنو، عنوان و توضیح ── */}
        <div className="flex min-w-0 items-start gap-2.5">
          {backHref && (
            <Button
              asChild
              variant="outline"
              size="icon"
              data-no-print="true"
              className="mt-0.5 size-8 shrink-0 rounded-[9px]"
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
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] ring-1 ring-black/[0.04] dark:ring-white/[0.06]",
                tone.iconBg,
                tone.iconColor,
              )}
            >
              <Icon className="size-4.5" />
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            {effectiveCtx && (
              <div className="mb-0.5 flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-muted-foreground">
                <span
                  className={cn(
                    "inline-flex items-center rounded-md px-1.5 py-0 text-[10px] font-semibold",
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
              <h1 className="text-[16px] font-bold leading-snug tracking-[-0.02em] text-foreground sm:text-[18px]">
                {title}
              </h1>
              {badge}
            </div>

            {description ? (
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
        </div>

        {/* ── سمت چپ: امکانات اختصاصی صفحه + نوار باریک و مینیمال ابزارهای عمومی ── */}
        <div
          data-no-print="true"
          data-page-header-toolbar="true"
          className="flex min-w-0 flex-wrap items-center gap-1.5 lg:justify-end"
        >
          {actions ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 [&>div]:max-w-full [&>div.flex]:flex-wrap">
              {actions}
            </div>
          ) : null}

          {actions && !hideUniversalActions ? (
            <span
              aria-hidden="true"
              className="mx-0.5 hidden h-5 w-px bg-[var(--separator-strong)] sm:inline-block"
            />
          ) : null}

          {!hideUniversalActions && (
            <div
              role="toolbar"
              aria-label="ابزارهای عمومی بخش"
              className="inline-flex h-7 items-center gap-0.5 rounded-[9px] border border-[var(--separator)] bg-[var(--fill-quaternary)]/65 px-0.5"
            >
              {/* ۱. به‌روزرسانی */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void handleUniversalRefresh(false)}
                disabled={isRefreshing}
                title={
                  autoRefresh
                    ? "به‌روزرسانی داده‌ها (رفرش خودکار هر ۳۰ ثانیه فعال است)"
                    : "به‌روزرسانی داده‌های این بخش"
                }
                aria-label="به‌روزرسانی بخش"
                className="relative size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-foreground"
              >
                <RefreshCw
                  className={cn("size-3.5", isRefreshing && "animate-spin text-primary")}
                />
                {autoRefresh && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 end-0.5 size-1.5 rounded-full bg-emerald-500"
                  />
                )}
              </Button>

              {/* ۲. چاپ مستقیم صفحه */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleUniversalPrint}
                title="چاپ صفحه"
                aria-label="چاپ صفحه"
                className="size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-primary"
              >
                <Printer className="size-3.5" />
              </Button>

              {/* ۳. خروجی اکسل (فقط در صفحات دارای جدول/فرم داده‌ای یا خروجی اختصاصی) */}
              {showExcelAction && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleUniversalExcel}
                  disabled={isExporting}
                  title="خروجی اکسل (.xlsx)"
                  aria-label="خروجی اکسل"
                  className="size-6 rounded-[7px] p-0 text-emerald-600 hover:bg-card hover:text-emerald-700 dark:text-emerald-400"
                >
                  <FileSpreadsheet className="size-3.5" />
                </Button>
              )}

              <span
                aria-hidden="true"
                className="mx-0.5 h-3.5 w-px bg-[var(--separator)]"
              />

              {/* ۴. سنجاق به منو */}
              {pinTargetHref && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleTogglePin}
                  aria-pressed={isPinned}
                  title={isPinned ? "حذف سنجاق از منو" : "سنجاق این صفحه به منو"}
                  aria-label={isPinned ? "حذف سنجاق از منو" : "سنجاق به منو"}
                  className={cn(
                    "size-6 rounded-[7px] p-0 transition-colors",
                    isPinned
                      ? "bg-primary/12 text-primary hover:bg-primary/20"
                      : "text-muted-foreground hover:bg-card hover:text-foreground",
                  )}
                >
                  {isPinned ? (
                    <PinOff className="size-3.5" />
                  ) : (
                    <Pin className="size-3.5" />
                  )}
                </Button>
              )}

              {/* ۵. کپی پیوند مستقیم صفحه */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleCopyLink}
                title="کپی پیوند مستقیم این صفحه"
                aria-label="کپی پیوند صفحه"
                className="size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-foreground"
              >
                {copiedLink ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Link2 className="size-3.5" />
                )}
              </Button>

              {/* ۶. ارسال پیام در پیام‌رسان کاردو */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setChatShareOpen(true)}
                title="ارسال پیام و پیوند این صفحه در پیام‌رسان کاردو"
                aria-label="ارسال پیام در پیام‌رسان"
                className="size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-sky-600"
              >
                <MessageSquare className="size-3.5" />
              </Button>

              {/* ۷. ارسال اعلان به این بخش */}
              {canSendNotify && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setNotifyOpen(true)}
                  title="ارسال اعلان یا ارجاع به این بخش"
                  aria-label="ارسال اعلان به این بخش"
                  className="size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-amber-600"
                >
                  <Bell className="size-3.5" />
                </Button>
              )}

              {/* ۸. گزینه‌های کاربردی بیشتر */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="گزینه‌های بیشتر صفحه"
                    aria-label="گزینه‌های بیشتر صفحه"
                    className="size-6 rounded-[7px] p-0 text-muted-foreground hover:bg-card hover:text-foreground"
                  >
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-56 rounded-[12px] p-1.5 text-xs"
                >
                  <DropdownMenuLabel className="px-2 py-1 text-[10.5px] font-bold text-muted-foreground">
                    خروجی و چاپ پیشرفته
                  </DropdownMenuLabel>

                  <DropdownMenuItem
                    onClick={() => handleUniversalPdf("portrait")}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <FileText className="size-3.5 text-rose-600" />
                    <span>خروجی PDF (A4 عمودی)</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => handleUniversalPdf("landscape")}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <FileText className="size-3.5 text-amber-600" />
                    <span>خروجی PDF عریض (A4 افقی)</span>
                  </DropdownMenuItem>

                  {hasTable && (
                    <DropdownMenuItem
                      onClick={handleCopyTable}
                      className="cursor-pointer gap-2 rounded-[8px] font-medium"
                    >
                      <ClipboardCopy className="size-3.5 text-emerald-600" />
                      <span>کپی جدول در کلیپ‌بورد</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuSeparator />

                  <DropdownMenuLabel className="px-2 py-1 text-[10.5px] font-bold text-muted-foreground">
                    ابزارهای کاربردی نمایش
                  </DropdownMenuLabel>

                  <DropdownMenuItem
                    onClick={handleOpenInNewTab}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <ExternalLink className="size-3.5 text-sky-600" />
                    <span>باز کردن در تب جدید</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleToggleFocusMode}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <Maximize2 className="size-3.5 text-indigo-600" />
                    <span>حالت تمرکز (جمع/باز کردن منو)</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => {
                      setAutoRefresh((prev) => {
                        const next = !prev;
                        toast.info(
                          next
                            ? "به‌روزرسانی خودکار هر ۳۰ ثانیه فعال شد"
                            : "به‌روزرسانی خودکار متوقف شد",
                        );
                        return next;
                      });
                    }}
                    className="cursor-pointer gap-2 rounded-[8px] font-medium"
                  >
                    <Timer
                      className={cn(
                        "size-3.5",
                        autoRefresh ? "text-emerald-600" : "text-muted-foreground",
                      )}
                    />
                    <span>
                      {autoRefresh
                        ? "توقف به‌روزرسانی خودکار"
                        : "به‌روزرسانی خودکار (هر ۳۰ ثانیه)"}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>

      {subnav ? (
        <div
          data-no-print="true"
          className="mt-2.5 border-t border-[var(--separator)] pt-2"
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

      {chatShareOpen && (
        <SharePageChatDialog
          open={chatShareOpen}
          onOpenChange={setChatShareOpen}
          pageTitle={plainTitle}
          pageUrl={currentPageUrl}
        />
      )}
    </header>
  );
}
