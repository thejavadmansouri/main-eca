import { z } from 'zod';
import {
  type EdgeBands,
  type EdgeCode,
  edgeCodeSchema,
  identifier,
  nonNegativeMm,
  pointSchema,
  positiveMm,
} from '../../validation/geometry-validation.js';
import type { DfmIssue } from '../../validation/dfm.js';
import { type MaterialRole, materialRoleSchema } from '../../offcut-matching/index.js';
import { type Station, stationSchema } from '../../routing/index.js';
import { type SkinGrainDirection } from '../../manufacturing/layer-development.js';
import { type FaceCanvas, faceCanvasSchema } from '../face-canvas.js';

type Point = z.infer<typeof pointSchema>;

export const childInheritanceModeSchema = z.enum(['INHERIT', 'CUSTOM', 'SUBSTRUCTURE']);
export type ChildInheritanceMode = z.infer<typeof childInheritanceModeSchema>;

export const columnHeightModeSchema = z.enum(['FIXED_TOTAL_HEIGHT', 'FIXED_BODY_HEIGHT']);
export type ColumnHeightMode = z.infer<typeof columnHeightModeSchema>;

export const columnCapFitModeSchema = z.enum([
  'OPEN',
  'INTERNAL_BULKHEAD',
  'INSET',
  'OVERLAY',
]);
export type ColumnCapFitMode = z.infer<typeof columnCapFitModeSchema>;

export const bulkheadPositionAnchorSchema = z.enum([
  'AUTO',
  'FROM_BOTTOM',
  'FROM_TOP',
  'RATIO',
]);
export type BulkheadPositionAnchor = z.infer<typeof bulkheadPositionAnchorSchema>;

export const polygonEdgeOverrideSchema = z.strictObject({
  edgeBandMm: nonNegativeMm.optional(),
  bevelDeg: z.number().min(0).max(60).optional(),
  label: z.string().trim().min(1).optional(),
});
export type PolygonEdgeOverride = z.infer<typeof polygonEdgeOverrideSchema>;

export const polygonEdgeSpecSchema = z.strictObject({
  edgeIndex: z.int().nonnegative(),
  lengthMm: positiveMm,
  edgeBandMm: nonNegativeMm.optional(),
  bevelDeg: z.number().min(0).max(60).optional(),
  isCurved: z.boolean().optional(),
});
export type PolygonEdgeSpec = z.infer<typeof polygonEdgeSpecSchema>;

export const assemblyChildPropertyOverridesSchema = z.strictObject({
  inheritanceMode: childInheritanceModeSchema.optional(),
  materialRole: materialRoleSchema.optional(),
  allowOffcut: z.boolean().optional(),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  thicknessMm: positiveMm.optional(),
  finish: z.string().trim().min(1).optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  clearanceMm: nonNegativeMm.optional(),
  defaultEdgeBandMm: nonNegativeMm.optional(),
  defaultBevelDeg: z.number().min(0).max(60).optional(),
  edgeOverrides: z.record(z.string(), polygonEdgeOverrideSchema).optional(),
  canvas: faceCanvasSchema.optional(),
  customWorkflowSteps: z.array(stationSchema).optional(),
  label: z.string().trim().min(1).optional(),
});
export type AssemblyChildPropertyOverrides = z.infer<typeof assemblyChildPropertyOverridesSchema>;

export const columnCapSpecSchema = assemblyChildPropertyOverridesSchema.extend({
  enabled: z.boolean().optional(),
  fitMode: columnCapFitModeSchema.optional(),
  overhangMm: nonNegativeMm.optional(),
  zOffsetMm: nonNegativeMm.optional(),
});
export type ColumnCapSpec = z.infer<typeof columnCapSpecSchema>;

export const columnBulkheadItemSpecSchema = assemblyChildPropertyOverridesSchema.extend({
  id: identifier,
  enabled: z.boolean().optional(),
  anchor: bulkheadPositionAnchorSchema.optional(),
  zMm: nonNegativeMm.optional(),
  ratio: z.number().min(0).max(1).optional(),
});
export type ColumnBulkheadItemSpec = z.infer<typeof columnBulkheadItemSpecSchema>;

