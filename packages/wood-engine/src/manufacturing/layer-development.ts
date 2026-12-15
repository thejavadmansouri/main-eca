import { z } from 'zod';
import { nonNegativeMm, pointSchema, positiveMm } from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { MaterialRole, Thickness } from '../offcut-matching/index.js';
import { validatePositiveCutDimensionMm } from './cut-dimensions.js';

export const skinSchema = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('5+3') }),
  z.strictObject({ method: z.literal('3+3+3') }),
  z.strictObject({
    method: z.literal('Kerf 16+3'),
    remainingSkinMm: positiveMm.lt(16).optional(),
    kerfWidthMm: positiveMm.optional(),
  }),
  z.strictObject({
    method: z.literal('SEGMENTED_FACETED'),
    segmentCount: z.int().min(2),
    segmentThicknessMm: positiveMm,
    miterTrimAllowanceMm: nonNegativeMm.optional(),
    startEndBevelDeg: z.number().min(0).lt(90).optional(),
    endEndBevelDeg: z.number().min(0).lt(90).optional(),
    grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  }),
  z.strictObject({
    method: z.literal('SOLID_MACHINED'),
    thicknessMm: positiveMm.optional(),
    machiningAllowanceMm: nonNegativeMm.optional(),
  }),
  z.strictObject({
    method: z.literal('SOLID_LAMINATED'),
    thicknessMm: positiveMm.optional(),
    plyCount: z.int().min(1).optional(),
    plyThicknessMm: positiveMm.optional(),
  }),
]);
export type Skin = z.infer<typeof skinSchema>;
export const layerSchema = z.strictObject({
  thicknessMm: positiveMm, adhesiveMm: nonNegativeMm, veneerMm: nonNegativeMm,
});
export type Layer = z.infer<typeof layerSchema>;

type Point = z.infer<typeof pointSchema>;
export type CurvatureDirection = 'CONCAVE' | 'CONVEX';
export type SkinGrainDirection = 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

export interface DevelopedSkinLayer {
  layerIndex: number;
  role: MaterialRole;
  thicknessMm: number;
  neutralAxisRadiusMm: number;
  rawDevelopedArcMm?: number;
  developedArcMm: number;
  straightStartMm?: number;
  straightEndMm?: number;
  additionalStraightMm?: number;
  trimAllowanceStartMm?: number;
  trimAllowanceEndMm?: number;
  totalDevelopedLengthMm: number;
  rawCutLengthMm?: number;
  cutLengthMm: number;
}

export interface KerfGroovePlan {
  grooveDepthMm: number;
  kerfWidthMm: number;
  groovePitchMm: number;
  grooveCount: number;
  grooveXCoordsMm: number[];
  remainingSkinMm: number;
}

export interface SegmentedStaveSpec {
  staveIndex: number;
  partKey: string;
  assemblySequenceIndex: number;
  rawOuterStaveWidthMm?: number;
  rawInnerStaveWidthMm?: number;
  outerStaveWidthMm: number;
  innerStaveWidthMm: number;
  rawCutBlankWidthMm: number;
  leftBevelDeg: number;
  rightBevelDeg: number;
  grainDirection: SkinGrainDirection;
}

export interface SegmentedFacetedPlan {
  segmentCount: number;
  segmentThicknessMm: number;
  miterAngleDeg: number;
  outerStaveWidthMm: number;
  innerStaveWidthMm: number;
  miterTrimAllowanceMm?: number;
  staves: SegmentedStaveSpec[];
  vertices: Point[];
}

export interface AdditionalCurveArcInput {
  finishedRadiusMm: number;
  sweepDeg: number;
  curvatureDirection?: CurvatureDirection;
}

