import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  pointSchema,
  positiveMm,
} from '../validation/geometry-validation.js';
type Point = z.infer<typeof pointSchema>;
import type { DfmIssue } from '../validation/dfm.js';
import { type ColumnFaceRole, columnFaceRoleSchema, faceCanvasSchema } from './face-canvas.js';
import {
  type ColumnBulkheadSpec,
  type CompositeColumnSolveOptions,
  type CompositeColumnSolveResult,
  compositeColumnSchema,
  solveCompositeColumn,
} from './composite-column.js';
import { rectFilletedSpecSchema } from './column/column-schema.js';
import {
  type RectFilletedSolveOptions,
  type RectFilletedSolveResult,
  solveRectFilleted,
} from './column/fillet-solver.js';

const common = {
  heightMm: positiveMm,
  thicknessMm: positiveMm,
  faces: z.array(faceCanvasSchema).optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  faceRoles: z.record(identifier, columnFaceRoleSchema).optional(),
  hiddenFaces: z.array(identifier).optional(),
  bulkheadSpacingMm: positiveMm.optional(),
  bulkheadClearanceMm: nonNegativeMm.optional(),
  generateBulkheads: z.boolean().optional(),
};
const chamfer = z.strictObject({ dxMm: nonNegativeMm, dyMm: nonNegativeMm })
  .refine(c => (c.dxMm === 0) === (c.dyMm === 0), 'Specify both chamfer offsets or neither');
export const polygonColumnSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common, kind: z.literal('REGULAR'), sideCount: z.int().min(3).max(12),
    diameterMm: positiveMm, diameterType: z.enum(['INSCRIBED', 'CIRCUMSCRIBED']),
  }),
  z.strictObject({
    ...common, kind: z.literal('RECT_CHAMFERED'), widthMm: positiveMm, depthMm: positiveMm,
    chamfers: z.strictObject({ tl: chamfer, tr: chamfer, bl: chamfer, br: chamfer }),
  }),
  z.strictObject({
    ...common,
    kind: z.literal('CUSTOM_POLYGON'),
    vertices: z.array(pointSchema).min(3),
    closedLoop: z.boolean().optional(),
    closureGapThresholdMm: positiveMm.optional(),
  }),
]);
export type PolygonColumn = z.infer<typeof polygonColumnSchema>;
export const columnSpecSchema = z.union([polygonColumnSchema, compositeColumnSchema]);
export type ColumnSpec = z.infer<typeof columnSpecSchema>;
export const anyColumnSpecSchema = z.union([
  polygonColumnSchema,
  compositeColumnSchema,
  rectFilletedSpecSchema,
]);
export type AnyColumnSpec = z.infer<typeof anyColumnSpecSchema>;

export interface PolygonColumnEdge {
  edgeIndex: number;
  faceId: string;
  lengthMm: number;
  startInteriorAngleDeg: number;
  endInteriorAngleDeg: number;
  interiorAngleDeg: number;
  startMiterBevelDeg: number;
  endMiterBevelDeg: number;
  edgeBevelDeg: number;
  role: ColumnFaceRole;
}

export interface PolygonColumnStaveBom {
  partKey: string;
  edgeIndex: number;
  faceId: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  quantity: 1;
  role: ColumnFaceRole;
  leftBevelDeg: number;
  rightBevelDeg: number;
  sheetNestable: true;
  materialCostExempt: false;
  bookmatchGroup?: string;
  grainSequence?: number;
}

export interface SolvedPolygonColumnResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  kind: PolygonColumn['kind'];
  heightMm: number;
  thicknessMm: number;
  outerVertices: Point[];
  innerVertices: Point[];
  edges: PolygonColumnEdge[];
  staves: PolygonColumnStaveBom[];
  bulkheads: ColumnBulkheadSpec[];
  apothemMm?: number;
  circumradiusMm?: number;
  faceWidthMm?: number;
}

export interface BlockedPolygonColumnResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  kind: PolygonColumn['kind'];
  outerVertices: [];
  innerVertices: [];
  edges: [];
  staves: [];
  bulkheads: [];
}

