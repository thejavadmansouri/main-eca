import type { Dimensions, EdgeBands, EdgeCode } from '../validation/geometry-validation.js';
import type { MaterialRole } from '../offcut-matching/index.js';
import type { Route } from '../routing/index.js';
import type { SkinGrainDirection, SegmentedStaveSpec } from './layer-development.js';
import type { MiterTiming } from './production-sequencer.js';
import type { StaveIntegrityMode } from '../geometry/column/column-schema.js';
import type { PolygonEdgeSpec } from '../geometry/column/column-plates.js';
import type { BlankSplitStage } from './blank-planner.js';
import type {
  SurfaceAccessoryBomItem,
  SurfaceConsumableBomItem,
} from '../geometry/surface/surface-elements.js';

export type BomItemKind =
  | 'SHEET_PART'
  | 'SUB_ASSEMBLY'
  | 'CONSUMABLE'
  | 'INDEPENDENT_PART'
  | 'HARDWARE_ACCESSORY';

export interface ColumnBomItem {
  studioRowId: string;
  partId: string;
  partKey: string;
  partName: string;
  partKind: 'COMPONENT' | 'SUB_ASSEMBLY';
  bomKind?: BomItemKind;
  materialRole: MaterialRole;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  finishedDims: Dimensions;
  cutDims: Dimensions;
  rawCutDims: Dimensions;
  thicknessMm: number;
  quantity: number;
  materialId: string;
  materialType: string;
  grainDirection: SkinGrainDirection;
  edgeBandsMm: EdgeBands;
  edgeBevelsDeg?: Partial<Record<EdgeCode, number>>;
  polygonEdgeSpecs?: PolygonEdgeSpec[];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
  route: Route;
  requiresCnc: boolean;
  hasMiter45: boolean;
  cncOps: Record<string, unknown>[];
  cncOpsCanonicalHash?: string;
  faceId?: string;
  finish?: string;
  doubleSidedFinish?: string;
  ralColor?: string;
  backRalColor?: string;
  bookmatchGroup?: string;
  grainSequence?: number;
  assemblyGroupId?: string | null;
  integrityMode?: StaveIntegrityMode;
  miterTiming?: MiterTiming;
  blankId?: string;
  parentBlankId?: string;
  splitStage?: BlankSplitStage;
  consumableMeta?: {
    kind: 'LIGHT_LINER' | 'STEEL_STRIP' | 'WATERPROOF_SEAL';
    variant: string;
    lengthMm: number;
    linearMeters: number;
  };
  accessoryMeta?: {
    kind: 'CAPITAL' | 'SHELF' | 'STEMWARE_RACK';
    mode: 'INDEPENDENT_PART' | 'HARDWARE_ACCESSORY';
    sku?: string;
  };
  staveMeta?: SegmentedStaveSpec;
  seamPartitionMeta?: {
    arcIndex: number;
    layerIndex: number;
    pieceIndex: number;
    pieceCount: number;
    seamIds: string[];
    usefulSheetSpanMm?: number;
    seamJointAllowancePerSideMm?: number;
    rawPieceLengthMm: number;
  };
}

export interface AggregatedCutlistEntry {
  signature: string;
  materialId: string;
  materialType: string;
  thicknessMm: number;
  cutDims: Dimensions;
  finishedDims: Dimensions;
  grainDirection: SkinGrainDirection;
  edgeBandsMm: EdgeBands;
  edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
  polygonEdgeSpecs?: PolygonEdgeSpec[];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
  cncOpsCanonicalHash: string;
  finish: string | null;
  routeStations: string[];
  assemblyGroupId: string | null;
  miterTiming: MiterTiming | null;
  quantity: number;
  partIds: string[];
  studioRowIds: string[];
  faceIds: string[];
  samplePartName: string;
}

export interface ColumnBomSummary {
  sheetNestableCutlist: AggregatedCutlistEntry[];
  subAssemblies: ColumnBomItem[];
  finishedPieces: ColumnBomItem[];
  consumables: ColumnBomItem[];
  independentAccessories: ColumnBomItem[];
  totalSheetNestableCount: number;
  totalConsumableLinearMeters: number;
}

function canonicalNormalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) {
    return value.map(item => (item === undefined ? null : canonicalNormalize(item)));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = canonicalNormalize(v);
      }
    }
    return out;
  }
  return String(value);
}

function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9dc5811c;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function computeCncOpsCanonicalHash(cncOps: readonly Record<string, unknown>[]): string {
  if (!cncOps || cncOps.length === 0) return 'none';
  return fnv1a64Hex(JSON.stringify(canonicalNormalize(cncOps)));
}

function normalizeEdgeBands(bands: EdgeBands | undefined): EdgeBands {
  const out: EdgeBands = {};
  for (const k of ['L1', 'L2', 'W1', 'W2'] as const) {
    const v = bands?.[k];
    if (typeof v === 'number' && v > 0) {
      out[k] = v;
    }
  }
  return out;
}

