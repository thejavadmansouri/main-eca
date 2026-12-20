import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import {
  type MachiningRegion,
  type SolvedLinearStripGeometry,
  solveLinearStripGeometry,
} from './machining-operations.js';
import type {
  AccessoryKind,
  AccessoryMode,
  IndependentAccessory,
  SurfaceElement,
  SurfaceOrientation,
  SurfaceRefEdge,
} from './surface-schema.js';

export interface SurfaceBevelAngles {
  leftDeg?: number;
  rightDeg?: number;
  topDeg?: number;
  bottomDeg?: number;
}

export interface SurfaceConsumableBomItem {
  id: string;
  bomKind: 'CONSUMABLE';
  kind: 'LIGHT_LINER' | 'STEEL_STRIP';
  variant: string;
  orientation: SurfaceOrientation;
  refEdge: SurfaceRefEdge;
  offsetMm: number;
  widthMm: number;
  depthMm: number;
  lengthMm: number;
  linearMeters: number;
  sheetNestable: false;
  materialCostExempt: true;
  label?: string;
}

export interface SurfaceAccessoryBomItem {
  id: string;
  bomKind: 'INDEPENDENT_PART' | 'HARDWARE_ACCESSORY';
  kind: AccessoryKind;
  mode: Exclude<AccessoryMode, 'MACHINING_ONLY'>;
  quantity: number;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  widthMm?: number;
  heightMm?: number;
  depthMm?: number;
  thicknessMm?: number;
  materialId?: string;
  materialType?: string;
  sku?: string;
  label?: string;
}

export interface SolveSurfaceElementsInput {
  panelWidthMm: number;
  panelHeightMm: number;
  panelThicknessMm: number;
  minRemainingWebMm?: number;
  bevels?: SurfaceBevelAngles;
  elements: readonly SurfaceElement[];
  accessories?: readonly IndependentAccessory[];
  existingRegions?: readonly MachiningRegion[];
  existingLinearStrips?: readonly SolvedLinearStripGeometry[];
  hingeCupDepthMm?: number;
  partId?: string;
  faceId?: string;
}

