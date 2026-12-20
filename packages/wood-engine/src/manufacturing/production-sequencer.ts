import {
  ROUTE_PROFILES,
  type Route,
  type RouteProfile,
  routeSchema,
  STATION_CODES,
  type Station,
  stripPaintForVeneeredRoute,
} from '../routing/index.js';
import type { DfmIssue } from '../validation/dfm.js';

export type ProductionCoatingKind = 'VENEER' | 'MEMBRANE' | 'POLYURETHANE' | 'HIGHGLOSS' | 'RAW';
export type MiterTiming = 'BEFORE_COATING' | 'AFTER_COATING';

export interface SequenceProductionRouteInput {
  stations: readonly Station[];
  profile?: RouteProfile | null;
  preserveExplicitOrder?: boolean;
  coating?: string | null;
  miterTiming?: MiterTiming;
  hasEdgeBanding?: boolean;
  requiresCnc?: boolean;
  hasMiter?: boolean;
  partId?: string;
  anchorField?: string;
}

export interface SequenceProductionRouteResult {
  route: Route;
  issues: DfmIssue[];
  coating: ProductionCoatingKind;
  miterTiming: MiterTiming;
}

const STATION_INDEX = new Map<Station, number>(
  STATION_CODES.map((code, idx) => [code, idx]),
);

export function orderStationsByCanonicalCode(stations: readonly Station[]): Station[] {
  const unique = Array.from(new Set(stations));
  return unique.sort((a, b) => (STATION_INDEX.get(a) ?? 999) - (STATION_INDEX.get(b) ?? 999));
}

function inferCoatingKind(
  coating: string | null | undefined,
  stations: readonly Station[],
  profile: RouteProfile | null | undefined,
): ProductionCoatingKind {
  const normalized = typeof coating === 'string' ? coating.trim().toUpperCase() : '';
  if (
    normalized === 'VENEER' ||
    normalized.includes('VENEER') ||
    stations.includes('VENEER_PRESS') ||
    profile === 'NATURAL_VENEER_FLAT' ||
    profile === 'NATURAL_VENEER_CURVED'
  ) {
    return 'VENEER';
  }
  if (
    normalized === 'MEMBRANE' ||
    normalized.includes('MEMBRANE') ||
    normalized.includes('PVC') ||
    stations.includes('VACUUM') ||
    stations.includes('GLUE') ||
    profile === 'PVC_MEMBRANE'
  ) {
    return 'MEMBRANE';
  }
  if (
    normalized === 'POLYURETHANE' ||
    normalized === 'HIGHGLOSS' ||
    normalized.includes('PU') ||
    normalized.includes('PAINT') ||
    stations.includes('PAINT') ||
    profile === 'POLYURETHANE_PAINT'
  ) {
    return normalized === 'HIGHGLOSS' ? 'HIGHGLOSS' : 'POLYURETHANE';
  }
  return 'RAW';
}

function defaultMiterTimingForCoating(coating: ProductionCoatingKind): MiterTiming {
  if (coating === 'VENEER' || coating === 'MEMBRANE') {
    return 'AFTER_COATING';
  }
  return 'BEFORE_COATING';
}

function addEdge(
  adj: Map<Station, Set<Station>>,
  active: ReadonlySet<Station>,
  from: Station,
  to: Station,
): void {
  if (from === to || !active.has(from) || !active.has(to)) return;
  let next = adj.get(from);
  if (!next) {
    next = new Set<Station>();
    adj.set(from, next);
  }
  next.add(to);
}

