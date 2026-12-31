import { roomCalibrationSchema } from './room-calibration.js';
export * from './room-calibration.js';
import { z } from 'zod';
import { dimensionsSchema, identifier, nonNegativeMm, positiveMm } from '../validation/geometry-validation.js';
import { seamPolicySchema } from '../manufacturing/seam-placement.js';
import { skinSchema } from '../manufacturing/layer-development.js';
import type { DfmIssue } from '../validation/dfm.js';
import { cabinetCalcSettingsSchema } from './cabinet-calc.js';

export const verificationStatusSchema = z.enum(['DEFAULT', 'WORKSHOP_VERIFIED', 'MATERIAL_VERIFIED']);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

export const CALIBRATION_KEYS = [
  'cncBedLimits',
  'sheetLimits',
  'materialLimits',
  'slotClearanceMm',
  'kerfRemainingSkinMm',
  'adhesiveMm',
  'veneerMm',
  'minRadiusMm',
  'thicknessToleranceMm',
  'standardStudWidthMm',
  'minEdgeBearingMm',
] as const;

export const calibrationKeySchema = z.enum(CALIBRATION_KEYS);
export type CalibrationKey = z.infer<typeof calibrationKeySchema>;

export const calibrationMetaSchema = z.strictObject({
  status: verificationStatusSchema,
  verifiedBy: identifier.optional(),
  verifiedAt: identifier.optional(),
  note: identifier.optional(),
});
export type CalibrationMeta = z.infer<typeof calibrationMetaSchema>;

export const calibrationSchema = z.strictObject({
  standards: z.partialRecord(calibrationKeySchema, calibrationMetaSchema),
});
export type Calibration = z.infer<typeof calibrationSchema>;

export const structuralGradeSchema = z.enum([
  'STRUCTURAL_MDF',
  'PARTICLEBOARD',
  'HDF',
  'PLYWOOD',
  'OTHER',
]);
export type StructuralGrade = z.infer<typeof structuralGradeSchema>;

export const CONCRETE_CURVE_METHODS = [
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SOLID_LAMINATED',
  'SOLID_MACHINED',
  'SEGMENTED_FACETED',
] as const;

export const concreteCurveMethodSchema = z.enum([
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
export type ConcreteCurveMethod = z.infer<typeof concreteCurveMethodSchema>;

export const curveMethodLimitSchema = z.strictObject({
  minRadiusMm: nonNegativeMm.optional(),
  maxRadiusMm: positiveMm.optional(),
  allowed: z.boolean().optional(),
  bendable: z.boolean().optional(),
  maxThicknessMm: positiveMm.optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  costRank: z.number().nonnegative().optional(),
});
export type CurveMethodLimit = z.infer<typeof curveMethodLimitSchema>;

const materialLimitV1Schema = z.strictObject({
  minRadiusMm: positiveMm,
  thicknessToleranceMm: nonNegativeMm,
  adhesiveMm: nonNegativeMm,
  veneerMm: nonNegativeMm,
});

// Preserves Phase 0 v1 workshop standards strictly with zero injected defaults on read.
export const workshopStandardsV1Schema = z.strictObject({
  ribSpacingMm: positiveMm,
  studSpacingMm: positiveMm,
  bulkheadSpacingMm: positiveMm,
  bulkheadClearanceMm: nonNegativeMm,
  slotClearanceMm: nonNegativeMm,
  kerfRemainingSkinMm: positiveMm.lt(16),
  pressOversizePerSideMm: nonNegativeMm,
  cncTrimOversizePerSideMm: nonNegativeMm,
  defaultSkin: skinSchema,
  seams: seamPolicySchema,
  sheetLimits: z.record(identifier, dimensionsSchema),
  cncBedLimits: z.record(identifier, dimensionsSchema),
  materialLimits: z.record(identifier, materialLimitV1Schema),
});
export type WorkshopStandardsV1 = z.infer<typeof workshopStandardsV1Schema>;

export const limitDimensionsV2Schema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  labelFa: z.string().trim().min(1).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  allowRotation: z.boolean().optional(),
  oversizePerSideMm: nonNegativeMm.optional(),
  minWidthMm: nonNegativeMm.optional(),
  minHeightMm: nonNegativeMm.optional(),
  maxThicknessMm: positiveMm.optional(),
  supportedOps: z.array(identifier).optional(),
  note: z.string().trim().max(300).optional(),
  verificationStatus: verificationStatusSchema.optional(),
  trimMm: nonNegativeMm.optional(),
  trimStartMm: nonNegativeMm.optional(),
  trimEndMm: nonNegativeMm.optional(),
  bendable: z.boolean().optional(),
  bendDirection: z.enum(['CONCAVE', 'CONVEX', 'BOTH']).optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  usableSpanMm: positiveMm.optional(),
  thicknessMm: positiveMm.optional(),
  materialIds: z.array(identifier).optional(),
  methodLimits: z.partialRecord(concreteCurveMethodSchema, curveMethodLimitSchema).optional(),
});
export type CncOrSheetLimit = z.infer<typeof limitDimensionsV2Schema>;