export interface SolvedSurfaceElementsResult {
  status: DfmStatus;
  issues: DfmIssue[];
  elementGeometries: SolvedLinearStripGeometry[];
  regions: MachiningRegion[];
  cncOps: Record<string, unknown>[];
  consumables: SurfaceConsumableBomItem[];
  accessories: SurfaceAccessoryBomItem[];
  capitalClearance: { topMm: number; bottomMm: number };
  maxOverlapDepthMm: number;
  remainingWebMm: number;
  bevelEdgeInterference: boolean;
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

export function computeMaxOverlappingDepthMm(
  regions: readonly MachiningRegion[],
  hingeCupDepthMm = 0,
): number {
  if (regions.length === 0) {
    return round3(Math.max(0, hingeCupDepthMm));
  }

  const xsSet = new Set<number>();
  const ysSet = new Set<number>();
  for (const r of regions) {
    if (r.widthMm <= 0 || r.heightMm <= 0 || r.depthMm <= 0) continue;
    xsSet.add(r.xMm);
    xsSet.add(r.xMm + r.widthMm);
    ysSet.add(r.yMm);
    ysSet.add(r.yMm + r.heightMm);
  }

  const xs = Array.from(xsSet).sort((a, b) => a - b);
  const ys = Array.from(ysSet).sort((a, b) => a - b);

  if (xs.length < 2 || ys.length < 2) {
    return round3(Math.max(0, hingeCupDepthMm));
  }

  let maxDepth = Math.max(0, hingeCupDepthMm);

  for (let i = 0; i < xs.length - 1; i++) {
    const cx = (xs[i]! + xs[i + 1]!) / 2;
    if (xs[i + 1]! - xs[i]! <= 1e-6) continue;
    for (let j = 0; j < ys.length - 1; j++) {
      const cy = (ys[j]! + ys[j + 1]!) / 2;
      if (ys[j + 1]! - ys[j]! <= 1e-6) continue;

      let frontMax = 0;
      let backMax = 0;
      for (const r of regions) {
        if (r.depthMm <= 0) continue;
        if (
          cx >= r.xMm - 1e-6 &&
          cx <= r.xMm + r.widthMm + 1e-6 &&
          cy >= r.yMm - 1e-6 &&
          cy <= r.yMm + r.heightMm + 1e-6
        ) {
          if (r.face === 'BACK') {
            if (r.depthMm > backMax) backMax = r.depthMm;
          } else {
            if (r.depthMm > frontMax) frontMax = r.depthMm;
          }
        }
      }
      const total = frontMax + Math.max(backMax, Math.max(0, hingeCupDepthMm));
      if (total > maxDepth) {
        maxDepth = total;
      }
    }
  }

  return round3(maxDepth);
}

export function checkBevelEdgeInterference(
  strip: SolvedLinearStripGeometry,
  panelWidthMm: number,
  panelHeightMm: number,
  bevels: SurfaceBevelAngles | undefined,
): { interfered: boolean; edge?: SurfaceRefEdge; clearanceMm?: number; requiredMm?: number } {
  if (!bevels || strip.depthMm <= 0) return { interfered: false };

  const edges: Array<{ edge: SurfaceRefEdge; deg: number; clearanceMm: number }> = [
    {
      edge: 'LEFT',
      deg: bevels.leftDeg ?? 0,
      clearanceMm: strip.rect.xMm,
    },
    {
      edge: 'RIGHT',
      deg: bevels.rightDeg ?? 0,
      clearanceMm: panelWidthMm - (strip.rect.xMm + strip.rect.widthMm),
    },
    {
      edge: 'TOP',
      deg: bevels.topDeg ?? 0,
      clearanceMm: strip.rect.yMm,
    },
    {
      edge: 'BOTTOM',
      deg: bevels.bottomDeg ?? 0,
      clearanceMm: panelHeightMm - (strip.rect.yMm + strip.rect.heightMm),
    },
  ];

  for (const e of edges) {
    if (e.deg <= 0.1) continue;
    const rad = (Math.min(85, Math.max(0, e.deg)) * Math.PI) / 180;
    const requiredMm = round3(strip.depthMm * Math.tan(rad));
    if (e.clearanceMm < requiredMm - 1e-6) {
      return {
        interfered: true,
        edge: e.edge,
        clearanceMm: round3(e.clearanceMm),
        requiredMm,
      };
    }
  }

  return { interfered: false };
}

export function solveSurfaceElements(
  input: SolveSurfaceElementsInput,
): SolvedSurfaceElementsResult {
  const {
    panelWidthMm,
    panelHeightMm,
    panelThicknessMm,
    elements,
    accessories = [],
    existingRegions = [],
    existingLinearStrips = [],
    bevels,
    hingeCupDepthMm = 0,
  } = input;
  const minRemainingWebMm = input.minRemainingWebMm ?? 4;
  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    ...(input.faceId ? { faceId: input.faceId } : {}),
  };

  const issues: DfmIssue[] = [];
  const elementGeometries: SolvedLinearStripGeometry[] = [];
  const newRegions: MachiningRegion[] = [];
  const cncOps: Record<string, unknown>[] = [];
  const consumables: SurfaceConsumableBomItem[] = [];
  const accessoryBom: SurfaceAccessoryBomItem[] = [];
  let topCapitalClearance = 0;
  let bottomCapitalClearance = 0;
  let bevelEdgeInterference = false;