export const columnBulkheadOverrideSchema = assemblyChildPropertyOverridesSchema.extend({
  id: identifier.optional(),
  enabled: z.boolean().optional(),
  anchor: bulkheadPositionAnchorSchema.optional(),
  zMm: nonNegativeMm.optional(),
  ratio: z.number().min(0).max(1).optional(),
});
export type ColumnBulkheadOverride = z.infer<typeof columnBulkheadOverrideSchema>;

export const columnPlatesConfigSchema = z.strictObject({
  heightMode: columnHeightModeSchema.optional(),
  bulkheadDefaults: assemblyChildPropertyOverridesSchema.optional(),
  topCap: columnCapSpecSchema.optional(),
  bottomCap: columnCapSpecSchema.optional(),
  bulkheadLayoutMode: z.enum(['AUTO', 'MANUAL']).optional(),
  bulkheadItems: z.array(columnBulkheadItemSpecSchema).optional(),
  bulkheadOverrides: z.record(identifier, columnBulkheadOverrideSchema).optional(),
});
export type ColumnPlatesConfig = z.infer<typeof columnPlatesConfigSchema>;

export interface ResolvedColumnPlate {
  id: string;
  partId: string;
  partKey: string;
  partName: string;
  plateKind: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
  fitMode: 'INSET' | 'OVERLAY';
  zCenterMm: number;
  thicknessMm: number;
  clearanceMm: number;
  overhangMm: number;
  widthMm: number;
  depthMm: number;
  vertices: Point[];
  materialRole: MaterialRole;
  allowOffcut: boolean;
  materialId: string;
  materialType: string;
  finish: string | undefined;
  grainDirection: SkinGrainDirection;
  polygonEdgeSpecs: PolygonEdgeSpec[];
  totalEdgeBandLengthMm: number;
  hasEdgeBanding: boolean;
  hasMiter45: boolean;
  edgeBandsMm: EdgeBands;
  edgeBevelsDeg?: Partial<Record<EdgeCode, number>>;
  canvas?: FaceCanvas;
  customWorkflowSteps?: Station[];
  pieceInstanceIdsByCol: string[];
  staleEdgeOverrideKeys: string[];
}

export interface AssemblyChildResolveContext {
  defaultMode: ChildInheritanceMode;
  columnMaterialId: string;
  columnMaterialType: string;
  columnThicknessMm: number;
  columnFinish?: string;
  columnGrainDirection: SkinGrainDirection;
  subMaterialId: string;
  subMaterialType: string;
  subThicknessMm: number;
  defaultClearanceMm: number;
}

export interface ResolvedAssemblyChildProps {
  inheritanceMode: ChildInheritanceMode;
  materialRole: MaterialRole;
  allowOffcut: boolean;
  materialId: string;
  materialType: string;
  thicknessMm: number;
  finish: string | undefined;
  grainDirection: SkinGrainDirection;
  clearanceMm: number;
  defaultEdgeBandMm: number;
  defaultBevelDeg: number;
  edgeOverrides: Record<string, PolygonEdgeOverride>;
  canvas?: FaceCanvas;
  customWorkflowSteps?: Station[];
  label?: string;
}

const EPS = 1e-6;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

export function polygonSignedArea(pts: readonly Point[]): number {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area2 += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  return area2 * 0.5;
}

export function ensureCcwPolygon(pts: readonly Point[]): Point[] {
  if (pts.length < 3) return pts.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
  const cleaned: Point[] = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.xMm - prev.xMm, p.yMm - prev.yMm) > 1e-4) {
      cleaned.push({ xMm: round4(p.xMm), yMm: round4(p.yMm) });
    }
  }
  if (
    cleaned.length > 2 &&
    Math.hypot(
      cleaned[0]!.xMm - cleaned[cleaned.length - 1]!.xMm,
      cleaned[0]!.yMm - cleaned[cleaned.length - 1]!.yMm,
    ) <= 1e-4
  ) {
    cleaned.pop();
  }
  if (polygonSignedArea(cleaned) < 0) {
    cleaned.reverse();
  }
  return cleaned;
}

function segmentsProperlyIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const rX = a2.xMm - a1.xMm;
  const rY = a2.yMm - a1.yMm;
  const sX = b2.xMm - b1.xMm;
  const sY = b2.yMm - b1.yMm;
  const denom = cross2(rX, rY, sX, sY);
  const qpx = b1.xMm - a1.xMm;
  const qpy = b1.yMm - a1.yMm;
  if (Math.abs(denom) <= 1e-7) return false;
  const t = cross2(qpx, qpy, sX, sY) / denom;
  const u = cross2(qpx, qpy, rX, rY) / denom;
  return t > 1e-5 && t < 1 - 1e-5 && u > 1e-5 && u < 1 - 1e-5;
}

export function hasPolygonSelfIntersection(pts: readonly Point[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i]!;
    const a2 = pts[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j]!;
      const b2 = pts[(j + 1) % n]!;
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

/**
 * Offsets each edge `i` of a CCW polygon inward by `edgeOffsetsMm[i]` mm.
 * Positive offset shrinks inward (clearance / stave deduction); negative offset expands outward (overhang).
 */
export function offsetPolygonPerEdge(
  pts: readonly Point[],
  edgeOffsetsMm: readonly number[],
): Point[] | null {
  const ccwPts = ensureCcwPolygon(pts);
  const n = ccwPts.length;
  if (n < 3 || edgeOffsetsMm.length !== n) return null;
  if (edgeOffsetsMm.every(d => Math.abs(d) <= 1e-6)) {
    return ccwPts.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
  }

  const dirs: { ux: number; uy: number; nx: number; ny: number; ax: number; ay: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ccwPts[i]!;
    const b = ccwPts[(i + 1) % n]!;
    const dx = b.xMm - a.xMm;
    const dy = b.yMm - a.yMm;
    const len = Math.hypot(dx, dy);
    if (len <= EPS) return null;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const offset = edgeOffsetsMm[i] ?? 0;
    dirs.push({
      ux,
      uy,
      nx,
      ny,
      ax: a.xMm + offset * nx,
      ay: a.yMm + offset * ny,
    });
  }

  const result: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = dirs[(i - 1 + n) % n]!;
    const curr = dirs[i]!;
    const denom = cross2(prev.ux, prev.uy, curr.ux, curr.uy);
    if (Math.abs(denom) <= 1e-6) {
      const p = ccwPts[i]!;
      const offset = edgeOffsetsMm[i] ?? 0;
      result.push({
        xMm: p.xMm + offset * curr.nx,
        yMm: p.yMm + offset * curr.ny,
      });
    } else {
      const s = cross2(curr.ax - prev.ax, curr.ay - prev.ay, curr.ux, curr.uy) / denom;
      result.push({
        xMm: prev.ax + s * prev.ux,
        yMm: prev.ay + s * prev.uy,
      });
    }
  }

  for (let i = 0; i < n; i++) {
    const a = result[i]!;
    const b = result[(i + 1) % n]!;
    const vx = b.xMm - a.xMm;
    const vy = b.yMm - a.yMm;
    const len = Math.hypot(vx, vy);
    if (len <= 1e-3) return null;
    const orig = dirs[i]!;
    if (vx * orig.ux + vy * orig.uy <= 0) return null;
  }

  if (polygonSignedArea(result) <= 1e-3) return null;
  if (hasPolygonSelfIntersection(result)) return null;

  return result.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
}

export function offsetPolygonSigned(
  pts: readonly Point[],
  inwardOffsetMm: number,
): Point[] | null {
  const ccwPts = ensureCcwPolygon(pts);
  if (ccwPts.length < 3) return null;
  return offsetPolygonPerEdge(
    ccwPts,
    Array.from({ length: ccwPts.length }, () => inwardOffsetMm),
  );
}

