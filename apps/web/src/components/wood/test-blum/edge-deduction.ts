/**
 * کسر خودکار ضخامت نوار PVC از ابعاد قطعات قبل از ارسال به الگوریتم Nesting
 *
 * هندسه استاندارد کاردو:
 * - نوارهای طولی بالا و پایین (top / bottom = L1 / L2 در امتداد طول/ارتفاع) -> کسر از عرض (width)
 * - نوارهای عرضی چپ و راست (left / right = W1 / W2 در امتداد عرض) -> کسر از طول/ارتفاع (height / length)
 */

import {
  DimensionError,
  resolvePartDimensions,
  webEdgeBands,
  type Allowances,
  type BlockedDimensions,
} from "@warehouse-os/wood-engine/dimensions";
import type { DesignPartSnapshot } from "@/lib/design-library/types";
import type { DoorControlSpecs } from "@/lib/door-spec-metadata";
import type { ColorAssignmentMode } from "@/lib/ral-colors";
import type { WorkflowStep } from "./workflow-generator";

export interface PartEdgeConfig {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
}

export interface RawPartItem extends Allowances {
  customWorkflowSteps?: WorkflowStep[];
  pieceIndices?: number[];
  pieceBarcodes?: Array<string | null | undefined> | null;
  pieceStatuses?: Array<{
    index?: number;
    pieceBarcode?: string | null;
    currentStationCode?: string | null;
    completedStations?: string[] | null;
    status?: string | null;
  }> | null;
  id?: string;
  baseId?: string;
  partKind?: "COMPONENT" | "SUB_ASSEMBLY";
  materialRole?: "VISIBLE_FACADE" | "HIDDEN_SUBSTRUCTURE" | "LAMINATION_CORE";
  materialCostExempt?: boolean;
  replacesPieceBarcode?: string;
  name: string;
  count: number;
  quantity?: number;
  barcode?: string;
  length?: number;
  width: number;
  height?: number;
  thickness?: number;
  finishedWidth?: number;
  finishedHeight?: number;
  material?: string;
  rawMaterial?: string;
  materialId?: string;
  materialProductId?: string;
  materialProductName?: string;
  edgeDeducted?: boolean;
  sheetNestable?: boolean;
  allowRotation?: boolean;
  edges?: PartEdgeConfig;
  edgeThicknessBySide?: Partial<Record<keyof PartEdgeConfig, number>>;
  grain?: "VERTICAL" | "HORIZONTAL" | "NONE";
  edgeThickness?: number;
  pvcCode?: string;
  pvc1mm?: number;
  pvc2mm?: number;
  miter?: string;
  liner?: string;
  steelStrip?: string;
  notes?: string;
  isDoor?: boolean;
  isCnc?: boolean;
  cncReasons?: string[];
  canonicalStationCodes?: string[];
  style?: string;
  design?: any;
  designPartKey?: string;
  designInstanceId?: string;
  /** شناسنامهٔ ثابت قطعهٔ واردشده (DXF/پارامتریک/اکسل) برای حفظ هندسهٔ واقعی */
  designSnapshot?: DesignPartSnapshot | null;
  // فیلدهای تکمیلی تست بلوم و کاردو AI
  sheetIndex?: number;
  sheetNumber?: string;
  cutLength?: number;
  cutWidth?: number;
  x?: number;
  y?: number;
  isRotated?: boolean;
  role?: string;
  workflowPipeline?: string;
  stationCount?: number;
  nextStation?: string | { key: string; stationCode: string; badge: string; title: string; };
  cutStatus?: string;
  cncType?: string;
  hasBackGroove?: boolean;
  hasLedGroove?: boolean;
  hasHingeHoles?: boolean;
  hasMiter45?: boolean;
  doorModelCode?: string;
  ralCode?: string;
  ralNameFa?: string;
  colorHex?: string;
  colorAssignMode?: ColorAssignmentMode;
  itemKind?:
    | "DOOR"
    | "DRAWER"
    | "COVER_PANEL"
    | "COLUMN"
    | "CROWN_PLINTH"
    | "PLINTH"
    | "FLUTED_PANEL"
    | "BODY"
    | "SHELF"
    | "BACK_PANEL"
    | "DRAWER_BOX"
    | "COUNTERTOP"
    | "SPECIAL_PART"
    | "DOOR_CNC"
    | "DOOR_GLASS"
    | "DECOR"
    | "GENERAL";
  hingeSide?: "none" | "left" | "right" | "top";
  hingeCount?: number;
  unitName?: string;
  doorControlSpecs?: DoorControlSpecs;
}

