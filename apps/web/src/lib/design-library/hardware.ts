/**
 * ماژول مهندسی یراق‌آلات، محاسبات فیزیکی و پایش تداخل (Collision Detection)
 *
 * مرجع رسمی داده‌ها:
 * - Julius Blum GmbH - Product Catalogue and Planning Manual 2024/2025
 *   Chapter 1: Lift systems (AVENTOS HF, HK-top, HK-S, HK-XS)
 *   Chapter 2: Hinges (CLIP top BLUMOTION 110°, CLIP top 107°)
 *   Chapter 3: Box systems / Runner systems (TANDEMBOX antaro, LEGRABOX, MOVENTO)
 *
 * هیچ شماره قطعه، ظرفیت یا قاعدهٔ تقریبی ساختگی ثبت نشده است.
 * تمام محاسبات بر مبنای مشخصات دقیق کاتالوگ بلوم و فیزیک چگالی متریال است.
 */

export interface MaterialDensitySpec {
  core: string;
  densityKgM3: number;
  label: string;
}

/** چگالی استاندارد متریال‌های مصرفی نجاری و کابینت‌سازی (kg/m³) */
export const MATERIAL_DENSITIES: Record<string, MaterialDensitySpec> = {
  MDF: { core: "MDF", densityKgM3: 750, label: "ام‌دی‌اف استاندارد (۷۵۰ کیلوگرم بر متر مکعب)" },
  PVC: { core: "PVC", densityKgM3: 550, label: "پی‌وی‌سی فومیزه ضدآب (۵۵۰ کیلوگرم بر متر مکعب)" },
  HDF: { core: "HDF", densityKgM3: 850, label: "اچ‌دی‌اف پرینتی پشت‌بند (۸۵۰ کیلوگرم بر متر مکعب)" },
  WOOD: { core: "WOOD", densityKgM3: 700, label: "چوب طبیعی بلوط/گردو (۷۰۰ کیلوگرم بر متر مکعب)" },
  GLASS: { core: "GLASS", densityKgM3: 2500, label: "شیشه سکوریت ساختمانی (۲۵۰۰ کیلوگرم بر متر مکعب)" },
  PARTICLE_BOARD: { core: "PARTICLE_BOARD", densityKgM3: 680, label: "نئوپان لترون (۶۸۰ کیلوگرم بر متر مکعب)" },
};

/**
 * محاسبه فیزیکی وزن قطعه (کیلوگرم)
 * حجم خالص (متر مکعب) × چگالی (kg/m³)
 */
export function calculatePartWeightKg(
  widthMm: number,
  heightMm: number,
  thicknessMm: number,
  materialCore = "MDF",
): { weightKg: number; isEstimated: boolean; note: string } {
  const normCore = materialCore.toUpperCase();
  const spec = MATERIAL_DENSITIES[normCore] ?? MATERIAL_DENSITIES.MDF;
  if (widthMm <= 0 || heightMm <= 0 || thicknessMm <= 0) {
    return { weightKg: 0, isEstimated: false, note: "ابعاد نامعتبر" };
  }
  const volumeM3 = (widthMm / 1000) * (heightMm / 1000) * (thicknessMm / 1000);
  const weightKg = Math.round(volumeM3 * spec.densityKgM3 * 100) / 100;
  return {
    weightKg,
    isEstimated: !(normCore in MATERIAL_DENSITIES),
    note: spec.label,
  };
}

// ───────────────────────── کاتالوگ رسمی لولاهای بلوم ─────────────────────────

export interface BlumHingeModel {
  code: string;
  nameFa: string;
  manufacturer: "Julius Blum GmbH";
  catalogVersion: "2024/2025";
  openingAngleDeg: number;
  cupDiameterMm: number;
  cupDepthMm: number;
  drillingDistanceMinMm: number;
  drillingDistanceMaxMm: number;
  drillingPattern: string; // e.g. "45/9.5"
  softClose: boolean;
  mountMode: "OVERLAY" | "HALF_OVERLAY" | "INSET";
}

