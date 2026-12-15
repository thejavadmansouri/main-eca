/**
 * قرارداد نقشه برش قفل‌شده (Locked Single Cutting Map v1)
 * تضمین همگام‌سازی یکپارچه نقشه برش میان گام ۲ ویزارد، استودیو ۳D، مودال Kardo AI و تبلت برش (SAW).
 */

import type {
  CuttingStep,
  FirstCutDirection,
  MaterialNestingGroup,
  MultiMaterialNestingResult,
  NestingOptions,
  OptimizationGoal,
  PlacedPart,
  Rect,
  SawMode,
  SearchMode,
  SheetExclusionZone,
  SheetResult,
  StockOffcutInput,
} from "@/components/wood/test-blum/nesting-engine";
import type { SawOptimizerState } from "@/components/wood/test-blum/SawOptimizerToolbar";
import type { WorkflowStep } from "@/components/wood/test-blum/workflow-generator";
import { buildDeterministicMaterialKey } from "@/components/wood/station-tablet/material-key";

export type LockedRotationMode = "smart" | "free" | "lock";

function normalizeRotationMode(
  mode: unknown,
  fallback: LockedRotationMode = "smart",
): LockedRotationMode {
  if (mode === "smart" || mode === "free" || mode === "lock") return mode;
  if (mode === "always") return "free";
  if (mode === "never") return "lock";
  return fallback;
}

function normalizeSawMode(mode: unknown, fallback: SawMode = "panel_saw"): SawMode {
  if (mode === "panel_saw" || mode === "track_saw") return mode;
  return fallback;
}

export interface LockedNestingPlanSawState {
  kerfMm?: number;
  kerf?: number;
  trimMm?: number;
  trim?: number;
  sheetWidthMm?: number;
  sheetWidth?: number;
  sheetHeightMm?: number;
  sheetHeight?: number;
  rotationMode?: LockedRotationMode | "always" | "never";
  searchMode?: SearchMode;
  firstCutDirection?: FirstCutDirection;
  sawMode?: SawMode | string;
  maxStages?: number;
  minimizeRotation?: boolean;
  goal?: OptimizationGoal;
  sheetPrice?: number;
  cutCostPerCut?: number;
  deductPvc?: boolean;
  useOffcutsFirst?: boolean;
  exclusionZones?: SheetExclusionZone[];
}

export interface LockedNestingPlanSheetPlacement {
  id?: string;
  baseId?: string;
  partId?: string;
  pieceIndex?: number;
  name?: string;
  partName?: string;
  width: number;
  height: number;
  finishedWidth?: number;
  finishedHeight?: number;
  thickness?: number;
  materialId?: string;
  material?: string;
  x: number;
  y: number;
  rotated?: boolean;
  color?: string;
  allowRotation?: boolean;
  notes?: string;
  edges?: unknown;
  miter?: string;
  liner?: string;
  steelStrip?: string;
  isDoor?: boolean;
  isCnc?: boolean;
  barcode?: string;
  workflow?: WorkflowStep[];
  designSnapshot?: unknown;
}

export interface LockedNestingPlanSheet {
  sheetNumber?: number | string;
  materialId?: string;
  materialName?: string;
  materialLabel?: string;
  thicknessMm?: number;
  isOffcut?: boolean;
  offcutId?: string;
  offcutBarcode?: string;
  shelfLocation?: string | null;
  width: number;
  height: number;
  widthMm?: number;
  heightMm?: number;
  usableWidth?: number;
  usableHeight?: number;
  kerf?: number;
  trim?: number;
  parts: LockedNestingPlanSheetPlacement[];
  offcuts?: Rect[];
  reusableOffcuts?: Rect[];
  exclusionZones?: SheetExclusionZone[];
  cuttingSequence?: CuttingStep[];
  cutCount?: number;
  cutLengthMeters?: number;
  maxCuttingStage?: number;
  usedArea?: number;
  totalArea?: number;
  usableArea?: number;
  efficiency?: number;
  unusableArea?: number;
}

export interface LockedNestingPlanV1 {
  version: 1;
  lockedAt: string;
  source: "step2_nesting" | "studio_3d" | "kardo_ai_studio" | string;
  sawState?: LockedNestingPlanSawState;
  result?: MultiMaterialNestingResult | null;
  sheets?: LockedNestingPlanSheet[];
}

export function sawOptimizerStateToLockedSawState(
  saw: SawOptimizerState,
): LockedNestingPlanSawState {
  return {
    kerfMm: saw.kerf,
    kerf: saw.kerf,
    trimMm: saw.trim,
    trim: saw.trim,
    sheetWidthMm: saw.sheetWidth,
    sheetWidth: saw.sheetWidth,
    sheetHeightMm: saw.sheetHeight,
    sheetHeight: saw.sheetHeight,
    rotationMode: saw.rotationMode,
    searchMode: saw.searchMode,
    firstCutDirection: saw.firstCutDirection,
    sawMode: saw.sawMode,
    maxStages: saw.maxStages,
    minimizeRotation: saw.minimizeRotation,
    goal: saw.goal,
    sheetPrice: saw.sheetPrice,
    cutCostPerCut: saw.cutCostPerCut,
    deductPvc: saw.deductPvc,
    useOffcutsFirst: saw.useOffcutsFirst,
    exclusionZones: saw.exclusionZones ?? [],
  };
}

