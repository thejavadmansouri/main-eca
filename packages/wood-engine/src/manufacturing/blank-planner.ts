import type { Dimensions } from '../validation/geometry-validation.js';
import type { DfmIssue, DfmStatus } from '../validation/dfm.js';
import type { MaterialRole } from '../offcut-matching/index.js';
import type { SkinGrainDirection } from './layer-development.js';
import type { MiterTiming } from './production-sequencer.js';
import type { AssemblyGroupPlan } from './assembly-groups.js';
import type { StaveIntegrityMode } from '../geometry/column/column-schema.js';
import { roundToCutPrecisionMm } from './cut-dimensions.js';

export type BlankSplitStage = 'NONE' | 'AFTER_VENEER_PRESS' | 'AFTER_CNC';

export interface BlankPlannerStaveInput {
  staveId: string;
  partKey: string;
  label?: string;
  index: number;
  finishedWidthMm: number;
  rawCutWidthMm: number;
  cutWidthWithOversizeMm: number;
  heightMm: number;
  thicknessMm: number;
  materialId: string;
  materialType: string;
  materialRole: MaterialRole;
  grainDirection: SkinGrainDirection;
  finish?: string;
  assemblyGroupId: string | null;
  integrityMode: StaveIntegrityMode;
  miterTiming: MiterTiming;
  leftBevelDeg?: number;
  rightBevelDeg?: number;
  cncOps?: Record<string, unknown>[];
  requiresCnc?: boolean;
  hasMiter45?: boolean;
}

export interface ManufacturingBlankRecord {
  blankId: string;
  partKey: string;
  label: string;
  assemblyGroupId: string | null;
  integrityMode: StaveIntegrityMode;
  miterTiming: MiterTiming;
  splitStage: BlankSplitStage;
  isMonolithic: boolean;
  childStaveIds: string[];
  materialId: string;
  materialType: string;
  materialRole: MaterialRole;
  thicknessMm: number;
  grainDirection: SkinGrainDirection;
  finish?: string;
  finishedDims: Dimensions;
  rawCutDims: Dimensions;
  cutDims: Dimensions;
  sawKerfMm: number;
  miterKerfExtraMm: number;
  sheetNestable: true;
  materialCostExempt: false;
  requiresCnc: boolean;
  hasMiter45: boolean;
  cncOps: Record<string, unknown>[];
}

export interface FinishedPieceRecord {
  pieceId: string;
  staveId: string;
  partKey: string;
  label: string;
  parentBlankId: string;
  assemblyGroupId: string | null;
  integrityMode: StaveIntegrityMode;
  miterTiming: MiterTiming;
  splitStage: BlankSplitStage;
  materialId: string;
  materialType: string;
  materialRole: MaterialRole;
  thicknessMm: number;
  grainDirection: SkinGrainDirection;
  finish?: string;
  finishedDims: Dimensions;
  rawCutDims: Dimensions;
  cutDims: Dimensions;
  sheetNestable: false;
  materialCostExempt: true;
  requiresCnc: boolean;
  hasMiter45: boolean;
  cncOps: Record<string, unknown>[];
}

export interface PlanManufacturingBlanksInput {
  staves: readonly BlankPlannerStaveInput[];
  groups: readonly AssemblyGroupPlan[];
  sawKerfMm?: number;
  miterKerfExtraMm?: number;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
}

