"use client";

import * as React from "react";
import {
  type EdgeBands,
  type EdgeCode,
  type FaceCanvas,
  type FaceZone,
  getOptionDefinition,
  type OptionProvenance,
  type OptionRowKind,
  type OptionScope,
  type OptionState,
  type OptionValue,
  type ResolvedOptionEntry,
  resolveOptionTree,
  type StudioColumnRowSpec,
  type StudioCurveArchRowSpec,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
  validateOptionsAgainstRegistry,
} from "@warehouse-os/wood-engine";
import {
  AlertTriangle,
  Ban,
  Layers,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faToEn } from "@/lib/format";
import {
  filterPlusChoobDoors,
  getPlusChoobDoorByCode,
  PLUS_CHOOB_DOORS,
} from "@/lib/plus-choob-catalog";
import { filterStandardColors, findStandardColor } from "@/lib/ral-colors";
import { cn } from "@/lib/utils";
import { buildFaceCanvasForPlusChoobModel } from "./catalog-model-canvas";
import {
  listOptionUiMeta,
  type OptionUiCategory,
  type OptionUiMeta,
} from "./option-ui-registry";
import { type StudioDisplayUnit, useStudioStore } from "./studio-store";
import { StudioNumberInput } from "./StudioNumberInput";

const SCOPE_TABS: readonly { id: OptionScope; labelFa: string }[] = [
  { id: "PROJECT", labelFa: "پروژه" },
  { id: "ROW", labelFa: "ردیف" },
  { id: "FACE", labelFa: "وجه" },
  { id: "ZONE", labelFa: "قاب" },
  { id: "EDGE", labelFa: "لبه" },
];

const EDGE_CODES: readonly { code: EdgeCode; labelFa: string }[] = [
  { code: "L1", labelFa: "L1 (چپ)" },
  { code: "L2", labelFa: "L2 (راست)" },
  { code: "W1", labelFa: "W1 (بالا)" },
  { code: "W2", labelFa: "W2 (پایین)" },
];

const CATEGORY_LABELS: Record<OptionUiCategory, string> = {
  FACADE: "طرح نما",
  FINISH: "پوشش و رنگ",
  HARDWARE: "یراق و دستگیره",
  EDGE: "نوار و لبه",
  ALLOWANCE: "اضافات برش و پرس",
  DECOR: "دکوراتیو",
  COLUMN: "ستون",
  CURVE: "قوس",
  PACKING: "بسته‌بندی",
};

const PROVENANCE_LABELS: Record<OptionProvenance, string> = {
  WORKSHOP_STANDARD: "استاندارد کارگاه",
  PROJECT_DEFAULT: "پیش‌فرض پروژه",
  ROW: "سطح ردیف",
  PART_EDGE: "لبه قطعه",
  FACE: "سطح وجه",
  FACE_EDGE: "لبه وجه",
  ZONE: "سطح قاب",
  ZONE_EDGE: "لبه قاب",
  NONE: "بدون مقدار",
};

function findZonePath(
  zones: readonly FaceZone[],
  targetId: string | null,
): FaceZone[] {
  if (!targetId) return [];
  for (const z of zones) {
    if (z.id === targetId) return [z];
    if (z.zones && z.zones.length > 0) {
      const child = findZonePath(z.zones, targetId);
      if (child.length > 0) return [z, ...child];
    }
  }
  return [];
}

function resolveActiveFaceCanvas(
  row: StudioRow | undefined,
  activeFaceId: string | null,
): { canvas: FaceCanvas | undefined; faceId: string | undefined } {
  if (!row) return { canvas: undefined, faceId: undefined };
  if (row.kind === "FLAT_PANEL") {
    const c = (row.spec as StudioFlatPanelSpec).canvas;
    return { canvas: c, faceId: c?.faceId ?? "face-main" };
  }
  if (row.kind === "CURVE_ARCH") {
    const sp = row.spec as StudioCurveArchRowSpec;
    const c = (sp.curveArchSpec as { canvas?: FaceCanvas } | undefined)?.canvas;
    return { canvas: c, faceId: c?.faceId ?? "face-main" };
  }
  const sp = row.spec as StudioColumnRowSpec;
  const targetFaceId = activeFaceId ?? "face-0";
  if (sp.faceOverrides?.[targetFaceId]?.canvas) {
    return { canvas: sp.faceOverrides[targetFaceId]!.canvas, faceId: targetFaceId };
  }
  const colSpec = sp.columnSpec as
    | { faces?: FaceCanvas[]; strips?: Array<{ id: string; canvas?: FaceCanvas }> }
    | undefined;
  if (colSpec?.faces) {
    const byId = colSpec.faces.find((f) => f.faceId === targetFaceId);
    if (byId) return { canvas: byId, faceId: byId.faceId };
    const idxMatch = /^face-(\d+)$/.exec(targetFaceId) ?? /^F(\d+)$/.exec(targetFaceId);
    if (idxMatch) {
      const idx = Number(idxMatch[1]) - (targetFaceId.startsWith("F") ? 1 : 0);
      if (colSpec.faces[idx]) {
        return { canvas: colSpec.faces[idx], faceId: colSpec.faces[idx]!.faceId };
      }
    }
    if (colSpec.faces[0]) {
      return { canvas: colSpec.faces[0], faceId: colSpec.faces[0].faceId };
    }
  }
  if (colSpec?.strips) {
    const strip = colSpec.strips.find((s) => s.id === targetFaceId) ?? colSpec.strips[0];
    if (strip) return { canvas: strip.canvas, faceId: strip.id };
  }
  return { canvas: undefined, faceId: targetFaceId };
}