function topologicalSortStations(
  stations: readonly Station[],
  coating: ProductionCoatingKind,
  miterTiming: MiterTiming,
): Station[] {
  const active = new Set<Station>(stations);
  const adj = new Map<Station, Set<Station>>();

  // 1. SAW precedes all downstream manufacturing & finishing stations
  for (const s of active) {
    if (s !== 'SAW') addEdge(adj, active, 'SAW', s);
  }
  addEdge(adj, active, 'PLANER', 'MOLDER');
  for (const s of [
    'VENEER_PRESS',
    'EDGE',
    'CNC',
    'DRILL',
    'MITER',
    'SANDING',
    'GLUE',
    'VACUUM',
    'PAINT',
    'ASSM',
  ] as const) {
    addEdge(adj, active, 'PLANER', s);
    addEdge(adj, active, 'MOLDER', s);
  }

  // 2. Universal machining / finishing / assembly / tail invariants
  addEdge(adj, active, 'EDGE', 'CNC');
  addEdge(adj, active, 'CNC', 'DRILL');
  addEdge(adj, active, 'GLUE', 'VACUUM');
  addEdge(adj, active, 'SANDING', 'PAINT');
  addEdge(adj, active, 'PAINT', 'GLASS');

  // MITER always precedes ASSM
  addEdge(adj, active, 'MITER', 'ASSM');
  addEdge(adj, active, 'EDGE', 'ASSM');
  addEdge(adj, active, 'CNC', 'ASSM');
  addEdge(adj, active, 'DRILL', 'ASSM');
  addEdge(adj, active, 'GLASS', 'ASSM');
  addEdge(adj, active, 'PAINT', 'ASSM');
  addEdge(adj, active, 'SANDING', 'ASSM');

  // Tail order: TRIM < QC_PACK < LOAD < INST
  for (const s of active) {
    if (s !== 'QC_PACK' && s !== 'LOAD' && s !== 'INST') {
      addEdge(adj, active, s, 'QC_PACK');
    }
  }
  addEdge(adj, active, 'TRIM', 'QC_PACK');
  addEdge(adj, active, 'QC_PACK', 'LOAD');
  addEdge(adj, active, 'LOAD', 'INST');

  // 3. Coating vs Miter / Machining / Trim ordering
  if (coating === 'VENEER') {
    if (miterTiming === 'AFTER_COATING') {
      // SAW -> VENEER_PRESS -> {EDGE, CNC, DRILL} -> MITER -> SANDING -> ASSM -> TRIM -> QC_PACK
      for (const s of ['EDGE', 'CNC', 'DRILL', 'MITER', 'SANDING', 'GLASS', 'ASSM', 'TRIM'] as const) {
        addEdge(adj, active, 'VENEER_PRESS', s);
      }
      addEdge(adj, active, 'EDGE', 'MITER');
      addEdge(adj, active, 'CNC', 'MITER');
      addEdge(adj, active, 'DRILL', 'MITER');
      addEdge(adj, active, 'MITER', 'SANDING');
      addEdge(adj, active, 'EDGE', 'SANDING');
      addEdge(adj, active, 'CNC', 'SANDING');
      addEdge(adj, active, 'DRILL', 'SANDING');
    } else {
      // BEFORE_COATING: SAW -> {EDGE, CNC, DRILL} -> MITER -> VENEER_PRESS -> SANDING -> ASSM -> TRIM
      addEdge(adj, active, 'EDGE', 'MITER');
      addEdge(adj, active, 'CNC', 'MITER');
      addEdge(adj, active, 'DRILL', 'MITER');
      addEdge(adj, active, 'EDGE', 'VENEER_PRESS');
      addEdge(adj, active, 'CNC', 'VENEER_PRESS');
      addEdge(adj, active, 'DRILL', 'VENEER_PRESS');
      addEdge(adj, active, 'MITER', 'VENEER_PRESS');
      for (const s of ['SANDING', 'GLASS', 'ASSM', 'TRIM'] as const) {
        addEdge(adj, active, 'VENEER_PRESS', s);
      }
    }
    addEdge(adj, active, 'ASSM', 'TRIM');
    addEdge(adj, active, 'SANDING', 'TRIM');
    addEdge(adj, active, 'GLASS', 'TRIM');
  } else if (coating === 'MEMBRANE') {
    if (miterTiming === 'AFTER_COATING') {
      // {EDGE, CNC, DRILL} -> SANDING -> GLUE -> VACUUM -> TRIM -> MITER -> ASSM -> QC_PACK
      addEdge(adj, active, 'EDGE', 'SANDING');
      addEdge(adj, active, 'CNC', 'SANDING');
      addEdge(adj, active, 'DRILL', 'SANDING');
      addEdge(adj, active, 'EDGE', 'GLUE');
      addEdge(adj, active, 'CNC', 'GLUE');
      addEdge(adj, active, 'DRILL', 'GLUE');
      addEdge(adj, active, 'SANDING', 'GLUE');
      addEdge(adj, active, 'VACUUM', 'TRIM');
      addEdge(adj, active, 'VACUUM', 'MITER');
      addEdge(adj, active, 'VACUUM', 'ASSM');
      addEdge(adj, active, 'TRIM', 'MITER');
      addEdge(adj, active, 'TRIM', 'ASSM');
    } else {
      // BEFORE_COATING: {EDGE, CNC, DRILL} -> MITER -> SANDING -> GLUE -> VACUUM -> TRIM -> ASSM
      addEdge(adj, active, 'EDGE', 'MITER');
      addEdge(adj, active, 'CNC', 'MITER');
      addEdge(adj, active, 'DRILL', 'MITER');
      addEdge(adj, active, 'MITER', 'SANDING');
      addEdge(adj, active, 'EDGE', 'SANDING');
      addEdge(adj, active, 'CNC', 'SANDING');
      addEdge(adj, active, 'DRILL', 'SANDING');
      addEdge(adj, active, 'MITER', 'GLUE');
      addEdge(adj, active, 'SANDING', 'GLUE');
      addEdge(adj, active, 'VACUUM', 'TRIM');
      addEdge(adj, active, 'VACUUM', 'ASSM');
      addEdge(adj, active, 'TRIM', 'ASSM');
    }
  } else {
    // POLYURETHANE / HIGHGLOSS / RAW
    if (miterTiming === 'AFTER_COATING') {
      // {EDGE, CNC, DRILL} -> SANDING -> PAINT -> MITER -> GLASS -> ASSM -> TRIM -> QC_PACK
      addEdge(adj, active, 'EDGE', 'SANDING');
      addEdge(adj, active, 'CNC', 'SANDING');
      addEdge(adj, active, 'DRILL', 'SANDING');
      addEdge(adj, active, 'EDGE', 'MITER');
      addEdge(adj, active, 'CNC', 'MITER');
      addEdge(adj, active, 'DRILL', 'MITER');
      addEdge(adj, active, 'SANDING', 'MITER');
      addEdge(adj, active, 'PAINT', 'MITER');
      addEdge(adj, active, 'MITER', 'GLASS');
    } else {
      // BEFORE_COATING (default): {EDGE, CNC, DRILL} -> MITER -> SANDING -> PAINT -> GLASS -> ASSM -> TRIM
      addEdge(adj, active, 'EDGE', 'MITER');
      addEdge(adj, active, 'CNC', 'MITER');
      addEdge(adj, active, 'DRILL', 'MITER');
      addEdge(adj, active, 'EDGE', 'SANDING');
      addEdge(adj, active, 'CNC', 'SANDING');
      addEdge(adj, active, 'DRILL', 'SANDING');
      addEdge(adj, active, 'MITER', 'SANDING');
      addEdge(adj, active, 'MITER', 'PAINT');
      addEdge(adj, active, 'MITER', 'GLASS');
    }
    addEdge(adj, active, 'ASSM', 'TRIM');
    addEdge(adj, active, 'SANDING', 'TRIM');
    addEdge(adj, active, 'PAINT', 'TRIM');
    addEdge(adj, active, 'GLASS', 'TRIM');
  }

  // Kahn's topological sort with deterministic STATION_CODES index tie-breaking
  const inDegree = new Map<Station, number>();
  for (const s of active) {
    inDegree.set(s, 0);
  }
  for (const [, targets] of adj) {
    for (const t of targets) {
      inDegree.set(t, (inDegree.get(t) ?? 0) + 1);
    }
  }

  const ready: Station[] = [];
  for (const [s, deg] of inDegree) {
    if (deg === 0) ready.push(s);
  }
  ready.sort((a, b) => (STATION_INDEX.get(a) ?? 999) - (STATION_INDEX.get(b) ?? 999));

  const sorted: Station[] = [];
  while (ready.length > 0) {
    const curr = ready.shift()!;
    sorted.push(curr);
    const neighbors = adj.get(curr);
    if (!neighbors) continue;
    for (const next of neighbors) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) {
        ready.push(next);
      }
    }
    ready.sort((a, b) => (STATION_INDEX.get(a) ?? 999) - (STATION_INDEX.get(b) ?? 999));
  }

  // Defensive fallback if any cycle were ever injected externally
  if (sorted.length < active.size) {
    for (const s of orderStationsByCanonicalCode(Array.from(active))) {
      if (!sorted.includes(s)) sorted.push(s);
    }
  }

  return sorted;
}

