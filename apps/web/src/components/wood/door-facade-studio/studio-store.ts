import { create } from 'zustand';
import {
  type AppliedTemplateSnapshot,
  type CanonicalOrderPlan,
  canonicalJsonStringify,
  type CompiledStudioRow,
  compileStudioDraftIncremental,
  compileStudioDraftToOrderPlan,
  createIncrementalCompileCache,
  type DfmIssue,
  duplicateStudioRow,
  type FaceCanvas,
  type FaceZone,
  type IncrementalCompileCache,
  type IndependentAccessory,
  initialWorkshopStandards,
  type MachiningOperation,
  type OptionValue,
  type StaveSpec,
  type StaveSurfaceSpec,
  type StudioColumnFaceOverride,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioCurveArchRowSpec,
  type StudioDraft,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
  type StudioSubmissionRecoveryState,
  type SurfaceElement,
  type Transform3D,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { getPlusChoobDoorByCode } from '@/lib/plus-choob-catalog';
import { applyParametricColumnTemplatePayload } from '@/lib/studio-templates-api';
import {
  buildAppliedTemplateSnapshotForPlusChoob,
  buildFaceCanvasForPlusChoobModel,
} from './catalog-model-canvas';
import { createKardoWorkshopStandards } from './studio-presets';

export type StudioDisplayUnit = 'mm' | 'cm';
export type StudioLayoutMode = 'fast_80_20' | 'standard_60_40' | 'pro_30_70';
export type StudioActiveTool =
  | 'select'
  | 'door'
  | 'drawer'
  | 'curve_arch'
  | 'column'
  | 'face_canvas'
  | 'measure';
export type StudioViewportMode = '2D' | '3D';
export type StudioStage2DViewMode =
  | 'combined_3view'
  | 'blueprint'
  | 'unrolled'
  | 'seam_plan'
  | 'cnc_section';
export type StudioInspectorTabId = 'options' | 'face_canvas' | 'column_curve' | 'dfm_revisions';
export type StudioBottomTabId = 'staves_tree' | 'bom_table';
export type SelectiveCopyScope =
  | 'FRAME_ONLY'
  | 'FINISH_AND_COLOR'
  | 'CNC_OPS'
  | 'HARDWARE'
  | 'ALL_EXCEPT_DIMS'
  | 'ALL';

export interface StudioCommand {
  label: string;
  beforeDraft: StudioDraft;
  afterDraft: StudioDraft;
  beforeActiveRowId: string | null;
  afterActiveRowId: string | null;
}

export type MixedSelectionState =
  | { kind: 'UNIFORM'; value: OptionValue<unknown> }
  | { kind: 'MIXED'; distinctCount: number };

export interface QuickFixPreviewResult {
  beforePlan: CanonicalOrderPlan;
  afterPlan: CanonicalOrderPlan;
  beforeRow: CompiledStudioRow | null;
  afterRow: CompiledStudioRow | null;
  changed: boolean;
}

export type QuickFixOverride = {
  action?: string;
  field?: string;
  value?: number | string | boolean;
};

export interface StudioStoreState {
  draft: StudioDraft;
  recovery: StudioSubmissionRecoveryState;
  activeRowId: string | null;
  selectedRowIds: string[];
  activeFaceId: string | null;
  activeStaveId: string | null;
  activeZoneId: string | null;
  displayUnit: StudioDisplayUnit;
  layoutMode: StudioLayoutMode;
  isFullscreen: boolean;
  activeTool: StudioActiveTool;
  activeViewport: StudioViewportMode;
  stage2DViewMode: StudioStage2DViewMode;
  activeInspectorTab: StudioInspectorTabId;
  activeBottomTab: StudioBottomTabId;
  isInspectorOpen: boolean;
  explicitFocusNonce: number;
  isBottomDrawerOpen: boolean;
  showGrid: boolean;
  snapToMm: number;
  compiledPlan: CanonicalOrderPlan;
  recomputedRowIds: string[];
  reusedRowIds: string[];
  undoStack: StudioCommand[];
  redoStack: StudioCommand[];

  loadDraft: (draft: StudioDraft, recovery?: Partial<StudioSubmissionRecoveryState>) => void;
  setOrderId: (orderId: string) => void;
  setRecoveryState: (patch: Partial<StudioSubmissionRecoveryState>) => void;
  setActiveRow: (rowId: string | null) => void;
  setSelectedRows: (rowIds: string[]) => void;
  setActiveFace: (faceId: string | null) => void;
  setActiveStave: (staveId: string | null) => void;
  setActiveZone: (zoneId: string | null) => void;
  setDisplayUnit: (unit: StudioDisplayUnit) => void;
  setLayoutMode: (mode: StudioLayoutMode) => void;
  toggleFullscreen: (next?: boolean) => void;
  setActiveTool: (tool: StudioActiveTool) => void;
  setActiveViewport: (viewport: StudioViewportMode) => void;
  setStage2DViewMode: (mode: StudioStage2DViewMode) => void;
  setActiveInspectorTab: (tab: StudioInspectorTabId) => void;
  setActiveBottomTab: (tab: StudioBottomTabId) => void;
  setInspectorOpen: (open: boolean) => void;
  openInspectorForStave: (
    rowId: string,
    staveId?: string | null,
    tab?: StudioInspectorTabId,
  ) => void;
  focusPartForEditing: (target: {
    rowId: string;
    faceId?: string | null;
    tab?: StudioInspectorTabId;
    viewMode?: StudioStage2DViewMode;
    viewport?: StudioViewportMode;
  }) => void;
  setBottomDrawerOpen: (open: boolean) => void;
  toggleGrid: (next?: boolean) => void;
  setSnapToMm: (snapMm: number) => void;

  addRow: (row: StudioRow, index?: number) => void;
  updateRow: (studioRowId: string, updater: Partial<StudioRow> | ((row: StudioRow) => StudioRow)) => void;
  updateRowsBulk: (
    rowIds: string[],
    updater: Partial<StudioRow> | ((row: StudioRow) => StudioRow),
  ) => void;
  deleteRows: (rowIds: string[]) => void;
  reorderRows: (orderedRowIds: string[]) => void;
  duplicateRow: (sourceStudioRowId: string, newStudioRowId?: string) => string;
  selectiveCopyRow: (
    sourceId: string,
    targetIds: string[],
    scope: SelectiveCopyScope,
  ) => void;

  updateProjectDefaults: (patch: Partial<StudioProjectDefaults>) => void;
  updateWorkshopStandards: (
    patch: Partial<WorkshopStandards> | ((prev: WorkshopStandards) => WorkshopStandards),
  ) => void;
  updateFaceCanvas: (studioRowId: string, canvas: FaceCanvas, faceId?: string) => void;
  updateZone: (
    studioRowId: string,
    zoneId: string,
    patch: Partial<FaceZone>,
    faceId?: string,
  ) => void;
  updatePolygonVertices: (
    studioRowId: string,
    vertices: Array<{ xMm: number; yMm: number }>,
  ) => void;
  updateCurveGeometry: (
    studioRowId: string,
    arcPatch: Record<string, unknown>,
    arcIndex?: number,
  ) => void;

  previewQuickFix: (issue: DfmIssue, fix?: QuickFixOverride) => QuickFixPreviewResult;
  applyQuickFix: (issue: DfmIssue, fix?: QuickFixOverride) => void;
  applyTemplateSnapshot: (
    target: { rowId: string; faceId?: string } | { rowIds: string[]; faceId?: string },
    template: AppliedTemplateSnapshot,
    applyDimensions?: { targetOuterWidthMm?: number; targetHeightMm?: number },
  ) => void;
  updateColumnStave: (
    rowId: string,
    staveId: string,
    updater: (stave: StaveSpec) => StaveSpec,
  ) => void;
  setColumnStaveCount: (rowId: string, count: number) => void;
  addColumnStave: (rowId: string) => void;
  removeColumnStave: (rowId: string, staveId: string) => void;
  applyColumnChainForm: (
    rowId: string,
    form: 'L_2' | 'U_3' | 'BOX_4' | 'LINEAR' | 'STEPPED_N',
  ) => void;
  reorderColumnStave: (rowId: string, staveId: string, direction: 'up' | 'down') => void;
  duplicateColumnStave: (rowId: string, staveId: string) => void;
  mirrorColumnStave: (rowId: string, staveId: string) => void;
  setStavesBatchGroup: (
    rowId: string,
    staveIds: string[],
    mode: 'CONNECTED_TO_END' | 'MITER_AFTER_VENEER' | 'SEPARATE',
    groupId?: string,
  ) => void;
  updateDirectMargins: (
    rowId: string,
    marginsPatch: Partial<{ top: number; bottom: number; left: number; right: number }>,
    faceId?: string | null,
  ) => void;
  applyPlusChoobModelToRowOrStave: (
    rowId: string,
    doorModelCode: string,
    faceId?: string | null,
  ) => void;
  updateSurfaceSpec: (
    rowId: string,
    faceId: string | null | undefined,
    updater: (prev: StaveSurfaceSpec) => StaveSurfaceSpec,
  ) => void;
  addSurfaceElement: (
    rowId: string,
    faceId: string | null | undefined,
    element: SurfaceElement,
  ) => void;
  updateSurfaceElement: (
    rowId: string,
    faceId: string | null | undefined,
    elementId: string,
    patch: Partial<SurfaceElement>,
  ) => void;
  removeSurfaceElement: (
    rowId: string,
    faceId: string | null | undefined,
    elementId: string,
  ) => void;
  upsertMachiningOperation: (
    rowId: string,
    faceId: string | null | undefined,
    op: MachiningOperation,
  ) => void;
  removeMachiningOperation: (
    rowId: string,
    faceId: string | null | undefined,
    opId: string,
  ) => void;
  upsertIndependentAccessory: (
    rowId: string,
    faceId: string | null | undefined,
    acc: IndependentAccessory,
  ) => void;
  removeIndependentAccessory: (
    rowId: string,
    faceId: string | null | undefined,
    accId: string,
  ) => void;
  updateCompositeSubItemTransform3D: (
    rowId: string,
    subItemId: string,
    patch: Partial<Transform3D>,
  ) => void;
  runBatchCommand: (label: string, mutator: (draft: StudioDraft) => StudioDraft) => void;

  undo: () => boolean;
  redo: () => boolean;
  canUndo: () => boolean;
  canRedo: () => boolean;
  getMixedSelectionState: (optionId: string, rowIds?: string[]) => MixedSelectionState;
}

const MAX_UNDO_STEPS = 50;

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (Array.isArray(value)) return value.map(item => deepClone(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = deepClone(v);
  }
  return out as T;
}

function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultStudioDraft(orderId = 'draft-order'): StudioDraft {
  return {
    draftVersion: 2,
    orderId,
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      thicknessMm: 16,
      pressOversizePerSideMm: { state: 'INHERITED' },
      cncTrimOversizePerSideMm: { state: 'INHERITED' },
      edgeBandsMm: { state: 'INHERITED' },
    },
    rows: [],
  };
}

