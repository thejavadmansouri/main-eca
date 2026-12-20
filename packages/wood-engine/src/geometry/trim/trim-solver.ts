import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import type { MaterialRole } from '../../offcut-matching/index.js';
import { solveDoubling, type SolvedDoublingResult } from '../../manufacturing/doubling.js';
import type { WorkshopStandards } from '../../workshop-standards/index.js';
import {
  buildTrimCrossSection2D,
  MOLDER_CUTTERHEAD_CATALOG,
  TRIM_BODY_PROFILES,
  TRIM_TOP_CAP_PROFILES,
  type TrimCrossSection2D,
} from './trim-profiles.js';
import {
  type LinearTrimSpec,
  type LinearTrimSpecInput,
  linearTrimSpecSchema,
  type TrimCoatingMode,
  type TrimEdgeCut,
  type TrimStickPolicy,
} from './trim-schema.js';

export interface SolvedTrimStick {
  stickIndex: number;
  stickKey: string;
  label: string;
  finishedLengthMm: number;
  cutLengthMm: number;
  leftEnd: TrimEdgeCut;
  rightEnd: TrimEdgeCut;
  isInternalSeamLeft: boolean;
  isInternalSeamRight: boolean;
  quantity: number;
}

export interface SolvedTrimSheetPart {
  partKey: string;
  stickKey: string;
  stickIndex: number;
  subRole: 'BODY' | 'TOP_CAP' | 'BACKER' | 'UNDER_CROWN' | 'COVER_PANEL' | 'FRONT_RETURN';
  label: string;
  materialRole: MaterialRole;
  finishedLengthMm: number;
  finishedWidthMm: number;
  rawCutLengthMm: number;
  rawCutWidthMm: number;
  thicknessMm: number;
  materialId: string;
  materialType: string;
  hasMiter45: boolean;
  requiresCnc: boolean;
  requiresGlue: boolean;
  requiresVacuum: boolean;
  requiresPaint: boolean;
  cncOps: Record<string, unknown>[];
  quantity: number;
  edgeBandMm?: number;
  doubleSidedFinish?: boolean;
  sheetNestable?: boolean;
  requiresPlaner?: boolean;
  requiresMolder?: boolean;
}

export interface SolvedTrimConsumable {
  id: string;
  kind: 'LIGHT_LINER' | 'WATERPROOF_SEAL';
  variant: string;
  lengthMm: number;
  linearMeters: number;
  labelFa: string;
}

export type TrimRouteMode =
  | 'SEPARATE_BEFORE_COATING'
  | 'ASSEMBLED_BEFORE_PAINT'
  | 'STANDARD_SINGLE_PART';

export interface SolveLinearTrimOptions {
  workshopStandards?: WorkshopStandards;
  defaultMaterialId?: string;
  defaultMaterialType?: string;
  substructureMaterialId?: string;
  substructureMaterialType?: string;
  defaultFinish?: string;
}

export interface SolvedLinearTrimResult {
  status: DfmStatus;
  issues: DfmIssue[];
  spec: LinearTrimSpec;
  bodyCutHeightMm: number;
  overallFaceHeightMm: number;
  bodyDoubling: SolvedDoublingResult;
  topCapDoubling: SolvedDoublingResult | null;
  maxStickLengthMm: number;
  totalOrderedLengthMm: number;
  totalFinishedLengthMm: number;
  sticks: SolvedTrimStick[];
  sheetParts: SolvedTrimSheetPart[];
  consumables: SolvedTrimConsumable[];
  crossSection2D: TrimCrossSection2D;
  routeMode: TrimRouteMode;
  summary: {
    stickCount: number;
    sheetPartCount: number;
    totalRawSheetAreaSqM: number;
    consumableLinearMeters: number;
    linerGrooveRunLengthMm: number;
    remainingWebMm: number;
    requiresDoublingGlue: boolean;
    solidWoodVolumeM3?: number;
  };
}

const r2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const r3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

