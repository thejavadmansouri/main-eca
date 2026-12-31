import { z } from 'zod';
import { identifier, nonNegativeMm, pointSchema, positiveMm } from '../../validation/geometry-validation.js';
import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import type { MachiningRegion } from './machining-operations.js';

export const featureCornerSchema = z.enum(['TL', 'TR', 'BL', 'BR']);
export type FeatureCorner = z.infer<typeof featureCornerSchema>;

export const featureFaceSchema = z.enum(['FRONT', 'BACK']);
export type FeatureFace = z.infer<typeof featureFaceSchema>;

export const circularHoleFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CIRCULAR_HOLE'),
  refEdgeX: z.enum(['LEFT', 'RIGHT']).default('LEFT'),
  refEdgeY: z.enum(['BOTTOM', 'TOP']).default('BOTTOM'),
  xMm: z.number(),
  yMm: z.number(),
  diameterMm: positiveMm,
  face: featureFaceSchema.default('FRONT'),
  through: z.boolean().default(true),
  depthMm: positiveMm.optional(),
  purpose: z.enum(['CABLE', 'PIPE', 'SPOT_LIGHT', 'GENERAL']).optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type CircularHoleFeature = z.infer<typeof circularHoleFeatureSchema>;

export const rectCutoutFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.enum(['RECT_CUTOUT', 'WINDOW_OPENING']),
  refEdgeX: z.enum(['LEFT', 'RIGHT']).default('LEFT'),
  refEdgeY: z.enum(['BOTTOM', 'TOP']).default('BOTTOM'),
  xMm: z.number(),
  yMm: z.number(),
  centered: z.boolean().default(false),
  widthMm: positiveMm,
  heightMm: positiveMm,
  cornerRadiusMm: nonNegativeMm.default(0),
  face: featureFaceSchema.default('FRONT'),
  through: z.boolean().default(true),
  depthMm: positiveMm.optional(),
  purpose: z.enum(['OUTLET', 'VENT', 'CABLE', 'WINDOW', 'GENERAL']).optional(),
  glassInfill: z.strictObject({
    enabled: z.boolean().default(true),
    clearanceMm: nonNegativeMm.default(2),
    thicknessMm: positiveMm.default(4),
    materialId: identifier.optional(),
    materialType: z.string().trim().min(1).optional(),
  }).optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type RectCutoutFeature = z.infer<typeof rectCutoutFeatureSchema>;

export const cornerNotchLFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CORNER_NOTCH_L'),
  corner: featureCornerSchema,
  notchWidthMm: positiveMm,
  notchHeightMm: positiveMm,
  cornerRadiusMm: nonNegativeMm.default(0),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type CornerNotchLFeature = z.infer<typeof cornerNotchLFeatureSchema>;

export const cornerChamferFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CORNER_CHAMFER'),
  corner: featureCornerSchema,
  dxMm: positiveMm,
  dyMm: positiveMm,
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type CornerChamferFeature = z.infer<typeof cornerChamferFeatureSchema>;

export const cornerFilletFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CORNER_FILLET'),
  corner: featureCornerSchema,
  radiusMm: positiveMm,
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type CornerFilletFeature = z.infer<typeof cornerFilletFeatureSchema>;

export const customPolygonFeatureSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CUSTOM_POLYGON'),
  vertices: z.array(pointSchema).min(3),
  face: featureFaceSchema.default('FRONT'),
  through: z.boolean().default(true),
  depthMm: positiveMm.optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type CustomPolygonFeature = z.infer<typeof customPolygonFeatureSchema>;

export const faceFeatureOpSchema = z.discriminatedUnion('kind', [
  circularHoleFeatureSchema,
  rectCutoutFeatureSchema,
  cornerNotchLFeatureSchema,
  cornerChamferFeatureSchema,
  cornerFilletFeatureSchema,
  customPolygonFeatureSchema,
]);
export type FaceFeatureOp = z.infer<typeof faceFeatureOpSchema>;
export type FaceFeatureOpInput = z.input<typeof faceFeatureOpSchema>;

export interface SolvedCircularHole {
  id: string;
  centerXMm: number;
  centerYMm: number;
  radiusMm: number;
  diameterMm: number;
  minXMm: number;
  maxXMm: number;
  minYMm: number;
  maxYMm: number;
  face: FeatureFace;
  through: boolean;
  depthMm: number;
  hidden?: boolean;
}

