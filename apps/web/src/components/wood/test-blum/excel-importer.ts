/**
 * ماژول جامع تحلیل و استخراج لیست برش از فایل‌های اکسل و CSV تست بلوم و کاردو AI
 * پشتیبانی کامل از فرمت گزارش چیدمان برش، ماشین‌کاری CNC و پایپ‌لاین تولید کارگاه
 * به همراه پشتیبانی از Blum DYNAPLAN / Dynalog و فرمت‌های کارگاهی رایج
 */

import * as XLSX from "xlsx";
import { faToEn } from "@/lib/format";
import type { RawPartItem, PartEdgeConfig } from "./edge-deduction";
import { snapshotFromImportedPart } from "@/lib/design-library/imported";
import type { CncOperationType } from "@/lib/design-library/types";

declare module "./edge-deduction" {
  interface RawPartItem {
    edgeDeducted?: boolean;
  }
}

let excelBatchCounter = 0;

function nextExcelBatchId(): string {
  excelBatchCounter += 1;
  return `${Date.now().toString(36)}-${excelBatchCounter}`;
}

export interface ParsedExcelSheetSummary {
  row: number;
  material: string;
  sheetDimensions: string;
  sheetsCount: number;
  usedOffcutsCount: number;
  usefulAreaM2: number;
  efficiencyPercent: number;
  wastePercent: number;
  partsCount: number;
}

export interface ParsedExcelCabinet {
  projectName?: string;
  sourceFile?: string;
  parts: RawPartItem[];
  totalPartsCount: number;
  hasCncOperations: boolean;
  warnings: string[];
  totalSheetsRequired?: number;
  sheetSummaries?: ParsedExcelSheetSummary[];
  issueDate?: string;
}

/**
 * تبدیل اعداد فارسی/عربی و تمیزکاری ورودی‌های متنی به عدد معتبر
 * جداکننده‌های هزارگان (مثل `1,200` یا `۱٬۲۵۰٫۵`) را پیش از تبدیل ممیز اعشار پاک می‌کند.
 */
export function parseCleanNumber(val: unknown, fallback = 0): number {
  if (val == null) return fallback;
  if (typeof val === "number") return isNaN(val) ? fallback : val;

  const normalized = faToEn(String(val))
    .trim()
    .replace(/٬/g, "")
    .replace(/٫/g, ".");

  let cleaned = normalized.replace(/[^\d.,-]/g, "");
  if (!cleaned) return fallback;

  if (cleaned.includes(".")) {
    cleaned = cleaned.replace(/,/g, "");
  } else {
    cleaned = cleaned.replace(/,(?=\d{3}(?:,|$))/g, "").replace(/,/g, ".");
  }

  const num = parseFloat(cleaned);
  return isNaN(num) ? fallback : num;
}

/**
 * نمونه سطرهای لیست تفصیلی قطعات منطبق بر خروجی کاردو AI / تست بلوم
 */