export type PolygonColumnSolveResult = SolvedPolygonColumnResult | BlockedPolygonColumnResult;

export interface PolygonColumnSolveOptions {
  bulkheadSpacingMm?: number;
  bulkheadClearanceMm?: number;
  bulkheadThicknessMm?: number;
}

const EPS = 1e-6;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function blockedPolygon(kind: PolygonColumn['kind'], issues: DfmIssue[]): BlockedPolygonColumnResult {
  return {
    status: 'BLOCKED',
    issues,
    kind,
    outerVertices: [],
    innerVertices: [],
    edges: [],
    staves: [],
    bulkheads: [],
  };
}

function pointDist(a: Point, b: Point): number {
  return Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
}

function signedArea(pts: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  return sum / 2;
}

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function onSegment(p: Point, q: Point, r: Point): boolean {
  return (
    q.xMm <= Math.max(p.xMm, r.xMm) + EPS &&
    q.xMm >= Math.min(p.xMm, r.xMm) - EPS &&
    q.yMm <= Math.max(p.yMm, r.yMm) + EPS &&
    q.yMm >= Math.min(p.yMm, r.yMm) - EPS
  );
}

function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  if (
    Math.max(a1.xMm, a2.xMm) < Math.min(b1.xMm, b2.xMm) - EPS ||
    Math.max(b1.xMm, b2.xMm) < Math.min(a1.xMm, a2.xMm) - EPS ||
    Math.max(a1.yMm, a2.yMm) < Math.min(b1.yMm, b2.yMm) - EPS ||
    Math.max(b1.yMm, b2.yMm) < Math.min(a1.yMm, a2.yMm) - EPS
  ) {
    return false;
  }
  const o1 = cross2(a2.xMm - a1.xMm, a2.yMm - a1.yMm, b1.xMm - a1.xMm, b1.yMm - a1.yMm);
  const o2 = cross2(a2.xMm - a1.xMm, a2.yMm - a1.yMm, b2.xMm - a1.xMm, b2.yMm - a1.yMm);
  const o3 = cross2(b2.xMm - b1.xMm, b2.yMm - b1.yMm, a1.xMm - b1.xMm, a1.yMm - b1.yMm);
  const o4 = cross2(b2.xMm - b1.xMm, b2.yMm - b1.yMm, a2.xMm - b1.xMm, a2.yMm - b1.yMm);

  if (((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
      ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))) {
    return true;
  }
  if (Math.abs(o1) <= EPS && onSegment(a1, b1, a2)) return true;
  if (Math.abs(o2) <= EPS && onSegment(a1, b2, a2)) return true;
  if (Math.abs(o3) <= EPS && onSegment(b1, a1, b2)) return true;
  if (Math.abs(o4) <= EPS && onSegment(b1, a2, b2)) return true;
  return false;
}

