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
    return Object.values(val as Record<string, unknown>).some(v => typeof v === 'number' && v > 0);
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
const miterSchema = z.enum([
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
    scope: ['ROW', 'FACE', 'ZONE'],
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
    scope: ['ROW', 'FACE', 'ZONE'],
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
    scope: ['ROW', 'FACE', 'ZONE'],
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
    scope: ['ROW', 'FACE', 'ZONE'],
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
    scope: ['ROW', 'FACE'],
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
    scope: ['ROW', 'FACE'],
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
    scope: ['ROW', 'FACE'],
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
    scope: ['ROW', 'FACE'],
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
      val === 'none'
        ? []
        : [{
            type: 'MITER_45',
            mode: val,
            ...(ctx.edge ? { edge: ctx.edge } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['MITER']),
    pricingKey: 'edge.miter',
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
    scope: ['ROW', 'FACE', 'EDGE'],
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
    scope: ['ROW', 'FACE', 'ZONE'],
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
