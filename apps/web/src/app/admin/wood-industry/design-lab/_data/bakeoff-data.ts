export type WorkshopStationCode =
  | "SAW"
  | "VENEER_PRESS"
  | "EDGE"
  | "CNC"
  | "DRILL"
  | "SANDING"
  | "VACUUM"
  | "PAINT"
  | "ASSM"
  | "QC_PACK";

export type StationTone =
  | "blue"
  | "amber"
  | "cyan"
  | "violet"
  | "slate"
  | "teal"
  | "rose"
  | "green";

export interface WorkshopStationMeta {
  code: WorkshopStationCode;
  nameFa: string;
  shortFa: string;
  order: number;
  tone: StationTone;
  activePiecesCount: number;
  operatorCount: number;
}

export type PieceWorkState = "done" | "in_progress" | "pending" | "defective";

export interface OrderSheetPiece {
  id: string;
  code: string;
  nameFa: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  qty: number;
  edgeBands: string;
  hasCnc: boolean;
  currentStation: WorkshopStationCode;
  workState: PieceWorkState;
  defectReasonFa?: string;
}

export interface OrderSheetGroup {
  sheetId: string;
  sheetCode: string;
  materialName: string;
  dimensionsLabel: string;
  pieces: OrderSheetPiece[];
}

export interface LiveOrderItem {
  id: string;
  code: string;
  projectTitle: string;
  customerName: string;
  productSummary: string;
  currentStage: WorkshopStationCode;
  operatorName: string;
  dueDateFa: string;
  delayed: boolean;
  delayReasonFa?: string;
  priority: "HIGH" | "NORMAL";
  piecesTotal: number;
  piecesDone: number;
  progressPercent: number;
  stationPieceCounts: Partial<Record<WorkshopStationCode, number>>;
  sheets: OrderSheetGroup[];
}

export interface PendingIntakeOrder {
  id: string;
  code: string;
  projectTitle: string;
  customerName: string;
  stageCode: "CNC_APPROVAL" | "MEASUREMENT" | "READY_RELEASE";
  stageLabelFa: string;
  estimatedAmountToman: number;
  piecesEstimate: number;
  updatedAtFa: string;
}

export type StudioRowKind =
  | "col_stave"
  | "door_frame"
  | "hood_arch"
  | "coffeebar_glass"
  | "corner_miter";

export interface EdgeBandSides {
  L1: number;
  L2: number;
  W1: number;
  W2: number;
}

export interface StudioParametricRow {
  rowId: string;
  rowOrder: number;
  code: string;
  titleFa: string;
  kind: StudioRowKind;
  kindLabelFa: string;
  heightMm: number;
  widthMm: number;
  thicknessMm: number;
  qty: number;
  edges: EdgeBandSides;
  coatingFa: string;
  cncRequired: boolean;
  stavesCount?: number;
  frameWidthMm?: number;
  radiusMm?: number;
  miterAngleDeg?: number;
  warningFa?: string;
}

export interface NestingPlacedPart {
  partId: string;
  code: string;
  labelFa: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotated: boolean;
  hasCnc: boolean;
  tone: "sky" | "amber" | "emerald" | "violet";
}

export interface NestingSheetPlan {
  sheetId: string;
  sheetCode: string;
  materialName: string;
  sheetLengthMm: number;
  sheetWidthMm: number;
  wastePercent: number;
  usablePercent: number;
  parts: NestingPlacedPart[];
}

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

export function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

export function formatTomanFa(amount: number): string {
  return `${toFaDigits(amount.toLocaleString("en-US"))} تومان`;
}

export function computeRowAreaSqm(row: StudioParametricRow): number {
  return Number((((row.heightMm * row.widthMm) / 1_000_000) * row.qty).toFixed(2));
}

