import { z } from 'zod';
import { identifier, nonNegativeMm, positiveMm } from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import {
  type CurvatureDirection,
  type DevelopedSkinLayer,
  developCurveSkin,
  type KerfGroovePlan,
  type SegmentedFacetedPlan,
  type Skin,
  type SkinGrainDirection,
  skinSchema,
} from '../manufacturing/layer-development.js';
import { seamPolicySchema } from '../manufacturing/seam-placement.js';
import { faceCanvasSchema } from './face-canvas.js';

export type CurveInputMode = 'RADIUS_ANGLE' | 'CHORD_SAGITTA' | 'RADIUS_CHORD';
export type ArcChoice = 'MINOR' | 'MAJOR';

export interface CurveGeometryInput {
  mode: CurveInputMode;
  curvatureDirection: CurvatureDirection;
  finishedRadiusMm?: number;
  sweepDeg?: number;
  chordMm?: number;
  sagittaMm?: number;
  arcChoice?: ArcChoice;
}

export interface ResolvedCurveGeometryParams {
  mode: CurveInputMode;
  curvatureDirection: CurvatureDirection;
  finishedRadiusMm: number;
  sweepDeg: number;
  chordMm: number;
  sagittaMm: number;
  arcChoice: ArcChoice;
}

export function resolveCurveGeometryFromMode(
  input: CurveGeometryInput,
): { ok: true; value: ResolvedCurveGeometryParams } | { ok: false; issues: DfmIssue[] } {
  const curvatureDirection: CurvatureDirection = input.curvatureDirection ?? 'CONVEX';
  const mode = input.mode;

  if (mode === 'RADIUS_ANGLE') {
    const r = input.finishedRadiusMm;
    const sweepDeg = input.sweepDeg;
    if (
      typeof r !== 'number' || !Number.isFinite(r) || r <= 0 ||
      typeof sweepDeg !== 'number' || !Number.isFinite(sweepDeg) || sweepDeg <= 0 || sweepDeg > 360
    ) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_INVALID_SPEC',
          severity: 'BLOCKED',
          message: 'RADIUS_ANGLE mode requires positive finite finishedRadiusMm and sweepDeg in (0, 360].',
          anchor: { field: typeof r !== 'number' || !Number.isFinite(r) || r <= 0 ? 'finishedRadiusMm' : 'sweepDeg' },
        }],
      };
    }
    const theta = (sweepDeg * Math.PI) / 180;
    const chordMm = 2 * r * Math.sin(theta / 2);
    const sagittaMm = r * (1 - Math.cos(theta / 2));
    const arcChoice: ArcChoice = sweepDeg > 180 + 1e-9 ? 'MAJOR' : 'MINOR';
    return {
      ok: true,
      value: {
        mode,
        curvatureDirection,
        finishedRadiusMm: r,
        sweepDeg,
        chordMm,
        sagittaMm,
        arcChoice,
      },
    };
  }

  if (mode === 'CHORD_SAGITTA') {
    const c = input.chordMm;
    const s = input.sagittaMm;
    if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_INVALID_SPEC',
          severity: 'BLOCKED',
          message: 'CHORD_SAGITTA mode requires a positive finite chordMm.',
          anchor: { field: 'chordMm' },
        }],
      };
    }
    if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_INVALID_SPEC',
          severity: 'BLOCKED',
          message: 'CHORD_SAGITTA mode requires a positive finite sagittaMm (> 0).',
          anchor: { field: 'sagittaMm' },
        }],
      };
    }
    const finishedRadiusMm = (c * c) / (8 * s) + s / 2;
    const halfAngleRad = 2 * Math.atan2(2 * s, c);
    const sweepDeg = (2 * halfAngleRad * 180) / Math.PI;
    const arcChoice: ArcChoice = sweepDeg > 180 + 1e-9 ? 'MAJOR' : 'MINOR';
    return {
      ok: true,
      value: {
        mode,
        curvatureDirection,
        finishedRadiusMm,
        sweepDeg,
        chordMm: c,
        sagittaMm: s,
        arcChoice,
      },
    };
  }

  if (mode === 'RADIUS_CHORD') {
    const r = input.finishedRadiusMm;
    const c = input.chordMm;
    const arcChoice: ArcChoice = input.arcChoice ?? 'MINOR';
    if (typeof r !== 'number' || !Number.isFinite(r) || r <= 0) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_INVALID_SPEC',
          severity: 'BLOCKED',
          message: 'RADIUS_CHORD mode requires a positive finite finishedRadiusMm.',
          anchor: { field: 'finishedRadiusMm' },
        }],
      };
    }
    if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_INVALID_SPEC',
          severity: 'BLOCKED',
          message: 'RADIUS_CHORD mode requires a positive finite chordMm.',
          anchor: { field: 'chordMm' },
        }],
      };
    }
    if (c > 2 * r + 1e-6) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_CHORD_EXCEEDS_DIAMETER',
          severity: 'BLOCKED',
          message: `Chord (${c}mm) exceeds circle diameter (2R = ${2 * r}mm).`,
          anchor: { field: 'chordMm' },
        }],
      };
    }
    const ratio = Math.min(1, c / (2 * r));
    const halfMinor = Math.asin(ratio);
    const sweepDeg =
      arcChoice === 'MAJOR'
        ? 360 - (2 * halfMinor * 180) / Math.PI
        : (2 * halfMinor * 180) / Math.PI;
    const theta = (sweepDeg * Math.PI) / 180;
    const sagittaMm = r * (1 - Math.cos(theta / 2));
    return {
      ok: true,
      value: {
        mode,
        curvatureDirection,
        finishedRadiusMm: r,
        sweepDeg,
        chordMm: c,
        sagittaMm,
        arcChoice,
      },
    };
  }

  return {
    ok: false,
    issues: [{
      code: 'CURVE_INVALID_SPEC',
      severity: 'BLOCKED',
      message: `Unsupported curve geometry mode: ${String(mode)}.`,
      anchor: { field: 'mode' },
    }],
  };
}

