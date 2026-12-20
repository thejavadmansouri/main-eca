import { z } from 'zod';
import {
  type Dimensions,
  edgeCodeSchema,
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { OptionValue } from '../options/types.js';

export const zoneLockModeSchema = z.enum(['UNLOCKED', 'FIXED_MM', 'FIXED_PERCENT']);
export type ZoneLockMode = z.infer<typeof zoneLockModeSchema>;

export const faceVisibilitySchema = z.enum(['VISIBLE', 'HIDDEN_WALL']);
export type FaceVisibility = z.infer<typeof faceVisibilitySchema>;

export const columnFaceRoleSchema = z.enum(['VISIBLE_FACADE', 'HIDDEN_WALL']);
export type ColumnFaceRole = z.infer<typeof columnFaceRoleSchema>;

export const faceProfileSchema = z.enum([
  'FLAT',
  'SHAKER',
  'DOUBLE_FRAME',
  'FLUTED',
  'HORIZONTAL_GROOVE',
  'ARCH',
  'GLASS',
  'STEEL_STRIP',
  'LIGHT_LINER',
]);
export type FaceProfile = z.infer<typeof faceProfileSchema>;

export const zoneSizeSchema = z.discriminatedUnion('unit', [
  z.strictObject({
    unit: z.literal('MM'),
    value: positiveMm,
    locked: z.boolean().optional(),
    lockMode: zoneLockModeSchema.optional(),
    lockedSizeMm: positiveMm.optional(),
  }),
  z.strictObject({
    unit: z.literal('PERCENT'),
    value: z.number().positive().max(100),
    locked: z.boolean().optional(),
    lockMode: zoneLockModeSchema.optional(),
    lockedSizeMm: positiveMm.optional(),
  }),
  z.strictObject({
    unit: z.literal('FLEX'),
    weight: z.number().positive(),
    locked: z.boolean().optional(),
    lockMode: zoneLockModeSchema.optional(),
    lockedSizeMm: positiveMm.optional(),
  }),
]).superRefine((size, ctx) => {
  if (size.locked === false && (size.lockMode === 'FIXED_MM' || size.lockMode === 'FIXED_PERCENT')) {
    ctx.addIssue({
      code: 'custom',
      path: ['lockMode'],
      message: 'lockMode contradicts locked: false',
    });
  }
  if (size.locked === true && size.lockMode === 'UNLOCKED') {
    ctx.addIssue({
      code: 'custom',
      path: ['lockMode'],
      message: 'lockMode UNLOCKED contradicts locked: true',
    });
  }
  if (size.lockMode === 'FIXED_PERCENT' && size.unit !== 'PERCENT') {
    ctx.addIssue({
      code: 'custom',
      path: ['lockMode'],
      message: 'FIXED_PERCENT lockMode is only valid for PERCENT zones',
    });
  }
  if (size.lockMode === 'FIXED_MM' && (size.unit === 'PERCENT' || size.unit === 'FLEX') && size.lockedSizeMm === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['lockedSizeMm'],
      message: 'lockedSizeMm is required when lockMode is FIXED_MM on PERCENT or FLEX zones',
    });
  }
  if (size.unit === 'FLEX' && size.locked === true && size.lockedSizeMm === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['lockedSizeMm'],
      message: 'Locking a FLEX zone requires lockedSizeMm',
    });
  }
  if (size.lockedSizeMm !== undefined) {
    if (size.lockMode === 'UNLOCKED' || size.lockMode === 'FIXED_PERCENT' ||
        (size.lockMode === undefined && size.locked === false)) {
      ctx.addIssue({
        code: 'custom',
        path: ['lockedSizeMm'],
        message: 'lockedSizeMm cannot be supplied on an UNLOCKED or FIXED_PERCENT zone',
      });
    } else if (size.unit === 'PERCENT' && size.locked === true && size.lockMode === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['lockMode'],
        message: 'PERCENT zone with lockedSizeMm must specify lockMode: FIXED_MM',
      });
    }
  }
});
export type ZoneSize = z.infer<typeof zoneSizeSchema>;

