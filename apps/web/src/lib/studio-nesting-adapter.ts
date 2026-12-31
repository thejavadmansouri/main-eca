import {
  roundToCutPrecisionMm,
  type AnyOrderSnapshot,
  type CanonicalBomItem,
  type CanonicalOrderPlan,
  type Dimensions,
  type EdgeBands,
  type MaterialRole,
  type Part as EnginePart,
  type Route,
  type RouteProfile,
  type SegmentedStaveSpec,
  type SkinGrainDirection,
  type Station,
} from "@warehouse-os/wood-engine";
import type {
  PartEdgeConfig,
  RawPartItem,
} from "@/components/wood/test-blum/edge-deduction";
import { getMaterialById, normalizeMaterialId } from "@/components/wood/test-blum/materials";
import type { WorkflowStep } from "@/components/wood/test-blum/workflow-generator";
import {
  resolvePieceRoute,
  type PieceRoutingPartLike,
} from "@/lib/piece-routing";
import {
  getStationMeta,
  normalizeWorkshopStationCode,
} from "@/lib/workshop-stations";

export type StudioPartKind = "COMPONENT" | "SUB_ASSEMBLY";

export type StudioMaterialRole = MaterialRole;

export interface StudioRawPartItem extends RawPartItem {
  bendDevelopment?: import('@warehouse-os/wood-engine').BendSheet;
  faceInsetMm?: number;
  cutDatum?: {x:number;y:number};
  stockTolerance?:number;
  studioRowId: string;
  partId: string;
  partKey?: string;
  partKind: StudioPartKind;
  bomKind?: CanonicalBomItem["bomKind"];
  materialId: string;
  materialType: string;
  materialRole: StudioMaterialRole;
  grainDirection: SkinGrainDirection;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  quantity: number;
  widthMm: number;
  lengthMm: number;
  thicknessMm: number;
  cutDims: Dimensions;
  finishedDims: Dimensions;
  edgeDeducted: true;
  deductedThickness: number;
  edgeBandsMm?: EdgeBands;
  canonicalStationCodes: string[];
  customWorkflowSteps: WorkflowStep[];
  route?: Route;
  requiresCnc?: boolean;
  cncOps?: Record<string, unknown>[];
  assemblyGroupId?: string | null;
  integrityMode?: CanonicalBomItem["integrityMode"];
  miterTiming?: CanonicalBomItem["miterTiming"];
  blankId?: string;
  parentBlankId?: string;
  splitStage?: CanonicalBomItem["splitStage"];
  consumableMeta?: CanonicalBomItem["consumableMeta"];
  accessoryMeta?: CanonicalBomItem["accessoryMeta"];
  staveMeta?: SegmentedStaveSpec;
  seamPartitionMeta?: CanonicalBomItem["seamPartitionMeta"];
  polygonEdgeSpecs?: CanonicalBomItem["polygonEdgeSpecs"];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: CanonicalBomItem["plateKind"];
  finish?: CanonicalBomItem["finish"];
}

export type ExcludedPartReason =
  | "SUB_ASSEMBLY"
  | "NON_SHEET_NESTABLE"
  | "MATERIAL_COST_EXEMPT"
  | "CONSUMABLE"
  | "HARDWARE_ACCESSORY"
  | "MONOLITHIC_CHILD_PIECE";

export interface StudioConsumableSummaryEntry {
  partId: string;
  studioRowId: string;
  partName: string;
  kind: "LIGHT_LINER" | "STEEL_STRIP" | "WATERPROOF_SEAL";
  variant: string;
  quantity: number;
  lengthMm: number;
  linearMetersPerPiece: number;
  totalLinearMeters: number;
}

export interface StudioAccessorySummaryEntry {
  partId: string;
  studioRowId: string;
  partName: string;
  kind: "CAPITAL" | "SHELF" | "STEMWARE_RACK";
  mode: "INDEPENDENT_PART" | "HARDWARE_ACCESSORY";
  quantity: number;
  sheetNestable: boolean;
  sku?: string;
}

export interface StudioNonNestableBreakdown {
  consumables: StudioConsumableSummaryEntry[];
  accessories: StudioAccessorySummaryEntry[];
  totalConsumableLinearMeters: number;
  totalAccessoryCount: number;
  monolithicChildPieceCount: number;
}

export interface ExcludedNonNestablePartSummary {
  partId: string;
  studioRowId: string;
  partName: string;
  partKind: StudioPartKind;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  quantity: number;
  cutDims: Dimensions;
  finishedDims: Dimensions;
  canonicalStationCodes: string[];
  reasons: ExcludedPartReason[];
}

export interface StudioNestingParitySummary {
  totalPartRecords: number;
  nestablePartRecords: number;
  excludedPartRecords: number;
  totalPhysicalPieces: number;
  totalEligiblePhysicalPieces: number;
  totalExcludedPhysicalPieces: number;
  excludedPartIds: string[];
  excludedStudioRowIds: string[];
}

export interface StudioNestingAdaptationResult {
  allRawParts: StudioRawPartItem[];
  nestableRawParts: StudioRawPartItem[];
  excludedParts: ExcludedNonNestablePartSummary[];
  summary: StudioNestingParitySummary;
  nonNestableBreakdown: StudioNonNestableBreakdown;
}

export interface StudioNestingAdapterOptions {
  /**
   * When true (default), non-nestable items (`SUB_ASSEMBLY`, `sheetNestable: false`,
   * `materialCostExempt: true`) are still emitted in the returned array with their
   * exclusion flags intact so `optimizeMultiMaterial` performs built-in exclusion
   * and parity assertions can inspect both eligible and excluded records.
   * Set to false to emit only sheet-nestable items.
   */
  includeNonNestable?: boolean;
}

export interface SnapshotPartMetadataOverride {
  partName?: string;
  materialType?: string;
  materialId?: string;
  materialRole?: StudioMaterialRole;
  edgeBandsMm?: EdgeBands;
  staveMeta?: SegmentedStaveSpec;
  seamPartitionMeta?: CanonicalBomItem["seamPartitionMeta"];
}

export interface OrderSnapshotAdapterOptions extends StudioNestingAdapterOptions {
  partMetaByPartId?: Record<string, SnapshotPartMetadataOverride>;
  materialTypesByMaterialId?: Record<string, string>;
  bomItems?: readonly CanonicalBomItem[];
  cuttingListItems?: readonly CuttingListItemLike[];
  defaultSubAssemblyMaterialId?: string;
  defaultSubAssemblyMaterialType?: string;
  defaultSubAssemblyThicknessMm?: number;
}

export interface CuttingListItemLike {
  id?: string;
  productionOrderId?: string;
  studioRowId?: string | null;
  partIdKey?: string | null;
  partId?: string | null;
  partKey?: string | null;
  partName: string;
  materialType: string;
  materialId?: string | null;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number | null;
  quantity?: number | null;
  grainDirection?: string | null;
  edgeL1?: string | null;
  edgeL2?: string | null;
  edgeW1?: string | null;
  edgeW2?: string | null;
  barcode?: string | null;
  pieceStartSeq?: number | null;
  pieceEndSeq?: number | null;
  pieceBarcodes?: ReadonlyArray<string | null | undefined> | null;
  partKind?: string | null;
  materialRole?: string | null;
  sheetNestable?: boolean | null;
  materialCostExempt?: boolean | null;
  replacesPieceBarcode?: string | null;
  currentStationCode?: string | null;
  completedStations?: ReadonlyArray<string> | null;
  pieceStatuses?: ReadonlyArray<{
    index?: number | null;
    pieceBarcode?: string | null;
    currentStationCode?: string | null;
    completedStations?: string[] | null;
    status?: string | null;
    customWorkflowSteps?: unknown[] | null;
    preserveExplicitOrder?: boolean | null;
    routeProfile?: RouteProfile | string | null;
  }> | null;
  bomKind?: string | null;
  assemblyGroupId?: string | null;
  integrityMode?: string | null;
  miterTiming?: string | null;
  blankId?: string | null;
  parentBlankId?: string | null;
  splitStage?: string | null;
  designSnapshot?: Record<string, unknown> | null;
  customWorkflowSteps?: ReadonlyArray<string | Partial<WorkflowStep>> | null;
  canonicalStationCodes?: ReadonlyArray<string> | null;
  route?: {
    profile?: RouteProfile | string | null;
    preserveExplicitOrder?: boolean | null;
    stations?: ReadonlyArray<string> | null;
    resolvedSteps?: ReadonlyArray<string> | null;
    steps?: ReadonlyArray<
      | string
      | {
          stationCode?: string | null;
          station?: string | null;
          code?: string | null;
          required?: boolean | null;
          active?: boolean | null;
        }
    > | null;
  } | null;
  preserveExplicitOrder?: boolean | null;
  routeProfile?: RouteProfile | string | null;
  requiresCnc?: boolean | null;
  isCnc?: boolean | null;
  hasMiter45?: boolean | null;
  cncOps?: ReadonlyArray<Record<string, unknown>> | null;
  notes?: string | null;
}

