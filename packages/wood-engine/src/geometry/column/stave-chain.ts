import { z } from 'zod';
import { pointSchema } from '../../validation/geometry-validation.js';
type Point = z.infer<typeof pointSchema>;
import type { DfmIssue } from '../../validation/dfm.js';
import type { ColumnBulkheadSpec } from '../composite-column.js';
import type { ColumnChainSpec } from './column-schema.js';
import type { SolvedStaveDimension } from './dimension-solver.js';
import type { SolvedStaveJoint } from './joint-solver.js';

export interface StaveChainSegmentKinematics {
  staveId: string;
  index: number;
  headingDeg: number;
  headingRad: number;
  startPoint2D: Point;
  endPoint2D: Point;
  outerMidpoint2D: Point;
  boardCenter2D: Point;
  tangent2D: { x: number; y: number };
  normal2D: { x: number; y: number };
  finishedWidthMm: number;
  rawCutWidthMm: number;
  cutWidthWithOversizeMm: number;
  boardWidth3DMm: number;
  heightMm: number;
  thicknessMm: number;
  position3D: { x: number; y: number; z: number };
  normal3D: { x: number; y: number; z: number };
  rotYRad: number;
}

export interface StaveChainSolveOptions {
  bulkheadSpacingMm?: number;
  bulkheadClearanceMm?: number;
  bulkheadThicknessMm?: number;
  closureGapThresholdMm?: number;
}

export interface StaveChainSolveSuccess {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  isClosedLoop: boolean;
  heightMm: number;
  outerVertices: Point[];
  innerVertices: Point[];
  segments: StaveChainSegmentKinematics[];
  boundingDims: { widthMm: number; depthMm: number; heightMm: number };
  fullBoundingDims: { widthMm: number; depthMm: number; heightMm: number };
  center2D: Point;
  unrolledSpanMm: number;
  closureGapMm: number;
  bulkheads: ColumnBulkheadSpec[];
}

export interface StaveChainSolveBlocked {
  status: 'BLOCKED';
  issues: DfmIssue[];
  isClosedLoop: boolean;
  outerVertices: [];
  innerVertices: [];
  segments: [];
  boundingDims: null;
  fullBoundingDims: null;
  bulkheads: [];
}

export type StaveChainSolveResult = StaveChainSolveSuccess | StaveChainSolveBlocked;

const EPS = 1e-6;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;
const round6 = (v: number): number => Math.round((v + Number.EPSILON) * 1_000_000) / 1_000_000;

function blockedChain(isClosedLoop: boolean, issues: DfmIssue[]): StaveChainSolveBlocked {
  return {
    status: 'BLOCKED',
    issues,
    isClosedLoop,
    outerVertices: [],
    innerVertices: [],
    segments: [],
    boundingDims: null,
    fullBoundingDims: null,
    bulkheads: [],
  };
}

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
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

  if (
    ((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
    ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))
  ) {
    return true;
  }
  if (Math.abs(o1) <= EPS && onSegment(a1, b1, a2)) return true;
  if (Math.abs(o2) <= EPS && onSegment(a1, b2, a2)) return true;
  if (Math.abs(o3) <= EPS && onSegment(b1, a1, b2)) return true;
  if (Math.abs(o4) <= EPS && onSegment(b1, a2, b2)) return true;
  return false;
}

function polygonHasSelfIntersection(pts: readonly Point[]): boolean {
  const n = pts.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i]!;
    const a2 = pts[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j]!;
      const b2 = pts[(j + 1) % n]!;
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function offsetPolygonInward(ccwPts: readonly Point[], offsetMm: number): Point[] | null {
  if (ccwPts.length < 3) return null;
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
  if (polygonHasSelfIntersection(inner)) return null;

  return inner.map(p => ({ xMm: round4(p.xMm), yMm: round4(p.yMm) }));
}

function intersectInnerLines(
  p1: Point,
  u1: { x: number; y: number },
  p2: Point,
  u2: { x: number; y: number },
): Point | null {
  const denom = cross2(u1.x, u1.y, u2.x, u2.y);
  if (Math.abs(denom) <= 1e-6) {
    return null;
  }
  const s = cross2(p2.xMm - p1.xMm, p2.yMm - p1.yMm, u2.x, u2.y) / denom;
  return {
    xMm: p1.xMm + s * u1.x,
    yMm: p1.yMm + s * u1.y,
  };
}

