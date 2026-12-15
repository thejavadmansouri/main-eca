"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ExternalLink,
  Megaphone,
  MessageSquareText,
  Package,
  PackageCheck,
  RefreshCw,
  Ruler,
  Settings,
  ShoppingCart,
  Ticket,
  Users,
} from "lucide-react";

import { getSiteOverview, getSiteSyncHealth } from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { faDateTime, toFa } from "@/lib/format";

const QUICK_MODULES = [
  {
    href: "/admin/site/content",
    title: "مدیریت مقالات و صفحات محتوا",
    desc: "نگارش مقالات آموزشی، آپلود کاور و ویرایش صفحات درباره ما و شرایط ارسال",
    icon: BookOpen,
    accent: true,
  },
  {
    href: "/admin/custom-orders",
    title: "سفارش‌های برش ورق و درب CNC",
    desc: "بررسی لیست ابعاد ثبت‌شده توسط مشتریان و تغییر وضعیت پیش‌فاکتور و تولید",
    icon: Ruler,
  },
  {
    href: "/admin/orders",
    title: "سفارش‌های آنلاین مشتریان",
    desc: "بررسی سفارش‌های ثبت‌شده در سایت، روش پرداخت و وضعیت تحویل به انبار",
    icon: PackageCheck,
  },
  {
    href: "/admin/site/settings",
    title: "تنظیمات عمومی فروشگاه",
    desc: "نام فروشگاه، تلفن، شماره کارت، هزینه ارسال و وضعیت فعال بودن سایت",
    icon: Settings,
  },
  {
    href: "/admin/site/banners",
    title: "بنرهای صفحه اول",
    desc: "آپلود بنرهای تصویری و لینک به دسته‌بندی‌ها یا محصولات",
    icon: Megaphone,
  },
  {
    href: "/admin/site/coupons",
    title: "کدهای تخفیف (کوپن)",
    desc: "تعریف تخفیف درصدی یا مبلغ ثابت با سقف تعداد و حداقل خرید",
    icon: Ticket,
  },
  {
    href: "/admin/site/reviews",
    title: "تأیید دیدگاه‌های مشتریان",
    desc: "بررسی و انتشار نظرات و امتیازهای ثبت‌شده روی کالاها",
    icon: MessageSquareText,
  },
];

export default function SiteAdminHome() {
  const overview = useQuery({
    queryKey: ["site-admin", "overview"],
    queryFn: getSiteOverview,
  });

  const syncHealth = useQuery({
    queryKey: ["site-admin", "sync-health"],
    queryFn: getSiteSyncHealth,
  });

  const d = overview.data;

  return (
    <div className="space-y-6">
      {/* هدر پنل مدیریت */}
      <div className="pc-summary-plaque flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="space-y-1">
          <h1 className="text-xl font-black text-white sm:text-2xl">
            پیشخوان مدیریت سایت
          </h1>
          <p className="text-xs text-[#CBE2E3]">
            مدیریت مقالات و صفحات محتوا، سفارش‌های برش، بنرها، کدهای تخفیف و تنظیمات فروشگاه آنلاین.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link href="/admin/site/content" className="pc-btn pc-btn-copper py-2 text-xs">
            <BookOpen className="size-4" aria-hidden />
            مدیریت مقالات و محتوا
          </Link>
          <Link
            href="/shop"
            target="_blank"
            className="pc-btn pc-btn-glass py-2 text-xs"
          >
            مشاهده فروشگاه
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {/* شاخص‌های لحظه‌ای سایت */}
      {overview.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="pc-velvet-skeleton h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            icon={ShoppingCart}
            title="سفارش‌های امروز"
            value={toFa(d?.ordersToday ?? 0)}
            sub="ثبت‌شده از بامداد امروز"
          />
          <StatCard
            icon={BarChart3}
            title="جمع فروش امروز"
            value={toFa((d?.salesToday ?? 0).toLocaleString("en-US"))}
            sub={`بر حسب ${unitLabel()}`}
          />
          <StatCard
            icon={PackageCheck}
            title="سفارش‌های در جریان"
            value={toFa(d?.inFlight ?? 0)}
            sub="در انتظار آماده‌سازی یا ارسال"
          />
          <StatCard
            icon={BookOpen}
            title="مقالات و صفحات منتشرشده"
            value={toFa(d?.publishedContent ?? 0)}
            sub={`${toFa(d?.draftContent ?? 0)} پیش‌نویس در CMS`}
            accent
          />
          <StatCard
            icon={Users}
            title="مشتریان ثبت‌نام‌شده سایت"
            value={toFa(d?.customers ?? 0)}
            sub="احرازشده با کد پیامکی"
          />
          <StatCard
            icon={Package}
            title="کالاهای فعال در ویترین"
            value={toFa(d?.onlineProducts ?? 0)}
            sub="همگام با موجودی انبار"
          />
        </div>
      )}

      {/* وضعیت سینک سفارش‌ها با انبار */}
      {syncHealth.data && (
        <div className="kardo-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#0C333A]">
            <RefreshCw className="size-4 text-[#195A63]" aria-hidden />
            <span>وضعیت ارتباط سفارش‌ها با سرور انبار:</span>
            <span className="apple-pill" data-tone="turquoise">
              در صف دریافت انبار: {toFa(syncHealth.data.waitingForShop)} سفارش
            </span>
          </div>
          <span className="text-muted-foreground">
            آخرین همگام‌سازی:{" "}
            {syncHealth.data.lastPullAt
              ? faDateTime(syncHealth.data.lastPullAt)
              : "هنوز سفارشی همگام نشده"}
          </span>
        </div>
      )}

      {/* کارت‌های دسترسی سریع به بخش‌های مدیریتی */}
      <div>
        <h2 className="mb-3 text-base font-black text-[#0C333A]">
          ماژول‌های مدیریت سایت
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_MODULES.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={`kardo-card-interactive group flex flex-col justify-between gap-3 p-5 ${
                m.accent ? "border-[#D88C63] bg-[#E3F2F3]/35" : ""
              }`}
            >
              <div className="space-y-2">
                <span
                  className={`flex size-10 items-center justify-center rounded-xl ${
                    m.accent
                      ? "bg-[#B8643B] text-white"
                      : "bg-[#0C333A] text-[#EBAA84]"
                  }`}
                >
                  <m.icon className="size-5" aria-hidden />
                </span>
                <h3 className="text-sm font-black text-[#0C333A] group-hover:text-[#B8643B]">
                  {m.title}
                </h3>
                <p className="text-xs leading-6 text-muted-foreground">
                  {m.desc}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#B8643B]">
                ورود به بخش
                <ArrowLeft
                  className="size-3.5 transition-transform group-hover:-translate-x-1"
                  aria-hidden
                />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  title,
  value,
  sub,
  accent,
}: {
  icon: React.ElementType;
  title: string;
  value: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`kardo-card flex items-center gap-3.5 p-4 ${
        accent ? "border-[#D88C63]/60 bg-[#E3F2F3]/40" : ""
      }`}
    >
      <span
        className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${
          accent
            ? "bg-[#B8643B] text-white"
            : "bg-[#0C333A]/10 text-[#0C333A]"
        }`}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-bold text-muted-foreground">{title}</p>
        <p className="text-2xl font-black tabular-nums text-[#0C333A]">{value}</p>
        <p className="truncate text-[11px] text-muted-foreground">{sub}</p>
      </div>
    </div>
  );
}