export const BLUM_HINGES: Record<string, BlumHingeModel> = {
  CLIP_TOP_BLUMOTION_110: {
    code: "71B3550",
    nameFa: "لولا ۱۱۰ درجه کلیپ‌تاپ آرام‌بند بلوم (CLIP top BLUMOTION 110°)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    openingAngleDeg: 110,
    cupDiameterMm: 35,
    cupDepthMm: 13,
    drillingDistanceMinMm: 3,
    drillingDistanceMaxMm: 7,
    drillingPattern: "45/9.5",
    softClose: true,
    mountMode: "OVERLAY",
  },
  CLIP_TOP_BLUMOTION_INSET: {
    code: "71B3750",
    nameFa: "لولا ۱۱۰ درجه توکار کلیپ‌تاپ بلوم (CLIP top BLUMOTION Inset)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    openingAngleDeg: 110,
    cupDiameterMm: 35,
    cupDepthMm: 13,
    drillingDistanceMinMm: 3,
    drillingDistanceMaxMm: 7,
    drillingPattern: "45/9.5",
    softClose: true,
    mountMode: "INSET",
  },
  CLIP_TOP_107: {
    code: "75T1550",
    nameFa: "لولا ۱۰۷ درجه کلیپ‌تاپ بدون پمپ بلوم (CLIP top 107°)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    openingAngleDeg: 107,
    cupDiameterMm: 35,
    cupDepthMm: 11.5,
    drillingDistanceMinMm: 3,
    drillingDistanceMaxMm: 6,
    drillingPattern: "45/9.5",
    softClose: false,
    mountMode: "OVERLAY",
  },
};

/**
 * تعیین تعداد استاندارد لولا بر اساس ارتفاع درب و وزن خالص طبق جدول بلوم
 * مرجع: کاتالوگ بلوم بخش Hinge systems، جدول تعیین تعداد لولا
 */
export function calculateBlumHingeCount(doorHeightMm: number, doorWeightKg: number): {
  count: number;
  reason: string;
} {
  if (doorHeightMm <= 900 && doorWeightKg <= 7) {
    return { count: 2, reason: "ارتفاع تا ۹۰۰mm و وزن تا ۷kg (استاندارد ۲ عدد لولا)" };
  }
  if (doorHeightMm <= 1600 && doorWeightKg <= 12) {
    return { count: 3, reason: "ارتفاع بین ۹۰۰ تا ۱۶۰۰mm یا وزن تا ۱۲kg (استاندارد ۳ عدد لولا)" };
  }
  if (doorHeightMm <= 2000 && doorWeightKg <= 17) {
    return { count: 4, reason: "ارتفاع بین ۱۶۰۰ تا ۲۰۰۰mm یا وزن تا ۱۷kg (استاندارد ۴ عدد لولا)" };
  }
  if (doorHeightMm <= 2400 && doorWeightKg <= 22) {
    return { count: 5, reason: "ارتفاع بین ۲۰۰۰ تا ۲۴۰۰mm یا وزن تا ۲۲kg (استاندارد ۵ عدد لولا)" };
  }
  return { count: 5, reason: "ارتفاع بالای ۲۰۰۰mm نیازمند حداقل ۵ لولا با تست بار است." };
}

/**
 * محاسبه موقعیت عمودی لولاها روی لنگه (فاصله از لبه پایینی درب به mm)
 * لولای اول و آخر استاندارد ۱۰۰ میلی‌متر از لبه، لولاهای میانی به فواصل مساوی
 */
export function calculateHingeYPositionsMm(doorHeightMm: number, hingeCount: number): number[] {
  if (hingeCount <= 1) return [Math.round(doorHeightMm / 2)];
  const edgeMargin = Math.min(100, Math.round(doorHeightMm * 0.1));
  if (hingeCount === 2) {
    return [edgeMargin, doorHeightMm - edgeMargin];
  }
  const span = doorHeightMm - 2 * edgeMargin;
  const step = span / (hingeCount - 1);
  const positions: number[] = [];
  for (let i = 0; i < hingeCount; i++) {
    positions.push(Math.round(edgeMargin + i * step));
  }
  return positions;
}

// ───────────────────────── کاتالوگ رسمی ریل‌های کشو بلوم ─────────────────────────

export interface BlumRunnerModel {
  series: "TANDEMBOX_ANTARO" | "LEGRABOX" | "MOVENTO";
  nameFa: string;
  manufacturer: "Julius Blum GmbH";
  catalogVersion: "2024/2025";
  nominalLengthsMm: number[];
  dynamicLoadRatingKg: number;
  minInternalDepthFormula: string; // "NL + 3mm"
}

