/**
 * تطبیق و واردسازی استاندارد از نرم‌افزار «کابینت‌کار» (AMP Kabinetkar Pro 9.9.2).
 *
 * تمام ثوابت و ساختار ستون‌های زیر مستقیماً از فایل‌های نصب‌شده در
 * `C:\AMP\Kabinetkar` (`Exset`, `mnset`, `Piecename`, `BandsSetting`, `Files/option.db`,
 * `Files/zamini.bjl` و متد محاسباتی `_vvvvvvvvvvvvvvvvvvvvv0` در `MaxCalcul.class`)
 * استخراج شده‌اند؛ هیچ عددی بدون مشاهده نسبت داده نشده است.
 */

import type { CabinetCalcSettings } from "@warehouse-os/wood-engine";
import { faToEn } from "@/lib/format";

/** علامت‌های لبه در فایل `C:\AMP\Kabinetkar\BandsSetting` و `Files/setting4.bjl` */
export const KABINETKAR_BAND_CODES: Record<string, string> = {
  N: "PVC 2mm",
  SH: "شیار فیبر (SH)",
  F: "فارسی‌بر ۴۵ درجه (F)",
  NS: "نوار + شیار (NS)",
  NG: "نوار سمت گازور لولا (NG)",
  "*": "-",
  "": "-",
};

/** ۱۰ متریال پایه در فایل `C:\AMP\Kabinetkar\mnset` */
export const KABINETKAR_MATERIALS = [
  "بدنه",
  "رنگ 1",
  "رنگ 2",
  "رنگ 3",
  "رنگ 4",
  "رنگ 5",
  "PVC",
  "سه میل",
  "سه میل PVC",
  "سه میل رنگی",
] as const;

/** ۱۸ خانوادهٔ یونیت آماده مشاهده‌شده در `Files/mu.bjl` و `Files/komodmenu2.bjl` */
export const KABINETKAR_OBSERVED_UNIT_FAMILIES = [
  "زمینی",
  "دیواری",
  "کشو",
  "کمد (۱۰ زیرمدل قدی و فر/ماکروفر)",
  "ثابت زمینی",
  "ثابت دیواری",
  "اپن",
  "ثابت اپن",
  "آبچکان",
  "آبچکان دو تکه",
  "زمینی تک کشو",
  "کنجی زمینی",
  "کنجی دیواری",
  "کنجی پخی",
  "سینک",
  "ثابت سینک",
  "کاورپکیج",
  "کاورهود",
  "کاوریخچال",
] as const;

/** پارامترهای پیش‌فرض محاسباتی مشاهده‌شده در `Files/option.db` و `Files/setting.bjl` (واحد در کابینت‌کار: سانتی‌متر) */
export const KABINETKAR_DEFAULT_OPTIONS_CM = {
  PT: 8, // پهنای تیرک‌ها
  PTDV: 6, // پهنای تیرک دوبل و وادار
  KTZ: 5, // کسری طبقه زمینی
  KTD: 3, // کسری طبقه دیواری
  BARZD: 0.3, // بادخور عرض درب‌ها
  BEDZ: 1.0, // بادخور ارتفاع درب زمینی
  BEDD: 0.3, // بادخور ارتفاع درب دیواری
  PZ: 6, // پهنای زیرچراغ
  EPA: 14, // ارتفاع پایه زمینی
  ZNZ: 0.2, // ضخامت نوار بدنه و پی‌وی‌سی
  ZND: 0.2, // ضخامت نوار درب و نما
  PGHDGH: 7, // پهنای قید درب قابی
  EZTGHDGH: 5, // اضافه کن به طول قید درب قابی
  EKHTBF: 1.8, // اختلاف طول بدنه و طول فیبر
  EKHEBFZ: 1.0, // اختلاف ارتفاع بدنه و ارتفاع فیبر زمینی
  EKHEBFD: 1.8, // اختلاف ارتفاع بدنه و ارتفاع فیبر دیواری
  EKHPKTZ: 9, // اختلاف پشت کشو با طول زمینی
  EPFZ: 72, // ارتفاع پیش‌فرض زمینی و اپن
  EPFD: 90, // ارتفاع پیش‌فرض دیواری
  APFZ: 55, // عرض (عمق) پیش‌فرض زمینی
  APFD: 30, // عرض (عمق) پیش‌فرض دیواری
  APFO: 45, // عرض (عمق) پیش‌فرض اپن
  ZV: 1.6, // ضخامت ورق
};

