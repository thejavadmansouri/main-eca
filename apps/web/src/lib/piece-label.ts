import type { DesignPartSnapshot, PartInstallMeta, RouteStep } from "@/lib/design-library/types";
import {
  buildDoorSpecDisplay,
  extractDoorPartMetadata,
  type DoorControlSpecs,
  type DoorSpecDisplay,
} from "@/lib/door-spec-metadata";
import {
  generateDefaultWorkflow,
  NEXT_STATION_BADGE,
  STATION_CODE_MAP,
  type WorkflowStep,
} from "@/components/wood/test-blum/workflow-generator";

export const STATION_CODE_ALIASES: Record<string, string> = {
  SAND: "SANDING",
  PACK: "QC_PACK",
  CUTTING: "SAW",
  EDGE_BANDING: "EDGE",
  PVC: "EDGE",
  CNC_DRILLING: "CNC",
  ASSEMBLY: "ASSM",
  QC_PACKING: "QC_PACK",
  PACKING: "QC_PACK",
  FINISHING: "PAINT",
  INSTALLATION: "INST",
  INSTALLED: "INST",
};

const STATION_TITLE_FA: Record<string, string> = {
  SAW: "برش ورق",
  EDGE: "نوار لبه",
  CNC: "ماشین‌کاری CNC",
  DRILL: "سوراخکاری",
  MITER: "فارسی‌بر ۴۵°",
  GROOVE: "شیار و سوراخکاری",
  SANDING: "سنباده‌زنی",
  GLUE: "چسب‌زنی",
  VACUUM: "پرس وکیوم",
  PAINT: "رنگ‌آمیزی",
  ASSM: "مونتاژ",
  QC_PACK: "کنترل کیفیت و بسته‌بندی",
  LOAD: "بارگیری",
};

export type LabelGrainDirection = "VERTICAL" | "HORIZONTAL" | "NONE";

export interface PieceEdgeBands {
  L1: string | null;
  L2: string | null;
  W1: string | null;
  W2: string | null;
}

export interface PieceLabelInstallInfo {
  unitName?: string;
  leafSide?: string;
  leafSideLabel?: string;
  installPosition?: string;
}

export interface PieceLabelData {
  pieceCode: string;
  pieceIndex: number;
  pieceSeq: number;
  orderTotal: number;
  partName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  grain: LabelGrainDirection;
  edges: PieceEdgeBands;
  routeSteps: string[];
  nextStationCode: string;
  nextStationBadge: string;
  nextStationTitle: string;
  isCnc: boolean;
  installMeta?: PieceLabelInstallInfo;
  doorMeta?: DoorSpecDisplay;
  notes?: string;
  customerName: string;
  projectTitle: string;
  orderCode: string;
  designSnapshot?: DesignPartSnapshot | null;
}

export interface OffcutLabelData {
  barcode: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  grain: LabelGrainDirection;
  shelfLocation: string;
  sourceOrderCode?: string;
}

export interface PieceStatusLike {
  index?: number;
  pieceBarcode?: string | null;
  currentStationCode?: string | null;
  completedStations?: string[] | null;
  status?: string | null;
}

export interface LabelOrderLike {
  id?: string;
  code?: string | null;
  shortCode?: string | null;
  customerName?: string | null;
  customer?: {
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    name?: string | null;
  } | null;
  projectTitle?: string | null;
  orderName?: string | null;
  product?: { name?: string | null } | null;
  customRoute?: string[] | null;
  totalOrderPieces?: number | null;
  cuttingListItems?: LabelItemLike[] | null;
}