export interface SkinDevelopmentInput {
  finishedRadiusMm: number;
  sweepDeg: number;
  curvatureDirection: CurvatureDirection;
  skin: Skin;
  adhesiveMm?: number;
  veneerMm?: number;
  trimAllowanceMm?: number;
  trimAllowanceStartMm?: number;
  trimAllowanceEndMm?: number;
  straightTangentMm?: number;
  straightStartMm?: number;
  straightEndMm?: number;
  additionalStraightMm?: number;
  additionalArcs?: readonly AdditionalCurveArcInput[];
}

export interface SolvedSkinDevelopment {
  status: 'OK';
  issues: [];
  method: Skin['method'];
  curvatureDirection: CurvatureDirection;
  finishedRadiusMm: number;
  sweepDeg: number;
  ribRadiusMm: number;
  layers: DevelopedSkinLayer[];
  kerf?: KerfGroovePlan;
  segmented?: SegmentedFacetedPlan;
}

export interface BlockedSkinDevelopment {
  status: 'BLOCKED';
  issues: DfmIssue[];
  method: Skin['method'];
  layers: [];
}

export type SkinDevelopmentResult = SolvedSkinDevelopment | BlockedSkinDevelopment;

export interface SlotCouplingInput {
  jointId: string;
  partId: string;
  allocatedMaterialId: string;
  allocatedOffcutId?: string;
  thickness: Thickness;
  slotClearanceMm?: number;
  requireCaliperVerified?: boolean;
}

export interface SlotCouplingRecord {
  jointId: string;
  partId: string;
  allocatedMaterialId: string;
  allocatedOffcutId?: string;
  thicknessStatus: Thickness['measurementStatus'];
  nominalThicknessMm: number | null;
  measuredThicknessMm: number | null;
  slotClearanceMm: number;
  computedSlotWidthMm: number | null;
  state: 'VALID' | 'REVALIDATION_REQUIRED';
}

export interface SlotCouplingResult {
  coupling: SlotCouplingRecord;
  issues: DfmIssue[];
}

export interface SlotAllocationUpdate {
  jointId?: string;
  partId?: string;
  allocatedMaterialId: string;
  allocatedOffcutId?: string;
  thickness: Thickness;
  slotClearanceMm?: number;
}