export function buildLockedNestingPlan(params: {
  source: LockedNestingPlanV1["source"];
  sawState?: SawOptimizerState | LockedNestingPlanSawState | null;
  result?: MultiMaterialNestingResult | null;
  sheets?: LockedNestingPlanSheet[];
  lockedAt?: string;
}): LockedNestingPlanV1 {
  const rawSaw = params.sawState;
  const normalizedSawState: LockedNestingPlanSawState | undefined = rawSaw
    ? {
        kerfMm: (rawSaw as LockedNestingPlanSawState).kerfMm ?? rawSaw.kerf ?? 4,
        kerf: rawSaw.kerf ?? (rawSaw as LockedNestingPlanSawState).kerfMm ?? 4,
        trimMm: (rawSaw as LockedNestingPlanSawState).trimMm ?? rawSaw.trim ?? 10,
        trim: rawSaw.trim ?? (rawSaw as LockedNestingPlanSawState).trimMm ?? 10,
        sheetWidthMm:
          (rawSaw as LockedNestingPlanSawState).sheetWidthMm ?? rawSaw.sheetWidth,
        sheetWidth:
          rawSaw.sheetWidth ?? (rawSaw as LockedNestingPlanSawState).sheetWidthMm,
        sheetHeightMm:
          (rawSaw as LockedNestingPlanSawState).sheetHeightMm ?? rawSaw.sheetHeight,
        sheetHeight:
          rawSaw.sheetHeight ?? (rawSaw as LockedNestingPlanSawState).sheetHeightMm,
        rotationMode: normalizeRotationMode(rawSaw.rotationMode, "smart"),
        searchMode: rawSaw.searchMode ?? "balanced",
        firstCutDirection: rawSaw.firstCutDirection ?? "auto",
        sawMode: normalizeSawMode(rawSaw.sawMode, "panel_saw"),
        maxStages: rawSaw.maxStages,
        minimizeRotation: rawSaw.minimizeRotation ?? false,
        goal: rawSaw.goal ?? "min_waste",
        sheetPrice: rawSaw.sheetPrice ?? 1_000_000,
        cutCostPerCut: rawSaw.cutCostPerCut ?? 10_000,
        deductPvc: rawSaw.deductPvc ?? true,
        useOffcutsFirst: rawSaw.useOffcutsFirst ?? true,
        exclusionZones: Array.isArray(rawSaw.exclusionZones)
          ? rawSaw.exclusionZones
          : [],
      }
    : undefined;

  return {
    version: 1,
    lockedAt: params.lockedAt || new Date().toISOString(),
    source: params.source,
    ...(normalizedSawState ? { sawState: normalizedSawState } : {}),
    ...(params.result ? { result: params.result } : {}),
    ...(params.sheets && params.sheets.length > 0 ? { sheets: params.sheets } : {}),
  };
}

export function extractLockedNestingPlan(
  orderLike: { initialMaterials?: any } | null | undefined,
): LockedNestingPlanV1 | null {
  const plan = orderLike?.initialMaterials?.lockedNestingPlan;
  if (!plan || typeof plan !== "object") return null;
  if (plan.version !== 1) return null;
  return plan as LockedNestingPlanV1;
}

export function lockedSawStateToSawOptimizerState(
  saw: LockedNestingPlanSawState | null | undefined,
  fallback: SawOptimizerState,
): SawOptimizerState {
  if (!saw) return fallback;
  return {
    ...fallback,
    sheetWidth: saw.sheetWidthMm ?? saw.sheetWidth ?? fallback.sheetWidth,
    sheetHeight: saw.sheetHeightMm ?? saw.sheetHeight ?? fallback.sheetHeight,
    kerf: saw.kerfMm ?? saw.kerf ?? fallback.kerf,
    trim: saw.trimMm ?? saw.trim ?? fallback.trim,
    deductPvc: saw.deductPvc ?? fallback.deductPvc,
    rotationMode: normalizeRotationMode(saw.rotationMode, fallback.rotationMode),
    searchMode: saw.searchMode ?? fallback.searchMode,
    firstCutDirection: saw.firstCutDirection ?? fallback.firstCutDirection,
    sawMode: normalizeSawMode(saw.sawMode, fallback.sawMode),
    maxStages: saw.maxStages ?? fallback.maxStages,
    minimizeRotation: saw.minimizeRotation ?? fallback.minimizeRotation,
    goal: saw.goal ?? fallback.goal,
    sheetPrice: saw.sheetPrice ?? fallback.sheetPrice,
    cutCostPerCut: saw.cutCostPerCut ?? fallback.cutCostPerCut,
    useOffcutsFirst: saw.useOffcutsFirst ?? fallback.useOffcutsFirst,
    exclusionZones: Array.isArray(saw.exclusionZones)
      ? saw.exclusionZones
      : fallback.exclusionZones,
  };
}