export function computePolygonBoundingBox(pts: readonly Point[]): {
  widthMm: number;
  depthMm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  if (pts.length === 0) {
    return { widthMm: 0, depthMm: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  const xs = pts.map(p => p.xMm);
  const ys = pts.map(p => p.yMm);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    widthMm: round2(maxX - minX),
    depthMm: round2(maxY - minY),
    minX,
    maxX,
    minY,
    maxY,
  };
}

/**
 * 5-level field-by-field inheritance resolution:
 * ProjectDefaults -> ColumnRow -> bulkheadDefaults -> itemOverride (and edge defaults -> edgeOverrides).
 */
export function resolveAssemblyChildProps(
  context: AssemblyChildResolveContext,
  defaults?: AssemblyChildPropertyOverrides,
  itemOverride?: AssemblyChildPropertyOverrides,
): ResolvedAssemblyChildProps {
  const effectiveMode: ChildInheritanceMode =
    itemOverride?.inheritanceMode ?? defaults?.inheritanceMode ?? context.defaultMode;

  const isSub = effectiveMode === 'SUBSTRUCTURE';
  const baseRole: MaterialRole = isSub ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE';
  const baseAllowOffcut = isSub;
  const baseMatId = isSub ? context.subMaterialId : context.columnMaterialId;
  const baseMatType = isSub ? context.subMaterialType : context.columnMaterialType;
  const baseThickness = isSub ? context.subThicknessMm : context.columnThicknessMm;
  const baseFinish = isSub ? 'RAW' : context.columnFinish;
  const baseGrain: SkinGrainDirection = isSub ? 'NONE' : context.columnGrainDirection;

  const mergedEdgeOverrides: Record<string, PolygonEdgeOverride> = {};
  if (defaults?.edgeOverrides) {
    for (const [k, v] of Object.entries(defaults.edgeOverrides)) {
      mergedEdgeOverrides[k] = { ...v };
    }
  }
  if (itemOverride?.edgeOverrides) {
    for (const [k, v] of Object.entries(itemOverride.edgeOverrides)) {
      mergedEdgeOverrides[k] = {
        ...(mergedEdgeOverrides[k] ?? {}),
        ...v,
      };
    }
  }

  return {
    inheritanceMode: effectiveMode,
    materialRole: itemOverride?.materialRole ?? defaults?.materialRole ?? baseRole,
    allowOffcut: itemOverride?.allowOffcut ?? defaults?.allowOffcut ?? baseAllowOffcut,
    materialId: itemOverride?.materialId ?? defaults?.materialId ?? baseMatId,
    materialType: itemOverride?.materialType ?? defaults?.materialType ?? baseMatType,
    thicknessMm: itemOverride?.thicknessMm ?? defaults?.thicknessMm ?? baseThickness,
    finish: itemOverride?.finish ?? defaults?.finish ?? baseFinish,
    grainDirection: itemOverride?.grainDirection ?? defaults?.grainDirection ?? baseGrain,
    clearanceMm:
      itemOverride?.clearanceMm ?? defaults?.clearanceMm ?? context.defaultClearanceMm,
    defaultEdgeBandMm:
      itemOverride?.defaultEdgeBandMm ?? defaults?.defaultEdgeBandMm ?? 0,
    defaultBevelDeg:
      itemOverride?.defaultBevelDeg ?? defaults?.defaultBevelDeg ?? 0,
    edgeOverrides: mergedEdgeOverrides,
    canvas: itemOverride?.canvas ?? defaults?.canvas,
    customWorkflowSteps: itemOverride?.customWorkflowSteps ?? defaults?.customWorkflowSteps,
    label: itemOverride?.label ?? defaults?.label,
  };
}

export interface ColumnHeightPlanCapInput {
  enabled: boolean;
  fitMode: ColumnCapFitMode;
  thicknessMm: number;
  zOffsetMm: number;
}

export interface ColumnHeightPlanResult {
  heightMode: ColumnHeightMode;
  nominalHeightMm: number;
  staveHeightMm: number;
  staveBottomYMm: number;
  effectiveTotalHeightMm: number;
  topCapZCenterMm: number | null;
  bottomCapZCenterMm: number | null;
  issues: DfmIssue[];
}

export function computeColumnHeightPlan(
  nominalHeightMm: number,
  topCap: ColumnCapSpec | ColumnHeightPlanCapInput | null | undefined,
  bottomCap: ColumnCapSpec | ColumnHeightPlanCapInput | null | undefined,
  heightMode: ColumnHeightMode = 'FIXED_TOTAL_HEIGHT',
  partId?: string,
): ColumnHeightPlanResult {
  const resolveCap = (
    cap: ColumnCapSpec | ColumnHeightPlanCapInput | null | undefined,
  ): ColumnHeightPlanCapInput | null => {
    if (!cap) return null;
    const fitMode: ColumnCapFitMode = cap.fitMode ?? 'OPEN';
    const enabled = cap.enabled ?? (fitMode !== 'OPEN');
    if (!enabled || fitMode === 'OPEN') return null;
    return {
      enabled: true,
      fitMode,
      thicknessMm: cap.thicknessMm ?? 18,
      zOffsetMm: cap.zOffsetMm ?? 0,
    };
  };

  const effTop = resolveCap(topCap);
  const effBottom = resolveCap(bottomCap);
  const topOverlayT = effTop?.fitMode === 'OVERLAY' ? effTop.thicknessMm : 0;
  const bottomOverlayT = effBottom?.fitMode === 'OVERLAY' ? effBottom.thicknessMm : 0;

  const staveBottomYMm = round2(bottomOverlayT);
  const staveHeightMm =
    heightMode === 'FIXED_TOTAL_HEIGHT'
      ? round2(nominalHeightMm - topOverlayT - bottomOverlayT)
      : round2(nominalHeightMm);
  const effectiveTotalHeightMm =
    heightMode === 'FIXED_TOTAL_HEIGHT'
      ? round2(nominalHeightMm)
      : round2(nominalHeightMm + topOverlayT + bottomOverlayT);

  const issues: DfmIssue[] = [];
  if (staveHeightMm <= 0) {
    issues.push({
      code: 'COLUMN_CAP_EXCEEDS_HEIGHT',
      severity: 'BLOCKED',
      message: `Total overlay cap thickness (${round2(topOverlayT + bottomOverlayT)}mm) leaves no vertical body height from ${nominalHeightMm}mm.`,
      anchor: { ...(partId ? { partId } : {}), field: 'heightMm' },
    });
  }

  let bottomCapZCenterMm: number | null = null;
  if (effBottom) {
    if (effBottom.fitMode === 'OVERLAY') {
      bottomCapZCenterMm = round2(effBottom.thicknessMm / 2);
    } else {
      const rawCenter = staveBottomYMm + effBottom.thicknessMm / 2 + effBottom.zOffsetMm;
      const minCenter = staveBottomYMm + effBottom.thicknessMm / 2;
      const maxCenter = Math.max(minCenter, staveBottomYMm + staveHeightMm - effBottom.thicknessMm / 2);
      bottomCapZCenterMm = round2(Math.min(maxCenter, Math.max(minCenter, rawCenter)));
    }
  }

  let topCapZCenterMm: number | null = null;
  if (effTop) {
    if (effTop.fitMode === 'OVERLAY') {
      topCapZCenterMm = round2(effectiveTotalHeightMm - effTop.thicknessMm / 2);
    } else {
      const rawCenter = staveBottomYMm + staveHeightMm - effTop.thicknessMm / 2 - effTop.zOffsetMm;
      const minCenter = staveBottomYMm + effTop.thicknessMm / 2;
      const maxCenter = Math.max(minCenter, staveBottomYMm + staveHeightMm - effTop.thicknessMm / 2);
      topCapZCenterMm = round2(Math.min(maxCenter, Math.max(minCenter, rawCenter)));
    }
  }

  return {
    heightMode,
    nominalHeightMm: round2(nominalHeightMm),
    staveHeightMm,
    staveBottomYMm,
    effectiveTotalHeightMm,
    topCapZCenterMm,
    bottomCapZCenterMm,
    issues,
  };
}

export interface ComputedPolygonEdgesResult {
  polygonEdgeSpecs: PolygonEdgeSpec[];
  totalEdgeBandLengthMm: number;
  hasEdgeBanding: boolean;
  hasMiter45: boolean;
  edgeBandsMm: EdgeBands;
  edgeBevelsDeg?: Partial<Record<EdgeCode, number>>;
  staleEdgeOverrideKeys: string[];
  hasCurvedEdgeBandConflict: boolean;
  hasMiteredEdgeBandConflict: boolean;
}

export function computePolygonEdgeSpecs(
  vertices: readonly Point[],
  defaultEdgeBandMm: number,
  defaultBevelDeg: number,
  edgeOverrides?: Readonly<Record<string, PolygonEdgeOverride>>,
  curvedEdgeIndices?: ReadonlySet<number>,
): ComputedPolygonEdgesResult {
  const n = vertices.length;
  const polygonEdgeSpecs: PolygonEdgeSpec[] = [];
  let totalEdgeBandLengthMm = 0;
  let hasEdgeBanding = false;
  let hasMiter45 = false;
  let hasCurvedEdgeBandConflict = false;
  let hasMiteredEdgeBandConflict = false;

  for (let i = 0; i < n; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % n]!;
    const lenMm = round2(Math.max(0.1, Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm)));
    const ov = edgeOverrides?.[String(i)];
    const band = ov?.edgeBandMm !== undefined ? ov.edgeBandMm : defaultEdgeBandMm;
    const bevel = ov?.bevelDeg !== undefined ? ov.bevelDeg : defaultBevelDeg;
    const isCurved = curvedEdgeIndices?.has(i) ?? false;

    if (band > 0) {
      hasEdgeBanding = true;
      totalEdgeBandLengthMm += lenMm;
      if (isCurved) hasCurvedEdgeBandConflict = true;
      if (bevel > 0.1) hasMiteredEdgeBandConflict = true;
    }
    if (bevel > 0.1) {
      hasMiter45 = true;
    }

    polygonEdgeSpecs.push({
      edgeIndex: i,
      lengthMm: lenMm,
      ...(band > 0 ? { edgeBandMm: band } : {}),
      ...(bevel > 0.1 ? { bevelDeg: bevel } : {}),
      ...(isCurved ? { isCurved: true } : {}),
    });
  }

  const staleEdgeOverrideKeys: string[] = [];
  if (edgeOverrides) {
    for (const key of Object.keys(edgeOverrides)) {
      const idx = Number(key);
      if (Number.isInteger(idx) && (idx < 0 || idx >= n)) {
        staleEdgeOverrideKeys.push(key);
      }
    }
  }

  // Legacy rectangular EdgeBands compatibility for N <= 4 rectangles when applicable
  const edgeBandsMm: EdgeBands = {};
  if (n === 4) {
    const mapCodes: readonly EdgeCode[] = ['W1', 'L2', 'W2', 'L1'];
    for (let i = 0; i < 4; i++) {
      const band = polygonEdgeSpecs[i]?.edgeBandMm;
      if (band && band > 0) {
        edgeBandsMm[mapCodes[i]!] = band;
      }
    }
  }

  let edgeBevelsDeg: Partial<Record<EdgeCode, number>> | undefined;
  if (n === 4) {
    const mapCodes: readonly EdgeCode[] = ['W1', 'L2', 'W2', 'L1'];
    const collected: Partial<Record<EdgeCode, number>> = {};
    let anyBevel = false;
    for (let i = 0; i < 4; i++) {
      const bev = polygonEdgeSpecs[i]?.bevelDeg;
      if (bev && bev > 0.1) {
        collected[mapCodes[i]!] = bev;
        anyBevel = true;
      }
    }
    if (anyBevel) edgeBevelsDeg = collected;
  }

  return {
    polygonEdgeSpecs,
    totalEdgeBandLengthMm: round2(totalEdgeBandLengthMm),
    hasEdgeBanding,
    hasMiter45,
    edgeBandsMm,
    ...(edgeBevelsDeg ? { edgeBevelsDeg } : {}),
    staleEdgeOverrideKeys,
    hasCurvedEdgeBandConflict,
    hasMiteredEdgeBandConflict,
  };
}