export interface SlotRevalidationResult {
  slotCouplings: SlotCouplingRecord[];
  invalidatedJointIds: string[];
  issues: DfmIssue[];
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function blockedSkin(method: Skin['method'], issue: DfmIssue): BlockedSkinDevelopment {
  return { status: 'BLOCKED', issues: [issue], method, layers: [] };
}

function makeLayer(
  layerIndex: number,
  role: MaterialRole,
  thicknessMm: number,
  neutralAxisRadiusMm: number,
  thetaRad: number,
  straightStartMm: number,
  straightEndMm: number,
  trimAllowanceStartMm: number,
  trimAllowanceEndMm: number,
  extraArcMm = 0,
  extraStraightMm = 0,
): DevelopedSkinLayer {
  const rawDevelopedArcMm = thetaRad * neutralAxisRadiusMm + extraArcMm;
  const developedArcMm = round2(rawDevelopedArcMm);
  const totalDevelopedLengthMm = round2(
    rawDevelopedArcMm + straightStartMm + straightEndMm + extraStraightMm,
  );
  const rawCutLengthMm =
    rawDevelopedArcMm +
    straightStartMm +
    straightEndMm +
    extraStraightMm +
    trimAllowanceStartMm +
    trimAllowanceEndMm;
  const cutLengthMm = round2(rawCutLengthMm);
  return {
    layerIndex,
    role,
    thicknessMm,
    neutralAxisRadiusMm: round4(neutralAxisRadiusMm),
    rawDevelopedArcMm,
    developedArcMm,
    straightStartMm,
    straightEndMm,
    ...(extraStraightMm > 0 ? { additionalStraightMm: extraStraightMm } : {}),
    trimAllowanceStartMm,
    trimAllowanceEndMm,
    totalDevelopedLengthMm,
    rawCutLengthMm,
    cutLengthMm,
  };
}

function computeAdditionalArcMm(
  additionalArcs: readonly AdditionalCurveArcInput[] | undefined,
  offsetFromFinishedFn: (dir: CurvatureDirection) => number,
): number {
  if (!additionalArcs || additionalArcs.length === 0) return 0;
  let sum = 0;
  for (const arc of additionalArcs) {
    const rad = (arc.sweepDeg * Math.PI) / 180;
    const dir = arc.curvatureDirection ?? 'CONVEX';
    const r = Math.max(0.5, arc.finishedRadiusMm + offsetFromFinishedFn(dir));
    sum += rad * r;
  }
  return sum;
}

/**
 * Independent neutral-axis skin development for all manufacturing formulations:
 * `5+3`, `3+3+3`, `Kerf 16+3`, `SEGMENTED_FACETED`, `SOLID_MACHINED`, and `SOLID_LAMINATED`.
 */
export function developCurveSkin(input: SkinDevelopmentInput): SkinDevelopmentResult {
  const {
    finishedRadiusMm,
    sweepDeg,
    curvatureDirection,
    skin,
    adhesiveMm = 0,
    veneerMm = 0,
    trimAllowanceMm = 0,
    straightTangentMm = 0,
    additionalStraightMm = 0,
    additionalArcs,
  } = input;

  const hasExplicitStartEnd =
    input.straightStartMm !== undefined || input.straightEndMm !== undefined;
  const straightStartMm = hasExplicitStartEnd ? (input.straightStartMm ?? 0) : straightTangentMm;
  const straightEndMm = hasExplicitStartEnd ? (input.straightEndMm ?? 0) : 0;
  const trimAllowanceStartMm = input.trimAllowanceStartMm ?? trimAllowanceMm;
  const trimAllowanceEndMm = input.trimAllowanceEndMm ?? trimAllowanceMm;

  if (
    !Number.isFinite(finishedRadiusMm) || finishedRadiusMm <= 0 ||
    !Number.isFinite(sweepDeg) || sweepDeg <= 0 || sweepDeg > 360 ||
    !Number.isFinite(straightStartMm) || straightStartMm < 0 ||
    !Number.isFinite(straightEndMm) || straightEndMm < 0 ||
    !Number.isFinite(straightTangentMm) || straightTangentMm < 0 ||
    !Number.isFinite(additionalStraightMm) || additionalStraightMm < 0
  ) {
    return blockedSkin(skin.method, {
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'Curve skin inputs must be finite valid dimensions.',
      anchor: { field: 'arc' },
    });
  }

  for (const addArc of additionalArcs ?? []) {
    if (
      !Number.isFinite(addArc.finishedRadiusMm) || addArc.finishedRadiusMm <= 0 ||
      !Number.isFinite(addArc.sweepDeg) || addArc.sweepDeg <= 0 || addArc.sweepDeg > 360
    ) {
      return blockedSkin(skin.method, {
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: 'Additional curve arc inputs must have positive finite radius and sweepDeg in (0, 360].',
        anchor: { field: 'additionalArcs' },
      });
    }
  }

  if (
    !Number.isFinite(adhesiveMm) || adhesiveMm < 0 ||
    !Number.isFinite(veneerMm) || veneerMm < 0 ||
    !Number.isFinite(trimAllowanceMm) || trimAllowanceMm < 0 ||
    !Number.isFinite(trimAllowanceStartMm) || trimAllowanceStartMm < 0 ||
    !Number.isFinite(trimAllowanceEndMm) || trimAllowanceEndMm < 0
  ) {
    return blockedSkin(skin.method, {
      code: 'INVALID_ALLOWANCE',
      severity: 'BLOCKED',
      message: 'Curve skin adhesive, veneer, and trim allowances must be finite non-negative numbers.',
      anchor: { field: 'trimAllowanceMm' },
    });
  }

  const parsedSkin = skinSchema.safeParse(skin);
  if (!parsedSkin.success) {
    return blockedSkin(skin.method, {
      code: 'INVALID_SKIN_SPEC',
      severity: 'BLOCKED',
      message: parsedSkin.error.issues[0]?.message ?? 'Invalid skin formulation.',
      anchor: { field: 'skin' },
    });
  }

  const validSkin = parsedSkin.data;
  const thetaRad = (sweepDeg * Math.PI) / 180;
  const sign = curvatureDirection === 'CONCAVE' ? 1 : -1;

  if (validSkin.method === '5+3') {
    const r0 = finishedRadiusMm + sign * (veneerMm + 1.5);
    const r1 = finishedRadiusMm + sign * (veneerMm + 3 + adhesiveMm + 2.5);
    const ribRadiusMm = finishedRadiusMm + sign * (veneerMm + 3 + adhesiveMm + 5);

    if (r0 <= 0 || r1 <= 0 || ribRadiusMm <= 0) {
      return blockedSkin('5+3', {
        code: 'RADIUS_BELOW_SKIN_STACK',
        severity: 'BLOCKED',
        message: 'Finished radius is too small for the 5+3 skin stack and supporting rib.',
        anchor: { field: 'finishedRadiusMm' },
      });
    }

    const extra0 = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 1.5),
    );
    const extra1 = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 3 + adhesiveMm + 2.5),
    );

    return {
      status: 'OK',
      issues: [],
      method: '5+3',
      curvatureDirection,
      finishedRadiusMm,
      sweepDeg,
      ribRadiusMm: round4(ribRadiusMm),
      layers: [
        makeLayer(0, 'VISIBLE_FACADE', 3, r0, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extra0, additionalStraightMm),
        makeLayer(1, 'LAMINATION_CORE', 5, r1, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extra1, additionalStraightMm),
      ],
    };
  }

  if (validSkin.method === '3+3+3') {
    const r0 = finishedRadiusMm + sign * (veneerMm + 1.5);
    const r1 = finishedRadiusMm + sign * (veneerMm + 3 + adhesiveMm + 1.5);
    const r2 = finishedRadiusMm + sign * (veneerMm + 6 + 2 * adhesiveMm + 1.5);
    const ribRadiusMm = finishedRadiusMm + sign * (veneerMm + 9 + 2 * adhesiveMm);

    if (r0 <= 0 || r1 <= 0 || r2 <= 0 || ribRadiusMm <= 0) {
      return blockedSkin('3+3+3', {
        code: 'RADIUS_BELOW_SKIN_STACK',
        severity: 'BLOCKED',
        message: 'Finished radius is too small for the 3+3+3 skin stack and supporting rib.',
        anchor: { field: 'finishedRadiusMm' },
      });
    }

    const extra0 = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 1.5),
    );
    const extra1 = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 3 + adhesiveMm + 1.5),
    );
    const extra2 = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 6 + 2 * adhesiveMm + 1.5),
    );

    return {
      status: 'OK',
      issues: [],
      method: '3+3+3',
      curvatureDirection,
      finishedRadiusMm,
      sweepDeg,
      ribRadiusMm: round4(ribRadiusMm),
      layers: [
        makeLayer(0, 'VISIBLE_FACADE', 3, r0, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extra0, additionalStraightMm),
        makeLayer(1, 'LAMINATION_CORE', 3, r1, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extra1, additionalStraightMm),
        makeLayer(2, 'LAMINATION_CORE', 3, r2, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extra2, additionalStraightMm),
      ],
    };
  }

  if (validSkin.method === 'Kerf 16+3') {
    const remainingSkinMm = validSkin.remainingSkinMm ?? 1.5;
    const kerfWidthMm = validSkin.kerfWidthMm ?? 3.2;
    const grooveDepthMm = 16 - remainingSkinMm;

    const rSkin = finishedRadiusMm + sign * (veneerMm + 1.5);
    const rCoreSkin = finishedRadiusMm + sign * (veneerMm + 3 + adhesiveMm);
    const rCore = rCoreSkin + sign * (remainingSkinMm / 2);
    const ribRadiusMm = finishedRadiusMm + sign * (veneerMm + 3 + adhesiveMm + 16);

    if (rSkin <= 0 || rCore <= 0 || ribRadiusMm <= 0) {
      return blockedSkin('Kerf 16+3', {
        code: 'RADIUS_BELOW_SKIN_STACK',
        severity: 'BLOCKED',
        message: 'Finished radius is too small for the Kerf 16+3 stack and supporting rib.',
        anchor: { field: 'finishedRadiusMm' },
      });
    }

    const deltaAlphaKerf = kerfWidthMm / grooveDepthMm;
    const grooveCount = Math.max(2, Math.ceil(thetaRad / deltaAlphaKerf));
    const coreArcMm = thetaRad * rCore;
    const groovePitchMm = coreArcMm / grooveCount;

    if (groovePitchMm <= kerfWidthMm) {
      return blockedSkin('Kerf 16+3', {
        code: 'KERF_PITCH_TOO_TIGHT',
        severity: 'BLOCKED',
        message: `Kerf groove pitch (${round2(groovePitchMm)}mm) must exceed kerf blade width (${kerfWidthMm}mm).`,
        anchor: { field: 'finishedRadiusMm' },
      });
    }

    const grooveXCoordsMm: number[] = [];
    for (let k = 0; k < grooveCount; k++) {
      grooveXCoordsMm.push(round4((k + 0.5) * groovePitchMm));
    }

    const extraSkin = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 1.5),
    );
    const extraCore = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + 3 + adhesiveMm + remainingSkinMm / 2),
    );

    return {
      status: 'OK',
      issues: [],
      method: 'Kerf 16+3',
      curvatureDirection,
      finishedRadiusMm,
      sweepDeg,
      ribRadiusMm: round4(ribRadiusMm),
      layers: [
        makeLayer(0, 'VISIBLE_FACADE', 3, rSkin, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extraSkin, additionalStraightMm),
        makeLayer(1, 'LAMINATION_CORE', 16, rCore, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm, extraCore, additionalStraightMm),
      ],
      kerf: {
        grooveDepthMm: round4(grooveDepthMm),
        kerfWidthMm,
        groovePitchMm: round4(groovePitchMm),
        grooveCount,
        grooveXCoordsMm,
        remainingSkinMm,
      },
    };
  }

  if (validSkin.method === 'SOLID_MACHINED') {
    const thick = validSkin.thicknessMm ?? 18;
    const machiningAllowance = validSkin.machiningAllowanceMm ?? 0;
    const neutralAxisRadiusMm = Math.max(0.5, finishedRadiusMm + sign * (veneerMm + thick / 2));
    const ribRadiusMm = Math.max(0.5, finishedRadiusMm + sign * (veneerMm + thick));
    const extraArc = computeAdditionalArcMm(
      additionalArcs,
      dir => (dir === 'CONCAVE' ? 1 : -1) * (veneerMm + thick / 2),
    );
    return {
      status: 'OK',
      issues: [],
      method: 'SOLID_MACHINED',
      curvatureDirection,
      finishedRadiusMm,
      sweepDeg,
      ribRadiusMm: round4(ribRadiusMm),
      layers: [
        makeLayer(
          0,
          'VISIBLE_FACADE',
          round4(thick),
          neutralAxisRadiusMm,
          thetaRad,
          straightStartMm,
          straightEndMm,
          trimAllowanceStartMm + machiningAllowance,
          trimAllowanceEndMm + machiningAllowance,
          extraArc,
          additionalStraightMm,
        ),
      ],
    };
  }

  if (validSkin.method === 'SOLID_LAMINATED') {
    const totalThick = validSkin.thicknessMm ?? 18;
    const plyCount = validSkin.plyCount ?? Math.max(1, Math.round(totalThick / (validSkin.plyThicknessMm ?? 6)));
    const plyThick = round4(validSkin.plyThicknessMm ?? totalThick / plyCount);
    const layers: DevelopedSkinLayer[] = [];
    for (let i = 0; i < plyCount; i++) {
      const centerOffset = veneerMm + i * (plyThick + adhesiveMm) + plyThick / 2;
      const rPly = Math.max(0.5, finishedRadiusMm + sign * centerOffset);
      const extraArc = computeAdditionalArcMm(
        additionalArcs,
        dir => (dir === 'CONCAVE' ? 1 : -1) * centerOffset,
      );
      layers.push(
        makeLayer(
          i,
          i === 0 ? 'VISIBLE_FACADE' : 'LAMINATION_CORE',
          plyThick,
          rPly,
          thetaRad,
          straightStartMm,
          straightEndMm,
          trimAllowanceStartMm,
          trimAllowanceEndMm,
          extraArc,
          additionalStraightMm,
        ),
      );
    }
    const ribRadiusMm = Math.max(
      0.5,
      finishedRadiusMm + sign * (veneerMm + plyCount * plyThick + Math.max(0, plyCount - 1) * adhesiveMm),
    );
    return {
      status: 'OK',
      issues: [],
      method: 'SOLID_LAMINATED',
      curvatureDirection,
      finishedRadiusMm,
      sweepDeg,
      ribRadiusMm: round4(ribRadiusMm),
      layers,
    };
  }

  // SEGMENTED_FACETED
  const { segmentCount, segmentThicknessMm } = validSkin;
  const deltaThetaRad = thetaRad / segmentCount;
  const miterAngleDeg = round4(sweepDeg / segmentCount / 2);
  const tanHalf = Math.tan(deltaThetaRad / 2);
  const cosHalf = Math.cos(deltaThetaRad / 2);

  let rOuter: number;
  let rInner: number;
  let rRef: number;

  if (curvatureDirection === 'CONVEX') {
    rOuter = finishedRadiusMm - veneerMm;
    rInner = rOuter - segmentThicknessMm;
    rRef = rOuter;
  } else {
    rInner = finishedRadiusMm + veneerMm;
    rOuter = rInner + segmentThicknessMm;
    rRef = rInner;
  }

  if (rInner <= 0 || rOuter <= 0) {
    return blockedSkin('SEGMENTED_FACETED', {
      code: 'RADIUS_BELOW_SKIN_STACK',
      severity: 'BLOCKED',
      message: 'Finished radius is too small for segmented faceted stave thickness.',
      anchor: { field: 'finishedRadiusMm' },
    });
  }

  const ribRadiusMm = curvatureDirection === 'CONVEX' ? rInner : rOuter;
  const rawOuterStaveWidthMm = 2 * rOuter * tanHalf;
  const rawInnerStaveWidthMm = 2 * rInner * tanHalf;
  const outerStaveWidthMm = round2(rawOuterStaveWidthMm);
  const innerStaveWidthMm = round2(rawInnerStaveWidthMm);
  const miterTrimAllowanceMm = validSkin.miterTrimAllowanceMm ?? 0;
  const rawCutBlankCheck = validatePositiveCutDimensionMm(
    Math.max(rawOuterStaveWidthMm, rawInnerStaveWidthMm) + miterTrimAllowanceMm,
    'rawCutBlankWidthMm',
  );
  if (!rawCutBlankCheck.ok) {
    return blockedSkin('SEGMENTED_FACETED', rawCutBlankCheck.issue);
  }
  const rawCutBlankWidthMm = rawCutBlankCheck.valueMm;

  const isClosedCircle = Math.abs(sweepDeg - 360) <= 1e-6;
  const grainDirection: SkinGrainDirection = validSkin.grainDirection ?? 'NONE';
  const staves: SegmentedStaveSpec[] = [];
  for (let staveIndex = 0; staveIndex < segmentCount; staveIndex++) {
    const leftBevelDeg = isClosedCircle
      ? (staveIndex === 0 ? (validSkin.startEndBevelDeg ?? miterAngleDeg) : miterAngleDeg)
      : (staveIndex === 0 ? (validSkin.startEndBevelDeg ?? 0) : miterAngleDeg);
    const rightBevelDeg = isClosedCircle
      ? (staveIndex === segmentCount - 1 ? (validSkin.endEndBevelDeg ?? miterAngleDeg) : miterAngleDeg)
      : (staveIndex === segmentCount - 1 ? (validSkin.endEndBevelDeg ?? 0) : miterAngleDeg);

    staves.push({
      staveIndex,
      partKey: `stave-${staveIndex}`,
      assemblySequenceIndex: staveIndex,
      rawOuterStaveWidthMm,
      rawInnerStaveWidthMm,
      outerStaveWidthMm,
      innerStaveWidthMm,
      rawCutBlankWidthMm,
      leftBevelDeg,
      rightBevelDeg,
      grainDirection,
    });
  }

  const neutralRadiusMm = (rOuter + rInner) / 2;

  const cornerRadius = rRef / cosHalf;
  const vertices: Point[] = [];
  for (let k = 0; k <= segmentCount; k++) {
    const phi = k * deltaThetaRad;
    vertices.push({
      xMm: round4(cornerRadius * Math.cos(phi)),
      yMm: round4(cornerRadius * Math.sin(phi)),
    });
  }

  return {
    status: 'OK',
    issues: [],
    method: 'SEGMENTED_FACETED',
    curvatureDirection,
    finishedRadiusMm,
    sweepDeg,
    ribRadiusMm: round4(ribRadiusMm),
    layers: [
      makeLayer(0, 'VISIBLE_FACADE', segmentThicknessMm, neutralRadiusMm, thetaRad, straightStartMm, straightEndMm, trimAllowanceStartMm, trimAllowanceEndMm),
    ],
    segmented: {
      segmentCount,
      segmentThicknessMm,
      miterAngleDeg,
      outerStaveWidthMm,
      innerStaveWidthMm,
      ...(validSkin.miterTrimAllowanceMm !== undefined ? { miterTrimAllowanceMm } : {}),
      staves,
      vertices,
    },
  };
}

