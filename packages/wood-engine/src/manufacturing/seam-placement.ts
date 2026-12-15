import { z } from 'zod';
import { positiveMm } from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { DevelopedSkinLayer } from './layer-development.js';
import type { VerticalSlottedStudSpec } from '../geometry/curve-arch.js';
import { roundToCutPrecisionMm } from './cut-dimensions.js';

export const seamPolicySchema = z.strictObject({
  minStaggerMm: positiveMm,
  support: z.literal('VERTICAL_STUD_CENTER'),
});
export type SeamPolicy = z.infer<typeof seamPolicySchema>;

export interface PlacedSeamRecord {
  seamId: string;
  studId: string;
  thetaRad: number;
  arcPositionMm: number;
  support: 'VERTICAL_STUD_CENTER';
  supportStudWidthMm: number;
  auxiliaryDoubleStudInserted: boolean;
}

export interface AuxiliaryDoubleStudBom {
  kind: 'AUXILIARY_DOUBLE_STUD';
  studId: string;
  thetaRad: number;
  arcPositionMm: number;
  widthMm: number;
  heightMm: number;
  role: 'HIDDEN_SUBSTRUCTURE';
  sheetNestable: true;
  materialCostExempt: false;
  edgeBands: Record<string, never>;
  finish: 'RAW';
}

export interface LayerSeamLimit {
  usefulSheetSpanMm: number;
  sheetId?: string;
}

export interface LayerSeamPlacement {
  partId: string;
  arcIndex?: number;
  layerIndex: number;
  usefulSheetSpanMm?: number;
  seamJointAllowancePerSideMm?: number;
  seams: PlacedSeamRecord[];
  minAchievedStaggerMm?: number;
  rawPieceLengthsMm?: number[];
  pieceLengthsMm: number[];
  auxiliaryStuds: AuxiliaryDoubleStudBom[];
}

export interface PlaceCurveSeamsInput {
  partId: string;
  arcIndex?: number;
  layers: readonly DevelopedSkinLayer[];
  studs: readonly VerticalSlottedStudSpec[];
  maxSheetSpanMm?: number;
  layerSheetLimits?: Record<number, LayerSeamLimit | number>;
  layerMaxSheetSpansMm?: Record<number, number>;
  policy?: SeamPolicy;
  standardStudWidthMm?: number;
  minEdgeBearingMm?: number;
  seamJointAllowancePerSideMm?: number;
  forceSeamLayers?: readonly number[];
  useShellArcPositions?: boolean;
}

export interface SolvedSeamPlacementResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  layerPlacements: LayerSeamPlacement[];
  auxiliaryStuds: AuxiliaryDoubleStudBom[];
  minAchievedStaggerMm?: number;
}

export interface BlockedSeamPlacementResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  layerPlacements: [];
  auxiliaryStuds: [];
}

export type SeamPlacementResult = SolvedSeamPlacementResult | BlockedSeamPlacementResult;

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function blockedSeams(issues: DfmIssue[]): BlockedSeamPlacementResult {
  return {
    status: 'BLOCKED',
    issues,
    layerPlacements: [],
    auxiliaryStuds: [],
  };
}

function pieceFitsSpan(rawLenMm: number, usefulSpanMm: number): boolean {
  if (!Number.isFinite(rawLenMm) || rawLenMm <= 1e-6) return false;
  if (rawLenMm > usefulSpanMm + 1e-6) return false;
  const cutRounded = roundToCutPrecisionMm(rawLenMm);
  return cutRounded <= usefulSpanMm + 1e-6;
}

