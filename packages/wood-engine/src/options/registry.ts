import { z } from 'zod';
import { edgeBandsSchema, nonNegativeMm } from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { Station } from '../routing/index.js';
import type {
  EngineeringOptionDefinition,
  OptionEvalContext,
  OptionRowKind,
  OptionScope,
  OptionValue,
  ResolvedOptionEntry,
} from './types.js';

const ALL_KINDS: readonly OptionRowKind[] = ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'];

function isActiveNonNeutralValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean !== '' && clean !== 'none' && clean !== 'auto' && clean !== '0';
  }
  if (typeof val === 'number') return Number.isFinite(val) && val > 0;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'object') {
    return Object.values(val as Record<string, unknown>).some(v => isActiveNonNeutralValue(v));
  }
  return true;
}

function matchesRulePredicate(
  predicate: string,
  resolvedValues: Record<string, { enabled: boolean; value: unknown }>,
): boolean {
  const neqIdx = predicate.indexOf('!=');
  if (neqIdx > 0) {
    const targetId = predicate.slice(0, neqIdx).trim();
    const expected = predicate.slice(neqIdx + 2).trim();
    const entry = resolvedValues[targetId];
    if (!entry || !entry.enabled) return false;
    return String(entry.value ?? '') !== expected;
  }
  const eqIdx = predicate.indexOf('=');
  if (eqIdx > 0) {
    const targetId = predicate.slice(0, eqIdx).trim();
    const expected = predicate.slice(eqIdx + 1).trim();
    const entry = resolvedValues[targetId];
    if (!entry || !entry.enabled) return false;
    return String(entry.value ?? '') === expected;
  }
  const entry = resolvedValues[predicate.trim()];
  if (!entry || !entry.enabled) return false;
  return isActiveNonNeutralValue(entry.value);
}

const finishCoatingSchema = z.enum(['POLYURETHANE', 'MEMBRANE', 'VENEER', 'HIGHGLOSS', 'RAW']);
const doubleSidedSchema = z.enum(['none', 'same_color', 'veneer_both']);
const glassPatternSchema = z.enum(['none', '1x1', '2x2', '3x2', '4x2']);
const slatPatternSchema = z.enum(['none', 'vertical', 'horizontal']);
const stripedPatternSchema = z.enum(['none', 'vertical', 'horizontal']);
const linerSchema = z.enum(['none', 'vertical', 'horizontal', 'recessed', 'surface']);
const hingeSideSchema = z.enum(['none', 'left', 'right', 'top']);
const handleTypeSchema = z.enum([
  'none',
  'two_hole_96',
  'two_hole_128',
  'two_hole_160',
  'two_hole_192',
  'two_hole_320',
  'knob',
  'gola_top',
  'gola_bottom',
  'tip_on',
]);
const handlePositionSchema = z.enum(['auto', 'top', 'bottom', 'center', 'left', 'right']);
const shelfPinsSchema = z.enum(['none', 'system32_full', 'system32_mid']);
export const miterSideEdgesSchema = z.strictObject({
  L1: z.boolean().optional(),
  L2: z.boolean().optional(),
  W1: z.boolean().optional(),
  W2: z.boolean().optional(),
});
export type MiterSideEdges = z.infer<typeof miterSideEdgesSchema>;

export const miterConfigSchema = z.strictObject({
  front: miterSideEdgesSchema.optional(),
  back: miterSideEdgesSchema.optional(),
});
export type MiterConfig = z.infer<typeof miterConfigSchema>;

export const legacyMiterEnumSchema = z.enum([
  'none',
  '1',
  '2',
  '4',
  '45_top',
  '45_bottom',
  '45_left',
  '45_right',
  '45_all',
]);
export type LegacyMiterMode = z.infer<typeof legacyMiterEnumSchema>;

const miterSchema = z.union([legacyMiterEnumSchema, miterConfigSchema]);
export type MiterOptionValue = z.infer<typeof miterSchema>;

export interface NormalizedMiterConfig {
  front: { L1: boolean; L2: boolean; W1: boolean; W2: boolean };
  back: { L1: boolean; L2: boolean; W1: boolean; W2: boolean };
}