function hasSelfIntersection(pts: readonly Point[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i]!;
    const a2 = pts[(i + 1) % n]!;
    const prev = pts[(i - 1 + n) % n]!;
    // Check adjacent fold-back spike (180-deg reverse onto previous segment)
    const uPrevX = a1.xMm - prev.xMm;
    const uPrevY = a1.yMm - prev.yMm;
    const uNextX = a2.xMm - a1.xMm;
    const uNextY = a2.yMm - a1.yMm;
    const lenPrev = Math.hypot(uPrevX, uPrevY);
    const lenNext = Math.hypot(uNextX, uNextY);
    if (lenPrev > EPS && lenNext > EPS) {
      const dot = (uPrevX * uNextX + uPrevY * uNextY) / (lenPrev * lenNext);
      const cr = cross2(uPrevX, uPrevY, uNextX, uNextY) / (lenPrev * lenNext);
      if (dot < -1 + 1e-5 && Math.abs(cr) <= 1e-5) {
        return true;
      }
    }

    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent wrap-around
      const b1 = pts[j]!;
      const b2 = pts[(j + 1) % n]!;
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function computeVertexAngles(ccwPts: readonly Point[]): { interiorAngleDeg: number; miterBevelDeg: number }[] {
  const n = ccwPts.length;
  const angles: { interiorAngleDeg: number; miterBevelDeg: number }[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ccwPts[(i - 1 + n) % n]!;
    const curr = ccwPts[i]!;
    const next = ccwPts[(i + 1) % n]!;
    const d1x = curr.xMm - prev.xMm;
    const d1y = curr.yMm - prev.yMm;
    const d2x = next.xMm - curr.xMm;
    const d2y = next.yMm - curr.yMm;
    const len1 = Math.hypot(d1x, d1y);
    const len2 = Math.hypot(d2x, d2y);
    const u1x = d1x / len1;
    const u1y = d1y / len1;
    const u2x = d2x / len2;
    const u2y = d2y / len2;
    const deltaRad = Math.atan2(cross2(u1x, u1y, u2x, u2y), u1x * u2x + u1y * u2y);
    const interiorAngleDeg = 180 - (deltaRad * 180) / Math.PI;
    const miterBevelDeg = (180 - interiorAngleDeg) / 2;
    angles.push({ interiorAngleDeg, miterBevelDeg });
  }
  return angles;
}

function offsetPolygonInward(ccwPts: readonly Point[], offsetMm: number): Point[] | null {
  if (offsetMm === 0) return ccwPts.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
  const n = ccwPts.length;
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
    // CCW inward normal
    const nx = -uy;
    const ny = ux;
    dirs.push({
      ux,
      uy,
      nx,
      ny,
      ax: a.xMm + offsetMm * nx,
      ay: a.yMm + offsetMm * ny,
    });
  }

  const inner: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = dirs[(i - 1 + n) % n]!;
    const curr = dirs[i]!;
    const denom = cross2(prev.ux, prev.uy, curr.ux, curr.uy);
    if (Math.abs(denom) <= 1e-6) {
      const p = ccwPts[i]!;
      inner.push({
        xMm: p.xMm + offsetMm * curr.nx,
        yMm: p.yMm + offsetMm * curr.ny,
      });
    } else {
      const s = cross2(curr.ax - prev.ax, curr.ay - prev.ay, curr.ux, curr.uy) / denom;
      inner.push({
        xMm: prev.ax + s * prev.ux,
        yMm: prev.ay + s * prev.uy,
      });
    }
  }

  // Validate inner edges didn't collapse, invert, or self-intersect
  for (let i = 0; i < n; i++) {
    const a = inner[i]!;
    const b = inner[(i + 1) % n]!;
    const vx = b.xMm - a.xMm;
    const vy = b.yMm - a.yMm;
    const len = Math.hypot(vx, vy);
    if (len <= 1e-3) return null;
    const orig = dirs[i]!;
    if (vx * orig.ux + vy * orig.uy <= 0) return null;
  }
  if (signedArea(inner) <= 1e-3) return null;
  if (hasSelfIntersection(inner)) return null;

  return inner.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
}

function resolvePolygonFaceRole(spec: PolygonColumn, edgeIndex: number, faceId: string): ColumnFaceRole {
  const candidates = [faceId, `face-${edgeIndex}`, `edge-${edgeIndex}`, String(edgeIndex)];
  for (const key of candidates) {
    const mapped = spec.faceRoles?.[key];
    if (mapped) return mapped;
  }
  if (spec.hiddenFaces?.some(h => candidates.includes(h))) return 'HIDDEN_WALL';
  if (spec.faces?.[edgeIndex]?.visibility === 'HIDDEN_WALL') return 'HIDDEN_WALL';
  return 'VISIBLE_FACADE';
}

