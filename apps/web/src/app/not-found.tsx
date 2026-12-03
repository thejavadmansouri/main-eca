"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Compass,
  FileQuestion,
  Home,
  Layers,
  RotateCcw,
  Scissors,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TechnicalBlueprintBg } from "@/components/wood/technical-blueprint-bg";

export default function NotFound() {
  const router = useRouter();
  const [mounted, setMounted] = React.useState(false);
  const [currentPath, setCurrentPath] = React.useState<string>("");

  React.useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      setCurrentPath(window.location.pathname);
    }
  }, []);

  return (
    <div
      className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-background p-4 sm:p-6 lg:p-10 select-none text-foreground"
      dir="rtl"
    >
      {/* پس‌زمینه نقشه فنی و گرید مهندسی کارگاهی */}
      <TechnicalBlueprintBg />

      {/* نور محیطی مرکزی پشت کاراکتر ۴۰۴ */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[420px] w-[420px] rounded-full bg-amber-500/10 blur-[140px] pointer-events-none" />

      {/* کانتینر اصلی کارت ۴۰۴ */}
      <div className="relative z-10 w-full max-w-2xl text-center">
        {/* نشانگر بالای ۴۰۴ */}
        <div className="mb-4 inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-bold shadow-xs">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
          </span>
          <FileQuestion className="size-3.5" />
          <span>خطای ۴۰۴ — قطعه مورد نظر در نقشه یافت نشد</span>
        </div>

        {/* بخش انیمیشن گرافیکی وکتور ۴۰۴ با تیغه اره دیسکی الماسه */}
        <div className="relative my-4 flex items-center justify-center gap-2 sm:gap-4">
          {/* عدد ۴ سمت راست */}
          <div className="relative font-mono text-7xl sm:text-9xl font-black tracking-tighter text-foreground drop-shadow-sm">
            ۴
            <span className="absolute -bottom-2 right-2 text-[10px] font-mono text-muted-foreground/60 tracking-normal font-normal">
              DIM: 720mm
            </span>
          </div>

          {/* عدد ۰ در مرکز به صورت تیغه چرخان الماسه اره کات (Circular Saw Blade) */}
          <div className="relative mx-1 flex items-center justify-center">
            {/* هاله تابش لیزری */}
            <div className="absolute -inset-2 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 opacity-20 blur-md animate-pulse" />

            <svg
              className="w-24 h-24 sm:w-36 sm:h-36 text-amber-600 dark:text-amber-500 animate-[spin_12s_linear_infinite] drop-shadow-md"
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* بدنه اصلی تیغه اره */}
              <circle cx="50" cy="50" r="38" className="fill-muted stroke-foreground/40" strokeWidth="1" />
              <circle cx="50" cy="50" r="28" className="fill-background/40 stroke-foreground/20" strokeWidth="0.8" strokeDasharray="3 2" />

              {/* دندانه‌های الماسه اره دور تا دور (۱۶ دندانه با زاویه برش مثبت) */}
              {Array.from({ length: 16 }).map((_, i) => {
                const angle = (i * 360) / 16;
                return (
                  <path
                    key={i}
                    d="M 48 12 L 53 5 L 50 13 Z"
                    fill="currentColor"
                    transform={`rotate(${angle} 50 50)`}
                  />
                );
              })}

              {/* ۴ شیار انبساط حرارتی و خنک‌کننده لیزری (Laser Expansion Slots) */}
              {Array.from({ length: 4 }).map((_, i) => {
                const angle = (i * 360) / 4;
                return (
                  <g key={`slot-${i}`} transform={`rotate(${angle} 50 50)`}>
                    <path
                      d="M 50 20 Q 52 26 49 32"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                      className="opacity-70"
                    />
                    <circle cx="49" cy="32" r="1.5" fill="currentColor" />
                  </g>
                );
              })}

              {/* رینگ مهار شفت مرکزی (Flange & Collar) */}
              <circle cx="50" cy="50" r="15" className="fill-amber-500/10 stroke-amber-500/50" strokeWidth="1.2" />
              <circle cx="50" cy="50" r="6" className="fill-background stroke-foreground/60" strokeWidth="1.2" />

              {/* سوراخ‌های پین ضد چرخش */}
              <circle cx="50" cy="40" r="2" fill="currentColor" className="opacity-80" />
              <circle cx="50" cy="60" r="2" fill="currentColor" className="opacity-80" />
            </svg>

            {/* خط باریک لیزر قرمز رنگ برش متقاطع */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 sm:w-44 h-[2px] bg-gradient-to-r from-transparent via-rose-500 to-transparent shadow-[0_0_8px_rgba(244,63,94,0.9)] opacity-70 pointer-events-none" />
          </div>

          {/* عدد ۴ سمت چپ */}
          <div className="relative font-mono text-7xl sm:text-9xl font-black tracking-tighter text-foreground drop-shadow-sm">
            ۴
            <span className="absolute -bottom-2 left-2 text-[10px] font-mono text-muted-foreground/60 tracking-normal font-normal">
              CUT: SAW#01
            </span>
          </div>
        </div>

        {/* متون توضیحی و راهنما */}
        <div className="space-y-2 mt-2">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
            این مسیر در نقشه برش کارگاه وجود ندارد!
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto leading-relaxed">
            صفحه‌ای که به دنبال آن می‌گردید احتمالاً تغییر نام داده، برش خورده و به انبار ضایعات منتقل شده، یا هنوز در خط تولید تعریف نشده است.
          </p>
        </div>

        {/* نمایش آدرس فعلی درخواست‌شده */}
        {mounted && currentPath && (
          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-muted/40 font-mono text-3xs text-muted-foreground">
            <span className="font-semibold text-foreground/80">ROUTE:</span>
            <span className="text-rose-600 dark:text-rose-400 font-bold">{currentPath}</span>
            <span className="text-border">|</span>
            <span>STATUS: NOT_FOUND</span>
          </div>
        )}

        {/* دکمه‌های اقدام سریع (Primary & Secondary Actions) */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button
            asChild
            size="sm"
            className="h-10 px-5 text-xs font-bold rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 shadow-md shadow-primary/20 gap-2 cursor-pointer"
          >
            <Link href="/admin">
              <Home className="size-4" />
              <span>بازگشت به پیشخوان اصلی</span>
            </Link>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => router.back()}
            className="h-10 px-4 text-xs font-semibold rounded-xl border-border hover:bg-muted gap-2 cursor-pointer"
          >
            <ArrowRight className="size-4" />
            <span>یک گام به عقب</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.location.reload()}
            className="h-10 px-3 text-xs text-muted-foreground hover:text-foreground gap-1.5 cursor-pointer"
            title="تلاش مجدد و بارگذاری صفحه"
          >
            <RotateCcw className="size-3.5" />
            <span>تلاش مجدد</span>
          </Button>
        </div>

        {/* دسترسی‌های سریع به بخش‌های اصلی کاردو */}
        <div className="mt-8 pt-6 border-t border-border/60">
          <div className="text-3xs font-semibold text-muted-foreground mb-3 flex items-center justify-center gap-1.5">
            <Compass className="size-3.5 text-primary" />
            <span>مسیرهای پرکاربرد کارگاه و خط تولید:</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-8 text-2xs gap-1.5 rounded-lg border-border/80 hover:border-amber-500/40 hover:text-amber-600">
              <Link href="/admin/wood-industry">
                <Scissors className="size-3 text-amber-600" />
                <span>خط تولید و برش کارگاه</span>
              </Link>
            </Button>

            <Button asChild variant="outline" size="sm" className="h-8 text-2xs gap-1.5 rounded-lg border-border/80 hover:border-blue-500/40 hover:text-blue-600">
              <Link href="/admin/inventory">
                <Boxes className="size-3 text-blue-600" />
                <span>انبارداری و موجودی ورق</span>
              </Link>
            </Button>

            <Button asChild variant="outline" size="sm" className="h-8 text-2xs gap-1.5 rounded-lg border-border/80 hover:border-purple-500/40 hover:text-purple-600">
              <Link href="/admin/manufacturing">
                <Layers className="size-3 text-purple-600" />
                <span>سفارشات ساخت و BOM</span>
              </Link>
            </Button>

            <Button asChild variant="outline" size="sm" className="h-8 text-2xs gap-1.5 rounded-lg border-border/80 hover:border-emerald-500/40 hover:text-emerald-600">
              <Link href="/admin/customers">
                <Wrench className="size-3 text-emerald-600" />
                <span>پرونده مشتریان و پروژه‌ها</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* پانویس کپی‌رایت */}
        <p className="mt-8 text-center text-3xs font-mono text-muted-foreground/60">
          © {new Date().getFullYear()} KARDO WAREHOUSE OS — DIAGNOSTIC SYSTEM 404
        </p>
      </div>
    </div>
  );
}
