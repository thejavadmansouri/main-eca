import { z } from 'zod';
import { type MaterialRole, materialRoleSchema } from '../offcut-matching/index.js';
import { type SkinGrainDirection } from './layer-development.js';
import { type Dimensions, identifier, positiveMm } from '../validation/geometry-validation.js';
import { type PolygonColumnEdge, type PolygonColumnStaveBom } from '../geometry/polygon-column.js';
import {
  type ColumnBulkheadSpec,
  type CompositeColumn,
  type CompositeStripBomEntry,
} from '../geometry/composite-column.js';
import type { ColumnChainSpec } from '../geometry/column/column-schema.js';
import type { SolvedColumnChainResult } from '../geometry/column/column-solver.js';
import type { SolvedStaveDimension } from '../geometry/column/dimension-solver.js';
import {
  type StaveChainSegmentKinematics,
  solveStaveChain,
} from '../geometry/column/stave-chain.js';
import type { RectFilletedSolveResult } from '../geometry/column/fillet-solver.js';
import { type SolvedCurveArcDetail, type SolvedCurveArchResult } from '../geometry/curve-arch.js';

export const originConvention3DSchema = z.enum(['PART_CENTER', 'BOTTOM_LEFT_BACK']);
export type OriginConvention3D = z.infer<typeof originConvention3DSchema>;

export const axisConvention3DSchema = z.literal('RIGHT_HANDED_Y_UP_MM');
export type AxisConvention3D = z.infer<typeof axisConvention3DSchema>;

export const rotationOrder3DSchema = z.literal('XYZ');
export type RotationOrder3D = z.infer<typeof rotationOrder3DSchema>;

export const placementMode3DSchema = z.enum(['ASSEMBLED', 'DETACHED_PARTS']);
export type PlacementMode3D = z.infer<typeof placementMode3DSchema>;

export const grainAxis3DSchema = z.enum(['X', 'Y', 'Z', 'NONE']);
export type GrainAxis3D = z.infer<typeof grainAxis3DSchema>;

export const vec3MmSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});
export type Vec3Mm = z.infer<typeof vec3MmSchema>;

export const vec3RadSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});
export type Vec3Rad = z.infer<typeof vec3RadSchema>;

export const jointKind3DSchema = z.enum([
  'HINGE_CUP',
  'MITER',
  'BUTT',
  'BULKHEAD',
  'RIB',
  'STUD',
  'SEAM',
]);
export type JointKind3D = z.infer<typeof jointKind3DSchema>;

export const jointAnchor3DSchema = z.strictObject({
  anchorId: identifier,
  localPosMm: vec3MmSchema,
  normal: vec3MmSchema,
  jointKind: jointKind3DSchema,
});
export type JointAnchor3D = z.infer<typeof jointAnchor3DSchema>;

export const assemblyPlacement3DSchema = z.strictObject({
  partId: identifier,
  pieceInstanceId: identifier,
  studioRowId: identifier,
  partKey: identifier,
  partKind: z.enum(['COMPONENT', 'SUB_ASSEMBLY']),
  materialRole: materialRoleSchema,
  originConvention: originConvention3DSchema,
  axisConvention: axisConvention3DSchema,
  rotationOrder: rotationOrder3DSchema,
  placementMode: placementMode3DSchema,
  dimsMm: z.strictObject({
    widthMm: positiveMm,
    heightMm: positiveMm,
    depthMm: positiveMm,
  }),
  positionMm: vec3MmSchema,
  rotationRad: vec3RadSchema,
  frontFaceNormal: vec3MmSchema,
  grainAxis: grainAxis3DSchema,
  parentAssemblyId: identifier.nullable(),
  jointAnchors: z.array(jointAnchor3DSchema),
  explosionVector: z.strictObject({
    dx: z.number(),
    dy: z.number(),
    dz: z.number(),
  }),
});
export type AssemblyPlacement3D = z.infer<typeof assemblyPlacement3DSchema>;

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;
const round6 = (v: number): number => Math.round((v + Number.EPSILON) * 1_000_000) / 1_000_000;

function mapVerticalPanelGrainAxis(grainDirection: SkinGrainDirection | undefined): GrainAxis3D {
  if (grainDirection === 'LENGTHWISE') return 'Y';
  if (grainDirection === 'WIDTHWISE') return 'X';
  return 'NONE';
}

function mapHorizontalPlateGrainAxis(grainDirection: SkinGrainDirection | undefined): GrainAxis3D {
  if (grainDirection === 'LENGTHWISE') return 'X';
  if (grainDirection === 'WIDTHWISE') return 'Z';
  return 'NONE';
}

// A loose part keeps its local XY cut face, even when mounted flat or on its side.
export const boardPanelRoles = {
  SHELF: { labelFa: 'طبقه', plane: 'TOP' },
  SIDE_LEFT: { labelFa: 'دیواره چپ', plane: 'LEFT' },
  SIDE_RIGHT: { labelFa: 'دیواره راست', plane: 'RIGHT' },
  COUNTERTOP: { labelFa: 'صفحه رویی', plane: 'TOP' },
} as const;
export type BoardPanelRole = keyof typeof boardPanelRoles;

export function boardPanelRole(spec: { productCategory?: unknown; panelRole?: unknown }): BoardPanelRole | undefined {
  const key = spec.panelRole;
  return spec.productCategory === 'PANEL' && typeof key === 'string' &&
    Object.prototype.hasOwnProperty.call(boardPanelRoles, key) ? key as BoardPanelRole : undefined;
}

export interface FlatPanelPlacementInput {
  panelRole?: BoardPanelRole;
  studioRowId: string;
  partId: string;
  pieceInstanceIds: string[];
  materialRole: MaterialRole;
  finishedDims: Dimensions;
  thicknessMm: number;
  grainDirection: SkinGrainDirection;
  hasHingeCup?: boolean;
  hingeCount?: number;
  hingeSide?: string;
}