  for (const el of elements) {
    if (el.kind === 'LIGHT_LINER' && el.variant === 'recessed' && el.depthMm < 0) {
      issues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Recessed LIGHT_LINER "${el.id}" requires non-negative depthMm.`,
        anchor: { ...anchor, field: 'depthMm' },
      });
      continue;
    }

    const solved = solveLinearStripGeometry(
      {
        id: el.id,
        orientation: el.orientation,
        refEdge: el.refEdge,
        offsetMm: el.offsetMm,
        widthMm: el.widthMm,
        depthMm: el.depthMm,
        spanMode: el.spanMode,
        startMarginMm: el.startMarginMm,
        endMarginMm: el.endMarginMm,
      },
      panelWidthMm,
      panelHeightMm,
      anchor,
    );

    if (!solved.ok) {
      issues.push(solved.issue);
      continue;
    }

    const g = solved.geometry;
    elementGeometries.push(g);

    const isSurfaceOnly =
      (el.kind === 'LIGHT_LINER' && el.variant === 'surface') ||
      (el.kind === 'STEEL_STRIP' && el.mountMode === 'surface');

    if (!isSurfaceOnly && g.depthMm > 0) {
      newRegions.push({
        opId: el.id,
        kind: el.kind,
        ...g.rect,
        depthMm: g.depthMm,
        face: 'FRONT',
      });

      cncOps.push({
        type: el.kind === 'LIGHT_LINER' ? 'LIGHT_LINER_CHANNEL' : 'STEEL_STRIP_CHANNEL',
        elementId: el.id,
        variant: el.variant,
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
      });

      const bevelCheck = checkBevelEdgeInterference(g, panelWidthMm, panelHeightMm, bevels);
      if (bevelCheck.interfered) {
        bevelEdgeInterference = true;
        issues.push({
          code: 'BEVEL_INTERFERENCE',
          severity: 'BLOCKED',
          message: `${el.kind} "${el.id}" clearance (${bevelCheck.clearanceMm}mm) from ${bevelCheck.edge} bevel edge is below required ${bevelCheck.requiredMm}mm.`,
          anchor: { ...anchor, field: 'offsetMm' },
          suggestedFix: {
            action: 'increase',
            field: 'offsetMm',
            value: bevelCheck.requiredMm,
          },
        });
      }
    }

    consumables.push({
      id: el.id,
      bomKind: 'CONSUMABLE',
      kind: el.kind,
      variant: el.variant,
      orientation: g.orientation,
      refEdge: g.refEdge,
      offsetMm: g.offsetMm,
      widthMm: g.widthMm,
      depthMm: g.depthMm,
      lengthMm: g.runLengthMm,
      linearMeters: round3(g.runLengthMm / 1000),
      sheetNestable: false,
      materialCostExempt: true,
      ...(el.label ? { label: el.label } : {}),
    });
  }

  // Also check bevel interference for CNC_GROOVE ops passed via existingLinearStrips
  for (const strip of existingLinearStrips) {
    const bevelCheck = checkBevelEdgeInterference(strip, panelWidthMm, panelHeightMm, bevels);
    if (bevelCheck.interfered) {
      bevelEdgeInterference = true;
      issues.push({
        code: 'BEVEL_INTERFERENCE',
        severity: 'BLOCKED',
        message: `CNC_GROOVE "${strip.id}" clearance (${bevelCheck.clearanceMm}mm) from ${bevelCheck.edge} bevel edge is below required ${bevelCheck.requiredMm}mm.`,
        anchor: { ...anchor, field: 'offsetMm' },
        suggestedFix: {
          action: 'increase',
          field: 'offsetMm',
          value: bevelCheck.requiredMm,
        },
      });
    }
  }

  // Process Layer 4: Independent Accessories
  for (const acc of accessories) {
    if (acc.kind === 'CAPITAL') {
      if (acc.clearanceTopMm !== undefined) {
        topCapitalClearance = Math.max(topCapitalClearance, acc.clearanceTopMm);
      }
      if (acc.clearanceBottomMm !== undefined) {
        bottomCapitalClearance = Math.max(bottomCapitalClearance, acc.clearanceBottomMm);
      }
    }

    if (acc.mode === 'MACHINING_ONLY') {
      const slotDepth = acc.slotDepthMm ?? 6;
      const slotWidth = acc.slotWidthMm ?? acc.widthMm ?? panelWidthMm;
      const slotHeight = acc.thicknessMm ?? 18;
      const slotY = acc.yMm ?? acc.offsetYMm ?? (acc.position === 'BOTTOM' ? panelHeightMm - slotHeight : 0);
      const slotX = acc.xMm ?? 0;
      const railCount = acc.kind === 'STEMWARE_RACK' ? (acc.railCount ?? 1) : 1;
      const pitchMm = acc.pitchMm ?? 60;

      for (let r = 0; r < railCount; r++) {
        const railX = slotX + r * pitchMm;
        if (slotDepth > 0) {
          newRegions.push({
            opId: railCount > 1 ? `${acc.id}-rail-${r + 1}` : acc.id,
            kind: 'CNC_GROOVE',
            xMm: Math.max(0, Math.min(panelWidthMm - slotWidth, railX)),
            yMm: Math.max(0, Math.min(panelHeightMm - slotHeight, slotY)),
            widthMm: Math.min(panelWidthMm, slotWidth),
            heightMm: Math.min(panelHeightMm, slotHeight),
            depthMm: slotDepth,
            face: acc.face === 'BACK' ? 'BACK' : 'FRONT',
          });
        }
      }

      cncOps.push({
        type: acc.kind === 'STEMWARE_RACK' ? 'STEMWARE_RACK_SLOTS' : 'ACCESSORY_MACHINING',
        accessoryId: acc.id,
        kind: acc.kind,
        mode: acc.mode,
        ...(acc.face ? { face: acc.face } : {}),
        ...(acc.position ? { position: acc.position } : {}),
        ...(acc.offsetYMm !== undefined ? { offsetYMm: acc.offsetYMm } : {}),
        ...(acc.xMm !== undefined ? { xMm: acc.xMm } : {}),
        ...(acc.yMm !== undefined ? { yMm: acc.yMm } : {}),
        ...(acc.railCount !== undefined ? { railCount: acc.railCount } : {}),
        ...(acc.pitchMm !== undefined ? { pitchMm: acc.pitchMm } : {}),
        ...(acc.slotWidthMm !== undefined ? { slotWidthMm: acc.slotWidthMm } : {}),
        slotDepthMm: slotDepth,
      });
    } else if (acc.mode === 'INDEPENDENT_PART') {
      const partW = acc.widthMm ?? panelWidthMm;
      const partH = acc.heightMm ?? acc.depthMm ?? 200;
      const partT = acc.thicknessMm ?? panelThicknessMm;
      accessoryBom.push({
        id: acc.id,
        bomKind: 'INDEPENDENT_PART',
        kind: acc.kind,
        mode: acc.mode,
        quantity: acc.quantity,
        sheetNestable: true,
        materialCostExempt: false,
        widthMm: partW,
        heightMm: partH,
        ...(acc.depthMm !== undefined ? { depthMm: acc.depthMm } : {}),
        thicknessMm: partT,
        ...(acc.materialId ? { materialId: acc.materialId } : {}),
        ...(acc.materialType ? { materialType: acc.materialType } : {}),
        ...(acc.label ? { label: acc.label } : {}),
      });
    } else {
      accessoryBom.push({
        id: acc.id,
        bomKind: 'HARDWARE_ACCESSORY',
        kind: acc.kind,
        mode: acc.mode,
        quantity: acc.quantity,
        sheetNestable: false,
        materialCostExempt: true,
        ...(acc.widthMm !== undefined ? { widthMm: acc.widthMm } : {}),
        ...(acc.heightMm !== undefined ? { heightMm: acc.heightMm } : {}),
        ...(acc.depthMm !== undefined ? { depthMm: acc.depthMm } : {}),
        ...(acc.sku ? { sku: acc.sku } : {}),
        ...(acc.label ? { label: acc.label } : {}),
      });
    }
  }

  // Remaining web thickness check across surface elements & Layer-2 machining regions
  const allRegions = [...existingRegions, ...newRegions];
  const hasSurfaceMachiningOrElement =
    newRegions.length > 0 ||
    existingRegions.some(r => r.kind !== 'CANVAS_ZONE');
  const maxOverlapDepthMm = computeMaxOverlappingDepthMm(allRegions, hingeCupDepthMm);
  const remainingWebMm = round3(panelThicknessMm - maxOverlapDepthMm);

  if (hasSurfaceMachiningOrElement) {
    if (remainingWebMm <= 0) {
      issues.push({
        code: 'REMAINING_WEB_EXHAUSTED',
        severity: 'BLOCKED',
        message: `Combined machining depth (${maxOverlapDepthMm}mm) pierces board (${panelThicknessMm}mm).`,
        anchor: { ...anchor, field: 'depthMm' },
        suggestedFix: { action: 'reduce', field: 'depthMm' },
      });
    } else if (remainingWebMm < minRemainingWebMm) {
      issues.push({
        code: 'REMAINING_WEB_BELOW_MIN',
        severity: 'BLOCKED',
        message: `Remaining web (${remainingWebMm}mm) after overlapping machining (${maxOverlapDepthMm}mm on ${panelThicknessMm}mm board) is below minimum (${minRemainingWebMm}mm).`,
        anchor: { ...anchor, field: 'depthMm' },
        suggestedFix: {
          action: 'reduce',
          field: 'depthMm',
          value: Math.max(0, round3(panelThicknessMm - minRemainingWebMm)),
        },
      });
    }
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    elementGeometries,
    regions: newRegions,
    cncOps,
    consumables,
    accessories: accessoryBom,
    capitalClearance: {
      topMm: round3(topCapitalClearance),
      bottomMm: round3(bottomCapitalClearance),
    },
    maxOverlapDepthMm,
    remainingWebMm,
    bevelEdgeInterference,
  };
}