export const WORKSHOP_STATIONS: WorkshopStationMeta[] = [
  { code: "SAW", nameFa: "برش ورق", shortFa: "برش", order: 1, tone: "blue", activePiecesCount: 28, operatorCount: 2 },
  { code: "VENEER_PRESS", nameFa: "پرس روکش", shortFa: "پرس روکش", order: 2, tone: "amber", activePiecesCount: 12, operatorCount: 1 },
  { code: "EDGE", nameFa: "نوار لبه", shortFa: "نوارکاری", order: 3, tone: "cyan", activePiecesCount: 34, operatorCount: 2 },
  { code: "CNC", nameFa: "سی‌ان‌سی و ابزار", shortFa: "سی‌ان‌سی", order: 4, tone: "violet", activePiecesCount: 19, operatorCount: 2 },
  { code: "DRILL", nameFa: "سوراخ‌کاری و لولا", shortFa: "سوراخ‌کاری", order: 5, tone: "slate", activePiecesCount: 16, operatorCount: 1 },
  { code: "SANDING", nameFa: "سنباده و زیرسازی", shortFa: "سنباده", order: 6, tone: "amber", activePiecesCount: 21, operatorCount: 2 },
  { code: "VACUUM", nameFa: "پرس وکیوم ممبران", shortFa: "وکیوم", order: 7, tone: "teal", activePiecesCount: 9, operatorCount: 1 },
  { code: "PAINT", nameFa: "رنگ و پلی‌اورتان", shortFa: "رنگ", order: 8, tone: "rose", activePiecesCount: 14, operatorCount: 2 },
  { code: "ASSM", nameFa: "مونتاژ", shortFa: "مونتاژ", order: 9, tone: "blue", activePiecesCount: 11, operatorCount: 2 },
  { code: "QC_PACK", nameFa: "کنترل کیفیت و بسته‌بندی", shortFa: "کنترل نهایی", order: 10, tone: "green", activePiecesCount: 15, operatorCount: 2 },
];

