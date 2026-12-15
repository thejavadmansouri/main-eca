import { z } from 'zod';
import { type Dimensions, edgeCodeSchema, identifier, pointSchema } from './geometry-validation.js';
import {
  type CalibrationKey,
  type ConcreteCurveMethod,
  isMethodFeasibleForRadius,
  listValidMethodsForRadius,
  resolveMethodLimitsForMaterial,
  type WorkshopStandards,
} from '../workshop-standards/index.js';
import type { SlotCouplingRecord } from '../manufacturing/layer-development.js';
import type { Thickness } from '../offcut-matching/index.js';

export const dfmStatusSchema = z.enum(['OK', 'WARNING', 'BLOCKED']);
export type DfmStatus = z.infer<typeof dfmStatusSchema>;
export const dfmIssueSchema = z.strictObject({
  code: identifier,
  severity: z.enum(['WARNING', 'BLOCKED']),
  message: identifier,
  anchor: z.strictObject({
    partId: identifier.optional(),
    faceId: identifier.optional(),
    zoneId: identifier.optional(),
    point: pointSchema.optional(),
    edge: edgeCodeSchema.optional(),
    field: identifier.optional(),
  }),
  suggestedFix: z.strictObject({
    action: identifier,
    field: identifier,
    value: z.union([z.number(), z.string(), z.boolean()]).optional(),
    alternatives: z.array(identifier).optional(),
  }).optional(),
});
export type DfmIssue = z.infer<typeof dfmIssueSchema>;
export const dfmResultSchema = z.strictObject({
  status: dfmStatusSchema,
  issues: z.array(dfmIssueSchema),
}).refine(({ status, issues }) => status === (
  issues.some(i => i.severity === 'BLOCKED') ? 'BLOCKED' : issues.length ? 'WARNING' : 'OK'
), 'Status must reflect the most severe issue');
export type DfmResult = z.infer<typeof dfmResultSchema>;

export interface DfmPartCheckInput {
  partId: string;
  cutDims?: Dimensions;
  materialId?: string;
  sheetId?: string;
  cncBedId?: string;
  requiresCnc?: boolean;
  grainLocked?: boolean;
  cncGrainLocked?: boolean;
  finishedRadiusMm?: number;
  constructionMethod?: ConcreteCurveMethod | 'AUTO';
  thicknessMm?: number;
  frontGrooveDepthMm?: number;
  surfaceElementDepthMm?: number;
  hingeCupDepthMm?: number;
  hasHingeCup?: boolean;
  minRemainingWebMm?: number;
  bevelEdgeInterference?: boolean;
  interiorClearSpaceMm?: number;
  minInteriorClearSpaceMm?: number;
  hasPrecisionCncSlot?: boolean;
  thickness?: Thickness;
  requireCaliperVerified?: boolean;
}

export interface DfmEvaluationInput {
  workshopStandards?: WorkshopStandards;
  activeCalibrationKeys?: readonly CalibrationKey[];
  parts?: readonly DfmPartCheckInput[];
  slotCouplings?: readonly SlotCouplingRecord[];
  priorIssues?: readonly DfmIssue[];
}

function fitsBounds(dims: Dimensions, limit: Dimensions, grainLocked: boolean): boolean {
  if (dims.widthMm <= limit.widthMm && dims.heightMm <= limit.heightMm) return true;
  if (!grainLocked && dims.heightMm <= limit.widthMm && dims.widthMm <= limit.heightMm) return true;
  return false;
}

export function aggregateDfmIssues(issues: readonly DfmIssue[]): DfmResult {
  const list = [...issues];
  const status: DfmStatus = list.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : list.length > 0
      ? 'WARNING'
      : 'OK';
  return { status, issues: list };
}

/**
 * Evaluates 3-state DFM rules (`OK | WARNING | BLOCKED`) across workshop calibration,
 * material bend radii, hinge/groove web clearance, interior clear space, independent
 * sheet vs CNC bed limits, precision CNC slot thickness verification, and post-approval
 * slot revalidation.
 */
