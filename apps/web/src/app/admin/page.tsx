"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  ClipboardList,
  Files,
  HandCoins,
  PackagePlus,
  Package,
  Settings,
  ShoppingCart,
  Users,
  BarChart3,
  TrendingUp,
  Receipt,
  Wallet,
  ShieldAlert,
  ArrowUpRight,
  Search,
  Sparkles,
  Scissors,
  Route,
  Truck,
  MessageSquare,
  Calculator,
  Plus,
  ScanLine,
  HardHat,
  Clock,
  PhoneCall,
  CheckCircle2,
  Layers,
  AlertTriangle,
  ChevronLeft,
  Crown,
  FileText,
  Flame,
  ShieldCheck,
  Eye,
  EyeOff,
  Maximize2,
  SlidersHorizontal,
  RotateCcw,
  Check,
  RefreshCw,
  Calendar,
  AlertCircle,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

import { unitLabel } from "@/lib/currency";
import { useAuthStore } from "@/lib/auth-store";
import { toFa, money, faDate, ROLE_LABELS } from "@/lib/format";
import type { Role } from "@/lib/types";
import {
  getPeriodicSales,
  getPeriodicProfit,
  getChequesReport,
  getCrmLeads,
  getWoodOrders,
  getShortages,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DashboardOnboardingBanner } from "./onboarding/_components/dashboard-onboarding-banner";
import { LiveOpsCard } from "./_components/live-ops-card";

export type WidgetSize = "compact" | "wide" | "full";

export interface WidgetItem {
  id: "sales" | "profit" | "cheques" | "crm" | "wood_orders" | "shortages" | "shortcuts";
  title: string;
  description: string;
  enabled: boolean;
  size: WidgetSize;
}

const DEFAULT_EXECUTIVE_WIDGETS: WidgetItem[] = [
  { id: "sales", title: "فروش خالص و درآمد", description: "مبلغ فروش، تعداد فاکتورها و وضعیت روز/دوره", enabled: true, size: "compact" },
  { id: "profit", title: "سود عملیاتی ناخالص", description: "سود ناخالص به همراه درصد حاشیه سود", enabled: true, size: "compact" },
  { id: "cheques", title: "چک‌های صیادی و نقدینگی", description: "چک‌های در جریان وصول نزد صندوق و بانک", enabled: true, size: "compact" },
  { id: "crm", title: "معاملات فعال خط فروش (CRM)", description: "پروژه‌های داغ و فرصت‌های نیازمند پیگیری", enabled: true, size: "compact" },
  { id: "wood_orders", title: "سفارشات ساخت کارگاه چوب (MDF)", description: "سفارشات نیازمند رسیدگی و در حال ساخت با درصد پیشرفت", enabled: true, size: "wide" },
  { id: "shortages", title: "کسری‌های بحرانی و نقطه سفارش", description: "اقلام قرمز انبار نیازمند صدور سفارش خرید فوری", enabled: true, size: "wide" },
  { id: "shortcuts", title: "کلیدهای میانبر سریع (۱ تا ۹)", description: "دسترسی مستقیم و آنی با فشردن کلیدهای عددی کیبورد", enabled: true, size: "full" },
];

type CockpitView = "EXECUTIVE" | "SALES" | "SHOPFLOOR" | "WAREHOUSE";
type TimeRangeKey = "today" | "week" | "month";

interface Tile {
  title: string;
  hint: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  roles: Role[];
}

