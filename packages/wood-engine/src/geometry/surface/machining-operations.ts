import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import type { CanvasDivider, CanvasRect, SolvedFaceZone } from '../face-canvas.js';
import {
  type CncGrooveMachiningOp,
  type DoorFrameMachiningOp,
  type FlutedMachiningOp,
  inferOrientationFromRefEdge,
  isOrientationRefEdgeConsistent,
  type KafTarashMachiningOp,
  type MachiningOperation,
  normalizeSpanMode,
  type SurfaceOrientation,
  type SurfaceRefEdge,
  type SurfaceSpanMode,
} from './surface-schema.js';

export interface MachiningRegion {
  opId: string;
  kind: MachiningOperation['kind'] | 'LIGHT_LINER' | 'STEEL_STRIP' | 'CANVAS_ZONE' | 'HINGE_CUP';
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  face: 'FRONT' | 'BACK';
}

export interface LinearStripGeometryInput {
  id: string;
  orientation?: SurfaceOrientation;
  refEdge: SurfaceRefEdge;
  offsetMm: number;
  widthMm: number;
  depthMm: number;
  spanMode: SurfaceSpanMode;
  startMarginMm: number;
  endMarginMm: number;
}

export interface SolvedLinearStripGeometry {
  id: string;
  orientation: SurfaceOrientation;
  refEdge: SurfaceRefEdge;
  offsetMm: number;
  widthMm: number;
  depthMm: number;
  spanMode: 'FULL' | 'MARGINED';
  startMarginMm: number;
  endMarginMm: number;
  runLengthMm: number;
  rect: CanvasRect;
}

export interface SolveMachiningOperationsInput {
  panelWidthMm: number;
  panelHeightMm: number;
  operations: readonly MachiningOperation[];
  partId?: string;
  faceId?: string;
}