export interface DeductedPartItem extends RawPartItem {
  finishedWidth: number;
  finishedHeight: number;
  width: number;       // برش خام (عرض)
  height: number;      // برش خام (طول / ارتفاع)
  length: number;
  edgeDeducted: boolean;
  deductedThickness: number;
}

export interface EdgeDeductionOptions {
  enabled?: boolean;
  defaultThickness?: number;
  ignoreUnderMm?: number;
}

export function parsePvcCodeToEdges(code?: string): PartEdgeConfig | undefined {
  const c = String(code ?? "")
    .trim()
    .toLowerCase()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  if (!c || c === "0" || c === "none") return undefined;
  switch (c) {
    case "4":
    case "all":
      return { top: true, bottom: true, left: true, right: true };
    case "2t":
    case "2l":
    case "l1l2":
    case "2طول":
      return { top: true, bottom: true, left: false, right: false };
    case "1t":
    case "1l":
    case "l1":
    case "1طول":
      return { top: true, bottom: false, left: false, right: false };
    case "2a":
    case "2w":
    case "w1w2":
    case "2عرض":
      return { top: false, bottom: false, left: true, right: true };
    case "1a":
    case "1w":
    case "w1":
    case "1عرض":
      return { top: false, bottom: false, left: true, right: false };
    case "1t1a":
    case "1l1w":
      return { top: true, bottom: false, left: true, right: false };
    case "2t1a":
    case "2l1w":
      return { top: true, bottom: true, left: true, right: false };
    case "1t2a":
    case "1l2w":
      return { top: true, bottom: false, left: true, right: true };
    default:
      return undefined;
  }
}

export function calculateWebDimensions(part: RawPartItem, options: EdgeDeductionOptions = {}) {
  const { enabled = true, defaultThickness = 2, ignoreUnderMm = 0.5 } = options;
  if (!enabled || part.edgeDeducted) return resolvePartDimensions(part, {});
  const sides = part.edgeThicknessBySide;
  const edges = part.edges ?? parsePvcCodeToEdges(part.pvcCode) ??
    (part.pvc1mm || part.pvc2mm
      ? {
          top: Boolean(part.pvc1mm), bottom: Boolean(part.pvc2mm || part.pvc1mm),
          left: Boolean(part.pvc1mm), right: Boolean(part.pvc1mm),
        }
      : {
          top: sides?.top !== undefined, bottom: sides?.bottom !== undefined,
          left: sides?.left !== undefined, right: sides?.right !== undefined,
        });
  const band = (side: keyof PartEdgeConfig) =>
    edges[side] ? Number(sides?.[side] ?? part.edgeThickness ?? defaultThickness) : 0;
  return resolvePartDimensions(part, webEdgeBands({
    top: band("top"), bottom: band("bottom"), left: band("left"), right: band("right"),
  }), ignoreUnderMm);
}

export function prepareWebPart(
  part: RawPartItem, options: EdgeDeductionOptions = {},
): { status: "OK"; part: DeductedPartItem } | BlockedDimensions {
  const result = calculateWebDimensions(part, options);
  if (result.status === "BLOCKED") return result;
  const { cutDims, finishedDims, edgeBandsMm } = result;
  const maxBand = Math.max(0, ...Object.values(edgeBandsMm));
  const thickness = part.edgeThickness ?? options.defaultThickness ?? 2;
  const deductedThickness = part.edgeDeducted
    ? Number((part as Partial<DeductedPartItem>).deductedThickness ?? 0)
    : maxBand && thickness >= (options.ignoreUnderMm ?? 0.5) ? thickness : maxBand;
  return {
    status: "OK",
    part: {
      ...part,
      finishedWidth: finishedDims.widthMm,
      finishedHeight: finishedDims.heightMm,
      width: cutDims.widthMm,
      height: cutDims.heightMm,
      length: cutDims.heightMm,
      edgeDeducted: Boolean(part.edgeDeducted || maxBand || result.pressOversizePerSideMm ||
        result.cncTrimOversizePerSideMm || cutDims.widthMm !== finishedDims.widthMm ||
        cutDims.heightMm !== finishedDims.heightMm),
      deductedThickness,
    },
  };
}

export function applyEdgeDeduction(parts: RawPartItem[], options: EdgeDeductionOptions = {}): DeductedPartItem[] {
  return (parts || []).map((part) => {
    const result = prepareWebPart(part, options);
    if (result.status === "BLOCKED") throw new DimensionError(result.issues);
    return result.part;
  });
}