export function lockedSawStateToNestingOptions(
  saw: LockedNestingPlanSawState | null | undefined,
  availableOffcuts?: StockOffcutInput[],
): NestingOptions {
  return {
    sheetWidth: saw?.sheetWidthMm ?? saw?.sheetWidth,
    sheetHeight: saw?.sheetHeightMm ?? saw?.sheetHeight,
    kerf: saw?.kerfMm ?? saw?.kerf ?? 4,
    trim: saw?.trimMm ?? saw?.trim ?? 10,
    deductPvc: saw?.deductPvc ?? true,
    rotationMode: normalizeRotationMode(saw?.rotationMode, "smart"),
    searchMode: saw?.searchMode ?? "balanced",
    firstCutDirection: saw?.firstCutDirection ?? "auto",
    sawMode: normalizeSawMode(saw?.sawMode, "panel_saw"),
    maxStages: saw?.maxStages,
    minimizeRotation: saw?.minimizeRotation ?? false,
    goal: saw?.goal ?? "min_waste",
    sheetPrice: saw?.sheetPrice ?? 1_000_000,
    cutCostPerCut: saw?.cutCostPerCut ?? 10_000,
    useOffcutsFirst: saw?.useOffcutsFirst ?? true,
    ...(availableOffcuts ? { availableOffcuts } : {}),
    exclusionZones: Array.isArray(saw?.exclusionZones) ? saw.exclusionZones : [],
  };
}

function normalizeStationToken(code: unknown): string {
  const clean = String(code ?? "").trim().toUpperCase();
  if (clean === "CUTTING") return "SAW";
  return clean;
}

/**
 * نرمال‌سازی کلید پایدار قطعه (`partIdKey` / `baseId`) جهت تطبیق یکتا میان
 * نقشهٔ پیش‌نویس (`draft-order/<unit>/<part>`) و ردیف ثبت‌شده در دیتابیس (`<orderId>/<unit>/<part>`).
 */
export function normalizePartIdKey(raw: unknown): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const slashIdx = value.indexOf("/");
  if (slashIdx > 0 && slashIdx < value.length - 1) {
    const prefix = value.slice(0, slashIdx);
    const rest = value.slice(slashIdx + 1);
    const isOrderScopePrefix =
      prefix === "draft-order" ||
      prefix === "draft" ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(prefix) ||
      /^ord[_-]/i.test(prefix);
    if (isOrderScopePrefix && rest) {
      return rest;
    }
  }
  return value;
}

/**
 * تشخیص شناسه‌های پیش‌نویس یا ساختگی که هرگز نباید به‌عنوان `partId` واقعی به API ارسال شوند.
 */
export function isDraftOrSyntheticPartId(raw: unknown): boolean {
  const value = String(raw ?? "").trim();
  if (!value) return true;
  return (
    value.startsWith("draft-order/") ||
    value.startsWith("draft/") ||
    value.startsWith("locked-s")
  );
}

function isPieceStatusPastSaw(ps: any): boolean {
  if (!ps || typeof ps !== "object") return false;
  const cur = normalizeStationToken(ps.currentStationCode);
  // اگر قطعه همین الان در ایستگاه SAW حضور دارد (حتی پس از برگشت/دوباره‌کاری)، از SAW عبور نکرده است
  if (cur === "SAW") return false;
  const completed = Array.isArray(ps.completedStations)
    ? ps.completedStations.map(normalizeStationToken)
    : [];
  if (completed.includes("SAW")) return true;
  if (cur && cur !== "SAW") return true;
  return false;
}

function isCuttingItemAllPastSaw(item: any): boolean {
  if (!item || typeof item !== "object") return false;
  if (Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0) {
    return item.pieceStatuses.every(isPieceStatusPastSaw);
  }
  const cur = normalizeStationToken(item.currentStationCode);
  if (cur === "SAW") return false;
  const completed = Array.isArray(item.completedStations)
    ? item.completedStations.map(normalizeStationToken)
    : [];
  if (completed.includes("SAW")) return true;
  if (cur && cur !== "SAW") return true;
  return false;
}

function getCuttingItemCapacity(item: any): number {
  const qty = Number(item?.quantity);
  const statusesLen = Array.isArray(item?.pieceStatuses) ? item.pieceStatuses.length : 0;
  const barcodesLen = Array.isArray(item?.pieceBarcodes) ? item.pieceBarcodes.length : 0;
  return Math.max(1, Number.isFinite(qty) && qty > 0 ? qty : 0, statusesLen, barcodesLen);
}

function matchesPlacedPartByDimensions(it: any, part: PlacedPart): boolean {
  if (!it?.partName || !part?.name) return false;
  if (String(it.partName).trim() !== String(part.name).trim()) return false;
  return (
    (Math.abs(Number(it.widthMm) - part.finishedWidth) <= 5 &&
      Math.abs(Number(it.lengthMm) - part.finishedHeight) <= 5) ||
    (Math.abs(Number(it.lengthMm) - part.finishedWidth) <= 5 &&
      Math.abs(Number(it.widthMm) - part.finishedHeight) <= 5)
  );
}