export interface PlannedManufacturingBlanksResult {
  status: DfmStatus;
  issues: DfmIssue[];
  manufacturingBlanks: ManufacturingBlankRecord[];
  finishedPieces: FinishedPieceRecord[];
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function resolveMonolithicSplitStage(
  miterTiming: MiterTiming,
  finish?: string,
): Exclude<BlankSplitStage, 'NONE'> {
  const norm = (finish ?? '').trim().toUpperCase();
  const isCoatedPress =
    norm.includes('VENEER') || norm.includes('MEMBRANE') || norm.includes('PVC');
  if (miterTiming === 'AFTER_COATING' && isCoatedPress) {
    return 'AFTER_VENEER_PRESS';
  }
  return 'AFTER_CNC';
}

export function planManufacturingBlanks(
  input: PlanManufacturingBlanksInput,
): PlannedManufacturingBlanksResult {
  const sawKerfMm = input.sawKerfMm ?? 3.2;
  const miterKerfExtraMm = input.miterKerfExtraMm ?? 0;
  const pressOversize = input.pressOversizePerSideMm ?? 0;
  const cncTrimOversize = input.cncTrimOversizePerSideMm ?? 0;

  const issues: DfmIssue[] = [];
  const manufacturingBlanks: ManufacturingBlankRecord[] = [];
  const finishedPieces: FinishedPieceRecord[] = [];

  const staveById = new Map<string, BlankPlannerStaveInput>(
    input.staves.map(s => [s.staveId, s]),
  );
  const handledStaveIds = new Set<string>();

  // 1. Handle MONOLITHIC_BLANK groups first
  for (const grp of input.groups) {
    if (grp.integrityMode !== 'MONOLITHIC_BLANK') continue;
    const members = grp.staveIds
      .map(id => staveById.get(id))
      .filter((s): s is BlankPlannerStaveInput => Boolean(s));
    if (members.length === 0) continue;

    for (const m of members) handledStaveIds.add(m.staveId);

    const ref = members[0]!;
    const count = members.length;
    const sumFinishedWidth = members.reduce((sum, m) => sum + m.finishedWidthMm, 0);
    const maxHeight = members.reduce((max, m) => Math.max(max, m.heightMm), 0);
    const kerfTotal = Math.max(0, count - 1) * (sawKerfMm + miterKerfExtraMm);
    const oversizeWidth = 2 * (pressOversize + cncTrimOversize);
    const rawBlankWidth = round2(sumFinishedWidth + kerfTotal);
    const cutBlankWidth = roundToCutPrecisionMm(sumFinishedWidth + kerfTotal + oversizeWidth);
    const cutBlankHeight = roundToCutPrecisionMm(maxHeight + oversizeWidth);

    const splitStage = resolveMonolithicSplitStage(grp.miterTiming, ref.finish);
    const blankId = `blank-${grp.assemblyGroupId}`;
    const mergedCncOps: Record<string, unknown>[] = [];
    for (const m of members) {
      if (m.cncOps && m.cncOps.length > 0) {
        mergedCncOps.push(
          ...m.cncOps.map(op => ({ ...op, sourceStaveId: m.staveId })),
        );
      }
    }

    const anyCnc = members.some(m => m.requiresCnc) || mergedCncOps.length > 0;
    const anyMiter = members.some(
      m => m.hasMiter45 || (m.leftBevelDeg ?? 0) > 0.1 || (m.rightBevelDeg ?? 0) > 0.1,
    );

    manufacturingBlanks.push({
      blankId,
      partKey: blankId,
      label: `بلانک یکپارچه ${grp.assemblyGroupId} (${members.map(m => m.staveId).join(' + ')})`,
      assemblyGroupId: grp.assemblyGroupId,
      integrityMode: 'MONOLITHIC_BLANK',
      miterTiming: grp.miterTiming,
      splitStage,
      isMonolithic: true,
      childStaveIds: members.map(m => m.staveId),
      materialId: ref.materialId,
      materialType: ref.materialType,
      materialRole: ref.materialRole,
      thicknessMm: ref.thicknessMm,
      grainDirection: ref.grainDirection,
      ...(ref.finish ? { finish: ref.finish } : {}),
      finishedDims: {
        widthMm: roundToCutPrecisionMm(sumFinishedWidth),
        heightMm: roundToCutPrecisionMm(maxHeight),
      },
      rawCutDims: {
        widthMm: rawBlankWidth,
        heightMm: round2(maxHeight),
      },
      cutDims: {
        widthMm: cutBlankWidth,
        heightMm: cutBlankHeight,
      },
      sawKerfMm,
      miterKerfExtraMm,
      sheetNestable: true,
      materialCostExempt: false,
      requiresCnc: anyCnc,
      hasMiter45: anyMiter,
      cncOps: mergedCncOps,
    });

    for (const m of members) {
      finishedPieces.push({
        pieceId: `fp-${m.staveId}`,
        staveId: m.staveId,
        partKey: m.partKey,
        label: m.label ?? `قطعه نهایی ${m.staveId}`,
        parentBlankId: blankId,
        assemblyGroupId: grp.assemblyGroupId,
        integrityMode: 'MONOLITHIC_BLANK',
        miterTiming: grp.miterTiming,
        splitStage,
        materialId: m.materialId,
        materialType: m.materialType,
        materialRole: m.materialRole,
        thicknessMm: m.thicknessMm,
        grainDirection: m.grainDirection,
        ...(m.finish ? { finish: m.finish } : {}),
        finishedDims: {
          widthMm: roundToCutPrecisionMm(m.finishedWidthMm),
          heightMm: roundToCutPrecisionMm(m.heightMm),
        },
        rawCutDims: {
          widthMm: round2(m.rawCutWidthMm),
          heightMm: round2(m.heightMm),
        },
        cutDims: {
          widthMm: roundToCutPrecisionMm(m.rawCutWidthMm),
          heightMm: roundToCutPrecisionMm(m.heightMm),
        },
        sheetNestable: false,
        materialCostExempt: true,
        requiresCnc: Boolean(m.requiresCnc),
        hasMiter45: Boolean(m.hasMiter45),
        cncOps: m.cncOps ?? [],
      });
    }
  }

  // 2. Handle 1:1 non-monolithic staves
  for (const s of input.staves) {
    if (handledStaveIds.has(s.staveId)) continue;
    const blankId = `blank-${s.staveId}`;
    const cutW = roundToCutPrecisionMm(s.cutWidthWithOversizeMm);
    const cutH = roundToCutPrecisionMm(s.heightMm);
    const finW = roundToCutPrecisionMm(s.finishedWidthMm);

    manufacturingBlanks.push({
      blankId,
      partKey: s.partKey,
      label: s.label ?? `بلانک ${s.staveId}`,
      assemblyGroupId: s.assemblyGroupId,
      integrityMode: s.integrityMode,
      miterTiming: s.miterTiming,
      splitStage: 'NONE',
      isMonolithic: false,
      childStaveIds: [s.staveId],
      materialId: s.materialId,
      materialType: s.materialType,
      materialRole: s.materialRole,
      thicknessMm: s.thicknessMm,
      grainDirection: s.grainDirection,
      ...(s.finish ? { finish: s.finish } : {}),
      finishedDims: { widthMm: finW, heightMm: cutH },
      rawCutDims: { widthMm: round2(s.rawCutWidthMm), heightMm: round2(s.heightMm) },
      cutDims: { widthMm: cutW, heightMm: cutH },
      sawKerfMm,
      miterKerfExtraMm,
      sheetNestable: true,
      materialCostExempt: false,
      requiresCnc: Boolean(s.requiresCnc),
      hasMiter45: Boolean(s.hasMiter45),
      cncOps: s.cncOps ?? [],
    });

    finishedPieces.push({
      pieceId: `fp-${s.staveId}`,
      staveId: s.staveId,
      partKey: s.partKey,
      label: s.label ?? `لت ${s.staveId}`,
      parentBlankId: blankId,
      assemblyGroupId: s.assemblyGroupId,
      integrityMode: s.integrityMode,
      miterTiming: s.miterTiming,
      splitStage: 'NONE',
      materialId: s.materialId,
      materialType: s.materialType,
      materialRole: s.materialRole,
      thicknessMm: s.thicknessMm,
      grainDirection: s.grainDirection,
      ...(s.finish ? { finish: s.finish } : {}),
      finishedDims: { widthMm: finW, heightMm: cutH },
      rawCutDims: { widthMm: round2(s.rawCutWidthMm), heightMm: round2(s.heightMm) },
      cutDims: { widthMm: cutW, heightMm: cutH },
      sheetNestable: false,
      materialCostExempt: true,
      requiresCnc: Boolean(s.requiresCnc),
      hasMiter45: Boolean(s.hasMiter45),
      cncOps: s.cncOps ?? [],
    });
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    manufacturingBlanks,
    finishedPieces,
  };
}
