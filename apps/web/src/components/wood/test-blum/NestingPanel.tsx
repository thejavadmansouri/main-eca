"use client";

import * as React from "react";
import {
  AlertTriangle,
  Layers,
  Shapes,
  Ruler,
  Recycle,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  optimizeMultiMaterial,
  type MultiMaterialNestingResult,
  type PlacedPart,
  type SheetResult,
  type StockOffcutInput,
} from "./nesting-engine";
import type { RawPartItem } from "./edge-deduction";
import { TabbedSheetsView } from "./TabbedSheetsView";
import { Label5x5Modal } from "./Label5x5Modal";
import { generatePartLabelData, type LabelData } from "./print-label-5x5";
import { SawOptimizerToolbar, type SawOptimizerState } from "./SawOptimizerToolbar";
import type { ReviewProject } from "./artcam-review";
import { FreeformNestingWorkspace } from "./FreeformNestingWorkspace";
import { LinearOptimizerWorkspace } from "./LinearOptimizerWorkspace";
import type { LinearPartInput } from "./linear-optimizer";
import { createOffcut, getOffcuts, issuePartLabel } from "@/lib/api";
import { toFa } from "@/lib/format";

import { VeneerPressWorkspace } from "./VeneerPressWorkspace";
import { VacuumMembraneWorkspace } from "./VacuumMembraneWorkspace";
import { vacuumPiecesFromCutlist, veneerPiecesFromCutlist } from "./veneer-cutlist";

type OptimizerViewMode =
  | "panel_2d"
  | "veneer_press"
  | "vacuum_membrane"
  | "freeform_cnc"
  | "linear_1d";

