import type { DfmIssue } from '../../validation/dfm.js';
import type { ColumnChainSpec, StaveJointToPrev, StaveSpec } from './column-schema.js';

export interface DimensionSolveOptions {
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
}

export interface SolvedStaveDimension {
  staveId: string;
  index: number;
  finishedWidthMm: number;
  rawCutWidthMm: number;
  cutWidthWithOversizeMm: number;
  heightMm: number;
  thicknessMm: number;
  leftMiterCutExtraMm: number;
  rightMiterCutExtraMm: number;
  leftButtDeductMm: number;
  rightButtDeductMm: number;
  leftExtensionMm: number;
  rightExtensionMm: number;
  pressOversizePerSideMm: number;
  cncTrimOversizePerSideMm: number;
}

export interface DimensionSolveSuccess {
  status: 'OK';
  issues: DfmIssue[];
  staves: SolvedStaveDimension[];
}

export interface DimensionSolveBlocked {
  status: 'BLOCKED';
  issues: DfmIssue[];
  staves: [];
}

export type DimensionSolveResult = DimensionSolveSuccess | DimensionSolveBlocked;

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function blockedDimensions(issue: DfmIssue): DimensionSolveBlocked {
  return {
    status: 'BLOCKED',
    issues: [issue],
    staves: [],
  };
}

function computeReEntrantExtensionMm(
  selfThicknessMm: number,
  otherThicknessMm: number,
  angleDeg: number,
): number {
  if (angleDeg >= -1e-6) return 0;
  const absDeg = Math.abs(angleDeg);
  if (absDeg < 1e-6 || absDeg >= 179.9) return 0;
  const rad = (absDeg * Math.PI) / 180;
  const sinA = Math.sin(rad);
  if (sinA <= 1e-6) return 0;
  // Exact inner-line intersection extension along tangent; equals t * tan(|alpha|/2) when t_self === t_other
  const ext = (otherThicknessMm - selfThicknessMm * Math.cos(rad)) / sinA;
  return ext > 0 ? ext : 0;
}

function resolveAdjacentJoints(
  staves: readonly StaveSpec[],
  closedLoop: boolean,
): Array<{ leftJoint?: StaveJointToPrev; rightJoint?: StaveJointToPrev; prevIdx: number | null; nextIdx: number | null }> {
  const n = staves.length;
  return staves.map((stave, i) => {
    const hasPrev = i > 0 || (closedLoop && n >= 3);
    const prevIdx = hasPrev ? (i - 1 + n) % n : null;
    const leftJoint = hasPrev ? stave.jointToPrev : undefined;

    const hasNext = i < n - 1 || (closedLoop && n >= 3);
    const nextIdx = hasNext ? (i + 1) % n : null;
    const nextJoint = nextIdx !== null ? staves[nextIdx]!.jointToPrev : undefined;

    return { leftJoint, rightJoint: nextJoint, prevIdx, nextIdx };
  });
}

function distributeEqualSplit(
  staves: readonly StaveSpec[],
  targetTotalMm: number,
): { ok: true; widths: number[] } | { ok: false; issue: DfmIssue } {
  let lockedSum = 0;
  const unlockedIndices: number[] = [];

  for (let i = 0; i < staves.length; i++) {
    const s = staves[i]!;
    if (s.lockedWidth) {
      lockedSum += s.widthMm;
    } else {
      unlockedIndices.push(i);
    }
  }

  if (unlockedIndices.length === 0) {
    if (Math.abs(targetTotalMm - lockedSum) > 0.01) {
      return {
        ok: false,
        issue: {
          code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
          severity: 'BLOCKED',
          message: `All staves are locked (sum=${round2(lockedSum)}mm) and cannot satisfy target span (${round2(targetTotalMm)}mm).`,
          anchor: { field: 'widthDistribution' },
        },
      };
    }
    return { ok: true, widths: staves.map(s => s.widthMm) };
  }

  const remaining = targetTotalMm - lockedSum;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return {
      ok: false,
      issue: {
        code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
        severity: 'BLOCKED',
        message: `Locked stave widths (${round2(lockedSum)}mm) exhaust target span (${round2(targetTotalMm)}mm).`,
        anchor: { field: 'lockedWidth' },
      },
    };
  }

  const perUnlocked = remaining / unlockedIndices.length;
  if (perUnlocked <= 0) {
    return {
      ok: false,
      issue: {
        code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
        severity: 'BLOCKED',
        message: 'Computed equal split stave width is non-positive.',
        anchor: { field: 'widthMm' },
      },
    };
  }

  return {
    ok: true,
    widths: staves.map(s => (s.lockedWidth ? s.widthMm : perUnlocked)),
  };
}

