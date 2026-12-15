"use client";

import * as React from "react";
import {
  type AnyColumnSpec,
  type AssemblyChildPropertyOverrides,
  batchUpdateColumnBulkheads,
  type BulkheadPositionAnchor,
  type ChildInheritanceMode,
  type ColumnBulkheadItemSpec,
  type ColumnCapFitMode,
  type ColumnCapSpec,
  type ColumnChainSpecInput,
  type ColumnHeightMode,
  type ColumnPlatesConfig,
  type CompiledStudioRow,
  type MaterialRole,
  type PolygonColumn,
  type PolygonEdgeOverride,
  type RectFilletedSpec,
  reconcilePolygonEdgeOverrides,
  type SkinGrainDirection,
  type StudioColumnRowSpec,
} from "@warehouse-os/wood-engine";
import {
  ChevronDown,
  ChevronLeft,
  Link2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  Minus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { StudioNumberInput } from "./StudioNumberInput";
import type { StudioDisplayUnit } from "./studio-store";

export interface ColumnPlatesManagerProps {
  sp: StudioColumnRowSpec;
  colSpec: AnyColumnSpec | ColumnChainSpecInput;
  isStaveChain: boolean;
  compiledRow?: CompiledStudioRow;
  bulkheadCount: number;
  activeFaceId: string | null;
  displayUnit: StudioDisplayUnit;
  onUpdateSpec: (next: StudioColumnRowSpec) => void;
  onUpdateColSpec: (nextCol: AnyColumnSpec | ColumnChainSpecInput) => void;
  onSelectPlate: (plateId: string | null) => void;
}

const CAP_FIT_LABELS: Record<ColumnCapFitMode, string> = {
  OPEN: "باز (بدون صفحه)",
  INTERNAL_BULKHEAD: "قید داخلی انتهایی",
  INSET: "درپوش توکار",
  OVERLAY: "درپوش روکار",
};

const INHERITANCE_LABELS: Record<ChildInheritanceMode, string> = {
  INHERIT: "🔗 پیروی از بدنه",
  CUSTOM: "⚙️ تنظیم اختصاصی",
  SUBSTRUCTURE: "📦 زیرسازی مخفی (پرتی انبار)",
};

function computeSpacingForBulkheadCount(heightMm: number, targetCount: number): number {
  const targetIntervals = Math.max(1, targetCount - 1);
  if (targetIntervals === 1) return Math.round((heightMm + 1) * 100) / 100;
  const low = heightMm / targetIntervals;
  const high = heightMm / (targetIntervals - 1);
  const mid = (low + high) * 0.5;
  const candidate = Math.round(mid * 10) / 10;
  if (candidate > 0 && Math.max(1, Math.ceil(heightMm / candidate)) === targetIntervals) {
    return candidate;
  }
  return Math.round((low + (high - low) * 0.25) * 100) / 100;
}

function getColumnNomHeightMm(colSpec: AnyColumnSpec | ColumnChainSpecInput): number {
  const raw = colSpec as Record<string, unknown>;
  if (typeof raw.heightMm === "number" && raw.heightMm > 0) return raw.heightMm;
  if (Array.isArray(raw.staves) && raw.staves.length > 0) {
    const firstH = (raw.staves[0] as Record<string, unknown>)?.heightMm;
    if (typeof firstH === "number" && firstH > 0) return firstH;
  }
  if (Array.isArray(raw.strips) && raw.strips.length > 0) {
    const firstH = (raw.strips[0] as Record<string, unknown>)?.heightMm;
    if (typeof firstH === "number" && firstH > 0) return firstH;
  }
  return 2400;
}

function makeNextManualBulkheadId(existingIds: readonly string[]): string {
  const used = new Set(existingIds);
  let idx = 1;
  while (used.has(`bh-${idx}`)) idx += 1;
  return `bh-${idx}`;
}

interface PlatePropertyOverridesEditorProps {
  plateId: string;
  value: AssemblyChildPropertyOverrides;
  edgeCount: number;
  edgeLengthsMm?: number[];
  defaultInheritanceMode: ChildInheritanceMode;
  onChange: (next: AssemblyChildPropertyOverrides) => void;
  onReset: () => void;
  allowClearanceEdit?: boolean;
  displayUnit: StudioDisplayUnit;
}

function PlatePropertyOverridesEditor({
  plateId,
  value,
  edgeCount,
  edgeLengthsMm,
  defaultInheritanceMode,
  onChange,
  onReset,
  allowClearanceEdit = true,
  displayUnit,
}: PlatePropertyOverridesEditorProps) {
  const [edgesOpen, setEdgesOpen] = React.useState(false);
  const unitLabel = displayUnit === "cm" ? "cm" : "mm";

  const effectiveMode = value.inheritanceMode ?? defaultInheritanceMode;
  const reconciled = React.useMemo(
    () => reconcilePolygonEdgeOverrides(value.edgeOverrides, edgeCount, "KEEP_WITH_WARNINGS"),
    [value.edgeOverrides, edgeCount],
  );

  const patchEdge = (edgeIdx: number, patch: Partial<PolygonEdgeOverride> | null) => {
    const nextMap = { ...(value.edgeOverrides ?? {}) };
    const key = String(edgeIdx);
    if (patch === null) {
      delete nextMap[key];
    } else {
      const merged = { ...(nextMap[key] ?? {}), ...patch };
      if (merged.edgeBandMm === undefined && merged.bevelDeg === undefined && !merged.label) {
        delete nextMap[key];
      } else {
        nextMap[key] = merged;
      }
    }
    onChange({
      ...value,
      edgeOverrides: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };

  return (
    <div className="space-y-2 rounded-lg border border-[var(--separator)] bg-background/50 p-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-semibold text-[#7dd3fc]">تنظیمات تک‌ویژگی ({plateId})</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReset}
          className="h-6 gap-1 px-1.5 text-[10px]"
        >
          <RotateCcw className="size-3" />
          <span>بازنشانی ارث‌بری</span>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">حالت ارث‌بری</label>
          <select
            aria-label={`ارث‌بری ${plateId}`}
            value={value.inheritanceMode ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                inheritanceMode: (e.target.value || undefined) as ChildInheritanceMode | undefined,
              })
            }
            className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10.5px]"
          >
            <option value="">پیش‌فرض گروه ({INHERITANCE_LABELS[defaultInheritanceMode]})</option>
            <option value="INHERIT">{INHERITANCE_LABELS.INHERIT}</option>
            <option value="CUSTOM">{INHERITANCE_LABELS.CUSTOM}</option>
            <option value="SUBSTRUCTURE">{INHERITANCE_LABELS.SUBSTRUCTURE}</option>
          </select>
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">نقش قطعه در مونتاژ</label>
          <select
            aria-label={`نقش ${plateId}`}
            value={value.materialRole ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                materialRole: (e.target.value || undefined) as MaterialRole | undefined,
              })
            }
            className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10.5px]"
          >
            <option value="">
              ارث‌بری ({effectiveMode === "SUBSTRUCTURE" ? "زیرسازی مخفی" : "نمای قابل‌رؤیت"})
            </option>
            <option value="VISIBLE_FACADE">نمای قابل‌رؤیت (VISIBLE_FACADE)</option>
            <option value="HIDDEN_SUBSTRUCTURE">زیرسازی مخفی (HIDDEN_SUBSTRUCTURE)</option>
          </select>
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">ضخامت مستقل ({unitLabel})</label>
          <StudioNumberInput
            aria-label={`ضخامت ${plateId}`}
            data-testid={`plate-thickness-${plateId}`}
            displayUnit={displayUnit}
            minExclusive={0}
            value={value.thicknessMm}
            placeholder="ارث‌بری"
            onCommit={(n) => onChange({ ...value, thicknessMm: n })}
            onClear={() => onChange({ ...value, thicknessMm: undefined })}
            className="h-7 font-mono text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">رنگ / پوشش (Finish / RAL)</label>
          <Input
            aria-label={`پوشش ${plateId}`}
            data-testid={`plate-finish-${plateId}`}
            value={value.finish ?? ""}
            placeholder="ارث‌بری از بدنه"
            onChange={(e) =>
              onChange({ ...value, finish: e.target.value.trim() || undefined })
            }
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">کد متریال (Material ID)</label>
          <Input
            aria-label={`کد متریال ${plateId}`}
            dir="ltr"
            value={value.materialId ?? ""}
            placeholder="ارث‌بری"
            onChange={(e) =>
              onChange({ ...value, materialId: e.target.value.trim() || undefined })
            }
            className="h-7 font-mono text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">عنوان متریال</label>
          <Input
            aria-label={`متریال ${plateId}`}
            value={value.materialType ?? ""}
            placeholder="ارث‌بری"
            onChange={(e) =>
              onChange({ ...value, materialType: e.target.value.trim() || undefined })
            }
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">جهت رگه چوب</label>
          <select
            aria-label={`جهت رگه ${plateId}`}
            value={value.grainDirection ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                grainDirection: (e.target.value || undefined) as SkinGrainDirection | undefined,
              })
            }
            className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10.5px]"
          >
            <option value="">ارث‌بری از بدنه</option>
            <option value="NONE">آزاد (NONE)</option>
            <option value="LENGTHWISE">طولی (LENGTHWISE)</option>
            <option value="WIDTHWISE">عرضی (WIDTHWISE)</option>
          </select>
        </div>

        {allowClearanceEdit && (
          <div className="space-y-0.5">
            <label className="text-[10px] text-muted-foreground">لقی پیرامون (mm)</label>
            <StudioNumberInput
              aria-label={`لقی ${plateId}`}
              min={0}
              max={15}
              value={value.clearanceMm}
              placeholder="ارث‌بری"
              onCommit={(n) => onChange({ ...value, clearanceMm: n })}
              onClear={() => onChange({ ...value, clearanceMm: undefined })}
              className="h-7 font-mono text-xs"
            />
          </div>
        )}

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">نوار لبه پیش‌فرض (mm)</label>
          <StudioNumberInput
            aria-label={`نوار لبه ${plateId}`}
            min={0}
            max={5}
            value={value.defaultEdgeBandMm}
            placeholder="0"
            onCommit={(n) => onChange({ ...value, defaultEdgeBandMm: n })}
            onClear={() => onChange({ ...value, defaultEdgeBandMm: undefined })}
            className="h-7 font-mono text-xs"
          />
        </div>

        <div className="space-y-0.5">
          <label className="text-[10px] text-muted-foreground">فارسی‌بر لبه پیش‌فرض (°)</label>
          <StudioNumberInput
            aria-label={`فارسی‌بر ${plateId}`}
            min={0}
            max={60}
            value={value.defaultBevelDeg}
            placeholder="0"
            onCommit={(n) => onChange({ ...value, defaultBevelDeg: n })}
            onClear={() => onChange({ ...value, defaultBevelDeg: undefined })}
            className="h-7 font-mono text-xs"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 pt-0.5 text-[10.5px]">
        <input
          type="checkbox"
          checked={value.allowOffcut ?? effectiveMode === "SUBSTRUCTURE"}
          onChange={(e) => onChange({ ...value, allowOffcut: e.target.checked })}
        />
        <span>اولویت استفاده از پرتی انبار کارگاه (allowOffcut)</span>
      </label>

      {/* N-polygon Per-Edge Manager */}
      <div className="rounded border border-[var(--separator)] bg-card/40">
        <button
          type="button"
          data-testid={`plate-edges-toggle-${plateId}`}
          onClick={() => setEdgesOpen((o) => !o)}
          className="flex w-full items-center justify-between px-2 py-1 text-[10.5px] font-medium hover:bg-muted/40"
        >
          <span>مدیریت مستقل لبه‌های چندضلعی ({edgeCount} لبه)</span>
          <span className="flex items-center gap-1">
            {reconciled.staleKeys.length > 0 && (
              <Badge variant="destructive" className="px-1 py-0 text-[9px]">
                {reconciled.staleKeys.length} اضافه
              </Badge>
            )}
            {edgesOpen ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
          </span>
        </button>

        {edgesOpen && (
          <div className="space-y-1.5 border-t border-[var(--separator)] p-2">
            {reconciled.staleKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">
                <span>
                  تنظیمات لبه‌های [{reconciled.staleKeys.join(", ")}] مربوط به تعداد وجوه بیشتر قبلی است.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = reconcilePolygonEdgeOverrides(
                      value.edgeOverrides,
                      edgeCount,
                      "PRUNE_OUT_OF_RANGE",
                    );
                    onChange({
                      ...value,
                      edgeOverrides:
                        Object.keys(cleaned.nextEdgeOverrides).length > 0
                          ? cleaned.nextEdgeOverrides
                          : undefined,
                    });
                  }}
                  className="rounded border border-amber-400/50 px-1.5 py-0.5 text-[9.5px] hover:bg-amber-500/20"
                >
                  پاک‌سازی لبه‌های اضافه
                </button>
              </div>
            )}

            <div className="max-h-44 space-y-1 overflow-y-auto">
              {Array.from({ length: Math.max(0, edgeCount) }, (_, idx) => {
                const ov = value.edgeOverrides?.[String(idx)];
                const lenMm = edgeLengthsMm?.[idx];
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-[44px_minmax(52px,1fr)_minmax(52px,1fr)_minmax(52px,1fr)] items-center gap-1 text-[10px]"
                  >
                    <span className="font-mono font-semibold text-[#7dd3fc]">لبه {idx + 1}</span>
                    <span className="font-mono text-muted-foreground" dir="ltr">
                      {lenMm !== undefined ? `${lenMm}mm` : "—"}
                    </span>
                    <StudioNumberInput
                      aria-label={`نوار لبه ${idx + 1} ${plateId}`}
                      min={0}
                      max={5}
                      value={ov?.edgeBandMm}
                      placeholder="پیش‌فرض"
                      onCommit={(n) => patchEdge(idx, { edgeBandMm: n })}
                      onClear={() => patchEdge(idx, { edgeBandMm: undefined })}
                      className="h-6 font-mono text-[10px]"
                    />
                    <StudioNumberInput
                      aria-label={`زاویه برش ${idx + 1} ${plateId}`}
                      min={0}
                      max={60}
                      value={ov?.bevelDeg}
                      placeholder="°"
                      onCommit={(n) => patchEdge(idx, { bevelDeg: n })}
                      onClear={() => patchEdge(idx, { bevelDeg: undefined })}
                      className="h-6 font-mono text-[10px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface CapEditorCardProps {
  kind: "TOP_CAP" | "BOTTOM_CAP";
  titleFa: string;
  cap?: ColumnCapSpec;
  edgeCount: number;
  edgeLengthsMm?: number[];
  defaultInheritanceMode: ChildInheritanceMode;
  isActiveFromScene: boolean;
  displayUnit: StudioDisplayUnit;
  onChange: (next: ColumnCapSpec | undefined) => void;
  onSelectCap: () => void;
}

function CapEditorCard({
  kind,
  titleFa,
  cap,
  edgeCount,
  edgeLengthsMm,
  defaultInheritanceMode,
  isActiveFromScene,
  displayUnit,
  onChange,
  onSelectCap,
}: CapEditorCardProps) {
  const [expanded, setExpanded] = React.useState(false);
  const [advancedOpen, setAdvancedOpen] = React.useState(false);

  React.useEffect(() => {
    if (isActiveFromScene) {
      setExpanded(true);
      setAdvancedOpen(true);
    }
  }, [isActiveFromScene]);

  const prefix = kind === "TOP_CAP" ? "top-cap" : "bottom-cap";
  const fitMode: ColumnCapFitMode = cap?.fitMode ?? "OPEN";
  const isEnabled = fitMode !== "OPEN" && cap?.enabled !== false;
  const unitLabel = displayUnit === "cm" ? "cm" : "mm";

  const patchCap = (patch: Partial<ColumnCapSpec>) => {
    onChange({
      ...(cap ?? {}),
      ...patch,
    });
  };

  return (
    <div
      data-testid={`column-${prefix}-section`}
      className={cn(
        "rounded-xl border bg-card/70",
        isActiveFromScene ? "border-[#38bdf8]" : "border-[var(--separator)]",
      )}
    >
      <button
        type="button"
        onClick={() => {
          setExpanded((v) => !v);
          onSelectCap();
        }}
        className="flex w-full items-center justify-between px-3 py-2 text-right"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">{titleFa}</span>
          <Badge
            variant={isEnabled ? "default" : "secondary"}
            className="px-1.5 py-0 text-[9.5px]"
          >
            {CAP_FIT_LABELS[fitMode]}
          </Badge>
        </div>
        {expanded ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-[var(--separator)] p-2.5 text-[11px]">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <label className="text-[10px] text-muted-foreground">نوع نصب درپوش</label>
              <select
                aria-label={`نوع نصب ${titleFa}`}
                data-testid={`${prefix}-fit-mode`}
                value={fitMode}
                onChange={(e) => {
                  const nextFit = e.target.value as ColumnCapFitMode;
                  patchCap({
                    fitMode: nextFit,
                    enabled: nextFit !== "OPEN",
                  });
                }}
                className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
              >
                <option value="OPEN">{CAP_FIT_LABELS.OPEN}</option>
                <option value="INTERNAL_BULKHEAD">{CAP_FIT_LABELS.INTERNAL_BULKHEAD}</option>
                <option value="INSET">{CAP_FIT_LABELS.INSET}</option>
                <option value="OVERLAY">{CAP_FIT_LABELS.OVERLAY}</option>
              </select>
            </div>

            {isEnabled && (
              <div className="space-y-0.5">
                <label className="text-[10px] text-muted-foreground">ضخامت ({unitLabel})</label>
                <StudioNumberInput
                  aria-label={`ضخامت ${titleFa}`}
                  data-testid={`${prefix}-thickness`}
                  displayUnit={displayUnit}
                  minExclusive={0}
                  value={cap?.thicknessMm}
                  placeholder="ارث‌بری"
                  onCommit={(n) => patchCap({ thicknessMm: n })}
                  onClear={() => patchCap({ thicknessMm: undefined })}
                  className="h-7 font-mono text-xs"
                />
              </div>
            )}
          </div>

          {isEnabled && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {fitMode === "OVERLAY" ? (
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-muted-foreground">
                      بیرون‌زدگی / لبه‌تاج ({unitLabel})
                    </label>
                    <StudioNumberInput
                      aria-label={`بیرون‌زدگی ${titleFa}`}
                      data-testid={`${prefix}-overhang`}
                      displayUnit={displayUnit}
                      min={0}
                      value={cap?.overhangMm ?? 0}
                      onCommit={(n) => patchCap({ overhangMm: n })}
                      onClear={() => patchCap({ overhangMm: 0 })}
                      className="h-7 font-mono text-xs"
                    />
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-muted-foreground">
                      فرورفتگی از لبه ({unitLabel})
                    </label>
                    <StudioNumberInput
                      aria-label={`فرورفتگی ${titleFa}`}
                      data-testid={`${prefix}-zoffset`}
                      displayUnit={displayUnit}
                      min={0}
                      value={cap?.zOffsetMm ?? 0}
                      onCommit={(n) => patchCap({ zOffsetMm: n })}
                      onClear={() => patchCap({ zOffsetMm: 0 })}
                      className="h-7 font-mono text-xs"
                    />
                  </div>
                )}

                <div className="space-y-0.5">
                  <label className="text-[10px] text-muted-foreground">پیروی از بدنه</label>
                  <select
                    aria-label={`پیروی ${titleFa}`}
                    value={cap?.inheritanceMode ?? "INHERIT"}
                    onChange={(e) =>
                      patchCap({ inheritanceMode: e.target.value as ChildInheritanceMode })
                    }
                    className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10.5px]"
                  >
                    <option value="INHERIT">{INHERITANCE_LABELS.INHERIT}</option>
                    <option value="CUSTOM">{INHERITANCE_LABELS.CUSTOM}</option>
                    <option value="SUBSTRUCTURE">{INHERITANCE_LABELS.SUBSTRUCTURE}</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded border border-[var(--separator)] bg-background/40 px-2 py-1 text-[10.5px] text-muted-foreground hover:text-foreground"
              >
                <span>تنظیمات اختصاصی (جنس، رنگ، نقش، لبه‌ها)</span>
                {advancedOpen ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronLeft className="size-3.5" />
                )}
              </button>

              {advancedOpen && (
                <PlatePropertyOverridesEditor
                  plateId={prefix}
                  value={cap ?? {}}
                  edgeCount={edgeCount}
                  edgeLengthsMm={edgeLengthsMm}
                  defaultInheritanceMode={defaultInheritanceMode}
                  allowClearanceEdit={fitMode !== "OVERLAY"}
                  displayUnit={displayUnit}
                  onChange={(nextProps) =>
                    onChange({
                      ...nextProps,
                      fitMode,
                      enabled: cap?.enabled ?? true,
                      ...(cap?.overhangMm !== undefined ? { overhangMm: cap.overhangMm } : {}),
                      ...(cap?.zOffsetMm !== undefined ? { zOffsetMm: cap.zOffsetMm } : {}),
                    })
                  }
                  onReset={() =>
                    onChange({
                      fitMode,
                      enabled: true,
                    })
                  }
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ColumnPlatesManager({
  sp,
  colSpec,
  isStaveChain,
  compiledRow,
  bulkheadCount,
  activeFaceId,
  displayUnit,
  onUpdateSpec,
  onUpdateColSpec,
  onSelectPlate,
}: ColumnPlatesManagerProps) {
  const platesConfig: ColumnPlatesConfig = sp.platesConfig ?? {};
  const layoutMode = platesConfig.bulkheadLayoutMode ?? "AUTO";
  const heightMode: ColumnHeightMode = platesConfig.heightMode ?? "FIXED_TOTAL_HEIGHT";
  const defaultInheritance: ChildInheritanceMode =
    platesConfig.bulkheadDefaults?.inheritanceMode ??
    (sp.platesConfig ? "INHERIT" : "SUBSTRUCTURE");

  const snapCols = compiledRow?.columnGeometries[0];
  const snapPlates = snapCols?.bulkheads ?? [];
  const internalSnapPlates = snapPlates.filter(
    (b) => b.plateKind !== "TOP_CAP" && b.plateKind !== "BOTTOM_CAP",
  );
  const topCapSnap = snapPlates.find((b) => b.plateKind === "TOP_CAP");
  const bottomCapSnap = snapPlates.find((b) => b.plateKind === "BOTTOM_CAP");

  const edgeCount =
    internalSnapPlates[0]?.vertices?.length ??
    snapCols?.outerVertices?.length ??
    4;

  const nominalHeightMm = getColumnNomHeightMm(colSpec);
  const rawCol = colSpec as Record<string, unknown>;
  const bulkheadsOn = rawCol.generateBulkheads !== false || layoutMode === "MANUAL";
  const spacingMm =
    typeof rawCol.bulkheadSpacingMm === "number" ? rawCol.bulkheadSpacingMm : 500;
  const clearanceMm =
    typeof rawCol.bulkheadClearanceMm === "number" ? rawCol.bulkheadClearanceMm : 0.5;

  const [selectedBulkheadId, setSelectedBulkheadId] = React.useState<string | null>(null);
  const [checkedIds, setCheckedIds] = React.useState<string[]>([]);
  const [batchThickness, setBatchThickness] = React.useState<number | undefined>(undefined);

  React.useEffect(() => {
    if (
      activeFaceId &&
      (activeFaceId.startsWith("bulkhead-") || activeFaceId.startsWith("bh-"))
    ) {
      setSelectedBulkheadId(activeFaceId);
    }
  }, [activeFaceId]);

  const updatePlatesConfig = (patch: Partial<ColumnPlatesConfig>) => {
    onUpdateSpec({
      ...sp,
      platesConfig: {
        ...platesConfig,
        ...patch,
      },
    });
  };

  // Build normalized item rows representing each individual internal bulkhead
  const displayedBulkheads = React.useMemo(() => {
    if (layoutMode === "MANUAL" && Array.isArray(platesConfig.bulkheadItems)) {
      return platesConfig.bulkheadItems.map((it, idx) => {
        const snap = internalSnapPlates.find((s) => s.bulkheadId === it.id);
        const bom = compiledRow?.bomItems.find((b) => b.partKey === it.id);
        const effMode: ChildInheritanceMode =
          it.inheritanceMode ?? platesConfig.bulkheadDefaults?.inheritanceMode ?? defaultInheritance;
        return {
          id: it.id,
          index: idx,
          enabled: it.enabled !== false,
          zMm: snap?.zMm ?? it.zMm ?? 0,
          thicknessMm: bom?.thicknessMm ?? it.thicknessMm,
          finish: bom?.finish ?? it.finish,
          role: bom?.materialRole ?? it.materialRole,
          effMode,
          hasOverride: Boolean(
            it.thicknessMm !== undefined ||
              it.finish !== undefined ||
              it.materialId !== undefined ||
              it.materialRole !== undefined ||
              it.grainDirection !== undefined ||
              it.defaultEdgeBandMm !== undefined ||
              (it.edgeOverrides && Object.keys(it.edgeOverrides).length > 0),
          ),
          rawItem: it,
          snap,
        };
      });
    }

    return internalSnapPlates.map((snap, idx) => {
      const ov = platesConfig.bulkheadOverrides?.[snap.bulkheadId];
      const bom = compiledRow?.bomItems.find((b) => b.partKey === snap.bulkheadId);
      const effMode: ChildInheritanceMode =
        ov?.inheritanceMode ?? platesConfig.bulkheadDefaults?.inheritanceMode ?? defaultInheritance;
      return {
        id: snap.bulkheadId,
        index: idx,
        enabled: ov?.enabled !== false,
        zMm: snap.zMm,
        thicknessMm: bom?.thicknessMm ?? snap.thicknessMm,
        finish: bom?.finish ?? snap.finish,
        role: bom?.materialRole ?? snap.role,
        effMode,
        hasOverride: Boolean(
          ov &&
            (ov.thicknessMm !== undefined ||
              ov.finish !== undefined ||
              ov.materialId !== undefined ||
              ov.materialRole !== undefined ||
              ov.grainDirection !== undefined ||
              ov.defaultEdgeBandMm !== undefined ||
              (ov.edgeOverrides && Object.keys(ov.edgeOverrides).length > 0)),
        ),
        rawItem: undefined as ColumnBulkheadItemSpec | undefined,
        snap,
      };
    });
  }, [
    layoutMode,
    platesConfig.bulkheadItems,
    platesConfig.bulkheadOverrides,
    platesConfig.bulkheadDefaults,
    internalSnapPlates,
    compiledRow?.bomItems,
    defaultInheritance,
  ]);

  const effectiveBulkheadCount =
    displayedBulkheads.filter((b) => b.enabled).length || bulkheadCount;

  const ensureManualItems = (): ColumnBulkheadItemSpec[] => {
    if (layoutMode === "MANUAL" && Array.isArray(platesConfig.bulkheadItems)) {
      return platesConfig.bulkheadItems;
    }
    return internalSnapPlates.map((snap) => ({
      id: snap.bulkheadId,
      enabled: platesConfig.bulkheadOverrides?.[snap.bulkheadId]?.enabled !== false,
      anchor: "FROM_BOTTOM" as const,
      zMm: snap.zMm,
      ...(platesConfig.bulkheadOverrides?.[snap.bulkheadId] ?? {}),
    }));
  };

  const handleAddManualBulkhead = () => {
    const baseItems = ensureManualItems();
    const newId = makeNextManualBulkheadId(baseItems.map((i) => i.id));
    const defaultZ = Math.round(nominalHeightMm / 2);
    const nextItems: ColumnBulkheadItemSpec[] = [
      ...baseItems,
      {
        id: newId,
        enabled: true,
        anchor: "FROM_BOTTOM",
        zMm: defaultZ,
      },
    ];
    updatePlatesConfig({
      bulkheadLayoutMode: "MANUAL",
      bulkheadItems: nextItems,
    });
    setSelectedBulkheadId(newId);
    onSelectPlate(newId);
  };

  const handlePatchSingleBulkhead = (
    id: string,
    patch: Partial<ColumnBulkheadItemSpec> | null,
  ) => {
    if (layoutMode === "MANUAL" && Array.isArray(platesConfig.bulkheadItems)) {
      const nextItems = platesConfig.bulkheadItems.map((it) => {
        if (it.id !== id) return it;
        if (patch === null) {
          return {
            id: it.id,
            enabled: it.enabled,
            anchor: it.anchor,
            zMm: it.zMm,
            ratio: it.ratio,
          };
        }
        return { ...it, ...patch };
      });
      updatePlatesConfig({ bulkheadItems: nextItems });
      return;
    }

    const nextOv = { ...(platesConfig.bulkheadOverrides ?? {}) };
    if (patch === null) {
      delete nextOv[id];
    } else {
      nextOv[id] = { ...(nextOv[id] ?? {}), ...patch };
    }
    updatePlatesConfig({
      bulkheadOverrides: Object.keys(nextOv).length > 0 ? nextOv : undefined,
    });
  };

  const selectedEntry = displayedBulkheads.find((b) => b.id === selectedBulkheadId) ?? null;

  const canAdjustAutoCount = !isStaveChain && colSpec.kind !== "COMPOSITE_STRIPS";

  return (
    <div className="space-y-2.5">
      {/* Height Calculation Mode */}
      <div className="space-y-1 rounded-xl border border-[var(--separator)] bg-card/70 p-2.5">
        <label className="block text-[10.5px] font-semibold">حالت محاسبه ارتفاع ستون</label>
        <select
          aria-label="حالت محاسبه ارتفاع ستون"
          data-testid="column-height-mode-select"
          value={heightMode}
          onChange={(e) =>
            updatePlatesConfig({ heightMode: e.target.value as ColumnHeightMode })
          }
          className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-[11px]"
        >
          <option value="FIXED_TOTAL_HEIGHT">
            ارتفاع نهایی ثابت (کسر درپوش روکار از بدنه)
          </option>
          <option value="FIXED_BODY_HEIGHT">
            ارتفاع بدنه ثابت (افزودن ضخامت درپوش روکار)
          </option>
        </select>
      </div>

      {/* Top Cap Manager */}
      <CapEditorCard
        kind="TOP_CAP"
        titleFa="بالای ستون (سقف / درپوش بالا)"
        cap={platesConfig.topCap}
        edgeCount={topCapSnap?.vertices?.length ?? edgeCount}
        edgeLengthsMm={topCapSnap?.polygonEdgeSpecs?.map((e) => e.lengthMm)}
        defaultInheritanceMode={defaultInheritance}
        isActiveFromScene={activeFaceId === "top-cap"}
        displayUnit={displayUnit}
        onChange={(nextCap) => updatePlatesConfig({ topCap: nextCap })}
        onSelectCap={() => onSelectPlate("top-cap")}
      />

      {/* Internal Bulkheads Manager */}
      <div
        data-testid="column-bulkheads-control"
        className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold">قیدهای استحکام داخلی (Bulkhead)</span>
          <button
            type="button"
            data-testid="col-toggle-bulkheads"
            onClick={() => {
              if (layoutMode === "MANUAL") {
                updatePlatesConfig({ bulkheadLayoutMode: "AUTO" });
              }
              onUpdateColSpec({
                ...colSpec,
                generateBulkheads: !bulkheadsOn,
              } as AnyColumnSpec);
            }}
            className={cn(
              "rounded border px-2 py-0.5 text-[10.5px] font-medium transition",
              bulkheadsOn
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-[#454a54] bg-[#2a2d34] text-[#9ca3af]",
            )}
          >
            {bulkheadsOn ? "فعال" : "حذف‌شده (خالی)"}
          </button>
        </div>

        {/* One-Click Inheritance & Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="col-bulkheads-inherit-body"
              onClick={() =>
                updatePlatesConfig({
                  bulkheadDefaults: {
                    ...(platesConfig.bulkheadDefaults ?? {}),
                    inheritanceMode: "INHERIT",
                    materialRole: "VISIBLE_FACADE",
                    allowOffcut: false,
                  },
                })
              }
              className={cn(
                "rounded border px-2 py-0.5 transition",
                defaultInheritance === "INHERIT"
                  ? "border-[#38bdf8] bg-[#0284c7]/20 text-[#7dd3fc]"
                  : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
              )}
            >
              🔗 هم‌خصایص با بدنه
            </button>
            <button
              type="button"
              data-testid="col-bulkheads-substructure"
              onClick={() =>
                updatePlatesConfig({
                  bulkheadDefaults: {
                    ...(platesConfig.bulkheadDefaults ?? {}),
                    inheritanceMode: "SUBSTRUCTURE",
                    materialRole: "HIDDEN_SUBSTRUCTURE",
                    allowOffcut: true,
                  },
                })
              }
              className={cn(
                "rounded border px-2 py-0.5 transition",
                defaultInheritance === "SUBSTRUCTURE"
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                  : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
              )}
            >
              📦 زیرسازی مخفی
            </button>
          </div>

          <select
            aria-label="حالت چیدمان قیدها"
            data-testid="col-bulkheads-layout-mode"
            value={layoutMode}
            onChange={(e) => {
              const nextMode = e.target.value as "AUTO" | "MANUAL";
              if (nextMode === "MANUAL") {
                updatePlatesConfig({
                  bulkheadLayoutMode: "MANUAL",
                  bulkheadItems: ensureManualItems(),
                });
              } else {
                updatePlatesConfig({ bulkheadLayoutMode: "AUTO" });
              }
            }}
            className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10px]"
          >
            <option value="AUTO">چیدمان خودکار</option>
            <option value="MANUAL">چیدمان دستی و جزءبه‌جزء</option>
          </select>
        </div>

        {/* Preserved Auto Count +/- & Spacing/Clearance Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--separator)] bg-background/50 px-2.5 py-1.5 text-[11px]">
          <span className="text-muted-foreground">تعداد قید داخل ستون:</span>
          <div className="flex items-center gap-1.5">
            {canAdjustAutoCount && (
              <button
                type="button"
                data-testid="col-dec-bulkheads"
                aria-label="کاهش قید داخلی"
                disabled={!bulkheadsOn || bulkheadCount <= 0}
                onClick={() => {
                  if (bulkheadCount <= 2) {
                    onUpdateColSpec({
                      ...colSpec,
                      generateBulkheads: false,
                    } as PolygonColumn | RectFilletedSpec);
                  } else {
                    onUpdateColSpec({
                      ...colSpec,
                      generateBulkheads: true,
                      bulkheadSpacingMm: computeSpacingForBulkheadCount(
                        nominalHeightMm,
                        bulkheadCount - 1,
                      ),
                    } as PolygonColumn | RectFilletedSpec);
                  }
                }}
                className="inline-flex size-6 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#f3f4f6] hover:bg-[#383c45] disabled:opacity-35"
              >
                <Minus className="size-3" />
              </button>
            )}
            <span
              data-testid="col-bulkhead-count"
              className="min-w-[44px] text-center font-mono text-xs font-semibold text-[#7dd3fc]"
            >
              {effectiveBulkheadCount} عدد
            </span>
            {canAdjustAutoCount && (
              <button
                type="button"
                data-testid="col-inc-bulkheads"
                aria-label="افزایش قید داخلی"
                onClick={() => {
                  const target = !bulkheadsOn || bulkheadCount === 0 ? 2 : bulkheadCount + 1;
                  onUpdateColSpec({
                    ...colSpec,
                    generateBulkheads: true,
                    bulkheadSpacingMm: computeSpacingForBulkheadCount(nominalHeightMm, target),
                  } as PolygonColumn | RectFilletedSpec);
                }}
                className="inline-flex size-6 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#f3f4f6] hover:bg-[#383c45]"
              >
                <Plus className="size-3" />
              </button>
            )}
          </div>
        </div>

        {bulkheadsOn && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">فاصله قیدها (mm)</label>
              <StudioNumberInput
                aria-label="فاصله قید داخلی"
                min={50}
                clampOnBlur
                formatValue={(v) => String(Math.round(v * 10) / 10)}
                value={spacingMm}
                onCommit={(n) =>
                  onUpdateColSpec({
                    ...colSpec,
                    bulkheadSpacingMm: n,
                  } as PolygonColumn | RectFilletedSpec)
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">لقی اطراف قید (mm)</label>
              <StudioNumberInput
                aria-label="لقی قید داخلی"
                min={0}
                max={10}
                clampOnBlur
                value={clearanceMm}
                onCommit={(n) =>
                  onUpdateColSpec({
                    ...colSpec,
                    bulkheadClearanceMm: n,
                  } as PolygonColumn | RectFilletedSpec)
                }
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {/* Per-Bulkhead List + Multi-Select Batch Tools */}
        {displayedBulkheads.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--separator)] pt-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
              <label className="flex items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={
                    displayedBulkheads.length > 0 &&
                    checkedIds.length === displayedBulkheads.length
                  }
                  onChange={(e) =>
                    setCheckedIds(
                      e.target.checked ? displayedBulkheads.map((b) => b.id) : [],
                    )
                  }
                />
                <span>مدیریت جزءبه‌جزء قیدها ({displayedBulkheads.length})</span>
              </label>

              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="col-add-manual-bulkhead"
                onClick={handleAddManualBulkhead}
                className="h-6 gap-1 px-2 text-[10px]"
              >
                <Plus className="size-3" />
                <span>افزودن قید</span>
              </Button>
            </div>

            {checkedIds.length > 0 && (
              <div
                data-testid="bulkhead-batch-bar"
                className="space-y-1.5 rounded-lg border border-[#38bdf8]/40 bg-[#0284c7]/10 p-2 text-[10.5px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#7dd3fc]">
                    ویرایش گروهی ({checkedIds.length} قید انتخاب‌شده)
                  </span>
                  <button
                    type="button"
                    onClick={() => setCheckedIds([])}
                    className="text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    لغو انتخاب
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StudioNumberInput
                    aria-label="ضخامت گروهی قیدها"
                    data-testid="bulkhead-batch-thickness"
                    minExclusive={0}
                    value={batchThickness}
                    placeholder="ضخامت (mm)"
                    onCommit={(n) => setBatchThickness(n)}
                    onClear={() => setBatchThickness(undefined)}
                    className="h-6 w-24 font-mono text-[10.5px]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    data-testid="bulkhead-batch-apply-thickness"
                    disabled={batchThickness === undefined}
                    onClick={() => {
                      if (batchThickness === undefined) return;
                      onUpdateSpec({
                        ...sp,
                        platesConfig: batchUpdateColumnBulkheads(platesConfig, checkedIds, {
                          thicknessMm: batchThickness,
                        }),
                      });
                    }}
                    className="h-6 px-2 text-[10px]"
                  >
                    اعمال ضخامت
                  </Button>
                  <button
                    type="button"
                    data-testid="bulkhead-batch-inherit"
                    onClick={() =>
                      onUpdateSpec({
                        ...sp,
                        platesConfig: batchUpdateColumnBulkheads(platesConfig, checkedIds, {
                          inheritanceMode: "INHERIT",
                          materialRole: "VISIBLE_FACADE",
                          allowOffcut: false,
                        }),
                      })
                    }
                    className="rounded border border-[#38bdf8]/50 bg-[#0284c7]/20 px-1.5 py-0.5 text-[10px] text-[#7dd3fc]"
                  >
                    هم‌خصایص بدنه
                  </button>
                  <button
                    type="button"
                    data-testid="bulkhead-batch-reset"
                    onClick={() =>
                      onUpdateSpec({
                        ...sp,
                        platesConfig: batchUpdateColumnBulkheads(platesConfig, checkedIds, null),
                      })
                    }
                    className="rounded border border-[var(--separator-strong)] px-1.5 py-0.5 text-[10px]"
                  >
                    بازنشانی
                  </button>
                  <button
                    type="button"
                    data-testid="bulkhead-batch-disable"
                    onClick={() =>
                      onUpdateSpec({
                        ...sp,
                        platesConfig: batchUpdateColumnBulkheads(platesConfig, checkedIds, {
                          enabled: false,
                        }),
                      })
                    }
                    className="rounded border border-rose-500/40 px-1.5 py-0.5 text-[10px] text-rose-300"
                  >
                    غیرفعال
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
              {displayedBulkheads.map((bh) => {
                const isSelected = selectedBulkheadId === bh.id;
                const isChecked = checkedIds.includes(bh.id);
                return (
                  <div
                    key={bh.id}
                    data-testid={`bulkhead-item-${bh.id}`}
                    className={cn(
                      "flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px]",
                      isSelected
                        ? "border-[#38bdf8] bg-[#0284c7]/15"
                        : "border-[var(--separator)] bg-background/40",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <input
                        type="checkbox"
                        aria-label={`انتخاب ${bh.id}`}
                        data-testid={`bulkhead-select-${bh.id}`}
                        checked={isChecked}
                        onChange={(e) =>
                          setCheckedIds((prev) =>
                            e.target.checked
                              ? [...prev, bh.id]
                              : prev.filter((x) => x !== bh.id),
                          )
                        }
                      />
                      <input
                        type="checkbox"
                        aria-label={`فعال بودن ${bh.id}`}
                        checked={bh.enabled}
                        onChange={(e) =>
                          handlePatchSingleBulkhead(bh.id, { enabled: e.target.checked })
                        }
                        title="فعال/غیرفعال در لیست برش و تولید"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBulkheadId(bh.id);
                          onSelectPlate(bh.id);
                        }}
                        className="flex items-center gap-1 truncate text-right font-medium"
                      >
                        <span className="font-mono text-[#7dd3fc]">{bh.id}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {Math.round(bh.zMm)}mm
                        </span>
                        {bh.thicknessMm !== undefined && (
                          <span className="font-mono text-[10px] text-amber-300">
                            · {bh.thicknessMm}mm
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        title={
                          bh.hasOverride
                            ? "دارای تنظیم اختصاصی"
                            : INHERITANCE_LABELS[bh.effMode]
                        }
                      >
                        {bh.hasOverride ? (
                          <Pencil className="size-3 text-amber-300" />
                        ) : bh.effMode === "SUBSTRUCTURE" ? (
                          <Package className="size-3 text-slate-400" />
                        ) : (
                          <Link2 className="size-3 text-[#7dd3fc]" />
                        )}
                      </span>
                      <button
                        type="button"
                        data-testid={`bulkhead-config-${bh.id}`}
                        aria-label={`تنظیمات ${bh.id}`}
                        onClick={() => {
                          setSelectedBulkheadId(isSelected ? null : bh.id);
                          onSelectPlate(bh.id);
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Settings2 className="size-3.5" />
                      </button>
                      {layoutMode === "MANUAL" && (
                        <button
                          type="button"
                          data-testid={`bulkhead-delete-${bh.id}`}
                          aria-label={`حذف ${bh.id}`}
                          onClick={() => {
                            const nextItems = (platesConfig.bulkheadItems ?? []).filter(
                              (it) => it.id !== bh.id,
                            );
                            updatePlatesConfig({ bulkheadItems: nextItems });
                            setCheckedIds((prev) => prev.filter((x) => x !== bh.id));
                            if (selectedBulkheadId === bh.id) setSelectedBulkheadId(null);
                          }}
                          className="rounded p-0.5 text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedEntry && (
              <div
                data-testid="selected-bulkhead-editor"
                className="space-y-2 rounded-lg border border-[#38bdf8]/40 bg-background/70 p-2"
              >
                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-muted-foreground">مبنای ارتفاع</label>
                    <select
                      aria-label={`مبنای ارتفاع ${selectedEntry.id}`}
                      value={
                        selectedEntry.rawItem?.anchor ??
                        platesConfig.bulkheadOverrides?.[selectedEntry.id]?.anchor ??
                        "FROM_BOTTOM"
                      }
                      onChange={(e) =>
                        handlePatchSingleBulkhead(selectedEntry.id, {
                          anchor: e.target.value as BulkheadPositionAnchor,
                          zMm: selectedEntry.zMm,
                        })
                      }
                      className="h-7 w-full rounded border border-[var(--separator-strong)] bg-background px-1.5 text-[10.5px]"
                    >
                      <option value="AUTO">توزیع خودکار</option>
                      <option value="FROM_BOTTOM">فاصله ثابت از کف</option>
                      <option value="FROM_TOP">فاصله ثابت از بالا</option>
                      <option value="RATIO">نسبت درصدی از ارتفاع</option>
                    </select>
                  </div>
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-muted-foreground">
                      {(selectedEntry.rawItem?.anchor ??
                        platesConfig.bulkheadOverrides?.[selectedEntry.id]?.anchor) === "RATIO"
                        ? "نسبت (۰ تا ۱)"
                        : "ارتفاع نصب (mm)"}
                    </label>
                    <StudioNumberInput
                      aria-label={`ارتفاع نصب ${selectedEntry.id}`}
                      min={0}
                      value={
                        (selectedEntry.rawItem?.anchor ??
                          platesConfig.bulkheadOverrides?.[selectedEntry.id]?.anchor) === "RATIO"
                          ? (selectedEntry.rawItem?.ratio ??
                            platesConfig.bulkheadOverrides?.[selectedEntry.id]?.ratio ??
                            0.5)
                          : selectedEntry.zMm
                      }
                      onCommit={(n) => {
                        const anchor =
                          selectedEntry.rawItem?.anchor ??
                          platesConfig.bulkheadOverrides?.[selectedEntry.id]?.anchor;
                        if (anchor === "RATIO") {
                          handlePatchSingleBulkhead(selectedEntry.id, {
                            ratio: Math.min(1, Math.max(0, n)),
                          });
                        } else {
                          handlePatchSingleBulkhead(selectedEntry.id, {
                            anchor: anchor ?? "FROM_BOTTOM",
                            zMm: n,
                          });
                        }
                      }}
                      className="h-7 font-mono text-xs"
                    />
                  </div>
                </div>

                <PlatePropertyOverridesEditor
                  plateId={selectedEntry.id}
                  value={
                    selectedEntry.rawItem ??
                    platesConfig.bulkheadOverrides?.[selectedEntry.id] ??
                    {}
                  }
                  edgeCount={selectedEntry.snap?.vertices?.length ?? edgeCount}
                  edgeLengthsMm={selectedEntry.snap?.polygonEdgeSpecs?.map((e) => e.lengthMm)}
                  defaultInheritanceMode={defaultInheritance}
                  displayUnit={displayUnit}
                  onChange={(nextProps) =>
                    handlePatchSingleBulkhead(selectedEntry.id, nextProps)
                  }
                  onReset={() => handlePatchSingleBulkhead(selectedEntry.id, null)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Cap Manager */}
      <CapEditorCard
        kind="BOTTOM_CAP"
        titleFa="پایین ستون (کف / درپوش پایین)"
        cap={platesConfig.bottomCap}
        edgeCount={bottomCapSnap?.vertices?.length ?? edgeCount}
        edgeLengthsMm={bottomCapSnap?.polygonEdgeSpecs?.map((e) => e.lengthMm)}
        defaultInheritanceMode={defaultInheritance}
        isActiveFromScene={activeFaceId === "bottom-cap"}
        displayUnit={displayUnit}
        onChange={(nextCap) => updatePlatesConfig({ bottomCap: nextCap })}
        onSelectCap={() => onSelectPlate("bottom-cap")}
      />
    </div>
  );
}