export function buildFlatPanelPlacements3D(input: FlatPanelPlacementInput): AssemblyPlacement3D[] {
  const { widthMm, heightMm } = input.finishedDims;
  const depthMm = input.thicknessMm;
  const plane = input.panelRole && boardPanelRoles[input.panelRole].plane;
  const horizontal = plane === 'TOP';
  const side = plane === 'LEFT' ? -1 : plane === 'RIGHT' ? 1 : 0;
  const normal = { x: side, y: horizontal ? 1 : 0, z: plane ? 0 : 1 };
  const localGrain = mapVerticalPanelGrainAxis(input.grainDirection);
  const grainAxis = (horizontal && localGrain === 'Y') || (side && localGrain === 'X') ? 'Z' : localGrain;
  const hingeCount = input.hasHingeCup ? Math.max(2, input.hingeCount ?? 2) : 0;
  const hingeOnRight = input.hingeSide === 'right';
  const hingeX = hingeOnRight ? round2(widthMm / 2 - 22.5) : round2(-widthMm / 2 + 22.5);

  const jointAnchors: JointAnchor3D[] = [];
  for (let h = 0; h < hingeCount; h++) {
    const frac = hingeCount === 1 ? 0.5 : h / (hingeCount - 1);
    const yOffset = round2((frac - 0.5) * Math.max(20, heightMm - 200));
    jointAnchors.push({
      anchorId: `hinge-cup-${h + 1}`,
      localPosMm: { x: hingeX, y: yOffset, z: round2(-depthMm / 2) },
      normal: { x: 0, y: 0, z: -1 },
      jointKind: 'HINGE_CUP',
    });
  }

  const gapMm = 40;
  return input.pieceInstanceIds.map((pInstId, idx) => ({
    partId: input.partId,
    pieceInstanceId: pInstId,
    studioRowId: input.studioRowId,
    partKey: 'panel',
    partKind: 'COMPONENT',
    materialRole: input.materialRole,
    originConvention: 'PART_CENTER',
    axisConvention: 'RIGHT_HANDED_Y_UP_MM',
    rotationOrder: 'XYZ',
    placementMode: 'ASSEMBLED',
    dimsMm: { widthMm, heightMm, depthMm },
    positionMm: {
      x: round2(idx * ((side ? depthMm : widthMm) + gapMm)),
      y: round2((horizontal ? depthMm : heightMm) / 2),
      z: 0,
    },
    rotationRad: { x: horizontal ? -Math.PI / 2 : 0, y: side * Math.PI / 2, z: 0 },
    frontFaceNormal: { ...normal },
    grainAxis,
    parentAssemblyId: null,
    jointAnchors,
    explosionVector: { dx: normal.x * 60, dy: normal.y * 60, dz: normal.z * 60 },
  }));
}

export interface ResolvedPlatePlacement3DInput {
  id: string;
  partId: string;
  partKey: string;
  plateKind: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
  zCenterMm: number;
  widthMm: number;
  depthMm: number;
  thicknessMm: number;
  materialRole: MaterialRole;
  grainDirection: SkinGrainDirection;
  pieceInstanceIdsByCol: string[];
  offsetXMm?: number;
  offsetZMm?: number;
}

function buildResolvedPlatePlacementsForColumn(opts: {
  plates: readonly ResolvedPlatePlacement3DInput[];
  colIdx: number;
  offsetX: number;
  totalHeightMm: number;
  studioRowId: string;
  subPieceId: string;
}): AssemblyPlacement3D[] {
  const out: AssemblyPlacement3D[] = [];
  for (const plate of opts.plates) {
    const pieceId = plate.pieceInstanceIdsByCol[opts.colIdx];
    if (!pieceId) continue;
    const expY =
      plate.plateKind === 'TOP_CAP'
        ? 110
        : plate.plateKind === 'BOTTOM_CAP'
          ? -110
          : plate.zCenterMm <= opts.totalHeightMm * 0.5
            ? -75
            : 75;
    out.push({
      partId: plate.partId,
      pieceInstanceId: pieceId,
      studioRowId: opts.studioRowId,
      partKey: plate.partKey,
      partKind: 'COMPONENT',
      materialRole: plate.materialRole,
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: Math.max(1, plate.widthMm),
        heightMm: Math.max(1, plate.depthMm),
        depthMm: Math.max(0.1, plate.thicknessMm),
      },
      positionMm: {
        x: round2(opts.offsetX + (plate.offsetXMm ?? 0)),
        y: round2(plate.zCenterMm),
        z: round2(plate.offsetZMm ?? 0),
      },
      rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 1, z: 0 },
      grainAxis: mapHorizontalPlateGrainAxis(plate.grainDirection),
      parentAssemblyId: opts.subPieceId,
      jointAnchors: [
        {
          anchorId: `${plate.partKey}-center`,
          localPosMm: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 1, z: 0 },
          jointKind: 'BULKHEAD',
        },
      ],
      explosionVector: { dx: 0, dy: expY, dz: 0 },
    });
  }
  return out;
}

export interface PolygonColumnPlacementInput {
  studioRowId: string;
  subPartId: string;
  subPieceIds: string[];
  heightMm: number;
  totalHeightMm?: number;
  staveBottomYMm?: number;
  thicknessMm: number;
  outerVertices: { xMm: number; yMm: number }[];
  edges: PolygonColumnEdge[];
  staves: PolygonColumnStaveBom[];
  stavePartIds: string[];
  stavePieceIdsByCol: string[][];
  staveGrainDirections: SkinGrainDirection[];
  staveRoles: MaterialRole[];
  bulkheads: ColumnBulkheadSpec[];
  bulkheadPartId?: string;
  bulkheadPieceIdsByCol?: string[][];
  resolvedPlates?: ResolvedPlatePlacement3DInput[];
}