export function evaluateDfm(input: DfmEvaluationInput): DfmResult {
  const issues: DfmIssue[] = [...(input.priorIssues ?? [])];
  const std = input.workshopStandards;
  let emittedUncalibratedWarning = issues.some(i => i.code === 'UNVERIFIED_WORKSHOP_STANDARDS');

  const warnUncalibrated = (field: string, detail: string) => {
    if (emittedUncalibratedWarning) return;
    emittedUncalibratedWarning = true;
    issues.push({
      code: 'UNVERIFIED_WORKSHOP_STANDARDS',
      severity: 'WARNING',
      message: detail,
      anchor: { field },
      suggestedFix: { action: 'calibrate', field },
    });
  };

  if (std) {
    if (std.seams.minStaggerMm < 300 && !issues.some(i => i.code === 'SEAM_STAGGER_BELOW_WORKSHOP_MIN')) {
      issues.push({
        code: 'SEAM_STAGGER_BELOW_WORKSHOP_MIN',
        severity: 'WARNING',
        message: `Workshop seam stagger (${std.seams.minStaggerMm}mm) is below 300mm minimum.`,
        anchor: { field: 'workshopStandards.seams.minStaggerMm' },
        suggestedFix: { action: 'set', field: 'minStaggerMm', value: 300 },
      });
    }

    if (!std.calibration) {
      warnUncalibrated('workshopStandards.calibration', 'Workshop standards calibration metadata is missing.');
    } else {
      const keys = input.activeCalibrationKeys ?? (Object.keys(std.calibration.standards) as CalibrationKey[]);
      const defaultKeys = keys.filter(k => {
        const meta = std.calibration?.standards[k];
        return !meta || meta.status === 'DEFAULT';
      });
      if (defaultKeys.length > 0) {
        warnUncalibrated(
          'workshopStandards.calibration',
          `Workshop standards still use DEFAULT uncalibrated values (${defaultKeys.join(', ')}).`,
        );
      }
    }
  }

  for (const part of input.parts ?? []) {
    // 0. Reject non-finite or non-positive cut dimensions (zero silent clamping)
    if (part.cutDims) {
      if (!Number.isFinite(part.cutDims.widthMm) || !Number.isFinite(part.cutDims.heightMm)) {
        issues.push({
          code: 'INVALID_DIMENSIONS',
          severity: 'BLOCKED',
          message: `Part ${part.partId} has non-finite cut dimensions.`,
          anchor: { partId: part.partId, field: 'cutDims' },
        });
      } else if (part.cutDims.widthMm <= 0 || part.cutDims.heightMm <= 0) {
        issues.push({
          code: 'NON_POSITIVE_CUT_DIMENSION',
          severity: 'BLOCKED',
          message: `Part ${part.partId} has non-positive cut dimensions (${part.cutDims.widthMm}x${part.cutDims.heightMm}mm).`,
          anchor: { partId: part.partId, field: 'cutDims' },
        });
      }
    }

    // 1. Material & method minimum bend radius / capability
    if (part.finishedRadiusMm !== undefined && std) {
      if (part.materialId && std.materialLimits[part.materialId]) {
        const matLimit = std.materialLimits[part.materialId]!;
        if (matLimit.verificationStatus === 'DEFAULT') {
          warnUncalibrated(`materialLimits.${part.materialId}`, `Material ${part.materialId} limits are uncalibrated (DEFAULT).`);
        }
      }
      if (part.constructionMethod && part.constructionMethod !== 'AUTO') {
        const limits = resolveMethodLimitsForMaterial(std, part.materialId, part.sheetId);
        const methodLimit = limits[part.constructionMethod];
        if (!isMethodFeasibleForRadius(methodLimit, part.finishedRadiusMm, part.thicknessMm)) {
          const validAlts = listValidMethodsForRadius(
            std,
            part.finishedRadiusMm,
            part.thicknessMm,
            part.materialId,
            part.sheetId,
          );
          const isMethodDisallowed = !methodLimit.allowed || !methodLimit.bendable;
          issues.push({
            code: isMethodDisallowed && part.finishedRadiusMm >= methodLimit.minRadiusMm
              ? 'METHOD_NOT_ALLOWED_FOR_RADIUS'
              : 'RADIUS_BELOW_MATERIAL_MIN',
            severity: 'BLOCKED',
            message:
              `Method ${part.constructionMethod} is not allowed for radius ${part.finishedRadiusMm}mm` +
              ` (minRadiusMm=${methodLimit.minRadiusMm}mm)` +
              (validAlts.length > 0 ? `. Valid alternatives: ${validAlts.join(', ')}.` : '.'),
            anchor: { partId: part.partId, field: 'constructionMethod' },
            ...(validAlts.length > 0
              ? {
                  suggestedFix: {
                    action: 'change',
                    field: 'constructionMethod',
                    value: validAlts[0],
                    alternatives: validAlts,
                  },
                }
              : {}),
          });
        }
      } else if (part.materialId && std.materialLimits[part.materialId]) {
        const matLimit = std.materialLimits[part.materialId]!;
        if (matLimit.bendable === false) {
          issues.push({
            code: 'RADIUS_BELOW_MATERIAL_MIN',
            severity: 'BLOCKED',
            message: `Material ${part.materialId} is marked non-bendable for curved geometry.`,
            anchor: { partId: part.partId, field: 'materialId' },
            suggestedFix: { action: 'change', field: 'materialId' },
          });
        } else if (part.finishedRadiusMm < matLimit.minRadiusMm) {
          issues.push({
            code: 'RADIUS_BELOW_MATERIAL_MIN',
            severity: 'BLOCKED',
            message: `Finished radius (${part.finishedRadiusMm}mm) is below material ${part.materialId} minimum (${matLimit.minRadiusMm}mm).`,
            anchor: { partId: part.partId, field: 'finishedRadiusMm' },
            suggestedFix: { action: 'increase', field: 'finishedRadiusMm', value: matLimit.minRadiusMm },
          });
        }
      }
    }

    // 1b. Surface element / CNC groove remaining web thickness check
    if (part.surfaceElementDepthMm !== undefined && part.thicknessMm !== undefined) {
      const minWeb = part.minRemainingWebMm ?? std?.minRemainingWebMm ?? 4;
      const remainingWeb = Math.round((part.thicknessMm - part.surfaceElementDepthMm) * 1000) / 1000;
      if (remainingWeb <= 0) {
        issues.push({
          code: 'REMAINING_WEB_EXHAUSTED',
          severity: 'BLOCKED',
          message: `Surface machining depth (${part.surfaceElementDepthMm}mm) pierces board (${part.thicknessMm}mm).`,
          anchor: { partId: part.partId, field: 'depthMm' },
          suggestedFix: { action: 'reduce', field: 'depthMm' },
        });
      } else if (remainingWeb < minWeb) {
        issues.push({
          code: 'REMAINING_WEB_BELOW_MIN',
          severity: 'BLOCKED',
          message: `Remaining web (${remainingWeb}mm) is below minimum (${minWeb}mm).`,
          anchor: { partId: part.partId, field: 'depthMm' },
          suggestedFix: { action: 'reduce', field: 'depthMm', value: Math.max(0, part.thicknessMm - minWeb) },
        });
      }
    }

    // 2. Front groove / Kerf / flute vs back hinge cup or bevel edge interference
    if (part.bevelEdgeInterference === true) {
      issues.push({
        code: 'HINGE_GROOVE_INTERFERENCE',
        severity: 'BLOCKED',
        message: 'Front groove/flute overlaps bevel or chamfer edge zone.',
        anchor: { partId: part.partId, field: 'frontGrooveDepthMm' },
      });
    } else if (part.frontGrooveDepthMm !== undefined && (part.hasHingeCup === true || part.hingeCupDepthMm !== undefined)) {
      const cupDepth = part.hingeCupDepthMm ?? 12.5;
      const minWeb = part.minRemainingWebMm ?? 2;
      if (part.thicknessMm !== undefined) {
        const remainingWeb = Math.round((part.thicknessMm - part.frontGrooveDepthMm - cupDepth) * 1000) / 1000;
        if (remainingWeb <= 0) {
          issues.push({
            code: 'HINGE_GROOVE_INTERFERENCE',
            severity: 'BLOCKED',
            message: `Front groove (${part.frontGrooveDepthMm}mm) + back hinge cup (${cupDepth}mm) pierces board (${part.thicknessMm}mm).`,
            anchor: { partId: part.partId, field: 'frontGrooveDepthMm' },
            suggestedFix: { action: 'reduce', field: 'frontGrooveDepthMm' },
          });
        } else if (remainingWeb < minWeb) {
          issues.push({
            code: 'HINGE_GROOVE_INTERFERENCE',
            severity: 'WARNING',
            message: `Remaining web (${remainingWeb}mm) between front groove and ${cupDepth}mm hinge cup is below ${minWeb}mm.`,
            anchor: { partId: part.partId, field: 'frontGrooveDepthMm' },
            suggestedFix: { action: 'reduce', field: 'frontGrooveDepthMm' },
          });
        }
      }
    }

    // 3. Interior clear space
    if (part.interiorClearSpaceMm !== undefined) {
      const minClear = part.minInteriorClearSpaceMm ?? 0;
      if (part.interiorClearSpaceMm <= 0 || part.interiorClearSpaceMm < minClear) {
        issues.push({
          code: 'INTERIOR_CLEAR_SPACE_TOO_SMALL',
          severity: 'BLOCKED',
          message: `Interior clear space (${part.interiorClearSpaceMm}mm) is below required minimum.`,
          anchor: { partId: part.partId, field: 'interiorClearSpaceMm' },
        });
      }
    }

    // 4. Independent sheet limit check
    if (part.cutDims && part.sheetId && std?.sheetLimits[part.sheetId]) {
      const sheet = std.sheetLimits[part.sheetId]!;
      if (sheet.verificationStatus === 'DEFAULT') {
        warnUncalibrated(`sheetLimits.${part.sheetId}`, `Sheet limit ${part.sheetId} is uncalibrated (DEFAULT).`);
      }
      if (!fitsBounds(part.cutDims, sheet, part.grainLocked ?? false)) {
        issues.push({
          code: 'EXCEEDS_SHEET_LIMIT',
          severity: 'BLOCKED',
          message: `Cut dimensions (${part.cutDims.widthMm}x${part.cutDims.heightMm}mm) exceed sheet ${part.sheetId} (${sheet.widthMm}x${sheet.heightMm}mm).`,
          anchor: { partId: part.partId, field: 'cutDims' },
          suggestedFix: { action: 'split', field: 'seams' },
        });
      }
    }

    // 5. Independent CNC bed limit check
    if (part.cutDims && part.requiresCnc !== false && part.cncBedId && std?.cncBedLimits[part.cncBedId]) {
      const bed = std.cncBedLimits[part.cncBedId]!;
      if (bed.verificationStatus === 'DEFAULT') {
        warnUncalibrated(`cncBedLimits.${part.cncBedId}`, `CNC bed limit ${part.cncBedId} is uncalibrated (DEFAULT).`);
      }
      if (!fitsBounds(part.cutDims, bed, part.cncGrainLocked ?? false)) {
        issues.push({
          code: 'EXCEEDS_CNC_BED_LIMIT',
          severity: 'BLOCKED',
          message: `Cut dimensions (${part.cutDims.widthMm}x${part.cutDims.heightMm}mm) exceed CNC bed ${part.cncBedId} (${bed.widthMm}x${bed.heightMm}mm).`,
          anchor: { partId: part.partId, field: 'cutDims' },
          suggestedFix: { action: 'split', field: 'seams' },
        });
      }
    }

    // 6. Precision CNC slot thickness verification
    if (part.hasPrecisionCncSlot && part.thickness) {
      if (part.thickness.measurementStatus === 'UNVERIFIED') {
        issues.push({
          code: 'SLOT_THICKNESS_UNVERIFIED',
          severity: 'BLOCKED',
          message: 'Precision CNC slot cannot be cut with UNVERIFIED material thickness.',
          anchor: { partId: part.partId, field: 'thickness' },
          suggestedFix: { action: 'measure', field: 'measuredThicknessMm' },
        });
      } else if (part.thickness.measurementStatus === 'NOMINAL_ONLY') {
        issues.push({
          code: 'SLOT_THICKNESS_UNVERIFIED',
          severity: part.requireCaliperVerified ? 'BLOCKED' : 'WARNING',
          message: 'Precision CNC slot uses NOMINAL_ONLY thickness without caliper verification.',
          anchor: { partId: part.partId, field: 'thickness' },
          suggestedFix: { action: 'measure', field: 'measuredThicknessMm' },
        });
      }
    }
  }

  // 7. Slot couplings state & thickness checks
  for (const coupling of input.slotCouplings ?? []) {
    if (coupling.thicknessStatus === 'UNVERIFIED') {
      if (!issues.some(i => i.code === 'SLOT_THICKNESS_UNVERIFIED' && i.anchor.partId === coupling.partId)) {
        issues.push({
          code: 'SLOT_THICKNESS_UNVERIFIED',
          severity: 'BLOCKED',
          message: `CNC slot ${coupling.jointId} has UNVERIFIED material thickness.`,
          anchor: { partId: coupling.partId, field: 'thickness' },
          suggestedFix: { action: 'measure', field: 'measuredThicknessMm' },
        });
      }
    } else if (coupling.state === 'REVALIDATION_REQUIRED') {
      if (!issues.some(i => i.code === 'SLOT_REVALIDATION_REQUIRED' && i.anchor.partId === coupling.partId)) {
        issues.push({
          code: 'SLOT_REVALIDATION_REQUIRED',
          severity: 'BLOCKED',
          message: `CNC slot ${coupling.jointId} requires revalidation after allocation/thickness change.`,
          anchor: { partId: coupling.partId, field: 'slotCouplings' },
          suggestedFix: { action: 'revalidate', field: 'slotCouplings', value: coupling.jointId },
        });
      }
    }
  }

  return aggregateDfmIssues(issues);
}