function validateExplicitStationOrder(
  stations: readonly Station[],
  coating: ProductionCoatingKind,
  miterTiming: MiterTiming,
  explicitMiterTimingProvided: boolean,
  anchor: { partId?: string; field: string },
): DfmIssue[] {
  const issues: DfmIssue[] = [];

  if (stations.includes('QC_PACK') && stations.includes('TRIM')) {
    if (stations.lastIndexOf('TRIM') > stations.indexOf('QC_PACK')) {
      issues.push({
        code: 'INVALID_STATION_ORDER',
        severity: 'BLOCKED',
        message: 'TRIM must precede QC_PACK in production route.',
        anchor,
      });
    }
  }

  if (stations.includes('MITER') && stations.includes('ASSM')) {
    if (stations.lastIndexOf('MITER') > stations.indexOf('ASSM')) {
      issues.push({
        code: 'INVALID_STATION_ORDER',
        severity: 'BLOCKED',
        message: 'MITER must precede ASSM in production route.',
        anchor,
      });
    }
  }

  if (stations.includes('QC_PACK') && stations.includes('LOAD')) {
    if (stations.lastIndexOf('QC_PACK') > stations.indexOf('LOAD')) {
      issues.push({
        code: 'INVALID_STATION_ORDER',
        severity: 'BLOCKED',
        message: 'QC_PACK must precede LOAD in production route.',
        anchor,
      });
    }
  }

  if (stations.includes('LOAD') && stations.includes('INST')) {
    if (stations.lastIndexOf('LOAD') > stations.indexOf('INST')) {
      issues.push({
        code: 'INVALID_STATION_ORDER',
        severity: 'BLOCKED',
        message: 'LOAD must precede INST in production route.',
        anchor,
      });
    }
  }

  const miterIdx = stations.indexOf('MITER');
  if (miterIdx >= 0) {
    const coatingStation: Station | undefined =
      coating === 'VENEER' && stations.includes('VENEER_PRESS')
        ? 'VENEER_PRESS'
        : coating === 'MEMBRANE' && stations.includes('VACUUM')
          ? 'VACUUM'
          : (coating === 'POLYURETHANE' || coating === 'HIGHGLOSS') && stations.includes('PAINT')
            ? 'PAINT'
            : undefined;
    if (coatingStation) {
      const coatIdx = stations.indexOf(coatingStation);
      if (miterTiming === 'AFTER_COATING' && miterIdx < coatIdx) {
        issues.push({
          code: 'INVALID_STATION_ORDER',
          severity: 'BLOCKED',
          message: `MITER must follow ${coatingStation} when miterTiming is AFTER_COATING.`,
          anchor,
        });
      } else if (
        miterTiming === 'BEFORE_COATING' &&
        (explicitMiterTimingProvided || coating === 'VENEER' || coating === 'MEMBRANE') &&
        miterIdx > coatIdx
      ) {
        issues.push({
          code: 'INVALID_STATION_ORDER',
          severity: 'BLOCKED',
          message: `MITER must precede ${coatingStation} when miterTiming is BEFORE_COATING.`,
          anchor,
        });
      }
    }
  }

  return issues;
}

