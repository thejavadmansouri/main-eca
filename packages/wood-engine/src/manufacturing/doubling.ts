import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { MaterialRole } from '../offcut-matching/index.js';
import {
  isPanelDoublingActive,
  normalizePanelDoublingValue,
  type NormalizedPanelDoubling,
} from '../options/registry.js';

export const doublingModeSchema = z.enum([
  'NONE',
  'FULL_LAMINATION',
  'EDGE_STRIP',
  'MITER_FOLD',
]);
export type DoublingMode = z.infer<typeof doublingModeSchema>;

export const doublingEdgeSchema = z.enum(['TOP', 'BOTTOM', 'LEFT', 'RIGHT']);
export type DoublingEdge = z.infer<typeof doublingEdgeSchema>;

export const doublingSpecSchema = z.strictObject({
  mode: doublingModeSchema.default('NONE'),
  layerCount: z.int().min(2).max(4).optional(),
  layerThicknessesMm: z.array(positiveMm).min(1).max(3).optional(),
  backLayerThicknessMm: positiveMm.optional(),
  backLayerMaterialId: identifier.optional(),
  backLayerMaterialType: z.string().trim().min(1).optional(),
  laminationTrimOversizeMm: nonNegativeMm.optional(),
  edgeStripWidthMm: positiveMm.optional(),
  edgeStripEdges: z.array(doublingEdgeSchema).min(1).optional(),
  cornerJoint: z.enum(['BUTT', 'MITER_45']).optional(),
  miterReturnDepthMm: positiveMm.optional(),
});
export type DoublingSpec = z.infer<typeof doublingSpecSchema>;
export type DoublingSpecInput = z.input<typeof doublingSpecSchema>;

export interface DoubledLayerCutPart {
  layerKey: string;
  label: string;
  layerRole: MaterialRole;
  finishedLengthMm: number;
  finishedWidthMm: number;
  rawCutLengthMm: number;
  rawCutWidthMm: number;
  thicknessMm: number;
  materialId: string;
  materialType: string;
  hasMiter45: boolean;
  quantity: number;
}

export interface SolveDoublingInput {
  partId?: string;
  baseLabel: string;
  lengthMm: number;
  widthMm: number;
  faceThicknessMm: number;
  faceMaterialId: string;
  faceMaterialType: string;
  concealedMaterialId?: string;
  concealedMaterialType?: string;
  doubling?: DoublingSpecInput;
  toolDepthMm?: number;
  minRemainingWebMm?: number;
}

export interface SolvedDoublingResult {
  mode: DoublingMode;
  effectiveThicknessMm: number;
  laminationTrimPerSideMm: number;
  layers: DoubledLayerCutPart[];
  requiresLaminationGlue: boolean;
  remainingWebMm: number;
  issues: DfmIssue[];
  status: 'OK' | 'WARNING' | 'BLOCKED';
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

/**
 * Resolves single or multi-layer doubling (full lamination, edge strip, or miter fold)
 * into real cuttable sheet layers, effective thickness, gluing requirements, and web DFM.
 */
export function solveDoubling(input: SolveDoublingInput): SolvedDoublingResult {
  const issues: DfmIssue[] = [];
  const parsedDoubling = input.doubling
    ? doublingSpecSchema.safeParse(input.doubling)
    : ({ success: true, data: { mode: 'NONE' as const } } as const);

  if (!parsedDoubling.success) {
    issues.push({
      code: 'DOUBLING_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsedDoubling.error.issues[0]?.message ?? 'Invalid doubling specification.',
      anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'doubling' },
    });
    return {
      mode: 'NONE',
      effectiveThicknessMm: round3(input.faceThicknessMm),
      laminationTrimPerSideMm: 0,
      layers: [],
      requiresLaminationGlue: false,
      remainingWebMm: round3(input.faceThicknessMm),
      issues,
      status: 'BLOCKED',
    };
  }

  const d = parsedDoubling.data;
  const mode = d.mode;
  const backT =
    (d.mode !== 'NONE' ? d.backLayerThicknessMm : undefined) ?? input.faceThicknessMm;
  const backMatId =
    (d.mode !== 'NONE' ? d.backLayerMaterialId : undefined) ??
    input.concealedMaterialId ??
    input.faceMaterialId;
  const backMatType =
    (d.mode !== 'NONE' ? d.backLayerMaterialType : undefined) ??
    input.concealedMaterialType ??
    input.faceMaterialType;
  const layers: DoubledLayerCutPart[] = [];