export interface CuttingListAdapterOptions extends StudioNestingAdapterOptions {
  orderCustomRoute?: ReadonlyArray<string> | null;
}

const STATION_TO_WORKFLOW_ID: Record<string, string> = {
  SAW: "cut",
  EDGE: "pvc",
  CNC: "cnc",
  MITER: "miter",
  GROOVE: "groove",
  SANDING: "sanding_1",
  GLUE: "glue",
  VACUUM: "vacuum",
  PAINT: "paint",
  ASSM: "assm",
  QC_PACK: "qc",
};

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

function toPersianDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readPositiveNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value;
}

function dedupeStationCodes(codes: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of codes) {
    const normalized = normalizeWorkshopStationCode(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export function normalizeEngineGrainDirection(
  value?: string | null,
): SkinGrainDirection {
  const upper = String(value ?? "").trim().toUpperCase();
  if (
    upper === "LENGTHWISE" ||
    upper === "VERTICAL" ||
    upper === "UP_DOWN" ||
    upper === "طولی"
  ) {
    return "LENGTHWISE";
  }
  if (
    upper === "WIDTHWISE" ||
    upper === "HORIZONTAL" ||
    upper === "LEFT_RIGHT" ||
    upper === "عرضی"
  ) {
    return "WIDTHWISE";
  }
  return "NONE";
}

export function mapEngineGrainToWebGrain(
  grainDirection: SkinGrainDirection,
): "NONE" | "VERTICAL" | "HORIZONTAL" {
  if (grainDirection === "LENGTHWISE") return "VERTICAL";
  if (grainDirection === "WIDTHWISE") return "HORIZONTAL";
  return "NONE";
}

function normalizeMaterialRole(value?: string | null): StudioMaterialRole {
  if (
    value === "VISIBLE_FACADE" ||
    value === "HIDDEN_SUBSTRUCTURE" ||
    value === "LAMINATION_CORE"
  ) {
    return value;
  }
  return "VISIBLE_FACADE";
}

function edgeBandsToWebConfig(edgeBands?: EdgeBands): {
  edges?: PartEdgeConfig;
  edgeThicknessBySide?: Partial<Record<keyof PartEdgeConfig, number>>;
} {
  if (!edgeBands) return {};
  const top = readPositiveNumber(edgeBands.L1);
  const bottom = readPositiveNumber(edgeBands.L2);
  const left = readPositiveNumber(edgeBands.W1);
  const right = readPositiveNumber(edgeBands.W2);

  const hasAny =
    top !== undefined ||
    bottom !== undefined ||
    left !== undefined ||
    right !== undefined;
  if (!hasAny) return {};

  return {
    edges: {
      top: top !== undefined,
      bottom: bottom !== undefined,
      left: left !== undefined,
      right: right !== undefined,
    },
    edgeThicknessBySide: {
      ...(top !== undefined ? { top } : {}),
      ...(bottom !== undefined ? { bottom } : {}),
      ...(left !== undefined ? { left } : {}),
      ...(right !== undefined ? { right } : {}),
    },
  };
}

function parseEdgeThicknessLabel(raw?: string | null): number | undefined {
  const text = readString(raw);
  if (!text) return undefined;
  const normalized = text
    .toLowerCase()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  if (normalized === "0" || normalized === "none" || normalized === "ندارد") {
    return undefined;
  }
  const match = normalized.match(/(\d+(?:\.\d+)?)/);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  // If edge text is non-empty (e.g. "PVC" or "دارد") without numeric thickness, default to 1mm
  return 1;
}

function extractEdgeBandsFromCuttingItem(
  item: CuttingListItemLike,
  ds: Record<string, unknown> | null,
): EdgeBands {
  const dsBands = ds && isRecord(ds.edgeBandsMm) ? ds.edgeBandsMm : null;
  if (dsBands) {
    const out: EdgeBands = {};
    for (const key of ["L1", "L2", "W1", "W2"] as const) {
      const val = readPositiveNumber(dsBands[key]);
      if (val !== undefined) out[key] = val;
    }
    if (Object.keys(out).length > 0) return out;
  }
  const out: EdgeBands = {};
  const l1 = parseEdgeThicknessLabel(item.edgeL1);
  const l2 = parseEdgeThicknessLabel(item.edgeL2);
  const w1 = parseEdgeThicknessLabel(item.edgeW1);
  const w2 = parseEdgeThicknessLabel(item.edgeW2);
  if (l1 !== undefined) out.L1 = l1;
  if (l2 !== undefined) out.L2 = l2;
  if (w1 !== undefined) out.W1 = w1;
  if (w2 !== undefined) out.W2 = w2;
  return out;
}

function decodePartIdSegments(rawPartId?: string): {
  studioRowId?: string;
  partKey?: string;
} {
  const id = readString(rawPartId);
  if (!id) return {};
  const parts = id.split("/");
  if (parts.length < 3) return {};
  try {
    return {
      studioRowId: decodeURIComponent(parts[1] ?? ""),
      partKey: decodeURIComponent(parts.slice(2).join("/")),
    };
  } catch {
    return {
      studioRowId: parts[1],
      partKey: parts.slice(2).join("/"),
    };
  }
}

function resolveMaterialDisplayType(
  materialId: string,
  explicitType?: string,
  materialTypesByMaterialId?: Record<string, string>,
): string {
  const fromExplicit = readString(explicitType);
  if (fromExplicit) return fromExplicit;
  const fromMap = readString(materialTypesByMaterialId?.[materialId]);
  if (fromMap) return fromMap;
  const normalized = normalizeMaterialId(materialId);
  const catalogMatch = getMaterialById(normalized);
  if (catalogMatch && catalogMatch.id === normalized) {
    return catalogMatch.label;
  }
  return materialId;
}

function inferMaterialIdFromCuttingItem(
  item: CuttingListItemLike,
  ds: Record<string, unknown> | null,
): string {
  const explicit =
    readString(item.materialId) ??
    readString(ds?.materialId) ??
    (ds && isRecord(ds.material) ? readString(ds.material.id) : undefined);
  if (explicit) return explicit;

  const matText = String(item.materialType ?? "").trim();
  if (matText) {
    const normalized = normalizeMaterialId(matText);
    if (normalized !== matText || normalized === "white_16") {
      return normalized;
    }
    const lower = matText.toLowerCase();
    if (lower.includes("زیرساخت") || lower.includes("sub")) {
      return "sub_mdf_16";
    }
    if (lower.includes("فیبر") || lower.includes("fiber")) {
      return Number(item.thicknessMm) === 4 ? "fiber_4" : "fiber_3";
    }
    if (lower.includes("بلوط") || lower.includes("oak")) return "oak_18";
    if (lower.includes("گردو") || lower.includes("walnut")) {
      return Number(item.thicknessMm) === 18 ? "walnut_18" : "walnut_16";
    }
    if (lower.includes("هایگلاس") || lower.includes("highgloss")) return "highgloss_16";
    if (lower.includes("خام") || lower.includes("raw")) return "raw_mdf_16";
    if (lower.includes("pvc")) return "pvc_16";
  }

  if (item.materialRole === "HIDDEN_SUBSTRUCTURE") {
    return "sub_mdf_16";
  }
  if (Number(item.thicknessMm) === 3) {
    return "fiber_3";
  }
  return "white_16";
}

/**
 * Converts canonical station codes (or partial workflow step entries) into valid
 * `WorkflowStep[]` objects matching `workflow-generator.ts` so `{ ...step }`
 * in `nesting-engine.ts:1087` never corrupts raw string station codes.
 */
export function stationCodesToWorkflowSteps(
  stations: ReadonlyArray<string | Partial<WorkflowStep>>,
  options?: {
    completedStations?: ReadonlyArray<string> | null;
    reason?: string;
  },
): WorkflowStep[] {
  const completedSet = new Set(
    (options?.completedStations ?? [])
      .map((s) => normalizeWorkshopStationCode(s))
      .filter(Boolean),
  );
  const seen = new Set<string>();
  const steps: WorkflowStep[] = [];

  for (const entry of stations) {
    const rawCode =
      typeof entry === "string"
        ? entry
        : String(entry?.stationCode ?? entry?.id ?? "");
    const stationCode = normalizeWorkshopStationCode(rawCode);
    if (!stationCode || seen.has(stationCode)) continue;
    seen.add(stationCode);

    const stepObj = typeof entry === "object" && entry !== null ? entry : null;
    const meta = getStationMeta(stationCode);
    const stepIndex = steps.length + 1;
    const id =
      readString(stepObj?.id) ??
      STATION_TO_WORKFLOW_ID[stationCode] ??
      stationCode.toLowerCase();

    steps.push({
      id,
      stationCode,
      title: readString(stepObj?.title) ?? meta.nameFa,
      stationBadge:
        readString(stepObj?.stationBadge) ??
        `${toPersianDigits(stepIndex)}: ${meta.shortFa}`,
      active: typeof stepObj?.active === "boolean" ? stepObj.active : true,
      done:
        typeof stepObj?.done === "boolean"
          ? stepObj.done
          : completedSet.has(stationCode),
      note: readString(stepObj?.note) ?? meta.helpFa,
      ...(readString(stepObj?.reason) ?? options?.reason
        ? { reason: readString(stepObj?.reason) ?? options?.reason }
        : {}),
    });
  }

  return steps;
}

/**
 * Mirrors `nesting-engine.ts:967-971` exclusion rules and Phase 7 non-sheet BOM exclusions
 * (consumables, hardware accessories, and child FinishedPieces under a MONOLITHIC_BLANK parent).
 */
export function isNestableStudioPart(
  part: Pick<RawPartItem, "partKind" | "sheetNestable" | "materialCostExempt"> & {
    bomKind?: string;
    parentBlankId?: string;
    splitStage?: string;
    consumableMeta?: unknown;
    accessoryMeta?: { mode?: string };
  },
): boolean {
  if (part.sheetNestable === false) return false;
  if (part.partKind === "SUB_ASSEMBLY") return false;
  if (part.materialCostExempt === true) return false;
  if (
    part.bomKind === "CONSUMABLE" ||
    part.bomKind === "HARDWARE_ACCESSORY" ||
    part.bomKind === "INDEPENDENT_ACCESSORY" ||
    part.consumableMeta !== undefined ||
    part.accessoryMeta?.mode === "HARDWARE_ACCESSORY"
  ) {
    return false;
  }
  if (part.parentBlankId && part.splitStage && part.splitStage !== "NONE") {
    return false;
  }
  return true;
}

export function getExcludedPartReasons(
  part: Pick<RawPartItem, "partKind" | "sheetNestable" | "materialCostExempt"> & {
    bomKind?: string;
    parentBlankId?: string;
    splitStage?: string;
    consumableMeta?: unknown;
    accessoryMeta?: { mode?: string };
  },
): ExcludedPartReason[] {
  const reasons: ExcludedPartReason[] = [];
  if (part.partKind === "SUB_ASSEMBLY") reasons.push("SUB_ASSEMBLY");
  if (part.sheetNestable === false) reasons.push("NON_SHEET_NESTABLE");
  if (part.materialCostExempt === true) reasons.push("MATERIAL_COST_EXEMPT");
  if (part.bomKind === "CONSUMABLE" || part.consumableMeta !== undefined) {
    reasons.push("CONSUMABLE");
  }
  if (
    part.bomKind === "HARDWARE_ACCESSORY" ||
    part.bomKind === "INDEPENDENT_ACCESSORY" ||
    part.accessoryMeta?.mode === "HARDWARE_ACCESSORY"
  ) {
    reasons.push("HARDWARE_ACCESSORY");
  }
  if (part.parentBlankId && part.splitStage && part.splitStage !== "NONE") {
    reasons.push("MONOLITHIC_CHILD_PIECE");
  }
  return reasons;
}

export function summarizeNonNestableConsumablesAndAccessories(
  parts: readonly StudioRawPartItem[],
): StudioNonNestableBreakdown {
  const consumables: StudioConsumableSummaryEntry[] = [];
  const accessories: StudioAccessorySummaryEntry[] = [];
  let totalConsumableLinearMeters = 0;
  let totalAccessoryCount = 0;
  let monolithicChildPieceCount = 0;

  for (const part of parts) {
    const qty = Math.max(1, Number(part.quantity ?? part.count ?? 1));
    if (part.bomKind === "CONSUMABLE" || part.consumableMeta) {
      const lengthMm = part.consumableMeta?.lengthMm ?? part.finishedDims.heightMm;
      const linearPerPiece =
        part.consumableMeta?.linearMeters ??
        Math.round((lengthMm / 1000) * 1000) / 1000;
      const totalLinear = Math.round(linearPerPiece * qty * 1000) / 1000;
      totalConsumableLinearMeters += totalLinear;
      consumables.push({
        partId: part.partId,
        studioRowId: part.studioRowId,
        partName: part.name,
        kind: part.consumableMeta?.kind ?? "LIGHT_LINER",
        variant: part.consumableMeta?.variant ?? "standard",
        quantity: qty,
        lengthMm,
        linearMetersPerPiece: linearPerPiece,
        totalLinearMeters: totalLinear,
      });
    }
    if (
      part.bomKind === "HARDWARE_ACCESSORY" ||
      part.bomKind === "INDEPENDENT_PART" ||
      part.accessoryMeta
    ) {
      totalAccessoryCount += qty;
      accessories.push({
        partId: part.partId,
        studioRowId: part.studioRowId,
        partName: part.name,
        kind: part.accessoryMeta?.kind ?? "SHELF",
        mode: part.accessoryMeta?.mode ?? (part.sheetNestable ? "INDEPENDENT_PART" : "HARDWARE_ACCESSORY"),
        quantity: qty,
        sheetNestable: part.sheetNestable,
        ...(part.accessoryMeta?.sku ? { sku: part.accessoryMeta.sku } : {}),
      });
    }
    if (part.parentBlankId && part.splitStage && part.splitStage !== "NONE") {
      monolithicChildPieceCount += qty;
    }
  }

  return {
    consumables,
    accessories,
    totalConsumableLinearMeters: Math.round(totalConsumableLinearMeters * 1000) / 1000,
    totalAccessoryCount,
    monolithicChildPieceCount,
  };
}

export function buildAdaptationResult(
  allRawParts: StudioRawPartItem[],
): StudioNestingAdaptationResult {
  const nestableRawParts: StudioRawPartItem[] = [];
  const excludedParts: ExcludedNonNestablePartSummary[] = [];

  let totalPhysicalPieces = 0;
  let totalEligiblePhysicalPieces = 0;
  let totalExcludedPhysicalPieces = 0;
  const excludedRowIdSet = new Set<string>();

  for (const part of allRawParts) {
    const qty = Math.max(1, Number(part.quantity ?? part.count ?? 1));
    totalPhysicalPieces += qty;

    if (isNestableStudioPart(part)) {
      nestableRawParts.push(part);
      totalEligiblePhysicalPieces += qty;
    } else {
      totalExcludedPhysicalPieces += qty;
      excludedRowIdSet.add(part.studioRowId);
      excludedParts.push({
        partId: part.partId,
        studioRowId: part.studioRowId,
        partName: part.name,
        partKind: part.partKind,
        sheetNestable: part.sheetNestable,
        materialCostExempt: part.materialCostExempt,
        quantity: qty,
        cutDims: { ...part.cutDims },
        finishedDims: { ...part.finishedDims },
        canonicalStationCodes: [...part.canonicalStationCodes],
        reasons: getExcludedPartReasons(part),
      });
    }
  }

  return {
    allRawParts,
    nestableRawParts,
    excludedParts,
    summary: {
      totalPartRecords: allRawParts.length,
      nestablePartRecords: nestableRawParts.length,
      excludedPartRecords: excludedParts.length,
      totalPhysicalPieces,
      totalEligiblePhysicalPieces,
      totalExcludedPhysicalPieces,
      excludedPartIds: excludedParts.map((p) => p.partId),
      excludedStudioRowIds: Array.from(excludedRowIdSet),
    },
    nonNestableBreakdown: summarizeNonNestableConsumablesAndAccessories(allRawParts),
  };
}

function buildStudioRawPartItem(params: {
  bendDevelopment?: import('@warehouse-os/wood-engine').BendSheet;
  studioRowId: string;
  partId: string;
  partKey?: string;
  partName: string;
  partKind: StudioPartKind;
  materialRole: StudioMaterialRole;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  cutWidthMm: number;
  cutLengthMm: number;
  finishedWidthMm: number;
  finishedLengthMm: number;
  thicknessMm: number;
  quantity: number;
  materialId: string;
  materialType: string;
  grainDirection: SkinGrainDirection;
  edgeBandsMm?: EdgeBands;
  stationCodes: readonly string[];
  workflowStepOverrides?: ReadonlyArray<string | Partial<WorkflowStep>>;
  route?: Route;
  preserveExplicitOrder?: boolean;
  requiresCnc?: boolean;
  hasMiter45?: boolean;
  cncOps?: ReadonlyArray<Readonly<Record<string, unknown>>>;
  pieceIndices?: number[];
  pieceBarcodes?: ReadonlyArray<string | null | undefined> | null;
  pieceStatuses?: RawPartItem["pieceStatuses"];
  completedStations?: ReadonlyArray<string> | null;
  barcode?: string;
  notes?: string;
  bomKind?: CanonicalBomItem["bomKind"];
  assemblyGroupId?: string | null;
  integrityMode?: CanonicalBomItem["integrityMode"];
  miterTiming?: CanonicalBomItem["miterTiming"];
  blankId?: string;
  parentBlankId?: string;
  splitStage?: CanonicalBomItem["splitStage"];
  consumableMeta?: CanonicalBomItem["consumableMeta"];
  accessoryMeta?: CanonicalBomItem["accessoryMeta"];
  staveMeta?: SegmentedStaveSpec;
  seamPartitionMeta?: CanonicalBomItem["seamPartitionMeta"];
  polygonEdgeSpecs?: CanonicalBomItem["polygonEdgeSpecs"];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: CanonicalBomItem["plateKind"];
  finish?: CanonicalBomItem["finish"];
}): StudioRawPartItem {
  const cutWidthMm = roundToCutPrecisionMm(params.cutWidthMm);
  const cutLengthMm = roundToCutPrecisionMm(params.cutLengthMm);
  const finishedWidthMm = roundToCutPrecisionMm(params.finishedWidthMm);
  const finishedLengthMm = roundToCutPrecisionMm(params.finishedLengthMm);
  const quantity = Math.max(1, Math.trunc(params.quantity));
  const canonicalStationCodes = dedupeStationCodes(params.stationCodes);
  const customWorkflowSteps = stationCodesToWorkflowSteps(
    params.workflowStepOverrides?.length
      ? params.workflowStepOverrides
      : canonicalStationCodes,
    { completedStations: params.completedStations },
  );
  const edgeCfg = edgeBandsToWebConfig(params.edgeBandsMm);
  const requiresCnc =
    params.requiresCnc ??
    (canonicalStationCodes.includes("CNC") ||
      (params.cncOps?.length ?? 0) > 0);
  const hasMiter45 =
    params.hasMiter45 ??
    canonicalStationCodes.includes("MITER");
  const grain = mapEngineGrainToWebGrain(params.grainDirection);
  const cncOpsCopy = params.cncOps?.map((op) => ({ ...op })) ?? [];

  return {
    id: params.partId,
    baseId: params.partId,
    partId: params.partId,
    ...(params.bendDevelopment?{bendDevelopment:params.bendDevelopment}:{}),
    studioRowId: params.studioRowId,
    ...(params.partKey ? { partKey: params.partKey } : {}),
    name: params.partName,
    partKind: params.partKind,
    materialRole: params.materialRole,
    role: params.materialRole,
    sheetNestable: params.sheetNestable,
    materialCostExempt: params.materialCostExempt,
    count: quantity,
    quantity,
    width: cutWidthMm,
    height: cutLengthMm,
    length: cutLengthMm,
    widthMm: cutWidthMm,
    lengthMm: cutLengthMm,
    finishedWidth: finishedWidthMm,
    finishedHeight: finishedLengthMm,
    cutDims: { widthMm: cutWidthMm, heightMm: cutLengthMm },
    finishedDims: { widthMm: finishedWidthMm, heightMm: finishedLengthMm },
    thickness: params.thicknessMm,
    thicknessMm: params.thicknessMm,
    materialId: params.materialId,
    materialType: params.materialType,
    material: params.materialType,
    materialProductName: params.materialType,
    grainDirection: params.grainDirection,
    grain,
    ...(params.grainDirection !== "NONE" ? { allowRotation: false } : {}),
    edgeDeducted: true,
    deductedThickness: 0,
    ...(params.edgeBandsMm ? { edgeBandsMm: { ...params.edgeBandsMm } } : {}),
    ...(edgeCfg.edges ? { edges: edgeCfg.edges } : {}),
    ...(edgeCfg.edgeThicknessBySide
      ? { edgeThicknessBySide: edgeCfg.edgeThicknessBySide }
      : {}),
    canonicalStationCodes,
    customWorkflowSteps,
    ...(params.route
      ? {
          route: {
            profile: params.route.profile,
            preserveExplicitOrder: params.route.preserveExplicitOrder,
            stations: [...params.route.stations],
          },
        }
      : {}),
    ...(params.preserveExplicitOrder !== undefined
      ? { preserveExplicitOrder: params.preserveExplicitOrder }
      : {}),
    workflowPipeline: canonicalStationCodes.join(" -> "),
    stationCount: canonicalStationCodes.length,
    isCnc: requiresCnc,
    hasMiter45,
    cncOps: cncOpsCopy,
    ...(params.pieceIndices?.length ? { pieceIndices: [...params.pieceIndices] } : {}),
    ...(params.pieceBarcodes ? { pieceBarcodes: [...params.pieceBarcodes] } : {}),
    ...(params.pieceStatuses ? { pieceStatuses: [...params.pieceStatuses] } : {}),
    ...(params.barcode ? { barcode: params.barcode } : {}),
    ...(params.notes ? { notes: params.notes } : {}),
    ...(params.bomKind ? { bomKind: params.bomKind } : {}),
    ...(params.assemblyGroupId !== undefined ? { assemblyGroupId: params.assemblyGroupId } : {}),
    ...(params.integrityMode ? { integrityMode: params.integrityMode } : {}),
    ...(params.miterTiming ? { miterTiming: params.miterTiming } : {}),
    ...(params.blankId ? { blankId: params.blankId } : {}),
    ...(params.parentBlankId ? { parentBlankId: params.parentBlankId } : {}),
    ...(params.splitStage ? { splitStage: params.splitStage } : {}),
    ...(params.consumableMeta ? { consumableMeta: { ...params.consumableMeta } } : {}),
    ...(params.accessoryMeta ? { accessoryMeta: { ...params.accessoryMeta } } : {}),
    ...(params.staveMeta ? { staveMeta: { ...params.staveMeta } } : {}),
    ...(params.seamPartitionMeta
      ? {
          seamPartitionMeta: {
            ...params.seamPartitionMeta,
            seamIds: [...params.seamPartitionMeta.seamIds],
          },
        }
      : {}),
    ...(params.polygonEdgeSpecs?.length
      ? { polygonEdgeSpecs: params.polygonEdgeSpecs.map((e) => ({ ...e })) }
      : {}),
    ...(typeof params.totalEdgeBandLengthMm === "number" &&
    Number.isFinite(params.totalEdgeBandLengthMm) &&
    params.totalEdgeBandLengthMm > 0
      ? { totalEdgeBandLengthMm: params.totalEdgeBandLengthMm }
      : {}),
    ...(typeof params.allowOffcut === "boolean" ? { allowOffcut: params.allowOffcut } : {}),
    ...(params.plateKind ? { plateKind: params.plateKind } : {}),
    ...(params.finish ? { finish: params.finish } : {}),
  };
}

// ============================================================================
// 1. CanonicalOrderPlan -> RawPartItem[] & Parity Result
// ============================================================================

export function adaptCanonicalOrderPlanForNesting(
  plan: CanonicalOrderPlan,
): StudioNestingAdaptationResult {
  const pieceIndicesByPartId = new Map<string, number[]>();
  for (const piece of plan.logicalPieces ?? []) {
    const arr = pieceIndicesByPartId.get(piece.partId) ?? [];
    arr.push(piece.pieceIndex);
    pieceIndicesByPartId.set(piece.partId, arr);
  }

  const calibrated=new Set(plan.rows.filter(row=>row.parametricAssembly?.spec.furnitureConfig?.roomCalibration).map(row=>row.studioRowId));
  const allRawParts = (plan.bomItems ?? []).map((item) => {
    const pieceIndices = pieceIndicesByPartId.get(item.partId);
    const sortedIndices = pieceIndices?.length
      ? [...pieceIndices].sort((a, b) => a - b)
      : undefined;
    const isNonSheetItem =
      item.sheetNestable === false ||
      item.materialCostExempt === true ||
      item.partKind === "SUB_ASSEMBLY" ||
      item.bomKind === "CONSUMABLE" ||
      item.bomKind === "HARDWARE_ACCESSORY" ||
      item.consumableMeta !== undefined ||
      item.accessoryMeta?.mode === "HARDWARE_ACCESSORY" ||
      Boolean(item.parentBlankId && item.splitStage && item.splitStage !== "NONE");

    const part = buildStudioRawPartItem({
      studioRowId: item.studioRowId,
      partId: item.partId,
      partKey: item.partKey,
      partName: item.partName,
      partKind: item.partKind,
      materialRole: item.materialRole,
      sheetNestable: isNonSheetItem ? false : item.sheetNestable,
      materialCostExempt: isNonSheetItem ? true : item.materialCostExempt,
      cutWidthMm: item.cutDims.widthMm,
      bendDevelopment: item.bendDevelopment,
      cutLengthMm: item.cutDims.heightMm,
      finishedWidthMm: item.finishedDims.widthMm,
      finishedLengthMm: item.finishedDims.heightMm,
      thicknessMm: item.thicknessMm,
      quantity: item.quantity,
      materialId: item.materialId,
      materialType: item.materialType,
      grainDirection: item.grainDirection,
      edgeBandsMm: item.edgeBandsMm,
      stationCodes: item.route.stations,
      route: item.route,
      preserveExplicitOrder: item.route.preserveExplicitOrder,
      requiresCnc: item.requiresCnc,
      hasMiter45: item.hasMiter45,
      cncOps: item.cncOps,
      pieceIndices: sortedIndices,
      bomKind: item.bomKind,
      assemblyGroupId: item.assemblyGroupId,
      integrityMode: item.integrityMode,
      miterTiming: item.miterTiming,
      blankId: item.blankId,
      parentBlankId: item.parentBlankId,
      splitStage: item.splitStage,
      consumableMeta: item.consumableMeta,
      accessoryMeta: item.accessoryMeta,
      staveMeta: item.staveMeta,
      seamPartitionMeta: item.seamPartitionMeta,
      polygonEdgeSpecs: item.polygonEdgeSpecs,
      totalEdgeBandLengthMm: item.totalEdgeBandLengthMm,
      allowOffcut: item.allowOffcut,
      plateKind: item.plateKind,
      finish: item.finish,
    });
    const profile=plan.workshopStandards?.roomCalibration;
    if(profile && calibrated.has(item.studioRowId)){
      part.stockTolerance=profile.stockTolerance;
      if(profile.deduct && Object.values(item.edgeBandsMm??{}).some(Boolean)){
        const band=item.edgeBandsMm!;
        const extraX=part.width-item.finishedDims.widthMm+(band.L1??0)+(band.L2??0);
        const extraY=part.lengthMm-item.finishedDims.heightMm+(band.W1??0)+(band.W2??0);
        if(Math.abs(extraX)<0.051 && Math.abs(extraY)<0.051)
          part.cutDatum={x:band.L1??0,y:band.W1??0};
      }
    }
    // FLAT_PANEL raw blanks add press/trim allowance equally to all four sides.
    // Never infer origin from a rounded, banded, split or imported blank.
    if (item.partKey === "panel" && item.rawCutDims && item.cncOps?.length &&
        !item.parentBlankId && !item.hasMiter45 &&
        !Object.values(item.edgeBandsMm ?? {}).some(Boolean) &&
        item.rawCutDims.widthMm === part.width && item.rawCutDims.heightMm === part.height) {
      const extra = part.width - item.finishedDims.widthMm;
      if (extra > 0 && extra === part.height - item.finishedDims.heightMm) part.faceInsetMm = extra / 2;
    }
    return part;
  });

  return buildAdaptationResult(allRawParts);
}

/**
 * Adapts pre-aggregated `plan.cutlist` sheet-nestable entries into `StudioRawPartItem[]`
 * so sheet nesting can consume signature-collapsed identical staves/panels cleanly while
 * strictly excluding consumables, hardware accessories, and monolithic child pieces.
 */
export function adaptAggregatedCutlistForNesting(
  plan: CanonicalOrderPlan,
): {
  nestableRawParts: StudioRawPartItem[];
  nonNestableBreakdown: StudioNonNestableBreakdown;
} {
  const full = adaptCanonicalOrderPlanForNesting(plan);
  const bomByPartId = new Map(plan.bomItems.map((b) => [b.partId, b]));
  const nestableRawParts: StudioRawPartItem[] = [];

  for (const entry of plan.cutlist ?? []) {
    const sampleBom = entry.partIds.map((id) => bomByPartId.get(id)).find(Boolean);
    if (!sampleBom) continue;
    if (
      sampleBom.sheetNestable === false ||
      sampleBom.materialCostExempt === true ||
      sampleBom.partKind === "SUB_ASSEMBLY" ||
      sampleBom.bomKind === "CONSUMABLE" ||
      sampleBom.bomKind === "HARDWARE_ACCESSORY" ||
      Boolean(sampleBom.parentBlankId && sampleBom.splitStage && sampleBom.splitStage !== "NONE")
    ) {
      continue;
    }

    nestableRawParts.push(
      buildStudioRawPartItem({
        studioRowId: entry.studioRowIds[0] ?? sampleBom.studioRowId,
        partId: entry.partIds[0] ?? sampleBom.partId,
        partKey: sampleBom.partKey,
        partName: entry.samplePartName,
        partKind: "COMPONENT",
        materialRole: sampleBom.materialRole,
        sheetNestable: true,
        materialCostExempt: false,
        cutWidthMm: entry.cutDims.widthMm,
        cutLengthMm: entry.cutDims.heightMm,
        finishedWidthMm: entry.finishedDims.widthMm,
        finishedLengthMm: entry.finishedDims.heightMm,
        thicknessMm: entry.thicknessMm,
        quantity: entry.quantity,
        materialId: entry.materialId,
        materialType: entry.materialType,
        grainDirection: entry.grainDirection,
        edgeBandsMm: entry.edgeBandsMm,
        stationCodes: entry.routeStations,
        route: sampleBom.route,
        preserveExplicitOrder: sampleBom.route.preserveExplicitOrder,
        requiresCnc: sampleBom.requiresCnc,
        hasMiter45: sampleBom.hasMiter45,
        cncOps: sampleBom.cncOps,
        bomKind: sampleBom.bomKind,
        assemblyGroupId: entry.assemblyGroupId,
        integrityMode: sampleBom.integrityMode,
        miterTiming: entry.miterTiming ?? sampleBom.miterTiming,
        blankId: sampleBom.blankId,
        staveMeta: sampleBom.staveMeta,
        seamPartitionMeta: sampleBom.seamPartitionMeta,
        polygonEdgeSpecs: entry.polygonEdgeSpecs ?? sampleBom.polygonEdgeSpecs,
        totalEdgeBandLengthMm:
          entry.totalEdgeBandLengthMm ?? sampleBom.totalEdgeBandLengthMm,
        allowOffcut: entry.allowOffcut ?? sampleBom.allowOffcut,
        plateKind: entry.plateKind ?? sampleBom.plateKind,
        finish: sampleBom.finish,
      }),
    );
  }

  return {
    nestableRawParts,
    nonNestableBreakdown: full.nonNestableBreakdown,
  };
}

export function canonicalOrderPlanToRawParts(
  plan: CanonicalOrderPlan,
  options: StudioNestingAdapterOptions = {},
): StudioRawPartItem[] {
  const result = adaptCanonicalOrderPlanForNesting(plan);
  return options.includeNonNestable === false
    ? result.nestableRawParts
    : result.allRawParts;
}

// ============================================================================
// 2. OrderSnapshotV2 (or AnyOrderSnapshot) -> RawPartItem[] & Parity Result
// ============================================================================

function parseTrailingPieceIndex(pieceInstanceId: string, fallbackIdx: number): number {
  const hashIdx = pieceInstanceId.lastIndexOf("#");
  const suffix = hashIdx >= 0 ? pieceInstanceId.slice(hashIdx + 1) : "";
  const match = suffix.match(/(\d+)$/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return fallbackIdx;
}

function defaultSnapshotStations(part: {
  kind: EnginePart["kind"];
  cncOps?: ReadonlyArray<unknown>;
}): Station[] {
  if (part.kind === "SUB_ASSEMBLY") {
    return ["ASSM", "QC_PACK"];
  }
  if (part.cncOps && part.cncOps.length > 0) {
    return ["SAW", "CNC", "ASSM"];
  }
  return ["SAW", "QC_PACK"];
}

export function adaptOrderSnapshotForNesting(
  snapshot: AnyOrderSnapshot,
  options: OrderSnapshotAdapterOptions = {},
): StudioNestingAdaptationResult {
  const bomByPartId = new Map<string, CanonicalBomItem>();
  for (const b of options.bomItems ?? []) {
    bomByPartId.set(b.partId, b);
  }

  const cliByPartId = new Map<string, CuttingListItemLike>();
  for (const c of options.cuttingListItems ?? []) {
    const key = readString(c.partId) ?? readString(c.partIdKey);
    if (key) cliByPartId.set(key, c);
  }

  const allRawParts = snapshot.approvedPartsSnapshot.map((part) => {
    const decoded = decodePartIdSegments(part.partId);
    const bomMeta = bomByPartId.get(part.partId);
    const cliMeta = cliByPartId.get(part.partId);
    const override = options.partMetaByPartId?.[part.partId];

    const studioRowId =
      readString(part.studioRowId) ??
      readString(bomMeta?.studioRowId) ??
      readString(cliMeta?.studioRowId) ??
      decoded.studioRowId ??
      part.partId;

    const partKey = bomMeta?.partKey ?? decoded.partKey;
    const partName =
      readString(override?.partName) ??
      readString(bomMeta?.partName) ??
      readString(cliMeta?.partName) ??
      partKey ??
      part.partId;

    const isSubAssembly = part.kind === "SUB_ASSEMBLY";
    const materialId =
      part.kind === "COMPONENT"
        ? part.materialId
        : (readString(override?.materialId) ??
            readString(bomMeta?.materialId) ??
            readString(cliMeta?.materialId) ??
            options.defaultSubAssemblyMaterialId ??
            "sub_assembly");

    const materialType = resolveMaterialDisplayType(
      materialId,
      readString(override?.materialType) ??
        readString(bomMeta?.materialType) ??
        readString(cliMeta?.materialType) ??
        (isSubAssembly ? options.defaultSubAssemblyMaterialType : undefined),
      options.materialTypesByMaterialId,
    );

    const materialRole: StudioMaterialRole =
      part.kind === "COMPONENT"
        ? part.role
        : normalizeMaterialRole(
            override?.materialRole ??
              bomMeta?.materialRole ??
              cliMeta?.materialRole,
          );

    const thicknessMm =
      part.kind === "COMPONENT"
        ? (part.thickness.nominalThicknessMm ??
            part.thickness.measuredThicknessMm ??
            16)
        : (bomMeta?.thicknessMm ??
            readPositiveNumber(cliMeta?.thicknessMm) ??
            options.defaultSubAssemblyThicknessMm ??
            16);

    const cutDims = part.kind === "COMPONENT" ? part.cutDims : part.finishedDims;
    const grainDirection: SkinGrainDirection =
      part.grainDirection ?? bomMeta?.grainDirection ?? "NONE";
    const stationCodes = part.route?.stations?.length
      ? part.route.stations
      : (bomMeta?.route.stations ?? defaultSnapshotStations(part));

    const cncOps = part.cncOps ?? bomMeta?.cncOps ?? [];
    const pieceIndices = part.pieces.map((pc, idx) =>
      parseTrailingPieceIndex(pc.pieceInstanceId, idx + 1),
    );
    const hasMiterOp = cncOps.some((op) => {
      const t = readString(op?.type);
      return t === "STAVE_BEVEL" || t === "MITER_STAVE" || t === "EDGE_BEVEL";
    });

    const isNonSheet =
      !part.sheetNestable ||
      Boolean(part.materialCostExempt) ||
      isSubAssembly ||
      bomMeta?.bomKind === "CONSUMABLE" ||
      bomMeta?.bomKind === "HARDWARE_ACCESSORY" ||
      Boolean(bomMeta?.parentBlankId && bomMeta?.splitStage && bomMeta?.splitStage !== "NONE");

    return buildStudioRawPartItem({
      studioRowId,
      partId: part.partId,
      partKey,
      partName,
      partKind: part.kind,
      materialRole,
      sheetNestable: isNonSheet ? false : part.sheetNestable,
      materialCostExempt: isNonSheet ? true : part.materialCostExempt,
      cutWidthMm: cutDims.widthMm,
      cutLengthMm: cutDims.heightMm,
      finishedWidthMm: part.finishedDims.widthMm,
      finishedLengthMm: part.finishedDims.heightMm,
      thicknessMm,
      quantity: Math.max(1, part.pieces.length),
      materialId,
      materialType,
      grainDirection,
      edgeBandsMm: override?.edgeBandsMm ?? bomMeta?.edgeBandsMm,
      stationCodes,
      route: part.route
        ? {
            profile: part.route.profile,
            preserveExplicitOrder: part.route.preserveExplicitOrder,
            stations: [...part.route.stations],
          }
        : bomMeta?.route,
      preserveExplicitOrder:
        part.route?.preserveExplicitOrder ?? bomMeta?.route.preserveExplicitOrder,
      requiresCnc:
        cncOps.length > 0 || stationCodes.includes("CNC"),
      hasMiter45: hasMiterOp || stationCodes.includes("MITER"),
      cncOps,
      pieceIndices,
      bomKind: bomMeta?.bomKind,
      assemblyGroupId: bomMeta?.assemblyGroupId,
      integrityMode: bomMeta?.integrityMode,
      miterTiming: bomMeta?.miterTiming,
      blankId: bomMeta?.blankId,
      parentBlankId: bomMeta?.parentBlankId,
      splitStage: bomMeta?.splitStage,
      consumableMeta: bomMeta?.consumableMeta,
      accessoryMeta: bomMeta?.accessoryMeta,
      staveMeta: override?.staveMeta ?? bomMeta?.staveMeta,
      seamPartitionMeta: override?.seamPartitionMeta ?? bomMeta?.seamPartitionMeta,
      polygonEdgeSpecs: bomMeta?.polygonEdgeSpecs,
      totalEdgeBandLengthMm: bomMeta?.totalEdgeBandLengthMm,
      allowOffcut: bomMeta?.allowOffcut,
      plateKind: bomMeta?.plateKind,
      finish: bomMeta?.finish,
    });
  });

  return buildAdaptationResult(allRawParts);
}

export function orderSnapshotToRawParts(
  snapshot: AnyOrderSnapshot,
  options: OrderSnapshotAdapterOptions = {},
): StudioRawPartItem[] {
  const result = adaptOrderSnapshotForNesting(snapshot, options);
  return options.includeNonNestable === false
    ? result.nestableRawParts
    : result.allRawParts;
}

// ============================================================================
// 3. API CuttingListItem[]-like Records -> RawPartItem[] & Parity Result
// ============================================================================

function filterStationsForExplicitCnc(
  stations: readonly string[],
  requiresCnc?: boolean,
): string[] {
  const deduped = dedupeStationCodes(stations);
  if (requiresCnc !== false) return deduped;
  const filtered = deduped.filter((code) => code !== "CNC");
  return deduped.length > 0 && filtered.length === 0 ? ["SAW"] : filtered;
}

function filterWorkflowStepsForExplicitCnc(
  steps: ReadonlyArray<string | Partial<WorkflowStep>> | undefined,
  requiresCnc?: boolean,
): ReadonlyArray<string | Partial<WorkflowStep>> | undefined {
  if (!steps || steps.length === 0 || requiresCnc !== false) return steps;
  return steps.filter((entry) => {
    const rawCode =
      typeof entry === "string"
        ? entry
        : String(entry?.stationCode ?? entry?.id ?? "");
    return normalizeWorkshopStationCode(rawCode) !== "CNC";
  });
}

function extractStationsFromCuttingItem(
  item: CuttingListItemLike,
  ds: Record<string, unknown> | null,
  orderCustomRoute?: ReadonlyArray<string> | null,
  requiresCncOverride?: boolean,
): {
  stationCodes: string[];
  workflowStepOverrides?: ReadonlyArray<string | Partial<WorkflowStep>>;
  route?: Route;
  preserveExplicitOrder?: boolean;
} {
  const dsRoute = ds && isRecord(ds.route) ? ds.route : null;
  const preserveExplicitOrder =
    typeof item.preserveExplicitOrder === "boolean"
      ? item.preserveExplicitOrder
      : typeof item.route?.preserveExplicitOrder === "boolean"
        ? item.route.preserveExplicitOrder
        : typeof dsRoute?.preserveExplicitOrder === "boolean"
          ? dsRoute.preserveExplicitOrder
          : undefined;

  const explicitWorkflowObjs = Array.isArray(item.customWorkflowSteps)
    ? filterWorkflowStepsForExplicitCnc(
        item.customWorkflowSteps.filter(
          (s): s is Partial<WorkflowStep> => isRecord(s),
        ),
        requiresCncOverride,
      )
    : undefined;

  if (Array.isArray(item.route?.stations) && item.route.stations.length > 0) {
    const stations = filterStationsForExplicitCnc(
      item.route.stations,
      requiresCncOverride,
    );
    const profile = (item.route.profile ?? item.routeProfile ?? null) as RouteProfile | null;
    return {
      stationCodes: stations,
      workflowStepOverrides: explicitWorkflowObjs?.length
        ? explicitWorkflowObjs
        : undefined,
      preserveExplicitOrder,
      ...(stations.length > 0
        ? {
            route: {
              profile,
              preserveExplicitOrder: Boolean(preserveExplicitOrder),
              stations: stations as Station[],
            },
          }
        : {}),
    };
  }

  if (
    Array.isArray(item.canonicalStationCodes) &&
    item.canonicalStationCodes.length > 0
  ) {
    const stations = filterStationsForExplicitCnc(
      item.canonicalStationCodes,
      requiresCncOverride,
    );
    return {
      stationCodes: stations,
      workflowStepOverrides: explicitWorkflowObjs?.length
        ? explicitWorkflowObjs
        : undefined,
      preserveExplicitOrder,
    };
  }

  const dsRouteStations = Array.isArray(dsRoute?.resolvedSteps)
    ? (dsRoute.resolvedSteps as unknown[])
    : Array.isArray(dsRoute?.stations)
      ? (dsRoute.stations as unknown[])
      : null;

  if (dsRouteStations && dsRouteStations.length > 0) {
    const stations = filterStationsForExplicitCnc(
      dsRouteStations.map(String),
      requiresCncOverride,
    );
    const profile = (dsRoute?.profile ?? item.routeProfile ?? null) as RouteProfile | null;
    return {
      stationCodes: stations,
      workflowStepOverrides: explicitWorkflowObjs?.length
        ? explicitWorkflowObjs
        : undefined,
      preserveExplicitOrder,
      ...(stations.length > 0
        ? {
            route: {
              profile,
              preserveExplicitOrder: Boolean(preserveExplicitOrder),
              stations: stations as Station[],
            },
          }
        : {}),
    };
  }

  if (Array.isArray(item.customWorkflowSteps) && item.customWorkflowSteps.length > 0) {
    const filteredInputs = filterWorkflowStepsForExplicitCnc(
      item.customWorkflowSteps,
      requiresCncOverride,
    ) ?? [];
    const normalizedSteps = stationCodesToWorkflowSteps(
      filteredInputs.length > 0 ? filteredInputs : ["SAW"],
    );
    return {
      stationCodes: normalizedSteps.map((s) => s.stationCode),
      workflowStepOverrides: normalizedSteps,
      preserveExplicitOrder,
    };
  }

  const dsWorkflow = Array.isArray(ds?.customWorkflowSteps)
    ? (ds.customWorkflowSteps as Array<string | Partial<WorkflowStep>>)
    : null;
  if (dsWorkflow && dsWorkflow.length > 0) {
    const filteredInputs = filterWorkflowStepsForExplicitCnc(
      dsWorkflow,
      requiresCncOverride,
    ) ?? [];
    const normalizedSteps = stationCodesToWorkflowSteps(
      filteredInputs.length > 0 ? filteredInputs : ["SAW"],
    );
    return {
      stationCodes: normalizedSteps.map((s) => s.stationCode),
      workflowStepOverrides: normalizedSteps,
      preserveExplicitOrder,
    };
  }

  const firstPieceSteps = Array.isArray(item.pieceStatuses?.[0]?.customWorkflowSteps)
    ? (item.pieceStatuses![0]!.customWorkflowSteps as Array<string | Partial<WorkflowStep>>)
    : null;
  if (firstPieceSteps && firstPieceSteps.length > 0) {
    const filteredInputs = filterWorkflowStepsForExplicitCnc(
      firstPieceSteps,
      requiresCncOverride,
    ) ?? [];
    const normalizedSteps = stationCodesToWorkflowSteps(
      filteredInputs.length > 0 ? filteredInputs : ["SAW"],
    );
    return {
      stationCodes: normalizedSteps.map((s) => s.stationCode),
      workflowStepOverrides: normalizedSteps,
      preserveExplicitOrder,
    };
  }

  const resolved = filterStationsForExplicitCnc(
    resolvePieceRoute(
      orderCustomRoute ?? null,
      item as unknown as PieceRoutingPartLike,
      preserveExplicitOrder !== undefined ? { preserveExplicitOrder } : undefined,
    ),
    requiresCncOverride,
  );
  return {
    stationCodes: resolved,
    preserveExplicitOrder,
  };
}

export function adaptCuttingListItemsForNesting(
  items: readonly CuttingListItemLike[],
  options: CuttingListAdapterOptions = {},
): StudioNestingAdaptationResult {
  const allRawParts = items.map((item, idx) => {
    const ds = isRecord(item.designSnapshot) ? item.designSnapshot : null;
    const rawPartId =
      readString(item.partId) ??
      readString(ds?.partId) ??
      readString(item.partIdKey) ??
      readString(item.id) ??
      `cutting-item-${idx + 1}`;

    const decoded = decodePartIdSegments(rawPartId);
    const studioRowId =
      readString(item.studioRowId) ??
      readString(ds?.studioRowId) ??
      decoded.studioRowId ??
      rawPartId;
    const partKey =
      readString(item.partKey) ??
      readString(ds?.partKey) ??
      decoded.partKey;

    const partKind: StudioPartKind =
      item.partKind === "SUB_ASSEMBLY" || ds?.partKind === "SUB_ASSEMBLY"
        ? "SUB_ASSEMBLY"
        : "COMPONENT";
    const bomKindRaw = readString(item.bomKind) ?? readString(ds?.bomKind);
    const bomKind = (
      bomKindRaw === "SHEET_PART" ||
      bomKindRaw === "SUB_ASSEMBLY" ||
      bomKindRaw === "CONSUMABLE" ||
      bomKindRaw === "INDEPENDENT_PART" ||
      bomKindRaw === "HARDWARE_ACCESSORY"
        ? bomKindRaw
        : undefined
    ) as CanonicalBomItem["bomKind"] | undefined;
    const consumableMeta =
      ds && isRecord(ds.consumableMeta)
        ? (ds.consumableMeta as unknown as CanonicalBomItem["consumableMeta"])
        : undefined;
    const accessoryMeta =
      ds && isRecord(ds.accessoryMeta)
        ? (ds.accessoryMeta as unknown as CanonicalBomItem["accessoryMeta"])
        : undefined;
    const assemblyGroupId =
      readString(item.assemblyGroupId) ?? readString(ds?.assemblyGroupId) ?? null;
    const integrityMode = (readString(item.integrityMode) ??
      readString(ds?.integrityMode)) as CanonicalBomItem["integrityMode"] | undefined;
    const miterTiming = (readString(item.miterTiming) ??
      readString(ds?.miterTiming)) as CanonicalBomItem["miterTiming"] | undefined;
    const blankId = readString(item.blankId) ?? readString(ds?.blankId);
    const parentBlankId = readString(item.parentBlankId) ?? readString(ds?.parentBlankId);
    const splitStage = (readString(item.splitStage) ??
      readString(ds?.splitStage)) as CanonicalBomItem["splitStage"] | undefined;

    const isConsumableOrHardware =
      bomKind === "CONSUMABLE" ||
      bomKind === "HARDWARE_ACCESSORY" ||
      bomKindRaw === "INDEPENDENT_ACCESSORY" ||
      consumableMeta !== undefined ||
      accessoryMeta?.mode === "HARDWARE_ACCESSORY";
    const isMonolithicChildPiece =
      Boolean(parentBlankId) && splitStage !== undefined && splitStage !== "NONE";

    const rawSheetNestable =
      typeof item.sheetNestable === "boolean"
        ? item.sheetNestable
        : typeof ds?.sheetNestable === "boolean"
          ? ds.sheetNestable
          : partKind !== "SUB_ASSEMBLY";
    const rawMaterialCostExempt =
      typeof item.materialCostExempt === "boolean"
        ? item.materialCostExempt
        : typeof ds?.materialCostExempt === "boolean"
          ? ds.materialCostExempt
          : partKind === "SUB_ASSEMBLY";

    const forceExcluded =
      partKind === "SUB_ASSEMBLY" || isConsumableOrHardware || isMonolithicChildPiece;
    const sheetNestable = forceExcluded ? false : rawSheetNestable;
    const materialCostExempt = forceExcluded ? true : rawMaterialCostExempt;

    const materialRole = normalizeMaterialRole(
      readString(item.materialRole) ?? readString(ds?.materialRole),
    );
    const materialId = inferMaterialIdFromCuttingItem(item, ds);
    const materialType = resolveMaterialDisplayType(materialId, item.materialType);
    const thicknessMm =
      readPositiveNumber(item.thicknessMm) ??
      readPositiveNumber(ds?.thicknessMm) ??
      16;
    const quantity = Math.max(1, Math.trunc(Number(item.quantity ?? 1)));

    const dsFinished = ds && isRecord(ds.finishedDims) ? ds.finishedDims : null;
    const dsCut = ds && isRecord(ds.cutDims) ? ds.cutDims : null;
    const cutWidthMm = readPositiveNumber(dsCut?.widthMm) ?? Number(item.widthMm);
    const cutLengthMm = readPositiveNumber(dsCut?.heightMm) ?? Number(item.lengthMm);
    const finishedWidthMm =
      readPositiveNumber(dsFinished?.widthMm) ?? cutWidthMm;
    const finishedLengthMm =
      readPositiveNumber(dsFinished?.heightMm) ?? cutLengthMm;

    const grainDirection = normalizeEngineGrainDirection(
      readString(item.grainDirection) ?? readString(ds?.grainDirection),
    );
    const edgeBandsMm = extractEdgeBandsFromCuttingItem(item, ds);
    const explicitRequiresCnc =
      item.requiresCnc ??
      item.isCnc ??
      (typeof ds?.requiresCnc === "boolean" ? ds.requiresCnc : undefined);
    const routeInfo = extractStationsFromCuttingItem(
      item,
      ds,
      options.orderCustomRoute,
      explicitRequiresCnc ?? undefined,
    );

    const dsCncOps = Array.isArray(ds?.cncOps)
      ? (ds.cncOps.filter(isRecord) as Record<string, unknown>[])
      : Array.isArray(ds?.ops)
        ? (ds.ops.filter(isRecord) as Record<string, unknown>[])
        : [];
    const cncOps = item.cncOps?.length ? item.cncOps : dsCncOps;

    const pieceIndices = Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
      ? item.pieceStatuses.map((ps, pIdx) =>
          typeof ps?.index === "number" && Number.isSafeInteger(ps.index) && ps.index > 0
            ? ps.index
            : pIdx + 1,
        )
      : undefined;

    const pieceStatuses: RawPartItem["pieceStatuses"] = Array.isArray(item.pieceStatuses)
      ? item.pieceStatuses.map((ps, pIdx) => ({
          index:
            typeof ps?.index === "number" && Number.isSafeInteger(ps.index)
              ? ps.index
              : pIdx + 1,
          pieceBarcode: ps?.pieceBarcode ?? null,
          currentStationCode: ps?.currentStationCode ?? null,
          completedStations: Array.isArray(ps?.completedStations)
            ? [...ps.completedStations]
            : null,
          status: ps?.status ?? null,
        }))
      : null;

    const staveMeta =
      ds && isRecord(ds.staveMeta)
        ? (ds.staveMeta as unknown as SegmentedStaveSpec)
        : undefined;
    const seamPartitionMeta =
      ds && isRecord(ds.seamPartitionMeta)
        ? (ds.seamPartitionMeta as unknown as CanonicalBomItem["seamPartitionMeta"])
        : undefined;
    const polygonEdgeSpecs =
      ds && Array.isArray(ds.polygonEdgeSpecs)
        ? (ds.polygonEdgeSpecs as unknown as CanonicalBomItem["polygonEdgeSpecs"])
        : undefined;
    const totalEdgeBandLengthMm = ds ? readPositiveNumber(ds.totalEdgeBandLengthMm) : undefined;
    const allowOffcut =
      ds && typeof ds.allowOffcut === "boolean" ? ds.allowOffcut : undefined;
    const rawPlateKind = ds ? readString(ds.plateKind) : undefined;
    const plateKind = (
      rawPlateKind === "TOP_CAP" || rawPlateKind === "BOTTOM_CAP" || rawPlateKind === "BULKHEAD"
        ? rawPlateKind
        : undefined
    ) as CanonicalBomItem["plateKind"] | undefined;
    const finish = ds ? (readString(ds.finish) as CanonicalBomItem["finish"]) : undefined;

    return buildStudioRawPartItem({
      studioRowId,
      partId: rawPartId,
      partKey,
      partName: item.partName,
      partKind,
      materialRole,
      sheetNestable,
      materialCostExempt,
      cutWidthMm,
      cutLengthMm,
      finishedWidthMm,
      finishedLengthMm,
      thicknessMm,
      quantity,
      materialId,
      materialType,
      grainDirection,
      edgeBandsMm: Object.keys(edgeBandsMm).length > 0 ? edgeBandsMm : undefined,
      stationCodes: routeInfo.stationCodes,
      workflowStepOverrides: routeInfo.workflowStepOverrides,
      route: routeInfo.route,
      preserveExplicitOrder: routeInfo.preserveExplicitOrder,
      requiresCnc: explicitRequiresCnc ?? undefined,
      hasMiter45:
        item.hasMiter45 ??
        (typeof ds?.hasMiter45 === "boolean" ? ds.hasMiter45 : undefined),
      cncOps,
      pieceIndices,
      pieceBarcodes: item.pieceBarcodes ?? undefined,
      pieceStatuses,
      completedStations: item.completedStations ?? undefined,
      barcode: readString(item.barcode),
      notes: readString(item.notes),
      bomKind,
      assemblyGroupId,
      integrityMode,
      miterTiming,
      blankId,
      parentBlankId,
      splitStage,
      consumableMeta,
      accessoryMeta,
      staveMeta,
      seamPartitionMeta,
      polygonEdgeSpecs,
      totalEdgeBandLengthMm,
      allowOffcut,
      plateKind,
      finish,
    });
  });

  return buildAdaptationResult(allRawParts);
}

export function cuttingListItemsToRawParts(
  items: readonly CuttingListItemLike[],
  options: CuttingListAdapterOptions = {},
): StudioRawPartItem[] {
  const result = adaptCuttingListItemsForNesting(items, options);
  return options.includeNonNestable === false
    ? result.nestableRawParts
    : result.allRawParts;
}