function extractPlacedPartIdentityKeys(part: PlacedPart): {
  rawKeys: Set<string>;
  normalizedKeys: Set<string>;
  hasStructuredKey: boolean;
} {
  const rawKeys = new Set<string>();
  const normalizedKeys = new Set<string>();
  const partAny = part as any;

  const pushKey = (raw: unknown) => {
    const str = String(raw ?? "").trim();
    if (!str) return;
    rawKeys.add(str);
    const norm = normalizePartIdKey(str);
    if (norm) normalizedKeys.add(norm);
  };

  pushKey(part.baseId);
  pushKey(partAny.partIdKey);
  pushKey(partAny.designSnapshot?.partIdKey);

  const rawId = String(part.id ?? "").trim();
  if (rawId) {
    pushKey(rawId);
    const explicitIdx = Number(part.pieceIndex);
    if (Number.isInteger(explicitIdx) && explicitIdx >= 1) {
      const suffix = `-${explicitIdx}`;
      if (rawId.endsWith(suffix) && rawId.length > suffix.length) {
        pushKey(rawId.slice(0, -suffix.length));
      }
    } else {
      const stripped = rawId.replace(/-\d+$/, "");
      if (stripped && stripped !== rawId) {
        pushKey(stripped);
      }
    }
  }

  let hasStructuredKey = false;
  for (const key of rawKeys) {
    if (key.includes("/")) {
      hasStructuredKey = true;
      break;
    }
  }

  return { rawKeys, normalizedKeys, hasStructuredKey };
}

function extractCuttingItemIdentityKeys(it: any): {
  rawKeys: Set<string>;
  normalizedKeys: Set<string>;
} {
  const rawKeys = new Set<string>();
  const normalizedKeys = new Set<string>();

  const pushKey = (raw: unknown) => {
    const str = String(raw ?? "").trim();
    if (!str) return;
    rawKeys.add(str);
    const norm = normalizePartIdKey(str);
    if (norm) normalizedKeys.add(norm);
  };

  pushKey(it?.partIdKey);
  pushKey(it?.designSnapshot?.partIdKey);
  return { rawKeys, normalizedKeys };
}

function matchesPlacedPartByPartIdKey(
  it: any,
  partKeys: { rawKeys: Set<string>; normalizedKeys: Set<string> },
): boolean {
  if (partKeys.rawKeys.size === 0 && partKeys.normalizedKeys.size === 0) return false;
  const itemKeys = extractCuttingItemIdentityKeys(it);
  for (const k of itemKeys.rawKeys) {
    if (partKeys.rawKeys.has(k)) return true;
  }
  for (const k of itemKeys.normalizedKeys) {
    if (partKeys.normalizedKeys.has(k)) return true;
  }
  return false;
}

function matchesPlacedPartByBarcode(it: any, part: PlacedPart): boolean {
  if (!part.barcode) return false;
  if (it.barcode && it.barcode === part.barcode) return true;
  if (Array.isArray(it.pieceBarcodes) && it.pieceBarcodes.includes(part.barcode)) return true;
  if (
    Array.isArray(it.pieceStatuses) &&
    it.pieceStatuses.some((ps: any) => ps?.pieceBarcode === part.barcode)
  ) {
    return true;
  }
  return false;
}

interface ActivePieceEntry {
  item: any;
  activePieceIndices: Set<number> | null;
}

function buildActivePieceLookup(cuttingItems: any[]): Map<string, ActivePieceEntry> {
  const lookup = new Map<string, ActivePieceEntry>();
  cuttingItems.forEach((it, idx) => {
    if (!it || typeof it !== "object") return;
    const key = String(
      it.id || `${it.partName ?? "part"}|${it.widthMm ?? 0}x${it.lengthMm ?? 0}|${idx}`,
    );
    if (Array.isArray(it.pieceStatuses) && it.pieceStatuses.length > 0) {
      const indices = new Set<number>();
      for (const ps of it.pieceStatuses) {
        const pieceIdx = Number(ps?.index);
        if (Number.isInteger(pieceIdx) && pieceIdx >= 1 && !isPieceStatusPastSaw(ps)) {
          indices.add(pieceIdx);
        }
      }
      lookup.set(key, { item: it, activePieceIndices: indices });
    } else if (!isCuttingItemAllPastSaw(it)) {
      lookup.set(key, { item: it, activePieceIndices: null });
    } else {
      lookup.set(key, { item: it, activePieceIndices: new Set<number>() });
    }
  });
  return lookup;
}

interface HydrationState {
  consumedCursor: Map<string, number>;
  usedIndices: Map<string, Set<number>>;
}

function createHydrationState(): HydrationState {
  return {
    consumedCursor: new Map<string, number>(),
    usedIndices: new Map<string, Set<number>>(),
  };
}