export interface SolvedRectOpening {
  id: string;
  kind: 'RECT_CUTOUT' | 'WINDOW_OPENING';
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  minXMm: number;
  maxXMm: number;
  minYMm: number;
  maxYMm: number;
  cornerRadiusMm: number;
  face: FeatureFace;
  through: boolean;
  depthMm: number;
  hidden?: boolean;
}

export interface GlassInfillPartSpec {
  id: string;
  sourceFeatureId: string;
  label: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  clearanceMm: number;
  materialId: string;
  materialType: string;
  sheetNestable: false;
  materialCostExempt: false;
  isGlass: true;
}

export interface SolvedFaceFeaturesResult {
  status: DfmStatus;
  issues: DfmIssue[];
  holes: SolvedCircularHole[];
  rectOpenings: SolvedRectOpening[];
  polygons: Array<{
    id: string;
    vertices: Array<{ xMm: number; yMm: number }>;
    face: FeatureFace;
    through: boolean;
    depthMm: number;
    hidden?: boolean;
  }>;
  cornerModifiers: Array<CornerNotchLFeature | CornerChamferFeature | CornerFilletFeature>;
  straightEdgeLengthsMm: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  outerContour: Array<{ xMm: number; yMm: number }>;
  glassInfills: GlassInfillPartSpec[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

function orient2D(
  a: { xMm: number; yMm: number },
  b: { xMm: number; yMm: number },
  c: { xMm: number; yMm: number },
): number {
  return (b.xMm - a.xMm) * (c.yMm - a.yMm) - (b.yMm - a.yMm) * (c.xMm - a.xMm);
}

function onSegment(
  a: { xMm: number; yMm: number },
  b: { xMm: number; yMm: number },
  p: { xMm: number; yMm: number },
): boolean {
  return (
    p.xMm >= Math.min(a.xMm, b.xMm) - 1e-6 &&
    p.xMm <= Math.max(a.xMm, b.xMm) + 1e-6 &&
    p.yMm >= Math.min(a.yMm, b.yMm) - 1e-6 &&
    p.yMm <= Math.max(a.yMm, b.yMm) + 1e-6
  );
}

function segmentsIntersect(
  a1: { xMm: number; yMm: number },
  a2: { xMm: number; yMm: number },
  b1: { xMm: number; yMm: number },
  b2: { xMm: number; yMm: number },
): boolean {
  const o1 = orient2D(a1, a2, b1);
  const o2 = orient2D(a1, a2, b2);
  const o3 = orient2D(b1, b2, a1);
  const o4 = orient2D(b1, b2, a2);

  if (((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
      ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6))) {
    return true;
  }
  if (Math.abs(o1) <= 1e-6 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(b1, b2, a2)) return true;
  return false;
}

export function isPolygonSelfIntersecting(vertices: readonly { xMm: number; yMm: number }[]): boolean {
  const n = vertices.length;
  if (n < 3) return true;
  for (let i = 0; i < n; i++) {
    const a1 = vertices[i]!;
    const a2 = vertices[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      // Skip adjacent edges sharing a vertex
      if (j === i || j === (i + 1) % n || (i === 0 && j === n - 1)) continue;
      const b1 = vertices[j]!;
      const b2 = vertices[(j + 1) % n]!;
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function rectsOverlap(
  a: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  b: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  tol = 1e-4,
): boolean {
  return (
    a.minXMm < b.maxXMm - tol &&
    a.maxXMm > b.minXMm + tol &&
    a.minYMm < b.maxYMm - tol &&
    a.maxYMm > b.minYMm + tol
  );
}

export interface SolveFaceFeaturesInput {
  panelWidthMm: number;
  panelHeightMm: number;
  panelThicknessMm: number;
  features: readonly FaceFeatureOp[];
  minRemainingWebMm?: number;
  minEdgeBearingMm?: number;
  toolDiameterMm?: number;
  existingRegions?: readonly MachiningRegion[];
  partId?: string;
  faceId?: string;
}

export function solveFaceFeatures(input: SolveFaceFeaturesInput): SolvedFaceFeaturesResult {
  const {
    panelWidthMm,
    panelHeightMm,
    panelThicknessMm,
    features,
    existingRegions = [],
  } = input;
  const minWeb = input.minRemainingWebMm ?? 4;
  const minEdge = input.minEdgeBearingMm ?? 0;
  const minToolR = input.toolDiameterMm !== undefined ? input.toolDiameterMm / 2 : 0;
  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    ...(input.faceId ? { faceId: input.faceId } : {}),
  };

  const issues: DfmIssue[] = [];
  const holes: SolvedCircularHole[] = [];
  const rectOpenings: SolvedRectOpening[] = [];
  const polygons: SolvedFaceFeaturesResult['polygons'] = [];
  const cornerModifiers: Array<CornerNotchLFeature | CornerChamferFeature | CornerFilletFeature> = [];
  const glassInfills: GlassInfillPartSpec[] = [];
  const regions: MachiningRegion[] = [];
  const cncOps: Record<string, unknown>[] = [];

  const cornerSetbacks: Record<FeatureCorner, { xMm: number; yMm: number; kind: string }> = {
    TL: { xMm: 0, yMm: 0, kind: 'SHARP' },
    TR: { xMm: 0, yMm: 0, kind: 'SHARP' },
    BL: { xMm: 0, yMm: 0, kind: 'SHARP' },
    BR: { xMm: 0, yMm: 0, kind: 'SHARP' },
  };

  for (const rawFeat of features) {
    const parsed = faceFeatureOpSchema.safeParse(rawFeat);
    if (!parsed.success) {
      issues.push({
        code: 'INVALID_FEATURE_SPEC',
        severity: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Invalid face feature specification.',
        anchor: { ...anchor, field: 'features' },
      });
      continue;
    }
    const feat = parsed.data;

    if (feat.kind === 'CIRCULAR_HOLE') {
      const cx = feat.refEdgeX === 'LEFT' ? feat.xMm : panelWidthMm - feat.xMm;
      const cy = feat.refEdgeY === 'BOTTOM' ? feat.yMm : panelHeightMm - feat.yMm;
      const r = feat.diameterMm / 2;
      const minX = round3(cx - r);
      const maxX = round3(cx + r);
      const minY = round3(cy - r);
      const maxY = round3(cy + r);

      const protrusion = Math.max(0, minEdge - minX, maxX - (panelWidthMm - minEdge), minEdge - minY, maxY - (panelHeightMm - minEdge));
      if (protrusion > 1e-6) {
        issues.push({
          code: 'FEATURE_OUT_OF_BOUNDS',
          severity: 'BLOCKED',
          message: `Circular hole "${feat.id}" protrudes ${round3(protrusion)}mm beyond panel bounds (${panelWidthMm}x${panelHeightMm}mm).`,
          anchor: { ...anchor, field: 'xMm' },
        });
      }

      if (minToolR > 0 && feat.diameterMm < input.toolDiameterMm! - 1e-6) {
        issues.push({
          code: 'TOOL_RADIUS_INFEASIBLE',
          severity: 'BLOCKED',
          message: `Circular hole "${feat.id}" diameter (${feat.diameterMm}mm) is smaller than tool diameter (${input.toolDiameterMm}mm).`,
          anchor: { ...anchor, field: 'diameterMm' },
        });
      }

      const depthMm = feat.through ? panelThicknessMm : (feat.depthMm ?? 0);
      if (!feat.through) {
        if (depthMm <= 0 || depthMm >= panelThicknessMm) {
          issues.push({
            code: 'BLIND_DEPTH_EXCEEDS_THICKNESS',
            severity: 'BLOCKED',
            message: `Blind hole "${feat.id}" depth (${depthMm}mm) must be less than board thickness (${panelThicknessMm}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        } else if (panelThicknessMm - depthMm < minWeb - 1e-6) {
          issues.push({
            code: 'REMAINING_WEB_BELOW_MIN',
            severity: 'BLOCKED',
            message: `Blind hole "${feat.id}" leaves ${round3(panelThicknessMm - depthMm)}mm web (< ${minWeb}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        }
      }

      holes.push({
        id: feat.id,
        centerXMm: round3(cx),
        centerYMm: round3(cy),
        radiusMm: round3(r),
        diameterMm: round3(feat.diameterMm),
        minXMm: minX,
        maxXMm: maxX,
        minYMm: minY,
        maxYMm: maxY,
        face: feat.face,
        through: feat.through,
        depthMm: round3(depthMm),
        ...(feat.hidden ? { hidden: true } : {}),
      });

      regions.push({
        opId: feat.id,
        kind: 'CNC_GROOVE',
        xMm: minX,
        yMm: minY,
        widthMm: round3(feat.diameterMm),
        heightMm: round3(feat.diameterMm),
        depthMm: round3(depthMm),
        face: feat.face,
      });

      cncOps.push({
        type: 'CIRCULAR_HOLE',
        opId: feat.id,
        face: feat.face,
        centerXMm: round3(cx),
        centerYMm: round3(cy),
        diameterMm: round3(feat.diameterMm),
        minXMm: minX,
        maxXMm: maxX,
        minYMm: minY,
        maxYMm: maxY,
        through: feat.through,
        depthMm: round3(depthMm),
        ...(feat.purpose ? { purpose: feat.purpose } : {}),
      });
    } else if (feat.kind === 'RECT_CUTOUT' || feat.kind === 'WINDOW_OPENING') {
      const rawX = feat.refEdgeX === 'LEFT' ? feat.xMm : panelWidthMm - feat.xMm - (feat.centered ? 0 : feat.widthMm);
      const rawY = feat.refEdgeY === 'BOTTOM' ? feat.yMm : panelHeightMm - feat.yMm - (feat.centered ? 0 : feat.heightMm);
      const x0 = round3(feat.centered ? rawX - feat.widthMm / 2 : rawX);
      const y0 = round3(feat.centered ? rawY - feat.heightMm / 2 : rawY);
      const x1 = round3(x0 + feat.widthMm);
      const y1 = round3(y0 + feat.heightMm);

      const protrusion = Math.max(0, minEdge - x0, x1 - (panelWidthMm - minEdge), minEdge - y0, y1 - (panelHeightMm - minEdge));
      if (protrusion > 1e-6) {
        issues.push({
          code: 'FEATURE_OUT_OF_BOUNDS',
          severity: 'BLOCKED',
          message: `${feat.kind} "${feat.id}" protrudes ${round3(protrusion)}mm beyond panel bounds (${panelWidthMm}x${panelHeightMm}mm).`,
          anchor: { ...anchor, field: 'xMm' },
        });
      }

      if (minToolR > 0 && feat.cornerRadiusMm > 0 && feat.cornerRadiusMm < minToolR - 1e-6) {
        if (!feat.through) {
          issues.push({
            code: 'TOOL_RADIUS_EXCEEDS_CORNER',
            severity: 'WARNING',
            message: `Blind pocket "${feat.id}" corner radius (${feat.cornerRadiusMm}mm) is smaller than tool radius (${minToolR}mm).`,
            anchor: { ...anchor, field: 'cornerRadiusMm' },
            suggestedFix: { action: 'increase', field: 'cornerRadiusMm', value: round3(minToolR) },
          });
        } else {
          issues.push({
            code: 'TOOL_RADIUS_INFEASIBLE',
            severity: 'BLOCKED',
            message: `Cutout "${feat.id}" corner radius (${feat.cornerRadiusMm}mm) is smaller than tool radius (${minToolR}mm).`,
            anchor: { ...anchor, field: 'cornerRadiusMm' },
          });
        }
      } else if (!feat.through && minToolR > 0 && feat.cornerRadiusMm === 0) {
        issues.push({
          code: 'TOOL_RADIUS_EXCEEDS_CORNER',
          severity: 'WARNING',
          message: `Blind pocket "${feat.id}" sharp corner (R0) leaves minimum tool radius (${minToolR}mm) in CNC routing.`,
          anchor: { ...anchor, field: 'cornerRadiusMm' },
          suggestedFix: { action: 'increase', field: 'cornerRadiusMm', value: round3(minToolR) },
        });
      }

      const depthMm = feat.through ? panelThicknessMm : (feat.depthMm ?? 0);
      if (!feat.through) {
        if (depthMm <= 0 || depthMm >= panelThicknessMm) {
          issues.push({
            code: 'BLIND_DEPTH_EXCEEDS_THICKNESS',
            severity: 'BLOCKED',
            message: `Blind cutout "${feat.id}" depth (${depthMm}mm) must be less than board thickness (${panelThicknessMm}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        } else if (panelThicknessMm - depthMm < minWeb - 1e-6) {
          issues.push({
            code: 'REMAINING_WEB_BELOW_MIN',
            severity: 'BLOCKED',
            message: `Blind cutout "${feat.id}" leaves ${round3(panelThicknessMm - depthMm)}mm web (< ${minWeb}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        }
      }

      rectOpenings.push({
        id: feat.id,
        kind: feat.kind,
        xMm: x0,
        yMm: y0,
        widthMm: round3(feat.widthMm),
        heightMm: round3(feat.heightMm),
        minXMm: x0,
        maxXMm: x1,
        minYMm: y0,
        maxYMm: y1,
        cornerRadiusMm: round3(feat.cornerRadiusMm),
        face: feat.face,
        through: feat.through,
        depthMm: round3(depthMm),
        ...(feat.hidden ? { hidden: true } : {}),
      });

      regions.push({
        opId: feat.id,
        kind: 'CNC_GROOVE',
        xMm: x0,
        yMm: y0,
        widthMm: round3(feat.widthMm),
        heightMm: round3(feat.heightMm),
        depthMm: round3(depthMm),
        face: feat.face,
      });

      cncOps.push({
        type: feat.kind,
        opId: feat.id,
        face: feat.face,
        xMm: x0,
        yMm: y0,
        widthMm: round3(feat.widthMm),
        heightMm: round3(feat.heightMm),
        minXMm: x0,
        maxXMm: x1,
        minYMm: y0,
        maxYMm: y1,
        cornerRadiusMm: round3(feat.cornerRadiusMm),
        through: feat.through,
        depthMm: round3(depthMm),
        ...(feat.purpose ? { purpose: feat.purpose } : {}),
      });

      if (feat.kind === 'WINDOW_OPENING' && feat.glassInfill && feat.glassInfill.enabled !== false) {
        const clearance = feat.glassInfill.clearanceMm ?? 2;
        const glassW = round3(feat.widthMm - 2 * clearance);
        const glassH = round3(feat.heightMm - 2 * clearance);
        if (glassW <= 0 || glassH <= 0) {
          issues.push({
            code: 'INVALID_DIMENSIONS',
            severity: 'BLOCKED',
            message: `Window "${feat.id}" glass infill with ${clearance}mm clearance has non-positive dimensions (${glassW}x${glassH}mm).`,
            anchor: { ...anchor, field: 'glassInfill' },
          });
        } else {
          glassInfills.push({
            id: `glass-${feat.id}`,
            sourceFeatureId: feat.id,
            label: feat.label ? `شیشه ${feat.label}` : `شیشه بازشوی ${feat.id}`,
            widthMm: glassW,
            heightMm: glassH,
            thicknessMm: feat.glassInfill.thicknessMm ?? 4,
            clearanceMm: clearance,
            materialId: feat.glassInfill.materialId ?? 'glass_clear_4',
            materialType: feat.glassInfill.materialType ?? 'شیشه شفاف ۴ میل',
            sheetNestable: false,
            materialCostExempt: false,
            isGlass: true,
          });
        }
      }
    } else if (feat.kind === 'CORNER_NOTCH_L' || feat.kind === 'CORNER_CHAMFER' || feat.kind === 'CORNER_FILLET') {
      cornerModifiers.push(feat);
      const dx = feat.kind === 'CORNER_FILLET' ? feat.radiusMm : feat.kind === 'CORNER_CHAMFER' ? feat.dxMm : feat.notchWidthMm;
      const dy = feat.kind === 'CORNER_FILLET' ? feat.radiusMm : feat.kind === 'CORNER_CHAMFER' ? feat.dyMm : feat.notchHeightMm;
      cornerSetbacks[feat.corner] = { xMm: dx, yMm: dy, kind: feat.kind };

      if (feat.kind === 'CORNER_NOTCH_L' && minToolR > 0 && feat.cornerRadiusMm > 0 && feat.cornerRadiusMm < minToolR - 1e-6) {
        issues.push({
          code: 'TOOL_RADIUS_INFEASIBLE',
          severity: 'BLOCKED',
          message: `Corner L-notch "${feat.id}" inner radius (${feat.cornerRadiusMm}mm) is smaller than tool radius (${minToolR}mm).`,
          anchor: { ...anchor, field: 'cornerRadiusMm' },
        });
      }

      cncOps.push({
        type: feat.kind,
        opId: feat.id,
        corner: feat.corner,
        dxMm: dx,
        dyMm: dy,
        ...(feat.kind === 'CORNER_FILLET' ? { radiusMm: feat.radiusMm } : {}),
      });
    } else if (feat.kind === 'CUSTOM_POLYGON') {
      if (isPolygonSelfIntersecting(feat.vertices)) {
        issues.push({
          code: 'POLYGON_SELF_INTERSECTION',
          severity: 'BLOCKED',
          message: `Custom polygon "${feat.id}" has self-intersecting edges.`,
          anchor: { ...anchor, field: 'vertices' },
        });
      }
      for (const v of feat.vertices) {
        if (v.xMm < minEdge - 1e-6 || v.xMm > panelWidthMm - minEdge + 1e-6 || v.yMm < minEdge - 1e-6 || v.yMm > panelHeightMm - minEdge + 1e-6) {
          issues.push({
            code: 'FEATURE_OUT_OF_BOUNDS',
            severity: 'BLOCKED',
            message: `Custom polygon "${feat.id}" vertex (${v.xMm}, ${v.yMm}) exceeds panel bounds (${panelWidthMm}x${panelHeightMm}mm).`,
            anchor: { ...anchor, field: 'vertices' },
          });
          break;
        }
      }
      const depthMm = feat.through ? panelThicknessMm : (feat.depthMm ?? 0);
      if (!feat.through) {
        if (depthMm <= 0 || depthMm >= panelThicknessMm) {
          issues.push({
            code: 'BLIND_DEPTH_EXCEEDS_THICKNESS',
            severity: 'BLOCKED',
            message: `Blind polygon pocket "${feat.id}" depth (${depthMm}mm) must be less than board thickness (${panelThicknessMm}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        } else if (panelThicknessMm - depthMm < minWeb - 1e-6) {
          issues.push({
            code: 'REMAINING_WEB_BELOW_MIN',
            severity: 'BLOCKED',
            message: `Blind polygon pocket "${feat.id}" leaves ${round3(panelThicknessMm - depthMm)}mm web (< ${minWeb}mm).`,
            anchor: { ...anchor, field: 'depthMm' },
          });
        }
      }

      polygons.push({
        id: feat.id,
        vertices: feat.vertices.map(v => ({ xMm: round3(v.xMm), yMm: round3(v.yMm) })),
        face: feat.face,
        through: feat.through,
        depthMm: round3(depthMm),
        ...(feat.hidden ? { hidden: true } : {}),
      });

      const xs = feat.vertices.map(v => v.xMm);
      const ys = feat.vertices.map(v => v.yMm);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);

      regions.push({
        opId: feat.id,
        kind: 'CNC_GROOVE',
        xMm: minX,
        yMm: minY,
        widthMm: round3(maxX - minX),
        heightMm: round3(maxY - minY),
        depthMm: round3(depthMm),
        face: feat.face,
      });

      cncOps.push({
        type: 'CUSTOM_POLYGON',
        opId: feat.id,
        face: feat.face,
        vertices: feat.vertices,
        through: feat.through,
        depthMm: round3(depthMm),
      });
    }
  }

  // Validate adjacent corner setbacks do not overlap or create self-intersecting perimeter (`T12`)
  const topSum = cornerSetbacks.TL.xMm + cornerSetbacks.TR.xMm;
  const bottomSum = cornerSetbacks.BL.xMm + cornerSetbacks.BR.xMm;
  const leftSum = cornerSetbacks.TL.yMm + cornerSetbacks.BL.yMm;
  const rightSum = cornerSetbacks.TR.yMm + cornerSetbacks.BR.yMm;

  if (topSum > panelWidthMm + 1e-6 || bottomSum > panelWidthMm + 1e-6) {
    issues.push({
      code: 'CORNER_MODIFIERS_EXCEED_EDGE',
      severity: 'BLOCKED',
      message: `Horizontal corner setbacks (${Math.max(topSum, bottomSum)}mm) exceed panel width (${panelWidthMm}mm).`,
      anchor: { ...anchor, field: 'cornerModifiers' },
    });
  }
  if (leftSum > panelHeightMm + 1e-6 || rightSum > panelHeightMm + 1e-6) {
    issues.push({
      code: 'CORNER_MODIFIERS_EXCEED_EDGE',
      severity: 'BLOCKED',
      message: `Vertical corner setbacks (${Math.max(leftSum, rightSum)}mm) exceed panel height (${panelHeightMm}mm).`,
      anchor: { ...anchor, field: 'cornerModifiers' },
    });
  }

  const straightEdgeLengthsMm = {
    top: round3(Math.max(0, panelWidthMm - topSum)),
    bottom: round3(Math.max(0, panelWidthMm - bottomSum)),
    left: round3(Math.max(0, panelHeightMm - leftSum)),
    right: round3(Math.max(0, panelHeightMm - rightSum)),
  };

  // Build valid non-self-intersecting outer contour (CCW from bottom-left)
  const outerContour: Array<{ xMm: number; yMm: number }> = [];
  if (topSum <= panelWidthMm + 1e-6 && bottomSum <= panelWidthMm + 1e-6 && leftSum <= panelHeightMm + 1e-6 && rightSum <= panelHeightMm + 1e-6) {
    const pushPt = (x: number, y: number) => {
      const rx = round3(x);
      const ry = round3(y);
      const prev = outerContour[outerContour.length - 1];
      if (!prev || Math.abs(prev.xMm - rx) > 1e-4 || Math.abs(prev.yMm - ry) > 1e-4) {
        outerContour.push({ xMm: rx, yMm: ry });
      }
    };
    const bl = cornerSetbacks.BL;
    const br = cornerSetbacks.BR;
    const tr = cornerSetbacks.TR;
    const tl = cornerSetbacks.TL;

    if (bl.xMm > 0 || bl.yMm > 0) {
      if (bl.kind === 'CORNER_NOTCH_L') {
        pushPt(0, bl.yMm);
        pushPt(bl.xMm, bl.yMm);
        pushPt(bl.xMm, 0);
      } else {
        pushPt(0, bl.yMm);
        pushPt(bl.xMm, 0);
      }
    } else {
      pushPt(0, 0);
    }

    if (br.xMm > 0 || br.yMm > 0) {
      if (br.kind === 'CORNER_NOTCH_L') {
        pushPt(panelWidthMm - br.xMm, 0);
        pushPt(panelWidthMm - br.xMm, br.yMm);
        pushPt(panelWidthMm, br.yMm);
      } else {
        pushPt(panelWidthMm - br.xMm, 0);
        pushPt(panelWidthMm, br.yMm);
      }
    } else {
      pushPt(panelWidthMm, 0);
    }

    if (tr.xMm > 0 || tr.yMm > 0) {
      if (tr.kind === 'CORNER_NOTCH_L') {
        pushPt(panelWidthMm, panelHeightMm - tr.yMm);
        pushPt(panelWidthMm - tr.xMm, panelHeightMm - tr.yMm);
        pushPt(panelWidthMm - tr.xMm, panelHeightMm);
      } else {
        pushPt(panelWidthMm, panelHeightMm - tr.yMm);
        pushPt(panelWidthMm - tr.xMm, panelHeightMm);
      }
    } else {
      pushPt(panelWidthMm, panelHeightMm);
    }

    if (tl.xMm > 0 || tl.yMm > 0) {
      if (tl.kind === 'CORNER_NOTCH_L') {
        pushPt(tl.xMm, panelHeightMm);
        pushPt(tl.xMm, panelHeightMm - tl.yMm);
        pushPt(0, panelHeightMm - tl.yMm);
      } else {
        pushPt(tl.xMm, panelHeightMm);
        pushPt(0, panelHeightMm - tl.yMm);
      }
    } else {
      pushPt(0, panelHeightMm);
    }
  }

  // Check collisions between new feature regions and existing groove/machining regions (`E06`)
  for (const rNew of regions) {
    const boxNew = { minXMm: rNew.xMm, maxXMm: rNew.xMm + rNew.widthMm, minYMm: rNew.yMm, maxYMm: rNew.yMm + rNew.heightMm };
    for (const rOld of existingRegions) {
      if (rOld.kind === 'CANVAS_ZONE') continue;
      const boxOld = { minXMm: rOld.xMm, maxXMm: rOld.xMm + rOld.widthMm, minYMm: rOld.yMm, maxYMm: rOld.yMm + rOld.heightMm };
      if (!rectsOverlap(boxNew, boxOld)) continue;

      if (rNew.face !== rOld.face) {
        const remaining = round3(panelThicknessMm - rNew.depthMm - rOld.depthMm);
        if (remaining <= 0) {
          issues.push({
            code: 'FRONT_BACK_THROUGH_COLLISION',
            severity: 'BLOCKED',
            message: `Opposing face operations "${rNew.opId}" (${rNew.face}, ${rNew.depthMm}mm) and "${rOld.opId}" (${rOld.face}, ${rOld.depthMm}mm) pierce through board (${panelThicknessMm}mm).`,
            anchor: { ...anchor, field: 'features' },
          });
        } else if (remaining < minWeb - 1e-6) {
          issues.push({
            code: 'FRONT_BACK_THIN_WEB',
            severity: 'WARNING',
            message: `Opposing face operations "${rNew.opId}" (${rNew.face}, ${rNew.depthMm}mm) and "${rOld.opId}" (${rOld.face}, ${rOld.depthMm}mm) leave thin web ${remaining}mm (< ${minWeb}mm).`,
            anchor: { ...anchor, field: 'features' },
          });
        }
      } else {
        issues.push({
          code: 'FEATURE_GROOVE_COLLISION',
          severity: 'BLOCKED',
          message: `Feature "${rNew.opId}" collides with machining operation "${rOld.opId}" on face ${rNew.face}.`,
          anchor: { ...anchor, field: 'features' },
        });
      }
    }
  }

  // Check opposing face collisions among new features themselves
  for (let i = 0; i < regions.length; i++) {
    for (let j = i + 1; j < regions.length; j++) {
      const a = regions[i]!;
      const b = regions[j]!;
      if (a.face === b.face) continue;
      const boxA = { minXMm: a.xMm, maxXMm: a.xMm + a.widthMm, minYMm: a.yMm, maxYMm: a.yMm + a.heightMm };
      const boxB = { minXMm: b.xMm, maxXMm: b.xMm + b.widthMm, minYMm: b.yMm, maxYMm: b.yMm + b.heightMm };
      if (!rectsOverlap(boxA, boxB)) continue;
      // Ignore intentional full-board through cutouts vs opposing blind check;
      // evaluate blind vs blind or any opposing negative intersections
      const remaining = round3(panelThicknessMm - a.depthMm - b.depthMm);
      if (remaining <= 0) {
        issues.push({
          code: 'FRONT_BACK_THROUGH_COLLISION',
          severity: 'BLOCKED',
          message: `Opposing face features "${a.opId}" (${a.face}, ${a.depthMm}mm) and "${b.opId}" (${b.face}, ${b.depthMm}mm) pierce through board (${panelThicknessMm}mm).`,
          anchor: { ...anchor, field: 'features' },
        });
      } else if (remaining < minWeb - 1e-6) {
        issues.push({
          code: 'FRONT_BACK_THIN_WEB',
          severity: 'WARNING',
          message: `Opposing face features "${a.opId}" (${a.face}, ${a.depthMm}mm) and "${b.opId}" (${b.face}, ${b.depthMm}mm) leave thin web ${remaining}mm (< ${minWeb}mm).`,
          anchor: { ...anchor, field: 'features' },
        });
      }
    }
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    holes,
    rectOpenings,
    polygons,
    cornerModifiers,
    straightEdgeLengthsMm,
    outerContour,
    glassInfills,
    regions,
    cncOps,
  };
}

export const DEFAULT_SUPPORTED_CNC_EXPORT_OPS = [
  'DOOR_FRAME_POCKET',
  'FLUTED_GROOVES',
  'FLUTED_PERIMETER_FRAME',
  'KAF_TARASH_POCKETS',
  'CNC_GROOVE',
  'LIGHT_LINER_CHANNEL',
  'STEEL_STRIP_CHANNEL',
  'ACCESSORY_MACHINING',
  'STEMWARE_RACK_SLOTS',
  'FACE_ZONE',
  'POLYGON_BULKHEAD',
  'CIRCULAR_HOLE',
  'RECT_CUTOUT',
  'WINDOW_OPENING',
  'CORNER_NOTCH_L',
  'CORNER_CHAMFER',
  'CORNER_FILLET',
  'CUSTOM_POLYGON',
  'PANEL_OUTLINE',
  'MITER_STAVE',
  'EDGE_BEVEL',
  'STAVE_BEVEL',
  'KERF_GROOVE',
  'AUX_DOUBLE_STUD',
  'CURVED_RIB_CONTOUR',
  'VERTICAL_SLOTTED_STUD',
  'GLASS_CUTOUT',
  'SLAT_GROOVE',
  'STRIPED_GROOVE',
  'CORNER_RADIUS',
  'HINGE_CUP_DRILL',
  'HINGE_CUP_COUNT',
  'HANDLE_PREP',
  'SHELF_PIN_DRILL',
  'MITER_45',
  'BACK_GROOVE',
  'STEEL_INLAY_GROOVE',
  'DECOR_COLUMN_FLOWER',
  'DECOR_CROWN_PLINTH',
  'TRIM_PROFILE_PASS',
  'TRIM_TOP_CAP_PASS',
] as const;

export function checkCncExporterSupport(
  cncOps: readonly Record<string, unknown>[],
  issues: readonly DfmIssue[],
  supportedTypes: readonly string[] = DEFAULT_SUPPORTED_CNC_EXPORT_OPS,
): { exportable: boolean; blockedIssues: DfmIssue[]; unsupportedOps: string[] } {
  const blocked = issues.filter(i => i.severity === 'BLOCKED');
  const supportedSet = new Set(supportedTypes);
  const unsupportedOps: string[] = [];
  const exportBlocked: DfmIssue[] = [...blocked];

  for (const op of cncOps) {
    const t = typeof op.type === 'string' ? op.type : '';
    if (!t || !supportedSet.has(t)) {
      unsupportedOps.push(t || 'UNKNOWN');
      exportBlocked.push({
        code: 'UNSUPPORTED_EXPORTER_OPERATION',
        severity: 'BLOCKED',
        message: `CNC exporter does not support operation type "${t || 'UNKNOWN'}"; operation will NOT be silently dropped.`,
        anchor: { field: 'cncOps' },
      });
    }
  }

  return {
    exportable: exportBlocked.length === 0,
    blockedIssues: exportBlocked,
    unsupportedOps,
  };
}