function buildPolygonBulkheads(
  heightMm: number,
  spacingMm: number,
  clearanceMm: number,
  bhVertices: Point[],
  bulkheadThicknessMm?: number,
): ColumnBulkheadSpec[] {
  const xs = bhVertices.map(v => v.xMm);
  const ys = bhVertices.map(v => v.yMm);
  const widthMm = round2(Math.max(...xs) - Math.min(...xs));
  const depthMm = round2(Math.max(...ys) - Math.min(...ys));
  const intervals = Math.max(1, Math.ceil(heightMm / spacingMm));
  const minZ = bulkheadThicknessMm && bulkheadThicknessMm > 0 ? bulkheadThicknessMm / 2 : 0;
  const maxZ = bulkheadThicknessMm && bulkheadThicknessMm > 0
    ? Math.max(minZ, heightMm - bulkheadThicknessMm / 2)
    : heightMm;
  const bulkheads: ColumnBulkheadSpec[] = [];
  for (let m = 0; m <= intervals; m++) {
    const rawZ = (m / intervals) * heightMm;
    const clampedZ = Math.min(maxZ, Math.max(minZ, rawZ));
    bulkheads.push({
      bulkheadId: `bulkhead-${m}`,
      zMm: round2(clampedZ),
      role: 'HIDDEN_SUBSTRUCTURE',
      sheetNestable: true,
      materialCostExempt: false,
      vertices: bhVertices,
      widthMm,
      depthMm,
      ...(bulkheadThicknessMm ? { thicknessMm: bulkheadThicknessMm } : {}),
      clearanceMm,
      edgeBands: {},
      finish: 'RAW',
    });
  }
  return bulkheads;
}

function finalizePolygonResult(
  spec: PolygonColumn,
  outerPts: Point[],
  innerPts: Point[],
  bulkheads: ColumnBulkheadSpec[],
  issues: DfmIssue[],
  extra?: { apothemMm?: number; circumradiusMm?: number; faceWidthMm?: number },
): SolvedPolygonColumnResult {
  const angles = computeVertexAngles(outerPts);
  const n = outerPts.length;
  const edges: PolygonColumnEdge[] = [];
  const staves: PolygonColumnStaveBom[] = [];

  for (let i = 0; i < n; i++) {
    const a = outerPts[i]!;
    const b = outerPts[(i + 1) % n]!;
    const lengthMm = round2(pointDist(a, b));
    const startA = angles[i]!;
    const endA = angles[(i + 1) % n]!;
    const faceId = spec.faces?.[i]?.faceId ?? `face-${i}`;
    const role = resolvePolygonFaceRole(spec, i, faceId);

    const startInteriorAngleDeg = round4(startA.interiorAngleDeg);
    const endInteriorAngleDeg = round4(endA.interiorAngleDeg);
    const startMiterBevelDeg = round4(startA.miterBevelDeg);
    const endMiterBevelDeg = round4(endA.miterBevelDeg);

    edges.push({
      edgeIndex: i,
      faceId,
      lengthMm,
      startInteriorAngleDeg,
      endInteriorAngleDeg,
      interiorAngleDeg: startInteriorAngleDeg,
      startMiterBevelDeg,
      endMiterBevelDeg,
      edgeBevelDeg: startMiterBevelDeg,
      role,
    });

    staves.push({
      partKey: `stave-${i}`,
      edgeIndex: i,
      faceId,
      widthMm: lengthMm,
      heightMm: round2(spec.heightMm),
      thicknessMm: spec.thicknessMm,
      quantity: 1,
      role,
      leftBevelDeg: startMiterBevelDeg,
      rightBevelDeg: endMiterBevelDeg,
      sheetNestable: true,
      materialCostExempt: false,
      ...(spec.bookmatchGroup ? { bookmatchGroup: spec.bookmatchGroup } : {}),
      ...(spec.grainSequence !== undefined ? { grainSequence: spec.grainSequence + i } : {}),
    });
  }

  return {
    status: issues.some(i => i.severity === 'WARNING') ? 'WARNING' : 'OK',
    issues,
    kind: spec.kind,
    heightMm: round2(spec.heightMm),
    thicknessMm: spec.thicknessMm,
    outerVertices: outerPts.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) })),
    innerVertices: innerPts.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) })),
    edges,
    staves,
    bulkheads,
    ...extra,
  };
}

