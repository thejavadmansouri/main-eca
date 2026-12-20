import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { MaterialRole } from '../offcut-matching/index.js';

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
  backLayerThicknessMm: positiveMm.optional(),
  backLayerMaterialId: identifier.optional(),
  backLayerMaterialType: z.string().trim().min(1).optional(),
  laminationTrimOversizeMm: nonNegativeMm.optional(),
  edgeStripWidthMm: positiveMm.optional(),
  edgeStripEdges: z.array(doublingEdgeSchema).min(1).optional(),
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
    const layerCount = d.layerCount ?? 2;
    laminationTrimPerSideMm = d.laminationTrimOversizeMm ?? 5;
    effectiveThicknessMm = round3(input.faceThicknessMm + (layerCount - 1) * backT);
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

    for (let idx = 2; idx <= layerCount; idx++) {
      layers.push({
        layerKey: `core-l${idx}`,
        label: `${input.baseLabel} (لایه مغز/پشت دوبل ${idx})`,
        layerRole: 'LAMINATION_CORE',
        finishedLengthMm: round3(input.lengthMm),
        finishedWidthMm: round3(input.widthMm),
        rawCutLengthMm: rawL,
        rawCutWidthMm: rawW,
        thicknessMm: round3(backT),
        materialId: backMatId,
        materialType: backMatType,
        hasMiter45: false,
        quantity: 1,
      });
    }
  } else if (mode === 'EDGE_STRIP') {
    const edges = d.edgeStripEdges ?? ['BOTTOM'];
    const stripW = d.edgeStripWidthMm ?? 45;
    effectiveThicknessMm = round3(input.faceThicknessMm + backT);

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
      layers.push({
        layerKey: `edge-strip-${edge.toLowerCase()}`,
        label: `${input.baseLabel} (تریشه دوبل ${edge})`,
        layerRole: 'HIDDEN_SUBSTRUCTURE',
        finishedLengthMm: round3(stripLen),
        finishedWidthMm: round3(stripW),
        rawCutLengthMm: round3(stripLen),
        rawCutWidthMm: round3(stripW),
        thicknessMm: round3(backT),
        materialId: backMatId,
        materialType: backMatType,
        hasMiter45: false,
        quantity: 1,
      });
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
