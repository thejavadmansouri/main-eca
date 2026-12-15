import type { DfmIssue } from '../validation/dfm.js';
import type { Dimensions, EdgeBands, EdgeCode } from '../validation/geometry-validation.js';

export interface Allowances {
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
  /** Historical CNC allowance, per side. Ignored if either new field is present. */
  cncOversizeMm?: number;
}

export interface DimensionInput extends Allowances {
  finishedDims: Dimensions;
  edgeBandsMm?: EdgeBands;
  ignoreUnderMm?: number;
}

export interface CutDimensions extends DimensionInput {
  status: 'OK';
  issues: [];
  cutDims: Dimensions;
  edgeBandsMm: EdgeBands;
  pressOversizePerSideMm: number;
  cncTrimOversizePerSideMm: number;
}

export interface BlockedDimensions {
  status: 'BLOCKED';
  issues: DfmIssue[];
  cutDims: null;
}
export type DimensionResult = CutDimensions | BlockedDimensions;

export class DimensionError extends RangeError {
  readonly status = 'BLOCKED';
  constructor(readonly issues: DfmIssue[]) {
    super(issues.map(issue => issue.message).join(', '));
    this.name = 'DimensionError';
  }
}

function blocked(field: string, code: string, message: string): BlockedDimensions {
  return {
    status: 'BLOCKED', cutDims: null,
    issues: [{ code, severity: 'BLOCKED', message, anchor: { field } }],
  };
}

export function validDimensions(dims: Dimensions): boolean {
  return [dims?.widthMm, dims?.heightMm].every(value =>
    Number.isFinite(value) && value > 0 && Number.isSafeInteger(Math.round(value * 1000)));
}

// Integer micrometres during arithmetic, one final round-half-up to 0.1 mm.
const microns = (mm: number) => Math.round(mm * 1000);
const toCutMm = (um: number) => Math.round(um / 100) / 10;
const edges: EdgeCode[] = ['L1', 'L2', 'W1', 'W2'];

export function validatePositiveCutDimensionMm(
  valueMm: number,
  field = 'cutDims',
  partId?: string,
): { ok: true; valueMm: number } | { ok: false; issue: DfmIssue } {
  const anchor = { ...(partId ? { partId } : {}), field };
  if (typeof valueMm !== 'number' || !Number.isFinite(valueMm)) {
    return {
      ok: false,
      issue: {
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Cut dimension (${field}) must be a finite number.`,
        anchor,
      },
    };
  }
  const um = microns(valueMm);
  if (valueMm <= 0 || !Number.isSafeInteger(um)) {
    return {
      ok: false,
      issue: {
        code: valueMm <= 0 ? 'NON_POSITIVE_CUT_DIMENSION' : 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Cut dimension (${field}=${valueMm}) must be positive and within micrometer precision.`,
        anchor,
      },
    };
  }
  const rounded = toCutMm(um);
  if (!Number.isFinite(rounded) || rounded <= 0) {
    return {
      ok: false,
      issue: {
        code: 'NON_POSITIVE_CUT_DIMENSION',
        severity: 'BLOCKED',
        message: `Cut dimension (${field}=${valueMm}) rounds to non-positive (${rounded}mm).`,
        anchor,
      },
    };
  }
  return { ok: true, valueMm: rounded };
}

/**
 * Rounds a positive finite dimension to 0.1 mm cut-list precision using integer
 * micrometers (round-half-up). Internal geometry, vertex coordinates, neutral-axis
 * radii, and bevel angles MUST NOT be passed through this helper.
 */
export function roundToCutPrecisionMm(valueMm: number): number {
  const checked = validatePositiveCutDimensionMm(valueMm, 'cutDims');
  if (!checked.ok) {
    throw new DimensionError([checked.issue]);
  }
  return checked.valueMm;
}

export function assertPositiveCutDimensionMm(
  valueMm: number,
  field = 'cutDims',
  partId?: string,
): number {
  const checked = validatePositiveCutDimensionMm(valueMm, field, partId);
  if (!checked.ok) {
    throw new DimensionError([checked.issue]);
  }
  return checked.valueMm;
}

export function calculateCutDimensions(input: DimensionInput): DimensionResult {
  const { finishedDims, ignoreUnderMm = 0.5, edgeBandsMm = {} } = input;
  if (!validDimensions(finishedDims)) {
    return blocked('finishedDims', 'INVALID_DIMENSIONS', 'ابعاد نهایی باید محدود و مثبت باشند.');
  }
  const canonical = input.pressOversizePerSideMm !== undefined ||
    input.cncTrimOversizePerSideMm !== undefined;
  const press = input.pressOversizePerSideMm === undefined ? 0 : input.pressOversizePerSideMm;
  const trim = canonical ? input.cncTrimOversizePerSideMm : input.cncOversizeMm;
  const cnc = trim === undefined ? 0 : trim;
  const values = { pressOversizePerSideMm: press, cncTrimOversizePerSideMm: cnc, ignoreUnderMm };
  for (const [field, value] of Object.entries(values)) {
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(microns(value))) {
      return blocked(field, 'INVALID_ALLOWANCE', 'اضافه برش و حد کسر نوار باید نامنفی باشند.');
    }
  }

  const bands: EdgeBands = {};
  if (!edgeBandsMm || typeof edgeBandsMm !== 'object' ||
      Array.isArray(edgeBandsMm) || Object.keys(edgeBandsMm).some(k => !edges.includes(k as EdgeCode))) {
    return blocked('edgeBandsMm', 'INVALID_EDGE', 'شناسه لبه نامعتبر است.');
  }
  for (const edge of edges) {
    const mm = edgeBandsMm[edge];
    if (mm === undefined) continue;
    if (!Number.isFinite(mm) || mm < 0 || !Number.isSafeInteger(microns(mm))) {
      return blocked(edge, 'INVALID_EDGE_THICKNESS', 'ضخامت نوار نامعتبر است.');
    }
    if (mm >= ignoreUnderMm && mm > 0) bands[edge] = mm;
  }
  const width = microns(finishedDims.widthMm) - microns(bands.L1 ?? 0) - microns(bands.L2 ?? 0);
  const height = microns(finishedDims.heightMm) - microns(bands.W1 ?? 0) - microns(bands.W2 ?? 0);
  // A larger blank cannot repair an impossible finished core.
  if (width <= 0 || height <= 0) {
    return blocked('edgeBandsMm', 'NON_POSITIVE_CORE', 'ابعاد پس از کسر نوار باید مثبت باشند.');
  }
  const extra = 2 * (microns(press) + microns(cnc));
  const cutDims = { widthMm: toCutMm(width + extra), heightMm: toCutMm(height + extra) };
  if (!Number.isSafeInteger(width + extra) || !Number.isSafeInteger(height + extra) ||
      !validDimensions(cutDims)) {
    return blocked('cutDims', 'INVALID_CUT', 'ابعاد برش خارج از دقت مجاز است.');
  }
  return {
    status: 'OK', issues: [], finishedDims: { ...finishedDims }, cutDims,
    edgeBandsMm: bands, ...values,
  };
}
