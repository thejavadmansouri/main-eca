import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import {
  type CanvasDivider,
  type CanvasRect,
  type FaceCanvas,
  type SolvedFaceZone,
  solveFaceCanvas,
} from '../face-canvas.js';
import {
  type MachiningRegion,
  type SolvedLinearStripGeometry,
  solveMachiningOperations,
} from './machining-operations.js';
import {
  solveSurfaceElements,
  type SurfaceAccessoryBomItem,
  type SurfaceBevelAngles,
  type SurfaceConsumableBomItem,
} from './surface-elements.js';
import {
  type StaveSurfaceSpec,
  type StaveSurfaceSpecInput,
  staveSurfaceSpecSchema,
} from './surface-schema.js';
import {
  type FaceFeatureOp,
  type GlassInfillPartSpec,
  type SolvedFaceFeaturesResult,
  solveFaceFeatures,
} from './face-features.js';
import {
  type PositiveVolumeBomPartSpec,
  type PositiveVolumeOpInput,
  type SolvedPositiveVolumesResult,
  solvePositiveVolumes,
  type ThroughCutoutRectInput,
} from './positive-volumes.js';

export interface SurfaceSummarySnapshot {
  faceId: string;
  partId?: string;
  templateModelCode?: string;
  machiningOpKinds: string[];
  elementCount: number;
  consumableLinearMeters: number;
  accessoryCount: number;
  maxOverlapDepthMm: number;
  remainingWebMm: number;
  bevelEdgeInterference: boolean;
  positiveVolumeCount?: number;
  maxFrontProtrusionMm?: number;
  maxBackProtrusionMm?: number;
  maxBackDepthMm?: number;
}

export interface SolveSurfaceInput {
  faceId: string;
  partId?: string;
  panelWidthMm: number;
  panelHeightMm: number;
  panelThicknessMm: number;
  minRemainingWebMm?: number;
  bevels?: SurfaceBevelAngles;
  hingeCupDepthMm?: number;
  canvas?: FaceCanvas;
  surface?: StaveSurfaceSpec | StaveSurfaceSpecInput;
  faceFeatures?: readonly FaceFeatureOp[];
  positiveVolumes?: readonly PositiveVolumeOpInput[];
  minEdgeBearingMm?: number;
  toolDiameterMm?: number;
  overrideCncOps?: Record<string, unknown>[];
  optionCncOps?: Record<string, unknown>[];
  explicitBevelInterference?: boolean;
}

export interface SolvedSurfacePlan {
  status: DfmStatus;
  issues: DfmIssue[];
  faceId: string;
  panelWidthMm: number;
  panelHeightMm: number;
  innerFrame: CanvasRect | null;
  dividers: CanvasDivider[];
  zones: SolvedFaceZone[];
  datumAlign?: { datumId: string; axis: 'X' | 'Y'; offsetMm: number };
  nonFlatZones: SolvedFaceZone[];
  cncOps: Record<string, unknown>[];
  requiresCnc: boolean;
  regions: MachiningRegion[];
  linearStrips: SolvedLinearStripGeometry[];
  consumables: SurfaceConsumableBomItem[];
  accessories: SurfaceAccessoryBomItem[];
  capitalClearance: { topMm: number; bottomMm: number };
  maxFrontDepthMm: number;
  maxBackDepthMm: number;
  maxFrontProtrusionMm: number;
  maxBackProtrusionMm: number;
  maxOverlapDepthMm: number;
  remainingWebMm: number;
  bevelEdgeInterference: boolean;
  featuresPlan?: SolvedFaceFeaturesResult;
  glassInfills: GlassInfillPartSpec[];
  positiveVolumesPlan?: SolvedPositiveVolumesResult;
  positiveVolumeBomParts: PositiveVolumeBomPartSpec[];
  summary: SurfaceSummarySnapshot;
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

function collectZonesAndRegions(
  zones: readonly SolvedFaceZone[],
): { nonFlatZones: SolvedFaceZone[]; regions: MachiningRegion[]; maxDepthMm: number } {
  const nonFlatZones: SolvedFaceZone[] = [];
  const regions: MachiningRegion[] = [];
  let maxDepthMm = 0;

  const walk = (list: readonly SolvedFaceZone[]) => {
    for (const z of list) {
      if (z.profile !== 'FLAT') {
        nonFlatZones.push(z);
        const depth = typeof z.depthMm === 'number' && z.depthMm > 0 ? z.depthMm : 0;
        if (depth > maxDepthMm) maxDepthMm = depth;
        if (depth > 0) {
          regions.push({
            opId: z.id,
            kind: 'CANVAS_ZONE',
            xMm: z.xMm,
            yMm: z.yMm,
            widthMm: z.widthMm,
            heightMm: z.heightMm,
            depthMm: depth,
            face: 'FRONT',
          });
        }
      }
      if (z.zones && z.zones.length > 0) {
        walk(z.zones);
      }
    }
  };
  walk(zones);
  return { nonFlatZones, regions, maxDepthMm: round3(maxDepthMm) };
}

export function solveSurfaceSpec(input: SolveSurfaceInput): SolvedSurfacePlan {
  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    faceId: input.faceId,
  };

