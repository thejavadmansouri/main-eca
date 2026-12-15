"use client";

import * as React from "react";
import {
  SlidersHorizontal,
  Scale,
  Download,
  Printer,
  Archive,
  Recycle,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  ChevronDown,
  FileCode,
  FileText,
  MapPin,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toFa, money } from "@/lib/format";
import {
  compareSheetSizes,
  DEFAULT_SHEET_CANDIDATES,
  type FirstCutDirection,
  type MultiMaterialNestingResult,
  type NestingOptions,
  type OptimizationGoal,
  type SawMode,
  type SearchMode,
  type SheetExclusionZone,
  type SheetResult,
  type SheetSizeComparisonItem,
  type StockOffcutInput,
} from "./nesting-engine";
import type { RawPartItem } from "./edge-deduction";
import {
  buildAllSheetsCombinedDxf,
  buildPerSheetDxfFiles,
  buildSingleSheetDxf,
  buildZipArchive,
  triggerBinaryDownload,
  triggerTextDownload,
  type SheetDxfExportOptions,
} from "./sheet-dxf-exporter";
import {
  build2DCuttingReportHtml,
  openPrintableCuttingReport,
} from "./cutting-report-pdf";
import { toast } from "sonner";

export interface SawOptimizerState {
  sheetWidth?: number;
  sheetHeight?: number;
  kerf: number;
  trim: number;
  deductPvc: boolean;
  rotationMode: "smart" | "free" | "lock";
  searchMode: SearchMode;
  firstCutDirection: FirstCutDirection;
  sawMode: SawMode;
  maxStages?: number;
  minimizeRotation: boolean;
  goal: OptimizationGoal;
  sheetPrice: number;
  cutCostPerCut: number;
  useOffcutsFirst: boolean;
  exclusionZones: SheetExclusionZone[];
}

interface SawOptimizerToolbarProps {
  parts: RawPartItem[];
  state: SawOptimizerState;
  onChange: (patch: Partial<SawOptimizerState>) => void;
  nestingResult: MultiMaterialNestingResult;
  activeSheet?: SheetResult | null;
  activeMaterialName?: string;
  availableOffcutsCount: number;
  availableOffcuts?: StockOffcutInput[];
  orderName?: string;
  orderCode?: string;
}