export function resolveZoneLock(size: ZoneSize): { lockMode: ZoneLockMode; lockedSizeMm?: number } {
  if (size.unit === 'MM') {
    if (size.lockMode === 'FIXED_MM' || (size.lockMode === undefined && size.locked === true)) {
      return { lockMode: 'FIXED_MM', lockedSizeMm: size.lockedSizeMm ?? size.value };
    }
    return { lockMode: 'UNLOCKED' };
  }
  if (size.unit === 'PERCENT') {
    if (size.lockMode === 'FIXED_MM') {
      return { lockMode: 'FIXED_MM', lockedSizeMm: size.lockedSizeMm };
    }
    if (size.lockMode === 'FIXED_PERCENT' || (size.lockMode === undefined && size.locked === true)) {
      return { lockMode: 'FIXED_PERCENT' };
    }
    return { lockMode: 'UNLOCKED' };
  }
  if (size.lockMode === 'FIXED_MM' || (size.lockMode === undefined && size.locked === true)) {
    return { lockMode: 'FIXED_MM', lockedSizeMm: size.lockedSizeMm };
  }
  return { lockMode: 'UNLOCKED' };
}

const canvasOptionValueSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('INHERITED') }),
  z.strictObject({ state: z.literal('EXPLICIT_ZERO') }),
  z.strictObject({ state: z.literal('DISABLED') }),
  z.strictObject({ state: z.literal('VALUE'), value: z.custom<unknown>(() => true) }),
]) as z.ZodType<OptionValue<unknown>>;

const canvasAppliedTemplateSnapshotSchema = z.strictObject({
  templateId: identifier,
  code: identifier,
  nameFa: z.string().trim().min(1),
  level: z.enum(['KARDO_DEFAULT', 'WORKSHOP_SHARED', 'USER_PERSONAL']),
  category: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]),
  templateType: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]).optional(),
  displayCategory: z.string().trim().min(1).optional(),
  folderName: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  schemaVersion: z.int().positive(),
  appliedAtIso: identifier,
  payloadSnapshot: z.record(z.string(), z.unknown()),
});

const zoneBase = z.strictObject({
  id: identifier,
  size: zoneSizeSchema,
  profile: faceProfileSchema,
  depthMm: nonNegativeMm.optional(),
  split: z.enum(['VERTICAL', 'HORIZONTAL']).optional(),
  dividerMm: nonNegativeMm.optional(),
  options: z.record(z.string(), canvasOptionValueSchema).optional(),
  zoneEdges: z.partialRecord(edgeCodeSchema, z.record(z.string(), canvasOptionValueSchema)).optional(),
});
export type FaceZone = z.infer<typeof zoneBase> & { zones?: FaceZone[] };
export const faceZoneSchema: z.ZodType<FaceZone> = zoneBase.extend({
  zones: z.lazy(() => z.array(faceZoneSchema).min(1)).optional(),
}).refine(zone => !zone.zones || zone.split !== undefined, 'Nested zones require a split axis');

export const faceCanvasSchema = z.strictObject({
  faceId: identifier,
  visibility: faceVisibilitySchema.optional(),
  margins: z.strictObject({
    top: nonNegativeMm, bottom: nonNegativeMm, left: nonNegativeMm, right: nonNegativeMm,
  }),
  offsetX: z.number(), offsetY: z.number(),
  mirror: z.enum(['NONE', 'X', 'Y', 'BOTH']),
  symmetric: z.boolean(),
  datumAlign: z.strictObject({
    datumId: identifier, axis: z.enum(['X', 'Y']), offsetMm: z.number(),
  }).optional(),
  presetId: identifier.optional(),
  split: z.enum(['VERTICAL', 'HORIZONTAL']),
  dividerMm: nonNegativeMm,
  zones: z.array(faceZoneSchema),
  options: z.record(z.string(), canvasOptionValueSchema).optional(),
  faceEdges: z.partialRecord(edgeCodeSchema, z.record(z.string(), canvasOptionValueSchema)).optional(),
  appliedTemplateSnapshot: canvasAppliedTemplateSnapshotSchema.optional(),
});
export type FaceCanvas = z.infer<typeof faceCanvasSchema>;

export interface CanvasRect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface CanvasDivider {
  axis: 'HORIZONTAL' | 'VERTICAL';
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface SolvedFaceZone {
  id: string;
  profile: FaceProfile;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  lockMode: ZoneLockMode;
  depthMm?: number;
  zones?: SolvedFaceZone[];
}

export interface SolvedFaceCanvasResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  faceId: string;
  faceWidthMm: number;
  faceHeightMm: number;
  innerFrame: CanvasRect;
  dividers: CanvasDivider[];
  zones: SolvedFaceZone[];
  datumAlign?: {
    datumId: string;
    axis: 'X' | 'Y';
    offsetMm: number;
  };
}