const arcSchema = z.strictObject({
  geometryMode: z.enum(['RADIUS_ANGLE', 'CHORD_SAGITTA', 'RADIUS_CHORD']).optional(),
  finishedRadiusMm: positiveMm.optional(),
  curveStartMm: nonNegativeMm,
  curveEndMm: positiveMm,
  sweepDeg: z.number().positive().max(360).optional(),
  chordMm: z.number().optional(),
  sagittaMm: z.number().optional(),
  arcChoice: z.enum(['MINOR', 'MAJOR']).optional(),
  skin: skinSchema,
  curvatureDirection: z.enum(['CONCAVE', 'CONVEX']).optional(),
  totalPanelLengthMm: positiveMm.optional(),
  trimAllowanceStartMm: nonNegativeMm.optional(),
  trimAllowanceEndMm: nonNegativeMm.optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  layerMaterialIds: z.record(z.string(), identifier).optional(),
  layerSheetIds: z.record(z.string(), identifier).optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
}).superRefine((a, ctx) => {
  if (a.curveEndMm <= a.curveStartMm) {
    ctx.addIssue({
      code: 'custom',
      path: ['curveEndMm'],
      message: 'Arc end must follow start',
    });
  }
  const mode = a.geometryMode ?? 'RADIUS_ANGLE';
  if (mode === 'RADIUS_ANGLE') {
    if (a.finishedRadiusMm === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['finishedRadiusMm'],
        message: 'finishedRadiusMm is required in RADIUS_ANGLE mode',
      });
    }
    if (a.sweepDeg === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['sweepDeg'],
        message: 'sweepDeg is required in RADIUS_ANGLE mode',
      });
    }
  }
});