  const issues: DfmIssue[] = [];
  let parsedSurface: StaveSurfaceSpec | undefined;

  if (input.surface !== undefined) {
    const parsed = staveSurfaceSpecSchema.safeParse(input.surface);
    if (!parsed.success) {
      issues.push({
        code: 'SURFACE_INVALID_SPEC',
        severity: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Invalid StaveSurfaceSpec.',
        anchor: { ...anchor, field: 'surface' },
      });
    } else {
      parsedSurface = parsed.data;
    }
  }

  const effectiveCanvas = input.canvas ?? parsedSurface?.faceCanvas;
  const machiningOps = parsedSurface?.machiningOperations ?? [];
  const hasPrimaryLayoutOp = machiningOps.some(
    op => op.kind === 'DOOR_FRAME' || op.kind === 'FLUTED' || op.kind === 'KAF_TARASH',
  );

  let innerFrame: CanvasRect | null = null;
  let dividers: CanvasDivider[] = [];
  let zones: SolvedFaceZone[] = [];
  let datumAlign: { datumId: string; axis: 'X' | 'Y'; offsetMm: number } | undefined;
  let nonFlatZones: SolvedFaceZone[] = [];
  const regions: MachiningRegion[] = [];
  const cncOps: Record<string, unknown>[] = [];
  const linearStrips: SolvedLinearStripGeometry[] = [];

  if (effectiveCanvas) {
    const solvedCanvas = solveFaceCanvas(effectiveCanvas, {
      widthMm: input.panelWidthMm,
      heightMm: input.panelHeightMm,
    });
    if (solvedCanvas.status === 'BLOCKED') {
      if (!hasPrimaryLayoutOp) {
        issues.push(
          ...solvedCanvas.issues.map(iss => ({
            ...iss,
            anchor: { ...iss.anchor, ...anchor },
          })),
        );
      }
    } else {
      datumAlign = solvedCanvas.datumAlign;
      if (!hasPrimaryLayoutOp) {
        issues.push(...solvedCanvas.issues);
        innerFrame = solvedCanvas.innerFrame;
        dividers = solvedCanvas.dividers;
        zones = solvedCanvas.zones;
        const collected = collectZonesAndRegions(solvedCanvas.zones);
        nonFlatZones = collected.nonFlatZones;
        regions.push(...collected.regions);
        for (const z of collected.nonFlatZones) {
          cncOps.push({
            type: 'FACE_ZONE',
            zoneId: z.id,
            profile: z.profile,
            xMm: z.xMm,
            yMm: z.yMm,
            widthMm: z.widthMm,
            heightMm: z.heightMm,
            ...(z.depthMm !== undefined ? { depthMm: z.depthMm } : {}),
          });
        }
      }
    }
  }

  if (machiningOps.length > 0) {
    const solvedOps = solveMachiningOperations({
      panelWidthMm: input.panelWidthMm,
      panelHeightMm: input.panelHeightMm,
      operations: machiningOps,
      partId: input.partId,
      faceId: input.faceId,
    });
    issues.push(...solvedOps.issues);
    if (hasPrimaryLayoutOp) {
      innerFrame = solvedOps.innerFrame;
      dividers = solvedOps.dividers;
      zones = solvedOps.zones;
      nonFlatZones = collectZonesAndRegions(solvedOps.zones).nonFlatZones;
    }
    regions.push(...solvedOps.regions);
    cncOps.push(...solvedOps.cncOps);
    linearStrips.push(...solvedOps.linearStrips);
  }