const materialLimitV2Schema = z.strictObject({
  minRadiusMm: positiveMm,
  thicknessToleranceMm: nonNegativeMm,
  adhesiveMm: nonNegativeMm,
  veneerMm: nonNegativeMm,
  bendable: z.boolean().optional(),
  structuralGrade: structuralGradeSchema.optional(),
  verificationStatus: verificationStatusSchema.optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  methodLimits: z.partialRecord(concreteCurveMethodSchema, curveMethodLimitSchema).optional(),
});

export const vacuumBedLimitSchema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  labelFa: z.string().trim().min(1).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  minWidthMm: nonNegativeMm.optional(),
  minHeightMm: nonNegativeMm.optional(),
  maxThicknessMm: positiveMm.optional(),
  maxDrawDepthMm: positiveMm.optional(),
  note: z.string().trim().max(300).optional(),
  verificationStatus: verificationStatusSchema.optional(),
  oversizePerSideMm: nonNegativeMm.optional(),
  allowRotation: z.boolean().optional(),
});
export type VacuumBedLimit = z.infer<typeof vacuumBedLimitSchema>;

export const veneerPressLimitSchema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  labelFa: z.string().trim().min(1).optional(),
  oversizePerSideMm: nonNegativeMm.optional(),
  allowRotation: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  minWidthMm: nonNegativeMm.optional(),
  minHeightMm: nonNegativeMm.optional(),
  maxThicknessMm: positiveMm.optional(),
  pressType: z.enum(['HOT', 'COLD', 'BOTH']).optional(),
  doubleSidedCapable: z.boolean().optional(),
  verificationStatus: verificationStatusSchema.optional(),
  note: z.string().trim().max(300).optional(),
});
export type VeneerPressLimit = z.infer<typeof veneerPressLimitSchema>;

export const paintBoothLimitSchema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  labelFa: z.string().trim().min(1).optional(),
  oversizePerSideMm: nonNegativeMm.optional(),
  allowRotation: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  minWidthMm: nonNegativeMm.optional(),
  minHeightMm: nonNegativeMm.optional(),
  maxThicknessMm: positiveMm.optional(),
  maxHeightClearanceMm: positiveMm.optional(),
  finishTypes: z.array(identifier).optional(),
  verificationStatus: verificationStatusSchema.optional(),
  note: z.string().trim().max(300).optional(),
});
export type PaintBoothLimit = z.infer<typeof paintBoothLimitSchema>;

export const sawLimitsSchema = z.strictObject({
  maxCutLengthMm: positiveMm.optional(),
  maxCutWidthMm: positiveMm.optional(),
  sawKerfMm: positiveMm.optional(),
  trimPerSideMm: nonNegativeMm.optional(),
  maxStackThicknessMm: positiveMm.optional(),
  minStripWidthMm: positiveMm.optional(),
  note: z.string().trim().max(300).optional(),
});
export type SawLimits = z.infer<typeof sawLimitsSchema>;

export const edgeBanderLimitsSchema = z.strictObject({
  minWidthMm: nonNegativeMm.optional(),
  minLengthMm: nonNegativeMm.optional(),
  minThicknessMm: positiveMm.optional(),
  maxThicknessMm: positiveMm.optional(),
  maxTapeThicknessMm: positiveMm.optional(),
  overhangPerSideMm: nonNegativeMm.optional(),
  note: z.string().trim().max(300).optional(),
});
export type EdgeBanderLimits = z.infer<typeof edgeBanderLimitsSchema>;