function computeMinSeamCount(
  studPositionsMm: readonly number[],
  totalCutWithEndTrimsMm: number,
  usefulSpanMm: number,
  jointAllowancePerSideMm: number,
  forceSeam: boolean,
): number | null {
  if (!forceSeam && pieceFitsSpan(totalCutWithEndTrimsMm, usefulSpanMm)) {
    return 0;
  }
  const interiorEnd = studPositionsMm.length - 2;
  if (interiorEnd < 1) return null;

  let count = 0;
  let prevPosMm = 0;
  let searchFrom = 1;

  while (
    (count === 0 ? true : !pieceFitsSpan((totalCutWithEndTrimsMm - prevPosMm) + jointAllowancePerSideMm, usefulSpanMm)) ||
    (forceSeam && count === 0)
  ) {
    let bestIdx = -1;
    const neededAllowance = count === 0 ? jointAllowancePerSideMm : 2 * jointAllowancePerSideMm;
    for (let idx = searchFrom; idx <= interiorEnd; idx++) {
      const posMm = studPositionsMm[idx]!;
      if (posMm <= prevPosMm + 1e-6) continue;
      const pieceLenMm = (posMm - prevPosMm) + neededAllowance;
      if (!pieceFitsSpan(pieceLenMm, usefulSpanMm)) {
        if (pieceLenMm > usefulSpanMm + 1e-6) break;
        continue;
      }
      bestIdx = idx;
    }
    if (bestIdx === -1) return null;
    count += 1;
    prevPosMm = studPositionsMm[bestIdx]!;
    searchFrom = bestIdx + 1;
    if (pieceFitsSpan((totalCutWithEndTrimsMm - prevPosMm) + jointAllowancePerSideMm, usefulSpanMm)) {
      break;
    }
  }
  return count;
}

function generateBalancedPartitionsForCount(
  studPositionsMm: readonly number[],
  totalCutWithEndTrimsMm: number,
  usefulSpanMm: number,
  jointAllowancePerSideMm: number,
  targetCount: number,
  allowedIndices: readonly boolean[] | null,
  maxSolutions: number,
): number[][] {
  const interiorStart = 1;
  const interiorEnd = studPositionsMm.length - 2;
  if (targetCount <= 0 || interiorStart > interiorEnd) return [];

  const solutions: number[][] = [];
  const seen = new Set<string>();

  function pushSolution(chosen: number[]) {
    const key = chosen.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      solutions.push([...chosen]);
    }
  }

  function dfsBalanced(prevPosMm: number, nextCandidateIdx: number, chosen: number[], perBranchCap: number) {
    if (solutions.length >= maxSolutions) return;

    if (chosen.length === targetCount) {
      const lastLenMm = (totalCutWithEndTrimsMm - prevPosMm) + jointAllowancePerSideMm;
      if (pieceFitsSpan(lastLenMm, usefulSpanMm)) {
        pushSolution(chosen);
      }
      return;
    }

    const remainingNeeded = targetCount - chosen.length;
    const remainingSpan = totalCutWithEndTrimsMm - prevPosMm;
    const idealPieceLen = (remainingSpan + remainingNeeded * 2 * jointAllowancePerSideMm) / (remainingNeeded + 1);
    const idealPos = prevPosMm + idealPieceLen - 2 * jointAllowancePerSideMm;

    const candidates: { idx: number; posMm: number; distToIdeal: number }[] = [];
    for (let idx = nextCandidateIdx; idx <= interiorEnd - remainingNeeded + 1; idx++) {
      const posMm = studPositionsMm[idx]!;
      if (posMm <= prevPosMm + 1e-6) continue;
      const segLenMm = (posMm - prevPosMm) + 2 * jointAllowancePerSideMm;
      if (!pieceFitsSpan(segLenMm, usefulSpanMm)) {
        if (segLenMm > usefulSpanMm + 1e-6) break;
        continue;
      }
      if (allowedIndices && !allowedIndices[idx]) continue;
      candidates.push({ idx, posMm, distToIdeal: Math.abs(posMm - idealPos) });
    }

    // Order closest to ideal balanced spacing first
    candidates.sort((a, b) => a.distToIdeal - b.distToIdeal);

    let explored = 0;
    const beforeCount = solutions.length;
    for (const c of candidates) {
      if (solutions.length >= maxSolutions) return;
      if (explored >= perBranchCap && solutions.length > beforeCount) break;
      explored += 1;
      chosen.push(c.idx);
      dfsBalanced(c.posMm, c.idx + 1, chosen, perBranchCap);
      chosen.pop();
    }
  }

  // Diversify across all feasible starting stud indices so shifted periodic patterns
  // (e.g. [1,7,13], [3,9,15], [5,11,17] on large 360deg arcs) are always discovered.
  const firstIdealPiece = (totalCutWithEndTrimsMm + 2 * targetCount * jointAllowancePerSideMm) / (targetCount + 1);
  const firstIdealPos = firstIdealPiece - jointAllowancePerSideMm;
  const firstCandidates: { idx: number; posMm: number; dist: number }[] = [];
  for (let idx = interiorStart; idx <= interiorEnd - targetCount + 1; idx++) {
    const posMm = studPositionsMm[idx]!;
    if (posMm <= 1e-6) continue;
    const firstLenMm = posMm + jointAllowancePerSideMm;
    if (!pieceFitsSpan(firstLenMm, usefulSpanMm)) {
      if (firstLenMm > usefulSpanMm + 1e-6) break;
      continue;
    }
    if (allowedIndices && !allowedIndices[idx]) continue;
    firstCandidates.push({ idx, posMm, dist: Math.abs(posMm - firstIdealPos) });
  }

  // Interleave earliest-to-latest starting studs with balanced-first so both small & multi-layer shifted sets appear early
  const orderedFirst: typeof firstCandidates = [];
  const byEarliest = [...firstCandidates];
  const byIdeal = [...firstCandidates].sort((a, b) => a.dist - b.dist);
  const pickedFirst = new Set<number>();
  for (let i = 0; i < firstCandidates.length; i++) {
    const a = byEarliest[i]!;
    if (!pickedFirst.has(a.idx)) {
      pickedFirst.add(a.idx);
      orderedFirst.push(a);
    }
    const b = byIdeal[i]!;
    if (!pickedFirst.has(b.idx)) {
      pickedFirst.add(b.idx);
      orderedFirst.push(b);
    }
  }

  const perStartCap = Math.max(2, Math.ceil(maxSolutions / Math.max(1, orderedFirst.length)));
  for (const first of orderedFirst) {
    if (solutions.length >= maxSolutions) break;
    const startLimit = Math.min(maxSolutions, solutions.length + perStartCap);
    const chosen = [first.idx];
    const savedMax = maxSolutions;
    // Temporarily explore up to startLimit solutions from this first stud
    const localBefore = solutions.length;
    dfsBalanced(first.posMm, first.idx + 1, chosen, 4);
    if (solutions.length > startLimit && localBefore < savedMax) {
      // Keep within overall cap
      solutions.length = Math.min(solutions.length, savedMax);
    }
  }

  return solutions;
}