export interface LabelItemLike {
  id?: string;
  baseId?: string;
  partName?: string | null;
  name?: string | null;
  materialType?: string | null;
  material?: string | null;
  lengthMm?: number | null;
  finishedHeight?: number | null;
  height?: number | null;
  length?: number | null;
  widthMm?: number | null;
  finishedWidth?: number | null;
  width?: number | null;
  thicknessMm?: number | null;
  thickness?: number | null;
  quantity?: number | null;
  count?: number | null;
  totalPieces?: number | null;
  grainDirection?: string | null;
  grain?: string | null;
  edgeL1?: string | null;
  edgeL2?: string | null;
  edgeW1?: string | null;
  edgeW2?: string | null;
  edges?: {
    top?: string | boolean | null;
    bottom?: string | boolean | null;
    left?: string | boolean | null;
    right?: string | boolean | null;
    L1?: string | boolean | null;
    L2?: string | boolean | null;
    W1?: string | boolean | null;
    W2?: string | boolean | null;
  } | null;
  barcode?: string | null;
  pieceBarcode?: string | null;
  pieceBarcodes?: Array<string | null | undefined> | null;
  pieceStatuses?: PieceStatusLike[] | null;
  pieceStartSeq?: number | null;
  currentStationCode?: string | null;
  completedStations?: string[] | null;
  designSnapshot?: DesignPartSnapshot | null;
  designRoute?: { steps?: RouteStep[] | null } | null;
  designOps?: unknown[] | null;
  customWorkflowSteps?: Array<WorkflowStep | string> | null;
  workflow?: Array<WorkflowStep | string> | null;
  isCnc?: boolean | null;
  isDoor?: boolean | null;
  itemKind?: string | null;
  doorModelCode?: string | null;
  ralCode?: string | null;
  ralNameFa?: string | null;
  colorHex?: string | null;
  colorAssignMode?: string | null;
  hingeSide?: string | null;
  hingeCount?: number | null;
  hasHingeHoles?: boolean | null;
  miter?: string | null;
  liner?: string | null;
  steelStrip?: string | null;
  doorControlSpecs?: DoorControlSpecs | null;
  style?: string | null;
  notes?: string | null;
  unitName?: string | null;
  leafSide?: string | null;
  installPosition?: string | null;
  installMeta?: PartInstallMeta | null;
}

export function normalizeStationCode(code?: string | null): string {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return "";
  return STATION_CODE_ALIASES[clean] ?? clean;
}

export function normalizeEdgeBand(value?: string | boolean | null): string | undefined {
  if (typeof value === "boolean") return value ? "1" : undefined;
  if (value == null) return undefined;
  const band = String(value).trim();
  if (!band || band === "-" || band === "0" || band === "بدون نوار" || band.toLowerCase() === "none") {
    return undefined;
  }
  return band;
}

export function normalizeGrainDirection(value?: string | null): LabelGrainDirection {
  const v = String(value ?? "").trim().toUpperCase();
  if (!v || v === "NONE" || v === "بدون رگه" || v === "-") return "NONE";
  if (v === "VERTICAL" || v === "LENGTHWISE" || v === "UP_DOWN" || v === "طولی") return "VERTICAL";
  if (v === "HORIZONTAL" || v === "WIDTHWISE" || v === "LEFT_RIGHT" || v === "عرضی") return "HORIZONTAL";
  return "NONE";
}

function leafSideLabelFa(side?: string | null): string | undefined {
  const s = String(side ?? "").trim();
  if (!s) return undefined;
  switch (s.toUpperCase()) {
    case "LEFT":
      return "لنگه چپ";
    case "RIGHT":
      return "لنگه راست";
    case "PAIR":
      return "جفت لنگه";
    case "TOP":
      return "بالا / جکی";
    case "BOTTOM":
      return "پایین";
    case "CENTER":
      return "میانی";
    case "SINGLE":
      return "تک‌لنگه";
    default:
      return s;
  }
}

function dedupeConsecutive(codes: string[]): string[] {
  const out: string[] = [];
  for (const raw of codes) {
    const code = normalizeStationCode(raw);
    if (!code) continue;
    if (out[out.length - 1] !== code) {
      out.push(code);
    }
  }
  return out;
}