function normalizeEdgeBevels(
  bevels: Partial<Record<EdgeCode, number>> | undefined,
): Partial<Record<EdgeCode, number>> {
  const out: Partial<Record<EdgeCode, number>> = {};
  for (const k of ['L1', 'L2', 'W1', 'W2'] as const) {
    const v = bevels?.[k];
    if (typeof v === 'number' && Math.abs(v) > 0.01) {
      out[k] = Math.round(v * 1000) / 1000;
    }
  }
  return out;
}

export function computeCutlistAggregationSignature(item: ColumnBomItem): string {
  const edgeBands = normalizeEdgeBands(item.edgeBandsMm);
  const edgeBevels = normalizeEdgeBevels(item.edgeBevelsDeg);
  const cncHash = item.cncOpsCanonicalHash ?? computeCncOpsCanonicalHash(item.cncOps);

  return JSON.stringify(
    canonicalNormalize({
      materialId: item.materialId,
      materialType: item.materialType,
      thicknessMm: item.thicknessMm,
      cutWidthMm: item.cutDims.widthMm,
      cutHeightMm: item.cutDims.heightMm,
      grainDirection: item.grainDirection,
      edgeBandsMm: edgeBands,
      edgeBevelsDeg: edgeBevels,
      ...(item.polygonEdgeSpecs !== undefined ? { polygonEdgeSpecs: item.polygonEdgeSpecs } : {}),
      ...(item.allowOffcut !== undefined ? { allowOffcut: item.allowOffcut } : {}),
      cncOpsCanonicalHash: cncHash,
      finish: item.finish ?? null,
      routeStations: item.route.stations,
      assemblyGroupId: item.assemblyGroupId ?? null,
      miterTiming: item.miterTiming ?? null,
    }),
  );
}

export function aggregateCutlistItems(
  items: readonly ColumnBomItem[],
): AggregatedCutlistEntry[] {
  const map = new Map<string, AggregatedCutlistEntry>();

  for (const item of items) {
    if (item.partKind !== 'COMPONENT' || !item.sheetNestable || item.materialCostExempt) {
      continue;
    }
    const signature = computeCutlistAggregationSignature(item);
    const existing = map.get(signature);
    if (existing) {
      existing.quantity += item.quantity;
      if (!existing.partIds.includes(item.partId)) existing.partIds.push(item.partId);
      if (!existing.studioRowIds.includes(item.studioRowId)) existing.studioRowIds.push(item.studioRowId);
      if (item.faceId && !existing.faceIds.includes(item.faceId)) existing.faceIds.push(item.faceId);
    } else {
      map.set(signature, {
        signature,
        materialId: item.materialId,
        materialType: item.materialType,
        thicknessMm: item.thicknessMm,
        cutDims: { ...item.cutDims },
        finishedDims: { ...item.finishedDims },
        grainDirection: item.grainDirection,
        edgeBandsMm: normalizeEdgeBands(item.edgeBandsMm),
        edgeBevelsDeg: normalizeEdgeBevels(item.edgeBevelsDeg),
        ...(item.polygonEdgeSpecs !== undefined ? { polygonEdgeSpecs: item.polygonEdgeSpecs } : {}),
        ...(item.totalEdgeBandLengthMm !== undefined ? { totalEdgeBandLengthMm: item.totalEdgeBandLengthMm } : {}),
        ...(item.allowOffcut !== undefined ? { allowOffcut: item.allowOffcut } : {}),
        ...(item.plateKind !== undefined ? { plateKind: item.plateKind } : {}),
        cncOpsCanonicalHash: item.cncOpsCanonicalHash ?? computeCncOpsCanonicalHash(item.cncOps),
        finish: item.finish ?? null,
        routeStations: [...item.route.stations],
        assemblyGroupId: item.assemblyGroupId ?? null,
        miterTiming: item.miterTiming ?? null,
        quantity: item.quantity,
        partIds: [item.partId],
        studioRowIds: [item.studioRowId],
        faceIds: item.faceId ? [item.faceId] : [],
        samplePartName: item.partName,
      });
    }
  }

  return Array.from(map.values());
}

export function summarizeColumnBom(items: readonly ColumnBomItem[]): ColumnBomSummary {
  const sheetNestableCutlist = aggregateCutlistItems(items);
  const subAssemblies = items.filter(i => i.partKind === 'SUB_ASSEMBLY');
  const finishedPieces = items.filter(
    i =>
      i.partKind === 'COMPONENT' &&
      i.materialCostExempt &&
      i.bomKind !== 'CONSUMABLE' &&
      i.bomKind !== 'HARDWARE_ACCESSORY',
  );
  const consumables = items.filter(i => i.bomKind === 'CONSUMABLE');
  const independentAccessories = items.filter(
    i => i.bomKind === 'HARDWARE_ACCESSORY' || i.bomKind === 'INDEPENDENT_PART',
  );

  const totalSheetNestableCount = sheetNestableCutlist.reduce((s, e) => s + e.quantity, 0);
  const totalConsumableLinearMeters = Math.round(
    consumables.reduce((s, c) => s + (c.consumableMeta?.linearMeters ?? 0) * c.quantity, 0) * 1000,
  ) / 1000;

  return {
    sheetNestableCutlist,
    subAssemblies,
    finishedPieces,
    consumables,
    independentAccessories,
    totalSheetNestableCount,
    totalConsumableLinearMeters,
  };
}