export function normalizeMiterValue(val: unknown): NormalizedMiterConfig {
  const empty = {
    front: { L1: false, L2: false, W1: false, W2: false },
    back: { L1: false, L2: false, W1: false, W2: false },
  };
  if (val === undefined || val === null) return empty;
  if (typeof val === 'string') {
    switch (val) {
      case 'none':
      case 'DISABLED':
      case 'EXPLICIT_ZERO':
      case 'INHERITED':
        return empty;
      case '45_all':
      case '4':
        return {
          front: { L1: true, L2: true, W1: true, W2: true },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      case '2':
        return {
          front: { L1: true, L2: true, W1: false, W2: false },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      case '1':
      case '45_left':
        return {
          front: { L1: true, L2: false, W1: false, W2: false },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      case '45_right':
        return {
          front: { L1: false, L2: true, W1: false, W2: false },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      case '45_top':
        return {
          front: { L1: false, L2: false, W1: true, W2: false },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      case '45_bottom':
        return {
          front: { L1: false, L2: false, W1: false, W2: true },
          back: { L1: false, L2: false, W1: false, W2: false },
        };
      default:
        return empty;
    }
  }
  if (typeof val === 'object') {
    const obj = val as Partial<MiterConfig>;
    return {
      front: {
        L1: Boolean(obj.front?.L1),
        L2: Boolean(obj.front?.L2),
        W1: Boolean(obj.front?.W1),
        W2: Boolean(obj.front?.W2),
      },
      back: {
        L1: Boolean(obj.back?.L1),
        L2: Boolean(obj.back?.L2),
        W1: Boolean(obj.back?.W1),
        W2: Boolean(obj.back?.W2),
      },
    };
  }
  return empty;
}

export function isMiterActive(val: unknown): boolean {
  const n = normalizeMiterValue(val);
  return (
    n.front.L1 ||
    n.front.L2 ||
    n.front.W1 ||
    n.front.W2 ||
    n.back.L1 ||
    n.back.L2 ||
    n.back.W1 ||
    n.back.W2
  );
}

export function compactMiterValue(cfg: NormalizedMiterConfig): MiterOptionValue {
  const frontAny = cfg.front.L1 || cfg.front.L2 || cfg.front.W1 || cfg.front.W2;
  const backAny = cfg.back.L1 || cfg.back.L2 || cfg.back.W1 || cfg.back.W2;
  if (!frontAny && !backAny) return 'none';
  if (
    cfg.front.L1 &&
    cfg.front.L2 &&
    cfg.front.W1 &&
    cfg.front.W2 &&
    !backAny
  ) {
    return '45_all';
  }
  const front: MiterSideEdges = {};
  if (cfg.front.L1) front.L1 = true;
  if (cfg.front.L2) front.L2 = true;
  if (cfg.front.W1) front.W1 = true;
  if (cfg.front.W2) front.W2 = true;
  const back: MiterSideEdges = {};
  if (cfg.back.L1) back.L1 = true;
  if (cfg.back.L2) back.L2 = true;
  if (cfg.back.W1) back.W1 = true;
  if (cfg.back.W2) back.W2 = true;
  const out: MiterConfig = {};
  if (frontAny) out.front = front;
  if (backAny) out.back = back;
  return out;
}

const positiveMm = nonNegativeMm.refine(v => v > 0, {
  message: 'Thickness/depth must be > 0',
});

export const doublingEdgeDetailSchema = z.strictObject({
  enabled: z.boolean(),
  depthMm: positiveMm.optional(),
  layerThicknessesMm: z.array(positiveMm).min(1).max(3).optional(),
});
export type DoublingEdgeDetail = z.infer<typeof doublingEdgeDetailSchema>;

export const panelDoublingEdgesSchema = z.strictObject({
  W1: doublingEdgeDetailSchema.optional(),
  W2: doublingEdgeDetailSchema.optional(),
  L1: doublingEdgeDetailSchema.optional(),
  L2: doublingEdgeDetailSchema.optional(),
});
export type PanelDoublingEdges = z.infer<typeof panelDoublingEdgesSchema>;

export const panelDoublingConfigSchema = z.strictObject({
  mode: z.enum(['NONE', 'EDGE_STRIP', 'FULL_LAMINATION']),
  layerThicknessesMm: z.array(positiveMm).min(1).max(3).optional(),
  defaultDepthMm: positiveMm.optional(),
  edges: panelDoublingEdgesSchema.optional(),
  cornerJoint: z.enum(['BUTT', 'MITER_45']).optional(),
  laminationTrimOversizeMm: nonNegativeMm.optional(),
  useSubstructureOffcut: z.boolean().optional(),
});
export type PanelDoublingConfig = z.infer<typeof panelDoublingConfigSchema>;

export const panelDoublingOptionSchema = z.union([
  z.literal('none'),
  panelDoublingConfigSchema,
]);
export type PanelDoublingOptionValue = z.infer<typeof panelDoublingOptionSchema>;

export interface NormalizedDoublingEdge {
  enabled: boolean;
  depthMm: number;
  layerThicknessesMm: number[];
  hasCustomOverride: boolean;
  totalAddedThicknessMm: number;
  totalThicknessMm: number;
}

export interface NormalizedPanelDoubling {
  mode: 'NONE' | 'EDGE_STRIP' | 'FULL_LAMINATION';
  baseThicknessMm: number;
  defaultLayerThicknessesMm: number[];
  defaultDepthMm: number;
  cornerJoint: 'BUTT' | 'MITER_45';
  laminationTrimOversizeMm: number;
  useSubstructureOffcut: boolean;
  edges: {
    W1: NormalizedDoublingEdge;
    W2: NormalizedDoublingEdge;
    L1: NormalizedDoublingEdge;
    L2: NormalizedDoublingEdge;
  };
  activeEdgeKeys: ('W1' | 'W2' | 'L1' | 'L2')[];
  maxEffectiveThicknessMm: number;
  maxTotalLayersCount: number;
}

const round3Opt = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

export function normalizePanelDoublingValue(
  val: unknown,
  baseThicknessMm = 16,
): NormalizedPanelDoubling {
  const safeBase =
    typeof baseThicknessMm === 'number' && Number.isFinite(baseThicknessMm) && baseThicknessMm > 0
      ? round3Opt(baseThicknessMm)
      : 16;

  const makeEmptyEdge = (defaultDepth: number, defaultLayers: number[]): NormalizedDoublingEdge => ({
    enabled: false,
    depthMm: defaultDepth,
    layerThicknessesMm: [...defaultLayers],
    hasCustomOverride: false,
    totalAddedThicknessMm: 0,
    totalThicknessMm: safeBase,
  });

  if (!val || val === 'none' || val === 'NONE' || val === 'DISABLED' || val === 'EXPLICIT_ZERO' || typeof val !== 'object') {
    const defLayers = [safeBase];
    return {
      mode: 'NONE',
      baseThicknessMm: safeBase,
      defaultLayerThicknessesMm: defLayers,
      defaultDepthMm: 70,
      cornerJoint: 'BUTT',
      laminationTrimOversizeMm: 5,
      useSubstructureOffcut: true,
      edges: {
        W1: makeEmptyEdge(70, defLayers),
        W2: makeEmptyEdge(70, defLayers),
        L1: makeEmptyEdge(70, defLayers),
        L2: makeEmptyEdge(70, defLayers),
      },
      activeEdgeKeys: [],
      maxEffectiveThicknessMm: safeBase,
      maxTotalLayersCount: 1,
    };
  }

  const obj = val as Partial<PanelDoublingConfig>;
  const mode: NormalizedPanelDoubling['mode'] =
    obj.mode === 'EDGE_STRIP' || obj.mode === 'FULL_LAMINATION' ? obj.mode : 'NONE';
  const defaultLayerThicknessesMm =
    Array.isArray(obj.layerThicknessesMm) && obj.layerThicknessesMm.length > 0
      ? obj.layerThicknessesMm
          .slice(0, 3)
          .map(t => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? round3Opt(t) : safeBase))
      : [safeBase];
  const defaultDepthMm =
    typeof obj.defaultDepthMm === 'number' && Number.isFinite(obj.defaultDepthMm) && obj.defaultDepthMm > 0
      ? round3Opt(obj.defaultDepthMm)
      : 70;
  const cornerJoint: 'BUTT' | 'MITER_45' = obj.cornerJoint === 'MITER_45' ? 'MITER_45' : 'BUTT';
  const laminationTrimOversizeMm =
    typeof obj.laminationTrimOversizeMm === 'number' &&
    Number.isFinite(obj.laminationTrimOversizeMm) &&
    obj.laminationTrimOversizeMm >= 0
      ? round3Opt(obj.laminationTrimOversizeMm)
      : 5;
  const useSubstructureOffcut = obj.useSubstructureOffcut !== false;

  const resolveEdge = (key: 'W1' | 'W2' | 'L1' | 'L2'): NormalizedDoublingEdge => {
    const raw = obj.edges?.[key];
    const enabled = mode === 'EDGE_STRIP' && Boolean(raw?.enabled);
    const hasCustomDepth =
      typeof raw?.depthMm === 'number' && Number.isFinite(raw.depthMm) && raw.depthMm > 0;
    const hasCustomLayers =
      Array.isArray(raw?.layerThicknessesMm) && raw.layerThicknessesMm.length > 0;
    const depthMm = hasCustomDepth ? round3Opt(raw!.depthMm!) : defaultDepthMm;
    const layerThicknessesMm = hasCustomLayers
      ? raw!
          .layerThicknessesMm!.slice(0, 3)
          .map(t => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? round3Opt(t) : safeBase))
      : [...defaultLayerThicknessesMm];
    const totalAddedThicknessMm = enabled
      ? round3Opt(layerThicknessesMm.reduce((sum, t) => sum + t, 0))
      : 0;
    return {
      enabled,
      depthMm,
      layerThicknessesMm,
      hasCustomOverride: hasCustomDepth || hasCustomLayers,
      totalAddedThicknessMm,
      totalThicknessMm: round3Opt(safeBase + totalAddedThicknessMm),
    };
  };

  const edges = {
    W1: resolveEdge('W1'),
    W2: resolveEdge('W2'),
    L1: resolveEdge('L1'),
    L2: resolveEdge('L2'),
  };
  const edgeKeys: ('W1' | 'W2' | 'L1' | 'L2')[] = ['W1', 'W2', 'L1', 'L2'];
  const activeEdgeKeys = mode === 'EDGE_STRIP' ? edgeKeys.filter(k => edges[k].enabled) : [];

  let maxEffectiveThicknessMm = safeBase;
  let maxTotalLayersCount = 1;
  if (mode === 'FULL_LAMINATION') {
    const added = round3Opt(defaultLayerThicknessesMm.reduce((sum, t) => sum + t, 0));
    maxEffectiveThicknessMm = round3Opt(safeBase + added);
    maxTotalLayersCount = 1 + defaultLayerThicknessesMm.length;
  } else if (mode === 'EDGE_STRIP' && activeEdgeKeys.length > 0) {
    for (const k of activeEdgeKeys) {
      const e = edges[k];
      if (e.totalThicknessMm > maxEffectiveThicknessMm) {
        maxEffectiveThicknessMm = e.totalThicknessMm;
      }
      const cnt = 1 + e.layerThicknessesMm.length;
      if (cnt > maxTotalLayersCount) {
        maxTotalLayersCount = cnt;
      }
    }
  }

  return {
    mode,
    baseThicknessMm: safeBase,
    defaultLayerThicknessesMm,
    defaultDepthMm,
    cornerJoint,
    laminationTrimOversizeMm,
    useSubstructureOffcut,
    edges,
    activeEdgeKeys,
    maxEffectiveThicknessMm,
    maxTotalLayersCount,
  };
}

export function isPanelDoublingActive(val: unknown): boolean {
  if (!val || val === 'none' || val === 'NONE' || val === 'DISABLED' || val === 'EXPLICIT_ZERO') {
    return false;
  }
  if (typeof val !== 'object') return false;
  const obj = val as Partial<PanelDoublingConfig>;
  if (obj.mode === 'FULL_LAMINATION') return true;
  if (obj.mode === 'EDGE_STRIP') {
    const edges = obj.edges;
    if (!edges) return false;
    return Boolean(
      edges.W1?.enabled || edges.W2?.enabled || edges.L1?.enabled || edges.L2?.enabled,
    );
  }
  return false;
}

export function compactPanelDoublingValue(
  cfg: NormalizedPanelDoubling,
): PanelDoublingOptionValue {
  if (cfg.mode === 'NONE') return 'none';
  if (cfg.mode === 'EDGE_STRIP' && cfg.activeEdgeKeys.length === 0) return 'none';

  const out: PanelDoublingConfig = {
    mode: cfg.mode,
    layerThicknessesMm: [...cfg.defaultLayerThicknessesMm],
    useSubstructureOffcut: cfg.useSubstructureOffcut,
  };

  if (cfg.mode === 'FULL_LAMINATION') {
    out.laminationTrimOversizeMm = cfg.laminationTrimOversizeMm;
    return out;
  }

  out.defaultDepthMm = cfg.defaultDepthMm;
  out.cornerJoint = cfg.cornerJoint;

  const edgesOut: PanelDoublingEdges = {};
  const defaultLayersKey = cfg.defaultLayerThicknessesMm.join(',');
  for (const key of ['W1', 'W2', 'L1', 'L2'] as const) {
    const e = cfg.edges[key];
    if (!e.enabled) continue;
    const detail: DoublingEdgeDetail = { enabled: true };
    if (Math.abs(e.depthMm - cfg.defaultDepthMm) > 1e-4) {
      detail.depthMm = e.depthMm;
    }
    if (e.layerThicknessesMm.join(',') !== defaultLayersKey) {
      detail.layerThicknessesMm = [...e.layerThicknessesMm];
    }
    edgesOut[key] = detail;
  }
  out.edges = edgesOut;
  return out;
}
const backGrooveSchema = z.enum(['none', 'back_left', 'back_right', 'back_top', 'back_bottom']);
const steelStripSchema = z.enum(['none', 'gold', 'silver', 'black']);
const columnFlowerSchema = z.enum(['none', 'classic', 'neoclassic', 'fluted']);
const crownPlinthSchema = z.enum(['none', 'classic', 'neoclassic', 'modern']);
const columnCapitalSchema = z.enum(['none', 'classic', 'neoclassic', 'modern']);
const curveSkinMethodSchema = z.enum([
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
const columnConstructionMethodOptionSchema = z.enum([
  'AUTO',
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
const columnDimensionBasisOptionSchema = z.enum([
  'FINISHED_FACE',
  'RAW_CUT',
  'ASSEMBLY_OUTER',
]);
const columnWidthDistributionOptionSchema = z.enum([
  'AUTO_FROM_FORM',
  'EQUAL_SPLIT',
  'MANUAL_WITH_LOCKS',
]);
const surfaceMiterTimingOptionSchema = z.enum([
  'BEFORE_COATING',
  'AFTER_COATING',
]);
const grainDirectionSchema = z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']);
const packingLevelSchema = z.enum(['none', 'standard', 'premium']);

const definitionsList: EngineeringOptionDefinition<any>[] = [
  {
    id: 'finish.coating',
    schemaVersion: 1,
    valueSchema: finishCoatingSchema,
    zeroValue: 'RAW',
    workshopDefault: 'POLYURETHANE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
    routeStations: (val: z.infer<typeof finishCoatingSchema>): Station[] => {
      if (val === 'POLYURETHANE') return ['SANDING', 'PAINT'];
      if (val === 'MEMBRANE') return ['SANDING', 'GLUE', 'VACUUM', 'TRIM'];
      if (val === 'VENEER') return ['VENEER_PRESS', 'SANDING', 'TRIM'];
      return [];
    },
    pricingKey: 'finish.coating',
  },
  {
    id: 'finish.doubleSided',
    schemaVersion: 1,
    valueSchema: doubleSidedSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    routeStations: (val: z.infer<typeof doubleSidedSchema>): Station[] => {
      if (val === 'same_color') return ['SANDING', 'PAINT'];
      if (val === 'veneer_both') return ['VENEER_PRESS', 'SANDING', 'TRIM'];
      return [];
    },
    pricingKey: 'finish.doubleSided',
  },
  {
    id: 'finish.ralColor',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'finish.ralColor',
  },
  {
    id: 'finish.backRalColor',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    requires: ['finish.doubleSided'],
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'finish.backRalColor',
  },
  {
    id: 'finish.ralColorNameFa',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'finish.colorHex',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'finish.colorAssignMode',
    schemaVersion: 1,
    valueSchema: z.enum(['UNASSIGNED', 'RAL', 'CUSTOM', 'CATALOG']),
    zeroValue: 'UNASSIGNED',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'facade.doorModelCode',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'facade.doorModelCode',
  },
  {
    id: 'facade.glass',
    schemaVersion: 1,
    valueSchema: glassPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.slat', 'facade.striped'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'GLASS_CUTOUT',
            pattern: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'GLASS']),
    dfmRules: (val, ctx) => {
      if (val === 'none') return [];
      const issues: DfmIssue[] = [];
      if (
        (ctx.widthMm !== undefined && ctx.widthMm < 200) ||
        (ctx.heightMm !== undefined && ctx.heightMm < 200)
      ) {
        issues.push({
          code: 'GLASS_CUTOUT_PANEL_TOO_SMALL',
          severity: 'BLOCKED',
          message: `Panel (${ctx.widthMm ?? '?'}x${ctx.heightMm ?? '?'}mm) is too small for glass cutout ${val}.`,
          anchor: { ...(ctx.partId ? { partId: ctx.partId } : {}), field: 'facade.glass' },
        });
      }
      return issues;
    },
    pricingKey: 'facade.glass',
  },
  {
    id: 'facade.slat',
    schemaVersion: 1,
    valueSchema: slatPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.glass'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'SLAT_GROOVE',
            direction: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'facade.slat',
  },
  {
    id: 'facade.striped',
    schemaVersion: 1,
    valueSchema: stripedPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.glass'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'STRIPED_GROOVE',
            direction: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'facade.striped',
  },
  {
    id: 'facade.cornerRadiusMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['edge.miter'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val > 0
        ? [{
            type: 'CORNER_RADIUS',
            radiusMm: val,
            ...(ctx.edge ? { edge: ctx.edge } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }]
        : [],
    routeStations: (val) => (val > 0 ? ['CNC'] : []),
    dfmRules: (val, ctx) => {
      if (val <= 0) return [];
      const minDim = Math.min(ctx.widthMm ?? Infinity, ctx.heightMm ?? Infinity);
      if (Number.isFinite(minDim) && val * 2 >= minDim) {
        return [{
          code: 'CORNER_RADIUS_EXCEEDS_PANEL',
          severity: 'BLOCKED',
          message: `Corner radius (${val}mm) exceeds half the minimum panel span (${minDim}mm).`,
          anchor: { ...(ctx.partId ? { partId: ctx.partId } : {}), field: 'facade.cornerRadiusMm' },
        }];
      }
      return [];
    },
    pricingKey: 'facade.cornerRadiusMm',
  },
  {
    id: 'lighting.liner',
    schemaVersion: 1,
    valueSchema: linerSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'LIGHT_LINER_CHANNEL',
            mode: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'lighting.liner',
  },
  {
    id: 'hardware.hingeSide',
    schemaVersion: 1,
    valueSchema: hingeSideSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{ type: 'HINGE_CUP_DRILL', side: val, ...(ctx.faceId ? { faceId: ctx.faceId } : {}) }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'DRILL']),
    pricingKey: 'hardware.hingeSide',
  },
  {
    id: 'hardware.hingeCount',
    schemaVersion: 1,
    valueSchema: z.int().nonnegative(),
    zeroValue: 0,
    workshopDefault: 0,
    unit: 'count',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    requires: ['hardware.hingeSide'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val > 0 ? [{ type: 'HINGE_CUP_COUNT', count: val }] : []),
    routeStations: (val) => (val > 0 ? ['CNC', 'DRILL'] : []),
    pricingKey: 'hardware.hingeCount',
  },
  {
    id: 'hardware.handleType',
    schemaVersion: 1,
    valueSchema: handleTypeSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'HANDLE_PREP', handleType: val }]),
    routeStations: (val) =>
      val === 'none' ? [] : val === 'gola_top' || val === 'gola_bottom' ? ['CNC'] : ['DRILL'],
    pricingKey: 'hardware.handleType',
  },
  {
    id: 'hardware.handlePosition',
    schemaVersion: 1,
    valueSchema: handlePositionSchema,
    zeroValue: 'auto',
    workshopDefault: 'auto',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    requires: ['hardware.handleType'],
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'hardware.shelfPins',
    schemaVersion: 1,
    valueSchema: shelfPinsSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'SHELF_PIN_DRILL', mode: val }]),
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'DRILL']),
    pricingKey: 'hardware.shelfPins',
  },
  {
    id: 'edge.miter',
    schemaVersion: 1,
    valueSchema: miterSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE', 'EDGE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.cornerRadiusMm'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      !isMiterActive(val)
        ? []
        : [{
            type: 'MITER_45',
            mode: typeof val === 'string' ? val : 'custom_dual',
            miter: normalizeMiterValue(val),
            ...(ctx.edge ? { edge: ctx.edge } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (!isMiterActive(val) ? [] : ['MITER']),
    pricingKey: 'edge.miter',
  },
  {
    id: 'edge.doubling',
    schemaVersion: 1,
    valueSchema: panelDoublingOptionSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    routeStations: (val): Station[] => {
      if (!isPanelDoublingActive(val)) return [];
      const norm = normalizePanelDoublingValue(val);
      const stations: Station[] = ['GLUE', 'TRIM'];
      if (
        norm.mode === 'EDGE_STRIP' &&
        norm.cornerJoint === 'MITER_45' &&
        (norm.edges.W1.enabled || norm.edges.W2.enabled) &&
        (norm.edges.L1.enabled || norm.edges.L2.enabled)
      ) {
        stations.push('MITER');
      }
      return stations;
    },
    pricingKey: 'edge.doubling',
  },
  {
    id: 'edge.bandsMm',
    schemaVersion: 1,
    valueSchema: edgeBandsSchema,
    zeroValue: {},
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: true,
    routeStations: (val) =>
      Object.values(val).some(v => typeof v === 'number' && v > 0) ? ['EDGE'] : [],
    pricingKey: 'edge.bandsMm',
  },
  {
    id: 'edge.thicknessMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 2,
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: true,
    pricingKey: 'edge.thicknessMm',
  },
  {
    id: 'edge.backGroove',
    schemaVersion: 1,
    valueSchema: backGrooveSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'BACK_GROOVE', side: val }]),
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'edge.backGroove',
  },
  {
    id: 'decor.steelStrip',
    schemaVersion: 1,
    valueSchema: steelStripSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'STEEL_INLAY_GROOVE',
            finish: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'decor.steelStrip',
  },
  {
    id: 'decor.columnFlower',
    schemaVersion: 1,
    valueSchema: columnFlowerSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['COLUMN', 'FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'DECOR_COLUMN_FLOWER',
            style: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['ASSM']),
    pricingKey: 'decor.columnFlower',
  },
  {
    id: 'decor.crownPlinth',
    schemaVersion: 1,
    valueSchema: crownPlinthSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'DECOR_CROWN_PLINTH',
            style: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['ASSM']),
    pricingKey: 'decor.crownPlinth',
  },
  {
    id: 'column.capital',
    schemaVersion: 1,
    valueSchema: columnCapitalSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'column.capital',
  },
  {
    id: 'column.constructionMethod',
    schemaVersion: 1,
    valueSchema: columnConstructionMethodOptionSchema,
    zeroValue: 'AUTO',
    workshopDefault: 'AUTO',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN', 'CURVE_ARCH'],
    affectsBom: true,
    recomputesCutDims: true,
    pricingKey: 'column.constructionMethod',
  },
  {
    id: 'column.dimensionBasis',
    schemaVersion: 1,
    valueSchema: columnDimensionBasisOptionSchema,
    zeroValue: 'FINISHED_FACE',
    workshopDefault: 'FINISHED_FACE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: true,
  },
  {
    id: 'column.widthDistribution',
    schemaVersion: 1,
    valueSchema: columnWidthDistributionOptionSchema,
    zeroValue: 'AUTO_FROM_FORM',
    workshopDefault: 'AUTO_FROM_FORM',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: true,
  },
  {
    id: 'surface.miterTiming',
    schemaVersion: 1,
    valueSchema: surfaceMiterTimingOptionSchema,
    zeroValue: 'AFTER_COATING',
    workshopDefault: 'AFTER_COATING',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'curve.skin',
    schemaVersion: 1,
    valueSchema: curveSkinMethodSchema,
    zeroValue: '5+3',
    workshopDefault: '5+3',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['CURVE_ARCH'],
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'curve.skin',
  },
  {
    id: 'allowance.pressOversizePerSideMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'allowance.cncTrimOversizePerSideMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'allowance.ignoreUnderMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 0.5,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'grain.direction',
    schemaVersion: 1,
    valueSchema: grainDirectionSchema,
    zeroValue: 'NONE',
    workshopDefault: 'NONE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ALL_KINDS,
    affectsBom: true,
    recomputesCutDims: false,
  },
  {
    id: 'packing.level',
    schemaVersion: 1,
    valueSchema: packingLevelSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ALL_KINDS,
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'packing.level',
  },
];