function resolveLayerSpanLimit(
  layerIndex: number,
  input: PlaceCurveSeamsInput,
): number | undefined {
  const fromLayerLimits = input.layerSheetLimits?.[layerIndex];
  if (fromLayerLimits !== undefined) {
    return typeof fromLayerLimits === 'number'
      ? fromLayerLimits
      : fromLayerLimits.usefulSheetSpanMm;
  }
  const fromLayerMax = input.layerMaxSheetSpansMm?.[layerIndex];
  if (fromLayerMax !== undefined) {
    return fromLayerMax;
  }
  return input.maxSheetSpanMm;
}

/**
 * Places seams on shared vertical stud angular coordinates across skin layers,
 * enforcing non-aligned seams, stagger distance, and dual-edge seating width
 * (auto-inserting AUXILIARY_DOUBLE_STUD BOM items when standard stud width is insufficient).
 */
export function placeCurveSeams(input: PlaceCurveSeamsInput): SeamPlacementResult {
  const {
    partId,
    arcIndex,
    layers,
    studs,
    maxSheetSpanMm,
    policy = { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    standardStudWidthMm = 18,
    minEdgeBearingMm = 18,
    seamJointAllowancePerSideMm = 0,
    forceSeamLayers = [],
  } = input;

  if (!Number.isFinite(seamJointAllowancePerSideMm) || seamJointAllowancePerSideMm < 0) {
    return blockedSeams([{
      code: 'INVALID_ALLOWANCE',
      severity: 'BLOCKED',
      message: 'seamJointAllowancePerSideMm must be a finite non-negative number.',
      anchor: { partId, field: 'seamJointAllowancePerSideMm' },
    }]);
  }

  if (
    (maxSheetSpanMm !== undefined && (!Number.isFinite(maxSheetSpanMm) || maxSheetSpanMm <= 0)) ||
    !Number.isFinite(standardStudWidthMm) || standardStudWidthMm <= 0 ||
    !Number.isFinite(minEdgeBearingMm) || minEdgeBearingMm <= 0
  ) {
    return blockedSeams([{
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'Seam placement span, stud width, and edge bearing must be positive numbers.',
      anchor: { partId, field: 'maxSheetSpanMm' },
    }]);
  }

  const parsedPolicy = seamPolicySchema.safeParse(policy);
  if (!parsedPolicy.success) {
    return blockedSeams([{
      code: 'INVALID_SEAM_POLICY',
      severity: 'BLOCKED',
      message: parsedPolicy.error.issues[0]?.message ?? 'Invalid seam policy.',
      anchor: { partId, field: 'seams' },
    }]);
  }

  const issues: DfmIssue[] = [];
  const minStaggerMm = parsedPolicy.data.minStaggerMm;
  if (minStaggerMm < 300) {
    issues.push({
      code: 'SEAM_STAGGER_BELOW_WORKSHOP_MIN',
      severity: 'WARNING',
      message: `Configured seam stagger (${minStaggerMm}mm) is below the 300mm workshop minimum.`,
      anchor: { partId, field: 'seams.minStaggerMm' },
      suggestedFix: { action: 'set', field: 'minStaggerMm', value: 300 },
    });
  }

  const resolvedSpanByLayer = new Map<number, number>();
  const layerSpanInfo = new Map<
    number,
    { usefulSheetSpanMm: number; lead: number; rawArc: number; tail: number; totalCutWithEndTrims: number }
  >();

  for (const layer of layers) {
    const resolvedSpan = resolveLayerSpanLimit(layer.layerIndex, input);
    if (resolvedSpan === undefined) {
      return blockedSeams([
        ...issues,
        {
          code: 'SHEET_LIMIT_MISSING',
          severity: 'BLOCKED',
          message: `No useful sheet span limit resolved for curved layer ${layer.layerIndex}.`,
          anchor: { partId, field: 'layerSheetLimits' },
        },
      ]);
    }
    if (!Number.isFinite(resolvedSpan) || resolvedSpan <= 0) {
      return blockedSeams([
        ...issues,
        {
          code: 'INVALID_DIMENSIONS',
          severity: 'BLOCKED',
          message: `Useful sheet span for layer ${layer.layerIndex} must be a positive finite number.`,
          anchor: { partId, field: 'layerSheetLimits' },
        },
      ]);
    }

    const rawArc = layer.rawDevelopedArcMm ?? layer.developedArcMm;
    const lead = (layer.straightStartMm ?? 0) + (layer.trimAllowanceStartMm ?? 0);
    const midStraight = layer.additionalStraightMm ?? 0;
    const tail = (layer.straightEndMm ?? 0) + (layer.trimAllowanceEndMm ?? 0);
    const totalCutWithEndTrims = lead + rawArc + midStraight + tail;

    resolvedSpanByLayer.set(layer.layerIndex, resolvedSpan);
    layerSpanInfo.set(layer.layerIndex, {
      usefulSheetSpanMm: resolvedSpan,
      lead,
      rawArc,
      tail,
      totalCutWithEndTrims,
    });
  }

  const layersNeedingSeams = layers.filter(l => {
    const info = layerSpanInfo.get(l.layerIndex)!;
    return !pieceFitsSpan(info.totalCutWithEndTrims, info.usefulSheetSpanMm) ||
      forceSeamLayers.includes(l.layerIndex);
  });

  if (layersNeedingSeams.length === 0) {
    return {
      status: issues.length > 0 ? 'WARNING' : 'OK',
      issues,
      layerPlacements: [],
      auxiliaryStuds: [],
    };
  }

  if (studs.length < 3) {
    return blockedSeams([
      ...issues,
      {
        code: 'SEAM_PLACEMENT_INFEASIBLE',
        severity: 'BLOCKED',
        message: 'At least 3 vertical studs (including interior support stud) are required for seam placement.',
        anchor: { partId, field: 'studs' },
        suggestedFix: { action: 'reduce', field: 'studSpacingMm' },
      },
    ]);
  }

  const sortedStuds = [...studs].sort((a, b) =>
    input.useShellArcPositions ? a.arcPositionMm - b.arcPositionMm : a.thetaRad - b.thetaRad,
  );

  const resolveStudPosMm = (st: VerticalSlottedStudSpec, layer: DevelopedSkinLayer, lead: number): number => {
    if (input.useShellArcPositions) {
      const layerEntry = st.layerArcPositionsMm?.find(x => x.layerIndex === layer.layerIndex);
      const basePos = layerEntry ? layerEntry.arcPositionMm : st.arcPositionMm;
      return basePos + (layer.trimAllowanceStartMm ?? 0);
    }
    return lead + st.thetaRad * layer.neutralAxisRadiusMm;
  };

  // Precompute stud blank positions and minimum required seams per layer needing partitioning
  const layerMeta = new Map<
    number,
    {
      studPositionsMm: number[];
      totalCutWithEndTrims: number;
      usefulSheetSpanMm: number;
      lead: number;
      minSeams: number;
      maxSeams: number;
    }
  >();
  for (const layer of layersNeedingSeams) {
    const info = layerSpanInfo.get(layer.layerIndex)!;
    const studPositionsMm = sortedStuds.map(st => resolveStudPosMm(st, layer, info.lead));
    const force = forceSeamLayers.includes(layer.layerIndex);
    const minSeams = computeMinSeamCount(
      studPositionsMm,
      info.totalCutWithEndTrims,
      info.usefulSheetSpanMm,
      seamJointAllowancePerSideMm,
      force,
    );
    if (minSeams === null || minSeams === 0) {
      return blockedSeams([
        ...issues,
        {
          code: 'SEAM_PLACEMENT_INFEASIBLE',
          severity: 'BLOCKED',
          message: `Layer ${layer.layerIndex} (${round2(info.totalCutWithEndTrims)}mm) cannot be partitioned into <= ${info.usefulSheetSpanMm}mm segments on available vertical studs.`,
          anchor: { partId, field: 'layerSheetLimits' },
          suggestedFix: { action: 'increase', field: 'maxSheetSpanMm' },
        },
      ]);
    }
    layerMeta.set(layer.layerIndex, {
      studPositionsMm,
      totalCutWithEndTrims: info.totalCutWithEndTrims,
      usefulSheetSpanMm: info.usefulSheetSpanMm,
      lead: info.lead,
      minSeams,
      maxSeams: Math.max(minSeams, sortedStuds.length - 2),
    });
  }

  // Order layers consistently (smallest radius / lowest layerIndex first)
  const orderedLayers = [...layersNeedingSeams].sort((a, b) => a.layerIndex - b.layerIndex);
  const remainingMinSeamsAfter = new Array<number>(orderedLayers.length).fill(0);
  for (let i = orderedLayers.length - 2; i >= 0; i--) {
    const nextLayer = orderedLayers[i + 1]!;
    remainingMinSeamsAfter[i] = remainingMinSeamsAfter[i + 1]! + layerMeta.get(nextLayer.layerIndex)!.minSeams;
  }

  interface ChosenLayer {
    layer: DevelopedSkinLayer;
    studIndices: number[];
  }

  let bestSolution: ChosenLayer[] | null = null;
  let bestTotalSeams = Infinity;
  let bestMinStagger = -1;
  let evalCount = 0;

  function computeAllowedMask(
    candidateLayer: DevelopedSkinLayer,
    placed: ChosenLayer[],
  ): boolean[] | null {
    if (placed.length === 0) return null;
    const allowed = new Array<boolean>(sortedStuds.length).fill(true);
    allowed[0] = false;
    allowed[sortedStuds.length - 1] = false;

    for (const prev of placed) {
      const refRadius = Math.min(candidateLayer.neutralAxisRadiusMm, prev.layer.neutralAxisRadiusMm);
      for (const idxB of prev.studIndices) {
        const thetaB = sortedStuds[idxB]!.thetaRad;
        const posB = sortedStuds[idxB]!.arcPositionMm;
        for (let idxA = 1; idxA < sortedStuds.length - 1; idxA++) {
          if (!allowed[idxA]) continue;
          if (idxA === idxB) {
            allowed[idxA] = false;
            continue;
          }
          const thetaA = sortedStuds[idxA]!.thetaRad;
          const posA = sortedStuds[idxA]!.arcPositionMm;
          const distMm = input.useShellArcPositions
            ? Math.abs(posA - posB)
            : Math.abs(thetaA - thetaB) * refRadius;
          if ((!input.useShellArcPositions && Math.abs(thetaA - thetaB) <= 1e-9) || distMm < minStaggerMm - 1e-6) {
            allowed[idxA] = false;
          }
        }
      }
    }
    return allowed;
  }

  function minStaggerAgainstPlaced(
    candidateLayer: DevelopedSkinLayer,
    candidateIndices: number[],
    placed: ChosenLayer[],
  ): number {
    let minAchieved = Infinity;
    for (const prev of placed) {
      const refRadius = Math.min(candidateLayer.neutralAxisRadiusMm, prev.layer.neutralAxisRadiusMm);
      for (const idxA of candidateIndices) {
        const thetaA = sortedStuds[idxA]!.thetaRad;
        const posA = sortedStuds[idxA]!.arcPositionMm;
        for (const idxB of prev.studIndices) {
          const d = input.useShellArcPositions
            ? Math.abs(posA - sortedStuds[idxB]!.arcPositionMm)
            : Math.abs(thetaA - sortedStuds[idxB]!.thetaRad) * refRadius;
          if (d < minAchieved) minAchieved = d;
        }
      }
    }
    return minAchieved;
  }

  function search(
    depth: number,
    placed: ChosenLayer[],
    totalSeams: number,
    currentMinStagger: number,
  ) {
    if (bestSolution !== null && totalSeams + remainingMinSeamsAfter[depth - 1]! > bestTotalSeams) return;
    if (bestSolution !== null && evalCount >= 2_500) return;

    if (depth === orderedLayers.length) {
      evalCount += 1;
      if (
        bestSolution === null ||
        totalSeams < bestTotalSeams ||
        (totalSeams === bestTotalSeams && currentMinStagger > bestMinStagger)
      ) {
        bestSolution = placed.map(p => ({ ...p, studIndices: [...p.studIndices] }));
        bestTotalSeams = totalSeams;
        bestMinStagger = currentMinStagger;
      }
      return;
    }

    const layer = orderedLayers[depth]!;
    const meta = layerMeta.get(layer.layerIndex)!;
    const allowedMask = computeAllowedMask(layer, placed);
    const maxExtraSeams = orderedLayers.length > 1 ? 2 : 0;
    const maxCountToTry = Math.min(meta.maxSeams, meta.minSeams + maxExtraSeams);

    for (let targetCount = meta.minSeams; targetCount <= maxCountToTry; targetCount++) {
      if (bestSolution !== null && totalSeams + targetCount + remainingMinSeamsAfter[depth]! > bestTotalSeams) {
        break;
      }
      const maxCands = depth === 0 ? 48 : 24;
      const candidates = generateBalancedPartitionsForCount(
        meta.studPositionsMm,
        meta.totalCutWithEndTrims,
        meta.usefulSheetSpanMm,
        seamJointAllowancePerSideMm,
        targetCount,
        allowedMask,
        maxCands,
      );

      for (const indices of candidates) {
        const stepStagger = minStaggerAgainstPlaced(layer, indices, placed);
        placed.push({ layer, studIndices: indices });
        search(
          depth + 1,
          placed,
          totalSeams + indices.length,
          Math.min(currentMinStagger, stepStagger),
        );
        placed.pop();
        if (bestSolution !== null && orderedLayers.length === 1) return;
        if (bestSolution !== null && evalCount >= 2_500) return;
      }
    }
  }

  search(0, [], 0, Infinity);

  if (!bestSolution) {
    return blockedSeams([
      ...issues,
      {
        code: 'SEAM_PLACEMENT_INFEASIBLE',
        severity: 'BLOCKED',
        message: `No non-aligned seam placement exists satisfying minStaggerMm=${minStaggerMm}mm and per-layer sheet span limits.`,
        anchor: { partId, field: 'seams' },
        suggestedFix: { action: 'adjust', field: 'studSpacingMm' },
      },
    ]);
  }

  const chosenByLayerIndex = new Map<number, ChosenLayer>();
  for (const item of bestSolution as ChosenLayer[]) {
    chosenByLayerIndex.set(item.layer.layerIndex, item);
  }

  const requiredDualSeatingWidthMm = 2 * minEdgeBearingMm;
  const allAuxStuds: AuxiliaryDoubleStudBom[] = [];
  const layerPlacements: LayerSeamPlacement[] = [];

  for (const layer of layers) {
    const chosen = chosenByLayerIndex.get(layer.layerIndex);
    if (!chosen) continue;

    const info = layerSpanInfo.get(layer.layerIndex)!;
    const useStage2CutRounding =
      input.seamJointAllowancePerSideMm !== undefined ||
      input.layerSheetLimits !== undefined ||
      input.layerMaxSheetSpansMm !== undefined ||
      layer.rawCutLengthMm !== undefined;

    const seams: PlacedSeamRecord[] = [];
    const layerAuxStuds: AuxiliaryDoubleStudBom[] = [];
    const rawPieceLengthsMm: number[] = [];
    const pieceLengthsMm: number[] = [];
    let prevPosMm = 0;
    let prevArcLegacy = 0;

    for (let sIdx = 0; sIdx < chosen.studIndices.length; sIdx++) {
      const stud = sortedStuds[chosen.studIndices[sIdx]!]!;
      const posMm = resolveStudPosMm(stud, layer, info.lead);
      const rawArcPosMm = input.useShellArcPositions
        ? posMm - (layer.trimAllowanceStartMm ?? 0)
        : stud.thetaRad * layer.neutralAxisRadiusMm;
      const arcPosMm = round2(rawArcPosMm);
      const rawLen = sIdx === 0
        ? posMm + seamJointAllowancePerSideMm
        : (posMm - prevPosMm) + 2 * seamJointAllowancePerSideMm;

      rawPieceLengthsMm.push(rawLen);
      pieceLengthsMm.push(
        useStage2CutRounding
          ? roundToCutPrecisionMm(rawLen)
          : round2(arcPosMm - prevArcLegacy),
      );
      prevPosMm = posMm;
      prevArcLegacy = arcPosMm;

      const effectiveStandardWidth = Math.min(stud.widthMm, standardStudWidthMm);
      const needsAux = effectiveStandardWidth < requiredDualSeatingWidthMm - 1e-6;
      const supportWidthMm = needsAux
        ? round2(Math.max(requiredDualSeatingWidthMm, 2 * standardStudWidthMm))
        : stud.widthMm;

      seams.push({
        seamId: arcIndex !== undefined
          ? `arc${arcIndex}-layer${layer.layerIndex}-seam-${sIdx}`
          : `layer${layer.layerIndex}-seam-${sIdx}`,
        studId: stud.studId,
        thetaRad: stud.thetaRad,
        arcPositionMm: arcPosMm,
        support: 'VERTICAL_STUD_CENTER',
        supportStudWidthMm: supportWidthMm,
        auxiliaryDoubleStudInserted: needsAux,
      });

      if (needsAux) {
        const aux: AuxiliaryDoubleStudBom = {
          kind: 'AUXILIARY_DOUBLE_STUD',
          studId: stud.studId,
          thetaRad: stud.thetaRad,
          arcPositionMm: stud.arcPositionMm,
          widthMm: supportWidthMm,
          heightMm: stud.heightMm,
          role: 'HIDDEN_SUBSTRUCTURE',
          sheetNestable: true,
          materialCostExempt: false,
          edgeBands: {},
          finish: 'RAW',
        };
        layerAuxStuds.push(aux);
        allAuxStuds.push(aux);
      }
    }

    const lastRawLen = (info.totalCutWithEndTrims - prevPosMm) + seamJointAllowancePerSideMm;
    rawPieceLengthsMm.push(lastRawLen);
    pieceLengthsMm.push(
      useStage2CutRounding
        ? roundToCutPrecisionMm(lastRawLen)
        : round2(layer.developedArcMm - prevArcLegacy),
    );

    layerPlacements.push({
      partId,
      ...(arcIndex !== undefined ? { arcIndex } : {}),
      layerIndex: layer.layerIndex,
      usefulSheetSpanMm: info.usefulSheetSpanMm,
      seamJointAllowancePerSideMm,
      seams,
      ...(Number.isFinite(bestMinStagger) ? { minAchievedStaggerMm: round2(bestMinStagger) } : {}),
      rawPieceLengthsMm,
      pieceLengthsMm,
      auxiliaryStuds: layerAuxStuds,
    });
  }

  return {
    status: issues.some(i => i.severity === 'WARNING') ? 'WARNING' : 'OK',
    issues,
    layerPlacements,
    auxiliaryStuds: allAuxStuds,
    ...(Number.isFinite(bestMinStagger) ? { minAchievedStaggerMm: round2(bestMinStagger) } : {}),
  };
}