export interface BlockedFaceCanvasResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  faceId: string;
  faceWidthMm: number;
  faceHeightMm: number;
  innerFrame: null;
  dividers: [];
  zones: [];
}

export type FaceCanvasSolveResult = SolvedFaceCanvasResult | BlockedFaceCanvasResult;

const MICRONS_PER_MM = 1000;
const toUm = (mm: number): number => Math.round(mm * MICRONS_PER_MM);
const fromUm = (um: number): number => um / MICRONS_PER_MM;

function isSafeMm(value: number, positiveOnly: boolean): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (positiveOnly && value <= 0) return false;
  return Number.isSafeInteger(toUm(value));
}

function blockedCanvas(
  faceId: string,
  faceWidthMm: number,
  faceHeightMm: number,
  issue: DfmIssue,
): BlockedFaceCanvasResult {
  return {
    status: 'BLOCKED',
    issues: [issue],
    faceId,
    faceWidthMm,
    faceHeightMm,
    innerFrame: null,
    dividers: [],
    zones: [],
  };
}

interface UmRect {
  xUm: number;
  yUm: number;
  widthUm: number;
  heightUm: number;
}

interface InternalZone {
  id: string;
  profile: FaceProfile;
  rect: UmRect;
  lockMode: ZoneLockMode;
  depthMm?: number;
  zones?: InternalZone[];
}

interface InternalDivider {
  axis: 'HORIZONTAL' | 'VERTICAL';
  rect: UmRect;
}

function reflectUmRect(
  rect: UmRect,
  faceWidthUm: number,
  faceHeightUm: number,
  mirror: FaceCanvas['mirror'],
): UmRect {
  const xUm = mirror === 'X' || mirror === 'BOTH'
    ? faceWidthUm - (rect.xUm + rect.widthUm)
    : rect.xUm;
  const yUm = mirror === 'Y' || mirror === 'BOTH'
    ? faceHeightUm - (rect.yUm + rect.heightUm)
    : rect.yUm;
  return { xUm, yUm, widthUm: rect.widthUm, heightUm: rect.heightUm };
}

function convertZone(
  zone: InternalZone,
  faceWidthUm: number,
  faceHeightUm: number,
  mirror: FaceCanvas['mirror'],
): SolvedFaceZone {
  const reflected = reflectUmRect(zone.rect, faceWidthUm, faceHeightUm, mirror);
  return {
    id: zone.id,
    profile: zone.profile,
    xMm: fromUm(reflected.xUm),
    yMm: fromUm(reflected.yUm),
    widthMm: fromUm(reflected.widthUm),
    heightMm: fromUm(reflected.heightUm),
    lockMode: zone.lockMode,
    ...(zone.depthMm !== undefined ? { depthMm: zone.depthMm } : {}),
    ...(zone.zones
      ? { zones: zone.zones.map(child => convertZone(child, faceWidthUm, faceHeightUm, mirror)) }
      : {}),
  };
}