function distributeManualWithLocks(
  staves: readonly StaveSpec[],
  targetTotalMm: number,
): { ok: true; widths: number[] } | { ok: false; issue: DfmIssue } {
  const currentTotal = staves.reduce((acc, s) => acc + s.widthMm, 0);
  const delta = targetTotalMm - currentTotal;
  const unlockedIndices: number[] = [];
  let lockedSum = 0;

  for (let i = 0; i < staves.length; i++) {
    const s = staves[i]!;
    if (s.lockedWidth) {
      lockedSum += s.widthMm;
    } else {
      unlockedIndices.push(i);
    }
  }

  if (unlockedIndices.length === 0) {
    if (Math.abs(delta) > 0.01) {
      return {
        ok: false,
        issue: {
          code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
          severity: 'BLOCKED',
          message: `All staves are locked (${round2(lockedSum)}mm) and cannot absorb delta (${round2(delta)}mm).`,
          anchor: { field: 'lockedWidth' },
        },
      };
    }
    return { ok: true, widths: staves.map(s => s.widthMm) };
  }

  const remaining = targetTotalMm - lockedSum;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return {
      ok: false,
      issue: {
        code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
        severity: 'BLOCKED',
        message: `Locked stave widths (${round2(lockedSum)}mm) exhaust target span (${round2(targetTotalMm)}mm).`,
        anchor: { field: 'lockedWidth' },
      },
    };
  }

  const deltaPerUnlocked = delta / unlockedIndices.length;
  const widths = staves.map((s, idx) => {
    if (s.lockedWidth) return s.widthMm;
    return s.widthMm + deltaPerUnlocked;
  });

  for (let i = 0; i < widths.length; i++) {
    if (widths[i]! <= 0 || !Number.isFinite(widths[i]!)) {
      return {
        ok: false,
        issue: {
          code: 'MANUAL_LOCK_WIDTH_EXHAUSTED',
          severity: 'BLOCKED',
          message: `Stave "${staves[i]!.id}" became non-positive (${round2(widths[i]!)}mm) after distributing lock delta.`,
          anchor: { partId: staves[i]!.id, field: 'widthMm' },
          suggestedFix: { action: 'unlock_or_increase', field: 'widthMm' },
        },
      };
    }
  }

  return { ok: true, widths };
}

