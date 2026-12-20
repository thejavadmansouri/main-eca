"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Factory,
  PencilRuler,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toFaDigits } from "./_data/bakeoff-data";
import { ImpeccableLiveWorkshop } from "./_variants/impeccable/LiveWorkshopVariant";
import { ImpeccableDesignStudio } from "./_variants/impeccable/DesignStudioVariant";
import { UnslopLiveWorkshop } from "./_variants/unslop/LiveWorkshopVariant";
import { UnslopDesignStudio } from "./_variants/unslop/DesignStudioVariant";
import { EmilLiveWorkshop } from "./_variants/emil/LiveWorkshopVariant";
import { EmilDesignStudio } from "./_variants/emil/DesignStudioVariant";
import { AntislopLiveWorkshop } from "./_variants/antislop/LiveWorkshopVariant";
import { AntislopDesignStudio } from "./_variants/antislop/DesignStudioVariant";

type ContenderId = "impeccable" | "unslop" | "emil" | "antislop";
type PageKind = "live" | "studio";

interface ContenderMeta {
  id: ContenderId;
  shortcut: "1" | "2" | "3" | "4";
  blindLabel: string;
  name: string;
  repo: string;
  strategyFa: string;
}

const CONTENDERS: ContenderMeta[] = [
  {
    id: "impeccable",
    shortcut: "1",
    blindLabel: "نسخه الف",
    name: "Impeccable",
    repo: "pbakaus/impeccable",
    strategyFa:
      "معماری عملیاتی (Operate Mode)، خط تله‌متری ۱۰ ایستگاه، حذف کامل کارت‌های تکراری و بوم مهندسی CAD با کنترل تقسیم سه‌حالته.",
  },
  {
    id: "unslop",
    shortcut: "2",
    blindLabel: "نسخه ب",
    name: "Unslop",
    repo: "heydamir/unslop",
    strategyFa:
      "پالت کاغذ طراحی و چوب گردو، قوانین سخت‌گیرانه RTL فارسی (بدون حروف کج یا وزن بیش‌ازحد) و بازنگری خط‌قرمزی برش و تولید.",
  },
  {
    id: "emil",
    shortcut: "3",
    blindLabel: "نسخه ج",
    name: "Emil Design-Eng",
    repo: "emilkowalski/skills",
    strategyFa:
      "کادرهای مویی نیمه‌شفاف، اعداد هم‌عرض tabular-nums، دکمه‌های لمسی با مقیاس فشرده‌شدن و انیمیشن‌های clip-path بدون تاخیر مزاحم.",
  },
  {
    id: "antislop",
    shortcut: "4",
    blindLabel: "نسخه د",
    name: "Anti-Slop",
    repo: "miqdadbadjuber/anti-slop",
    strategyFa:
      "پالت مهارشده کاغذ کارگاهی و مس صنعتی، متن‌های عملیاتی بدون کلیشه‌های تبلیغاتی، اعتبارسنجی دقیق میلی‌متری و پوشش کامل خطاها.",
  },
];

export default function WoodIndustryDesignLabPage() {
  const [activePage, setActivePage] = React.useState<PageKind>("live");
  const [activeContender, setActiveContender] = React.useState<ContenderId>("impeccable");
  const [blindMode, setBlindMode] = React.useState(false);
  const [showSummary, setShowSummary] = React.useState(true);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      const found = CONTENDERS.find((c) => c.shortcut === e.key);
      if (found) {
        e.preventDefault();
        setActiveContender(found.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentMeta = React.useMemo(
    () => CONTENDERS.find((c) => c.id === activeContender) ?? CONTENDERS[0],
    [activeContender],
  );

  const renderActiveVariant = () => {
    if (activePage === "live") {
      switch (activeContender) {
        case "impeccable":
          return <ImpeccableLiveWorkshop />;
        case "unslop":
          return <UnslopLiveWorkshop />;
        case "emil":
          return <EmilLiveWorkshop />;
        case "antislop":
          return <AntislopLiveWorkshop />;
      }
    }
    switch (activeContender) {
      case "impeccable":
        return <ImpeccableDesignStudio />;
      case "unslop":
        return <UnslopDesignStudio />;
      case "emil":
        return <EmilDesignStudio />;
      case "antislop":
        return <AntislopDesignStudio />;
    }
  };

  return (
    <div dir="rtl" lang="fa" className="min-h-screen w-full bg-background text-foreground">
      {/* نوار کنترل آزمایشگاه مقایسه اسکیل‌ها */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5 px-3 py-2 sm:px-5">
          {/* لینک‌های بازگشت و عنوان */}
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/wood-industry"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowRight className="size-3.5" />
              <span>کارگاه زنده اصلی</span>
            </Link>
            <Link
              href="/admin/wood-industry/studio-preview"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span>استودیو اصلی</span>
            </Link>
            <span className="hidden text-xs font-semibold text-muted-foreground xl:inline">
              آزمایشگاه مقایسه ۴ اسکیل
            </span>
          </div>

          {/* انتخاب صفحه */}
          <div
            role="tablist"
            aria-label="انتخاب صفحه برای مقایسه"
            className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activePage === "live"}
              onClick={() => setActivePage("live")}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors",
                activePage === "live"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Factory className="size-3.5" />
              <span>کارگاه زنده</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activePage === "studio"}
              onClick={() => setActivePage("studio")}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors",
                activePage === "studio"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <PencilRuler className="size-3.5" />
              <span>استودیو طراحی</span>
            </button>
          </div>

          {/* تب‌های رقبا با کلید میانبر ۱ تا ۴ */}
          <div
            role="tablist"
            aria-label="انتخاب نسخه اسکیل"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/60 p-0.5"
          >
            {CONTENDERS.map((c) => {
              const selected = c.id === activeContender;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveContender(c.id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                    selected
                      ? "bg-foreground text-background shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <kbd
                    className={cn(
                      "inline-flex size-4 items-center justify-center rounded text-[10px] font-semibold tabular-nums",
                      selected
                        ? "bg-background/20 text-background"
                        : "bg-background text-muted-foreground",
                    )}
                  >
                    {toFaDigits(c.shortcut)}
                  </kbd>
                  <span>{blindMode ? c.blindLabel : c.name}</span>
                </button>
              );
            })}
          </div>

          {/* دکمه آزمون کور و نمایش خلاصه */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={blindMode}
              onClick={() => setBlindMode((prev) => !prev)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                blindMode
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {blindMode ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              <span>آزمون کور</span>
            </button>

            {!blindMode && (
              <button
                type="button"
                aria-expanded={showSummary}
                onClick={() => setShowSummary((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
                title="نمایش یا مخفی‌سازی خلاصه استراتژی اسکیل"
              >
                {showSummary ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* خط خلاصه استراتژی اسکیل (در حالت آزمون کور مخفی است) */}
        {!blindMode && showSummary && (
          <div className="border-t border-border/60 bg-muted/35 px-3 py-1.5 sm:px-5">
            <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">{currentMeta.name}</span>
                <bdi dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                  {currentMeta.repo}
                </bdi>
                <span>— {currentMeta.strategyFa}</span>
              </div>
              <span className="hidden text-[11px] sm:inline">
                کلیدهای {toFaDigits("1")} تا {toFaDigits("4")} برای جابه‌جایی سریع
              </span>
            </div>
          </div>
        )}
      </header>

      {/* بوم رندر نسخه فعال */}
      <main className="mx-auto w-full max-w-[1680px] p-3 sm:p-5">
        {renderActiveVariant()}
      </main>
    </div>
  );
}
