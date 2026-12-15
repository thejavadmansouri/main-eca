/**
 * کتابخانهٔ طراحی و ساخت کاردو — مدل دادهٔ مشترک
 *
 * هر الگو یک «شناسنامهٔ طراحی و ساخت» دارد: هویت، پارامترها، مواد، قطعات،
 * هندسه، عملیات CNC و مسیر تولید. پیش‌نمایش و DXF هر دو از همین مدل ساخته
 * می‌شوند؛ هیچ خروجی دستیِ جدا وجود ندارد.
 *
 * واحد همه‌چیز میلی‌متر است. مبدأ: گوشهٔ بالا-چپ، X به راست، Y به پایین.
 */

export type ProductFamily = "DOOR" | "CABINET" | "CLOSET" | "DESK" | "CUSTOM";

export type FacadeStyle =
  | "FLAT"
  | "SHAKER"
  | "SHAKER_CNC"
  | "GROOVE_V"
  | "GROOVE_H"
  | "DOUBLE_FRAME"
  | "ARCH_CROWN"
  | "GLASS"
  | "DOUBLE_LOBBY"
  | "FLUTED"
  | "LOUVER_SLAT"
  | "DRAWER"
  | "FIXED_PANEL"
  | "DECOR_COLUMN"
  | "CLOSET"
  | "BASE_UNIT"
  | "WALL_UNIT"
  | "TALL_UNIT"
  | "DRAWER_UNIT"
  | "CORNER_UNIT"
  | "SINK_UNIT";

export type ParamType = "number" | "select" | "boolean";

export type CadBitType = "V_BIT" | "BALL_NOSE" | "END_MILL" | "FORM_CUTTER";

export interface GrooveLineSpec {
  /** شماره خط شیار (مبنا ۱) */
  lineIndex: number;
  /** نوع تیغ / فرز */
  bitType?: CadBitType;
  /** قطر تیغ (میلی‌متر) */
  bitDiameterMm?: number;
  /** عمق برش (میلی‌متر) */
  cutDepthMm?: number | null;
  /** فاصله / گام از خط قبلی یا حاشیه (میلی‌متر) */
  spacingMm?: number | null;
  /** تعداد پاس ماشین‌کاری */
  passCount?: number | null;
}

export type ParamValue = number | string | boolean | GrooveLineSpec[];

export interface ParamOption {
  value: string;
  label: string;
}

export interface DesignParamSpec {
  key: string;
  label: string;
  type: ParamType;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: ParamOption[];
  group?: string;
  help?: string;
}

/** منشأ الگو؛ سه نوع منبع کاملاً جدا هستند. */
export type SourceKind =
  | "KARDO_ORIGINAL"
  | "REFERENCE_IMAGE"
  | "GEOMETRY_FILE"
  | "FABRICATION_FILE";

export interface TemplateSource {
  kind: SourceKind;
  label: string;
  author: string;
  license: string;
  url?: string;
  attributionRequired: boolean;
  /** آیا اجازهٔ بازتوزیع فایل/تصویر داخل نرم‌افزار وجود دارد؟ */
  redistributable: boolean;
  note?: string;
}

export type MaterialProvenance = "MODEL_DEFAULT" | "INVENTORY_BOUND" | "WORKSHOP_CONFIRMED";

export type MaterialCore = "MDF" | "PVC" | "HDF" | "GLASS" | "WOOD" | "METAL" | "LED";

export type ColorSlotId = 1 | 2 | 3 | 4 | 5 | "BODY";

export interface EdgeDetailSpec {
  kind: "PVC" | "SOLID_WOOD" | "PAINT" | "MITER_45" | "GROOVE" | "HINGE_BAND" | "NONE";
  bandLabel: string;
  thicknessMm: number;
  miterAngleDeg?: 0 | 45;
  measureFrom?: "LONG_TIP" | "SHORT_TIP";
}

