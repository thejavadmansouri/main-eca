"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  Contrast,
  Eye,
  LayoutDashboard,
  Boxes,
  Receipt,
  ShoppingCart,
  ScanLine,
  BarChart3,
  Moon,
  Sun,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Landmark,
  Users,
  BookOpen,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  KARDO_DS_STORAGE_KEY,
  setKardoDesignMode,
  useKardoDesignMode,
  type KardoDesignMode,
} from "./use-kardo-design-mode";

/**
 * اسکریپت پیش‌بارگذاری بدون FOUC — فقط وقتی `NEXT_PUBLIC_KARDO_DESIGN_PREVIEW === "1"`
 * باشد داخل `<head>` قرار می‌گیرد.
 */
export const kardoDesignPreviewBootScript = `(function(){try{var m=localStorage.getItem(${JSON.stringify(KARDO_DS_STORAGE_KEY)});document.documentElement.dataset.kardoDs=(m==='current'?'current':'proposed');document.documentElement.dataset.kardoPreviewBar='true';}catch(e){document.documentElement.dataset.kardoDs='proposed';}})();`;

const SAMPLE_LINKS = [
  { href: "/admin", label: "داشبورد", icon: LayoutDashboard },
  { href: "/admin/inventory", label: "انبار", icon: Boxes },
  { href: "/admin/inventory-count", label: "انبارگردانی", icon: ClipboardCheck },
  { href: "/admin/treasury", label: "خزانه", icon: Landmark },
  { href: "/admin/vouchers", label: "اسناد و دفاتر", icon: BookOpen },
  { href: "/admin/hr", label: "پرسنل", icon: Users },
  { href: "/admin/receipts", label: "دریافت‌ها", icon: Receipt },
  { href: "/admin/pos", label: "صندوق", icon: ShoppingCart },
  { href: "/admin/shop-floor", label: "کارگاه", icon: ScanLine },
  { href: "/admin/reports", label: "گزارش‌ها", icon: BarChart3 },
  { href: "/admin/bi", label: "BI", icon: TrendingUp },
] as const;

