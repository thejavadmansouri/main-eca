import { create } from 'zustand';
import { deletePieces } from './piece-delete';
import {
  boardPanelRole, boardPanelRoles,
  type AppliedTemplateSnapshot,
  type BackPanelConfig,
  type CanonicalOrderPlan,
  canonicalJsonStringify,
  columnChainSpecSchema,
  columnSpecSchema,
  type CompiledStudioRow,
  compileStudioDraftIncremental,
  compileStudioDraftToOrderPlan,
  type CompositeProjectSubItem,
  type CompositeSnapMode,
  computeCompositeSnapTransform,
  computeCompositeSubItemBoxes,
  createDefaultDesignLayers,
  createIncrementalCompileCache,
  curveArchSpecSchema,
  type DesignLayer,
  type DfmIssue,
  duplicateStudioRow,
  type EdgeCode,
  type FaceCanvas,
  faceCanvasSchema,
  type FaceFeatureOp,
  type FaceZone,
  type IncrementalCompileCache,
  type IndependentAccessory,
  initialWorkshopStandards,
  type MachiningOperation,
  type OptionValue,
  type ParametricAssemblySpec,
  parametricAssemblySpecSchema,
  type ParametricConstraint,
  type ParametricPart,
  type PartJointRelation,
  type PartVisibilityFlags,
  type PositiveVolumeOp,
  type ProjectSettingsV2,
  rectFilletedSpecSchema,
  resetToInherited,
  resolvePartOverrideConflict,
  solveParametricAssembly,
  type StaveSpec,
  type StaveSurfaceSpec,
  staveSurfaceSpecSchema,
  type StudioColumnFaceOverride,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  studioCompositeProjectSpecSchema,
  type StudioCurveArchRowSpec,
  type StudioDraft,
  type StudioRoomPlan,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
  studioRowSchema,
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
import { calibrateRoom } from './calibrate-room';
import { createKardoWorkshopStandards } from './studio-presets';
import {
  countHiddenSceneItems,
  findParametricPartForKey,
  resolveRowLayerId,
} from './scene-visibility';

export type StudioDisplayUnit = 'mm' | 'cm';
export type StudioLayoutMode = 'fast_80_20' | 'standard_60_40' | 'pro_30_70';

export interface ParametricPartEditPatch {
  label?: string;
  dimsMm?: Partial<{ widthMm: number; heightMm: number; thicknessMm: number }>;
  materialId?: string | null;
  materialType?: string | null;
  finish?: string | null;
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' | null;
  visibilityFlags?: Partial<PartVisibilityFlags>;
}
export type StudioActiveTool =
  | 'select'
  | 'pair_connect'
  | 'door'
  | 'drawer'
  | 'curve_arch'
  | 'column'
  | 'linear_trim'
  | 'face_canvas'
  | 'measure';

export type StudioPartRefKind =
  | 'PARAMETRIC_PART'
  | 'COLUMN_STAVE'
  | 'COMPOSITE_SUBITEM'
  | 'STANDALONE_ROW';

export interface StudioPartRef {
  rowId: string;
  partKey: string;
  partId: string | null;
  faceId: string | null;
  labelFa: string;
  kind: StudioPartRefKind;
}

export function isSameStudioPartRef(
  a: StudioPartRef | null | undefined,
  b: StudioPartRef | null | undefined,
): boolean {
  if (!a || !b) return false;
  if (a.rowId !== b.rowId || a.kind !== b.kind) return false;
  const keyA = a.partId ?? a.faceId ?? a.partKey;
  const keyB = b.partId ?? b.faceId ?? b.partKey;
  return keyA === keyB;
}

export function resolveAnchorPartRefFromState(state: {
  draft: StudioDraft;
  activeRowId: string | null;
  activeFaceId: string | null;
  activeStaveId: string | null;
}): StudioPartRef | null {
  const row =
    (state.activeRowId
      ? state.draft.rows.find(r => r.studioRowId === state.activeRowId)
      : undefined) ?? state.draft.rows[0];
  if (!row) return null;

  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const parts = Array.isArray(asm?.parts) ? asm.parts : [];
    if (parts.length === 0) return null;
    const addr = parseSubPartFaceAddress(state.activeFaceId);
    const matched =
      (addr.partId ? parts.find(p => p.partId === addr.partId) : undefined) ?? parts[0]!;
    return {
      rowId: row.studioRowId,
      partKey: matched.partKey,
      partId: matched.partId,
      faceId: `part:${matched.partId}:FRONT`,
      labelFa: matched.label || matched.partId,
      kind: 'PARAMETRIC_PART',
    };
  }

  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const staves = ((sp.columnSpec as { staves?: StaveSpec[] } | undefined)?.staves ?? []);
    if (staves.length > 0) {
      const targetId = state.activeStaveId ?? state.activeFaceId;
      const matched = (targetId ? staves.find(s => s.id === targetId) : undefined) ?? staves[0]!;
      return {
        rowId: row.studioRowId,
        partKey: `stave-${matched.id}`,
        partId: matched.id,
        faceId: matched.id,
        labelFa: matched.label || matched.id,
        kind: 'COLUMN_STAVE',
      };
    }
  }

  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const subs = Array.isArray(proj?.subItems) ? proj.subItems : [];
    if (subs.length > 0) {
      const addr = parseSubPartFaceAddress(state.activeFaceId);
      const targetSubId = addr.subItemId ?? state.activeFaceId;
      const matched =
        (targetSubId ? subs.find(s => s.subItemId === targetSubId) : undefined) ?? subs[0]!;
      return {
        rowId: row.studioRowId,
        partKey: matched.subItemId,
        partId: matched.subItemId,
        faceId: matched.subItemId,
        labelFa: matched.label || matched.subItemId,
        kind: 'COMPOSITE_SUBITEM',
      };
    }
  }

  return {
    rowId: row.studioRowId,
    partKey: row.kind === 'FLAT_PANEL' ? 'panel' : row.studioRowId,
    partId: row.studioRowId,
    faceId: null,
    labelFa: row.label || (boardPanelRole(row.spec) ? boardPanelRoles[boardPanelRole(row.spec)!].labelFa : 'قطعه'),
    kind: 'STANDALONE_ROW',
  };
}
export type StudioViewportMode = '2D' | '3D' | 'SPLIT';
export type StudioStage2DViewMode =
  | 'combined_3view'
  | 'blueprint'
  | 'unrolled'
  | 'seam_plan'
  | 'cnc_section';
export type StudioInspectorTabId =
  | 'selected_part'
  | 'composite_project'
  | 'volumes'
  | 'options'
  | 'face_canvas'
  | 'column_curve'
  | 'joints_constraints'
  | 'parametric_builder'
  | 'linear_trim'
  | 'dfm_revisions';
export type StudioBottomTabId = 'staves_tree' | 'bom_table' | 'layers_tree';
export type SelectiveCopyScope =
  | 'FRAME_ONLY'
  | 'FINISH_AND_COLOR'
  | 'CNC_OPS'
  | 'HARDWARE'
  | 'ALL_EXCEPT_DIMS'
  | 'ALL';

const clearedPieces = {
  activeFaceId:null, activeStaveId:null, activeSubItemId:null, activeEdgeCode:null,
  activeZoneId:null, selectedParts:[], selectedPartPair:null, pairAnchorPart:null,
  sceneIsolation:null, activeTool:'select' as const,
};

export interface StudioCommand {
  beforePieces?: Pick<StudioStoreState, keyof typeof clearedPieces>;
  label: string;
  beforeDraft: StudioDraft;
  afterDraft: StudioDraft;
  beforeActiveRowId: string | null;
  afterActiveRowId: string | null;
  beforeSelectedRowIds: string[];
  afterSelectedRowIds: string[];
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
  activeSubItemId: string | null;
  activeFaceId: string | null;
  activeStaveId: string | null;
  activeZoneId: string | null;
  activeEdgeCode: EdgeCode | null;
  lastValidParametricDraft: StudioDraft | null;
  lockBlockedMessage: string | null;
  compileSeq: number;
  displayUnit: StudioDisplayUnit;
  layoutMode: StudioLayoutMode;
  isFullscreen: boolean;
  activeTool: StudioActiveTool;
  activeViewport: StudioViewportMode;
  stage2DViewMode: StudioStage2DViewMode;
  activeInspectorTab: StudioInspectorTabId;
  activeBottomTab: StudioBottomTabId;
  isInspectorOpen: boolean;
  isShapeStudioOpen: boolean;
  explicitFocusNonce: number;
  isBottomDrawerOpen: boolean;
  showGrid: boolean;
  snapToMm: number;
  selectedPartPair: [StudioPartRef, StudioPartRef] | null;
  selectedParts: StudioPartRef[];
  pairAnchorPart: StudioPartRef | null;
  showLiveCollisions: boolean;
  /** Ephemeral (not saved) 3D/2D isolation: show only this part of this row. */
  sceneIsolation: { rowId: string; partKey: string } | null;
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
  setActiveSubItem: (subItemId: string | null) => void;
  setActiveFace: (faceId: string | null) => void;
  setActiveStave: (staveId: string | null) => void;
  setActiveZone: (zoneId: string | null) => void;
  setActiveEdge: (edge: EdgeCode | null) => void;
  setProjectTitle: (title: string) => void;
  setDisplayUnit: (unit: StudioDisplayUnit) => void;
  setLayoutMode: (mode: StudioLayoutMode) => void;
  toggleFullscreen: (next?: boolean) => void;
  setActiveTool: (tool: StudioActiveTool) => void;
  setActiveViewport: (viewport: StudioViewportMode) => void;
  setStage2DViewMode: (mode: StudioStage2DViewMode) => void;
  setActiveInspectorTab: (tab: StudioInspectorTabId) => void;
  setActiveBottomTab: (tab: StudioBottomTabId) => void;
  setInspectorOpen: (open: boolean) => void;
  setShapeStudioOpen: (open: boolean) => void;
  toggleShapeStudio: () => void;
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
  selectPartForPairing: (ref: StudioPartRef, anchorFallback?: StudioPartRef | null) => void;
  startPairConnectFromPart: (ref: StudioPartRef) => void;
  setSelectedPartPair: (pair: [StudioPartRef, StudioPartRef] | null) => void;
  setSelectedParts: (parts: StudioPartRef[]) => void;
  removePartFromSelection: (ref: StudioPartRef) => void;
  makePartSelectionAnchor: (ref: StudioPartRef) => void;
  swapSelectedPartPair: () => void;
  clearSelectedPartPair: () => void;
  setShowLiveCollisions: (show: boolean) => void;
  upsertParametricPairJoint: (rowId: string, joint: PartJointRelation) => boolean;
  upsertParametricPairConstraint: (rowId: string, constraint: ParametricConstraint) => void;

  calibrateRoom: (profile: import('@warehouse-os/wood-engine').RoomCalibration) => void;
  editProduction:(p:import('@warehouse-os/wood-engine').StudioProduction)=>void;
  editRoom: (plan: StudioRoomPlan, row?: StudioRow) => void;
  addRow: (row: StudioRow, index?: number) => void;
  updateRow: (studioRowId: string, updater: Partial<StudioRow> | ((row: StudioRow) => StudioRow)) => void;
  updateRowsBulk: (
    rowIds: string[],
    updater: Partial<StudioRow> | ((row: StudioRow) => StudioRow),
  ) => void;
  replaceBoardPanels: (sources: StudioRow[], results: StudioRow[], mode?: 'mount') => boolean;
  deleteSelection: (wholeRow?: boolean) => void;
  deleteRows: (rowIds: string[]) => void;
  reorderRows: (orderedRowIds: string[]) => void;
  duplicateRow: (sourceStudioRowId: string, newStudioRowId?: string) => string;
  selectiveCopyRow: (
    sourceId: string,
    targetIds: string[],
    scope: SelectiveCopyScope,
  ) => void;