export function cabinetCalcToKabinetkarCm(calc: CabinetCalcSettings): typeof KABINETKAR_DEFAULT_OPTIONS_CM {
  const cm = (mm: number) => Math.round(mm) / 10;
  return {
    PT: cm(calc.carcass.topRailWidthMm),
    PTDV: cm(calc.carcass.doubleRailAndMullionWidthMm),
    KTZ: cm(calc.carcass.baseShelfDepthDeductionMm),
    KTD: cm(calc.carcass.wallShelfDepthDeductionMm),
    BARZD: cm(calc.doors.widthGapMm),
    BEDZ: cm(calc.doors.baseHeightGapMm),
    BEDD: cm(calc.doors.wallHeightGapMm),
    PZ: cm(calc.accessoriesAndLighting.underLightValanceWidthMm),
    EPA: cm(calc.units.plinthHeightMm),
    ZNZ: cm(calc.edgeAndCutting.carcassEdgeBandMm),
    ZND: cm(calc.edgeAndCutting.doorEdgeBandMm),
    PGHDGH: cm(calc.doors.frameRailWidthMm),
    EZTGHDGH: cm(calc.doors.frameRailLengthAdditionMm),
    EKHTBF: cm(calc.carcass.backWidthDeductionMm),
    EKHEBFZ: cm(calc.carcass.backHeightDeductionBaseMm),
    EKHEBFD: cm(calc.carcass.backHeightDeductionWallMm),
    EKHPKTZ: cm(calc.drawersAndHardware.drawerBackLengthDeductionMm),
    EPFZ: cm(calc.units.baseHeightMm),
    EPFD: cm(calc.units.wallHeightMm),
    APFZ: cm(calc.units.baseDepthMm),
    APFD: cm(calc.units.wallDepthMm),
    APFO: cm(calc.units.openDepthMm),
    ZV: cm(calc.units.boardThicknessMm),
  };
}

export interface KabinetkarTwoDoorBaseSummary {
  unitWidthCm: number;
  unitDepthCm: number;
  unitHeightCm: number;
  bottom: { lengthCm: number; widthCm: number; changesWithWidth: true };
  sideLeft: { lengthCm: number; widthCm: number; changesWithWidth: false };
  sideRight: { lengthCm: number; widthCm: number; changesWithWidth: false };
  topRails: { lengthCm: number; widthCm: number; count: number; changesWithWidth: true };
  shelf: { lengthCm: number; widthCm: number; changesWithWidth: true };
  backboard3mm: { lengthCm: number; widthCm: number; changesWithWidth: true };
  doorLeaf: { lengthCm: number; widthCm: number; count: 2; changesWithWidth: true };
}

/**
 * فرمول دقیق مشاهده‌شده در متد `_vvvvvvvvvvvvvvvvvvvvv0` (`MaxCalcul.class`) کابینت‌کار
 * برای یونیت زمینی دو درب عمودی (کف زیر بدنه، تیرک بالا و جلو، ۱ طبقه و فیبر سه میل).
 */