export function KardoDesignPreviewBar() {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const mode = useKardoDesignMode();
  const [collapsed, setCollapsed] = React.useState(false);
  const [highContrast, setHighContrast] = React.useState(false);

  React.useLayoutEffect(() => {
    try {
      const saved = window.localStorage.getItem(KARDO_DS_STORAGE_KEY);
      const initial: KardoDesignMode = saved === "current" ? "current" : "proposed";
      setKardoDesignMode(initial);
      document.documentElement.dataset.kardoPreviewBar = "true";
      setHighContrast(document.documentElement.dataset.contrast === "high");
      // در موبایل و صفحهٔ تمام‌صفحهٔ صندوق به‌صورت پیش‌فرض جمع می‌شود تا فضای عملیات را نگیرد
      if (window.innerWidth < 768 || pathname === "/admin/pos") {
        setCollapsed(true);
      }
    } catch {
      setKardoDesignMode("proposed");
    }
    return () => {
      delete document.documentElement.dataset.kardoPreviewBar;
    };
  }, []);

  // نمایش پیام شفاف هنگام مسدودشدن درخواست تغییردهنده در حالت فقط‌خواندنی
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const res = await origFetch(input, init);
      if (res.status === 403) {
        try {
          const clone = res.clone();
          const data = await clone.json();
          if (data?.code === "PREVIEW_READ_ONLY" || data?.error === "PREVIEW_READ_ONLY") {
            toast.warning("عملیات مسدود شد — پیش‌نمایش در حالت فقط‌خواندنی است", {
              description: "برای حفاظت از داده‌های واقعی کاردو، ثبت و ویرایش در این محیط غیرفعال است.",
            });
          }
        } catch {
          /* غیر JSON */
        }
      }
      return res;
    };
    return () => {
      window.fetch = origFetch;
    };
  }, []);

  const toggleHighContrast = () => {
    const next = !highContrast;
    setHighContrast(next);
    if (next) {
      document.documentElement.dataset.contrast = "high";
    } else {
      delete document.documentElement.dataset.contrast;
    }
  };

  if (collapsed) {
    return (
      <div
        dir="rtl"
        data-no-print="true"
        data-testid="kardo-preview-bar-collapsed"
        className={cn(
          "fixed z-[90] flex h-8 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/92 px-2.5 text-[11px] text-white shadow-lg backdrop-blur-md",
          pathname === "/admin/pos" ? "bottom-[4.75rem] end-3" : "bottom-3 end-14",
        )}
      >
        <ShieldCheck className="size-3.5 text-teal-400 shrink-0" />
        <button
          type="button"
          onClick={() => setKardoDesignMode(mode === "proposed" ? "current" : "proposed")}
          className="font-semibold hover:text-teal-300 cursor-pointer whitespace-nowrap"
          title="جابه‌جایی بین ظاهر فعلی و پیشنهادی"
        >
          {mode === "proposed" ? "پیشنهادی (Kardo DS)" : "فعلی"}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="بازکردن نوار پیش‌نمایش"
          className="ms-0.5 rounded-full p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
        >
          <ChevronUp className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <aside
      dir="rtl"
      aria-label="کنترل پیش‌نمایش طراحی کاردو"
      data-no-print="true"
      data-testid="kardo-preview-bar"
      className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-[90] w-fit max-w-[calc(100vw-4.5rem)] rounded-2xl xl:rounded-full border border-slate-700/80 bg-slate-950/92 px-3 py-1.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        {/* وضعیت فقط‌خواندنی + سوئیچ فعلی / پیشنهادی */}
        <div className="flex items-center gap-1.5">
          <span
            title="محیط پیش‌نمایش کاملاً فقط‌خواندنی است"
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-teal-300 whitespace-nowrap"
          >
            <ShieldCheck className="size-3 shrink-0" />
            فقط‌خواندنی
          </span>

          <div
            role="group"
            aria-label="حالت نمایش طراحی"
            className="inline-flex items-center rounded-full border border-slate-700 bg-slate-900 p-0.5"
          >
            <button
              type="button"
              data-testid="preview-mode-current"
              aria-pressed={mode === "current"}
              onClick={() => setKardoDesignMode("current")}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                mode === "current"
                  ? "bg-slate-100 text-slate-950 font-semibold shadow-xs"
                  : "text-slate-300 hover:text-white",
              )}
            >
              فعلی
            </button>
            <button
              type="button"
              data-testid="preview-mode-proposed"
              aria-pressed={mode === "proposed"}
              onClick={() => setKardoDesignMode("proposed")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                mode === "proposed"
                  ? "bg-teal-600 text-white font-semibold shadow-xs"
                  : "text-slate-300 hover:text-white",
              )}
            >
              <Eye className="size-3" />
              پیشنهادی (Kardo DS)
            </button>
          </div>
        </div>

        {/* دسترسی سریع به ۵ نمونه + گزارش‌ها */}
        <nav
          aria-label="نمونه‌های پیش‌نمایش"
          className="hidden lg:flex items-center gap-0.5 border-x border-slate-700/70 px-2"
        >
          {SAMPLE_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors whitespace-nowrap",
                  active
                    ? "bg-teal-500/20 text-teal-200 font-semibold ring-1 ring-teal-500/40"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white",
                )}
              >
                <Icon className="size-3" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* تغییر تم، کنتراست بالا و جمع‌کردن نوار */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title="تغییر تم روشن / تیره"
            className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {theme === "dark" ? (
              <Sun className="size-3 text-amber-300" />
            ) : (
              <Moon className="size-3 text-sky-300" />
            )}
            <span className="hidden sm:inline">{theme === "dark" ? "روشن" : "تیره"}</span>
          </button>

          <button
            type="button"
            aria-pressed={highContrast}
            onClick={toggleHighContrast}
            title="حالت کنتراست بالا"
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] cursor-pointer whitespace-nowrap",
              highContrast
                ? "border-amber-400/60 bg-amber-500/20 text-amber-200 font-semibold"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800",
            )}
          >
            <Contrast className="size-3" />
            <span className="hidden sm:inline">کنتراست</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="جمع‌کردن نوار پیش‌نمایش"
            title="جمع‌کردن نوار"
            className="rounded-full border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
