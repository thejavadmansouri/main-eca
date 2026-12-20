"use client";

import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type KardoTone =
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

const PILL_TONES: Record<KardoTone, string> = {
  brand:
    "border-primary/30 bg-primary/10 text-[#0B5550] dark:border-primary/40 dark:bg-primary/15 dark:text-[#5EEAD4]",
  success:
    "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  warning:
    "border-amber-600/35 bg-amber-500/12 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-300",
  danger:
    "border-rose-600/30 bg-rose-600/10 text-rose-800 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300",
  info:
    "border-sky-600/30 bg-sky-600/10 text-sky-800 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-300",
  neutral:
    "border-border bg-muted text-muted-foreground",
};

const DOT_TONES: Record<KardoTone, string> = {
  brand: "bg-primary",
  success: "bg-emerald-600 dark:bg-emerald-400",
  warning: "bg-amber-600 dark:bg-amber-400",
  danger: "bg-rose-600 dark:bg-rose-400",
  info: "bg-sky-600 dark:bg-sky-400",
  neutral: "bg-muted-foreground/60",
};

const KPI_ACCENT: Record<KardoTone, string> = {
  brand: "text-primary",
  success: "text-emerald-700 dark:text-emerald-400",
  warning: "text-amber-700 dark:text-amber-400",
  danger: "text-rose-700 dark:text-rose-400",
  info: "text-sky-700 dark:text-sky-400",
  neutral: "text-foreground",
};

export function KardoStatusPill({
  label,
  tone = "neutral",
  icon: Icon,
  dot = true,
  className,
}: {
  label: string;
  tone?: KardoTone;
  icon?: LucideIcon;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap leading-tight",
        PILL_TONES[tone],
        className,
      )}
    >
      {Icon ? (
        <Icon className="size-3 shrink-0" />
      ) : dot ? (
        <span aria-hidden="true" className={cn("size-1.5 rounded-full shrink-0", DOT_TONES[tone])} />
      ) : null}
      <span>{label}</span>
    </span>
  );
}

/**
 * برش و ایزوله‌سازی Bidi برای کدهای فنی، بارکدها و UUIDها تا جدول و کارت‌ها
 * به‌هم نریزند و متن کامل در tooltip و کلیک-برای-کپی در دسترس بماند.
 */
export function shortenKardoCode(value: string, maxLen = 16): string {
  const s = String(value ?? "").trim();
  if (!s || s.length <= maxLen) return s;
  // الگوی کد قطعه کارگاهی با پسوند #P1
  const pieceMatch = s.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[^#]+(#.+)$/i);
  if (pieceMatch) {
    const tailIdx = s.indexOf("#");
    const prefix = s.slice(Math.max(0, tailIdx - 6), tailIdx);
    return `…${prefix}${pieceMatch[1]}`;
  }
  // الگوی پیشوند دار مثل READY-0e3b17ab-... یا SYS-STAGE-...
  const dashIdx = s.indexOf("-");
  if (dashIdx > 0 && dashIdx <= 8 && s.length > 20) {
    return `${s.slice(0, dashIdx + 1)}${s.slice(-6)}`;
  }
  return `${s.slice(0, 6)}…${s.slice(-5)}`;
}

export function KardoCodeChip({
  value,
  maxLen = 16,
  copyable = true,
  className,
}: {
  value: string;
  maxLen?: number;
  copyable?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);
  const short = shortenKardoCode(value, maxLen);

  const handleCopy = async (e: React.MouseEvent) => {
    if (!copyable) return;
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("کد کپی شد");
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* نادیده */
    }
  };

  if (!copyable) {
    return (
      <code
        dir="ltr"
        title={value}
        style={{ unicodeBidi: "isolate" }}
        className={cn(
          "inline-flex items-center rounded-[6px] border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/90 tabular-nums",
          className,
        )}
      >
        {short}
      </code>
    );
  }

  return (
    <button
      type="button"
      dir="ltr"
      onClick={handleCopy}
      title={`کد کامل: ${value} (برای کپی کلیک کنید)`}
      style={{ unicodeBidi: "isolate" }}
      className={cn(
        "inline-flex items-center gap-1 rounded-[6px] border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/90 tabular-nums transition-colors hover:border-primary/40 hover:bg-primary/10 cursor-pointer",
        className,
      )}
    >
      <span>{short}</span>
      {copied ? (
        <Check className="size-2.5 text-emerald-600" />
      ) : (
        <Copy className="size-2.5 opacity-45" />
      )}
    </button>
  );
}