export function sequenceProductionRoute(
  input: SequenceProductionRouteInput,
): SequenceProductionRouteResult {
  const profile = input.profile ?? null;
  const preserveExplicitOrder = input.preserveExplicitOrder ?? false;

  let stations: Station[] = Array.from(new Set(input.stations));

  if (input.hasEdgeBanding === false) {
    stations = stations.filter(s => s !== 'EDGE');
  }
  if (input.requiresCnc === false) {
    stations = stations.filter(s => s !== 'CNC');
  }
  if (input.requiresCnc === true && !stations.includes('CNC')) {
    if (preserveExplicitOrder) {
      const insertBefore = stations.findIndex(
        s => s === 'DRILL' || s === 'MITER' || s === 'SANDING' || s === 'ASSM' || s === 'TRIM' || s === 'QC_PACK',
      );
      if (insertBefore >= 0) {
        stations.splice(insertBefore, 0, 'CNC');
      } else {
        stations.push('CNC');
      }
    } else {
      stations.push('CNC');
    }
  }
  if (input.hasMiter === true && !stations.includes('MITER') && !preserveExplicitOrder) {
    stations.push('MITER');
  }

  stations = stripPaintForVeneeredRoute(stations);

  if (stations.length === 0) {
    stations = ['SAW'];
  }

  const effectiveCoating = inferCoatingKind(input.coating, stations, profile);
  const effectiveMiterTiming = input.miterTiming ?? defaultMiterTimingForCoating(effectiveCoating);

  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    field: input.anchorField ?? 'route',
  };

  if (preserveExplicitOrder) {
    const issues = validateExplicitStationOrder(
      stations,
      effectiveCoating,
      effectiveMiterTiming,
      input.miterTiming !== undefined,
      anchor,
    );
    let safeStations = [...stations];
    if (safeStations.includes('QC_PACK') && safeStations.includes('TRIM')) {
      if (safeStations.lastIndexOf('TRIM') > safeStations.indexOf('QC_PACK')) {
        safeStations = safeStations.filter(s => s !== 'QC_PACK');
        safeStations.push('QC_PACK');
      }
    }
    return {
      route: routeSchema.parse({
        profile,
        preserveExplicitOrder: true,
        stations: safeStations,
      }),
      issues,
      coating: effectiveCoating,
      miterTiming: effectiveMiterTiming,
    };
  }

  const sortedStations = topologicalSortStations(stations, effectiveCoating, effectiveMiterTiming);
  return {
    route: routeSchema.parse({
      profile,
      preserveExplicitOrder: false,
      stations: sortedStations,
    }),
    issues: [],
    coating: effectiveCoating,
    miterTiming: effectiveMiterTiming,
  };
}