function resolveEdges(item: LabelItemLike): PieceEdgeBands {
  const snapEdges = item.designSnapshot?.material?.edges;
  const rawL1 = item.edgeL1 ?? item.edges?.L1 ?? item.edges?.top ?? snapEdges?.L1;
  const rawL2 = item.edgeL2 ?? item.edges?.L2 ?? item.edges?.bottom ?? snapEdges?.L2;
  const rawW1 = item.edgeW1 ?? item.edges?.W1 ?? item.edges?.left ?? snapEdges?.W1;
  const rawW2 = item.edgeW2 ?? item.edges?.W2 ?? item.edges?.right ?? snapEdges?.W2;
  return {
    L1: normalizeEdgeBand(rawL1) ?? null,
    L2: normalizeEdgeBand(rawL2) ?? null,
    W1: normalizeEdgeBand(rawW1) ?? null,
    W2: normalizeEdgeBand(rawW2) ?? null,
  };
}

function extractWorkflowStepCode(step: WorkflowStep | string | null | undefined): string {
  if (typeof step === "string") return step.trim();
  if (!step || typeof step !== "object") return "";
  return step.stationCode || STATION_CODE_MAP[step.id] || step.id || "";
}

function isWorkflowStepActive(step: WorkflowStep | string | null | undefined): boolean {
  if (typeof step === "string") return step.trim().length > 0;
  if (!step || typeof step !== "object") return false;
  return step.active !== false;
}

function isWorkflowStepDone(step: WorkflowStep | string | null | undefined): boolean {
  if (!step || typeof step !== "object") return false;
  return Boolean(step.done);
}

/**
 * استخراج مراحل مسیر تولید قطعه به ترتیب اولویت:
 * `designSnapshot.route.steps` → `customWorkflowSteps` / `workflow` → `order.customRoute` → مسیر پیش‌فرض
 */
export function resolveRouteSteps(order: LabelOrderLike | null | undefined, item: LabelItemLike): string[] {
  const snapSteps = item.designSnapshot?.route?.steps ?? item.designRoute?.steps;
  if (Array.isArray(snapSteps) && snapSteps.length > 0) {
    const list = snapSteps.map((s) => s.stationCode);
    const deduped = dedupeConsecutive(list);
    if (deduped.length > 0) return deduped;
  }

  const wfSteps = item.customWorkflowSteps?.length ? item.customWorkflowSteps : item.workflow;
  if (Array.isArray(wfSteps) && wfSteps.length > 0) {
    const active = wfSteps.filter(isWorkflowStepActive);
    const list = (active.length ? active : wfSteps).map(extractWorkflowStepCode);
    const deduped = dedupeConsecutive(list);
    if (deduped.length > 0) return deduped;
  }

  if (Array.isArray(order?.customRoute) && order.customRoute.length > 0) {
    const deduped = dedupeConsecutive(order.customRoute);
    if (deduped.length > 0) return deduped;
  }

  const edges = resolveEdges(item);
  const partName = String(item.partName ?? item.name ?? "");
  const defaultWf = generateDefaultWorkflow({
    name: partName || "قطعه",
    width: Number(item.widthMm ?? item.width ?? 400),
    height: Number(item.lengthMm ?? item.height ?? 600),
    count: 1,
    material: String(item.materialType ?? item.material ?? ""),
    edges: {
      top: Boolean(edges.L1),
      bottom: Boolean(edges.L2),
      left: Boolean(edges.W1),
      right: Boolean(edges.W2),
    },
    isDoor: Boolean(item.isDoor || partName.includes("درب")),
    isCnc: Boolean(
      item.isCnc ||
        (Array.isArray(item.designSnapshot?.cncOps) && item.designSnapshot.cncOps.length > 0) ||
        (Array.isArray(item.designOps) && item.designOps.length > 0),
    ),
    miter: item.miter ?? undefined,
    liner: item.liner ?? undefined,
    steelStrip: item.steelStrip ?? undefined,
    style: item.style ?? undefined,
    notes: item.notes ?? undefined,
  });
  return dedupeConsecutive(defaultWf.filter((s) => s.active).map((s) => s.stationCode));
}

export const NORMAL_LABEL_QR_MM = 15;
export const CNC_LABEL_QR_MM = 12;

export function resolveLabelQrSizeMm(isCnc: boolean): number {
  return isCnc ? CNC_LABEL_QR_MM : NORMAL_LABEL_QR_MM;
}