function hydratePlacedPartWithCuttingItems(
  part: PlacedPart,
  catalogItems: any[],
  activeLookup: Map<string, ActivePieceEntry> | null,
  state?: HydrationState,
  includeCompletedPieces = false,
): PlacedPart | null {
  if (!Array.isArray(catalogItems) || catalogItems.length === 0) return null;

  const hydration = state ?? createHydrationState();

  const itemKey = (it: any, idx: number) =>
    String(it?.id || `${it?.partName ?? "part"}|${it?.widthMm ?? 0}x${it?.lengthMm ?? 0}|${idx}`);

  const hasRemainingCapacity = (it: any, idx: number) => {
    const key = itemKey(it, idx);
    const used = hydration.usedIndices.get(key)?.size ?? 0;
    return used < getCuttingItemCapacity(it);
  };

  const findCandidate = (predicate: (it: any, idx: number) => boolean) => {
    const idx = catalogItems.findIndex((it, i) => predicate(it, i));
    return idx >= 0 ? { item: catalogItems[idx], key: itemKey(catalogItems[idx], idx) } : null;
  };

  const partKeys = extractPlacedPartIdentityKeys(part);
  const catalogHasPartIdKeys = catalogItems.some(
    (it) => Boolean(it?.partIdKey || it?.designSnapshot?.partIdKey),
  );

  // اولویت ۱: تطبیق دقیق شناسه دیتابیس (id)
  let matchedCandidate =
    findCandidate(
      (it, idx) =>
        hasRemainingCapacity(it, idx) &&
        Boolean(it.id && (it.id === part.baseId || it.id === part.id)),
    ) ||
    // اولویت ۲: تطبیق دقیق کلید پایدار قطعه (partIdKey با حذف پیشوند draft-order/ یا <orderId>/)
    findCandidate(
      (it, idx) => hasRemainingCapacity(it, idx) && matchesPlacedPartByPartIdKey(it, partKeys),
    ) ||
    // اولویت ۳: تطبیق دقیق بارکد قطعه
    findCandidate(
      (it, idx) => hasRemainingCapacity(it, idx) && matchesPlacedPartByBarcode(it, part),
    );

  // اولویت ۴ (صرفاً برای نقشه‌های قدیمی بدون partIdKey):
  // اگر چند ردیف مختلف با نام و ابعاد یکسان وجود دارد، در حالت عملیاتی (SAW) هرگز حدس نمی‌زنیم.
  if (!matchedCandidate && !(partKeys.hasStructuredKey && catalogHasPartIdKeys)) {
    const dimMatches = catalogItems
      .map((it, idx) => ({ item: it, idx, key: itemKey(it, idx) }))
      .filter(({ item }) => matchesPlacedPartByDimensions(item, part));

    if (dimMatches.length === 1) {
      const only = dimMatches[0]!;
      if (hasRemainingCapacity(only.item, only.idx)) {
        matchedCandidate = { item: only.item, key: only.key };
      }
    } else if (includeCompletedPieces && dimMatches.length > 1) {
      const firstAvailable = dimMatches.find(({ item, idx }) => hasRemainingCapacity(item, idx));
      if (firstAvailable) {
        matchedCandidate = { item: firstAvailable.item, key: firstAvailable.key };
      }
    }
  }

  // اگر هیچ ردیف معتبری پیدا نشد، هرگز قطعهٔ خام با شناسه draft-order برنگردان!
  if (!matchedCandidate) return null;

  const { item: matched, key: matchedKey } = matchedCandidate;
  const usedSet = hydration.usedIndices.get(matchedKey) ?? new Set<number>();
  hydration.usedIndices.set(matchedKey, usedSet);

  const capacity = getCuttingItemCapacity(matched);
  const rawExplicitIdx = Number(part.pieceIndex);
  let resolvedPieceIndex: number;

  if (
    Number.isInteger(rawExplicitIdx) &&
    rawExplicitIdx >= 1 &&
    !usedSet.has(rawExplicitIdx) &&
    rawExplicitIdx <= capacity
  ) {
    resolvedPieceIndex = rawExplicitIdx;
  } else {
    let cursor = (hydration.consumedCursor.get(matchedKey) ?? 0) + 1;
    while (usedSet.has(cursor)) {
      cursor += 1;
    }
    resolvedPieceIndex = cursor;
  }

  if (resolvedPieceIndex > capacity) {
    return null;
  }

  usedSet.add(resolvedPieceIndex);
  hydration.consumedCursor.set(
    matchedKey,
    Math.max(hydration.consumedCursor.get(matchedKey) ?? 0, resolvedPieceIndex),
  );

  // بررسی مجاز بودن عملیات در ایستگاه فعلی (SAW) بر اساس cuttingListItems
  const activeEntry = activeLookup ? activeLookup.get(matchedKey) : undefined;
  if (!includeCompletedPieces) {
    if (activeLookup) {
      if (!activeEntry) {
        return null;
      }
      if (
        activeEntry.activePieceIndices !== null &&
        !activeEntry.activePieceIndices.has(resolvedPieceIndex)
      ) {
        return null;
      }
    }
    if (isCuttingItemAllPastSaw(activeEntry?.item ?? matched)) {
      return null;
    }
  }

  const effectiveItem = activeEntry?.item ?? matched;
  const catalogPieceStatuses: any[] = Array.isArray(matched.pieceStatuses)
    ? matched.pieceStatuses
    : [];
  const activePieceStatuses: any[] = Array.isArray(effectiveItem.pieceStatuses)
    ? effectiveItem.pieceStatuses
    : [];
  const pieceStatus =
    activePieceStatuses.find((ps: any) => Number(ps.index) === resolvedPieceIndex) ??
    catalogPieceStatuses.find((ps: any) => Number(ps.index) === resolvedPieceIndex);

  if (!includeCompletedPieces && pieceStatus && isPieceStatusPastSaw(pieceStatus)) {
    return null;
  }
  if (
    !includeCompletedPieces &&
    !pieceStatus &&
    activePieceStatuses.length > 0 &&
    activePieceStatuses.length < capacity &&
    activePieceStatuses.every((ps: any) => !isPieceStatusPastSaw(ps))
  ) {
    return null;
  }

  const barcodeFromArray =
    Array.isArray(matched.pieceBarcodes) &&
    resolvedPieceIndex >= 1 &&
    resolvedPieceIndex <= matched.pieceBarcodes.length
      ? matched.pieceBarcodes[resolvedPieceIndex - 1]
      : undefined;

  const resolvedBarcode =
    pieceStatus?.pieceBarcode ||
    barcodeFromArray ||
    (resolvedPieceIndex === 1 ? matched.barcode || part.barcode : part.barcode || matched.barcode);

  return {
    ...part,
    id: matched.id ? `${matched.id}-${resolvedPieceIndex}` : part.id,
    baseId: matched.id || part.baseId,
    pieceIndex: resolvedPieceIndex,
    barcode: resolvedBarcode,
    designSnapshot: effectiveItem.designSnapshot ?? matched.designSnapshot ?? part.designSnapshot,
  };
}