  updateProjectDefaults: (patch: Partial<StudioProjectDefaults>) => void;
  updateProjectSettings: (patch: Partial<ProjectSettingsV2>) => void;
  updateWorkshopStandards: (
    patch: Partial<WorkshopStandards> | ((prev: WorkshopStandards) => WorkshopStandards),
  ) => void;
  upgradeWorkshopStandards: (nextStandards: WorkshopStandards) => void;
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
  addCompositeSubItem: (rowId: string, subItem: CompositeProjectSubItem) => void;
  removeCompositeSubItem: (rowId: string, subItemId: string) => void;
  duplicateCompositeSubItem: (rowId: string, subItemId: string) => void;
  updateCompositeSubItemSpec: (
    rowId: string,
    subItemId: string,
    updater: (sub: CompositeProjectSubItem) => CompositeProjectSubItem,
  ) => void;
  snapCompositeSubItem: (
    rowId: string,
    targetSubItemId: string,
    anchorSubItemId: string,
    mode: CompositeSnapMode,
  ) => void;
  mergeRowsIntoCompositeProject: (rowIds: string[], titleFa?: string) => string | null;
  upsertFaceFeature: (
    rowId: string,
    faceId: string | null | undefined,
    feature: FaceFeatureOp,
  ) => void;
  removeFaceFeature: (
    rowId: string,
    faceId: string | null | undefined,
    featureId: string,
  ) => void;
  upsertPositiveVolume: (
    rowId: string,
    faceId: string | null | undefined,
    volume: PositiveVolumeOp,
  ) => void;
  removePositiveVolume: (
    rowId: string,
    faceId: string | null | undefined,
    volumeId: string,
  ) => void;
  toggleVolumeItemHidden: (
    rowId: string,
    faceId: string | null | undefined,
    source: 'POSITIVE' | 'FEATURE' | 'MACHINING' | 'ELEMENT',
    itemId: string,
  ) => void;
  toggleVolumeItemLocked: (
    rowId: string,
    faceId: string | null | undefined,
    source: 'POSITIVE' | 'FEATURE' | 'MACHINING' | 'ELEMENT',
    itemId: string,
  ) => void;
  removeVolumeItem: (
    rowId: string,
    faceId: string | null | undefined,
    source: 'POSITIVE' | 'FEATURE' | 'MACHINING' | 'ELEMENT',
    itemId: string,
  ) => void;
  addDesignLayer: (layer: DesignLayer, rowId?: string | null) => void;
  renameDesignLayer: (layerId: string, labelFa: string, rowId?: string | null) => void;
  reorderDesignLayer: (layerId: string, direction: 'up' | 'down', rowId?: string | null) => void;
  deleteDesignLayer: (
    layerId: string,
    reassignToLayerId: string,
    rowId?: string | null,
  ) => { ok: boolean; errorFa?: string };
  updateDesignLayerFlags: (
    layerId: string,
    patch: Partial<Omit<DesignLayer, 'layerId'>>,
    rowId?: string | null,
  ) => void;
  toggleDesignLayerVisible: (
    layerId: string,
    visible: boolean,
    rowId?: string | null,
  ) => void;
  updateParametricAssembly: (
    rowId: string,
    updater: (spec: ParametricAssemblySpec) => ParametricAssemblySpec,
  ) => void;
  updateParametricPartJoint: (
    rowId: string,
    jointId: string,
    patch: Partial<PartJointRelation>,
  ) => void;
  addParametricPartJoint: (rowId: string, joint: PartJointRelation) => boolean;
  removeParametricPartJoint: (rowId: string, jointId: string) => boolean;
  updateParametricBackPanel: (rowId: string, backPanel: BackPanelConfig) => void;
  addParametricConstraint: (rowId: string, constraint: ParametricConstraint) => void;
  removeParametricConstraint: (rowId: string, constraintId: string) => void;
  recoverLastValidParametricState: () => boolean;
  resetParametricPartOverride: (
    rowId: string,
    partId: string,
    fieldKey?: string,
    action?: 'keep' | 'reset',
  ) => void;
  resetAllParametricPartOverrides: (rowId: string, partId: string) => void;
  updateParametricPart: (
    rowId: string,
    partId: string,
    patch: ParametricPartEditPatch,
  ) => boolean;
  togglePartLock: (rowId: string, partId: string, locked: boolean) => void;
  assignPartToLayer: (rowId: string, partId: string, layerId: string) => boolean;
  /** Eye for a whole row (display only, saved in the draft, never affects BOM). */
  setRowHiddenInScene: (rowId: string, hidden: boolean) => void;
  /** Lock for a whole row: blocks edits from grid, panel and 2D drag. */
  setRowLocked: (rowId: string, locked: boolean) => void;
  /** Eye for a single compiled part (parametric part flag, or `row.hiddenPartKeys`). */
  toggleScenePartHidden: (rowId: string, partKey: string, partId?: string | null) => void;
  /** Clears every eye (rows, parts, layers) in one undoable step. */
  showAllInScene: () => void;
  setSceneIsolation: (target: { rowId: string; partKey: string } | null) => void;
  notifyLockBlocked: (messageFa?: string) => void;
  clearLockBlockedMessage: () => void;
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

export interface ParsedSubPartAddress {
  subItemId: string | null;
  partId: string | null;
  faceKey: string | null;
}

export function parseSubPartFaceAddress(faceId?: string | null): ParsedSubPartAddress {
  if (!faceId) return { subItemId: null, partId: null, faceKey: null };
  if (faceId.startsWith('sub:')) {
    const rest = faceId.slice(4);
    const sep = rest.indexOf(':');
    if (sep >= 0) {
      return {
        subItemId: rest.slice(0, sep),
        partId: null,
        faceKey: rest.slice(sep + 1) || null,
      };
    }
    return { subItemId: rest, partId: null, faceKey: null };
  }
  if (faceId.startsWith('part:')) {
    const rest = faceId.slice(5);
    const sep = rest.indexOf(':');
    if (sep >= 0) {
      return {
        subItemId: null,
        partId: rest.slice(0, sep),
        faceKey: rest.slice(sep + 1) || 'FRONT',
      };
    }
    return { subItemId: null, partId: rest, faceKey: 'FRONT' };
  }
  return { subItemId: faceId, partId: faceId, faceKey: null };
}

const DEFAULT_LOCK_BLOCKED_FA =
  'ویرایش این قطعه یا لایه به دلیل فعال‌بودن قفل مسدود است. ابتدا قفل را از درخت ساختار پروژه باز کنید.';

function isExplicitRowLocked(draft: StudioDraft, rowId: string): boolean {
  const row = draft.rows.find(r => r.studioRowId === rowId);
  if (!row) return false;
  const rowLocked = Boolean(row.locked);
  const specObj = (row.spec ?? {}) as Record<string, unknown>;
  const specLocked = Boolean(specObj.locked);
  if (rowLocked || specLocked) return true;
  if (row.kind !== 'PARAMETRIC_ASSEMBLY') {
    const rowLayerId = resolveRowLayerId(row);
    if (rowLayerId && Array.isArray(draft.layers)) {
      const matchedLayer = draft.layers.find(l => l.layerId === rowLayerId);
      if (matchedLayer?.locked) return true;
    }
  }
  return false;
}

export function isPartOrLayerLocked(
  draft: StudioDraft,
  rowId: string,
  partId?: string | null,
): boolean {
  const row = draft.rows.find(r => r.studioRowId === rowId);
  if (!row) return false;
  const rowLocked = Boolean(row.locked);
  const specObj = (row.spec ?? {}) as Record<string, unknown>;
  const specLocked = Boolean(specObj.locked);

  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    // A locked row locks every part inside it.
    if (rowLocked || specLocked) return true;
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const layers =
      Array.isArray(asm?.layers) && asm.layers.length > 0
        ? asm.layers
        : Array.isArray(draft.layers) && draft.layers.length > 0
          ? draft.layers
          : [];
    const lockedLayerIds = new Set(layers.filter(l => l.locked).map(l => l.layerId));
    const parts = Array.isArray(asm?.parts) ? asm.parts : [];

    if (partId) {
      const addr = parseSubPartFaceAddress(partId);
      const lookupId = addr.partId ?? partId;
      const part = parts.find(
        p =>
          p.partId === lookupId ||
          p.partKey === lookupId ||
          Object.values(p.faces ?? {}).some(
            f => f?.faceId === partId || f?.canvas?.faceId === partId,
          ),
      );
      if (!part) return false;
      return Boolean(part.locked) || (part.layerId ? lockedLayerIds.has(part.layerId) : false);
    }

    if (parts.length > 0 && parts.some(p => Boolean(p.locked) || (p.layerId ? lockedLayerIds.has(p.layerId) : false))) {
      return true;
    }
    return false;
  }

  if (rowLocked || specLocked) return true;
  const rowLayerId = resolveRowLayerId(row);
  if (rowLayerId && Array.isArray(draft.layers)) {
    const matchedLayer = draft.layers.find(l => l.layerId === rowLayerId);
    if (matchedLayer?.locked) return true;
  }
  return false;
}

function findLockedChildChange(draft: StudioDraft, parent: StudioRow, updated: StudioRow): string | null {
  if (parent.kind !== 'COMPOSITE_PROJECT') return null;
  const before = (parent.spec as unknown as StudioCompositeProjectSpec).subItems ?? [];
  const after = (updated.spec as unknown as StudioCompositeProjectSpec).subItems ?? [];
  const byId = new Map(after.map(child => [child.subItemId, child]));
  for (const child of before) {
    const next = byId.get(child.subItemId);
    if (child.spec.locked && (!next || canonicalJsonStringify(child) !== canonicalJsonStringify(next))) {
      return child.label || child.subItemId;
    }
    if (child.kind !== 'PARAMETRIC_ASSEMBLY') continue;
    const label = findMutatedLockedPartLabel(
      { ...draft, rows: [{ ...parent, kind: child.kind, spec: child.spec }] },
      parent.studioRowId, child.spec as unknown as ParametricAssemblySpec,
      (next?.kind === child.kind ? next.spec : {}) as unknown as ParametricAssemblySpec,
    );
    if (label) return label;
  }
  return null;
}

function getPartStructuralSignature(part: ParametricPart): string {
  return canonicalJsonStringify({
    layerId: part.layerId,
    dimsMm: part.dimsMm,
    localTransformMm: part.localTransformMm,
    materialId: part.materialId,
    materialType: part.materialType,
    finish: part.finish,
    grainDirection: part.grainDirection,
    edgeBandsMm: part.edgeBandsMm,
    faces: part.faces,
    overrides: part.overrides,
  });
}

function findMutatedLockedPartLabel(
  draft: StudioDraft,
  rowId: string,
  prevAsm: ParametricAssemblySpec,
  nextAsm: ParametricAssemblySpec,
): string | null {
  const prevParts = Array.isArray(prevAsm.parts) ? prevAsm.parts : [];
  const nextPartById = new Map((Array.isArray(nextAsm.parts) ? nextAsm.parts : []).map(p => [p.partId, p]));
  for (const prevPart of prevParts) {
    if (!isPartOrLayerLocked(draft, rowId, prevPart.partId)) continue;
    const nextPart = nextPartById.get(prevPart.partId);
    if (!nextPart) {
      return prevPart.label || prevPart.partId;
    }
    if (getPartStructuralSignature(prevPart) !== getPartStructuralSignature(nextPart)) {
      return prevPart.label || prevPart.partId;
    }
  }
  return null;
}

function findCompositeSubItem(
  proj: StudioCompositeProjectSpec,
  faceId?: string | null,
): { subIndex: number; innerFaceId: string | null } | null {
  const subs = Array.isArray(proj.subItems) ? proj.subItems : [];
  if (subs.length === 0) return null;
  if (!faceId) {
    const firstFaceIdx = subs.findIndex(s => s.kind !== 'ACCESSORY');
    return firstFaceIdx >= 0 ? { subIndex: firstFaceIdx, innerFaceId: null } : null;
  }
  const addr = parseSubPartFaceAddress(faceId);
  if (addr.subItemId) {
    const exactIdx = subs.findIndex(s => s.subItemId === addr.subItemId);
    if (exactIdx >= 0) {
      return { subIndex: exactIdx, innerFaceId: addr.faceKey };
    }
  }
  for (let i = 0; i < subs.length; i++) {
    const s = subs[i]!;
    if (s.kind === 'ACCESSORY') continue;
    const childRow = {
      studioRowId: s.subItemId,
      quantity: 1,
      kind: s.kind,
      spec: s.spec,
    } as StudioRow;
    const inner = resolveRowFaceCanvas(childRow, faceId);
    if (inner) return { subIndex: i, innerFaceId: faceId };
    if (s.kind === 'COLUMN') {
      const staves = ((s.spec as StudioColumnRowSpec)?.columnSpec as { staves?: StaveSpec[] } | undefined)?.staves;
      if (staves?.some(st => st.id === faceId)) {
        return { subIndex: i, innerFaceId: faceId };
      }
    }
  }
  return null;
}

function findParametricPartAndFace(
  asm: ParametricAssemblySpec,
  faceId?: string | null,
): { partIndex: number; faceKey: string } | null {
  const parts = Array.isArray(asm.parts) ? asm.parts : [];
  if (parts.length === 0) return null;
  if (!faceId) {
    return { partIndex: 0, faceKey: 'FRONT' };
  }
  const addr = parseSubPartFaceAddress(faceId);
  if (addr.partId) {
    const idx = parts.findIndex(p => p.partId === addr.partId || p.partKey === addr.partId);
    if (idx >= 0) {
      return { partIndex: idx, faceKey: addr.faceKey ?? 'FRONT' };
    }
  }
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    for (const [k, faceSpec] of Object.entries(part.faces ?? {})) {
      if (faceSpec?.faceId === faceId || faceSpec?.canvas?.faceId === faceId || `${part.partId}__${k}` === faceId) {
        return { partIndex: i, faceKey: k };
      }
    }
  }
  return null;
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
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const match = findCompositeSubItem(proj, faceId);
    if (!match) return null;
    const sub = proj.subItems[match.subIndex]!;
    if (sub.kind === 'ACCESSORY') return null;
    const childRow = {
      studioRowId: sub.subItemId,
      quantity: 1,
      kind: sub.kind,
      spec: sub.spec,
    } as StudioRow;
    const resolved = resolveRowFaceCanvas(childRow, match.innerFaceId);
    if (resolved) return resolved;
    const sp = sub.spec as Record<string, unknown>;
    const surf = sp.surface as StaveSurfaceSpec | undefined;
    if (surf?.faceCanvas) return surf.faceCanvas as FaceCanvas;
    return null;
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const match = findParametricPartAndFace(asm, faceId);
    if (!match) return null;
    const part = asm.parts[match.partIndex]!;
    const faceSpec = part.faces?.[match.faceKey];
    if (faceSpec?.canvas) return faceSpec.canvas as FaceCanvas;
    if (faceSpec?.surface && (faceSpec.surface as StaveSurfaceSpec).faceCanvas) {
      return (faceSpec.surface as StaveSurfaceSpec).faceCanvas as FaceCanvas;
    }
    return null;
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