  let effectiveThicknessMm = input.faceThicknessMm;
  let laminationTrimPerSideMm = 0;

  if (mode === 'NONE') {
    layers.push({
      layerKey: 'face',
      label: input.baseLabel,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });
  } else if (mode === 'FULL_LAMINATION') {
    const customLayers =
      d.layerThicknessesMm && d.layerThicknessesMm.length > 0 ? d.layerThicknessesMm : null;
    const layerCount = customLayers ? 1 + customLayers.length : (d.layerCount ?? 2);
    const subThicknesses =
      customLayers ?? Array.from({ length: layerCount - 1 }, () => round3(backT));
    laminationTrimPerSideMm = d.laminationTrimOversizeMm ?? 5;
    effectiveThicknessMm = round3(
      input.faceThicknessMm + subThicknesses.reduce((sum, t) => sum + t, 0),
    );
    const rawL = round3(input.lengthMm + 2 * laminationTrimPerSideMm);
    const rawW = round3(input.widthMm + 2 * laminationTrimPerSideMm);

    layers.push({
      layerKey: 'face-l1',
      label: `${input.baseLabel} (لایه رویی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: rawL,
      rawCutWidthMm: rawW,
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });

    for (let i = 0; i < subThicknesses.length; i++) {
      const idx = i + 2;
      layers.push({
        layerKey: `core-l${idx}`,
        label: `${input.baseLabel} (لایه مغز/پشت دوبل ${idx})`,
        layerRole: 'LAMINATION_CORE',
        finishedLengthMm: round3(input.lengthMm),
        finishedWidthMm: round3(input.widthMm),
        rawCutLengthMm: rawL,
        rawCutWidthMm: rawW,
        thicknessMm: round3(subThicknesses[i]!),
        materialId: backMatId,
        materialType: backMatType,
        hasMiter45: false,
        quantity: 1,
      });
    }
  } else if (mode === 'EDGE_STRIP') {
    const edges = d.edgeStripEdges ?? ['BOTTOM'];
    const stripW = d.edgeStripWidthMm ?? 45;
    const customLayers =
      d.layerThicknessesMm && d.layerThicknessesMm.length > 0 ? d.layerThicknessesMm : null;
    const subThicknesses = customLayers ?? [round3(backT)];
    effectiveThicknessMm = round3(
      input.faceThicknessMm + subThicknesses.reduce((sum, t) => sum + t, 0),
    );

    layers.push({
      layerKey: 'face-main',
      label: input.baseLabel,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });

    for (const edge of edges) {
      const isHorizEdge = edge === 'TOP' || edge === 'BOTTOM';
      const stripLen = isHorizEdge ? input.lengthMm : input.widthMm;
      const limitSpan = isHorizEdge ? input.widthMm : input.lengthMm;
      if (stripW >= limitSpan) {
        issues.push({
          code: 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH',
          severity: 'WARNING',
          message: `Edge doubling strip (${stripW}mm on ${edge}) meets or exceeds panel span (${round3(limitSpan)}mm); consider FULL_LAMINATION instead.`,
          anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'edgeStripWidthMm' },
          suggestedFix: { action: 'switch', field: 'mode', value: 'FULL_LAMINATION' },
        });
      }
      for (let i = 0; i < subThicknesses.length; i++) {
        const layerNum = i + 2;
        layers.push({
          layerKey:
            subThicknesses.length > 1
              ? `edge-strip-${edge.toLowerCase()}-l${layerNum}`
              : `edge-strip-${edge.toLowerCase()}`,
          label: `${input.baseLabel} (تریشه دوبل ${edge}${subThicknesses.length > 1 ? ` لایه ${layerNum}` : ''})`,
          layerRole: 'HIDDEN_SUBSTRUCTURE',
          finishedLengthMm: round3(stripLen),
          finishedWidthMm: round3(stripW),
          rawCutLengthMm: round3(stripLen),
          rawCutWidthMm: round3(stripW),
          thicknessMm: round3(subThicknesses[i]!),
          materialId: backMatId,
          materialType: backMatType,
          hasMiter45: d.cornerJoint === 'MITER_45',
          quantity: 1,
        });
      }
    }
  } else {
    // MITER_FOLD
    const returnDepth = d.miterReturnDepthMm ?? round3(input.faceThicknessMm * 2);
    effectiveThicknessMm = round3(returnDepth);

    layers.push({
      layerKey: 'miter-face',
      label: `${input.baseLabel} (نمای فارسی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: true,
      quantity: 1,
    });

    layers.push({
      layerKey: 'miter-return',
      label: `${input.baseLabel} (برگشت فارسی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(returnDepth),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(returnDepth),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: true,
      quantity: 1,
    });
  }

  const toolDepth = Math.max(0, input.toolDepthMm ?? 0);
  const remainingWebMm = round3(effectiveThicknessMm - toolDepth);
  const minWeb = input.minRemainingWebMm ?? 4;

  if (toolDepth > 0) {
    if (remainingWebMm <= 0) {
      issues.push({
        code: 'REMAINING_WEB_EXHAUSTED',
        severity: 'BLOCKED',
        message: `Tooling depth (${toolDepth}mm) cuts completely through effective thickness (${effectiveThicknessMm}mm).`,
        anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'thicknessMm' },
        suggestedFix: { action: 'enable', field: 'doubling.mode', value: 'FULL_LAMINATION' },
      });
    } else if (remainingWebMm < minWeb) {
      issues.push({
        code: 'REMAINING_WEB_BELOW_MIN',
        severity: 'BLOCKED',
        message: `Remaining web (${remainingWebMm}mm) is below required minimum (${minWeb}mm).`,
        anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'thicknessMm' },
        suggestedFix: { action: 'enable', field: 'doubling.mode', value: 'FULL_LAMINATION' },
      });
    }
  }

  const status: 'OK' | 'WARNING' | 'BLOCKED' = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.some(i => i.severity === 'WARNING')
      ? 'WARNING'
      : 'OK';

  return {
    mode,
    effectiveThicknessMm: round3(effectiveThicknessMm),
    laminationTrimPerSideMm: round3(laminationTrimPerSideMm),
    layers,
    requiresLaminationGlue: mode !== 'NONE',
    remainingWebMm,
    issues,
    status,
  };
}

export interface PanelDoublingSubPart {
  layerKey: string;
  label: string;
  layerRole: MaterialRole;
  edge?: 'W1' | 'W2' | 'L1' | 'L2';
  finishedWidthMm: number;
  finishedHeightMm: number;
  rawCutWidthMm: number;
  rawCutHeightMm: number;
  thicknessMm: number;
  materialId: string;
  materialType: string;
  hasMiter45: boolean;
  quantity: number;
}

export interface SolvePanelDoublingPartsInput {
  partId?: string;
  baseLabel: string;
  panelWidthMm: number;
  panelHeightMm: number;
  baseThicknessMm: number;
  faceMaterialId: string;
  faceMaterialType: string;
  concealedMaterialId?: string;
  concealedMaterialType?: string;
  doubling: unknown;
}

export interface SolvedPanelDoublingPartsResult {
  active: boolean;
  normalized: NormalizedPanelDoubling;
  effectiveThicknessMm: number;
  laminationTrimPerSideMm: number;
  subParts: PanelDoublingSubPart[];
  issues: DfmIssue[];
}

const DOUBLING_EDGE_LABEL_FA: Record<'W1' | 'W2' | 'L1' | 'L2', string> = {
  W1: 'بالا',
  W2: 'پایین',
  L1: 'چپ',
  L2: 'راست',
};

/**
 * Resolves `edge.doubling` option (FULL_LAMINATION or per-edge EDGE_STRIP with
 * independent per-layer thicknesses and BUTT/MITER_45 corner joinery) into real
 * BOM sub-parts beneath the main face panel.
 */
export function solvePanelDoublingParts(
  input: SolvePanelDoublingPartsInput,
): SolvedPanelDoublingPartsResult {
  const normalized = normalizePanelDoublingValue(input.doubling, input.baseThicknessMm);
  if (!isPanelDoublingActive(input.doubling)) {
    return {
      active: false,
      normalized,
      effectiveThicknessMm: normalized.baseThicknessMm,
      laminationTrimPerSideMm: 0,
      subParts: [],
      issues: [],
    };
  }

  const issues: DfmIssue[] = [];
  const subParts: PanelDoublingSubPart[] = [];
  const matId = normalized.useSubstructureOffcut
    ? (input.concealedMaterialId ?? input.faceMaterialId)
    : input.faceMaterialId;
  const matType = normalized.useSubstructureOffcut
    ? (input.concealedMaterialType ?? input.faceMaterialType)
    : input.faceMaterialType;

  if (normalized.mode === 'FULL_LAMINATION') {
    const trim = normalized.laminationTrimOversizeMm;
    const rawW = round3(input.panelWidthMm + 2 * trim);
    const rawH = round3(input.panelHeightMm + 2 * trim);
    for (let i = 0; i < normalized.defaultLayerThicknessesMm.length; i++) {
      const layerNum = i + 2;
      const tMm = normalized.defaultLayerThicknessesMm[i]!;
      subParts.push({
        layerKey: `full-l${layerNum}`,
        label: `${input.baseLabel} (لایه ${layerNum} دوبل سرتاسری — ${tMm}mm)`,
        layerRole: normalized.useSubstructureOffcut ? 'LAMINATION_CORE' : 'VISIBLE_FACADE',
        finishedWidthMm: round3(input.panelWidthMm),
        finishedHeightMm: round3(input.panelHeightMm),
        rawCutWidthMm: rawW,
        rawCutHeightMm: rawH,
        thicknessMm: round3(tMm),
        materialId: matId,
        materialType: matType,
        hasMiter45: false,
        quantity: 1,
      });
    }
    return {
      active: true,
      normalized,
      effectiveThicknessMm: normalized.maxEffectiveThicknessMm,
      laminationTrimPerSideMm: trim,
      subParts,
      issues,
    };
  }

  // EDGE_STRIP mode
  const eL1 = normalized.edges.L1;
  const eL2 = normalized.edges.L2;
  const eW1 = normalized.edges.W1;
  const eW2 = normalized.edges.W2;

  const horizSum = (eL1.enabled ? eL1.depthMm : 0) + (eL2.enabled ? eL2.depthMm : 0);
  const vertSum = (eW1.enabled ? eW1.depthMm : 0) + (eW2.enabled ? eW2.depthMm : 0);

  if (horizSum >= input.panelWidthMm) {
    issues.push({
      code: 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH',
      severity: 'WARNING',
      message: `Combined left/right doubling depth (${round3(horizSum)}mm) meets or exceeds panel width (${round3(input.panelWidthMm)}mm); consider FULL_LAMINATION.`,
      anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'edge.doubling' },
    });
  }
  if (vertSum >= input.panelHeightMm) {
    issues.push({
      code: 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH',
      severity: 'WARNING',
      message: `Combined top/bottom doubling depth (${round3(vertSum)}mm) meets or exceeds panel height (${round3(input.panelHeightMm)}mm); consider FULL_LAMINATION.`,
      anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'edge.doubling' },
    });
  }

  for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
    const edge = normalized.edges[edgeKey];
    if (!edge.enabled) continue;
    const isVertical = edgeKey === 'L1' || edgeKey === 'L2';
    let stripLen: number;
    let hasMiter: boolean;
    if (isVertical) {
      stripLen = round3(input.panelHeightMm);
      hasMiter = normalized.cornerJoint === 'MITER_45' && (eW1.enabled || eW2.enabled);
    } else {
      if (normalized.cornerJoint === 'BUTT') {
        stripLen = Math.max(10, round3(input.panelWidthMm - horizSum));
        hasMiter = false;
      } else {
        stripLen = round3(input.panelWidthMm);
        hasMiter = eL1.enabled || eL2.enabled;
      }
    }
    const stripW = round3(edge.depthMm);
    const edgeFa = DOUBLING_EDGE_LABEL_FA[edgeKey];
    for (let i = 0; i < edge.layerThicknessesMm.length; i++) {
      const layerNum = i + 2;
      const tMm = edge.layerThicknessesMm[i]!;
      subParts.push({
        layerKey: `strip-${edgeKey.toLowerCase()}-l${layerNum}`,
        label: `${input.baseLabel} (تریشه دوبل ${edgeFa} — لایه ${layerNum}، ${tMm}mm×${stripW}mm)`,
        layerRole: normalized.useSubstructureOffcut ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE',
        edge: edgeKey,
        finishedWidthMm: stripW,
        finishedHeightMm: stripLen,
        rawCutWidthMm: stripW,
        rawCutHeightMm: stripLen,
        thicknessMm: round3(tMm),
        materialId: matId,
        materialType: matType,
        hasMiter45: hasMiter,
        quantity: 1,
      });
    }
  }

  return {
    active: subParts.length > 0,
    normalized,
    effectiveThicknessMm: normalized.maxEffectiveThicknessMm,
    laminationTrimPerSideMm: 0,
    subParts,
    issues,
  };
}