export function computeKabinetkarTwoDoorBaseCm(
  unitWidthCm: number,
  unitDepthCm = KABINETKAR_DEFAULT_OPTIONS_CM.APFZ,
  unitHeightCm = KABINETKAR_DEFAULT_OPTIONS_CM.EPFZ,
  opts = KABINETKAR_DEFAULT_OPTIONS_CM,
): KabinetkarTwoDoorBaseSummary {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    unitWidthCm,
    unitDepthCm,
    unitHeightCm,
    bottom: {
      lengthCm: round2(unitWidthCm),
      widthCm: round2(unitDepthCm - opts.ZNZ),
      changesWithWidth: true,
    },
    sideLeft: {
      lengthCm: round2(unitHeightCm - opts.ZV),
      widthCm: round2(unitDepthCm - opts.ZNZ),
      changesWithWidth: false,
    },
    sideRight: {
      lengthCm: round2(unitHeightCm - opts.ZV),
      widthCm: round2(unitDepthCm - opts.ZNZ),
      changesWithWidth: false,
    },
    topRails: {
      lengthCm: round2(unitWidthCm - 2 * opts.ZV),
      widthCm: round2(opts.PT),
      count: 2,
      changesWithWidth: true,
    },
    shelf: {
      lengthCm: round2(unitWidthCm - 2 * opts.ZV),
      widthCm: round2(unitDepthCm - opts.KTZ),
      changesWithWidth: true,
    },
    backboard3mm: {
      lengthCm: round2(unitHeightCm - opts.EKHEBFZ),
      widthCm: round2(unitWidthCm - opts.EKHTBF),
      changesWithWidth: true,
    },
    doorLeaf: {
      lengthCm: round2(unitHeightCm - opts.BEDZ - 2 * opts.ZND),
      widthCm: round2(unitWidthCm / 2 - 2 * opts.ZND - opts.BARZD),
      count: 2,
      changesWithWidth: true,
    },
  };
}

export interface ImportedCuttingRow {
  name: string;
  lengthMm: number;
  widthMm: number;
  count: number;
  thicknessMm: number;
  material: string;
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  unitName?: string;
  partType: "CARCASS" | "DOOR" | "DRAWER" | "BACK" | "SHELF" | "RAIL" | "CUSTOM";
}

function inferPartTypeFromPersianName(name: string, material: string): ImportedCuttingRow["partType"] {
  const n = name.trim();
  if (/سه میل|پشت|فیبر|HDF/i.test(n) || /سه میل|HDF|فیبر/i.test(material)) return "BACK";
  if (/درب|لنگه|نما/i.test(n)) return "DOOR";
  if (/کشو/i.test(n)) return "DRAWER";
  if (/طبقه/i.test(n)) return "SHELF";
  if (/تیرک|قید/i.test(n)) return "RAIL";
  return "CARCASS";
}

function inferThicknessFromMaterial(material: string, explicitThickness?: number): number {
  if (explicitThickness && Number.isFinite(explicitThickness) && explicitThickness > 0) {
    return explicitThickness;
  }
  if (/سه میل|۳ میل|3\s*mm|HDF|فیبر/i.test(material)) return 3;
  if (/18|۱۸|رنگ 1|رنگ 2|رنگ 3|رنگ 4|رنگ 5|روکش|هایگلاس/i.test(material)) return 18;
  return 16;
}

/**
 * خواندن جدول قطعات هم با فرمت ۶ ستونی کاردو (`نام، طول، عرض، تعداد، ضخامت، جنس`)
 * و هم با فرمت ۱۰ ستونی خروجی اکسل «کابینت‌کار» (`طول، عرض، تعداد، متریال، نام قطعه، طول ۱، عرض ۱، طول ۲، عرض ۲، نام یونیت`).
 */