export const workshopStandardsSchema = z.strictObject({
  ribSpacingMm: positiveMm,
  studSpacingMm: positiveMm,
  bulkheadSpacingMm: positiveMm,
  bulkheadClearanceMm: nonNegativeMm,
  slotClearanceMm: nonNegativeMm,
  kerfRemainingSkinMm: positiveMm.lt(16),
  pressOversizePerSideMm: nonNegativeMm,
  cncTrimOversizePerSideMm: nonNegativeMm,
  standardStudWidthMm: positiveMm.optional(),
  minEdgeBearingMm: positiveMm.optional(),
  minRemainingWebMm: nonNegativeMm.optional(),
  sawKerfMm: positiveMm.optional(),
  defaultSkin: skinSchema,
  seams: seamPolicySchema,
  sheetLimits: z.record(identifier, limitDimensionsV2Schema),
  cncBedLimits: z.record(identifier, limitDimensionsV2Schema),
  vacuumBedLimits: z.record(identifier, vacuumBedLimitSchema).optional(),
  vacuumOversizePerSideMm: nonNegativeMm.optional(),
  vacuumAllowRotation: z.boolean().optional(),
  veneerPressLimits: z.record(identifier, veneerPressLimitSchema).optional(),
  paintBoothLimits: z.record(identifier, paintBoothLimitSchema).optional(),
  sawLimits: sawLimitsSchema.optional(),
  edgeBanderLimits: edgeBanderLimitsSchema.optional(),
  materialLimits: z.record(identifier, materialLimitV2Schema),
  molderPlanerLimits: z
    .strictObject({
      minFeedLengthMm: positiveMm.default(400),
      maxWidthMm: positiveMm.default(220),
      maxThicknessMm: positiveMm.default(80),
      defaultStockStickLengthMm: positiveMm.default(3000),
      planerAllowanceThicknessMm: nonNegativeMm.default(3),
      planerAllowanceWidthMm: nonNegativeMm.default(4),
    })
    .optional(),
  supportedCncExportOps: z.array(identifier).optional(),
  calibration: calibrationSchema.optional(),
  cabinetCalc: cabinetCalcSettingsSchema.optional(),
  roomCalibration: roomCalibrationSchema.optional(),
  isExperimental: z.boolean().optional(),
  standardsVersion: z.number().int().positive().optional(),
});
export type WorkshopStandards = z.infer<typeof workshopStandardsSchema>;

function defaultCurveMethodLimits(): Partial<Record<ConcreteCurveMethod, CurveMethodLimit>> {
  return {
    '5+3': { minRadiusMm: 80, bendable: true, allowed: true, costRank: 1 },
    '3+3+3': { minRadiusMm: 60, bendable: true, allowed: true, costRank: 2 },
    'Kerf 16+3': { minRadiusMm: 100, bendable: true, allowed: true, costRank: 3 },
    SOLID_LAMINATED: { minRadiusMm: 10, bendable: false, allowed: true, costRank: 4 },
    SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 5 },
    SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, allowed: true, costRank: 6 },
  };
}