export function partitionLinearTrimSticks(params: {
  spec: LinearTrimSpec;
  maxStickLengthMm: number;
}): SolvedTrimStick[] {
  const { spec, maxStickLengthMm } = params;
  const maxL = Math.max(100, maxStickLengthMm);

  if (spec.lengthInputMode === 'TOTAL_METERS') {
    const orderedLen = spec.totalLengthMm ?? 2400;
    const effectiveTotal = r2(orderedLen + spec.cornerCount90 * spec.cornerAllowanceMm);
    const miterEachEnd = spec.cornerCount90 > 0;
    const sticks: SolvedTrimStick[] = [];

    if (spec.stickPolicy === 'ROUND_UP_FULL_STICKS') {
      const count = Math.max(1, Math.ceil(effectiveTotal / maxL));
      for (let i = 0; i < count; i++) {
        sticks.push({
          stickIndex: i,
          stickKey: `stick-${i + 1}`,
          label: `شاخه ${i + 1}`,
          finishedLengthMm: r2(maxL),
          cutLengthMm: r2(maxL),
          leftEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
          rightEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
          isInternalSeamLeft: i > 0,
          isInternalSeamRight: i < count - 1,
          quantity: 1,
        });
      }
      return sticks;
    }

    if (spec.stickPolicy === 'EQUAL_STICKS') {
      const count = Math.max(1, Math.ceil(effectiveTotal / maxL));
      const eachLen = r2(effectiveTotal / count);
      for (let i = 0; i < count; i++) {
        const len =
          i === count - 1 ? r2(effectiveTotal - eachLen * (count - 1)) : eachLen;
        sticks.push({
          stickIndex: i,
          stickKey: `stick-${i + 1}`,
          label: `شاخه ${i + 1}`,
          finishedLengthMm: len,
          cutLengthMm: len,
          leftEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
          rightEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
          isInternalSeamLeft: i > 0,
          isInternalSeamRight: i < count - 1,
          quantity: 1,
        });
      }
      return sticks;
    }

    // Default: MIN_STICKS_EXACT_REMAINDER
    const fullCount = Math.floor(effectiveTotal / maxL);
    const remainder = r2(effectiveTotal - fullCount * maxL);
    const lengths: number[] = [];
    for (let i = 0; i < fullCount; i++) lengths.push(r2(maxL));
    if (remainder > 0.01 || lengths.length === 0) {
      lengths.push(lengths.length === 0 ? effectiveTotal : remainder);
    }
    return lengths.map((len, i) => ({
      stickIndex: i,
      stickKey: `stick-${i + 1}`,
      label: `شاخه ${i + 1}`,
      finishedLengthMm: len,
      cutLengthMm: len,
      leftEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
      rightEnd: miterEachEnd ? 'MITER_45_OUTER' : 'SQUARE_90',
      isInternalSeamLeft: i > 0,
      isInternalSeamRight: i < lengths.length - 1,
      quantity: 1,
    }));
  }

  // EXPLICIT_SEGMENTS (either explicit `segments` or `unitWidthsMm` grouped cleanly)
  const rawSegments =
    spec.segments && spec.segments.length > 0
      ? spec.segments
      : (() => {
          const widths = spec.unitWidthsMm ?? [];
          const grouped: Array<{ id: string; label?: string; lengthMm: number; leftEnd: TrimEdgeCut; rightEnd: TrimEdgeCut; quantity: number }> = [];
          let acc = 0;
          let groupIdx = 1;
          for (const w of widths) {
            if (acc > 0 && acc + w > maxL) {
              grouped.push({
                id: `ugrp-${groupIdx++}`,
                lengthMm: r2(acc),
                leftEnd: 'SQUARE_90',
                rightEnd: 'SQUARE_90',
                quantity: 1,
              });
              acc = w;
            } else {
              acc += w;
            }
          }
          if (acc > 0) {
            grouped.push({
              id: `ugrp-${groupIdx}`,
              lengthMm: r2(acc),
              leftEnd: 'SQUARE_90',
              rightEnd: 'SQUARE_90',
              quantity: 1,
            });
          }
          return grouped;
        })();

  const sticks: SolvedTrimStick[] = [];
  let stickCounter = 0;
  for (const seg of rawSegments) {
    const pieceCount = Math.max(1, Math.ceil(seg.lengthMm / maxL));
    const eachPieceLen = r2(seg.lengthMm / pieceCount);
    for (let p = 0; p < pieceCount; p++) {
      stickCounter++;
      const isLeftSeam = p > 0;
      const isRightSeam = p < pieceCount - 1;
      sticks.push({
        stickIndex: stickCounter - 1,
        stickKey: pieceCount > 1 ? `${seg.id}-p${p + 1}` : seg.id,
        label: seg.label
          ? pieceCount > 1
            ? `${seg.label} (${p + 1}/${pieceCount})`
            : seg.label
          : `شاخه ${stickCounter}`,
        finishedLengthMm: pieceCount > 1 ? eachPieceLen : r2(seg.lengthMm),
        cutLengthMm: pieceCount > 1 ? eachPieceLen : r2(seg.lengthMm),
        leftEnd: isLeftSeam ? 'SQUARE_90' : seg.leftEnd,
        rightEnd: isRightSeam ? 'SQUARE_90' : seg.rightEnd,
        isInternalSeamLeft: isLeftSeam,
        isInternalSeamRight: isRightSeam,
        quantity: seg.quantity,
      });
    }
  }
  return sticks;
}

function resolveMachineLimits(
  spec: LinearTrimSpec,
  standards?: WorkshopStandards,
): {
  sheetMaxSpanMm: number | undefined;
  cncMaxSpanMm: number | undefined;
  vacuumMaxSpanMm: number | undefined;
  machineCapMm: number;
} {
  let sheetMaxSpanMm: number | undefined;
  if (standards) {
    const sheetEntry = spec.sheetId
      ? standards.sheetLimits[spec.sheetId]
      : Object.values(standards.sheetLimits)[0];
    if (sheetEntry) {
      const trim = sheetEntry.trimMm ?? 10;
      sheetMaxSpanMm = Math.max(sheetEntry.widthMm, sheetEntry.heightMm) - 2 * trim;
    }
  }

  let cncMaxSpanMm: number | undefined;
  if (standards) {
    const bedEntry = spec.cncBedId
      ? standards.cncBedLimits[spec.cncBedId]
      : Object.values(standards.cncBedLimits)[0];
    if (bedEntry) {
      cncMaxSpanMm = Math.max(bedEntry.widthMm, bedEntry.heightMm);
    }
  }

  let vacuumMaxSpanMm: number | undefined;
  if (standards && spec.coatingMode === 'PVC_MEMBRANE') {
    const vacMap = standards.vacuumBedLimits ?? {};
    const vacEntry = Object.values(vacMap)[0];
    if (vacEntry) {
      const ov = vacEntry.oversizePerSideMm ?? standards.vacuumOversizePerSideMm ?? 5;
      vacuumMaxSpanMm = Math.max(vacEntry.widthMm, vacEntry.heightMm) - 2 * ov;
    }
  }

  const candidates = [sheetMaxSpanMm, cncMaxSpanMm, vacuumMaxSpanMm].filter(
    (v): v is number => typeof v === 'number' && v > 0,
  );
  const machineCapMm = candidates.length > 0 ? Math.min(...candidates) : 2400;

  return { sheetMaxSpanMm, cncMaxSpanMm, vacuumMaxSpanMm, machineCapMm };
}

function categoryBaseLabel(spec: LinearTrimSpec): string {
  if (spec.partName) return spec.partName;
  switch (spec.trimCategory) {
    case 'CROWN':
      return 'تاج';
    case 'PLINTH':
      return 'پاخور';
    case 'UNDER_LIGHT_STRIP':
      return 'زیرچراغی تریشه‌ای';
    case 'UNDER_LIGHT_COVER':
      return 'زیرچراغی کفی‌پوش لاینردار';
  }
}