  const elementsRes = solveSurfaceElements({
    panelWidthMm: input.panelWidthMm,
    panelHeightMm: input.panelHeightMm,
    panelThicknessMm: input.panelThicknessMm,
    minRemainingWebMm: input.minRemainingWebMm,
    bevels: input.bevels,
    elements: parsedSurface?.surfaceElements ?? [],
    accessories: parsedSurface?.independentAccessories ?? [],
    existingRegions: regions,
    existingLinearStrips: linearStrips,
    hingeCupDepthMm: input.hingeCupDepthMm ?? 0,
    partId: input.partId,
    faceId: input.faceId,
  });

  issues.push(...elementsRes.issues);
  regions.push(...elementsRes.regions);
  linearStrips.push(...elementsRes.elementGeometries);
  cncOps.push(...elementsRes.cncOps);

  const featuresStartIdx = regions.length;
  const combinedFeatures = [
    ...(parsedSurface?.faceFeatures ?? []),
    ...(input.faceFeatures ?? []),
  ];
  let featuresPlan: SolvedFaceFeaturesResult | undefined;
  let glassInfills: GlassInfillPartSpec[] = [];
  if (combinedFeatures.length > 0) {
    featuresPlan = solveFaceFeatures({
      panelWidthMm: input.panelWidthMm,
      panelHeightMm: input.panelHeightMm,
      panelThicknessMm: input.panelThicknessMm,
      features: combinedFeatures,
      minRemainingWebMm: input.minRemainingWebMm,
      minEdgeBearingMm: input.minEdgeBearingMm,
      toolDiameterMm: input.toolDiameterMm,
      existingRegions: regions,
      partId: input.partId,
      faceId: input.faceId,
    });
    issues.push(...featuresPlan.issues);
    regions.push(...featuresPlan.regions);
    cncOps.push(...featuresPlan.cncOps);
    glassInfills = featuresPlan.glassInfills;
  }

  // Front-vs-Back Remaining Web Guard across ALL negative regions (Layer 2 + Layer 3 + FaceFeatures)
  const minWeb = input.minRemainingWebMm ?? 4;
  interface NormalizedWebRegion {
    opId: string;
    face: 'FRONT' | 'BACK';
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    depthMm: number;
  }
  const normalizedBlindRegions: NormalizedWebRegion[] = [];
  for (let idx = 0; idx < regions.length; idx++) {
    const r = regions[idx]!;
    if (r.kind === 'CANVAS_ZONE' || r.depthMm <= 0) continue;
    // Through cutouts intentionally pierce the board; skip full-thickness cutouts in blind web guard
    if (r.depthMm >= input.panelThicknessMm - 0.01) continue;
    const isBottomLeftOrigin = idx >= featuresStartIdx;
    const minY = isBottomLeftOrigin ? r.yMm : input.panelHeightMm - (r.yMm + r.heightMm);
    normalizedBlindRegions.push({
      opId: r.opId,
      face: r.face,
      minX: r.xMm,
      maxX: r.xMm + r.widthMm,
      minY,
      maxY: minY + r.heightMm,
      depthMm: r.depthMm,
    });
  }

  const frontRegions = normalizedBlindRegions.filter(r => r.face === 'FRONT');
  const backRegions = normalizedBlindRegions.filter(r => r.face === 'BACK');
  let minPairWebMm = Number.POSITIVE_INFINITY;
  const seenFrontBackPairs = new Set<string>();

