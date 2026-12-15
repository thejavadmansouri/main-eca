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
  maxOverlapDepthMm: number;
  remainingWebMm: number;
  bevelEdgeInterference: boolean;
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

  if (input.optionCncOps && input.optionCncOps.length > 0) {
    cncOps.push(...input.optionCncOps);
  }
  if (input.overrideCncOps && input.overrideCncOps.length > 0) {
    cncOps.push(...input.overrideCncOps);
  }

  const maxFrontDepthMm = regions
    .filter(r => r.face === 'FRONT')
    .reduce((max, r) => Math.max(max, r.depthMm), 0);

  const bevelEdgeInterference =
    input.explicitBevelInterference ?? elementsRes.bevelEdgeInterference;

  const consumableLinearMeters = round3(
    elementsRes.consumables.reduce((sum, c) => sum + c.linearMeters, 0),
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
    maxOverlapDepthMm: elementsRes.maxOverlapDepthMm,
    remainingWebMm: elementsRes.remainingWebMm,
    bevelEdgeInterference,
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
    maxOverlapDepthMm: elementsRes.maxOverlapDepthMm,
    remainingWebMm: elementsRes.remainingWebMm,
    bevelEdgeInterference,
    summary,
  };
}