export function KardoPageHeader({
  title,
  subtitle,
  section,
  icon: Icon,
  badge,
  primaryAction,
  actions,
  tabs,
  className,
}: {
  title: React.ReactNode;
  subtitle?: string;
  section?: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  primaryAction?: React.ReactNode;
  actions?: React.ReactNode;
  tabs?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      dir="rtl"
      data-kardo-page-header="true"
      className={cn(
        "rounded-[12px] border border-border border-s-[3px] border-s-primary bg-card px-4 py-3 shadow-xs",
        className,
      )}
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon ? (
            <div className="flex size-9 shrink-0 items-center justify-center rounded-[9px] bg-primary/10 text-primary">
              <Icon className="size-[18px]" />
            </div>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {section ? (
                <span className="text-[11px] font-semibold text-primary">
                  {section}
                </span>
              ) : null}
              {section ? (
                <span aria-hidden="true" className="text-border">
                  /
                </span>
              ) : null}
              <h1 className="text-[17px] font-bold tracking-[-0.015em] text-foreground truncate">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle ? (
              <p className="mt-0.5 text-[12px] text-muted-foreground line-clamp-1">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>

        {(actions || primaryAction) && (
          <div
            data-no-print="true"
            className="flex flex-wrap items-center gap-2 lg:justify-end"
          >
            {actions}
            {primaryAction}
          </div>
        )}
      </div>

      {tabs ? (
        <div
          data-no-print="true"
          className="mt-2.5 border-t border-border/80 pt-2.5"
        >
          {tabs}
        </div>
      ) : null}
    </header>
  );
}

export interface KardoKpiItem {
  id: string;
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
  tone?: KardoTone;
  icon?: LucideIcon;
  href?: string;
  active?: boolean;
  onClick?: () => void;
}

export function KardoKpiStrip({
  items,
  className,
}: {
  items: KardoKpiItem[];
  className?: string;
}) {
  const colsClass =
    items.length >= 6
      ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-6"
      : items.length === 5
        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        : items.length === 4
          ? "grid-cols-2 lg:grid-cols-4"
          : "grid-cols-1 sm:grid-cols-3";

  return (
    <div
      dir="rtl"
      className={cn(
        "grid overflow-hidden rounded-[12px] border border-border bg-card shadow-xs divide-y sm:divide-y-0 sm:divide-x divide-border",
        colsClass,
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const tone = item.tone ?? "neutral";
        const body = (
          <div
            className={cn(
              "flex h-full flex-col justify-between gap-1 px-3.5 py-2.5 text-start transition-colors",
              (item.href || item.onClick) && "hover:bg-primary/[0.05] cursor-pointer",
              item.active && "bg-primary/[0.08] ring-1 ring-inset ring-primary/35",
            )}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="truncate">{item.label}</span>
              {Icon ? <Icon className={cn("size-3.5 shrink-0", KPI_ACCENT[tone])} /> : null}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={cn(
                  "text-[18px] font-bold tracking-[-0.02em] tabular-nums leading-tight",
                  tone === "danger" || tone === "warning"
                    ? KPI_ACCENT[tone]
                    : "text-foreground",
                )}
              >
                {item.value}
              </span>
              {item.unit ? (
                <span className="text-[11px] font-medium text-muted-foreground">
                  {item.unit}
                </span>
              ) : null}
            </div>
            {item.hint ? (
              <div className="truncate text-[10.5px] text-muted-foreground">
                {item.hint}
              </div>
            ) : null}
          </div>
        );

        if (item.href) {
          return (
            <Link key={item.id} href={item.href} className="block min-w-0">
              {body}
            </Link>
          );
        }
        if (item.onClick) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="block min-w-0 w-full text-start"
            >
              {body}
            </button>
          );
        }
        return (
          <div key={item.id} className="min-w-0">
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function KardoPanel({
  title,
  subtitle,
  icon: Icon,
  badge,
  headerAction,
  noPadding = false,
  children,
  className,
}: {
  title?: React.ReactNode;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  headerAction?: React.ReactNode;
  noPadding?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[12px] border border-border bg-card shadow-xs",
        className,
      )}
    >
      {(title || headerAction) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--kardo-surface-subtle,var(--muted))] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {Icon ? <Icon className="size-4 shrink-0 text-primary" /> : null}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {title ? (
                  <h2 className="text-[13.5px] font-bold text-foreground truncate">
                    {title}
                  </h2>
                ) : null}
                {badge}
              </div>
              {subtitle ? (
                <p className="text-[11px] text-muted-foreground truncate">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>
          {headerAction ? (
            <div className="flex items-center gap-1.5 shrink-0">
              {headerAction}
            </div>
          ) : null}
        </div>
      )}
      <div className={cn(!noPadding && "p-4")}>{children}</div>
    </section>
  );
}

const STATION_CODE_FA: Record<string, string> = {
  SAW: "برش",
  PANEL_SAW: "برش پنل",
  EDGE: "نوار",
  EDGE_BANDER: "لبه‌چسبان",
  CNC: "CNC",
  DRILL: "سوراخ‌کاری",
  MITER: "فارسی‌بر",
  TRIM: "تریم",
  SAND: "سنباده",
  VACUUM: "وکیوم",
  VENEER: "پرس روکش",
  VENEER_PRESS: "پرس روکش",
  PAINT: "رنگ",
  GLAZE: "شیشه",
  ASSEMBLY: "مونتاژ",
  ASSM: "مونتاژ",
  QC: "کنترل کیفیت",
  QUALITY: "کنترل کیفیت",
  PACK: "بسته‌بندی",
  PACKAGING: "بسته‌بندی",
  DISPATCH: "ارسال",
  INSTALL: "نصب",
};

function stationToFa(code: string): string {
  return STATION_CODE_FA[code.toUpperCase()] ?? code;
}

/**
 * تبدیل کدها و رویدادهای انگلیسی کارگاه به پیام کوتاه و خوانای فارسی.
 */
export function humanizeWorkshopAction(rawAction?: string | null): {
  label: string;
  tone: KardoTone;
} {
  const raw = (rawAction ?? "").trim();
  if (!raw) return { label: "ثبت اسکن", tone: "neutral" };

  // اگر از قبل فارسی دارد، مستقیم تمیز نمایش داده شود
  if (/[\u0600-\u06FF]/.test(raw)) {
    const tone: KardoTone =
      raw.includes("نقص") || raw.includes("خطا") || raw.includes("خراب") || raw.includes("مرجوع")
        ? "danger"
        : raw.includes("تأیید") || raw.includes("تکمیل") || raw.includes("تحویل") || raw.includes("آماده")
          ? "success"
          : raw.includes("هشدار") || raw.includes("توقف") || raw.includes("تعمیر")
            ? "warning"
            : "info";
    return { label: raw, tone };
  }

  const upper = raw.toUpperCase();
  const handoverMatch = upper.match(/^HANDOVER_ACCEPTED_FROM_([A-Z0-9_]+)$/);
  if (handoverMatch) {
    return {
      label: `تحویل از ${stationToFa(handoverMatch[1])} پذیرفته شد`,
      tone: "success",
    };
  }
  const batchMatch = upper.match(/^BATCH_INCOMING_APPROVED_FROM_([A-Z0-9_]+)$/);
  if (batchMatch) {
    return {
      label: `ورودی دسته‌ای از ${stationToFa(batchMatch[1])} تأیید شد`,
      tone: "success",
    };
  }
  if (upper === "DEFECT_REPORTED" || upper.includes("DEFECT")) {
    return { label: "گزارش ایراد / بازتولید", tone: "danger" };
  }
  if (upper.includes("REWORK")) {
    return { label: "ارجاع به بازتولید", tone: "warning" };
  }
  if (upper === "SCAN_IN" || upper === "IN" || upper === "CHECK_IN") {
    return { label: "ورود قطعه به ایستگاه", tone: "info" };
  }
  if (upper === "SCAN_OUT" || upper === "OUT" || upper === "COMPLETED" || upper === "DONE") {
    return { label: "تکمیل کار در ایستگاه", tone: "success" };
  }
  if (upper === "STARTED" || upper === "START") {
    return { label: "شروع عملیات", tone: "brand" };
  }
  if (upper === "PAUSED" || upper === "HOLD") {
    return { label: "توقف موقت", tone: "warning" };
  }

  return { label: raw.replace(/_/g, " "), tone: "neutral" };
}

/**
 * استخراج تگ‌های خوانا از یادداشت‌های کروشه‌دارِ تودرتوی سفارش کارگاه چوب
 * بدون تکرار بلوک‌های طولانی.
 */
export function parseWorkshopOrderSummary(rawNotes?: string | null): {
  tags: Array<{ label: string; value: string }>;
  cleanNote: string;
} {
  const raw = (rawNotes ?? "").trim();
  if (!raw) return { tags: [], cleanNote: "" };

  const text = raw.replace(/\[ویرایش خط سیر[\s\S]*$/g, "").trim();

  const tags: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const matches = Array.from(text.matchAll(/\[([^\]]+)\]/g));

  for (const m of matches) {
    const inner = m[1].trim();
    if (inner.startsWith("ویرایش خط سیر")) continue;
    const colonIdx = inner.indexOf(":");
    if (colonIdx > 0) {
      const k = inner.slice(0, colonIdx).trim();
      const v = inner.slice(colonIdx + 1).trim();
      if (!k || !v) continue;
      if (!seen.has(k) && tags.length < 3) {
        seen.add(k);
        tags.push({ label: k, value: v });
      }
    }
  }

  const cleanNote = text
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { tags, cleanNote };
}

export {
  KardoReservationDrawer,
  type KardoReservationDrawerProps,
} from "./reservation-breakdown-drawer";