export const ENGINEERING_OPTION_REGISTRY: Record<string, EngineeringOptionDefinition<any>> =
  Object.fromEntries(definitionsList.map(def => [def.id, def]));

export function getOptionDefinition(id: string): EngineeringOptionDefinition<any> | undefined {
  return ENGINEERING_OPTION_REGISTRY[id];
}

export function listOptionDefinitions(): EngineeringOptionDefinition<any>[] {
  return [...definitionsList];
}

export interface ValidateOptionsAgainstRegistryOptions {
  expectedSchemaVersion?: number;
  resolvedContextValues?: Record<string, ResolvedOptionEntry>;
  partId?: string;
}

export function validateOptionsAgainstRegistry(
  options: Record<string, OptionValue<unknown>> | undefined,
  scope: OptionScope,
  rowKind: OptionRowKind,
  extra: ValidateOptionsAgainstRegistryOptions = {},
): DfmIssue[] {
  const issues: DfmIssue[] = [];
  if (!options) return issues;

  const anchorBase = extra.partId ? { partId: extra.partId } : {};
  const localResolved: Record<string, { enabled: boolean; value: unknown }> = {};

  if (extra.resolvedContextValues) {
    for (const [k, entry] of Object.entries(extra.resolvedContextValues)) {
      localResolved[k] = { enabled: entry.enabled, value: entry.effectiveValue };
    }
  }

  for (const [optionId, rawOpt] of Object.entries(options)) {
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def) {
      issues.push({
        code: 'OPTION_UNREGISTERED',
        severity: 'WARNING',
        message: `Option "${optionId}" is not registered in EngineeringOptionRegistry.`,
        anchor: { ...anchorBase, field: optionId },
      });
      continue;
    }

    if (
      extra.expectedSchemaVersion !== undefined &&
      def.schemaVersion !== extra.expectedSchemaVersion
    ) {
      issues.push({
        code: 'OPTION_SCHEMA_VERSION_MISMATCH',
        severity: 'BLOCKED',
        message: `Option "${optionId}" schemaVersion (${def.schemaVersion}) does not match expected (${extra.expectedSchemaVersion}).`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!def.scope.includes(scope)) {
      issues.push({
        code: 'OPTION_SCOPE_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" is not permitted at scope ${scope}.`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!def.appliesTo.includes(rowKind)) {
      issues.push({
        code: 'OPTION_ROW_KIND_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" does not apply to row kind ${rowKind}.`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!rawOpt || typeof rawOpt !== 'object' || !('state' in rawOpt)) {
      issues.push({
        code: 'OPTION_VALUE_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" must be a valid 4-state OptionValue.`,
        anchor: { ...anchorBase, field: optionId },
      });
      continue;
    }

    if (rawOpt.state === 'VALUE') {
      const parsed = def.valueSchema.safeParse(rawOpt.value);
      if (!parsed.success) {
        issues.push({
          code: 'OPTION_VALUE_INVALID',
          severity: 'BLOCKED',
          message: `Option "${optionId}" has invalid value: ${parsed.error.issues[0]?.message ?? 'validation failed'}.`,
          anchor: { ...anchorBase, field: optionId },
        });
      } else {
        localResolved[optionId] = { enabled: true, value: parsed.data };
      }
    } else if (rawOpt.state === 'EXPLICIT_ZERO') {
      localResolved[optionId] = { enabled: true, value: def.zeroValue };
    } else if (rawOpt.state === 'DISABLED') {
      localResolved[optionId] = { enabled: false, value: undefined };
    }
  }

  for (const [optionId, rawOpt] of Object.entries(options)) {
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def) continue;
    if (rawOpt.state !== 'VALUE') continue;
    const entry = localResolved[optionId];
    if (!entry || !entry.enabled || !isActiveNonNeutralValue(entry.value)) continue;

    for (const conflictPred of def.conflictsWith ?? []) {
      if (matchesRulePredicate(conflictPred, localResolved)) {
        issues.push({
          code: 'OPTION_CONFLICT',
          severity: 'BLOCKED',
          message: `Option "${optionId}" conflicts with active option "${conflictPred}".`,
          anchor: { ...anchorBase, field: optionId },
        });
      }
    }

    for (const reqPred of def.requires ?? []) {
      if (!matchesRulePredicate(reqPred, localResolved)) {
        issues.push({
          code: 'OPTION_DEPENDENCY_MISSING',
          severity: 'BLOCKED',
          message: `Option "${optionId}" requires active option "${reqPred}".`,
          anchor: { ...anchorBase, field: optionId },
        });
      }
    }
  }

  return issues;
}

export function evaluateOptionDfmRules(
  resolvedOptions: Record<string, ResolvedOptionEntry>,
  ctx: Omit<OptionEvalContext, 'resolvedOptions'>,
): DfmIssue[] {
  const issues: DfmIssue[] = [];
  const evalCtx: OptionEvalContext = { ...ctx, resolvedOptions };
  for (const [optionId, entry] of Object.entries(resolvedOptions)) {
    if (!entry.enabled || entry.effectiveValue === undefined) continue;
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def?.dfmRules) continue;
    if (!def.appliesTo.includes(ctx.rowKind)) continue;
    issues.push(...def.dfmRules(entry.effectiveValue, evalCtx));
  }
  return issues;
}