export interface MaterialSpec {
  /** جنس مغزی: MDF، PVC فومیزه، HDF، GLASS (شیشه)، WOOD، ... */
  core: string;
  /** کد واقعی ورق/روکش/شیشه؛ اگر به کالای انبار وصل نشده باشد، کد پیش‌فرض مدل است. */
  code: string;
  finish: string;
  /** رنگ فقط نمایشی است و جای کد کالای انبار را نمی‌گیرد. */
  displayColor: string;
  thicknessMm: number;
  grain: "VERTICAL" | "HORIZONTAL" | "NONE";
  edges: EdgeSpec;
  edgeDetails?: Partial<Record<"L1" | "L2" | "W1" | "W2", EdgeDetailSpec>>;
  /** پرداخت سطح: خام، ملامینه، پی‌وی‌سی، پلی‌اورتان، روکش چوب، شیشه سکوریت */
  coatingType?: "RAW" | "MELAMINE" | "PVC_MEMBRANE" | "POLYURETHANE" | "WOOD_VENEER" | "ACRYLIC" | "TEMPERED_GLASS";
  /** درجهٔ براقیت */
  glossLevel?: "MATTE" | "SATIN" | "GLOSS";
  /** کد نمونهٔ واقعی کارگاه / کاتالوگ */
  realSampleCode?: string;
  /** پوشش وجه پشت قطعه */
  backFinish?: string;
  /** جایگاه رنگ در پالت ۵ رنگی پروژه (رنگ ۱ تا ۵ یا بدنه) */
  colorSlot?: ColorSlotId;
  provenance: MaterialProvenance;
  /** شناسهٔ کالای انبار در صورت اتصال */
  inventoryProductId?: string;
  inventoryProductName?: string;
}

export interface EdgeSpec {
  L1?: string;
  L2?: string;
  W1?: string;
  W2?: string;
}

export type PartCategory =
  | "CARCASS"
  | "FRONT"
  | "GLASS"
  | "HARDWARE"
  | "BACK"
  | "SHELF"
  | "COLUMN"
  | "ACCESSORY";

export type GeomLayer = "OUTLINE" | "INNER" | "GROOVE" | "POCKET" | "HOLE" | "DISPLAY";

export type GeomRole = "cut" | "groove" | "pocket" | "hole" | "display";

export type GeomPrimitive =
  | {
      id: string;
      kind: "line";
      layer: GeomLayer;
      role: GeomRole;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      opId?: string;
      slotKey?: string;
      lineIndex?: number;
      bitType?: CadBitType;
      bitDiameterMm?: number;
      cutDepthMm?: number | null;
      passCount?: number | null;
    }
  | {
      id: string;
      kind: "rect";
      layer: GeomLayer;
      role: GeomRole;
      x: number;
      y: number;
      w: number;
      h: number;
      opId?: string;
      slotKey?: string;
      fill?: string;
      label?: string;
    }
  | {
      id: string;
      kind: "circle";
      layer: GeomLayer;
      role: GeomRole;
      cx: number;
      cy: number;
      r: number;
      opId?: string;
      slotKey?: string;
    }
  | {
      id: string;
      kind: "arc";
      layer: GeomLayer;
      role: GeomRole;
      cx: number;
      cy: number;
      r: number;
      startDeg: number;
      endDeg: number;
      opId?: string;
      slotKey?: string;
    }
  | {
      id: string;
      kind: "polyline";
      layer: GeomLayer;
      role: GeomRole;
      points: Array<[number, number]>;
      closed?: boolean;
      opId?: string;
      slotKey?: string;
    };

export interface CrossSectionSpec {
  kind: "GROOVE" | "GLASS_SEAT" | "MITER_EDGE";
  title: string;
  thicknessMm: number;
  widthMm?: number;
  depthMm?: number | null;
  glassThicknessMm?: number;
  miterAngleDeg?: number;
  measureFrom?: "LONG_TIP" | "SHORT_TIP";
  lineSummaries?: GrooveLineSpec[];
}

export interface DesignGeometry {
  widthMm: number;
  heightMm: number;
  unit: "mm";
  origin: "TOP_LEFT";
  axes: "X_RIGHT_Y_DOWN";
  primitives: GeomPrimitive[];
  crossSections?: CrossSectionSpec[];
}