export function resolveRouteProfileStations(profile: RouteProfile | null | undefined): Station[] {
  if (!profile) return [];
  return [...ROUTE_PROFILES[profile].stations];
}

export interface CustomWorkflowStepsInput {
  customWorkflowSteps: readonly string[];
  preserveExplicitOrder?: boolean;
  coating?: string | null;
  miterTiming?: MiterTiming;
  profile?: RouteProfile | null;
  hasEdgeBanding?: boolean;
  requiresCnc?: boolean;
  hasMiter?: boolean;
  partId?: string;
  anchorField?: string;
}

export function validateAndNormalizeCustomWorkflowSteps(
  input: CustomWorkflowStepsInput,
): SequenceProductionRouteResult {
  const validSet = new Set<string>(STATION_CODES);
  const validStations: Station[] = [];
  const invalidCodes: string[] = [];

  for (const raw of input.customWorkflowSteps) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (validSet.has(trimmed)) {
      if (!validStations.includes(trimmed as Station)) {
        validStations.push(trimmed as Station);
      }
    } else if (trimmed) {
      invalidCodes.push(trimmed);
    }
  }

  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    field: input.anchorField ?? 'customWorkflowSteps',
  };

  const issues: DfmIssue[] = [];
  if (invalidCodes.length > 0) {
    issues.push({
      code: 'INVALID_STATION_CODE',
      severity: 'BLOCKED',
      message: `Unknown station code(s) in customWorkflowSteps: ${invalidCodes.join(', ')}.`,
      anchor,
    });
  }

  if (validStations.length === 0) {
    issues.push({
      code: 'INVALID_STATION_ORDER',
      severity: 'BLOCKED',
      message: 'customWorkflowSteps must contain at least one valid station.',
      anchor,
    });
  }

  const seq = sequenceProductionRoute({
    stations: validStations.length > 0 ? validStations : ['SAW'],
    profile: input.profile ?? null,
    preserveExplicitOrder: input.preserveExplicitOrder ?? false,
    coating: input.coating,
    miterTiming: input.miterTiming,
    hasEdgeBanding: input.hasEdgeBanding,
    requiresCnc: input.requiresCnc,
    hasMiter: input.hasMiter,
    partId: input.partId,
    anchorField: input.anchorField ?? 'customWorkflowSteps',
  });

  return {
    ...seq,
    issues: [...issues, ...seq.issues],
  };
}
