import {
  applyEdgeDeduction,
  type PartEdgeConfig,
  type RawPartItem,
} from "@/components/wood/test-blum/edge-deduction";
import {
  MATERIALS_CATALOG,
  STANDARD_SHEETS,
  getMaterialById,
  normalizeMaterialId,
} from "@/components/wood/test-blum/materials";
import {
  optimizeMultiMaterial,
  type MultiMaterialNestingResult,
  type NestingOptions,
  type PlacedPart,
  type StockOffcutInput,
  type UnplacedPart,
} from "@/components/wood/test-blum/nesting-engine";
import { edgeBandValue } from "@/lib/design-library/imported";
import type { EdgeDetailSpec, PartCategory, ProductFamily } from "@/lib/design-library/types";
import {
  adaptLockedPlanToNestingResult,
  extractLockedNestingPlan,
  lockedSawStateToNestingOptions,
} from "@/lib/locked-nesting-plan";
import { convertToRawPart } from "@/lib/kardo-ai/kardo-ai-engine";

export interface NormalizedEdgeSide {
  banded: boolean;
  thicknessMm: number;
  rawLabel: string;
}

export interface NormalizedOrderPart {
  id: string;
  rowIndex: number;
  partName: string;
  materialName: string;
  materialId: string;
  thicknessMm: number;
  finishedLengthMm: number;
  finishedWidthMm: number;
  cutLengthMm: number;
  cutWidthMm: number;
  quantity: number;
  grain: "VERTICAL" | "HORIZONTAL" | "NONE";
  edges: {
    L1: NormalizedEdgeSide;
    L2: NormalizedEdgeSide;
    W1: NormalizedEdgeSide;
    W2: NormalizedEdgeSide;
  };
  lengthEdgeCount: 0 | 1 | 2;
  widthEdgeCount: 0 | 1 | 2;
  hasAnyEdge: boolean;
  hasBackGroove: boolean;
  hasMiter45: boolean;
  miterSideCount: 0 | 1 | 2;
  miterEdgeTagFa?: string;
  isDoor: boolean;
  isCnc: boolean;
  isBack: boolean;
  sheetNestable: boolean;
  partCategory?: PartCategory;
  studioRowId?: string;
  partKind?: string;
  bomKind?: string;
  assemblyGroupId?: string;
  integrityMode?: string;
  miterTiming?: "BEFORE_COATING" | "AFTER_COATING";
  miterTimingBadgeFa?: string;
  blankId?: string;
  parentBlankId?: string;
  surfaceElementTags?: string[];
  isColumnStave?: boolean;
  routeStations?: string[];
  unitInstanceId?: string;
  unitCode?: string;
  unitName?: string;
  unitFamily?: ProductFamily;
  unitParams?: Record<string, unknown>;
  quantityPerUnit?: number;
  unitRun?: number;
  installPosition?: string;
  notes?: string;
  barcode?: string;
  pieceBarcodes?: string[];
  isPreliminary: boolean;
  rawItem: any;
  rawPart: RawPartItem;
}

export interface PvcTapeSummary {
  byThicknessMm: {
    "0.4": number;
    "1": number;
    "2": number;
    other: number;
  };
  totalMeters: number;
}

export interface CutlistAuditIssue {
  id: string;
  severity: "error" | "warning";
  code:
    | "INVALID_DIMENSIONS"
    | "INVALID_QTY"
    | "UNPLACED_PARTS"
    | "REQUIRES_LONG_SHEET"
    | "DOOR_CARCASS_HEIGHT_MISMATCH"
    | "GROOVE_WITHOUT_BACK"
    | "SINK_NOT_PVC";
  title: string;
  detail: string;
  unitCode?: string;
  partName?: string;
}

