"use client";

import * as React from "react";
import {
  Keyboard,
  RotateCcw,
  FileCode,
  FileSpreadsheet,
  Sparkles,
  Ruler,
  Boxes,
  ArrowRight,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

import { QuickEntryGrid } from "./QuickEntryGrid";
import { ParametricDesignBranch } from "./ParametricDesignBranch";
import { NestingPanel } from "./NestingPanel";
import { DxfImportCard } from "./DxfImportCard";
import { ExcelImportCard } from "./ExcelImportCard";
import type { RawPartItem } from "./edge-deduction";
import type { MultiMaterialNestingResult, PlacedPart } from "./nesting-engine";

export type Step2Mode =
  | "question"
  | "quick_entry"
  | "parametric_design"
  | "nesting"
  | "dxf_import"
  | "excel_import";

interface TestBlumStep2ContainerProps {
  orderName?: string;
  orderCode?: string;
  onPartsChange?: (parts: RawPartItem[], nestingResult?: MultiMaterialNestingResult) => boolean | void;
  gridPartsRef?: React.Ref<() => RawPartItem[] | undefined>;
  onExcelPreviewChange?: (parts: RawPartItem[] | null) => void;
  onMeasurement?: () => void;
  onOpenLegacy?: () => void;
  initialParts?: RawPartItem[];
}

export function TestBlumStep2Container({
  orderName = "سفارش کارگاه",
  orderCode = "",
  onPartsChange,
  onExcelPreviewChange,
  gridPartsRef,
  onMeasurement,
  onOpenLegacy,
  initialParts = [],
}: TestBlumStep2ContainerProps) {
  // اگر از قبل قطعه داشت، مستقیماً به حالت چیدمان یا ورود سریع برود
  const [mode, setMode] = React.useState<Step2Mode>(() => {
    return initialParts && initialParts.length > 0 ? "nesting" : "question";
  });

  const [activeParts, setActiveParts] = React.useState<RawPartItem[]>(() => initialParts);
  const [cutPartsStatus, setCutPartsStatus] = React.useState<Record<string, { isCut: boolean }>>({});

  // مدیریت ثبت برش دمو برای قطعه
  const handleCutPart = (part: PlacedPart) => {
    setCutPartsStatus((prev) => ({
      ...prev,
      [part.id]: { isCut: !prev[part.id]?.isCut },
    }));
  };

  const handleNestingReady = (parts: RawPartItem[]) => {
    if (onPartsChange?.(parts) === false) return;
    setActiveParts(parts);
    setMode("nesting");
  };

  return (
    <div className="space-y-6 font-sans text-foreground" dir="rtl">
      {/* هدر بالایی وضعیت گام دوم */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/40 p-4 rounded-2xl border border-border/70 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-foreground">مشخصات ساخت و ورود نقشه</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            استخراج نقشه و ابعاد از تست بلوم (DXF یا اکسل)، طراحی پارامتریک یا جدول ورود سریع
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode !== "question" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMode("question")}
              className="text-xs font-bold border-border hover:bg-muted rounded-xl"
            >
              <RotateCcw className="size-3.5 ml-1.5" />
              تغییر روش ورود
            </Button>
          )}

          {mode !== "dxf_import" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMode("dxf_import")}
              className="text-xs font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 rounded-xl gap-1.5"
            >
              <FileCode className="size-3.5" />
              <span>ورود فایل DXF</span>
            </Button>
          )}

          {mode !== "excel_import" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMode("excel_import")}
              className="text-xs font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 rounded-xl gap-1.5"
            >
              <FileSpreadsheet className="size-3.5" />
              <span>ورود فایل اکسل (XLSX)</span>
            </Button>
          )}

          {mode === "nesting" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMode("quick_entry")}
              className="text-xs font-bold border-primary/40 text-primary hover:bg-primary/10 rounded-xl"
            >
              <Keyboard className="size-3.5 ml-1.5" />
              ویرایش ردیف‌های قطعات
            </Button>
          )}

          {onOpenLegacy && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onOpenLegacy}
              className="text-xs text-muted-foreground hover:text-foreground rounded-xl"
              title="برای سفارش‌های قدیمی که با فرمول‌های قبلی ثبت شده‌اند"
            >
              نسخه قبلی کاردو (آرشیو)
            </Button>
          )}
        </div>
      </div>

      {/* ۱. سؤال مرکزی مرحله دوم: انتخاب روش ورود اطلاعات پروژه */}
      {mode === "question" && (
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="text-center space-y-1.5 pb-2">
            <h2 className="text-lg font-black text-foreground">
              ابعاد و نقشه ساخت سفارش را چگونه وارد می‌کنید؟
            </h2>
            <p className="text-xs text-muted-foreground">
              یکی از روش‌های استاندارد زیر را برای ورود قطعات و هدایت به خط تولید انتخاب نمایید:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* روش ۱: ورود فایل DXF تست بلوم */}
            <Card
              onClick={() => setMode("dxf_import")}
              className="group p-5 rounded-3xl border-2 border-indigo-500/40 hover:border-indigo-500 bg-gradient-to-br from-indigo-500/10 via-card to-card cursor-pointer transition-all shadow-xs hover:shadow-md space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="size-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <FileCode className="size-6" />
                </div>
                <Badge className="bg-indigo-600 text-white text-[10px] font-bold">
                  پیشنهادی • نقشه CAD
                </Badge>
              </div>

              <div>
                <h3 className="text-sm font-black text-foreground group-hover:text-indigo-600 transition-colors">
                  ورود فایل DXF تست بلوم
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  آپلود فایل‌های DXF خروجی نرم‌افزار بلوم؛ خواندن خودکار تمام قطعات، کاسه لولا ۳۵mm، شیارها و نوار لبه
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 pt-1">
                <span>شروع آپلود فایل DXF</span>
                <ArrowRight className="size-3.5 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Card>

            {/* روش ۲: ورود فایل اکسل تست بلوم (XLSX / CSV) */}
            <Card
              onClick={() => setMode("excel_import")}
              className="group p-5 rounded-3xl border-2 border-emerald-500/40 hover:border-emerald-500 bg-gradient-to-br from-emerald-500/10 via-card to-card cursor-pointer transition-all shadow-xs hover:shadow-md space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="size-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <FileSpreadsheet className="size-6" />
                </div>
                <Badge className="bg-emerald-600 text-white text-[10px] font-bold">
                  جدید • لیست برش اکسل
                </Badge>
              </div>

              <div>
                <h3 className="text-sm font-black text-foreground group-hover:text-emerald-600 transition-colors">
                  ورود فایل از اکسل تست بلوم (XLSX / CSV)
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  آپلود خروجی اکسل بلوم DYNAPLAN یا فایل‌های لیست برش کارگاهی؛ استخراج ابعاد، تعداد، متریال، نوار PVC و سوراخ لولاها
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 pt-1">
                <span>شروع آپلود یا دانلود قالب اکسل</span>
                <ArrowRight className="size-3.5 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Card>

            {/* روش ۳: ورود دستی ابعاد در جدول کیبوردی */}
            <Card
              onClick={() => setMode("quick_entry")}
              className="group p-5 rounded-3xl border border-border/80 hover:border-primary/60 bg-card cursor-pointer transition-all shadow-xs hover:shadow-md space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Keyboard className="size-6" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold border-border">
                  ورود عددی
                </Badge>
              </div>

              <div>
                <h3 className="text-sm font-black text-foreground group-hover:text-primary transition-colors">
                  ورود سریع ابعاد قطعات (جدول مستقیم)
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  تایپ سریع لیست برش، ابعاد طول و عرض، تعداد و تعیین نوار ۴ لبه با کلیدهای جهت‌نما
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-bold text-primary pt-1">
                <span>باز کردن جدول ورود سریع</span>
                <ArrowRight className="size-3.5 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Card>

            {/* روش ۴: طراحی پارامتریک ۳ بعدی یونیت / درب */}
            <Card
              onClick={() => setMode("parametric_design")}
              className="group p-5 rounded-3xl border border-border/80 hover:border-purple-500/60 bg-card cursor-pointer transition-all shadow-xs hover:shadow-md space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="size-12 rounded-2xl bg-purple-500/10 text-purple-600 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Boxes className="size-6" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold border-border">
                  طراحی ۳D
                </Badge>
              </div>

              <div>
                <h3 className="text-sm font-black text-foreground group-hover:text-purple-600 transition-colors">
                  طراحی پارامتریک یونیت یا درب
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  پیکربندی هوشمند بدنه، طبقات، نمای درب کلاسیک یا مدرن و کسر خودکار اتصالات
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-bold text-purple-600 pt-1">
                <span>شروع طراحی پارامتریک</span>
                <ArrowRight className="size-3.5 rotate-180 group-hover:-translate-x-1 transition-transform" />
              </div>
            </Card>

            {/* روش ۵: پیگیری اندازه‌گیری در محل پروژه */}
            {onMeasurement && (
              <Card
                onClick={onMeasurement}
                className="group md:col-span-2 p-5 rounded-3xl border border-border/80 hover:border-amber-500/60 bg-card cursor-pointer transition-all shadow-xs hover:shadow-md space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div className="size-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                    <Ruler className="size-6" />
                  </div>
                  <Badge variant="outline" className="text-[10px] font-bold border-amber-500/40 text-amber-600">
                    نیاز به کارشناس
                  </Badge>
                </div>

                <div>
                  <h3 className="text-sm font-black text-foreground group-hover:text-amber-600 transition-colors">
                    ثبت و پیگیری اندازه‌گیری در محل
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    ابعاد هنوز مشخص نیست و نیاز به اعزام کارشناس برداشت پلان به پروژه مشتری دارد
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 pt-1">
                  <span>ثبت وضعیت نیاز به اندازه‌گیری</span>
                  <ArrowRight className="size-3.5 rotate-180 group-hover:-translate-x-1 transition-transform" />
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ۱.۱. کارت ورود فایل DXF تست بلوم */}
      {mode === "dxf_import" && (
        <DxfImportCard
          onImport={(importedParts) => {
            handleNestingReady(importedParts);
          }}
          onCancel={() => setMode("question")}
        />
      )}

      {/* ۱.۲. کارت ورود فایل اکسل تست بلوم */}
      {mode === "excel_import" && (
        <ExcelImportCard
          onPreviewChange={onExcelPreviewChange}
          onImport={(importedParts) => {
            handleNestingReady(importedParts);
          }}
          onCancel={() => setMode("question")}
        />
      )}

      {/* ۲. حالت جدول ورود سریع با کیبورد */}
      {mode === "quick_entry" && (
        <QuickEntryGrid
          readPartsRef={gridPartsRef}
          initialParts={activeParts}
          onDirectNesting={handleNestingReady}
        />
      )}

      {/* ۳. حالت طراحی پارامتریک سه‌بعدی یونیت / درب */}
      {mode === "parametric_design" && (
        <ParametricDesignBranch
          onNestingReady={handleNestingReady}
        />
      )}

      {/* ۴. حالت چیدمان بهینه روی ورق (Nesting) */}
      {mode === "nesting" && (
        <NestingPanel
          parts={activeParts}
          orderName={orderName}
          orderCode={orderCode}
          cutPartsStatus={cutPartsStatus}
          onCutPart={handleCutPart}
        />
      )}
    </div>
  );
}