export const LIVE_ORDERS: LiveOrderItem[] = [
  {
    id: "ord-084",
    code: "WD-1405-084",
    projectTitle: "کابینت نئوکلاسیک آشپزخانه واحد ۴۰۲",
    customerName: "مهندس رضایی",
    productSummary: "ام‌دی‌اف ۱۸ میل خام + رنگ پلی‌اورتان مات",
    currentStage: "CNC",
    operatorName: "حسین کریمی",
    dueDateFa: "۱۴۰۵/۰۹/۲۸",
    delayed: true,
    delayReasonFa: "انتظار تعویض تیغه ابزارقاب ۶ میلی‌متری در ایستگاه CNC",
    priority: "HIGH",
    piecesTotal: 42,
    piecesDone: 23,
    progressPercent: 55,
    stationPieceCounts: {
      SAW: 0,
      EDGE: 4,
      CNC: 14,
      DRILL: 5,
      SANDING: 8,
      PAINT: 6,
      QC_PACK: 5,
    },
    sheets: [
      {
        sheetId: "sh-084-1",
        sheetCode: "SH-01",
        materialName: "ام‌دی‌اف خام ۱۸ میل آرین‌سینا",
        dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-084-1",
            code: "D-01",
            nameFa: "درب قاب‌دار ایستاده چپ",
            lengthMm: 2150,
            widthMm: 597,
            thicknessMm: 18,
            qty: 2,
            edgeBands: "۴ طرف ۲ میل",
            hasCnc: true,
            currentStation: "CNC",
            workState: "in_progress",
          },
          {
            id: "p-084-2",
            code: "H-02",
            nameFa: "هلال هود قوسی R100",
            lengthMm: 900,
            widthMm: 620,
            thicknessMm: 18,
            qty: 1,
            edgeBands: "طولی ۱ و ۲",
            hasCnc: true,
            currentStation: "CNC",
            workState: "defective",
            defectReasonFa: "لب‌پریدگی لبه قوس در پاس اول CNC — نیاز به برش مجدد",
          },
          {
            id: "p-084-3",
            code: "C-04",
            nameFa: "ستون ۶ لت شیاردار کنار یخچال",
            lengthMm: 2400,
            widthMm: 450,
            thicknessMm: 16,
            qty: 2,
            edgeBands: "۲ طرف طولی",
            hasCnc: true,
            currentStation: "SANDING",
            workState: "done",
          },
        ],
      },
      {
        sheetId: "sh-084-2",
        sheetCode: "SH-02",
        materialName: "ام‌دی‌اف خام ۱۶ میل پشت‌کمدی",
        dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-084-4",
            code: "B-07",
            nameFa: "بدنه باکس هوایی ۹۰ سانتی",
            lengthMm: 900,
            widthMm: 320,
            thicknessMm: 16,
            qty: 6,
            edgeBands: "جلو ۱ میل",
            hasCnc: false,
            currentStation: "DRILL",
            workState: "pending",
          },
        ],
      },
    ],
  },
  {
    id: "ord-089",
    code: "WD-1405-089",
    projectTitle: "کمد دیواری و کلوزت مستر پروژه نیاوران",
    customerName: "خانم شریفی",
    productSummary: "روکش چوب بلوط طبیعی + پلی‌استر نیمه‌مات",
    currentStage: "EDGE",
    operatorName: "مهدی صادقی",
    dueDateFa: "۱۴۰۵/۱۰/۰۲",
    delayed: false,
    priority: "NORMAL",
    piecesTotal: 56,
    piecesDone: 20,
    progressPercent: 36,
    stationPieceCounts: {
      SAW: 6,
      VENEER_PRESS: 10,
      EDGE: 22,
      DRILL: 10,
      ASSM: 8,
    },
    sheets: [
      {
        sheetId: "sh-089-1",
        sheetCode: "SH-01",
        materialName: "ام‌دی‌اف روکش بلوط ۱۸ میل",
        dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-089-1",
            code: "W-11",
            nameFa: "درب کمد قدی کلوزت",
            lengthMm: 2380,
            widthMm: 496,
            thicknessMm: 18,
            qty: 4,
            edgeBands: "۴ طرف چوب",
            hasCnc: false,
            currentStation: "EDGE",
            workState: "in_progress",
          },
          {
            id: "p-089-2",
            code: "W-12",
            nameFa: "طبقه کشودار جواهرات",
            lengthMm: 864,
            widthMm: 520,
            thicknessMm: 18,
            qty: 5,
            edgeBands: "جلو ۲ میل",
            hasCnc: false,
            currentStation: "DRILL",
            workState: "done",
          },
        ],
      },
    ],
  },
  {
    id: "ord-091",
    code: "WD-1405-091",
    projectTitle: "درب‌های داخلی پلی‌اورتان برج سرو (۱۲ لنگه)",
    customerName: "گروه ساختمانی سرو",
    productSummary: "چهارچوب چوب روسی + رویه ۸ میل CNC برجسته",
    currentStage: "QC_PACK",
    operatorName: "علیرضا بهرامی",
    dueDateFa: "۱۴۰۵/۰۹/۲۶",
    delayed: false,
    priority: "HIGH",
    piecesTotal: 24,
    piecesDone: 22,
    progressPercent: 92,
    stationPieceCounts: {
      PAINT: 2,
      QC_PACK: 15,
    },
    sheets: [
      {
        sheetId: "sh-091-1",
        sheetCode: "SH-01",
        materialName: "ام‌دی‌اف ۸ میل واناچای رویه درب",
        dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-091-1",
            code: "DR-01",
            nameFa: "رویه درب ورودی لابی دوپله",
            lengthMm: 2120,
            widthMm: 920,
            thicknessMm: 8,
            qty: 12,
            edgeBands: "بدون نوار",
            hasCnc: true,
            currentStation: "QC_PACK",
            workState: "done",
          },
        ],
      },
    ],
  },
  {
    id: "ord-094",
    code: "WD-1405-094",
    projectTitle: "کافی‌بار شیشه‌خور و باکس جزیره",
    customerName: "استودیو معماری آریا",
    productSummary: "وکیوم ممبران طوسی مات + ابزار پله‌ای",
    currentStage: "VACUUM",
    operatorName: "سعید اکبری",
    dueDateFa: "۱۴۰۵/۱۰/۰۴",
    delayed: false,
    priority: "NORMAL",
    piecesTotal: 30,
    piecesDone: 17,
    progressPercent: 57,
    stationPieceCounts: {
      CNC: 4,
      SANDING: 6,
      VACUUM: 9,
      ASSM: 4,
    },
    sheets: [
      {
        sheetId: "sh-094-1",
        sheetCode: "SH-01",
        materialName: "ام‌دی‌اف ۱۶ میل خام وکیوم‌پذیر",
        dimensionsLabel: "۲۴۴۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-094-1",
            code: "CB-01",
            nameFa: "نمای کافی‌بار قاب شیشه‌خور",
            lengthMm: 850,
            widthMm: 580,
            thicknessMm: 16,
            qty: 4,
            edgeBands: "روکش وکیوم",
            hasCnc: true,
            currentStation: "VACUUM",
            workState: "in_progress",
          },
        ],
      },
    ],
  },
  {
    id: "ord-096",
    code: "WD-1405-096",
    projectTitle: "پانل دیواری و میز تی‌وی فارسی‌بر",
    customerName: "آقای محمودی",
    productSummary: "هایگلاس ترک سفید + نوار لبه هم‌رنگ ۱ میل",
    currentStage: "SAW",
    operatorName: "رضا نوروزی",
    dueDateFa: "۱۴۰۵/۱۰/۰۸",
    delayed: true,
    delayReasonFa: "تاخیر در تامین ۲ ورق هایگلاس کد AGT-734 از انبار",
    priority: "HIGH",
    piecesTotal: 18,
    piecesDone: 4,
    progressPercent: 22,
    stationPieceCounts: {
      SAW: 10,
      EDGE: 4,
    },
    sheets: [
      {
        sheetId: "sh-096-1",
        sheetCode: "SH-01",
        materialName: "هایگلاس AGT سفید براق ۱۸ میل",
        dimensionsLabel: "۲۸۰۰ × ۱۲۲۰ میلی‌متر",
        pieces: [
          {
            id: "p-096-1",
            code: "TV-01",
            nameFa: "باکس معلق میز تلویزیون فارسی‌بر",
            lengthMm: 2200,
            widthMm: 420,
            thicknessMm: 18,
            qty: 2,
            edgeBands: "فارسی ۴۵ درجه",
            hasCnc: false,
            currentStation: "SAW",
            workState: "pending",
          },
        ],
      },
    ],
  },
];