export interface GlassSpec {
  openingShape: "RECT" | "ARCH";
  rows: number;
  cols: number;
  /** اندازهٔ نمایان دهانه (خالص داخل قاب) */
  visibleWidthMm: number;
  visibleHeightMm: number;
  /** اندازهٔ سفارش شیشه (با احتساب نشیمن پاکت و لقی مجاز) */
  orderWidthMm: number;
  orderHeightMm: number;
  thicknessMm: number;
  /** عرض نشیمن / پاکت شیشه روی قاب */
  seatWidthMm: number;
  /** عمق نشیمن شیشه (تأیید فنی) */
  seatDepthMm: number | null;
  /** لقی کل شیشه داخل پاکت (پیش‌فرض ۲ میلی‌متر) */
  clearanceMm: number;
  retentionMethod: "BEAD" | "SILICONE" | "CLIP" | "GROOVE";
  glassType: string;
}

export interface HardwareSpec {
  swing?: "LEFT" | "RIGHT" | "TOP" | "BOTTOM" | "DOUBLE" | "SLIDING" | "FIXED";
  hingeType?: "SOFT_CLOSE" | "INSET" | "BLIND_CORNER" | "PUSH_MAGNET" | "AVENTOS_LIFT";
  hingeCount?: number;
  hingeCupDiameterMm?: number;
  hingeCupDepthMm?: number;
  hingeEdgeCenterMm?: number;
  hingeCupOffsetsMm?: number[];
  remainingThicknessMm?: number;
  handleType?: "TWO_HOLE" | "KNOB" | "HIDDEN_PROFILE" | "PUSH_TO_OPEN" | "NONE";
  handleCCMm?: number;
  handleEdgeOffsetMm?: number;
}

export interface FacadeDetailSpec {
  steelStrip?: {
    enabled: boolean;
    color: "GOLD" | "SILVER" | "BLACK" | "CUSTOM";
    customColor?: string;
    orientation: "V" | "H";
    offsetMm: number;
    widthMm: number;
    lengthMm: number;
    grooveDepthMm: number | null;
  };
  linerLed?: {
    enabled: boolean;
    orientation: "V" | "H";
    offsetMm: number;
    widthMm: number;
    lengthMm: number;
    grooveDepthMm: number | null;
  };
}

export interface PartInstallMeta {
  usageKind?:
    | "CABINET_DOOR"
    | "DRAWER_FRONT"
    | "FIXED_PANEL"
    | "DECOR_COLUMN"
    | "CARCASS"
    | "ROOM_DOOR"
    | "CLOSET_DOOR"
    | "GLASS_PANE"
    | "ACCESSORY";
  unitCode?: string;
  unitName?: string;
  unitInstanceId?: string;
  slotKey?: string;
  installPosition?: string;
  leafSide?: "LEFT" | "RIGHT" | "PAIR" | "SINGLE" | "TOP" | "BOTTOM" | "CENTER";
  pairedWithKey?: string;
  installSequence?: number;
  packGroup?: string;
  installLabelText?: string;
  continuousGrain?: boolean;
  grainGroupCode?: string;
  /** آیا قطعه مثل تاج/پاخور بین چند یونیت مشترک است؟ */
  sharedGroupKey?: string;
}

export interface DesignPart {
  /** شناسهٔ پایدار داخل الگو، مثل leaf / stile-left / carcass-left */
  key: string;
  name: string;
  category: PartCategory;
  /** تعداد در هر واحد سفارش (مثلاً هر یونیت ۱ عدد لنگه چپ) */
  quantityPerUnit: number;
  raw: { lengthMm: number; widthMm: number; thicknessMm: number };
  final: { lengthMm: number; widthMm: number; thicknessMm: number };
  grain: "VERTICAL" | "HORIZONTAL" | "NONE";
  edge: EdgeSpec;
  /** وجه کار: FRONT یعنی عملیات روی وجه رو اندازه‌گیری می‌شود. */
  workFace: "FRONT" | "BACK" | "EDGE";
  measureFrom: "OUTER" | "INNER" | "CENTER" | "LONG_TIP" | "SHORT_TIP";
  material: MaterialSpec;
  /** هندسهٔ همین قطعه برای DXF و پیش‌نمایش قطعه */
  geometry: GeomPrimitive[];
  /** برای نماها: سبک و پارامترهای نما */
  facade?: { style: FacadeStyle; params: Record<string, ParamValue> };
  /** مشخصات شیشه برای قطعات دستهٔ GLASS */
  glassSpec?: GlassSpec;
  /** مشخصات یراق و سوراخ‌کاری روی همین قطعه */
  hardwareSpec?: HardwareSpec;
  /** جزئیات لاینر/نوار استیل روی نما */
  facadeDetails?: FacadeDetailSpec;
  /** مشخصات نصب، لنگه، یونیت، لیبل و پیوستگی رگه */
  installMeta?: PartInstallMeta;
}