const DEFAULT_SAW_STATE: SawOptimizerState = {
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

const LINEAR_PART_NAME_RE =
  /تاج|پاخور|قرنیز|قید|پروفیل|ریل|زهوار|لاینر|crown|toe[\s-]?kick|plinth|rail|stretcher|profile/i;

export function extractLinearPartsFromCutlist(parts: RawPartItem[]): LinearPartInput[] {
  const linearParts: LinearPartInput[] = [];
  (parts || []).forEach((p, idx) => {
    const w = Number(p.width) || 0;
    const l = Number(p.length ?? p.height) || 0;
    const shortDim = Math.min(w, l);
    const longDim = Math.max(w, l);
    const matchesDims = w > 0 && l > 0 && shortDim <= 150 && longDim >= 600;
    const matchesName = longDim > 0 && LINEAR_PART_NAME_RE.test(p.name || "");
    if (!matchesDims && !matchesName) return;

    linearParts.push({
      id: `lin-order-${p.id || p.baseId || idx + 1}`,
      name: p.name,
      lengthMm: longDim,
      count: Math.max(1, Number(p.count ?? p.quantity ?? 1)),
      material: p.material || p.materialId || undefined,
      notes: p.notes,
    });
  });
  return linearParts;
}

export interface NestingPanelProps {
  reviewProject?: ReviewProject;
  parts: RawPartItem[];
  orderName?: string;
  orderCode?: string;
  sourceOrderId?: string;
  availableOffcuts?: StockOffcutInput[];
  sawState?: SawOptimizerState;
  onSawStateChange?: (next: SawOptimizerState) => void;
  onNestingChange?: (result: MultiMaterialNestingResult) => void;
  onCutPart?: (part: PlacedPart) => void;
  cutPartsStatus?: Record<string, { isCut: boolean }>;
  onIssueLabel?: (targets: Array<{ partId: string; pieceIndex: number }>) => unknown | Promise<unknown>;
}

export function NestingPanel({
  reviewProject,
  parts = [],
  orderName = "پروژه صنایع چوب کاردو",
  orderCode = "",
  sourceOrderId,
  availableOffcuts: availableOffcutsProp,
  sawState: controlledSawState,
  onSawStateChange,
  onNestingChange,
  onCutPart,
  cutPartsStatus = {},
  onIssueLabel,
}: NestingPanelProps) {
  const [viewMode, setViewMode] = React.useState<OptimizerViewMode>("panel_2d");
  const [activeGroupKey, setActiveGroupKey] = React.useState<string | null>(null);
  const [warehouseOffcuts, setWarehouseOffcuts] = React.useState<StockOffcutInput[]>([]);

  const [internalSawState, setInternalSawState] = React.useState<SawOptimizerState>(()=>({...DEFAULT_SAW_STATE,kerf:reviewProject?.calibration?.kerf??DEFAULT_SAW_STATE.kerf}));
  const sawState = controlledSawState ?? internalSawState;
  const sawStateRef = React.useRef(sawState);
  sawStateRef.current = sawState;

  // بارگذاری خودکار پرتی‌های آزاد انبار در صورت عدم تزریق از والد
  React.useEffect(() => {
    if (availableOffcutsProp !== undefined) return;
    if (typeof window === "undefined") return;
    let cancelled = false;
    getOffcuts({ status: "AVAILABLE" })
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) {
          setWarehouseOffcuts(rows);
        }
      })
      .catch(() => {
        // در حالت بدون اتصال سرور یا تست آفلاین، خطای ساکت
      });
    return () => {
      cancelled = true;
    };
  }, [availableOffcutsProp]);

  const effectiveOffcuts = availableOffcutsProp ?? warehouseOffcuts;

  // وضعیت‌های برچسب ۵۰×۵۰
  const [labelModalOpen, setLabelModalOpen] = React.useState<boolean>(false);
  const [activeLabelData, setActiveLabelData] = React.useState<LabelData | null>(null);
  const [activeSheetLabels, setActiveSheetLabels] = React.useState<LabelData[]>([]);
  const [activeLabelTargets, setActiveLabelTargets] = React.useState<
    Array<{ partId: string; pieceIndex: number }>
  >([]);
  const [confirmLabelBusy, setConfirmLabelBusy] = React.useState<boolean>(false);

  // محاسبه خودکار چیدمان چندمتریاله و چندالگوریتمی
  const nestingResult: MultiMaterialNestingResult = React.useMemo(() => {
    return optimizeMultiMaterial(parts, {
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
      availableOffcuts: effectiveOffcuts,
      exclusionZones: sawState.exclusionZones,
    });
  }, [parts, sawState, effectiveOffcuts]);

  const linearInitialParts = React.useMemo(() => extractLinearPartsFromCutlist(parts), [parts]);

  const veneer = React.useMemo(
    () =>
      viewMode === "veneer_press"
        ? veneerPiecesFromCutlist(nestingResult, parts, "veneer_press")
        : null,
    [viewMode, nestingResult, parts],
  );

  const vacuum = React.useMemo(
    () => (viewMode === "vacuum_membrane" ? vacuumPiecesFromCutlist(nestingResult, parts) : null),
    [viewMode, nestingResult, parts],
  );

  React.useEffect(() => {
    onNestingChange?.(nestingResult);
  }, [nestingResult, onNestingChange]);

  const activeGroup = React.useMemo(() => {
    return (
      nestingResult.groups.find((g) => g.groupKey === activeGroupKey) ||
      nestingResult.groups[0] ||
      null
    );
  }, [nestingResult, activeGroupKey]);

  const handlePatchSawState = React.useCallback(
    (patch: Partial<SawOptimizerState>) => {
      const next: SawOptimizerState = { ...sawStateRef.current, ...patch };
      sawStateRef.current = next;
      if (controlledSawState === undefined) {
        setInternalSawState(next);
      }
      onSawStateChange?.(next);
    },
    [controlledSawState, onSawStateChange],
  );

  // کلیک روی قطعه: ثبت برش + باز شدن پیش‌نمایش لیبل ۵۰×۵۰
  const handlePartClick = async (
    part: PlacedPart,
    _sheetIdx?: number,
    _partIdx?: number,
    autoPrint = true,
  ) => {
    if (onCutPart) {
      onCutPart(part);
    }
    if (autoPrint) {
      const labelData = await generatePartLabelData({
        part,
        orderName,
        orderCode,
        workflow: part.workflow,
      });
      setActiveSheetLabels([]);
      setActiveLabelData(labelData);
      setActiveLabelTargets([
        { partId: part.baseId || part.id, pieceIndex: Number(part.pieceIndex) || 1 },
      ]);
      setLabelModalOpen(true);
    }
  };

  const handlePrintSheetLabels = async (sheet: SheetResult) => {
    if (!sheet.parts.length) return;
    const allLabels = await Promise.all(
      sheet.parts.map((part) =>
        generatePartLabelData({
          part,
          orderName,
          orderCode,
          workflow: part.workflow,
        }),
      ),
    );
    setActiveSheetLabels(allLabels);
    setActiveLabelData(allLabels[0] ?? null);
    setActiveLabelTargets(
      sheet.parts.map((part) => ({
        partId: part.baseId || part.id,
        pieceIndex: Number(part.pieceIndex) || 1,
      })),
    );
    setLabelModalOpen(true);
  };

  const handleConfirmLabels = async () => {
    if (confirmLabelBusy || activeLabelTargets.length === 0) return;
    setConfirmLabelBusy(true);
    try {
      if (onIssueLabel) {
        await onIssueLabel(activeLabelTargets);
      } else if (sourceOrderId) {
        for (const target of activeLabelTargets) {
          const requestId =
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
          await issuePartLabel(target.partId, {
            requestId,
            pieceIndex: target.pieceIndex,
          });
        }
        toast.success(`صدور ${toFa(activeLabelTargets.length)} برچسب ثبت شد.`);
      } else {
        toast.success("پیش‌نمایش برچسب تأیید شد.");
      }
    } catch (err: any) {
      toast.error(err?.message || "ثبت صدور برچسب ناموفق بود.");
      throw err;
    } finally {
      setConfirmLabelBusy(false);
    }
  };

  const handleSaveOffcut = async (offcut: { width: number; height: number; materialName?: string }) => {
    const lengthMm = Math.max(offcut.width, offcut.height);
    const widthMm = Math.min(offcut.width, offcut.height);
    const materialType = offcut.materialName || activeGroup?.materialName || "ام‌دی‌اف کارگاهی";
    try {
      const saved = await createOffcut({
        materialType,
        lengthMm,
        widthMm,
        thicknessMm: activeGroup?.sheets[0]?.parts[0]?.thickness ?? 16,
        sourceOrderId,
      });
      setWarehouseOffcuts((prev) => [saved, ...prev]);
      toast.success(`پرتی ${toFa(lengthMm)}×${toFa(widthMm)} mm با بارکد ${saved.barcode} در انبار ثبت شد.`);
    } catch (err: any) {
      toast.error(err?.message || `ثبت پرتی ${toFa(lengthMm)}×${toFa(widthMm)} mm در انبار ناموفق بود.`);
    }
  };

  return (
    <div className="space-y-5 text-foreground font-sans" dir="rtl">
      {/* انتخابگر حالت بهینه‌ساز (۲بعدی ورق | نستینگ آزاد CNC | ۱بعدی شاخه‌ای) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center p-1 rounded-2xl bg-muted border border-border/70 gap-1 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("panel_2d")}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
              viewMode === "panel_2d"
                ? "bg-background text-primary shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Layers className="size-3.5" />
            <span>برش ورق</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "veneer_press"}
            onClick={() => setViewMode("veneer_press")}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
              viewMode === "veneer_press"
                ? "bg-background text-emerald-700 dark:text-emerald-400 shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>پرس روکش</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "vacuum_membrane"}
            onClick={() => setViewMode("vacuum_membrane")}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
              viewMode === "vacuum_membrane"
                ? "bg-background text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>وکیوم ممبران</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("freeform_cnc")}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
              viewMode === "freeform_cnc"
                ? "bg-background text-purple-600 shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Shapes className="size-3.5" />
            <span>نستینگ اشکال CNC و ناحیه ممنوعه</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("linear_1d")}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
              viewMode === "linear_1d"
                ? "bg-background text-blue-600 shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Ruler className="size-3.5" />
            <span>برش خطی ۱بعدی پروفیل (1D)</span>
          </button>
        </div>
      </div>

      {veneer && <VeneerPressWorkspace {...veneer} orderName={orderName} />}
      {vacuum && <VacuumMembraneWorkspace {...vacuum} orderName={orderName} />}
      {viewMode === "freeform_cnc" && (
        <FreeformNestingWorkspace
          orderName={orderName}
          orderParts={parts}
          reviewProject={reviewProject}
          sourceOrderId={sourceOrderId}
          sheetWidthMm={sawState.sheetWidth}
          sheetHeightMm={sawState.sheetHeight}
        />
      )}
      {viewMode === "linear_1d" && (
        <LinearOptimizerWorkspace
          orderName={orderName}
          initialParts={linearInitialParts}
        />
      )}

      {viewMode === "panel_2d" && (
        <>
          {!parts || parts.length === 0 ? (
            <Card className="p-8 text-center text-muted-foreground border-dashed border-border/80">
              قطعه‌ای برای چیدمان روی ورق یافت نشد. لطفاً از گام قبل قطعات را وارد کنید یا حالت نستینگ CNC / ۱بعدی را انتخاب نمایید.
            </Card>
          ) : (
            <>
              {/* هدر آمار کلی مدیر */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-card p-4 rounded-2xl border border-border/70 shadow-xs">
                <div className="space-y-0.5">
                  <div className="text-[11px] text-muted-foreground">ورق‌های مورد نیاز:</div>
                  <div className="text-xl font-black text-primary font-mono">
                    {toFa(nestingResult.grandNewSheets)}{" "}
                    <span className="text-xs font-normal">
                      ورق نو {nestingResult.grandReusedOffcuts > 0 ? `+ ${toFa(nestingResult.grandReusedOffcuts)} پرتی` : ""}
                    </span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-muted-foreground">کل قطعات چیده‌شده:</div>
                  <div className="text-xl font-black text-emerald-500 font-mono">
                    {toFa(nestingResult.grandTotalParts)} <span className="text-xs font-normal">قطعه</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-muted-foreground">راندمان متوسط چیدمان:</div>
                  <div className="text-xl font-black text-foreground font-mono">
                    {toFa(nestingResult.overallEfficiency)}%
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-muted-foreground">پاس‌های برش اره:</div>
                  <div className="text-xl font-black text-rose-500 font-mono">
                    {toFa(nestingResult.grandTotalCuts)}{" "}
                    <span className="text-xs font-normal">({toFa(nestingResult.grandTotalCutMeters)} m)</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[11px] text-muted-foreground">سطح کل استفاده‌نشده:</div>
                  <div className="text-xl font-black text-amber-500 font-mono">
                    {toFa((nestingResult.grandTotalAreaM2 - nestingResult.grandUsedAreaM2).toFixed(2))}{" "}
                    <span className="text-xs font-normal">m²</span>
                  </div>
                </div>
              </div>

              {/* بنر بازیافت خودکار پرتی انبار */}
              {nestingResult.grandReusedOffcuts > 0 && (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs flex flex-wrap items-center justify-between gap-2 text-emerald-800 dark:text-emerald-300">
                  <div className="flex items-center gap-2 font-bold">
                    <Recycle className="size-4 shrink-0" />
                    <span>
                      ♻ {toFa(nestingResult.grandReusedOffcuts)} قطعه پرتی از انبار به مساحت{" "}
                      {toFa(nestingResult.grandReusedOffcutsAreaM2)} m² خودکار در چیدمان استفاده شد
                      {nestingResult.grandEstimatedSavedSheets > 0
                        ? ` (صرفه‌جویی حدود ${toFa(nestingResult.grandEstimatedSavedSheets)} ورق نو)`
                        : ""}
                      .
                    </span>
                  </div>
                  <Badge className="bg-emerald-600 text-white font-mono text-[10px]">
                    بازیافت فعال
                  </Badge>
                </div>
              )}

              {/* نوار ابزار کنترل اره، مقایسه سایز ورق، پرتی‌ها و خروجی DXF/PDF */}
              <SawOptimizerToolbar
                parts={parts}
                state={sawState}
                onChange={handlePatchSawState}
                nestingResult={nestingResult}
                activeSheet={activeGroup?.sheets[0] || null}
                activeMaterialName={activeGroup?.materialName}
                availableOffcutsCount={effectiveOffcuts.length}
                orderName={orderName}
                orderCode={orderCode}
              />

              {/* قطعات جا‌نشده (در صورت وجود) */}
              {activeGroup && activeGroup.unplacedParts.length > 0 && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs space-y-2 text-amber-700 dark:text-amber-400">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>
                      توجه: {toFa(activeGroup.unplacedParts.length)} قطعه روی ورق جا نگرفته و به صف برش ارسال نمی‌شود.
                    </span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] opacity-90">
                    {activeGroup.unplacedParts.map((un, idx) => (
                      <li key={idx}>
                        <strong>{un.part.name}</strong> ({un.part.width}×{un.part.height} mm): {un.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* تب‌های متریال‌های مختلف (Multi-Material Tabs) */}
              <div className="flex items-center gap-2 border-b border-border/70 pb-2 overflow-x-auto">
                <span className="text-xs font-bold text-muted-foreground shrink-0 ml-2">متریال‌ها:</span>
                {nestingResult.groups.map((group) => {
                  const isActive = group.groupKey === activeGroup?.groupKey;
                  return (
                    <button
                      key={group.groupKey}
                      type="button"
                      onClick={() => setActiveGroupKey(group.groupKey)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 flex items-center gap-2 ${
                        isActive
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "bg-muted text-muted-foreground hover:bg-muted/80"
                      }`}
                    >
                      <span>{group.materialName}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                          isActive ? "bg-black/20" : "bg-background"
                        }`}
                      >
                        {toFa(group.sheets.length)} ورق
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* ویوی ورق‌های متریال انتخاب‌شده */}
              {activeGroup && (
                <TabbedSheetsView
                  sheets={activeGroup.sheets}
                  materialName={activeGroup.materialName}
                  cutPartsStatus={cutPartsStatus}
                  onPartClick={handlePartClick}
                  onPrintSheetLabels={handlePrintSheetLabels}
                  onSaveOffcut={handleSaveOffcut}
                />
              )}
            </>
          )}
        </>
      )}

      {/* مودال پیش‌نمایش لیبل ۵۰×۵۰ */}
      <Label5x5Modal
        open={labelModalOpen}
        onClose={() => setLabelModalOpen(false)}
        labelData={activeLabelData}
        labels={activeSheetLabels}
        onConfirm={handleConfirmLabels}
        confirmBusy={confirmLabelBusy}
      />
    </div>
  );
}
