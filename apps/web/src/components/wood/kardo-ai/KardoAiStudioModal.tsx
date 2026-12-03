"use client";

import * as React from "react";
import {
  Sparkles,
  Scissors,
  Layers,
  Wrench,
  CheckCircle2,
  RefreshCw,
  Printer,
  Boxes,
  Zap,
  ArrowRight,
  Maximize2,
  Minimize2,
  FileText,
  Sliders,
  Compass,
  Cpu,
  Share2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabbedSheetsView } from "@/components/wood/test-blum/TabbedSheetsView";
import { SawOptimizerToolbar, type SawOptimizerState } from "@/components/wood/test-blum/SawOptimizerToolbar";
import type { StockOffcutInput } from "@/components/wood/test-blum/nesting-engine";
import { createOffcut, getOffcuts } from "@/lib/api";
import {
  kardoAiProcessOrder,
  convertToRawPart,
  type KardoAiOrderAnalysis,
} from "@/lib/kardo-ai";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { toStationEmoji, toPersianStationName } from "@/components/wood/floor-map";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: {
    id: string;
    code?: string;
    customerName?: string;
    projectTitle?: string;
    productName?: string;
  } | null;
  cuttingItems: any[];
  onSyncWithLine?: (analysis: KardoAiOrderAnalysis) => Promise<void> | void;
}