export function createConsumableBomItem(opts: {
  studioRowId: string;
  partId: string;
  partKey: string;
  consumable: SurfaceConsumableBomItem;
  quantity: number;
  faceId?: string;
}): ColumnBomItem {
  const c = opts.consumable;
  const kindFa = c.kind === 'LIGHT_LINER' ? 'لاینر نوری' : 'نوار استیل';
  return {
    studioRowId: opts.studioRowId,
    partId: opts.partId,
    partKey: opts.partKey,
    partName: c.label ?? `${kindFa} (${c.variant})`,
    partKind: 'COMPONENT',
    bomKind: 'CONSUMABLE',
    materialRole: 'VISIBLE_FACADE',
    sheetNestable: false,
    materialCostExempt: true,
    finishedDims: { widthMm: Math.max(0.1, c.widthMm), heightMm: Math.max(0.1, c.lengthMm) },
    cutDims: { widthMm: Math.max(0.1, c.widthMm), heightMm: Math.max(0.1, c.lengthMm) },
    rawCutDims: { widthMm: c.widthMm, heightMm: c.lengthMm },
    thicknessMm: Math.max(0.1, c.depthMm || 1),
    quantity: opts.quantity,
    materialId: `consumable_${c.kind.toLowerCase()}_${c.variant}`,
    materialType: `${kindFa} ${c.variant}`,
    grainDirection: 'NONE',
    edgeBandsMm: {},
    route: {
      profile: null,
      preserveExplicitOrder: false,
      stations: ['ASSM', 'QC_PACK'],
    },
    requiresCnc: false,
    hasMiter45: false,
    cncOps: [],
    ...(opts.faceId ? { faceId: opts.faceId } : {}),
    consumableMeta: {
      kind: c.kind,
      variant: c.variant,
      lengthMm: c.lengthMm,
      linearMeters: c.linearMeters,
    },
  };
}

export function createAccessoryBomItem(opts: {
  studioRowId: string;
  partId: string;
  partKey: string;
  accessory: SurfaceAccessoryBomItem;
  rowQuantity: number;
  defaultMaterialId: string;
  defaultMaterialType: string;
  defaultThicknessMm: number;
  faceId?: string;
}): ColumnBomItem {
  const a = opts.accessory;
  const isPart = a.mode === 'INDEPENDENT_PART';
  const kindFa =
    a.kind === 'CAPITAL' ? 'سرستون' : a.kind === 'SHELF' ? 'شلف' : 'جاگیلاسی';
  const w = Math.max(1, a.widthMm ?? 200);
  const h = Math.max(1, a.heightMm ?? a.depthMm ?? 200);
  const t = Math.max(1, a.thicknessMm ?? opts.defaultThicknessMm);

  return {
    studioRowId: opts.studioRowId,
    partId: opts.partId,
    partKey: opts.partKey,
    partName: a.label ?? kindFa,
    partKind: 'COMPONENT',
    bomKind: isPart ? 'INDEPENDENT_PART' : 'HARDWARE_ACCESSORY',
    materialRole: 'VISIBLE_FACADE',
    sheetNestable: isPart,
    materialCostExempt: !isPart,
    finishedDims: { widthMm: w, heightMm: h },
    cutDims: { widthMm: w, heightMm: h },
    rawCutDims: { widthMm: w, heightMm: h },
    thicknessMm: t,
    quantity: a.quantity * opts.rowQuantity,
    materialId: isPart
      ? (a.materialId ?? opts.defaultMaterialId)
      : `accessory_${a.kind.toLowerCase()}`,
    materialType: isPart
      ? (a.materialType ?? opts.defaultMaterialType)
      : kindFa,
    grainDirection: 'NONE',
    edgeBandsMm: {},
    route: {
      profile: null,
      preserveExplicitOrder: false,
      stations: isPart ? ['SAW', 'CNC', 'ASSM', 'QC_PACK'] : ['ASSM', 'QC_PACK'],
    },
    requiresCnc: isPart,
    hasMiter45: false,
    cncOps: [],
    ...(opts.faceId ? { faceId: opts.faceId } : {}),
    accessoryMeta: {
      kind: a.kind,
      mode: a.mode,
      ...(a.sku ? { sku: a.sku } : {}),
    },
  };
}