function distributeSteppedAutoFromForm(
  staves: readonly StaveSpec[],
  outerWidthMm: number,
  outerDepthMm: number | undefined,
): { ok: true; widths: number[] } | { ok: false; issue: DfmIssue } {
  const headingsDeg: number[] = [];
  let theta = 0;
  for (let i = 0; i < staves.length; i++) {
    if (i > 0) {
      theta += staves[i]!.jointToPrev?.angleDeg ?? 0;
    }
    headingsDeg.push(theta);
  }

  const xIndices: number[] = [];
  const yIndices: number[] = [];
  let cx = 0;
  let cy = 0;
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;

  for (let i = 0; i < staves.length; i++) {
    const rad = (headingsDeg[i]! * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    if (Math.abs(cosR) >= Math.abs(sinR)) {
      xIndices.push(i);
    } else {
      yIndices.push(i);
    }
    cx += staves[i]!.widthMm * cosR;
    cy += staves[i]!.widthMm * sinR;
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
  }

  const widths = staves.map(s => s.widthMm);
  const xSpan = maxX - minX;
  const ySpan = maxY - minY;

  if (xIndices.length > 0) {
    const xCurrentSum = xIndices.reduce((acc, idx) => acc + staves[idx]!.widthMm, 0);
    const xDenom = xSpan > 1e-6 ? xSpan : xCurrentSum;
    if (xDenom <= 0) {
      return {
        ok: false,
        issue: {
          code: 'INVALID_DIMENSIONS',
          severity: 'BLOCKED',
          message: 'Primary X stave widths sum must be positive.',
          anchor: { field: 'outerWidthMm' },
        },
      };
    }
    const scaleX = outerWidthMm / xDenom;
    for (const idx of xIndices) {
      widths[idx] = staves[idx]!.widthMm * scaleX;
    }
  }

  if (outerDepthMm !== undefined && yIndices.length > 0) {
    if (!Number.isFinite(outerDepthMm) || outerDepthMm <= 0) {
      return {
        ok: false,
        issue: {
          code: 'INVALID_DIMENSIONS',
          severity: 'BLOCKED',
          message: 'ASSEMBLY_OUTER dimensionBasis requires a positive outerDepthMm.',
          anchor: { field: 'outerDepthMm' },
        },
      };
    }
    const yCurrentSum = yIndices.reduce((acc, idx) => acc + staves[idx]!.widthMm, 0);
    const yDenom = ySpan > 1e-6 ? ySpan : yCurrentSum;
    if (yDenom <= 0) {
      return {
        ok: false,
        issue: {
          code: 'INVALID_DIMENSIONS',
          severity: 'BLOCKED',
          message: 'Primary Y stave widths sum must be positive.',
          anchor: { field: 'outerDepthMm' },
        },
      };
    }
    const scaleY = outerDepthMm / yDenom;
    for (const idx of yIndices) {
      widths[idx] = staves[idx]!.widthMm * scaleY;
    }
  }

  return { ok: true, widths };
}

export function solveStaveDimensions(
  spec: ColumnChainSpec,
  options: DimensionSolveOptions = {},
): DimensionSolveResult {
  const staves = spec.staves;
  if (staves.length === 0) {
    return blockedDimensions({
      code: 'COLUMN_INVALID_SPEC',
      severity: 'BLOCKED',
      message: 'Column chain requires at least one stave.',
      anchor: { field: 'staves' },
    });
  }

  const pressOversize = options.pressOversizePerSideMm ?? spec.pressOversizePerSideMm ?? 0;
  const cncTrimOversize = options.cncTrimOversizePerSideMm ?? spec.cncTrimOversizePerSideMm ?? 0;
  if (
    !Number.isFinite(pressOversize) ||
    pressOversize < 0 ||
    !Number.isFinite(cncTrimOversize) ||
    cncTrimOversize < 0
  ) {
    return blockedDimensions({
      code: 'INVALID_ALLOWANCE',
      severity: 'BLOCKED',
      message: 'Press and CNC oversize allowances must be finite non-negative numbers.',
      anchor: { field: 'pressOversizePerSideMm' },
    });
  }

  const basis = spec.dimensionBasis ?? 'FINISHED_FACE';
  const dist = spec.widthDistribution ?? 'AUTO_FROM_FORM';
  const closedLoop = spec.closedLoop ?? spec.form === 'BOX_4';

  // Step 1: Resolve base widths according to dimensionBasis & widthDistribution
  let baseWidths: number[] = staves.map(s => s.widthMm);

  if (basis === 'ASSEMBLY_OUTER') {
    if (spec.outerWidthMm === undefined || !Number.isFinite(spec.outerWidthMm) || spec.outerWidthMm <= 0) {
      return blockedDimensions({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: 'ASSEMBLY_OUTER dimensionBasis requires a positive outerWidthMm.',
        anchor: { field: 'outerWidthMm' },
      });
    }
    const outerW = spec.outerWidthMm;
    const outerD = spec.outerDepthMm;

    if (dist === 'AUTO_FROM_FORM') {
      if (spec.form === 'L_2') {
        if (staves.length !== 2) {
          return blockedDimensions({
            code: 'COLUMN_INVALID_SPEC',
            severity: 'BLOCKED',
            message: 'L_2 form requires exactly 2 staves.',
            anchor: { field: 'staves' },
          });
        }
        baseWidths = [outerW, outerD ?? outerW];
      } else if (spec.form === 'U_3') {
        if (staves.length !== 3) {
          return blockedDimensions({
            code: 'COLUMN_INVALID_SPEC',
            severity: 'BLOCKED',
            message: 'U_3 form requires exactly 3 staves.',
            anchor: { field: 'staves' },
          });
        }
        if (outerD === undefined || !Number.isFinite(outerD) || outerD <= 0) {
          return blockedDimensions({
            code: 'INVALID_DIMENSIONS',
            severity: 'BLOCKED',
            message: 'U_3 form requires positive outerDepthMm.',
            anchor: { field: 'outerDepthMm' },
          });
        }
        baseWidths = [outerD, outerW, outerD];
      } else if (spec.form === 'BOX_4') {
        if (staves.length !== 4) {
          return blockedDimensions({
            code: 'COLUMN_INVALID_SPEC',
            severity: 'BLOCKED',
            message: 'BOX_4 form requires exactly 4 staves.',
            anchor: { field: 'staves' },
          });
        }
        const depth = outerD ?? outerW;
        baseWidths = [outerW, depth, outerW, depth];
      } else {
        const res = distributeSteppedAutoFromForm(staves, outerW, outerD);
        if (!res.ok) return blockedDimensions(res.issue);
        baseWidths = res.widths;
      }
    } else if (dist === 'EQUAL_SPLIT') {
      const target = outerD !== undefined && spec.form === 'U_3'
        ? outerW + 2 * outerD
        : outerD !== undefined && spec.form === 'L_2'
          ? outerW + outerD
          : outerD !== undefined && spec.form === 'BOX_4'
            ? 2 * (outerW + outerD)
            : outerW;
      const res = distributeEqualSplit(staves, target);
      if (!res.ok) return blockedDimensions(res.issue);
      baseWidths = res.widths;
    } else {
      const target = outerD !== undefined && spec.form === 'U_3'
        ? outerW + 2 * outerD
        : outerD !== undefined && spec.form === 'L_2'
          ? outerW + outerD
          : outerD !== undefined && spec.form === 'BOX_4'
            ? 2 * (outerW + outerD)
            : outerW;
      const res = distributeManualWithLocks(staves, target);
      if (!res.ok) return blockedDimensions(res.issue);
      baseWidths = res.widths;
    }
  } else if (spec.outerWidthMm !== undefined && dist !== 'AUTO_FROM_FORM') {
    if (dist === 'EQUAL_SPLIT') {
      const res = distributeEqualSplit(staves, spec.outerWidthMm);
      if (!res.ok) return blockedDimensions(res.issue);
      baseWidths = res.widths;
    } else if (dist === 'MANUAL_WITH_LOCKS') {
      const res = distributeManualWithLocks(staves, spec.outerWidthMm);
      if (!res.ok) return blockedDimensions(res.issue);
      baseWidths = res.widths;
    }
  }

  // Step 2: Apply miter & butt cut-width contributions
  const adjacency = resolveAdjacentJoints(staves, closedLoop);
  const totalOversize = 2 * (pressOversize + cncTrimOversize);
  const solved: SolvedStaveDimension[] = [];

  for (let i = 0; i < staves.length; i++) {
    const stave = staves[i]!;
    const adj = adjacency[i]!;
    const tSelf = stave.thicknessMm;
    const heightMm = spec.heightMm ?? stave.heightMm;

    let leftMiterCutExtraMm = 0;
    let rightMiterCutExtraMm = 0;
    let leftButtDeductMm = 0;
    let rightButtDeductMm = 0;
    let leftExtensionMm = 0;
    let rightExtensionMm = 0;

    if (adj.leftJoint && adj.prevIdx !== null) {
      const prevStave = staves[adj.prevIdx]!;
      if (adj.leftJoint.kind === 'MITER') {
        leftMiterCutExtraMm = computeReEntrantExtensionMm(
          tSelf,
          prevStave.thicknessMm,
          adj.leftJoint.angleDeg,
        );
        leftExtensionMm = leftMiterCutExtraMm;
      } else if (adj.leftJoint.kind === 'BUTT' && adj.leftJoint.deductFrom === 'CURR') {
        leftButtDeductMm = prevStave.thicknessMm;
        leftExtensionMm = -prevStave.thicknessMm;
      }
    }

    if (adj.rightJoint && adj.nextIdx !== null) {
      const nextStave = staves[adj.nextIdx]!;
      if (adj.rightJoint.kind === 'MITER') {
        rightMiterCutExtraMm = computeReEntrantExtensionMm(
          tSelf,
          nextStave.thicknessMm,
          adj.rightJoint.angleDeg,
        );
        rightExtensionMm = rightMiterCutExtraMm;
      } else if (adj.rightJoint.kind === 'BUTT' && adj.rightJoint.deductFrom === 'PREV') {
        rightButtDeductMm = nextStave.thicknessMm;
        rightExtensionMm = -nextStave.thicknessMm;
      }
    }

    const baseW = baseWidths[i]!;
    let finishedWidthMm: number;
    let rawCutWidthMm: number;
    let cutWidthWithOversizeMm: number;

    if (basis === 'RAW_CUT') {
      rawCutWidthMm = baseW;
      cutWidthWithOversizeMm = baseW;
      finishedWidthMm =
        baseW -
        leftMiterCutExtraMm -
        rightMiterCutExtraMm +
        leftButtDeductMm +
        rightButtDeductMm -
        totalOversize;
    } else {
      finishedWidthMm = baseW;
      rawCutWidthMm =
        finishedWidthMm +
        leftMiterCutExtraMm +
        rightMiterCutExtraMm -
        leftButtDeductMm -
        rightButtDeductMm;
      cutWidthWithOversizeMm = rawCutWidthMm + totalOversize;
    }

    if (
      !Number.isFinite(finishedWidthMm) ||
      !Number.isFinite(rawCutWidthMm) ||
      !Number.isFinite(cutWidthWithOversizeMm) ||
      finishedWidthMm <= 0 ||
      rawCutWidthMm <= 0 ||
      cutWidthWithOversizeMm <= 0 ||
      heightMm <= 0
    ) {
      return blockedDimensions({
        code: 'JOINT_DEDUCTION_NON_POSITIVE',
        severity: 'BLOCKED',
        message: `Stave "${stave.id}" has non-positive dimension after joint/oversize resolution (finished=${round2(finishedWidthMm)}mm, rawCut=${round2(rawCutWidthMm)}mm).`,
        anchor: { partId: stave.id, field: 'widthMm' },
        suggestedFix: { action: 'increase', field: 'widthMm' },
      });
    }

    solved.push({
      staveId: stave.id,
      index: i,
      finishedWidthMm: round4(finishedWidthMm),
      rawCutWidthMm: round2(rawCutWidthMm),
      cutWidthWithOversizeMm: round2(cutWidthWithOversizeMm),
      heightMm: round2(heightMm),
      thicknessMm: tSelf,
      leftMiterCutExtraMm: round4(leftMiterCutExtraMm),
      rightMiterCutExtraMm: round4(rightMiterCutExtraMm),
      leftButtDeductMm: round4(leftButtDeductMm),
      rightButtDeductMm: round4(rightButtDeductMm),
      leftExtensionMm: round4(leftExtensionMm),
      rightExtensionMm: round4(rightExtensionMm),
      pressOversizePerSideMm: pressOversize,
      cncTrimOversizePerSideMm: cncTrimOversize,
    });
  }

  return {
    status: 'OK',
    issues: [],
    staves: solved,
  };
}