export function parseTabularCuttingRows(
  rows: unknown[][],
  opts?: { unit?: "AUTO" | "MM" | "CM"; defaultMaterial?: string },
): { items: ImportedCuttingRow[]; errors: string[]; format: "KARDO_6COL" | "KABINETKAR_10COL" } {
  const items: ImportedCuttingRow[] = [];
  const errors: string[] = [];
  if (!rows.length) return { items, errors: ["جدول خالی است."], format: "KARDO_6COL" };

  const parseNum = (v: unknown) => Number(faToEn(String(v ?? "").trim()).replace("٫", "."));
  const firstRow = rows[0].map((c) => String(c ?? "").trim());
  const isHeader = firstRow.some((c) => /طول|عرض|تعداد|متریال|نام|length|width/i.test(c));
  const dataRows = isHeader ? rows.slice(1) : rows;

  // تشخیص فرمت ۱۰ ستونی کابینت‌کار (در کابینت‌کار ستون ۰ و ۱ عدد طول/عرض و ستون ۴ نام قطعه است)
  const firstData = dataRows[0] ?? [];
  const isKabinetkar10 =
    (isHeader && /طول/i.test(firstRow[0] || "") && /عرض/i.test(firstRow[1] || "") && /نام قطعه/i.test(firstRow[4] || "")) ||
    (firstData.length >= 9 &&
      Number.isFinite(parseNum(firstData[0])) &&
      Number.isFinite(parseNum(firstData[1])) &&
      Number.isFinite(parseNum(firstData[2])) &&
      typeof firstData[4] === "string" &&
      isNaN(parseNum(firstData[4])));

  const format = isKabinetkar10 ? "KABINETKAR_10COL" : "KARDO_6COL";

  for (const [idx, row] of dataRows.entries()) {
    const lineNo = isHeader ? idx + 2 : idx + 1;
    if (!row || row.every((c) => String(c ?? "").trim() === "")) continue;

    if (isKabinetkar10) {
      const rawL = parseNum(row[0]);
      const rawW = parseNum(row[1]);
      const count = row[2] !== undefined && String(row[2]).trim() !== "" ? parseNum(row[2]) : 1;
      const material = String(row[3] ?? opts?.defaultMaterial ?? "بدنه").trim() || "بدنه";
      const pieceName = String(row[4] ?? "").trim();
      const bandL1 = KABINETKAR_BAND_CODES[String(row[5] ?? "").trim()] ?? String(row[5] ?? "-").trim();
      const bandW1 = KABINETKAR_BAND_CODES[String(row[6] ?? "").trim()] ?? String(row[6] ?? "-").trim();
      const bandL2 = KABINETKAR_BAND_CODES[String(row[7] ?? "").trim()] ?? String(row[7] ?? "-").trim();
      const bandW2 = KABINETKAR_BAND_CODES[String(row[8] ?? "").trim()] ?? String(row[8] ?? "-").trim();
      const unitName = String(row[9] ?? "").trim();

      if (!pieceName || !(rawL > 0 && rawW > 0) || !Number.isSafeInteger(count) || count < 1) {
        errors.push(`ردیف ${lineNo}: نام، ابعاد یا تعداد معتبر نیست.`);
        continue;
      }
      // در کابینت‌کار اگر اعداد کمتر از ۳۰۰ باشند واحد سانتی‌متر است و به میلی‌متر ضرب در ۱۰ می‌شود
      const scale =
        opts?.unit === "CM" ? 10 : opts?.unit === "MM" ? 1 : Math.max(rawL, rawW) <= 300 ? 10 : 1;
      const lengthMm = Math.round(rawL * scale * 10) / 10;
      const widthMm = Math.round(rawW * scale * 10) / 10;
      const thicknessMm = inferThicknessFromMaterial(material);
      items.push({
        name: unitName ? `${unitName} · ${pieceName}` : pieceName,
        lengthMm,
        widthMm,
        count,
        thicknessMm,
        material,
        edgeL1: bandL1,
        edgeW1: bandW1,
        edgeL2: bandL2,
        edgeW2: bandW2,
        unitName: unitName || undefined,
        partType: inferPartTypeFromPersianName(pieceName, material),
      });
    } else {
      const name = String(row[0] ?? "").trim();
      const lengthMm = parseNum(row[1]);
      const widthMm = parseNum(row[2]);
      const count = row[3] !== undefined && String(row[3]).trim() !== "" ? parseNum(row[3]) : 1;
      const explicitThick = row[4] !== undefined && String(row[4]).trim() !== "" ? parseNum(row[4]) : undefined;
      const material = String(row[5] ?? opts?.defaultMaterial ?? "MDF سفید").trim() || "MDF سفید";
      const thicknessMm = inferThicknessFromMaterial(material, explicitThick);

      if (
        !name ||
        ![lengthMm, widthMm, thicknessMm].every((n) => Number.isFinite(n) && n > 0) ||
        !Number.isSafeInteger(count) ||
        count < 1
      ) {
        errors.push(`ردیف ${lineNo}: نام، ابعاد، ضخامت یا تعداد معتبر نیست.`);
        continue;
      }
      items.push({
        name,
        lengthMm,
        widthMm,
        count,
        thicknessMm,
        material,
        partType: inferPartTypeFromPersianName(name, material),
      });
    }
  }

  return { items, errors, format };
}
