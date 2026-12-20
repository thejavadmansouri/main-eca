import { calculateCutDimensions } from '../../manufacturing/cut-dimensions.js';
import type { Dimensions, EdgeBands } from '../../validation/geometry-validation.js';

export const COORDINATE_SYSTEM_CONTRACT = {
  internalUnit: 'mm',
  precisionUnit: 'um',
  axisConvention: 'RIGHT_HANDED_Y_UP_MM' as const,
  rotationOrder: 'XYZ' as const,
  originConvention: 'PART_CENTER' as const,
  axes: {
    plusX: 'RIGHT_ALONG_LENGTH',
    plusY: 'UP_FROM_FLOOR',
    plusZ: 'FRONT_TOWARDS_VIEWER',
  },
  faceLocalDatum: 'FRONT_BOTTOM_LEFT' as const,
} as const;

export type PartFaceId = 'FRONT' | 'BACK' | 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM';

export interface ParametricVec3Mm {
  x: number;
  y: number;
  z: number;
}

export interface LocalTransformMm {
  xMm: number;
  yMm: number;
  zMm: number;
  rotXDeg?: number;
  rotYDeg?: number;
  rotZDeg?: number;
}

export interface PartDims3DMm {
  widthMm: number;
  heightMm: number;
  depthMm: number;
}

export function toUm(mm: number): number {
  if (!Number.isFinite(mm)) {
    throw new RangeError(`Expected finite millimeter value, received ${mm}`);
  }
  return Math.round(mm * 1000);
}

export function fromUm(um: number): number {
  if (!Number.isFinite(um)) {
    throw new RangeError(`Expected finite micrometer value, received ${um}`);
  }
  return um / 1000;
}

export function roundUmToCutPrecisionMm(um: number): number {
  if (!Number.isFinite(um)) {
    throw new RangeError(`Expected finite micrometer value, received ${um}`);
  }
  return Math.round(um / 100) / 10;
}

export interface DistributeEqualSpanInput {
  totalSpanMm: number;
  count: number;
  gapsMm: number | readonly number[];
  stepQuantumMm?: number;
}

export type DistributeEqualSpanResult =
  | {
      ok: true;
      totalSpanMm: number;
      totalGapsMm: number;
      usableSpanMm: number;
      partsMm: number[];
      remainderSteps: number;
      stepQuantumMm: number;
    }
  | {
      ok: false;
      code: 'NEGATIVE_OR_ZERO_DIMENSION';
      message: string;
    };

/**
 * Distributes `totalSpanMm - sum(gapsMm)` across `count` equal parts using deterministic
 * largest-remainder allocation in integer micrometers at `stepQuantumMm` (default 1 mm).
 * Guarantees `sum(partsMm) + totalGapsMm === totalSpanMm`.
 */
export function distributeEqualSpan(input: DistributeEqualSpanInput): DistributeEqualSpanResult {
  const { totalSpanMm, count, gapsMm } = input;
  const stepQuantumMm = input.stepQuantumMm ?? 1;

  if (!Number.isFinite(totalSpanMm) || totalSpanMm <= 0) {
    return {
      ok: false,
      code: 'NEGATIVE_OR_ZERO_DIMENSION',
      message: `Total span (${totalSpanMm}mm) must be positive.`,
    };
  }
  if (!Number.isInteger(count) || count <= 0) {
    return {
      ok: false,
      code: 'NEGATIVE_OR_ZERO_DIMENSION',
      message: `Part count (${count}) must be a positive integer.`,
    };
  }
  if (!Number.isFinite(stepQuantumMm) || stepQuantumMm <= 0) {
    return {
      ok: false,
      code: 'NEGATIVE_OR_ZERO_DIMENSION',
      message: `Step quantum (${stepQuantumMm}mm) must be positive.`,
    };
  }

  const gapList = typeof gapsMm === 'number' ? [gapsMm] : gapsMm;
  for (const g of gapList) {
    if (!Number.isFinite(g) || g < 0) {
      return {
        ok: false,
        code: 'NEGATIVE_OR_ZERO_DIMENSION',
        message: `Gap (${g}mm) must be a finite non-negative number.`,
      };
    }
  }

  const totalUm = toUm(totalSpanMm);
  const totalGapsUm = gapList.reduce((acc, g) => acc + toUm(g), 0);
  const usableUm = totalUm - totalGapsUm;

  if (usableUm <= 0) {
    return {
      ok: false,
      code: 'NEGATIVE_OR_ZERO_DIMENSION',
      message: `Usable span (${fromUm(usableUm)}mm) after gaps (${fromUm(totalGapsUm)}mm) from total (${totalSpanMm}mm) must be positive.`,
    };
  }

  const qUm = toUm(stepQuantumMm);
  const baseSteps = Math.floor(usableUm / (count * qUm));
  const baseUm = baseSteps * qUm;
  const remUm = usableUm - count * baseUm;
  const fullSteps = Math.min(count, Math.floor(remUm / qUm));
  const subQuantumUm = remUm - fullSteps * qUm;

  const partsUm: number[] = [];
  for (let i = 0; i < count; i++) {
    let val = baseUm + (i < fullSteps ? qUm : 0);
    if (subQuantumUm > 0 && i === 0) {
      val += subQuantumUm;
    }
    if (val <= 0) {
      return {
        ok: false,
        code: 'NEGATIVE_OR_ZERO_DIMENSION',
        message: `Split part ${i + 1} resolved to non-positive size (${fromUm(val)}mm).`,
      };
    }
    partsUm.push(val);
  }

  return {
    ok: true,
    totalSpanMm: fromUm(totalUm),
    totalGapsMm: fromUm(totalGapsUm),
    usableSpanMm: fromUm(usableUm),
    partsMm: partsUm.map(fromUm),
    remainderSteps: fullSteps,
    stepQuantumMm,
  };
}

