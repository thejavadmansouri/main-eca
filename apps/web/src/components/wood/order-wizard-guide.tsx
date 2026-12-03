"use client";

import * as React from "react";
import {
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Info,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  X,
  ExternalLink,
  RotateCcw,
  Plus,
  Scissors,
  Ruler,
  Calculator,
  Warehouse,
  Send,
  UserCheck,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/types";

// ─────────────────────────────────────────────────────────────────────────────
// ۱. کارت شروع کار برای ورود اول («اولین سفارش در کاردو»)
// ─────────────────────────────────────────────────────────────────────────────

interface FirstOrderWelcomeCardProps {
  userId?: string;
  onStartOrder: () => void;
  isOpen?: boolean;
  onClose?: () => void;
  className?: string;
}

export function FirstOrderWelcomeCard({
  userId = "anonymous",
  onStartOrder,
  isOpen,
  onClose,
  className,
}: FirstOrderWelcomeCardProps) {
  const storageKey = `kardo:first-order-guide-dismissed:${userId}`;
  const [dismissed, setDismissed] = React.useState<boolean>(true);
  const [mounted, setMounted] = React.useState<boolean>(false);

  React.useEffect(() => {
    setMounted(true);
    try {
      const isDismissed = localStorage.getItem(storageKey) === "true";
      setDismissed(isDismissed);
    } catch {
      setDismissed(false);
    }
  }, [storageKey]);

  // اگر کنترل از خارج به صورت صریح فرستاده شده (مثلاً کلیک روی دکمه راهنما)
  const isVisible = isOpen !== undefined ? isOpen : mounted && !dismissed;

  const handleDismiss = () => {
    try {
      localStorage.setItem(storageKey, "true");
    } catch {}
    setDismissed(true);
    if (onClose) onClose();
  };

  if (!isVisible) return null;

  return (
    <div
      role="region"
      aria-label="راهنمای ثبت اولین سفارش در کاردو"
      className={cn(
        "rounded-2xl border border-primary/30 bg-gradient-to-br from-card via-card to-primary/5 p-4 sm:p-5 shadow-sm transition-all relative overflow-hidden text-right",
        className
      )}
      dir="rtl"
    >
      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-emerald-500 via-primary to-blue-500" />

      {/* سربرگ کارت */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-2xs">
            <Sparkles className="size-5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-foreground">
                اولین سفارش در کاردو — راهنمای شروع سریع کارگاه
              </h2>
              <Badge className="bg-primary/10 text-primary border border-primary/30 text-[10px] font-bold">
                راهنمای کاربری
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              از شناسایی طرف قرارداد تا ثبت سفارش در سه گام
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          title="بستن این راهنما"
          aria-label="بستن راهنما"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* سه گام ثبت سفارش */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 my-3.5">
        {/* گام ۱ */}
        <div className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-primary font-bold">
            <span className="size-5 rounded-full bg-primary/15 flex items-center justify-center text-[11px] font-mono">
              ۱
            </span>
            <span>مشتری و پروژه</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            مشتری نهایی را انتخاب کنید. در پروژه همکار، همکار طرف حساب است و مشتری نهایی برای ارتباط و نصب ثبت می‌شود.
          </p>
        </div>

        {/* گام ۲ */}
        <div className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-bold">
            <span className="size-5 rounded-full bg-blue-500/15 flex items-center justify-center text-[11px] font-mono">
              ۲
            </span>
            <span>مشخصات ساخت</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            ابعاد قطعات را دستی بزنید یا از اکسل پیست کنید. اگر ابعاد آماده نیست، «نیاز به اندازه‌گیری در محل» را بزنید.
          </p>
        </div>

        {/* گام ۳ */}
        <div className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold">
            <span className="size-5 rounded-full bg-amber-500/15 flex items-center justify-center text-[11px] font-mono">
              ۳
            </span>
            <span>قیمت و ثبت سفارش</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            نرخ‌ها و شرایط پرداخت را بررسی کنید. در صورت نیاز، تحویل و پیامک را تنظیم کنید.
          </p>
        </div>

      </div>

      {/* دکمه‌های اقدام */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/60 flex-wrap">
        <div className="text-[11px] text-muted-foreground">
          می‌توانید در هر زمان از دکمهٔ «راهنمای شروع» بالای صفحه این کارت را دوباره باز کنید.
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleDismiss}
            className="text-xs text-muted-foreground hover:text-foreground h-8 cursor-pointer"
          >
            رد کردن و متوجه شدم
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              handleDismiss();
              onStartOrder();
            }}
            className="text-xs font-bold gap-1.5 h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>شروع سفارش جدید</span>
            <ArrowLeft className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ۲. کامپوننت راهنمای بالای هر گام (اکاردئونی و اختیاری / غیرمسدودکننده)
// ─────────────────────────────────────────────────────────────────────────────

interface StepGuidanceProps {
  step: number;
  className?: string;
}

export function StepGuidance({ step, className }: StepGuidanceProps) {
  const [isOpen, setIsOpen] = React.useState<boolean>(false);

  const guideContent = React.useMemo(() => {
    switch (step) {
      case 1:
        return {
          title: "راهنمای گام ۱: شناسایی مشتری و منشأ پروژه (ORD-01)",
          summary: "طرف قرارداد، پرداخت‌کننده و تحویل‌گیرنده را مشخص کنید.",
          tips: [
            "در «مراجعهٔ مستقیم»، فاکتور، سند پرداخت و پیامک رهگیری همگی به نام مشتری نهایی صادر می‌شوند.",
            "در «سفارش همکار»، همکار معرف طرف اصلی حساب و پرداخت است؛ مشتری نهایی صرفاً برای هماهنگی محل، طراحی یا نصب در سوابق ذخیره می‌شود و معرف مستقیماً مستحق پورسانت یا مالک متریال نمی‌شود.",
            "اگر شماره تماس قبلاً در سیستم ثبت شده باشد، دکمه «انتخاب پرونده موجود» فعال می‌شود. تشابه نام به‌تنهایی دلیل ادغام پرونده نیست.",
          ],
        };
      case 2:
        return {
          title: "راهنمای گام ۲: مشخصات فنی و اندازه‌ها (ORD-02 & ORD-03)",
          summary: "روش ورود ابعاد را متناسب با وضعیت فعلی پروژه انتخاب کنید.",
          tips: [
            "در صورت انتخاب فرمول می‌توانید مسیر تولید و موجودی انبار را همین‌جا بررسی کنید. استعلام موجودی باعث رزرو نمی‌شود.",
            "یونیت‌های هوشمند: با انتخاب مدل‌های استاندارد (زمینی، هوایی، کشودار، زیرسینک)، ابعاد و کسر ضخامت‌ها خودکار محاسبه می‌شوند.",
            "ورود جدول از اکسل: متن سطرهای اکسل را کپی و مستقیماً Paste کنید (سیستم نیازی به آپلود فایل ندارد).",
            "نیاز به اندازه‌گیری: اگر هنوز ابعاد دقیق مشخص نیست، این گزینه را انتخاب کنید تا سفارش به عنوان درخواست ذخیره شده و پس از اندازه‌گیری در محل کارگاه تکمیل شود. در این حالت قیمت قطعی و خرید انبار محاسبه نمی‌شود.",
          ],
        };
      case 3:
        return {
          title: "راهنمای گام ۳: قیمت، تحویل و ثبت سفارش",
          summary: "نرخ‌ها، نوع سند و شرایط تحویل را بررسی کنید.",
          tips: [
            "پیش‌فاکتور استعلامی: جهت ارائه قیمت اولیه و مذاکره است و متریال در انبار قفل نمی‌شود.",
            "فاکتور قطعی: سند نهایی تعهد کارگاه است؛ ورود به خط تولید پس از ثبت بیعانه یا مجوز اعتباری مدیر انجام می‌پذیرد.",
            "نرخ‌های دستی قابل ویرایش‌اند؛ از ثبت قیمت صفر یا مقادیر صوری خودداری نمایید.",
          ],
        };
      default:
        return null;
    }
  }, [step]);

  if (!guideContent) return null;

  return (
    <div className={cn("rounded-xl border border-border/70 bg-card overflow-hidden text-right text-xs", className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2.5 sm:px-3 text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2">
          <HelpCircle className="size-4 text-primary" />
          <span className="font-bold text-foreground text-xs">{guideContent.title}</span>
          <span className="text-[11px] text-muted-foreground hidden sm:inline">• {guideContent.summary}</span>
        </div>
        <div className="flex items-center gap-1 text-[11px] font-bold text-primary">
          <span>{isOpen ? "بستن توضیحات" : "مشاهده راهنمای مرحله"}</span>
          {isOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </div>
      </button>

      {isOpen && (
        <div className="p-3 border-t border-border/60 bg-muted/20 space-y-2 animate-in fade-in-50">
          <ul className="space-y-1.5 ps-4 list-disc text-muted-foreground text-[11px] leading-relaxed">
            {guideContent.tips.map((tip, idx) => (
              <li key={idx}>
                <span className="text-foreground">{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ۳. جعبه پیام‌های زمینه‌ای در کنار فیلدها و تصمیمات (Contextual Action Callout)
// ─────────────────────────────────────────────────────────────────────────────

export interface ContextualNoticeProps {
  variant?: "info" | "warning" | "critical" | "success";
  title: string;
  reason: string;
  action?: {
    label: string;
    onClick?: () => void;
    href?: string;
  };
  userRole?: Role;
  allowedRoles?: Role[];
  unauthorizedNotice?: string;
  className?: string;
}

export function ContextualNotice({
  variant = "info",
  title,
  reason,
  action,
  userRole,
  allowedRoles,
  unauthorizedNotice,
  className,
}: ContextualNoticeProps) {
  const isAuthorized = !allowedRoles || !userRole || allowedRoles.includes(userRole);

  const variantStyles = {
    info: "border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/20 text-blue-900 dark:text-blue-200",
    warning: "border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200",
    critical: "border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/20 text-rose-900 dark:text-rose-200",
    success: "border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200",
  }[variant];

  const iconStyles = {
    info: <Info className="size-4.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="size-4.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
    critical: <AlertCircle className="size-4.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />,
    success: <CheckCircle2 className="size-4.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />,
  }[variant];

  return (
    <div
      role="status"
      className={cn("p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 my-2 text-right", variantStyles, className)}
      dir="rtl"
    >
      <div className="flex items-start gap-2.5">
        {iconStyles}
        <div className="space-y-0.5">
          <div className="font-bold text-foreground text-xs">{title}</div>
          <div className="text-[11px] opacity-90 leading-relaxed">{reason}</div>
          {!isAuthorized && unauthorizedNotice && (
            <div className="text-[10px] font-semibold text-muted-foreground pt-0.5">
              • {unauthorizedNotice}
            </div>
          )}
        </div>
      </div>

      {action && isAuthorized && (
        <div className="shrink-0 pt-1 sm:pt-0">
          {action.href ? (
            <a
              href={action.href}
              target="_blank"
              rel="noreferrer"
              onClick={action.onClick}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-card border border-border/80 hover:bg-muted font-bold text-xs text-foreground shadow-2xs transition-colors"
            >
              <span>{action.label}</span>
              <ExternalLink className="size-3" />
            </a>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={action.onClick}
              className="h-7 text-xs font-bold gap-1 bg-card border-border/80 hover:bg-muted text-foreground cursor-pointer"
            >
              <span>{action.label}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ۴. تابع ارزیابی وضعیت‌های سفارش پس از ثبت (Post-order Status Evaluation)
// ─────────────────────────────────────────────────────────────────────────────

export interface OrderStatusGuidance {
  badgeLabel: string;
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  title: string;
  description: string;
  nextActionLabel: string;
  nextActionHref: string;
  isQueueActive: boolean;
  stationName?: string;
}

export function evaluateOrderPostSubmitStatus(order: {
  customRoute?: string[];
  status: string;
  currentStage?: string;
  isProforma?: boolean;
  notes?: string;
  id: string;
  code: string;
}): OrderStatusGuidance {
  const isNeedsMeasurement = order.notes?.includes("نیاز به اندازه‌گیری") || order.currentStage === "MEASUREMENT";
  const isProforma = order.isProforma || order.status === "DRAFT" && order.notes?.includes("پیش‌فاکتور");
  const isAwaitingRelease = order.status === "DRAFT" || order.status === "PENDING";
  const isInQueue = order.status === "IN_PROGRESS" || (order.currentStage && order.currentStage !== "DRAFT" && order.currentStage !== "MEASUREMENT");

  if (isNeedsMeasurement) {
    return {
      badgeLabel: "در انتظار اندازه‌گیری",
      badgeVariant: "outline",
      title: "درخواست ثبت شد؛ منتظر اندازه‌گیری در محل پروژه",
      description: "این سفارش نیازمند برداشت دقیق پلان است. پس از ثبت اندازه‌ها توسط کارشناس در میز کارگاه، محاسبه قیمت و صدور فاکتور انجام خواهد شد.",
      nextActionLabel: "مشاهده سفارش در میز کارگاه",
      nextActionHref: `/admin/wood-industry?order=${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  if (isAwaitingRelease && order.customRoute?.length === 0) {
    return {
      badgeLabel: "در انتظار تعیین مسیر تولید",
      badgeVariant: "outline",
      title: "سفارش ثبت شد و مسیر ساخت هنوز تعیین نشده است",
      description: "در میز کارگاه ایستگاه‌های مورد نیاز را تعریف کنید و از «بررسی مسیر ساخت» ترتیب آن‌ها را برای این سفارش مشخص کنید.",
      nextActionLabel: "مشاهده سفارش‌های منتظر شروع",
      nextActionHref: "/admin/wood-industry?tab=workflow",
      isQueueActive: false,
    };
  }
  if (isProforma) {
    return {
      badgeLabel: "پیش‌فاکتور استعلامی",
      badgeVariant: "secondary",
      title: "پیش‌فاکتور استعلام قیمت صادر گردید",
      description: "سند صرفاً جهت برآورد مالی و مذاکره با کارفرما صادر شده است و متریال در انبار قفل نشده است. پس از تأیید کارفرما می‌توانید آن را قطعی کنید.",
      nextActionLabel: "چاپ پیش‌فاکتور و ارسال به مشتری",
      nextActionHref: `/admin/print/quotation/${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  if (isAwaitingRelease) {
    return {
      badgeLabel: "در انتظار مجوز شروع",
      badgeVariant: "destructive",
      title: "فاکتور قطعی ثبت شد؛ در انتظار پرداخت بیعانه یا مجوز اعتباری مدیر",
      description: "طبق قاعدهٔ خط تولید (ORD-02)، سفارش تا زمان ثبت رسید پرداخت بیعانه در خزانه‌داری یا تأیید مجوز اعتباری مدیر کارگاه، به صف ایستگاه‌ها فرستاده نمی‌شود.",
      nextActionLabel: "ثبت بیعانه / مجوز اعتباری در کارگاه",
      nextActionHref: `/admin/wood-industry?order=${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  return {
    badgeLabel: "ارسال‌شده به صف تولید",
    badgeVariant: "default",
    title: `سفارش آزادسازی شد و به صف ایستگاه «${order.currentStage || "برش اولیه"}» پیوست`,
    description: "اپراتورهای خط تولید می‌توانند بارکد قطعات این سفارش را اسکن کرده و پیشرفت را مرحله‌به‌مرحله ثبت نمایند.",
    nextActionLabel: "مشاهده در مانیتور اسکن خط تولید (Kiosk)",
    nextActionHref: "/admin/shop-floor",
    isQueueActive: true,
    stationName: order.currentStage || "برش پانل",
  };
}
