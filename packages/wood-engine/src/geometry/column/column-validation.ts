import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import {
  CONCRETE_CURVE_METHODS,
  type ConcreteCurveMethod,
  isMethodFeasibleForRadius,
  resolveMethodLimitsForMaterial,
  type WorkshopStandards,
} from '../../workshop-standards/index.js';
import type { ColumnChainSpec, RectFilletedSpec } from './column-schema.js';
import type { SolvedStaveDimension } from './dimension-solver.js';
import type { SolvedStaveJoint } from './joint-solver.js';
import type { StaveChainSolveSuccess } from './stave-chain.js';

export interface ColumnValidationResult {
  status: DfmStatus;
  issues: DfmIssue[];
}

export interface RectFilletedMethodValidationResult {
  status: DfmStatus;
  issues: DfmIssue[];
  resolvedMethod: ConcreteCurveMethod | null;
  validAlternatives: ConcreteCurveMethod[];
}

const BENDING_METHODS = new Set<ConcreteCurveMethod>(['5+3', '3+3+3', 'Kerf 16+3']);

export function validateRectFilletedMethod(input: {
  spec: RectFilletedSpec;
  activeRadiiMm: readonly number[];
  workshopStandards?: WorkshopStandards;
  priorIssues?: readonly DfmIssue[];
  partId?: string;
}): RectFilletedMethodValidationResult {
  const { spec, activeRadiiMm, workshopStandards } = input;
  const issues: DfmIssue[] = [...(input.priorIssues ?? [])];
  const minRadiusMm = activeRadiiMm.length > 0 ? Math.min(...activeRadiiMm) : null;
  const maxRadiusMm = activeRadiiMm.length > 0 ? Math.max(...activeRadiiMm) : null;

  const limits = resolveMethodLimitsForMaterial(
    workshopStandards,
    spec.materialId,
    spec.sheetId,
  );

  const validAlternatives = CONCRETE_CURVE_METHODS
    .map(m => limits[m])
    .filter(l =>
      isMethodFeasibleForRadius(l, minRadiusMm, spec.thicknessMm) &&
      (maxRadiusMm === null || l.maxRadiusMm === undefined || maxRadiusMm <= l.maxRadiusMm + 1e-6),
    )
    .sort((a, b) => a.costRank - b.costRank)
    .map(l => l.method);

  const anchorBase = input.partId ? { partId: input.partId } : {};

  let resolvedMethod: ConcreteCurveMethod | null = null;
  if (spec.constructionMethod === 'AUTO') {
    if (minRadiusMm === null) {
      // No curved fillets -> prefer solid machined or first valid method
      resolvedMethod = validAlternatives.includes('SOLID_MACHINED')
        ? 'SOLID_MACHINED'
        : (validAlternatives[0] ?? null);
    } else {
      resolvedMethod = validAlternatives[0] ?? null;
    }

    if (resolvedMethod === null) {
      issues.push({
        code: 'METHOD_NOT_ALLOWED_FOR_RADIUS',
        severity: 'BLOCKED',
        message: `No construction method in workshopStandards supports radius ${minRadiusMm ?? 0}mm with thickness ${spec.thicknessMm}mm.`,
        anchor: { ...anchorBase, field: 'constructionMethod' },
      });
    }
  } else {
    resolvedMethod = spec.constructionMethod;
    const methodLimit = limits[resolvedMethod];
    const minOk =
      minRadiusMm === null || minRadiusMm >= methodLimit.minRadiusMm - 1e-6;
    const maxOk =
      maxRadiusMm === null ||
      methodLimit.maxRadiusMm === undefined ||
      maxRadiusMm <= methodLimit.maxRadiusMm + 1e-6;
    const thickOk =
      methodLimit.maxThicknessMm === undefined ||
      spec.thicknessMm <= methodLimit.maxThicknessMm + 1e-6;
    const allowedByCapability =
      methodLimit.allowed &&
      (!BENDING_METHODS.has(resolvedMethod) || methodLimit.bendable);

    if (!allowedByCapability) {
      issues.push({
        code: 'METHOD_NOT_ALLOWED_FOR_RADIUS',
        severity: 'BLOCKED',
        message:
          `Construction method "${resolvedMethod}" is not allowed by workshopStandards` +
          (spec.materialId ? ` for material "${spec.materialId}"` : '') +
          (validAlternatives.length > 0
            ? `. Valid alternatives: ${validAlternatives.join(', ')}.`
            : '.'),
        anchor: { ...anchorBase, field: 'constructionMethod' },
        ...(validAlternatives.length > 0
          ? {
              suggestedFix: {
                action: 'change',
                field: 'constructionMethod',
                value: validAlternatives[0],
                alternatives: validAlternatives,
              },
            }
          : {}),
      });
    } else if (!minOk) {
      issues.push({
        code: 'RADIUS_BELOW_MATERIAL_MIN',
        severity: 'BLOCKED',
        message:
          `Corner radius (${minRadiusMm}mm) is below ${resolvedMethod} minimum (${methodLimit.minRadiusMm}mm)` +
          (validAlternatives.length > 0
            ? `. Valid alternatives: ${validAlternatives.join(', ')}.`
            : '.'),
        anchor: { ...anchorBase, field: 'constructionMethod' },
        ...(validAlternatives.length > 0
          ? {
              suggestedFix: {
                action: 'change',
                field: 'constructionMethod',
                value: validAlternatives[0],
                alternatives: validAlternatives,
              },
            }
          : {}),
      });
    } else if (!maxOk) {
      issues.push({
        code: 'METHOD_NOT_ALLOWED_FOR_RADIUS',
        severity: 'BLOCKED',
        message:
          `Corner radius (${maxRadiusMm}mm) exceeds ${resolvedMethod} maximum (${methodLimit.maxRadiusMm}mm)` +
          (validAlternatives.length > 0
            ? `. Valid alternatives: ${validAlternatives.join(', ')}.`
            : '.'),
        anchor: { ...anchorBase, field: 'constructionMethod' },
        ...(validAlternatives.length > 0
          ? {
              suggestedFix: {
                action: 'change',
                field: 'constructionMethod',
                value: validAlternatives[0],
                alternatives: validAlternatives,
              },
            }
          : {}),
      });
    } else if (!thickOk) {
      issues.push({
        code: 'METHOD_NOT_ALLOWED_FOR_RADIUS',
        severity: 'BLOCKED',
        message:
          `Wall thickness (${spec.thicknessMm}mm) exceeds ${resolvedMethod} maximum (${methodLimit.maxThicknessMm}mm)` +
          (validAlternatives.length > 0
            ? `. Valid alternatives: ${validAlternatives.join(', ')}.`
            : '.'),
        anchor: { ...anchorBase, field: 'thicknessMm' },
        ...(validAlternatives.length > 0
          ? {
              suggestedFix: {
                action: 'change',
                field: 'constructionMethod',
                value: validAlternatives[0],
                alternatives: validAlternatives,
              },
            }
          : {}),
      });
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
    resolvedMethod,
    validAlternatives,
  };
}

export function validateColumnChain(input: {
  spec: ColumnChainSpec;
  dimensions: readonly SolvedStaveDimension[];
  joints: readonly SolvedStaveJoint[];
  chain: StaveChainSolveSuccess;
  priorIssues?: readonly DfmIssue[];
  workshopStandards?: WorkshopStandards;
  sheetId?: string;
  cncBedId?: string;
}): ColumnValidationResult {
  const issues: DfmIssue[] = [...(input.priorIssues ?? [])];
  const { spec, dimensions, joints, chain, workshopStandards } = input;

  for (let i = 0; i < spec.staves.length; i++) {
    const stave = spec.staves[i]!;
    const dim = dimensions[i];
    const joint = joints[i];
    const seg = chain.segments[i];

    if (!dim || !joint || !seg) {
      issues.push({
        code: 'COLUMN_INVALID_SPEC',
        severity: 'BLOCKED',
        message: `Missing solved geometry for stave "${stave.id}".`,
        anchor: { partId: stave.id, field: 'staves' },
      });
      continue;
    }

    if (dim.rawCutWidthMm <= 0 || dim.finishedWidthMm <= 0 || dim.heightMm <= 0) {
      issues.push({
        code: 'JOINT_DEDUCTION_NON_POSITIVE',
        severity: 'BLOCKED',
        message: `Stave "${stave.id}" has non-positive cut or finished width.`,
        anchor: { partId: stave.id, field: 'widthMm' },
      });
    }

    if (dim.thicknessMm <= 0) {
      issues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Stave "${stave.id}" thickness must be positive.`,
        anchor: { partId: stave.id, field: 'thicknessMm' },
      });
    }

    if (workshopStandards && input.sheetId && workshopStandards.sheetLimits[input.sheetId]) {
      const sheet = workshopStandards.sheetLimits[input.sheetId]!;
      const grainLocked = (stave.grainDirection ?? 'NONE') !== 'NONE';
      const fitsDirect =
        dim.cutWidthWithOversizeMm <= sheet.widthMm && dim.heightMm <= sheet.heightMm;
      const fitsRotated =
        !grainLocked &&
        dim.heightMm <= sheet.widthMm &&
        dim.cutWidthWithOversizeMm <= sheet.heightMm;
      if (!fitsDirect && !fitsRotated) {
        issues.push({
          code: 'EXCEEDS_SHEET_LIMIT',
          severity: 'BLOCKED',
          message: `Stave "${stave.id}" (${dim.cutWidthWithOversizeMm}x${dim.heightMm}mm) exceeds sheet ${input.sheetId}.`,
          anchor: { partId: stave.id, field: 'cutDims' },
        });
      }
    }

    if (workshopStandards && input.cncBedId && workshopStandards.cncBedLimits[input.cncBedId]) {
      const bed = workshopStandards.cncBedLimits[input.cncBedId]!;
      const fitsDirect =
        dim.cutWidthWithOversizeMm <= bed.widthMm && dim.heightMm <= bed.heightMm;
      const fitsRotated =
        dim.heightMm <= bed.widthMm && dim.cutWidthWithOversizeMm <= bed.heightMm;
      if (!fitsDirect && !fitsRotated) {
        issues.push({
          code: 'EXCEEDS_CNC_BED_LIMIT',
          severity: 'BLOCKED',
          message: `Stave "${stave.id}" (${dim.cutWidthWithOversizeMm}x${dim.heightMm}mm) exceeds CNC bed ${input.cncBedId}.`,
          anchor: { partId: stave.id, field: 'cutDims' },
        });
      }
    }
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return { status, issues };
}
