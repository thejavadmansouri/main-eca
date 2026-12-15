"use client";

import * as React from "react";
import {
  Scissors,
  CheckCircle2,
  Printer,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Layers,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Check,
  ListOrdered,
  Recycle,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { SheetResult, PlacedPart } from "./nesting-engine";
import { getPartColorByStation } from "./workflow-generator";
import { toFa } from "@/lib/format";
import {
  formatDefectReasonFa,
  getPieceWorkSvgColors,
  type PieceDefectInfo,
} from "../station-tablet/piece-work-state";

export interface TabbedSheetsViewProps {
  sheets: SheetResult[];
  cutPartsStatus?: Record<string, { isCut: boolean }>;
  defectivePartsStatus?: Record<string, PieceDefectInfo>;
  workStatusColorMode?: boolean;
  materialName?: string;
  autoPrintEnabled?: boolean;
  onToggleAutoPrint?: (enabled: boolean) => void;
  onPartClick?: (part: PlacedPart, sheetIdx: number, partIdx: number, autoPrint: boolean) => void;
  onReportPartDefect?: (part: PlacedPart) => void;
  onPrintSheetLabels?: (sheet: SheetResult) => void;
  onSaveOffcut?: (offcut: { width: number; height: number; materialName?: string }) => void;
}

export function TabbedSheetsView({
  sheets = [],
  cutPartsStatus = {},
  defectivePartsStatus = {},
  workStatusColorMode = false,
  materialName = "",
  autoPrintEnabled = false,
  onToggleAutoPrint,
  onPartClick,
  onReportPartDefect,
  onPrintSheetLabels,
  onSaveOffcut,
}: TabbedSheetsViewProps) {
  const [activeIndex, setActiveIndex] = React.useState<number>(0);
  const [hoveredPartId, setHoveredPartId] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState<number>(1);
  const [localAutoPrint, setLocalAutoPrint] = React.useState<boolean>(autoPrintEnabled);
  const [savedOffcuts, setSavedOffcuts] = React.useState<Record<string, boolean>>({});
  const [showCutLines, setShowCutLines] = React.useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = React.useState<"parts" | "sequence">("parts");

  const autoPrint = onToggleAutoPrint ? autoPrintEnabled : localAutoPrint;
  const setAutoPrint = (val: boolean) => {
    if (onToggleAutoPrint) {
      onToggleAutoPrint(val);
    } else {
      setLocalAutoPrint(val);
    }
  };

  // همگام‌سازی شاخص ورق فعال هنگام تغییر متریال به گروهی با ورق‌های کمتر
  React.useEffect(() => {
    if (sheets.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0);
    } else if (activeIndex >= sheets.length) {
      setActiveIndex(sheets.length - 1);
    }
  }, [sheets.length, activeIndex]);

  // کلیدهای پیمایش چپ و راست
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === "ArrowLeft") {
        setActiveIndex((prev) => Math.min(Math.max(0, sheets.length - 1), prev + 1));
      } else if (e.key === "ArrowRight") {
        setActiveIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, sheets.length - 1)) - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sheets.length]);

  if (!sheets || sheets.length === 0) {
    return (
      <div className="p-8 text-center text-muted-foreground border border-dashed border-border/80 rounded-2xl bg-card">
        هنوز چیدمانی برای این متریال تولید نشده است.
      </div>
    );
  }

  const safeActiveIndex = Math.min(activeIndex, sheets.length - 1);
  const activeSheet = sheets[safeActiveIndex] || sheets[0];

  const checkIsLocalDefect = (part: PlacedPart) => {
    const info = defectivePartsStatus[part.id];
    return Boolean(info?.isDefective && info.source !== "server");
  };

  const checkIsCut = (part: PlacedPart) => {
    return !checkIsLocalDefect(part) && Boolean(cutPartsStatus[part.id]?.isCut);
  };

  const checkIsDefective = (part: PlacedPart) => {
    const info = defectivePartsStatus[part.id];
    if (!info?.isDefective) return false;
    // قطعه برگشتی/دوباره‌کاری از سرور پس از علامت‌زدن برش باید سبز شود و دیگر قرمز نماند
    if (info.source === "server" && Boolean(cutPartsStatus[part.id]?.isCut)) {
      return false;
    }
    return true;
  };

  const getOffcutKey = (sheetNumber: number | string, idx: number) =>
    `${materialName}-${sheetNumber}-${idx}`;

  const defectCount = activeSheet.parts.filter(checkIsDefective).length;
  const cutCount = activeSheet.parts.filter(checkIsCut).length;
  const untouchedCount = Math.max(0, activeSheet.parts.length - cutCount - defectCount);
  const totalCount = activeSheet.parts.length;
  const isSheetDone = totalCount > 0 && cutCount === totalCount && defectCount === 0;

  const handleSaveOffcutClick = (e: React.MouseEvent, idx: number, offcut: { width: number; height: number }) => {
    e.stopPropagation();
    const key = getOffcutKey(activeSheet.sheetNumber, idx);
    if (savedOffcuts[key]) return;

    if (onSaveOffcut) {
      onSaveOffcut({
        width: Math.round(offcut.width),
        height: Math.round(offcut.height),
        materialName,
      });
    }
    setSavedOffcuts((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div className="space-y-4 font-sans text-foreground" dir="rtl">
      {/* ۱. تب‌های ورق‌ها با پیشرفت و راندمان */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-thin">
        {sheets.map((sheet, idx) => {
          const isActive = idx === safeActiveIndex;
          const sheetCut = sheet.parts.filter(checkIsCut).length;
          const isDone = sheet.parts.length > 0 && sheetCut === sheet.parts.length;

          return (
            <button
              key={sheet.sheetNumber || idx}
              type="button"
              onClick={() => {
                setActiveIndex(idx);
                setZoom(1);
              }}
              className={`min-w-[155px] p-2.5 rounded-2xl border text-right transition-all shrink-0 ${
                isActive
                  ? "bg-primary/10 border-primary text-primary shadow-xs ring-2 ring-primary/20"
                  : isDone
                  ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  : "bg-card border-border/70 hover:bg-muted/50 text-muted-foreground"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-black">
                <span className="flex items-center gap-1">
                  {isDone && <Check className="size-3.5 text-emerald-500 stroke-[3]" />}
                  {sheet.isOffcut && <Recycle className="size-3.5 text-amber-500 shrink-0" />}
                  <span className="truncate max-w-[100px]">
                    {sheet.isOffcut ? sheet.sheetNumber : `ورق ${toFa(sheet.sheetNumber)}`}
                  </span>
                </span>
                <span className={sheet.efficiency >= 80 ? "text-emerald-500" : "text-amber-500"}>
                  {toFa(sheet.efficiency)}%
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-1 font-mono">
                <span>برش: {toFa(sheetCut)}/{toFa(sheet.parts.length)}</span>
                <span>دورریز: {toFa((100 - sheet.efficiency).toFixed(1))}%</span>
              </div>

              <div className="w-full h-1 bg-muted rounded-full mt-2 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${isDone ? "bg-emerald-500" : "bg-primary"}`}
                  style={{ width: `${(sheetCut / (sheet.parts.length || 1)) * 100}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* ۲. نوار آمار و ابزار ورق انتخابی */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/40 p-3 rounded-2xl border border-border/70 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <Badge className={activeSheet.isOffcut ? "bg-amber-600 text-white font-bold gap-1" : "bg-primary text-primary-foreground font-bold"}>
            {activeSheet.isOffcut ? `♻ ${activeSheet.sheetNumber}` : `ورق ${toFa(activeSheet.sheetNumber)} از ${toFa(sheets.length)}`}
          </Badge>
          {activeSheet.shelfLocation && (
            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
              قفسه: {activeSheet.shelfLocation}
            </Badge>
          )}
          <span className="font-mono text-muted-foreground dir-ltr">
            {activeSheet.width} × {activeSheet.height} mm
          </span>
          <span className="font-bold text-emerald-500">
            راندمان: {toFa(activeSheet.efficiency)}%
          </span>
          {activeSheet.cutCount != null && (
            <span className="text-muted-foreground font-mono">
              {toFa(activeSheet.cutCount)} برش ({toFa(activeSheet.cutLengthMeters ?? 0)} m)
            </span>
          )}
          <span className="text-muted-foreground">
            دورریز: {toFa(activeSheet.unusableArea)} m²
          </span>
          <span className={`font-bold ${isSheetDone ? "text-emerald-500" : "text-primary"}`}>
            قطعات بریده‌شده: {toFa(cutCount)} از {toFa(totalCount)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSheet.cuttingSequence && activeSheet.cuttingSequence.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCutLines((v) => !v)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all flex items-center gap-1 ${
                showCutLines
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300"
                  : "bg-card border-border/70 text-muted-foreground hover:text-foreground"
              }`}
              title="نمایش خطوط برش شماره‌گذاری‌شده اره روی نقشه"
            >
              <Scissors className="size-3" />
              <span>خطوط برش</span>
            </button>
          )}
          {/* سوییچ حالت چاپ خودکار vs فقط علامت‌گذاری برش */}
          <div className="flex items-center gap-1 bg-card p-1 rounded-xl border border-border/70 text-xs">
            <button
              type="button"
              onClick={() => setAutoPrint(false)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                !autoPrint
                  ? "bg-primary/10 text-primary border border-primary/30"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              فقط علامت‌گذاری
            </button>
            <button
              type="button"
              onClick={() => setAutoPrint(true)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                autoPrint
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Printer className="size-3" />
              چاپ خودکار لیبل با لمس
            </button>
          </div>

          {/* زوم */}
          <div className="flex items-center border border-border/70 rounded-xl overflow-hidden bg-card">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              className="px-2.5 py-1 text-xs hover:bg-muted font-bold"
              title="کوچک‌نمایی"
            >
              -
            </button>
            <span className="px-2 py-1 text-[11px] font-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              className="px-2.5 py-1 text-xs hover:bg-muted font-bold"
              title="بزرگ‌نمایی"
            >
              +
            </button>
          </div>

          {onPrintSheetLabels && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPrintSheetLabels(activeSheet)}
              className="text-xs font-bold border-primary/40 text-primary hover:bg-primary/10 rounded-xl"
            >
              <Printer className="size-3.5 ml-1.5" />
              چاپ دسته‌ای لیبل‌های ورق ({toFa(totalCount)})
            </Button>
          )}
        </div>
      </div>

      {/* بنر اتمام ورق و دکمه رفتن به ورق بعد */}
      {isSheetDone && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-black shadow-xs">
              ✓
            </div>
            <div>
              <div className="text-xs font-black">
                تمام قطعات ورق شماره {toFa(activeSheet.sheetNumber)} با موفقیت برش خوردند!
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                قطعات با لیبل‌های ۵×۵ آماده انتقال به ایستگاه‌های بعد (لبه‌چسبان PVC یا CNC) هستند.
              </div>
            </div>
          </div>

          {safeActiveIndex < sheets.length - 1 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setActiveIndex((prev) => Math.min(sheets.length - 1, prev + 1));
                setZoom(1);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs"
            >
              ورق بعدی ({toFa(sheets[safeActiveIndex + 1].sheetNumber)}) ←
            </Button>
          ) : (
            <Badge className="bg-emerald-600 text-white font-black text-xs py-1.5 px-3 rounded-xl">
              🏆 برش تمام ورق‌های این متریال تکمیل گردید
            </Badge>
          )}
        </div>
      )}

      {/* راهنمای ۳ رنگ وضعیت قطعات در حالت خط تولید (سفید = بدون کار، سبز = انجام شد، قرمز = دارای ایراد) */}
      {workStatusColorMode && (
        <div
          data-testid="saw-work-status-legend"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 text-[11.5px] font-semibold"
        >
          <span className="text-muted-foreground">راهنمای رنگ قطعات این ورق:</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.15] bg-white px-2.5 py-0.5 text-[#1d1d1f]">
              <span className="size-2.5 rounded-full border border-slate-400 bg-white" />
              بدون کار: {toFa(untouchedCount)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#16a34a]/50 bg-[#ecfdf3] px-2.5 py-0.5 text-[#14532d]">
              <span className="size-2.5 rounded-full bg-[#16a34a]" />
              انجام شد: {toFa(cutCount)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#d70015]/50 bg-[#fff1f2] px-2.5 py-0.5 text-[#881337]">
              <span className="size-2.5 rounded-full bg-[#dc2626]" />
              دارای ایراد: {toFa(defectCount)}
            </span>
          </div>
        </div>
      )}

      {/* ۳. نقشه SVG ورق و لیست قطعات در دو ستون */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* ستون نقشه SVG (۸ ستون) */}
        <div className="lg:col-span-8 overflow-auto rounded-2xl border border-border/70 bg-slate-950 p-3 shadow-inner max-h-[580px]">
          <div
            style={{
              width: `${zoom * 100}%`,
              minWidth: "100%",
              aspectRatio: `${activeSheet.width} / ${activeSheet.height}`,
              transition: "width 150ms ease",
              margin: "0 auto",
            }}
          >
            <svg
              viewBox={`0 0 ${activeSheet.width} ${activeSheet.height}`}
              className="w-full h-full block select-none"
            >
              <defs>
                <pattern
                  id={`hatch-${activeSheet.sheetNumber}`}
                  width="30"
                  height="30"
                  patternTransform="rotate(45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <line x1="0" y1="0" x2="0" y2="30" stroke="#334155" strokeWidth="3" />
                </pattern>
              </defs>

              {/* کادر ورق خام */}
              <rect x="0" y="0" width={activeSheet.width} height={activeSheet.height} fill="#090d16" />

              {/* خط برش حاشیه دوربری Trim */}
              {activeSheet.trim > 0 && (
                <rect
                  x={activeSheet.trim}
                  y={activeSheet.trim}
                  width={activeSheet.usableWidth}
                  height={activeSheet.usableHeight}
                  fill="none"
                  stroke="#334155"
                  strokeWidth="2"
                  strokeDasharray="12 12"
                />
              )}

              {/* فضاهای خالی و پرتی‌ها */}
              {activeSheet.offcuts?.map((offcut, idx) => {
                const shortSide = Math.min(offcut.width, offcut.height);
                const longSide = Math.max(offcut.width, offcut.height);
                const isUsable = shortSide >= 200 && longSide >= 400;
                const isSaved = Boolean(savedOffcuts[getOffcutKey(activeSheet.sheetNumber, idx)]);

                return (
                  <g key={idx}>
                    <rect
                      x={offcut.x}
                      y={offcut.y}
                      width={offcut.width}
                      height={offcut.height}
                      fill={
                        isUsable
                          ? isSaved
                            ? "#064e3b"
                            : "#451a03"
                          : `url(#hatch-${activeSheet.sheetNumber})`
                      }
                      stroke={isUsable ? (isSaved ? "#10b981" : "#f59e0b") : "#1e293b"}
                      strokeWidth={isUsable ? "2" : "1"}
                      strokeDasharray={isUsable ? "8 4" : undefined}
                    />
                    {offcut.width >= 160 && offcut.height >= 80 && (
                      <text
                        x={offcut.x + offcut.width / 2}
                        y={offcut.y + offcut.height / 2 - (isUsable ? 10 : 0)}
                        fill={isUsable ? "#fcd34d" : "#64748b"}
                        fontSize={Math.min(30, Math.max(12, Math.min(offcut.width, offcut.height) / 4))}
                        fontFamily="monospace"
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        {Math.round(offcut.width)}×{Math.round(offcut.height)}
                      </text>
                    )}
                    {isUsable && (
                      <g
                        onClick={(e) => handleSaveOffcutClick(e, idx, offcut)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={offcut.x + offcut.width / 2 - 45}
                          y={offcut.y + offcut.height / 2 + 10}
                          width="90"
                          height="24"
                          rx="6"
                          fill={isSaved ? "#10b981" : "#d97706"}
                        />
                        <text
                          x={offcut.x + offcut.width / 2}
                          y={offcut.y + offcut.height / 2 + 23}
                          fill="#ffffff"
                          fontSize="11"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {isSaved ? "✓ ثبت شد" : "+ انبار پرتی"}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* قطعات قرارگرفته روی ورق */}
              {activeSheet.parts.map((part, pIdx) => {
                const isDefective = checkIsDefective(part);
                const isCut = checkIsCut(part);
                const isHovered = hoveredPartId === part.id;
                const stationColor = getPartColorByStation(part.workflow, isCut);
                const workState = isDefective ? "DEFECT" : isCut ? "DONE" : "UNTOUCHED";
                const svgColors = getPieceWorkSvgColors(workState);
                const rectFill = workStatusColorMode
                  ? isHovered && workState === "UNTOUCHED"
                    ? "#e0f2fe"
                    : svgColors.fill
                  : isDefective
                    ? "#dc2626"
                    : isCut
                      ? "#16a34a"
                      : isHovered
                        ? "#0284c7"
                        : stationColor;
                const rectStroke = workStatusColorMode
                  ? isHovered
                    ? "#0284c7"
                    : svgColors.stroke
                  : isDefective
                    ? "#fca5a5"
                    : isCut
                      ? "#22c55e"
                      : isHovered
                        ? "#38bdf8"
                        : "#ffffff";
                const labelFill = workStatusColorMode ? svgColors.text : "#ffffff";
                const subLabelFill = workStatusColorMode
                  ? svgColors.subText
                  : isDefective
                    ? "#fee2e2"
                    : isCut
                      ? "#dcfce7"
                      : "#f8fafc";
                // قرارداد استاندارد: top/bottom = لبه‌های طولی (در امتداد length/height)
                // left/right = لبه‌های عرضی (در امتداد width).
                // وقتی قطعه چرخیده (rotated=true)، طول در محور افقی X است (top/bottom = بالا/پایین SVG)
                // وقتی نچرخیده (rotated=false)، طول در محور عمودی Y است (top/bottom = چپ/راست SVG).
                const drawSvgTop = part.rotated ? Boolean(part.edges?.top) : Boolean(part.edges?.left);
                const drawSvgBottom = part.rotated ? Boolean(part.edges?.bottom) : Boolean(part.edges?.right);
                const drawSvgLeft = part.rotated ? Boolean(part.edges?.left) : Boolean(part.edges?.top);
                const drawSvgRight = part.rotated ? Boolean(part.edges?.right) : Boolean(part.edges?.bottom);

                return (
                  <g
                    key={part.id || pIdx}
                    data-piece-work-state={workState}
                    onClick={() => onPartClick?.(part, safeActiveIndex, pIdx, autoPrint)}
                    onMouseEnter={() => setHoveredPartId(part.id)}
                    onMouseLeave={() => setHoveredPartId(null)}
                    className="cursor-pointer transition-opacity"
                    style={{ opacity: isHovered ? 0.92 : 1 }}
                  >
                    {/* مستطیل اصلی قطعه: سفید = بدون کار، سبز = انجام شد، قرمز = دارای ایراد */}
                    <rect
                      x={part.x}
                      y={part.y}
                      width={part.width}
                      height={part.height}
                      fill={rectFill}
                      stroke={rectStroke}
                      strokeWidth={isHovered ? "4" : isCut || isDefective ? "2.5" : "1.5"}
                    />

                    {/* خطوط نوار PVC (نارنجی #f97316) روی ۴ ضلع قطعه با رعایت چرخش */}
                    {drawSvgTop && (
                      <line
                        data-pvc-edge="svg-top"
                        x1={part.x}
                        y1={part.y + 3}
                        x2={part.x + part.width}
                        y2={part.y + 3}
                        stroke="#f97316"
                        strokeWidth={Math.min(8, Math.max(3, part.height / 10))}
                      />
                    )}
                    {drawSvgBottom && (
                      <line
                        data-pvc-edge="svg-bottom"
                        x1={part.x}
                        y1={part.y + part.height - 3}
                        x2={part.x + part.width}
                        y2={part.y + part.height - 3}
                        stroke="#f97316"
                        strokeWidth={Math.min(8, Math.max(3, part.height / 10))}
                      />
                    )}
                    {drawSvgLeft && (
                      <line
                        data-pvc-edge="svg-left"
                        x1={part.x + 3}
                        y1={part.y}
                        x2={part.x + 3}
                        y2={part.y + part.height}
                        stroke="#f97316"
                        strokeWidth={Math.min(8, Math.max(3, part.width / 10))}
                      />
                    )}
                    {drawSvgRight && (
                      <line
                        data-pvc-edge="svg-right"
                        x1={part.x + part.width - 3}
                        y1={part.y}
                        x2={part.x + part.width - 3}
                        y2={part.y + part.height}
                        stroke="#f97316"
                        strokeWidth={Math.min(8, Math.max(3, part.width / 10))}
                      />
                    )}

                    {/* عنوان و ابعاد داخل قطعه در صورت داشتن فضای کافی */}
                    {part.width >= 70 && part.height >= 40 && (
                      <g>
                        <text
                          x={part.x + part.width / 2}
                          y={part.y + part.height / 2 - 8}
                          fill={labelFill}
                          fontSize={Math.min(24, Math.max(11, Math.min(part.width, part.height) / 5))}
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {part.name}
                        </text>
                        <text
                          x={part.x + part.width / 2}
                          y={part.y + part.height / 2 + 14}
                          fill={subLabelFill}
                          fontSize={Math.min(18, Math.max(10, Math.min(part.width, part.height) / 7))}
                          fontFamily="monospace"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {part.width}×{part.height}{" "}
                          {isDefective ? "⚠ دارای ایراد" : isCut ? "✓ بریده شد" : ""}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
              {/* نواحی ممنوعه (Exclusion Zones) روی ورق */}
              {activeSheet.exclusionZones?.map((zone, zIdx) => (
                <g key={zone.id || zIdx}>
                  <rect
                    x={zone.x}
                    y={zone.y}
                    width={zone.width}
                    height={zone.height}
                    fill="#7f1d1d"
                    fillOpacity="0.65"
                    stroke="#ef4444"
                    strokeWidth="3"
                    strokeDasharray="10 6"
                  />
                  <text
                    x={zone.x + zone.width / 2}
                    y={zone.y + zone.height / 2}
                    fill="#fecaca"
                    fontSize={Math.max(14, Math.min(26, Math.min(zone.width, zone.height) / 5))}
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {zone.name || "منطقه ممنوعه"}
                  </text>
                </g>
              ))}

              {/* خطوط برش شماره‌گذاری‌شده گیوتینی اره */}
              {showCutLines &&
                activeSheet.cuttingSequence?.map((step) => {
                  const mx = (step.x1 + step.x2) / 2;
                  const my = (step.y1 + step.y2) / 2;
                  return (
                    <g key={step.stepNumber} className="pointer-events-none">
                      <line
                        x1={step.x1}
                        y1={step.y1}
                        x2={step.x2}
                        y2={step.y2}
                        stroke="#fb7185"
                        strokeWidth="3"
                        strokeDasharray="14 8"
                      />
                      <circle cx={mx} cy={my} r="16" fill="#e11d48" stroke="#fff" strokeWidth="2" />
                      <text
                        x={mx}
                        y={my}
                        fill="#ffffff"
                        fontSize="16"
                        fontWeight="bold"
                        fontFamily="monospace"
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        {step.stepNumber}
                      </text>
                    </g>
                  );
                })}
            </svg>
          </div>
        </div>

        {/* ستون جدول قطعات و دنباله برش ورق فعال (۴ ستون) */}
        <div className="lg:col-span-4 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
            <div className="inline-flex items-center p-0.5 rounded-xl bg-muted border border-border/60 text-[11px]">
              <button
                type="button"
                onClick={() => setSidebarTab("parts")}
                className={`px-2.5 py-1 rounded-lg font-bold transition ${
                  sidebarTab === "parts"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                قطعات ({toFa(totalCount)})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("sequence")}
                className={`px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 ${
                  sidebarTab === "sequence"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ListOrdered className="size-3" />
                <span>دنباله برش ({toFa(activeSheet.cuttingSequence?.length ?? 0)})</span>
              </button>
            </div>
            {sidebarTab === "parts" && (
              <span className="text-[11px] text-muted-foreground">کلیک = ثبت برش</span>
            )}
          </div>

          {sidebarTab === "sequence" ? (
            <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
              {activeSheet.cuttingSequence && activeSheet.cuttingSequence.length > 0 ? (
                activeSheet.cuttingSequence.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="p-2.5 rounded-2xl border border-border/70 bg-card text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5">
                        <span className="size-5 rounded-full bg-rose-600 text-white font-mono text-[10px] flex items-center justify-center shrink-0">
                          {toFa(step.stepNumber)}
                        </span>
                        <span>{step.orientation === "H" ? "برش افقی" : "برش عمودی"}</span>
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        مرحله {toFa(step.stage)}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground leading-relaxed">
                      گونیا: <strong className="text-foreground font-mono">{toFa(Math.round(step.fenceSettingMm))} mm</strong> · طول برش:{" "}
                      <span className="font-mono">{toFa(Math.round(step.cutLengthMm))} mm</span>
                      {step.partName ? ` · (${step.partName})` : ""}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-2xl">
                  برش مستقیمی برای این ورق ثبت نشده است.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
            {activeSheet.parts.map((p, pIdx) => {
              const isDefective = checkIsDefective(p);
              const defectMeta = defectivePartsStatus[p.id];
              const isCut = checkIsCut(p);
              const color = getPartColorByStation(p.workflow, isCut);
              const workState = isDefective ? "DEFECT" : isCut ? "DONE" : "UNTOUCHED";

              return (
                <div
                  key={p.id || pIdx}
                  data-piece-work-state={workState}
                  onClick={() => onPartClick?.(p, safeActiveIndex, pIdx, autoPrint)}
                  className={`p-2.5 rounded-2xl border text-xs cursor-pointer transition-all flex items-center justify-between gap-2 ${
                    isDefective
                      ? "bg-[#fff1f2] border-2 border-[#d70015] text-[#881337] dark:bg-rose-950/55 dark:border-rose-500 dark:text-rose-100"
                      : isCut
                        ? "bg-[#ecfdf3] border-2 border-[#16a34a] text-[#14532d] dark:bg-emerald-950/50 dark:border-emerald-500 dark:text-emerald-100"
                        : workStatusColorMode
                          ? "bg-white border-black/[0.15] text-[#1d1d1f] hover:border-[#007aff]/60 dark:bg-[#1c1c1e] dark:border-white/15 dark:text-white"
                          : "bg-card border-border/70 hover:bg-muted/40"
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold flex items-center gap-1.5">
                      <span
                        className="size-2.5 rounded-full shrink-0 border border-black/20"
                        style={{
                          backgroundColor: isDefective
                            ? "#dc2626"
                            : isCut
                              ? "#16a34a"
                              : workStatusColorMode
                                ? "#ffffff"
                                : color,
                        }}
                      />
                      <span className="truncate max-w-[150px]">{p.name}</span>
                    </div>
                    <div className="font-mono text-[10px] opacity-75 dir-ltr text-right">
                      {p.height} × {p.width} mm {p.rotated ? "⤾ چرخیده" : ""}
                    </div>
                    {isDefective && defectMeta?.defectReason && (
                      <div className="text-[10.5px] font-semibold text-[#d70015] dark:text-rose-300">
                        ایراد: {formatDefectReasonFa(defectMeta.defectReason)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onReportPartDefect && (
                      <button
                        type="button"
                        title="ثبت ایراد قطعه"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReportPartDefect(p);
                        }}
                        className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-[#d70015] hover:bg-rose-500/20 inline-flex items-center gap-1 dark:text-rose-300"
                      >
                        <AlertTriangle className="size-3" />
                        <span>ایراد</span>
                      </button>
                    )}
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold rounded-lg ${
                        isDefective
                          ? "border-[#b91c1c] bg-[#dc2626] text-white"
                          : isCut
                            ? "border-[#15803d] bg-[#16a34a] text-white"
                            : workStatusColorMode
                              ? "border-black/[0.15] bg-white text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#d1d1d6]"
                              : "border-primary/40 bg-primary/10 text-primary"
                      }`}
                    >
                      {isDefective ? "⚠ دارای ایراد" : isCut ? "✓ بریده شد" : "در انتظار"}
                    </Badge>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}