export function initialWorkshopStandards(): WorkshopStandards {
  return {
    ribSpacingMm: 400,
    studSpacingMm: 220,
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
    slotClearanceMm: 0.3,
    kerfRemainingSkinMm: 1.5,
    pressOversizePerSideMm: 10,
    cncTrimOversizePerSideMm: 0,
    standardStudWidthMm: 18,
    minEdgeBearingMm: 18,
    minRemainingWebMm: 4,
    sawKerfMm: 3.2,
    defaultSkin: { method: '5+3' },
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    sheetLimits: {},
    cncBedLimits: {},
    materialLimits: {
      default: {
        minRadiusMm: 80,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        allowedGrain: 'ANY',
        methodLimits: defaultCurveMethodLimits(),
      },
      mdf_bendable: {
        minRadiusMm: 60,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        allowedGrain: 'ANY',
        methodLimits: defaultCurveMethodLimits(),
      },
      plywood_bendable: {
        minRadiusMm: 45,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'PLYWOOD',
        allowedGrain: 'ANY',
        methodLimits: {
          '5+3': { minRadiusMm: 60, bendable: true, allowed: true, costRank: 1 },
          '3+3+3': { minRadiusMm: 45, bendable: true, allowed: true, costRank: 2 },
          'Kerf 16+3': { minRadiusMm: 90, bendable: true, allowed: true, costRank: 3 },
          SOLID_LAMINATED: { minRadiusMm: 10, bendable: false, allowed: true, costRank: 4 },
          SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 5 },
          SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, allowed: true, costRank: 6 },
        },
      },
    },
    calibration: {
      standards: {
        cncBedLimits: { status: 'DEFAULT' },
        sheetLimits: { status: 'DEFAULT' },
        materialLimits: { status: 'DEFAULT' },
        slotClearanceMm: { status: 'DEFAULT' },
        kerfRemainingSkinMm: { status: 'DEFAULT' },
        adhesiveMm: { status: 'DEFAULT' },
        veneerMm: { status: 'DEFAULT' },
        minRadiusMm: { status: 'DEFAULT' },
        thicknessToleranceMm: { status: 'DEFAULT' },
        standardStudWidthMm: { status: 'DEFAULT' },
        minEdgeBearingMm: { status: 'DEFAULT' },
      },
    },
  };
}

export interface LayerSheetSpanInput {
  sheetId?: string;
  materialId?: string;
  thicknessMm?: number;
  curvatureDirection?: 'CONCAVE' | 'CONVEX';
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
  partHeightMm?: number;
  partId?: string;
}

export interface ResolvedLayerSheetSpan {
  sheetId: string;
  usefulSpanMm: number;
  crossSpanMm: number;
  allowedGrain: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' | 'ANY';
}