/**
 * Computes a CNC slot coupling from an allocated material/offcut thickness record.
 * Precision CNC slots require CALIPER_VERIFIED thickness (`measuredThicknessMm + slotClearanceMm`).
 */
export function computeSlotCoupling(input: SlotCouplingInput): SlotCouplingResult {
  const slotClearanceMm = input.slotClearanceMm ?? 0.3;
  const { thickness } = input;

  if (thickness.measurementStatus === 'CALIPER_VERIFIED') {
    const computedSlotWidthMm = round2(thickness.measuredThicknessMm + slotClearanceMm);
    return {
      coupling: {
        jointId: input.jointId,
        partId: input.partId,
        allocatedMaterialId: input.allocatedMaterialId,
        ...(input.allocatedOffcutId ? { allocatedOffcutId: input.allocatedOffcutId } : {}),
        thicknessStatus: thickness.measurementStatus,
        nominalThicknessMm: thickness.nominalThicknessMm,
        measuredThicknessMm: thickness.measuredThicknessMm,
        slotClearanceMm,
        computedSlotWidthMm,
        state: 'VALID',
      },
      issues: [],
    };
  }

  const isBlocked = thickness.measurementStatus === 'UNVERIFIED' || input.requireCaliperVerified === true;
  return {
    coupling: {
      jointId: input.jointId,
      partId: input.partId,
      allocatedMaterialId: input.allocatedMaterialId,
      ...(input.allocatedOffcutId ? { allocatedOffcutId: input.allocatedOffcutId } : {}),
      thicknessStatus: thickness.measurementStatus,
      nominalThicknessMm: thickness.nominalThicknessMm,
      measuredThicknessMm: thickness.measuredThicknessMm,
      slotClearanceMm,
      computedSlotWidthMm: null,
      state: 'REVALIDATION_REQUIRED',
    },
    issues: [{
      code: 'SLOT_THICKNESS_UNVERIFIED',
      severity: isBlocked ? 'BLOCKED' : 'WARNING',
      message: `CNC slot ${input.jointId} requires caliper-verified thickness (got ${thickness.measurementStatus}).`,
      anchor: { partId: input.partId, field: 'thickness' },
      suggestedFix: { action: 'measure', field: 'measuredThicknessMm' },
    }],
  };
}