export function getBlumSampleDetailedParts(): Array<Record<string, unknown>> {
  return [
    {
      "ردیف": 1,
      "نام قطعه": "دیواره طرفین (Gables)",
      "نقش قطعه": "بدنه یونیت",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 558,
      "ابعاد برش (عرض mm)": 746,
      "ابعاد نهایی (طول mm)": 560,
      "ابعاد نهایی (عرض mm)": 750,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 10,
      "مختصات Y روی ورق": 10,
      "نوار لبه PVC": "بالا + پایین + چپ",
      "ضخامت نوار (mm)": "۲ mm",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "دارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "دارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "3 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: PVC ➔ 3: مونتاژ",
      "ایستگاه بعدی": "2: PVC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "سوراخ کاسه لولا ۳۵mm بلوم",
    },
    {
      "ردیف": 2,
      "نام قطعه": "دیواره طرفین (Gables)",
      "نقش قطعه": "بدنه یونیت",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 558,
      "ابعاد برش (عرض mm)": 746,
      "ابعاد نهایی (طول mm)": 560,
      "ابعاد نهایی (عرض mm)": 750,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 10,
      "مختصات Y روی ورق": 760,
      "نوار لبه PVC": "بالا + پایین + چپ",
      "ضخامت نوار (mm)": "۲ mm",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "دارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "دارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "3 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: PVC ➔ 3: مونتاژ",
      "ایستگاه بعدی": "2: PVC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "",
    },
    {
      "ردیف": 3,
      "نام قطعه": "طبقات متحرک (Shelves)",
      "نقش قطعه": "بدنه یونیت",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 530,
      "ابعاد برش (عرض mm)": 558,
      "ابعاد نهایی (طول mm)": 530,
      "ابعاد نهایی (عرض mm)": 560,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 3008,
      "مختصات Y روی ورق": 10,
      "نوار لبه PVC": "بالا",
      "ضخامت نوار (mm)": "۲ mm",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "ندارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "ندارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "3 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: PVC ➔ 3: مونتاژ",
      "ایستگاه بعدی": "2: PVC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "",
    },
    {
      "ردیف": 4,
      "نام قطعه": "نمای کشو (fluted)",
      "نقش قطعه": "نمای کشو",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 596,
      "ابعاد برش (عرض mm)": 247,
      "ابعاد نهایی (طول mm)": 596,
      "ابعاد نهایی (عرض mm)": 247,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 10,
      "مختصات Y روی ورق": 1510,
      "نوار لبه PVC": "بدون نوار",
      "ضخامت نوار (mm)": "-",
      "عملیات CNC": "دارد",
      "نوع ماشین‌کاری CNC": "طرح درب CNC (شیکر/ابزار)",
      "شیار فیبر پشت ۴ میل": "ندارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "ندارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "7 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: CNC ➔ 3: سنباده زبر ➔ 4: سنباده نرم ➔ 5: چسب وکیوم ➔ 6: پرس وکیوم ➔ 7: مونتاژ",
      "ایستگاه بعدی": "2: CNC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "طرح شیار شیاری مدرن",
    },
    {
      "ردیف": 5,
      "نام قطعه": "پاخور جلو (Plinth)",
      "نقش قطعه": "فیلر / پاخور",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 598,
      "ابعاد برش (عرض mm)": 100,
      "ابعاد نهایی (طول mm)": 100,
      "ابعاد نهایی (عرض mm)": 600,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "بله",
      "مختصات X روی ورق": 2820,
      "مختصات Y روی ورق": 1696,
      "نوار لبه PVC": "بالا",
      "ضخامت نوار (mm)": "۲ mm",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "ندارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "ندارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "3 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: PVC ➔ 3: مونتاژ",
      "ایستگاه بعدی": "2: PVC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "",
    },
    {
      "ردیف": 6,
      "نام قطعه": "کف یونیت (Deck)",
      "نقش قطعه": "بدنه یونیت",
      "جنس و متریال": "ام‌دی‌اف سفید صابونی (۱۶ میل)",
      "شماره شیت": "ورق #2",
      "ابعاد برش (طول mm)": 560,
      "ابعاد برش (عرض mm)": 562,
      "ابعاد نهایی (طول mm)": 560,
      "ابعاد نهایی (عرض mm)": 564,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 10,
      "مختصات Y روی ورق": 10,
      "نوار لبه PVC": "بالا",
      "ضخامت نوار (mm)": "۲ mm",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "دارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "ندارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "3 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: PVC ➔ 3: مونتاژ",
      "ایستگاه بعدی": "2: PVC",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "",
    },
    {
      "ردیف": 7,
      "نام قطعه": "فیبر پشت (Back Panel 4mm)",
      "نقش قطعه": "فیبر پشت",
      "جنس و متریال": "فیبر پشت ۳ یا ۴ میل",
      "شماره شیت": "ورق #1",
      "ابعاد برش (طول mm)": 576,
      "ابعاد برش (عرض mm)": 726,
      "ابعاد نهایی (طول mm)": 576,
      "ابعاد نهایی (عرض mm)": 726,
      "کسر نوار (mm)": "2 میل",
      "چرخش ۹۰°": "خیر",
      "مختصات X روی ورق": 10,
      "مختصات Y روی ورق": 10,
      "نوار لبه PVC": "بدون نوار",
      "ضخامت نوار (mm)": "-",
      "عملیات CNC": "ندارد",
      "نوع ماشین‌کاری CNC": "ندارد",
      "شیار فیبر پشت ۴ میل": "ندارد",
      "شیار لاینر LED": "ندارد",
      "سوراخ گازور ۳۵mm": "ندارد",
      "فارسی‌بر ۴۵°": "ندارد",
      "تعداد ایستگاه": "2 ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)": "1: برش ➔ 2: مونتاژ",
      "ایستگاه بعدی": "2: مونتاژ",
      "وضعیت برش": "در انتظار برش",
      "توضیحات و یادداشت فنی": "فیبر پشت ۴ میل استخوانی",
    },
  ];
}

/**
 * ایجاد ساختار استاندارد نمونه اکسل تست بلوم و کاردو AI
 */
export function getBlumSampleExcelRows(): Array<Record<string, unknown>> {
  return getBlumSampleDetailedParts();
}

/**
 * ساخت فایل باینری اکسل استاندارد کاردو AI / تست بلوم جهت دانلود مستقیم کاربر
 */