export type CncOperationType = "GROOVE" | "POCKET" | "DRILL" | "PROFILE" | "ENGRAVE";

export type DepthSource = "MODEL_FORMULA" | "SOURCE_FILE" | "TECH_APPROVED" | "UNSET";

export interface CncOperation {
  id: string;
  partKey: string;
  face: "FRONT" | "BACK" | "EDGE";
  type: CncOperationType;
  label: string;
  /** شناسهٔ هندسه‌هایی که این عملیات روی آن‌ها اجرا می‌شود */
  geometryIds: string[];
  widthMm?: number;
  /** عمق نهایی به میلی‌متر؛ null یعنی هنوز تعیین نشده و نباید حدس زده شود. */
  depthMm: number | null;
  depthSource: DepthSource;
  /** عمق از روی کدام سطح اندازه گرفته می‌شود */
  depthReference: "FRONT_FACE" | "BACK_FACE" | "EDGE";
  toolFamily: string | null;
  toolProfile?: string | null;
  passes: number | null;
  passDepthMm: number | null;
  lineOverrides?: GrooveLineSpec[];
  order: number;
  prerequisite: string[];
  requiresApproval: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  machineProfileId?: string | null;
  /** نسخهٔ الگو و امضای پارامترها در لحظهٔ تأیید فنی؛ با تغییر هندسه/ضخامت باطل می‌شود. */
  approvedVersion?: string | null;
  paramsSignature?: string | null;
}

export type RouteKind =
  | "CUT"
  | "CNC"
  | "EDGE"
  | "SAND"
  | "FINISH"
  | "ASSEMBLY"
  | "PACK"
  | "GLASS"
  | "HARDWARE";

export interface RouteStep {
  id: string;
  kind: RouteKind;
  stationCode: string;
  title: string;
  /** فقط اگر واقعاً برای این خانوادهٔ قطعه لازم است */
  required: boolean;
  prerequisite?: string;
  qc?: string;
  next?: string;
}

export interface PartRoute {
  partFamily: string;
  partKeys: string[];
  steps: RouteStep[];
}

export type DesignReadiness = "DESIGN_READY" | "PRODUCTION_READY" | "BLOCKED";

export interface ReadinessIssue {
  code: string;
  label: string;
  severity: "blocker" | "warning";
  partKey?: string;
  opId?: string;
}

/** تنظیمات مستقل هر لنگه یا پیشانی کشو روی یک یونیت کابینت */
export interface UnitLeafConfig {
  slotKey: string;
  label: string;
  kind: "DOOR" | "DRAWER" | "FIXED_PANEL";
  leafSide: "LEFT" | "RIGHT" | "TOP" | "BOTTOM" | "SINGLE";
  pairedWithKey?: string;
  style: FacadeStyle;
  colorSlot: ColorSlotId;
  displayColor?: string;
  realSampleCode?: string;
  coatingType?: MaterialSpec["coatingType"];
  glossLevel?: MaterialSpec["glossLevel"];
  backFinish?: string;
  frameWidth?: number;
  borderLeft?: number;
  borderTop?: number;
  borderRight?: number;
  borderBottom?: number;
  panelShape?: "FLAT" | "RAISED" | "ARCH";
  panelThickness?: number;
  grooveCount?: number;
  grooveDirection?: "V" | "H";
  groovePitch?: number;
  grooveMargin?: number;
  grooveWidth?: number;
  grooveStartMm?: number;
  grooveEndMm?: number;
  grooveLines?: GrooveLineSpec[];
  slatCount?: number;
  slatWidth?: number;
  slatGap?: number;
  crownRise?: number;
  crownMode?: "INTERNAL" | "OUTLINE";
  glass?: boolean;
  glassOpeningShape?: "RECT" | "ARCH";
  glassThickness?: number;
  glassRebate?: number;
  glassSeatDepthMm?: number | null;
  glassRetention?: GlassSpec["retentionMethod"];
  glassType?: string;
  rows?: number;
  cols?: number;
  /** اندازهٔ دستی/ثابت در صورت قفل‌کردن توسط فروشنده؛ تغییر عرض یونیت آن را بی‌خبر پاک نمی‌کند */
  manualWidthMm?: number | null;
  manualHeightMm?: number | null;
  miterEdges?: Partial<Record<"L1" | "L2" | "W1" | "W2", boolean>>;
  miterMeasureFrom?: "LONG_TIP" | "SHORT_TIP";
  swing?: "LEFT" | "RIGHT" | "TOP" | "BOTTOM";
  hingeType?: HardwareSpec["hingeType"];
  hingeCount?: number;
  hingeCupDepthMm?: number;
  handleType?: HardwareSpec["handleType"];
  handleCCMm?: number;
  handleEdgeOffsetMm?: number;
  continuousGrain?: boolean;
  grainGroupCode?: string;
  steelStripColor?: "NONE" | "GOLD" | "SILVER" | "BLACK" | "CUSTOM";
  steelStripWidthMm?: number;
  linerLed?: boolean;
  linerWidthMm?: number;
  notes?: string;
}

