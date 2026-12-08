/**
 * کسر خودکار ضخامت نوار PVC از ابعاد قطعات قبل از ارسال به الگوریتم Nesting
 * 
 * هندسه:
 * - نوارهای بالا و پایین (top / bottom) به عرض (height) اضافه می‌شوند -> کسر از height
 * - نوارهای چپ و راست (left / right) به طول (width) اضافه می‌شوند -> کسر از width
 */

import type { DesignPartSnapshot } from "@/lib/design-library/types";
import type { WorkflowStep } from "./workflow-generator";

export interface PartEdgeConfig {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
}

export interface RawPartItem {
  customWorkflowSteps?: WorkflowStep[];
  pieceIndices?: number[];
  id?: string;
  baseId?: string;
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
  materialId?: string;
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

export function applyEdgeDeduction(parts: RawPartItem[], options: EdgeDeductionOptions = {}): DeductedPartItem[] {
  const {
    enabled = true,
    defaultThickness = 2,
    ignoreUnderMm = 0.5,
  } = options;

  return (parts || []).map((part) => {
    const rawW = part.width !== undefined ? Number(part.width) : (Number(part.length) || 0);
    const rawH = part.height !== undefined ? Number(part.height) : (Number(part.length) || 0);
    const finishedWidth = rawW;
    const finishedHeight = rawH;

    if (!enabled || (!part.edges && !part.pvc1mm && !part.pvc2mm)) {
      return {
        ...part,
        finishedWidth,
        finishedHeight,
        width: finishedWidth,
        height: finishedHeight,
        length: finishedHeight,
        edgeDeducted: false,
        deductedThickness: 0,
      };
    }

    const thickness = Number(part.edgeThickness ?? defaultThickness);

    if (thickness < ignoreUnderMm) {
      return {
        ...part,
        finishedWidth,
        finishedHeight,
        width: finishedWidth,
        height: finishedHeight,
        length: finishedHeight,
        edgeDeducted: false,
        deductedThickness: 0,
      };
    }

    const e = part.edges || {
      top: Boolean(part.pvc1mm),
      bottom: Boolean(part.pvc2mm || part.pvc1mm),
      left: Boolean(part.pvc1mm),
      right: Boolean(part.pvc1mm),
    };

    const band = (side: keyof PartEdgeConfig) => {
      const mm = part.edgeThicknessBySide?.[side] ?? thickness;
      return e[side] && mm >= ignoreUnderMm ? mm : 0;
    };
    const deductW = band("left") + band("right");
    const deductH = band("top") + band("bottom");

    const cutWidth = Math.max(10, Number((finishedWidth - deductW).toFixed(1)));
    const cutHeight = Math.max(10, Number((finishedHeight - deductH).toFixed(1)));

    return {
      ...part,
      finishedWidth,
      finishedHeight,
      width: cutWidth,
      height: cutHeight,
      length: cutHeight,
      edgeDeducted: deductW > 0 || deductH > 0,
      deductedThickness: thickness,
    };
  });
}