export interface AdaptLockedPlanOptions {
  includeCompletedPieces?: boolean;
  /**
   * فهرست کامل قطعات سفارش (`order.sheetPlanItems`) برای شناسایی یکتای تمام جایگاه‌های نقشهٔ قفل‌شده،
   * در حالی که `cuttingItems` صرفاً قطعات مجاز به عملیات در ایستگاه فعلی را تعیین می‌کند.
   */
  catalogItems?: any[];
}

/**
 * تبدیل نقشه قفل‌شده (نتیجه کامل یا آرایه ورق‌های استودیوی ۳D) به فرمت MultiMaterialNestingResult
 * جهت نمایش دقیق بدون تغییر چیدمان در تبلت برش و مودال Kardo AI.
 */
export function adaptLockedPlanToNestingResult(
  plan: LockedNestingPlanV1 | null | undefined,
  cuttingItems?: any[],
  opts?: AdaptLockedPlanOptions,
): MultiMaterialNestingResult | null {
  if (!plan) return null;
  const includeCompletedPieces = Boolean(opts?.includeCompletedPieces);
  const hasItemsConstraint = Array.isArray(cuttingItems);
  const catalogItems =
    Array.isArray(opts?.catalogItems) && opts!.catalogItems!.length > 0
      ? opts!.catalogItems!
      : cuttingItems;

  // ۱. اگر نتیجه کامل MultiMaterialNestingResult قفل شده بود، با شناسهٔ واقعی قطعات هیدراته کن
  const hasFullMultiMaterialResult =
    Boolean(plan.result) &&
    Array.isArray(plan.result?.groups) &&
    plan.result!.groups.length > 0 &&
    plan.result!.groups.every(
      (grp: any) =>
        grp &&
        typeof grp.materialName === "string" &&
        typeof grp.totalSheetsCount === "number" &&
        Array.isArray(grp.sheets) &&
        grp.sheets.every((sh: any) => sh && Array.isArray(sh.parts)),
    );

  if (hasFullMultiMaterialResult && plan.result) {
    // حالت پیش‌نمایش بدون آیتم دیتابیسی (مثلاً قبل از ثبت سفارش در گام ۲)
    if (!hasItemsConstraint) {
      return plan.result;
    }
    // وقتی صف ایستگاه خالی است، هرگز قطعات خام با شناسه draft-order برنگردان
    if (!includeCompletedPieces && cuttingItems.length === 0) {
      const emptyGroups = plan.result.groups.map((grp) => ({
        ...grp,
        sheets: grp.sheets.map((sheet) => ({ ...sheet, parts: [] })),
        totalPartsCount: 0,
        placedPartsCount: 0,
      }));
      return {
        ...plan.result,
        groups: emptyGroups,
        grandTotalParts: 0,
      };
    }

    const activeLookup = buildActivePieceLookup(cuttingItems);
    const hydrationState = createHydrationState();
    const groups = plan.result.groups.map((grp) => {
      const sheets = grp.sheets.map((sheet) => ({
        ...sheet,
        parts: sheet.parts
          .map((part) =>
            hydratePlacedPartWithCuttingItems(
              part,
              catalogItems ?? cuttingItems,
              activeLookup,
              hydrationState,
              includeCompletedPieces,
            ),
          )
          .filter((part): part is PlacedPart => part !== null),
      }));
      const activePartsCount = sheets.reduce((s, sh) => s + sh.parts.length, 0);
      return {
        ...grp,
        sheets,
        totalPartsCount: activePartsCount,
        placedPartsCount: activePartsCount,
      };
    });
    const grandTotalParts = groups.reduce((s, g) => s + g.totalPartsCount, 0);
    return {
      ...plan.result,
      groups,
      grandTotalParts,
    };
  }

  // ۲. اگر آرایه sheets از استودیو ۳D (test blum) قفل شده بود، به گروه‌های استاندارد تبدیل کن
  if (Array.isArray(plan.sheets) && plan.sheets.length > 0) {
    const kerfDefault = plan.sawState?.kerfMm ?? plan.sawState?.kerf ?? 4;
    const trimDefault = plan.sawState?.trimMm ?? plan.sawState?.trim ?? 10;
    const activeLookup = hasItemsConstraint ? buildActivePieceLookup(cuttingItems) : null;
    const hydrationState = createHydrationState();

    const groupsMap = new Map<
      string,
      { materialId: string; materialName: string; sheets: SheetResult[] }
    >();

    plan.sheets.forEach((rawSheet, sheetIdx) => {
      const sheetAny = rawSheet as LockedNestingPlanSheet & {
        widthMm?: number;
        heightMm?: number;
        materialLabel?: string;
        placements?: LockedNestingPlanSheetPlacement[];
      };
      const rawParts = Array.isArray(rawSheet.parts)
        ? rawSheet.parts
        : Array.isArray(sheetAny.placements)
          ? sheetAny.placements
          : [];
      const firstPart = rawParts[0];
      const thickness = rawSheet.thicknessMm ?? firstPart?.thickness ?? 16;
      const matName =
        rawSheet.materialName ||
        sheetAny.materialLabel ||
        firstPart?.material ||
        `ورق ${thickness} میل`;
      const matId =
        rawSheet.materialId ||
        firstPart?.materialId ||
        buildDeterministicMaterialKey(matName, thickness);

      const width = Math.max(100, Number(rawSheet.width ?? sheetAny.widthMm) || 2440);
      const height = Math.max(100, Number(rawSheet.height ?? sheetAny.heightMm) || 1220);
      const trim = rawSheet.trim ?? trimDefault;
      const kerf = rawSheet.kerf ?? kerfDefault;
      const usableWidth = rawSheet.usableWidth ?? Math.max(10, width - trim * 2);
      const usableHeight = rawSheet.usableHeight ?? Math.max(10, height - trim * 2);
      const totalArea = rawSheet.totalArea ?? width * height;
      const usableArea = rawSheet.usableArea ?? usableWidth * usableHeight;

      const placedParts: PlacedPart[] =
        hasItemsConstraint && !includeCompletedPieces && cuttingItems.length === 0
          ? []
          : rawParts
              .map((p, pIdx) => {
                const pw = Math.max(1, Number(p.width) || 100);
                const ph = Math.max(1, Number(p.height) || 100);
                const base: PlacedPart = {
                  id: p.id || `locked-s${sheetIdx + 1}-p${pIdx + 1}`,
                  baseId: p.baseId || p.partId || p.id || `locked-s${sheetIdx + 1}-p${pIdx + 1}`,
                  pieceIndex: Number(p.pieceIndex) || 0,
                  name: p.name || p.partName || `قطعه ${pIdx + 1}`,
                  width: pw,
                  height: ph,
                  finishedWidth: Number(p.finishedWidth) || pw,
                  finishedHeight: Number(p.finishedHeight) || ph,
                  thickness: Number(p.thickness) || thickness,
                  materialId: p.materialId || matId,
                  material: p.material || matName,
                  x: Number(p.x) || 0,
                  y: Number(p.y) || 0,
                  rotated: Boolean(p.rotated),
                  color: p.color || "#0284c7",
                  allowRotation: p.allowRotation !== false,
                  notes: p.notes,
                  edges: p.edges,
                  miter: p.miter,
                  liner: p.liner,
                  steelStrip: p.steelStrip,
                  isDoor: p.isDoor,
                  isCnc: p.isCnc,
                  workflow: p.workflow,
                  designSnapshot: p.designSnapshot,
                  barcode: p.barcode,
                };
                if (!hasItemsConstraint) {
                  return !base.pieceIndex || base.pieceIndex < 1
                    ? { ...base, pieceIndex: 1 }
                    : base;
                }
                const hydrated = hydratePlacedPartWithCuttingItems(
                  base,
                  catalogItems ?? cuttingItems,
                  activeLookup,
                  hydrationState,
                  includeCompletedPieces,
                );
                if (!hydrated) return null;
                if (!hydrated.pieceIndex || hydrated.pieceIndex < 1) {
                  return { ...hydrated, pieceIndex: 1 };
                }
                return hydrated;
              })
              .filter((part): part is PlacedPart => part !== null);

      const usedArea =
        rawSheet.usedArea ??
        placedParts.reduce((acc, part) => acc + part.width * part.height, 0);
      const efficiency =
        rawSheet.efficiency ??
        (usableArea > 0 ? Math.min(100, Math.round((usedArea / usableArea) * 1000) / 10) : 0);
      const unusableArea = rawSheet.unusableArea ?? Math.max(0, usableArea - usedArea);

      const sheetResult: SheetResult = {
        sheetNumber: rawSheet.sheetNumber ?? sheetIdx + 1,
        isOffcut: rawSheet.isOffcut,
        offcutId: rawSheet.offcutId,
        offcutBarcode: rawSheet.offcutBarcode,
        shelfLocation: rawSheet.shelfLocation,
        width,
        height,
        usableWidth,
        usableHeight,
        kerf,
        trim,
        parts: placedParts,
        offcuts: rawSheet.offcuts ?? [],
        reusableOffcuts: rawSheet.reusableOffcuts ?? [],
        exclusionZones: rawSheet.exclusionZones,
        cuttingSequence: rawSheet.cuttingSequence,
        cutCount: rawSheet.cutCount ?? 0,
        cutLengthMeters: rawSheet.cutLengthMeters ?? 0,
        maxCuttingStage: rawSheet.maxCuttingStage,
        usedArea,
        totalArea,
        usableArea,
        efficiency,
        unusableArea,
      };

      const existing = groupsMap.get(matId);
      if (existing) {
        existing.sheets.push(sheetResult);
      } else {
        groupsMap.set(matId, {
          materialId: matId,
          materialName: matName,
          sheets: [sheetResult],
        });
      }
    });

    const groups: MaterialNestingGroup[] = Array.from(groupsMap.entries()).map(
      ([groupKey, grp]) => {
        const totalParts = grp.sheets.reduce((s, sh) => s + sh.parts.length, 0);
        const totalAreaMm2 = grp.sheets.reduce((s, sh) => s + sh.totalArea, 0);
        const usedAreaMm2 = grp.sheets.reduce((s, sh) => s + sh.usedArea, 0);
        const usableAreaMm2 = grp.sheets.reduce((s, sh) => s + sh.usableArea, 0);
        const reusedSheets = grp.sheets.filter((sh) => sh.isOffcut);
        const newSheets = grp.sheets.filter((sh) => !sh.isOffcut);
        const reusedOffcutsAreaM2 =
          Math.round(
            (reusedSheets.reduce((s, sh) => s + sh.totalArea, 0) / 1_000_000) * 100,
          ) / 100;
        const totalCutsCount = grp.sheets.reduce((s, sh) => s + (sh.cutCount ?? 0), 0);
        const totalCutLengthMeters =
          Math.round(
            grp.sheets.reduce((s, sh) => s + (sh.cutLengthMeters ?? 0), 0) * 10,
          ) / 10;
        const reusableOffcutsAreaM2 =
          Math.round(
            (grp.sheets.reduce(
              (s, sh) =>
                s +
                (sh.reusableOffcuts ?? []).reduce((a, r) => a + r.width * r.height, 0),
              0,
            ) /
              1_000_000) *
              100,
          ) / 100;

        return {
          groupKey,
          materialId: grp.materialId,
          materialName: grp.materialName,
          sheets: grp.sheets,
          unplacedParts: [],
          totalPartsCount: totalParts,
          placedPartsCount: totalParts,
          totalSheetsCount: grp.sheets.length,
          newSheetsCount: newSheets.length,
          reusedOffcutsCount: reusedSheets.length,
          reusedOffcutsAreaM2,
          reusedOffcutIds: reusedSheets
            .map((sh) => sh.offcutId)
            .filter((id): id is string => Boolean(id)),
          totalAreaM2: Math.round((totalAreaMm2 / 1_000_000) * 100) / 100,
          usedAreaM2: Math.round((usedAreaMm2 / 1_000_000) * 100) / 100,
          wasteAreaM2:
            Math.round(((totalAreaMm2 - usedAreaMm2) / 1_000_000) * 100) / 100,
          reusableOffcutsAreaM2,
          totalCutsCount,
          totalCutLengthMeters,
          averageEfficiency:
            usableAreaMm2 > 0
              ? Math.min(100, Math.round((usedAreaMm2 / usableAreaMm2) * 1000) / 10)
              : 0,
          candidateEvaluationsCount: 1,
        };
      },
    );

    const grandTotalSheets = groups.reduce((s, g) => s + g.totalSheetsCount, 0);
    const grandNewSheets = groups.reduce((s, g) => s + g.newSheetsCount, 0);
    const grandReusedOffcuts = groups.reduce((s, g) => s + g.reusedOffcutsCount, 0);
    const grandReusedOffcutsAreaM2 =
      Math.round(groups.reduce((s, g) => s + g.reusedOffcutsAreaM2, 0) * 100) / 100;
    const grandReusedOffcutIds = groups.flatMap((g) => g.reusedOffcutIds);
    const grandTotalParts = groups.reduce((s, g) => s + g.totalPartsCount, 0);
    const grandTotalAreaM2 =
      Math.round(groups.reduce((s, g) => s + g.totalAreaM2, 0) * 100) / 100;
    const grandUsedAreaM2 =
      Math.round(groups.reduce((s, g) => s + g.usedAreaM2, 0) * 100) / 100;
    const grandTotalCuts = groups.reduce((s, g) => s + g.totalCutsCount, 0);
    const grandTotalCutMeters =
      Math.round(groups.reduce((s, g) => s + g.totalCutLengthMeters, 0) * 10) / 10;
    const overallEfficiency =
      grandTotalAreaM2 > 0
        ? Math.min(100, Math.round((grandUsedAreaM2 / grandTotalAreaM2) * 1000) / 10)
        : 0;

    return {
      groups,
      grandTotalSheets,
      grandNewSheets,
      grandReusedOffcuts,
      grandReusedOffcutsAreaM2,
      grandReusedOffcutIds,
      grandEstimatedSavedSheets: grandReusedOffcuts,
      grandEstimatedSavings: 0,
      grandTotalParts,
      grandTotalAreaM2,
      grandUsedAreaM2,
      grandTotalCuts,
      grandTotalCutMeters,
      overallEfficiency,
      totalCandidatesEvaluated: 1,
    };
  }

  return null;
}