const common = {
  heightMm: positiveMm,
  arc: arcSchema,
  seams: seamPolicySchema,
  canvas: faceCanvasSchema.optional(),
  ribSpacingMm: positiveMm.optional(),
  studSpacingMm: positiveMm.optional(),
  generateSubstructure: z.boolean().optional(),
};
export const curveArchSpecSchema = z.union([
  z.strictObject({
    ...common, kind: z.enum(['SINGLE_EDGE', 'CONCAVE_ARCH', 'HALF_CYLINDER',
      'QUARTER_CYLINDER', 'VERTICAL_ARCH']),
  }),
  // A missing second arc means mirror the first one.
  z.strictObject({ ...common, kind: z.literal('DOUBLE_EDGE'), secondArc: arcSchema.optional() }),
]);
export type CurveArchSpec = z.infer<typeof curveArchSpecSchema>;

export interface CurvedRibSpec {
  ribId: string;
  zMm: number;
  outerRadiusMm: number;
  role: 'HIDDEN_SUBSTRUCTURE';
  sheetNestable: true;
  materialCostExempt: false;
  edgeBands: Record<string, never>;
  finish: 'RAW';
}

export interface VerticalSlottedStudSpec {
  studId: string;
  thetaRad: number;
  ribArcMm: number;
  arcPositionMm: number;
  widthMm: number;
  heightMm: number;
  role: 'HIDDEN_SUBSTRUCTURE';
  sheetNestable: true;
  materialCostExempt: false;
  layerArcPositionsMm: { layerIndex: number; arcPositionMm: number }[];
}

export interface CurveDevelopedLayer extends DevelopedSkinLayer {
  bookmatchGroup?: string;
  grainSequence?: number;
  materialId?: string;
  sheetId?: string;
  grainDirection?: SkinGrainDirection;
}

export interface SolvedCurveArcDetail {
  arcIndex: number;
  geometryMode?: CurveInputMode;
  method: Skin['method'];
  curvatureDirection: CurvatureDirection;
  finishedRadiusMm: number;
  sweepDeg: number;
  chordMm?: number;
  sagittaMm?: number;
  arcChoice?: ArcChoice;
  curveStartMm: number;
  curveEndMm: number;
  curveSpanMm: number;
  leadingStraightMm: number;
  trailingStraightMm: number;
  trimAllowanceStartMm?: number;
  trimAllowanceEndMm?: number;
  grainDirection?: SkinGrainDirection;
  layerMaterialIds?: Record<string, string>;
  layerSheetIds?: Record<string, string>;
  ribRadiusMm: number;
  ribArcLengthMm: number;
  layers: CurveDevelopedLayer[];
  kerf?: KerfGroovePlan;
  segmented?: SegmentedFacetedPlan;
  ribs: CurvedRibSpec[];
  studs: VerticalSlottedStudSpec[];
}

export interface SolvedCurveArchResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  kind: CurveArchSpec['kind'];
  heightMm: number;
  method: Skin['method'];
  curvatureDirection: CurvatureDirection;
  finishedRadiusMm: number;
  sweepDeg: number;
  ribRadiusMm: number;
  layers: CurveDevelopedLayer[];
  kerf?: KerfGroovePlan;
  segmented?: SegmentedFacetedPlan;
  ribs: CurvedRibSpec[];
  studs: VerticalSlottedStudSpec[];
  arcs: SolvedCurveArcDetail[];
}

export interface BlockedCurveArchResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  kind: CurveArchSpec['kind'];
  layers: [];
  ribs: [];
  studs: [];
  arcs: [];
}

export type CurveArchSolveResult = SolvedCurveArchResult | BlockedCurveArchResult;