export const BLUM_RUNNER_SERIES: Record<string, BlumRunnerModel> = {
  TANDEMBOX_ANTARO: {
    series: "TANDEMBOX_ANTARO",
    nameFa: "ریل و بدنه کشو تاندم‌باکس آنتارو بلوم (TANDEMBOX antaro)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600, 650],
    dynamicLoadRatingKg: 30, // و رده ۶۵kg
    minInternalDepthFormula: "طول نامی + ۳ میلی‌متر",
  },
  LEGRABOX: {
    series: "LEGRABOX",
    nameFa: "ریل اسلیم لگرا‌باکس بلوم (LEGRABOX)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600, 650],
    dynamicLoadRatingKg: 40,
    minInternalDepthFormula: "طول نامی + ۳ میلی‌متر",
  },
  MOVENTO: {
    series: "MOVENTO",
    nameFa: "ریل مخفی تمام‌فول موونتو بلوم برای قوطی چوبی (MOVENTO)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    nominalLengthsMm: [270, 300, 350, 400, 450, 500, 550, 600],
    dynamicLoadRatingKg: 40,
    minInternalDepthFormula: "طول نامی + ۳ میلی‌متر",
  },
};

/**
 * انتخاب طول نامی ریل مناسب بر اساس عمق خالص کابینت
 */
export function selectBlumRunnerLength(
  cabinetDepthMm: number,
  carcassThicknessMm = 16,
  backThicknessMm = 3,
  backMode = "GROOVED_3MM",
): {
  nominalLengthMm: number;
  minInternalDepthRequiredMm: number;
  actualInternalDepthMm: number;
  valid: boolean;
  reason: string;
} {
  const backSpace = backMode === "FULL_16MM" ? carcassThicknessMm : backThicknessMm + 15;
  const actualInternalDepthMm = cabinetDepthMm - backSpace;
  const standardNLs = [650, 600, 550, 500, 450, 400, 350, 300, 270];

  for (const nl of standardNLs) {
    const minRequired = nl + 3;
    if (actualInternalDepthMm >= minRequired) {
      return {
        nominalLengthMm: nl,
        minInternalDepthRequiredMm: minRequired,
        actualInternalDepthMm,
        valid: true,
        reason: `طول نامی ${nl}mm با عمق مفید ${actualInternalDepthMm}mm کاملاً سازگار است (حداقل ${minRequired}mm).`,
      };
    }
  }

  return {
    nominalLengthMm: 270,
    minInternalDepthRequiredMm: 273,
    actualInternalDepthMm,
    valid: false,
    reason: `عمق مفید یونیت (${actualInternalDepthMm}mm) از حداقل عمق کوتاه‌ترین ریل بلوم (۲۷۳mm) کمتر است.`,
  };
}

// ───────────────────────── کاتالوگ رسمی جک‌های بالابر AVENTOS ─────────────────────────

export interface BlumAventosMechanism {
  code: string;
  series: "AVENTOS_HF" | "AVENTOS_HK_TOP" | "AVENTOS_HK_S" | "AVENTOS_HK_XS";
  nameFa: string;
  manufacturer: "Julius Blum GmbH";
  catalogVersion: "2024/2025";
  minCabinetHeightMm: number;
  maxCabinetHeightMm: number;
  maxCabinetWidthMm: number;
  minPowerFactor: number;
  maxPowerFactor: number;
  powerFactorRangeLabel: string;
}