export interface VisualRectEdges {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface OrderSmartCutOptions {
  sheetWidth?: number;
  sheetHeight?: number;
  kerf?: number;
  trim?: number;
  deductPvc?: boolean;
  rotationMode?: "smart" | "free" | "lock";
  searchMode?: "fast" | "balanced" | "densest";
  useOffcutsFirst?: boolean;
  availableOffcuts?: StockOffcutInput[];
  forceRecompute?: boolean;
}

export interface OrderSmartCutPlan {
  nestingResult: MultiMaterialNestingResult;
  sheetNestableParts: NormalizedOrderPart[];
  nonSheetParts: NormalizedOrderPart[];
  unplacedParts: Array<{ materialName: string; item: UnplacedPart }>;
  pvcSummary: PvcTapeSummary;
  totalRequestedPieces: number;
  totalPlacedPieces: number;
  totalUnplacedPieces: number;
  isReconciled: boolean;
  isFromLockedPlan: boolean;
  isPreliminary: boolean;
  appliedSawOptions: {
    kerfMm: number;
    trimMm: number;
    deductPvc: boolean;
    sheetOverrideLabel: string;
  };
  fingerprint: string;
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function toAsciiDigits(input: string): string {
  return String(input ?? "")
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/٫/g, ".");
}

export function parseEdgeSideSpec(
  rawEdge: unknown,
  options?: { isFront?: boolean; edgeDetail?: EdgeDetailSpec },
): NormalizedEdgeSide {
  const detail = options?.edgeDetail;
  if (detail && detail.kind !== "NONE" && detail.kind !== "MITER_45" && detail.kind !== "GROOVE") {
    const mm = Number(detail.thicknessMm);
    if (Number.isFinite(mm) && mm > 0) {
      return {
        banded: true,
        thicknessMm: mm,
        rawLabel: detail.bandLabel || `PVC ${mm}mm`,
      };
    }
  }

  const valid = edgeBandValue(rawEdge);
  if (!valid) {
    return { banded: false, thicknessMm: 0, rawLabel: "" };
  }

  const ascii = toAsciiDigits(valid);
  const numMatch = ascii.match(/(\d+(?:\.\d+)?)/);
  const fallback = options?.isFront ? 2 : 1;
  let thicknessMm = fallback;

  if (numMatch) {
    const parsed = Number(numMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 10) {
      thicknessMm = parsed;
    }
  }

  return {
    banded: true,
    thicknessMm,
    rawLabel: valid,
  };
}

function normalizeGrainForPdf(val: unknown): "VERTICAL" | "HORIZONTAL" | "NONE" {
  const clean = String(val ?? "").trim().toUpperCase();
  if (clean === "VERTICAL" || clean === "LENGTHWISE" || clean === "UP_DOWN" || clean === "طولی") {
    return "VERTICAL";
  }
  if (clean === "HORIZONTAL" || clean === "WIDTHWISE" || clean === "LEFT_RIGHT" || clean === "عرضی") {
    return "HORIZONTAL";
  }
  return "NONE";
}

function inferMaterialId(materialName: string, thicknessMm: number, explicitId?: string): string {
  if (explicitId && explicitId.trim()) {
    const norm = normalizeMaterialId(explicitId);
    if (MATERIALS_CATALOG[norm]) return norm;
  }
  const m = materialName.toLowerCase();
  if (/\bpvc\b|پی[\s‌]*وی[\s‌]*سی|فومیزه/i.test(m)) return "pvc_16";
  if (m.includes("هایگلاس") || m.includes("های گلاس") || m.includes("highgloss") || m.includes("high_gloss")) {
    return "highgloss_16";
  }
  if (m.includes("خام") || m.includes("raw")) return "raw_mdf_16";
  if (m.includes("گردو") || m.includes("walnut")) return thicknessMm >= 17.5 ? "walnut_18" : "walnut_16";
  if (m.includes("بلوط") || m.includes("روکش") || m.includes("oak")) return "oak_18";
  if (m.includes("فیبر") || m.includes("سه‌میل") || m.includes("سه میل") || m.includes("hdf") || thicknessMm <= 4) {
    return thicknessMm <= 3 ? "fiber_3" : "fiber_4";
  }
  return "white_16";
}

function detectBackGroove(item: any): boolean {
  if (item?.hasBackGroove) return true;
  if (Array.isArray(item?.designSnapshot?.cncOps)) {
    if (item.designSnapshot.cncOps.some((op: any) => op?.type === "GROOVE")) return true;
  }
  if (Array.isArray(item?.designOps)) {
    if (item.designOps.some((op: any) => op?.type === "GROOVE")) return true;
  }
  const notes = String(item?.notes || "");
  if (/(?:^|\s)ش(?:\s|$)|شیار|groove/i.test(notes)) return true;
  return false;
}

function detectMiterInfo(item: any): { hasMiter45: boolean; miterSideCount: 0 | 1 | 2 } {
  const edgeDetails = item?.designSnapshot?.material?.edgeDetails as
    | Partial<Record<"L1" | "L2" | "W1" | "W2", EdgeDetailSpec>>
    | undefined;
  if (edgeDetails) {
    const miterCount = Object.values(edgeDetails).filter((d) => d?.kind === "MITER_45").length;
    if (miterCount > 0) {
      return {
        hasMiter45: true,
        miterSideCount: miterCount >= 2 ? 2 : 1,
      };
    }
  }
  const snap = item?.designSnapshot;
  const cncOps = Array.isArray(snap?.cncOps) ? snap.cncOps : [];
  for (const op of cncOps) {
    const t = String(op?.type ?? "").toUpperCase();
    if (t === "MITER_STAVE" || t === "STAVE_BEVEL" || t === "EDGE_BEVEL") {
      const left = Number(op?.leftBevelDeg ?? 0);
      const right = Number(op?.rightBevelDeg ?? 0);
      const top = Number(op?.topBevelDeg ?? 0);
      const bottom = Number(op?.bottomBevelDeg ?? 0);
      const activeCount = [left, right, top, bottom].filter((d) => Math.abs(d) > 0.1).length;
      if (activeCount > 0) {
        return {
          hasMiter45: true,
          miterSideCount: activeCount >= 2 ? 2 : 1,
        };
      }
    }
  }
  if (snap?.staveMeta) {
    const left = Number(snap.staveMeta.leftBevelDeg ?? 0);
    const right = Number(snap.staveMeta.rightBevelDeg ?? 0);
    const activeCount = [left, right].filter((d) => Math.abs(d) > 0.1).length;
    if (activeCount > 0) {
      return {
        hasMiter45: true,
        miterSideCount: activeCount >= 2 ? 2 : 1,
      };
    }
  }
  const notes = String(item?.notes || "");
  if (/ف\s*ف|دو\s*طرف\s*ف|۲\s*طرف\s*فارسی|۲\s*طول/i.test(notes)) {
    return { hasMiter45: true, miterSideCount: 2 };
  }
  const miterStr = String(item?.miter || "").trim().toLowerCase();
  if (item?.hasMiter45 || (miterStr && miterStr !== "none" && miterStr !== "0") || /(^|\s)ف(\s|$)|فارسی|۱\s*طول/i.test(notes)) {
    return { hasMiter45: true, miterSideCount: 1 };
  }
  return { hasMiter45: false, miterSideCount: 0 };
}

function extractSurfaceElementTags(item: any, snap: any): string[] {
  const tags: string[] = [];
  const push = (t: string) => {
    if (t && !tags.includes(t)) tags.push(t);
  };

  const cncOps = Array.isArray(snap?.cncOps)
    ? snap.cncOps
    : Array.isArray(item?.cncOps)
      ? item.cncOps
      : [];
  for (const op of cncOps) {
    const t = String(op?.type ?? "").toUpperCase();
    if (t === "LIGHT_LINER_CHANNEL") {
      const off = op?.offsetMm ?? 0;
      const w = op?.stripWidthMm ?? op?.widthMm ?? 0;
      const d = op?.depthMm ?? 0;
      push(`لاینر نوری (فاصله ${off}mm · ${w}×${d}mm)`);
    } else if (t === "STEEL_STRIP_CHANNEL") {
      const off = op?.offsetMm ?? 0;
      const w = op?.stripWidthMm ?? op?.widthMm ?? 0;
      push(`نوار استیل (فاصله ${off}mm · عرض ${w}mm)`);
    } else if (t === "CNC_GROOVE" && op?.offsetMm !== undefined) {
      const w = op?.stripWidthMm ?? op?.widthMm ?? 0;
      push(`شیار CNC (فاصله ${op.offsetMm}mm · عرض ${w}mm)`);
    }
  }

  if (snap?.facadeDetails?.linerLed?.enabled && tags.every((t) => !t.includes("لاینر نوری"))) {
    const led = snap.facadeDetails.linerLed;
    push(`لاینر نوری (فاصله ${led.offsetMm}mm · عرض ${led.widthMm}mm)`);
  }
  if (snap?.facadeDetails?.steelStrip?.enabled && tags.every((t) => !t.includes("نوار استیل"))) {
    const st = snap.facadeDetails.steelStrip;
    push(`نوار استیل (فاصله ${st.offsetMm}mm · عرض ${st.widthMm}mm)`);
  }

  if (snap?.consumableMeta && tags.length === 0) {
    const cm = snap.consumableMeta;
    const label =
      cm.kind === "LIGHT_LINER"
        ? "لاینر نوری"
        : cm.kind === "WATERPROOF_SEAL"
          ? "نوار آب‌بند پاخور"
          : "نوار استیل";
    push(`${label} (${cm.linearMeters} m)`);
  }

  return tags;
}

function extractRawSourceItems(
  order: any,
  overrideCuttingItems?: any[],
): { items: any[]; isPreliminary: boolean } {
  if (Array.isArray(overrideCuttingItems) && overrideCuttingItems.length > 0) {
    return { items: overrideCuttingItems, isPreliminary: false };
  }
  if (Array.isArray(order?.cuttingListItems) && order.cuttingListItems.length > 0) {
    return { items: order.cuttingListItems, isPreliminary: false };
  }
  const sectionParts = order?.initialMaterials?.sectionParts;
  if (Array.isArray(sectionParts) && sectionParts.length > 0) {
    return { items: sectionParts, isPreliminary: true };
  }
  const prelim = order?.initialMaterials?.preliminaryParts;
  if (Array.isArray(prelim) && prelim.length > 0) {
    return { items: prelim, isPreliminary: true };
  }
  return { items: [], isPreliminary: false };
}

export function normalizeOrderPartsForPdf(
  order: any,
  overrideCuttingItems?: any[],
  deductPvc = true,
): NormalizedOrderPart[] {
  const { items, isPreliminary } = extractRawSourceItems(order, overrideCuttingItems);
  if (!items.length) return [];

  return items.map((item, idx) => {
    const rawPart = convertToRawPart(item, idx);
    const snap = item?.designSnapshot;
    const installMeta = snap?.installMeta || item?.installMeta;

    const partName = String(item.partName || item.name || rawPart.name || `قطعه ${idx + 1}`).trim();
    const thicknessMm = Math.max(1, Number(item.thicknessMm ?? item.thickness ?? rawPart.thickness ?? 16) || 16);
    const materialName = String(
      item.materialType || item.materialProductName || item.material || rawPart.material || "ام‌دی‌اف سفید صابونی ۱۶ میل",
    ).trim();
    const materialId = inferMaterialId(materialName, thicknessMm, item.materialId || rawPart.materialId);

    // ابعاد تمام‌شده واقعی قطعه (Finished Dimensions)
    const finishedLengthMm =
      item.edgeDeducted === true && Number(item.finishedHeight) > 0
        ? Number(item.finishedHeight)
        : Number(item.lengthMm ?? item.length ?? item.height ?? rawPart.length ?? 0) || 0;
    const finishedWidthMm =
      item.edgeDeducted === true && Number(item.finishedWidth) > 0
        ? Number(item.finishedWidth)
        : Number(item.widthMm ?? item.width ?? rawPart.width ?? 0) || 0;

    const quantity = Math.max(1, Math.round(Number(item.quantity ?? item.count ?? rawPart.count ?? 1) || 1));

    const partCategory: PartCategory | undefined = item.partCategory || snap?.category;
    const isBack =
      partCategory === "BACK" ||
      thicknessMm <= 4 ||
      /پشت\s*یونیت|پشت\s*کشو|فیبر|سه‌میل|سه میل/i.test(partName);
    const isDoor =
      Boolean(item.isDoor) ||
      partCategory === "FRONT" ||
      partCategory === "COLUMN" ||
      /درب|پیشانی|نما|تاج|پاخور|زه/i.test(partName);

    const edgeDetails = snap?.material?.edgeDetails as
      | Partial<Record<"L1" | "L2" | "W1" | "W2", EdgeDetailSpec>>
      | undefined;

    const L1 = parseEdgeSideSpec(item.edgeL1 ?? item.edgeTop ?? item.pvcTop ?? item.edges?.top, {
      isFront: isDoor,
      edgeDetail: edgeDetails?.L1,
    });
    const L2 = parseEdgeSideSpec(item.edgeL2 ?? item.edgeBottom ?? item.pvcBottom ?? item.edges?.bottom, {
      isFront: isDoor,
      edgeDetail: edgeDetails?.L2,
    });
    const W1 = parseEdgeSideSpec(item.edgeW1 ?? item.edgeLeft ?? item.pvcLeft ?? item.edges?.left, {
      isFront: isDoor,
      edgeDetail: edgeDetails?.W1,
    });
    const W2 = parseEdgeSideSpec(item.edgeW2 ?? item.edgeRight ?? item.pvcRight ?? item.edges?.right, {
      isFront: isDoor,
      edgeDetail: edgeDetails?.W2,
    });

    const edgeConfig: PartEdgeConfig = {
      top: L1.banded,
      bottom: L2.banded,
      left: W1.banded,
      right: W2.banded,
    };
    const edgeThicknessBySide: Partial<Record<keyof PartEdgeConfig, number>> = {
      ...(L1.banded ? { top: L1.thicknessMm } : {}),
      ...(L2.banded ? { bottom: L2.thicknessMm } : {}),
      ...(W1.banded ? { left: W1.thicknessMm } : {}),
      ...(W2.banded ? { right: W2.thicknessMm } : {}),
    };

    const [deducted] = applyEdgeDeduction(
      [
        {
          ...rawPart,
          id: item.id || rawPart.id || `norm-${idx + 1}`,
          name: partName,
          width: item.edgeDeducted === true ? Number(item.widthMm ?? item.width ?? finishedWidthMm) : finishedWidthMm,
          height: item.edgeDeducted === true ? Number(item.lengthMm ?? item.length ?? item.height ?? finishedLengthMm) : finishedLengthMm,
          length: item.edgeDeducted === true ? Number(item.lengthMm ?? item.length ?? item.height ?? finishedLengthMm) : finishedLengthMm,
          finishedWidth: finishedWidthMm,
          finishedHeight: finishedLengthMm,
          edgeDeducted: Boolean(item.edgeDeducted),
          cncOversizeMm: item.cncOversizeMm,
          edges: edgeConfig,
          edgeThicknessBySide,
        },
      ],
      { enabled: deductPvc, defaultThickness: isDoor ? 2 : 1 },
    );

    const cutLengthMm = deducted?.height ?? finishedLengthMm;
    const cutWidthMm = deducted?.width ?? finishedWidthMm;

    const bomKind = String(item?.bomKind ?? snap?.bomKind ?? "").trim() || undefined;
    const parentBlankId = String(item?.parentBlankId ?? snap?.parentBlankId ?? "").trim() || undefined;
    const splitStage = String(item?.splitStage ?? snap?.splitStage ?? "").trim() || undefined;
    const isGlassOrAccessory =
      item.sheetNestable === false ||
      item.partKind === "SUB_ASSEMBLY" ||
      item.materialCostExempt === true ||
      bomKind === "CONSUMABLE" ||
      bomKind === "HARDWARE_ACCESSORY" ||
      Boolean(parentBlankId && splitStage && splitStage !== "NONE") ||
      partCategory === "GLASS" ||
      partCategory === "HARDWARE" ||
      partCategory === "ACCESSORY" ||
      snap?.material?.core === "GLASS" ||
      snap?.material?.core === "METAL" ||
      snap?.material?.core === "LED" ||
      /^شیشه(?:\s|$)|پروفیل\s*آلومینیوم/i.test(partName);

    const hasBackGroove = detectBackGroove(item);
    const { hasMiter45, miterSideCount } = detectMiterInfo(item);
    const miterEdgeTagFa =
      miterSideCount >= 2 ? "۲ طول" : miterSideCount === 1 ? "۱ طول" : undefined;
    const rawMiterTiming = snap?.miterTiming ?? item?.miterTiming;
    const miterTiming: "BEFORE_COATING" | "AFTER_COATING" | undefined =
      rawMiterTiming === "AFTER_COATING" || rawMiterTiming === "BEFORE_COATING"
        ? rawMiterTiming
        : undefined;
    const miterTimingBadgeFa =
      miterTiming === "AFTER_COATING"
        ? "فارسی بعد از روکش"
        : miterTiming === "BEFORE_COATING"
          ? "فارسی قبل از روکش"
          : undefined;
    const assemblyGroupId =
      typeof (snap?.assemblyGroupId ?? item?.assemblyGroupId) === "string" &&
      String(snap?.assemblyGroupId ?? item?.assemblyGroupId).trim()
        ? String(snap?.assemblyGroupId ?? item?.assemblyGroupId).trim()
        : undefined;
    const integrityMode =
      String(snap?.integrityMode ?? item?.integrityMode ?? "").trim() || undefined;
    const blankId = String(snap?.blankId ?? item?.blankId ?? "").trim() || undefined;
    const studioRowId =
      String(item?.studioRowId ?? snap?.studioRowId ?? "").trim() || undefined;
    const partKind = String(item?.partKind ?? snap?.partKind ?? "").trim() || undefined;
    const surfaceElementTags = extractSurfaceElementTags(item, snap);
    const isColumnStave = Boolean(
      snap?.staveMeta ||
        partCategory === "COLUMN" ||
        assemblyGroupId ||
        String(item?.partKey ?? snap?.partKey ?? "").startsWith("stave-") ||
        /لت\s*ستون|استیو/i.test(partName),
    );
    const routeStations = Array.isArray(snap?.route?.stations)
      ? snap.route.stations.map(String)
      : Array.isArray(item?.customWorkflowSteps)
        ? item.customWorkflowSteps.map((s: any) =>
            typeof s === "string" ? s : String(s?.stationCode ?? ""),
          ).filter(Boolean)
        : undefined;
    const grain = normalizeGrainForPdf(item.grainDirection ?? item.grain ?? snap?.material?.grain);

    const enrichedRawPart: RawPartItem = {
      ...rawPart,
      id: item.id || rawPart.id || `norm-${idx + 1}`,
      baseId: item.id || rawPart.baseId || rawPart.id,
      name: partName,
      material: materialName,
      materialId,
      thickness: thicknessMm,
      width: finishedWidthMm,
      height: finishedLengthMm,
      length: finishedLengthMm,
      finishedWidth: finishedWidthMm,
      finishedHeight: finishedLengthMm,
      count: quantity,
      quantity,
      grain,
      edges: edgeConfig,
      edgeThicknessBySide,
      cncOversizeMm: item.cncOversizeMm,
      hasBackGroove,
      hasMiter45,
      unitName: String(installMeta?.unitName || item.unitName || "").trim() || undefined,
    };

    const lengthEdgeCount = ((L1.banded ? 1 : 0) + (L2.banded ? 1 : 0)) as 0 | 1 | 2;
    const widthEdgeCount = ((W1.banded ? 1 : 0) + (W2.banded ? 1 : 0)) as 0 | 1 | 2;

    return {
      id: String(item.id || `part-${idx + 1}`),
      rowIndex: idx + 1,
      partName,
      materialName,
      materialId,
      thicknessMm,
      finishedLengthMm,
      finishedWidthMm,
      cutLengthMm,
      cutWidthMm,
      quantity,
      grain,
      edges: { L1, L2, W1, W2 },
      lengthEdgeCount,
      widthEdgeCount,
      hasAnyEdge: lengthEdgeCount > 0 || widthEdgeCount > 0,
      hasBackGroove,
      hasMiter45,
      miterSideCount,
      ...(miterEdgeTagFa ? { miterEdgeTagFa } : {}),
      isDoor: isDoor || (isColumnStave && item?.materialRole !== "HIDDEN_SUBSTRUCTURE"),
      isCnc: Boolean(item.isCnc || rawPart.isCnc),
      isBack,
      sheetNestable: !isGlassOrAccessory,
      partCategory,
      ...(studioRowId ? { studioRowId } : {}),
      ...(partKind ? { partKind } : {}),
      ...(bomKind ? { bomKind } : {}),
      ...(assemblyGroupId ? { assemblyGroupId } : {}),
      ...(integrityMode ? { integrityMode } : {}),
      ...(miterTiming ? { miterTiming } : {}),
      ...(miterTimingBadgeFa ? { miterTimingBadgeFa } : {}),
      ...(blankId ? { blankId } : {}),
      ...(parentBlankId ? { parentBlankId } : {}),
      ...(surfaceElementTags.length > 0 ? { surfaceElementTags } : {}),
      ...(isColumnStave ? { isColumnStave } : {}),
      ...(routeStations?.length ? { routeStations } : {}),
      unitInstanceId: snap?.designInstanceId || item.designInstanceId || installMeta?.unitInstanceId || undefined,
      unitCode: installMeta?.unitCode || snap?.templateCode || undefined,
      unitName: String(installMeta?.unitName || item.unitName || "").trim() || undefined,
      unitFamily: snap?.family,
      unitParams: snap?.params,
      quantityPerUnit: Number(item.quantityPerUnit) > 0 ? Number(item.quantityPerUnit) : undefined,
      unitRun: Number(item.unitRun) > 0 ? Number(item.unitRun) : undefined,
      installPosition: installMeta?.installPosition || undefined,
      notes: String(item.notes || "").trim() || undefined,
      barcode: item.barcode || undefined,
      pieceBarcodes: Array.isArray(item.pieceBarcodes) ? item.pieceBarcodes : undefined,
      isPreliminary,
      rawItem: item,
      rawPart: enrichedRawPart,
    };
  });
}

export function computePvcTapeSummary(parts: ReadonlyArray<NormalizedOrderPart>): PvcTapeSummary {
  let mm04 = 0;
  let mm1 = 0;
  let mm2 = 0;
  let mmOther = 0;

  const addSide = (side: NormalizedEdgeSide, lengthMm: number, qty: number) => {
    if (!side.banded || lengthMm <= 0 || qty <= 0) return;
    const totalMm = lengthMm * qty;
    const t = side.thicknessMm;
    if (Math.abs(t - 0.4) <= 0.12) mm04 += totalMm;
    else if (t >= 0.7 && t <= 1.3) mm1 += totalMm;
    else if (t >= 1.5 && t <= 2.5) mm2 += totalMm;
    else mmOther += totalMm;
  };

  for (const p of parts) {
    addSide(p.edges.L1, p.finishedLengthMm, p.quantity);
    addSide(p.edges.L2, p.finishedLengthMm, p.quantity);
    addSide(p.edges.W1, p.finishedWidthMm, p.quantity);
    addSide(p.edges.W2, p.finishedWidthMm, p.quantity);
  }

  const r = (mm: number) => Math.round((mm / 1000) * 100) / 100;
  const byThicknessMm = {
    "0.4": r(mm04),
    "1": r(mm1),
    "2": r(mm2),
    other: r(mmOther),
  };
  const totalMeters =
    Math.round(((mm04 + mm1 + mm2 + mmOther) / 1000) * 100) / 100;

  return { byThicknessMm, totalMeters };
}

/**
 * امضای قطعی سند برش (FVN-1a 32-bit) برای تطابق بین PDF یونیت‌محور و PDF اسمارت‌کات
 */
export function computeCutlistFingerprint(parts: ReadonlyArray<NormalizedOrderPart>): string {
  const canonical = [...parts]
    .map(
      (p) =>
        `${p.partName}|${p.materialId}|${p.thicknessMm}|${p.finishedLengthMm}x${p.finishedWidthMm}|${p.quantity}|${p.lengthEdgeCount}:${p.widthEdgeCount}|${p.hasBackGroove ? 1 : 0}|${p.hasMiter45 ? 1 : 0}`,
    )
    .sort()
    .join(";");

  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `REV-${(hash >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}

/**
 * تبدیل دقیق لبه‌های نوار روی مستطیل رندرشده در نقشه برش، با در نظر گرفتن چرخش قطعه.
 * قرارداد کاردو:
 * - edges.top/bottom (L1/L2) در امتداد طول (length/height) هستند.
 * - edges.left/right (W1/W2) در امتداد عرض (width) هستند.
 * وقتی قطعه نچرخیده (rotated = false)، طول در محور عمودی Y و عرض در محور افقی X است:
 *   -> L1/L2 روی لبه‌های چپ و راست SVG و W1/W2 روی لبه‌های بالا و پایین SVG قرار می‌گیرند.
 * وقتی قطعه چرخیده (rotated = true)، طول در محور افقی X و عرض در محور عمودی Y است:
 *   -> L1/L2 روی لبه‌های بالا و پایین SVG و W1/W2 روی لبه‌های چپ و راست SVG قرار می‌گیرند.
 */
export function getPlacedPartVisualEdges(part: Pick<PlacedPart, "edges" | "rotated">): VisualRectEdges {
  const e = part.edges || {};
  const l1 = Boolean(e.top);
  const l2 = Boolean(e.bottom);
  const w1 = Boolean(e.left);
  const w2 = Boolean(e.right);

  if (part.rotated) {
    return { top: l1, bottom: l2, left: w1, right: w2 };
  }
  return { top: w1, bottom: w2, left: l1, right: l2 };
}

function chooseAutoSheetDimensionsForGroup(
  parts: NormalizedOrderPart[],
  trimMm: number,
): { width: number; height: number } {
  const defaultSheet = { width: 2440, height: 1220 };
  const usableW = defaultSheet.width - trimMm * 2;
  const usableH = defaultSheet.height - trimMm * 2;

  const needsLongerSheet = parts.some((p) => {
    const maxDim = Math.max(p.cutLengthMm, p.cutWidthMm);
    const minDim = Math.min(p.cutLengthMm, p.cutWidthMm);
    return maxDim > usableW || minDim > usableH;
  });

  if (!needsLongerSheet) return defaultSheet;

  const firstMat = parts[0]?.materialId || "";
  const isHighGlossOrDoor =
    firstMat === "highgloss_16" ||
    parts.some((p) => p.isDoor || /هایگلاس|های گلاس/i.test(p.materialName));

  if (isHighGlossOrDoor) {
    const s2800 = STANDARD_SHEETS["2800x1220"];
    const maxRequired = Math.max(...parts.map((p) => Math.max(p.cutLengthMm, p.cutWidthMm)));
    if (maxRequired <= s2800.width - trimMm * 2) {
      return { width: s2800.width, height: s2800.height };
    }
  }

  const s3660 = STANDARD_SHEETS["3660x1830"];
  const maxRequired = Math.max(...parts.map((p) => Math.max(p.cutLengthMm, p.cutWidthMm)));
  const minRequired = Math.max(...parts.map((p) => Math.min(p.cutLengthMm, p.cutWidthMm)));
  if (maxRequired <= s3660.width - trimMm * 2 && minRequired <= s3660.height - trimMm * 2) {
    return { width: s3660.width, height: s3660.height };
  }

  return { width: s3660.width, height: s3660.height };
}

function mergeNestingResults(results: MultiMaterialNestingResult[]): MultiMaterialNestingResult {
  const groups = results.flatMap((r) => r.groups);
  const grandTotalSheets = results.reduce((s, r) => s + r.grandTotalSheets, 0);
  const grandNewSheets = results.reduce((s, r) => s + r.grandNewSheets, 0);
  const grandReusedOffcuts = results.reduce((s, r) => s + r.grandReusedOffcuts, 0);
  const grandReusedOffcutsAreaM2 =
    Math.round(results.reduce((s, r) => s + r.grandReusedOffcutsAreaM2, 0) * 1000) / 1000;
  const grandReusedOffcutIds = results.flatMap((r) => r.grandReusedOffcutIds);
  const grandEstimatedSavedSheets = results.reduce((s, r) => s + r.grandEstimatedSavedSheets, 0);
  const grandEstimatedSavings = results.reduce((s, r) => s + r.grandEstimatedSavings, 0);
  const grandTotalParts = results.reduce((s, r) => s + r.grandTotalParts, 0);
  const grandTotalAreaM2 =
    Math.round(results.reduce((s, r) => s + r.grandTotalAreaM2, 0) * 1000) / 1000;
  const grandUsedAreaM2 =
    Math.round(results.reduce((s, r) => s + r.grandUsedAreaM2, 0) * 1000) / 1000;
  const grandTotalCuts = results.reduce((s, r) => s + r.grandTotalCuts, 0);
  const grandTotalCutMeters =
    Math.round(results.reduce((s, r) => s + r.grandTotalCutMeters, 0) * 100) / 100;
  const overallEfficiency =
    grandTotalAreaM2 > 0 ? Number(((grandUsedAreaM2 / grandTotalAreaM2) * 100).toFixed(1)) : 0;
  const totalCandidatesEvaluated = results.reduce((s, r) => s + r.totalCandidatesEvaluated, 0);

  return {
    groups,
    grandTotalSheets,
    grandNewSheets,
    grandReusedOffcuts,
    grandReusedOffcutsAreaM2,
    grandReusedOffcutIds,
    grandEstimatedSavedSheets,
    grandEstimatedSavings,
    grandTotalParts,
    grandTotalAreaM2,
    grandUsedAreaM2,
    grandTotalCuts,
    grandTotalCutMeters,
    overallEfficiency,
    totalCandidatesEvaluated,
  };
}

export function resolveOrderSmartCutPlan(
  order: any,
  parts: NormalizedOrderPart[],
  opts: OrderSmartCutOptions = {},
): OrderSmartCutPlan {
  const sheetNestableParts = parts.filter((p) => p.sheetNestable);
  const nonSheetParts = parts.filter((p) => !p.sheetNestable);
  const pvcSummary = computePvcTapeSummary(
    parts.filter(
      (p) => p.rawItem?.partKind !== "SUB_ASSEMBLY" && p.rawItem?.materialCostExempt !== true,
    ),
  );
  const fingerprint = computeCutlistFingerprint(parts);
  const isPreliminary = parts.some((p) => p.isPreliminary);

  const lockedPlan = !opts.forceRecompute ? extractLockedNestingPlan(order) : null;
  const hasExplicitSheetOverride = Boolean(opts.sheetWidth && opts.sheetHeight);
  const hasExplicitOptionOverride =
    hasExplicitSheetOverride ||
    opts.kerf !== undefined ||
    opts.trim !== undefined ||
    opts.deductPvc !== undefined ||
    opts.rotationMode !== undefined ||
    opts.searchMode !== undefined;

  if (lockedPlan && !hasExplicitOptionOverride) {
    const hydrated = adaptLockedPlanToNestingResult(lockedPlan, order?.cuttingListItems, {
      includeCompletedPieces: true,
    });
    if (hydrated && hydrated.groups.length > 0) {
      const totalRequestedPieces = sheetNestableParts.reduce((s, p) => s + p.quantity, 0);
      const totalPlacedPieces = hydrated.groups.reduce(
        (s, g) => s + g.sheets.reduce((ss, sh) => ss + sh.parts.length, 0),
        0,
      );
      const unplacedParts = hydrated.groups.flatMap((g) =>
        (g.unplacedParts || []).map((item) => ({
          materialName: g.materialName,
          item,
        })),
      );
      const totalUnplacedPieces = unplacedParts.reduce(
        (s, u) => s + Math.max(1, Number(u.item.part.count || u.item.part.quantity || 1)),
        0,
      );
      const sawOpts = lockedSawStateToNestingOptions(lockedPlan.sawState, opts.availableOffcuts);

      return {
        nestingResult: hydrated,
        sheetNestableParts,
        nonSheetParts,
        unplacedParts,
        pvcSummary,
        totalRequestedPieces,
        totalPlacedPieces,
        totalUnplacedPieces,
        isReconciled:
          totalRequestedPieces === 0 ||
          totalPlacedPieces + totalUnplacedPieces === totalRequestedPieces,
        isFromLockedPlan: true,
        isPreliminary,
        appliedSawOptions: {
          kerfMm: sawOpts.kerf ?? 4,
          trimMm: sawOpts.trim ?? 10,
          deductPvc: sawOpts.deductPvc ?? true,
          sheetOverrideLabel:
            sawOpts.sheetWidth && sawOpts.sheetHeight
              ? `${sawOpts.sheetWidth}×${sawOpts.sheetHeight} mm`
              : "نقشه قفل‌شده سفارش",
        },
        fingerprint,
      };
    }
  }

  const kerf = opts.kerf ?? 4;
  const trim = opts.trim ?? 10;
  const deductPvc = opts.deductPvc ?? true;
  const rotationMode = opts.rotationMode ?? "smart";
  const searchMode = opts.searchMode ?? "balanced";
  const useOffcutsFirst = opts.useOffcutsFirst ?? true;

  // دسته‌بندی بر اساس متریال و ضخامت تا در حالت خودکار هر متریال بهینه چیده شود
  const byMaterial = new Map<string, NormalizedOrderPart[]>();
  for (const part of sheetNestableParts) {
    const key = `${part.materialId}::${part.materialName.trim().toLowerCase()}::${part.thicknessMm}`;
    const list = byMaterial.get(key) ?? [];
    list.push(part);
    byMaterial.set(key, list);
  }

  const consumedOffcutIds = new Set<string>();
  const groupResults: MultiMaterialNestingResult[] = [];

  for (const groupParts of byMaterial.values()) {
    const dims = hasExplicitSheetOverride
      ? { width: opts.sheetWidth!, height: opts.sheetHeight! }
      : chooseAutoSheetDimensionsForGroup(groupParts, trim);

    const remainingOffcuts = (opts.availableOffcuts || []).filter(
      (o) => !consumedOffcutIds.has(o.id),
    );

    const nestingOpts: NestingOptions = {
      sheetWidth: dims.width,
      sheetHeight: dims.height,
      kerf,
      trim,
      deductPvc,
      rotationMode,
      searchMode,
      sawMode: "panel_saw",
      useOffcutsFirst,
      availableOffcuts: remainingOffcuts,
    };

    const res = optimizeMultiMaterial(
      groupParts.map((p) => p.rawPart),
      nestingOpts,
    );
    res.grandReusedOffcutIds.forEach((id) => consumedOffcutIds.add(id));
    groupResults.push(res);
  }

  const nestingResult = mergeNestingResults(groupResults);
  const totalRequestedPieces = sheetNestableParts.reduce((s, p) => s + p.quantity, 0);
  const totalPlacedPieces = nestingResult.groups.reduce(
    (s, g) => s + g.sheets.reduce((ss, sh) => ss + sh.parts.length, 0),
    0,
  );
  const unplacedParts = nestingResult.groups.flatMap((g) =>
    (g.unplacedParts || []).map((item) => ({
      materialName: g.materialName,
      item,
    })),
  );
  const totalUnplacedPieces = unplacedParts.reduce(
    (s, u) => s + Math.max(1, Number(u.item.part.count || u.item.part.quantity || 1)),
    0,
  );

  return {
    nestingResult,
    sheetNestableParts,
    nonSheetParts,
    unplacedParts,
    pvcSummary,
    totalRequestedPieces,
    totalPlacedPieces,
    totalUnplacedPieces,
    isReconciled: totalPlacedPieces + totalUnplacedPieces === totalRequestedPieces,
    isFromLockedPlan: false,
    isPreliminary,
    appliedSawOptions: {
      kerfMm: kerf,
      trimMm: trim,
      deductPvc,
      sheetOverrideLabel: hasExplicitSheetOverride
        ? `${opts.sheetWidth}×${opts.sheetHeight} mm`
        : "خودکار هوشمند (۲۴۴۰ / ۲۸۰۰ / ۳۶۶۰)",
    },
    fingerprint,
  };
}

export interface AuditableUnitSummary {
  unitNumberLabel: string;
  unitTitle: string;
  outerDimsMm: { width: number; height: number; depth: number } | null;
  carcassParts: NormalizedOrderPart[];
  backParts: NormalizedOrderPart[];
  frontParts: NormalizedOrderPart[];
}

export function auditOrderCutlist(
  parts: ReadonlyArray<NormalizedOrderPart>,
  unitCards: ReadonlyArray<AuditableUnitSummary>,
  smartCutPlan?: OrderSmartCutPlan | null,
): CutlistAuditIssue[] {
  const issues: CutlistAuditIssue[] = [];

  for (const p of parts) {
    if (!(p.finishedLengthMm > 0) || !(p.finishedWidthMm > 0)) {
      issues.push({
        id: `dim-${p.id}`,
        severity: "error",
        code: "INVALID_DIMENSIONS",
        title: `ابعاد نامعتبر در قطعه «${p.partName}»`,
        detail: `طول (${p.finishedLengthMm}mm) یا عرض (${p.finishedWidthMm}mm) بزرگتر از صفر نیست.`,
        partName: p.partName,
      });
    }
    const rawQty = Number(p.rawItem?.quantity ?? p.rawItem?.count);
    if (!Number.isFinite(rawQty) || rawQty < 1) {
      issues.push({
        id: `qty-${p.id}`,
        severity: "error",
        code: "INVALID_QTY",
        title: `تعداد نامعتبر یا جاافتاده در «${p.partName}»`,
        detail: `تعداد قطعه در دیتابیس ثبت نشده یا صفر است؛ پیش از برش اصلاح شود.`,
        partName: p.partName,
      });
    }
  }

  if (smartCutPlan && smartCutPlan.unplacedParts.length > 0) {
    for (const u of smartCutPlan.unplacedParts) {
      issues.push({
        id: `unplaced-${u.item.part.id || u.item.part.name}`,
        severity: "error",
        code: "UNPLACED_PARTS",
        title: `عدم جاگذاری قطعه «${u.item.part.name}» روی ورق`,
        detail: `${u.materialName} — ${u.item.reason}`,
        partName: u.item.part.name,
      });
    }
  }

  const longParts = parts.filter((p) => p.sheetNestable && Math.max(p.cutLengthMm, p.cutWidthMm) > 2420);
  if (longParts.length > 0) {
    const maxLen = Math.max(...longParts.map((p) => Math.max(p.cutLengthMm, p.cutWidthMm)));
    issues.push({
      id: "long-sheet-required",
      severity: "warning",
      code: "REQUIRES_LONG_SHEET",
      title: `الزام استفاده از ورق بلند برای ${longParts.length} ردیف قطعه`,
      detail: `قطعاتی تا طول ${maxLen}mm در لیست وجود دارد که با ورق ۲۴۴۰mm قابل برش نیستند (نیازمند ورق ۲۸۰۰ یا ۳۶۶۰mm).`,
    });
  }

  for (const unit of unitCards) {
    const unitHasGroove = unit.carcassParts.some((p) => p.hasBackGroove);
    const hasBack = unit.backParts.length > 0 || unit.carcassParts.some((p) => /پشت/i.test(p.partName));
    if (unitHasGroove && !hasBack) {
      issues.push({
        id: `groove-noback-${unit.unitNumberLabel}`,
        severity: "warning",
        code: "GROOVE_WITHOUT_BACK",
        title: `یونیت ${unit.unitNumberLabel}: شیار بدون پشت‌بند`,
        detail: `قطعات بدنه این یونیت علامت شیار (ش) دارند اما فیبر سه‌میل/چهارمیل یا پشت یونیت ثبت نشده است.`,
        unitCode: unit.unitNumberLabel,
      });
    }

    const isSinkOrWet = /سینک|آبچکان|زیرسینک|sink/i.test(unit.unitTitle);
    const hasMdfCarcass = unit.carcassParts.some(
      (p) => !p.isBack && p.materialId !== "pvc_16" && !/\bpvc\b|پی[\s‌]*وی[\s‌]*سی|فومیزه/i.test(p.materialName),
    );
    if (isSinkOrWet && hasMdfCarcass) {
      issues.push({
        id: `sink-not-pvc-${unit.unitNumberLabel}`,
        severity: "warning",
        code: "SINK_NOT_PVC",
        title: `یونیت ${unit.unitNumberLabel} (${unit.unitTitle}): بدنه غیر ضدآب`,
        detail: `این یونیت مرطوب/زیرسینک یا آبچکان است ولی متریال بدنه آن PVC ضدآب نیست.`,
        unitCode: unit.unitNumberLabel,
      });
    }

    const doors = unit.frontParts.filter((p) => /درب/i.test(p.partName));
    if (unit.outerDimsMm && doors.length > 0) {
      const carcassHeight = unit.outerDimsMm.height;
      for (const d of doors) {
        const doorHeight = Math.max(d.finishedLengthMm, d.finishedWidthMm);
        if (carcassHeight > 0 && Math.abs(doorHeight - carcassHeight) > 35) {
          issues.push({
            id: `door-height-${unit.unitNumberLabel}-${d.id}`,
            severity: "warning",
            code: "DOOR_CARCASS_HEIGHT_MISMATCH",
            title: `اختلاف ارتفاع درب و بدنه در یونیت ${unit.unitNumberLabel}`,
            detail: `ارتفاع بدنه ${carcassHeight}mm ولی ارتفاع درب «${d.partName}» برابر ${doorHeight}mm است (اختلاف ${Math.abs(doorHeight - carcassHeight)}mm).`,
            unitCode: unit.unitNumberLabel,
            partName: d.partName,
          });
        }
      }
    }
  }

  return issues;
}