export const PENDING_INTAKE_ORDERS: PendingIntakeOrder[] = [
  {
    id: "pend-098",
    code: "WD-1405-098",
    projectTitle: "درب‌های رختکن مجموعه ورزشی سپهر",
    customerName: "باشگاه سپهر",
    stageCode: "CNC_APPROVAL",
    stageLabelFa: "منتظر تایید نهایی نقشه CNC",
    estimatedAmountToman: 148_500_000,
    piecesEstimate: 36,
    updatedAtFa: "۳۵ دقیقه پیش",
  },
  {
    id: "pend-099",
    code: "WD-1405-099",
    projectTitle: "آشپزخانه مدرن پنت‌هاوس زعفرانیه",
    customerName: "مهندس کاظمی",
    stageCode: "MEASUREMENT",
    stageLabelFa: "در انتظار اندازه‌گیری مجدد محل",
    estimatedAmountToman: 265_000_000,
    piecesEstimate: 64,
    updatedAtFa: "۲ ساعت پیش",
  },
  {
    id: "pend-101",
    code: "WD-1405-101",
    projectTitle: "پیشخوان و کتابخانه دفتر مرکزی پارس",
    customerName: "هلدینگ پارس",
    stageCode: "READY_RELEASE",
    stageLabelFa: "پیش‌پرداخت تایید شد — آماده آزادسازی",
    estimatedAmountToman: 92_400_000,
    piecesEstimate: 28,
    updatedAtFa: "۱۲ دقیقه پیش",
  },
];

export const STUDIO_PROJECT_META = {
  draftCode: "STUDIO-FREE-204",
  projectTitle: "کابینت و نمای آشپزخانه واحد ۴۰۲",
  customerName: "مهندس رضایی",
  materialType: "ام‌دی‌اف خام ۱۸ میل",
  coating: "پلی‌اورتان مات کد RAL-9010",
  thicknessMm: 18,
  pressOversizeMm: 10,
  edgeBandMm: 2,
  autosaveLabel: "ذخیره خودکار ۱۴:۲۲",
};