export default function AdminHome() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const isManager = role === "ADMIN" || role === "MANAGER";
  const isSales = role === "SALES";
  const isStaff = role === "STAFF";

  // تشخیص پیشخوان اولیه بر اساس نقش کاربر
  const initialCockpit: CockpitView = React.useMemo(() => {
    if (isSales) return "SALES";
    if (isStaff) {
      const job = (user?.fullName || "").toLowerCase();
      if (job.includes("انبار") || user?.username.includes("driver")) return "WAREHOUSE";
      return "SHOPFLOOR";
    }
    return "EXECUTIVE";
  }, [isSales, isStaff, user]);

  const [activeCockpit, setActiveCockpit] = React.useState<CockpitView>(initialCockpit);
  const [timeRange, setTimeRange] = React.useState<TimeRangeKey>("today");

  React.useEffect(() => {
    setActiveCockpit(initialCockpit);
  }, [initialCockpit]);

  // ── ویجت‌های شخصی‌سازی‌پذیر پیشخوان مدیریت ارشد ──
  const [widgets, setWidgets] = React.useState<WidgetItem[]>(DEFAULT_EXECUTIVE_WIDGETS);
  const [customizerOpen, setCustomizerOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("kardo:exec-widgets-v2");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setWidgets(
            DEFAULT_EXECUTIVE_WIDGETS.map((def) => {
              const found = parsed.find((p: any) => p.id === def.id);
              return found
                ? {
                    ...def,
                    enabled: found.enabled ?? def.enabled,
                    size: found.size ?? def.size,
                  }
                : def;
            }),
          );
        }
      }
    } catch {}
  }, []);

  const saveWidgets = (updated: WidgetItem[]) => {
    setWidgets(updated);
    try {
      localStorage.setItem(
        "kardo:exec-widgets-v2",
        JSON.stringify(
          updated.map((w) => ({
            id: w.id,
            enabled: w.enabled,
            size: w.size,
          })),
        ),
      );
    } catch {}
  };

  const toggleWidget = (id: string) => {
    saveWidgets(widgets.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)));
  };

  const cycleWidgetSize = (id: string) => {
    saveWidgets(
      widgets.map((w) => {
        if (w.id !== id) return w;
        const nextSize: WidgetSize =
          w.size === "compact" ? "wide" : w.size === "wide" ? "full" : "compact";
        return { ...w, size: nextSize };
      }),
    );
  };

  const setWidgetSize = (id: string, size: WidgetSize) => {
    saveWidgets(widgets.map((w) => (w.id === id ? { ...w, size } : w)));
  };

  const resetWidgets = () => {
    saveWidgets(DEFAULT_EXECUTIVE_WIDGETS);
  };

  const getColSpan = (size: WidgetSize) => {
    switch (size) {
      case "compact":
        return "col-span-1";
      case "wide":
        return "col-span-1 sm:col-span-2";
      case "full":
        return "col-span-1 sm:col-span-2 lg:col-span-4";
    }
  };

  // بازه زمانی انتخابی (امروز، ۷ روز گذشته، ۳۰ روز گذشته)
  const range = React.useMemo(() => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const start = new Date();

    if (timeRange === "today") {
      start.setHours(0, 0, 0, 0);
    } else if (timeRange === "week") {
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
    } else if (timeRange === "month") {
      start.setDate(start.getDate() - 30);
      start.setHours(0, 0, 0, 0);
    }

    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  }, [timeRange]);

  const timeRangeLabel = React.useMemo(() => {
    switch (timeRange) {
      case "today":
        return "امروز";
      case "week":
        return "۷ روز اخیر";
      case "month":
        return "۳۰ روز اخیر";
    }
  }, [timeRange]);

  // ۱. آمار فروش و سود (مخصوص مدیران و حسابداری)
  const salesQuery = useQuery({
    queryKey: ["dashboard-sales", range],
    queryFn: () => getPeriodicSales(range),
    enabled: isManager || activeCockpit === "EXECUTIVE",
  });

  const profitQuery = useQuery({
    queryKey: ["dashboard-profit", range],
    queryFn: () => getPeriodicProfit(range),
    enabled: isManager || activeCockpit === "EXECUTIVE",
  });

  const chequesQuery = useQuery({
    queryKey: ["dashboard-cheques"],
    queryFn: () => getChequesReport({ status: "0", limit: 6 }),
    enabled: isManager || activeCockpit === "EXECUTIVE",
  });

  // ۲. لیدها و خط فروش CRM (مخصوص فروش و مدیریت)
  const leadsQuery = useQuery({
    queryKey: ["crm-leads-dashboard"],
    queryFn: () => getCrmLeads(),
    enabled: isManager || isSales || activeCockpit === "SALES" || activeCockpit === "EXECUTIVE",
  });

  // ۳. سفارشات تولید چوب و CNC (مخصوص کارگاه و مدیریت)
  const woodOrdersQuery = useQuery({
    queryKey: ["wood-orders-dashboard"],
    queryFn: () => getWoodOrders(),
    enabled: isManager || isStaff || activeCockpit === "SHOPFLOOR" || activeCockpit === "EXECUTIVE",
  });

  // ۴. کسری‌های انبار (مخصوص انباردار و تدارکات)
  const shortagesQuery = useQuery({
    queryKey: ["inventory-shortages-dashboard"],
    queryFn: () => getShortages({ status: "OPEN" }),
    enabled: isManager || isStaff || activeCockpit === "WAREHOUSE" || activeCockpit === "EXECUTIVE",
  });

  const salesData = salesQuery.data?.summary;
  const profitData = profitQuery.data?.summary;
  const chequesData = chequesQuery.data;
  const leads = leadsQuery.data || [];
  const woodOrders = woodOrdersQuery.data || [];
  const shortages = shortagesQuery.data || [];

  // تحلیل و تفکیک سفارش‌های ساخت نیازمند توجه فوری
  const classifiedWoodOrders = React.useMemo(() => {
    return woodOrders.map((wo: any) => {
      const hasDefect = (wo.scrapQuantity && wo.scrapQuantity > 0) || (wo.notes && wo.notes.includes("هشدار کیفیت"));
      const isAwaitingRelease = wo.status === "DRAFT" || wo.status === "PENDING";
      const isOverdue = wo.estimatedCompletionDate && new Date(wo.estimatedCompletionDate).getTime() < Date.now() && wo.status !== "COMPLETED";

      let urgencyLevel: "CRITICAL" | "WARNING" | "NORMAL" = "NORMAL";
      let statusHint = wo.currentStage || "در جریان ساخت";

      if (hasDefect) {
        urgencyLevel = "CRITICAL";
        statusHint = "هشدار کیفیت و بازتولید";
      } else if (isAwaitingRelease) {
        urgencyLevel = "WARNING";
        statusHint = "در انتظار مجوز شروع";
      } else if (isOverdue) {
        urgencyLevel = "WARNING";
        statusHint = "تأخیر در موعد تحویل";
      }

      return {
        ...wo,
        urgencyLevel,
        statusHint,
      };
    }).sort((a, b) => {
      const score = (item: any) => (item.urgencyLevel === "CRITICAL" ? 2 : item.urgencyLevel === "WARNING" ? 1 : 0);
      return score(b) - score(a);
    });
  }, [woodOrders]);

  const ordersNeedingAttention = React.useMemo(() => {
    return classifiedWoodOrders.filter((o) => o.urgencyLevel !== "NORMAL");
  }, [classifiedWoodOrders]);

  // لیدهای فعال فروش و فرصت‌های داغ
  const activeLeads = React.useMemo(() => {
    return leads.filter((l) => l.stage !== "WON" && l.stage !== "LOST");
  }, [leads]);

  const urgentLeads = React.useMemo(() => {
    return activeLeads.filter((l) => (l.probability || 0) >= 50);
  }, [activeLeads]);

  const totalHotValue = React.useMemo(() => {
    return urgentLeads.reduce((sum, l) => sum + (l.estimatedValue || 0), 0);
  }, [urgentLeads]);

  // چک‌های سررسید پیش‌رو
  const upcomingCheques = React.useMemo(() => {
    const list = chequesData?.cheques?.data || [];
    return [...list].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  }, [chequesData]);

  const nearestCheque = upcomingCheques[0] || null;

  // میانبرهای عددی کیبورد برای هر پیشخوان
  const tiles: Tile[] = React.useMemo(() => {
    if (activeCockpit === "SALES") {
      return [
        { title: "صندوق فروش (POS)", hint: "صدور سریع فاکتور با بارکد", href: "/admin/pos", icon: ShoppingCart, badge: "F2", roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "فرصت‌های فروش (CRM)", hint: "پایپ‌لاین پروژه‌ها و پیگیری‌ها", href: "/admin/crm", icon: Sparkles, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "مشتریان و حساب‌ها", hint: "سوابق، بدهی و اعتبارات", href: "/admin/customers", icon: Users, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "باشگاه مشتریان و تخفیف‌ها", hint: "رده‌های وفاداری و کیف‌پول", href: "/admin/customer-club", icon: Crown, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "پیش‌فاکتورها و استعلام", hint: "صدور پیشنهاد قیمت و آنالیز متریال", href: "/admin/quotations", icon: FileText, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "پیگیری سفارشات و تحویل", hint: "سیر تولید و زمان تحویل پروژه", href: "/admin/orders/tracking", icon: Route, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "پیام‌رسان سازمانی (چت)", hint: "هماهنگی آنی با کارگاه و مدیران", href: "/admin/chat", icon: MessageSquare, roles: ["ADMIN", "MANAGER", "SALES", "STAFF"] },
        { title: "ثبت سفارش ساخت کابینت", hint: "پلان، دوقلوی دیجیتال و متریال", href: "/admin/wood-industry", icon: Scissors, roles: ["ADMIN", "MANAGER", "SALES"] },
        { title: "کاتالوگ و لیست قیمت", hint: "بررسی موجودی و قیمت ورق‌ها", href: "/admin/pricing", icon: Package, roles: ["ADMIN", "MANAGER", "SALES"] },
      ];
    }

    if (activeCockpit === "SHOPFLOOR") {
      return [
        { title: "مانیتور اسکن خط تولید (Kiosk)", hint: "اسکن بارکد قطعه و ثبت پیشرفت", href: "/admin/shop-floor", icon: ScanLine, badge: "کیوسک", roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "صنایع چوب و ابعاد برش (MDF)", hint: "فایل‌های کات‌مستر و نقشه شیت", href: "/admin/wood-industry", icon: Scissors, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "سفارشات تولید (Job Cards)", hint: "کارت‌های کار در صف ایستگاه‌ها", href: "/admin/manufacturing?tab=orders", icon: HardHat, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "ماشین‌حساب BOM پارامتریک", hint: "محاسبه دقیق قطعات، ورق و نوار", href: "/admin/wood-industry?tab=bom", icon: Calculator, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "پیام‌رسان خط تولید (چت)", hint: "اعلام کسری ورق یا خطای دستگاه", href: "/admin/chat", icon: MessageSquare, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "ایستگاه‌ها و ماشین‌آلات", hint: "وضعیت پنل‌بر، لبه‌چسبان و CNC", href: "/admin/manufacturing?tab=workstations", icon: Settings, roles: ["ADMIN", "MANAGER"] },
        { title: "ناوگان و تحویل نصاب", hint: "زمان‌بندی اعزام و تحویل نهایی", href: "/admin/logistics/drivers", icon: Truck, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "پیگیری سفارشات و سیر ساخت", hint: "درصد پیشرفت فیزیکی سفارشات", href: "/admin/orders/tracking", icon: Route, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "موجودی ورق و یراق انبار", hint: "بررسی موجودی متریال خط", href: "/admin/inventory", icon: Boxes, roles: ["ADMIN", "MANAGER", "STAFF"] },
      ];
    }

    if (activeCockpit === "WAREHOUSE") {
      return [
        { title: "موجودی و کاردکس کالا", hint: "موجودی ورق‌ها، یراق‌آلات و چسب", href: "/admin/inventory", icon: Boxes, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "کسری انبار و سفارش خرید", hint: "کالاهای رسیده به نقطه سفارش", href: "/admin/shortages", icon: AlertTriangle, badge: "فوری", roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "فاکتورهای خرید کالا", hint: "ورود بار از تأمین‌کنندگان", href: "/admin/purchases", icon: PackagePlus, roles: ["ADMIN", "MANAGER"] },
        { title: "انبارگردانی و شمارش", hint: "تطبیق موجودی فیزیکی و سیستمی", href: "/admin/inventory-count", icon: ClipboardList, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "قفسه‌بندی و راهروها", hint: "موقعیت‌بندی پالت‌ها و بارکد", href: "/admin/locations", icon: Layers, roles: ["ADMIN", "MANAGER"] },
        { title: "انتقال بین‌انباری", hint: "حواله انتقال از انبار خام به خط", href: "/admin/inventory-transfer", icon: Route, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "رانندگان و ناوگان باربری", hint: "حواله خروج و تحویل راننده", href: "/admin/logistics/drivers", icon: Truck, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "لیبل‌ها و چاپ بارکد", hint: "برچسب‌گذاری ورق و قطعات برش", href: "/admin/labels", icon: ScanLine, roles: ["ADMIN", "MANAGER", "STAFF"] },
        { title: "پیام‌رسان تدارکات و لجستیک", hint: "هماهنگی ترخیص و تخلیه بار", href: "/admin/chat", icon: MessageSquare, roles: ["ADMIN", "MANAGER", "STAFF"] },
      ];
    }

    // پیش‌فرض: پیشخوان مدیر ارشد
    return [
      { title: "صندوق فروش (POS)", hint: "صدور سریع فاکتور با بارکدخوان", href: "/admin/pos", icon: ShoppingCart, badge: "F2", roles: ["ADMIN", "MANAGER", "SALES"] },
      { title: "فرصت‌های فروش و لیدها (CRM)", hint: "پایپ‌لاین پروژه‌ها و درآمد وزنی", href: "/admin/crm", icon: Sparkles, roles: ["ADMIN", "MANAGER", "SALES"] },
      { title: "صنایع چوب و ابعاد برش (MDF)", hint: "سفارشات ساخت، نقشه برش، نوار و CNC", href: "/admin/wood-industry", icon: Scissors, roles: ["ADMIN", "MANAGER"] },
      { title: "مانیتور اسکن خط تولید (Kiosk)", hint: "اسکن بارکد قطعات در ایستگاه‌ها", href: "/admin/shop-floor", icon: ScanLine, roles: ["ADMIN", "MANAGER", "STAFF"] },
      { title: "مشتریان و حساب‌ها", hint: "سوابق، بدهی و اعتبارات مشتریان", href: "/admin/customers", icon: Users, roles: ["ADMIN", "MANAGER", "SALES"] },
      { title: "دفتر اسناد و فاکتورها", hint: "فروش، پیش‌فاکتور و مرجوعی", href: "/admin/documents", icon: Files, roles: ["ADMIN", "MANAGER", "SALES"] },
      { title: "خزانه‌داری و چک صیاد", hint: "بانک‌ها، چک‌های در جریان و صندوق", href: "/admin/treasury", icon: Wallet, roles: ["ADMIN", "MANAGER"] },
      { title: "گزارشات سود و زیان (BI)", hint: "تحلیل مالی، حاشیه سود و نمودارها", href: "/admin/reports", icon: BarChart3, roles: ["ADMIN", "MANAGER"] },
      { title: "پیام‌رسان سازمانی (چت)", hint: "ارتباطات داخلی، کانال‌ها و هماهنگی", href: "/admin/chat", icon: MessageSquare, roles: ["ADMIN", "MANAGER", "SALES", "STAFF"] },
    ];
  }, [activeCockpit]);

  const currentTiles = React.useMemo(() => tiles.filter((tile) => role && tile.roles.includes(role)), [tiles, role]);

  // کلیدهای عددی ۱ تا ۹ برای پرتاب سریع
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelector('[role="dialog"][data-state="open"]') ||
        (e.target instanceof Element &&
          e.target.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]'))
      ) {
        return;
      }

      const n = Number(e.key.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))));
      if (n >= 1 && n <= 9 && currentTiles[n - 1]) {
        e.preventDefault();
        router.push(currentTiles[n - 1].href);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentTiles, router]);

  return (
    <div className="flex min-h-[calc(100vh-4.5rem)] flex-col gap-4 font-sans bg-background text-foreground overflow-x-hidden" dir="rtl">
      {/* ───────────────────────── نوار هویت، خوش‌آمدگویی، فیلتر زمانی و سوئیچر نقش‌ها ───────────────────────── */}
      <header className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold shadow-2xs border border-primary/20">
              {activeCockpit === "EXECUTIVE" ? (
                <Crown className="size-6 text-amber-500" />
              ) : activeCockpit === "SALES" ? (
                <ShoppingCart className="size-6 text-blue-500" />
              ) : activeCockpit === "SHOPFLOOR" ? (
                <HardHat className="size-6 text-emerald-500" />
              ) : (
                <Boxes className="size-6 text-purple-500" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-foreground">
                  خوش آمدید، {user?.fullName || "مدیر گرامی"}
                </h1>
                <span className="rounded-full bg-primary/10 text-primary border border-primary/20 px-2.5 py-0.5 text-xs font-bold">
                  {role ? ROLE_LABELS[role] : "مدیریت"}
                </span>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  • پیشخوان تخصصی {
                    activeCockpit === "EXECUTIVE"
                      ? "مدیریت ارشد کاردو"
                      : activeCockpit === "SALES"
                      ? "فروش و بازرگانی"
                      : activeCockpit === "SHOPFLOOR"
                      ? "کارگاه و خط تولید"
                      : "انبار و لجستیک"
                  }
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                وضعیت کارگاه MDF، جریان فروش و سفارشات فعال • تصمیم‌گیری سریع با کلیدهای میانبر ۱ تا ۹
              </p>
            </div>
          </div>

          {/* کلید شخصی‌سازی پیشخوان و سوئیچر نما */}
          <div className="flex items-center gap-2 flex-wrap">
            {activeCockpit === "EXECUTIVE" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCustomizerOpen(true)}
                className="h-8 text-xs gap-1.5 border-border/80 text-foreground hover:bg-muted shadow-2xs rounded-lg cursor-pointer font-medium"
              >
                <SlidersHorizontal className="size-3.5 text-primary" />
                <span>شخصی‌سازی پیشخوان</span>
                <span className="rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.2 font-bold">
                  {toFa(widgets.filter((w) => w.enabled).length)}
                </span>
              </Button>
            )}

            {/* سوئیچر حالت پیشخوان (ویژه مدیران جهت سرکشی به تمام دپارتمان‌ها) */}
            {isManager && (
              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/70 overflow-x-auto">
                <button
                  type="button"
                  aria-pressed={activeCockpit === "EXECUTIVE"}
                  onClick={() => setActiveCockpit("EXECUTIVE")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap",
                    activeCockpit === "EXECUTIVE"
                      ? "bg-card text-foreground shadow-2xs border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Crown className="size-3.5 text-amber-500" />
                  مدیریت ارشد
                </button>
                <button
                  type="button"
                  aria-pressed={activeCockpit === "SALES"}
                  onClick={() => setActiveCockpit("SALES")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap",
                    activeCockpit === "SALES"
                      ? "bg-card text-foreground shadow-2xs border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ShoppingCart className="size-3.5 text-blue-500" />
                  فروش و CRM
                </button>
                <button
                  type="button"
                  aria-pressed={activeCockpit === "SHOPFLOOR"}
                  onClick={() => setActiveCockpit("SHOPFLOOR")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap",
                    activeCockpit === "SHOPFLOOR"
                      ? "bg-card text-foreground shadow-2xs border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <HardHat className="size-3.5 text-emerald-500" />
                  کارگاه و تولید
                </button>
                <button
                  type="button"
                  aria-pressed={activeCockpit === "WAREHOUSE"}
                  onClick={() => setActiveCockpit("WAREHOUSE")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap",
                    activeCockpit === "WAREHOUSE"
                      ? "bg-card text-foreground shadow-2xs border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Boxes className="size-3.5 text-purple-500" />
                  انبار و متریال
                </button>
              </div>
            )}
          </div>
        </div>

        {/* فیلتر بازه زمانی برای فروش و سود در پیشخوان مدیریت */}
        {activeCockpit === "EXECUTIVE" && (
          <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-border/60 flex-wrap">
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-primary" />
              <span className="text-xs font-bold text-foreground">بازه آماری عملکرد مالی:</span>
              <span className="text-xs text-muted-foreground">فروش، درآمد و سود بر اساس این بازه محاسبه می‌شوند</span>
            </div>

            <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border/70">
              <button
                type="button"
                onClick={() => setTimeRange("today")}
                className={cn(
                  "px-3 py-1 text-xs rounded-md font-bold transition-all cursor-pointer",
                  timeRange === "today"
                    ? "bg-card text-primary shadow-2xs border border-border font-black"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                امروز
              </button>
              <button
                type="button"
                onClick={() => setTimeRange("week")}
                className={cn(
                  "px-3 py-1 text-xs rounded-md font-bold transition-all cursor-pointer",
                  timeRange === "week"
                    ? "bg-card text-primary shadow-2xs border border-border font-black"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                این هفته (۷ روز)
              </button>
              <button
                type="button"
                onClick={() => setTimeRange("month")}
                className={cn(
                  "px-3 py-1 text-xs rounded-md font-bold transition-all cursor-pointer",
                  timeRange === "month"
                    ? "bg-card text-primary shadow-2xs border border-border font-black"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                این ماه (۳۰ روز)
              </button>
            </div>
          </div>
        )}
      </header>

      {isManager && <LiveOpsCard />}

      {isManager && <DashboardOnboardingBanner />}

      {/* ══════════════════════════════════════════════════════════════════════════
          ۱. پیشخوان تخصصی مدیر ارشد (Executive Cockpit) — قابل شخصی‌سازی کامل
          ══════════════════════════════════════════════════════════════════════════ */}
      {activeCockpit === "EXECUTIVE" && (
        <div className="space-y-4">
          {/* شبکه داینامیک ویجت‌های شخصی‌سازی‌شده */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {widgets
              .filter((w) => w.enabled)
              .map((w) => {
                const colSpanClass = getColSpan(w.size);

                // ۱. فروش خالص و فاکتورها
                if (w.id === "sales") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-blue-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-blue-500/40 relative overflow-hidden group",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-blue-500 to-indigo-500" />
                      
                      {/* سربرگ ویجت فروش */}
                      <div className="flex items-center justify-between text-muted-foreground pb-2 border-b border-border/50">
                        <div className="flex items-center gap-2">
                          <div className="flex size-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                            <Receipt className="size-4.5" />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-foreground block">فروش خالص و درآمد</span>
                            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                              بازه: {timeRangeLabel}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت (کوچک، پهن، کامل)"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => router.push("/admin/documents")}
                            className="h-6 text-[10px] px-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 gap-0.5 cursor-pointer font-bold"
                            title="مشاهده دفتر فاکتورها"
                          >
                            <span>فاکتورها</span>
                            <ArrowUpRight className="size-3" />
                          </Button>
                        </div>
                      </div>

                      {/* بدنه و مقدار شاخص فروش */}
                      {salesQuery.isLoading ? (
                        <div className="py-4 space-y-2 animate-pulse">
                          <div className="h-8 bg-muted rounded w-2/3" />
                          <div className="h-4 bg-muted rounded w-1/2" />
                        </div>
                      ) : salesQuery.isError ? (
                        <div className="py-4 text-center space-y-2">
                          <p className="text-xs text-rose-500 font-bold">خطا در دریافت آمار فروش</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => salesQuery.refetch()}
                            className="h-7 text-xs gap-1 cursor-pointer"
                          >
                            <RefreshCw className="size-3" />
                            <span>تلاش دوباره</span>
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex items-baseline justify-between">
                            <span className="text-2xl sm:text-3xl font-black text-foreground font-mono tracking-tight">
                              {salesData ? money(salesData.netAmount) : "۰"}
                            </span>
                            <span className="text-xs text-muted-foreground font-bold">{unitLabel()}</span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2 pt-2 border-t border-border/40 text-xs">
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>تعداد فاکتورها:</span>
                              <span className="font-bold text-foreground font-mono">
                                {salesData ? toFa(salesData.invoiceCount) : "۰"}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>میانگین فاکتور:</span>
                              <span className="font-bold text-foreground font-mono truncate max-w-[55%]">
                                {salesData && salesData.invoiceCount > 0
                                  ? `${money(salesData.averageInvoiceAmount)}`
                                  : "—"}
                              </span>
                            </div>
                          </div>

                          {/* جزئیات تکمیلی در حالت پهن یا تمام‌عرض */}
                          {(w.size === "wide" || w.size === "full") && salesData && (
                            <div className="mt-2.5 pt-2 border-t border-border/30 grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-muted-foreground bg-muted/20 p-2 rounded-xl">
                              <div>
                                <span>فروش ناخالص: </span>
                                <span className="font-mono font-bold text-foreground">{money(salesData.totalAmount)}</span>
                              </div>
                              <div>
                                <span>مرجوعی‌ها: </span>
                                <span className="font-mono font-bold text-rose-600">{money(salesData.returnsAmount)}</span>
                              </div>
                              <div>
                                <span>فروش مدت‌دار: </span>
                                <span className="font-mono font-bold text-indigo-600">{money(salesData.financeCharge)}</span>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                }

                // ۲. سود ناخالص عملیاتی
                if (w.id === "profit") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-emerald-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-emerald-500/40 relative overflow-hidden group",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
                      
                      {/* سربرگ ویجت سود */}
                      <div className="flex items-center justify-between text-muted-foreground pb-2 border-b border-border/50">
                        <div className="flex items-center gap-2">
                          <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <TrendingUp className="size-4.5" />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-foreground block">سود ناخالص عملیاتی</span>
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                              حاشیه هدف: بالای ۲۵٪
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => router.push("/admin/reports")}
                            className="h-6 text-[10px] px-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 gap-0.5 cursor-pointer font-bold"
                            title="گزارشات سود و زیان BI"
                          >
                            <span>تحلیل BI</span>
                            <ArrowUpRight className="size-3" />
                          </Button>
                        </div>
                      </div>

                      {/* بدنه و مقدار شاخص سود */}
                      {profitQuery.isLoading ? (
                        <div className="py-4 space-y-2 animate-pulse">
                          <div className="h-8 bg-muted rounded w-2/3" />
                          <div className="h-4 bg-muted rounded w-1/2" />
                        </div>
                      ) : profitQuery.isError ? (
                        <div className="py-4 text-center space-y-2">
                          <p className="text-xs text-rose-500 font-bold">خطا در دریافت آمار سود</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => profitQuery.refetch()}
                            className="h-7 text-xs gap-1 cursor-pointer"
                          >
                            <RefreshCw className="size-3" />
                            <span>تلاش دوباره</span>
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex items-baseline justify-between">
                            <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight">
                              {profitData ? money(profitData.totalProfit) : "۰"}
                            </span>
                            <span className="text-xs text-muted-foreground font-bold">{unitLabel()}</span>
                          </div>

                          <div className="mt-3 flex items-center justify-between text-xs pt-2 border-t border-border/40">
                            <span className="text-muted-foreground">حاشیه سود دوره:</span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-mono font-bold text-xs px-2 py-0.5 border",
                                (profitData?.profitMarginPercent || 0) >= 25
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                  : (profitData?.profitMarginPercent || 0) >= 15
                                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                              )}
                            >
                              {profitData ? `${toFa(profitData.profitMarginPercent.toFixed(1))}٪` : "۰٪"}
                            </Badge>
                          </div>

                          {/* جزئیات تکمیلی در حالت پهن یا تمام‌عرض */}
                          {(w.size === "wide" || w.size === "full") && profitData && (
                            <div className="mt-2.5 pt-2 border-t border-border/30 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground bg-muted/20 p-2 rounded-xl">
                              <div>
                                <span>کل درآمد کالا: </span>
                                <span className="font-mono font-bold text-foreground">{money(profitData.goodsRevenue)}</span>
                              </div>
                              <div>
                                <span>بهای تمام‌شده (خرید): </span>
                                <span className="font-mono font-bold text-muted-foreground">{money(profitData.totalCost)}</span>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                }

                // ۳. چک‌های صیادی و نقدینگی
                if (w.id === "cheques") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-amber-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-amber-500/40 relative overflow-hidden group",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
                      
                      {/* سربرگ ویجت چک‌ها */}
                      <div className="flex items-center justify-between text-muted-foreground pb-2 border-b border-border/50">
                        <div className="flex items-center gap-2">
                          <div className="flex size-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            <Wallet className="size-4.5" />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-foreground block">چک‌های صیادی نزد صندوق</span>
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                              در جریان وصول
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => router.push("/admin/treasury")}
                            className="h-6 text-[10px] px-1.5 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-0.5 cursor-pointer font-bold"
                            title="ورود به بخش خزانه‌داری"
                          >
                            <span>خزانه‌داری</span>
                            <ArrowUpRight className="size-3" />
                          </Button>
                        </div>
                      </div>

                      {/* بدنه و مقدار شاخص چک‌ها */}
                      {chequesQuery.isLoading ? (
                        <div className="py-4 space-y-2 animate-pulse">
                          <div className="h-8 bg-muted rounded w-2/3" />
                          <div className="h-4 bg-muted rounded w-1/2" />
                        </div>
                      ) : chequesQuery.isError ? (
                        <div className="py-4 text-center space-y-2">
                          <p className="text-xs text-rose-500 font-bold">خطا در دریافت وضعیت چک‌ها</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => chequesQuery.refetch()}
                            className="h-7 text-xs gap-1 cursor-pointer"
                          >
                            <RefreshCw className="size-3" />
                            <span>تلاش دوباره</span>
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex items-baseline justify-between">
                            <span className="text-2xl sm:text-3xl font-black text-foreground font-mono tracking-tight">
                              {chequesData ? money(chequesData.summary.totalAmount) : "۰"}
                            </span>
                            <span className="text-xs text-muted-foreground font-bold">{unitLabel()}</span>
                          </div>

                          <div className="mt-3 flex items-center justify-between text-xs pt-2 border-t border-border/40">
                            <span className="text-muted-foreground">برگه‌های پیش‌رو:</span>
                            <span className="font-bold text-foreground font-mono">
                              {chequesData ? `${toFa(chequesData.summary.totalCount)} برگه` : "۰ برگه"}
                            </span>
                          </div>

                          {nearestCheque && (
                            <div className="mt-2 flex items-center justify-between text-[11px] bg-amber-500/10 border border-amber-500/20 px-2 py-1 rounded-lg text-amber-700 dark:text-amber-300 font-bold">
                              <span className="flex items-center gap-1">
                                <Clock className="size-3" />
                                <span>نزدیک‌ترین سررسید:</span>
                              </span>
                              <span className="font-mono">{faDate(nearestCheque.dueDate)}</span>
                            </div>
                          )}

                          {/* فهرست چک‌های نزدیک سررسید در حالت پهن یا تمام‌عرض */}
                          {(w.size === "wide" || w.size === "full") && upcomingCheques.length > 0 && (
                            <div className="mt-3 pt-2 border-t border-border/40 space-y-1.5">
                              <span className="text-[11px] font-bold text-muted-foreground block">
                                برگه‌های نزدیک موعد وصول:
                              </span>
                              {upcomingCheques.slice(0, 3).map((ch: any) => (
                                <div
                                  key={ch.id}
                                  onClick={() => router.push("/admin/treasury")}
                                  className="flex items-center justify-between p-1.5 rounded-lg bg-muted/30 hover:bg-muted/60 transition-colors text-xs cursor-pointer"
                                >
                                  <div>
                                    <span className="font-bold text-foreground">{ch.holderName || "مشتری"}</span>
                                    <span className="text-muted-foreground text-[10px] me-1">({ch.bankName || "بانک"})</span>
                                  </div>
                                  <div className="flex items-center gap-2 font-mono">
                                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                                      {faDate(ch.dueDate)}
                                    </span>
                                    <span className="font-black text-foreground">
                                      {money(ch.amount)} {unitLabel()}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                }

                // ۴. فرصت‌های فعال خط فروش (CRM)
                if (w.id === "crm") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-purple-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-purple-500/40 relative overflow-hidden group",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-purple-500 to-pink-500" />
                      
                      {/* سربرگ ویجت CRM */}
                      <div className="flex items-center justify-between text-muted-foreground pb-2 border-b border-border/50">
                        <div className="flex items-center gap-2">
                          <div className="flex size-8 items-center justify-center rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                            <Sparkles className="size-4.5" />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-foreground block">فرصت‌های فعال خط فروش</span>
                            <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold">
                              پایپ‌لاین پروژه‌ها
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => router.push("/admin/crm")}
                            className="h-6 text-[10px] px-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 gap-0.5 cursor-pointer font-bold"
                            title="مشاهده خط فروش CRM"
                          >
                            <span>کانبان CRM</span>
                            <ArrowUpRight className="size-3" />
                          </Button>
                        </div>
                      </div>

                      {/* بدنه و مقدار شاخص CRM */}
                      {leadsQuery.isLoading ? (
                        <div className="py-4 space-y-2 animate-pulse">
                          <div className="h-8 bg-muted rounded w-2/3" />
                          <div className="h-4 bg-muted rounded w-1/2" />
                        </div>
                      ) : leadsQuery.isError ? (
                        <div className="py-4 text-center space-y-2">
                          <p className="text-xs text-rose-500 font-bold">خطا در دریافت فرصت‌های فروش</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => leadsQuery.refetch()}
                            className="h-7 text-xs gap-1 cursor-pointer"
                          >
                            <RefreshCw className="size-3" />
                            <span>تلاش دوباره</span>
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex items-baseline justify-between">
                            <span className="text-2xl sm:text-3xl font-black text-foreground font-mono tracking-tight">
                              {toFa(activeLeads.length)}
                            </span>
                            <Badge className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30 text-xs font-bold font-mono">
                              {toFa(urgentLeads.length)} معامله داغ
                            </Badge>
                          </div>

                          <div className="mt-3 flex items-center justify-between text-xs pt-2 border-t border-border/40">
                            <span className="text-muted-foreground">ارزش معاملات داغ:</span>
                            <span className="font-bold text-foreground font-mono">
                              {totalHotValue > 0 ? `${money(totalHotValue)} ${unitLabel()}` : "—"}
                            </span>
                          </div>

                          {/* فهرست معاملات داغ در حالت پهن یا تمام‌عرض */}
                          {(w.size === "wide" || w.size === "full") && urgentLeads.length > 0 && (
                            <div className="mt-3 pt-2 border-t border-border/40 space-y-1.5">
                              <span className="text-[11px] font-bold text-muted-foreground block">
                                فرصت‌های داغ نیازمند پیگیری و تماس:
                              </span>
                              {urgentLeads.slice(0, 3).map((lead: any) => (
                                <div
                                  key={lead.id}
                                  className="flex items-center justify-between p-1.5 rounded-lg bg-muted/30 hover:bg-muted/60 transition-colors text-xs"
                                >
                                  <div className="truncate max-w-[60%]">
                                    <span className="font-bold text-foreground block truncate">{lead.title}</span>
                                    <span className="text-muted-foreground text-[10px]">
                                      {lead.contactName} ({lead.contactPhone || "بدون شماره"})
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {lead.contactPhone && (
                                      <a
                                        href={`tel:${lead.contactPhone}`}
                                        className="p-1 rounded-md bg-purple-500/10 text-purple-600 hover:bg-purple-500/20 transition-colors"
                                        title="تماس فوری با کارفرما"
                                      >
                                        <PhoneCall className="size-3" />
                                      </a>
                                    )}
                                    <span className="font-mono font-bold text-[11px] text-foreground">
                                      {lead.estimatedValue ? `${money(lead.estimatedValue)}` : ""}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                }

                // ۵. مانیتور سفارشات ساخت کارگاه چوب (MDF) — تمرکز عملیاتی اصلی
                if (w.id === "wood_orders") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-emerald-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-emerald-500/40 relative overflow-hidden",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500" />
                      
                      {/* سربرگ ویجت کارگاه */}
                      <div className="flex items-center justify-between pb-3 border-b border-border/60 flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <Scissors className="size-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-black text-sm text-foreground">سفارشات ساخت کارگاه چوب (MDF)</h3>
                              {ordersNeedingAttention.length > 0 && (
                                <Badge variant="destructive" className="text-[10px] font-bold px-2 py-0.5">
                                  {toFa(ordersNeedingAttention.length)} نیاز به رسیدگی
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {toFa(woodOrders.length)} پروژه در جریان ساخت • وضعیت ایستگاه‌ها، قطعات و بازتولید
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => router.push("/admin/wood-industry")}
                            className="h-7 text-xs px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white gap-1 cursor-pointer font-bold shadow-2xs"
                          >
                            <span>میز کارگاه چوب</span>
                            <ArrowUpRight className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* فهرست سفارش‌های کارگاه با تفکیک هشدارها */}
                      <div className="mt-3 divide-y divide-border/50">
                        {woodOrdersQuery.isLoading ? (
                          <div className="py-6 space-y-3 animate-pulse">
                            <div className="h-10 bg-muted rounded-xl" />
                            <div className="h-10 bg-muted rounded-xl" />
                          </div>
                        ) : woodOrdersQuery.isError ? (
                          <div className="py-6 text-center space-y-2">
                            <p className="text-xs text-rose-500 font-bold">خطا در دریافت وضعیت سفارشات کارگاه</p>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => woodOrdersQuery.refetch()}
                              className="h-7 text-xs gap-1 cursor-pointer"
                            >
                              <RefreshCw className="size-3" />
                              <span>تلاش دوباره</span>
                            </Button>
                          </div>
                        ) : classifiedWoodOrders.length === 0 ? (
                          <div className="text-xs text-muted-foreground text-center py-6">
                            هیچ سفارش فعالی در کارگاه ثبت نشده است
                          </div>
                        ) : (
                          classifiedWoodOrders
                            .slice(0, w.size === "compact" ? 2 : w.size === "wide" ? 4 : 8)
                            .map((wo: any) => (
                              <div
                                key={wo.id}
                                onClick={() => router.push(`/admin/wood-industry?order=${encodeURIComponent(wo.id)}`)}
                                className={cn(
                                  "py-2.5 px-2.5 rounded-xl transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 my-1 hover:shadow-2xs",
                                  wo.urgencyLevel === "CRITICAL"
                                    ? "bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/15"
                                    : wo.urgencyLevel === "WARNING"
                                    ? "bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/15"
                                    : "bg-muted/30 border border-border/50 hover:bg-muted/60"
                                )}
                              >
                                <div className="space-y-1 max-w-full sm:max-w-[60%]">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono font-bold text-xs text-foreground bg-card px-1.5 py-0.5 rounded border border-border">
                                      {wo.code || `WOOD-${wo.id.slice(0, 6)}`}
                                    </span>
                                    <span className="font-bold text-xs text-foreground truncate">
                                      {wo.projectTitle || wo.customerName || "پروژه کارگاهی"}
                                    </span>
                                    {wo.urgencyLevel === "CRITICAL" ? (
                                      <Badge variant="destructive" className="text-[10px] font-bold py-0">
                                        ضایعات / بازتولید
                                      </Badge>
                                    ) : wo.urgencyLevel === "WARNING" ? (
                                      <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-bold py-0">
                                        {wo.statusHint}
                                      </Badge>
                                    ) : null}
                                  </div>

                                  {wo.notes && (
                                    <p className="text-[11px] text-muted-foreground line-clamp-1 ps-0.5">
                                      {wo.notes}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                  <div className="flex items-center gap-2 text-xs">
                                    <Badge variant="outline" className="bg-card text-[11px] font-bold border-border/70">
                                      {wo.currentStage || "برش اولیه"}
                                    </Badge>
                                  </div>

                                  <div className="flex items-center gap-2 min-w-[80px]">
                                    <div className="w-16 h-2 bg-muted rounded-full overflow-hidden border border-border/60">
                                      <div
                                        className={cn(
                                          "h-full rounded-full transition-all",
                                          wo.urgencyLevel === "CRITICAL"
                                            ? "bg-rose-500"
                                            : wo.progressPercent >= 80
                                            ? "bg-emerald-500"
                                            : "bg-primary"
                                        )}
                                        style={{ width: `${Math.min(100, Math.max(5, wo.progressPercent || 0))}%` }}
                                      />
                                    </div>
                                    <span className="font-mono font-bold text-xs text-foreground min-w-[32px] text-left">
                                      {toFa(wo.progressPercent || 0)}٪
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))
                        )}
                      </div>
                    </div>
                  );
                }

                // ۶. کسری‌های بحرانی و نقطه سفارش انبار
                if (w.id === "shortages") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-rose-500/20 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between transition-all hover:border-rose-500/40 relative overflow-hidden",
                        colSpanClass
                      )}
                    >
                      <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-rose-500 via-red-500 to-amber-500" />
                      
                      {/* سربرگ ویجت کسری‌ها */}
                      <div className="flex items-center justify-between pb-3 border-b border-border/60 flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                            <AlertTriangle className="size-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-black text-sm text-foreground">کسری‌های بحرانی انبار متریال</h3>
                              {shortages.length > 0 && (
                                <Badge variant="destructive" className="text-[10px] font-bold px-2 py-0.5">
                                  {toFa(shortages.length)} قلم توقف‌ساز
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              اقلام زیر نقطه سفارش نیازمند خرید فوری برای خط تولید چوب
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => router.push("/admin/shortages")}
                            className="h-7 text-xs px-2.5 bg-rose-600 hover:bg-rose-700 text-white gap-1 cursor-pointer font-bold shadow-2xs"
                          >
                            <span>مدیریت کسری‌ها</span>
                            <ArrowUpRight className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* فهرست اقلام کسری بحرانی */}
                      <div className="mt-3 divide-y divide-border/50">
                        {shortagesQuery.isLoading ? (
                          <div className="py-6 space-y-3 animate-pulse">
                            <div className="h-10 bg-muted rounded-xl" />
                            <div className="h-10 bg-muted rounded-xl" />
                          </div>
                        ) : shortagesQuery.isError ? (
                          <div className="py-6 text-center space-y-2">
                            <p className="text-xs text-rose-500 font-bold">خطا در دریافت کسری‌های انبار</p>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => shortagesQuery.refetch()}
                              className="h-7 text-xs gap-1 cursor-pointer"
                            >
                              <RefreshCw className="size-3" />
                              <span>تلاش دوباره</span>
                            </Button>
                          </div>
                        ) : shortages.length === 0 ? (
                          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold text-center py-6 flex items-center justify-center gap-1.5">
                            <CheckCircle2 className="size-4" />
                            <span>انبار در وضعیت امن است و کسری بحرانی ثبت نشده است</span>
                          </div>
                        ) : (
                          shortages
                            .slice(0, w.size === "compact" ? 2 : w.size === "wide" ? 4 : 8)
                            .map((s: any) => (
                              <div
                                key={s.id}
                                onClick={() => router.push("/admin/shortages")}
                                className="py-2.5 px-2.5 rounded-xl bg-rose-500/5 border border-rose-500/20 hover:bg-rose-500/10 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 my-1"
                              >
                                <div className="space-y-1 max-w-full sm:max-w-[65%]">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-xs text-foreground truncate block">
                                      {s.product?.name || s.name || s.productName || "کالای کسری"}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                    <span className="font-mono bg-card px-1 py-0.2 rounded border border-border/60">
                                      {s.product?.sku || s.sku || "—"}
                                    </span>
                                    {s.note && <span className="line-clamp-1">{s.note}</span>}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                                  <div className="text-left font-mono text-xs">
                                    <span className="text-muted-foreground text-[10px] block">کسری درخواستی:</span>
                                    <span className="font-bold text-rose-600 dark:text-rose-400">
                                      {toFa(s.quantity || 1)} {s.unit || "عدد/شیت"}
                                    </span>
                                  </div>
                                  <Badge variant="destructive" className="text-[10px] font-bold">
                                    خرید فوری
                                  </Badge>
                                </div>
                              </div>
                            ))
                        )}
                      </div>
                    </div>
                  );
                }

                // ۷. تخته کلیدهای میانبر سریع (۱ تا ۹)
                if (w.id === "shortcuts") {
                  return (
                    <div
                      key={w.id}
                      className={cn(
                        "rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3 transition-all",
                        colSpanClass
                      )}
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-border/60">
                        <div className="flex items-center gap-2">
                          <Crown className="size-4 text-primary" />
                          <span className="text-xs font-bold text-foreground">
                            کلیدهای دسترسی سریع کیبورد (۱ تا ۹)
                          </span>
                          <span className="text-[11px] text-muted-foreground hidden sm:inline">
                            فشردن هر کلید عددی روی صفحه کلید، ماژول مربوطه را مستقیماً باز می‌کند
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cycleWidgetSize(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="تغییر اندازه ویجت"
                          >
                            <Maximize2 className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidget(w.id)}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors cursor-pointer"
                            title="مخفی‌سازی این ویجت"
                          >
                            <EyeOff className="size-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {currentTiles.map((t, i) => (
                          <button
                            key={t.href + t.title}
                            type="button"
                            onClick={() => router.push(t.href)}
                            className="group relative flex items-center justify-between rounded-xl border border-border/80 bg-muted/20 p-2.5 text-start transition-all hover:border-primary/50 hover:bg-muted/50 hover:shadow-xs focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="flex size-8 items-center justify-center rounded-lg bg-card text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground shadow-2xs border border-border/70">
                                <t.icon className="size-4" />
                              </div>
                              <div>
                                <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                                  {t.title}
                                </div>
                                <div className="text-[10px] text-muted-foreground line-clamp-1">
                                  {t.hint}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {t.badge && (
                                <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                                  {t.badge}
                                </span>
                              )}
                              {i < 9 && (
                                <kbd className="flex size-5 items-center justify-center rounded border border-border bg-card text-[11px] font-bold tabular-nums text-muted-foreground group-hover:border-primary/40 group-hover:text-foreground">
                                  {toFa(i + 1)}
                                </kbd>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }

                return null;
              })}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          ۲. پیشخوان تخصصی فروش و ارتباط با مشتریان (Sales Cockpit)
          ══════════════════════════════════════════════════════════════════════════ */}
      {activeCockpit === "SALES" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <button
              type="button"
              onClick={() => router.push("/admin/pos")}
              className="p-4 rounded-2xl bg-gradient-to-br from-primary/15 via-card to-card border-2 border-primary/30 hover:border-primary shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <ShoppingCart className="size-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-sm text-foreground">صندوق فروشگاهی سریع (POS)</h3>
                  <Badge variant="outline" className="bg-primary/10 text-primary text-[10px]">F2</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">صدور آنی فاکتور با بارکدخوان و تسویه پوز</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => router.push("/admin/crm")}
              className="p-4 rounded-2xl bg-card border border-border/80 hover:border-blue-500/50 shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <Sparkles className="size-6" />
              </div>
              <div>
                <h3 className="font-black text-sm text-foreground">خط فروش و پایپ‌لاین (CRM)</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {toFa(urgentLeads.length)} معامله نیازمند پیگیری و تماس فوری
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => router.push("/admin/quotations")}
              className="p-4 rounded-2xl bg-card border border-border/80 hover:border-amber-500/50 shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <FileText className="size-6" />
              </div>
              <div>
                <h3 className="font-black text-sm text-foreground">پیش‌فاکتورها و استعلام قیمت</h3>
                <p className="text-xs text-muted-foreground mt-0.5">محاسبه قیمت ورق، نوار PVC و اجرت ساخت</p>
              </div>
            </button>
          </div>

          <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-border/80">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <h3 className="font-bold text-xs text-foreground">فرصت‌های نیازمند اقدام امروز واحد فروش</h3>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push("/admin/crm")}
                className="h-7 text-xs text-primary cursor-pointer"
              >
                <span>مشاهده پایپ‌لاین کامل کانبان</span>
                <ChevronLeft className="size-3.5 mr-1" />
              </Button>
            </div>

            <div className="divide-y divide-border/60 mt-1">
              {urgentLeads.slice(0, 3).map((lead) => (
                <div key={lead.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-xs text-foreground">{lead.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      کارفرما: {lead.contactName} ({lead.contactPhone})
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-600">
                      {lead.estimatedValue ? `${(lead.estimatedValue / 10000000).toLocaleString("fa-IR")} م.ت` : ""}
                    </span>
                    {lead.contactPhone && (
                      <a
                        href={`tel:${lead.contactPhone}`}
                        className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-bold flex items-center gap-1 hover:bg-primary/20"
                      >
                        <PhoneCall className="size-3" />
                        تماس
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          ۳. پیشخوان تخصصی کارگاه و خط تولید (Shop Floor Cockpit)
          ══════════════════════════════════════════════════════════════════════════ */}
      {activeCockpit === "SHOPFLOOR" && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => router.push("/admin/shop-floor")}
            className="w-full p-5 rounded-2xl bg-primary text-primary-foreground shadow-md hover:shadow-lg transition-all flex items-center justify-between text-right group cursor-pointer"
          >
            <div className="flex items-center gap-4">
              <div className="size-14 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-xs group-hover:scale-105 transition-transform">
                <ScanLine className="size-8" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-black tracking-tight">اسکن قطعات در ایستگاه کاری</h2>
                  <span className="bg-background/15 text-inherit text-xs px-2 py-0.5 rounded-full font-bold">لمسی / بارکدخوان</span>
                </div>
                <p className="text-xs opacity-90 mt-1">
                  ثبت آنی برش، نوار لبه‌چسبان، ماشین‌کاری CNC و کنترل کیفیت بدون نیاز به کیبورد
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-white/20 px-4 py-2 rounded-xl font-bold text-xs">
              <span>ورود به کیوسک</span>
              <ChevronLeft className="size-4" />
            </div>
          </button>

          <section className="rounded-xl border bg-card p-4" aria-labelledby="recent-work-orders">
            <h2 id="recent-work-orders" className="font-bold text-sm">سفارش‌های در حال ساخت کارگاه</h2>
            {woodOrdersQuery.isLoading ? (
              <p role="status" className="py-3 text-xs text-muted-foreground animate-pulse">در حال دریافت سفارش‌ها…</p>
            ) : woodOrdersQuery.isError ? (
              <button type="button" onClick={() => woodOrdersQuery.refetch()} className="py-3 text-xs text-rose-500 font-bold">
                دریافت سفارش‌ها ناموفق بود · تلاش دوباره
              </button>
            ) : woodOrders.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">هنوز سفارشی ثبت نشده است.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border/60">
                {woodOrders.slice(0, 5).map((order) => (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => router.push(`/admin/wood-industry?order=${encodeURIComponent(order.id)}`)}
                      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md px-2 text-start hover:bg-accent focus-visible:outline-2 cursor-pointer"
                    >
                      <span>
                        <bdi className="font-mono font-bold">{order.code}</bdi> · {order.projectTitle || order.customerName || order.product?.name}
                      </span>
                      <span className="shrink-0 text-sm font-mono font-bold text-emerald-600">
                        {toFa(order.progressPercent)}٪ پیشرفت
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          ۴. پیشخوان تخصصی انبار و تدارکات (Warehouse Cockpit)
          ══════════════════════════════════════════════════════════════════════════ */}
      {activeCockpit === "WAREHOUSE" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <button
              type="button"
              onClick={() => router.push("/admin/inventory")}
              className="p-4 rounded-2xl bg-card border border-border/80 hover:border-primary shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <Boxes className="size-6" />
              </div>
              <div>
                <h3 className="font-black text-sm text-foreground">کاردکس و موجودی انبار</h3>
                <p className="text-xs text-muted-foreground mt-0.5">بررسی متراژ ورق‌های خام، های‌گلاس و یراق‌آلات</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => router.push("/admin/shortages")}
              className="p-4 rounded-2xl bg-card border border-border/80 hover:border-rose-500/50 shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <AlertTriangle className="size-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-sm text-foreground">کسری‌ها و نقطه سفارش</h3>
                  <Badge variant="destructive" className="text-[10px]">{toFa(shortages.length)} قلم</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">اقلام نیازمند صدور سفارش خرید فوری</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => router.push("/admin/logistics/drivers")}
              className="p-4 rounded-2xl bg-card border border-border/80 hover:border-amber-500/50 shadow-xs transition-all text-right flex items-center gap-3.5 group cursor-pointer"
            >
              <div className="size-12 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <Truck className="size-6" />
              </div>
              <div>
                <h3 className="font-black text-sm text-foreground">حواله بارگیری و رانندگان</h3>
                <p className="text-xs text-muted-foreground mt-0.5">مدیریت تحویل سفارشات به ناوگان حمل</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ───────────────────────── تخته پرتاب سریع ماژول‌ها با کلیدهای عددی ۱ تا ۹ (مخصوص سایر کاکپیت‌ها) ───────────────────────── */}
      {activeCockpit !== "EXECUTIVE" && (
        <div className="space-y-2 mt-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <span>کلیدهای دسترسی سریع کیبورد (۱ تا ۹)</span>
              <span className="text-[10px] bg-muted px-2 py-0.5 rounded font-normal text-muted-foreground">
                فشردن کلید عدد روی کیبورد صفحه را باز می‌کند
              </span>
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {currentTiles.map((t, i) => (
              <button
                key={t.href + t.title}
                type="button"
                onClick={() => router.push(t.href)}
                className="group relative flex items-center justify-between rounded-xl border border-border/80 bg-card p-3 text-start transition-all hover:border-primary/50 hover:bg-muted/40 hover:shadow-xs focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground shadow-2xs">
                    <t.icon className="size-4.5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                      {t.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground line-clamp-1">
                      {t.hint}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {t.badge && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {t.badge}
                    </span>
                  )}
                  {i < 9 && (
                    <kbd className="flex size-5 items-center justify-center rounded border border-border bg-background text-[11px] font-bold tabular-nums text-muted-foreground group-hover:border-primary/40 group-hover:text-foreground">
                      {toFa(i + 1)}
                    </kbd>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ───────────────────────── دیالوگ شخصی‌سازی پیشخوان مدیریت ارشد ───────────────────────── */}
      <Dialog open={customizerOpen} onOpenChange={setCustomizerOpen}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader className="text-right">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-sm font-bold flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-primary" />
                <span>شخصی‌سازی پیشخوان مدیریت</span>
              </DialogTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={resetWidgets}
                className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                title="بازنشانی ویجت‌ها به حالت پیش‌فرض"
              >
                <RotateCcw className="size-3" />
                <span>پیش‌فرض</span>
              </Button>
            </div>
            <DialogDescription className="text-xs text-muted-foreground text-right mt-1">
              ویجت‌های مورد نیاز خود را فعال یا غیرفعال کنید و اندازه هر کدام را در چیدمان مشخص نمایید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 divide-y divide-border/60">
            {widgets.map((w) => (
              <div key={w.id} className="pt-3 first:pt-0 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleWidget(w.id)}
                      className={cn(
                        "size-5 rounded border flex items-center justify-center transition-colors cursor-pointer",
                        w.enabled
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-muted-foreground/40 bg-muted/30"
                      )}
                    >
                      {w.enabled && <Check className="size-3 stroke-[3]" />}
                    </button>
                    <span
                      className={cn(
                        "text-xs font-bold cursor-pointer select-none",
                        w.enabled ? "text-foreground" : "text-muted-foreground line-through"
                      )}
                      onClick={() => toggleWidget(w.id)}
                    >
                      {w.title}
                    </span>
                  </div>

                  {/* کلیدهای انتخاب اندازه */}
                  {w.enabled && (
                    <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border/60">
                      <button
                        type="button"
                        onClick={() => setWidgetSize(w.id, "compact")}
                        className={cn(
                          "px-2 py-0.5 text-[10px] rounded font-medium transition-all cursor-pointer",
                          w.size === "compact"
                            ? "bg-card text-foreground shadow-2xs font-bold border border-border"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        title="۱ ستون (کوچک)"
                      >
                        کوچک
                      </button>
                      <button
                        type="button"
                        onClick={() => setWidgetSize(w.id, "wide")}
                        className={cn(
                          "px-2 py-0.5 text-[10px] rounded font-medium transition-all cursor-pointer",
                          w.size === "wide"
                            ? "bg-card text-foreground shadow-2xs font-bold border border-border"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        title="۲ ستون (پهن)"
                      >
                        پهن
                      </button>
                      <button
                        type="button"
                        onClick={() => setWidgetSize(w.id, "full")}
                        className={cn(
                          "px-2 py-0.5 text-[10px] rounded font-medium transition-all cursor-pointer",
                          w.size === "full"
                            ? "bg-card text-foreground shadow-2xs font-bold border border-border"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        title="۴ ستون (تمام‌عرض)"
                      >
                        تمام‌عرض
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground ps-7">{w.description}</p>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-border/80">
            <Button
              size="sm"
              onClick={() => setCustomizerOpen(false)}
              className="text-xs font-bold px-4 cursor-pointer"
            >
              بستن و ذخیره
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