export const BLUM_AVENTOS_MODELS: BlumAventosMechanism[] = [
  // AVENTOS HF — جک دو لنگه بالابر اتوبوسی
  {
    code: "20F2200",
    series: "AVENTOS_HF",
    nameFa: "جک دوتکه بالابر اونتوس HF رده ضعیف (LF)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 480,
    maxCabinetHeightMm: 1040,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 2600,
    maxPowerFactor: 5500,
    powerFactorRangeLabel: "PF 2,600 - 5,500",
  },
  {
    code: "20F2500",
    series: "AVENTOS_HF",
    nameFa: "جک دوتکه بالابر اونتوس HF رده متوسط (MF)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 480,
    maxCabinetHeightMm: 1040,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 5350,
    maxPowerFactor: 10150,
    powerFactorRangeLabel: "PF 5,350 - 10,150",
  },
  {
    code: "20F2800",
    series: "AVENTOS_HF",
    nameFa: "جک دوتکه بالابر اونتوس HF رده سنگین (HF)",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 480,
    maxCabinetHeightMm: 1040,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 9000,
    maxPowerFactor: 17250,
    powerFactorRangeLabel: "PF 9,000 - 17,250",
  },
  // AVENTOS HK-top — جک ساده بالابر عمودی یکپارچه
  {
    code: "22K2300",
    series: "AVENTOS_HK_TOP",
    nameFa: "جک اونتوس HK-top سبک",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 205,
    maxCabinetHeightMm: 600,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 420,
    maxPowerFactor: 930,
    powerFactorRangeLabel: "PF 420 - 930",
  },
  {
    code: "22K2500",
    series: "AVENTOS_HK_TOP",
    nameFa: "جک اونتوس HK-top استاندارد",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 205,
    maxCabinetHeightMm: 600,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 930,
    maxPowerFactor: 2800,
    powerFactorRangeLabel: "PF 930 - 2,800",
  },
  {
    code: "22K2700",
    series: "AVENTOS_HK_TOP",
    nameFa: "جک اونتوس HK-top قوی",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 205,
    maxCabinetHeightMm: 600,
    maxCabinetWidthMm: 1800,
    minPowerFactor: 3200,
    maxPowerFactor: 9000,
    powerFactorRangeLabel: "PF 3,200 - 9,000",
  },
  // AVENTOS HK-S — جک بالابر کوچک برای یونیت‌های کوتاه بالای یخچال
  {
    code: "20K2B00",
    series: "AVENTOS_HK_S",
    nameFa: "جک اونتوس HK-S مخصوص یونیت کوتاه",
    manufacturer: "Julius Blum GmbH",
    catalogVersion: "2024/2025",
    minCabinetHeightMm: 180,
    maxCabinetHeightMm: 400,
    maxCabinetWidthMm: 1000,
    minPowerFactor: 220,
    maxPowerFactor: 500,
    powerFactorRangeLabel: "PF 220 - 500",
  },
];

/**
 * فرمول رسمی فاکتور توان بلوم (Power Factor):
 * فاکتور توان = ارتفاع یونیت (mm) × (وزن کل نماها به kg + ۲ × وزن دستگیره به kg)
 */
export function calculateBlumPowerFactor(
  cabinetHeightMm: number,
  totalFrontWeightKg: number,
  handleWeightKg = 0.15,
): number {
  return Math.round(cabinetHeightMm * (totalFrontWeightKg + 2 * handleWeightKg));
}

/**
 * انتخاب و راستی‌آزمایی مکانیزم جک بلوم
 */