/**
 * Reconciles edge overrides when polygon edge count changes without silently deleting out-of-range keys.
 */
export function reconcilePolygonEdgeOverrides(
  edgeOverrides: Readonly<Record<string, PolygonEdgeOverride>> | undefined,
  edgeCount: number,
  mode: 'KEEP_WITH_WARNINGS' | 'PRUNE_OUT_OF_RANGE' = 'KEEP_WITH_WARNINGS',
): {
  nextEdgeOverrides: Record<string, PolygonEdgeOverride>;
  staleKeys: string[];
} {
  const nextEdgeOverrides: Record<string, PolygonEdgeOverride> = {};
  const staleKeys: string[] = [];
  if (!edgeOverrides) {
    return { nextEdgeOverrides, staleKeys };
  }
  for (const [k, v] of Object.entries(edgeOverrides)) {
    const idx = Number(k);
    const outOfRange = Number.isInteger(idx) && (idx < 0 || idx >= edgeCount);
    if (outOfRange) {
      staleKeys.push(k);
      if (mode === 'PRUNE_OUT_OF_RANGE') continue;
    }
    nextEdgeOverrides[k] = { ...v };
  }
  return { nextEdgeOverrides, staleKeys };
}

/**
 * Batch updates or resets multiple bulkheads by persistent ID without index shift bugs.
 */
