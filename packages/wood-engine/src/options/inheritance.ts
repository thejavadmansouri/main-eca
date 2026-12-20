import type { EdgeCode } from '../validation/geometry-validation.js';
import type { WorkshopStandards } from '../workshop-standards/index.js';
import { ENGINEERING_OPTION_REGISTRY } from './registry.js';
import type {
  OptionProvenance,
  OptionRowKind,
  OptionValue,
  ResolvedOptionEntry,
} from './types.js';

export interface OptionZoneLayer {
  zoneId?: string;
  options?: Record<string, OptionValue<unknown>>;
  zoneEdges?: Partial<Record<EdgeCode, Record<string, OptionValue<unknown>>>>;
}

export interface OptionTreeInput {
  rowKind: OptionRowKind;
  workshopStandards?: WorkshopStandards;
  projectDefaults?: {
    options?: Record<string, OptionValue<unknown>>;
    edgeBandsMm?: OptionValue<unknown>;
    pressOversizePerSideMm?: OptionValue<number>;
    cncTrimOversizePerSideMm?: OptionValue<number>;
    ignoreUnderMm?: OptionValue<number>;
  };
  rowOptions?: Record<string, OptionValue<unknown>>;
  partEdges?: Partial<Record<EdgeCode, Record<string, OptionValue<unknown>>>>;
  faceOptions?: Record<string, OptionValue<unknown>>;
  faceEdges?: Partial<Record<EdgeCode, Record<string, OptionValue<unknown>>>>;
  /** Ordered outermost -> innermost nested zones along the active path. */
  zonePath?: readonly OptionZoneLayer[];
  edge?: EdgeCode;
}

function getWorkshopStandardFallback(
  optionId: string,
  standards: WorkshopStandards | undefined,
): unknown {
  if (standards) {
    if (optionId === 'allowance.pressOversizePerSideMm') return standards.pressOversizePerSideMm;
    if (optionId === 'allowance.cncTrimOversizePerSideMm') return standards.cncTrimOversizePerSideMm;
    if (optionId === 'curve.skin') return standards.defaultSkin?.method;
  }
  return ENGINEERING_OPTION_REGISTRY[optionId]?.workshopDefault;
}

function getProjectDefaultOption(
  optionId: string,
  projectDefaults: OptionTreeInput['projectDefaults'],
): OptionValue<unknown> | undefined {
  if (!projectDefaults) return undefined;
  const fromMap = projectDefaults.options?.[optionId];
  if (fromMap && fromMap.state !== 'INHERITED') return fromMap;
  if (optionId === 'allowance.pressOversizePerSideMm') return projectDefaults.pressOversizePerSideMm;
  if (optionId === 'allowance.cncTrimOversizePerSideMm') return projectDefaults.cncTrimOversizePerSideMm;
  if (optionId === 'allowance.ignoreUnderMm') return projectDefaults.ignoreUnderMm;
  if (optionId === 'edge.bandsMm') return projectDefaults.edgeBandsMm;
  return fromMap;
}

function resolveTierOption(
  optionId: string,
  opt: OptionValue<unknown> | undefined,
  provenance: OptionProvenance,
): ResolvedOptionEntry | null {
  if (!opt || opt.state === 'INHERITED') return null;
  if (opt.state === 'DISABLED') {
    return {
      optionId,
      state: 'DISABLED',
      effectiveValue: undefined,
      enabled: false,
      inheritedFrom: provenance,
    };
  }
  if (opt.state === 'EXPLICIT_ZERO') {
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    return {
      optionId,
      state: 'EXPLICIT_ZERO',
      effectiveValue: def ? def.zeroValue : 0,
      enabled: true,
      inheritedFrom: provenance,
    };
  }
  return {
    optionId,
    state: 'VALUE',
    effectiveValue: opt.value,
    enabled: true,
    inheritedFrom: provenance,
  };
}

export function resolveSingleOptionFromTree(
  optionId: string,
  input: OptionTreeInput,
): ResolvedOptionEntry {
  const { edge, zonePath } = input;

  // Walk innermost -> outermost nested zones (zoneEdges[edge] -> zone.options)
  if (zonePath && zonePath.length > 0) {
    for (let i = zonePath.length - 1; i >= 0; i--) {
      const z = zonePath[i]!;
      if (edge) {
        const fromZoneEdge = resolveTierOption(optionId, z.zoneEdges?.[edge]?.[optionId], 'ZONE_EDGE');
        if (fromZoneEdge) return fromZoneEdge;
      }
      const fromZone = resolveTierOption(optionId, z.options?.[optionId], 'ZONE');
      if (fromZone) return fromZone;
    }
  }

  // Face edge -> Face
  if (edge) {
    const fromFaceEdge = resolveTierOption(optionId, input.faceEdges?.[edge]?.[optionId], 'FACE_EDGE');
    if (fromFaceEdge) return fromFaceEdge;
  }
  const fromFace = resolveTierOption(optionId, input.faceOptions?.[optionId], 'FACE');
  if (fromFace) return fromFace;

  // Part edge -> Row
  if (edge) {
    const fromPartEdge = resolveTierOption(optionId, input.partEdges?.[edge]?.[optionId], 'PART_EDGE');
    if (fromPartEdge) return fromPartEdge;
  }
  const fromRow = resolveTierOption(optionId, input.rowOptions?.[optionId], 'ROW');
  if (fromRow) return fromRow;

  // Project defaults
  const fromProject = resolveTierOption(
    optionId,
    getProjectDefaultOption(optionId, input.projectDefaults),
    'PROJECT_DEFAULT',
  );
  if (fromProject) return fromProject;

  // Workshop standard fallback
  const fallback = getWorkshopStandardFallback(optionId, input.workshopStandards);
  if (fallback !== undefined) {
    return {
      optionId,
      state: 'VALUE',
      effectiveValue: fallback,
      enabled: true,
      inheritedFrom: 'WORKSHOP_STANDARD',
    };
  }

  return {
    optionId,
    state: 'INHERITED',
    effectiveValue: undefined,
    enabled: false,
    inheritedFrom: 'NONE',
  };
}

export function resolveOptionTree(input: OptionTreeInput): Record<string, ResolvedOptionEntry> {
  const keys = new Set<string>();
  for (const [id, def] of Object.entries(ENGINEERING_OPTION_REGISTRY)) {
    if (def.appliesTo.includes(input.rowKind)) {
      keys.add(id);
    }
  }
  const collectKeys = (map: Record<string, OptionValue<unknown>> | undefined) => {
    if (!map) return;
    for (const k of Object.keys(map)) keys.add(k);
  };
  collectKeys(input.projectDefaults?.options);
  collectKeys(input.rowOptions);
  collectKeys(input.faceOptions);
  if (input.edge) {
    collectKeys(input.partEdges?.[input.edge]);
    collectKeys(input.faceEdges?.[input.edge]);
  }
  for (const z of input.zonePath ?? []) {
    collectKeys(z.options);
    if (input.edge) collectKeys(z.zoneEdges?.[input.edge]);
  }

  const out: Record<string, ResolvedOptionEntry> = {};
  for (const id of keys) {
    out[id] = resolveSingleOptionFromTree(id, input);
  }
  return out;
}