export const INITIAL_STUDIO_ROWS: StudioParametricRow[] = [
  {
    rowId: "row-col-stave",
    rowOrder: 1,
    code: "STV-01",
    titleFa: "ستون ۶ لت شیاردار",
    kind: "col_stave",
    kindLabelFa: "ستون شیاردار",
    heightMm: 2400,
    widthMm: 450,
    thicknessMm: 16,
    qty: 2,
    edges: { L1: 2, L2: 2, W1: 0, W2: 0 },
    coatingFa: "پلی‌اورتان مات",
    cncRequired: true,
    stavesCount: 6,
  },
  {
    rowId: "row-door-frame",
    rowOrder: 2,
    code: "DRF-02",
    titleFa: "درب قاب‌دار نئوکلاسیک",
    kind: "door_frame",
    kindLabelFa: "درب قاب‌دار",
    heightMm: 720,
    widthMm: 447,
    thicknessMm: 18,
    qty: 8,
    edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
    coatingFa: "پلی‌اورتان مات",
    cncRequired: true,
    frameWidthMm: 55,
  },
  {
    rowId: "row-hood-arch",
    rowOrder: 3,
    code: "HOD-03",
    titleFa: "هلال هود قوسی R100",
    kind: "hood_arch",
    kindLabelFa: "هلال هود",
    heightMm: 900,
    widthMm: 620,
    thicknessMm: 18,
    qty: 1,
    edges: { L1: 2, L2: 2, W1: 2, W2: 0 },
    coatingFa: "پلی‌اورتان مات",
    cncRequired: true,
    radiusMm: 100,
    warningFa: "شعاع قوس ۱۰۰ میلی‌متر نیازمند ابزار بال‌نوز ۱۲ و اُورسایز ۱۰ میلی‌متری است.",
  },
  {
    rowId: "row-coffeebar-glass",
    rowOrder: 4,
    code: "CFB-04",
    titleFa: "نمای کافی‌بار شیشه‌خور",
    kind: "coffeebar_glass",
    kindLabelFa: "نما شیشه‌خور",
    heightMm: 850,
    widthMm: 580,
    thicknessMm: 18,
    qty: 2,
    edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
    coatingFa: "پلی‌اورتان مات",
    cncRequired: true,
    frameWidthMm: 65,
  },
  {
    rowId: "row-corner-miter",
    rowOrder: 5,
    code: "MTR-05",
    titleFa: "ستون گوشه فارسی‌بر ۴۵°",
    kind: "corner_miter",
    kindLabelFa: "ستون فارسی‌بر",
    heightMm: 2400,
    widthMm: 180,
    thicknessMm: 18,
    qty: 2,
    edges: { L1: 0, L2: 2, W1: 0, W2: 0 },
    coatingFa: "پلی‌اورتان مات",
    cncRequired: false,
    miterAngleDeg: 45,
  },
];

export const NESTING_SHEETS: NestingSheetPlan[] = [
  {
    sheetId: "nest-1",
    sheetCode: "ورق ۱ — ام‌دی‌اف خام ۱۸ میل",
    materialName: "آرین‌سینا ۲۴۴۰ × ۱۲۲۰",
    sheetLengthMm: 2440,
    sheetWidthMm: 1220,
    wastePercent: 11.4,
    usablePercent: 88.6,
    parts: [
      { partId: "np-1", code: "DRF-02 #1", labelFa: "درب قاب‌دار", xMm: 20, yMm: 20, widthMm: 720, heightMm: 447, rotated: false, hasCnc: true, tone: "sky" },
      { partId: "np-2", code: "DRF-02 #2", labelFa: "درب قاب‌دار", xMm: 752, yMm: 20, widthMm: 720, heightMm: 447, rotated: false, hasCnc: true, tone: "sky" },
      { partId: "np-3", code: "DRF-02 #3", labelFa: "درب قاب‌دار", xMm: 1484, yMm: 20, widthMm: 720, heightMm: 447, rotated: false, hasCnc: true, tone: "sky" },
      { partId: "np-4", code: "HOD-03 #1", labelFa: "هلال هود قوسی", xMm: 20, yMm: 482, widthMm: 900, heightMm: 620, rotated: false, hasCnc: true, tone: "amber" },
      { partId: "np-5", code: "CFB-04 #1", labelFa: "نمای کافی‌بار", xMm: 936, yMm: 482, widthMm: 850, heightMm: 580, rotated: false, hasCnc: true, tone: "violet" },
      { partId: "np-6", code: "MTR-05 #1", labelFa: "ستون فارسی‌بر", xMm: 1802, yMm: 482, widthMm: 580, heightMm: 180, rotated: true, hasCnc: false, tone: "emerald" },
    ],
  },
  {
    sheetId: "nest-2",
    sheetCode: "ورق ۲ — ام‌دی‌اف خام ۱۶ میل",
    materialName: "آرین‌سینا ۲۴۴۰ × ۱۲۲۰",
    sheetLengthMm: 2440,
    sheetWidthMm: 1220,
    wastePercent: 18.2,
    usablePercent: 81.8,
    parts: [
      { partId: "np-7", code: "STV-01 #1", labelFa: "ستون ۶ لت شیاردار", xMm: 20, yMm: 20, widthMm: 2400, heightMm: 450, rotated: false, hasCnc: true, tone: "violet" },
      { partId: "np-8", code: "STV-01 #2", labelFa: "ستون ۶ لت شیاردار", xMm: 20, yMm: 485, widthMm: 2400, heightMm: 450, rotated: false, hasCnc: true, tone: "violet" },
    ],
  },
];