export function generateBlumSampleExcelWorkbook(): Uint8Array {
  const aoa: unknown[][] = [
    ["گزارش جامع چیدمان برش، ماشین‌کاری CNC و مراحل تولید کارگاه (کاردو AI)"],
    ["تاریخ صدور:", "۱۴۰۵/۹/۳"],
    ["کل ورق‌های نو مورد نیاز:", "6 ورق"],
    ["کل پرتی‌های مصرفی از انبار:", "0 قطعه"],
    [],
    ["=== خلاصه شیت‌ها و راندمان به تفکیک جنس و ضخامت ورق ==="],
    ["ردیف", "جنس و ضخامت ورق", "ابعاد ورق خام (mm)", "تعداد شیت", "پرتی مصرفی", "متراژ مفید (m²)", "راندمان کلی (%)", "درصد ضایعات (%)", "تعداد قطعات"],
    ["1", "ام‌دی‌اف سفید صابونی (۱۶ میل)", "3660 × 1830", "5", "0", "24.78", "%74", "%26", "156"],
    ["2", "فیبر پشت ۳ یا ۴ میل", "3660 × 1830", "1", "0", "2.51", "%37.5", "%62.5", "6"],
    [],
    ["=== لیست تفصیلی قطعات، مختصات برش شیت، ماشین‌کاری CNC و مراحل کارگاهی ==="],
    [
      "ردیف",
      "نام قطعه",
      "نقش قطعه",
      "جنس و متریال",
      "شماره شیت",
      "ابعاد برش (طول mm)",
      "ابعاد برش (عرض mm)",
      "ابعاد نهایی (طول mm)",
      "ابعاد نهایی (عرض mm)",
      "کسر نوار (mm)",
      "چرخش ۹۰°",
      "مختصات X روی ورق",
      "مختصات Y روی ورق",
      "نوار لبه PVC",
      "ضخامت نوار (mm)",
      "عملیات CNC",
      "نوع ماشین‌کاری CNC",
      "شیار فیبر پشت ۴ میل",
      "شیار لاینر LED",
      "سوراخ گازور ۳۵mm",
      "فارسی‌بر ۴۵°",
      "تعداد ایستگاه",
      "پایپ‌لاین کامل مراحل تولید (Workflow)",
      "ایستگاه بعدی",
      "وضعیت برش",
      "توضیحات و یادداشت فنی",
    ],
  ];

  const sampleParts = getBlumSampleDetailedParts();
  for (const part of sampleParts) {
    aoa.push([
      part["ردیف"],
      part["نام قطعه"],
      part["نقش قطعه"],
      part["جنس و متریال"],
      part["شماره شیت"],
      part["ابعاد برش (طول mm)"],
      part["ابعاد برش (عرض mm)"],
      part["ابعاد نهایی (طول mm)"],
      part["ابعاد نهایی (عرض mm)"],
      part["کسر نوار (mm)"],
      part["چرخش ۹۰°"],
      part["مختصات X روی ورق"],
      part["مختصات Y روی ورق"],
      part["نوار لبه PVC"],
      part["ضخامت نوار (mm)"],
      part["عملیات CNC"],
      part["نوع ماشین‌کاری CNC"],
      part["شیار فیبر پشت ۴ میل"],
      part["شیار لاینر LED"],
      part["سوراخ گازور ۳۵mm"],
      part["فارسی‌بر ۴۵°"],
      part["تعداد ایستگاه"],
      part["پایپ‌لاین کامل مراحل تولید (Workflow)"],
      part["ایستگاه بعدی"],
      part["وضعیت برش"],
      part["توضیحات و یادداشت فنی"],
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // تنظیم عرض ستون‌ها
  ws["!cols"] = [
    { wch: 6 },  // ردیف
    { wch: 28 }, // نام قطعه
    { wch: 16 }, // نقش قطعه
    { wch: 28 }, // جنس و متریال
    { wch: 12 }, // شماره شیت
    { wch: 15 }, // ابعاد برش طول
    { wch: 15 }, // ابعاد برش عرض
    { wch: 15 }, // ابعاد نهایی طول
    { wch: 15 }, // ابعاد نهایی عرض
    { wch: 12 }, // کسر نوار
    { wch: 10 }, // چرخش ۹۰°
    { wch: 14 }, // مختصات X
    { wch: 14 }, // مختصات Y
    { wch: 20 }, // نوار لبه PVC
    { wch: 14 }, // ضخامت نوار
    { wch: 12 }, // عملیات CNC
    { wch: 26 }, // نوع ماشین‌کاری CNC
    { wch: 16 }, // شیار فیبر پشت
    { wch: 16 }, // شیار لاینر LED
    { wch: 16 }, // سوراخ گازور
    { wch: 14 }, // فارسی‌بر ۴۵°
    { wch: 14 }, // تعداد ایستگاه
    { wch: 38 }, // پایپ‌لاین
    { wch: 14 }, // ایستگاه بعدی
    { wch: 16 }, // وضعیت برش
    { wch: 30 }, // توضیحات
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "گزارش چیدمان و برش");
  const arr = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new Uint8Array(arr);
}

/**
 * تبدیل رشته نوار PVC (مثلاً "بالا + پایین + چپ" یا "۴ لبه") به ساختار اضلاع
 */
function parseEdgeConfig(pvcText: string): PartEdgeConfig {
  const clean = pvcText.trim().toLowerCase();
  if (!clean || clean === "-" || clean.includes("بدون") || clean === "خام") {
    return { top: false, bottom: false, left: false, right: false };
  }
  if (
    clean.includes("۴") ||
    clean.includes("4") ||
    clean.includes("دور") ||
    clean.includes("هر چهار") ||
    clean === "all"
  ) {
    return { top: true, bottom: true, left: true, right: true };
  }

  const top = clean.includes("بالا") || clean.includes("top");
  const bottom = clean.includes("پایین") || clean.includes("bottom");
  const left = clean.includes("چپ") || clean.includes("left");
  const right = clean.includes("راست") || clean.includes("right");

  return {
    top: top || (!bottom && !left && !right && clean.includes("طول")),
    bottom: bottom,
    left: left || (!top && !bottom && !right && clean.includes("عرض")),
    right: right,
  };
}

/**
 * نقشه‌برداری هوشمند ستون‌های جدول قطعات
 */
interface DetailedColumnIndices {
  sideColumns: Partial<Record<keyof PartEdgeConfig, number>>;
  grainIdx: number;
  rowIdx: number;
  nameIdx: number;
  roleIdx: number;
  materialIdx: number;
  sheetIdx: number;
  cutLenIdx: number;
  cutWidIdx: number;
  finalLenIdx: number;
  finalWidIdx: number;
  lenIdx: number;
  widIdx: number;
  thickIdx: number;
  countIdx: number;
  deductionIdx: number;
  rotationIdx: number;
  xIdx: number;
  yIdx: number;
  pvcIdx: number;
  pvcThickIdx: number;
  cncIdx: number;
  cncTypeIdx: number;
  backGrooveIdx: number;
  ledGrooveIdx: number;
  hingeIdx: number;
  miterIdx: number;
  stationCountIdx: number;
  pipelineIdx: number;
  nextStationIdx: number;
  statusIdx: number;
  notesIdx: number;
}

function detectDetailedColumns(headerRow: unknown[]): DetailedColumnIndices {
  const idxMap: DetailedColumnIndices = {
    sideColumns: {},
    grainIdx: -1,
    rowIdx: -1,
    nameIdx: -1,
    roleIdx: -1,
    materialIdx: -1,
    sheetIdx: -1,
    cutLenIdx: -1,
    cutWidIdx: -1,
    finalLenIdx: -1,
    finalWidIdx: -1,
    lenIdx: -1,
    widIdx: -1,
    thickIdx: -1,
    countIdx: -1,
    deductionIdx: -1,
    rotationIdx: -1,
    xIdx: -1,
    yIdx: -1,
    pvcIdx: -1,
    pvcThickIdx: -1,
    cncIdx: -1,
    cncTypeIdx: -1,
    backGrooveIdx: -1,
    ledGrooveIdx: -1,
    hingeIdx: -1,
    miterIdx: -1,
    stationCountIdx: -1,
    pipelineIdx: -1,
    nextStationIdx: -1,
    statusIdx: -1,
    notesIdx: -1,
  };

  headerRow.forEach((cell, cIdx) => {
    const raw = String(cell || "").trim();
    const clean = raw.toLowerCase().replace(/[\s_()\-]/g, "");

    const sideHeaders: Record<string, keyof PartEdgeConfig> = {
      نوارطول1: "top", نوارطول2: "bottom", نوارعرض1: "left", نوارعرض2: "right",
    };
    const side = sideHeaders[clean.replace(/[۱۲]/g, d => d === "۱" ? "1" : "2")];
    if (side) {
      idxMap.sideColumns[side] = cIdx;
    } else if (clean.includes("جهترگه")) {
      idxMap.grainIdx = cIdx;
    } else if (idxMap.rowIdx === -1 && (clean === "ردیف" || clean === "row" || clean === "#" || clean === "pos")) {
      idxMap.rowIdx = cIdx;
    } else if (idxMap.nameIdx === -1 && (clean.includes("نام") || clean.includes("قطعه") || clean.includes("part") || clean.includes("bezeichnung") || clean.includes("bauteil"))) {
      idxMap.nameIdx = cIdx;
    } else if (idxMap.roleIdx === -1 && (clean.includes("نقش") || clean.includes("role") || clean.includes("نوعقطعه"))) {
      idxMap.roleIdx = cIdx;
    } else if (idxMap.materialIdx === -1 && (clean.includes("جنس") || clean.includes("متریال") || clean.includes("ورق") || clean.includes("material") || clean.includes("werkstoff"))) {
      idxMap.materialIdx = cIdx;
    } else if (idxMap.sheetIdx === -1 && (clean.includes("شیت") || clean.includes("شمارهشیت") || clean.includes("sheet"))) {
      idxMap.sheetIdx = cIdx;
    } else if (clean.includes("برش") && clean.includes("طول")) {
      idxMap.cutLenIdx = cIdx;
    } else if (clean.includes("برش") && clean.includes("عرض")) {
      idxMap.cutWidIdx = cIdx;
    } else if (clean.includes("نهایی") && clean.includes("طول")) {
      idxMap.finalLenIdx = cIdx;
    } else if (clean.includes("نهایی") && clean.includes("عرض")) {
      idxMap.finalWidIdx = cIdx;
    } else if (idxMap.lenIdx === -1 && (clean.includes("طول") || clean === "l" || clean === "len" || clean.includes("length") || clean.includes("länge") || clean.includes("laenge"))) {
      idxMap.lenIdx = cIdx;
    } else if (idxMap.widIdx === -1 && (clean.includes("عرض") || clean === "w" || clean === "wid" || clean.includes("width") || clean.includes("breite"))) {
      idxMap.widIdx = cIdx;
    } else if (idxMap.thickIdx === -1 && !/نوار|لبه|edge|band|pvc/i.test(clean) && (clean.includes("ضخامت") || clean === "th" || clean.includes("thickness") || clean.includes("dicke") || clean.includes("staerke"))) {
      idxMap.thickIdx = cIdx;
    } else if (idxMap.stationCountIdx === -1 && (clean.includes("تعدادایستگاه") || clean.includes("ایستگاهها") || clean.includes("stationcount"))) {
      idxMap.stationCountIdx = cIdx;
    } else if (idxMap.countIdx === -1 && !clean.includes("ایستگاه") && (clean === "تعداد" || clean.includes("تعدادقطعه") || clean.includes("qty") || clean.includes("count") || clean.includes("menge") || clean.includes("anzahl") || clean.includes("pcs"))) {
      idxMap.countIdx = cIdx;
    } else if (idxMap.deductionIdx === -1 && (clean.includes("کسر") || clean.includes("بادخور") || clean.includes("deduct"))) {
      idxMap.deductionIdx = cIdx;
    } else if (idxMap.rotationIdx === -1 && (clean.includes("چرخش") || clean.includes("rotate") || clean.includes("drehung"))) {
      idxMap.rotationIdx = cIdx;
    } else if (idxMap.xIdx === -1 && (clean.includes("مختصاتx") || clean === "x" || clean.includes("coordx"))) {
      idxMap.xIdx = cIdx;
    } else if (idxMap.yIdx === -1 && (clean.includes("مختصاتy") || clean === "y" || clean.includes("coordy"))) {
      idxMap.yIdx = cIdx;
    } else if (clean.includes("ضخامتنوار") || clean.includes("edgethick")) {
      idxMap.pvcThickIdx = cIdx;
    } else if (idxMap.pvcIdx === -1 && (clean.includes("نوار") || clean.includes("pvc") || clean.includes("kante") || clean.includes("edge"))) {
      idxMap.pvcIdx = cIdx;
    } else if (clean.includes("نوعماشین") || clean.includes("cnctype")) {
      idxMap.cncTypeIdx = cIdx;
    } else if (idxMap.cncIdx === -1 && (clean.startsWith("عملیاتcnc") || clean === "cnc" || clean.includes("سیانسی") || clean.includes("bearbeitung"))) {
      idxMap.cncIdx = cIdx;
    } else if (clean.includes("شیارفیبر") || clean.includes("شیارپشت") || clean.includes("groove")) {
      idxMap.backGrooveIdx = cIdx;
    } else if (clean.includes("لاینر") || clean.includes("led")) {
      idxMap.ledGrooveIdx = cIdx;
    } else if (clean.includes("گازور") || clean.includes("لولا") || clean.includes("hinge") || clean.includes("topfband")) {
      idxMap.hingeIdx = cIdx;
    } else if (clean.includes("فارسی") || clean.includes("miter")) {
      idxMap.miterIdx = cIdx;
    } else if (clean.includes("پایپلاین") || clean.includes("مراحل") || clean.includes("workflow")) {
      idxMap.pipelineIdx = cIdx;
    } else if (clean.includes("ایستگاهبعدی") || clean.includes("nextstation")) {
      idxMap.nextStationIdx = cIdx;
    } else if (clean.includes("وضعیت") || clean.includes("status")) {
      idxMap.statusIdx = cIdx;
    } else if (idxMap.notesIdx === -1 && (clean.includes("توضیح") || clean.includes("یادداشت") || clean.includes("note") || clean.includes("comment"))) {
      idxMap.notesIdx = cIdx;
    }
  });

  return idxMap;
}

function inferFallbackThicknessFromMaterial(material: string): number {
  const norm = faToEn(material).toLowerCase();
  if (norm.includes("فیبر") || norm.includes("fiber") || norm.includes("hdf")) {
    if (/3\s*(?:یا|\/|-)?\s*4/.test(norm)) return 4;
    if (/(?:^|[\s(])3(?:\s*(?:میل|mm))?(?:$|[\s)])/.test(norm)) return 3;
    return 4;
  }
  const explicitMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:میل|mm)\b/i);
  if (explicitMatch) {
    const parsed = Number(explicitMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (norm.includes("گردو") || norm.includes("walnut") || norm.includes("بلوط") || norm.includes("oak")) {
    return 18;
  }
  return 16;
}

function resolveExcelMaterialId(material: string, thickness: number): string {
  const norm = faToEn(material).trim().toLowerCase();
  if (norm.includes("فیبر") || norm.includes("fiber") || norm.includes("hdf") || thickness <= 5) {
    return thickness === 3 ? "fiber_3" : thickness === 4 ? "fiber_4" : `fiber_${thickness}`;
  }
  if (
    norm.includes("هایگلاس") ||
    norm.includes("highgloss") ||
    norm.includes("high_gloss") ||
    norm.includes("high gloss")
  ) {
    return thickness === 16 ? "highgloss_16" : `highgloss_${thickness}`;
  }
  if (norm.includes("گردو") || norm.includes("walnut")) {
    return thickness === 18 ? "walnut_18" : `walnut_${thickness}`;
  }
  if (norm.includes("بلوط") || norm.includes("oak")) {
    return thickness === 18 ? "oak_18" : `oak_${thickness}`;
  }
  if (norm.includes("فوق برجسته") || norm.includes("synchro")) {
    return `synchro_${thickness}`;
  }
  if (norm.includes("خام") || norm.includes("raw") || norm.includes("ممبران")) {
    return `raw_mdf_${thickness}`;
  }
  if (
    !norm ||
    ((norm.includes("سفید") || norm.includes("صابونی") || norm.includes("white") || norm.includes("weiß") || norm.includes("weiss")) &&
      !norm.includes("طوسی") &&
      !norm.includes("مشکی") &&
      !norm.includes("کرم"))
  ) {
    return thickness === 16 ? "white_16" : `white_${thickness}`;
  }

  const slug = norm
    .replace(/\([^)]*(?:میل|mm)[^)]*\)/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:میل|mm)\b/gi, "")
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return slug ? `mat_${slug}_${thickness}` : `mat_custom_${thickness}`;
}
/**
 * پارس فایل اکسل یا CSV تست بلوم و کاردو AI
 */