/**
 * Compares existing post-approval slot couplings against updated material/offcut allocations.
 * Any material, offcut, or measured-thickness change invalidates the coupled CNC slot (`REVALIDATION_REQUIRED`).
 */
export function revalidateSlotCouplings(
  slotCouplings: readonly SlotCouplingRecord[],
  updatedAllocations: readonly SlotAllocationUpdate[],
): SlotRevalidationResult {
  const nextCouplings: SlotCouplingRecord[] = [];
  const invalidatedJointIds: string[] = [];
  const issues: DfmIssue[] = [];

  for (const existing of slotCouplings) {
    const update = updatedAllocations.find(u =>
      (u.jointId !== undefined && u.jointId === existing.jointId) ||
      (u.jointId === undefined && u.partId !== undefined && u.partId === existing.partId),
    );

    if (!update) {
      nextCouplings.push({ ...existing });
      continue;
    }

    const materialChanged = update.allocatedMaterialId !== existing.allocatedMaterialId;
    const offcutChanged = (update.allocatedOffcutId ?? undefined) !== (existing.allocatedOffcutId ?? undefined);
    const statusChanged = update.thickness.measurementStatus !== existing.thicknessStatus;
    const measuredChanged = update.thickness.measuredThicknessMm !== existing.measuredThicknessMm;
    const clearance = update.slotClearanceMm ?? existing.slotClearanceMm;
    const clearanceChanged = clearance !== existing.slotClearanceMm;

    if (!materialChanged && !offcutChanged && !statusChanged && !measuredChanged && !clearanceChanged) {
      nextCouplings.push({ ...existing });
      continue;
    }

    invalidatedJointIds.push(existing.jointId);
    const newMeasured = update.thickness.measuredThicknessMm;
    const recomputedWidth = update.thickness.measurementStatus === 'CALIPER_VERIFIED' && newMeasured !== null
      ? round2(newMeasured + clearance)
      : null;

    nextCouplings.push({
      jointId: existing.jointId,
      partId: existing.partId,
      allocatedMaterialId: update.allocatedMaterialId,
      ...(update.allocatedOffcutId ? { allocatedOffcutId: update.allocatedOffcutId } : {}),
      thicknessStatus: update.thickness.measurementStatus,
      nominalThicknessMm: update.thickness.nominalThicknessMm,
      measuredThicknessMm: newMeasured,
      slotClearanceMm: clearance,
      computedSlotWidthMm: recomputedWidth,
      state: 'REVALIDATION_REQUIRED',
    });

    issues.push({
      code: 'SLOT_REVALIDATION_REQUIRED',
      severity: 'BLOCKED',
      message: `Allocated material/thickness for slot ${existing.jointId} changed after approval; CNC slot revalidation required.`,
      anchor: { partId: existing.partId, field: 'slotCouplings' },
      suggestedFix: { action: 'revalidate', field: 'slotCouplings', value: existing.jointId },
    });
  }

  return {
    slotCouplings: nextCouplings,
    invalidatedJointIds,
    issues,
  };
}