export function buildPolygonColumnPlacements3D(input: PolygonColumnPlacementInput): AssemblyPlacement3D[] {
  const placements: AssemblyPlacement3D[] = [];
  const n = input.outerVertices.length;
  if (n < 3) return placements;

  const xs = input.outerVertices.map(v => v.xMm);
  const ys = input.outerVertices.map(v => v.yMm);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1, round2(maxX - minX));
  const spanZ = Math.max(1, round2(maxY - minY));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const colGapMm = 80;

  const totalH = round2(input.totalHeightMm ?? input.heightMm);
  const staveBaseY = input.staveBottomYMm ?? 0;

  for (let colIdx = 0; colIdx < input.subPieceIds.length; colIdx++) {
    const subPieceId = input.subPieceIds[colIdx]!;
    const offsetX = colIdx * (spanX + colGapMm);

    placements.push({
      partId: input.subPartId,
      pieceInstanceId: subPieceId,
      studioRowId: input.studioRowId,
      partKey: 'subassembly',
      partKind: 'SUB_ASSEMBLY',
      materialRole: 'VISIBLE_FACADE',
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: spanX,
        heightMm: totalH,
        depthMm: spanZ,
      },
      positionMm: {
        x: round2(offsetX),
        y: round2(totalH / 2),
        z: 0,
      },
      rotationRad: { x: 0, y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 0, z: 1 },
      grainAxis: 'NONE',
      parentAssemblyId: null,
      jointAnchors: [],
      explosionVector: { dx: 0, dy: 0, dz: 0 },
    });

    for (let i = 0; i < input.staves.length; i++) {
      const stave = input.staves[i]!;
      const pId = input.stavePartIds[i];
      const childPieceId = input.stavePieceIdsByCol[colIdx]?.[i];
      if (!pId || !childPieceId) continue;

      const a = input.outerVertices[i]!;
      const b = input.outerVertices[(i + 1) % n]!;
      const dx = b.xMm - a.xMm;
      const dy = b.yMm - a.yMm;
      const edgeLen = Math.hypot(dx, dy) || stave.widthMm;

      // 2D CCW outward normal is (dy, -dx)/len; mapping 2D (x, y) -> 3D (X=x-cx, Z=-(y-cy)) gives outward (dy/len, 0, dx/len)
      const nx = dy / edgeLen;
      const nz = dx / edgeLen;
      const midX = (a.xMm + b.xMm) / 2 - centerX;
      const midZ = -((a.yMm + b.yMm) / 2 - centerY);
      const rotY = round6(Math.atan2(nx, nz));

      const role = input.staveRoles[i] ?? (stave.role === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
      const grainDir = input.staveGrainDirections[i] ?? 'NONE';

      placements.push({
        partId: pId,
        pieceInstanceId: childPieceId,
        studioRowId: input.studioRowId,
        partKey: stave.partKey,
        partKind: 'COMPONENT',
        materialRole: role,
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: stave.widthMm,
          heightMm: stave.heightMm,
          depthMm: stave.thicknessMm,
        },
        positionMm: {
          x: round2(offsetX + midX - nx * (stave.thicknessMm / 2)),
          y: round2(staveBaseY + stave.heightMm / 2),
          z: round2(midZ - nz * (stave.thicknessMm / 2)),
        },
        rotationRad: { x: 0, y: rotY, z: 0 },
        frontFaceNormal: { x: round4(nx), y: 0, z: round4(nz) },
        grainAxis: mapVerticalPanelGrainAxis(grainDir),
        parentAssemblyId: subPieceId,
        jointAnchors: [
          {
            anchorId: `${stave.partKey}-left-miter`,
            localPosMm: { x: round2(-stave.widthMm / 2), y: 0, z: 0 },
            normal: { x: -1, y: 0, z: 0 },
            jointKind: 'MITER',
          },
          {
            anchorId: `${stave.partKey}-right-miter`,
            localPosMm: { x: round2(stave.widthMm / 2), y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            jointKind: 'MITER',
          },
        ],
        explosionVector: {
          dx: round2(nx * 100),
          dy: 0,
          dz: round2(nz * 100),
        },
      });
    }

    if (input.resolvedPlates && input.resolvedPlates.length > 0) {
      placements.push(
        ...buildResolvedPlatePlacementsForColumn({
          plates: input.resolvedPlates,
          colIdx,
          offsetX,
          totalHeightMm: totalH,
          studioRowId: input.studioRowId,
          subPieceId,
        }),
      );
    } else if (input.bulkheadPartId && input.bulkheadPieceIdsByCol?.[colIdx]) {
      const bhPieces = input.bulkheadPieceIdsByCol[colIdx]!;
      for (let bIdx = 0; bIdx < input.bulkheads.length; bIdx++) {
        const bh = input.bulkheads[bIdx]!;
        const bhPieceId = bhPieces[bIdx];
        if (!bhPieceId) continue;

        const bhW = Math.max(1, bh.widthMm ?? spanX - 2 * input.thicknessMm);
        const bhD = Math.max(1, bh.depthMm ?? spanZ - 2 * input.thicknessMm);
        const bhThick = bh.thicknessMm ?? input.thicknessMm;
        const clampedY = Math.min(Math.max(bhThick / 2, totalH - bhThick / 2), Math.max(bhThick / 2, bh.zMm));
        const expY = clampedY <= totalH * 0.5 ? -80 : 80;

        placements.push({
          partId: input.bulkheadPartId,
          pieceInstanceId: bhPieceId,
          studioRowId: input.studioRowId,
          partKey: bh.bulkheadId,
          partKind: 'COMPONENT',
          materialRole: bh.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: bhW,
            heightMm: bhD,
            depthMm: bhThick,
          },
          positionMm: {
            x: round2(offsetX),
            y: round2(clampedY),
            z: 0,
          },
          rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 1, z: 0 },
          grainAxis: 'NONE',
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${bh.bulkheadId}-center`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              jointKind: 'BULKHEAD',
            },
          ],
          explosionVector: { dx: 0, dy: expY, dz: 0 },
        });
      }
    }
  }

  return placements;
}

export interface CompositeColumnPlacementInput {
  studioRowId: string;
  mode: CompositeColumn['mode'];
  subPartId: string;
  subPieceIds: string[];
  heightMm: number;
  boundingDims: { widthMm: number; depthMm: number; heightMm: number } | null;
  bomEntries: CompositeStripBomEntry[];
  stripPartIds: Map<string, string>;
  stripPieceIdsByCol: Map<string, string[]>[];
  stripRoles: Map<string, MaterialRole>;
  stripGrainDirections: Map<string, SkinGrainDirection>;
  bulkheads: ColumnBulkheadSpec[];
  bulkheadPartId?: string;
  bulkheadPieceIdsByCol?: string[][];
  resolvedPlates?: ResolvedPlatePlacement3DInput[];
  totalHeightMm?: number;
  staveBottomYMm?: number;
  defaultThicknessMm: number;
  chainKinematics?: StaveChainSegmentKinematics[];
}

export function buildCompositeColumnPlacements3D(input: CompositeColumnPlacementInput): AssemblyPlacement3D[] {
  const placements: AssemblyPlacement3D[] = [];
  const isDetached = input.mode === 'CUSTOMER_CUTLIST' || input.boundingDims === null;

  if (isDetached) {
    // CUSTOMER_CUTLIST: emit clean separated rack positions with DETACHED_PARTS
    const rackGapMm = 40;
    const rowGapZMm = 120;
    for (let colIdx = 0; colIdx < input.subPieceIds.length; colIdx++) {
      const subPieceId = input.subPieceIds[colIdx]!;
      const colPieceMap = input.stripPieceIdsByCol[colIdx];
      let cursorX = 0;
      let maxStripW = 0;

      // Compute total rack width for subassembly bounding box
      const colEntries: Array<{
        bom: CompositeStripBomEntry;
        pId: string;
        pieceId: string;
      }> = [];
      for (const bom of input.bomEntries) {
        const pId = input.stripPartIds.get(bom.stripId) ?? input.stripPartIds.get(bom.partKey);
        const pieceList = colPieceMap?.get(bom.stripId) ?? [];
        if (!pId) continue;
        for (const pieceId of pieceList) {
          colEntries.push({ bom, pId, pieceId });
          maxStripW = Math.max(maxStripW, bom.widthMm);
        }
      }

      const totalRackW = Math.max(
        1,
        colEntries.reduce((acc, e, idx) => acc + e.bom.widthMm + (idx > 0 ? rackGapMm : 0), 0),
      );
      const zOffset = round2(colIdx * rowGapZMm);

      placements.push({
        partId: input.subPartId,
        pieceInstanceId: subPieceId,
        studioRowId: input.studioRowId,
        partKey: 'subassembly',
        partKind: 'SUB_ASSEMBLY',
        materialRole: 'VISIBLE_FACADE',
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'DETACHED_PARTS',
        dimsMm: {
          widthMm: round2(totalRackW),
          heightMm: round2(input.heightMm),
          depthMm: Math.max(1, input.bomEntries[0]?.thicknessMm ?? input.defaultThicknessMm),
        },
        positionMm: {
          x: round2(totalRackW / 2),
          y: round2(input.heightMm / 2),
          z: zOffset,
        },
        rotationRad: { x: 0, y: 0, z: 0 },
        frontFaceNormal: { x: 0, y: 0, z: 1 },
        grainAxis: 'NONE',
        parentAssemblyId: null,
        jointAnchors: [],
        explosionVector: { dx: 0, dy: 0, dz: 0 },
      });

      for (let idx = 0; idx < colEntries.length; idx++) {
        const { bom, pId, pieceId } = colEntries[idx]!;
        const cx = round2(cursorX + bom.widthMm / 2);
        cursorX += bom.widthMm + rackGapMm;

        const role = input.stripRoles.get(bom.stripId) ??
          (bom.role === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
        const grainDir = input.stripGrainDirections.get(bom.stripId) ?? 'NONE';

        placements.push({
          partId: pId,
          pieceInstanceId: pieceId,
          studioRowId: input.studioRowId,
          partKey: `strip-${bom.partKey}`,
          partKind: 'COMPONENT',
          materialRole: role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'DETACHED_PARTS',
          dimsMm: {
            widthMm: bom.widthMm,
            heightMm: bom.heightMm,
            depthMm: bom.thicknessMm,
          },
          positionMm: {
            x: cx,
            y: round2(bom.heightMm / 2),
            z: zOffset,
          },
          rotationRad: { x: 0, y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 0, z: 1 },
          grainAxis: mapVerticalPanelGrainAxis(grainDir),
          parentAssemblyId: subPieceId,
          jointAnchors: [],
          explosionVector: { dx: 0, dy: 0, dz: 50 },
        });
      }
    }
    return placements;
  }

  // PARAMETRIC_ASSEMBLY: place strips using true stave-chain kinematics (never 2π/n)
  const bDims = input.boundingDims!;
  const colGapMm = 80;

  const kinByKey = new Map<string, StaveChainSegmentKinematics>();
  if (input.chainKinematics && input.chainKinematics.length > 0) {
    for (const seg of input.chainKinematics) {
      kinByKey.set(seg.staveId, seg);
    }
  } else if (input.bomEntries.length > 0) {
    // Fallback when a raw strips array is passed without chainKinematics: run linear coplanar stave-chain
    const fallbackSpec: ColumnChainSpec = {
      kind: 'COMPOSITE_STRIPS',
      mode: 'STAVE_CHAIN',
      dimensionBasis: 'FINISHED_FACE',
      widthDistribution: 'AUTO_FROM_FORM',
      heightMm: input.heightMm,
      closedLoop: false,
      generateBulkheads: false,
      staves: input.bomEntries.map((bom, idx) => ({
        id: bom.partKey,
        quantity: 1 as const,
        widthMm: bom.widthMm,
        heightMm: bom.heightMm,
        thicknessMm: bom.thicknessMm,
        role: bom.role,
        ...(idx > 0
          ? {
              jointToPrev: {
                kind: 'NONE' as const,
                angleDeg: 0,
                deductFrom: 'NEITHER' as const,
              },
            }
          : {}),
        miterEdges: {
          left: { kind: 'NONE' as const, angleDeg: 0 },
          right: { kind: 'NONE' as const, angleDeg: 0 },
        },
      })),
    };
    const fallbackDims: SolvedStaveDimension[] = input.bomEntries.map((bom, idx) => ({
      staveId: bom.partKey,
      index: idx,
      finishedWidthMm: bom.widthMm,
      rawCutWidthMm: bom.widthMm,
      cutWidthWithOversizeMm: bom.widthMm,
      heightMm: bom.heightMm,
      thicknessMm: bom.thicknessMm,
      leftMiterCutExtraMm: 0,
      rightMiterCutExtraMm: 0,
      leftButtDeductMm: 0,
      rightButtDeductMm: 0,
      leftExtensionMm: 0,
      rightExtensionMm: 0,
      pressOversizePerSideMm: 0,
      cncTrimOversizePerSideMm: 0,
    }));
    const chainRes = solveStaveChain(fallbackSpec, fallbackDims);
    if (chainRes.status !== 'BLOCKED') {
      for (const seg of chainRes.segments) {
        kinByKey.set(seg.staveId, seg);
      }
    }
  }

  const totalH = round2(input.totalHeightMm ?? input.heightMm);
  const staveBaseY = input.staveBottomYMm ?? 0;

  for (let colIdx = 0; colIdx < input.subPieceIds.length; colIdx++) {
    const subPieceId = input.subPieceIds[colIdx]!;
    const offsetX = colIdx * (bDims.widthMm + colGapMm);
    const colPieceMap = input.stripPieceIdsByCol[colIdx];

    placements.push({
      partId: input.subPartId,
      pieceInstanceId: subPieceId,
      studioRowId: input.studioRowId,
      partKey: 'subassembly',
      partKind: 'SUB_ASSEMBLY',
      materialRole: 'VISIBLE_FACADE',
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: Math.max(1, bDims.widthMm),
        heightMm: totalH,
        depthMm: Math.max(1, bDims.depthMm),
      },
      positionMm: {
        x: round2(offsetX),
        y: round2(totalH / 2),
        z: 0,
      },
      rotationRad: { x: 0, y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 0, z: 1 },
      grainAxis: 'NONE',
      parentAssemblyId: null,
      jointAnchors: [],
      explosionVector: { dx: 0, dy: 0, dz: 0 },
    });

    for (let sIdx = 0; sIdx < input.bomEntries.length; sIdx++) {
      const bom = input.bomEntries[sIdx]!;
      const pId = input.stripPartIds.get(bom.partKey) ?? input.stripPartIds.get(bom.stripId);
      const pieceList = colPieceMap?.get(bom.partKey) ?? colPieceMap?.get(bom.stripId) ?? [];
      const pieceId = pieceList[0];
      if (!pId || !pieceId) continue;

      const kin = kinByKey.get(bom.partKey) ?? kinByKey.get(bom.stripId);
      const nx = kin ? kin.normal3D.x : 0;
      const nz = kin ? kin.normal3D.z : 1;
      const posX = offsetX + (kin ? kin.position3D.x : 0);
      const posZ = kin ? kin.position3D.z : 0;
      const rotY = kin ? kin.rotYRad : 0;

      const role = input.stripRoles.get(bom.partKey) ??
        input.stripRoles.get(bom.stripId) ??
        (bom.role === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
      const grainDir = input.stripGrainDirections.get(bom.partKey) ??
        input.stripGrainDirections.get(bom.stripId) ??
        'NONE';
      const hasMiter = Object.values(bom.edgeBevelsDeg).some(v => typeof v === 'number' && Math.abs(v) > 0.1);

      placements.push({
        partId: pId,
        pieceInstanceId: pieceId,
        studioRowId: input.studioRowId,
        partKey: `strip-${bom.partKey}`,
        partKind: 'COMPONENT',
        materialRole: role,
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: bom.widthMm,
          heightMm: bom.heightMm,
          depthMm: bom.thicknessMm,
        },
        positionMm: {
          x: round2(posX),
          y: round2(staveBaseY + bom.heightMm / 2),
          z: round2(posZ),
        },
        rotationRad: { x: 0, y: round6(rotY), z: 0 },
        frontFaceNormal: { x: round4(nx), y: 0, z: round4(nz) },
        grainAxis: mapVerticalPanelGrainAxis(grainDir),
        parentAssemblyId: subPieceId,
        jointAnchors: [
          {
            anchorId: `${bom.partKey}-joint-start`,
            localPosMm: { x: round2(-bom.widthMm / 2), y: 0, z: 0 },
            normal: { x: -1, y: 0, z: 0 },
            jointKind: hasMiter ? 'MITER' : 'BUTT',
          },
          {
            anchorId: `${bom.partKey}-joint-end`,
            localPosMm: { x: round2(bom.widthMm / 2), y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            jointKind: hasMiter ? 'MITER' : 'BUTT',
          },
        ],
        explosionVector: {
          dx: round2(nx * 100),
          dy: 0,
          dz: round2(nz * 100),
        },
      });
    }

    if (input.resolvedPlates && input.resolvedPlates.length > 0) {
      placements.push(
        ...buildResolvedPlatePlacementsForColumn({
          plates: input.resolvedPlates,
          colIdx,
          offsetX,
          totalHeightMm: totalH,
          studioRowId: input.studioRowId,
          subPieceId,
        }),
      );
    } else if (input.bulkheadPartId && input.bulkheadPieceIdsByCol?.[colIdx]) {
      const bhPieces = input.bulkheadPieceIdsByCol[colIdx]!;
      for (let bIdx = 0; bIdx < input.bulkheads.length; bIdx++) {
        const bh = input.bulkheads[bIdx]!;
        const bhPieceId = bhPieces[bIdx];
        if (!bhPieceId) continue;

        const bhW = Math.max(1, bh.widthMm ?? bDims.widthMm - 2 * input.defaultThicknessMm);
        const bhD = Math.max(1, bh.depthMm ?? bDims.depthMm - 2 * input.defaultThicknessMm);
        const bhThick = bh.thicknessMm ?? input.defaultThicknessMm;
        const clampedY = Math.min(Math.max(bhThick / 2, totalH - bhThick / 2), Math.max(bhThick / 2, bh.zMm));

        placements.push({
          partId: input.bulkheadPartId,
          pieceInstanceId: bhPieceId,
          studioRowId: input.studioRowId,
          partKey: bh.bulkheadId,
          partKind: 'COMPONENT',
          materialRole: bh.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: bhW,
            heightMm: bhD,
            depthMm: bhThick,
          },
          positionMm: {
            x: round2(offsetX),
            y: round2(clampedY),
            z: 0,
          },
          rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 1, z: 0 },
          grainAxis: 'NONE',
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${bh.bulkheadId}-center`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              jointKind: 'BULKHEAD',
            },
          ],
          explosionVector: { dx: 0, dy: bh.zMm <= input.heightMm * 0.5 ? -80 : 80, dz: 0 },
        });
      }
    }
  }

  return placements;
}

