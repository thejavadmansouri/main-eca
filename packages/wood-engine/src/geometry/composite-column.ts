import { z } from 'zod';
import {
  type EdgeBands,
  type EdgeCode,
  edgeCodeSchema,
  identifier,
  nonNegativeMm,
  pointSchema,
  positiveMm,
} from '../validation/geometry-validation.js';
type Point = z.infer<typeof pointSchema>;
import type { DfmIssue } from '../validation/dfm.js';
import type { MaterialRole } from '../offcut-matching/index.js';
import { type ColumnFaceRole, columnFaceRoleSchema, faceCanvasSchema } from './face-canvas.js';
import type { ColumnChainSpec } from './column/column-schema.js';
import type { SolvedStaveDimension } from './column/dimension-solver.js';
import { type StaveChainSegmentKinematics, solveStaveChain } from './column/stave-chain.js';

const strip = z.strictObject({
  id: identifier,
  widthMm: positiveMm,
  heightMm: positiveMm,
  quantity: z.int().positive(),
  thicknessMm: positiveMm,
  canvas: faceCanvasSchema.optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  faceRole: columnFaceRoleSchema.optional(),
});
const endpoint = z.strictObject({ stripId: identifier, occurrence: z.int().nonnegative(), edge: edgeCodeSchema });
const joint = z.strictObject({
  from: endpoint, to: endpoint, kind: z.enum(['BUTT', 'MITER']),
  angleDeg: z.number().gt(-180).lt(180),
  deductFrom: z.enum(['FROM', 'TO', 'NEITHER']),
});
const compositeCommon = {
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  faceRoles: z.record(identifier, columnFaceRoleSchema).optional(),
  hiddenFaces: z.array(identifier).optional(),
};
export const compositeColumnSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    ...compositeCommon,
    kind: z.literal('COMPOSITE_STRIPS'),
    mode: z.literal('CUSTOMER_CUTLIST'),
    strips: z.array(strip).min(1),
  }),
  z.strictObject({
    ...compositeCommon,
    kind: z.literal('COMPOSITE_STRIPS'),
    mode: z.literal('PARAMETRIC_ASSEMBLY'),
    strips: z.array(strip).min(1),
    joints: z.array(joint).min(1),
    heightMm: positiveMm.optional(),
    bulkheadSpacingMm: positiveMm.optional(),
    bulkheadClearanceMm: nonNegativeMm.optional(),
    closedLoop: z.boolean().optional(),
    generateBulkheads: z.boolean().optional(),
  }),
]).refine(spec => {
  const ids = new Map(spec.strips.map(s => [s.id, s.quantity]));
  return ids.size === spec.strips.length && (spec.mode === 'CUSTOMER_CUTLIST' ||
    spec.joints.every(j => [j.from, j.to].every(e => e.occurrence < (ids.get(e.stripId) ?? 0))));
}, 'Duplicate strip or unknown joint endpoint');
export type CompositeColumn = z.infer<typeof compositeColumnSchema>;

export interface ColumnBulkheadSpec {
  bulkheadId: string;
  zMm: number;
  role: MaterialRole;
  sheetNestable: true;
  materialCostExempt: false;
  vertices?: Point[];
  widthMm?: number;
  depthMm?: number;
  thicknessMm?: number;
  clearanceMm: number;
  edgeBands: EdgeBands;
  finish: string;
}

export interface CompositeStripBomEntry {
  partKey: string;
  stripId: string;
  occurrence: number;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  quantity: number;
  role: ColumnFaceRole;
  edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
  sheetNestable: true;
  materialCostExempt: false;
  bookmatchGroup?: string;
  grainSequence?: number;
}

export interface CompositeComponentPiece {
  columnIndex: number;
  partKey: string;
  stripId: string;
  occurrence: number;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  role: ColumnFaceRole;
  edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
  sheetNestable: true;
  materialCostExempt: false;
  bookmatchGroup?: string;
  grainSequence?: number;
}

export interface CompositeSubAssemblyInstance {
  columnIndex: number;
  kind: 'SUB_ASSEMBLY';
  sheetNestable: false;
  materialCostExempt: true;
  componentCount: number;
}