  for (const fr of frontRegions) {
    for (const br of backRegions) {
      const ox = Math.min(fr.maxX, br.maxX) - Math.max(fr.minX, br.minX);
      const oy = Math.min(fr.maxY, br.maxY) - Math.max(fr.minY, br.minY);
      if (ox <= 0.01 || oy <= 0.01) continue;
      const localWeb = round3(input.panelThicknessMm - (fr.depthMm + br.depthMm));
      if (localWeb < minPairWebMm) minPairWebMm = localWeb;

      const pairKey = [fr.opId, br.opId].sort().join('::');
      if (seenFrontBackPairs.has(pairKey)) continue;
      seenFrontBackPairs.add(pairKey);

      const alreadyReported = issues.some(
        iss =>
          (iss.code === 'FRONT_BACK_THROUGH_COLLISION' || iss.code === 'FRONT_BACK_THIN_WEB') &&
          iss.message.includes(`"${fr.opId}"`) &&
          iss.message.includes(`"${br.opId}"`),
      );
      if (alreadyReported) continue;

      const cx = round3((Math.max(fr.minX, br.minX) + Math.min(fr.maxX, br.maxX)) / 2);
      const cy = round3((Math.max(fr.minY, br.minY) + Math.min(fr.maxY, br.maxY)) / 2);
      if (localWeb <= 0) {
        issues.push({
          code: 'FRONT_BACK_THROUGH_COLLISION',
          severity: 'BLOCKED',
          message: `Opposing face operations "${fr.opId}" (FRONT ${fr.depthMm}mm) and "${br.opId}" (BACK ${br.depthMm}mm) pierce board (${input.panelThicknessMm}mm).`,
          anchor: { ...anchor, field: 'depthMm', point: { xMm: cx, yMm: cy } },
          suggestedFix: { action: 'reduce', field: 'depthMm' },
        });
      } else if (localWeb < minWeb) {
        issues.push({
          code: 'FRONT_BACK_THIN_WEB',
          severity: 'WARNING',
          message: `Opposing face operations "${fr.opId}" (FRONT ${fr.depthMm}mm) and "${br.opId}" (BACK ${br.depthMm}mm) leave thin web ${localWeb}mm (< ${minWeb}mm).`,
          anchor: { ...anchor, field: 'depthMm', point: { xMm: cx, yMm: cy } },
          suggestedFix: { action: 'reduce', field: 'depthMm' },
        });
      }
    }
  }

  // Positive Volumes (+Z: RAISED_PAD, APPLIED_MOLDING, POSITIVE_SLATS)
  const combinedPositiveVolumes = [
    ...(parsedSurface?.positiveVolumes ?? []),
    ...(input.positiveVolumes ?? []),
  ];
  let positiveVolumesPlan: SolvedPositiveVolumesResult | undefined;
  let positiveVolumeBomParts: PositiveVolumeBomPartSpec[] = [];
  if (combinedPositiveVolumes.length > 0) {
    const throughCutoutRects: ThroughCutoutRectInput[] = [
      ...(featuresPlan?.rectOpenings ?? [])
        .filter(ro => ro.through)
        .map(ro => ({
          id: ro.id,
          minXMm: ro.minXMm,
          maxXMm: ro.maxXMm,
          minYMm: ro.minYMm,
          maxYMm: ro.maxYMm,
        })),
      ...(featuresPlan?.holes ?? [])
        .filter(h => h.through)
        .map(h => ({
          id: h.id,
          minXMm: h.minXMm,
          maxXMm: h.maxXMm,
          minYMm: h.minYMm,
          maxYMm: h.maxYMm,
        })),
    ];
    positiveVolumesPlan = solvePositiveVolumes({
      panelWidthMm: input.panelWidthMm,
      panelHeightMm: input.panelHeightMm,
      panelThicknessMm: input.panelThicknessMm,
      volumes: combinedPositiveVolumes,
      throughCutoutRects,
      partId: input.partId,
      faceId: input.faceId,
    });
    issues.push(...positiveVolumesPlan.issues);
    positiveVolumeBomParts = positiveVolumesPlan.bomParts;
  }

  if (input.optionCncOps && input.optionCncOps.length > 0) {
    cncOps.push(...input.optionCncOps);
  }
  if (input.overrideCncOps && input.overrideCncOps.length > 0) {
    cncOps.push(...input.overrideCncOps);
  }

  const maxFrontDepthMm = regions
    .filter(r => r.face === 'FRONT' && r.depthMm < input.panelThicknessMm - 0.01)
    .reduce((max, r) => Math.max(max, r.depthMm), 0);