export function SawOptimizerToolbar({
  parts,
  state,
  onChange,
  nestingResult,
  activeSheet,
  activeMaterialName,
  availableOffcutsCount,
  availableOffcuts,
  orderName = "سفارش کارگاه کاردو",
  orderCode = "",
}: SawOptimizerToolbarProps) {
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [dxfDialogOpen, setDxfDialogOpen] = React.useState(false);

  // تنظیمات لایه‌های DXF CNC
  const [dxfOpts, setDxfOpts] = React.useState<SheetDxfExportOptions>({
    origin: "bottom_left",
    includeCutLines: true,
    includeDustOutPockets: true,
    toolDiameterMm: 6,
    smallWidthThresholdMm: 120,
    smallHeightThresholdMm: 120,
    includeLabels: true,
  });

  // فرم ناحیه ممنوعه
  const [ezX, setEzX] = React.useState(0);
  const [ezY, setEzY] = React.useState(0);
  const [ezW, setEzW] = React.useState(220);
  const [ezH, setEzH] = React.useState(220);

  // دیبانس ورودی‌های عددی اره (~300ms) با محافظت در برابر NaN و مقادیر منفی
  const [kerfInput, setKerfInput] = React.useState(String(state.kerf));
  const [trimInput, setTrimInput] = React.useState(String(state.trim));
  const kerfTimerRef = React.useRef<number | null>(null);
  const trimTimerRef = React.useRef<number | null>(null);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  React.useEffect(() => {
    setKerfInput(String(state.kerf));
  }, [state.kerf]);

  React.useEffect(() => {
    setTrimInput(String(state.trim));
  }, [state.trim]);

  React.useEffect(() => {
    return () => {
      if (kerfTimerRef.current !== null) window.clearTimeout(kerfTimerRef.current);
      if (trimTimerRef.current !== null) window.clearTimeout(trimTimerRef.current);
    };
  }, []);

  const parseNonNegativeNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, n);
  };

  const handleKerfInputChange = (raw: string) => {
    setKerfInput(raw);
    if (kerfTimerRef.current !== null) window.clearTimeout(kerfTimerRef.current);
    kerfTimerRef.current = window.setTimeout(() => {
      kerfTimerRef.current = null;
      const parsed = parseNonNegativeNumber(raw);
      if (parsed !== null) {
        onChangeRef.current({ kerf: parsed });
      }
    }, 300);
  };

  const handleKerfBlur = () => {
    if (kerfTimerRef.current !== null) {
      window.clearTimeout(kerfTimerRef.current);
      kerfTimerRef.current = null;
    }
    const parsed = parseNonNegativeNumber(kerfInput);
    if (parsed !== null) {
      setKerfInput(String(parsed));
      if (parsed !== state.kerf) onChangeRef.current({ kerf: parsed });
    } else {
      setKerfInput(String(state.kerf));
    }
  };

  const handleTrimInputChange = (raw: string) => {
    setTrimInput(raw);
    if (trimTimerRef.current !== null) window.clearTimeout(trimTimerRef.current);
    trimTimerRef.current = window.setTimeout(() => {
      trimTimerRef.current = null;
      const parsed = parseNonNegativeNumber(raw);
      if (parsed !== null) {
        onChangeRef.current({ trim: parsed });
      }
    }, 300);
  };

  const handleTrimBlur = () => {
    if (trimTimerRef.current !== null) {
      window.clearTimeout(trimTimerRef.current);
      trimTimerRef.current = null;
    }
    const parsed = parseNonNegativeNumber(trimInput);
    if (parsed !== null) {
      setTrimInput(String(parsed));
      if (parsed !== state.trim) onChangeRef.current({ trim: parsed });
    } else {
      setTrimInput(String(state.trim));
    }
  };

  const [comparisonRows, setComparisonRows] = React.useState<SheetSizeComparisonItem[]>([]);
  const [compareLoading, setCompareLoading] = React.useState(false);

  React.useEffect(() => {
    if (!compareOpen) {
      setCompareLoading(false);
      return;
    }
    setCompareLoading(true);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const baseOpts: Omit<NestingOptions, "sheetWidth" | "sheetHeight"> = {
        kerf: state.kerf,
        trim: state.trim,
        deductPvc: state.deductPvc,
        rotationMode: state.rotationMode,
        searchMode: state.searchMode,
        firstCutDirection: state.firstCutDirection,
        sawMode: state.sawMode,
        maxStages: state.maxStages,
        minimizeRotation: state.minimizeRotation,
        goal: state.goal,
        sheetPrice: state.sheetPrice,
        cutCostPerCut: state.cutCostPerCut,
        useOffcutsFirst: state.useOffcutsFirst,
        ...(availableOffcuts?.length ? { availableOffcuts } : {}),
      };
      const rows = compareSheetSizes(parts, DEFAULT_SHEET_CANDIDATES, baseOpts);
      if (!cancelled) {
        setComparisonRows(rows);
        setCompareLoading(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [compareOpen, parts, state, availableOffcuts]);

  const reusedOffcutSheets = React.useMemo(
    () =>
      nestingResult.groups.flatMap((group) =>
        group.sheets
          .filter((sheet) => sheet.isOffcut)
          .map((sheet) => ({
            id: sheet.offcutId || `${group.groupKey}-${String(sheet.sheetNumber)}`,
            barcode: sheet.offcutBarcode || String(sheet.sheetNumber),
            shelfLocation: sheet.shelfLocation || null,
            width: sheet.width,
            height: sheet.height,
            partsCount: sheet.parts.length,
            materialName: group.materialName,
          })),
      ),
    [nestingResult],
  );

  const hasExportableSheets = React.useMemo(
    () => nestingResult.groups.some((g) => g.sheets.some((s) => s.parts.length > 0)),
    [nestingResult],
  );
  const canExportActiveSheet = Boolean(activeSheet && activeSheet.parts.length > 0);

  const handlePrintPdf = (colorMode: "color" | "bw") => {
    const html = build2DCuttingReportHtml(nestingResult, {
      orderName,
      orderCode,
      colorMode,
      includeSummary: true,
      includeDiagrams: true,
      includeCuttingSequence: true,
      includeCutList: true,
      includeWasteList: true,
      includeNumberedCutLines: true,
    });
    openPrintableCuttingReport(html, `kardo-cut-plan-${orderCode || "sheet"}.html`);
  };

  const handleExportActiveSheetDxf = async () => {
    if (!activeSheet || activeSheet.parts.length === 0) {
      toast.error("ورق فعالی با قطعه چیدمان‌شده برای خروجی DXF وجود ندارد.");
      return;
    }
    const res = await buildSingleSheetDxf(activeSheet, activeMaterialName || "MDF", dxfOpts);
    triggerTextDownload(res.filename, res.content);
    toast.success(`فایل DXF ورق ${activeSheet.sheetNumber} ذخیره شد.`);
  };

  const handleExportAllCombinedDxf = async () => {
    if (!hasExportableSheets) {
      toast.error("ورق یا قطعه‌ای برای خروجی DXF وجود ندارد.");
      return;
    }
    const res = await buildAllSheetsCombinedDxf(nestingResult, dxfOpts);
    triggerTextDownload(res.filename, res.content);
    toast.success(`فایل DXF تمام ${toFa(nestingResult.grandTotalSheets)} ورق ذخیره شد.`);
  };

  const handleExportPerSheetZip = async () => {
    if (!hasExportableSheets) {
      toast.error("ورق یا قطعه‌ای برای خروجی ZIP وجود ندارد.");
      return;
    }
    const files = await buildPerSheetDxfFiles(nestingResult, dxfOpts);
    if (!files.length) {
      toast.error("فایل DXF قابل خروجی ایجاد نشد.");
      return;
    }
    const bytes = buildZipArchive(files.map((f) => ({ name: f.filename, content: f.content })));
    triggerBinaryDownload(`kardo-sheets-dxf-${files.length}x.zip`, bytes);
    toast.success(`آرشیو ZIP شامل ${toFa(files.length)} فایل DXF مجزا دانلود شد.`);
  };

  const handleAddExclusionZone = () => {
    if (!Number.isFinite(ezX) || !Number.isFinite(ezY) || !Number.isFinite(ezW) || !Number.isFinite(ezH)) return;
    if (ezW <= 0 || ezH <= 0) return;
    onChange({
      exclusionZones: [
        ...state.exclusionZones,
        {
          id: `zone-${Date.now()}`,
          name: `منطقه ممنوعه ${state.exclusionZones.length + 1}`,
          x: Math.max(0, ezX),
          y: Math.max(0, ezY),
          width: ezW,
          height: ezH,
        },
      ],
    });
  };

  return (
    <div className="space-y-3">
      {/* نوار سریع ابزارهای اره، بازیافت پرتی و خروجی */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-card p-3 rounded-2xl border border-border/70 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={settingsOpen ? "default" : "outline"}
            size="sm"
            onClick={() => setSettingsOpen((v) => !v)}
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            <SlidersHorizontal className="size-3.5" />
            <span>تنظیمات اره و بهینه‌ساز</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCompareOpen(true)}
            className="h-8 rounded-xl text-xs gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
          >
            <Scale className="size-3.5" />
            <span>کدام سایز ورق به‌صرفه‌تر است؟</span>
          </Button>

          <button
            type="button"
            onClick={() => onChange({ useOffcutsFirst: !state.useOffcutsFirst })}
            className={`h-8 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
              state.useOffcutsFirst
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                : "bg-muted/40 border-border text-muted-foreground"
            }`}
            title="استفاده خودکار از پرتی‌های موجود در انبار پیش از باز کردن ورق نو"
          >
            <Recycle className="size-3.5" />
            <span>بازیافت خودکار پرتی انبار</span>
            {(availableOffcutsCount > 0 || reusedOffcutSheets.length > 0) && (
              <Badge variant="outline" className="text-[10px] font-mono px-1.5">
                {reusedOffcutSheets.length > 0
                  ? `${toFa(reusedOffcutSheets.length)} / ${toFa(Math.max(availableOffcutsCount, reusedOffcutSheets.length))}`
                  : toFa(availableOffcutsCount)}
              </Badge>
            )}
          </button>

          <Badge variant="outline" className="text-[10px] font-mono bg-muted/40 gap-1">
            <Sparkles className="size-3 text-indigo-500" />
            <span>{toFa(nestingResult.totalCandidatesEvaluated)} حالت بررسی شد</span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handlePrintPdf("color")}
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            <Printer className="size-3.5" />
            <span>چاپ / PDF نقشه برش</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" className="h-8 rounded-xl text-xs gap-1.5">
                <Download className="size-3.5" />
                <span>خروجی CNC / PDF</span>
                <ChevronDown className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 text-xs">
              <DropdownMenuLabel>خروجی فایل برش و چاپ</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handlePrintPdf("color")} className="gap-2">
                <FileText className="size-3.5 text-primary" />
                <span>گزارش PDF رنگی کامل (چندبخشی)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handlePrintPdf("bw")} className="gap-2">
                <Printer className="size-3.5 text-slate-600" />
                <span>گزارش PDF سیاه‌سفید اقتصادی</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleExportActiveSheetDxf} disabled={!canExportActiveSheet} className="gap-2">
                <FileCode className="size-3.5 text-indigo-600" />
                <span>DXF CNC همین ورق</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportAllCombinedDxf} disabled={!hasExportableSheets} className="gap-2">
                <FileCode className="size-3.5 text-purple-600" />
                <span>DXF CNC کل ورق‌ها (یک فایل)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPerSheetZip} disabled={!hasExportableSheets} className="gap-2">
                <Archive className="size-3.5 text-emerald-600" />
                <span>آرشیو ZIP (یک DXF برای هر ورق)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setDxfDialogOpen(true)} className="gap-2">
                <SlidersHorizontal className="size-3.5" />
                <span>تنظیمات لایه‌های DXF و DUSTOUT</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* نوار سریع بارکد و موقعیت قفسه پرتی‌های متصل‌شده به چیدمان */}
      {state.useOffcutsFirst && reusedOffcutSheets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2 text-xs">
          <span className="font-bold text-foreground flex items-center gap-1.5 shrink-0">
            <Recycle className="size-3.5 text-primary" />
            <span>پرتی‌های انتخاب‌شده از انبار:</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {reusedOffcutSheets.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-card px-2 py-0.5 text-[11px] font-medium text-foreground shadow-2xs"
              >
                <span className="font-mono font-bold text-primary">{item.barcode}</span>
                {item.shelfLocation && (
                  <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                    <MapPin className="size-3" />
                    <span>قفسه {item.shelfLocation}</span>
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground font-mono">
                  ({toFa(item.partsCount)} قطعه)
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* پنل بازشونده تنظیمات دقیق اره و الگوریتم */}
      {settingsOpen && (
        <div className="p-4 rounded-2xl border border-border/70 bg-muted/20 space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">سایز ورق پایه</span>
              <select
                value={state.sheetWidth && state.sheetHeight ? `${state.sheetWidth}x${state.sheetHeight}` : "auto"}
                onChange={(e) => {
                  if (e.target.value === "auto") {
                    onChange({ sheetWidth: undefined, sheetHeight: undefined });
                  } else {
                    const [w, h] = e.target.value.split("x").map(Number);
                    onChange({ sheetWidth: w, sheetHeight: h });
                  }
                }}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="auto">پیش‌فرض هر متریال</option>
                <option value="2440x1220">۲۴۴۰ × ۱۲۲۰ mm</option>
                <option value="3660x1830">۳۶۶۰ × ۱۸۳۰ mm (ایران)</option>
                <option value="2800x2070">۲۸۰۰ × ۲۰۷۰ mm (اروپا)</option>
                <option value="2800x1220">۲۸۰۰ × ۱۲۲۰ mm</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">شدت جستجو</span>
              <select
                value={state.searchMode}
                onChange={(e) => onChange({ searchMode: e.target.value as SearchMode })}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="fast">سریع (۴ حالت)</option>
                <option value="balanced">متعادل (۴۰ حالت)</option>
                <option value="densest">حداکثر تراکم (۱۲۰ حالت)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">جهت برش اول</span>
              <select
                value={state.firstCutDirection}
                onChange={(e) => onChange({ firstCutDirection: e.target.value as FirstCutDirection })}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="auto">خودکار (بهینه‌ترین)</option>
                <option value="horizontal">افقی اول (Horizontal)</option>
                <option value="vertical">عمودی اول (Vertical)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">نوع اره کارگاه</span>
              <select
                value={state.sawMode}
                onChange={(e) => onChange({ sawMode: e.target.value as SawMode })}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="panel_saw">اره‌پنل‌بر / دورکن (بر اساس گونیا)</option>
                <option value="track_saw">اره‌دیسکی / ریلی (هر پاس)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">سقف مراحل برش</span>
              <select
                value={state.maxStages ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChange({ maxStages: v > 0 ? v : undefined });
                }}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value={0}>نامحدود</option>
                <option value={2}>حداکثر ۲ مرحله (سریع)</option>
                <option value={3}>حداکثر ۳ مرحله (استاندارد)</option>
                <option value={4}>حداکثر ۴ مرحله</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">هدف بهینه‌سازی</span>
              <select
                value={state.goal}
                onChange={(e) => onChange({ goal: e.target.value as OptimizationGoal })}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="min_waste">کمترین پرت و تعداد ورق</option>
                <option value="min_cost">کمترین هزینه کل (ورق + برش)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">ضخامت تیغ اره (mm)</span>
              <Input
                type="number"
                min={0}
                value={kerfInput}
                onChange={(e) => handleKerfInputChange(e.target.value)}
                onBlur={handleKerfBlur}
                className="h-8 text-xs font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">اصلاح دور ورق Trim (mm)</span>
              <Input
                type="number"
                min={0}
                value={trimInput}
                onChange={(e) => handleTrimInputChange(e.target.value)}
                onBlur={handleTrimBlur}
                className="h-8 text-xs font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">جهت رگه و چرخش</span>
              <select
                value={state.rotationMode}
                onChange={(e) => onChange({ rotationMode: e.target.value as "smart" | "free" | "lock" })}
                className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
              >
                <option value="smart">هوشمند (احترام به رگه)</option>
                <option value="free">آزاد (چرخش ۹۰°)</option>
                <option value="lock">قفل کامل رگه</option>
              </select>
            </label>

            <label className="flex items-center gap-2 h-8 px-2 rounded-lg border border-border bg-background cursor-pointer">
              <Checkbox
                checked={state.deductPvc}
                onCheckedChange={(checked) => onChange({ deductPvc: Boolean(checked) })}
              />
              <span className="text-[11px] font-bold">کسر خودکار نوار PVC</span>
            </label>

            <label className="flex items-center gap-2 h-8 px-2 rounded-lg border border-border bg-background cursor-pointer col-span-2">
              <Checkbox
                checked={state.minimizeRotation}
                onCheckedChange={(checked) => onChange({ minimizeRotation: Boolean(checked) })}
              />
              <span className="text-[11px] font-bold">کاهش چرخش قطعات (اولویت هم‌جهت)</span>
            </label>
          </div>

          {/* مدیریت نواحی ممنوعه ورق */}
          <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
            <span className="font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <ShieldAlert className="size-3.5" /> ناحیه ممنوعه روی ورق (X, Y, W, H):
            </span>
            <Input type="number" min={0} value={ezX} onChange={(e) => { const n = Number(e.target.value); setEzX(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-7 w-16 text-[11px] font-mono" />
            <Input type="number" min={0} value={ezY} onChange={(e) => { const n = Number(e.target.value); setEzY(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-7 w-16 text-[11px] font-mono" />
            <Input type="number" min={1} value={ezW} onChange={(e) => { const n = Number(e.target.value); setEzW(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-7 w-16 text-[11px] font-mono" />
            <Input type="number" min={1} value={ezH} onChange={(e) => { const n = Number(e.target.value); setEzH(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-7 w-16 text-[11px] font-mono" />
            <Button type="button" size="sm" variant="outline" onClick={handleAddExclusionZone} className="h-7 text-[11px] border-rose-500/40 text-rose-600">
              + افزودن ناحیه ممنوعه
            </Button>
            {state.exclusionZones.map((z) => (
              <Badge key={z.id} variant="outline" className="text-[10px] border-rose-500/40 gap-1">
                <span>({z.x},{z.y}) {z.width}×{z.height}</span>
                <button
                  type="button"
                  onClick={() => onChange({ exclusionZones: state.exclusionZones.filter((x) => x.id !== z.id) })}
                  className="text-rose-600 font-bold"
                >
                  ×
                </button>
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* دیالوگ مقایسه سایز ورق (Which sheet?) */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent dir="rtl" className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Scale className="size-5 text-amber-500" />
              <span>مقایسه سایز ورق خام (کدام ورق پرتی کمتری دارد؟)</span>
            </DialogTitle>
            <DialogDescription>
              چیدمان قطعات فعلی روی ابعاد استاندارد بازار ایران و اروپا آزمایش شد تا کم‌مصرف‌ترین ورق مشخص شود.
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto">
            {compareLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin text-amber-500" />
                <span>در حال محاسبه و مقایسه سایزهای استاندارد ورق...</span>
              </div>
            ) : (
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="p-2.5">ابعاد ورق</th>
                  <th className="p-2.5 text-center">تعداد ورق</th>
                  <th className="p-2.5 text-center">راندمان</th>
                  <th className="p-2.5 text-center">دورریز (m²)</th>
                  <th className="p-2.5 text-center">پاس برش</th>
                  <th className="p-2.5 text-center">جانشده</th>
                  <th className="p-2.5 text-center">انتخاب</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {comparisonRows.map((row) => (
                  <tr key={row.id} className={row.isRecommended ? "bg-emerald-500/10" : ""}>
                    <td className="p-2.5 font-bold">
                      <div>{row.name}</div>
                      <div className="text-[10px] font-mono text-muted-foreground">{row.width}×{row.height} mm</div>
                    </td>
                    <td className="p-2.5 text-center font-mono font-bold">{toFa(row.newSheets)} نو {row.reusedOffcuts > 0 ? `+ ${toFa(row.reusedOffcuts)} پرتی` : ""}</td>
                    <td className="p-2.5 text-center font-mono font-bold text-emerald-600">{toFa(row.overallEfficiency)}%</td>
                    <td className="p-2.5 text-center font-mono">{toFa(row.wasteAreaM2)}</td>
                    <td className="p-2.5 text-center font-mono">{toFa(row.totalCuts)} ({toFa(row.totalCutMeters)}m)</td>
                    <td className="p-2.5 text-center font-mono">{row.unplacedCount > 0 ? <span className="text-rose-600 font-bold">{toFa(row.unplacedCount)}</span> : "۰"}</td>
                    <td className="p-2.5 text-center">
                      <Button
                        type="button"
                        size="sm"
                        variant={row.isRecommended ? "default" : "outline"}
                        onClick={() => {
                          onChange({ sheetWidth: row.width, sheetHeight: row.height });
                          setCompareOpen(false);
                          toast.success(`سایز ورق به ${row.width}×${row.height} تغییر یافت.`);
                        }}
                        className="h-7 text-[11px] rounded-lg gap-1"
                      >
                        {row.isRecommended && <CheckCircle2 className="size-3" />}
                        <span>{row.isRecommended ? "پیشنهاد بهینه · اعمال" : "اعمال"}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ تنظیمات پیشرفته DXF CNC */}
      <Dialog open={dxfDialogOpen} onOpenChange={setDxfDialogOpen}>
        <DialogContent dir="rtl" className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle>تنظیمات لایه‌های DXF برای دستگاه CNC / CAM</DialogTitle>
            <DialogDescription>
              تفکیک قطعات ریز روی لایه SMALL_PARTS، پاکت‌تراشی پرت‌های باریک (DUSTOUT) و مبدأ مختصات.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-bold">مبدأ مختصات (Origin)</span>
              <select
                value={dxfOpts.origin}
                onChange={(e) => setDxfOpts((p) => ({ ...p, origin: e.target.value as "bottom_left" | "top_left" }))}
                className="w-full h-8 rounded-lg border border-border bg-background px-2"
              >
                <option value="bottom_left">پایین-چپ (استاندارد CAM)</option>
                <option value="top_left">بالا-چپ</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">قطر تیغه فرز CNC (mm)</span>
              <Input
                type="number"
                min={0}
                value={dxfOpts.toolDiameterMm}
                onChange={(e) => { const n = Number(e.target.value); setDxfOpts((p) => ({ ...p, toolDiameterMm: Number.isFinite(n) ? Math.max(0, n) : 6 })); }}
                className="h-8 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">آستانه عرض قطعه کوچک (mm)</span>
              <Input
                type="number"
                min={0}
                value={dxfOpts.smallWidthThresholdMm}
                onChange={(e) => { const n = Number(e.target.value); setDxfOpts((p) => ({ ...p, smallWidthThresholdMm: Number.isFinite(n) ? Math.max(0, n) : 120 })); }}
                className="h-8 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">آستانه طول قطعه کوچک (mm)</span>
              <Input
                type="number"
                min={0}
                value={dxfOpts.smallHeightThresholdMm}
                onChange={(e) => { const n = Number(e.target.value); setDxfOpts((p) => ({ ...p, smallHeightThresholdMm: Number.isFinite(n) ? Math.max(0, n) : 120 })); }}
                className="h-8 font-mono"
              />
            </label>
          </div>
          <div className="space-y-2 pt-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={Boolean(dxfOpts.includeCutLines)} onCheckedChange={(checked) => setDxfOpts((p) => ({ ...p, includeCutLines: Boolean(checked) }))} />
              <span>لایه CUT_LINES (خطوط برش اره)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={Boolean(dxfOpts.includeDustOutPockets)} onCheckedChange={(checked) => setDxfOpts((p) => ({ ...p, includeDustOutPockets: Boolean(checked) }))} />
              <span>لایه DUSTOUT (پاکت‌تراشی پرت‌های ریز بین قطعات با کسر نصف قطر ابزار)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={Boolean(dxfOpts.includeLabels)} onCheckedChange={(checked) => setDxfOpts((p) => ({ ...p, includeLabels: Boolean(checked) }))} />
              <span>لایه PART_LABELS (متن نام و ابعاد داخل قطعات)</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <Button type="button" variant="outline" onClick={() => setDxfDialogOpen(false)}>بستن</Button>
            <Button type="button" disabled={!hasExportableSheets} onClick={() => { setDxfDialogOpen(false); handleExportAllCombinedDxf(); }}>
              دانلود DXF با این تنظیمات
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