export interface CurveChildPlacementRecord {
  partKey: string;
  partId: string;
  pieceIdsByQty: string[];
  cutDims: Dimensions;
  thicknessMm: number;
  role: MaterialRole;
  grainDirection: SkinGrainDirection;
  arcIndex: number;
  kind: 'STAVE' | 'SKIN_PIECE' | 'RIB' | 'STUD' | 'AUX_STUD';
  staveIndex?: number;
  layerIndex?: number;
  zMm?: number;
  thetaRad?: number;
  seamIds?: string[];
}

export interface CurveArchPlacementInput {
  studioRowId: string;
  subPartId: string;
  subPieceIds: string[];
  solvedCurve: SolvedCurveArchResult;
  childRecords: CurveChildPlacementRecord[];
}

export function buildCurveArchPlacements3D(input: CurveArchPlacementInput): AssemblyPlacement3D[] {
  const placements: AssemblyPlacement3D[] = [];
  const { solvedCurve } = input;
  const span = Math.max(1, round2(solvedCurve.finishedRadiusMm * 2));
  const gapX = 100;

  const arcByIndex = new Map<number, SolvedCurveArcDetail>();
  for (const arc of solvedCurve.arcs) {
    arcByIndex.set(arc.arcIndex, arc);
  }

  for (let q = 0; q < input.subPieceIds.length; q++) {
    const subPieceId = input.subPieceIds[q]!;
    const offsetX = q * (span + gapX);

    placements.push({
      partId: input.subPartId,
      pieceInstanceId: subPieceId,
      studioRowId: input.studioRowId,
      partKey: 'subassembly',
      partKind: 'SUB_ASSEMBLY',
      materialRole: 'VISIBLE_FACADE',
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: span,
        heightMm: round2(solvedCurve.heightMm),
        depthMm: span,
      },
      positionMm: {
        x: round2(offsetX),
        y: round2(solvedCurve.heightMm / 2),
        z: 0,
      },
      rotationRad: { x: 0, y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 0, z: 1 },
      grainAxis: 'NONE',
      parentAssemblyId: null,
      jointAnchors: [],
      explosionVector: { dx: 0, dy: 0, dz: 0 },
    });

    for (const rec of input.childRecords) {
      const childPieceId = rec.pieceIdsByQty[q];
      if (!childPieceId) continue;

      const arc = arcByIndex.get(rec.arcIndex) ?? solvedCurve.arcs[0];
      const arcSign = rec.arcIndex === 1 && solvedCurve.kind === 'DOUBLE_EDGE' ? -1 : 1;
      const radialSign = (arc?.curvatureDirection ?? solvedCurve.curvatureDirection) === 'CONCAVE' ? -1 : 1;

      if (rec.kind === 'RIB') {
        const zMm = rec.zMm ?? 0;
        const r = arc?.ribRadiusMm ?? solvedCurve.ribRadiusMm;
        placements.push({
          partId: rec.partId,
          pieceInstanceId: childPieceId,
          studioRowId: input.studioRowId,
          partKey: rec.partKey,
          partKind: 'COMPONENT',
          materialRole: rec.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: rec.cutDims.widthMm,
            heightMm: rec.cutDims.heightMm,
            depthMm: rec.thicknessMm,
          },
          positionMm: {
            x: round2(offsetX),
            y: round2(zMm),
            z: round2(arcSign * r * 0.5),
          },
          rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 1, z: 0 },
          grainAxis: mapHorizontalPlateGrainAxis(rec.grainDirection),
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${rec.partKey}-rib`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              jointKind: 'RIB',
            },
          ],
          explosionVector: {
            dx: 0,
            dy: zMm <= solvedCurve.heightMm * 0.5 ? -80 : 80,
            dz: 0,
          },
        });
        continue;
      }

      if (rec.kind === 'STUD' || rec.kind === 'AUX_STUD') {
        const sweepRad = ((arc?.sweepDeg ?? solvedCurve.sweepDeg) * Math.PI) / 180;
        const theta = (rec.thetaRad ?? 0) - sweepRad / 2;
        const rRib = arc?.ribRadiusMm ?? solvedCurve.ribRadiusMm;
        const rStud = Math.max(
          1,
          rRib + (radialSign < 0 ? rec.thicknessMm / 2 : -rec.thicknessMm / 2),
        );
        const nx = Math.sin(theta);
        const nz = arcSign * Math.cos(theta);
        placements.push({
          partId: rec.partId,
          pieceInstanceId: childPieceId,
          studioRowId: input.studioRowId,
          partKey: rec.partKey,
          partKind: 'COMPONENT',
          materialRole: rec.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: rec.cutDims.widthMm,
            heightMm: rec.cutDims.heightMm,
            depthMm: rec.thicknessMm,
          },
          positionMm: {
            x: round2(offsetX + nx * rStud),
            y: round2(solvedCurve.heightMm / 2),
            z: round2(nz * rStud),
          },
          rotationRad: { x: 0, y: round6(Math.atan2(nx, nz)), z: 0 },
          frontFaceNormal: { x: round4(nx), y: 0, z: round4(nz) },
          grainAxis: mapVerticalPanelGrainAxis(rec.grainDirection),
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${rec.partKey}-stud`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 0, z: 1 },
              jointKind: 'STUD',
            },
          ],
          explosionVector: {
            dx: round2(-radialSign * nx * 60),
            dy: 0,
            dz: round2(-radialSign * nz * 60),
          },
        });
        continue;
      }

      if (rec.kind === 'STAVE' && arc?.segmented) {
        const segCount = arc.segmented.segmentCount;
        const sweepRad = (arc.sweepDeg * Math.PI) / 180;
        const idx = rec.staveIndex ?? 0;
        const theta = ((idx + 0.5) / segCount - 0.5) * sweepRad;
        const r = arc.layers[0]?.neutralAxisRadiusMm ?? arc.finishedRadiusMm;
        const nx = Math.sin(theta) * radialSign;
        const nz = arcSign * Math.cos(theta) * radialSign;

        placements.push({
          partId: rec.partId,
          pieceInstanceId: childPieceId,
          studioRowId: input.studioRowId,
          partKey: rec.partKey,
          partKind: 'COMPONENT',
          materialRole: rec.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: rec.cutDims.widthMm,
            heightMm: rec.cutDims.heightMm,
            depthMm: rec.thicknessMm,
          },
          positionMm: {
            x: round2(offsetX + Math.sin(theta) * r),
            y: round2(solvedCurve.heightMm / 2),
            z: round2(arcSign * Math.cos(theta) * r),
          },
          rotationRad: { x: 0, y: round6(Math.atan2(nx, nz)), z: 0 },
          frontFaceNormal: { x: round4(nx), y: 0, z: round4(nz) },
          grainAxis: mapVerticalPanelGrainAxis(rec.grainDirection),
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${rec.partKey}-miter-left`,
              localPosMm: { x: round2(-rec.cutDims.widthMm / 2), y: 0, z: 0 },
              normal: { x: -1, y: 0, z: 0 },
              jointKind: 'MITER',
            },
            {
              anchorId: `${rec.partKey}-miter-right`,
              localPosMm: { x: round2(rec.cutDims.widthMm / 2), y: 0, z: 0 },
              normal: { x: 1, y: 0, z: 0 },
              jointKind: 'MITER',
            },
          ],
          explosionVector: {
            dx: round2(nx * 110),
            dy: 0,
            dz: round2(nz * 110),
          },
        });
        continue;
      }

      // Continuous skin piece
      const layer = arc?.layers[rec.layerIndex ?? 0] ?? arc?.layers[0];
      const r = layer?.neutralAxisRadiusMm ?? arc?.finishedRadiusMm ?? solvedCurve.finishedRadiusMm;
      const layerDepthOffset = (rec.layerIndex ?? 0) * 40;
      const nz = arcSign * radialSign;

      placements.push({
        partId: rec.partId,
        pieceInstanceId: childPieceId,
        studioRowId: input.studioRowId,
        partKey: rec.partKey,
        partKind: 'COMPONENT',
        materialRole: rec.role,
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: rec.cutDims.widthMm,
          heightMm: rec.cutDims.heightMm,
          depthMm: rec.thicknessMm,
        },
        positionMm: {
          x: round2(offsetX),
          y: round2(solvedCurve.heightMm / 2),
          z: round2(arcSign * r),
        },
        rotationRad: { x: 0, y: arcSign < 0 ? round6(Math.PI) : 0, z: 0 },
        frontFaceNormal: { x: 0, y: 0, z: round4(nz) },
        grainAxis: mapVerticalPanelGrainAxis(rec.grainDirection),
        parentAssemblyId: subPieceId,
        jointAnchors: (rec.seamIds ?? []).map((seamId, sIdx) => ({
          anchorId: seamId,
          localPosMm: {
            x: round2((sIdx === 0 ? -1 : 1) * (rec.cutDims.widthMm / 2)),
            y: 0,
            z: 0,
          },
          normal: { x: sIdx === 0 ? -1 : 1, y: 0, z: 0 },
          jointKind: 'SEAM' as const,
        })),
        explosionVector: {
          dx: 0,
          dy: 0,
          dz: round2(nz * (90 + layerDepthOffset)),
        },
      });
    }
  }

  return placements;
}

export interface ColumnChainPlacementInput {
  studioRowId: string;
  subPartId: string;
  subPieceIds: string[];
  solvedChain: SolvedColumnChainResult;
  stavePartIds: string[];
  stavePieceIdsByCol: string[][];
  staveGrainDirections: SkinGrainDirection[];
  staveRoles: MaterialRole[];
  bulkheadPartId?: string;
  bulkheadPieceIdsByCol?: string[][];
  resolvedPlates?: ResolvedPlatePlacement3DInput[];
  totalHeightMm?: number;
  staveBottomYMm?: number;
  defaultThicknessMm?: number;
  axisOrientation?: 'VERTICAL' | 'HORIZONTAL';
}

export function buildColumnChainPlacements3D(input: ColumnChainPlacementInput): AssemblyPlacement3D[] {
  const placements: AssemblyPlacement3D[] = [];
  const { solvedChain } = input;
  const spanX = Math.max(1, round2(solvedChain.boundingDims.widthMm));
  const spanZ = Math.max(1, round2(solvedChain.boundingDims.depthMm));
  const colGapMm = 80;
  const defaultThicknessMm = input.defaultThicknessMm ?? solvedChain.staves[0]?.thicknessMm ?? 18;
  const totalH = round2(input.totalHeightMm ?? solvedChain.heightMm);
  const staveBaseY = input.staveBottomYMm ?? 0;

  for (let colIdx = 0; colIdx < input.subPieceIds.length; colIdx++) {
    const subPieceId = input.subPieceIds[colIdx]!;
    const offsetX = colIdx * (spanX + colGapMm);

    placements.push({
      partId: input.subPartId,
      pieceInstanceId: subPieceId,
      studioRowId: input.studioRowId,
      partKey: 'subassembly',
      partKind: 'SUB_ASSEMBLY',
      materialRole: 'VISIBLE_FACADE',
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: spanX,
        heightMm: totalH,
        depthMm: spanZ,
      },
      positionMm: {
        x: round2(offsetX),
        y: round2(totalH / 2),
        z: 0,
      },
      rotationRad: { x: 0, y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 0, z: 1 },
      grainAxis: 'NONE',
      parentAssemblyId: null,
      jointAnchors: [],
      explosionVector: { dx: 0, dy: 0, dz: 0 },
    });

    for (let i = 0; i < solvedChain.staves.length; i++) {
      const stave = solvedChain.staves[i]!;
      const pId = input.stavePartIds[i];
      const childPieceId = input.stavePieceIdsByCol[colIdx]?.[i];
      if (!pId || !childPieceId) continue;

      const role =
        input.staveRoles[i] ??
        (stave.role === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
      const grainDir = input.staveGrainDirections[i] ?? stave.spec.grainDirection ?? 'NONE';
      const hasLeftMiter = stave.leftBevelDeg > 0.1;
      const hasRightMiter = stave.rightBevelDeg > 0.1;

      placements.push({
        partId: pId,
        pieceInstanceId: childPieceId,
        studioRowId: input.studioRowId,
        partKey: stave.partKey,
        partKind: 'COMPONENT',
        materialRole: role,
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: stave.boardWidth3DMm,
          heightMm: stave.heightMm,
          depthMm: stave.thicknessMm,
        },
        positionMm: {
          x: round2(offsetX + stave.position3D.x),
          y: round2(staveBaseY + stave.position3D.y),
          z: round2(stave.position3D.z),
        },
        rotationRad: { x: 0, y: stave.rotYRad, z: 0 },
        frontFaceNormal: { ...stave.normal3D },
        grainAxis: mapVerticalPanelGrainAxis(grainDir),
        parentAssemblyId: subPieceId,
        jointAnchors: [
          {
            anchorId: `${stave.partKey}-left`,
            localPosMm: { x: round2(-stave.boardWidth3DMm / 2), y: 0, z: 0 },
            normal: { x: -1, y: 0, z: 0 },
            jointKind: hasLeftMiter ? 'MITER' : 'BUTT',
          },
          {
            anchorId: `${stave.partKey}-right`,
            localPosMm: { x: round2(stave.boardWidth3DMm / 2), y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            jointKind: hasRightMiter ? 'MITER' : 'BUTT',
          },
        ],
        explosionVector: {
          dx: round2(stave.normal3D.x * 100),
          dy: 0,
          dz: round2(stave.normal3D.z * 100),
        },
      });
    }

    if (input.resolvedPlates && input.resolvedPlates.length > 0) {
      placements.push(
        ...buildResolvedPlatePlacementsForColumn({
          plates: input.resolvedPlates,
          colIdx,
          offsetX,
          totalHeightMm: totalH,
          studioRowId: input.studioRowId,
          subPieceId,
        }),
      );
    } else if (input.bulkheadPartId && input.bulkheadPieceIdsByCol?.[colIdx]) {
      const bhPieces = input.bulkheadPieceIdsByCol[colIdx]!;
      for (let bIdx = 0; bIdx < solvedChain.bulkheads.length; bIdx++) {
        const bh = solvedChain.bulkheads[bIdx]!;
        const bhPieceId = bhPieces[bIdx];
        if (!bhPieceId) continue;

        const bhW = Math.max(1, bh.widthMm ?? spanX - 2 * defaultThicknessMm);
        const bhD = Math.max(1, bh.depthMm ?? spanZ - 2 * defaultThicknessMm);
        const bhThick = bh.thicknessMm ?? defaultThicknessMm;
        const clampedY = Math.min(Math.max(bhThick / 2, totalH - bhThick / 2), Math.max(bhThick / 2, bh.zMm));
        const expY = clampedY <= totalH * 0.5 ? -80 : 80;

        placements.push({
          partId: input.bulkheadPartId,
          pieceInstanceId: bhPieceId,
          studioRowId: input.studioRowId,
          partKey: bh.bulkheadId,
          partKind: 'COMPONENT',
          materialRole: bh.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: bhW,
            heightMm: bhD,
            depthMm: bhThick,
          },
          positionMm: {
            x: round2(offsetX),
            y: round2(clampedY),
            z: 0,
          },
          rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 1, z: 0 },
          grainAxis: 'NONE',
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${bh.bulkheadId}-center`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              jointKind: 'BULKHEAD',
            },
          ],
          explosionVector: { dx: 0, dy: expY, dz: 0 },
        });
      }
    }
  }

  const axisOrientation = input.axisOrientation ?? solvedChain.axisOrientation ?? 'VERTICAL';
  if (axisOrientation === 'HORIZONTAL') {
    const mapGrainHoriz = (g: GrainAxis3D): GrainAxis3D =>
      g === 'Y' ? 'X' : g === 'X' ? 'Y' : g;

    return placements.map(p => {
      const colIdx = Math.max(0, Math.round(p.positionMm.x / (spanX + colGapMm)));
      const localX = p.positionMm.x - colIdx * (spanX + colGapMm);
      const colXOffset = colIdx * (totalH + colGapMm);
      const nextPos = {
        x: round2(colXOffset + p.positionMm.y),
        y: round2(spanX / 2 - localX),
        z: p.positionMm.z,
      };
      const nextNormal = {
        x: round4(p.frontFaceNormal.y),
        y: round4(-p.frontFaceNormal.x),
        z: round4(p.frontFaceNormal.z),
      };
      const nextDims = p.partKind === 'SUB_ASSEMBLY'
        ? { widthMm: p.dimsMm.heightMm, heightMm: p.dimsMm.widthMm, depthMm: p.dimsMm.depthMm }
        : p.dimsMm;
      const nextRot = {
        x: p.rotationRad.x,
        y: p.rotationRad.y,
        z: round6(p.rotationRad.z - Math.PI / 2),
      };
      return {
        ...p,
        dimsMm: nextDims,
        positionMm: nextPos,
        rotationRad: nextRot,
        frontFaceNormal: nextNormal,
        grainAxis: mapGrainHoriz(p.grainAxis),
        explosionVector: {
          dx: round2(p.explosionVector.dy),
          dy: round2(-p.explosionVector.dx),
          dz: p.explosionVector.dz,
        },
      };
    });
  }

  return placements;
}