export function isCncPiece(order: LabelOrderLike | null | undefined, item: LabelItemLike): boolean {
  if (item.isCnc) return true;
  if (Array.isArray(item.designSnapshot?.cncOps) && item.designSnapshot.cncOps.length > 0) return true;
  if (Array.isArray(item.designOps) && item.designOps.length > 0) return true;
  const routeSteps = resolveRouteSteps(order, item);
  return routeSteps.includes("CNC");
}

function findPieceStatus(item: LabelItemLike, pieceIndex: number): PieceStatusLike | undefined {
  if (!Array.isArray(item.pieceStatuses) || item.pieceStatuses.length === 0) return undefined;
  return (
    item.pieceStatuses.find((p) => Number(p.index) === pieceIndex) ??
    item.pieceStatuses[pieceIndex - 1]
  );
}

export function resolvePieceCode(
  order: LabelOrderLike | null | undefined,
  item: LabelItemLike,
  pieceIndex = 1,
): string {
  const safeIndex = Math.max(1, Math.floor(Number(pieceIndex) || 1));
  const idx0 = safeIndex - 1;

  const statusRow = findPieceStatus(item, safeIndex);
  const fromStatus = statusRow?.pieceBarcode?.trim();
  if (fromStatus) return fromStatus;

  const fromArray = item.pieceBarcodes?.[idx0]?.trim();
  if (fromArray) return fromArray;

  const directPiece = item.pieceBarcode?.trim();
  if (directPiece) return directPiece;

  const baseBarcode = item.barcode?.trim();
  if (baseBarcode) {
    const qty = Math.max(1, Number(item.quantity ?? item.count ?? 1));
    // اگر کد از نوع جدید سفارش+شماره قطعه است (مثل 59C01K-007) و تک‌عددی باشد، پسوند تکراری اضافه نمی‌کنیم
    if (qty <= 1 && /^[0-9a-z]{4,10}-\d{3,5}$/i.test(baseBarcode)) {
      return baseBarcode;
    }
    // در ردیف‌های مونتاژ/نستینگ ممکن است barcode از قبل شماره قطعه داشته باشد
    if (baseBarcode.endsWith(`-${safeIndex}`) && /^(?:cut-)?[0-9a-z]+-\d+$/i.test(baseBarcode)) {
      return baseBarcode;
    }
    if (item.pieceStartSeq != null && order?.shortCode) {
      const seq = Number(item.pieceStartSeq) + idx0;
      return `${order.shortCode}-${String(seq).padStart(3, "0")}`;
    }
    return `${baseBarcode}-${safeIndex}`;
  }

  if (item.id?.trim()) {
    return item.id.trim();
  }

  const orderPrefix = order?.shortCode?.trim() || order?.code?.trim() || "ORD";
  return `${orderPrefix}-${safeIndex}`;
}