export interface SolvedCompositeColumnResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  kind: 'COMPOSITE_STRIPS';
  mode: CompositeColumn['mode'];
  heightMm: number;
  isClosedLoop: boolean;
  boundingDims: { widthMm: number; depthMm: number; heightMm: number } | null;
  outerVertices?: Point[];
  innerVertices?: Point[];
  bomParts: CompositeStripBomEntry[];
  componentPieces: CompositeComponentPiece[];
  bulkheads: ColumnBulkheadSpec[];
  subAssemblies: CompositeSubAssemblyInstance[];
  chainKinematics?: StaveChainSegmentKinematics[];
  summary: {
    columnCount: number;
    partsPerColumn: number;
    totalComponentPieces: number;
    bulkheadsPerColumn: number;
    totalBulkheads: number;
    subAssemblyInstances: number;
  };
}

export interface BlockedCompositeColumnResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  kind: 'COMPOSITE_STRIPS';
  mode: CompositeColumn['mode'];
  bomParts: [];
  componentPieces: [];
  bulkheads: [];
  subAssemblies: [];
}

export type CompositeColumnSolveResult = SolvedCompositeColumnResult | BlockedCompositeColumnResult;

export interface CompositeColumnSolveOptions {
  columnCount?: number;
  bulkheadSpacingMm?: number;
  bulkheadClearanceMm?: number;
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function blockedComposite(
  mode: CompositeColumn['mode'],
  issue: DfmIssue,
): BlockedCompositeColumnResult {
  return {
    status: 'BLOCKED',
    issues: [issue],
    kind: 'COMPOSITE_STRIPS',
    mode,
    bomParts: [],
    componentPieces: [],
    bulkheads: [],
    subAssemblies: [],
  };
}

function resolveStripRole(
  spec: CompositeColumn,
  stripItem: CompositeColumn['strips'][number],
): ColumnFaceRole {
  if (stripItem.faceRole) return stripItem.faceRole;
  const fromMap = spec.faceRoles?.[stripItem.id];
  if (fromMap) return fromMap;
  if (spec.hiddenFaces?.includes(stripItem.id)) return 'HIDDEN_WALL';
  if (stripItem.canvas?.visibility === 'HIDDEN_WALL') return 'HIDDEN_WALL';
  return 'VISIBLE_FACADE';
}

function occKey(stripId: string, occurrence: number): string {
  return `${stripId}#${occurrence}`;
}

export function solveCompositeColumn(
  spec: CompositeColumn,
  options: CompositeColumnSolveOptions = {},
): CompositeColumnSolveResult {
  const columnCount = options.columnCount ?? 1;
  if (!Number.isInteger(columnCount) || columnCount <= 0) {
    return blockedComposite(spec?.mode ?? 'CUSTOMER_CUTLIST', {
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'columnCount must be a positive integer.',
      anchor: { field: 'columnCount' },
    });
  }

  const parsed = compositeColumnSchema.safeParse(spec);
  if (!parsed.success) {
    return blockedComposite(spec?.mode ?? 'CUSTOMER_CUTLIST', {
      code: 'COLUMN_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid composite column specification.',
      anchor: { field: 'spec' },
    });
  }

  const valid = parsed.data;

  if (valid.mode === 'CUSTOMER_CUTLIST') {
    const bomParts: CompositeStripBomEntry[] = [];
    const singleColumnPieces: Omit<CompositeComponentPiece, 'columnIndex'>[] = [];

    for (let sIdx = 0; sIdx < valid.strips.length; sIdx++) {
      const s = valid.strips[sIdx]!;
      const role = resolveStripRole(valid, s);
      const bookmatchGroup = s.bookmatchGroup ?? valid.bookmatchGroup;
      const baseSeq = s.grainSequence ?? valid.grainSequence;

      bomParts.push({
        partKey: s.id,
        stripId: s.id,
        occurrence: 0,
        widthMm: s.widthMm,
        heightMm: s.heightMm,
        thicknessMm: s.thicknessMm,
        quantity: s.quantity,
        role,
        edgeBevelsDeg: {},
        sheetNestable: true,
        materialCostExempt: false,
        ...(bookmatchGroup ? { bookmatchGroup } : {}),
        ...(baseSeq !== undefined ? { grainSequence: baseSeq } : {}),
      });

      for (let occ = 0; occ < s.quantity; occ++) {
        singleColumnPieces.push({
          partKey: occKey(s.id, occ),
          stripId: s.id,
          occurrence: occ,
          widthMm: s.widthMm,
          heightMm: s.heightMm,
          thicknessMm: s.thicknessMm,
          role,
          edgeBevelsDeg: {},
          sheetNestable: true,
          materialCostExempt: false,
          ...(bookmatchGroup ? { bookmatchGroup } : {}),
          ...(baseSeq !== undefined ? { grainSequence: baseSeq + occ } : {}),
        });
      }
    }

    const componentPieces: CompositeComponentPiece[] = [];
    const subAssemblies: CompositeSubAssemblyInstance[] = [];
    for (let colIdx = 0; colIdx < columnCount; colIdx++) {
      for (const piece of singleColumnPieces) {
        componentPieces.push({ columnIndex: colIdx, ...piece });
      }
      subAssemblies.push({
        columnIndex: colIdx,
        kind: 'SUB_ASSEMBLY',
        sheetNestable: false,
        materialCostExempt: true,
        componentCount: singleColumnPieces.length,
      });
    }

    const maxHeight = Math.max(...valid.strips.map(s => s.heightMm));
    return {
      status: 'OK',
      issues: [],
      kind: 'COMPOSITE_STRIPS',
      mode: 'CUSTOMER_CUTLIST',
      heightMm: maxHeight,
      isClosedLoop: false,
      boundingDims: null,
      bomParts,
      componentPieces,
      bulkheads: [],
      subAssemblies,
      summary: {
        columnCount,
        partsPerColumn: singleColumnPieces.length,
        totalComponentPieces: componentPieces.length,
        bulkheadsPerColumn: 0,
        totalBulkheads: 0,
        subAssemblyInstances: subAssemblies.length,
      },
    };
  }

  // PARAMETRIC_ASSEMBLY
  interface OccState {
    key: string;
    stripId: string;
    occurrence: number;
    widthMm: number;
    heightMm: number;
    thicknessMm: number;
    role: ColumnFaceRole;
    edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
    innerInsetWidthMm: number;
    outerExtraWidthMm: number;
    bookmatchGroup?: string;
    grainSequence?: number;
  }

  const occMap = new Map<string, OccState>();
  const occList: OccState[] = [];

  for (const s of valid.strips) {
    const role = resolveStripRole(valid, s);
    const bookmatchGroup = s.bookmatchGroup ?? valid.bookmatchGroup;
    const baseSeq = s.grainSequence ?? valid.grainSequence;
    for (let occ = 0; occ < s.quantity; occ++) {
      const key = occKey(s.id, occ);
      const state: OccState = {
        key,
        stripId: s.id,
        occurrence: occ,
        widthMm: s.widthMm,
        heightMm: s.heightMm,
        thicknessMm: s.thicknessMm,
        role,
        edgeBevelsDeg: {},
        innerInsetWidthMm: 0,
        outerExtraWidthMm: 0,
        ...(bookmatchGroup ? { bookmatchGroup } : {}),
        ...(baseSeq !== undefined ? { grainSequence: baseSeq + occ } : {}),
      };
      occMap.set(key, state);
      occList.push(state);
    }
  }

  interface AdjEdge {
    neighborKey: string;
    angleDeg: number;
    kind: 'BUTT' | 'MITER';
    fromKey: string;
    toKey: string;
    deductFrom: 'FROM' | 'TO' | 'NEITHER';
  }
  const adjacency = new Map<string, AdjEdge[]>();
  for (const state of occList) adjacency.set(state.key, []);

  for (const j of valid.joints) {
    const fromState = occMap.get(occKey(j.from.stripId, j.from.occurrence))!;
    const toState = occMap.get(occKey(j.to.stripId, j.to.occurrence))!;

    const edgeMeta: Omit<AdjEdge, 'neighborKey'> = {
      angleDeg: j.angleDeg,
      kind: j.kind,
      fromKey: fromState.key,
      toKey: toState.key,
      deductFrom: j.deductFrom,
    };
    adjacency.get(fromState.key)!.push({ neighborKey: toState.key, ...edgeMeta });
    adjacency.get(toState.key)!.push({ neighborKey: fromState.key, ...edgeMeta });

    if (j.kind === 'BUTT') {
      if (j.deductFrom === 'FROM') {
        if (j.from.edge === 'L1' || j.from.edge === 'L2') {
          fromState.widthMm -= toState.thicknessMm;
          toState.innerInsetWidthMm += fromState.thicknessMm;
        } else {
          fromState.heightMm -= toState.thicknessMm;
        }
      } else if (j.deductFrom === 'TO') {
        if (j.to.edge === 'L1' || j.to.edge === 'L2') {
          toState.widthMm -= fromState.thicknessMm;
          fromState.innerInsetWidthMm += toState.thicknessMm;
        } else {
          toState.heightMm -= fromState.thicknessMm;
        }
      } else {
        // NEITHER: width/height left untouched; record mating overlap for inner clearance calculation
        if (j.to.edge === 'L1' || j.to.edge === 'L2') {
          fromState.innerInsetWidthMm += toState.thicknessMm;
          toState.outerExtraWidthMm += fromState.thicknessMm;
        }
      }
    } else {
      // MITER
      const bevelDeg = round4(Math.abs(j.angleDeg) / 2);
      fromState.edgeBevelsDeg[j.from.edge] = bevelDeg;
      toState.edgeBevelsDeg[j.to.edge] = bevelDeg;
      if (j.from.edge === 'L1' || j.from.edge === 'L2') {
        const tanHalf = Math.tan((Math.abs(j.angleDeg) * Math.PI) / 360);
        fromState.innerInsetWidthMm += fromState.thicknessMm * tanHalf;
      }
      if (j.to.edge === 'L1' || j.to.edge === 'L2') {
        const tanHalf = Math.tan((Math.abs(j.angleDeg) * Math.PI) / 360);
        toState.innerInsetWidthMm += toState.thicknessMm * tanHalf;
      }
    }
  }

  for (const state of occList) {
    state.widthMm = round2(state.widthMm);
    state.heightMm = round2(state.heightMm);
    if (state.widthMm <= 0 || state.heightMm <= 0) {
      return blockedComposite('PARAMETRIC_ASSEMBLY', {
        code: 'JOINT_DEDUCTION_NON_POSITIVE',
        severity: 'BLOCKED',
        message: `Strip ${state.key} became non-positive (${state.widthMm}x${state.heightMm}mm) after joint deduction.`,
        anchor: { partId: state.key, field: state.widthMm <= 0 ? 'widthMm' : 'heightMm' },
        suggestedFix: { action: 'increase', field: state.widthMm <= 0 ? 'widthMm' : 'heightMm' },
      });
    }
  }

  // Detect closed perimeter loop (>= 3 occurrences forming a cycle, or explicit closedLoop: true)
  const detectedClosedCycle = (() => {
    if (occList.length < 3) return false;
    const activeNodes = occList.filter(o => (adjacency.get(o.key)?.length ?? 0) >= 2);
    if (activeNodes.length < 3) return false;
    const visited = new Set<string>();
    function dfs(node: string, parent: string | null, depth: number): boolean {
      visited.add(node);
      for (const edge of adjacency.get(node) ?? []) {
        if (edge.neighborKey === parent) continue;
        if (visited.has(edge.neighborKey)) {
          if (depth >= 2) return true;
          continue;
        }
        if (dfs(edge.neighborKey, node, depth + 1)) return true;
      }
      return false;
    }
    return activeNodes.some(n => !visited.has(n.key) && dfs(n.key, null, 0));
  })();

  const isClosedLoop = valid.closedLoop ?? detectedClosedCycle;
  const shouldGenerateBulkheads = valid.generateBulkheads ?? isClosedLoop;
  const columnHeightMm = valid.heightMm ?? Math.max(...occList.map(o => o.heightMm));

  // Compute outer bounding dimensions & inner clear box when closed/rectangular
  const boundingDims = (() => {
    if (occList.length === 0) return null;
    if (occList.length === 4 && isClosedLoop) {
      // Order around loop
      const ordered: OccState[] = [occList[0]!];
      const used = new Set<string>([occList[0]!.key]);
      while (ordered.length < 4) {
        const cur = ordered[ordered.length - 1]!;
        const next = (adjacency.get(cur.key) ?? []).find(e => !used.has(e.neighborKey));
        if (!next) break;
        used.add(next.neighborKey);
        ordered.push(occMap.get(next.neighborKey)!);
      }
      if (ordered.length === 4) {
        const spanA = Math.max(
          ordered[0]!.widthMm + ordered[0]!.outerExtraWidthMm,
          ordered[2]!.widthMm + ordered[2]!.outerExtraWidthMm,
        );
        const spanB = Math.max(
          ordered[1]!.widthMm + ordered[1]!.outerExtraWidthMm,
          ordered[3]!.widthMm + ordered[3]!.outerExtraWidthMm,
        );
        return {
          widthMm: round2(spanA),
          depthMm: round2(spanB),
          heightMm: round2(columnHeightMm),
        };
      }
    }
    const maxW = Math.max(...occList.map(o => o.widthMm + o.outerExtraWidthMm));
    const totalInner = occList.reduce((sum, o) => sum + o.widthMm, 0);
    return {
      widthMm: round2(maxW),
      depthMm: round2(Math.max(maxW, totalInner / Math.max(2, occList.length))),
      heightMm: round2(columnHeightMm),
    };
  })();

  const bulkheads: ColumnBulkheadSpec[] = [];
  if (shouldGenerateBulkheads) {
    const spacingMm = valid.bulkheadSpacingMm ?? options.bulkheadSpacingMm ?? 500;
    const clearanceMm = valid.bulkheadClearanceMm ?? options.bulkheadClearanceMm ?? 0.5;

    let bhWidthMm: number;
    let bhDepthMm: number;

    if (occList.length === 4 && isClosedLoop) {
      const ordered: OccState[] = [occList[0]!];
      const used = new Set<string>([occList[0]!.key]);
      while (ordered.length < 4) {
        const cur = ordered[ordered.length - 1]!;
        const next = (adjacency.get(cur.key) ?? []).find(e => !used.has(e.neighborKey));
        if (!next) break;
        used.add(next.neighborKey);
        ordered.push(occMap.get(next.neighborKey)!);
      }
      if (ordered.length === 4) {
        const clearA = Math.min(
          ordered[0]!.widthMm - ordered[0]!.innerInsetWidthMm,
          ordered[2]!.widthMm - ordered[2]!.innerInsetWidthMm,
        );
        const clearB = Math.min(
          ordered[1]!.widthMm - ordered[1]!.innerInsetWidthMm,
          ordered[3]!.widthMm - ordered[3]!.innerInsetWidthMm,
        );
        bhWidthMm = round2(clearA - 2 * clearanceMm);
        bhDepthMm = round2(clearB - 2 * clearanceMm);
      } else {
        bhWidthMm = round2((boundingDims?.widthMm ?? 0) - 2 * occList[0]!.thicknessMm - 2 * clearanceMm);
        bhDepthMm = round2((boundingDims?.depthMm ?? 0) - 2 * occList[0]!.thicknessMm - 2 * clearanceMm);
      }
    } else {
      const maxThickness = Math.max(...occList.map(o => o.thicknessMm));
      bhWidthMm = round2((boundingDims?.widthMm ?? 0) - 2 * maxThickness - 2 * clearanceMm);
      bhDepthMm = round2((boundingDims?.depthMm ?? 0) - 2 * maxThickness - 2 * clearanceMm);
    }

    if (bhWidthMm <= 0 || bhDepthMm <= 0) {
      return blockedComposite('PARAMETRIC_ASSEMBLY', {
        code: 'INTERIOR_CLEAR_SPACE_TOO_SMALL',
        severity: 'BLOCKED',
        message: 'Interior bulkhead clear opening is non-positive after wall thickness and clearance.',
        anchor: { field: 'bulkheadClearanceMm' },
      });
    }

    const intervals = Math.max(1, Math.ceil(columnHeightMm / spacingMm));
    for (let m = 0; m <= intervals; m++) {
      const zMm = round2((m / intervals) * columnHeightMm);
      bulkheads.push({
        bulkheadId: `bulkhead-${m}`,
        zMm,
        role: 'HIDDEN_SUBSTRUCTURE',
        sheetNestable: true,
        materialCostExempt: false,
        widthMm: bhWidthMm,
        depthMm: bhDepthMm,
        clearanceMm,
        edgeBands: {},
        finish: 'RAW',
      });
    }
  }

  const bomParts: CompositeStripBomEntry[] = occList.map(o => ({
    partKey: o.key,
    stripId: o.stripId,
    occurrence: o.occurrence,
    widthMm: o.widthMm,
    heightMm: o.heightMm,
    thicknessMm: o.thicknessMm,
    quantity: 1,
    role: o.role,
    edgeBevelsDeg: { ...o.edgeBevelsDeg },
    sheetNestable: true,
    materialCostExempt: false,
    ...(o.bookmatchGroup ? { bookmatchGroup: o.bookmatchGroup } : {}),
    ...(o.grainSequence !== undefined ? { grainSequence: o.grainSequence } : {}),
  }));

  const componentPieces: CompositeComponentPiece[] = [];
  const subAssemblies: CompositeSubAssemblyInstance[] = [];
  for (let colIdx = 0; colIdx < columnCount; colIdx++) {
    for (const part of bomParts) {
      componentPieces.push({
        columnIndex: colIdx,
        partKey: part.partKey,
        stripId: part.stripId,
        occurrence: part.occurrence,
        widthMm: part.widthMm,
        heightMm: part.heightMm,
        thicknessMm: part.thicknessMm,
        role: part.role,
        edgeBevelsDeg: { ...part.edgeBevelsDeg },
        sheetNestable: true,
        materialCostExempt: false,
        ...(part.bookmatchGroup ? { bookmatchGroup: part.bookmatchGroup } : {}),
        ...(part.grainSequence !== undefined ? { grainSequence: part.grainSequence } : {}),
      });
    }
    subAssemblies.push({
      columnIndex: colIdx,
      kind: 'SUB_ASSEMBLY',
      sheetNestable: false,
      materialCostExempt: true,
      componentCount: bomParts.length,
    });
  }

  // Compute true stave-chain 2D/3D kinematics for connected strip chain
  const chainGeometry = ((): {
    segments: StaveChainSegmentKinematics[];
    outerVertices: Point[];
    innerVertices: Point[];
  } | undefined => {
    if (occList.length === 0) return undefined;
    const startNode =
      (!isClosedLoop ? occList.find(o => (adjacency.get(o.key)?.length ?? 0) === 1) : undefined) ??
      occList[0]!;
    const ordered: Array<{ state: OccState; incomingEdge?: AdjEdge }> = [{ state: startNode }];
    const visitedChain = new Set<string>([startNode.key]);
    let currKey = startNode.key;

    while (ordered.length < occList.length) {
      const nextEdge = (adjacency.get(currKey) ?? []).find(e => !visitedChain.has(e.neighborKey));
      if (!nextEdge) break;
      visitedChain.add(nextEdge.neighborKey);
      ordered.push({ state: occMap.get(nextEdge.neighborKey)!, incomingEdge: nextEdge });
      currKey = nextEdge.neighborKey;
    }

    if (ordered.length === 0) return undefined;

    const chainStaves: ColumnChainSpec['staves'] = ordered.map((entry, idx) => {
      const o = entry.state;
      const edge = entry.incomingEdge;
      const dirAngle = edge ? edge.angleDeg : 0;
      const deductFrom: 'PREV' | 'CURR' | 'NEITHER' = edge
        ? (edge.deductFrom === 'NEITHER'
          ? 'NEITHER'
          : (edge.deductFrom === 'TO' && edge.toKey === o.key) ||
              (edge.deductFrom === 'FROM' && edge.fromKey === o.key)
            ? 'CURR'
            : 'PREV')
        : 'NEITHER';

      return {
        id: o.key,
        quantity: 1,
        widthMm: Math.max(0.1, o.widthMm),
        heightMm: o.heightMm,
        thicknessMm: o.thicknessMm,
        role: o.role,
        ...(idx > 0 && edge
          ? {
              jointToPrev: {
                kind: edge.kind,
                angleDeg: Math.abs(dirAngle) >= 180 ? 0 : dirAngle,
                deductFrom,
              },
            }
          : {}),
        miterEdges: {
          left: { kind: 'NONE', angleDeg: 0 },
          right: { kind: 'NONE', angleDeg: 0 },
        },
      };
    });

    const chainSpec: ColumnChainSpec = {
      kind: 'COMPOSITE_STRIPS',
      mode: 'STAVE_CHAIN',
      dimensionBasis: 'FINISHED_FACE',
      widthDistribution: 'AUTO_FROM_FORM',
      heightMm: round2(columnHeightMm),
      closedLoop: isClosedLoop && ordered.length >= 3,
      generateBulkheads: false,
      staves: chainStaves,
    };

    const solvedDims: SolvedStaveDimension[] = ordered.map((entry, idx) => {
      const o = entry.state;
      let leftExt = 0;
      let rightExt = 0;
      const prevEntry = idx > 0 ? ordered[idx - 1] : (isClosedLoop ? ordered[ordered.length - 1] : undefined);
      const nextEntry = idx < ordered.length - 1 ? ordered[idx + 1] : (isClosedLoop ? ordered[0] : undefined);

      if (entry.incomingEdge?.kind === 'BUTT' && prevEntry) {
        const edge = entry.incomingEdge;
        const deductedFromCurr =
          (edge.deductFrom === 'TO' && edge.toKey === o.key) ||
          (edge.deductFrom === 'FROM' && edge.fromKey === o.key);
        if (deductedFromCurr) leftExt = -prevEntry.state.thicknessMm;
      }
      if (nextEntry?.incomingEdge?.kind === 'BUTT') {
        const edge = nextEntry.incomingEdge;
        const deductedFromCurr =
          (edge.deductFrom === 'TO' && edge.toKey === o.key) ||
          (edge.deductFrom === 'FROM' && edge.fromKey === o.key);
        if (deductedFromCurr) rightExt = -nextEntry.state.thicknessMm;
      }

      const finishedW = Math.max(0.1, o.widthMm - leftExt - rightExt);
      return {
        staveId: o.key,
        index: idx,
        finishedWidthMm: finishedW,
        rawCutWidthMm: o.widthMm,
        cutWidthWithOversizeMm: o.widthMm,
        heightMm: o.heightMm,
        thicknessMm: o.thicknessMm,
        leftMiterCutExtraMm: 0,
        rightMiterCutExtraMm: 0,
        leftButtDeductMm: leftExt < 0 ? -leftExt : 0,
        rightButtDeductMm: rightExt < 0 ? -rightExt : 0,
        leftExtensionMm: leftExt,
        rightExtensionMm: rightExt,
        pressOversizePerSideMm: 0,
        cncTrimOversizePerSideMm: 0,
      };
    });

    const chainRes = solveStaveChain(chainSpec, solvedDims, undefined, {
      closureGapThresholdMm: 1000,
    });
    if (chainRes.status === 'BLOCKED') return undefined;
    return {
      segments: chainRes.segments,
      outerVertices: chainRes.outerVertices,
      innerVertices: chainRes.innerVertices,
    };
  })();

  return {
    status: 'OK',
    issues: [],
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    heightMm: round2(columnHeightMm),
    isClosedLoop,
    boundingDims,
    ...(chainGeometry ? { outerVertices: chainGeometry.outerVertices, innerVertices: chainGeometry.innerVertices } : {}),
    bomParts,
    componentPieces,
    bulkheads,
    subAssemblies,
    ...(chainGeometry ? { chainKinematics: chainGeometry.segments } : {}),
    summary: {
      columnCount,
      partsPerColumn: bomParts.length,
      totalComponentPieces: componentPieces.length,
      bulkheadsPerColumn: bulkheads.length,
      totalBulkheads: bulkheads.length * columnCount,
      subAssemblyInstances: subAssemblies.length,
    },
  };
}