export interface RectFilletedColumnPlacementInput {
  studioRowId: string;
  subPartId: string;
  subPieceIds: string[];
  solvedFilleted: RectFilletedSolveResult;
  stavePartIds?: string[];
  stavePieceIdsByCol?: string[][];
  arcPartIds?: string[];
  arcPieceIdsByCol?: string[][];
  bulkheadPartId?: string;
  bulkheadPieceIdsByCol?: string[][];
  resolvedPlates?: ResolvedPlatePlacement3DInput[];
  totalHeightMm?: number;
  staveBottomYMm?: number;
  grainDirection?: SkinGrainDirection;
}

export function buildRectFilletedColumnPlacements3D(
  input: RectFilletedColumnPlacementInput,
): AssemblyPlacement3D[] {
  const placements: AssemblyPlacement3D[] = [];
  const { solvedFilleted } = input;
  const spanX = Math.max(1, round2(solvedFilleted.boundingDims?.widthMm ?? solvedFilleted.widthMm));
  const spanZ = Math.max(1, round2(solvedFilleted.boundingDims?.depthMm ?? solvedFilleted.depthMm));
  const colGapMm = 80;
  const grainAxis = mapVerticalPanelGrainAxis(input.grainDirection);
  const totalH = round2(input.totalHeightMm ?? solvedFilleted.heightMm);
  const staveBaseY = input.staveBottomYMm ?? 0;

  for (let colIdx = 0; colIdx < input.subPieceIds.length; colIdx++) {
    const subPieceId = input.subPieceIds[colIdx]!;
    const offsetX = colIdx * (spanX + colGapMm);

    placements.push({
      partId: input.subPartId,
      pieceInstanceId: subPieceId,
      studioRowId: input.studioRowId,
      partKey: 'subassembly',
      partKind: 'SUB_ASSEMBLY',
      materialRole: 'VISIBLE_FACADE',
      originConvention: 'PART_CENTER',
      axisConvention: 'RIGHT_HANDED_Y_UP_MM',
      rotationOrder: 'XYZ',
      placementMode: 'ASSEMBLED',
      dimsMm: {
        widthMm: spanX,
        heightMm: totalH,
        depthMm: spanZ,
      },
      positionMm: {
        x: round2(offsetX),
        y: round2(totalH / 2),
        z: 0,
      },
      rotationRad: { x: 0, y: 0, z: 0 },
      frontFaceNormal: { x: 0, y: 0, z: 1 },
      grainAxis: 'NONE',
      parentAssemblyId: null,
      jointAnchors: [],
      explosionVector: { dx: 0, dy: 0, dz: 0 },
    });

    for (let i = 0; i < solvedFilleted.flatStaves.length; i++) {
      const stave = solvedFilleted.flatStaves[i]!;
      const pId = input.stavePartIds?.[i] ?? `${input.subPartId}-stave-${stave.id}`;
      const childPieceId =
        input.stavePieceIdsByCol?.[colIdx]?.[i] ?? `${subPieceId}-stave-${stave.id}`;

      const role: MaterialRole =
        stave.role === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE';
      const hasMiter = stave.leftBevelDeg > 0.1 || stave.rightBevelDeg > 0.1;

      placements.push({
        partId: pId,
        pieceInstanceId: childPieceId,
        studioRowId: input.studioRowId,
        partKey: stave.partKey,
        partKind: 'COMPONENT',
        materialRole: role,
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: stave.widthMm,
          heightMm: stave.heightMm,
          depthMm: stave.thicknessMm,
        },
        positionMm: {
          x: round2(offsetX + stave.position3D.x),
          y: round2(staveBaseY + stave.position3D.y),
          z: round2(stave.position3D.z),
        },
        rotationRad: { x: 0, y: stave.rotYRad, z: 0 },
        frontFaceNormal: { ...stave.normal3D },
        grainAxis: mapVerticalPanelGrainAxis(stave.specOverride?.grainDirection ?? input.grainDirection),
        parentAssemblyId: subPieceId,
        jointAnchors: [
          {
            anchorId: `${stave.partKey}-left`,
            localPosMm: { x: round2(-stave.widthMm / 2), y: 0, z: 0 },
            normal: { x: -1, y: 0, z: 0 },
            jointKind: hasMiter ? 'MITER' : 'BUTT',
          },
          {
            anchorId: `${stave.partKey}-right`,
            localPosMm: { x: round2(stave.widthMm / 2), y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            jointKind: hasMiter ? 'MITER' : 'BUTT',
          },
        ],
        explosionVector: {
          dx: round2(stave.normal3D.x * 100),
          dy: 0,
          dz: round2(stave.normal3D.z * 100),
        },
      });
    }

    for (let aIdx = 0; aIdx < solvedFilleted.curvedArcs.length; aIdx++) {
      const arc = solvedFilleted.curvedArcs[aIdx]!;
      const pId = input.arcPartIds?.[aIdx] ?? `${input.subPartId}-arc-${arc.arcId}`;
      const childPieceId =
        input.arcPieceIdsByCol?.[colIdx]?.[aIdx] ?? `${subPieceId}-arc-${arc.arcId}`;
      const arcW = Math.max(1, round2(arc.developedWidthMm));

      placements.push({
        partId: pId,
        pieceInstanceId: childPieceId,
        studioRowId: input.studioRowId,
        partKey: arc.arcId,
        partKind: 'COMPONENT',
        materialRole: 'VISIBLE_FACADE',
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: {
          widthMm: arcW,
          heightMm: round2(solvedFilleted.heightMm),
          depthMm: solvedFilleted.thicknessMm,
        },
        positionMm: {
          x: round2(offsetX + arc.position3D.x),
          y: round2(staveBaseY + arc.position3D.y),
          z: round2(arc.position3D.z),
        },
        rotationRad: { x: 0, y: arc.rotYRad, z: 0 },
        frontFaceNormal: { ...arc.normal3D },
        grainAxis,
        parentAssemblyId: subPieceId,
        jointAnchors: [
          {
            anchorId: `${arc.arcId}-start`,
            localPosMm: { x: round2(-arcW / 2), y: 0, z: 0 },
            normal: { x: -1, y: 0, z: 0 },
            jointKind: 'SEAM',
          },
          {
            anchorId: `${arc.arcId}-end`,
            localPosMm: { x: round2(arcW / 2), y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            jointKind: 'SEAM',
          },
        ],
        explosionVector: {
          dx: round2(arc.normal3D.x * 110),
          dy: 0,
          dz: round2(arc.normal3D.z * 110),
        },
      });
    }

    if (input.resolvedPlates && input.resolvedPlates.length > 0) {
      placements.push(
        ...buildResolvedPlatePlacementsForColumn({
          plates: input.resolvedPlates,
          colIdx,
          offsetX,
          totalHeightMm: totalH,
          studioRowId: input.studioRowId,
          subPieceId,
        }),
      );
    } else if (solvedFilleted.bulkheads.length > 0) {
      const bhPartId = input.bulkheadPartId ?? `${input.subPartId}-bulkheads`;
      for (let bIdx = 0; bIdx < solvedFilleted.bulkheads.length; bIdx++) {
        const bh = solvedFilleted.bulkheads[bIdx]!;
        const bhPieceId =
          input.bulkheadPieceIdsByCol?.[colIdx]?.[bIdx] ?? `${subPieceId}-${bh.bulkheadId}`;
        const bhW = Math.max(1, bh.widthMm ?? spanX - 2 * solvedFilleted.thicknessMm);
        const bhD = Math.max(1, bh.depthMm ?? spanZ - 2 * solvedFilleted.thicknessMm);
        const bhThick = bh.thicknessMm ?? solvedFilleted.thicknessMm;
        const clampedY = Math.min(Math.max(bhThick / 2, totalH - bhThick / 2), Math.max(bhThick / 2, bh.zMm));
        const expY = clampedY <= totalH * 0.5 ? -80 : 80;

        placements.push({
          partId: bhPartId,
          pieceInstanceId: bhPieceId,
          studioRowId: input.studioRowId,
          partKey: bh.bulkheadId,
          partKind: 'COMPONENT',
          materialRole: bh.role,
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: {
            widthMm: bhW,
            heightMm: bhD,
            depthMm: bhThick,
          },
          positionMm: {
            x: round2(offsetX),
            y: round2(clampedY),
            z: 0,
          },
          rotationRad: { x: round6(-Math.PI / 2), y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 1, z: 0 },
          grainAxis: 'NONE',
          parentAssemblyId: subPieceId,
          jointAnchors: [
            {
              anchorId: `${bh.bulkheadId}-center`,
              localPosMm: { x: 0, y: 0, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              jointKind: 'BULKHEAD',
            },
          ],
          explosionVector: { dx: 0, dy: expY, dz: 0 },
        });
      }
    }
  }

  return placements;
}