export function KardoAiStudioModal({
  open,
  onOpenChange,
  order,
  cuttingItems,
  onSyncWithLine,
}: Props) {
  const [activeTab, setActiveTab] = React.useState<"nesting" | "blueprint" | "workflow" | "hardware">("nesting");
  const [activeMaterialIdx, setActiveMaterialIdx] = React.useState(0);
  const [cutPartsStatus, setCutPartsStatus] = React.useState<Record<string, { isCut: boolean }>>({});
  const [autoPrintEnabled, setAutoPrintEnabled] = React.useState(true);
  const [isSyncing, setIsSyncing] = React.useState(false);
  const [warehouseOffcuts, setWarehouseOffcuts] = React.useState<StockOffcutInput[]>([]);
  const [sawState, setSawState] = React.useState<SawOptimizerState>({
    kerf: 4,
    trim: 10,
    deductPvc: true,
    rotationMode: "smart",
    searchMode: "balanced",
    firstCutDirection: "auto",
    sawMode: "panel_saw",
    maxStages: undefined,
    minimizeRotation: false,
    goal: "min_waste",
    sheetPrice: 1_000_000,
    cutCostPerCut: 10_000,
    useOffcutsFirst: true,
    exclusionZones: [],
  });

  React.useEffect(() => {
    if (!open || typeof window === "undefined") return;
    let cancelled = false;
    getOffcuts({ status: "AVAILABLE" })
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setWarehouseOffcuts(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  const rawPartsForToolbar = React.useMemo(
    () => (cuttingItems || []).map((it, idx) => convertToRawPart(it, idx)),
    [cuttingItems],
  );

  // اجرای موتور محاسباتی Kardo AI
  const analysis = React.useMemo<KardoAiOrderAnalysis | null>(() => {
    if (!order) return null;
    return kardoAiProcessOrder(order, cuttingItems, {
      sheetWidth: sawState.sheetWidth,
      sheetHeight: sawState.sheetHeight,
      kerf: sawState.kerf,
      trim: sawState.trim,
      deductPvc: sawState.deductPvc,
      rotationMode: sawState.rotationMode,
      searchMode: sawState.searchMode,
      firstCutDirection: sawState.firstCutDirection,
      sawMode: sawState.sawMode,
      maxStages: sawState.maxStages,
      minimizeRotation: sawState.minimizeRotation,
      goal: sawState.goal,
      sheetPrice: sawState.sheetPrice,
      cutCostPerCut: sawState.cutCostPerCut,
      useOffcutsFirst: sawState.useOffcutsFirst,
      availableOffcuts: warehouseOffcuts,
      exclusionZones: sawState.exclusionZones,
    });
  }, [order, cuttingItems, sawState, warehouseOffcuts]);

  if (!order || !analysis) return null;

  const activeGroup = analysis.sheetGroups[activeMaterialIdx] || analysis.sheetGroups[0] || null;

  const handleTogglePartCut = (part: any) => {
    const key = part.barcode || part.id || `${part.name}-${part.width}x${part.height}`;
    setCutPartsStatus((prev) => ({
      ...prev,
      [key]: { isCut: !prev[key]?.isCut },
    }));
  };

  const handleSyncClick = async () => {
    if (!onSyncWithLine) return;
    setIsSyncing(true);
    try {
      await onSyncWithLine(analysis);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="max-w-[95vw] w-[1400px] h-[92vh] max-h-[950px] p-0 overflow-hidden rounded-[26px] bg-[#fbfbfd] dark:bg-[#161618] border border-black/10 dark:border-white/10 shadow-2xl flex flex-col font-sans"
      >
        {/* هدر استودیو Kardo AI */}
        <div className="shrink-0 p-5 bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 text-white shadow-md shadow-indigo-500/20">
              <Cpu className="size-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <DialogTitle className="text-lg font-extrabold text-[#1d1d1f] dark:text-white">
                  Kardo AI — استودیو پردازش نقشه کار و برش
                </DialogTitle>
                <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                  موتور Test Blum v2.4
                </span>
              </div>
              <p className="text-xs text-[#6e6e73] dark:text-[#8e8e93] mt-0.5">
                سفارش: <strong className="text-slate-900 dark:text-slate-200 font-mono">{analysis.orderCode}</strong> | مشتری: {analysis.customerName} — {analysis.projectTitle}
              </p>
            </div>
          </div>

          {/* کپسول‌های آماری Kardo AI */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 flex items-center gap-1.5">
              <span className="text-slate-500">راندمان چیدمان ورق:</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                %{toFa(analysis.overallEfficiency)}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 flex items-center gap-1.5">
              <span className="text-slate-500">تعداد ورق ۳۶۶:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {toFa(analysis.totalSheets)} ورق
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 flex items-center gap-1.5">
              <span className="text-slate-500">نوار PVC:</span>
              <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                {toFa(analysis.totalPvcMeters)} متر
              </span>
            </div>

            {onSyncWithLine && (
              <Button
                type="button"
                onClick={handleSyncClick}
                disabled={isSyncing}
                className="gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs h-9 px-4 shadow-sm shadow-emerald-600/20"
              >
                <Zap className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "در حال سینک..." : "سینک فوری خط تولید"}</span>
              </Button>
            )}
          </div>
        </div>

        {/* نوار ناوبری تب‌های Kardo AI (Apple HIG Segmented Control) */}
        <div className="shrink-0 px-6 py-2.5 bg-black/[0.02] dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between">
          <div className="inline-flex items-center p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("nesting")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === "nesting"
                  ? "bg-white dark:bg-[#2c2c2e] text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Scissors className="size-3.5 text-emerald-600" />
              <span>نقشه برش ورق (Kardo AI Nesting)</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                {toFa(analysis.totalSheets)} ورق
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("blueprint")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === "blueprint"
                  ? "bg-white dark:bg-[#2c2c2e] text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Compass className="size-3.5 text-blue-600" />
              <span>نقشه کار و ساخت یونیت (Blueprint)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("workflow")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === "workflow"
                  ? "bg-white dark:bg-[#2c2c2e] text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Layers className="size-3.5 text-purple-600" />
              <span>ایستگاه‌ها و روتینگ خوشه‌ای</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300">
                {toFa(analysis.workflowStages.length)} ایستگاه
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("hardware")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === "hardware"
                  ? "bg-white dark:bg-[#2c2c2e] text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Boxes className="size-3.5 text-amber-600" />
              <span>پکیج یراق‌آلات (Hardware BOM)</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                {toFa(analysis.hardwareList.length)} قلم
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            شناسه یکتای Kardo AI: <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">{analysis.orderId.slice(0, 8)}</span>
          </div>
        </div>

        {/* محتوای تب‌ها */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* تب ۱: نقشه برش ورق با موتور گیوتینی بلوم */}
          {activeTab === "nesting" && (
            <div className="space-y-4">
              {analysis.nestingResult && (
                <SawOptimizerToolbar
                  parts={rawPartsForToolbar}
                  state={sawState}
                  onChange={(patch) => setSawState((prev) => ({ ...prev, ...patch }))}
                  nestingResult={analysis.nestingResult}
                  activeSheet={activeGroup?.sheets[0] || null}
                  activeMaterialName={activeGroup?.materialName}
                  availableOffcutsCount={warehouseOffcuts.length}
                  orderName={analysis.projectTitle}
                  orderCode={analysis.orderCode}
                />
              )}

              {/* انتخاب متریال در صورت چند متریال بودن */}
              {analysis.sheetGroups.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-[#1c1c1e] p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 mr-2">انتخاب جنس ورق:</span>
                  {analysis.sheetGroups.map((g, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveMaterialIdx(idx)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                        activeMaterialIdx === idx
                          ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200"
                      }`}
                    >
                      {g.materialName} ({toFa(g.sheets.length)} ورق)
                    </button>
                  ))}
                </div>
              )}

              {/* نمایشگر ورق‌های چیدمان‌شده با امکان سبز شدن قطعات با لمس */}
              {activeGroup && (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-4 shadow-sm">
                  <TabbedSheetsView
                    sheets={activeGroup.sheets}
                    cutPartsStatus={cutPartsStatus}
                    materialName={activeGroup.materialName}
                    autoPrintEnabled={autoPrintEnabled}
                    onToggleAutoPrint={setAutoPrintEnabled}
                    onPartClick={(part) => handleTogglePartCut(part)}
                    onSaveOffcut={async (offcut) => {
                      const lengthMm = Math.max(offcut.width, offcut.height);
                      const widthMm = Math.min(offcut.width, offcut.height);
                      try {
                        const saved = await createOffcut({
                          materialType: offcut.materialName || activeGroup.materialName,
                          lengthMm,
                          widthMm,
                          thicknessMm: activeGroup.sheets[0]?.parts[0]?.thickness ?? 16,
                          sourceOrderId: analysis.orderId,
                        });
                        setWarehouseOffcuts((prev) => [saved, ...prev]);
                        toast.success(`پرتی ${toFa(lengthMm)}×${toFa(widthMm)} mm با بارکد ${saved.barcode} در انبار ثبت شد.`);
                      } catch {
                        toast.success(`پرتی ${toFa(lengthMm)}×${toFa(widthMm)} mm آماده ثبت است.`);
                      }
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* تب ۲: نقشه کار و ساخت یونیت (Technical Blueprint) */}
          {activeTab === "blueprint" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* نقشه شماتیک ۲ بعدی ابعاد و اتصالات یونیت */}
              <div className="lg:col-span-2 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Compass className="size-4 text-blue-600" />
                      نقشه مهندسی و کروکی مونتاژ یونیت
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      W: {analysis.blueprintSpecs.dimensions.width} | H: {analysis.blueprintSpecs.dimensions.height} | D: {analysis.blueprintSpecs.dimensions.depth} mm
                    </span>
                  </div>

                  {/* نقشه وکتوری یونیت */}
                  <div className="relative my-6 mx-auto h-[360px] w-full max-w-[500px] border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 p-4 flex items-center justify-center">
                    <svg viewBox="0 0 400 320" className="w-full h-full">
                      {/* دیواره چپ */}
                      <rect x="50" y="40" width="16" height="240" fill="#cbd5e1" stroke="#475569" strokeWidth="2" rx="2" />
                      <text x="35" y="160" fontSize="10" fill="#475569" textAnchor="middle" transform="rotate(-90 35,160)">دیواره چپ (Gable L)</text>

                      {/* دیواره راست */}
                      <rect x="334" y="40" width="16" height="240" fill="#cbd5e1" stroke="#475569" strokeWidth="2" rx="2" />
                      <text x="365" y="160" fontSize="10" fill="#475569" textAnchor="middle" transform="rotate(90 365,160)">دیواره راست (Gable R)</text>

                      {/* کف یونیت */}
                      <rect x="66" y="264" width="268" height="16" fill="#94a3b8" stroke="#475569" strokeWidth="2" rx="2" />
                      <text x="200" y="294" fontSize="10" fill="#475569" textAnchor="middle">کف یونیت (Deck)</text>

                      {/* قیدهای سقف */}
                      <rect x="66" y="40" width="268" height="12" fill="#94a3b8" stroke="#475569" strokeWidth="2" rx="2" />
                      <text x="200" y="32" fontSize="10" fill="#475569" textAnchor="middle">قید / سقف (Top Stretcher)</text>

                      {/* طبقه میانی متحرک */}
                      <rect x="68" y="150" width="264" height="14" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" strokeDasharray="4 2" rx="2" />
                      <text x="200" y="145" fontSize="10" fill="#0284c7" textAnchor="middle">طبقه متحرک (Adjustable Shelf)</text>

                      {/* جای سوراخ‌های پین طبقه (System 32) */}
                      {[110, 130, 150, 170, 190].map((y) => (
                        <g key={y}>
                          <circle cx="74" cy={y} r="2.5" fill="#0284c7" />
                          <circle cx="326" cy={y} r="2.5" fill="#0284c7" />
                        </g>
                      ))}

                      {/* شیار فیبر پشت ۴ میل */}
                      <line x1="66" y1="260" x2="334" y2="260" stroke="#f97316" strokeWidth="2" strokeDasharray="3 3" />
                      <text x="200" y="255" fontSize="9" fill="#f97316" textAnchor="middle">شیار فیبر ۴ میل (Groove 4mm)</text>

                      {/* درب جلو (بازشو) */}
                      <rect x="70" y="56" width="260" height="204" fill="none" stroke="#10b981" strokeWidth="2" rx="4" />
                      <circle cx="95" cy="90" r="10" fill="#10b981" fillOpacity="0.2" stroke="#10b981" strokeWidth="1.5" />
                      <text x="95" y="93" fontSize="8" fill="#047857" textAnchor="middle">لولا ۱</text>
                      <circle cx="95" cy="225" r="10" fill="#10b981" fillOpacity="0.2" stroke="#10b981" strokeWidth="1.5" />
                      <text x="95" y="228" fontSize="8" fill="#047857" textAnchor="middle">لولا ۲</text>
                      <circle cx="305" cy="160" r="4" fill="#047857" />
                      <text x="305" y="175" fontSize="8" fill="#047857" textAnchor="middle">دستگیره</text>
                    </svg>
                  </div>
                </div>

                <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3.5 text-xs text-blue-900 dark:text-blue-300">
                  💡 <strong>راهنمای مونتاژ کارگاهی:</strong> شیار فیبر پشت در فاصله ۲۰ میلی‌متری از لبه عقب تعبیه شده و کاسه لولاهای گازور با مته ۳۵ میلی‌متری در فاصله استاندارد ۱۰۰ میلی‌متر از بالا و پایین درب سوراخکاری می‌شوند.
                </div>
              </div>

              {/* مشخصات قطعات و متریال در یک نگاه */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
                    شناسنامه متریال و قطعات
                  </h3>
                  <div className="mt-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">جنس بدنه (Carcass):</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{analysis.blueprintSpecs.materialCarcass}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">جنس درب‌ها (Fronts):</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{analysis.blueprintSpecs.materialFront}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">طرح درب / CNC:</span>
                      <span className="font-bold text-purple-600 dark:text-purple-400">{analysis.blueprintSpecs.doorStyle}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">متراژ برش کل:</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{toFa(analysis.totalCutMeters)} متر طول</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">متراژ نوار PVC لبه:</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{toFa(analysis.totalPvcMeters)} متر طول</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">تعداد کل قطعات:</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{toFa(analysis.totalParts)} قطعه</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] text-slate-400">
                    تولید شده به صورت خودکار توسط موتور محاسباتی Kardo AI
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* تب ۳: ایستگاه‌ها و روتینگ خوشه‌ای (Workflow & Clustered Routing) */}
          {activeTab === "workflow" && (
            <div className="space-y-6">
              {/* ایستگاه‌های مسیر این سفارش */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
                  ایستگاه‌های کاری فعال برای این سفارش (طراحی ماتریس Kardo AI)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {analysis.workflowStages.map((st, idx) => (
                    <div
                      key={st.stationCode}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/60 dark:bg-slate-900/40 relative overflow-hidden flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{toStationEmoji(st.icon, st.stationCode)}</span>
                        <span className="rounded-full bg-slate-200/80 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                          {toFa(st.partsCount)} قطعه
                        </span>
                      </div>
                      <div className="mt-3">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          گام {toFa(idx + 1)}: {toPersianStationName(st.stationName, st.stationCode)}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          {st.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* لیست تفکیک تک‌تک قطعات و مقصد بعدی آن‌ها */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
                  تفکیک مهندسی قطعات و ایستگاه بعدی هر قطعه
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 px-3 font-semibold">ردیف</th>
                        <th className="py-2 px-3 font-semibold">نام قطعه</th>
                        <th className="py-2 px-3 font-semibold">ابعاد (mm)</th>
                        <th className="py-2 px-3 font-semibold">تعداد</th>
                        <th className="py-2 px-3 font-semibold">جنس ورق</th>
                        <th className="py-2 px-3 font-semibold">لبه PVC</th>
                        <th className="py-2 px-3 font-semibold">ایستگاه‌های بعدی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analysis.partsWithWorkflow.map((p, pIdx) => (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/30 transition">
                          <td className="py-2.5 px-3 font-mono text-slate-400">{toFa(pIdx + 1)}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{p.name}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                            {p.length} × {p.width}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white font-mono">{toFa(p.count || 1)}</td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{p.material}</td>
                          <td className="py-2.5 px-3">
                            {p.pvc2mm || p.pvc1mm ? (
                              <span className="rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                                PVC نوار دارد
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">ندارد</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1">
                              {p.workflow.map((st) => (
                                <span
                                  key={st.id}
                                  className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                >
                                  {st.stationBadge}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* تب ۴: پکیج یراق‌آلات (Hardware BOM) */}
          {activeTab === "hardware" && (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1c1c1e] p-6 shadow-sm">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Boxes className="size-4 text-amber-600" />
                  پکیج تجمیعی یراق‌آلات پروژه (تحویل به واحد مونتاژ)
                </h3>
                <span className="text-xs text-slate-500 font-bold">
                  محاسبه هوشمند بر مبنای استاندارد بلوم System 32
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysis.hardwareList.map((hw) => (
                  <div
                    key={hw.id}
                    className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40"
                  >
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        {hw.name}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {hw.specs}
                      </p>
                    </div>
                    <div className="text-left shrink-0 mr-4">
                      <span className="text-base font-extrabold text-slate-900 dark:text-white font-mono">
                        {toFa(hw.quantity)}
                      </span>{" "}
                      <span className="text-xs text-slate-500">{hw.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default KardoAiStudioModal;