export function solveLinearTrim(
  rawSpec: LinearTrimSpecInput | Record<string, unknown>,
  options: SolveLinearTrimOptions = {},
): SolvedLinearTrimResult {
  const issues: DfmIssue[] = [];
  const parsed = linearTrimSpecSchema.safeParse(rawSpec);
  const fallbackSpec = linearTrimSpecSchema.parse({
    trimCategory: 'CROWN',
    lengthInputMode: 'TOTAL_METERS',
    totalLengthMm: 2400,
  });

  if (!parsed.success) {
    issues.push({
      code: 'TRIM_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'LinearTrimSpec is invalid.',
      anchor: { field: 'spec' },
    });
    const emptySection = buildTrimCrossSection2D({
      spec: fallbackSpec,
      bodyCutHeightMm: 100,
      bodyEffectiveThicknessMm: 18,
      topCapEffectiveThicknessMm: 0,
    });
    return {
      status: 'BLOCKED',
      issues,
      spec: fallbackSpec,
      bodyCutHeightMm: 100,
      overallFaceHeightMm: 100,
      bodyDoubling: solveDoubling({
        baseLabel: 'تاج',
        lengthMm: 2400,
        widthMm: 100,
        faceThicknessMm: 18,
        faceMaterialId: options.defaultMaterialId ?? 'raw_mdf_18',
        faceMaterialType: options.defaultMaterialType ?? 'ام‌دی‌اف خام ۱۸ میل',
      }),
      topCapDoubling: null,
      maxStickLengthMm: 2400,
      totalOrderedLengthMm: 2400,
      totalFinishedLengthMm: 0,
      sticks: [],
      sheetParts: [],
      consumables: [],
      crossSection2D: emptySection,
      routeMode: 'STANDARD_SINGLE_PART',
      summary: {
        stickCount: 0,
        sheetPartCount: 0,
        totalRawSheetAreaSqM: 0,
        consumableLinearMeters: 0,
        linerGrooveRunLengthMm: 0,
        remainingWebMm: 18,
        requiresDoublingGlue: false,
      },
    };
  }

  const spec = parsed.data;
  const std = options.workshopStandards;
  const faceMatId = spec.materialId ?? options.defaultMaterialId ?? 'raw_mdf_18';
  const faceMatType = spec.materialType ?? options.defaultMaterialType ?? 'ام‌دی‌اف خام ۱۸ میل';
  const subMatId = spec.substructureMaterialId ?? options.substructureMaterialId ?? 'raw_mdf_16';
  const subMatType = spec.substructureMaterialType ?? options.substructureMaterialType ?? 'ام‌دی‌اف خام ۱۶ میل';
  const minWeb = std?.minRemainingWebMm ?? 4;

  // 1. Stick length cap & machine limits
  const isMolderPlaner = spec.productionMethod === 'MOLDER_PLANER';
  const molderLimits = {
    minFeedLengthMm: std?.molderPlanerLimits?.minFeedLengthMm ?? 400,
    maxWidthMm: std?.molderPlanerLimits?.maxWidthMm ?? 220,
    maxThicknessMm: std?.molderPlanerLimits?.maxThicknessMm ?? 80,
    defaultStockStickLengthMm: std?.molderPlanerLimits?.defaultStockStickLengthMm ?? 3000,
    planerAllowanceThicknessMm: std?.molderPlanerLimits?.planerAllowanceThicknessMm ?? 3,
    planerAllowanceWidthMm: std?.molderPlanerLimits?.planerAllowanceWidthMm ?? 4,
  };
  const isSolidWoodMolder = isMolderPlaner && spec.molderStockKind === 'SOLID_WOOD';

  const limits = resolveMachineLimits(spec, std);
  const molderDefaultCapMm = isSolidWoodMolder
    ? limits.vacuumMaxSpanMm !== undefined
      ? Math.min(molderLimits.defaultStockStickLengthMm, limits.vacuumMaxSpanMm)
      : molderLimits.defaultStockStickLengthMm
    : limits.machineCapMm;
  const maxStickLengthMm = spec.preferredStickLengthMm ?? molderDefaultCapMm;

  if (spec.preferredStickLengthMm !== undefined) {
    if (limits.vacuumMaxSpanMm !== undefined && spec.preferredStickLengthMm > limits.vacuumMaxSpanMm) {
      issues.push({
        code: 'TRIM_STICK_EXCEEDS_VACUUM_BED',
        severity: 'BLOCKED',
        message: `Preferred stick length (${spec.preferredStickLengthMm}mm) exceeds PVC vacuum bed usable span (${limits.vacuumMaxSpanMm}mm).`,
        anchor: { field: 'preferredStickLengthMm' },
        suggestedFix: {
          action: 'decrease',
          field: 'preferredStickLengthMm',
          value: limits.vacuumMaxSpanMm,
        },
      });
    } else if (!isSolidWoodMolder && limits.cncMaxSpanMm !== undefined && spec.preferredStickLengthMm > limits.cncMaxSpanMm) {
      issues.push({
        code: 'EXCEEDS_CNC_BED_LIMIT',
        severity: 'BLOCKED',
        message: `Preferred stick length (${spec.preferredStickLengthMm}mm) exceeds CNC bed span (${limits.cncMaxSpanMm}mm).`,
        anchor: { field: 'preferredStickLengthMm' },
        suggestedFix: { action: 'decrease', field: 'preferredStickLengthMm', value: limits.cncMaxSpanMm },
      });
    } else if (!isSolidWoodMolder && limits.sheetMaxSpanMm !== undefined && spec.preferredStickLengthMm > limits.sheetMaxSpanMm) {
      issues.push({
        code: 'EXCEEDS_SHEET_LIMIT',
        severity: 'BLOCKED',
        message: `Preferred stick length (${spec.preferredStickLengthMm}mm) exceeds sheet usable span (${limits.sheetMaxSpanMm}mm).`,
        anchor: { field: 'preferredStickLengthMm' },
        suggestedFix: { action: 'decrease', field: 'preferredStickLengthMm', value: limits.sheetMaxSpanMm },
      });
    }
  }

  // 2. Partition sticks
  const sticks = partitionLinearTrimSticks({ spec, maxStickLengthMm });
  const totalFinishedLengthMm = r2(
    sticks.reduce((sum, s) => sum + s.finishedLengthMm * s.quantity, 0),
  );
  const totalOrderedLengthMm =
    spec.lengthInputMode === 'TOTAL_METERS'
      ? (spec.totalLengthMm ?? totalFinishedLengthMm)
      : totalFinishedLengthMm;

  // Check explicit segments vs sheet/CNC limits (if maxStickLengthMm came from preferredStickLengthMm overriding sheet)
  if (limits.vacuumMaxSpanMm !== undefined && sticks.some(s => s.cutLengthMm > limits.vacuumMaxSpanMm!)) {
    issues.push({
      code: 'TRIM_STICK_EXCEEDS_VACUUM_BED',
      severity: 'BLOCKED',
      message: `One or more trim sticks exceed PVC vacuum bed limit (${limits.vacuumMaxSpanMm}mm).`,
      anchor: { field: 'preferredStickLengthMm' },
    });
  }

  // 3. TopCap & Body Doubling + heightBasis resolution
  const hasTopCap = spec.trimCategory === 'CROWN' && spec.topCap.mode !== 'NONE';
  const topCapDoubling = hasTopCap
    ? solveDoubling({
        partId: 'top-cap',
        baseLabel: 'روتاجی',
        lengthMm: 1000,
        widthMm: spec.topCap.depthMm,
        faceThicknessMm: spec.topCap.thicknessMm,
        faceMaterialId: faceMatId,
        faceMaterialType: faceMatType,
        concealedMaterialId: subMatId,
        concealedMaterialType: subMatType,
        doubling:
          spec.topCap.mode === 'DOUBLED_PROCESSED' &&
          (!spec.topCap.doubling || spec.topCap.doubling.mode === 'NONE')
            ? { mode: 'FULL_LAMINATION', layerCount: 2, laminationTrimOversizeMm: 5 }
            : spec.topCap.doubling,
        minRemainingWebMm: minWeb,
      })
    : null;
  if (topCapDoubling) issues.push(...topCapDoubling.issues);

  const topCapEffectiveT = topCapDoubling ? topCapDoubling.effectiveThicknessMm : 0;
  const underCrownAddH =
    spec.trimCategory === 'CROWN' && spec.underCrown.mode !== 'NONE'
      ? spec.underCrown.thicknessMm
      : 0;

  const cov = spec.coverPanel;
  const covFrontDelta =
    cov?.frontFlushMode === 'FLUSH_DOOR'
      ? 18
      : cov?.frontFlushMode === 'OFFSET'
        ? (cov?.frontOffsetMm ?? 0)
        : 0;
  const rawCoverDepthMm =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? r2((cov?.depthMm ?? 320) + covFrontDelta - (cov?.backClearanceMm ?? 0))
      : 0;

  let bodyCutHeightMm =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? Math.max(10, rawCoverDepthMm)
      : spec.mainBody.heightMm;

  if (spec.trimCategory === 'UNDER_LIGHT_COVER' && rawCoverDepthMm < 40) {
    issues.push({
      code: 'TRIM_COVER_DEPTH_TOO_SMALL',
      severity: 'BLOCKED',
      message: `Effective under-light cover panel depth (${rawCoverDepthMm}mm after flush/clearance adjustments) is below 40mm minimum.`,
      anchor: { field: 'coverPanel.depthMm' },
    });
  }

  if (spec.trimCategory === 'CROWN' && spec.mainBody.heightBasis === 'OVERALL_FACE') {
    bodyCutHeightMm = r2(spec.mainBody.heightMm - topCapEffectiveT - underCrownAddH);
    if (bodyCutHeightMm <= 10) {
      issues.push({
        code: 'TRIM_BODY_HEIGHT_NON_POSITIVE',
        severity: 'BLOCKED',
        message: `Overall trim height (${spec.mainBody.heightMm}mm) is consumed by topCap (${topCapEffectiveT}mm) and underCrown (${underCrownAddH}mm), leaving ${bodyCutHeightMm}mm body height.`,
        anchor: { field: 'mainBody.heightMm' },
        suggestedFix: {
          action: 'increase',
          field: 'mainBody.heightMm',
          value: Math.ceil(topCapEffectiveT + underCrownAddH + 40),
        },
      });
    }
  }

  const overallFaceHeightMm =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? r2((spec.coverPanel?.thicknessMm ?? spec.mainBody.thicknessMm) + (spec.coverPanel?.frontReturnLipMm ?? 0))
      : r2(Math.max(0, bodyCutHeightMm) + topCapEffectiveT + underCrownAddH);

  // Body tooling depth = max(body profile CNC depth, recessed liner depth if applied on body/cover)
  const profileMeta = TRIM_BODY_PROFILES[spec.mainBody.profile];
  const profileToolDepth =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? 0
      : (spec.mainBody.profileDepthMm ?? profileMeta.defaultDepthMm);
  const linerRecessDepth =
    spec.linerChannel?.enabled && spec.linerChannel.mountMode === 'RECESSED'
      ? Math.max(
          spec.linerChannel.depthMm,
          spec.linerChannel.sectionKind === 'FLANGED_FLUSH'
            ? (spec.linerChannel.flangeDepthMm ?? 2)
            : 0,
        )
      : 0;
  const maxBodyToolDepthMm =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? linerRecessDepth
      : Math.max(profileToolDepth, linerRecessDepth);

  const primaryThicknessMm =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? (spec.coverPanel?.thicknessMm ?? spec.mainBody.thicknessMm)
      : spec.mainBody.thicknessMm;
  const primaryDoublingInput =
    spec.trimCategory === 'UNDER_LIGHT_COVER'
      ? spec.coverPanel?.doubling
      : spec.mainBody.doubling;

  const bodyDoubling = solveDoubling({
    partId: 'main-body',
    baseLabel: categoryBaseLabel(spec),
    lengthMm: 1000,
    widthMm: Math.max(10, bodyCutHeightMm),
    faceThicknessMm: primaryThicknessMm,
    faceMaterialId: faceMatId,
    faceMaterialType: faceMatType,
    concealedMaterialId: subMatId,
    concealedMaterialType: subMatType,
    doubling: primaryDoublingInput,
    toolDepthMm: maxBodyToolDepthMm,
    minRemainingWebMm: minWeb,
  });
  issues.push(...bodyDoubling.issues);

  // 4. Forward setback & underside exposure DFM check (CROWN)
  const hasUndersideClosure =
    spec.underCrown.mode !== 'NONE' || spec.backer.mode === 'GLUED_UNDER';
  if (
    spec.trimCategory === 'CROWN' &&
    spec.setbackFromUnitFrontMm > 0 &&
    !hasUndersideClosure
  ) {
    issues.push({
      code: 'TRIM_EXPOSED_UNDERSIDE',
      severity: 'WARNING',
      message: `Crown projects +${spec.setbackFromUnitFrontMm}mm past unit front without under-crown or under-backer; underside gap remains exposed.`,
      anchor: { field: 'underCrown.mode' },
      suggestedFix: { action: 'enable', field: 'underCrown.mode', value: 'SEPARATE_STRIP' },
    });
  }

  // 4b. Under-light cover panel liner validation (flange geometry, edge bounds, marginal web)
  let coverGrooveYFromFrontMm = spec.linerChannel?.offsetMm ?? 70;
  if (
    spec.trimCategory === 'UNDER_LIGHT_COVER' &&
    spec.linerChannel?.enabled &&
    spec.linerChannel.mountMode === 'RECESSED'
  ) {
    const ch = spec.linerChannel;
    if (ch.sectionKind === 'FLANGED_FLUSH') {
      if (ch.flangeWidthMm !== undefined && ch.flangeWidthMm <= ch.widthMm) {
        issues.push({
          code: 'TRIM_FLANGE_WIDTH_INVALID',
          severity: 'BLOCKED',
          message: `Flange width (${ch.flangeWidthMm}mm) must exceed inner liner channel width (${ch.widthMm}mm).`,
          anchor: { field: 'linerChannel.flangeWidthMm' },
        });
      }
      if (ch.flangeDepthMm !== undefined && ch.flangeDepthMm >= ch.depthMm) {
        issues.push({
          code: 'TRIM_FLANGE_DEPTH_INVALID',
          severity: 'BLOCKED',
          message: `Flange step depth (${ch.flangeDepthMm}mm) must be shallower than total channel depth (${ch.depthMm}mm).`,
          anchor: { field: 'linerChannel.flangeDepthMm' },
        });
      }
    }

    coverGrooveYFromFrontMm =
      ch.anchorRef === 'FROM_BACK'
        ? r2(bodyCutHeightMm - ch.offsetMm)
        : ch.anchorRef === 'CENTER'
          ? r2(bodyCutHeightMm / 2)
          : r2(ch.offsetMm);

    const outerGrooveSpanW =
      ch.sectionKind === 'FLANGED_FLUSH'
        ? Math.max(ch.widthMm, ch.flangeWidthMm ?? ch.widthMm + 6)
        : ch.widthMm;
    const frontEdgeDist = r2(coverGrooveYFromFrontMm - outerGrooveSpanW / 2);
    const backEdgeDist = r2(bodyCutHeightMm - coverGrooveYFromFrontMm - outerGrooveSpanW / 2);

    if (frontEdgeDist < 0 || backEdgeDist < 0) {
      issues.push({
        code: 'TRIM_LINER_OUT_OF_BOUNDS',
        severity: 'BLOCKED',
        message: `Liner channel at ${coverGrooveYFromFrontMm}mm from front exceeds cover panel depth (${bodyCutHeightMm}mm).`,
        anchor: { field: 'linerChannel.offsetMm' },
      });
    } else if (frontEdgeDist < 10 || backEdgeDist < 10) {
      issues.push({
        code: 'TRIM_LINER_EDGE_CLEARANCE_LOW',
        severity: 'WARNING',
        message: `Liner channel is within ${Math.min(frontEdgeDist, backEdgeDist)}mm of cover panel edge (< 10mm recommended clearance).`,
        anchor: { field: 'linerChannel.offsetMm' },
      });
    }

    if (
      bodyDoubling.remainingWebMm >= minWeb &&
      bodyDoubling.remainingWebMm <= minWeb + 1 &&
      !issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN' || i.code === 'REMAINING_WEB_EXHAUSTED')
    ) {
      issues.push({
        code: 'TRIM_COVER_WEB_MARGINAL',
        severity: 'WARNING',
        message: `Cover panel leaves ${bodyDoubling.remainingWebMm}mm remaining web above liner groove; consider 18mm/25mm sheet or shallower profile.`,
        anchor: { field: 'coverPanel.thicknessMm' },
        suggestedFix: { action: 'increase', field: 'coverPanel.thicknessMm', value: 18 },
      });
    }
  }

  // 4c. Molder / Planer safety & capacity checks (Phase 15)
  if (isMolderPlaner) {
    for (const st of sticks) {
      if (st.cutLengthMm < molderLimits.minFeedLengthMm) {
        issues.push({
          code: 'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH',
          severity: 'BLOCKED',
          message: `Stick "${st.label}" (${st.cutLengthMm}mm) is below minimum safe molder/planer feed length (${molderLimits.minFeedLengthMm}mm).`,
          anchor: { field: 'totalLengthMm' },
          suggestedFix: {
            action: 'increase',
            field: 'totalLengthMm',
            value: molderLimits.minFeedLengthMm,
          },
        });
        break;
      }
    }
    if (bodyCutHeightMm > molderLimits.maxWidthMm) {
      issues.push({
        code: 'TRIM_MOLDER_EXCEEDS_MAX_WIDTH',
        severity: 'BLOCKED',
        message: `Trim profile width (${bodyCutHeightMm}mm) exceeds molder aperture max width (${molderLimits.maxWidthMm}mm).`,
        anchor: { field: 'mainBody.heightMm' },
        suggestedFix: {
          action: 'switch',
          field: 'productionMethod',
          value: 'CNC_SHEET',
        },
      });
    }
    if (bodyDoubling.effectiveThicknessMm > molderLimits.maxThicknessMm) {
      issues.push({
        code: 'TRIM_MOLDER_EXCEEDS_MAX_THICKNESS',
        severity: 'BLOCKED',
        message: `Effective trim thickness (${bodyDoubling.effectiveThicknessMm}mm) exceeds molder/planer max aperture (${molderLimits.maxThicknessMm}mm).`,
        anchor: { field: 'mainBody.thicknessMm' },
      });
    }
    if (spec.molderCutterCode && !MOLDER_CUTTERHEAD_CATALOG[spec.molderCutterCode]) {
      issues.push({
        code: 'TRIM_MOLDER_UNKNOWN_CUTTERHEAD',
        severity: 'WARNING',
        message: `Cutterhead code "${spec.molderCutterCode}" is not registered in the workshop molder cutterhead catalog.`,
        anchor: { field: 'molderCutterCode' },
      });
    }
  }

  // 5. Coating Route & PVC Membrane Undercut Check
  const hasCoverFrontReturn =
    spec.trimCategory === 'UNDER_LIGHT_COVER' &&
    Boolean(cov && cov.frontReturnLipMm > 0 && cov.frontReturnJoin !== 'NONE');
  const hasMultiPartAssembly =
    (spec.trimCategory === 'CROWN' &&
      (hasTopCap || spec.backer.mode !== 'NONE' || spec.underCrown.mode !== 'NONE')) ||
    (spec.trimCategory === 'UNDER_LIGHT_STRIP' && spec.backer.mode !== 'NONE') ||
    (spec.trimCategory === 'PLINTH' && spec.backer.mode !== 'NONE') ||
    hasCoverFrontReturn;
  const hasTopCapUndercut = hasTopCap && spec.topCap.overhangFrontMm > 0;
  let routeMode: TrimRouteMode = 'STANDARD_SINGLE_PART';

  if (spec.coatingMode === 'PVC_MEMBRANE') {
    if (hasTopCapUndercut || profileMeta.hasUndercut || hasCoverFrontReturn) {
      routeMode = 'SEPARATE_BEFORE_COATING';
      issues.push({
        code: 'TRIM_VACUUM_UNDERCUT_SPLIT',
        severity: 'WARNING',
        message:
          'PVC membrane vacuum requires pressing parts separately before final assembly (ASSM) due to overhang/undercut geometry.',
        anchor: { field: 'coatingMode' },
      });
    } else if (hasMultiPartAssembly) {
      routeMode = 'SEPARATE_BEFORE_COATING';
    }
  } else if (spec.coatingMode === 'POLYURETHANE') {
    if (
      hasMultiPartAssembly ||
      bodyDoubling.requiresLaminationGlue ||
      (topCapDoubling?.requiresLaminationGlue ?? false)
    ) {
      routeMode = 'ASSEMBLED_BEFORE_PAINT';
    }
  }

  // 6. Build per-stick sheet parts & CNC ops + Consumables
  const sheetParts: SolvedTrimSheetPart[] = [];
  let linerRunLengthTotalMm = 0;

  const isVacuum = spec.coatingMode === 'PVC_MEMBRANE';
  const isPaint = spec.coatingMode === 'POLYURETHANE';

  for (const stick of sticks) {
    const safeBodyW = Math.max(10, bodyCutHeightMm);
    const bodyLayers = solveDoubling({
      partId: `${stick.stickKey}-body`,
      baseLabel: `${categoryBaseLabel(spec)} (${stick.label})`,
      lengthMm: stick.cutLengthMm,
      widthMm: safeBodyW,
      faceThicknessMm: primaryThicknessMm,
      faceMaterialId: faceMatId,
      faceMaterialType: faceMatType,
      concealedMaterialId: subMatId,
      concealedMaterialType: subMatType,
      doubling: primaryDoublingInput,
    });

    const stickHasMiterEnd =
      stick.leftEnd !== 'SQUARE_90' || stick.rightEnd !== 'SQUARE_90';

    // Liner groove geometry per stick
    const ch = spec.linerChannel;
    let stickLinerLenMm = 0;
    const stickBodyCncOps: Record<string, unknown>[] = [];
    if (
      !isMolderPlaner &&
      spec.trimCategory !== 'UNDER_LIGHT_COVER' &&
      profileMeta.defaultDepthMm > 0
    ) {
      stickBodyCncOps.push({
        type: 'TRIM_PROFILE_PASS',
        profile: spec.mainBody.profile,
        bitCode: profileMeta.bitCode,
        depthMm: profileToolDepth,
        lengthMm: stick.finishedLengthMm,
      });
    }
    if (ch?.enabled) {
      const startM = ch.seamContinuous && stick.isInternalSeamLeft ? 0 : ch.endMarginMm;
      const endM = ch.seamContinuous && stick.isInternalSeamRight ? 0 : ch.endMarginMm;
      stickLinerLenMm = r2(Math.max(0, stick.finishedLengthMm - startM - endM));
      linerRunLengthTotalMm += stickLinerLenMm * stick.quantity;

      if (ch.mountMode === 'RECESSED' && stickLinerLenMm > 0) {
        const grooveYMm =
          spec.trimCategory === 'UNDER_LIGHT_COVER' ? coverGrooveYFromFrontMm : ch.offsetMm;
        stickBodyCncOps.push({
          type: 'CNC_GROOVE',
          opId: `liner-${stick.stickKey}`,
          orientation: 'HORIZONTAL',
          sectionKind: ch.sectionKind,
          xMm: startM,
          yMm: grooveYMm,
          widthMm: stickLinerLenMm,
          heightMm: ch.widthMm,
          depthMm: ch.depthMm,
          seamContinuous: ch.seamContinuous,
        });
        if (ch.sectionKind === 'FLANGED_FLUSH') {
          stickBodyCncOps.push({
            type: 'CNC_GROOVE',
            opId: `liner-flange-${stick.stickKey}`,
            orientation: 'HORIZONTAL',
            sectionKind: 'FLANGED_STEP',
            xMm: startM,
            yMm: grooveYMm,
            widthMm: stickLinerLenMm,
            heightMm: ch.flangeWidthMm ?? ch.widthMm + 6,
            depthMm: ch.flangeDepthMm ?? 2,
          });
        }
        if (spec.trimCategory === 'UNDER_LIGHT_COVER' && ch.wireExitHole?.enabled) {
          const wh = ch.wireExitHole;
          const emitLeftHole =
            (wh.side === 'LEFT' || wh.side === 'BOTH') &&
            !(ch.seamContinuous && stick.isInternalSeamLeft);
          const emitRightHole =
            (wh.side === 'RIGHT' || wh.side === 'BOTH') &&
            !(ch.seamContinuous && stick.isInternalSeamRight);

          if (emitLeftHole) {
            stickBodyCncOps.push({
              type: 'CIRCULAR_HOLE',
              opId: `wire-exit-${stick.stickKey}-left`,
              xMm: r2(startM + wh.diameterMm / 2),
              yMm: grooveYMm,
              diameterMm: wh.diameterMm,
              through: true,
              purpose: 'WIRE_EXIT',
              side: 'LEFT',
            });
          }
          if (emitRightHole) {
            stickBodyCncOps.push({
              type: 'CIRCULAR_HOLE',
              opId: `wire-exit-${stick.stickKey}-right`,
              xMm: r2(Math.max(wh.diameterMm / 2, stick.finishedLengthMm - endM - wh.diameterMm / 2)),
              yMm: grooveYMm,
              diameterMm: wh.diameterMm,
              through: true,
              purpose: 'WIRE_EXIT',
              side: 'RIGHT',
            });
          }
        }
      }
    }

    for (const layer of bodyLayers.layers) {
      const isFaceLayer = layer.layerRole === 'VISIBLE_FACADE';
      const rawW = isSolidWoodMolder
        ? r2(layer.rawCutWidthMm + molderLimits.planerAllowanceWidthMm)
        : layer.rawCutWidthMm;
      const rawT = isSolidWoodMolder
        ? r2(layer.thicknessMm + molderLimits.planerAllowanceThicknessMm)
        : layer.thicknessMm;
      sheetParts.push({
        partKey: `${stick.stickKey}-body-${layer.layerKey}`,
        stickKey: stick.stickKey,
        stickIndex: stick.stickIndex,
        subRole: spec.trimCategory === 'UNDER_LIGHT_COVER' ? 'COVER_PANEL' : 'BODY',
        label: isSolidWoodMolder
          ? `${layer.label} (${spec.molderSpeciesFa ?? 'چوب طبیعی / مولدر'})`
          : layer.label,
        materialRole: layer.layerRole,
        finishedLengthMm: layer.finishedLengthMm,
        finishedWidthMm: layer.finishedWidthMm,
        rawCutLengthMm: layer.rawCutLengthMm,
        rawCutWidthMm: rawW,
        thicknessMm: rawT,
        materialId: isSolidWoodMolder ? `solid_wood_${faceMatId}` : layer.materialId,
        materialType: isSolidWoodMolder ? (spec.molderSpeciesFa ?? 'الوار چوب طبیعی') : layer.materialType,
        hasMiter45:
          layer.hasMiter45 ||
          stickHasMiterEnd ||
          spec.mainBody.topEdgeCut === 'MITER_45' ||
          spec.mainBody.bottomEdgeCut === 'MITER_45',
        requiresCnc: isFaceLayer && stickBodyCncOps.length > 0,
        requiresGlue: bodyLayers.requiresLaminationGlue || routeMode === 'ASSEMBLED_BEFORE_PAINT',
        requiresVacuum: isFaceLayer && isVacuum,
        requiresPaint: isFaceLayer && isPaint,
        cncOps: isFaceLayer ? stickBodyCncOps : [],
        quantity: stick.quantity * layer.quantity,
        ...(isFaceLayer && spec.edgeBandThicknessMm > 0
          ? { edgeBandMm: spec.edgeBandThicknessMm }
          : {}),
        ...(isFaceLayer && spec.doubleSidedFinish ? { doubleSidedFinish: true } : {}),
        sheetNestable: !isSolidWoodMolder,
        requiresPlaner: isSolidWoodMolder,
        requiresMolder: isMolderPlaner && isFaceLayer,
      });
    }

    if (
      spec.trimCategory === 'UNDER_LIGHT_COVER' &&
      spec.coverPanel &&
      spec.coverPanel.frontReturnLipMm > 0 &&
      spec.coverPanel.frontReturnJoin !== 'NONE'
    ) {
      sheetParts.push({
        partKey: `${stick.stickKey}-front-return`,
        stickKey: stick.stickKey,
        stickIndex: stick.stickIndex,
        subRole: 'FRONT_RETURN',
        label: `لبه جلوی کفی‌پوش (${stick.label})`,
        materialRole: 'VISIBLE_FACADE',
        finishedLengthMm: stick.cutLengthMm,
        finishedWidthMm: spec.coverPanel.frontReturnLipMm,
        rawCutLengthMm: stick.cutLengthMm,
        rawCutWidthMm: spec.coverPanel.frontReturnLipMm,
        thicknessMm: spec.mainBody.thicknessMm,
        materialId: faceMatId,
        materialType: faceMatType,
        hasMiter45: spec.coverPanel.frontReturnJoin === 'MITER_45' || stickHasMiterEnd,
        requiresCnc: false,
        requiresGlue: true,
        requiresVacuum: isVacuum,
        requiresPaint: isPaint,
        cncOps: [],
        quantity: stick.quantity,
      });
    }

    if (hasTopCap) {
      const capMeta = TRIM_TOP_CAP_PROFILES[spec.topCap.profile];
      const capLayers = solveDoubling({
        partId: `${stick.stickKey}-topcap`,
        baseLabel: `روتاجی (${stick.label})`,
        lengthMm: stick.cutLengthMm,
        widthMm: spec.topCap.depthMm,
        faceThicknessMm: spec.topCap.thicknessMm,
        faceMaterialId: faceMatId,
        faceMaterialType: faceMatType,
        concealedMaterialId: subMatId,
        concealedMaterialType: subMatType,
        doubling:
          spec.topCap.mode === 'DOUBLED_PROCESSED' &&
          (!spec.topCap.doubling || spec.topCap.doubling.mode === 'NONE')
            ? { mode: 'FULL_LAMINATION', layerCount: 2, laminationTrimOversizeMm: 5 }
            : spec.topCap.doubling,
      });
      const capCncOps: Record<string, unknown>[] =
        spec.topCap.profile === 'FLAT'
          ? []
          : [
              {
                type: 'TRIM_TOP_CAP_PASS',
                profile: spec.topCap.profile,
                bitCode: spec.topCap.bitCode ?? capMeta.defaultBitCode,
                lengthMm: stick.finishedLengthMm,
              },
            ];

      for (const cl of capLayers.layers) {
        const isCapFace = cl.layerRole === 'VISIBLE_FACADE';
        sheetParts.push({
          partKey: `${stick.stickKey}-topcap-${cl.layerKey}`,
          stickKey: stick.stickKey,
          stickIndex: stick.stickIndex,
          subRole: 'TOP_CAP',
          label: cl.label,
          materialRole: cl.layerRole,
          finishedLengthMm: cl.finishedLengthMm,
          finishedWidthMm: cl.finishedWidthMm,
          rawCutLengthMm: cl.rawCutLengthMm,
          rawCutWidthMm: cl.rawCutWidthMm,
          thicknessMm: cl.thicknessMm,
          materialId: cl.materialId,
          materialType: cl.materialType,
          hasMiter45: cl.hasMiter45 || stickHasMiterEnd || spec.topCap.joinMethod === 'MITER_45',
          requiresCnc: isCapFace && capCncOps.length > 0,
          requiresGlue: true,
          requiresVacuum: isCapFace && isVacuum,
          requiresPaint: isCapFace && isPaint,
          cncOps: isCapFace ? capCncOps : [],
          quantity: stick.quantity * cl.quantity,
        });
      }
    }

    if (spec.trimCategory === 'CROWN' && spec.underCrown.mode !== 'NONE') {
      const uVis = spec.underCrown.visibleToFinish;
      sheetParts.push({
        partKey: `${stick.stickKey}-undercrown`,
        stickKey: stick.stickKey,
        stickIndex: stick.stickIndex,
        subRole: 'UNDER_CROWN',
        label:
          spec.underCrown.mode === 'COMBINED_L_BACKER'
            ? `زیرتاجی و پشت‌تاجی (${stick.label})`
            : `زیرتاجی (${stick.label})`,
        materialRole: uVis ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        finishedLengthMm: stick.cutLengthMm,
        finishedWidthMm: spec.underCrown.widthMm,
        rawCutLengthMm: stick.cutLengthMm,
        rawCutWidthMm: spec.underCrown.widthMm,
        thicknessMm: spec.underCrown.thicknessMm,
        materialId: uVis ? faceMatId : subMatId,
        materialType: uVis ? faceMatType : subMatType,
        hasMiter45: stickHasMiterEnd,
        requiresCnc: false,
        requiresGlue: true,
        requiresVacuum: uVis && isVacuum,
        requiresPaint: uVis && isPaint,
        cncOps: [],
        quantity: stick.quantity,
      });
    }

    if (
      spec.backer.mode !== 'NONE' &&
      !(spec.trimCategory === 'CROWN' && spec.underCrown.mode === 'COMBINED_L_BACKER')
    ) {
      const bVis = spec.backer.visibleToFinish;
      sheetParts.push({
        partKey: `${stick.stickKey}-backer`,
        stickKey: stick.stickKey,
        stickIndex: stick.stickIndex,
        subRole: 'BACKER',
        label: `پشت‌تاجی / قید (${stick.label})`,
        materialRole: bVis ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        finishedLengthMm: stick.cutLengthMm,
        finishedWidthMm: spec.backer.widthMm,
        rawCutLengthMm: stick.cutLengthMm,
        rawCutWidthMm: spec.backer.widthMm,
        thicknessMm: spec.backer.thicknessMm,
        materialId: bVis ? faceMatId : subMatId,
        materialType: bVis ? faceMatType : subMatType,
        hasMiter45: spec.backer.mode === 'MITER_45' || stickHasMiterEnd,
        requiresCnc: false,
        requiresGlue: true,
        requiresVacuum: bVis && isVacuum,
        requiresPaint: bVis && isPaint,
        cncOps: [],
        quantity: stick.quantity,
      });
    }
  }

  // Consumables
  const consumables: SolvedTrimConsumable[] = [];
  if (spec.linerChannel?.enabled && linerRunLengthTotalMm > 0) {
    consumables.push({
      id: 'light-liner-trim',
      kind: 'LIGHT_LINER',
      variant: spec.linerChannel.mountMode === 'RECESSED' ? 'recessed' : 'surface',
      lengthMm: r2(linerRunLengthTotalMm),
      linearMeters: r3(linerRunLengthTotalMm / 1000),
      labelFa:
        spec.linerChannel.sectionKind === 'FLANGED_FLUSH'
          ? 'پروفیل و ریسه لاینر فلت (دوپله)'
          : 'پروفیل و ریسه لاینر نوری',
    });
  }

  if (spec.trimCategory === 'PLINTH' && spec.plinthWaterproofSeal) {
    consumables.push({
      id: 'plinth-waterproof-seal',
      kind: 'WATERPROOF_SEAL',
      variant: 'silicone_bottom',
      lengthMm: r2(totalFinishedLengthMm),
      linearMeters: r3(totalFinishedLengthMm / 1000),
      labelFa: 'نوار ژله‌ای آب‌بند کف پاخور',
    });
  }

  const crossSection2D = buildTrimCrossSection2D({
    spec,
    bodyCutHeightMm: Math.max(10, bodyCutHeightMm),
    bodyEffectiveThicknessMm: bodyDoubling.effectiveThicknessMm,
    topCapEffectiveThicknessMm: topCapEffectiveT,
  });

  const totalRawSheetAreaSqM =
    Math.round(
      sheetParts
        .filter(sp => sp.sheetNestable !== false)
        .reduce(
          (sum, sp) => sum + ((sp.rawCutLengthMm * sp.rawCutWidthMm) / 1_000_000) * sp.quantity,
          0,
        ) * 10000,
    ) / 10000;
  const solidWoodVolumeM3 =
    isSolidWoodMolder
      ? Math.round(
          sheetParts
            .filter(sp => sp.sheetNestable === false)
            .reduce(
              (sum, sp) =>
                sum +
                ((sp.rawCutLengthMm * sp.rawCutWidthMm * sp.thicknessMm) / 1_000_000_000) *
                  sp.quantity,
              0,
            ) * 100000,
        ) / 100000
      : 0;
  const consumableLinearMeters = r3(consumables.reduce((sum, c) => sum + c.linearMeters, 0));

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.some(i => i.severity === 'WARNING')
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    spec,
    bodyCutHeightMm: r2(bodyCutHeightMm),
    overallFaceHeightMm,
    bodyDoubling,
    topCapDoubling,
    maxStickLengthMm: r2(maxStickLengthMm),
    totalOrderedLengthMm: r2(totalOrderedLengthMm),
    totalFinishedLengthMm,
    sticks,
    sheetParts,
    consumables,
    crossSection2D,
    routeMode,
    summary: {
      stickCount: sticks.reduce((s, st) => s + st.quantity, 0),
      sheetPartCount: sheetParts.reduce((s, p) => s + p.quantity, 0),
      totalRawSheetAreaSqM,
      consumableLinearMeters,
      linerGrooveRunLengthMm: r2(linerRunLengthTotalMm),
      remainingWebMm: bodyDoubling.remainingWebMm,
      requiresDoublingGlue:
        bodyDoubling.requiresLaminationGlue || Boolean(topCapDoubling?.requiresLaminationGlue),
      ...(isSolidWoodMolder ? { solidWoodVolumeM3 } : {}),
    },
  };
}