export function resolveLayerUsefulSheetSpan(
  standards: WorkshopStandards,
  layerSpec: LayerSheetSpanInput,
): { ok: true; value: ResolvedLayerSheetSpan } | { ok: false; issue: DfmIssue } {
  const sheetLimits = standards?.sheetLimits ?? {};
  const anchorBase = {
    ...(layerSpec.partId ? { partId: layerSpec.partId } : {}),
    field: 'sheetLimits',
  };

  let resolvedEntry: [string, z.infer<typeof limitDimensionsV2Schema>] | undefined;
  if (layerSpec.sheetId !== undefined) {
    const direct = sheetLimits[layerSpec.sheetId];
    if (direct) {
      resolvedEntry = [layerSpec.sheetId, direct];
    }
  } else {
    if (layerSpec.materialId !== undefined) {
      const matMatches = Object.entries(sheetLimits).filter(([, s]) =>
        Array.isArray(s.materialIds) && s.materialIds.includes(layerSpec.materialId!),
      );
      if (matMatches.length > 0) {
        const exactThickness = layerSpec.thicknessMm !== undefined
          ? matMatches.find(([, s]) => s.thicknessMm === layerSpec.thicknessMm)
          : undefined;
        resolvedEntry = exactThickness ?? matMatches[0];
      }
      if (!resolvedEntry && sheetLimits[layerSpec.materialId]) {
        resolvedEntry = [layerSpec.materialId, sheetLimits[layerSpec.materialId]!];
      }
    }
    if (!resolvedEntry && sheetLimits.default) {
      resolvedEntry = ['default', sheetLimits.default];
    }
  }

  if (!resolvedEntry) {
    return {
      ok: false,
      issue: {
        code: 'SHEET_LIMIT_MISSING',
        severity: 'BLOCKED',
        message: `No sheet limit entry found for ${layerSpec.sheetId ?? layerSpec.materialId ?? 'curved layer'} in workshopStandards.sheetLimits.`,
        anchor: anchorBase,
      },
    };
  }

  const [sheetId, sheet] = resolvedEntry;
  if (sheet.bendable === false) {
    return {
      ok: false,
      issue: {
        code: 'MATERIAL_NOT_BENDABLE',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} is marked non-bendable (bendable: false).`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  if (
    sheet.bendDirection !== undefined &&
    sheet.bendDirection !== 'BOTH' &&
    layerSpec.curvatureDirection !== undefined &&
    sheet.bendDirection !== layerSpec.curvatureDirection
  ) {
    return {
      ok: false,
      issue: {
        code: 'BEND_DIRECTION_INCOMPATIBLE',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} bendDirection (${sheet.bendDirection}) is incompatible with ${layerSpec.curvatureDirection} curvature.`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  const grain = layerSpec.grainDirection ?? 'NONE';
  const allowedGrain = sheet.allowedGrain ?? 'ANY';
  const partHeight = layerSpec.partHeightMm;

  let spanAxisMm: number;
  let crossAxisMm: number;

  if (grain === 'LENGTHWISE') {
    if (allowedGrain !== 'ANY' && allowedGrain !== 'LENGTHWISE') {
      return {
        ok: false,
        issue: {
          code: 'GRAIN_ORIENTATION_INCOMPATIBLE',
          severity: 'BLOCKED',
          message: `Layer requires LENGTHWISE grain, which conflicts with sheet ${sheetId} allowedGrain=${allowedGrain}.`,
          anchor: { ...anchorBase, field: 'grainDirection' },
        },
      };
    }
    spanAxisMm = sheet.widthMm;
    crossAxisMm = sheet.heightMm;
  } else if (grain === 'WIDTHWISE') {
    if (allowedGrain !== 'ANY' && allowedGrain !== 'WIDTHWISE') {
      return {
        ok: false,
        issue: {
          code: 'GRAIN_ORIENTATION_INCOMPATIBLE',
          severity: 'BLOCKED',
          message: `Layer requires WIDTHWISE grain, which conflicts with sheet ${sheetId} allowedGrain=${allowedGrain}.`,
          anchor: { ...anchorBase, field: 'grainDirection' },
        },
      };
    }
    spanAxisMm = sheet.heightMm;
    crossAxisMm = sheet.widthMm;
  } else {
    if (allowedGrain === 'LENGTHWISE') {
      spanAxisMm = sheet.widthMm;
      crossAxisMm = sheet.heightMm;
    } else if (allowedGrain === 'WIDTHWISE') {
      spanAxisMm = sheet.heightMm;
      crossAxisMm = sheet.widthMm;
    } else {
      const longAxis = Math.max(sheet.widthMm, sheet.heightMm);
      const shortAxis = Math.min(sheet.widthMm, sheet.heightMm);
      if (partHeight === undefined || partHeight <= shortAxis) {
        spanAxisMm = longAxis;
        crossAxisMm = shortAxis;
      } else if (partHeight <= longAxis) {
        spanAxisMm = shortAxis;
        crossAxisMm = longAxis;
      } else {
        return {
          ok: false,
          issue: {
            code: 'EXCEEDS_SHEET_LIMIT',
            severity: 'BLOCKED',
            message: `Layer height (${partHeight}mm) exceeds sheet ${sheetId} dimensions (${sheet.widthMm}x${sheet.heightMm}mm).`,
            anchor: { ...anchorBase, field: 'heightMm' },
          },
        };
      }
    }
  }

  if (partHeight !== undefined && partHeight > crossAxisMm) {
    return {
      ok: false,
      issue: {
        code: 'EXCEEDS_SHEET_LIMIT',
        severity: 'BLOCKED',
        message: `Layer height (${partHeight}mm) exceeds sheet ${sheetId} cross-axis (${crossAxisMm}mm) under grain orientation ${grain}.`,
        anchor: { ...anchorBase, field: 'heightMm' },
      },
    };
  }

  const trimStart = sheet.trimStartMm ?? sheet.trimMm ?? 0;
  const trimEnd = sheet.trimEndMm ?? sheet.trimMm ?? 0;
  const usefulSpanMm = sheet.usableSpanMm ?? (spanAxisMm - trimStart - trimEnd);
  if (!Number.isFinite(usefulSpanMm) || usefulSpanMm <= 0) {
    return {
      ok: false,
      issue: {
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} resolved to non-positive usable span (${usefulSpanMm}mm) after trim deduction.`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  return {
    ok: true,
    value: {
      sheetId,
      usefulSpanMm,
      crossSpanMm: crossAxisMm,
      allowedGrain,
    },
  };
}

export interface ResolvedCurveMethodLimit {
  method: ConcreteCurveMethod;
  allowed: boolean;
  bendable: boolean;
  minRadiusMm: number;
  maxRadiusMm?: number;
  maxThicknessMm?: number;
  allowedGrain: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' | 'ANY';
  costRank: number;
  source: 'material_method' | 'sheet_method' | 'material_base' | 'standards_default';
}

const BENDABLE_CURVE_METHODS = new Set<ConcreteCurveMethod>(['5+3', '3+3+3', 'Kerf 16+3']);

export function resolveMethodLimitsForMaterial(
  standards: WorkshopStandards | undefined,
  materialId?: string,
  sheetId?: string,
): Record<ConcreteCurveMethod, ResolvedCurveMethodLimit> {
  const effectiveStd = standards ?? initialWorkshopStandards();
  const fallbackDefaults = defaultCurveMethodLimits();
  const defaultMat = effectiveStd.materialLimits.default;
  const explicitMat = materialId ? effectiveStd.materialLimits[materialId] : undefined;
  const mat = explicitMat ?? defaultMat;

  const sheet =
    (sheetId ? effectiveStd.sheetLimits[sheetId] : undefined) ??
    (materialId
      ? Object.values(effectiveStd.sheetLimits).find(
          s => Array.isArray(s.materialIds) && s.materialIds.includes(materialId),
        )
      : undefined) ??
    effectiveStd.sheetLimits.default;

  const result = {} as Record<ConcreteCurveMethod, ResolvedCurveMethodLimit>;

  for (let idx = 0; idx < CONCRETE_CURVE_METHODS.length; idx++) {
    const method = CONCRETE_CURVE_METHODS[idx]!;
    const isBendingMethod = BENDABLE_CURVE_METHODS.has(method);
    const matMethod = mat?.methodLimits?.[method];
    const defaultMatMethod = defaultMat?.methodLimits?.[method];
    const sheetMethod = sheet?.methodLimits?.[method];
    const stdFallback = fallbackDefaults[method]!;

    let source: ResolvedCurveMethodLimit['source'] = 'standards_default';
    let minRadiusMm = stdFallback.minRadiusMm ?? 0;
    let maxRadiusMm = stdFallback.maxRadiusMm;
    let maxThicknessMm = stdFallback.maxThicknessMm;
    let allowed = stdFallback.allowed ?? true;
    let bendable = stdFallback.bendable ?? isBendingMethod;
    let allowedGrain: ResolvedCurveMethodLimit['allowedGrain'] = 'ANY';
    let costRank = stdFallback.costRank ?? idx + 1;

    if (explicitMat) {
      if (matMethod) {
        source = 'material_method';
        minRadiusMm = matMethod.minRadiusMm ?? (isBendingMethod ? explicitMat.minRadiusMm : (defaultMatMethod?.minRadiusMm ?? minRadiusMm));
        maxRadiusMm = matMethod.maxRadiusMm ?? maxRadiusMm;
        maxThicknessMm = matMethod.maxThicknessMm ?? maxThicknessMm;
        allowed = matMethod.allowed ?? (matMethod.bendable ?? true);
        bendable = matMethod.bendable ?? (isBendingMethod ? (explicitMat.bendable ?? true) : false);
        allowedGrain = matMethod.allowedGrain ?? explicitMat.allowedGrain ?? allowedGrain;
        costRank = matMethod.costRank ?? costRank;
      } else {
        source = 'material_base';
        if (isBendingMethod) {
          minRadiusMm = explicitMat.minRadiusMm;
          bendable = explicitMat.bendable ?? true;
          allowed = explicitMat.bendable !== false;
        } else {
          minRadiusMm = defaultMatMethod?.minRadiusMm ?? minRadiusMm;
          bendable = false;
          allowed = defaultMatMethod?.allowed ?? true;
        }
        allowedGrain = explicitMat.allowedGrain ?? allowedGrain;
      }
    } else if (defaultMat) {
      const dm = defaultMatMethod;
      if (dm) {
        source = 'material_method';
        minRadiusMm = dm.minRadiusMm ?? (isBendingMethod ? defaultMat.minRadiusMm : minRadiusMm);
        maxRadiusMm = dm.maxRadiusMm ?? maxRadiusMm;
        maxThicknessMm = dm.maxThicknessMm ?? maxThicknessMm;
        allowed = dm.allowed ?? true;
        bendable = dm.bendable ?? (isBendingMethod ? (defaultMat.bendable ?? true) : false);
        allowedGrain = dm.allowedGrain ?? defaultMat.allowedGrain ?? allowedGrain;
        costRank = dm.costRank ?? costRank;
      } else {
        source = 'material_base';
        if (isBendingMethod) {
          minRadiusMm = defaultMat.minRadiusMm;
          bendable = defaultMat.bendable ?? true;
          allowed = defaultMat.bendable !== false;
        }
        allowedGrain = defaultMat.allowedGrain ?? allowedGrain;
      }
    }

    if (sheet) {
      if (isBendingMethod && sheet.bendable === false) {
        bendable = false;
        allowed = false;
        source = 'sheet_method';
      }
      if (sheet.allowedGrain && sheet.allowedGrain !== 'ANY') {
        allowedGrain = sheet.allowedGrain;
      }
      if (sheetMethod) {
        source = 'sheet_method';
        if (sheetMethod.allowed === false) allowed = false;
        if (sheetMethod.bendable === false) {
          bendable = false;
          if (isBendingMethod) allowed = false;
        }
        if (sheetMethod.minRadiusMm !== undefined) {
          minRadiusMm = Math.max(minRadiusMm, sheetMethod.minRadiusMm);
        }
        if (sheetMethod.maxRadiusMm !== undefined) {
          maxRadiusMm = maxRadiusMm !== undefined
            ? Math.min(maxRadiusMm, sheetMethod.maxRadiusMm)
            : sheetMethod.maxRadiusMm;
        }
        if (sheetMethod.maxThicknessMm !== undefined) {
          maxThicknessMm = maxThicknessMm !== undefined
            ? Math.min(maxThicknessMm, sheetMethod.maxThicknessMm)
            : sheetMethod.maxThicknessMm;
        }
        if (sheetMethod.allowedGrain !== undefined) {
          allowedGrain = sheetMethod.allowedGrain;
        }
        if (sheetMethod.costRank !== undefined) {
          costRank = sheetMethod.costRank;
        }
      }
    }

    result[method] = {
      method,
      allowed,
      bendable,
      minRadiusMm,
      ...(maxRadiusMm !== undefined ? { maxRadiusMm } : {}),
      ...(maxThicknessMm !== undefined ? { maxThicknessMm } : {}),
      allowedGrain,
      costRank,
      source,
    };
  }

  return result;
}

export function isMethodFeasibleForRadius(
  limit: ResolvedCurveMethodLimit,
  radiusMm: number | null,
  thicknessMm?: number,
): boolean {
  if (!limit.allowed) return false;
  if (BENDABLE_CURVE_METHODS.has(limit.method) && !limit.bendable) return false;
  if (radiusMm !== null) {
    if (radiusMm < limit.minRadiusMm - 1e-6) return false;
    if (limit.maxRadiusMm !== undefined && radiusMm > limit.maxRadiusMm + 1e-6) return false;
  }
  if (
    thicknessMm !== undefined &&
    limit.maxThicknessMm !== undefined &&
    thicknessMm > limit.maxThicknessMm + 1e-6
  ) {
    return false;
  }
  return true;
}

export function listValidMethodsForRadius(
  standards: WorkshopStandards | undefined,
  radiusMm: number | null,
  thicknessMm?: number,
  materialId?: string,
  sheetId?: string,
): ConcreteCurveMethod[] {
  const limits = resolveMethodLimitsForMaterial(standards, materialId, sheetId);
  return CONCRETE_CURVE_METHODS
    .map(m => limits[m])
    .filter(l => isMethodFeasibleForRadius(l, radiusMm, thicknessMm))
    .sort((a, b) => a.costRank - b.costRank)
    .map(l => l.method);
}

export function selectAutoConstructionMethod(
  standards: WorkshopStandards | undefined,
  radiusMm: number | null,
  thicknessMm?: number,
  materialId?: string,
  sheetId?: string,
): ConcreteCurveMethod | null {
  const valid = listValidMethodsForRadius(standards, radiusMm, thicknessMm, materialId, sheetId);
  return valid[0] ?? null;
}