export interface CurveArchSolveOptions {
  ribSpacingMm?: number;
  studSpacingMm?: number;
  standardStudWidthMm?: number;
  minEdgeBearingMm?: number;
  adhesiveMm?: number;
  veneerMm?: number;
  trimAllowanceMm?: number;
  trimAllowanceStartMm?: number;
  trimAllowanceEndMm?: number;
  arcOverrides?: Record<number, { adhesiveMm?: number; veneerMm?: number }>;
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;
const round6 = (v: number): number => Math.round((v + Number.EPSILON) * 1_000_000) / 1_000_000;

function blockedCurve(kind: CurveArchSpec['kind'], issues: DfmIssue[]): BlockedCurveArchResult {
  return {
    status: 'BLOCKED',
    issues,
    kind,
    layers: [],
    ribs: [],
    studs: [],
    arcs: [],
  };
}

function solveSingleArc(
  kind: CurveArchSpec['kind'],
  heightMm: number,
  arcIndex: number,
  arcInput: z.infer<typeof arcSchema>,
  ribSpacingMm: number,
  studSpacingMm: number,
  studWidthMm: number,
  generateSubstructure: boolean,
  options: CurveArchSolveOptions,
): { ok: true; detail: SolvedCurveArcDetail } | { ok: false; issues: DfmIssue[] } {
  const curvatureDirection: CurvatureDirection = arcInput.curvatureDirection ??
    (kind === 'CONCAVE_ARCH' ? 'CONCAVE' : 'CONVEX');

  const inputMode: CurveInputMode = arcInput.geometryMode ?? 'RADIUS_ANGLE';
  const resolvedGeom = resolveCurveGeometryFromMode({
    mode: inputMode,
    curvatureDirection,
    finishedRadiusMm: arcInput.finishedRadiusMm,
    sweepDeg: arcInput.sweepDeg,
    chordMm: arcInput.chordMm,
    sagittaMm: arcInput.sagittaMm,
    arcChoice: arcInput.arcChoice,
  });
  if (!resolvedGeom.ok) {
    return { ok: false, issues: resolvedGeom.issues };
  }
  const effectiveRadiusMm = resolvedGeom.value.finishedRadiusMm;
  const effectiveSweepDeg = resolvedGeom.value.sweepDeg;

  let rawLeadingStraightMm = 0;
  let rawTrailingStraightMm = 0;
  if (arcInput.totalPanelLengthMm !== undefined) {
    if (arcInput.totalPanelLengthMm < arcInput.curveEndMm) {
      return {
        ok: false,
        issues: [{
          code: 'CURVE_PANEL_LENGTH_TOO_SHORT',
          severity: 'BLOCKED',
          message: `totalPanelLengthMm (${arcInput.totalPanelLengthMm}mm) cannot be less than curveEndMm (${arcInput.curveEndMm}mm).`,
          anchor: { field: 'totalPanelLengthMm' },
        }],
      };
    }
    rawLeadingStraightMm = arcInput.curveStartMm;
    rawTrailingStraightMm = arcInput.totalPanelLengthMm - arcInput.curveEndMm;
  }

  const leadingStraightMm = round2(rawLeadingStraightMm);
  const trailingStraightMm = round2(rawTrailingStraightMm);
  const trimAllowanceStartMm =
    arcInput.trimAllowanceStartMm ?? options.trimAllowanceStartMm ?? options.trimAllowanceMm ?? 0;
  const trimAllowanceEndMm =
    arcInput.trimAllowanceEndMm ?? options.trimAllowanceEndMm ?? options.trimAllowanceMm ?? 0;

  const arcOverride = options.arcOverrides?.[arcIndex];
  const skinRes = developCurveSkin({
    finishedRadiusMm: effectiveRadiusMm,
    sweepDeg: effectiveSweepDeg,
    curvatureDirection,
    skin: arcInput.skin,
    adhesiveMm: arcOverride?.adhesiveMm ?? options.adhesiveMm ?? 0,
    veneerMm: arcOverride?.veneerMm ?? options.veneerMm ?? 0,
    trimAllowanceStartMm,
    trimAllowanceEndMm,
    straightStartMm: rawLeadingStraightMm,
    straightEndMm: rawTrailingStraightMm,
  });

  if (skinRes.status === 'BLOCKED') {
    return { ok: false, issues: skinRes.issues };
  }

  const layers: CurveDevelopedLayer[] = skinRes.layers.map(layer => {
    const matId = arcInput.layerMaterialIds?.[String(layer.layerIndex)];
    const shId = arcInput.layerSheetIds?.[String(layer.layerIndex)];
    return {
      ...layer,
      ...(arcInput.bookmatchGroup ? { bookmatchGroup: arcInput.bookmatchGroup } : {}),
      ...(arcInput.grainSequence !== undefined ? { grainSequence: arcInput.grainSequence + layer.layerIndex } : {}),
      ...(matId !== undefined ? { materialId: matId } : {}),
      ...(shId !== undefined ? { sheetId: shId } : {}),
      ...(arcInput.grainDirection !== undefined ? { grainDirection: arcInput.grainDirection } : {}),
    };
  });

  const thetaTotalRad = (effectiveSweepDeg * Math.PI) / 180;
  const ribArcLengthMm = round2(thetaTotalRad * skinRes.ribRadiusMm);

  const ribs: CurvedRibSpec[] = [];
  const studs: VerticalSlottedStudSpec[] = [];

  if (generateSubstructure) {
    const ribIntervals = Math.max(1, Math.ceil(heightMm / ribSpacingMm));
    for (let m = 0; m <= ribIntervals; m++) {
      ribs.push({
        ribId: `arc${arcIndex}-rib-${m}`,
        zMm: round2((m / ribIntervals) * heightMm),
        outerRadiusMm: skinRes.ribRadiusMm,
        role: 'HIDDEN_SUBSTRUCTURE',
        sheetNestable: true,
        materialCostExempt: false,
        edgeBands: {},
        finish: 'RAW',
      });
    }

    const arcPositions: number[] = [];
    let s = 0;
    while (s < ribArcLengthMm - 1e-3) {
      arcPositions.push(s);
      s += studSpacingMm;
    }
    if (arcPositions.length === 0 || ribArcLengthMm - arcPositions[arcPositions.length - 1]! > 1e-3) {
      arcPositions.push(ribArcLengthMm);
    }

    for (let j = 0; j < arcPositions.length; j++) {
      const posMm = round2(arcPositions[j]!);
      const thetaRad = posMm / skinRes.ribRadiusMm;
      studs.push({
        studId: `arc${arcIndex}-stud-${j}`,
        thetaRad: round6(thetaRad),
        ribArcMm: posMm,
        arcPositionMm: posMm,
        widthMm: studWidthMm,
        heightMm: round2(heightMm),
        role: 'HIDDEN_SUBSTRUCTURE',
        sheetNestable: true,
        materialCostExempt: false,
        layerArcPositionsMm: layers.map(l => ({
          layerIndex: l.layerIndex,
          arcPositionMm: round2(thetaRad * l.neutralAxisRadiusMm),
        })),
      });
    }
  }

  return {
    ok: true,
    detail: {
      arcIndex,
      ...(arcInput.geometryMode !== undefined ? { geometryMode: arcInput.geometryMode } : {}),
      method: skinRes.method,
      curvatureDirection,
      finishedRadiusMm: effectiveRadiusMm,
      sweepDeg: effectiveSweepDeg,
      ...(arcInput.geometryMode !== undefined
        ? {
            chordMm: round4(resolvedGeom.value.chordMm),
            sagittaMm: round4(resolvedGeom.value.sagittaMm),
            arcChoice: resolvedGeom.value.arcChoice,
          }
        : {}),
      curveStartMm: arcInput.curveStartMm,
      curveEndMm: arcInput.curveEndMm,
      curveSpanMm: round2(arcInput.curveEndMm - arcInput.curveStartMm),
      leadingStraightMm,
      trailingStraightMm,
      ...(trimAllowanceStartMm > 0 || arcInput.trimAllowanceStartMm !== undefined
        ? { trimAllowanceStartMm }
        : {}),
      ...(trimAllowanceEndMm > 0 || arcInput.trimAllowanceEndMm !== undefined
        ? { trimAllowanceEndMm }
        : {}),
      ...(arcInput.grainDirection !== undefined ? { grainDirection: arcInput.grainDirection } : {}),
      ...(arcInput.layerMaterialIds !== undefined ? { layerMaterialIds: arcInput.layerMaterialIds } : {}),
      ...(arcInput.layerSheetIds !== undefined ? { layerSheetIds: arcInput.layerSheetIds } : {}),
      ribRadiusMm: skinRes.ribRadiusMm,
      ribArcLengthMm,
      layers,
      ...(skinRes.kerf ? { kerf: skinRes.kerf } : {}),
      ...(skinRes.segmented ? { segmented: skinRes.segmented } : {}),
      ribs,
      studs,
    },
  };
}

/**
 * Solves all 6 Curve/Arch forms with neutral-axis skin layer developments,
 * horizontal curved ribs, and shared-angle vertical slotted studs.
 */
export function solveCurveArch(
  spec: CurveArchSpec,
  options: CurveArchSolveOptions = {},
): CurveArchSolveResult {
  const parsed = curveArchSpecSchema.safeParse(spec);
  if (!parsed.success) {
    return blockedCurve(spec?.kind ?? 'SINGLE_EDGE', [{
      code: 'CURVE_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid curve/arch specification.',
      anchor: { field: 'spec' },
    }]);
  }

  const valid = parsed.data;
  const ribSpacingMm = valid.ribSpacingMm ?? options.ribSpacingMm ?? 400;
  const studSpacingMm = valid.studSpacingMm ?? options.studSpacingMm ?? 220;
  const studWidthMm = options.standardStudWidthMm ?? 18;
  const generateSubstructure = valid.generateSubstructure ?? true;

  if (
    !Number.isFinite(ribSpacingMm) || ribSpacingMm <= 0 ||
    !Number.isFinite(studSpacingMm) || studSpacingMm <= 0 ||
    !Number.isFinite(studWidthMm) || studWidthMm <= 0
  ) {
    return blockedCurve(valid.kind, [{
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'ribSpacingMm, studSpacingMm, and standardStudWidthMm must be positive finite numbers.',
      anchor: { field: 'workshopStandards' },
    }]);
  }

  const arcInputs = valid.kind === 'DOUBLE_EDGE'
    ? [valid.arc, valid.secondArc ?? valid.arc]
    : [valid.arc];

  const arcs: SolvedCurveArcDetail[] = [];
  for (let i = 0; i < arcInputs.length; i++) {
    const solved = solveSingleArc(
      valid.kind,
      valid.heightMm,
      i,
      arcInputs[i]!,
      ribSpacingMm,
      studSpacingMm,
      studWidthMm,
      generateSubstructure,
      options,
    );
    if (!solved.ok) {
      return blockedCurve(valid.kind, solved.issues);
    }
    arcs.push(solved.detail);
  }

  const primary = arcs[0]!;
  return {
    status: 'OK',
    issues: [],
    kind: valid.kind,
    heightMm: round2(valid.heightMm),
    method: primary.method,
    curvatureDirection: primary.curvatureDirection,
    finishedRadiusMm: primary.finishedRadiusMm,
    sweepDeg: primary.sweepDeg,
    ribRadiusMm: primary.ribRadiusMm,
    layers: primary.layers,
    ...(primary.kerf ? { kerf: primary.kerf } : {}),
    ...(primary.segmented ? { segmented: primary.segmented } : {}),
    ribs: primary.ribs,
    studs: primary.studs,
    arcs,
  };
}