function dedupeSequentialPoints(pts: readonly Point[], tol = 1e-4): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || pointDist(prev, p) > tol) {
      out.push({ xMm: round4(p.xMm), yMm: round4(p.yMm) });
    }
  }
  if (out.length > 2 && pointDist(out[0]!, out[out.length - 1]!) <= tol) {
    out.pop();
  }
  return out;
}

export function solveStaveChain(
  spec: ColumnChainSpec,
  solvedDimensions: readonly SolvedStaveDimension[],
  _solvedJoints?: readonly SolvedStaveJoint[],
  options: StaveChainSolveOptions = {},
): StaveChainSolveResult {
  const staves = spec.staves;
  const k = staves.length;
  const isClosedLoop = spec.closedLoop ?? spec.form === 'BOX_4';

  if (k === 0 || solvedDimensions.length !== k) {
    return blockedChain(isClosedLoop, [{
      code: 'COLUMN_INVALID_SPEC',
      severity: 'BLOCKED',
      message: 'Stave chain requires matching stave specs and solved dimensions.',
      anchor: { field: 'staves' },
    }]);
  }

  const heightMm = round2(spec.heightMm ?? Math.max(...solvedDimensions.map(d => d.heightMm)));
  const issues: DfmIssue[] = [];

  interface RawSegmentWalk {
    staveId: string;
    index: number;
    headingDeg: number;
    headingRad: number;
    startOuter: Point;
    endOuter: Point;
    tangent: { x: number; y: number };
    normal: { x: number; y: number };
    startInnerRaw: Point;
    endInnerRaw: Point;
    offsetZFromPrev: number;
    dim: SolvedStaveDimension;
  }

  const walked: RawSegmentWalk[] = [];
  let cursor: Point = { xMm: 0, yMm: 0 };
  let headingDeg = 0;

  for (let i = 0; i < k; i++) {
    const stave = staves[i]!;
    const dim = solvedDimensions[i]!;
    let offsetZFromPrev = 0;

    if (i > 0) {
      const joint = stave.jointToPrev;
      const prev = walked[i - 1]!;
      offsetZFromPrev = joint?.offsetZMm ?? 0;
      if (Math.abs(offsetZFromPrev) > EPS) {
        cursor = {
          xMm: cursor.xMm + prev.normal.x * offsetZFromPrev,
          yMm: cursor.yMm + prev.normal.y * offsetZFromPrev,
        };
      }
      headingDeg += joint?.angleDeg ?? 0;
    }

    const headingRad = (headingDeg * Math.PI) / 180;
    const tangent = { x: Math.cos(headingRad), y: Math.sin(headingRad) };
    // Locked CCW convention: n_i = (sin theta_i, -cos theta_i)
    const normal = { x: Math.sin(headingRad), y: -Math.cos(headingRad) };

    const startOuter: Point = { xMm: cursor.xMm, yMm: cursor.yMm };
    const endOuter: Point = {
      xMm: startOuter.xMm + dim.finishedWidthMm * tangent.x,
      yMm: startOuter.yMm + dim.finishedWidthMm * tangent.y,
    };

    const startInnerRaw: Point = {
      xMm: startOuter.xMm - dim.thicknessMm * normal.x,
      yMm: startOuter.yMm - dim.thicknessMm * normal.y,
    };
    const endInnerRaw: Point = {
      xMm: endOuter.xMm - dim.thicknessMm * normal.x,
      yMm: endOuter.yMm - dim.thicknessMm * normal.y,
    };

    walked.push({
      staveId: stave.id,
      index: i,
      headingDeg,
      headingRad,
      startOuter,
      endOuter,
      tangent,
      normal,
      startInnerRaw,
      endInnerRaw,
      offsetZFromPrev,
      dim,
    });

    cursor = endOuter;
  }

  // 1. Closure check for closed loops
  const closureGapMm = round4(pointDist(walked[0]!.startOuter, walked[k - 1]!.endOuter));
  const closureThreshold =
    options.closureGapThresholdMm ?? spec.closureGapThresholdMm ?? 0.5;
  if (isClosedLoop) {
    if (k < 3) {
      return blockedChain(true, [{
        code: 'POLYGON_CLOSURE_ERROR',
        severity: 'BLOCKED',
        message: 'Closed-loop stave chain requires at least 3 staves.',
        anchor: { field: 'staves' },
      }]);
    }
    if (closureGapMm > closureThreshold) {
      return blockedChain(true, [{
        code: 'POLYGON_CLOSURE_ERROR',
        severity: 'BLOCKED',
        message: `Closed-loop stave chain gap (${closureGapMm}mm) exceeds ${closureThreshold}mm tolerance.`,
        anchor: { point: walked[k - 1]!.endOuter, field: 'staves' },
        suggestedFix: { action: 'adjust_widths_or_angles', field: 'staves' },
      }]);
    }
  }

  // 2. Self-intersection & 180-deg fold-back check across stave segments
  for (let i = 0; i < k; i++) {
    const segA = walked[i]!;
    if (i > 0 && Math.abs(segA.offsetZFromPrev) <= EPS) {
      const prev = walked[i - 1]!;
      const dot = prev.tangent.x * segA.tangent.x + prev.tangent.y * segA.tangent.y;
      const cr = cross2(prev.tangent.x, prev.tangent.y, segA.tangent.x, segA.tangent.y);
      if (dot < -1 + 1e-5 && Math.abs(cr) <= 1e-5) {
        return blockedChain(isClosedLoop, [{
          code: 'POLYGON_SELF_INTERSECTING',
          severity: 'BLOCKED',
          message: `Stave "${segA.staveId}" folds 180° back onto previous stave.`,
          anchor: { partId: segA.staveId, field: 'jointToPrev' },
        }]);
      }
    }

    for (let j = i + 2; j < k; j++) {
      if (isClosedLoop && i === 0 && j === k - 1) continue;
      const segB = walked[j]!;
      if (segmentsIntersect(segA.startOuter, segA.endOuter, segB.startOuter, segB.endOuter)) {
        return blockedChain(isClosedLoop, [{
          code: 'POLYGON_SELF_INTERSECTING',
          severity: 'BLOCKED',
          message: `Stave "${segA.staveId}" intersects non-adjacent stave "${segB.staveId}" in 2D plan.`,
          anchor: { partId: segB.staveId, field: 'staves' },
        }]);
      }
    }
  }

  // 3. Build outerVertices & innerVertices
  const rawOuterVertices: Point[] = [];
  for (let i = 0; i < k; i++) {
    const seg = walked[i]!;
    if (i === 0 || Math.abs(seg.offsetZFromPrev) > EPS) {
      rawOuterVertices.push(seg.startOuter);
    }
    rawOuterVertices.push(seg.endOuter);
  }
  if (isClosedLoop && rawOuterVertices.length > 1) {
    rawOuterVertices.pop();
  }
  const outerVertices = dedupeSequentialPoints(rawOuterVertices);

  const rawInnerVertices: Point[] = [];
  if (isClosedLoop) {
    for (let i = 0; i < k; i++) {
      const prev = walked[(i - 1 + k) % k]!;
      const curr = walked[i]!;
      if (Math.abs(curr.offsetZFromPrev) > EPS) {
        rawInnerVertices.push(prev.endInnerRaw, curr.startInnerRaw);
      } else {
        const hit = intersectInnerLines(
          prev.endInnerRaw,
          prev.tangent,
          curr.startInnerRaw,
          curr.tangent,
        );
        if (hit) {
          rawInnerVertices.push(hit);
        } else {
          rawInnerVertices.push(prev.endInnerRaw);
          if (pointDist(prev.endInnerRaw, curr.startInnerRaw) > 1e-4) {
            rawInnerVertices.push(curr.startInnerRaw);
          }
        }
      }
    }
  } else {
    rawInnerVertices.push(walked[0]!.startInnerRaw);
    for (let i = 1; i < k; i++) {
      const prev = walked[i - 1]!;
      const curr = walked[i]!;
      if (Math.abs(curr.offsetZFromPrev) > EPS) {
        rawInnerVertices.push(prev.endInnerRaw, curr.startInnerRaw);
      } else {
        const hit = intersectInnerLines(
          prev.endInnerRaw,
          prev.tangent,
          curr.startInnerRaw,
          curr.tangent,
        );
        if (hit) {
          rawInnerVertices.push(hit);
        } else {
          rawInnerVertices.push(prev.endInnerRaw);
          if (pointDist(prev.endInnerRaw, curr.startInnerRaw) > 1e-4) {
            rawInnerVertices.push(curr.startInnerRaw);
          }
        }
      }
    }
    rawInnerVertices.push(walked[k - 1]!.endInnerRaw);
  }
  const innerVertices = dedupeSequentialPoints(rawInnerVertices);

  // 4. Bounding dimensions & center
  const outerXs = outerVertices.map(v => v.xMm);
  const outerYs = outerVertices.map(v => v.yMm);
  const minOuterX = Math.min(...outerXs);
  const maxOuterX = Math.max(...outerXs);
  const minOuterY = Math.min(...outerYs);
  const maxOuterY = Math.max(...outerYs);
  const centerX = (minOuterX + maxOuterX) / 2;
  const centerY = (minOuterY + maxOuterY) / 2;

  const allPts = [...outerVertices, ...innerVertices];
  const allXs = allPts.map(v => v.xMm);
  const allYs = allPts.map(v => v.yMm);
  const minAllX = Math.min(...allXs);
  const maxAllX = Math.max(...allXs);
  const minAllY = Math.min(...allYs);
  const maxAllY = Math.max(...allYs);

  const boundingDims = {
    widthMm: round2(maxOuterX - minOuterX),
    depthMm: round2(maxOuterY - minOuterY),
    heightMm,
  };
  const fullBoundingDims = {
    widthMm: round2(maxAllX - minAllX),
    depthMm: round2(maxAllY - minAllY),
    heightMm,
  };

  // 5. Per-stave 2D & 3D kinematics matching assembly-placement-3d (X = x - cx, Z = -(y - cy))
  const segments: StaveChainSegmentKinematics[] = walked.map(seg => {
    const outerMidX = (seg.startOuter.xMm + seg.endOuter.xMm) / 2;
    const outerMidY = (seg.startOuter.yMm + seg.endOuter.yMm) / 2;

    const extShift = (seg.dim.rightExtensionMm - seg.dim.leftExtensionMm) / 2;
    const boardCenter2D: Point = {
      xMm: round4(outerMidX + extShift * seg.tangent.x - (seg.dim.thicknessMm / 2) * seg.normal.x),
      yMm: round4(outerMidY + extShift * seg.tangent.y - (seg.dim.thicknessMm / 2) * seg.normal.y),
    };

    const boardWidth3DMm = round2(
      Math.max(
        0.1,
        seg.dim.finishedWidthMm + seg.dim.leftExtensionMm + seg.dim.rightExtensionMm,
      ),
    );

    const nx3 = seg.normal.x;
    const nz3 = -seg.normal.y;
    const rotYRad = round6(Math.atan2(nx3, nz3));

    return {
      staveId: seg.staveId,
      index: seg.index,
      headingDeg: round4(seg.headingDeg),
      headingRad: round6(seg.headingRad),
      startPoint2D: { xMm: round4(seg.startOuter.xMm), yMm: round4(seg.startOuter.yMm) },
      endPoint2D: { xMm: round4(seg.endOuter.xMm), yMm: round4(seg.endOuter.yMm) },
      outerMidpoint2D: { xMm: round4(outerMidX), yMm: round4(outerMidY) },
      boardCenter2D,
      tangent2D: { x: round6(seg.tangent.x), y: round6(seg.tangent.y) },
      normal2D: { x: round6(seg.normal.x), y: round6(seg.normal.y) },
      finishedWidthMm: round2(seg.dim.finishedWidthMm),
      rawCutWidthMm: round2(seg.dim.rawCutWidthMm),
      cutWidthWithOversizeMm: round2(seg.dim.cutWidthWithOversizeMm),
      boardWidth3DMm,
      heightMm: seg.dim.heightMm,
      thicknessMm: seg.dim.thicknessMm,
      position3D: {
        x: round2(boardCenter2D.xMm - centerX),
        y: round2(seg.dim.heightMm / 2),
        z: round2(-(boardCenter2D.yMm - centerY)),
      },
      normal3D: {
        x: round4(nx3),
        y: 0,
        z: round4(nz3),
      },
      rotYRad,
    };
  });

  // 6. Bulkheads
  const shouldGenerateBulkheads = spec.generateBulkheads ?? isClosedLoop;
  const bulkheads: ColumnBulkheadSpec[] = [];
  if (shouldGenerateBulkheads) {
    const spacingMm = options.bulkheadSpacingMm ?? spec.bulkheadSpacingMm ?? 500;
    const clearanceMm = options.bulkheadClearanceMm ?? spec.bulkheadClearanceMm ?? 0.5;

    if (innerVertices.length < 3) {
      return blockedChain(isClosedLoop, [{
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: 'Interior cavity requires at least 3 vertices to generate bulkheads.',
        anchor: { field: 'bulkheadClearanceMm' },
      }]);
    }

    const innerArea = signedArea(innerVertices);
    if (Math.abs(innerArea) <= 1e-3 || polygonHasSelfIntersection(innerVertices)) {
      return blockedChain(isClosedLoop, [{
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: 'Interior cavity collapsed or self-intersected before bulkhead inset.',
        anchor: { field: 'thicknessMm' },
      }]);
    }

    const ccwInner = innerArea < 0 ? [...innerVertices].reverse() : innerVertices;
    const bhVertices = offsetPolygonInward(ccwInner, clearanceMm);
    if (!bhVertices) {
      return blockedChain(isClosedLoop, [{
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: 'Interior bulkhead contour collapsed after clearance inset.',
        anchor: { field: 'bulkheadClearanceMm' },
      }]);
    }

    const bhXs = bhVertices.map(v => v.xMm);
    const bhYs = bhVertices.map(v => v.yMm);
    const bhWidthMm = round2(Math.max(...bhXs) - Math.min(...bhXs));
    const bhDepthMm = round2(Math.max(...bhYs) - Math.min(...bhYs));
    if (bhWidthMm <= 0 || bhDepthMm <= 0) {
      return blockedChain(isClosedLoop, [{
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: 'Bulkhead span is non-positive after clearance deduction.',
        anchor: { field: 'bulkheadClearanceMm' },
      }]);
    }

    const intervals = Math.max(1, Math.ceil(heightMm / spacingMm));
    const minZ = options.bulkheadThicknessMm && options.bulkheadThicknessMm > 0
      ? options.bulkheadThicknessMm / 2
      : 0;
    const maxZ = options.bulkheadThicknessMm && options.bulkheadThicknessMm > 0
      ? Math.max(minZ, heightMm - options.bulkheadThicknessMm / 2)
      : heightMm;
    for (let m = 0; m <= intervals; m++) {
      const rawZ = (m / intervals) * heightMm;
      bulkheads.push({
        bulkheadId: `bulkhead-${m}`,
        zMm: round2(Math.min(maxZ, Math.max(minZ, rawZ))),
        role: 'HIDDEN_SUBSTRUCTURE',
        sheetNestable: true,
        materialCostExempt: false,
        vertices: bhVertices,
        widthMm: bhWidthMm,
        depthMm: bhDepthMm,
        ...(options.bulkheadThicknessMm ? { thicknessMm: options.bulkheadThicknessMm } : {}),
        clearanceMm,
        edgeBands: {},
        finish: 'RAW',
      });
    }
  }

  const unrolledSpanMm = round2(segments.reduce((acc, s) => acc + s.finishedWidthMm, 0));

  return {
    status: issues.some(i => i.severity === 'WARNING') ? 'WARNING' : 'OK',
    issues,
    isClosedLoop,
    heightMm,
    outerVertices,
    innerVertices,
    segments,
    boundingDims,
    fullBoundingDims,
    center2D: { xMm: round4(centerX), yMm: round4(centerY) },
    unrolledSpanMm,
    closureGapMm,
    bulkheads,
  };
}