function solveZoneContainer(
  faceId: string,
  faceWidthMm: number,
  faceHeightMm: number,
  zones: readonly FaceZone[],
  split: 'VERTICAL' | 'HORIZONTAL',
  dividerMm: number,
  container: UmRect,
  parentZoneId?: string,
): { ok: true; zones: InternalZone[]; dividers: InternalDivider[] } | { ok: false; blocked: BlockedFaceCanvasResult } {
  if (zones.length === 0) {
    return { ok: true, zones: [], dividers: [] };
  }

  const dividerUm = toUm(dividerMm);
  const containerSpanUm = split === 'VERTICAL' ? container.heightUm : container.widthUm;
  const dividerTotalUm = (zones.length - 1) * dividerUm;

  if (dividerTotalUm >= containerSpanUm) {
    return {
      ok: false,
      blocked: blockedCanvas(faceId, faceWidthMm, faceHeightMm, {
        code: 'CANVAS_DIVIDERS_EXCEED_SPAN',
        severity: 'BLOCKED',
        message: 'Dividers consume or exceed the available container span.',
        anchor: {
          faceId,
          ...(parentZoneId ? { zoneId: parentZoneId } : {}),
          field: 'dividerMm',
        },
        suggestedFix: {
          action: 'reduce',
          field: 'dividerMm',
          value: Math.max(0, fromUm(Math.floor((containerSpanUm - zones.length) / Math.max(1, zones.length - 1)))),
        },
      }),
    };
  }

  const usableSpanUm = containerSpanUm - dividerTotalUm;
  const resolvedSpansUm = new Array<number>(zones.length);
  const lockModes = new Array<ZoneLockMode>(zones.length);
  const flexEntries: { index: number; id: string; weight: number }[] = [];
  let fixedAndPercentSumUm = 0;

  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i]!;
    const lock = resolveZoneLock(zone.size);
    lockModes[i] = lock.lockMode;

    if (lock.lockMode === 'FIXED_MM') {
      const spanUm = toUm(lock.lockedSizeMm!);
      resolvedSpansUm[i] = spanUm;
      fixedAndPercentSumUm += spanUm;
    } else if (lock.lockMode === 'FIXED_PERCENT') {
      // PERCENT zone with FIXED_PERCENT
      const pct = zone.size.unit === 'PERCENT' ? zone.size.value : 0;
      const spanUm = Math.round((pct / 100) * usableSpanUm);
      resolvedSpansUm[i] = spanUm;
      fixedAndPercentSumUm += spanUm;
    } else if (zone.size.unit === 'MM') {
      const spanUm = toUm(zone.size.value);
      resolvedSpansUm[i] = spanUm;
      fixedAndPercentSumUm += spanUm;
    } else if (zone.size.unit === 'PERCENT') {
      const spanUm = Math.round((zone.size.value / 100) * usableSpanUm);
      resolvedSpansUm[i] = spanUm;
      fixedAndPercentSumUm += spanUm;
    } else {
      flexEntries.push({ index: i, id: zone.id, weight: zone.size.weight });
    }
  }

  if (fixedAndPercentSumUm > usableSpanUm) {
    const overflowZone = zones.find((_, idx) => lockModes[idx] !== 'UNLOCKED' || zones[idx]?.size.unit !== 'FLEX') ?? zones[0]!;
    return {
      ok: false,
      blocked: blockedCanvas(faceId, faceWidthMm, faceHeightMm, {
        code: 'CANVAS_ZONES_OVERFLOW',
        severity: 'BLOCKED',
        message: 'Fixed and percentage zones exceed the usable container span.',
        anchor: { faceId, zoneId: overflowZone.id, field: 'zones' },
        suggestedFix: {
          action: 'reduce',
          field: 'zones',
          value: fromUm(usableSpanUm),
        },
      }),
    };
  }

  if (flexEntries.length > 0) {
    const remainingUm = usableSpanUm - fixedAndPercentSumUm;
    if (remainingUm <= 0) {
      return {
        ok: false,
        blocked: blockedCanvas(faceId, faceWidthMm, faceHeightMm, {
          code: 'CANVAS_ZONES_OVERFLOW',
          severity: 'BLOCKED',
          message: 'No remaining span for FLEX zone after fixed zones and dividers.',
          anchor: { faceId, zoneId: flexEntries[0]!.id, field: 'zones' },
          suggestedFix: { action: 'reduce', field: 'dividerMm' },
        }),
      };
    }

    const totalWeight = flexEntries.reduce((sum, entry) => sum + entry.weight, 0);
    const floors = flexEntries.map(entry => {
      const exact = (remainingUm * entry.weight) / totalWeight;
      const floor = Math.floor(exact);
      return { ...entry, floor, frac: exact - floor };
    });

    let distributedUm = floors.reduce((sum, f) => sum + f.floor, 0);
    const leftoverUm = remainingUm - distributedUm;
    const byRemainder = [...floors].sort((a, b) => (b.frac - a.frac) || (a.index - b.index));
    for (let k = 0; k < leftoverUm; k++) {
      byRemainder[k]!.floor += 1;
    }

    for (const entry of floors) {
      if (entry.floor <= 0) {
        return {
          ok: false,
          blocked: blockedCanvas(faceId, faceWidthMm, faceHeightMm, {
            code: 'CANVAS_ZONES_OVERFLOW',
            severity: 'BLOCKED',
            message: 'FLEX zone resolved to non-positive dimension.',
            anchor: { faceId, zoneId: entry.id, field: 'zones' },
            suggestedFix: { action: 'adjust', field: 'weight' },
          }),
        };
      }
      resolvedSpansUm[entry.index] = entry.floor;
    }
  }

  const solvedZones: InternalZone[] = [];
  const dividers: InternalDivider[] = [];
  let cursorUm = split === 'VERTICAL' ? container.yUm : container.xUm;

  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i]!;
    const spanUm = resolvedSpansUm[i]!;
    if (spanUm <= 0) {
      return {
        ok: false,
        blocked: blockedCanvas(faceId, faceWidthMm, faceHeightMm, {
          code: 'CANVAS_ZONES_OVERFLOW',
          severity: 'BLOCKED',
          message: 'Zone resolved to non-positive dimension.',
          anchor: { faceId, zoneId: zone.id, field: 'size' },
        }),
      };
    }

    const rect: UmRect = split === 'VERTICAL'
      ? { xUm: container.xUm, yUm: cursorUm, widthUm: container.widthUm, heightUm: spanUm }
      : { xUm: cursorUm, yUm: container.yUm, widthUm: spanUm, heightUm: container.heightUm };

    let childZones: InternalZone[] | undefined;
    if (zone.zones && zone.zones.length > 0) {
      const nested = solveZoneContainer(
        faceId,
        faceWidthMm,
        faceHeightMm,
        zone.zones,
        zone.split!,
        zone.dividerMm ?? 0,
        rect,
        zone.id,
      );
      if (!nested.ok) return nested;
      childZones = nested.zones;
      dividers.push(...nested.dividers);
    }

    solvedZones.push({
      id: zone.id,
      profile: zone.profile,
      rect,
      lockMode: lockModes[i]!,
      ...(zone.depthMm !== undefined ? { depthMm: zone.depthMm } : {}),
      ...(childZones ? { zones: childZones } : {}),
    });

    cursorUm += spanUm;
    if (i < zones.length - 1) {
      if (dividerUm > 0) {
        dividers.push({
          axis: split === 'VERTICAL' ? 'HORIZONTAL' : 'VERTICAL',
          rect: split === 'VERTICAL'
            ? { xUm: container.xUm, yUm: cursorUm, widthUm: container.widthUm, heightUm: dividerUm }
            : { xUm: cursorUm, yUm: container.yUm, widthUm: dividerUm, heightUm: container.heightUm },
        });
      }
      cursorUm += dividerUm;
    }
  }

  return { ok: true, zones: solvedZones, dividers };
}