export function writeRowFaceCanvas(row: StudioRow, canvas: FaceCanvas, faceId?: string): StudioRow {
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
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = deepClone(row.spec as unknown as StudioCompositeProjectSpec);
    const match = findCompositeSubItem(proj, faceId ?? clonedCanvas.faceId);
    if (!match) return row;
    const sub = proj.subItems[match.subIndex]!;
    if (sub.kind === 'ACCESSORY') return row;
    const childRow: StudioRow = {
      studioRowId: sub.subItemId,
      quantity: 1,
      kind: sub.kind,
      spec: sub.spec,
    } as StudioRow;
    const nextFaceForChild = match.innerFaceId ?? (sub.kind === 'FLAT_PANEL' ? sub.subItemId : undefined);
    const nextCanvasForChild: FaceCanvas = {
      ...clonedCanvas,
      faceId: nextFaceForChild ?? clonedCanvas.faceId ?? sub.subItemId,
    };
    const updatedChild = writeRowFaceCanvas(childRow, nextCanvasForChild, nextFaceForChild);
    proj.subItems[match.subIndex] = {
      ...sub,
      spec: updatedChild.spec,
    };
    return {
      ...row,
      spec: proj as unknown as Record<string, unknown>,
    };
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = deepClone(row.spec as unknown as ParametricAssemblySpec);
    const match = findParametricPartAndFace(asm, faceId ?? clonedCanvas.faceId);
    if (!match) return row;
    const part = asm.parts[match.partIndex]!;
    const existingFace = part.faces?.[match.faceKey];
    const resolvedFaceId = existingFace?.faceId ?? match.faceKey;
    const nextCanvas: FaceCanvas = {
      ...clonedCanvas,
      faceId: resolvedFaceId,
    };
    asm.parts[match.partIndex] = {
      ...part,
      faces: {
        ...(part.faces ?? {}),
        [match.faceKey]: {
          ...(existingFace ?? {}),
          faceId: resolvedFaceId,
          canvas: nextCanvas as unknown as FaceCanvas,
        },
      },
    };
    return {
      ...row,
      spec: asm as unknown as Record<string, unknown>,
    };
  }
  if (row.kind === 'LINEAR_TRIM') {
    return row;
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
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const match = findCompositeSubItem(proj, faceId);
    if (!match) return null;
    const sub = proj.subItems[match.subIndex]!;
    if (sub.kind === 'ACCESSORY') return null;
    const childRow = {
      studioRowId: sub.subItemId,
      quantity: 1,
      kind: sub.kind,
      spec: sub.spec,
    } as StudioRow;
    return resolveRowOrStaveSurface(childRow, match.innerFaceId);
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const match = findParametricPartAndFace(asm, faceId);
    if (!match) return null;
    const part = asm.parts[match.partIndex]!;
    const faceSpec = part.faces?.[match.faceKey];
    if (faceSpec?.surface) return deepClone(faceSpec.surface as StaveSurfaceSpec);
    return null;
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
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = deepClone(row.spec as unknown as StudioCompositeProjectSpec);
    const match = findCompositeSubItem(proj, faceId);
    if (!match) return row;
    const sub = proj.subItems[match.subIndex]!;
    if (sub.kind === 'ACCESSORY') return row;
    const childRow = {
      studioRowId: sub.subItemId,
      quantity: 1,
      kind: sub.kind,
      spec: sub.spec,
    } as StudioRow;
    const updatedChild = writeRowOrStaveSurface(childRow, match.innerFaceId, updater);
    proj.subItems[match.subIndex] = {
      ...sub,
      spec: updatedChild.spec,
    };
    return {
      ...row,
      spec: proj as unknown as Record<string, unknown>,
    };
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = deepClone(row.spec as unknown as ParametricAssemblySpec);
    const match = findParametricPartAndFace(asm, faceId);
    if (!match) return row;
    const part = asm.parts[match.partIndex]!;
    const existingFace = part.faces?.[match.faceKey];
    const prevSurf = (existingFace?.surface ?? {}) as StaveSurfaceSpec;
    const nextSurf = deepClone(updater(deepClone(prevSurf)));
    asm.parts[match.partIndex] = {
      ...part,
      faces: {
        ...(part.faces ?? {}),
        [match.faceKey]: {
          ...(existingFace ?? { faceId: match.faceKey }),
          faceId: existingFace?.faceId ?? match.faceKey,
          surface: nextSurf as unknown as Record<string, unknown>,
        },
      },
    };
    return {
      ...row,
      spec: asm as unknown as Record<string, unknown>,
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

export function resolveRowFaceFeatures(
  row: StudioRow,
  faceId?: string | null,
): FaceFeatureOp[] {
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const match = findParametricPartAndFace(asm, faceId);
    if (!match) return [];
    const part = asm.parts[match.partIndex]!;
    const faceSpec = part.faces?.[match.faceKey];
    const direct = Array.isArray(faceSpec?.features)
      ? (faceSpec.features as unknown as FaceFeatureOp[])
      : [];
    if (direct.length > 0) return deepClone(direct);
    const surfFeatures = (faceSpec?.surface as { faceFeatures?: FaceFeatureOp[] } | undefined)?.faceFeatures;
    return Array.isArray(surfFeatures) ? deepClone(surfFeatures) : [];
  }
  const surf = resolveRowOrStaveSurface(row, faceId) as
    | (StaveSurfaceSpec & { faceFeatures?: FaceFeatureOp[] })
    | null;
  return Array.isArray(surf?.faceFeatures) ? deepClone(surf.faceFeatures) : [];
}

export function writeRowFaceFeatures(
  row: StudioRow,
  faceId: string | null | undefined,
  updater: (prev: FaceFeatureOp[]) => FaceFeatureOp[],
): StudioRow {
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = deepClone(row.spec as unknown as ParametricAssemblySpec);
    const match = findParametricPartAndFace(asm, faceId);
    if (!match) return row;
    const part = asm.parts[match.partIndex]!;
    const existingFace = part.faces?.[match.faceKey];
    const prevFeatures = Array.isArray(existingFace?.features)
      ? (existingFace.features as unknown as FaceFeatureOp[])
      : [];
    const nextFeatures = deepClone(updater(deepClone(prevFeatures)));
    const prevSurf = (existingFace?.surface ?? {}) as Record<string, unknown>;
    asm.parts[match.partIndex] = {
      ...part,
      faces: {
        ...(part.faces ?? {}),
        [match.faceKey]: {
          ...(existingFace ?? { faceId: match.faceKey }),
          faceId: existingFace?.faceId ?? match.faceKey,
          features: nextFeatures as unknown as Array<Record<string, unknown>>,
          surface: { ...prevSurf, faceFeatures: nextFeatures },
        },
      },
    };
    return { ...row, spec: asm as unknown as Record<string, unknown> };
  }
  return writeRowOrStaveSurface(row, faceId, surf => {
    const surfWithFeatures = surf as StaveSurfaceSpec & { faceFeatures?: FaceFeatureOp[] };
    const prevFeatures = Array.isArray(surfWithFeatures.faceFeatures)
      ? surfWithFeatures.faceFeatures
      : [];
    const nextFeatures = deepClone(updater(deepClone(prevFeatures)));
    return {
      ...surf,
      faceFeatures: nextFeatures,
    } as StaveSurfaceSpec;
  });
}

export function resolveRowPositiveVolumes(
  row: StudioRow,
  faceId?: string | null,
): PositiveVolumeOp[] {
  const surf = resolveRowOrStaveSurface(row, faceId);
  return Array.isArray(surf?.positiveVolumes) ? deepClone(surf.positiveVolumes) : [];
}