export interface SolvedMachiningOperationsResult {
  status: DfmStatus;
  issues: DfmIssue[];
  innerFrame: CanvasRect | null;
  dividers: CanvasDivider[];
  zones: SolvedFaceZone[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
  linearStrips: SolvedLinearStripGeometry[];
  maxDepthMm: number;
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

export function solveLinearStripGeometry(
  input: LinearStripGeometryInput,
  panelWidthMm: number,
  panelHeightMm: number,
  anchor: { partId?: string; faceId?: string },
): { ok: true; geometry: SolvedLinearStripGeometry } | { ok: false; issue: DfmIssue } {
  const orientation: SurfaceOrientation =
    input.orientation ?? inferOrientationFromRefEdge(input.refEdge);

  if (!isOrientationRefEdgeConsistent(orientation, input.refEdge)) {
    return {
      ok: false,
      issue: {
        code: 'SURFACE_ELEMENT_INVALID_REF_EDGE',
        severity: 'BLOCKED',
        message: `Surface element "${input.id}" orientation ${orientation} is incompatible with refEdge ${input.refEdge}.`,
        anchor: { ...anchor, field: 'refEdge' },
      },
    };
  }

  const crossSpanMm = orientation === 'VERTICAL' ? panelWidthMm : panelHeightMm;
  const runSpanMm = orientation === 'VERTICAL' ? panelHeightMm : panelWidthMm;
  const normSpanMode = normalizeSpanMode(input.spanMode);
  const startMarginMm = normSpanMode === 'MARGINED' ? input.startMarginMm : 0;
  const endMarginMm = normSpanMode === 'MARGINED' ? input.endMarginMm : 0;

  if (
    !Number.isFinite(input.offsetMm) ||
    !Number.isFinite(input.widthMm) ||
    !Number.isFinite(input.depthMm) ||
    input.offsetMm < 0 ||
    input.widthMm <= 0 ||
    input.depthMm < 0 ||
    input.offsetMm + input.widthMm > crossSpanMm + 1e-6 ||
    startMarginMm < 0 ||
    endMarginMm < 0 ||
    startMarginMm + endMarginMm >= runSpanMm - 1e-6
  ) {
    return {
      ok: false,
      issue: {
        code: 'SURFACE_ELEMENT_OUT_OF_BOUNDS',
        severity: 'BLOCKED',
        message: `Surface element "${input.id}" (offset=${input.offsetMm}mm, width=${input.widthMm}mm) falls outside panel span (${crossSpanMm}x${runSpanMm}mm).`,
        anchor: { ...anchor, field: 'offsetMm' },
      },
    };
  }

  const runLengthMm = round3(runSpanMm - startMarginMm - endMarginMm);
  let rect: CanvasRect;

  if (orientation === 'VERTICAL') {
    const xMm =
      input.refEdge === 'LEFT'
        ? round3(input.offsetMm)
        : round3(panelWidthMm - input.offsetMm - input.widthMm);
    rect = {
      xMm,
      yMm: round3(startMarginMm),
      widthMm: round3(input.widthMm),
      heightMm: runLengthMm,
    };
  } else {
    const yMm =
      input.refEdge === 'TOP'
        ? round3(input.offsetMm)
        : round3(panelHeightMm - input.offsetMm - input.widthMm);
    rect = {
      xMm: round3(startMarginMm),
      yMm,
      widthMm: runLengthMm,
      heightMm: round3(input.widthMm),
    };
  }

  return {
    ok: true,
    geometry: {
      id: input.id,
      orientation,
      refEdge: input.refEdge,
      offsetMm: round3(input.offsetMm),
      widthMm: round3(input.widthMm),
      depthMm: round3(input.depthMm),
      spanMode: normSpanMode,
      startMarginMm: round3(startMarginMm),
      endMarginMm: round3(endMarginMm),
      runLengthMm,
      rect,
    },
  };
}

function solveDoorFrameOp(
  op: DoorFrameMachiningOp,
  panelWidthMm: number,
  panelHeightMm: number,
  anchor: { partId?: string; faceId?: string },
): {
  issues: DfmIssue[];
  innerFrame: CanvasRect | null;
  zones: SolvedFaceZone[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
} {
  const innerW = round3(panelWidthMm - op.margins.left - op.margins.right);
  const innerH = round3(panelHeightMm - op.margins.top - op.margins.bottom);
  if (innerW <= 0 || innerH <= 0) {
    return {
      issues: [{
        code: 'SURFACE_MARGINS_EXCEED_PANEL',
        severity: 'BLOCKED',
        message: `DOOR_FRAME "${op.id}" margins consume or exceed panel dimensions (${panelWidthMm}x${panelHeightMm}mm).`,
        anchor: { ...anchor, field: 'margins' },
      }],
      innerFrame: null,
      zones: [],
      regions: [],
      cncOps: [],
    };
  }

  const depthMm = round3(op.depthMm ?? 5);
  const innerFrame: CanvasRect = {
    xMm: round3(op.margins.left),
    yMm: round3(op.margins.top),
    widthMm: innerW,
    heightMm: innerH,
  };

  return {
    issues: [],
    innerFrame,
    zones: [{
      id: op.id,
      profile: op.profile ?? 'SHAKER',
      ...innerFrame,
      lockMode: 'UNLOCKED',
      depthMm,
    }],
    regions: [{
      opId: op.id,
      kind: 'DOOR_FRAME',
      ...innerFrame,
      depthMm,
      face: 'FRONT',
    }],
    cncOps: [{
      type: 'DOOR_FRAME_POCKET',
      opId: op.id,
      ...innerFrame,
      depthMm,
      margins: { ...op.margins },
      ...(op.profile ? { profile: op.profile } : {}),
      ...(op.frameWidthMm !== undefined ? { frameWidthMm: op.frameWidthMm } : {}),
      ...(op.modelCode ? { modelCode: op.modelCode } : {}),
    }],
  };
}

function solveFlutedOp(
  op: FlutedMachiningOp,
  panelWidthMm: number,
  panelHeightMm: number,
  anchor: { partId?: string; faceId?: string },
): {
  issues: DfmIssue[];
  innerFrame: CanvasRect | null;
  zones: SolvedFaceZone[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
} {
  const innerW = round3(panelWidthMm - op.margins.left - op.margins.right);
  const innerH = round3(panelHeightMm - op.margins.top - op.margins.bottom);
  if (innerW <= 0 || innerH <= 0) {
    return {
      issues: [{
        code: 'SURFACE_MARGINS_EXCEED_PANEL',
        severity: 'BLOCKED',
        message: `FLUTED "${op.id}" margins consume or exceed panel dimensions (${panelWidthMm}x${panelHeightMm}mm).`,
        anchor: { ...anchor, field: 'margins' },
      }],
      innerFrame: null,
      zones: [],
      regions: [],
      cncOps: [],
    };
  }

  const span = op.orientation === 'VERTICAL' ? innerW : innerH;
  const grooveWidthMm = round3(op.grooveWidthMm ?? 8);
  let lineCount: number;
  let pitchMm: number;

  if (op.lineCount !== undefined) {
    lineCount = op.lineCount;
    pitchMm = round3(op.pitchMm ?? span / Math.max(1, lineCount));
  } else if (op.pitchMm !== undefined) {
    pitchMm = round3(op.pitchMm);
    lineCount = Math.max(1, Math.floor(span / pitchMm));
  } else {
    pitchMm = 20;
    lineCount = Math.max(1, Math.floor(span / pitchMm));
  }

  const totalPatternSpan = (lineCount - 1) * pitchMm;
  const minAllowed = op.orientation === 'VERTICAL' ? op.margins.left : op.margins.top;
  const maxAllowed =
    (op.orientation === 'VERTICAL' ? panelWidthMm - op.margins.right : panelHeightMm - op.margins.bottom);

  const originOffset =
    op.firstCenterMm !== undefined
      ? op.firstCenterMm
      : minAllowed + Math.max(0, (span - totalPatternSpan) / 2);

  const grooveOffsetsMm: number[] = [];
  for (let i = 0; i < lineCount; i++) {
    grooveOffsetsMm.push(round3(originOffset + i * pitchMm));
  }

  const firstCenter = grooveOffsetsMm[0]!;
  const lastCenter = grooveOffsetsMm[grooveOffsetsMm.length - 1]!;
  const halfGroove = grooveWidthMm / 2;
  const shouldCheckBounds =
    op.firstCenterMm !== undefined || (op.lineCount !== undefined && op.pitchMm !== undefined);

  if (
    shouldCheckBounds &&
    (firstCenter - halfGroove < minAllowed - 1e-6 || lastCenter + halfGroove > maxAllowed + 1e-6)
  ) {
    return {
      issues: [{
        code: 'FLUTED_OUT_OF_BOUNDS',
        severity: 'BLOCKED',
        message: `FLUTED "${op.id}" grooves (first=${firstCenter}mm, last=${lastCenter}mm, width=${grooveWidthMm}mm) exceed panel bounds [${minAllowed}..${maxAllowed}]mm.`,
        anchor: { ...anchor, field: op.pitchMm !== undefined ? 'pitchMm' : 'lineCount' },
      }],
      innerFrame: null,
      zones: [],
      regions: [],
      cncOps: [],
    };
  }

  const runLengthMm = round3(op.orientation === 'VERTICAL' ? innerH : innerW);
  const totalGrooveLengthMm = round3(lineCount * runLengthMm);
  const netStartMarginMm = round3(firstCenter - halfGroove);
  const netEndMarginMm = round3((op.orientation === 'VERTICAL' ? panelWidthMm : panelHeightMm) - (lastCenter + halfGroove));

  const depthMm = round3(op.depthMm);
  const innerFrame: CanvasRect = {
    xMm: round3(op.margins.left),
    yMm: round3(op.margins.top),
    widthMm: innerW,
    heightMm: innerH,
  };

  const cncOps: Record<string, unknown>[] = [{
    type: 'FLUTED_GROOVES',
    opId: op.id,
    orientation: op.orientation,
    lineCount,
    pitchMm,
    ...(op.firstCenterMm !== undefined ? { firstCenterMm: op.firstCenterMm } : {}),
    grooveWidthMm,
    depthMm,
    withFrame: op.withFrame,
    ...innerFrame,
    grooveOffsetsMm,
    grooveLengthMm: runLengthMm,
    totalGrooveLengthMm,
    netStartMarginMm,
    netEndMarginMm,
  }];

  if (op.withFrame) {
    cncOps.push({
      type: 'FLUTED_PERIMETER_FRAME',
      opId: `${op.id}-frame`,
      ...innerFrame,
      depthMm,
    });
  }

  return {
    issues: [],
    innerFrame,
    zones: [{
      id: op.id,
      profile: 'FLUTED',
      ...innerFrame,
      lockMode: 'UNLOCKED',
      depthMm,
    }],
    regions: [{
      opId: op.id,
      kind: 'FLUTED',
      ...innerFrame,
      depthMm,
      face: 'FRONT',
    }],
    cncOps,
  };
}

function solveKafTarashOp(
  op: KafTarashMachiningOp,
  panelWidthMm: number,
  panelHeightMm: number,
  anchor: { partId?: string; faceId?: string },
): {
  issues: DfmIssue[];
  innerFrame: CanvasRect | null;
  dividers: CanvasDivider[];
  zones: SolvedFaceZone[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
} {
  const innerW = round3(panelWidthMm - op.margins.left - op.margins.right);
  const innerH = round3(panelHeightMm - op.margins.top - op.margins.bottom);
  if (innerW <= 0 || innerH <= 0) {
    return {
      issues: [{
        code: 'SURFACE_MARGINS_EXCEED_PANEL',
        severity: 'BLOCKED',
        message: `KAF_TARASH "${op.id}" margins consume or exceed panel dimensions (${panelWidthMm}x${panelHeightMm}mm).`,
        anchor: { ...anchor, field: 'margins' },
      }],
      innerFrame: null,
      dividers: [],
      zones: [],
      regions: [],
      cncOps: [],
    };
  }

  const totalGapMm = (op.segments - 1) * op.dividerGapMm;
  const splitSpan = op.split === 'VERTICAL' ? innerH : innerW;
  const usableSpan = round3(splitSpan - totalGapMm);
  if (usableSpan <= 0) {
    return {
      issues: [{
        code: 'CANVAS_DIVIDERS_EXCEED_SPAN',
        severity: 'BLOCKED',
        message: `KAF_TARASH "${op.id}" divider gaps (${totalGapMm}mm) exceed available span (${splitSpan}mm).`,
        anchor: { ...anchor, field: 'dividerGapMm' },
      }],
      innerFrame: null,
      dividers: [],
      zones: [],
      regions: [],
      cncOps: [],
    };
  }

  const segSpan = round3(usableSpan / op.segments);
  const depthMm = round3(op.depthMm);
  const zones: SolvedFaceZone[] = [];
  const dividers: CanvasDivider[] = [];
  const regions: MachiningRegion[] = [];
  const pockets: CanvasRect[] = [];

  let cursor = op.split === 'VERTICAL' ? op.margins.top : op.margins.left;
  for (let i = 0; i < op.segments; i++) {
    const rect: CanvasRect = op.split === 'VERTICAL'
      ? { xMm: round3(op.margins.left), yMm: round3(cursor), widthMm: innerW, heightMm: segSpan }
      : { xMm: round3(cursor), yMm: round3(op.margins.top), widthMm: segSpan, heightMm: innerH };
    pockets.push(rect);
    zones.push({
      id: `${op.id}-seg-${i + 1}`,
      profile: 'SHAKER',
      ...rect,
      lockMode: 'UNLOCKED',
      depthMm,
    });
    regions.push({
      opId: `${op.id}-seg-${i + 1}`,
      kind: 'KAF_TARASH',
      ...rect,
      depthMm,
      face: 'FRONT',
    });
    cursor += segSpan;
    if (i < op.segments - 1) {
      if (op.dividerGapMm > 0) {
        dividers.push(
          op.split === 'VERTICAL'
            ? {
                axis: 'HORIZONTAL',
                xMm: round3(op.margins.left),
                yMm: round3(cursor),
                widthMm: innerW,
                heightMm: round3(op.dividerGapMm),
              }
            : {
                axis: 'VERTICAL',
                xMm: round3(cursor),
                yMm: round3(op.margins.top),
                widthMm: round3(op.dividerGapMm),
                heightMm: innerH,
              },
        );
      }
      cursor += op.dividerGapMm;
    }
  }

  const innerFrame: CanvasRect = {
    xMm: round3(op.margins.left),
    yMm: round3(op.margins.top),
    widthMm: innerW,
    heightMm: innerH,
  };

  return {
    issues: [],
    innerFrame,
    dividers,
    zones,
    regions,
    cncOps: [{
      type: 'KAF_TARASH_POCKETS',
      opId: op.id,
      segments: op.segments,
      split: op.split,
      dividerGapMm: round3(op.dividerGapMm),
      depthMm,
      pockets,
    }],
  };
}

function solveCncGrooveOp(
  op: CncGrooveMachiningOp,
  panelWidthMm: number,
  panelHeightMm: number,
  anchor: { partId?: string; faceId?: string },
): {
  issues: DfmIssue[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
  linearStrip?: SolvedLinearStripGeometry;
} {
  const solved = solveLinearStripGeometry(
    {
      id: op.id,
      orientation: op.orientation,
      refEdge: op.refEdge,
      offsetMm: op.offsetMm,
      widthMm: op.widthMm,
      depthMm: op.depthMm,
      spanMode: op.spanMode,
      startMarginMm: op.startMarginMm,
      endMarginMm: op.endMarginMm,
    },
    panelWidthMm,
    panelHeightMm,
    anchor,
  );
  if (!solved.ok) {
    return { issues: [solved.issue], regions: [], cncOps: [] };
  }

  const g = solved.geometry;
  return {
    issues: [],
    linearStrip: g,
    regions: [{
      opId: op.id,
      kind: 'CNC_GROOVE',
      ...g.rect,
      depthMm: g.depthMm,
      face: 'FRONT',
    }],
    cncOps: [{
      type: 'CNC_GROOVE',
      opId: op.id,
      orientation: g.orientation,
      refEdge: g.refEdge,
      offsetMm: g.offsetMm,
      stripWidthMm: g.widthMm,
      depthMm: g.depthMm,
      spanMode: g.spanMode,
      startMarginMm: g.startMarginMm,
      endMarginMm: g.endMarginMm,
      xMm: g.rect.xMm,
      yMm: g.rect.yMm,
      widthMm: g.rect.widthMm,
      heightMm: g.rect.heightMm,
    }],
  };
}

export function solveMachiningOperations(
  input: SolveMachiningOperationsInput,
): SolvedMachiningOperationsResult {
  const { panelWidthMm, panelHeightMm, operations } = input;
  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    ...(input.faceId ? { faceId: input.faceId } : {}),
  };

  if (!Number.isFinite(panelWidthMm) || panelWidthMm <= 0 || !Number.isFinite(panelHeightMm) || panelHeightMm <= 0) {
    return {
      status: 'BLOCKED',
      issues: [{
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: 'Panel dimensions for machining operations must be positive.',
        anchor: { ...anchor, field: 'dimensions' },
      }],
      innerFrame: null,
      dividers: [],
      zones: [],
      regions: [],
      cncOps: [],
      linearStrips: [],
      maxDepthMm: 0,
    };
  }

  const issues: DfmIssue[] = [];
  let innerFrame: CanvasRect | null = null;
  const dividers: CanvasDivider[] = [];
  const zones: SolvedFaceZone[] = [];
  const regions: MachiningRegion[] = [];
  const cncOps: Record<string, unknown>[] = [];
  const linearStrips: SolvedLinearStripGeometry[] = [];

  for (const op of operations) {
    if (op.kind === 'DOOR_FRAME') {
      const r = solveDoorFrameOp(op, panelWidthMm, panelHeightMm, anchor);
      issues.push(...r.issues);
      if (!innerFrame && r.innerFrame) innerFrame = r.innerFrame;
      zones.push(...r.zones);
      regions.push(...r.regions);
      cncOps.push(...r.cncOps);
    } else if (op.kind === 'FLUTED') {
      const r = solveFlutedOp(op, panelWidthMm, panelHeightMm, anchor);
      issues.push(...r.issues);
      if (!innerFrame && r.innerFrame) innerFrame = r.innerFrame;
      zones.push(...r.zones);
      regions.push(...r.regions);
      cncOps.push(...r.cncOps);
    } else if (op.kind === 'KAF_TARASH') {
      const r = solveKafTarashOp(op, panelWidthMm, panelHeightMm, anchor);
      issues.push(...r.issues);
      if (!innerFrame && r.innerFrame) innerFrame = r.innerFrame;
      dividers.push(...r.dividers);
      zones.push(...r.zones);
      regions.push(...r.regions);
      cncOps.push(...r.cncOps);
    } else if (op.kind === 'CNC_GROOVE') {
      const r = solveCncGrooveOp(op, panelWidthMm, panelHeightMm, anchor);
      issues.push(...r.issues);
      regions.push(...r.regions);
      cncOps.push(...r.cncOps);
      if (r.linearStrip) linearStrips.push(r.linearStrip);
    }
  }

  const maxDepthMm = regions.reduce((max, r) => Math.max(max, r.depthMm), 0);
  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    innerFrame,
    dividers,
    zones,
    regions,
    cncOps,
    linearStrips,
    maxDepthMm: round3(maxDepthMm),
  };
}
