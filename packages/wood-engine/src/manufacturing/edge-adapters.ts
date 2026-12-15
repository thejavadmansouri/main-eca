import type { EdgeBands } from '../validation/geometry-validation.js';
import {
  calculateCutDimensions, validDimensions, type Allowances, type DimensionResult,
} from './cut-dimensions.js';

export interface SideThicknesses {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

/**
 * Web (`apps/web`) edge-band adapter.
 *
 * Intentional historical mapping difference vs. `blumEdgeBands`:
 * - Web maps `{ L1: top, L2: bottom, W1: left, W2: right }`, matching
 *   `apps/web/src/components/wood/test-blum/edge-deduction.ts`.
 * - Because `calculateCutDimensions` deducts `L1 + L2` from `widthMm` and
 *   `W1 + W2` from `heightMm`, Web deducts `top + bottom` from `widthMm` and
 *   `left + right` from `heightMm`.
 * Do NOT alter this mapping without migrating historical Web inputs.
 */
export function webEdgeBands({ top, bottom, left, right }: SideThicknesses): EdgeBands {
  return { L1: top, L2: bottom, W1: left, W2: right };
}

/**
 * Standalone designer (`test blum`) edge-band adapter.
 *
 * Intentional historical mapping difference vs. `webEdgeBands`:
 * - `test blum` maps `{ L1: left, L2: right, W1: top, W2: bottom }`, matching
 *   `test blum/src/utils/applyEdgeDeduction.js`.
 * - Because `calculateCutDimensions` deducts `L1 + L2` from `widthMm` and
 *   `W1 + W2` from `heightMm`, `test blum` deducts `left + right` from `widthMm`
 *   and `top + bottom` from `heightMm`.
 * Do NOT alter this mapping; both conventions are intentionally preserved.
 */
export function blumEdgeBands({ top, bottom, left, right }: SideThicknesses): EdgeBands {
  return { L1: left, L2: right, W1: top, W2: bottom };
}

export interface LegacyDimensions extends Allowances {
  width: number;
  height?: number;
  length?: number;
  finishedWidth?: number;
  finishedHeight?: number;
  edgeDeducted?: boolean;
}

/** Preserve a stored cut verbatim, including older precision and unknown allowances. */
export function resolvePartDimensions(
  part: LegacyDimensions, edgeBandsMm: EdgeBands, ignoreUnderMm = 0.5,
): DimensionResult {
  const raw = { widthMm: Number(part.width), heightMm: Number(part.height ?? part.length) };
  if (part.edgeDeducted === true) {
    const finishedDims = {
      widthMm: Number(part.finishedWidth ?? raw.widthMm),
      heightMm: Number(part.finishedHeight ?? raw.heightMm),
    };
    if (!validDimensions(raw) || !validDimensions(finishedDims)) {
      return {
        status: 'BLOCKED', cutDims: null, issues: [{
          severity: 'BLOCKED', code: 'INVALID_STORED_DIMENSIONS',
          message: 'ابعاد ذخیره‌شده نامعتبر است.', anchor: { field: 'cutDims' },
        }],
      };
    }
    return {
      status: 'OK', issues: [], cutDims: raw, finishedDims,
      edgeBandsMm: {}, pressOversizePerSideMm: 0, cncTrimOversizePerSideMm: 0,
    };
  }
  return calculateCutDimensions({
    finishedDims: raw, edgeBandsMm, ignoreUnderMm,
    pressOversizePerSideMm: part.pressOversizePerSideMm,
    cncTrimOversizePerSideMm: part.cncTrimOversizePerSideMm,
    cncOversizeMm: part.cncOversizeMm,
  });
}