export interface UnitOpeningBounds {
  slotKey: string;
  label: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  leafWidthMm: number;
  leafHeightMm: number;
  isManualWidth?: boolean;
  isManualHeight?: boolean;
}

export interface DesignBuild {
  templateCode: string;
  templateVersion: string;
  nameFa: string;
  family: ProductFamily;
  style: FacadeStyle;
  params: Record<string, ParamValue>;
  /** امضای قطعی هندسه و ضخامت برای تشخیص تغییر پس از تأیید فنی */
  paramsSignature?: string;
  unit: "mm";
  geometry: DesignGeometry;
  parts: DesignPart[];
  cncOps: CncOperation[];
  routes: PartRoute[];
  materials: MaterialSpec[];
  /** در یونیت‌های کابینت: دهانه‌ها و تنظیمات مستقل هر لنگه/کشو */
  unitOpenings?: UnitOpeningBounds[];
  leafConfigs?: Record<string, UnitLeafConfig>;
  /** پالت ۵ رنگ پروژه */
  colorPalette?: Record<string, { label: string; color: string; code: string }>;
  readiness: {
    design: DesignReadiness;
    production: DesignReadiness;
    issues: ReadinessIssue[];
  };
  source: TemplateSource;
}

export interface DesignTemplate {
  code: string;
  version: string;
  nameFa: string;
  family: ProductFamily;
  style: FacadeStyle;
  category: string;
  description: string;
  /** نوع محصولی که این الگو برایش قابل انتخاب است */
  productTypes: ProductFamily[];
  tags: string[];
  source: TemplateSource;
  params: DesignParamSpec[];
  defaults: Record<string, ParamValue>;
  build: (
    params: Record<string, ParamValue>,
    leafConfigs?: Record<string, UnitLeafConfig>,
  ) => DesignBuild;
}

/** پروفایل فنی تأییدشدهٔ کارگاه برای یک عملیات */
export interface TechnicalApproval {
  opId: string;
  depthMm: number;
  toolFamily: string;
  machineProfileId: string;
  approvedBy: string;
  approvedAt: string;
  approvedVersion?: string;
  paramsSignature?: string;
}

export interface ReadinessOverride {
  approvals: Record<string, TechnicalApproval>;
  machineProfileConfirmed: boolean;
}

export interface DesignSnapshotMeta {
  templateCode: string;
  templateVersion: string;
  nameFa: string;
  family: ProductFamily;
  style: FacadeStyle;
  params: Record<string, ParamValue>;
  paramsSignature?: string;
  source: TemplateSource;
  readiness: DesignBuild["readiness"];
}

/** خلاصه‌ای که همراه هر ردیف برش ذخیره می‌شود. */
export interface DesignPartSnapshot extends DesignSnapshotMeta {
  designInstanceId?: string | null;
  partKey: string;
  partName: string;
  category: PartCategory;
  geometry: DesignGeometry;
  cncOps: CncOperation[];
  route: PartRoute | null;
  material: MaterialSpec;
  workFace: "FRONT" | "BACK" | "EDGE";
  glassSpec?: GlassSpec;
  hardwareSpec?: HardwareSpec;
  facadeDetails?: FacadeDetailSpec;
  installMeta?: PartInstallMeta;
}