export function batchUpdateColumnBulkheads(
  config: ColumnPlatesConfig,
  targetIds: readonly string[],
  patch: Partial<Omit<ColumnBulkheadItemSpec, 'id'>> | null,
): ColumnPlatesConfig {
  const targetSet = new Set(targetIds);
  if (targetSet.size === 0) return config;

  let nextItems = config.bulkheadItems;
  if (Array.isArray(config.bulkheadItems)) {
    nextItems = config.bulkheadItems.map(item => {
      if (!targetSet.has(item.id)) return item;
      if (patch === null) {
        return {
          id: item.id,
          ...(item.enabled !== undefined ? { enabled: item.enabled } : {}),
          ...(item.anchor !== undefined ? { anchor: item.anchor } : {}),
          ...(item.zMm !== undefined ? { zMm: item.zMm } : {}),
          ...(item.ratio !== undefined ? { ratio: item.ratio } : {}),
        };
      }
      return {
        ...item,
        ...patch,
      };
    });
  }

  let nextOverrides = config.bulkheadOverrides ? { ...config.bulkheadOverrides } : undefined;
  if (patch === null) {
    if (nextOverrides) {
      for (const id of targetSet) {
        delete nextOverrides[id];
      }
    }
  } else {
    const itemIdSet = new Set((nextItems ?? []).map(i => i.id));
    for (const id of targetSet) {
      if (itemIdSet.has(id) && config.bulkheadLayoutMode === 'MANUAL') continue;
      if (!nextOverrides) nextOverrides = {};
      nextOverrides[id] = {
        ...(nextOverrides[id] ?? {}),
        ...patch,
      };
    }
  }

  return {
    ...config,
    ...(nextItems !== undefined ? { bulkheadItems: nextItems } : {}),
    ...(nextOverrides !== undefined ? { bulkheadOverrides: nextOverrides } : {}),
  };
}