function formatUnitDisplay(mm: number, unit: StudioDisplayUnit, isMmUnit: boolean): string {
  if (!isMmUnit || unit === "mm") return String(mm);
  const cm = Math.round((mm / 10 + Number.EPSILON) * 1000) / 1000;
  return String(cm);
}

function parseUnitInput(raw: string, unit: StudioDisplayUnit, isMmUnit: boolean): number | null {
  const normalized = faToEn(raw).trim();
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return isMmUnit && unit === "cm" ? Math.round(num * 10 * 1000) / 1000 : num;
}

function getDefaultValueForOption(optionId: string, meta: OptionUiMeta): unknown {
  const def = getOptionDefinition(optionId);
  if (meta.choices && meta.choices.length > 0) {
    const nonZero = meta.choices.find((c) => c.value !== "none");
    return nonZero ? nonZero.value : meta.choices[0]!.value;
  }
  if (optionId === "edge.bandsMm") {
    return { L1: 2, L2: 2, W1: 2, W2: 2 };
  }
  if (def?.unit === "mm" || def?.unit === "count") {
    return def.workshopDefault ?? def.zeroValue ?? 0;
  }
  return def?.workshopDefault ?? def?.zeroValue ?? "";
}

function extractPredicateOptionId(pred: string): string {
  const neqIdx = pred.indexOf("!=");
  if (neqIdx > 0) return pred.slice(0, neqIdx).trim();
  const eqIdx = pred.indexOf("=");
  if (eqIdx > 0) return pred.slice(0, eqIdx).trim();
  return pred.trim();
}

