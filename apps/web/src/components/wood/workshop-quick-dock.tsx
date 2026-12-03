"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Scissors,
  Calculator,
  Camera,
  Factory,
  HardHat,
  AlertTriangle,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Barcode,
  Boxes,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toFa } from "@/lib/format";
import { getShortages } from "@/lib/api";

interface Props {
  onOpenEstimator?: () => void;
  onOpenScan?: () => void;
  onSelectWorkflowTab?: () => void;
}

export function WorkshopQuickDock({
  onOpenEstimator,
  onOpenScan,
  onSelectWorkflowTab,
}: Props) {
  const [minimized, setMinimized] = React.useState(false);

  // استعلام سریع کسری‌های انبار مواد اولیه
  const { data: shortagesData } = useQuery({
    queryKey: ["warehouse-shortages-quick"],
    queryFn: () => getShortages(),
    staleTime: 30000,
  });

  const shortagesCount = (shortagesData as any)?.shortages?.length || (shortagesData as any)?.items?.length || 0;

  if (minimized) {
    return (
      <div className="fixed bottom-4 left-4 z-40 transition-all duration-300 animate-in fade-in-50">
        <Button
          size="sm"
          onClick={() => setMinimized(false)}
          className="h-9 px-3 rounded-full bg-foreground text-background shadow-xl border border-border/80 flex items-center gap-1.5 font-bold text-xs hover:bg-foreground/90"
        >
          <Sparkles className="size-3.5 text-amber-400" />
          <span>میز کار سریع کارگاه</span>
          <ChevronUp className="size-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <aside
      aria-label="داک دسترسی سریع کارگاه"
      className="fixed bottom-4 inset-x-0 mx-auto max-w-fit z-40 px-3 transition-all duration-300 animate-in slide-in-from-bottom-3"
    >
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-card/95 backdrop-blur-md border border-border/90 shadow-2xl ring-1 ring-black/5 dark:ring-white/5">
        {/* ۱. دکمه محاسبه ابعاد و پرتی */}
        {onOpenEstimator && (
          <Button
            size="sm"
            onClick={onOpenEstimator}
            className="h-8.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-xs"
            title="ورود ابعاد یونیت یا قطعات و محاسبه مصرف پرتی در برابر ورق نو"
          >
            <Sparkles className="size-3.5" />
            <span className="hidden sm:inline">محاسبه ابعاد و پیش‌فاکتور</span>
            <span className="sm:hidden">ابعاد و قیمت</span>
          </Button>
        )}

        {/* ۲. اسکن بارکد قطعه */}
        {onOpenScan && (
          <Button
            size="sm"
            variant="outline"
            onClick={onOpenScan}
            className="h-8.5 px-2.5 rounded-xl border-border bg-background hover:bg-muted font-bold text-xs gap-1.5"
            title="اسکن بارکد قطعه با تفنگ بارکدخوان یا دوربین گوشی"
          >
            <Camera className="size-3.5 text-primary" />
            <span className="hidden sm:inline">اسکن بارکد</span>
          </Button>
        )}

        {/* ۳. پرش به میز کار زنده */}
        {onSelectWorkflowTab && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onSelectWorkflowTab}
            className="h-8.5 px-2.5 rounded-xl font-bold text-xs gap-1.5 hover:bg-muted"
            title="نمایش تابلوی رهگیری گام‌به‌گام سفارشات"
          >
            <Factory className="size-3.5 text-indigo-600" />
            <span className="hidden md:inline">میز کار خط تولید</span>
          </Button>
        )}

        {/* ۴. هشدار کسری‌های بحرانی انبار */}
        <Link
          href="/admin/shortages"
          className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl text-xs font-bold transition-colors hover:bg-muted text-muted-foreground hover:text-foreground"
          title="مشاهده اقلام زیر نقطه سفارش (ورق MDF، نوار، چسب)"
        >
          <AlertTriangle className={cn("size-3.5", shortagesCount > 0 ? "text-amber-500" : "text-muted-foreground")} />
          <span className="hidden md:inline">کسری مواد</span>
          {shortagesCount > 0 && (
            <Badge variant="destructive" className="h-4.5 px-1.5 text-[10px] font-mono font-bold">
              {toFa(shortagesCount)}
            </Badge>
          )}
        </Link>

        {/* ۵. کارتابل اپراتورها پای دستگاه */}
        <Link
          href="/worker/production"
          target="_blank"
          className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl text-xs font-bold transition-colors hover:bg-muted text-muted-foreground hover:text-foreground"
          title="باز کردن صفحه لمسی ویژه اپراتورها و تبلت‌های پای دستگاه"
        >
          <HardHat className="size-3.5 text-amber-600" />
          <span className="hidden md:inline">کارتابل اپراتور</span>
        </Link>

        {/* دکمه بستن / کوچک کردن داک */}
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 flex items-center justify-center transition-colors ms-0.5"
          title="کوچک‌کردن نوار سریع"
        >
          <ChevronDown className="size-3.5" />
        </button>
      </div>
    </aside>
  );
}
