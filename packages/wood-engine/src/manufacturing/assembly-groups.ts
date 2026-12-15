import type { DfmIssue, DfmStatus } from '../validation/dfm.js';
import type { SkinGrainDirection } from './layer-development.js';
import type { MiterTiming } from './production-sequencer.js';
import type { StaveIntegrityMode } from '../geometry/column/column-schema.js';

export interface AssemblyGroupStaveInput {
  staveId: string;
  index: number;
  assemblyGroupId?: string | null;
  integrityMode?: StaveIntegrityMode;
  miterTiming?: MiterTiming;
  thicknessMm: number;
  materialId: string;
  finish?: string;
  grainDirection?: SkinGrainDirection;
}

export interface SolveAssemblyGroupsInput {
  staves: readonly AssemblyGroupStaveInput[];
  defaultFinish?: string;
  defaultMiterTiming?: MiterTiming;
  defaultIntegrityMode?: StaveIntegrityMode;
  partId?: string;
}

export interface AssemblyGroupPlan {
  assemblyGroupId: string;
  integrityMode: StaveIntegrityMode;
  miterTiming: MiterTiming;
  coating?: string;
  staveIds: string[];
  staveIndices: number[];
  outputPartKind: 'SUB_ASSEMBLY' | 'MONOLITHIC_BLANK' | 'COMPONENT';
}

export interface SolvedAssemblyGroupsResult {
  status: DfmStatus;
  issues: DfmIssue[];
  usesExplicitGroups: boolean;
  groups: AssemblyGroupPlan[];
  ungroupedStaveIds: string[];
  staveGroupMap: Record<
    string,
    {
      assemblyGroupId: string | null;
      integrityMode: StaveIntegrityMode;
      miterTiming: MiterTiming;
    }
  >;
}

function inferDefaultMiterTiming(finish: string | undefined, explicitDefault?: MiterTiming): MiterTiming {
  if (explicitDefault) return explicitDefault;
  const norm = (finish ?? '').trim().toUpperCase();
  if (norm.includes('VENEER') || norm.includes('MEMBRANE') || norm.includes('PVC')) {
    return 'AFTER_COATING';
  }
  return 'BEFORE_COATING';
}