export function parseBlumExcel(
  data: ArrayBuffer | Uint8Array | string,
  fileName = "blum-cutting-list.xlsx"
): ParsedExcelCabinet {
  const warnings: string[] = [];

  let workbook: XLSX.WorkBook;
  try {
    if (typeof data === "string") {
      workbook = XLSX.read(data, { type: "string" });
    } else if (/\.csv$/i.test(fileName)) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      let encoding = "utf-8";
      if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
      if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
      const csv = new TextDecoder(encoding).decode(bytes);
      workbook = XLSX.read(csv, { type: "string" });
    } else {
      workbook = XLSX.read(data, { type: "array" });
    }
  } catch {
    return {
      projectName: fileName.replace(/\.[^/.]+$/, ""),
      sourceFile: fileName,
      parts: [],
      totalPartsCount: 0,
      hasCncOperations: false,
      warnings: ["قالب فایل خوانده نشد. لطفاً از فایل اکسل یا CSV معتبر استفاده کنید."],
    };
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      projectName: fileName.replace(/\.[^/.]+$/, ""),
      sourceFile: fileName,
      parts: [],
      totalPartsCount: 0,
      hasCncOperations: false,
      warnings: ["فایل فاقد شیت یا داده است."],
    };
  }

  // انتخاب شیت هدف
  const targetSheetName =
    workbook.SheetNames.find(
      (s) =>
        s.includes("چیدمان") ||
        s.includes("برش") ||
        s.includes("قطعات") ||
        s.includes("Cut") ||
        s.includes("Part")
    ) || workbook.SheetNames[0];

  const sheet = workbook.Sheets[targetSheetName];
  if (!sheet) {
    return {
      projectName: fileName.replace(/\.[^/.]+$/, ""),
      sourceFile: fileName,
      parts: [],
      totalPartsCount: 0,
      hasCncOperations: false,
      warnings: ["شیت اکسل خوانده نشد."],
    };
  }

  // تبدیل شیت به آرایه دو بعدی ردیف‌ها
  const allRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });

  if (!allRows || allRows.length === 0) {
    return {
      projectName: fileName.replace(/\.[^/.]+$/, ""),
      sourceFile: fileName,
      parts: [],
      totalPartsCount: 0,
      hasCncOperations: false,
      warnings: ["هیچ سطری در فایل یافت نشد."],
    };
  }

  let issueDate: string | undefined;
  let totalSheetsRequired: number | undefined;
  const sheetSummaries: ParsedExcelSheetSummary[] = [];

  // فاز ۱: جست‌وجوی متادیتا و جدول خلاصه شیت‌ها
  let inSummarySection = false;
  let detailedHeaderRowIdx = -1;

  for (let r = 0; r < allRows.length; r++) {
    const row = allRows[r];
    if (!row || row.length === 0) continue;

    const firstCell = String(row[0] || "").trim();
    const secondCell = String(row[1] || "").trim();
    const joined = row.map((c) => String(c || "").trim()).join(" ");

    // استخراج تاریخ صدور
    if (firstCell.includes("تاریخ صدور") || joined.includes("تاریخ صدور")) {
      issueDate = secondCell || row.find((c) => String(c).includes("/"))?.toString();
    }

    // استخراج کل ورق‌های مورد نیاز
    if (firstCell.includes("کل ورق‌های نو") || joined.includes("کل ورق‌های نو")) {
      totalSheetsRequired = parseCleanNumber(secondCell || joined);
    }

    // شناسایی بخش خلاصه شیت‌ها
    if (joined.includes("خلاصه شیت‌ها") || joined.includes("راندمان")) {
      inSummarySection = true;
      continue;
    }

    // خواندن سطرهای خلاصه شیت‌ها
    if (inSummarySection) {
      if (joined.startsWith("===") && !joined.includes("خلاصه شیت‌ها")) {
        inSummarySection = false;
      } else if (
        row.length >= 4 &&
        !joined.includes("ردیف") &&
        (joined.includes("میل") || joined.includes("ام‌دی‌اف") || joined.includes("فیبر") || joined.includes("×"))
      ) {
        const rawEff = parseCleanNumber(row[6]);
        const efficiencyPercent = rawEff <= 1 && rawEff > 0 ? Number((rawEff * 100).toFixed(1)) : rawEff;
        const rawWaste = parseCleanNumber(row[7]);
        const wastePercent = rawWaste <= 1 && rawWaste > 0 ? Number((rawWaste * 100).toFixed(1)) : rawWaste;

        sheetSummaries.push({
          row: parseCleanNumber(row[0]),
          material: String(row[1] || ""),
          sheetDimensions: String(row[2] || ""),
          sheetsCount: parseCleanNumber(row[3]),
          usedOffcutsCount: parseCleanNumber(row[4]),
          usefulAreaM2: parseCleanNumber(row[5]),
          efficiencyPercent,
          wastePercent,
          partsCount: parseCleanNumber(row[8]),
        });
      }
    }

    // شناسایی سطر سرستون‌های جدول تفصیلی قطعات
    const cleanJoined = joined.toLowerCase().replace(/[\s_()\-]/g, "");
    if (
      (cleanJoined.includes("نام") ||
        cleanJoined.includes("bezeichnung") ||
        cleanJoined.includes("part") ||
        cleanJoined.includes("bauteil")) &&
      (cleanJoined.includes("طول") ||
        cleanJoined.includes("برش") ||
        cleanJoined.includes("ابعاد") ||
        cleanJoined.includes("عرض") ||
        cleanJoined.includes("länge") ||
        cleanJoined.includes("laenge") ||
        cleanJoined.includes("length") ||
        cleanJoined.includes("breite") ||
        cleanJoined.includes("width"))
    ) {
      detailedHeaderRowIdx = r;
      break;
    }
  }

  // اگر سطر مشخص پیدا نشد، سطر اولی که نام قطعه و ابعاد دارد را بیاب
  if (detailedHeaderRowIdx === -1) {
    for (let r = 0; r < allRows.length; r++) {
      const cleanJoined = (allRows[r] || []).map((c) => String(c || "").trim()).join(" ").toLowerCase().replace(/[\s_()\-]/g, "");
      if (
        (cleanJoined.includes("نام") || cleanJoined.includes("bezeichnung") || cleanJoined.includes("part")) &&
        (cleanJoined.includes("طول") || cleanJoined.includes("عرض") || cleanJoined.includes("länge") || cleanJoined.includes("laenge") || cleanJoined.includes("breite"))
      ) {
        detailedHeaderRowIdx = r;
        break;
      }
    }
  }

  if (detailedHeaderRowIdx === -1) {
    return {
      projectName: fileName.replace(/\.[^/.]+$/, ""),
      sourceFile: fileName,
      parts: [],
      totalPartsCount: 0,
      hasCncOperations: false,
      warnings: ["سرستون‌های جدول لیست برش (نام قطعه، ابعاد برش، طول و عرض) در فایل پیدا نشد."],
    };
  }

  const colMap = detectDetailedColumns(allRows[detailedHeaderRowIdx] || []);

  const batchId = nextExcelBatchId();
  const parts: RawPartItem[] = [];
  let partIndex = 1;

  for (let r = detailedHeaderRowIdx + 1; r < allRows.length; r++) {
    const row = allRows[r];
    if (!row || row.length === 0) continue;

    const rowStr = row.map((c) => String(c || "").trim()).join(" ");
    if (!rowStr || rowStr.startsWith("===")) continue;

    // استخراج مقادیر
    const name = colMap.nameIdx !== -1 ? String(row[colMap.nameIdx] || "").trim() : "";
    if (!name || name === "نام قطعه" || name === "جمع کل") continue;

    const role = colMap.roleIdx !== -1 ? String(row[colMap.roleIdx] || "").trim() : undefined;
    const material = colMap.materialIdx !== -1 ? String(row[colMap.materialIdx] || "").trim() : "ام‌دی‌اف سفید ۱۶ میل";

    // شماره شیت (مثلاً "ورق #1")
    const sheetRaw = colMap.sheetIdx !== -1 ? String(row[colMap.sheetIdx] || "").trim() : undefined;
    const sheetNumMatch = sheetRaw ? sheetRaw.match(/\d+/) : null;
    const sheetIndex = sheetNumMatch ? parseInt(sheetNumMatch[0], 10) : undefined;

    // ابعاد برش و نهایی
    const cutLen = colMap.cutLenIdx !== -1 ? parseCleanNumber(row[colMap.cutLenIdx]) : 0;
    const cutWid = colMap.cutWidIdx !== -1 ? parseCleanNumber(row[colMap.cutWidIdx]) : 0;
    const finalLen = colMap.finalLenIdx !== -1 ? parseCleanNumber(row[colMap.finalLenIdx]) : 0;
    const finalWid = colMap.finalWidIdx !== -1 ? parseCleanNumber(row[colMap.finalWidIdx]) : 0;
    const fallbackLen = colMap.lenIdx !== -1 ? parseCleanNumber(row[colMap.lenIdx]) : 0;
    const fallbackWid = colMap.widIdx !== -1 ? parseCleanNumber(row[colMap.widIdx]) : 0;

    const hasPreDeductedCutDims = cutLen > 0 || cutWid > 0;
    const length = cutLen > 0 ? cutLen : (finalLen > 0 ? finalLen : fallbackLen);
    const width = cutWid > 0 ? cutWid : (finalWid > 0 ? finalWid : fallbackWid);

    if (length <= 0 && width <= 0) continue;

    const finishedLength = finalLen > 0 ? finalLen : length;
    const finishedWidth = finalWid > 0 ? finalWid : width;

    // ضخامت ورق
    const fallbackThick = inferFallbackThicknessFromMaterial(material);
    const thickness = colMap.thickIdx !== -1 ? parseCleanNumber(row[colMap.thickIdx], fallbackThick) : fallbackThick;

    // تعداد قطعه
    const rawCount = colMap.countIdx !== -1 ? Math.max(1, Math.round(parseCleanNumber(row[colMap.countIdx], 1))) : 1;

    // چرخش ۹۰°
    const rotVal = colMap.rotationIdx !== -1 ? String(row[colMap.rotationIdx] || "").trim() : "";
    const grain = String(row[colMap.grainIdx] || "").trim();
    let allowRotation = !["طولی", "عرضی"].includes(grain);
    if (rotVal.includes("خیر") || rotVal === "false" || rotVal === "0") {
      allowRotation = false;
    } else if (rotVal.includes("بله") || rotVal === "true" || rotVal === "1") {
      allowRotation = true;
    } else if (/گردو|بلوط|روکش|walnut|oak/i.test(material)) {
      allowRotation = false;
    }

    // مختصات روی ورق
    const x = colMap.xIdx !== -1 ? parseCleanNumber(row[colMap.xIdx]) : undefined;
    const y = colMap.yIdx !== -1 ? parseCleanNumber(row[colMap.yIdx]) : undefined;

    // نوار PVC
    const pvcText = colMap.pvcIdx !== -1 ? String(row[colMap.pvcIdx] || "").trim() : "";
    const pvcThickVal = colMap.pvcThickIdx !== -1 ? parseCleanNumber(row[colMap.pvcThickIdx], 2) : 2;
    const edges = parseEdgeConfig(pvcText);
    const edgeThicknessBySide: Partial<Record<keyof PartEdgeConfig, number>> = {};
    const thicknesses = new Set<number>();
    for (const side of Object.keys(colMap.sideColumns) as (keyof PartEdgeConfig)[]) {
      const value = row[colMap.sideColumns[side]!];
      const thickness = parseCleanNumber(value);
      edgeThicknessBySide[side] = thickness;
      edges[side] = thickness > 0;
      if (thickness > 0) thicknesses.add(thickness);
    }
    if (thicknesses.size > 1) warnings.push('ضخامت نوارهای قطعه یکسان نیست: ' + name);
    const edgeThickness = thicknesses.size ? Math.max(...thicknesses) : pvcText.includes("بدون") || pvcText === "-" ? 0 : pvcThickVal;

    // عملیات CNC و ماشین‌کاری
    const cncRaw = colMap.cncIdx !== -1 ? String(row[colMap.cncIdx] || "").trim() : "";
    const cncRawLower = cncRaw.toLowerCase();
    const hasCncValue =
      cncRaw !== "" &&
      cncRaw !== "-" &&
      !cncRawLower.includes("ندارد") &&
      !cncRawLower.includes("خیر") &&
      !cncRawLower.includes("keine") &&
      !cncRawLower.includes("nein") &&
      !cncRawLower.includes("none") &&
      cncRaw !== "0";

    const cncType = colMap.cncTypeIdx !== -1 ? String(row[colMap.cncTypeIdx] || "").trim() : hasCncValue ? cncRaw : undefined;
    const hasBackGroove = colMap.backGrooveIdx !== -1 ? String(row[colMap.backGrooveIdx] || "").trim() === "دارد" : false;
    const hasLedGroove = colMap.ledGrooveIdx !== -1 ? String(row[colMap.ledGrooveIdx] || "").trim() === "دارد" : false;
    const hasHingeHoles = /کاسه لولا|گازور/.test(cncType || "") || (colMap.hingeIdx !== -1 ? String(row[colMap.hingeIdx] || "").trim() === "دارد" : false);
    const hasMiter45 = colMap.miterIdx !== -1 ? String(row[colMap.miterIdx] || "").trim() === "دارد" : false;

    const isCnc =
      hasCncValue ||
      (!!cncType && cncType !== "ندارد" && cncType !== "-") ||
      hasBackGroove ||
      hasLedGroove ||
      hasHingeHoles ||
      hasMiter45;

    // پایپ‌لاین تولید و ایستگاه‌ها
    const stationCount = colMap.stationCountIdx !== -1 ? parseCleanNumber(row[colMap.stationCountIdx]) : undefined;
    const workflowPipeline = colMap.pipelineIdx !== -1 ? String(row[colMap.pipelineIdx] || "").trim() : undefined;
    const nextStation = colMap.nextStationIdx !== -1 ? String(row[colMap.nextStationIdx] || "").trim() : undefined;
    const cutStatus = colMap.statusIdx !== -1 ? String(row[colMap.statusIdx] || "").trim() : undefined;
    const notes = colMap.notesIdx !== -1 ? String(row[colMap.notesIdx] || "").trim() : undefined;

    // تشخیص درب یا نما
    const isDoor =
      (role && (role.includes("نما") || role.includes("درب"))) ||
      name.includes("درب") ||
      name.includes("نما") ||
      name.toLowerCase().includes("door") ||
      name.toLowerCase().includes("front");

    // ایجاد شناسه متریال استاندارد
    const materialId = resolveExcelMaterialId(material, thickness);
    const partId = `xl-${batchId}-${partIndex}`;

    const noteText = notes || (cncType && cncType !== "ندارد" ? `CNC: ${cncType}` : undefined);
    const partGrain = grain === "طولی" ? "VERTICAL" : grain === "عرضی" ? "HORIZONTAL" : undefined;
    const excelCncType: CncOperationType =
      hasHingeHoles && !hasBackGroove && !hasLedGroove && !hasCncValue && !hasMiter45
        ? "DRILL"
        : hasMiter45 && !hasBackGroove && !hasLedGroove && !hasCncValue && !hasHingeHoles
          ? "PROFILE"
          : "GROOVE";
    const excelCncLabel =
      cncType && cncType !== "ندارد"
        ? `عملیات CNC (${cncType})`
        : hasHingeHoles
          ? "سوراخ‌کاری گازور ۳۵mm"
          : hasLedGroove
            ? "شیار لاینر LED"
            : hasBackGroove
              ? "شیار فیبر پشت"
              : hasMiter45
                ? "فارسی‌بر ۴۵ درجه CNC"
                : "عملیات CNC لیست اکسل";
    const designSnapshot =
      snapshotFromImportedPart({
        id: partId,
        name,
        lengthMm: length,
        widthMm: width,
        thicknessMm: thickness,
        material,
        materialId,
        isDoor: !!isDoor,
        isCnc,
        grain: partGrain,
        edges,
        designSource: "EXCEL",
        allowOutlineFallback: true,
        notes: noteText,
        cncOps: isCnc
          ? [
              {
                id: `${partId}-cnc-1`,
                type: excelCncType,
                label: excelCncLabel,
                depthMm: 0,
                depthSource: "UNSET",
                toolFamily: "",
              },
            ]
          : [],
      }) ?? undefined;

    parts.push({
      id: partId,
      baseId: partId,
      name,
      count: rawCount,
      quantity: rawCount,
      length,
      height: length,
      width,
      thickness,
      finishedHeight: finishedLength,
      finishedWidth,
      cutLength: cutLen > 0 ? cutLen : length,
      cutWidth: cutWid > 0 ? cutWid : width,
      ...(hasPreDeductedCutDims ? { edgeDeducted: true } : {}),
      material,
      materialId,
      isDoor: !!isDoor,
      isCnc,
      allowRotation,
      edges,
      edgeThicknessBySide,
      grain: partGrain,
      edgeThickness,
      barcode: `XL-${batchId}-${partIndex}`,
      notes: noteText,
      designSnapshot,
      sheetIndex,
      sheetNumber: sheetRaw,
      x,
      y,
      isRotated: rotVal.includes("بله"),
      role,
      workflowPipeline,
      stationCount,
      nextStation,
      cutStatus,
      cncType: cncType !== "ندارد" ? cncType : undefined,
      hasBackGroove,
      hasLedGroove,
      hasHingeHoles,
      hasMiter45,
    });

    partIndex++;
  }

  const projectName = fileName.replace(/\.[^/.]+$/, "");
  const totalPartsCount = parts.reduce((sum, p) => sum + p.count, 0);

  return {
    projectName,
    sourceFile: fileName,
    parts,
    totalPartsCount,
    hasCncOperations: parts.some((p) => p.isCnc),
    warnings,
    totalSheetsRequired,
    sheetSummaries: sheetSummaries.length > 0 ? sheetSummaries : undefined,
    issueDate,
  };
}
