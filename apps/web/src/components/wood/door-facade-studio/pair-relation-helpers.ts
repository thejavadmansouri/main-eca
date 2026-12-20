import {
  solveParametricAssembly,
  type CanonicalOrderPlan,
  type CompositeProjectSubItem,
  type ParametricAssemblySolveResult,
  type ParametricAssemblySpec,
  type ParametricConstraint,
  type PartJointRelation,
  type SolvedParametricPart,
  type StaveSpec,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioDraft,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import type { StudioPartRef } from './studio-store';

export interface LiveCollisionInfo {
  code: string;
  message: string;
  partAId: string | null;
  partBId: string | null;
  rowId?: string;
}

const round1 = (v: number): number => Math.round((v + Number.EPSILON) * 10) / 10;

function isSameDrawerJoinery(a: SolvedParametricPart, b: SolvedParametricPart): boolean {
  if (!a.semanticRole.startsWith('DRAWER_') || !b.semanticRole.startsWith('DRAWER_')) return false;
  const prefixA = a.partId.replace(/-(front|side-left|side-right|back|bottom|slides)$/, '');
  const prefixB = b.partId.replace(/-(front|side-left|side-right|back|bottom|slides)$/, '');
  return prefixA === prefixB;
}

function isBoxOverlap3D(a: SolvedParametricPart, b: SolvedParametricPart, tolMm = 0.5): boolean {
  const overlapX =
    Math.min(
      a.localTransformMm.xMm + a.worldBoxDimsMm.widthMm / 2,
      b.localTransformMm.xMm + b.worldBoxDimsMm.widthMm / 2,
    ) -
    Math.max(
      a.localTransformMm.xMm - a.worldBoxDimsMm.widthMm / 2,
      b.localTransformMm.xMm - b.worldBoxDimsMm.widthMm / 2,
    );
  const overlapY =
    Math.min(
      a.localTransformMm.yMm + a.worldBoxDimsMm.heightMm / 2,
      b.localTransformMm.yMm + b.worldBoxDimsMm.heightMm / 2,
    ) -
    Math.max(
      a.localTransformMm.yMm - a.worldBoxDimsMm.heightMm / 2,
      b.localTransformMm.yMm - b.worldBoxDimsMm.heightMm / 2,
    );
  const overlapZ =
    Math.min(
      a.localTransformMm.zMm + a.worldBoxDimsMm.depthMm / 2,
      b.localTransformMm.zMm + b.worldBoxDimsMm.depthMm / 2,
    ) -
    Math.max(
      a.localTransformMm.zMm - a.worldBoxDimsMm.depthMm / 2,
      b.localTransformMm.zMm - b.worldBoxDimsMm.depthMm / 2,
    );
  return overlapX > tolMm && overlapY > tolMm && overlapZ > tolMm;
}

function shouldSkipLegacyFurniturePair(
  asm: ParametricAssemblySpec,
  a: SolvedParametricPart,
  b: SolvedParametricPart,
): boolean {
  if ((a.semanticRole === 'BACK' || b.semanticRole === 'BACK') && asm.backPanel?.mode === 'GROOVED') {
    return true;
  }
  if (asm.assemblyKind === 'CARCASS') return false;
  const roles = new Set([a.semanticRole, b.semanticRole]);
  if (roles.has('ARCH_FACIA') && (roles.has('TOP') || roles.has('SIDE_LEFT') || roles.has('SIDE_RIGHT'))) {
    return true;
  }
  if (
    roles.has('DIVIDER') &&
    (roles.has('SHELF') || roles.has('FLOATING_SHELF') || roles.has('TOP') || roles.has('BOTTOM'))
  ) {
    return true;
  }
  if (roles.has('BOTTOM') && (a.semanticRole.startsWith('DRAWER_') || b.semanticRole.startsWith('DRAWER_'))) {
    return true;
  }
  if (
    roles.has('BACK') &&
    (a.semanticRole === 'SHELF' ||
      b.semanticRole === 'SHELF' ||
      a.semanticRole === 'FLOATING_SHELF' ||
      b.semanticRole === 'FLOATING_SHELF' ||
      a.semanticRole.startsWith('DRAWER_') ||
      b.semanticRole.startsWith('DRAWER_'))
  ) {
    return true;
  }
  if (isSameDrawerJoinery(a, b)) {
    return true;
  }
  return false;
}

export function extractLiveCollisions(
  plan: CanonicalOrderPlan,
  draft?: StudioDraft,
): { partIds: Set<string>; items: LiveCollisionInfo[] } {
  const partIds = new Set<string>();
  const items: LiveCollisionInfo[] = [];
  const seenPairs = new Set<string>();

  const pushPair = (
    rowId: string | undefined,
    partAId: string | null,
    partBId: string | null,
    message: string,
  ) => {
    const key =
      partAId && partBId
        ? `${rowId ?? ''}|${partAId < partBId ? `${partAId}|${partBId}` : `${partBId}|${partAId}`}`
        : `${rowId ?? ''}|${message}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);
    if (partAId) partIds.add(partAId);
    if (partBId) partIds.add(partBId);
    items.push({ code: 'PART_COLLISION', message, partAId, partBId, rowId });
  };

  for (const row of plan.rows) {
    for (const iss of row.dfmIssues ?? []) {
      if (iss.code !== 'PART_COLLISION') continue;
      const alts = iss.suggestedFix?.alternatives ?? [];
      const partAId = iss.anchor?.partId ?? (typeof alts[0] === 'string' ? alts[0] : null);
      const partBId = typeof alts[1] === 'string' ? alts[1] : null;
      pushPair(row.studioRowId, partAId, partBId, iss.message);
    }
  }

  if (draft) {
    for (const row of draft.rows) {
      if (row.kind !== 'PARAMETRIC_ASSEMBLY') continue;
      const asm = row.spec as unknown as ParametricAssemblySpec;
      const solved = solveParametricAssembly(asm, {
        projectSettings: draft.projectSettings,
        defaultThicknessMm: draft.projectDefaults.thicknessMm,
        checkCollisions: false,
      });
      const jointedPairs = new Set<string>();
      for (const j of asm.joints ?? []) {
        jointedPairs.add(`${j.partAId}|${j.partBId}`);
        jointedPairs.add(`${j.partBId}|${j.partAId}`);
      }
      const buildParts = solved.parts.filter(
        p => !p.visibilityFlags.excludeFromBuild && !p.isHardwareAccessory,
      );
      for (let i = 0; i < buildParts.length; i++) {
        for (let k = i + 1; k < buildParts.length; k++) {
          const a = buildParts[i]!;
          const b = buildParts[k]!;
          if (jointedPairs.has(`${a.partId}|${b.partId}`)) continue;
          if (shouldSkipLegacyFurniturePair(asm, a, b)) continue;
          if (isBoxOverlap3D(a, b, 0.5)) {
            pushPair(
              row.studioRowId,
              a.partId,
              b.partId,
              `تداخل فیزیکی بین «${a.label}» و «${b.label}» در فضای سه‌بعدی`,
            );
          }
        }
      }
    }
  }

  return { partIds, items };
}

export function resolveColumnDeductForOverlap(
  aIsPrev: boolean,
  dominant: 'A' | 'B' | 'NEITHER',
): 'PREV' | 'CURR' | 'NEITHER' {
  if (dominant === 'NEITHER') return 'NEITHER';
  if (dominant === 'A') {
    // A sits over B -> deduct thickness from B
    return aIsPrev ? 'CURR' : 'PREV';
  }
  // B sits over A -> deduct thickness from A
  return aIsPrev ? 'PREV' : 'CURR';
}

export type PairContext =
  | {
      category: 'PARAMETRIC_PAIR';
      row: StudioRow;
      asm: ParametricAssemblySpec;
      solved: ParametricAssemblySolveResult;
      partA: SolvedParametricPart;
      partB: SolvedParametricPart;
      existingJoint: PartJointRelation | null;
      jointReversed: boolean;
      existingConstraints: ParametricConstraint[];
      gapMm: { dx: number; dy: number; dz: number };
      isColliding: boolean;
      isStemwarePair: boolean;
      stemwareRole: 'A' | 'B' | null;
    }
  | {
      category: 'COLUMN_STAVE_ADJACENT';
      row: StudioRow;
      staves: StaveSpec[];
      closedLoop: boolean;
      staveA: StaveSpec;
      staveB: StaveSpec;
      indexA: number;
      indexB: number;
      jointOwnerStave: StaveSpec;
      aIsPrev: boolean;
    }
  | {
      category: 'COLUMN_STAVE_NON_ADJACENT';
      row: StudioRow;
      staveA: StaveSpec;
      staveB: StaveSpec;
    }
  | {
      category: 'COMPOSITE_SUBITEM_PAIR';
      row: StudioRow;
      subA: CompositeProjectSubItem;
      subB: CompositeProjectSubItem;
      deltaMm: { dx: number; dy: number; dz: number };
    }
  | {
      category: 'STANDALONE_ROW_PAIR';
      rowA: StudioRow;
      rowB: StudioRow;
    }
  | {
      category: 'UNSUPPORTED_PAIR';
      reasonFa: string;
    };

export function resolvePairContext(
  draft: StudioDraft,
  pair: [StudioPartRef, StudioPartRef],
  compiledPlan?: CanonicalOrderPlan,
): PairContext {
  const [refA, refB] = pair;
  const rowA = draft.rows.find(r => r.studioRowId === refA.rowId);
  const rowB = draft.rows.find(r => r.studioRowId === refB.rowId);
  if (!rowA || !rowB) {
    return { category: 'UNSUPPORTED_PAIR', reasonFa: 'یکی از قطعات انتخاب‌شده دیگر در سفارش وجود ندارد.' };
  }

  // Case 1: Two parts inside the same PARAMETRIC_ASSEMBLY
  if (
    refA.rowId === refB.rowId &&
    rowA.kind === 'PARAMETRIC_ASSEMBLY' &&
    refA.partId &&
    refB.partId
  ) {
    const asm = rowA.spec as unknown as ParametricAssemblySpec;
    const solved = solveParametricAssembly(asm, {
      projectSettings: draft.projectSettings,
      defaultThicknessMm: draft.projectDefaults.thicknessMm,
      checkCollisions: false,
    });
    const partA = solved.parts.find(p => p.partId === refA.partId);
    const partB = solved.parts.find(p => p.partId === refB.partId);
    if (!partA || !partB) {
      return { category: 'UNSUPPORTED_PAIR', reasonFa: 'مشخصات قطعه پارامتریک یافت نشد.' };
    }
    const existingJoint =
      (asm.joints ?? []).find(
        j =>
          (j.partAId === partA.partId && j.partBId === partB.partId) ||
          (j.partAId === partB.partId && j.partBId === partA.partId),
      ) ?? null;
    const jointReversed = Boolean(existingJoint && existingJoint.partAId !== partA.partId);
    const existingConstraints = (asm.constraints ?? []).filter(
      c =>
        (c.targetPartId === partA.partId && c.referencePartId === partB.partId) ||
        (c.targetPartId === partB.partId && c.referencePartId === partA.partId),
    );

    const dx = round1(
      Math.abs(partA.localTransformMm.xMm - partB.localTransformMm.xMm) -
        (partA.worldBoxDimsMm.widthMm / 2 + partB.worldBoxDimsMm.widthMm / 2),
    );
    const dy = round1(
      Math.abs(partA.localTransformMm.yMm - partB.localTransformMm.yMm) -
        (partA.worldBoxDimsMm.heightMm / 2 + partB.worldBoxDimsMm.heightMm / 2),
    );
    const dz = round1(
      Math.abs(partA.localTransformMm.zMm - partB.localTransformMm.zMm) -
        (partA.worldBoxDimsMm.depthMm / 2 + partB.worldBoxDimsMm.depthMm / 2),
    );

    const compiledRowIssues =
      compiledPlan?.rows.find(r => r.studioRowId === rowA.studioRowId)?.dfmIssues ?? [];
    const issueCollision = compiledRowIssues.some(iss => {
      if (iss.code !== 'PART_COLLISION') return false;
      const alts = iss.suggestedFix?.alternatives ?? [];
      return (
        (iss.anchor?.partId === partA.partId && alts.includes(partB.partId)) ||
        (iss.anchor?.partId === partB.partId && alts.includes(partA.partId))
      );
    });
    const isColliding = issueCollision || (dx < -0.5 && dy < -0.5 && dz < -0.5);

    const aStem =
      partA.semanticRole === 'STEMWARE_RACK' ||
      partA.partId.toLowerCase().includes('stemware') ||
      partA.label.includes('جاگیلاسی');
    const bStem =
      partB.semanticRole === 'STEMWARE_RACK' ||
      partB.partId.toLowerCase().includes('stemware') ||
      partB.label.includes('جاگیلاسی');

    return {
      category: 'PARAMETRIC_PAIR',
      row: rowA,
      asm,
      solved,
      partA,
      partB,
      existingJoint,
      jointReversed,
      existingConstraints,
      gapMm: { dx, dy, dz },
      isColliding,
      isStemwarePair: aStem || bStem,
      stemwareRole: aStem ? 'A' : bStem ? 'B' : null,
    };
  }

  // Case 2: Two staves in the same COLUMN (STAVE_CHAIN)
  if (refA.rowId === refB.rowId && rowA.kind === 'COLUMN') {
    const colSp = rowA.spec as StudioColumnRowSpec;
    const cs = colSp.columnSpec as { staves?: StaveSpec[]; closedLoop?: boolean; form?: string } | undefined;
    const staves = Array.isArray(cs?.staves) ? cs!.staves : [];
    const idA = refA.faceId ?? refA.partId;
    const idB = refB.faceId ?? refB.partId;
    const indexA = staves.findIndex(s => s.id === idA || `stave-${s.id}` === refA.partKey);
    const indexB = staves.findIndex(s => s.id === idB || `stave-${s.id}` === refB.partKey);
    if (indexA >= 0 && indexB >= 0 && indexA !== indexB) {
      const staveA = staves[indexA]!;
      const staveB = staves[indexB]!;
      const n = staves.length;
      const closedLoop = Boolean(cs?.closedLoop ?? cs?.form === 'BOX_4');

      if (indexB === indexA + 1) {
        return {
          category: 'COLUMN_STAVE_ADJACENT',
          row: rowA,
          staves,
          closedLoop,
          staveA,
          staveB,
          indexA,
          indexB,
          jointOwnerStave: staveB,
          aIsPrev: true,
        };
      }
      if (indexA === indexB + 1) {
        return {
          category: 'COLUMN_STAVE_ADJACENT',
          row: rowA,
          staves,
          closedLoop,
          staveA,
          staveB,
          indexA,
          indexB,
          jointOwnerStave: staveA,
          aIsPrev: false,
        };
      }
      if (closedLoop && n >= 3 && indexA === n - 1 && indexB === 0) {
        return {
          category: 'COLUMN_STAVE_ADJACENT',
          row: rowA,
          staves,
          closedLoop,
          staveA,
          staveB,
          indexA,
          indexB,
          jointOwnerStave: staveB,
          aIsPrev: true,
        };
      }
      if (closedLoop && n >= 3 && indexB === n - 1 && indexA === 0) {
        return {
          category: 'COLUMN_STAVE_ADJACENT',
          row: rowA,
          staves,
          closedLoop,
          staveA,
          staveB,
          indexA,
          indexB,
          jointOwnerStave: staveA,
          aIsPrev: false,
        };
      }
      return {
        category: 'COLUMN_STAVE_NON_ADJACENT',
        row: rowA,
        staveA,
        staveB,
      };
    }
  }

  // Case 3: Two subItems in the same COMPOSITE_PROJECT
  if (refA.rowId === refB.rowId && rowA.kind === 'COMPOSITE_PROJECT') {
    const proj = rowA.spec as unknown as StudioCompositeProjectSpec;
    const subA = proj.subItems?.find(s => s.subItemId === refA.partId || s.subItemId === refA.faceId);
    const subB = proj.subItems?.find(s => s.subItemId === refB.partId || s.subItemId === refB.faceId);
    if (subA && subB && subA.subItemId !== subB.subItemId) {
      return {
        category: 'COMPOSITE_SUBITEM_PAIR',
        row: rowA,
        subA,
        subB,
        deltaMm: {
          dx: round1((subB.transform3D?.xMm ?? 0) - (subA.transform3D?.xMm ?? 0)),
          dy: round1((subB.transform3D?.yMm ?? 0) - (subA.transform3D?.yMm ?? 0)),
          dz: round1((subB.transform3D?.zMm ?? 0) - (subA.transform3D?.zMm ?? 0)),
        },
      };
    }
  }

  // Case 4: Two different standalone rows
  if (refA.rowId !== refB.rowId) {
    return {
      category: 'STANDALONE_ROW_PAIR',
      rowA,
      rowB,
    };
  }

  return {
    category: 'UNSUPPORTED_PAIR',
    reasonFa: 'این دو عنصر در حال حاضر امکان اتصال مستقیم به یکدیگر را ندارند.',
  };
}
