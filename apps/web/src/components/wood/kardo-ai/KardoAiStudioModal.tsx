"use client";

import * as React from "react";
import {
  Sparkles,
  Scissors,
  Layers,
  RefreshCw,
  Boxes,
  Zap,
  Compass,
  Cpu,
  Lock,
  Lightbulb,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { BigActionButton, StatPill, StationChip } from "@/components/production";
import { TabbedSheetsView } from "@/components/wood/test-blum/TabbedSheetsView";
import { SawOptimizerToolbar, type SawOptimizerState } from "@/components/wood/test-blum/SawOptimizerToolbar";
import type { StockOffcutInput } from "@/components/wood/test-blum/nesting-engine";
import { createOffcut, getOffcuts } from "@/lib/api";
import {
  kardoAiProcessOrder,
  convertToRawPart,
  type KardoAiOrderAnalysis,
} from "@/lib/kardo-ai";
import {
  adaptLockedPlanToNestingResult,
  extractLockedNestingPlan,
  lockedSawStateToSawOptimizerState,
} from "@/lib/locked-nesting-plan";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { stationLabelFa } from "@/lib/workshop-stations";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";

const DEFAULT_STUDIO_SAW_STATE: SawOptimizerState = {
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
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: {
    id: string;
    code?: string;
    customerName?: string;
    projectTitle?: string;
    productName?: string;
    initialMaterials?: any;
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
  const lockedNestingPlan = React.useMemo(
    () => extractLockedNestingPlan(order),
    [order],
  );
  const [userModifiedSawState, setUserModifiedSawState] = React.useState(false);
  const [sawState, setSawState] = React.useState<SawOptimizerState>(() =>
    lockedSawStateToSawOptimizerState(lockedNestingPlan?.sawState, DEFAULT_STUDIO_SAW_STATE),
  );

  React.useEffect(() => {
    if (!open) return;
    setUserModifiedSawState(false);
    setActiveMaterialIdx(0);
    setSawState(
      lockedSawStateToSawOptimizerState(lockedNestingPlan?.sawState, DEFAULT_STUDIO_SAW_STATE),
    );
  }, [open, order?.id, lockedNestingPlan]);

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

  const lockedNestingResult = React.useMemo(
    () =>
      lockedNestingPlan && !userModifiedSawState
        ? adaptLockedPlanToNestingResult(lockedNestingPlan, cuttingItems)
        : null,
    [lockedNestingPlan, userModifiedSawState, cuttingItems],
  );
  const isLockedMapActive = Boolean(
    lockedNestingPlan &&
      !userModifiedSawState &&
      (lockedNestingResult || lockedNestingPlan.sawState),
  );

  // اجرای موتور محاسباتی Kardo AI (با حفظ نقشه قفل‌شده مرحله طراحی تا زمان تغییر دستی)
  const analysis = React.useMemo<KardoAiOrderAnalysis | null>(() => {
    if (!order) return null;
    return kardoAiProcessOrder(
      order,
      cuttingItems,
      {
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
      },
      lockedNestingResult,
    );
  }, [order, cuttingItems, sawState, warehouseOffcuts, lockedNestingResult]);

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
        className="max-w-[95vw] w-[1400px] h-[92vh] max-h-[950px] p-0 overflow-hidden rounded-[16px] bg-[#f5f5f7] dark:bg-[#000000] border border-black/[0.08] dark:border-white/[0.12] flex flex-col font-sans"
      >
        {/* هدر استودیو Kardo AI */}
        <div className="shrink-0 p-5 bg-white dark:bg-[#1c1c1e] border-b border-black/[0.08] dark:border-white/[0.12] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff] border border-[#007aff]/20">
              <Cpu className="size-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-[18px] font-bold text-[#1d1d1f] dark:text-white">
                  Kardo AI — استودیو پردازش نقشه کار و برش
                </DialogTitle>
                <span className="rounded-[12px] bg-[#007aff]/10 border border-[#007aff]/20 px-2.5 py-1 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                  موتور محاسباتی Kardo AI v2.4
                </span>
                {isLockedMapActive && (
                  <span className="inline-flex items-center gap-1.5 rounded-[12px] bg-[#007aff] text-white px-2.5 py-1 text-[12px] font-semibold">
                    <Lock className="size-3.5" />
                    نقشه قفل‌شده از مرحله طراحی
                  </span>
                )}
                {lockedNestingPlan && userModifiedSawState && (
                  <BigActionButton
                    variant="secondary"
                    onClick={() => {
                      setUserModifiedSawState(false);
                      setSawState(
                        lockedSawStateToSawOptimizerState(
                          lockedNestingPlan.sawState,
                          DEFAULT_STUDIO_SAW_STATE,
                        ),
                      );
                    }}
                  >
                    <RefreshCw className="size-4" />
                    بازگشت به نقشه قفل‌شده
                  </BigActionButton>
                )}
              </div>
              <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] mt-1">
                سفارش: <strong className="text-[#1d1d1f] dark:text-white font-mono">{analysis.orderCode}</strong> | مشتری: {analysis.customerName} — {analysis.projectTitle}
              </p>
            </div>
          </div>

          {/* کپسول‌های آماری Kardo AI */}
          <div className="flex flex-wrap items-center gap-2">
            <StatPill
              label="راندمان چیدمان ورق"
              value={`٪${toFa(analysis.overallEfficiency)}`}
              tone="success"
            />
            <StatPill
              label="تعداد ورق ۳۶۶"
              value={`${toFa(analysis.totalSheets)} ورق`}
              tone="neutral"
            />
            <StatPill
              label="نوار PVC"
              value={`${toFa(analysis.totalPvcMeters)} متر`}
              tone="primary"
            />

            {onSyncWithLine && (
              <BigActionButton
                variant="success"
                onClick={handleSyncClick}
                disabled={isSyncing}
              >
                <Zap className={`size-4 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "در حال سینک..." : "سینک فوری خط تولید"}</span>
              </BigActionButton>
            )}

            {order?.id && (
              <OrderWorkshopPdfButtons
                orderId={order.id}
                orderCode={order.code}
                variant="light"
                size="sm"
              />
            )}
          </div>
        </div>

        {/* نوار ناوبری تب‌های Kardo AI (Apple HIG Segmented Control) */}
        <div className="shrink-0 px-5 py-2.5 bg-white dark:bg-[#1c1c1e] border-b border-black/[0.08] dark:border-white/[0.12] flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-[12px] bg-[#f5f5f7] dark:bg-[#2c2c2e] gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("nesting")}
              className={`flex min-h-[44px] h-11 items-center gap-2 px-4 rounded-[10px] text-[13px] font-semibold transition-colors ${
                activeTab === "nesting"
                  ? "bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.12]"
                  : "text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-white"
              }`}
            >
              <Scissors className="size-4 text-[#248a3d]" />
              <span>نقشه برش ورق</span>
              <span className="text-[12px] font-mono px-2 py-0.5 rounded-[10px] bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]">
                {toFa(analysis.totalSheets)} ورق
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("blueprint")}
              className={`flex min-h-[44px] h-11 items-center gap-2 px-4 rounded-[10px] text-[13px] font-semibold transition-colors ${
                activeTab === "blueprint"
                  ? "bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.12]"
                  : "text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-white"
              }`}
            >
              <Compass className="size-4 text-[#007aff]" />
              <span>نقشه کار و ساخت یونیت</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("workflow")}
              className={`flex min-h-[44px] h-11 items-center gap-2 px-4 rounded-[10px] text-[13px] font-semibold transition-colors ${
                activeTab === "workflow"
                  ? "bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.12]"
                  : "text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-white"
              }`}
            >
              <Layers className="size-4 text-[#7c3aed]" />
              <span>ایستگاه‌ها و روتینگ خوشه‌ای</span>
              <span className="text-[12px] font-mono px-2 py-0.5 rounded-[10px] bg-[#7c3aed]/10 text-[#6d28d9] dark:text-[#c4b5fd]">
                {toFa(analysis.workflowStages.length)} ایستگاه
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("hardware")}
              className={`flex min-h-[44px] h-11 items-center gap-2 px-4 rounded-[10px] text-[13px] font-semibold transition-colors ${
                activeTab === "hardware"
                  ? "bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.12]"
                  : "text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-white"
              }`}
            >
              <Boxes className="size-4 text-[#b25000]" />
              <span>پکیج یراق‌آلات</span>
              <span className="text-[12px] font-mono px-2 py-0.5 rounded-[10px] bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]">
                {toFa(analysis.hardwareList.length)} قلم
              </span>
            </button>
          </div>

          <div className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
            شناسه سفارش: <span className="font-mono text-[#1d1d1f] dark:text-white font-bold">{analysis.orderId.slice(0, 8)}</span>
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
                  onChange={(patch) => {
                    setUserModifiedSawState(true);
                    setSawState((prev) => ({ ...prev, ...patch }));
                  }}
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
                <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-[#1c1c1e] p-3 rounded-[16px] border border-black/[0.08] dark:border-white/[0.12]">
                  <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white ml-2">انتخاب جنس ورق:</span>
                  {analysis.sheetGroups.map((g, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveMaterialIdx(idx)}
                      className={`min-h-[44px] h-11 px-4 rounded-[12px] text-[13px] font-semibold transition-colors ${
                        activeMaterialIdx === idx
                          ? "bg-[#007aff] text-white"
                          : "bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#1d1d1f] dark:text-white hover:bg-black/[0.08]"
                      }`}
                    >
                      {g.materialName} ({toFa(g.sheets.length)} ورق)
                    </button>
                  ))}
                </div>
              )}

              {/* نمایشگر ورق‌های چیدمان‌شده با امکان سبز شدن قطعات با لمس */}
              {activeGroup && (
                <div className="rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-4">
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
              <div className="lg:col-span-2 rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <h3 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
                      <Compass className="size-4 text-[#007aff]" />
                      نقشه مهندسی و کروکی مونتاژ یونیت
                    </h3>
                    <span className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] font-mono">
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

                <div className="flex items-start gap-2.5 rounded-[12px] bg-[#007aff]/10 border border-[#007aff]/20 p-3.5 text-[13px] text-[#005ecb] dark:text-[#66b0ff]">
                  <Lightbulb className="size-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>راهنمای مونتاژ کارگاهی:</strong> شیار فیبر پشت در فاصله ۲۰ میلی‌متری از لبه عقب تعبیه شده و کاسه لولاهای گازور با مته ۳۵ میلی‌متری در فاصله استاندارد ۱۰۰ میلی‌متر از بالا و پایین درب سوراخکاری می‌شوند.
                  </div>
                </div>
              </div>

              {/* مشخصات قطعات و متریال در یک نگاه */}
              <div className="rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                    شناسنامه متریال و قطعات
                  </h3>
                  <div className="mt-4 space-y-3 text-[13px]">
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">جنس بدنه:</span>
                      <span className="font-bold text-[#1d1d1f] dark:text-white">{analysis.blueprintSpecs.materialCarcass}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">جنس درب‌ها:</span>
                      <span className="font-bold text-[#1d1d1f] dark:text-white">{analysis.blueprintSpecs.materialFront}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">طرح درب / CNC:</span>
                      <span className="font-bold text-[#7c3aed] dark:text-[#c4b5fd]">{analysis.blueprintSpecs.doorStyle}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">متراژ برش کل:</span>
                      <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">{toFa(analysis.totalCutMeters)} متر طول</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">متراژ نوار PVC لبه:</span>
                      <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">{toFa(analysis.totalPvcMeters)} متر طول</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">تعداد کل قطعات:</span>
                      <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">{toFa(analysis.totalParts)} قطعه</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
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
              <div className="rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-6">
                <h3 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white mb-4">
                  ایستگاه‌های کاری فعال برای این سفارش
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {analysis.workflowStages.map((st, idx) => (
                    <div
                      key={st.stationCode}
                      className="rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] p-4 bg-[#f5f5f7] dark:bg-[#2c2c2e] flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StationChip code={st.stationCode} size="md" />
                        <span className="rounded-[10px] bg-white dark:bg-[#1c1c1e] border border-black/[0.08] dark:border-white/[0.12] px-2.5 py-1 text-[12px] font-mono font-bold text-[#1d1d1f] dark:text-white">
                          {toFa(st.partsCount)} قطعه
                        </span>
                      </div>
                      <div className="mt-3">
                        <div className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                          گام {toFa(idx + 1)}: {stationLabelFa(st.stationCode) || st.stationName}
                        </div>
                        <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-1 leading-relaxed">
                          {st.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* لیست تفکیک تک‌تک قطعات و مقصد بعدی آن‌ها */}
              <div className="rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-6">
                <h3 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white mb-4">
                  تفکیک مهندسی قطعات و ایستگاه بعدی هر قطعه
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-[13px]">
                    <thead>
                      <tr className="border-b border-black/[0.08] dark:border-white/[0.12] text-[#6e6e73] dark:text-[#a1a1a6]">
                        <th className="py-2.5 px-3 font-semibold">ردیف</th>
                        <th className="py-2.5 px-3 font-semibold">نام قطعه</th>
                        <th className="py-2.5 px-3 font-semibold">ابعاد (mm)</th>
                        <th className="py-2.5 px-3 font-semibold">تعداد</th>
                        <th className="py-2.5 px-3 font-semibold">جنس ورق</th>
                        <th className="py-2.5 px-3 font-semibold">لبه PVC</th>
                        <th className="py-2.5 px-3 font-semibold">ایستگاه‌های بعدی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                      {analysis.partsWithWorkflow.map((p, pIdx) => (
                        <tr key={p.id} className="hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors">
                          <td className="py-2.5 px-3 font-mono text-[#6e6e73]">{toFa(pIdx + 1)}</td>
                          <td className="py-2.5 px-3 font-bold text-[#1d1d1f] dark:text-white">{p.name}</td>
                          <td className="py-2.5 px-3 font-mono text-[#1d1d1f] dark:text-[#d1d1d6]">
                            {p.length} × {p.width}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#1d1d1f] dark:text-white font-mono">{toFa(p.count || 1)}</td>
                          <td className="py-2.5 px-3 text-[#6e6e73] dark:text-[#a1a1a6]">{p.material}</td>
                          <td className="py-2.5 px-3">
                            {p.pvc2mm || p.pvc1mm ? (
                              <span className="rounded-[10px] bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff] px-2.5 py-0.5 text-[12px] font-semibold">
                                PVC نوار دارد
                              </span>
                            ) : (
                              <span className="text-[#6e6e73] text-[12px]">ندارد</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {p.workflow.map((st) => (
                                <span
                                  key={st.id}
                                  className="rounded-[10px] px-2 py-0.5 text-[12px] font-semibold bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#1d1d1f] dark:text-[#f5f5f7] border border-black/[0.08] dark:border-white/[0.12]"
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
            <div className="rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                <h3 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
                  <Boxes className="size-4 text-[#b25000]" />
                  پکیج تجمیعی یراق‌آلات پروژه (تحویل به واحد مونتاژ)
                </h3>
                <span className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] font-semibold">
                  محاسبه هوشمند بر مبنای استاندارد بلوم System 32
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysis.hardwareList.map((hw) => (
                  <div
                    key={hw.id}
                    className="flex items-center justify-between p-4 rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-[#f5f5f7] dark:bg-[#2c2c2e]"
                  >
                    <div>
                      <h4 className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                        {hw.name}
                      </h4>
                      <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-1">
                        {hw.specs}
                      </p>
                    </div>
                    <div className="text-left shrink-0 mr-4">
                      <span className="text-[16px] font-bold text-[#1d1d1f] dark:text-white font-mono">
                        {toFa(hw.quantity)}
                      </span>{" "}
                      <span className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">{hw.unit}</span>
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