export function writeRowPositiveVolumes(
  row: StudioRow,
  faceId: string | null | undefined,
  updater: (prev: PositiveVolumeOp[]) => PositiveVolumeOp[],
): StudioRow {
  return writeRowOrStaveSurface(row, faceId, surf => {
    const prevList = Array.isArray(surf.positiveVolumes) ? surf.positiveVolumes : [];
    const nextList = deepClone(updater(deepClone(prevList)));
    return {
      ...surf,
      positiveVolumes: nextList,
    };
  });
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

const STRAY_FLAT_KEYS_ON_PARAMETRIC = [
  'thicknessMm',
  'frontGrooveDepthMm',
  'widthMm',
  'heightMm',
  'hingeSide',
  'hingeCount',
  'hasHingeCup',
] as const;

export function sanitizeParametricAssemblySpec(row: StudioRow): StudioRow {
  if (row.kind !== 'PARAMETRIC_ASSEMBLY') return row;
  const sp = row.spec as Record<string, unknown> | undefined;
  if (!sp || typeof sp !== 'object') return row;
  let dirty = false;
  for (const key of STRAY_FLAT_KEYS_ON_PARAMETRIC) {
    if (key in sp) {
      dirty = true;
      break;
    }
  }
  if (!dirty) return row;
  const cleanSpec: Record<string, unknown> = { ...sp };
  for (const key of STRAY_FLAT_KEYS_ON_PARAMETRIC) {
    delete cleanSpec[key];
  }
  return { ...row, spec: cleanSpec };
}

function sanitizeDraftRows(draft: StudioDraft): StudioDraft {
  let changed = false;
  const nextRows = draft.rows.map((r) => {
    const cleaned = sanitizeParametricAssemblySpec(r);
    if (cleaned !== r) changed = true;
    return cleaned;
  });
  return changed ? { ...draft, rows: nextRows } : draft;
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

  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    if (issue.code === 'PARAMETRIC_INVALID_SPEC') {
      draft.rows[rowIdx] = sanitizeParametricAssemblySpec(row);
      return draft;
    }
    const anchorPartId = issue.anchor.partId;
    const parts = Array.isArray(sp.parts)
      ? (sp.parts as Array<Record<string, unknown>>)
      : [];
    const targetPart = anchorPartId
      ? parts.find((p) => {
          const pid = typeof p.partId === 'string' ? p.partId : '';
          return pid.length > 0 && (anchorPartId === pid || anchorPartId.endsWith(`/${pid}`));
        })
      : undefined;
    if (targetPart) {
      if (field === 'thicknessMm' && typeof fix.value === 'number' && fix.value > 0) {
        const dims = (targetPart.dimsMm ?? {}) as Record<string, unknown>;
        targetPart.dimsMm = { ...dims, thicknessMm: fix.value };
        const pKey = typeof targetPart.partKey === 'string' ? targetPart.partKey : '';
        if (pKey.startsWith('stemware-') && sp.furnitureConfig && typeof sp.furnitureConfig === 'object') {
          const fc = sp.furnitureConfig as { stemwareRacks?: Array<Record<string, unknown>> };
          const rackId = pKey.slice('stemware-'.length);
          const rack = fc.stemwareRacks?.find((r) => r.id === rackId);
          if (rack) rack.heightMm = fix.value;
        }
      } else if (field === 'materialId' && typeof fix.value === 'string') {
        targetPart.materialId = fix.value;
      }
    }
    draft.rows[rowIdx] = sanitizeParametricAssemblySpec(row);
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
  const startDraft = sanitizeDraftRows(deepClone(initialDraft ?? createDefaultStudioDraft(initialOrderId)));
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
      // Structural sharing: store actions clone only the modified row/branch, avoiding 100-row deepClone overhead (E09).
      const nextDraft: StudioDraft = {
        ...nextDraftRaw,
        rows: [...nextDraftRaw.rows],
      };
      // Deleting a row from any editor must remove the placement in the same undo step.
      if(nextDraft.roomPlan){
        const ids=new Set(nextDraft.rows.map(r=>r.studioRowId));
        const placements=nextDraft.roomPlan.placements.filter(p=>ids.has(p.rowId));
        if(placements.length!==nextDraft.roomPlan.placements.length)
          nextDraft.roomPlan={...nextDraft.roomPlan,placements};
      }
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
          beforeSelectedRowIds: [...prev.selectedRowIds],
          ...(label === 'deleteSelection' ? {beforePieces: {
            activeFaceId:prev.activeFaceId, activeStaveId:prev.activeStaveId, activeSubItemId:prev.activeSubItemId,
            activeEdgeCode:prev.activeEdgeCode, activeZoneId:prev.activeZoneId, activeTool:prev.activeTool,
            selectedParts:prev.selectedParts, selectedPartPair:prev.selectedPartPair, pairAnchorPart:prev.pairAnchorPart,
            sceneIsolation:prev.sceneIsolation,
          }} : {}),
          afterSelectedRowIds: label === 'deleteSelection' ? [] : resolvedActiveRowId && (label === 'addRow' || label === 'combinePanels')
            ? [resolvedActiveRowId] : resolvedSelectedIds,
        };
        nextUndoStack = [...prev.undoStack, cmd];
        if (nextUndoStack.length > MAX_UNDO_STEPS) {
          nextUndoStack = nextUndoStack.slice(nextUndoStack.length - MAX_UNDO_STEPS);
        }
        nextRedoStack = [];
      }

      const hasConstraintBlock = (compiled.plan.dfm.issues ?? []).some(
        iss =>
          iss.severity === 'BLOCKED' &&
          (iss.code === 'CONSTRAINT_CONFLICT' ||
            iss.code === 'CONSTRAINT_CYCLE' ||
            iss.code === 'LOCK_CONFLICT' ||
            iss.code === 'PART_COLLISION' ||
            iss.code === 'NEGATIVE_OR_ZERO_DIMENSION' ||
            iss.code === 'MISSING_REFERENCE_PART' ||
            iss.code === 'JOINT_CONFLICT'),
      );

      set({
        draft: nextDraft,
        activeRowId: resolvedActiveRowId,
        selectedRowIds: label === 'deleteSelection' ? [] : resolvedSelectedIds,
        ...(label === 'deleteSelection' ? clearedPieces : {}),
        compiledPlan: compiled.plan,
        recomputedRowIds: compiled.recomputedRowIds,
        reusedRowIds: compiled.reusedRowIds,
        compileSeq: prev.compileSeq + 1,
        lockBlockedMessage: null,
        ...(hasConstraintBlock ? {} : { lastValidParametricDraft: nextDraft }),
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
      activeSubItemId: null,
      activeFaceId: null,
      activeStaveId: null,
      activeZoneId: null,
      activeEdgeCode: null,
      lastValidParametricDraft: startDraft,
      lockBlockedMessage: null,
      compileSeq: 1,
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
      isShapeStudioOpen: false,
      explicitFocusNonce: 0,
      isBottomDrawerOpen: true,
      showGrid: true,
      snapToMm: 1,
      selectedPartPair: null,
      selectedParts: [],
      pairAnchorPart: null,
      showLiveCollisions: true,
      sceneIsolation: null,
      compiledPlan: initialCompiled.plan,
      recomputedRowIds: initialCompiled.recomputedRowIds,
      reusedRowIds: initialCompiled.reusedRowIds,
      undoStack: [],
      redoStack: [],

      loadDraft: (nextDraftInput, recoveryPatch) => {
        const nextDraft = sanitizeDraftRows(deepClone(nextDraftInput));
        const effOrderId = nextDraft.orderId ?? orderId;
        cache.entries.clear();
        const compiled = compileStudioDraftIncremental(nextDraft, { orderId: effOrderId }, cache);
        const firstKind = nextDraft.rows[0]?.kind;
        set(prev => ({
          draft: nextDraft,
          recovery: recoveryPatch ? { ...prev.recovery, ...recoveryPatch } : prev.recovery,
          activeRowId: nextDraft.rows[0]?.studioRowId ?? null,
          selectedRowIds: [],
          activeSubItemId: null,
          activeFaceId: null,
          activeStaveId: null,
          activeZoneId: null,
          activeEdgeCode: null,
          lastValidParametricDraft: nextDraft,
          lockBlockedMessage: null,
          selectedPartPair: null,
          selectedParts: [],
          pairAnchorPart: null,
          sceneIsolation: null,
          compileSeq: prev.compileSeq + 1,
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
      isShapeStudioOpen: false,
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

      setActiveRow: rowId =>
        set(prev => ({
          activeRowId: rowId,
          activeSubItemId: null,
          ...(rowId !== prev.activeRowId
            ? { activeFaceId: null, activeStaveId: null, activeEdgeCode: null }
            : {}),
        })),
      setSelectedRows: rowIds => set({ selectedRowIds: Array.from(new Set(rowIds)) }),
      setActiveSubItem: subItemId => set({ activeSubItemId: subItemId, activeFaceId:null, activeStaveId:null }),
      setActiveFace: faceId => {
        const addr = parseSubPartFaceAddress(faceId);
        set({
          activeFaceId: faceId,
          activeStaveId: faceId,
          activeSubItemId: addr.subItemId ?? addr.partId,
        });
      },
      setActiveStave: staveId => set({ activeStaveId: staveId, activeFaceId: staveId }),
      setActiveZone: zoneId => set({ activeZoneId: zoneId }),
      setActiveEdge: edge => set({ activeEdgeCode: edge }),
      setProjectTitle: title => {
        const trimmed = title.trim();
        if (!trimmed) return;
        const prev = get().draft;
        commitDraft('setProjectTitle', { ...prev, projectTitle: trimmed }, false);
      },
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
      setShapeStudioOpen: open => set({ isShapeStudioOpen: open }),
      toggleShapeStudio: () => set(s => ({ isShapeStudioOpen: !s.isShapeStudioOpen })),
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
            ? {
                activeFaceId: target.faceId,
                activeStaveId: target.faceId,
                activeSubItemId: null,
                ...(prev.activeRowId !== target.rowId || prev.activeFaceId !== target.faceId
                  ? { activeZoneId: null, activeEdgeCode: null }
                  : {}),
              }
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
      selectPartForPairing: (ref, anchorFallback) =>
        set(prev => {
          const currentList: StudioPartRef[] =
            prev.selectedParts.length >= 2
              ? prev.selectedParts
              : prev.selectedPartPair
                ? [prev.selectedPartPair[0], prev.selectedPartPair[1]]
                : [];
          if (currentList.length >= 2) {
            const existingIdx = currentList.findIndex(item => isSameStudioPartRef(item, ref));
            if (existingIdx >= 0) {
              const remaining = currentList.filter((_, idx) => idx !== existingIdx);
              if (remaining.length >= 2) {
                return {
                  selectedParts: remaining,
                  selectedPartPair: [remaining[0]!, remaining[1]!],
                  pairAnchorPart: null,
                };
              }
              return {
                selectedParts: [],
                selectedPartPair: null,
                pairAnchorPart: remaining[0] ?? null,
              };
            }
            const next = [...currentList, ref];
            return {
              selectedParts: next,
              selectedPartPair: [next[0]!, next[1]!],
              pairAnchorPart: null,
              ...(prev.activeTool === 'pair_connect' ? { activeTool: 'select' as const } : {}),
            };
          }
          const anchor =
            prev.pairAnchorPart ?? anchorFallback ?? resolveAnchorPartRefFromState(prev);
          if (anchor && !isSameStudioPartRef(anchor, ref)) {
            const next = [anchor, ref];
            return {
              selectedParts: next,
              selectedPartPair: [anchor, ref],
              pairAnchorPart: null,
              ...(prev.activeTool === 'pair_connect' ? { activeTool: 'select' as const } : {}),
            };
          }
          return { pairAnchorPart: ref, selectedPartPair: null, selectedParts: [] };
        }),
      startPairConnectFromPart: ref =>
        set({
          pairAnchorPart: ref,
          selectedPartPair: null,
          selectedParts: [],
          activeTool: 'pair_connect',
        }),
      setSelectedPartPair: pair =>
        set({
          selectedPartPair: pair,
          selectedParts: pair ? [pair[0], pair[1]] : [],
          pairAnchorPart: null,
        }),
      setSelectedParts: parts =>
        set(() => {
          const deduped: StudioPartRef[] = [];
          for (const p of parts) {
            if (!deduped.some(existing => isSameStudioPartRef(existing, p))) {
              deduped.push(p);
            }
          }
          if (deduped.length >= 2) {
            return {
              selectedParts: deduped,
              selectedPartPair: [deduped[0]!, deduped[1]!],
              pairAnchorPart: null,
            };
          }
          return {
            selectedParts: [],
            selectedPartPair: null,
            pairAnchorPart: deduped[0] ?? null,
          };
        }),
      removePartFromSelection: ref =>
        set(prev => {
          const currentList: StudioPartRef[] =
            prev.selectedParts.length >= 2
              ? prev.selectedParts
              : prev.selectedPartPair
                ? [prev.selectedPartPair[0], prev.selectedPartPair[1]]
                : [];
          if (currentList.length >= 2) {
            const remaining = currentList.filter(item => !isSameStudioPartRef(item, ref));
            if (remaining.length >= 2) {
              return {
                selectedParts: remaining,
                selectedPartPair: [remaining[0]!, remaining[1]!],
                pairAnchorPart: null,
              };
            }
            return {
              selectedParts: [],
              selectedPartPair: null,
              pairAnchorPart: remaining[0] ?? null,
            };
          }
          if (prev.pairAnchorPart && isSameStudioPartRef(prev.pairAnchorPart, ref)) {
            return { pairAnchorPart: null, selectedPartPair: null, selectedParts: [] };
          }
          return {};
        }),
      makePartSelectionAnchor: ref =>
        set(prev => {
          const currentList: StudioPartRef[] =
            prev.selectedParts.length >= 2
              ? prev.selectedParts
              : prev.selectedPartPair
                ? [prev.selectedPartPair[0], prev.selectedPartPair[1]]
                : [];
          const idx = currentList.findIndex(item => isSameStudioPartRef(item, ref));
          if (idx <= 0) return {};
          const next = [currentList[idx]!, ...currentList.filter((_, i) => i !== idx)];
          return {
            selectedParts: next,
            selectedPartPair: next.length >= 2 ? [next[0]!, next[1]!] : null,
          };
        }),
      swapSelectedPartPair: () =>
        set(prev => {
          if (prev.selectedParts.length >= 2) {
            const next = [...prev.selectedParts];
            const first = next[0]!;
            next[0] = next[1]!;
            next[1] = first;
            return {
              selectedParts: next,
              selectedPartPair: [next[0]!, next[1]!],
            };
          }
          return prev.selectedPartPair
            ? { selectedPartPair: [prev.selectedPartPair[1], prev.selectedPartPair[0]] }
            : {};
        }),
      clearSelectedPartPair: () =>
        set(prev => ({
          selectedPartPair: null,
          selectedParts: [],
          pairAnchorPart: null,
          ...(prev.activeTool === 'pair_connect' ? { activeTool: 'select' as const } : {}),
        })),
      setShowLiveCollisions: show => set({ showLiveCollisions: show }),

      calibrateRoom: profile => {
        const next=calibrateRoom(get().draft,profile);
        commitDraft('calibrateRoom',next,true);
      },
      editProduction:production=>commitDraft('editProduction',{...get().draft,production},true),
      editRoom: (roomPlan, row) => {
        const prev = get().draft;
        const rows = [...prev.rows];
        if (row) {
          const index = rows.findIndex(r=>r.studioRowId===row.studioRowId);
          if (index < 0) rows.push({...row,rowOrder:rows.length});
          else {
            if (isPartOrLayerLocked(prev,row.studioRowId) || findLockedChildChange(prev,rows[index]!,row) ||
                rows.some(r=>r.boardSupport?.rowId===row.studioRowId))
              throw Error('یونیت قفل است یا قطعه‌ای به آن متصل است.');
            rows[index]=row;
          }
        }
        commitDraft('roomPlan',{...prev,roomPlan,rows},true,row?.studioRowId);
      },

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
        if (isExplicitRowLocked(prev, studioRowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = [...prev.rows];
        const prevRow = rows[idx]!;
        const current = deepClone(prevRow);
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
        if (findLockedChildChange(prev, prevRow, updated)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        if (prevRow.kind === 'PARAMETRIC_ASSEMBLY' && updated.kind === 'PARAMETRIC_ASSEMBLY') {
          const lockedLabel = findMutatedLockedPartLabel(
            prev,
            studioRowId,
            prevRow.spec as unknown as ParametricAssemblySpec,
            updated.spec as unknown as ParametricAssemblySpec,
          );
          if (lockedLabel) {
            set({
              lockBlockedMessage: `قطعه یا لایه «${lockedLabel}» قفل است و قابل ویرایش نیست. ابتدا قفل را باز کنید.`,
            });
            return;
          }
        }
        rows[idx] = sanitizeFlatPanelDerivedFields(updated);
        commitDraft('updateRow', { ...prev, rows }, true);
      },

      updateRowsBulk: (rowIds, updater) => {
        const prev = get().draft;
        const targetSet = new Set(rowIds);
        if (targetSet.size === 0) return;
        for (const rid of targetSet) {
          if (isExplicitRowLocked(prev, rid)) {
            set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
            return;
          }
        }
        let blockedLabel: string | null = null;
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
          const lockedChild = findLockedChildChange(prev, r, updated);
          if (lockedChild) {
            blockedLabel = lockedChild;
            return r;
          }
          if (r.kind === 'PARAMETRIC_ASSEMBLY' && updated.kind === 'PARAMETRIC_ASSEMBLY') {
            const lockedLabel = findMutatedLockedPartLabel(
              prev,
              r.studioRowId,
              r.spec as unknown as ParametricAssemblySpec,
              updated.spec as unknown as ParametricAssemblySpec,
            );
            if (lockedLabel) {
              blockedLabel = lockedLabel;
              return r;
            }
          }
          return sanitizeFlatPanelDerivedFields(updated);
        });
        if (blockedLabel) {
          set({
            lockBlockedMessage: `قطعه یا لایه «${blockedLabel}» قفل است و قابل ویرایش گروهی نیست.`,
          });
          return;
        }
        commitDraft('updateRowsBulk', { ...prev, rows }, true);
      },

      replaceBoardPanels: (sources, results, mode) => {
        const prev = get().draft;
        if (!sources.length || !results.length || sources.some(r =>
          r.kind !== 'FLAT_PANEL' || !prev.rows.includes(r) || isPartOrLayerLocked(prev, r.studioRowId))) return false;
        const replacements = new Map(results.map(r => [r.studioRowId, r]));
        if (mode === 'mount' && (replacements.size !== results.length ||
            sources.some(r => !replacements.has(r.studioRowId)) ||
            prev.rows.some(r => replacements.has(r.studioRowId) && !sources.includes(r)))) return false;
        const next = mode === 'mount'
          ? [...prev.rows.map(r => replacements.get(r.studioRowId) ?? r),
             ...results.filter(r => !sources.some(src => src.studioRowId === r.studioRowId))]
          : prev.rows.flatMap(r => r === sources[0] ? results : sources.includes(r) ? [] : [r]);
        const rows = next.map((r, rowOrder) => ({ ...r, rowOrder }));
        if (new Set(rows.map(r => r.studioRowId)).size !== rows.length) return false;
        const id = results[0]!.studioRowId;
        commitDraft(mode === 'mount' ? 'boardMount' : 'combinePanels', { ...prev, rows }, true, id);
        set({ selectedRowIds: [id], activeFaceId: null, activeSubItemId: null, selectedParts: [], selectedPartPair: null, pairAnchorPart: null });
        return true;
      },

      deleteSelection: (wholeRow = false) => {
        const state = get();
        try {
          const draft = deletePieces(state, isPartOrLayerLocked, parseSubPartFaceAddress, wholeRow);
          if (!draft) return;
          for (const row of state.draft.rows) {
            if (row.kind !== 'COMPOSITE_PROJECT') continue;
            const next = draft.rows.find(r => r.studioRowId === row.studioRowId);
            if (next !== row && findLockedChildChange(state.draft,row,next ?? {...row,spec:{}})) {
              set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
              return;
            }
          }
          const active = draft.rows.some(r => r.studioRowId === state.activeRowId) ? state.activeRowId : null;
          commitDraft('deleteSelection',draft,true,active);
        } catch (error) {
          set({lockBlockedMessage: error instanceof Error ? error.message : 'حذف قطعه انجام نشد.'});
        }
      },
      deleteRows: rowIds => {
        const prev = get().draft;
        const delSet = new Set(rowIds);
        const lockedRow = prev.rows.find(
          r => delSet.has(r.studioRowId) && isPartOrLayerLocked(prev, r.studioRowId),
        );
        if (lockedRow) {
          set({
            lockBlockedMessage: `قطعه یا لایه «${lockedRow.label || lockedRow.studioRowId}» قفل است و قابل حذف نیست.`,
          });
          return;
        }
        const remaining = prev.rows
          .filter(r => !delSet.has(r.studioRowId))
          .map((r, idx) => ({ ...r, rowOrder: idx }));
        const curParts = get().selectedParts;
        const curPair = get().selectedPartPair;
        const curAnchor = get().pairAnchorPart;
        if (curParts.some(p => delSet.has(p.rowId))) {
          const remainingParts = curParts.filter(p => !delSet.has(p.rowId));
          set({
            selectedParts: remainingParts.length >= 2 ? remainingParts : [],
            selectedPartPair:
              remainingParts.length >= 2 ? [remainingParts[0]!, remainingParts[1]!] : null,
            pairAnchorPart:
              remainingParts.length === 1
                ? remainingParts[0]!
                : curAnchor && !delSet.has(curAnchor.rowId)
                  ? curAnchor
                  : null,
          });
        } else if (
          (curPair && (delSet.has(curPair[0].rowId) || delSet.has(curPair[1].rowId))) ||
          (curAnchor && delSet.has(curAnchor.rowId))
        ) {
          set({ selectedParts: [], selectedPartPair: null, pairAnchorPart: null });
        }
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
        const lockedTarget = prev.rows.find(
          r =>
            targetSet.has(r.studioRowId) &&
            r.studioRowId !== sourceId &&
            isPartOrLayerLocked(prev, r.studioRowId),
        );
        if (lockedTarget) {
          set({
            lockBlockedMessage: `ردیف یا لایه «${lockedTarget.label || lockedTarget.studioRowId}» قفل است و کپی روی آن مجاز نیست.`,
          });
          return;
        }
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
        if (isPartOrLayerLocked(prev, studioRowId, faceId ?? canvas.faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === studioRowId ? writeRowFaceCanvas(r, canvas, faceId) : r,
        );
        commitDraft('updateFaceCanvas', { ...prev, rows }, true);
      },

      updateZone: (studioRowId, zoneId, patch, faceId) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, studioRowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, studioRowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, studioRowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        const rowIdx = findRowIndexForIssue(prev, issue);
        const targetRowId = rowIdx >= 0 ? prev.rows[rowIdx]!.studioRowId : null;
        if (
          targetRowId &&
          isPartOrLayerLocked(prev, targetRowId, issue.anchor?.faceId)
        ) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const nextDraft = applyQuickFixToDraft(prev, issue, fix);
        commitDraft(`quickFix:${issue.code}`, nextDraft, true);
      },

      applyTemplateSnapshot: (target, template, applyDimensions) => {
        const prev = get().draft;
        const isPlainObject = (v: unknown): v is Record<string, unknown> =>
          Boolean(v && typeof v === 'object' && !Array.isArray(v));
        const isOptionValueLiteral = (v: unknown): boolean =>
          isPlainObject(v) &&
          typeof v.state === 'string' &&
          ['INHERITED', 'EXPLICIT_ZERO', 'DISABLED', 'VALUE'].includes(v.state);
        const mergePartEdges = (
          baseEdges: StudioRow['partEdges'] | undefined,
          patchEdges: StudioRow['partEdges'] | undefined,
        ): StudioRow['partEdges'] | undefined => {
          if (!patchEdges) return baseEdges;
          const nextEdges: NonNullable<StudioRow['partEdges']> = { ...(baseEdges ?? {}) };
          for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const satisfies readonly EdgeCode[]) {
            const patchMap = patchEdges[edgeKey];
            if (patchMap) {
              nextEdges[edgeKey] = {
                ...(nextEdges[edgeKey] ?? {}),
                ...deepClone(patchMap),
              };
            }
          }
          return nextEdges;
        };

        if (!isPlainObject(template.payloadSnapshot)) return;
        const frozenSnap: AppliedTemplateSnapshot = deepClone(template);
        const rowIdList = 'rowIds' in target ? target.rowIds : [target.rowId];
        const targetFaceId = 'faceId' in target ? target.faceId : undefined;
        if (rowIdList.some(id => isPartOrLayerLocked(prev, id, targetFaceId))) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const targetSet = new Set(rowIdList);
        const payload = deepClone(template.payloadSnapshot);

        let failed = false;
        let appliedCount = 0;

        const rows = prev.rows.map(r => {
          if (!targetSet.has(r.studioRowId)) return r;
          let updatedRow: StudioRow = {
            ...deepClone(r),
            appliedTemplateSnapshot: deepClone(frozenSnap),
          };

          if (template.category === 'FACE_CANVAS') {
            if (updatedRow.kind === 'COMPOSITE_PROJECT' || updatedRow.kind === 'PARAMETRIC_ASSEMBLY') {
              failed = true;
              return r;
            }
            const parsedCanvas = faceCanvasSchema.safeParse(payload);
            if (!parsedCanvas.success) {
              failed = true;
              return r;
            }
            const canvasPayload: FaceCanvas = {
              ...parsedCanvas.data,
              appliedTemplateSnapshot: deepClone(frozenSnap),
            };
            updatedRow = writeRowFaceCanvas(updatedRow, canvasPayload, target.faceId);
          } else if (template.category === 'OPTION_BUNDLE') {
            const isBundleWrapper =
              ('options' in payload && !isOptionValueLiteral(payload.options)) ||
              'partEdges' in payload;
            if (isBundleWrapper) {
              const unknownKeys = Object.keys(payload).filter(
                k => k !== 'options' && k !== 'partEdges',
              );
              if (unknownKeys.length > 0) {
                failed = true;
                return r;
              }
              const optObj = payload.options;
              const edgeObj = payload.partEdges;
              const optCount = isPlainObject(optObj) ? Object.keys(optObj).length : 0;
              const edgeCount = isPlainObject(edgeObj) ? Object.keys(edgeObj).length : 0;
              if (optCount === 0 && edgeCount === 0) {
                failed = true;
                return r;
              }
              if (optObj !== undefined) {
                const parsedOpts = studioRowSchema.shape.options.safeParse(optObj);
                if (!parsedOpts.success) {
                  failed = true;
                  return r;
                }
                updatedRow = {
                  ...updatedRow,
                  options: {
                    ...(updatedRow.options ?? {}),
                    ...(parsedOpts.data ?? {}),
                  },
                };
              }
              if (edgeObj !== undefined) {
                const parsedEdges = studioRowSchema.shape.partEdges.safeParse(edgeObj);
                if (!parsedEdges.success) {
                  failed = true;
                  return r;
                }
                updatedRow = {
                  ...updatedRow,
                  partEdges: mergePartEdges(updatedRow.partEdges, parsedEdges.data),
                };
              }
            } else {
              const keys = Object.keys(payload);
              if (keys.length === 0 || keys.some(k => !k.trim())) {
                failed = true;
                return r;
              }
              const parsedFlat = studioRowSchema.shape.options.safeParse(payload);
              if (!parsedFlat.success) {
                failed = true;
                return r;
              }
              updatedRow = {
                ...updatedRow,
                options: {
                  ...(updatedRow.options ?? {}),
                  ...(parsedFlat.data ?? {}),
                },
              };
            }
          } else if (template.category === 'DOOR_STYLE') {
            const hasSpecWrapper = 'spec' in payload && isPlainObject(payload.spec);
            if (!hasSpecWrapper && ('spec' in payload || 'options' in payload)) {
              failed = true;
              return r;
            }
            const styleKind = typeof payload.kind === 'string' ? payload.kind : undefined;
            const styleSpec = (hasSpecWrapper ? payload.spec : payload) as Record<string, unknown>;
            const styleOptionsRaw = hasSpecWrapper ? payload.options : undefined;
            const stylePartEdgesRaw = hasSpecWrapper ? payload.partEdges : undefined;

            let parsedStyleOptions: StudioRow['options'] | undefined;
            if (styleOptionsRaw !== undefined) {
              const parsedOpts = studioRowSchema.shape.options.safeParse(styleOptionsRaw);
              if (!parsedOpts.success) {
                failed = true;
                return r;
              }
              parsedStyleOptions = parsedOpts.data;
            }
            let parsedStyleEdges: StudioRow['partEdges'] | undefined;
            if (stylePartEdgesRaw !== undefined) {
              const parsedEdges = studioRowSchema.shape.partEdges.safeParse(stylePartEdgesRaw);
              if (!parsedEdges.success) {
                failed = true;
                return r;
              }
              parsedStyleEdges = parsedEdges.data;
            }

            if (updatedRow.kind === 'COLUMN') {
              if (!target.faceId || !isPlainObject(styleSpec.canvas)) {
                failed = true;
                return r;
              }
              const parsedCanvas = faceCanvasSchema.safeParse(styleSpec.canvas);
              if (!parsedCanvas.success) {
                failed = true;
                return r;
              }
              const canvasPayload: FaceCanvas = {
                ...parsedCanvas.data,
                appliedTemplateSnapshot: deepClone(frozenSnap),
              };
              updatedRow = writeRowFaceCanvas(updatedRow, canvasPayload, target.faceId);
              if (parsedStyleOptions) {
                updatedRow = {
                  ...updatedRow,
                  options: { ...(updatedRow.options ?? {}), ...parsedStyleOptions },
                };
              }
            } else if (updatedRow.kind === 'FLAT_PANEL') {
              if (styleKind && styleKind !== 'FLAT_PANEL') {
                failed = true;
                return r;
              }
              let validatedCanvas: FaceCanvas | undefined;
              if (styleSpec.canvas !== undefined) {
                const parsedCanvas = faceCanvasSchema.safeParse(styleSpec.canvas);
                if (!parsedCanvas.success) {
                  failed = true;
                  return r;
                }
                validatedCanvas = {
                  ...parsedCanvas.data,
                  appliedTemplateSnapshot: deepClone(frozenSnap),
                };
              }
              if (styleSpec.surface !== undefined) {
                const parsedSurface = staveSurfaceSpecSchema.safeParse(styleSpec.surface);
                if (!parsedSurface.success) {
                  failed = true;
                  return r;
                }
              }
              const nextSpec: Record<string, unknown> = {
                ...updatedRow.spec,
                ...styleSpec,
                ...(validatedCanvas ? { canvas: validatedCanvas } : {}),
              };
              updatedRow = sanitizeFlatPanelDerivedFields({
                ...updatedRow,
                spec: nextSpec,
                ...(parsedStyleOptions
                  ? { options: { ...(updatedRow.options ?? {}), ...parsedStyleOptions } }
                  : {}),
                ...(parsedStyleEdges
                  ? { partEdges: mergePartEdges(updatedRow.partEdges, parsedStyleEdges) }
                  : {}),
              });
            } else {
              failed = true;
              return r;
            }
          } else if (template.category === 'COLUMN_PRESET') {
            if (updatedRow.kind !== 'COLUMN') {
              failed = true;
              return r;
            }
            const colPayload =
              payload.templateFormat === 'PARAMETRIC_COLUMN_V1' ? payload.columnSpec : payload;
            if (!isPlainObject(colPayload)) {
              failed = true;
              return r;
            }
            const colParsed =
              colPayload.kind === 'RECT_FILLETED'
                ? rectFilletedSpecSchema.safeParse(colPayload)
                : colPayload.kind === 'STAVE_CHAIN' || Array.isArray(colPayload.staves)
                  ? columnChainSpecSchema.safeParse(colPayload)
                  : columnSpecSchema.safeParse(colPayload);
            if (!colParsed.success) {
              failed = true;
              return r;
            }
            updatedRow = applyParametricColumnTemplatePayload(
              updatedRow,
              payload,
              applyDimensions,
            );
            updatedRow.appliedTemplateSnapshot = deepClone(frozenSnap);
          } else if (template.category === 'CURVE_PRESET') {
            if (updatedRow.kind !== 'CURVE_ARCH') {
              failed = true;
              return r;
            }
            const rawCurve =
              isPlainObject(payload.studioRow) && isPlainObject((payload.studioRow as Record<string, unknown>).spec)
                ? ((payload.studioRow as Record<string, unknown>).spec as Record<string, unknown>).curveArchSpec
                : isPlainObject(payload.spec) && isPlainObject((payload.spec as Record<string, unknown>).curveArchSpec)
                  ? (payload.spec as Record<string, unknown>).curveArchSpec
                  : isPlainObject(payload.curveArchSpec)
                    ? payload.curveArchSpec
                    : payload;
            const parsedCurve = curveArchSpecSchema.safeParse(rawCurve);
            if (!parsedCurve.success) {
              failed = true;
              return r;
            }
            updatedRow = {
              ...updatedRow,
              spec: {
                ...updatedRow.spec,
                curveArchSpec: parsedCurve.data,
              },
            };
          } else if (template.category === 'PARAMETRIC_ASSEMBLY') {
            if (updatedRow.kind !== 'PARAMETRIC_ASSEMBLY') {
              failed = true;
              return r;
            }
            const rawAsm =
              isPlainObject(payload.studioRow) && isPlainObject((payload.studioRow as Record<string, unknown>).spec)
                ? (payload.studioRow as Record<string, unknown>).spec
                : payload.kind === 'PARAMETRIC_ASSEMBLY' && isPlainObject(payload.spec)
                  ? payload.spec
                  : payload;
            const parsedAsm = parametricAssemblySpecSchema.safeParse(rawAsm);
            if (!parsedAsm.success) {
              failed = true;
              return r;
            }
            updatedRow = {
              ...updatedRow,
              spec: parsedAsm.data as unknown as Record<string, unknown>,
            };
          } else if (template.category === 'COMPOSITE_PROJECT') {
            if (updatedRow.kind !== 'COMPOSITE_PROJECT') {
              failed = true;
              return r;
            }
            const hasWrapper = payload.kind === 'COMPOSITE_PROJECT' && isPlainObject(payload.spec);
            const candidateSpec = hasWrapper ? payload.spec : payload;
            const parsedComp = studioCompositeProjectSpecSchema.safeParse(candidateSpec);
            if (!parsedComp.success) {
              failed = true;
              return r;
            }
            let nextOptions = updatedRow.options;
            if (hasWrapper && payload.options !== undefined) {
              const parsedOpts = studioRowSchema.shape.options.safeParse(payload.options);
              if (!parsedOpts.success) {
                failed = true;
                return r;
              }
              nextOptions = { ...(updatedRow.options ?? {}), ...(parsedOpts.data ?? {}) };
            }
            updatedRow = {
              ...updatedRow,
              spec: parsedComp.data as unknown as Record<string, unknown>,
              ...(nextOptions ? { options: nextOptions } : {}),
            };
          } else {
            failed = true;
            return r;
          }

          const rowValidated = studioRowSchema.safeParse(updatedRow);
          if (!rowValidated.success) {
            failed = true;
            return r;
          }
          appliedCount += 1;
          return updatedRow;
        });

        if (failed || appliedCount === 0) {
          return;
        }
        commitDraft(`applyTemplate:${template.code}`, { ...prev, rows }, true);
      },

      updateColumnStave: (rowId, staveId, updater) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, staveId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COLUMN') return r;
          const sp = deepClone(r.spec as StudioColumnRowSpec);
          const colSpec = (sp.columnSpec ?? {}) as { staves?: StaveSpec[]; [k: string]: unknown };
          if (!Array.isArray(colSpec.staves)) return r;
          const idx = colSpec.staves.findIndex(s => s.id === staveId);
          if (idx < 0) return r;
          const before = colSpec.staves[idx]!;
          const next = updater(deepClone(before));
          // Enter followed by blur can submit the same field twice.
          if (canonicalJsonStringify(next) === canonicalJsonStringify(before)) return r;
          if (next.heightMm !== before.heightMm && typeof colSpec.heightMm === 'number') {
            // The solver treats a chain height as an override for every stave.
            // Preserve each sibling's effective height before enabling per-stave heights.
            const sharedHeight = colSpec.heightMm;
            colSpec.staves = colSpec.staves.map(stave => ({ ...stave, heightMm: sharedHeight }));
            delete colSpec.heightMm;
          }
          colSpec.staves[idx] = next;
          sp.columnSpec = colSpec;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        if (rows.every((row, i) => row === prev.rows[i])) return;
        commitDraft(`updateStave:${staveId}`, { ...prev, rows }, true);
      },

      setColumnStaveCount: (rowId, count) => {
        const targetCount = Math.max(2, Math.min(12, Math.round(count)));
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, staveId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
            colSpec.widthDistribution = 'AUTO_FROM_FORM';
            colSpec.dimensionBasis = 'FINISHED_FACE';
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
        if (isPartOrLayerLocked(prev, rowId, staveId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, staveId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, staveId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (staveIds.some(sid => isPartOrLayerLocked(prev, rowId, sid))) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
            const existing = resolveRowFaceCanvas(r, targetFaceId);
            const part = get().compiledPlan.rows.find(cr => cr.studioRowId === rowId)
              ?.bomItems.find(item => item.faceId === targetFaceId && item.partKind === 'COMPONENT');
            const canvas = buildFaceCanvasForPlusChoobModel(door, {
              faceId: targetFaceId,
              thicknessMm: part?.thicknessMm ?? targetStave?.thicknessMm ?? prev.projectDefaults.thicknessMm ?? 18,
              panelWidthMm: part?.finishedDims.widthMm ?? targetStave?.widthMm ?? 300,
              panelHeightMm: part?.finishedDims.heightMm ?? targetStave?.heightMm ?? 2400,
            });
            const snap = buildAppliedTemplateSnapshotForPlusChoob(door, canvas);
            const nextCanvas: FaceCanvas = {
              ...canvas,
              appliedTemplateSnapshot: snap,
              faceEdges: existing?.faceEdges,
              options: {
                ...existing?.options,
                'facade.doorModelCode': { state: 'VALUE', value: door.code },
              },
            };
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
          if (r.kind === 'COMPOSITE_PROJECT' || r.kind === 'PARAMETRIC_ASSEMBLY') {
            const existingCanvas = resolveRowFaceCanvas(r, faceId);
            const canvas = buildFaceCanvasForPlusChoobModel(door, {
              faceId: existingCanvas?.faceId ?? faceId ?? 'face-main',
              thicknessMm: prev.projectDefaults.thicknessMm ?? 18,
              panelWidthMm: 500,
              panelHeightMm: 720,
            });
            const snap = buildAppliedTemplateSnapshotForPlusChoob(door, canvas);
            const nextCanvas: FaceCanvas = { ...canvas, appliedTemplateSnapshot: snap };
            let updated = writeRowFaceCanvas(r, nextCanvas, faceId ?? undefined);
            updated = writeRowOrStaveSurface(updated, faceId, surf => ({
              ...surf,
              faceCanvas: nextCanvas,
              appliedTemplateSnapshot: snap,
            }));
            return updated;
          }
          return r;
        });
        commitDraft(`applyPlusChoob:${doorModelCode}`, { ...prev, rows }, true);
      },

      updateSurfaceSpec: (rowId, faceId, updater) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId ? writeRowOrStaveSurface(r, faceId, updater) : r,
        );
        commitDraft('updateSurfaceSpec', { ...prev, rows }, true);
      },

      addSurfaceElement: (rowId, faceId, element) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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

      updateProjectSettings: patch => {
        const prev = get().draft;
        const nextSettings: ProjectSettingsV2 = {
          ...(prev.projectSettings ?? {}),
          ...deepClone(patch),
        };
        const nextDefaults = { ...prev.projectDefaults };
        if (typeof nextSettings.leftWallThicknessMm === 'number' && nextSettings.leftWallThicknessMm > 0) {
          nextDefaults.thicknessMm = nextSettings.leftWallThicknessMm;
        }
        commitDraft(
          'updateProjectSettings',
          { ...prev, projectDefaults: nextDefaults, projectSettings: nextSettings },
          true,
        );
      },

      upgradeWorkshopStandards: nextStandards => {
        const prev = get().draft;
        commitDraft(
          'upgradeWorkshopStandards',
          { ...prev, workshopStandards: {...deepClone(nextStandards),...(prev.workshopStandards?.roomCalibration?{roomCalibration:prev.workshopStandards.roomCalibration}:{})} },
          true,
        );
      },

      updateCompositeSubItemTransform3D: (rowId, subItemId, patch) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, subItemId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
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

      addCompositeSubItem: (rowId, subItem) => {
        const prev = get().draft;
        const parent = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'COMPOSITE_PROJECT');
        if (!parent || !subItem.subItemId ||
            (parent.spec as unknown as StudioCompositeProjectSpec).subItems?.some(s => s.subItemId === subItem.subItemId)) return;
        if (isExplicitRowLocked(prev, rowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COMPOSITE_PROJECT') return r;
          const sp = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          const list = Array.isArray(sp.subItems) ? sp.subItems : [];
          sp.subItems = [...list, deepClone(subItem)];
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`افزودن زیربخش ${subItem.label ?? subItem.subItemId}`, { ...prev, rows }, true);
        set({ activeSubItemId: subItem.subItemId });
      },

      removeCompositeSubItem: (rowId, subItemId) => {
        const prev = get().draft;
        const parent = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'COMPOSITE_PROJECT');
        if (!parent) return;
        const child = (parent.spec as unknown as StudioCompositeProjectSpec).subItems?.find(s => s.subItemId === subItemId);
        if (!child) return;
        if (isPartOrLayerLocked(prev, rowId) || child.spec.locked ||
            (child.kind === 'PARAMETRIC_ASSEMBLY' &&
              isPartOrLayerLocked({ ...prev, rows: [{ ...parent, kind: child.kind, spec: child.spec }] }, rowId))) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        let changed = false;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COMPOSITE_PROJECT') return r;
          const sp = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          if (!Array.isArray(sp.subItems) || sp.subItems.length <= 1) return r;
          const next = sp.subItems.filter(s => s.subItemId !== subItemId);
          if (next.length === sp.subItems.length) return r;
          sp.subItems = next;
          changed = true;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        if (!changed) return;
        commitDraft(`حذف زیربخش ${subItemId}`, { ...prev, rows }, true);
        if (get().activeSubItemId === subItemId) {
          set({ activeSubItemId: null });
        }
      },

      duplicateCompositeSubItem: (rowId, subItemId) => {
        const prev = get().draft;
        if (isExplicitRowLocked(prev, rowId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        let newSubId: string | null = null;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'COMPOSITE_PROJECT') return r;
          const sp = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          const idx = Array.isArray(sp.subItems) ? sp.subItems.findIndex(s => s.subItemId === subItemId) : -1;
          if (idx < 0) return r;
          const orig = sp.subItems[idx]!;
          const existingIds = new Set(sp.subItems.map(s => s.subItemId));
          let candidate = `${orig.subItemId}-copy`;
          let n = 2;
          while (existingIds.has(candidate)) {
            candidate = `${orig.subItemId}-copy-${n++}`;
          }
          newSubId = candidate;
          const cloned: CompositeProjectSubItem = {
            ...deepClone(orig),
            subItemId: candidate,
            label: orig.label ? `${orig.label} (کپی)` : candidate,
            transform3D: {
              ...(orig.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 }),
              xMm: (orig.transform3D?.xMm ?? 0) + 400,
            },
          };
          const next = [...sp.subItems];
          next.splice(idx + 1, 0, cloned);
          sp.subItems = next;
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        if (!newSubId) return;
        commitDraft(`کپی زیربخش ${subItemId}`, { ...prev, rows }, true);
        set({ activeSubItemId: newSubId });
      },

      updateCompositeSubItemSpec: (rowId, subItemId, updater) => {
        const prev = get().draft;
        const parent = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'COMPOSITE_PROJECT');
        if (!parent) return;
        const child = (parent.spec as unknown as StudioCompositeProjectSpec).subItems?.find(s => s.subItemId === subItemId);
        if (!child) return;
        if (isPartOrLayerLocked(prev, rowId, subItemId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const updated = updater(deepClone(child));
        if (updated.subItemId !== subItemId || updated.kind !== child.kind) return;
        if (child.spec.locked || (child.kind === 'PARAMETRIC_ASSEMBLY' && findMutatedLockedPartLabel(
          { ...prev, rows: [{ ...parent, kind: child.kind, spec: child.spec }] },
          rowId, child.spec as unknown as ParametricAssemblySpec, updated.spec as unknown as ParametricAssemblySpec,
        ))) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r !== parent) return r;
          const sp = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          sp.subItems = sp.subItems.map(sub => sub.subItemId === subItemId ? updated : sub);
          return { ...r, spec: sp as unknown as Record<string, unknown> };
        });
        commitDraft(`ویرایش زیربخش ${subItemId}`, { ...prev, rows }, true);
      },

      snapCompositeSubItem: (rowId, targetSubItemId, anchorSubItemId, mode) => {
        if (targetSubItemId === anchorSubItemId) return;
        const state = get();
        const prev = state.draft;
        if (isPartOrLayerLocked(prev, rowId, targetSubItemId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const row = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'COMPOSITE_PROJECT');
        if (!row) return;
        const sp = deepClone(row.spec as unknown as StudioCompositeProjectSpec);
        const compiledRow = state.compiledPlan.rows.find(r => r.studioRowId === rowId);
        if (!compiledRow || !Array.isArray(sp.subItems)) return;
        const boxes = computeCompositeSubItemBoxes({
          studioRowId: rowId,
          subItems: sp.subItems,
          placements3D: compiledRow.placements3D,
        });
        const targetBox = boxes.get(targetSubItemId);
        const anchorBox = boxes.get(anchorSubItemId);
        const targetSub = sp.subItems.find(s => s.subItemId === targetSubItemId);
        if (!targetBox || !anchorBox || !targetSub) return;

        const nextTransform = computeCompositeSnapTransform({
          targetBox,
          anchorBox,
          targetTransform: targetSub.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
          mode,
        });

        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          const updatedSpec = deepClone(r.spec as unknown as StudioCompositeProjectSpec);
          updatedSpec.subItems = updatedSpec.subItems.map(s =>
            s.subItemId === targetSubItemId ? { ...s, transform3D: nextTransform } : s,
          );
          return { ...r, spec: updatedSpec as unknown as Record<string, unknown> };
        });
        commitDraft(`اسنپ ${targetSubItemId} (${mode})`, { ...prev, rows }, true);
      },

      mergeRowsIntoCompositeProject: (rowIds, titleFa) => {
        const state = get();
        const prev = state.draft;
        const idSet = new Set(rowIds);
        const mergeableKinds = new Set([
          'FLAT_PANEL',
          'COLUMN',
          'CURVE_ARCH',
          'PARAMETRIC_ASSEMBLY',
          'LINEAR_TRIM',
        ]);
        const targetRows = prev.rows.filter(r => idSet.has(r.studioRowId) && mergeableKinds.has(r.kind));
        if (targetRows.length < 2 || targetRows.length !== idSet.size ||
            targetRows.some(r => !Number.isSafeInteger(r.quantity) || r.quantity < 1)) return null;
        if (targetRows.some(r => isExplicitRowLocked(prev, r.studioRowId))) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return null;
        }

        const compiledById = new Map(state.compiledPlan.rows.map(r => [r.studioRowId, r]));
        let cursorX = 0;
        const subItems: CompositeProjectSubItem[] = [];

        for (let idx = 0; idx < targetRows.length; idx++) {
          const r = targetRows[idx]!;
          const comp = compiledById.get(r.studioRowId);
          const comps = (comp?.placements3D ?? []).filter(p => p.partKind === 'COMPONENT');
          let minX = Infinity;
          let maxX = -Infinity;
          for (const p of comps) {
            minX = Math.min(minX, p.positionMm.x - p.dimsMm.widthMm / 2);
            maxX = Math.max(maxX, p.positionMm.x + p.dimsMm.widthMm / 2);
          }
          const spanW = Number.isFinite(minX) && Number.isFinite(maxX) ? Math.max(100, maxX - minX) : 600;
          const localCenterShift = Number.isFinite(minX) && Number.isFinite(maxX) ? -(minX + maxX) / 2 : 0;
          for (let copy = 0; copy < r.quantity; copy++) {
            const xCenter = Math.round((cursorX + spanW / 2 + localCenterShift) * 100) / 100;
            cursorX += spanW;
            subItems.push({
              subItemId: `sub-${idx + 1}-${r.studioRowId.slice(0, 18)}${copy ? '-' + copy : ''}`,
              label: r.label ?? `بخش ${idx + 1}`,
              kind: r.kind as CompositeProjectSubItem['kind'],
              spec: deepClone(r.spec),
              ...(r.options ? { options: deepClone(r.options) } : {}),
              ...(r.partEdges ? { partEdges: deepClone(r.partEdges) } : {}),
              transform3D: { xMm: xCenter, yMm: 0, zMm: 0, rotYDeg: 0 },
            });
          }
        }

        // Center the merged group around X = 0
        const totalSpan = cursorX;
        for (const sub of subItems) {
          sub.transform3D.xMm = Math.round((sub.transform3D.xMm - totalSpan / 2) * 100) / 100;
        }

        const newRowId = `comp-${Date.now().toString(36)}`;
        const compositeLabel = titleFa?.trim() || 'پروژه ترکیبی ادغام‌شده';
        const compositeRow: StudioRow = {
          studioRowId: newRowId,
          label: compositeLabel,
          quantity: 1,
          kind: 'COMPOSITE_PROJECT',
          spec: {
            partName: compositeLabel,
            ...(prev.projectDefaults?.materialId ? { materialId: prev.projectDefaults.materialId } : {}),
            ...(prev.projectDefaults?.materialType ? { materialType: prev.projectDefaults.materialType } : {}),
            subItems,
          },
        };

        const mergedIds = new Set(targetRows.map(r => r.studioRowId));
        const firstIdx = prev.rows.findIndex(r => mergedIds.has(r.studioRowId));
        const remaining = prev.rows.filter(r => !mergedIds.has(r.studioRowId));
        const insertAt = Math.max(0, Math.min(firstIdx, remaining.length));
        remaining.splice(insertAt, 0, compositeRow);

        commitDraft('ادغام ردیف‌ها در پروژه ترکیبی', { ...prev, rows: remaining }, true, newRowId);
        set({ selectedRowIds: [newRowId], activeSubItemId: subItems[0]?.subItemId ?? null });
        return newRowId;
      },

      upsertFaceFeature: (rowId, faceId, feature) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowFaceFeatures(r, faceId, existing => {
                const idx = existing.findIndex(f => f.id === feature.id);
                return idx >= 0
                  ? existing.map((f, i) => (i === idx ? deepClone(feature) : f))
                  : [...existing, deepClone(feature)];
              })
            : r,
        );
        commitDraft(`upsertFaceFeature:${feature.kind}`, { ...prev, rows }, true);
      },

      removeFaceFeature: (rowId, faceId, featureId) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowFaceFeatures(r, faceId, existing => existing.filter(f => f.id !== featureId))
            : r,
        );
        commitDraft(`removeFaceFeature:${featureId}`, { ...prev, rows }, true);
      },

      upsertPositiveVolume: (rowId, faceId, volume) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowPositiveVolumes(r, faceId, existing => {
                const idx = existing.findIndex(v => v.id === volume.id);
                return idx >= 0
                  ? existing.map((v, i) => (i === idx ? deepClone(volume) : v))
                  : [...existing, deepClone(volume)];
              })
            : r,
        );
        commitDraft(`upsertPositiveVolume:${volume.kind}`, { ...prev, rows }, true);
      },

      removePositiveVolume: (rowId, faceId, volumeId) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId
            ? writeRowPositiveVolumes(r, faceId, existing => existing.filter(v => v.id !== volumeId))
            : r,
        );
        commitDraft(`removePositiveVolume:${volumeId}`, { ...prev, rows }, true);
      },

      toggleVolumeItemHidden: (rowId, faceId, source, itemId) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (source === 'POSITIVE') {
            return writeRowPositiveVolumes(r, faceId, list =>
              list.map(v => (v.id === itemId ? { ...v, hidden: !v.hidden } : v)),
            );
          }
          if (source === 'FEATURE') {
            return writeRowFaceFeatures(r, faceId, list =>
              list.map(f => (f.id === itemId ? { ...f, hidden: !f.hidden } : f)),
            );
          }
          return writeRowOrStaveSurface(r, faceId, surf => {
            if (source === 'MACHINING') {
              const ops = (surf.machiningOperations ?? []).map(op =>
                op.id === itemId ? { ...op, hidden: !op.hidden } : op,
              );
              return { ...surf, machiningOperations: ops };
            }
            const els = (surf.surfaceElements ?? []).map(el =>
              el.id === itemId ? { ...el, hidden: !el.hidden } : el,
            );
            return { ...surf, surfaceElements: els };
          });
        });
        commitDraft(`toggleVolumeHidden:${itemId}`, { ...prev, rows }, true);
      },

      toggleVolumeItemLocked: (rowId, faceId, source, itemId) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (source === 'POSITIVE') {
            return writeRowPositiveVolumes(r, faceId, list =>
              list.map(v => (v.id === itemId ? { ...v, locked: !v.locked } : v)),
            );
          }
          if (source === 'FEATURE') {
            return writeRowFaceFeatures(r, faceId, list =>
              list.map(f => (f.id === itemId ? { ...f, locked: !f.locked } : f)),
            );
          }
          return writeRowOrStaveSurface(r, faceId, surf => {
            if (source === 'MACHINING') {
              const ops = (surf.machiningOperations ?? []).map(op =>
                op.id === itemId ? { ...op, locked: !op.locked } : op,
              );
              return { ...surf, machiningOperations: ops };
            }
            const els = (surf.surfaceElements ?? []).map(el =>
              el.id === itemId ? { ...el, locked: !el.locked } : el,
            );
            return { ...surf, surfaceElements: els };
          });
        });
        commitDraft(`toggleVolumeLocked:${itemId}`, { ...prev, rows }, true);
      },

      removeVolumeItem: (rowId, faceId, source, itemId) => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, faceId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (source === 'POSITIVE') {
            return writeRowPositiveVolumes(r, faceId, list => list.filter(v => v.id !== itemId));
          }
          if (source === 'FEATURE') {
            return writeRowFaceFeatures(r, faceId, list => list.filter(f => f.id !== itemId));
          }
          return writeRowOrStaveSurface(r, faceId, surf => {
            if (source === 'MACHINING') {
              return {
                ...surf,
                machiningOperations: (surf.machiningOperations ?? []).filter(op => op.id !== itemId),
              };
            }
            return {
              ...surf,
              surfaceElements: (surf.surfaceElements ?? []).filter(el => el.id !== itemId),
            };
          });
        });
        commitDraft(`removeVolumeItem:${itemId}`, { ...prev, rows }, true);
      },

      addDesignLayer: (layer, rowId) => {
        const prev = get().draft;
        if (rowId) {
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            asm.layers = [...layers, deepClone(layer)];
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`addDesignLayer:${layer.layerId}`, { ...prev, rows }, true);
          return;
        }
        const layers = Array.isArray(prev.layers) && prev.layers.length > 0 ? prev.layers : createDefaultDesignLayers();
        commitDraft(`addDesignLayer:${layer.layerId}`, { ...prev, layers: [...layers, deepClone(layer)] }, true);
      },

      renameDesignLayer: (layerId, labelFa, rowId) => {
        const trimmed = labelFa.trim();
        if (!trimmed) return;
        const prev = get().draft;
        if (rowId) {
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            asm.layers = layers.map(l => (l.layerId === layerId ? { ...l, nameFa: trimmed } : l));
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`renameDesignLayer:${layerId}`, { ...prev, rows }, true);
          return;
        }
        const layers = Array.isArray(prev.layers) && prev.layers.length > 0 ? prev.layers : createDefaultDesignLayers();
        commitDraft(
          `renameDesignLayer:${layerId}`,
          { ...prev, layers: layers.map(l => (l.layerId === layerId ? { ...l, nameFa: trimmed } : l)) },
          true,
        );
      },

      reorderDesignLayer: (layerId, direction, rowId) => {
        const prev = get().draft;
        const move = (list: DesignLayer[]) => {
          const sorted = [...list].sort((a, b) => a.sortOrder - b.sortOrder);
          const idx = sorted.findIndex(l => l.layerId === layerId);
          if (idx < 0) return sorted;
          const target = direction === 'up' ? idx - 1 : idx + 1;
          if (target < 0 || target >= sorted.length) return sorted;
          const next = [...sorted];
          const [item] = next.splice(idx, 1);
          next.splice(target, 0, item!);
          return next.map((l, i) => ({ ...l, sortOrder: i }));
        };
        if (rowId) {
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            asm.layers = move(layers);
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`reorderDesignLayer:${layerId}`, { ...prev, rows }, true);
          return;
        }
        const layers = Array.isArray(prev.layers) && prev.layers.length > 0 ? prev.layers : createDefaultDesignLayers();
        commitDraft(`reorderDesignLayer:${layerId}`, { ...prev, layers: move(layers) }, true);
      },

      deleteDesignLayer: (layerId, reassignToLayerId, rowId) => {
        const prev = get().draft;
        if (!reassignToLayerId || reassignToLayerId === layerId) {
          return { ok: false, errorFa: 'برای حذف لایه، یک لایه جایگزین معتبر انتخاب کنید.' };
        }
        if (rowId) {
          const targetRow = prev.rows.find(r => r.studioRowId === rowId);
          if (targetRow?.kind === 'PARAMETRIC_ASSEMBLY') {
            const asm = targetRow.spec as unknown as ParametricAssemblySpec;
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            if (layers.length <= 1) {
              return { ok: false, errorFa: 'حداقل یک لایه باید در پروژه باقی بماند.' };
            }
          }
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            asm.layers = layers.filter(l => l.layerId !== layerId);
            asm.parts = (asm.parts ?? []).map(p =>
              p.layerId === layerId ? { ...p, layerId: reassignToLayerId } : p,
            );
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`deleteDesignLayer:${layerId}`, { ...prev, rows }, true);
          return { ok: true };
        }
        const layers = Array.isArray(prev.layers) && prev.layers.length > 0 ? prev.layers : createDefaultDesignLayers();
        if (layers.length <= 1) {
          return { ok: false, errorFa: 'حداقل یک لایه باید در پروژه باقی بماند.' };
        }
        const rows = prev.rows.map(r => {
          if (r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.parts = (asm.parts ?? []).map(p =>
            p.layerId === layerId ? { ...p, layerId: reassignToLayerId } : p,
          );
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(
          `deleteDesignLayer:${layerId}`,
          { ...prev, layers: layers.filter(l => l.layerId !== layerId), rows },
          true,
        );
        return { ok: true };
      },

      updateDesignLayerFlags: (layerId, patch, rowId) => {
        const prev = get().draft;
        if (rowId) {
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
            asm.layers = layers.map(l => (l.layerId === layerId ? { ...l, ...deepClone(patch), layerId } : l));
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`updateDesignLayerFlags:${layerId}`, { ...prev, rows }, true);
          return;
        }
        const layers = Array.isArray(prev.layers) && prev.layers.length > 0 ? prev.layers : createDefaultDesignLayers();
        commitDraft(
          `updateDesignLayerFlags:${layerId}`,
          {
            ...prev,
            layers: layers.map(l => (l.layerId === layerId ? { ...l, ...deepClone(patch), layerId } : l)),
          },
          true,
        );
      },

      updateParametricAssembly: (rowId, updater) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY');
        if (!targetRow) return;
        const prevAsm = targetRow.spec as unknown as ParametricAssemblySpec;
        const nextSpec = deepClone(updater(deepClone(prevAsm)));
        const lockedLabel = findMutatedLockedPartLabel(prev, rowId, prevAsm, nextSpec);
        if (lockedLabel) {
          set({
            lockBlockedMessage: `قطعه یا لایه «${lockedLabel}» قفل است و قابل ویرایش نیست. ابتدا قفل را باز کنید.`,
          });
          return;
        }
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId ? { ...r, spec: nextSpec as unknown as Record<string, unknown> } : r,
        );
        commitDraft('updateParametricAssembly', { ...prev, rows }, true);
      },

      updateParametricPartJoint: (rowId, jointId, patch) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY');
        if (!targetRow) return;
        const prevAsm = targetRow.spec as unknown as ParametricAssemblySpec;
        const targetJoint = (prevAsm.joints ?? []).find(j => j.jointId === jointId);
        if (
          targetJoint &&
          (isPartOrLayerLocked(prev, rowId, targetJoint.partAId) ||
            isPartOrLayerLocked(prev, rowId, targetJoint.partBId))
        ) {
          set({
            lockBlockedMessage:
              'یکی از قطعات متصل‌شده یا لایه آن قفل است؛ امکان تغییر اتصال بدون بازکردن قفل وجود ندارد.',
          });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.joints = (asm.joints ?? []).map(j =>
            j.jointId === jointId ? { ...j, ...deepClone(patch), jointId } : j,
          );
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`updateParametricPartJoint:${jointId}`, { ...prev, rows }, true);
      },

      addParametricPartJoint: (rowId, joint) => {
        if (!joint.partAId || !joint.partBId || joint.partAId === joint.partBId) {
          return false;
        }
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        if (!targetRow) return false;
        if (
          isExplicitRowLocked(prev, rowId) ||
          isPartOrLayerLocked(prev, rowId, joint.partAId) ||
          isPartOrLayerLocked(prev, rowId, joint.partBId)
        ) {
          set({
            lockBlockedMessage:
              'یکی از قطعات متصل‌شده یا لایه آن قفل است؛ امکان افزودن اتصال بدون بازکردن قفل وجود ندارد.',
          });
          return false;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.joints = [...(asm.joints ?? []), deepClone(joint)];
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`addParametricPartJoint:${joint.jointId}`, { ...prev, rows }, true);
        return true;
      },

      removeParametricPartJoint: (rowId, jointId) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        if (!targetRow) return false;
        const prevAsm = targetRow.spec as unknown as ParametricAssemblySpec;
        const targetJoint = (prevAsm.joints ?? []).find(j => j.jointId === jointId);
        if (!targetJoint) return false;
        if (
          isExplicitRowLocked(prev, rowId) ||
          isPartOrLayerLocked(prev, rowId, targetJoint.partAId) ||
          isPartOrLayerLocked(prev, rowId, targetJoint.partBId)
        ) {
          set({
            lockBlockedMessage:
              'یکی از قطعات متصل‌شده یا لایه آن قفل است؛ امکان حذف اتصال بدون بازکردن قفل وجود ندارد.',
          });
          return false;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.joints = (asm.joints ?? []).filter(j => j.jointId !== jointId);
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`removeParametricPartJoint:${jointId}`, { ...prev, rows }, true);
        return true;
      },

      updateParametricBackPanel: (rowId, backPanel) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        const asmSpec = targetRow?.spec as unknown as ParametricAssemblySpec | undefined;
        const backPartLocked = (asmSpec?.parts ?? []).some(
          p =>
            (p.partKey === 'BACK_PANEL' || p.partId.toLowerCase().includes('back')) &&
            isPartOrLayerLocked(prev, rowId, p.partId),
        );
        if (
          isExplicitRowLocked(prev, rowId) ||
          isPartOrLayerLocked(prev, rowId, 'back_panel') ||
          backPartLocked
        ) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.backPanel = deepClone(backPanel);
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft('updateParametricBackPanel', { ...prev, rows }, true);
      },

      upsertParametricPairJoint: (rowId, joint) => {
        if (!joint.partAId || !joint.partBId || joint.partAId === joint.partBId) {
          return false;
        }
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        if (!targetRow) return false;
        if (
          isExplicitRowLocked(prev, rowId) ||
          isPartOrLayerLocked(prev, rowId, joint.partAId) ||
          isPartOrLayerLocked(prev, rowId, joint.partBId)
        ) {
          set({
            lockBlockedMessage:
              'یکی از قطعات متصل‌شده یا لایه آن قفل است؛ امکان تنظیم اتصال بدون بازکردن قفل وجود ندارد.',
          });
          return false;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          const curJoints = asm.joints ?? [];
          const existingIdx = curJoints.findIndex(
            j =>
              (j.partAId === joint.partAId && j.partBId === joint.partBId) ||
              (j.partAId === joint.partBId && j.partBId === joint.partAId),
          );
          if (existingIdx >= 0) {
            const existingId = curJoints[existingIdx]!.jointId;
            asm.joints = curJoints.map((j, i) =>
              i === existingIdx ? { ...deepClone(joint), jointId: existingId } : j,
            );
          } else {
            asm.joints = [...curJoints, deepClone(joint)];
          }
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`upsertParametricPairJoint:${joint.partAId}-${joint.partBId}`, { ...prev, rows }, true);
        return true;
      },

      upsertParametricPairConstraint: (rowId, constraint) => {
        const prev = get().draft;
        const touchedParts = [
          constraint.targetPartId,
          constraint.referencePartId,
          ...(constraint.referencePartIds ?? []),
          ...(constraint.targetPartIds ?? []),
        ].filter((id): id is string => Boolean(id));
        if (
          isExplicitRowLocked(prev, rowId) ||
          touchedParts.some(pid => isPartOrLayerLocked(prev, rowId, pid))
        ) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          const curConstraints = asm.constraints ?? [];
          const existingIdx = curConstraints.findIndex(
            c =>
              c.kind === constraint.kind &&
              c.axis === constraint.axis &&
              ((c.targetPartId === constraint.targetPartId &&
                c.referencePartId === constraint.referencePartId) ||
                (c.targetPartId === constraint.referencePartId &&
                  c.referencePartId === constraint.targetPartId)),
          );
          if (existingIdx >= 0) {
            const existingId = curConstraints[existingIdx]!.constraintId;
            asm.constraints = curConstraints.map((c, i) =>
              i === existingIdx ? { ...deepClone(constraint), constraintId: existingId } : c,
            );
          } else {
            asm.constraints = [...curConstraints, deepClone(constraint)];
          }
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`upsertParametricPairConstraint:${constraint.kind}`, { ...prev, rows }, true);
      },

      addParametricConstraint: (rowId, constraint) => {
        const prev = get().draft;
        const touchedParts = [
          constraint.targetPartId,
          constraint.referencePartId,
          ...(constraint.referencePartIds ?? []),
          ...(constraint.targetPartIds ?? []),
        ].filter((id): id is string => Boolean(id));
        if (
          isExplicitRowLocked(prev, rowId) ||
          touchedParts.some(pid => isPartOrLayerLocked(prev, rowId, pid))
        ) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.constraints = [...(asm.constraints ?? []), deepClone(constraint)];
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`addParametricConstraint:${constraint.kind}`, { ...prev, rows }, true);
      },

      removeParametricConstraint: (rowId, constraintId) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        const existingConstraint = (
          (targetRow?.spec as unknown as ParametricAssemblySpec | undefined)?.constraints ?? []
        ).find(c => c.constraintId === constraintId);
        const touchedParts = existingConstraint
          ? [
              existingConstraint.targetPartId,
              existingConstraint.referencePartId,
              ...(existingConstraint.referencePartIds ?? []),
              ...(existingConstraint.targetPartIds ?? []),
            ].filter((id): id is string => Boolean(id))
          : [];
        if (
          isExplicitRowLocked(prev, rowId) ||
          touchedParts.some(pid => isPartOrLayerLocked(prev, rowId, pid))
        ) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.constraints = (asm.constraints ?? []).filter(c => c.constraintId !== constraintId);
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`removeParametricConstraint:${constraintId}`, { ...prev, rows }, true);
      },

      recoverLastValidParametricState: () => {
        const snap = get().lastValidParametricDraft;
        if (!snap) return false;
        commitDraft('recoverLastValidParametricState', snap, true);
        return true;
      },

      resetParametricPartOverride: (rowId, partId, fieldKey = 'widthMm', action = 'reset') => {
        const prev = get().draft;
        if (isPartOrLayerLocked(prev, rowId, partId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          const conflictMatch = (asm.overrideConflicts ?? []).find(
            c => c.partId === partId && c.field === fieldKey,
          );
          if (conflictMatch) {
            const nextAsm = resolvePartOverrideConflict(
              asm,
              conflictMatch.conflictId,
              action === 'keep' ? 'keep_detached' : 'revert_to_default',
            );
            return { ...r, spec: nextAsm as unknown as Record<string, unknown> };
          }
          asm.parts = (asm.parts ?? []).map(p =>
            p.partId === partId && action === 'reset' ? resetToInherited(p, fieldKey) : p,
          );
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`resetParametricPartOverride:${partId}`, { ...prev, rows }, true);
      },

      resetAllParametricPartOverrides: (rowId, partId) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        if (!targetRow) return;
        if (isPartOrLayerLocked(prev, rowId, partId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return;
        }
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.parts = (asm.parts ?? []).map(p => {
            if (p.partId !== partId) return p;
            let cur: ParametricPart = p;
            for (const key of Object.keys(p.overrides ?? {})) {
              cur = resetToInherited(cur, key);
            }
            return cur;
          });
          if (Array.isArray(asm.overrideConflicts)) {
            const remaining = asm.overrideConflicts.filter(c => c.partId !== partId);
            if (remaining.length > 0) asm.overrideConflicts = remaining;
            else delete asm.overrideConflicts;
          }
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`resetAllParametricPartOverrides:${partId}`, { ...prev, rows }, true);
      },

      updateParametricPart: (rowId, partId, patch) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(
          r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY',
        );
        if (!targetRow) return false;
        const prevAsm = targetRow.spec as unknown as ParametricAssemblySpec;
        const prevPart = (prevAsm.parts ?? []).find(p => p.partId === partId);
        if (!prevPart) return false;

        const hasStructuralOrPropPatch = Boolean(
          patch.label !== undefined ||
            patch.dimsMm !== undefined ||
            patch.materialId !== undefined ||
            patch.materialType !== undefined ||
            patch.finish !== undefined ||
            patch.grainDirection !== undefined ||
            (patch.visibilityFlags &&
              (patch.visibilityFlags.exteriorVisible !== undefined ||
                patch.visibilityFlags.concealedStructure !== undefined ||
                patch.visibilityFlags.excludeFromBuild !== undefined)),
        );
        if (hasStructuralOrPropPatch && isPartOrLayerLocked(prev, rowId, partId)) {
          set({ lockBlockedMessage: DEFAULT_LOCK_BLOCKED_FA });
          return false;
        }

        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.parts = (asm.parts ?? []).map(p => {
            if (p.partId !== partId) return p;
            let nextPart: ParametricPart = {
              ...p,
              dimsMm: { ...p.dimsMm },
              visibilityFlags: {
                hiddenInScene: p.visibilityFlags?.hiddenInScene ?? false,
                exteriorVisible: p.visibilityFlags?.exteriorVisible ?? true,
                concealedStructure: p.visibilityFlags?.concealedStructure ?? false,
                excludeFromBuild: p.visibilityFlags?.excludeFromBuild ?? false,
              },
              ...(p.overrides ? { overrides: deepClone(p.overrides) } : {}),
            };

            const setOverride = (key: string, value: unknown, fallbackBase?: unknown) => {
              const curOv = nextPart.overrides ?? {};
              const existingBase = curOv[key]?.baseValue;
              const baseValue = existingBase !== undefined ? existingBase : fallbackBase;
              nextPart.overrides = {
                ...curOv,
                [key]: {
                  value,
                  provenance: 'override',
                  isOverridden: true,
                  ...(baseValue !== undefined ? { baseValue } : {}),
                },
              };
            };

            if (patch.label !== undefined) {
              const trimmed = patch.label.trim();
              if (trimmed) {
                const oldLabel = p.label;
                nextPart.label = trimmed;
                setOverride('label', trimmed, oldLabel);
              }
            }

            if (patch.dimsMm) {
              for (const k of ['widthMm', 'heightMm', 'thicknessMm'] as const) {
                const val = patch.dimsMm[k];
                if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
                  const oldDim = p.dimsMm[k];
                  nextPart.dimsMm[k] = val;
                  setOverride(k, val, oldDim);
                }
              }
            }

            if (patch.materialId !== undefined) {
              if (patch.materialId === null) {
                nextPart = resetToInherited(nextPart, 'materialId');
              } else {
                const matId = patch.materialId.trim();
                if (matId) {
                  const oldMatId = p.materialId;
                  nextPart.materialId = matId;
                  if (patch.materialType !== undefined) {
                    const matType = patch.materialType?.trim();
                    if (matType) nextPart.materialType = matType;
                    else delete nextPart.materialType;
                  }
                  setOverride('materialId', matId, oldMatId);
                }
              }
            }

            if (patch.finish !== undefined) {
              if (patch.finish === null || !patch.finish.trim()) {
                if (nextPart.overrides?.finish) {
                  nextPart = resetToInherited(nextPart, 'finish');
                } else {
                  delete nextPart.finish;
                }
              } else {
                const fin = patch.finish.trim();
                const oldFin = p.finish;
                nextPart.finish = fin;
                setOverride('finish', fin, oldFin);
              }
            }

            if (patch.grainDirection !== undefined) {
              if (patch.grainDirection === null) {
                nextPart = resetToInherited(nextPart, 'grainDirection');
              } else {
                const oldGrain = p.grainDirection;
                nextPart.grainDirection = patch.grainDirection;
                setOverride('grainDirection', patch.grainDirection, oldGrain);
              }
            }

            if (patch.visibilityFlags) {
              nextPart.visibilityFlags = {
                ...nextPart.visibilityFlags,
                ...patch.visibilityFlags,
              };
              if (
                patch.visibilityFlags.concealedStructure !== undefined &&
                nextPart.materialRole !== 'LAMINATION_CORE'
              ) {
                nextPart.materialRole = patch.visibilityFlags.concealedStructure
                  ? 'HIDDEN_SUBSTRUCTURE'
                  : 'VISIBLE_FACADE';
              }
            }

            return nextPart;
          });
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });

        commitDraft(`updateParametricPart:${partId}`, { ...prev, rows }, true);
        return true;
      },

      togglePartLock: (rowId, partId, locked) => {
        const prev = get().draft;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
          const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
          asm.parts = (asm.parts ?? []).map(p =>
            p.partId === partId ? { ...p, locked } : p,
          );
          return { ...r, spec: asm as unknown as Record<string, unknown> };
        });
        commitDraft(`togglePartLock:${partId}`, { ...prev, rows }, true);
      },

      assignPartToLayer: (rowId, partId, layerId) => {
        const prev = get().draft;
        const targetRow = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY');
        if (!targetRow) return false;
        if (isPartOrLayerLocked(prev, rowId, partId)) {
          set({
            lockBlockedMessage:
              'این قطعه یا لایه فعلی آن قفل است؛ برای انتقال بین لایه‌ها ابتدا قفل را باز کنید.',
          });
          return false;
        }
        const asm = deepClone(targetRow.spec as unknown as ParametricAssemblySpec);
        const layers = Array.isArray(asm.layers) && asm.layers.length > 0 ? asm.layers : createDefaultDesignLayers();
        const destLayer = layers.find(l => l.layerId === layerId);
        if (destLayer?.locked) {
          set({
            lockBlockedMessage: `لایه مقصد «${destLayer.nameFa}» قفل است؛ ابتدا قفل آن را باز کنید.`,
          });
          return false;
        }
        let found = false;
        asm.parts = (asm.parts ?? []).map(p => {
          if (p.partId !== partId) return p;
          found = true;
          return { ...p, layerId };
        });
        if (!found) return false;
        const rows = prev.rows.map(r =>
          r.studioRowId === rowId ? { ...r, spec: asm as unknown as Record<string, unknown> } : r,
        );
        commitDraft(`assignPartToLayer:${partId}`, { ...prev, rows }, true);
        return true;
      },

      setRowHiddenInScene: (rowId, hidden) => {
        const prev = get().draft;
        const target = prev.rows.find(r => r.studioRowId === rowId);
        if (!target) return;
        const rowLayerId = target.kind !== 'PARAMETRIC_ASSEMBLY' ? resolveRowLayerId(target) : null;
        const isDraftLayerHidden = Boolean(
          rowLayerId &&
            Array.isArray(prev.layers) &&
            prev.layers.some(l => l.layerId === rowLayerId && l.visible === false),
        );
        if (hidden && Boolean(target.hiddenInScene)) return;
        if (!hidden && !target.hiddenInScene && !isDraftLayerHidden) return;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (hidden) return { ...r, hiddenInScene: true };
          const { hiddenInScene: _drop, ...rest } = r;
          void _drop;
          return rest as StudioRow;
        });
        const layers =
          !hidden && isDraftLayerHidden && rowLayerId && Array.isArray(prev.layers)
            ? prev.layers.map(l => (l.layerId === rowLayerId ? { ...l, visible: true } : l))
            : prev.layers;
        commitDraft(
          `setRowHiddenInScene:${rowId}`,
          { ...prev, rows, ...(layers ? { layers } : {}) },
          true,
        );
        const iso = get().sceneIsolation;
        if (hidden && iso?.rowId === rowId) set({ sceneIsolation: null });
      },

      setRowLocked: (rowId, locked) => {
        const prev = get().draft;
        const target = prev.rows.find(r => r.studioRowId === rowId);
        if (!target || Boolean(target.locked) === locked) return;
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (locked) return { ...r, locked: true };
          const { locked: _drop, ...rest } = r;
          void _drop;
          return rest as StudioRow;
        });
        commitDraft(`setRowLocked:${rowId}`, { ...prev, rows }, true);
      },

      toggleDesignLayerVisible: (layerId, visible, rowId) => {
        const prev = get().draft;
        if (rowId) {
          const target = prev.rows.find(r => r.studioRowId === rowId && r.kind === 'PARAMETRIC_ASSEMBLY');
          if (!target) return;
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId || r.kind !== 'PARAMETRIC_ASSEMBLY') return r;
            const asm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            const layers =
              Array.isArray(asm.layers) && asm.layers.length > 0
                ? asm.layers
                : createDefaultDesignLayers();
            asm.layers = layers.map(l => (l.layerId === layerId ? { ...l, visible } : l));
            asm.parts = (asm.parts ?? []).map(p =>
              (p.layerId ?? 'layer-structure') === layerId
                ? {
                    ...p,
                    visibilityFlags: {
                      hiddenInScene: !visible,
                      exteriorVisible: p.visibilityFlags?.exteriorVisible ?? true,
                      concealedStructure: p.visibilityFlags?.concealedStructure ?? false,
                      excludeFromBuild: p.visibilityFlags?.excludeFromBuild ?? false,
                    },
                  }
                : p,
            );
            return { ...r, spec: asm as unknown as Record<string, unknown> };
          });
          commitDraft(`toggleDesignLayerVisible:${layerId}`, { ...prev, rows }, true);
          return;
        }
        const layers =
          Array.isArray(prev.layers) && prev.layers.length > 0
            ? prev.layers
            : createDefaultDesignLayers();
        commitDraft(
          `toggleDesignLayerVisible:${layerId}`,
          {
            ...prev,
            layers: layers.map(l => (l.layerId === layerId ? { ...l, visible } : l)),
          },
          true,
        );
      },

      toggleScenePartHidden: (rowId, partKey, partId) => {
        const prev = get().draft;
        const target = prev.rows.find(r => r.studioRowId === rowId);
        if (!target || !partKey) return;
        if (target.kind === 'FLAT_PANEL') {
          // A flat panel is a single part: its eye is the row eye.
          get().setRowHiddenInScene(rowId, !target.hiddenInScene);
          return;
        }
        if (target.kind === 'PARAMETRIC_ASSEMBLY') {
          const asm = target.spec as unknown as ParametricAssemblySpec;
          const part = findParametricPartForKey(asm, partKey, partId);
          if (!part) return;
          const partLayerId = part.layerId ?? 'layer-structure';
          const layersList = Array.isArray(asm.layers) ? asm.layers : [];
          const partLayer = layersList.find(l => l.layerId === partLayerId);
          const isLayerHidden = Boolean(partLayer && partLayer.visible === false);
          const nextHidden = !part.visibilityFlags?.hiddenInScene;
          const rows = prev.rows.map(r => {
            if (r.studioRowId !== rowId) return r;
            const nextAsm = deepClone(r.spec as unknown as ParametricAssemblySpec);
            if (isLayerHidden && Array.isArray(nextAsm.layers)) {
              nextAsm.layers = nextAsm.layers.map(l =>
                l.layerId === partLayerId ? { ...l, visible: true } : l,
              );
            }
            nextAsm.parts = (nextAsm.parts ?? []).map(p => {
              if (isLayerHidden && (p.layerId ?? 'layer-structure') === partLayerId) {
                return {
                  ...p,
                  visibilityFlags: {
                    hiddenInScene: p.partId !== part.partId,
                    exteriorVisible: p.visibilityFlags?.exteriorVisible ?? true,
                    concealedStructure: p.visibilityFlags?.concealedStructure ?? false,
                    excludeFromBuild: p.visibilityFlags?.excludeFromBuild ?? false,
                  },
                };
              }
              return p.partId === part.partId
                ? {
                    ...p,
                    visibilityFlags: {
                      hiddenInScene: nextHidden,
                      exteriorVisible: p.visibilityFlags?.exteriorVisible ?? true,
                      concealedStructure: p.visibilityFlags?.concealedStructure ?? false,
                      excludeFromBuild: p.visibilityFlags?.excludeFromBuild ?? false,
                    },
                  }
                : p;
            });
            return { ...r, spec: nextAsm as unknown as Record<string, unknown> };
          });
          commitDraft(`toggleScenePartHidden:${part.partId}`, { ...prev, rows }, true);
          return;
        }
        const current = Array.isArray(target.hiddenPartKeys) ? target.hiddenPartKeys : [];
        const nextKeys = current.includes(partKey)
          ? current.filter(k => k !== partKey)
          : [...current, partKey];
        const rows = prev.rows.map(r => {
          if (r.studioRowId !== rowId) return r;
          if (nextKeys.length > 0) return { ...r, hiddenPartKeys: nextKeys };
          const { hiddenPartKeys: _drop, ...rest } = r;
          void _drop;
          return rest as StudioRow;
        });
        commitDraft(`toggleScenePartHidden:${rowId}:${partKey}`, { ...prev, rows }, true);
      },

      showAllInScene: () => {
        const prev = get().draft;
        if (countHiddenSceneItems(prev) === 0) {
          if (get().sceneIsolation) set({ sceneIsolation: null });
          return;
        }
        const rows = prev.rows.map(r => {
          const { hiddenInScene: _h, hiddenPartKeys: _k, ...rest } = r;
          void _h;
          void _k;
          if (rest.kind !== 'PARAMETRIC_ASSEMBLY') return rest as StudioRow;
          const asm = deepClone(rest.spec as unknown as ParametricAssemblySpec);
          if (Array.isArray(asm.layers)) {
            asm.layers = asm.layers.map(l => (l.visible === false ? { ...l, visible: true } : l));
          }
          asm.parts = (asm.parts ?? []).map(p =>
            p.visibilityFlags?.hiddenInScene
              ? { ...p, visibilityFlags: { ...p.visibilityFlags, hiddenInScene: false } }
              : p,
          );
          return { ...rest, spec: asm as unknown as Record<string, unknown> } as StudioRow;
        });
        const layers = Array.isArray(prev.layers)
          ? prev.layers.map(l => (l.visible === false ? { ...l, visible: true } : l))
          : prev.layers;
        commitDraft('showAllInScene', { ...prev, rows, ...(layers ? { layers } : {}) }, true);
        set({ sceneIsolation: null });
      },

      setSceneIsolation: target => set({ sceneIsolation: target }),

      notifyLockBlocked: (messageFa = DEFAULT_LOCK_BLOCKED_FA) => {
        set({ lockBlockedMessage: messageFa });
      },

      clearLockBlockedMessage: () => {
        set({ lockBlockedMessage: null });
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
          selectedRowIds: [...cmd.beforeSelectedRowIds],
          ...cmd.beforePieces,
          compileSeq: prev.compileSeq + 1,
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
          selectedRowIds: [...cmd.afterSelectedRowIds],
          ...(cmd.beforePieces ? clearedPieces : {}),
          compileSeq: prev.compileSeq + 1,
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