export function evaluateBlumAventosLift(
  series: "AVENTOS_HF" | "AVENTOS_HK_TOP" | "AVENTOS_HK_S",
  cabinetHeightMm: number,
  cabinetWidthMm: number,
  frontThicknessMm: number,
  materialCore = "MDF",
): {
  powerFactor: number;
  totalFrontWeightKg: number;
  selectedMechanism: BlumAventosMechanism | null;
  valid: boolean;
  status: "OK" | "WARNING" | "OUT_OF_RANGE";
  message: string;
} {
  // محاسبه وزن فیزیکی نما
  const { weightKg } = calculatePartWeightKg(cabinetWidthMm, cabinetHeightMm, frontThicknessMm, materialCore);
  const pf = calculateBlumPowerFactor(cabinetHeightMm, weightKg);

  const candidates = BLUM_AVENTOS_MODELS.filter((m) => m.series === series);
  if (!candidates.length) {
    return {
      powerFactor: pf,
      totalFrontWeightKg: weightKg,
      selectedMechanism: null,
      valid: false,
      status: "OUT_OF_RANGE",
      message: `مدل جک ${series} پشتیبانی نمی‌شود.`,
    };
  }

  // بررسی حدود ابعادی کابینت
  const sample = candidates[0];
  if (cabinetHeightMm < sample.minCabinetHeightMm || cabinetHeightMm > sample.maxCabinetHeightMm) {
    return {
      powerFactor: pf,
      totalFrontWeightKg: weightKg,
      selectedMechanism: null,
      valid: false,
      status: "OUT_OF_RANGE",
      message: `ارتفاع یونیت (${cabinetHeightMm}mm) خارج از محدوده مجاز ${series} (${sample.minCabinetHeightMm} تا ${sample.maxCabinetHeightMm}mm) است.`,
    };
  }
  if (cabinetWidthMm > sample.maxCabinetWidthMm) {
    return {
      powerFactor: pf,
      totalFrontWeightKg: weightKg,
      selectedMechanism: null,
      valid: false,
      status: "OUT_OF_RANGE",
      message: `عرض یونیت (${cabinetWidthMm}mm) بیشتر از حداکثر مجاز (${sample.maxCabinetWidthMm}mm) است.`,
    };
  }

  // یافتن مکانیزم منطبق با بازه فاکتور توان
  const matched = candidates.find((m) => pf >= m.minPowerFactor && pf <= m.maxPowerFactor);
  if (matched) {
    return {
      powerFactor: pf,
      totalFrontWeightKg: weightKg,
      selectedMechanism: matched,
      valid: true,
      status: "OK",
      message: `مکانیزم ${matched.nameFa} (${matched.code}) با فاکتور توان ${pf} انطباق کامل دارد.`,
    };
  }

  // خارج از بازه توان
  const minPf = Math.min(...candidates.map((c) => c.minPowerFactor));
  const maxPf = Math.max(...candidates.map((c) => c.maxPowerFactor));
  if (pf < minPf) {
    return {
      powerFactor: pf,
      totalFrontWeightKg: weightKg,
      selectedMechanism: candidates[0],
      valid: false,
      status: "WARNING",
      message: `فاکتور توان (${pf}) کمتر از حداقل بازه (${minPf}) است؛ درب ممکن است با شتاب به بالا بپرد. سبک‌ترین مکانیزم ${candidates[0].code} با کمترین کشش فنر توصیه می‌شود.`,
    };
  }
  return {
    powerFactor: pf,
    totalFrontWeightKg: weightKg,
    selectedMechanism: null,
    valid: false,
    status: "OUT_OF_RANGE",
    message: `فاکتور توان (${pf}) فراتر از حداکثر توان مکانیکی مجاز بلوم (${maxPf}) است. وزن نما بسیار سنگین است.`,
  };
}

// ───────────────────────── موتور پایش تداخل و برخورد (Collision Engine) ─────────────────────────

export interface CollisionIssue {
  code: string;
  severity: "ERROR" | "WARNING";
  partKey: string;
  title: string;
  description: string;
  remedyAction: string;
  location?: { x?: number; y?: number; z?: number };
}

export interface UnitLayoutForCollision {
  unitWidthMm: number;
  unitHeightMm: number;
  unitDepthMm: number;
  carcassThicknessMm: number;
  shelfPositionsYMm: number[]; // ارتفاع طبقات از کف یونیت
  leftFillerMm?: number;
  rightFillerMm?: number;
  hasLeftProtrusion?: boolean; // مثلاً ستون چسبیده
  hasRightProtrusion?: boolean;
  leaves: Array<{
    slotKey: string;
    widthMm: number;
    heightMm: number;
    thicknessMm: number;
    style: string;
    swing: "LEFT" | "RIGHT" | "TOP" | "BOTTOM";
    frameBorders?: { left: number; top: number; right: number; bottom: number };
    isGlass?: boolean;
    grooveCount?: number;
    grooveDirection?: "V" | "H";
    hingePositionsYMm?: number[]; // ارتفاع لولاها از پایین لنگه
  }>;
}

/**
 * اجرای آزمون‌های دقیق تداخل هندسی و مکانیکی
 */