function sanitizeFlatPanelDerivedFields(row: StudioRow): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const spec = { ...row.spec };
  if ('edgeDeducted' in spec) delete spec.edgeDeducted;
  if ('cutWidthMm' in spec) delete spec.cutWidthMm;
  if ('cutHeightMm' in spec) delete spec.cutHeightMm;
  return { ...row, spec };
}

function updateZonesRecursive(
  zones: readonly FaceZone[],
  targetZoneId: string,
  patch: Partial<FaceZone>,
): { zones: FaceZone[]; found: boolean } {
  let found = false;
  const next = zones.map(z => {
    if (z.id === targetZoneId) {
      found = true;
      return { ...z, ...deepClone(patch), id: z.id };
    }
    if (z.zones && z.zones.length > 0) {
      const childRes = updateZonesRecursive(z.zones, targetZoneId, patch);
      if (childRes.found) {
        found = true;
        return { ...z, zones: childRes.zones };
      }
    }
    return z;
  });
  return { zones: next, found };
}

export function resolveRowFaceCanvas(row: StudioRow, faceId?: string | null): FaceCanvas | null {
  if (row.kind === 'FLAT_PANEL') {
    return ((row.spec as StudioFlatPanelSpec).canvas ?? null) as FaceCanvas | null;
  }
  if (row.kind === 'CURVE_ARCH') {
    const curveSpec = (row.spec as StudioCurveArchRowSpec).curveArchSpec as
      | { canvas?: FaceCanvas }
      | undefined;
    return curveSpec?.canvas ?? null;
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const colSpec = sp.columnSpec as
      | {
          faces?: FaceCanvas[];
          strips?: Array<{ id: string; canvas?: FaceCanvas }>;
          staves?: StaveSpec[];
        }
      | undefined;
    if (faceId) {
      if (sp.faceOverrides?.[faceId]?.canvas) {
        return sp.faceOverrides[faceId]!.canvas!;
      }
      if (sp.faceOverrides) {
        const byOverrideFaceId = Object.values(sp.faceOverrides).find(
          ov => ov.faceId === faceId && ov.canvas,
        );
        if (byOverrideFaceId?.canvas) return byOverrideFaceId.canvas;
      }
      const idxMatch = /^face-(\d+)$/.exec(faceId) ?? /^F(\d+)$/.exec(faceId);
      const idx = idxMatch ? Number(idxMatch[1]) - (faceId.startsWith('F') ? 1 : 0) : -1;
      if (colSpec?.staves) {
        const byId = colSpec.staves.find(s => s.id === faceId);
        if (byId) {
          const surfCanvas = (byId.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
          return byId.canvas ?? surfCanvas ?? null;
        }
        if (idx >= 0 && colSpec.staves[idx]) {
          const cand = colSpec.staves[idx]!;
          const surfCanvas = (cand.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
          return cand.canvas ?? surfCanvas ?? null;
        }
      }
      if (idx >= 0 && sp.faceOverrides) {
        for (const altKey of [`face-${idx}`, `F${idx + 1}`]) {
          const ov = sp.faceOverrides[altKey];
          if (
            ov?.canvas &&
            (!ov.faceId || ov.faceId === faceId || ov.faceId === `face-${idx}` || ov.faceId === `F${idx + 1}`)
          ) {
            return ov.canvas;
          }
        }
      }
      if (colSpec?.faces) {
        const found = colSpec.faces.find(f => f.faceId === faceId);
        if (found) return found;
        if (idx >= 0 && colSpec.faces[idx]) {
          const candidate = colSpec.faces[idx]!;
          if (
            !candidate.faceId ||
            candidate.faceId === faceId ||
            candidate.faceId === `face-${idx}` ||
            candidate.faceId === `F${idx + 1}`
          ) {
            return candidate;
          }
        }
      }
      if (colSpec?.strips) {
        const strip = colSpec.strips.find(s => s.id === faceId);
        if (strip?.canvas) return strip.canvas;
      }
      return null;
    }
    if (colSpec?.staves?.[0]) {
      const first = colSpec.staves[0];
      const surfCanvas = (first.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
      return first.canvas ?? surfCanvas ?? null;
    }
    return colSpec?.faces?.[0] ?? null;
  }
  return null;
}

function writeRowFaceCanvas(row: StudioRow, canvas: FaceCanvas, faceId?: string): StudioRow {
  const clonedCanvas = deepClone(canvas);
  if (row.kind === 'FLAT_PANEL') {
    return {
      ...row,
      spec: {
        ...row.spec,
        canvas: clonedCanvas,
      },
    };
  }
  if (row.kind === 'CURVE_ARCH') {
    const sp = row.spec as StudioCurveArchRowSpec;
    return {
      ...row,
      spec: {
        ...sp,
        curveArchSpec: {
          ...(sp.curveArchSpec ?? {}),
          canvas: clonedCanvas,
        },
      },
    };
  }
  const sp = deepClone(row.spec as StudioColumnRowSpec);
  const targetKey = faceId ?? clonedCanvas.faceId ?? 'face-0';
  const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
  let resolvedOverrideKey = targetKey;
  if (Array.isArray(colSpec.staves)) {
    const idxMatch = /^face-(\d+)$/.exec(targetKey) ?? /^F(\d+)$/.exec(targetKey);
    const idxHint = idxMatch ? Number(idxMatch[1]) - (targetKey.startsWith('F') ? 1 : 0) : -1;
    const matchIdx = colSpec.staves.findIndex(
      (s, i) => s.id === targetKey || (idxHint >= 0 && i === idxHint),
    );
    if (matchIdx >= 0) {
      const targetStave = colSpec.staves[matchIdx]!;
      resolvedOverrideKey = targetStave.id;
      const nextCanvas = { ...clonedCanvas, faceId: targetStave.id };
      colSpec.staves[matchIdx] = {
        ...targetStave,
        canvas: nextCanvas,
        ...(targetStave.surface
          ? { surface: { ...targetStave.surface, faceCanvas: nextCanvas } }
          : {}),
      };
      sp.columnSpec = colSpec;
    }
  }
  const prevOverrides = sp.faceOverrides ?? {};
  const prevOv: StudioColumnFaceOverride = prevOverrides[resolvedOverrideKey] ?? {};
  return {
    ...row,
    spec: {
      ...sp,
      faceOverrides: {
        ...prevOverrides,
        [resolvedOverrideKey]: {
          ...prevOv,
          faceId: prevOv.faceId ?? resolvedOverrideKey,
          canvas: { ...clonedCanvas, faceId: resolvedOverrideKey },
        },
      },
    },
  };
}

export function resolveRowOrStaveSurface(
  row: StudioRow,
  faceId?: string | null,
): StaveSurfaceSpec | null {
  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    return sp.surface ? deepClone(sp.surface) : null;
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const colSpec = sp.columnSpec as
      | {
          staves?: StaveSpec[];
          staveOverrides?: Record<string, Partial<StaveSpec>>;
        }
      | undefined;
    const targetKey = faceId ?? colSpec?.staves?.[0]?.id ?? 'face-0';
    if (sp.faceOverrides?.[targetKey]?.surface) {
      return deepClone(sp.faceOverrides[targetKey]!.surface!);
    }
    if (colSpec?.staveOverrides?.[targetKey]?.surface) {
      return deepClone(colSpec.staveOverrides[targetKey]!.surface!);
    }
    if (Array.isArray(colSpec?.staves)) {
      const idxMatch = /^face-(\d+)$/.exec(targetKey) ?? /^F(\d+)$/.exec(targetKey);
      const idxHint = idxMatch ? Number(idxMatch[1]) - (targetKey.startsWith('F') ? 1 : 0) : -1;
      const st = colSpec.staves.find(
        (s, i) => s.id === targetKey || (idxHint >= 0 && i === idxHint),
      );
      if (st?.surface) return deepClone(st.surface);
    }
    return null;
  }
  return null;
}

export function writeRowOrStaveSurface(
  row: StudioRow,
  faceId: string | null | undefined,
  updater: (prev: StaveSurfaceSpec) => StaveSurfaceSpec,
): StudioRow {
  if (row.kind === 'FLAT_PANEL') {
    const sp = deepClone(row.spec as StudioFlatPanelSpec);
    const prevSurface: StaveSurfaceSpec = sp.surface ?? {};
    const nextSurface = deepClone(updater(deepClone(prevSurface)));
    return {
      ...row,
      spec: {
        ...sp,
        surface: nextSurface,
      } as unknown as Record<string, unknown>,
    };
  }
  if (row.kind === 'COLUMN') {
    const sp = deepClone(row.spec as StudioColumnRowSpec);
    const colSpec = (sp.columnSpec ?? {}) as {
      kind?: string;
      staves?: StaveSpec[];
      staveOverrides?: Record<string, Partial<StaveSpec>>;
      [k: string]: unknown;
    };
    const targetKey = faceId ?? colSpec.staves?.[0]?.id ?? 'face-0';
    let resolvedKey = targetKey;

    if (Array.isArray(colSpec.staves)) {
      const idxMatch = /^face-(\d+)$/.exec(targetKey) ?? /^F(\d+)$/.exec(targetKey);
      const idxHint = idxMatch ? Number(idxMatch[1]) - (targetKey.startsWith('F') ? 1 : 0) : -1;
      const matchIdx = colSpec.staves.findIndex(
        (s, i) => s.id === targetKey || (idxHint >= 0 && i === idxHint),
      );
      if (matchIdx >= 0) {
        const targetStave = colSpec.staves[matchIdx]!;
        resolvedKey = targetStave.id;
        const prevSurf =
          sp.faceOverrides?.[resolvedKey]?.surface ?? targetStave.surface ?? {};
        const nextSurf = deepClone(updater(deepClone(prevSurf)));
        colSpec.staves[matchIdx] = {
          ...targetStave,
          surface: nextSurf,
        };
        sp.columnSpec = colSpec;
        const prevOverrides = sp.faceOverrides ?? {};
        const prevOv = prevOverrides[resolvedKey] ?? {};
        return {
          ...row,
          spec: {
            ...sp,
            faceOverrides: {
              ...prevOverrides,
              [resolvedKey]: {
                ...prevOv,
                faceId: prevOv.faceId ?? resolvedKey,
                surface: nextSurf,
              },
            },
          } as unknown as Record<string, unknown>,
        };
      }
    }

    const prevSurf =
      sp.faceOverrides?.[resolvedKey]?.surface ??
      colSpec.staveOverrides?.[resolvedKey]?.surface ??
      {};
    const nextSurf = deepClone(updater(deepClone(prevSurf)));

    if (colSpec.kind === 'RECT_FILLETED') {
      const prevStaveOv = colSpec.staveOverrides ?? {};
      colSpec.staveOverrides = {
        ...prevStaveOv,
        [resolvedKey]: {
          ...(prevStaveOv[resolvedKey] ?? {}),
          surface: nextSurf,
        },
      };
      sp.columnSpec = colSpec;
    }

    const prevOverrides = sp.faceOverrides ?? {};
    const prevOv = prevOverrides[resolvedKey] ?? {};
    return {
      ...row,
      spec: {
        ...sp,
        faceOverrides: {
          ...prevOverrides,
          [resolvedKey]: {
            ...prevOv,
            faceId: prevOv.faceId ?? resolvedKey,
            surface: nextSurf,
          },
        },
      } as unknown as Record<string, unknown>,
    };
  }
  return row;
}

function pickOptionsByPrefixes(
  options: Record<string, OptionValue<unknown>> | undefined,
  prefixes: readonly string[],
): Record<string, OptionValue<unknown>> {
  if (!options) return {};
  const out: Record<string, OptionValue<unknown>> = {};
  for (const [k, v] of Object.entries(options)) {
    if (prefixes.some(p => k.startsWith(p))) {
      out[k] = deepClone(v);
    }
  }
  return out;
}

function applySelectiveCopyToRow(
  source: StudioRow,
  target: StudioRow,
  scope: SelectiveCopyScope,
): StudioRow {
  const srcSpec = deepClone(source.spec);
  const tgtSpec = deepClone(target.spec);
  const srcOpts = deepClone(source.options ?? {});
  const tgtOpts = deepClone(target.options ?? {});

  if (scope === 'ALL') {
    return sanitizeFlatPanelDerivedFields({
      ...deepClone(source),
      studioRowId: target.studioRowId,
      rowOrder: target.rowOrder,
    });
  }

  if (scope === 'FRAME_ONLY') {
    if (source.kind === 'FLAT_PANEL' && target.kind === 'FLAT_PANEL') {
      if (srcSpec.canvas) tgtSpec.canvas = srcSpec.canvas;
      else delete tgtSpec.canvas;
    } else if (source.kind === 'COLUMN' && target.kind === 'COLUMN') {
      if (srcSpec.faceOverrides) tgtSpec.faceOverrides = srcSpec.faceOverrides;
    } else if (source.kind === 'CURVE_ARCH' && target.kind === 'CURVE_ARCH') {
      const sCurve = srcSpec.curveArchSpec as Record<string, unknown> | undefined;
      const tCurve = (tgtSpec.curveArchSpec ?? {}) as Record<string, unknown>;
      if (sCurve?.canvas) {
        tgtSpec.curveArchSpec = { ...tCurve, canvas: sCurve.canvas };
      }
    }
    return { ...target, spec: tgtSpec };
  }

  if (scope === 'FINISH_AND_COLOR') {
    for (const field of ['materialId', 'materialType', 'finish', 'grainDirection'] as const) {
      if (srcSpec[field] !== undefined) tgtSpec[field] = srcSpec[field];
    }
    const mergedOpts = {
      ...tgtOpts,
      ...pickOptionsByPrefixes(srcOpts, ['finish.', 'grain.']),
    };
    return {
      ...target,
      spec: tgtSpec,
      ...(Object.keys(mergedOpts).length > 0 ? { options: mergedOpts } : {}),
    };
  }

  if (scope === 'CNC_OPS') {
    for (const field of [
      'cncOps',
      'requiresCnc',
      'frontGrooveDepthMm',
      'hasPrecisionCncSlot',
      'hasMiter45',
      'canvas',
    ] as const) {
      if (srcSpec[field] !== undefined) tgtSpec[field] = srcSpec[field];
    }
    const mergedOpts = {
      ...tgtOpts,
      ...pickOptionsByPrefixes(srcOpts, ['facade.', 'lighting.', 'decor.', 'edge.backGroove', 'edge.miter']),
    };
    return {
      ...target,
      spec: tgtSpec,
      ...(Object.keys(mergedOpts).length > 0 ? { options: mergedOpts } : {}),
    };
  }

  if (scope === 'HARDWARE') {
    for (const field of ['hasHingeCup', 'hingeCount', 'hingeSide', 'hingeCupDepthMm'] as const) {
      if (srcSpec[field] !== undefined) tgtSpec[field] = srcSpec[field];
    }
    const mergedOpts = {
      ...tgtOpts,
      ...pickOptionsByPrefixes(srcOpts, ['hardware.']),
    };
    return {
      ...target,
      spec: tgtSpec,
      ...(Object.keys(mergedOpts).length > 0 ? { options: mergedOpts } : {}),
    };
  }

  // ALL_EXCEPT_DIMS
  const preservedDims: Record<string, unknown> = {};
  for (const dimKey of ['widthMm', 'heightMm', 'thicknessMm', 'columnSpec', 'curveArchSpec'] as const) {
    if (tgtSpec[dimKey] !== undefined) preservedDims[dimKey] = tgtSpec[dimKey];
  }
  const mergedSpec = { ...srcSpec, ...preservedDims };
  return sanitizeFlatPanelDerivedFields({
    ...target,
    ...(source.label ? { label: source.label } : {}),
    spec: mergedSpec,
    ...(source.options ? { options: deepClone(source.options) } : {}),
    ...(source.partEdges ? { partEdges: deepClone(source.partEdges) } : {}),
  });
}

function findRowIndexForIssue(draft: StudioDraft, issue: DfmIssue): number {
  const pId = issue.anchor.partId;
  if (pId) {
    const idx = draft.rows.findIndex(r => {
      const encodedRow = encodeURIComponent(r.studioRowId);
      return pId.includes(`/${encodedRow}/`) || pId.includes(`/${r.studioRowId}/`);
    });
    if (idx >= 0) return idx;
  }
  if (issue.anchor.faceId) {
    const idx = draft.rows.findIndex(r => {
      const canvas = resolveRowFaceCanvas(r, issue.anchor.faceId);
      return canvas?.faceId === issue.anchor.faceId;
    });
    if (idx >= 0) return idx;
  }
  return draft.rows.length > 0 ? 0 : -1;
}

function applyQuickFixToDraft(
  draftInput: StudioDraft,
  issue: DfmIssue,
  overrideFix?: QuickFixOverride,
): StudioDraft {
  const draft = deepClone(draftInput);
  const fix = overrideFix ?? issue.suggestedFix;
  if (!fix || !fix.field) return draft;

  const field = fix.field;
  const action = fix.action ?? 'set';
  const std = draft.workshopStandards ?? initialWorkshopStandards();

  // WorkshopStandards fixes
  if (field === 'minStaggerMm' || field === 'workshopStandards.seams.minStaggerMm') {
    std.seams.minStaggerMm = typeof fix.value === 'number' ? fix.value : 300;
    draft.workshopStandards = std;
    return draft;
  }
  if (field.startsWith('workshopStandards.') || action === 'calibrate') {
    if (!std.calibration) {
      std.calibration = { standards: {} };
    }
    if (field.startsWith('sheetLimits.')) {
      const sheetKey = field.slice('sheetLimits.'.length);
      if (std.sheetLimits[sheetKey]) {
        std.sheetLimits[sheetKey] = {
          ...std.sheetLimits[sheetKey]!,
          verificationStatus: 'WORKSHOP_VERIFIED',
        };
      }
    } else if (field.startsWith('cncBedLimits.')) {
      const bedKey = field.slice('cncBedLimits.'.length);
      if (std.cncBedLimits[bedKey]) {
        std.cncBedLimits[bedKey] = {
          ...std.cncBedLimits[bedKey]!,
          verificationStatus: 'WORKSHOP_VERIFIED',
        };
      }
    } else if (field.startsWith('materialLimits.')) {
      const matKey = field.slice('materialLimits.'.length);
      if (std.materialLimits[matKey]) {
        std.materialLimits[matKey] = {
          ...std.materialLimits[matKey]!,
          verificationStatus: 'MATERIAL_VERIFIED',
        };
      }
    } else {
      for (const k of Object.keys(std.calibration.standards)) {
        const key = k as keyof typeof std.calibration.standards;
        std.calibration.standards[key] = {
          ...std.calibration.standards[key],
          status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
        };
      }
    }
    draft.workshopStandards = std;
    return draft;
  }

  const rowIdx = findRowIndexForIssue(draft, issue);
  if (rowIdx < 0) return draft;
  const row = draft.rows[rowIdx]!;
  const sp = row.spec as Record<string, unknown>;

  if (field === 'frontGrooveDepthMm' && action === 'reduce') {
    const thickness = Number(sp.thicknessMm ?? draft.projectDefaults.thicknessMm ?? 18);
    const cupDepth = Number(sp.hingeCupDepthMm ?? (sp.hasHingeCup ? 12.5 : 0));
    const minWeb = Number(sp.minRemainingWebMm ?? 2);
    const safeDepth =
      typeof fix.value === 'number'
        ? fix.value
        : Math.max(0, Math.floor((thickness - cupDepth - minWeb) * 10) / 10);
    sp.frontGrooveDepthMm = safeDepth;
    if (sp.canvas && typeof sp.canvas === 'object') {
      const c = sp.canvas as FaceCanvas;
      const clampZone = (zones: FaceZone[]): FaceZone[] =>
        zones.map(z => ({
          ...z,
          ...(z.depthMm !== undefined && z.depthMm > safeDepth ? { depthMm: safeDepth } : {}),
          ...(z.zones ? { zones: clampZone(z.zones) } : {}),
        }));
      c.zones = clampZone(c.zones);
    }
    return draft;
  }

  if (field === 'symmetric' && action === 'set') {
    const canvas = resolveRowFaceCanvas(row, issue.anchor.faceId);
    if (canvas) {
      canvas.symmetric = Boolean(fix.value ?? false);
      draft.rows[rowIdx] = writeRowFaceCanvas(row, canvas, issue.anchor.faceId);
    }
    return draft;
  }

  if ((field === 'offsetX' || field === 'offsetY') && action === 'reset') {
    const canvas = resolveRowFaceCanvas(row, issue.anchor.faceId);
    if (canvas) {
      canvas.offsetX = 0;
      canvas.offsetY = 0;
      draft.rows[rowIdx] = writeRowFaceCanvas(row, canvas, issue.anchor.faceId);
    }
    return draft;
  }

  if (field === 'margins' && action === 'reduce') {
    const canvas = resolveRowFaceCanvas(row, issue.anchor.faceId);
    if (canvas) {
      const targetMargin = typeof fix.value === 'number' ? fix.value : 20;
      canvas.margins = {
        top: Math.min(canvas.margins.top, targetMargin),
        bottom: Math.min(canvas.margins.bottom, targetMargin),
        left: Math.min(canvas.margins.left, targetMargin),
        right: Math.min(canvas.margins.right, targetMargin),
      };
      draft.rows[rowIdx] = writeRowFaceCanvas(row, canvas, issue.anchor.faceId);
    }
    return draft;
  }

  if (field === 'dividerMm' && action === 'reduce') {
    const canvas = resolveRowFaceCanvas(row, issue.anchor.faceId);
    if (canvas) {
      canvas.dividerMm = typeof fix.value === 'number' ? fix.value : 0;
      draft.rows[rowIdx] = writeRowFaceCanvas(row, canvas, issue.anchor.faceId);
    }
    return draft;
  }

  if (field === 'vertices' && action === 'close' && row.kind === 'COLUMN') {
    const colSpec = sp.columnSpec as { vertices?: Array<{ xMm: number; yMm: number }> } | undefined;
    if (colSpec?.vertices && colSpec.vertices.length >= 3) {
      const first = colSpec.vertices[0]!;
      colSpec.vertices[colSpec.vertices.length - 1] = { xMm: first.xMm, yMm: first.yMm };
    }
    return draft;
  }

  if (field === 'finishedRadiusMm' && typeof fix.value === 'number' && row.kind === 'CURVE_ARCH') {
    const curveSpec = sp.curveArchSpec as { arc?: Record<string, unknown> } | undefined;
    if (curveSpec?.arc) {
      curveSpec.arc.finishedRadiusMm = fix.value;
    }
    return draft;
  }

  if (fix.value !== undefined) {
    sp[field] = fix.value;
    draft.rows[rowIdx] = sanitizeFlatPanelDerivedFields(row);
  }
  return draft;
}

export function createStudioStore(
  initialDraft?: StudioDraft,
  initialOrderId = 'draft-order',
) {
  const startDraft = deepClone(initialDraft ?? createDefaultStudioDraft(initialOrderId));
  const orderId = startDraft.orderId ?? initialOrderId;
  const cache: IncrementalCompileCache = createIncrementalCompileCache(orderId);
  const initialCompiled = compileStudioDraftIncremental(startDraft, { orderId }, cache);

  return create<StudioStoreState>((set, get) => {
    const commitDraft = (
      label: string,
      nextDraftRaw: StudioDraft,
      recordUndo = true,
      nextActiveRowId?: string | null,
    ) => {
      const prev = get();
      const nextDraft = deepClone(nextDraftRaw);
      const effectiveOrderId = nextDraft.orderId ?? orderId;
      const compiled = compileStudioDraftIncremental(
        nextDraft,
        { orderId: effectiveOrderId },
        cache,
      );

      const resolvedActiveRowId =
        nextActiveRowId !== undefined
          ? nextActiveRowId
          : prev.activeRowId && nextDraft.rows.some(r => r.studioRowId === prev.activeRowId)
            ? prev.activeRowId
            : (nextDraft.rows[0]?.studioRowId ?? null);

      const resolvedSelectedIds = prev.selectedRowIds.filter(id =>
        nextDraft.rows.some(r => r.studioRowId === id),
      );

      let nextUndoStack = prev.undoStack;
      let nextRedoStack = prev.redoStack;
      if (recordUndo) {
        const cmd: StudioCommand = {
          label,
          beforeDraft: prev.draft,
          afterDraft: nextDraft,
          beforeActiveRowId: prev.activeRowId,
          afterActiveRowId: resolvedActiveRowId,
        };
        nextUndoStack = [...prev.undoStack, cmd];
        if (nextUndoStack.length > MAX_UNDO_STEPS) {
          nextUndoStack = nextUndoStack.slice(nextUndoStack.length - MAX_UNDO_STEPS);
        }
        nextRedoStack = [];
      }

      set({
        draft: nextDraft,
        activeRowId: resolvedActiveRowId,
        selectedRowIds: resolvedSelectedIds,
        compiledPlan: compiled.plan,
        recomputedRowIds: compiled.recomputedRowIds,
        reusedRowIds: compiled.reusedRowIds,
        undoStack: nextUndoStack,
        redoStack: nextRedoStack,
      });
    };

    return {
      draft: startDraft,
      recovery: {
        clientRequestId: generateClientRequestId(),
        pendingOrderId: null,
        expectedRevision: undefined,
      },
      activeRowId: startDraft.rows[0]?.studioRowId ?? null,
      selectedRowIds: [],
      activeFaceId: null,
      activeStaveId: null,
      activeZoneId: null,
      displayUnit: 'mm',
      layoutMode: 'standard_60_40',
      isFullscreen: false,
      activeTool: 'select',
      activeViewport: '2D',
      stage2DViewMode:
        startDraft.rows[0]?.kind === 'CURVE_ARCH'
          ? 'seam_plan'
          : startDraft.rows[0]?.kind === 'COLUMN'
            ? 'combined_3view'
            : 'blueprint',
      activeInspectorTab: 'options',
      activeBottomTab: 'staves_tree',
      isInspectorOpen: false,
      explicitFocusNonce: 0,
      isBottomDrawerOpen: true,
      showGrid: true,
      snapToMm: 1,
      compiledPlan: initialCompiled.plan,
      recomputedRowIds: initialCompiled.recomputedRowIds,
      reusedRowIds: initialCompiled.reusedRowIds,
      undoStack: [],
      redoStack: [],

      loadDraft: (nextDraftInput, recoveryPatch) => {
        const nextDraft = deepClone(nextDraftInput);
        const effOrderId = nextDraft.orderId ?? orderId;
        cache.entries.clear();
        const compiled = compileStudioDraftIncremental(nextDraft, { orderId: effOrderId }, cache);
        const firstKind = nextDraft.rows[0]?.kind;
        set(prev => ({
          draft: nextDraft,
          recovery: recoveryPatch ? { ...prev.recovery, ...recoveryPatch } : prev.recovery,
          activeRowId: nextDraft.rows[0]?.studioRowId ?? null,
          selectedRowIds: [],
          activeFaceId: null,
          activeStaveId: null,
          activeZoneId: null,
          activeViewport: '2D',
          stage2DViewMode:
            firstKind === 'CURVE_ARCH'
              ? 'seam_plan'
              : firstKind === 'COLUMN'
                ? 'combined_3view'
                : 'blueprint',
          activeInspectorTab: 'options',
          activeBottomTab: 'staves_tree',
          isInspectorOpen: false,
          compiledPlan: compiled.plan,
          recomputedRowIds: compiled.recomputedRowIds,
          reusedRowIds: compiled.reusedRowIds,
          undoStack: [],
          redoStack: [],
        }));
      },

      setOrderId: nextOrderId => {
        const prev = get();
        if (prev.draft.orderId === nextOrderId) return;
        const nextDraft: StudioDraft = { ...prev.draft, orderId: nextOrderId };
        const compiled = compileStudioDraftIncremental(
          nextDraft,
          { orderId: nextOrderId },
          cache,
        );
        set({
          draft: nextDraft,
          compiledPlan: compiled.plan,
          recomputedRowIds: compiled.recomputedRowIds,
          reusedRowIds: compiled.reusedRowIds,
        });
      },

      setRecoveryState: patch =>
        set(prev => ({ recovery: { ...prev.recovery, ...patch } })),

      setActiveRow: rowId => set({ activeRowId: rowId }),
      setSelectedRows: rowIds => set({ selectedRowIds: Array.from(new Set(rowIds)) }),
      setActiveFace: faceId => set({ activeFaceId: faceId, activeStaveId: faceId }),
      setActiveStave: staveId => set({ activeStaveId: staveId, activeFaceId: staveId }),
      setActiveZone: zoneId => set({ activeZoneId: zoneId }),
      setDisplayUnit: unit => set({ displayUnit: unit }),
      setLayoutMode: mode => set({ layoutMode: mode }),
      toggleFullscreen: next =>
        set(prev => ({ isFullscreen: next !== undefined ? next : !prev.isFullscreen })),
      setActiveTool: tool => set({ activeTool: tool }),
      setActiveViewport: viewport => set({ activeViewport: viewport }),
      setStage2DViewMode: mode => set({ stage2DViewMode: mode }),
      setActiveInspectorTab: tab => set({ activeInspectorTab: tab }),
      setActiveBottomTab: tab => set({ activeBottomTab: tab }),
      setInspectorOpen: open => set({ isInspectorOpen: open }),
      openInspectorForStave: (rowId, staveId, tab = 'face_canvas') =>
        set(prev => ({
          isInspectorOpen: true,
          activeRowId: rowId,
          selectedRowIds: [rowId],
          ...(staveId !== undefined ? { activeFaceId: staveId, activeStaveId: staveId } : {}),
          activeInspectorTab: tab,
          explicitFocusNonce: prev.explicitFocusNonce + 1,
        })),
      focusPartForEditing: target =>
        set(prev => ({
          activeRowId: target.rowId,
          selectedRowIds: [target.rowId],
          ...(target.faceId !== undefined
            ? { activeFaceId: target.faceId, activeStaveId: target.faceId }
            : {}),
          ...(target.tab
            ? {
                isInspectorOpen: true,
                activeInspectorTab: target.tab,
                explicitFocusNonce: prev.explicitFocusNonce + 1,
              }
            : {}),
          ...(target.viewMode ? { stage2DViewMode: target.viewMode } : {}),
          ...(target.viewport ? { activeViewport: target.viewport } : {}),
        })),
      setBottomDrawerOpen: open => set({ isBottomDrawerOpen: open }),
      toggleGrid: next => set(prev => ({ showGrid: next !== undefined ? next : !prev.showGrid })),
      setSnapToMm: snapMm => set({ snapToMm: snapMm > 0 ? snapMm : 1 }),

      addRow: (row, index) => {
        const prev = get().draft;
        const rows = [...prev.rows];
        const cleanRow = sanitizeFlatPanelDerivedFields(deepClone(row));
        if (index !== undefined && index >= 0 && index <= rows.length) {
          rows.splice(index, 0, cleanRow);
        } else {
          rows.push(cleanRow);
        }
        const renumbered = rows.map((r, idx) => ({ ...r, rowOrder: idx }));
        commitDraft('addRow', { ...prev, rows: renumbered }, true, cleanRow.studioRowId);
      },

      updateRow: (studioRowId, updater) => {
        const prev = get().draft;
        const idx = prev.rows.findIndex(r => r.studioRowId === studioRowId);
        if (idx < 0) return;
        const rows = [...prev.rows];
        const current = deepClone(rows[idx]!);
        const updated =
          typeof updater === 'function'
            ? updater(current)
            : {
                ...current,
                ...deepClone(updater),
                ...(updater.spec ? { spec: { ...current.spec, ...deepClone(updater.spec) } } : {}),
                ...(updater.options
                  ? { options: { ...(current.options ?? {}), ...deepClone(updater.options) } }
                  : {}),
              };
        rows[idx] = sanitizeFlatPanelDerivedFields(updated);
        commitDraft('updateRow', { ...prev, rows }, true);
      },

      updateRowsBulk: (rowIds, updater) => {
        const prev = get().draft;
        const targetSet = new Set(rowIds);
        if (targetSet.size === 0) return;
        const rows = prev.rows.map(r => {
          if (!targetSet.has(r.studioRowId)) return r;
          const current = deepClone(r);
          const updated =
            typeof updater === 'function'
              ? updater(current)
              : {
                  ...current,
                  ...deepClone(updater),
                  ...(updater.spec ? { spec: { ...current.spec, ...deepClone(updater.spec) } } : {}),
                  ...(updater.options
                    ? { options: { ...(current.options ?? {}), ...deepClone(updater.options) } }
                    : {}),
                };
          return sanitizeFlatPanelDerivedFields(updated);
        });
        commitDraft('updateRowsBulk', { ...prev, rows }, true);
      },

      deleteRows: rowIds => {
        const prev = get().draft;
        const delSet = new Set(rowIds);
        const remaining = prev.rows
          .filter(r => !delSet.has(r.studioRowId))
          .map((r, idx) => ({ ...r, rowOrder: idx }));
        commitDraft('deleteRows', { ...prev, rows: remaining }, true);
      },

      reorderRows: orderedRowIds => {
        const prev = get().draft;
        const byId = new Map(prev.rows.map(r => [r.studioRowId, r]));
        const ordered: StudioRow[] = [];
        for (const id of orderedRowIds) {
          const found = byId.get(id);
          if (found) {
            ordered.push({ ...found, rowOrder: ordered.length });
            byId.delete(id);
          }
        }
        for (const leftover of byId.values()) {
          ordered.push({ ...leftover, rowOrder: ordered.length });
        }
        commitDraft('reorderRows', { ...prev, rows: ordered }, true);
      },

      duplicateRow: (sourceStudioRowId, newStudioRowId) => {
        const prev = get().draft;
        const nextDraft = duplicateStudioRow(prev, sourceStudioRowId, newStudioRowId);
        const created = nextDraft.rows[nextDraft.rows.length - 1]!;
        commitDraft('duplicateRow', nextDraft, true, created.studioRowId);
        return created.studioRowId;
      },

      selectiveCopyRow: (sourceId, targetIds, scope) => {
        const prev = get().draft;
        const source = prev.rows.find(r => r.studioRowId === sourceId);
        if (!source) return;
        const targetSet = new Set(targetIds);
        const rows = prev.rows.map(r =>
          targetSet.has(r.studioRowId) && r.studioRowId !== sourceId
            ? applySelectiveCopyToRow(source, r, scope)
            : r,
        );
        commitDraft(`selectiveCopy:${scope}`, { ...prev, rows }, true);
      },

      updateProjectDefaults: patch => {
        const prev = get().draft;
        const nextDefaults: StudioProjectDefaults = {
          ...prev.projectDefaults,
          ...deepClone(patch),
          ...(patch.options
            ? { options: { ...(prev.projectDefaults.options ?? {}), ...deepClone(patch.options) } }
            : {}),
        };
        const rows = prev.rows.map(sanitizeFlatPanelDerivedFields);
        commitDraft('updateProjectDefaults', { ...prev, projectDefaults: nextDefaults, rows }, true);
      },

      updateWorkshopStandards: patch => {
        const prev = get().draft;
        const curStd = deepClone(prev.workshopStandards ?? initialWorkshopStandards());
        const nextStd =
          typeof patch === 'function' ? patch(curStd) : { ...curStd, ...deepClone(patch) };
        commitDraft('updateWorkshopStandards', { ...prev, workshopStandards: nextStd }, true);
      },

      updateFaceCanvas: (studioRowId, canvas, faceId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === studioRowId ? writeRowFaceCanvas(r, canvas, faceId) : r,
        );
        commitDraft('updateFaceCanvas', { ...prev, rows }, true);
      },

      updateZone: (studioRowId, zoneId, patch, faceId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== studioRowId) return r;
          const canvas = resolveRowFaceCanvas(r, faceId);
          if (!canvas) return r;
          const updated = updateZonesRecursive(canvas.zones, zoneId, patch);
          if (!updated.found) return r;
          return writeRowFaceCanvas(r, { ...canvas, zones: updated.zones }, faceId);
        });
        commitDraft('updateZone', { ...prev, rows }, true);
      },

      updatePolygonVertices: (studioRowId, vertices) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== studioRowId || r.kind !== 'COLUMN') return r;
          const sp = r.spec as StudioColumnRowSpec;
          return {
            ...r,
            spec: {
              ...sp,
              columnSpec: {
                ...(sp.columnSpec ?? {}),
                vertices: deepClone(vertices),
              },
            },
          };
        });
        commitDraft('updatePolygonVertices', { ...prev, rows }, true);
      },

      updateCurveGeometry: (studioRowId, arcPatch, arcIndex = 0) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== studioRowId || r.kind !== 'CURVE_ARCH') return r;
          const sp = r.spec as StudioCurveArchRowSpec;
          const curveSpec = deepClone((sp.curveArchSpec ?? {}) as Record<string, unknown>);
          const key = arcIndex === 1 && curveSpec.kind === 'DOUBLE_EDGE' ? 'secondArc' : 'arc';
          curveSpec[key] = {
            ...((curveSpec[key] as Record<string, unknown> | undefined) ?? {}),
            ...deepClone(arcPatch),
          };
          return {
            ...r,
            spec: {
              ...sp,
              curveArchSpec: curveSpec,
            },
          };
        });
        commitDraft('updateCurveGeometry', { ...prev, rows }, true);
      },

      previewQuickFix: (issue, fix) => {
        const prev = get();
        const effOrderId = prev.draft.orderId ?? orderId;
        const beforePlan = prev.compiledPlan;
        const nextDraft = applyQuickFixToDraft(prev.draft, issue, fix);
        const afterPlan = compileStudioDraftToOrderPlan(nextDraft, { orderId: effOrderId });
        const rowIdx = findRowIndexForIssue(prev.draft, issue);
        const targetRowId = rowIdx >= 0 ? prev.draft.rows[rowIdx]!.studioRowId : prev.activeRowId;
        const beforeRow =
          beforePlan.rows.find(r => r.studioRowId === targetRowId) ?? beforePlan.rows[0] ?? null;
        const afterRow =
          afterPlan.rows.find(r => r.studioRowId === targetRowId) ?? afterPlan.rows[0] ?? null;
        return {
          beforePlan,
          afterPlan,
          beforeRow,
          afterRow,
          changed: canonicalJsonStringify(prev.draft) !== canonicalJsonStringify(nextDraft),
        };
      },

      applyQuickFix: (issue, fix) => {
        const prev = get().draft;
        const nextDraft = applyQuickFixToDraft(prev, issue, fix);
        commitDraft(`quickFix:${issue.code}`, nextDraft, true);
      },

      applyTemplateSnapshot: (target, template, applyDimensions) => {
        const prev = get().draft;
        const frozenSnap: AppliedTemplateSnapshot = deepClone(template);
        const rowIdList = 'rowIds' in target ? target.rowIds : [target.rowId];
        const targetSet = new Set(rowIdList);
        const payload = deepClone(template.payloadSnapshot);

        const rows = prev.rows.map(r => {
          if (!targetSet.has(r.studioRowId)) return r;
          let updatedRow: StudioRow = {
            ...deepClone(r),
            appliedTemplateSnapshot: deepClone(frozenSnap),
          };
          if (template.category === 'FACE_CANVAS') {
            const canvasPayload = {
              ...(payload as unknown as FaceCanvas),
              appliedTemplateSnapshot: deepClone(frozenSnap),
            };
            updatedRow = writeRowFaceCanvas(updatedRow, canvasPayload, target.faceId);
          } else if (template.category === 'OPTION_BUNDLE') {
            updatedRow = {
              ...updatedRow,
              options: {
                ...(updatedRow.options ?? {}),
                ...(payload as Record<string, OptionValue<unknown>>),
              },
            };
          } else if (template.category === 'DOOR_STYLE') {
            if (updatedRow.kind === 'COLUMN' && target.faceId && (payload as { canvas?: FaceCanvas }).canvas) {
              const canvasPayload = {
                ...((payload as { canvas: FaceCanvas }).canvas),
                appliedTemplateSnapshot: deepClone(frozenSnap),
              };
              updatedRow = writeRowFaceCanvas(updatedRow, canvasPayload, target.faceId);
            } else {
              updatedRow = sanitizeFlatPanelDerivedFields({
                ...updatedRow,
                spec: {
                  ...updatedRow.spec,
                  ...payload,
                },
              });
            }
          } else if (template.category === 'COLUMN_PRESET' && updatedRow.kind === 'COLUMN') {
            updatedRow = applyParametricColumnTemplatePayload(
              updatedRow,
              payload,
              applyDimensions,
            );
            updatedRow.appliedTemplateSnapshot = deepClone(frozenSnap);
          } else if (template.category === 'CURVE_PRESET' && updatedRow.kind === 'CURVE_ARCH') {
            updatedRow = {
              ...updatedRow,
              spec: {
                ...updatedRow.spec,
                curveArchSpec: payload,
              },
            };
          }
          return updatedRow;
        });

        commitDraft(`applyTemplate:${template.code}`, { ...prev, rows }, true);
      },

      updateColumnStave: (rowId, staveId, updater) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves)) return r;
          const idx = colSpec.staves.findIndex(s => s.id === staveId);
          if (idx < 0) return r;
          colSpec.staves[idx] = updater(deepClone(colSpec.staves[idx]!));
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`updateStave:${staveId}`, { ...prev, rows }, true);
      },

      setColumnStaveCount: (rowId, count) => {
        const targetCount = Math.max(2, Math.min(12, Math.round(count)));
        const prev = get().draft;
        let nextStaveIds: string[] = [];
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as {
            staves?: StaveSpec[];
            closedLoop?: boolean;
            widthDistribution?: string;
            outerWidthMm?: number;
            heightMm?: number;
            thicknessMm?: number;
            [k: string]: unknown;
          };
          if (!Array.isArray(colSpec.staves) || colSpec.staves.length === 0) return r;

          const closedLoop = Boolean(colSpec.closedLoop);
          const baseHeight = Number(colSpec.heightMm ?? colSpec.staves[0]?.heightMm ?? 2400);
          const baseThick = Number(colSpec.thicknessMm ?? colSpec.staves[0]?.thicknessMm ?? 16);
          const avgWidth = Math.max(
            80,
            Math.round(
              colSpec.staves.reduce((s, st) => s + Number(st.widthMm ?? 200), 0) /
                Math.max(1, colSpec.staves.length),
            ),
          );

          let nextStaves: StaveSpec[] = colSpec.staves
            .slice(0, targetCount)
            .map(s => deepClone(s));

          const existingIds = new Set(nextStaves.map(s => s.id));
          while (nextStaves.length < targetCount) {
            let n = nextStaves.length + 1;
            while (existingIds.has(`stave-${n}`)) n += 1;
            const newId = `stave-${n}`;
            existingIds.add(newId);
            const prevLast = nextStaves[nextStaves.length - 1];
            nextStaves.push({
              id: newId,
              label: `لت ${n}`,
              quantity: 1,
              widthMm: avgWidth,
              heightMm: prevLast?.heightMm ?? baseHeight,
              thicknessMm: prevLast?.thicknessMm ?? baseThick,
              lockedWidth: false,
              role: 'VISIBLE_FACADE',
              jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
              miterEdges: {
                left: { kind: 'MITER_45', angleDeg: 45 },
                right: { kind: 'MITER_45', angleDeg: 45 },
              },
              ...(prevLast?.assemblyGroupId
                ? {
                    assemblyGroupId: prevLast.assemblyGroupId,
                    integrityMode: prevLast.integrityMode,
                    miterTiming: prevLast.miterTiming,
                  }
                : {}),
            });
          }

          nextStaves = nextStaves.map((st, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === nextStaves.length - 1;
            const nextSt = { ...st };
            if (isFirst && !closedLoop) {
              delete nextSt.jointToPrev;
              nextSt.miterEdges = {
                ...nextSt.miterEdges,
                left: nextSt.miterEdges.left ?? { kind: 'NONE', angleDeg: 0 },
                right:
                  nextStaves.length > 1
                    ? { kind: 'MITER_45', angleDeg: 45 }
                    : nextSt.miterEdges.right,
              };
            } else if (isLast && !closedLoop) {
              nextSt.miterEdges = {
                ...nextSt.miterEdges,
                left:
                  nextSt.miterEdges.left.kind === 'NONE'
                    ? { kind: 'MITER_45', angleDeg: 45 }
                    : nextSt.miterEdges.left,
                right: { kind: 'NONE', angleDeg: 0 },
              };
            } else {
              nextSt.miterEdges = {
                ...nextSt.miterEdges,
                left:
                  nextSt.miterEdges.left.kind === 'NONE'
                    ? { kind: 'MITER_45', angleDeg: 45 }
                    : nextSt.miterEdges.left,
                right:
                  nextSt.miterEdges.right.kind === 'NONE'
                    ? { kind: 'MITER_45', angleDeg: 45 }
                    : nextSt.miterEdges.right,
              };
            }
            return nextSt;
          });

          if (
            colSpec.widthDistribution === 'EQUAL_SPLIT' &&
            typeof colSpec.outerWidthMm === 'number' &&
            colSpec.outerWidthMm > 0
          ) {
            const lockedSum = nextStaves
              .filter(s => s.lockedWidth)
              .reduce((acc, s) => acc + s.widthMm, 0);
            const unlocked = nextStaves.filter(s => !s.lockedWidth);
            const rem = colSpec.outerWidthMm - lockedSum;
            if (unlocked.length > 0 && rem > 0) {
              const each = Math.max(40, Math.round((rem / unlocked.length) * 10) / 10);
              nextStaves = nextStaves.map(s => (s.lockedWidth ? s : { ...s, widthMm: each }));
            }
          }

          nextStaveIds = nextStaves.map(s => s.id);
          colSpec.staves = nextStaves;
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });

        commitDraft(`setStaveCount:${targetCount}`, { ...prev, rows }, true);
        if (nextStaveIds.length > 0) {
          const curActive = get().activeStaveId;
          if (!curActive || !nextStaveIds.includes(curActive)) {
            set({ activeStaveId: nextStaveIds[0]!, activeFaceId: nextStaveIds[0]! });
          }
        }
      },

      addColumnStave: rowId => {
        const prev = get().draft;
        const row = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'COLUMN');
        const staves = (
          (row?.spec as StudioColumnRowSpec | undefined)?.columnSpec as
            | { staves?: StaveSpec[] }
            | undefined
        )?.staves;
        if (!Array.isArray(staves) || staves.length === 0) return;
        get().setColumnStaveCount(rowId, staves.length + 1);
      },

      removeColumnStave: (rowId, staveId) => {
        const prev = get().draft;
        let fallbackActiveId: string | null = null;
        let removedActive = false;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as {
            staves?: StaveSpec[];
            closedLoop?: boolean;
            [k: string]: unknown;
          };
          if (!Array.isArray(colSpec.staves) || colSpec.staves.length <= 1) return r;
          const closedLoop = Boolean(colSpec.closedLoop);
          const filtered = colSpec.staves.filter(s => s.id !== staveId);
          if (filtered.length === colSpec.staves.length) return r;
          if (get().activeStaveId === staveId || get().activeFaceId === staveId) {
            removedActive = true;
          }
          const cleaned = filtered.map((st, idx) => {
            const copy = { ...st };
            if (idx === 0 && !closedLoop) {
              delete copy.jointToPrev;
            }
            if (idx === filtered.length - 1 && !closedLoop) {
              copy.miterEdges = {
                ...copy.miterEdges,
                right: { kind: 'NONE', angleDeg: 0 },
              };
            }
            return copy;
          });
          fallbackActiveId = cleaned[0]?.id ?? null;
          colSpec.staves = cleaned;
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`removeStave:${staveId}`, { ...prev, rows }, true);
        if (removedActive && fallbackActiveId) {
          set({ activeStaveId: fallbackActiveId, activeFaceId: fallbackActiveId });
        }
      },

      applyColumnChainForm: (rowId, form) => {
        const prev = get().draft;
        let firstStaveId: string | null = null;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as {
            staves?: StaveSpec[];
            form?: string;
            closedLoop?: boolean;
            generateBulkheads?: boolean;
            widthDistribution?: string;
            dimensionBasis?: string;
            outerWidthMm?: number;
            outerDepthMm?: number;
            heightMm?: number;
            thicknessMm?: number;
            [k: string]: unknown;
          };
          const existing = Array.isArray(colSpec.staves) ? colSpec.staves : [];
          if (existing.length === 0) return r;

          const baseHeight = Number(colSpec.heightMm ?? existing[0]?.heightMm ?? 2400);
          const baseThick = Number(colSpec.thicknessMm ?? existing[0]?.thicknessMm ?? 16);

          const mergeAt = (
            idx: number,
            overrides: {
              label: string;
              widthMm: number;
              angleDeg?: number;
              leftMiter: 'NONE' | 'MITER_45';
              rightMiter: 'NONE' | 'MITER_45';
            },
          ): StaveSpec => {
            const old = existing[idx];
            const id = old?.id ?? `stave-${idx + 1}`;
            const st: StaveSpec = {
              ...(old ? deepClone(old) : {}),
              id,
              label: overrides.label,
              quantity: 1,
              widthMm: overrides.widthMm,
              heightMm: old?.heightMm ?? baseHeight,
              thicknessMm: old?.thicknessMm ?? baseThick,
              role: old?.role ?? 'VISIBLE_FACADE',
              miterEdges: {
                left: {
                  kind: overrides.leftMiter,
                  angleDeg: overrides.leftMiter === 'MITER_45' ? 45 : 0,
                },
                right: {
                  kind: overrides.rightMiter,
                  angleDeg: overrides.rightMiter === 'MITER_45' ? 45 : 0,
                },
              },
            };
            if (overrides.angleDeg !== undefined) {
              st.jointToPrev = {
                kind: 'MITER',
                angleDeg: overrides.angleDeg,
                deductFrom: 'NEITHER',
              };
            } else {
              delete st.jointToPrev;
            }
            return st;
          };

          let nextStaves: StaveSpec[];
          if (form === 'L_2') {
            colSpec.form = 'L_2';
            colSpec.closedLoop = false;
            colSpec.generateBulkheads = false;
            colSpec.widthDistribution = 'MANUAL_WITH_LOCKS';
            nextStaves = [
              mergeAt(0, { label: 'لت ۱', widthMm: 300, leftMiter: 'NONE', rightMiter: 'MITER_45' }),
              mergeAt(1, { label: 'لت ۲', widthMm: 300, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'NONE' }),
            ];
          } else if (form === 'U_3') {
            colSpec.form = 'U_3';
            colSpec.closedLoop = false;
            colSpec.generateBulkheads = true;
            colSpec.widthDistribution = 'AUTO_FROM_FORM';
            colSpec.dimensionBasis = 'ASSEMBLY_OUTER';
            colSpec.outerWidthMm = 800;
            colSpec.outerDepthMm = 400;
            nextStaves = [
              mergeAt(0, { label: 'بغل چپ', widthMm: 400, leftMiter: 'NONE', rightMiter: 'MITER_45' }),
              mergeAt(1, { label: 'پیشانی', widthMm: 800, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'MITER_45' }),
              mergeAt(2, { label: 'بغل راست', widthMm: 400, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'NONE' }),
            ];
          } else if (form === 'BOX_4') {
            colSpec.form = 'BOX_4';
            colSpec.closedLoop = true;
            colSpec.generateBulkheads = true;
            colSpec.widthDistribution = 'EQUAL_SPLIT';
            colSpec.outerWidthMm = 300;
            colSpec.outerDepthMm = 300;
            nextStaves = [
              mergeAt(0, { label: 'وجه ۱', widthMm: 300, leftMiter: 'MITER_45', rightMiter: 'MITER_45' }),
              mergeAt(1, { label: 'وجه ۲', widthMm: 300, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'MITER_45' }),
              mergeAt(2, { label: 'وجه ۳', widthMm: 300, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'MITER_45' }),
              mergeAt(3, { label: 'وجه ۴', widthMm: 300, angleDeg: 90, leftMiter: 'MITER_45', rightMiter: 'MITER_45' }),
            ];
          } else if (form === 'LINEAR') {
            colSpec.form = 'CUSTOM';
            colSpec.closedLoop = false;
            colSpec.generateBulkheads = false;
            const targetCount = Math.max(2, existing.length);
            nextStaves = Array.from({ length: targetCount }, (_, i) =>
              mergeAt(i, {
                label: existing[i]?.label ?? `لت ${i + 1}`,
                widthMm: existing[i]?.widthMm ?? 200,
                ...(i > 0 ? { angleDeg: 0 } : {}),
                leftMiter: i === 0 ? 'NONE' : 'MITER_45',
                rightMiter: i === targetCount - 1 ? 'NONE' : 'MITER_45',
              }),
            );
          } else {
            // STEPPED_N (6-stave customer form)
            colSpec.form = 'STEPPED_N';
            colSpec.closedLoop = false;
            colSpec.generateBulkheads = false;
            colSpec.widthDistribution = 'MANUAL_WITH_LOCKS';
            const widths = [100, 150, 200, 200, 150, 100];
            const angles: Array<number | undefined> = [undefined, -90, 90, 0, 90, -90];
            nextStaves = widths.map((w, i) =>
              mergeAt(i, {
                label: `لت ${i + 1}`,
                widthMm: w,
                ...(angles[i] !== undefined ? { angleDeg: angles[i] } : {}),
                leftMiter: i === 0 ? 'NONE' : 'MITER_45',
                rightMiter: i === widths.length - 1 ? 'NONE' : 'MITER_45',
              }),
            );
          }

          firstStaveId = nextStaves[0]?.id ?? null;
          colSpec.staves = nextStaves;
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });

        commitDraft(`applyColumnForm:${form}`, { ...prev, rows }, true);
        if (firstStaveId) {
          set({ activeStaveId: firstStaveId, activeFaceId: firstStaveId });
        }
      },

      reorderColumnStave: (rowId, staveId, direction) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves) || colSpec.staves.length < 2) return r;
          const idx = colSpec.staves.findIndex(s => s.id === staveId);
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (idx < 0 || targetIdx < 0 || targetIdx >= colSpec.staves.length) return r;
          const copy = [...colSpec.staves];
          const [moved] = copy.splice(idx, 1);
          copy.splice(targetIdx, 0, moved!);
          colSpec.staves = copy.map((st, i) =>
            i === 0 && st.jointToPrev ? { ...st, jointToPrev: undefined } : st,
          );
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`reorderStave:${staveId}`, { ...prev, rows }, true);
      },

      duplicateColumnStave: (rowId, staveId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves)) return r;
          const idx = colSpec.staves.findIndex(s => s.id === staveId);
          if (idx < 0) return r;
          const src = deepClone(colSpec.staves[idx]!);
          const existingIds = new Set(colSpec.staves.map(s => s.id));
          let nextIdx = colSpec.staves.length + 1;
          while (existingIds.has(`stave-${nextIdx}`)) nextIdx += 1;
          const newId = `stave-${nextIdx}`;
          const dup: StaveSpec = {
            ...src,
            id: newId,
            label: `لت ${nextIdx}`,
            quantity: 1,
            jointToPrev: src.jointToPrev ?? { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
            ...(src.canvas ? { canvas: { ...deepClone(src.canvas), faceId: newId } } : {}),
          };
          const copy = [...colSpec.staves];
          copy.splice(idx + 1, 0, dup);
          colSpec.staves = copy;
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`duplicateStave:${staveId}`, { ...prev, rows }, true);
      },

      mirrorColumnStave: (rowId, staveId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves)) return r;
          const idx = colSpec.staves.findIndex(s => s.id === staveId);
          if (idx < 0) return r;
          const src = deepClone(colSpec.staves[idx]!);
          const nextMiterEdges = {
            ...src.miterEdges,
            left: src.miterEdges.right,
            right: src.miterEdges.left,
          };
          let nextCanvas = src.canvas;
          if (nextCanvas) {
            nextCanvas = {
              ...nextCanvas,
              margins: {
                ...nextCanvas.margins,
                left: nextCanvas.margins.right,
                right: nextCanvas.margins.left,
              },
              mirror: nextCanvas.mirror === 'X' ? 'NONE' : 'X',
            };
          }
          colSpec.staves[idx] = {
            ...src,
            miterEdges: nextMiterEdges,
            ...(nextCanvas ? { canvas: nextCanvas } : {}),
          };
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`mirrorStave:${staveId}`, { ...prev, rows }, true);
      },

      setStavesBatchGroup: (rowId, staveIds, mode, groupId = 'group-A') => {
        const prev = get().draft;
        const targetSet = new Set(staveIds);
        if (targetSet.size === 0) return;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves)) return r;
          colSpec.staves = colSpec.staves.map(s => {
            if (!targetSet.has(s.id)) return s;
            if (mode === 'SEPARATE') {
              return {
                ...s,
                assemblyGroupId: null,
                integrityMode: 'SEPARATE',
              };
            }
            return {
              ...s,
              assemblyGroupId: groupId,
              integrityMode: 'CONNECTED_TO_END',
              miterTiming: mode === 'MITER_AFTER_VENEER' ? 'AFTER_COATING' : 'BEFORE_COATING',
            };
          });
          sp.columnSpec = colSpec;
          if (mode === 'MITER_AFTER_VENEER') {
            sp.miterTiming = 'AFTER_COATING';
          }
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`groupStaves:${mode}`, { ...prev, rows }, true);
      },

      updateDirectMargins: (rowId, marginsPatch, faceId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          const existingCanvas = resolveRowFaceCanvas(r, faceId);
          const baseMargins = existingCanvas?.margins ?? { top: 0, bottom: 0, left: 0, right: 0 };
          const margins = {
            top: marginsPatch.top ?? baseMargins.top,
            bottom: marginsPatch.bottom ?? baseMargins.bottom,
            left: marginsPatch.left ?? baseMargins.left,
            right: marginsPatch.right ?? baseMargins.right,
          };
          const isSym =
            margins.top === margins.bottom &&
            margins.top === margins.left &&
            margins.top === margins.right;
          const nextCanvas: FaceCanvas = existingCanvas
            ? {
                ...deepClone(existingCanvas),
                margins: { ...margins },
                symmetric: isSym,
              }
            : {
                faceId: faceId ?? 'face-main',
                margins: { ...margins },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: isSym,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [
                  {
                    id: `zone-${faceId ?? 'main'}`,
                    size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
                    profile: 'SHAKER',
                    depthMm: 4,
                  },
                ],
              };
          let updated = writeRowFaceCanvas(r, nextCanvas, faceId ?? undefined);

          // Lockstep sync with surface.machiningOperations if present
          if (updated.kind === 'FLAT_PANEL') {
            const sp = deepClone(updated.spec as StudioFlatPanelSpec);
            if (sp.surface?.machiningOperations && Array.isArray(sp.surface.machiningOperations)) {
              sp.surface = {
                ...sp.surface,
                machiningOperations: sp.surface.machiningOperations.map(op =>
                  op.kind === 'DOOR_FRAME' || op.kind === 'FLUTED' || op.kind === 'KAF_TARASH'
                    ? { ...op, margins: { ...margins } }
                    : op,
                ),
              };
              updated = { ...updated, spec: sp as unknown as Record<string, unknown> };
            }
          } else if (updated.kind === 'COLUMN' && faceId) {
            const sp = deepClone(updated.spec as StudioColumnRowSpec);
            const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
            if (Array.isArray(colSpec.staves)) {
              colSpec.staves = colSpec.staves.map(s => {
                if (s.id !== faceId || !s.surface) return s;
                const surf = deepClone(s.surface) as Record<string, unknown>;
                if (Array.isArray(surf.machiningOperations)) {
                  surf.machiningOperations = (surf.machiningOperations as Array<Record<string, unknown>>).map(op =>
                    op.kind === 'DOOR_FRAME' || op.kind === 'FLUTED' || op.kind === 'KAF_TARASH'
                      ? { ...op, margins: { ...margins } }
                      : op,
                  );
                }
                return { ...s, surface: surf };
              });
              sp.columnSpec = colSpec;
              updated = { ...updated, spec: sp as unknown as Record<string, unknown> };
            }
          }
          return updated;
        });
        commitDraft('updateDirectMargins', { ...prev, rows }, true);
      },

      applyPlusChoobModelToRowOrStave: (rowId, doorModelCode, faceId) => {
        const door = getPlusChoobDoorByCode(doorModelCode);
        if (!door) return;
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (r.kind === 'FLAT_PANEL') {
            const sp = r.spec as StudioFlatPanelSpec;
            const canvas = buildFaceCanvasForPlusChoobModel(door, {
              faceId: sp.canvas?.faceId ?? 'face-0',
              thicknessMm: sp.thicknessMm ?? prev.projectDefaults.thicknessMm ?? 18,
              panelWidthMm: sp.widthMm ?? 450,
              panelHeightMm: sp.heightMm ?? 720,
            });
            const snap = buildAppliedTemplateSnapshotForPlusChoob(door, canvas);
            return {
              ...r,
              appliedTemplateSnapshot: snap,
              spec: {
                ...r.spec,
                canvas: { ...canvas, appliedTemplateSnapshot: snap },
                surface: {
                  ...(sp.surface ?? {}),
                  faceCanvas: { ...canvas, appliedTemplateSnapshot: snap },
                  appliedTemplateSnapshot: {
                    modelCode: door.code,
                    nameFa: door.titleFa,
                    category: 'DOOR_STYLE' as const,
                    appliedAtIso: snap.appliedAtIso,
                  },
                },
              },
              options: {
                ...(r.options ?? {}),
                'facade.doorModelCode': { state: 'VALUE' as const, value: door.code },
              },
            };
          }
          if (r.kind === 'COLUMN') {
            const sp = deepClone(r.spec as StudioColumnRowSpec);
            const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
            const targetFaceId = faceId ?? colSpec.staves?.[0]?.id ?? 'face-0';
            const targetStave = colSpec.staves?.find(s => s.id === targetFaceId);
            const canvas = buildFaceCanvasForPlusChoobModel(door, {
              faceId: targetFaceId,
              thicknessMm: targetStave?.thicknessMm ?? prev.projectDefaults.thicknessMm ?? 18,
              panelWidthMm: targetStave?.widthMm ?? 300,
              panelHeightMm: targetStave?.heightMm ?? 2400,
            });
            const snap = buildAppliedTemplateSnapshotForPlusChoob(door, canvas);
            const nextCanvas: FaceCanvas = { ...canvas, appliedTemplateSnapshot: snap };
            if (Array.isArray(colSpec.staves)) {
              colSpec.staves = colSpec.staves.map(s =>
                s.id === targetFaceId
                  ? {
                      ...s,
                      canvas: nextCanvas,
                      surface: {
                        ...(s.surface ?? {}),
                        faceCanvas: nextCanvas,
                        appliedTemplateSnapshot: snap,
                      },
                    }
                  : s,
              );
              sp.columnSpec = colSpec;
            }
            const prevOverrides = sp.faceOverrides ?? {};
            sp.faceOverrides = {
              ...prevOverrides,
              [targetFaceId]: {
                ...(prevOverrides[targetFaceId] ?? {}),
                faceId: targetFaceId,
                canvas: nextCanvas,
              },
            };
            return { ...r, spec: sp as unknown as Record<string, unknown> };
          }
          return r;
        });
        commitDraft(`applyPlusChoob:${doorModelCode}`, { ...prev, rows }, true);
      },

      updateSurfaceSpec: (rowId, faceId, updater) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId ? writeRowOrStaveSurface(r, faceId, updater) : r,
        );
        commitDraft('updateSurfaceSpec', { ...prev, rows }, true);
      },

      addSurfaceElement: (rowId, faceId, element) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => ({
                ...surf,
                surfaceElements: [...(surf.surfaceElements ?? []), deepClone(element)],
              }))
            : r,
        );
        commitDraft(`addSurfaceElement:${element.kind}`, { ...prev, rows }, true);
      },

      updateSurfaceElement: (rowId, faceId, elementId, patch) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => ({
                ...surf,
                surfaceElements: (surf.surfaceElements ?? []).map(el =>
                  el.id === elementId ? ({ ...el, ...deepClone(patch), id: el.id } as SurfaceElement) : el,
                ),
              }))
            : r,
        );
        commitDraft(`updateSurfaceElement:${elementId}`, { ...prev, rows }, true);
      },

      removeSurfaceElement: (rowId, faceId, elementId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => ({
                ...surf,
                surfaceElements: (surf.surfaceElements ?? []).filter(el => el.id !== elementId),
              }))
            : r,
        );
        commitDraft(`removeSurfaceElement:${elementId}`, { ...prev, rows }, true);
      },

      upsertMachiningOperation: (rowId, faceId, op) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => {
                const existing = surf.machiningOperations ?? [];
                const idx = existing.findIndex(item => item.id === op.id);
                const nextOps =
                  idx >= 0
                    ? existing.map((item, i) => (i === idx ? deepClone(op) : item))
                    : [...existing, deepClone(op)];
                return { ...surf, machiningOperations: nextOps };
              })
            : r,
        );
        commitDraft(`upsertMachiningOp:${op.kind}`, { ...prev, rows }, true);
      },

      removeMachiningOperation: (rowId, faceId, opId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => ({
                ...surf,
                machiningOperations: (surf.machiningOperations ?? []).filter(op => op.id !== opId),
              }))
            : r,
        );
        commitDraft(`removeMachiningOp:${opId}`, { ...prev, rows }, true);
      },

      upsertIndependentAccessory: (rowId, faceId, acc) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => {
                const existing = surf.independentAccessories ?? [];
                const idx = existing.findIndex(item => item.id === acc.id);
                const nextAcc =
                  idx >= 0
                    ? existing.map((item, i) => (i === idx ? deepClone(acc) : item))
                    : [...existing, deepClone(acc)];
                return { ...surf, independentAccessories: nextAcc };
              })
            : r,
        );
        commitDraft(`upsertAccessory:${acc.kind}`, { ...prev, rows }, true);
      },

      removeIndependentAccessory: (rowId, faceId, accId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowOrStaveSurface(r, faceId, surf => ({
                ...surf,
                independentAccessories: (surf.independentAccessories ?? []).filter(a => a.id !== accId),
              }))
            : r,
        );
        commitDraft(`removeAccessory:${accId}`, { ...prev, rows }, true);
      },

      updateCompositeSubItemTransform3D: (rowId, subItemId, patch) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COMPOSITE_PROJECT') return r;
          const sp = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          if (!Array.isArray(sp.subItems)) return r;
          sp.subItems = sp.subItems.map(sub =>
            sub.subItemId === subItemId
              ? {
                  ...sub,
                  transform3D: {
                    ...(sub.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 }),
                    ...deepClone(patch),
                  },
                }
              : sub,
          );
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`updateCompositeTransform3D:${subItemId}`, { ...prev, rows }, true);
      },

      runBatchCommand: (label, mutator) => {
        const prev = get().draft;
        const nextDraft = mutator(deepClone(prev));
        commitDraft(label, nextDraft, true);
      },

      undo: () => {
        const prev = get();
        if (prev.undoStack.length === 0) return false;
        const cmd = prev.undoStack[prev.undoStack.length - 1]!;
        const effOrderId = cmd.beforeDraft.orderId ?? orderId;
        const compiled = compileStudioDraftIncremental(
          cmd.beforeDraft,
          { orderId: effOrderId },
          cache,
        );
        set({
          draft: deepClone(cmd.beforeDraft),
          activeRowId: cmd.beforeActiveRowId,
          compiledPlan: compiled.plan,
          recomputedRowIds: compiled.recomputedRowIds,
          reusedRowIds: compiled.reusedRowIds,
          undoStack: prev.undoStack.slice(0, -1),
          redoStack: [...prev.redoStack, cmd].slice(-MAX_UNDO_STEPS),
        });
        return true;
      },

      redo: () => {
        const prev = get();
        if (prev.redoStack.length === 0) return false;
        const cmd = prev.redoStack[prev.redoStack.length - 1]!;
        const effOrderId = cmd.afterDraft.orderId ?? orderId;
        const compiled = compileStudioDraftIncremental(
          cmd.afterDraft,
          { orderId: effOrderId },
          cache,
        );
        set({
          draft: deepClone(cmd.afterDraft),
          activeRowId: cmd.afterActiveRowId,
          compiledPlan: compiled.plan,
          recomputedRowIds: compiled.recomputedRowIds,
          reusedRowIds: compiled.reusedRowIds,
          undoStack: [...prev.undoStack, cmd].slice(-MAX_UNDO_STEPS),
          redoStack: prev.redoStack.slice(0, -1),
        });
        return true;
      },

      canUndo: () => get().undoStack.length > 0,
      canRedo: () => get().redoStack.length > 0,

      getMixedSelectionState: (optionId, rowIds) => {
        const prev = get();
        const ids =
          rowIds && rowIds.length > 0
            ? rowIds
            : prev.selectedRowIds.length > 0
              ? prev.selectedRowIds
              : prev.activeRowId
                ? [prev.activeRowId]
                : [];
        const selected = prev.draft.rows.filter(r => ids.includes(r.studioRowId));
        if (selected.length === 0) {
          return { kind: 'UNIFORM', value: { state: 'INHERITED' } };
        }
        const values = selected.map(
          r => r.options?.[optionId] ?? ({ state: 'INHERITED' } as OptionValue<unknown>),
        );
        const signatures = new Set(values.map(v => canonicalJsonStringify(v)));
        if (signatures.size <= 1) {
          return { kind: 'UNIFORM', value: values[0]! };
        }
        return { kind: 'MIXED', distinctCount: signatures.size };
      },
    };
  });
}

export const useStudioStore = createStudioStore();