/**
 * Deterministically resolves a FaceCanvas layout onto a concrete face size
 * using micrometer integer arithmetic and zero silent clamping.
 */
export function solveFaceCanvas(canvas: FaceCanvas, faceSize: Dimensions): FaceCanvasSolveResult {
  const faceId = typeof canvas?.faceId === 'string' && canvas.faceId.trim().length > 0
    ? canvas.faceId.trim()
    : 'unknown-face';
  const rawW = faceSize?.widthMm;
  const rawH = faceSize?.heightMm;

  if (!isSafeMm(rawW, true) || !isSafeMm(rawH, true)) {
    return blockedCanvas(faceId, Number(rawW) || 0, Number(rawH) || 0, {
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'Face dimensions must be finite positive numbers.',
      anchor: { faceId, field: 'faceSize' },
    });
  }

  const parsed = faceCanvasSchema.safeParse(canvas);
  if (!parsed.success) {
    return blockedCanvas(faceId, rawW, rawH, {
      code: 'CANVAS_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid FaceCanvas specification.',
      anchor: { faceId, field: 'canvas' },
    });
  }

  const spec = parsed.data;
  const numericFields: [string, number][] = [
    ['margins.top', spec.margins.top],
    ['margins.bottom', spec.margins.bottom],
    ['margins.left', spec.margins.left],
    ['margins.right', spec.margins.right],
    ['offsetX', spec.offsetX],
    ['offsetY', spec.offsetY],
    ['dividerMm', spec.dividerMm],
    ...(spec.datumAlign ? [['datumAlign.offsetMm', spec.datumAlign.offsetMm] as [string, number]] : []),
  ];
  for (const [field, val] of numericFields) {
    if (!isSafeMm(val, false)) {
      return blockedCanvas(spec.faceId, rawW, rawH, {
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Field ${field} must be a finite number within micrometer precision.`,
        anchor: { faceId: spec.faceId, field },
      });
    }
  }

  const faceWidthUm = toUm(rawW);
  const faceHeightUm = toUm(rawH);
  const topUm = toUm(spec.margins.top);
  const bottomUm = toUm(spec.margins.bottom);
  const leftUm = toUm(spec.margins.left);
  const rightUm = toUm(spec.margins.right);

  const innerWidthUm = faceWidthUm - leftUm - rightUm;
  const innerHeightUm = faceHeightUm - topUm - bottomUm;

  if (innerWidthUm <= 0 || innerHeightUm <= 0) {
    return blockedCanvas(spec.faceId, rawW, rawH, {
      code: 'CANVAS_MARGINS_EXCEED_FACE',
      severity: 'BLOCKED',
      message: 'Margins consume or exceed the face dimensions.',
      anchor: { faceId: spec.faceId, field: 'margins' },
      suggestedFix: { action: 'reduce', field: 'margins' },
    });
  }

  const datumOffsetXUm = spec.datumAlign?.axis === 'X' ? toUm(spec.datumAlign.offsetMm) : 0;
  const datumOffsetYUm = spec.datumAlign?.axis === 'Y' ? toUm(spec.datumAlign.offsetMm) : 0;
  const effectiveOffsetXUm = toUm(spec.offsetX) + datumOffsetXUm;
  const effectiveOffsetYUm = toUm(spec.offsetY) + datumOffsetYUm;

  const rawFrameUm: UmRect = {
    xUm: leftUm + effectiveOffsetXUm,
    yUm: topUm + effectiveOffsetYUm,
    widthUm: innerWidthUm,
    heightUm: innerHeightUm,
  };

  const reflectedFrameUm = reflectUmRect(rawFrameUm, faceWidthUm, faceHeightUm, spec.mirror);
  if (
    reflectedFrameUm.xUm < 0 ||
    reflectedFrameUm.yUm < 0 ||
    reflectedFrameUm.xUm + reflectedFrameUm.widthUm > faceWidthUm ||
    reflectedFrameUm.yUm + reflectedFrameUm.heightUm > faceHeightUm
  ) {
    return blockedCanvas(spec.faceId, rawW, rawH, {
      code: 'CANVAS_OUT_OF_BOUNDS',
      severity: 'BLOCKED',
      message: 'Resolved canvas inner frame exceeds face boundaries.',
      anchor: {
        faceId: spec.faceId,
        field: effectiveOffsetXUm !== 0 ? 'offsetX' : 'offsetY',
      },
      suggestedFix: { action: 'reset', field: 'offsetX', value: 0 },
    });
  }

  const solved = solveZoneContainer(
    spec.faceId,
    rawW,
    rawH,
    spec.zones,
    spec.split,
    spec.dividerMm,
    rawFrameUm,
  );
  if (!solved.ok) {
    return solved.blocked;
  }

  const issues: DfmIssue[] = [];
  if (
    spec.symmetric &&
    (leftUm !== rightUm || topUm !== bottomUm || effectiveOffsetXUm !== 0 || effectiveOffsetYUm !== 0)
  ) {
    issues.push({
      code: 'CANVAS_SYMMETRY_ASYMMETRIC_MARGINS',
      severity: 'WARNING',
      message: 'symmetric is enabled while margins or offsets are asymmetric.',
      anchor: { faceId: spec.faceId, field: 'symmetric' },
      suggestedFix: { action: 'set', field: 'symmetric', value: false },
    });
  }

  const innerFrame: CanvasRect = {
    xMm: fromUm(reflectedFrameUm.xUm),
    yMm: fromUm(reflectedFrameUm.yUm),
    widthMm: fromUm(reflectedFrameUm.widthUm),
    heightMm: fromUm(reflectedFrameUm.heightUm),
  };

  const dividers: CanvasDivider[] = solved.dividers.map(d => {
    const r = reflectUmRect(d.rect, faceWidthUm, faceHeightUm, spec.mirror);
    return {
      axis: d.axis,
      xMm: fromUm(r.xUm),
      yMm: fromUm(r.yUm),
      widthMm: fromUm(r.widthUm),
      heightMm: fromUm(r.heightUm),
    };
  });

  const zones = solved.zones.map(z => convertZone(z, faceWidthUm, faceHeightUm, spec.mirror));

  return {
    status: issues.length > 0 ? 'WARNING' : 'OK',
    issues,
    faceId: spec.faceId,
    faceWidthMm: rawW,
    faceHeightMm: rawH,
    innerFrame,
    dividers,
    zones,
    ...(spec.datumAlign ? { datumAlign: { ...spec.datumAlign } } : {}),
  };
}