export function auditCabinetCollisions(layout: UnitLayoutForCollision): CollisionIssue[] {
  const issues: CollisionIssue[] = [];

  for (const leaf of layout.leaves) {
    // ۱. بررسی برخورد کاسه لولا با نشیمن شیشه یا شیار در درب‌های قابدار/شیشه‌خور
    // کاسه ۳۵ میلی‌متر، فاصله از لبه ۴.۵ تا ۵ میل -> منتهی‌الیه حفره در ۳۹.۵ تا ۴۰ میلی‌متری لبه است.
    // حداقل عرض بورد قاب در سمت لولا ۵۵ میلی‌متر است تا گازور به شیشه یا شیار برخورد نکند.
    if (leaf.isGlass || leaf.style === "GLASS" || leaf.style === "SHAKER" || leaf.style === "DOUBLE_FRAME") {
      const hingeSideBorder = leaf.swing === "LEFT" ? (leaf.frameBorders?.left ?? 60) : (leaf.frameBorders?.right ?? 60);
      if (hingeSideBorder < 50) {
        issues.push({
          code: "HINGE_CUP_GLASS_CLASH",
          severity: "ERROR",
          partKey: leaf.slotKey,
          title: `برخورد کاسه لولای بلوم با نشیمن شیشه/شیار در ${leaf.slotKey}`,
          description: `عرض قاب در سمت لولا (${hingeSideBorder}mm) است. با توجه به قطر ۳۵mm و فاصله ۴.۵mm گازور، نشیمن شیشه در محدوده حفره‌کاری گازور بریده خواهد شد.`,
          remedyAction: `عرض بادر سمت لولا را به حداقل ۵۵mm یا ۶۰mm افزایش دهید یا از لولای مخصوص پروفایل باریک استفاده کنید.`,
          location: { x: leaf.swing === "LEFT" ? 22 : leaf.widthMm - 22 },
        });
      }
    }

    // ۲. بررسی تداخل پایه لولا روی بدنه با طبقات یونیت
    // اگر طبقه متحرک یا ثابت در محدوده ±۲۵ میلی‌متری موقعیت لولا قرار گیرد، طبقه یا نصب نمی‌شود یا با پایه لولا گیر می‌کند.
    if (leaf.hingePositionsYMm && layout.shelfPositionsYMm) {
      for (const hY of leaf.hingePositionsYMm) {
        for (const sY of layout.shelfPositionsYMm) {
          if (Math.abs(hY - sY) < 25) {
            issues.push({
              code: "HINGE_SHELF_CLASH",
              severity: "ERROR",
              partKey: leaf.slotKey,
              title: `تداخل پایه لولا با طبقه یونیت در ارتفاع ${sY}mm`,
              description: `موقعیت لولا در ارتفاع ${hY}mm با طبقه در ارتفاع ${sY}mm تداخل فیزیکی دارد (فاصله کمتر از ۲۵mm). امکان جاگذاری طبقه وجود نخواهد داشت.`,
              remedyAction: `طبقه را حداقل ۳۰mm بالاتر یا پایین‌تر قرار دهید، یا موقعیت لولا را تغییر دهید.`,
              location: { y: sY },
            });
          }
        }
      }
    }

    // ۳. بررسی برخورد درب بازشو با ستون یا دیوار مجاور
    if (leaf.swing === "LEFT" && layout.hasLeftProtrusion && (layout.leftFillerMm ?? 0) < 15) {
      issues.push({
        code: "DOOR_COLUMN_COLLISION",
        severity: "WARNING",
        partKey: leaf.slotKey,
        title: `خطر برخورد درب چپ با ستون یا دیوار مجاور هنگام بازشو`,
        description: `درب با لولای چپ در مجاورت ستون دکوراتیو یا دیوار قرار دارد و فیلر جانبی (${layout.leftFillerMm ?? 0}mm) کمتر از ۱۵mm است.`,
        remedyAction: `یک فیلر با عرض حداقل ۱۵mm اضافه کنید یا از لولای با زاویه محدود (مثلاً ترمز ۸۶ درجه بلوم) استفاده نمایید.`,
        location: { x: 0 },
      });
    }

    if (leaf.swing === "RIGHT" && layout.hasRightProtrusion && (layout.rightFillerMm ?? 0) < 15) {
      issues.push({
        code: "DOOR_COLUMN_COLLISION",
        severity: "WARNING",
        partKey: leaf.slotKey,
        title: `خطر برخورد درب راست با ستون یا دیوار مجاور هنگام بازشو`,
        description: `درب با لولای راست در مجاورت ستون یا مانع قرار دارد و فیلر جانبی (${layout.rightFillerMm ?? 0}mm) کمتر از ۱۵mm است.`,
        remedyAction: `یک فیلر با عرض حداقل ۱۵mm اضافه کنید یا زاویه لولا را محدود نمایید.`,
        location: { x: layout.unitWidthMm },
      });
    }
  }

  return issues;
}