export function InspectorOptionsTab() {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const selectedRowIds = useStudioStore((s) => s.selectedRowIds);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const activeZoneId = useStudioStore((s) => s.activeZoneId);
  const displayUnit = useStudioStore((s) => s.displayUnit);

  const updateProjectDefaults = useStudioStore((s) => s.updateProjectDefaults);
  const runBatchCommand = useStudioStore((s) => s.runBatchCommand);
  const updateRow = useStudioStore((s) => s.updateRow);
  const updateRowsBulk = useStudioStore((s) => s.updateRowsBulk);
  const updateFaceCanvas = useStudioStore((s) => s.updateFaceCanvas);
  const updateZone = useStudioStore((s) => s.updateZone);
  const getMixedSelectionState = useStudioStore((s) => s.getMixedSelectionState);

  const [scope, setScope] = React.useState<OptionScope>("ROW");
  const [selectedEdge, setSelectedEdge] = React.useState<EdgeCode>("L1");
  const [categoryFilter, setCategoryFilter] = React.useState<OptionUiCategory | "ALL">("ALL");

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const effectiveSelectedRowIds = React.useMemo(() => {
    if (selectedRowIds.length > 1) return selectedRowIds;
    if (activeRow) return [activeRow.studioRowId];
    return [];
  }, [selectedRowIds, activeRow]);

  const isMultiSelectRow = scope === "ROW" && effectiveSelectedRowIds.length > 1;
  const rowKind: OptionRowKind = activeRow?.kind ?? "FLAT_PANEL";

  const { canvas: activeCanvas, faceId: resolvedFaceId } = React.useMemo(
    () => resolveActiveFaceCanvas(activeRow, activeFaceId),
    [activeRow, activeFaceId],
  );

  const zonePath = React.useMemo(
    () => (activeCanvas ? findZonePath(activeCanvas.zones, activeZoneId) : []),
    [activeCanvas, activeZoneId],
  );
  const activeZone = zonePath.length > 0 ? zonePath[zonePath.length - 1] : undefined;

  // Automatically fall back to PROJECT scope if no rows exist yet
  React.useEffect(() => {
    if (!activeRow && scope !== "PROJECT") {
      setScope("PROJECT");
    }
  }, [activeRow, scope]);

  const resolvedTree: Record<string, ResolvedOptionEntry> = React.useMemo(
    () =>
      resolveOptionTree({
        rowKind,
        workshopStandards: draft.workshopStandards,
        projectDefaults: draft.projectDefaults,
        rowOptions: scope === "PROJECT" ? undefined : activeRow?.options,
        partEdges: scope === "PROJECT" || scope === "ROW" ? undefined : activeRow?.partEdges,
        faceOptions:
          scope === "FACE" || scope === "ZONE" || scope === "EDGE"
            ? activeCanvas?.options
            : undefined,
        faceEdges: scope === "EDGE" ? activeCanvas?.faceEdges : undefined,
        zonePath:
          scope === "ZONE" || scope === "EDGE"
            ? zonePath.map((z) => ({
                zoneId: z.id,
                options: z.options,
                zoneEdges: z.zoneEdges,
              }))
            : undefined,
        edge: scope === "EDGE" ? selectedEdge : undefined,
      }),
    [
      rowKind,
      draft.workshopStandards,
      draft.projectDefaults,
      activeRow,
      activeCanvas,
      zonePath,
      scope,
      selectedEdge,
    ],
  );

  const resolvedValuesMap = React.useMemo(() => {
    const map: Record<string, unknown> = {};
    for (const [k, entry] of Object.entries(resolvedTree)) {
      if (entry.enabled) {
        map[k] = entry.effectiveValue;
      }
    }
    return map;
  }, [resolvedTree]);

  const currentScopeOptionMap: Record<string, OptionValue<unknown>> | undefined = React.useMemo(() => {
    if (scope === "PROJECT") {
      return {
        ...(draft.projectDefaults.options ?? {}),
        ...(draft.projectDefaults.pressOversizePerSideMm
          ? { "allowance.pressOversizePerSideMm": draft.projectDefaults.pressOversizePerSideMm }
          : {}),
        ...(draft.projectDefaults.cncTrimOversizePerSideMm
          ? {
              "allowance.cncTrimOversizePerSideMm":
                draft.projectDefaults.cncTrimOversizePerSideMm,
            }
          : {}),
        ...(draft.projectDefaults.ignoreUnderMm
          ? { "allowance.ignoreUnderMm": draft.projectDefaults.ignoreUnderMm }
          : {}),
        ...(draft.projectDefaults.edgeBandsMm
          ? { "edge.bandsMm": draft.projectDefaults.edgeBandsMm }
          : {}),
      };
    }
    if (scope === "ROW") return activeRow?.options;
    if (scope === "FACE") return activeCanvas?.options;
    if (scope === "ZONE") return activeZone?.options;
    if (scope === "EDGE") {
      if (activeZone) return activeZone.zoneEdges?.[selectedEdge];
      if (activeCanvas) return activeCanvas.faceEdges?.[selectedEdge];
      return activeRow?.partEdges?.[selectedEdge];
    }
    return undefined;
  }, [scope, draft.projectDefaults, activeRow, activeCanvas, activeZone, selectedEdge]);

  const validationIssues = React.useMemo(
    () =>
      validateOptionsAgainstRegistry(currentScopeOptionMap, scope, rowKind, {
        resolvedContextValues: resolvedTree,
      }),
    [currentScopeOptionMap, scope, rowKind, resolvedTree],
  );

  const issuesByOptionId = React.useMemo(() => {
    const map = new Map<string, typeof validationIssues>();
    for (const iss of validationIssues) {
      const f = iss.anchor.field;
      if (!f) continue;
      const list = map.get(f) ?? [];
      list.push(iss);
      map.set(f, list);
    }
    return map;
  }, [validationIssues]);

  const visibleOptions = React.useMemo(() => {
    return listOptionUiMeta().filter((meta) => {
      const def = getOptionDefinition(meta.id);
      if (!def) return false;
      if (!def.scope.includes(scope)) return false;
      if (activeRow && !def.appliesTo.includes(rowKind)) return false;
      if (categoryFilter !== "ALL" && meta.category !== categoryFilter) return false;
      if (meta.visibleWhen) {
        return meta.visibleWhen({
          rowKind,
          scope,
          resolvedValues: resolvedValuesMap,
        });
      }
      return true;
    });
  }, [scope, activeRow, rowKind, categoryFilter, resolvedValuesMap]);

  const writeOptionValue = React.useCallback(
    (optionId: string, nextVal: OptionValue<unknown>) => {
      const matchedCatalogDoor =
        optionId === "facade.doorModelCode" &&
        nextVal.state === "VALUE" &&
        typeof nextVal.value === "string"
          ? getPlusChoobDoorByCode(nextVal.value)
          : undefined;

      if (scope === "PROJECT") {
        const nextMap = {
          ...(draft.projectDefaults.options ?? {}),
          [optionId]: nextVal,
        };
        const patch: Partial<StudioProjectDefaults> = { options: nextMap };
        if (optionId === "allowance.pressOversizePerSideMm") {
          patch.pressOversizePerSideMm = nextVal as OptionValue<number>;
        } else if (optionId === "allowance.cncTrimOversizePerSideMm") {
          patch.cncTrimOversizePerSideMm = nextVal as OptionValue<number>;
        } else if (optionId === "allowance.ignoreUnderMm") {
          patch.ignoreUnderMm = nextVal as OptionValue<number>;
        } else if (optionId === "edge.bandsMm") {
          patch.edgeBandsMm = nextVal as OptionValue<EdgeBands>;
        }
        if (matchedCatalogDoor) {
          runBatchCommand(`تنظیم مدل کاتالوگ ${matchedCatalogDoor.code}`, (prevDraft) => ({
            ...prevDraft,
            projectDefaults: {
              ...prevDraft.projectDefaults,
              ...patch,
            },
            rows: prevDraft.rows.map((r) => {
              if (r.kind !== "FLAT_PANEL") return r;
              const sp = r.spec as StudioFlatPanelSpec;
              const existingCanvas = sp.canvas as FaceCanvas | undefined;
              const isCatalogGenerated = Boolean(
                existingCanvas?.zones?.[0]?.id?.startsWith("catalog-"),
              );
              if (!existingCanvas || r.studioRowId === activeRow?.studioRowId || isCatalogGenerated) {
                const thick =
                  typeof sp.thicknessMm === "number" && sp.thicknessMm > 0
                    ? sp.thicknessMm
                    : (prevDraft.projectDefaults?.thicknessMm ?? 18);
                return {
                  ...r,
                  spec: {
                    ...r.spec,
                    canvas: buildFaceCanvasForPlusChoobModel(matchedCatalogDoor, {
                      faceId: existingCanvas?.faceId ?? "face-0",
                      thicknessMm: thick,
                      panelWidthMm: sp.widthMm,
                      panelHeightMm: sp.heightMm,
                    }),
                  },
                };
              }
              return r;
            }),
          }));
          return;
        }
        updateProjectDefaults(patch);
        return;
      }

      if (!activeRow) return;

      if (scope === "ROW") {
        const applyRowPatch = (row: StudioRow): StudioRow => {
          const nextOpts = { ...(row.options ?? {}), [optionId]: nextVal };
          const nextSpec = { ...row.spec };
          if (optionId === "allowance.pressOversizePerSideMm") {
            nextSpec.pressOversizePerSideMm = nextVal;
          } else if (optionId === "allowance.cncTrimOversizePerSideMm") {
            nextSpec.cncTrimOversizePerSideMm = nextVal;
          } else if (optionId === "allowance.ignoreUnderMm") {
            nextSpec.ignoreUnderMm = nextVal;
          } else if (optionId === "edge.bandsMm") {
            nextSpec.edgeBandsMm = nextVal;
          } else if (matchedCatalogDoor && row.kind === "FLAT_PANEL") {
            const spFlat = row.spec as StudioFlatPanelSpec;
            const existingCanvas = spFlat.canvas as FaceCanvas | undefined;
            const thick =
              typeof spFlat.thicknessMm === "number" && spFlat.thicknessMm > 0
                ? spFlat.thicknessMm
                : (draft.projectDefaults?.thicknessMm ?? 18);
            nextSpec.canvas = buildFaceCanvasForPlusChoobModel(matchedCatalogDoor, {
              faceId: existingCanvas?.faceId ?? "face-0",
              thicknessMm: thick,
              panelWidthMm: spFlat.widthMm,
              panelHeightMm: spFlat.heightMm,
            });
          }
          return { ...row, spec: nextSpec, options: nextOpts };
        };

        if (isMultiSelectRow) {
          updateRowsBulk(effectiveSelectedRowIds, applyRowPatch);
        } else {
          updateRow(activeRow.studioRowId, applyRowPatch);
        }
        return;
      }

      if (scope === "FACE") {
        const faceKey = resolvedFaceId ?? activeFaceId ?? "face-0";
        const baseCanvas: FaceCanvas = activeCanvas ?? {
          faceId: faceKey,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          offsetX: 0,
          offsetY: 0,
          mirror: "NONE",
          symmetric: true,
          split: "VERTICAL",
          dividerMm: 0,
          zones: [
            {
              id: `zone-${faceKey}`,
              size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
              profile: "FLAT",
            },
          ],
        };
        updateFaceCanvas(
          activeRow.studioRowId,
          {
            ...baseCanvas,
            options: {
              ...(baseCanvas.options ?? {}),
              [optionId]: nextVal,
            },
          },
          faceKey,
        );
        return;
      }

      if (scope === "ZONE" && activeZone) {
        updateZone(
          activeRow.studioRowId,
          activeZone.id,
          {
            options: {
              ...(activeZone.options ?? {}),
              [optionId]: nextVal,
            },
          },
          resolvedFaceId,
        );
        return;
      }

      if (scope === "EDGE") {
        if (activeZone) {
          updateZone(
            activeRow.studioRowId,
            activeZone.id,
            {
              zoneEdges: {
                ...(activeZone.zoneEdges ?? {}),
                [selectedEdge]: {
                  ...(activeZone.zoneEdges?.[selectedEdge] ?? {}),
                  [optionId]: nextVal,
                },
              },
            },
            resolvedFaceId,
          );
        } else if (activeCanvas) {
          updateFaceCanvas(
            activeRow.studioRowId,
            {
              ...activeCanvas,
              faceEdges: {
                ...(activeCanvas.faceEdges ?? {}),
                [selectedEdge]: {
                  ...(activeCanvas.faceEdges?.[selectedEdge] ?? {}),
                  [optionId]: nextVal,
                },
              },
            },
            resolvedFaceId,
          );
        } else {
          updateRow(activeRow.studioRowId, (row) => ({
            ...row,
            partEdges: {
              ...(row.partEdges ?? {}),
              [selectedEdge]: {
                ...(row.partEdges?.[selectedEdge] ?? {}),
                [optionId]: nextVal,
              },
            },
          }));
        }
      }
    },
    [
      scope,
      draft.projectDefaults.options,
      updateProjectDefaults,
      activeRow,
      isMultiSelectRow,
      effectiveSelectedRowIds,
      updateRowsBulk,
      updateRow,
      activeCanvas,
      updateFaceCanvas,
      resolvedFaceId,
      activeZone,
      updateZone,
      selectedEdge,
    ],
  );

  const scopeUnavailableReason = React.useMemo(() => {
    if (scope !== "PROJECT" && !activeRow) {
      return "ابتدا یک ردیف در جدول سفارش انتخاب کنید.";
    }
    if (scope === "FACE" && !activeCanvas) {
      return "این ردیف/وجه هنوز بوم قاب (FaceCanvas) ندارد. از تب «قاب و چیدمان» بوم ایجاد کنید.";
    }
    if (scope === "ZONE" && !activeZone) {
      return "هیچ قابی (Zone) انتخاب نشده است. از تب «قاب و چیدمان» یا روی بوم یک قاب را انتخاب کنید.";
    }
    return null;
  }, [scope, activeRow, activeCanvas, activeZone]);

  return (
    <div className="flex flex-col gap-3" dir="rtl">
      {/* Scope Switcher */}
      <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-background/60 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-muted-foreground">
            دامنه ویرایش گزینه‌ها
          </span>
          {isMultiSelectRow && (
            <Badge variant="warning" className="text-[10.5px]">
              ویرایش گروهی ({effectiveSelectedRowIds.length} ردیف)
            </Badge>
          )}
        </div>

        <div
          role="group"
          aria-label="انتخاب دامنه گزینه"
          className="grid grid-cols-5 gap-1 rounded-[10px] bg-[rgba(118,118,128,0.12)] p-[3px]"
        >
          {SCOPE_TABS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-testid={`scope-btn-${s.id}`}
              onClick={() => setScope(s.id)}
              disabled={s.id !== "PROJECT" && !activeRow}
              className={cn(
                "rounded-[7px] px-1.5 py-1 text-[11.5px] font-medium transition-colors",
                scope === s.id
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground disabled:opacity-40",
              )}
            >
              {s.labelFa}
            </button>
          ))}
        </div>

        {scope === "EDGE" && (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            <span className="text-[11px] text-muted-foreground">لبه فعال:</span>
            {EDGE_CODES.map((ed) => (
              <button
                key={ed.code}
                type="button"
                onClick={() => setSelectedEdge(ed.code)}
                className={cn(
                  "rounded-lg border px-2 py-0.5 text-[11px] font-medium",
                  selectedEdge === ed.code
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-[var(--separator-strong)] text-muted-foreground",
                )}
              >
                {ed.labelFa}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("ALL")}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[10.5px]",
              categoryFilter === "ALL"
                ? "border-primary bg-primary/10 text-primary"
                : "border-[var(--separator-strong)] text-muted-foreground",
            )}
          >
            همه دسته‌ها
          </button>
          {(Object.entries(CATEGORY_LABELS) as [OptionUiCategory, string][]).map(
            ([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10.5px]",
                  categoryFilter === cat
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-[var(--separator-strong)] text-muted-foreground",
                )}
              >
                {label}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Live validation summary */}
      {validationIssues.length > 0 && (
        <div
          data-testid="options-validation-banner"
          className="space-y-1 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <ShieldAlert className="size-4 shrink-0" />
            <span>تداخل یا نیازمندی مهندسی در گزینه‌های این دامنه</span>
          </div>
          {validationIssues.map((iss, idx) => (
            <div key={`${iss.code}-${idx}`} className="text-[11px] leading-relaxed">
              • {iss.message}
            </div>
          ))}
        </div>
      )}

      {scopeUnavailableReason ? (
        <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-5 text-center text-xs text-muted-foreground">
          {scopeUnavailableReason}
        </div>
      ) : visibleOptions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-5 text-center text-xs text-muted-foreground">
          گزینه فعالی برای این دامنه و نوع قطعه وجود ندارد.
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleOptions.map((meta) => {
            const def = getOptionDefinition(meta.id);
            if (!def) return null;

            const resolvedEntry = resolvedTree[meta.id] ?? {
              optionId: meta.id,
              state: "INHERITED" as OptionState,
              effectiveValue: undefined,
              enabled: false,
              inheritedFrom: "NONE" as OptionProvenance,
            };

            const mixedState = isMultiSelectRow
              ? getMixedSelectionState(meta.id, effectiveSelectedRowIds)
              : null;
            const isMixed = mixedState?.kind === "MIXED";

            const rawScopeOpt: OptionValue<unknown> =
              currentScopeOptionMap?.[meta.id] ?? { state: "INHERITED" };
            const explicitState: OptionState = isMixed ? "INHERITED" : rawScopeOpt.state;
            const isOverriddenAtCurrentScope = !isMixed && rawScopeOpt.state !== "INHERITED";

            const optionIssues = issuesByOptionId.get(meta.id) ?? [];
            const conflictTargets = (def.conflictsWith ?? []).map(extractPredicateOptionId);
            const requireTargets = (def.requires ?? []).map(extractPredicateOptionId);

            return (
              <div
                key={meta.id}
                data-testid={`option-card-${meta.id}`}
                className={cn(
                  "space-y-2 rounded-xl border p-3 transition-colors",
                  optionIssues.length > 0
                    ? "border-destructive/50 bg-destructive/5"
                    : isOverriddenAtCurrentScope
                      ? "border-primary/40 bg-primary/[0.03]"
                      : "border-[var(--separator)] bg-card/70",
                )}
              >
                {/* Option Header: Title, Provenance Pill, Reset */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-foreground">
                        {meta.labelFa}
                      </span>
                      {meta.shortcut && (
                        <kbd className="rounded border border-[var(--separator-strong)] bg-muted px-1 text-[10px] text-muted-foreground">
                          {meta.shortcut}
                        </kbd>
                      )}
                      {isMixed && mixedState.kind === "MIXED" ? (
                        <Badge
                          variant="warning"
                          data-testid={`mixed-badge-${meta.id}`}
                          className="text-[10px]"
                        >
                          مختلط ({mixedState.distinctCount} مقدار)
                        </Badge>
                      ) : (
                        <Badge
                          variant={
                            resolvedEntry.state === "EXPLICIT_ZERO"
                              ? "default"
                              : resolvedEntry.state === "DISABLED"
                                ? "destructive"
                                : isOverriddenAtCurrentScope
                                  ? "success"
                                  : "secondary"
                          }
                          data-testid={`provenance-pill-${meta.id}`}
                          className="text-[10px]"
                        >
                          {resolvedEntry.state === "EXPLICIT_ZERO"
                            ? `صفر صریح · ${PROVENANCE_LABELS[resolvedEntry.inheritedFrom]}`
                            : resolvedEntry.state === "DISABLED"
                              ? `غیرفعال · ${PROVENANCE_LABELS[resolvedEntry.inheritedFrom]}`
                              : PROVENANCE_LABELS[resolvedEntry.inheritedFrom]}
                        </Badge>
                      )}
                    </div>
                    {meta.hintFa && (
                      <p className="text-[11px] text-muted-foreground">{meta.hintFa}</p>
                    )}
                  </div>

                  {isOverriddenAtCurrentScope && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid={`reset-option-${meta.id}`}
                      onClick={() => writeOptionValue(meta.id, { state: "INHERITED" })}
                      className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-3" />
                      <span>بازنشانی</span>
                    </Button>
                  )}
                </div>

                {/* Live conflictsWith / requires badges */}
                {(conflictTargets.length > 0 || requireTargets.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {conflictTargets.map((targetId) => {
                      const targetRes = resolvedTree[targetId];
                      const activeConflict =
                        targetRes?.enabled &&
                        targetRes.effectiveValue !== undefined &&
                        targetRes.effectiveValue !== "none" &&
                        targetRes.effectiveValue !== 0 &&
                        targetRes.effectiveValue !== "";
                      return (
                        <Badge
                          key={`conflict-${targetId}`}
                          variant={activeConflict ? "destructive" : "outline"}
                          className="gap-1 text-[10px]"
                        >
                          <Ban className="size-2.5" />
                          <span>تداخل با: {targetId}</span>
                        </Badge>
                      );
                    })}
                    {requireTargets.map((reqId) => {
                      const reqRes = resolvedTree[reqId];
                      const satisfied =
                        reqRes?.enabled &&
                        reqRes.effectiveValue !== undefined &&
                        reqRes.effectiveValue !== "none" &&
                        reqRes.effectiveValue !== 0 &&
                        reqRes.effectiveValue !== "";
                      return (
                        <Badge
                          key={`req-${reqId}`}
                          variant={satisfied ? "success" : "warning"}
                          className="gap-1 text-[10px]"
                        >
                          <Layers className="size-2.5" />
                          <span>نیازمند: {reqId}</span>
                        </Badge>
                      );
                    })}
                  </div>
                )}

                {/* 4-State Explicit Control */}
                <div
                  role="group"
                  aria-label={`وضعیت ${meta.labelFa}`}
                  className="grid grid-cols-4 gap-1 rounded-lg bg-muted/60 p-1"
                >
                  {(
                    [
                      ["INHERITED", "ارث‌بری"],
                      ["VALUE", "مقدار"],
                      ["EXPLICIT_ZERO", "صفر صریح"],
                      ["DISABLED", "غیرفعال"],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      data-testid={`state-${meta.id}-${st}`}
                      onClick={() => {
                        if (st === "INHERITED") {
                          writeOptionValue(meta.id, { state: "INHERITED" });
                        } else if (st === "EXPLICIT_ZERO") {
                          writeOptionValue(meta.id, { state: "EXPLICIT_ZERO" });
                        } else if (st === "DISABLED") {
                          writeOptionValue(meta.id, { state: "DISABLED" });
                        } else {
                          const baseVal =
                            resolvedEntry.enabled && resolvedEntry.effectiveValue !== undefined
                              ? resolvedEntry.effectiveValue
                              : getDefaultValueForOption(meta.id, meta);
                          writeOptionValue(meta.id, { state: "VALUE", value: baseVal });
                        }
                      }}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors",
                        !isMixed && explicitState === st
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Option Value Editor */}
                {resolvedEntry.state === "DISABLED" && !isMixed ? (
                  <div className="rounded-lg bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    این گزینه در این سطح صراحتاً غیرفعال (`DISABLED`) شده است.
                  </div>
                ) : (
                  <OptionValueControl
                    meta={meta}
                    unit={def.unit}
                    displayUnit={displayUnit}
                    effectiveValue={
                      isMixed
                        ? undefined
                        : resolvedEntry.enabled
                          ? resolvedEntry.effectiveValue
                          : undefined
                    }
                    isMixed={isMixed}
                    onChange={(val) => writeOptionValue(meta.id, { state: "VALUE", value: val })}
                  />
                )}

                {optionIssues.map((iss, idx) => (
                  <div
                    key={`${iss.code}-inline-${idx}`}
                    className="flex items-center gap-1 text-[11px] text-destructive"
                  >
                    <AlertTriangle className="size-3 shrink-0" />
                    <span>{iss.message}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface OptionValueControlProps {
  meta: OptionUiMeta;
  unit?: string;
  displayUnit: StudioDisplayUnit;
  effectiveValue: unknown;
  isMixed: boolean;
  onChange: (value: unknown) => void;
}

function OptionValueControl({
  meta,
  unit,
  displayUnit,
  effectiveValue,
  isMixed,
  onChange,
}: OptionValueControlProps) {
  const [ralQuery, setRalQuery] = React.useState("");
  const [catalogQuery, setCatalogQuery] = React.useState("");

  if (meta.controlType === "ENUM_CHIPS" && meta.choices) {
    const currentStr = isMixed ? "" : String(effectiveValue ?? "");
    return (
      <div className="flex flex-wrap gap-1.5">
        {meta.choices.map((ch) => {
          const active = !isMixed && currentStr === ch.value;
          return (
            <button
              key={ch.value}
              type="button"
              data-testid={`chip-${meta.id}-${ch.value}`}
              onClick={() => onChange(ch.value)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-[var(--separator-strong)] bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {ch.labelFa}
            </button>
          );
        })}
      </div>
    );
  }

  if (meta.controlType === "SELECT" && meta.choices) {
    return (
      <select
        aria-label={meta.labelFa}
        value={isMixed ? "" : String(effectiveValue ?? "none")}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-xs text-foreground"
      >
        {isMixed && <option value="">— مقادیر مختلط —</option>}
        {meta.choices.map((ch) => (
          <option key={ch.value} value={ch.value}>
            {ch.labelFa}
          </option>
        ))}
      </select>
    );
  }

  if (meta.controlType === "NUMBER_MM") {
    const isMm = unit === "mm";
    const unitLabel = isMm ? (displayUnit === "cm" ? "cm" : "mm") : "عدد";
    return (
      <div className="flex items-center gap-2">
        <StudioNumberInput
          aria-label={meta.labelFa}
          displayUnit={isMm ? displayUnit : undefined}
          min={0}
          integer={unit === "count"}
          isMixed={isMixed}
          value={!isMixed && typeof effectiveValue === "number" ? effectiveValue : undefined}
          placeholder={isMixed ? "مختلط" : "0"}
          onCommit={(v) => onChange(v)}
          className="h-8 flex-1 font-mono text-xs"
        />
        <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11px] font-mono text-muted-foreground">
          {unitLabel}
        </span>
      </div>
    );
  }

  if (meta.controlType === "BOOLEAN") {
    const checked = !isMixed && Boolean(effectiveValue);
    return (
      <label className="flex cursor-pointer items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="size-4 rounded border-[var(--separator-strong)]"
        />
        <span>{checked ? "فعال" : "غیرفعال"}</span>
      </label>
    );
  }

  if (meta.controlType === "EDGE_4SIDE_PICKER") {
    const bands = (
      !isMixed && effectiveValue && typeof effectiveValue === "object" ? effectiveValue : {}
    ) as EdgeBands;
    const isCm = displayUnit === "cm";
    return (
      <div className="grid grid-cols-2 gap-2">
        {EDGE_CODES.map(({ code, labelFa }) => {
          const valMm = bands[code] ?? 0;
          return (
            <div key={code} className="flex items-center gap-1.5">
              <span className="w-16 shrink-0 text-[11px] text-muted-foreground">{labelFa}</span>
              <StudioNumberInput
                aria-label={`${meta.labelFa} ${code}`}
                displayUnit={displayUnit}
                min={0}
                isMixed={isMixed}
                value={isMixed ? undefined : valMm}
                placeholder={isMixed ? "مختلط" : "0"}
                onCommit={(v) => onChange({ ...bands, [code]: v })}
                className="h-7 font-mono text-xs"
              />
              <span className="text-[10px] text-muted-foreground">{isCm ? "cm" : "mm"}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (meta.controlType === "COLOR_RAL") {
    const currentCode = !isMixed && typeof effectiveValue === "string" ? effectiveValue : "";
    const matched = findStandardColor(currentCode);
    const suggestions = filterStandardColors({
      family: ralQuery.trim() ? "ALL" : "POPULAR",
      query: ralQuery,
    }).slice(0, 8);
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          {matched && (
            <span
              className="size-6 shrink-0 rounded-md border border-[var(--separator-strong)]"
              style={{ backgroundColor: matched.hex }}
              title={`${matched.ralCode} — ${matched.nameFa}`}
            />
          )}
          <Input
            aria-label={meta.labelFa}
            dir="ltr"
            value={currentCode}
            placeholder="RAL 9010 / NCS..."
            onChange={(e) => onChange(e.target.value)}
            className="h-8 flex-1 font-mono text-xs"
          />
        </div>
        <Input
          value={ralQuery}
          onChange={(e) => setRalQuery(e.target.value)}
          placeholder="جستجوی کد یا نام رنگ..."
          className="h-7 text-[11px]"
        />
        <div className="flex flex-wrap gap-1">
          {suggestions.map((c) => (
            <button
              key={c.ralCode}
              type="button"
              onClick={() => onChange(c.ralCode)}
              className={cn(
                "flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px]",
                currentCode === c.ralCode
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-[var(--separator-strong)] text-muted-foreground",
              )}
            >
              <span
                className="size-2.5 rounded-full border border-black/10"
                style={{ backgroundColor: c.hex }}
              />
              <span>{c.ralCode}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (meta.controlType === "CATALOG_PICKER") {
    const currentCode = !isMixed && typeof effectiveValue === "string" ? effectiveValue : "";
    const filtered = catalogQuery.trim()
      ? filterPlusChoobDoors({ query: catalogQuery }).slice(0, 12)
      : PLUS_CHOOB_DOORS.slice(0, 10);
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <Input
            aria-label={meta.labelFa}
            dir="ltr"
            value={currentCode}
            placeholder="کد طرح مثلاً DN 2030"
            onChange={(e) => onChange(e.target.value)}
            className="h-8 flex-1 font-mono text-xs"
          />
        </div>
        <Input
          value={catalogQuery}
          onChange={(e) => setCatalogQuery(e.target.value)}
          placeholder="جستجو در کاتالوگ پلاس‌چوب..."
          className="h-7 text-[11px]"
        />
        <div className="flex flex-wrap gap-1">
          {filtered.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onChange(d.code)}
              className={cn(
                "rounded-md border px-2 py-0.5 text-[10.5px]",
                currentCode === d.code
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-[var(--separator-strong)] text-muted-foreground",
              )}
            >
              {d.code} · {d.titleFa}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <Input
      value={isMixed ? "" : String(effectiveValue ?? "")}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 text-xs"
    />
  );
}