/**
 * Converts a 2D face-local coordinate `(xMm, yMm)` (origin at bottom-left of that face)
 * into 3D `PART_CENTER` coordinates in `RIGHT_HANDED_Y_UP_MM`.
 * Viewing from `BACK` flips camera only; operations on `FRONT` keep their `FRONT` datum.
 */
export function localFacePointToPartCenter3D(
  xMm: number,
  yMm: number,
  face: PartFaceId,
  dimsMm: PartDims3DMm,
): ParametricVec3Mm {
  const halfW = dimsMm.widthMm / 2;
  const halfH = dimsMm.heightMm / 2;
  const halfD = dimsMm.depthMm / 2;

  switch (face) {
    case 'FRONT':
      return { x: xMm - halfW, y: yMm - halfH, z: halfD };
    case 'BACK':
      return { x: halfW - xMm, y: yMm - halfH, z: -halfD };
    case 'LEFT':
      return { x: -halfW, y: yMm - halfH, z: xMm - halfD };
    case 'RIGHT':
      return { x: halfW, y: yMm - halfH, z: halfD - xMm };
    case 'TOP':
      return { x: xMm - halfW, y: halfH, z: halfD - yMm };
    case 'BOTTOM':
      return { x: xMm - halfW, y: -halfH, z: yMm - halfD };
  }
}

/**
 * Applies `XYZ` intrinsic/extrinsic Euler rotations followed by translation
 * in `RIGHT_HANDED_Y_UP_MM` world space.
 */
export function localToWorldTransform(localPosMm: ParametricVec3Mm, transform: LocalTransformMm): ParametricVec3Mm {
  const rx = ((transform.rotXDeg ?? 0) * Math.PI) / 180;
  const ry = ((transform.rotYDeg ?? 0) * Math.PI) / 180;
  const rz = ((transform.rotZDeg ?? 0) * Math.PI) / 180;

  let { x, y, z } = localPosMm;

  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }

  return {
    x: fromUm(toUm(x + transform.xMm)),
    y: fromUm(toUm(y + transform.yMm)),
    z: fromUm(toUm(z + transform.zMm)),
  };
}

/**
 * Explicit floor-elevation-to-world-Y mapping so floor elevations never map blindly to `zMm`.
 */
export function elevationToWorldY(
  elevationFromFloorMm: number,
  partHeightMm: number,
  anchor: 'BOTTOM' | 'CENTER' | 'TOP' = 'BOTTOM',
): number {
  if (anchor === 'CENTER') return elevationFromFloorMm;
  if (anchor === 'TOP') return elevationFromFloorMm - partHeightMm / 2;
  return elevationFromFloorMm + partHeightMm / 2;
}

export interface PartAllowancesBreakdown {
  pressOversizePerSideMm: number;
  cncTrimOversizePerSideMm: number;
  edgeBandsMm: EdgeBands;
  ignoreUnderMm: number;
}

export interface PartDimensionBreakdown {
  finishedDims: Dimensions;
  rawCutDims: Dimensions;
  cutDims: Dimensions;
  allowances: PartAllowancesBreakdown;
}

export function computePartDimensionBreakdown(input: {
  finishedDims: Dimensions;
  edgeBandsMm?: EdgeBands;
  ignoreUnderMm?: number;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
}): { ok: true; value: PartDimensionBreakdown } | { ok: false; message: string } {
  const ignoreUnderMm = input.ignoreUnderMm ?? 0.5;
  const press = input.pressOversizePerSideMm ?? 0;
  const cnc = input.cncTrimOversizePerSideMm ?? 0;

  const rawRes = calculateCutDimensions({
    finishedDims: input.finishedDims,
    edgeBandsMm: input.edgeBandsMm,
    ignoreUnderMm,
    pressOversizePerSideMm: 0,
    cncTrimOversizePerSideMm: 0,
  });
  if (rawRes.status === 'BLOCKED') {
    return { ok: false, message: rawRes.issues.map(i => i.message).join('; ') };
  }

  const cutRes = calculateCutDimensions({
    finishedDims: input.finishedDims,
    edgeBandsMm: input.edgeBandsMm,
    ignoreUnderMm,
    pressOversizePerSideMm: press,
    cncTrimOversizePerSideMm: cnc,
  });
  if (cutRes.status === 'BLOCKED') {
    return { ok: false, message: cutRes.issues.map(i => i.message).join('; ') };
  }

  return {
    ok: true,
    value: {
      finishedDims: { ...cutRes.finishedDims },
      rawCutDims: { ...rawRes.cutDims },
      cutDims: { ...cutRes.cutDims },
      allowances: {
        pressOversizePerSideMm: press,
        cncTrimOversizePerSideMm: cnc,
        edgeBandsMm: { ...cutRes.edgeBandsMm },
        ignoreUnderMm,
      },
    },
  };
}