export function resolveNextStationCode(
  routeSteps: string[],
  item: LabelItemLike,
  pieceStatus?: PieceStatusLike,
): { code: string; badge: string; title: string } {
  const wfSteps = item.customWorkflowSteps?.length ? item.customWorkflowSteps : item.workflow;
  const completed = new Set(
    (pieceStatus?.completedStations ?? item.completedStations ?? []).map((s) => normalizeStationCode(s)),
  );
  const current = normalizeStationCode(pieceStatus?.currentStationCode ?? item.currentStationCode);

  const hasAuthoritativeDesignRoute = Boolean(
    (item.designSnapshot?.route?.steps?.length ?? 0) > 0 ||
      (item.designRoute?.steps?.length ?? 0) > 0,
  );
  const hasWfDone = Array.isArray(wfSteps) && wfSteps.some(isWorkflowStepDone);

  let nextCode = "";
  if (current && current !== "SAW" && !completed.has(current)) {
    nextCode = current;
  } else if (completed.size > 0) {
    nextCode = routeSteps.find((s) => s !== "SAW" && !completed.has(s)) ?? routeSteps.find((s) => !completed.has(s)) ?? "";
  } else if (Array.isArray(wfSteps) && wfSteps.length > 0 && (!hasAuthoritativeDesignRoute || hasWfDone)) {
    const active = wfSteps.filter(isWorkflowStepActive);
    const pending =
      active.find((s) => !isWorkflowStepDone(s) && normalizeStationCode(extractWorkflowStepCode(s)) !== "SAW") ??
      active.find((s) => !isWorkflowStepDone(s));
    if (pending) {
      nextCode = normalizeStationCode(extractWorkflowStepCode(pending));
    }
  }

  if (!nextCode) {
    nextCode = routeSteps.find((s) => s !== "SAW") ?? routeSteps[0] ?? "QC_PACK";
  }

  const matchedWf = wfSteps?.find(
    (s): s is WorkflowStep =>
      typeof s === "object" && s !== null && normalizeStationCode(extractWorkflowStepCode(s)) === nextCode,
  );
  const badgeKey = Object.entries(STATION_CODE_MAP).find(([, v]) => v === nextCode)?.[0];
  const badge = matchedWf?.stationBadge || (badgeKey ? NEXT_STATION_BADGE[badgeKey] : undefined) || nextCode;
  const title = matchedWf?.title || STATION_TITLE_FA[nextCode] || nextCode;
  return { code: nextCode, badge, title };
}

function resolvePieceSeqAndTotal(
  order: LabelOrderLike | null | undefined,
  item: LabelItemLike,
  pieceIndex: number,
  pieceCode: string,
): { pieceSeq: number; orderTotal: number } {
  const newCodeMatch = pieceCode.match(/^[0-9a-z]{4,10}-0*(\d{1,5})$/i);
  const items = Array.isArray(order?.cuttingListItems) ? order.cuttingListItems : [];

  let orderTotal = Number(order?.totalOrderPieces ?? 0);
  if (!(orderTotal > 0) && items.length > 0) {
    orderTotal = items.reduce((sum, row) => sum + Math.max(1, Number(row.quantity ?? row.count ?? 1)), 0);
  }

  let pieceSeq = 0;
  if (newCodeMatch && !/^cut-/i.test(pieceCode)) {
    pieceSeq = Number(newCodeMatch[1]);
  } else if (item.pieceStartSeq != null) {
    pieceSeq = Number(item.pieceStartSeq) + (pieceIndex - 1);
  } else if (items.length > 0) {
    const itemId = item.baseId || item.id;
    let offset = 0;
    let matched = false;
    for (const row of items) {
      const rowMatch =
        row === item ||
        (itemId && (row.id === itemId || row.baseId === itemId)) ||
        (item.barcode && row.barcode && row.barcode === item.barcode);
      if (rowMatch) {
        pieceSeq = offset + pieceIndex;
        matched = true;
        break;
      }
      offset += Math.max(1, Number(row.quantity ?? row.count ?? 1));
    }
    if (!matched) {
      pieceSeq = pieceIndex;
    }
  } else {
    pieceSeq = pieceIndex;
  }

  if (!(orderTotal > 0)) {
    const itemTotal = Number(item.totalPieces ?? item.quantity ?? item.count ?? 1);
    orderTotal = Math.max(itemTotal, pieceSeq);
  }

  return { pieceSeq, orderTotal };
}

function shortenMaterial(material: string): string {
  const clean = material.replace(/\s+/g, " ").trim();
  return clean || "MDF کارگاهی";
}

function shortenCustomerName(order?: LabelOrderLike | null): string {
  const full =
    order?.customerName ||
    order?.customer?.fullName ||
    order?.customer?.name ||
    [order?.customer?.firstName, order?.customer?.lastName].filter(Boolean).join(" ");
  const raw = (full || "").replace(/\s+/g, " ").trim();
  return raw;
}