export function solveAssemblyGroups(
  input: SolveAssemblyGroupsInput,
): SolvedAssemblyGroupsResult {
  const { staves, defaultFinish, defaultMiterTiming, defaultIntegrityMode } = input;
  const anchorBase = input.partId ? { partId: input.partId } : {};

  const usesExplicitGroups = staves.some(
    s =>
      (typeof s.assemblyGroupId === 'string' && s.assemblyGroupId.trim().length > 0) ||
      s.integrityMode === 'SEPARATE' ||
      s.integrityMode === 'MONOLITHIC_BLANK',
  );

  const issues: DfmIssue[] = [];
  const groupsById = new Map<string, AssemblyGroupStaveInput[]>();
  const ungrouped: AssemblyGroupStaveInput[] = [];

  for (const s of staves) {
    const gid = typeof s.assemblyGroupId === 'string' && s.assemblyGroupId.trim().length > 0
      ? s.assemblyGroupId.trim()
      : null;
    if (gid) {
      const list = groupsById.get(gid) ?? [];
      list.push(s);
      groupsById.set(gid, list);
    } else {
      ungrouped.push(s);
    }
  }

  const groups: AssemblyGroupPlan[] = [];
  const staveGroupMap: SolvedAssemblyGroupsResult['staveGroupMap'] = {};

  for (const [gid, members] of groupsById) {
    const sorted = [...members].sort((a, b) => a.index - b.index);

    const explicitTimings = new Set<MiterTiming>();
    for (const m of sorted) {
      if (m.miterTiming !== undefined) explicitTimings.add(m.miterTiming);
    }
    if (explicitTimings.size > 1) {
      issues.push({
        code: 'CONFLICTING_GROUP_MITER_TIMING',
        severity: 'BLOCKED',
        message: `Assembly group "${gid}" has conflicting miterTiming values (${Array.from(explicitTimings).join(', ')}).`,
        anchor: { ...anchorBase, field: 'miterTiming' },
      });
    }

    const explicitModes = new Set<StaveIntegrityMode>();
    for (const m of sorted) {
      if (m.integrityMode !== undefined) explicitModes.add(m.integrityMode);
    }
    if (explicitModes.size > 1) {
      issues.push({
        code: 'CONFLICTING_GROUP_INTEGRITY_MODE',
        severity: 'BLOCKED',
        message: `Assembly group "${gid}" mixes incompatible integrityMode values (${Array.from(explicitModes).join(', ')}).`,
        anchor: { ...anchorBase, field: 'integrityMode' },
      });
    }

    const resolvedMode: StaveIntegrityMode =
      explicitModes.size === 1
        ? Array.from(explicitModes)[0]!
        : defaultIntegrityMode ?? 'CONNECTED_TO_END';

    const firstFinish = sorted[0]?.finish ?? defaultFinish;
    const resolvedTiming: MiterTiming =
      explicitTimings.size >= 1
        ? Array.from(explicitTimings)[0]!
        : inferDefaultMiterTiming(firstFinish, defaultMiterTiming);

    if (resolvedMode === 'MONOLITHIC_BLANK') {
      // Adjacency check
      let nonAdjacent = false;
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i]!.index - sorted[i - 1]!.index !== 1) {
          nonAdjacent = true;
          break;
        }
      }
      if (nonAdjacent) {
        issues.push({
          code: 'MONOLITHIC_BLANK_NON_ADJACENT',
          severity: 'BLOCKED',
          message: `MONOLITHIC_BLANK group "${gid}" requires adjacent staves in sequence (indices: ${sorted.map(s => s.index).join(', ')}).`,
          anchor: { ...anchorBase, field: 'assemblyGroupId' },
        });
      }

      // Spec consistency check: thicknessMm, materialId, finish/coating, grainDirection
      const ref = sorted[0]!;
      const refFinish = (ref.finish ?? defaultFinish ?? 'RAW').trim().toUpperCase();
      const refGrain = ref.grainDirection ?? 'NONE';
      const mismatches: string[] = [];

      for (let i = 1; i < sorted.length; i++) {
        const curr = sorted[i]!;
        if (Math.abs(curr.thicknessMm - ref.thicknessMm) > 1e-3) {
          mismatches.push('thicknessMm');
        }
        if (curr.materialId !== ref.materialId) {
          mismatches.push('materialId');
        }
        const currFinish = (curr.finish ?? defaultFinish ?? 'RAW').trim().toUpperCase();
        if (currFinish !== refFinish) {
          mismatches.push('finish');
        }
        const currGrain = curr.grainDirection ?? 'NONE';
        if (currGrain !== refGrain) {
          mismatches.push('grainDirection');
        }
      }

      if (mismatches.length > 0) {
        const uniqueMismatches = Array.from(new Set(mismatches));
        issues.push({
          code: 'MONOLITHIC_BLANK_SPEC_MISMATCH',
          severity: 'BLOCKED',
          message: `MONOLITHIC_BLANK group "${gid}" has mismatched stave specs (${uniqueMismatches.join(', ')}).`,
          anchor: { ...anchorBase, field: uniqueMismatches[0] ?? 'staves' },
        });
      }
    }

    const outputPartKind: AssemblyGroupPlan['outputPartKind'] =
      resolvedMode === 'MONOLITHIC_BLANK'
        ? 'MONOLITHIC_BLANK'
        : resolvedMode === 'CONNECTED_TO_END'
          ? 'SUB_ASSEMBLY'
          : 'COMPONENT';

    groups.push({
      assemblyGroupId: gid,
      integrityMode: resolvedMode,
      miterTiming: resolvedTiming,
      ...(firstFinish ? { coating: firstFinish } : {}),
      staveIds: sorted.map(s => s.staveId),
      staveIndices: sorted.map(s => s.index),
      outputPartKind,
    });

    for (const s of sorted) {
      staveGroupMap[s.staveId] = {
        assemblyGroupId: gid,
        integrityMode: resolvedMode,
        miterTiming: resolvedTiming,
      };
    }
  }

  for (const s of ungrouped) {
    const effFinish = s.finish ?? defaultFinish;
    const effMode: StaveIntegrityMode =
      s.integrityMode ?? (usesExplicitGroups ? 'SEPARATE' : defaultIntegrityMode ?? 'CONNECTED_TO_END');
    const effTiming = s.miterTiming ?? inferDefaultMiterTiming(effFinish, defaultMiterTiming);
    staveGroupMap[s.staveId] = {
      assemblyGroupId: null,
      integrityMode: effMode,
      miterTiming: effTiming,
    };
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    usesExplicitGroups,
    groups,
    ungroupedStaveIds: ungrouped.map(s => s.staveId),
    staveGroupMap,
  };
}