  const maxBackDepthMm = regions
    .filter(r => r.face === 'BACK' && r.depthMm < input.panelThicknessMm - 0.01)
    .reduce((max, r) => Math.max(max, r.depthMm), 0);

  const maxFrontProtrusionMm = positiveVolumesPlan?.maxFrontProtrusionMm ?? 0;
  const maxBackProtrusionMm = positiveVolumesPlan?.maxBackProtrusionMm ?? 0;

  const singleBlindMaxFeatureWeb =
    maxFrontDepthMm > 0 || maxBackDepthMm > 0
      ? round3(input.panelThicknessMm - Math.max(maxFrontDepthMm + (input.hingeCupDepthMm ?? 0), maxBackDepthMm))
      : input.panelThicknessMm;

  const effectiveRemainingWebMm = round3(
    Math.min(
      elementsRes.remainingWebMm,
      singleBlindMaxFeatureWeb,
      Number.isFinite(minPairWebMm) ? minPairWebMm : input.panelThicknessMm,
    ),
  );
  const effectiveMaxOverlapDepthMm = round3(
    Math.max(elementsRes.maxOverlapDepthMm, input.panelThicknessMm - effectiveRemainingWebMm),
  );

  const bevelEdgeInterference =
    input.explicitBevelInterference ?? elementsRes.bevelEdgeInterference;

  const consumableLinearMeters = round3(
    elementsRes.consumables.reduce((sum, c) => sum + c.linearMeters, 0) +
      (positiveVolumesPlan?.totalLinearMeters ?? 0),
  );

  const templateModelCode =
    parsedSurface?.appliedTemplateSnapshot?.modelCode ??
    parsedSurface?.appliedTemplateSnapshot?.code ??
    effectiveCanvas?.appliedTemplateSnapshot?.code;

  const summary: SurfaceSummarySnapshot = {
    faceId: input.faceId,
    ...(input.partId ? { partId: input.partId } : {}),
    ...(templateModelCode ? { templateModelCode } : {}),
    machiningOpKinds: Array.from(new Set(machiningOps.map(op => op.kind))),
    elementCount: (parsedSurface?.surfaceElements ?? []).length,
    consumableLinearMeters,
    accessoryCount: (parsedSurface?.independentAccessories ?? []).length,
    maxOverlapDepthMm: effectiveMaxOverlapDepthMm,
    remainingWebMm: effectiveRemainingWebMm,
    bevelEdgeInterference,
    ...(combinedPositiveVolumes.length > 0 ? { positiveVolumeCount: combinedPositiveVolumes.length } : {}),
    ...(maxFrontProtrusionMm > 0 ? { maxFrontProtrusionMm } : {}),
    ...(maxBackProtrusionMm > 0 ? { maxBackProtrusionMm } : {}),
    ...(maxBackDepthMm > 0 ? { maxBackDepthMm } : {}),
  };

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    faceId: input.faceId,
    panelWidthMm: input.panelWidthMm,
    panelHeightMm: input.panelHeightMm,
    innerFrame,
    dividers,
    zones,
    ...(datumAlign ? { datumAlign } : {}),
    nonFlatZones,
    cncOps,
    requiresCnc: cncOps.length > 0 || maxFrontDepthMm > 0,
    regions,
    linearStrips,
    consumables: elementsRes.consumables,
    accessories: elementsRes.accessories,
    capitalClearance: elementsRes.capitalClearance,
    maxFrontDepthMm: round3(maxFrontDepthMm),
    maxBackDepthMm: round3(maxBackDepthMm),
    maxFrontProtrusionMm: round3(maxFrontProtrusionMm),
    maxBackProtrusionMm: round3(maxBackProtrusionMm),
    maxOverlapDepthMm: effectiveMaxOverlapDepthMm,
    remainingWebMm: effectiveRemainingWebMm,
    bevelEdgeInterference,
    ...(featuresPlan ? { featuresPlan } : {}),
    glassInfills,
    ...(positiveVolumesPlan ? { positiveVolumesPlan } : {}),
    positiveVolumeBomParts,
    summary,
  };
}