export function buildPieceLabelData(
  order: LabelOrderLike | null | undefined,
  item: LabelItemLike,
  pieceIndex = 1,
): PieceLabelData {
  const safeIndex = Math.max(1, Math.floor(Number(pieceIndex) || 1));
  const pieceStatus = findPieceStatus(item, safeIndex);
  const pieceCode = resolvePieceCode(order, item, safeIndex);
  const { pieceSeq, orderTotal } = resolvePieceSeqAndTotal(order, item, safeIndex, pieceCode);

  const routeSteps = resolveRouteSteps(order, item);
  const next = resolveNextStationCode(routeSteps, item, pieceStatus);
  const cnc = isCncPiece(order, item);
  const edges = resolveEdges(item);
  const grain = normalizeGrainDirection(
    item.grainDirection ?? item.grain ?? item.designSnapshot?.material?.grain,
  );

  const extractedDoorMeta = extractDoorPartMetadata(
    item as unknown as Record<string, unknown>,
    item.designSnapshot,
  );
  const doorDisplay = buildDoorSpecDisplay(extractedDoorMeta);

  const snapInstall = item.designSnapshot?.installMeta ?? item.installMeta;
  const unitName = snapInstall?.unitName?.trim() || item.unitName?.trim() || undefined;
  const derivedLeafSide =
    extractedDoorMeta.hingeSide && extractedDoorMeta.hingeSide !== "none"
      ? extractedDoorMeta.hingeSide.toUpperCase()
      : undefined;
  const rawLeafSide = snapInstall?.leafSide || item.leafSide || derivedLeafSide || undefined;
  const leafSideLabel = leafSideLabelFa(rawLeafSide);
  const installPosition = snapInstall?.installPosition?.trim() || item.installPosition?.trim() || undefined;
  const installMeta =
    unitName || leafSideLabel || installPosition
      ? {
          unitName,
          leafSide: rawLeafSide ?? undefined,
          leafSideLabel,
          installPosition,
        }
      : undefined;

  const lengthMm = Math.round(Number(item.lengthMm ?? item.finishedHeight ?? item.height ?? item.length ?? 0));
  const widthMm = Math.round(Number(item.widthMm ?? item.finishedWidth ?? item.width ?? 0));
  const thicknessMm = Math.round(
    Number(item.thicknessMm ?? item.thickness ?? item.designSnapshot?.material?.thicknessMm ?? 16),
  );

  const material = shortenMaterial(
    String(
      item.materialType ??
        item.material ??
        item.designSnapshot?.material?.code ??
        "MDF ۱۶ میل",
    ),
  );

  return {
    pieceCode,
    pieceIndex: safeIndex,
    pieceSeq,
    orderTotal,
    partName: String(item.partName ?? item.name ?? item.designSnapshot?.partName ?? "قطعه کارگاهی").trim(),
    material,
    lengthMm,
    widthMm,
    thicknessMm,
    grain,
    edges,
    routeSteps,
    nextStationCode: next.code,
    nextStationBadge: next.badge,
    nextStationTitle: next.title,
    isCnc: cnc,
    installMeta,
    ...(doorDisplay.summaryLine ? { doorMeta: doorDisplay } : {}),
    ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
    customerName: shortenCustomerName(order),
    projectTitle: String(order?.projectTitle ?? order?.orderName ?? order?.product?.name ?? "").trim(),
    orderCode: String(order?.shortCode ?? order?.code ?? "").trim(),
    designSnapshot: item.designSnapshot ?? null,
  };
}

export function buildOffcutLabelData(offcut: {
  barcode: string;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number | null;
  grainDirection?: string | null;
  shelfLocation?: string | null;
  sourceOrder?: { code?: string | null } | null;
}): OffcutLabelData {
  return {
    barcode: String(offcut.barcode || "").trim(),
    material: shortenMaterial(offcut.materialType || "پرتی MDF"),
    lengthMm: Math.round(Number(offcut.lengthMm) || 0),
    widthMm: Math.round(Number(offcut.widthMm) || 0),
    thicknessMm: Math.round(Number(offcut.thicknessMm) || 16),
    grain: normalizeGrainDirection(offcut.grainDirection),
    shelfLocation: String(offcut.shelfLocation || "انبار پرتی").trim(),
    sourceOrderCode: offcut.sourceOrder?.code?.trim() || undefined,
  };
}
