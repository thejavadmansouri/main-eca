import type { CanonicalBomItem } from "@warehouse-os/wood-engine";
import type { Facade } from "@/components/wood/facade-editor";
import type { RawPartItem } from "@/components/wood/test-blum/edge-deduction";
import type { WorkflowStep } from "@/components/wood/test-blum/workflow-generator";
import type { ColorAssignmentMode } from "@/lib/ral-colors";
import type {
  CncOperation,
  DesignBuild,
  DesignPartSnapshot,
  GlassSpec,
  PartCategory,
  PartInstallMeta,
  RouteStep,
} from "@/lib/design-library/types";

export type ProductType = "" | "CABINET" | "DOOR" | "FACADE" | "CLOSET" | "DESK" | "CUSTOM";

export type TechnicalReadinessStatus =
  | ""
  | "READY_DESIGN"
  | "COLLABORATOR_DIMENSIONS"
  | "NEEDS_MEASUREMENT"
  | "PRELIMINARY_ESTIMATE";

export interface CustomPartItem {
  notes?: string;
  isDoor?: boolean;
  isCnc?: boolean;
  section?: ProductType;
  facade?: Facade;
  thicknessMm?: number;
  id: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  count: number;
  price?: number;
  partType?: "CARCASS" | "DOOR" | "DRAWER" | "BACK" | "SHELF" | "RAIL" | "GLASS" | "CUSTOM";
  material?: string;
  rawMaterial?: string;
  materialProductId?: string;
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  grain?: "VERTICAL" | "HORIZONTAL" | "NONE";
  isFromOffcut?: boolean;
  /** نسخهٔ ثابت شناسنامهٔ طراحی و ساخت (فقط برای قطعات کتابخانه) */
  design?: DesignBuild;
  designInstanceId?: string;
  designPartKey?: string;
  designWorkFace?: "FRONT" | "BACK" | "EDGE";
  designOps?: CncOperation[];
  designRoute?: DesignBuild["routes"][number] | null;
  designStatus?: string;
  /** تیراژ مستقل طرح در `count` حساب شده؛ از ضرب مجدد تیراژ بخش معاف است. */
  ignoreSectionRun?: boolean;
  sheetNestable?: boolean;
  partKind?: "COMPONENT" | "SUB_ASSEMBLY";
  materialRole?: "VISIBLE_FACADE" | "HIDDEN_SUBSTRUCTURE" | "LAMINATION_CORE";
  materialCostExempt?: boolean;
  // فیلدهای نسخهٔ طرح که از AppliedDesignPart همراه ردیف می‌آیند (مسیر تولید/اپراتور)
  unitRun?: number;
  quantityPerUnit?: number;
  materialCore?: string;
  partCategory?: PartCategory;
  designSnapshot?: DesignPartSnapshot;
  glassSpec?: GlassSpec;
  installMeta?: PartInstallMeta;
  sharedGroupKey?: string;
  unitName?: string;
  customWorkflowSteps?: WorkflowStep[];
  canonicalStationCodes?: string[];
  cncReasons?: string[];
  designRouteSteps?: RouteStep[];
  pieceBarcodes?: RawPartItem["pieceBarcodes"];
  pieceStatuses?: RawPartItem["pieceStatuses"];
  edgeThicknessBySide?: RawPartItem["edgeThicknessBySide"];
  materialId?: string;
  materialProductName?: string;
  doorModelCode?: string;
  ralCode?: string;
  ralNameFa?: string;
  colorHex?: string;
  colorAssignMode?: ColorAssignmentMode;
  itemKind?: RawPartItem["itemKind"];
  hingeSide?: RawPartItem["hingeSide"];
  hingeCount?: number;
  hasHingeHoles?: boolean;
  steelStrip?: string;
  liner?: string;
  miter?: string;
  pvcCode?: string;
  cncOversizeMm?: number;
  hasMiter45?: boolean;
  hasLedGroove?: boolean;
  hasBackGroove?: boolean;
  doorControlSpecs?: RawPartItem["doorControlSpecs"];
  polygonEdgeSpecs?: CanonicalBomItem["polygonEdgeSpecs"];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: CanonicalBomItem["plateKind"];
}