export function solvePolygonColumn(
  spec: PolygonColumn,
  options: PolygonColumnSolveOptions = {},
): PolygonColumnSolveResult {
  const parsed = polygonColumnSchema.safeParse(spec);
  if (!parsed.success) {
    return blockedPolygon(spec?.kind ?? 'REGULAR', [{
      code: 'COLUMN_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid polygon column specification.',
      anchor: { field: 'spec' },
    }]);
  }

  const valid = parsed.data;
  const spacingMm = valid.bulkheadSpacingMm ?? options.bulkheadSpacingMm ?? 500;
  const clearanceMm = valid.bulkheadClearanceMm ?? options.bulkheadClearanceMm ?? 0.5;
  const shouldGenerateBulkheads = valid.generateBulkheads ?? true;

  if (valid.kind === 'REGULAR') {
    const n = valid.sideCount;
    const halfAngle = Math.PI / n;
    const cosHalf = Math.cos(halfAngle);
    const sinHalf = Math.sin(halfAngle);
    const tanHalf = Math.tan(halfAngle);

    let apothemMm: number;
    let circumradiusMm: number;
    let faceWidthMm: number;

    if (valid.diameterType === 'INSCRIBED') {
      apothemMm = valid.diameterMm / 2;
      circumradiusMm = apothemMm / cosHalf;
      faceWidthMm = valid.diameterMm * tanHalf;
    } else {
      circumradiusMm = valid.diameterMm / 2;
      apothemMm = circumradiusMm * cosHalf;
      faceWidthMm = valid.diameterMm * sinHalf;
    }

    const innerApothemMm = apothemMm - valid.thicknessMm;
    if (innerApothemMm <= 0) {
      return blockedPolygon('REGULAR', [{
        code: 'POLYGON_INWARD_OFFSET_COLLAPSED',
        severity: 'BLOCKED',
        message: 'Board thickness exceeds column inradius, collapsing the interior.',
        anchor: { field: 'thicknessMm' },
        suggestedFix: { action: 'reduce', field: 'thicknessMm' },
      }]);
    }
    const innerCircumradiusMm = innerApothemMm / cosHalf;

    const theta0 = -Math.PI / 2 - halfAngle;
    const outerPts: Point[] = [];
    const innerPts: Point[] = [];
    for (let k = 0; k < n; k++) {
      const theta = theta0 + (2 * Math.PI * k) / n;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      outerPts.push({ xMm: circumradiusMm * c, yMm: circumradiusMm * s });
      innerPts.push({ xMm: innerCircumradiusMm * c, yMm: innerCircumradiusMm * s });
    }

    const bulkheads: ColumnBulkheadSpec[] = [];
    if (shouldGenerateBulkheads) {
      const bhApothemMm = innerApothemMm - clearanceMm;
      if (bhApothemMm <= 0) {
        return blockedPolygon('REGULAR', [{
          code: 'INTERIOR_CLEAR_SPACE_TOO_SMALL',
          severity: 'BLOCKED',
          message: 'Interior bulkhead clear space is non-positive.',
          anchor: { field: 'bulkheadClearanceMm' },
        }]);
      }
      const bhCircumradiusMm = bhApothemMm / cosHalf;
      const bhVertices: Point[] = [];
      for (let k = 0; k < n; k++) {
        const theta = theta0 + (2 * Math.PI * k) / n;
        bhVertices.push({
          xMm: round4(bhCircumradiusMm * Math.cos(theta)),
          yMm: round4(bhCircumradiusMm * Math.sin(theta)),
        });
      }
      bulkheads.push(...buildPolygonBulkheads(valid.heightMm, spacingMm, clearanceMm, bhVertices, options.bulkheadThicknessMm));
    }

    return finalizePolygonResult(valid, outerPts, innerPts, bulkheads, [], {
      apothemMm: round4(apothemMm),
      circumradiusMm: round4(circumradiusMm),
      faceWidthMm: round2(faceWidthMm),
    });
  }

  if (valid.kind === 'RECT_CHAMFERED') {
    const { widthMm, depthMm, chamfers } = valid;
    const { tl, tr, bl, br } = chamfers;
    if (
      tl.dxMm + tr.dxMm >= widthMm ||
      bl.dxMm + br.dxMm >= widthMm ||
      tl.dyMm + bl.dyMm >= depthMm ||
      tr.dyMm + br.dyMm >= depthMm
    ) {
      return blockedPolygon('RECT_CHAMFERED', [{
        code: 'CHAMFER_SUM_EXCEEDS_EDGE',
        severity: 'BLOCKED',
        message: 'Adjacent corner chamfers meet or exceed side length.',
        anchor: { field: 'chamfers' },
        suggestedFix: { action: 'reduce', field: 'chamfers' },
      }]);
    }

    const outerPts: Point[] = [];
    const pushUnique = (xMm: number, yMm: number) => {
      const prev = outerPts[outerPts.length - 1];
      if (!prev || Math.hypot(xMm - prev.xMm, yMm - prev.yMm) > EPS) {
        outerPts.push({ xMm, yMm });
      }
    };

    pushUnique(bl.dxMm, 0);
    pushUnique(widthMm - br.dxMm, 0);
    if (br.dxMm > 0) pushUnique(widthMm, br.dyMm);
    pushUnique(widthMm, depthMm - tr.dyMm);
    if (tr.dxMm > 0) pushUnique(widthMm - tr.dxMm, depthMm);
    pushUnique(tl.dxMm, depthMm);
    if (tl.dxMm > 0) pushUnique(0, depthMm - tl.dyMm);
    pushUnique(0, bl.dyMm);
    if (outerPts.length > 1 && pointDist(outerPts[0]!, outerPts[outerPts.length - 1]!) <= EPS) {
      outerPts.pop();
    }

    const innerPts = offsetPolygonInward(outerPts, valid.thicknessMm);
    if (!innerPts) {
      return blockedPolygon('RECT_CHAMFERED', [{
        code: 'POLYGON_INWARD_OFFSET_COLLAPSED',
        severity: 'BLOCKED',
        message: 'Inward offset by board thickness collapsed or inverted an edge.',
        anchor: { field: 'thicknessMm' },
      }]);
    }

    const bulkheads: ColumnBulkheadSpec[] = [];
    if (shouldGenerateBulkheads) {
      const bhVertices = offsetPolygonInward(outerPts, valid.thicknessMm + clearanceMm);
      if (!bhVertices) {
        return blockedPolygon('RECT_CHAMFERED', [{
          code: 'INTERIOR_CLEAR_SPACE_TOO_SMALL',
          severity: 'BLOCKED',
          message: 'Interior bulkhead polygon collapsed after clearance deduction.',
          anchor: { field: 'bulkheadClearanceMm' },
        }]);
      }
      bulkheads.push(...buildPolygonBulkheads(valid.heightMm, spacingMm, clearanceMm, bhVertices, options.bulkheadThicknessMm));
    }

    return finalizePolygonResult(valid, outerPts, innerPts, bulkheads, []);
  }

  // CUSTOM_POLYGON
  const threshold = valid.closureGapThresholdMm ?? 50;
  const rawPts = valid.vertices;
  const first = rawPts[0]!;
  const last = rawPts[rawPts.length - 1]!;
  const closingDist = pointDist(first, last);

  let pts: Point[];
  if (valid.closedLoop === true || (valid.closedLoop !== false && rawPts.length >= 4 && closingDist <= threshold)) {
    if (closingDist > 0.1) {
      return blockedPolygon('CUSTOM_POLYGON', [{
        code: 'POLYGON_CLOSURE_ERROR',
        severity: 'BLOCKED',
        message: `Polygon closure gap (${round4(closingDist)}mm) exceeds 0.1mm tolerance.`,
        anchor: { point: last, field: 'vertices' },
        suggestedFix: { action: 'close', field: 'vertices' },
      }]);
    }
    pts = rawPts.slice(0, -1);
  } else {
    pts = rawPts.slice();
  }

  if (pts.length < 3) {
    return blockedPolygon('CUSTOM_POLYGON', [{
      code: 'POLYGON_DEGENERATE',
      severity: 'BLOCKED',
      message: 'Polygon requires at least 3 distinct vertices.',
      anchor: { field: 'vertices' },
    }]);
  }

  for (let i = 0; i < pts.length; i++) {
    if (pointDist(pts[i]!, pts[(i + 1) % pts.length]!) <= 0.1) {
      return blockedPolygon('CUSTOM_POLYGON', [{
        code: 'POLYGON_DEGENERATE',
        severity: 'BLOCKED',
        message: `Polygon edge ${i} is degenerate (<= 0.1mm).`,
        anchor: { point: pts[i]!, field: 'vertices' },
      }]);
    }
  }

  if (hasSelfIntersection(pts)) {
    return blockedPolygon('CUSTOM_POLYGON', [{
      code: 'POLYGON_SELF_INTERSECTING',
      severity: 'BLOCKED',
      message: 'Polygon has self-intersecting or overlapping edges.',
      anchor: { field: 'vertices' },
    }]);
  }

  const area = signedArea(pts);
  if (Math.abs(area) <= 1e-3) {
    return blockedPolygon('CUSTOM_POLYGON', [{
      code: 'POLYGON_DEGENERATE',
      severity: 'BLOCKED',
      message: 'Polygon has near-zero area.',
      anchor: { field: 'vertices' },
    }]);
  }

  const ccwPts = area < 0 ? [...pts].reverse() : pts;

  const issues: DfmIssue[] = [];
  const angles = computeVertexAngles(ccwPts);
  for (let i = 0; i < angles.length; i++) {
    const { interiorAngleDeg } = angles[i]!;
    if (interiorAngleDeg < 15 || interiorAngleDeg > 345) {
      return blockedPolygon('CUSTOM_POLYGON', [{
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'BLOCKED',
        message: `Vertex ${i} interior angle (${round2(interiorAngleDeg)}°) exceeds physical miter bevel limits.`,
        anchor: { point: ccwPts[i]!, field: 'vertices' },
      }]);
    }
    if (interiorAngleDeg < 30 || interiorAngleDeg > 330) {
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'WARNING',
        message: `Vertex ${i} interior angle (${round2(interiorAngleDeg)}°) requires an extreme miter bevel.`,
        anchor: { point: ccwPts[i]!, field: 'vertices' },
      });
    }
  }

  const innerPts = offsetPolygonInward(ccwPts, valid.thicknessMm);
  if (!innerPts) {
    return blockedPolygon('CUSTOM_POLYGON', [{
      code: 'POLYGON_INWARD_OFFSET_COLLAPSED',
      severity: 'BLOCKED',
      message: 'Inward offset by board thickness collapsed, inverted, or self-intersected the inner polygon.',
      anchor: { field: 'thicknessMm' },
    }]);
  }

  const bulkheads: ColumnBulkheadSpec[] = [];
  if (shouldGenerateBulkheads) {
    const bhVertices = offsetPolygonInward(ccwPts, valid.thicknessMm + clearanceMm);
    if (!bhVertices) {
      return blockedPolygon('CUSTOM_POLYGON', [{
        code: 'INTERIOR_CLEAR_SPACE_TOO_SMALL',
        severity: 'BLOCKED',
        message: 'Interior bulkhead polygon collapsed after clearance deduction.',
        anchor: { field: 'bulkheadClearanceMm' },
      }]);
    }
    bulkheads.push(...buildPolygonBulkheads(valid.heightMm, spacingMm, clearanceMm, bhVertices));
  }

  return finalizePolygonResult(valid, ccwPts, innerPts, bulkheads, issues);
}

export function solveColumnSpec(
  spec: ColumnSpec | z.infer<typeof rectFilletedSpecSchema>,
  options: PolygonColumnSolveOptions & CompositeColumnSolveOptions & RectFilletedSolveOptions = {},
): PolygonColumnSolveResult | CompositeColumnSolveResult | RectFilletedSolveResult {
  if (spec.kind === 'COMPOSITE_STRIPS') {
    return solveCompositeColumn(spec, options);
  }
  if (spec.kind === 'RECT_FILLETED') {
    return solveRectFilleted(spec, options);
  }
  return solvePolygonColumn(spec, options);
}
