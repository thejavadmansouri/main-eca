/**
 * موتور یکپارچه ورود فایل‌های کارگاهی واقعی کاردو از پوشه مشتریان (ArtCAM / AutoCAD / CNC)
 * پشتیبانی کامل از:
 *  - کدهای G-Code کارگاهی (.GC / .NC / .TAP / .MMG): بازسازی شکل واقعی قطعات، کلاسترینگ درب‌ها، بازیابی مارجین بیرونی و تشخیص ابزار T1..T20
 *  - فایل‌های باینری ArtCAM (.TPL / .ART / .TDB): استخراج خودکار نام تیغ‌ها (T-V، TBN، TT، Endmill) و کد طرح (مثل DC 2061)
 *  - فایل‌های DXF لایه‌بندی نشده AutoCAD / ArtCAM: درخت حصر سلسله‌مراتبی برای جدا کردن کادر بیرونی قطعه از شیارهای داخلی
 *  - تولید خودکار مسیر ایستگاه‌های کارگاه (SAW -> CNC -> SANDING -> GLUE -> VACUUM / PAINT -> QC_PACK)
 */

import {
  attachRouteStepsToSnapshot,
  routeContainsCnc,
  snapshotFromImportedPart,
} from "@/lib/design-library/imported";
import type { CrossSectionSpec, GeomPrimitive, RouteKind, RouteStep } from "@/lib/design-library/types";
import { toFa } from "@/lib/format";
import { parseBlumDxf, parseDxfGroupCodes } from "./dxf-importer";
import type { RawPartItem } from "./edge-deduction";
import type { WorkflowStep } from "./workflow-generator";
import { hasAnyEdgeBanding } from "@/lib/piece-routing";
import { CANONICAL_STATION_ORDER } from "@/lib/workshop-stations";

let workshopBatchCounter = 0;

function nextWorkshopBatchId(): string {
  workshopBatchCounter += 1;
  return `${Date.now().toString(36)}-${workshopBatchCounter}`;
}

export type WorkshopFinishMode = "VACUUM_MEMBRANE" | "POLYURETHANE_PAINT" | "WOOD_VENEER";

export type RouterBitFamily = "V_BIT" | "BALL_NOSE" | "PROFILE_TT" | "END_MILL" | "CUSTOM";

export interface DetectedRouterBit {
  code: string;
  family: RouterBitFamily;
  familyFa: string;
  diameterMm?: number;
  angleDeg?: number;
  heightMm?: number;
  toolSlot?: number | null;
  strategyName?: string;
  maxDepthMm?: number;
  sourceFile: string;
  descriptionFa: string;
}

export interface WorkshopProductionStageNode {
  stationCode: string;
  titleFa: string;
  reason: string;
}

export interface WorkshopFileSemanticInfo {
  baseName: string;
  declaredQuantity: number | null;
  dimensionPairs: Array<{ lengthMm: number; widthMm: number }>;
  roleFa: string;
  isDoor: boolean;
  hasGlassCutout: boolean;
  hasCurvedTemplate: boolean;
  hasMiter45: boolean;
  isGrooved: boolean;
  isFlutedLouver: boolean;
  isRevisionOrTest: boolean;
  finishHint: WorkshopFinishMode;
}

export interface GCodeToolpathCluster {
  index: number;
  widthMm: number;
  heightMm: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  toolSlots: number[];
  toolDetails?: Record<number, { maxDepthMm: number; hasMiterCorner3D: boolean; isRasterPocket: boolean }>;
  maxDepthMm: number;
  primitives: GeomPrimitive[];
}

export interface ImportedWorkshopPart extends RawPartItem {
  sourceFiles: string[];
  roleFa: string;
  toolSlots: number[];
  matchedBits: string[];
  maxCutDepthMm: number;
  isRevisionOrTest: boolean;
  productionRoute: WorkshopProductionStageNode[];
  customWorkflowSteps: WorkflowStep[];
  designRouteSteps?: RouteStep[];
}

export interface WorkshopCustomerImportResult {
  projectName: string;
  designModelCode?: string | null;
  finishMode: WorkshopFinishMode;
  detectedBits: DetectedRouterBit[];
  parts: ImportedWorkshopPart[];
  testOrRevisionPartsCount: number;
  totalPartsCount: number;
  warnings: string[];
  sheetFilesSummary: Array<{
    fileName: string;
    sheetWidthMm?: number;
    sheetHeightMm?: number;
    islandsCount: number;
    repeatedGrooveCount?: number;
    /** مسیرهای خارج از کادرهای پیشنهادی، در مختصات اصلی میز */
    unplacedGrooves?: GeomPrimitive[];
    toolSlots: number[];
    maxDepthMm: number;
    isRevisionOrTest: boolean;
  }>;
}

export interface RawUploadFileInput {
  name: string;
  path?: string;
  text?: string;
  bytes?: Uint8Array;
}

/**
 * استخراج کاتالوگ تیغ‌ها از کد استاندارد کارگاهی (مطابق `تیغ.pdf` و `tools.tdb`):
 * T-V / TV (زاویه‌دار V-Bit)، TBN (بال‌نوز / Ball Nose)، TT (پروفیل تونیک/ناودانی)، TCU / Endmill (کف‌تخت)
 */
export function describeRouterBitCode(rawCode: string, strategyName?: string, sourceFile = ""): DetectedRouterBit {
  const clean = rawCode.replace(/\s+/g, " ").trim();
  const upper = clean.toUpperCase();

  // T-V 150-60 یا T-V 120-30 یا TV60-20 یا T-V 90-19
  const tvMatch = upper.match(/T-?V\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/);
  if (tvMatch) {
    const first = Number(tvMatch[1]);
    const second = tvMatch[2] ? Number(tvMatch[2]) : undefined;
    // در کدهای T-V 150-60 اول زاویه است و دوم قطر؛ در T-V 254 یا T-V 90-19
    const angleDeg = first >= 60 && first <= 170 ? first : second;
    const diameterMm = second !== undefined ? (first >= 60 ? second : first) : first === 254 ? 25.4 : first;
    return {
      code: clean,
      family: "V_BIT",
      familyFa: "تیغ V-Bit (ابزار فارسی‌تیز سه‌بعدی)",
      diameterMm,
      angleDeg,
      strategyName,
      sourceFile,
      descriptionFa: `تیغ V زاویه ${angleDeg ?? "—"}° با قطر ${diameterMm ?? "—"}mm (گوشه‌تیزکن و خط‌انداز قاب)`,
    };
  }

  // V-Bit 60 mm 120 degree
  const vbitMatch = clean.match(/V-Bit\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*(\d+(?:\.\d+)?)\s*deg/i);
  if (vbitMatch) {
    const diameterMm = Number(vbitMatch[1]);
    const angleDeg = Number(vbitMatch[2]);
    return {
      code: clean,
      family: "V_BIT",
      familyFa: "تیغ V-Bit",
      diameterMm,
      angleDeg,
      strategyName,
      sourceFile,
      descriptionFa: `تیغ V قطر ${diameterMm}mm زاویه ${angleDeg}°`,
    };
  }

  // TBN 6-5 یا TBN 25.4-16 یا TBN 12.7-9.5
  const tbnMatch = upper.match(/TBN\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/);
  if (tbnMatch) {
    const diameterMm = Number(tbnMatch[1]);
    const heightMm = tbnMatch[2] ? Number(tbnMatch[2]) : undefined;
    return {
      code: clean,
      family: "BALL_NOSE",
      familyFa: "تیغ بال‌نوز / سرگرد (Ball Nose)",
      diameterMm,
      heightMm,
      strategyName,
      sourceFile,
      descriptionFa: `تیغ سرگرد قطر ${diameterMm}mm${heightMm ? ` (ارتفاع کارگیر ${heightMm}mm)` : ""} — شیار هلالی و نوار قاب`,
    };
  }

  // TT 31.8-15.9 یا TT19-10 (ناودانی / تونیک کلاسیک)
  const ttMatch = upper.match(/TT\s*0*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/);
  if (ttMatch) {
    const diameterMm = Number(ttMatch[1]);
    const heightMm = ttMatch[2] ? Number(ttMatch[2]) : undefined;
    return {
      code: clean,
      family: "PROFILE_TT",
      familyFa: "تیغ پروفیل کلاسیک (تونیک / ناودانی)",
      diameterMm,
      heightMm,
      strategyName,
      sourceFile,
      descriptionFa: `تیغ پروفیل قطر ${diameterMm}mm${heightMm ? ` ارتفاع ${heightMm}mm` : ""} — قاب کلاسیک و ابزار پله‌ای`,
    };
  }

  // Endmill 10 / End Mill 19 mm / TCU 6-22
  const emMatch = upper.match(/(?:END\s*MILL?|TCU)\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/);
  if (emMatch) {
    const diameterMm = Number(emMatch[1]);
    const heightMm = emMatch[2] ? Number(emMatch[2]) : undefined;
    return {
      code: clean,
      family: "END_MILL",
      familyFa: "تیغ اندمیل / کف‌تخت (End-Mill)",
      diameterMm,
      heightMm,
      strategyName,
      sourceFile,
      descriptionFa: `تیغ کف‌تخت قطر ${diameterMm}mm${heightMm ? ` ارتفاع ${heightMm}mm` : ""} — پاکت‌زنی، شیار و برش پیرامونی`,
    };
  }

  return {
    code: clean,
    family: "CUSTOM",
    familyFa: "تیغ سفارشی کارگاه",
    strategyName,
    sourceFile,
    descriptionFa: `ابزار ${clean}`,
  };
}

/**
 * استخراج اسامی تیغ‌ها، استراتژی‌های ArtCAM و کد طرح از فایل‌های باینری .TPL، .ART و .TDB
 */
export function extractArtcamBinaryMetadata(
  bytes: Uint8Array,
  fileName = "toolpath.tpl",
): { designModelCode: string | null; bits: DetectedRouterBit[]; rawStringsCount: number } {
  let utf16 = "";
  try {
    utf16 = new TextDecoder("utf-16le", { fatal: false }).decode(bytes);
  } catch {
    // fallback manual utf-16le decode
    const parts: string[] = [];
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      parts.push(String.fromCharCode(bytes[i]! | (bytes[i + 1]! << 8)));
    }
    utf16 = parts.join("");
  }

  const sequences = utf16.match(/[\x20-\x7e\u0600-\u06ff]{3,}/g) ?? [];
  const joined = sequences.join("\n");

  // استخراج کد مدل از نام فایل مثل "2061 toolpath.tpl" یا رشته‌های داخل فایل
  const modelMatch =
    fileName.match(/\b(20[3-9]\d)\b/) ??
    joined.match(/\b(?:DC\s*)?(20[3-9]\d)\b/i);
  const designModelCode = modelMatch ? `DC ${modelMatch[1]}` : null;

  const bitsByCode = new Map<string, DetectedRouterBit>();
  let lastStrategy: string | undefined;

  for (let i = 0; i < sequences.length; i++) {
    const token = sequences[i]!.trim();
    if (/^(?:engrave|balnose|ballnose|endmill|endmil|test|pakh|shiar)/i.test(token) && token.length < 40) {
      lastStrategy = token;
    }

    const matches = [
      ...(token.match(/\b(?:T-V|TV|TBN|TT|TCU)\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\b/gi) ?? []),
      ...(token.match(/\bEnd\s*mill?\s*\d+(?:\.\d+)?(?:\s*mm)?\b/gi) ?? []),
      ...(token.match(/\bV-Bit\s*\d+(?:\.\d+)?\s*(?:mm)?\s*\d+\s*degree\b/gi) ?? []),
    ];

    for (const rawCode of matches) {
      const normalizedKey = rawCode.replace(/\s+/g, " ").trim().toUpperCase();
      if (!bitsByCode.has(normalizedKey)) {
        bitsByCode.set(
          normalizedKey,
          describeRouterBitCode(rawCode, lastStrategy, fileName),
        );
      }
    }
  }

  return {
    designModelCode,
    bits: Array.from(bitsByCode.values()),
    rawStringsCount: sequences.length,
  };
}

/**
 * استخراج معنای فارسی / فینگیلیش از نام فایل و نام پوشه مشتری
 */
export function parseWorkshopFileSemantics(
  fileName: string,
  folderPath = "",
): WorkshopFileSemanticInfo {
  const baseName = fileName.replace(/\.(gc|nc|tap|mmg|dxf|tpl|art|tdb)$/i, "").trim();
  const lower = baseName.toLowerCase();
  const fullLower = `${folderPath} ${baseName}`.toLowerCase();

  const qtyMatch = lower.match(/(\d+)\s*add\b/i);
  const declaredQuantity = qtyMatch ? Number(qtyMatch[1]) : null;

  const dimensionPairs: Array<{ lengthMm: number; widthMm: number }> = [];
  // مثلاً 650-447 یا 2370-566 یا 2405---530 یا 787-593--2add---787-677
  const pairRegex = /(\d{2,4})\s*-{1,4}\s*(\d{2,4})(?!\s*add\b)/gi;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(lower)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 50 && b >= 50) {
      dimensionPairs.push({ lengthMm: Math.max(a, b), widthMm: Math.min(a, b) });
    }
  }

  const isDoor = /\b(door\d*|darb\d*)\b|درب/i.test(lower);
  const hasGlassCutout = /shishe|glass|شیشه/i.test(lower);
  const hasCurvedTemplate = /helal|shablon|هلال|شابلون/i.test(lower);
  const hasMiter45 = /\bfarsi\b|فارسی/i.test(lower);
  const isGrooved = /shiar|شیار|jagilasi|جاگیلاسی/i.test(lower);
  const isFlutedLouver = /rah\s*rah|rahrah|راه‌راه|لوور/i.test(lower);
  const isRukeshChoobPath = /rukesh\s*choob/i.test(`${folderPath} ${fileName}`);
  const isRevisionOrTest =
    !isRukeshChoobPath &&
    (/(^|[\s_-])(test\d*|kasri)([\s_-]|$)/i.test(lower) ||
      /[_-]es(?=$|[\s_.-])/i.test(lower));

  let roleFa = "قطعه کارگاهی CNC";
  if (hasGlassCutout) roleFa = "درب شیشه‌خور";
  else if (isDoor) roleFa = "درب کابینت / کمد CNC";
  else if (/sotoon|ستون/i.test(lower)) roleFa = "ستون نما";
  else if (/zircheragh|زیرچراغ/i.test(lower)) roleFa = "زیرچراغ";
  else if (/pakhor|پاخور/i.test(lower)) roleFa = "تاج / پاخور";
  else if (/taj|rootaji|تاج/i.test(lower)) roleFa = hasCurvedTemplate ? "تاج هلال / ابزارخور" : "تاج کابینت";
  else if (/jagilasi/i.test(lower)) roleFa = "جاگیلاسی CNC";
  else if (isFlutedLouver) roleFa = "نمای راه‌راه / ابزارخور";
  else if (/hood/i.test(lower)) roleFa = "قطعه کاور هود";
  else if (hasMiter45) roleFa = "قطعه فارسی‌بر ۴۵ درجه";
  else if (/safhe|صفحه/i.test(lower)) roleFa = "صفحه کابینت / جزیره";
  else if (/coffee\s*bar/i.test(lower)) roleFa = "درب کافی‌بار";
  else if (/nardebani/i.test(lower)) roleFa = "قطعه نردبانی / مشبک";
  else if (/linear/i.test(lower)) roleFa = "پنل خطی CNC";
  else if (/boresh|برش/i.test(lower)) roleFa = "قطعه برش";
  else if (/poshti/i.test(lower)) roleFa = "پشتی یونیت";
  else if (isGrooved) roleFa = "قطعه شیاردار";
  else if (hasCurvedTemplate) roleFa = "شابلون / نمای قوس‌دار";

  const finishHint: WorkshopFinishMode =
    /rukesh|rookesh|choob|روکش چوب/i.test(fullLower) ? "WOOD_VENEER" : "VACUUM_MEMBRANE";

  return {
    baseName,
    declaredQuantity,
    dimensionPairs,
    roleFa,
    isDoor,
    hasGlassCutout,
    hasCurvedTemplate,
    hasMiter45,
    isGrooved,
    isFlutedLouver,
    isRevisionOrTest,
    finishHint,
  };
}

interface RawGCodeStroke {
  toolSlot: number;
  points: Array<[number, number]>;
  maxDepthMm: number;
  isMiterCorner3D: boolean;
  isZigZagRaster: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type StrokeCluster = Pick<RawGCodeStroke, "minX" | "minY" | "maxX" | "maxY"> & {
  strokes: RawGCodeStroke[];
};

// A repeat must match the measured path (also in reverse), tool and depth after
// translation by whole blank dimensions. It contributes no extra machining or quantity.
function isRepeatedStripGroove(stroke: RawGCodeStroke, blank: StrokeCluster): boolean {
  const width = blank.maxX - blank.minX;
  const height = blank.maxY - blank.minY;
  return blank.strokes.some(original => {
    if (stroke.toolSlot !== original.toolSlot || stroke.maxDepthMm !== original.maxDepthMm ||
      stroke.points.length !== original.points.length) return false;
    const dx = Math.round((stroke.minX - original.minX) / width) * width;
    const dy = Math.round((stroke.minY - original.minY) / height) * height;
    if (dx === 0 && dy === 0) return false;
    return [false, true].some(reverse => stroke.points.every(([x, y], i) => {
      const [ox, oy] = original.points[reverse ? original.points.length - 1 - i : i];
      return Math.abs(x - dx - ox) < 0.001 && Math.abs(y - dy - oy) < 0.001;
    }));
  });
}

/** Match sheet coordinates to the named blanks without stretching or clipping toolpaths. */
function locateStripGrooves(
  strokes: RawGCodeStroke[],
  dimensions: WorkshopFileSemanticInfo["dimensionPairs"],
) {
  // ArtCAM sheets may run lengthwise on either axis. Try the named sizes in file order.
  const layouts = [false, true].flatMap(rotated => [false, true].map(stackOnY => {
    let offset = 0;
    const blanks: StrokeCluster[] = dimensions.map(({ lengthMm, widthMm }) => {
      const w = rotated ? widthMm : lengthMm;
      const h = rotated ? lengthMm : widthMm;
      const x = stackOnY ? 0 : offset;
      const y = stackOnY ? offset : 0;
      offset += stackOnY ? h : w;
      return { minX: x, minY: y, maxX: x + w, maxY: y + h, strokes: [] };
    });
    const unplaced: RawGCodeStroke[] = [];
    for (const stroke of strokes) {
      const blank = blanks.find(b => b.minX <= stroke.minX && stroke.maxX <= b.maxX &&
        b.minY <= stroke.minY && stroke.maxY <= b.maxY);
      if (blank) blank.strokes.push(stroke);
      else unplaced.push(stroke);
    }
    return { blanks, unplaced };
  }));
  const best = layouts.reduce((a, b) => a.unplaced.length <= b.unplaced.length ? a : b);
  // Equally plausible layouts must agree on the part and its local coordinates.
  const ties = layouts.filter(layout => layout !== best && layout.unplaced.length === best.unplaced.length)
    .map(layout => layout.blanks.map(b => ({ x: b.minX, y: b.minY, strokes: new Set(b.strokes) })));
  const ambiguous: RawGCodeStroke[] = [];
  for (const [index, blank] of best.blanks.entries()) {
    blank.strokes = blank.strokes.filter(stroke => {
      const agreed = ties.every(layout => {
        const other = layout[index];
        return other.x === blank.minX && other.y === blank.minY && other.strokes.has(stroke);
      });
      if (!agreed) ambiguous.push(stroke);
      return agreed;
    });
  }
  const unplaced = best.unplaced.filter(stroke => !best.blanks.some(b => isRepeatedStripGroove(stroke, b)));
  const repeatedGrooveCount = best.unplaced.length - unplaced.length;
  return { blanks: best.blanks, unplaced: unplaced.concat(ambiguous), repeatedGrooveCount };
}

/**
 * تشخیص خودکار جهت Z برش (برخی پست‌پروسسورهای ArtCAM روی میز معکوس Z+ را عمق برش می‌گیرند و Z-17 حرکت سریع هوا است)
 */
function detectGCodeZOrientation(lines: string[]): "ARTCAM_POSITIVE_CUT" | "STANDARD_NEGATIVE_CUT" {
  let g0PosSum = 0;
  let g0NegSum = 0;
  let g1PosCount = 0;
  let g1NegCount = 0;
  let motion = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "%" || line.startsWith("(") || line.startsWith(";")) continue;
    const gMatch = line.match(/\bG0*(\d+)\b/i);
    if (gMatch) motion = Number(gMatch[1]);
    const zMatch = line.match(/Z([+-]?\d+(?:\.\d+)?)/i);
    if (!zMatch) continue;
    const z = Number(zMatch[1]);
    if (motion === 0) {
      if (z < -5) g0NegSum += Math.abs(z);
      else if (z > 5) g0PosSum += z;
    } else if (motion === 1 || motion === 2 || motion === 3) {
      if (z > 0.1 && z <= 25) g1PosCount++;
      if (z < -0.1 && z >= -25) g1NegCount++;
    }
  }

  if (g0NegSum > g0PosSum || (g1PosCount > g1NegCount && g0PosSum === 0)) {
    return "ARTCAM_POSITIVE_CUT";
  }
  return "STANDARD_NEGATIVE_CUT";
}

function isZigZagStroke(points: Array<[number, number]>): boolean {
  if (points.length < 24) return false;
  let axisAlternations = 0;
  for (let i = 2; i < Math.min(points.length, 60); i++) {
    const dx1 = Math.abs(points[i - 1]![0] - points[i - 2]![0]);
    const dy1 = Math.abs(points[i - 1]![1] - points[i - 2]![1]);
    const dx2 = Math.abs(points[i]![0] - points[i - 1]![0]);
    const dy2 = Math.abs(points[i]![1] - points[i - 1]![1]);
    if ((dx1 > 50 && dy2 > 2 && dy2 < 40) || (dy1 > 50 && dx2 > 2 && dx2 < 40)) {
      axisAlternations++;
    }
  }
  return axisAlternations >= 8;
}

/**
 * استخراج مسیرهای ابزار از کد G-Code (.GC) و خوشه‌بندی جزیره‌های قطعات روی میز شیت CNC
 */
export function parseWorkshopGCodeFile(
  content: string,
  fileName: string,
  folderPath = "",
): {
  semantics: WorkshopFileSemanticInfo;
  toolSlots: number[];
  maxDepthMm: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  clusters: GCodeToolpathCluster[];
  stripBlanks?: GCodeToolpathCluster[];
  repeatedGrooveCount?: number;
  unplacedGrooves?: GeomPrimitive[];
} {
  const semantics = parseWorkshopFileSemantics(fileName, folderPath);
  const lines = content.split(/\r?\n/);
  const zMode = detectGCodeZOrientation(lines);

  let motion = 0;
  let toolSlot = 1;
  let curX = 0;
  let curY = 0;
  let curZ = zMode === "ARTCAM_POSITIVE_CUT" ? -17 : 17;
  let inCut = false;

  const strokes: RawGCodeStroke[] = [];
  let activePts: Array<[number, number]> = [];
  let activeMaxDepth = 0;
  let activeHasZeroRamp = false;
  const toolSet = new Set<number>();

  const depthOf = (z: number) =>
    zMode === "ARTCAM_POSITIVE_CUT" ? z : -z;

  const flushStroke = () => {
    if (activePts.length >= 2) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [px, py] of activePts) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      const w = maxX - minX;
      const h = maxY - minY;
      if (w >= 5 || h >= 5) {
        strokes.push({
          toolSlot,
          points: activePts,
          maxDepthMm: Math.round(activeMaxDepth * 100) / 100,
          isMiterCorner3D: activeHasZeroRamp && activeMaxDepth >= 3,
          isZigZagRaster: isZigZagStroke(activePts),
          minX,
          minY,
          maxX,
          maxY,
        });
      }
    }
    activePts = [];
    activeMaxDepth = 0;
    activeHasZeroRamp = false;
    inCut = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "%" || line.startsWith("(") || line.startsWith(";")) continue;

    const tMatch = line.match(/^\s*T(\d+)\b/i);
    if (tMatch) {
      flushStroke();
      toolSlot = Number(tMatch[1]);
      toolSet.add(toolSlot);
      continue;
    }
    if (/\bM30\b|\bM2\b|\bM02\b/i.test(line)) {
      flushStroke();
      continue;
    }

    const gMatch = line.match(/\bG0*(\d+)\b/i);
    if (gMatch) motion = Number(gMatch[1]);

    const xMatch = line.match(/X([+-]?\d+(?:\.\d+)?)/i);
    const yMatch = line.match(/Y([+-]?\d+(?:\.\d+)?)/i);
    const zMatch = line.match(/Z([+-]?\d+(?:\.\d+)?)/i);

    const nextX = xMatch ? Number(xMatch[1]) : curX;
    const nextY = yMatch ? Number(yMatch[1]) : curY;
    const nextZ = zMatch ? Number(zMatch[1]) : curZ;
    const nextDepth = depthOf(nextZ);

    if (motion === 0) {
      // حرکت سریع هوایی
      if (nextDepth < -0.5) {
        flushStroke();
      }
      curX = nextX;
      curY = nextY;
      curZ = nextZ;
      continue;
    }

    // حرکت برش G1 / G2 / G3
    if (nextDepth >= -0.05) {
      if (!inCut) {
        inCut = true;
        activePts = [[curX, curY]];
      }
      if (Math.abs(nextDepth) <= 0.05 && zMatch) {
        activeHasZeroRamp = true;
      }
      if (nextDepth > activeMaxDepth) {
        activeMaxDepth = nextDepth;
      }
      if (xMatch || yMatch) {
        const last = activePts[activePts.length - 1]!;
        if (Math.abs(last[0] - nextX) > 0.01 || Math.abs(last[1] - nextY) > 0.01) {
          activePts.push([nextX, nextY]);
        }
      }
    } else if (inCut) {
      flushStroke();
    }

    curX = nextX;
    curY = nextY;
    curZ = nextZ;
  }
  flushStroke();

  if (toolSet.size === 0 && strokes.length > 0) {
    strokes.forEach((s) => toolSet.add(s.toolSlot));
  }

  // خوشه‌بندی (Clustering) استروک‌های هم‌پوشان یا هم‌مرکز به جزیره‌های قطعات فیزیکی
  const rawClusters: StrokeCluster[] = [];

  const boxesOverlapOrContain = (
    a: { minX: number; minY: number; maxX: number; maxY: number },
    b: { minX: number; minY: number; maxX: number; maxY: number },
    tol = 8,
  ) =>
    a.minX - tol <= b.maxX &&
    a.maxX + tol >= b.minX &&
    a.minY - tol <= b.maxY &&
    a.maxY + tol >= b.minY;

  for (const stroke of strokes) {
    const matchingIndices: number[] = [];
    for (let idx = 0; idx < rawClusters.length; idx++) {
      if (boxesOverlapOrContain(rawClusters[idx]!, stroke)) {
        matchingIndices.push(idx);
      }
    }

    if (matchingIndices.length === 0) {
      rawClusters.push({
        minX: stroke.minX,
        minY: stroke.minY,
        maxX: stroke.maxX,
        maxY: stroke.maxY,
        strokes: [stroke],
      });
    } else {
      const targetIdx = matchingIndices[0]!;
      const target = rawClusters[targetIdx]!;
      target.strokes.push(stroke);
      target.minX = Math.min(target.minX, stroke.minX);
      target.minY = Math.min(target.minY, stroke.minY);
      target.maxX = Math.max(target.maxX, stroke.maxX);
      target.maxY = Math.max(target.maxY, stroke.maxY);

      for (let k = matchingIndices.length - 1; k >= 1; k--) {
        const mergeIdx = matchingIndices[k]!;
        const other = rawClusters[mergeIdx]!;
        target.strokes.push(...other.strokes);
        target.minX = Math.min(target.minX, other.minX);
        target.minY = Math.min(target.minY, other.minY);
        target.maxX = Math.max(target.maxX, other.maxX);
        target.maxY = Math.max(target.maxY, other.maxY);
        rawClusters.splice(mergeIdx, 1);
      }
    }
  }

  const maxDepthMm = strokes.reduce((m, s) => Math.max(m, s.maxDepthMm), 0);
  const isThroughCutSheet = maxDepthMm >= 14;
  const stripLayout = semantics.dimensionPairs.length && rawClusters.length &&
    rawClusters.every(c => Math.min(c.maxX - c.minX, c.maxY - c.minY) < 60)
    ? locateStripGrooves(strokes, semantics.dimensionPairs)
    : undefined;

  // محاسبه مارجین حاشیه بیرونی بین قاب CNC و لبه برش واقعی قطعه
  let estimatedMarginMm = 0;
  if (!stripLayout && !isThroughCutSheet && rawClusters.length > 0) {
    // ۱. اگر در نام فایل درب ابعاد تکی قطعه مثل 650-447 مشخص است، دقیقاً مارجین را از تفاوتش درمی‌آوریم
    const singleExplicitDim =
      semantics.dimensionPairs.length === 1 &&
      !semantics.isDoor &&
      semantics.dimensionPairs[0]!.lengthMm <= 2600 &&
      semantics.dimensionPairs[0]!.widthMm <= 1250
        ? semantics.dimensionPairs[0]!
        : null;

    if (singleExplicitDim) {
      const first = rawClusters[0]!;
      const fw = first.maxX - first.minX;
      const fh = first.maxY - first.minY;
      // مطابقت طول و عرض واقعی با باکس استروک
      const targetW =
        Math.abs(singleExplicitDim.widthMm - fw) < Math.abs(singleExplicitDim.lengthMm - fw)
          ? singleExplicitDim.widthMm
          : singleExplicitDim.lengthMm;
      const marginGuess = Math.round(((targetW - fw) / 2) * 10) / 10;
      if (marginGuess >= 5 && marginGuess <= 120) {
        estimatedMarginMm = marginGuess;
      }
    }

    // ۲. در فایل‌های درب چندتایی (مثل door1---14add)، فاصله بین دو قاب مجاور = 2 * حاشیه است و Xmin هم = 1 * حاشیه است
    if (estimatedMarginMm === 0 && semantics.isDoor) {
      let minOriginMargin = Infinity;
      for (const c of rawClusters) {
        if (c.minX >= 25 && c.minX <= 120) minOriginMargin = Math.min(minOriginMargin, c.minX);
        if (c.minY >= 25 && c.minY <= 120) minOriginMargin = Math.min(minOriginMargin, c.minY);
      }
      if (Number.isFinite(minOriginMargin)) {
        estimatedMarginMm = Math.round(minOriginMargin);
      } else {
        estimatedMarginMm = 65; // استاندارد قاب ۶۵ میلی‌متری در درب‌های فریم‌دار کاردو/آرت‌کم
      }
    }
  }

  let sheetMinX = Infinity;
  let sheetMinY = Infinity;
  let sheetMaxX = -Infinity;
  let sheetMaxY = -Infinity;

  function buildCluster(c: StrokeCluster, index: number, isStripBlank = false): GCodeToolpathCluster {
    const margin = isStripBlank ? 0 : estimatedMarginMm;
    const outerMinX = Math.max(0, c.minX - margin);
    const outerMinY = Math.max(0, c.minY - margin);
    const outerMaxX = c.maxX + margin;
    const outerMaxY = c.maxY + margin;

    const widthMm = Math.max(10, Math.round(outerMaxX - outerMinX));
    const heightMm = Math.max(10, Math.round(outerMaxY - outerMinY));

    sheetMinX = Math.min(sheetMinX, outerMinX);
    sheetMinY = Math.min(sheetMinY, outerMinY);
    sheetMaxX = Math.max(sheetMaxX, outerMaxX);
    sheetMaxY = Math.max(sheetMaxY, outerMaxY);

    const primitives: GeomPrimitive[] = [
      {
        id: `gc-${index + 1}-outline`,
        kind: "rect",
        layer: "OUTLINE",
        role: "cut",
        x: 0,
        y: 0,
        w: widthMm,
        h: heightMm,
      },
    ];

    const cTools = new Set<number>();
    const toolDetails: Record<number, { maxDepthMm: number; hasMiterCorner3D: boolean; isRasterPocket: boolean }> = {};
    let cMaxDepth = 0;

    c.strokes.forEach((stroke, sIdx) => {
      cTools.add(stroke.toolSlot);
      cMaxDepth = Math.max(cMaxDepth, stroke.maxDepthMm);
      const prev = toolDetails[stroke.toolSlot] ?? {
        maxDepthMm: 0,
        hasMiterCorner3D: false,
        isRasterPocket: false,
      };
      toolDetails[stroke.toolSlot] = {
        maxDepthMm: Math.max(prev.maxDepthMm, stroke.maxDepthMm),
        hasMiterCorner3D: prev.hasMiterCorner3D || stroke.isMiterCorner3D,
        isRasterPocket: prev.isRasterPocket || stroke.isZigZagRaster,
      };

      if (stroke.isZigZagRaster && !isStripBlank) {
        const rx = Math.round((stroke.minX - outerMinX) * 10) / 10;
        const ry = Math.round((stroke.minY - outerMinY) * 10) / 10;
        const rw = Math.max(4, Math.round((stroke.maxX - stroke.minX) * 10) / 10);
        const rh = Math.max(4, Math.round((stroke.maxY - stroke.minY) * 10) / 10);
        primitives.push({
          id: `gc-${index + 1}-pocket-${sIdx}`,
          kind: "rect",
          layer: "POCKET",
          role: "pocket",
          x: rx,
          y: ry,
          w: rw,
          h: rh,
        });
        // خطوط مورب ظریف نشانگر کف‌تراشی/پاکت
        primitives.push(
          {
            id: `gc-${index + 1}-pocket-d1-${sIdx}`,
            kind: "line",
            layer: "DISPLAY",
            role: "display",
            x1: rx,
            y1: ry,
            x2: rx + rw,
            y2: ry + rh,
          },
          {
            id: `gc-${index + 1}-pocket-d2-${sIdx}`,
            kind: "line",
            layer: "DISPLAY",
            role: "display",
            x1: rx + rw,
            y1: ry,
            x2: rx,
            y2: ry + rh,
          },
        );
        return;
      }

      // The rectangular blank is the nesting outline. Through-cuts are machining paths on it.
      const throughCut = !isStripBlank && stroke.maxDepthMm >= 14;
      const layer = isStripBlank || (!throughCut && (stroke.isMiterCorner3D || stroke.maxDepthMm >= 3))
        ? "GROOVE" : "INNER";
      const role = throughCut ? "cut" : "groove";
      const localPts: Array<[number, number]> = stroke.points.map(([px, py]) => [
        Math.round((px - outerMinX) * 100) / 100,
        Math.round((py - outerMinY) * 100) / 100,
      ]);

      primitives.push({
        id: `gc-${index + 1}-path-${sIdx}`,
        kind: "polyline",
        layer,
        role,
        points: localPts,
        closed:
          Math.abs(localPts[0]![0] - localPts[localPts.length - 1]![0]) < 1 &&
          Math.abs(localPts[0]![1] - localPts[localPts.length - 1]![1]) < 1,
      });
    });

    return {
      index: index + 1,
      widthMm,
      heightMm,
      minX: Math.round(outerMinX),
      minY: Math.round(outerMinY),
      maxX: Math.round(outerMaxX),
      maxY: Math.round(outerMaxY),
      toolSlots: Array.from(cTools).sort((a, b) => a - b),
      toolDetails,
      maxDepthMm: cMaxDepth,
      primitives,
    };
  }
  const clusters = rawClusters.map((c, index) => buildCluster(c, index));
  const sheetWidthMm = Number.isFinite(sheetMaxX) ? Math.round(sheetMaxX + estimatedMarginMm) : 0;
  const sheetHeightMm = Number.isFinite(sheetMaxY) ? Math.round(sheetMaxY + estimatedMarginMm) : 0;
  const stripBlanks = stripLayout?.blanks.map((c, index) => buildCluster(c, index, true));
  const unplacedGrooves = stripLayout?.unplaced.map((stroke, index): GeomPrimitive => ({
    id: `unplaced-groove-${index + 1}`, kind: "polyline", layer: "GROOVE", role: "groove",
    points: stroke.points,
  }));

  return {
    semantics,
    toolSlots: Array.from(toolSet).sort((a, b) => a - b),
    maxDepthMm,
    sheetWidthMm,
    sheetHeightMm,
    clusters,
    stripBlanks,
    repeatedGrooveCount: stripLayout?.repeatedGrooveCount,
    unplacedGrooves,
  };
}

/**
 * پارس سلسله‌مراتبی DXF خروجی ArtCAM/AutoCAD بدون لایه‌های استاندارد بلوم
 * (تشخیص درخت حصر: پلی‌لاین بیرونی = قطعه فیزیکی، پلی‌لاین‌های محصور داخلی = قاب و شیار CNC)
 */
export function parseArtcamHierarchicalDxf(
  content: string,
  fileName: string,
): { isBlumStandard: boolean; parts: ImportedWorkshopPart[]; warnings: string[] } {
  // اگر فایل با فرمت استاندارد تست بلوم (OUTLINE / CUT_OUTER / DRILL_HINGE) ساخته شده باشد به پارسر اصلی می‌سپاریم
  const upper = content.toUpperCase();
  if (
    upper.includes("KARDO / BLUM") ||
    upper.includes("DRILL_HINGE") ||
    upper.includes("CUT_OUTER") ||
    /\r?\n8\r?\nOUTLINE\r?\n/.test(upper)
  ) {
    return { isBlumStandard: true, parts: [], warnings: [] };
  }

  const groups = parseDxfGroupCodes(content);
  const polylines: Array<{
    points: Array<[number, number]>;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    w: number;
    h: number;
  }> = [];

  let inEntities = false;
  let currentEntity: string | null = null;
  let tempPoints: Array<[number, number]> = [];
  let tempX: number | null = null;

  let activePolyline: {
    headerPoints: Array<[number, number]>;
    vertices: Array<[number, number]>;
    hasVertices: boolean;
    inVertex: boolean;
  } | null = null;

  const pushPolylinePoints = (pts: Array<[number, number]>) => {
    if (pts.length < 3) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    const w = Math.round(maxX - minX);
    const h = Math.round(maxY - minY);
    if (w >= 40 && h >= 40 && Math.max(w, h) <= 3100) {
      polylines.push({ points: [...pts], minX, minY, maxX, maxY, w, h });
    }
  };

  const flushActivePolyline = () => {
    if (!activePolyline) return;
    const pts = activePolyline.hasVertices ? activePolyline.vertices : activePolyline.headerPoints;
    pushPolylinePoints(pts);
    activePolyline = null;
    tempX = null;
  };

  const flushPoly = () => {
    if (currentEntity === "LWPOLYLINE" && tempPoints.length >= 3) {
      pushPolylinePoints(tempPoints);
    }
    tempPoints = [];
    tempX = null;
  };

  for (let i = 0; i < groups.length; i++) {
    const { code, value } = groups[i]!;
    if (code === 0 && value === "SECTION") {
      if (groups[i + 1]?.code === 2 && groups[i + 1]?.value === "ENTITIES") {
        inEntities = true;
      }
      continue;
    }
    if (code === 0 && value === "ENDSEC") {
      flushActivePolyline();
      flushPoly();
      inEntities = false;
      currentEntity = null;
      continue;
    }
    if (!inEntities) continue;
    if (code === 0) {
      if (activePolyline) {
        if (value === "VERTEX") {
          tempX = null;
          currentEntity = "VERTEX";
          activePolyline.inVertex = true;
          activePolyline.hasVertices = true;
          continue;
        }
        if (value === "SEQEND") {
          flushActivePolyline();
          currentEntity = null;
          continue;
        }
        flushActivePolyline();
      }

      flushPoly();
      currentEntity = value;
      if (value === "POLYLINE") {
        activePolyline = {
          headerPoints: [],
          vertices: [],
          hasVertices: false,
          inVertex: false,
        };
      }
      continue;
    }
    if (activePolyline && activePolyline.inVertex) {
      if (code === 10) tempX = Number(value);
      if (code === 20 && tempX != null && Number.isFinite(tempX)) {
        const y = Number(value);
        if (Number.isFinite(y)) {
          activePolyline.vertices.push([tempX, y]);
          tempX = null;
        }
      }
      continue;
    }
    if (activePolyline && currentEntity === "POLYLINE") {
      if (code === 10) tempX = Number(value);
      if (code === 20 && tempX != null && Number.isFinite(tempX)) {
        const y = Number(value);
        if (Number.isFinite(y)) {
          activePolyline.headerPoints.push([tempX, y]);
          tempX = null;
        }
      }
      continue;
    }
    if (currentEntity === "LWPOLYLINE") {
      if (code === 10) tempX = Number(value);
      if (code === 20 && tempX != null && Number.isFinite(tempX)) {
        const y = Number(value);
        if (Number.isFinite(y)) {
          tempPoints.push([tempX, y]);
          tempX = null;
        }
      }
    }
  }
  flushActivePolyline();
  flushPoly();

  // ریشه‌ها: پلی‌لاین‌هایی که داخل هیچ پلی‌لاین کوچکتر از شیت نیستند (احتمال زیاد کادر قطعه یا فریم بیرونی قاب هستند)
  const parentOf = new Array<number>(polylines.length).fill(-1);
  for (let i = 0; i < polylines.length; i++) {
    const child = polylines[i]!;
    let bestParent = -1;
    let bestArea = Infinity;
    for (let j = 0; j < polylines.length; j++) {
      if (i === j) continue;
      const cand = polylines[j]!;
      const area = cand.w * cand.h;
      if (
        area > child.w * child.h &&
        cand.minX <= child.minX + 2 &&
        cand.minY <= child.minY + 2 &&
        cand.maxX >= child.maxX - 2 &&
        cand.maxY >= child.maxY - 2 &&
        area < bestArea
      ) {
        bestArea = area;
        bestParent = j;
      }
    }
    parentOf[i] = bestParent;
  }

  const rootIndices = parentOf
    .map((p, idx) => (p === -1 ? idx : -1))
    .filter((idx) => idx !== -1);

  // گروه‌بندی ریشه‌ها بر اساس ابعاد مشابه
  const grouped = new Map<
    string,
    {
      w: number;
      h: number;
      count: number;
      primitives: GeomPrimitive[];
      hasChildren: boolean;
    }
  >();

  for (const rIdx of rootIndices) {
    const root = polylines[rIdx]!;
    const descendantIndices: number[] = [];
    const queue = [rIdx];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (let idx = 0; idx < parentOf.length; idx++) {
        if (parentOf[idx] === curr) {
          descendantIndices.push(idx);
          queue.push(idx);
        }
      }
    }
    const childrenIndices = descendantIndices;
    const hasChildren = childrenIndices.length > 0;

    // اگر ریشه چند قاب تودرتو دارد، ممکن است کادر بیرونی‌ترین قاب ۶۵mm کوچکتر از درب باشد؛ ما همان ابعاد دقیق کادر DXF را ثبت می‌کنیم
    const key = `${root.w}x${root.h}x${childrenIndices.length}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }

    const primitives: GeomPrimitive[] = [
      {
        id: `dxf-${rIdx}-outline`,
        kind: "polyline",
        layer: "OUTLINE",
        role: "cut",
        closed: true,
        points: root.points.map(([px, py]) => [
          Math.round((px - root.minX) * 10) / 10,
          Math.round((root.maxY - py) * 10) / 10,
        ]),
      },
    ];

    childrenIndices.forEach((cIdx, idx) => {
      const ch = polylines[cIdx]!;
      primitives.push({
        id: `dxf-${rIdx}-ch-${idx}`,
        kind: "polyline",
        layer: idx === 0 ? "GROOVE" : "INNER",
        role: "groove",
        closed: true,
        points: ch.points.map(([px, py]) => [
          Math.round((px - root.minX) * 10) / 10,
          Math.round((root.maxY - py) * 10) / 10,
        ]),
      });
    });

    grouped.set(key, {
      w: root.w,
      h: root.h,
      count: 1,
      primitives,
      hasChildren,
    });
  }

  const batchId = nextWorkshopBatchId();
  const parts: ImportedWorkshopPart[] = [];
  let idx = 1;
  for (const g of grouped.values()) {
    const lengthMm = Math.max(g.w, g.h);
    const widthMm = Math.min(g.w, g.h);
    const isCnc = g.hasChildren;
    const isDoor = isCnc && lengthMm >= 350 && widthMm >= 200;
    const name = `${isDoor ? "درب / نمای طرح‌دار DXF" : "قطعه برش DXF"} (${lengthMm}×${widthMm})`;

    const { route, workflowSteps, designRouteSteps } = buildProductionRouteForPart({
      isCnc,
      isDoor,
      hasMiter45: false,
      finishMode: isCnc ? "VACUUM_MEMBRANE" : "POLYURETHANE_PAINT",
      hasGlassCutout: false,
    });

    const partId = `artcam-dxf-${batchId}-${idx}`;
    const hasCncRoute = routeContainsCnc(designRouteSteps);
    const snapshot = snapshotFromImportedPart({
      id: partId,
      name,
      lengthMm,
      widthMm,
      thicknessMm: isDoor ? 18 : 16,
      material: isCnc ? "MDF خام ابزارخور ۱۸ میل" : "MDF ۱۶ میل",
      isDoor,
      isCnc,
      geometry: g.primitives,
      geometryWidthMm: g.w,
      geometryHeightMm: g.h,
      designSource: "DXF",
      templateCode: "ARTCAM-DXF",
      templateLabel: fileName.replace(/\.dxf$/i, ""),
      routeSteps: designRouteSteps,
      cncOps: hasCncRoute
        ? [
            {
              id: `${partId}-cnc-1`,
              type: "GROOVE",
              label: isDoor ? "عملیات CNC درب/نمای DXF" : "عملیات CNC نقشه DXF",
              depthMm: 0,
              depthSource: "UNSET",
              toolFamily: "",
            },
          ]
        : [],
    });

    parts.push({
      id: partId,
      baseId: partId,
      barcode: `CAD-${batchId}-${idx}`,
      name,
      count: g.count,
      quantity: g.count,
      length: lengthMm,
      width: widthMm,
      height: lengthMm,
      thickness: isDoor ? 18 : 16,
      material: isCnc ? "MDF خام ابزارخور ۱۸ میل" : "MDF ۱۶ میل",
      isDoor,
      isCnc,
      grain: "VERTICAL",
      edges: isDoor ? undefined : { top: true, bottom: true, left: false, right: false },
      designSnapshot: snapshot,
      sourceFiles: [fileName],
      roleFa: isDoor ? "درب / نمای CNC (DXF)" : "قطعه برش (DXF)",
      toolSlots: [],
      matchedBits: [],
      maxCutDepthMm: 0,
      isRevisionOrTest: false,
      productionRoute: route,
      customWorkflowSteps: workflowSteps,
      designRouteSteps,
    });
    idx++;
  }

  return {
    isBlumStandard: false,
    parts,
    warnings: parts.length === 0 ? [`هیچ کانتور بسته‌ای در فایل ${fileName} پیدا نشد.`] : [],
  };
}

/**
 * تعیین دقیق مراحل تولید کارگاه کاردو برای هر قطعه واردشده بر اساس CNC، فارسی‌بری، شیشه‌خور و نوع پوشش
 */
const STATION_META: Record<string, { workflowId: string; badge: string; kind: RouteKind }> = {
  SAW: { workflowId: "cut", badge: "۱: برش", kind: "CUT" },
  VENEER_PRESS: { workflowId: "veneer_press", badge: "۲: پرس روکش", kind: "FINISH" },
  MITER: { workflowId: "miter", badge: "۲: ۴۵°", kind: "CNC" },
  CNC: { workflowId: "cnc", badge: "۲: CNC", kind: "CNC" },
  EDGE: { workflowId: "pvc", badge: "۲: PVC", kind: "EDGE" },
  SANDING: { workflowId: "sanding_1", badge: "۳: سنباده", kind: "SAND" },
  GLUE: { workflowId: "glue", badge: "۵: چسب وکیوم", kind: "FINISH" },
  VACUUM: { workflowId: "vacuum", badge: "۵: پرس وکیوم", kind: "FINISH" },
  PAINT: { workflowId: "paint", badge: "۶: رنگ‌آمیزی", kind: "FINISH" },
  GLASS: { workflowId: "glass", badge: "۷: شیشه و آلومینیوم", kind: "GLASS" },
  ASSM: { workflowId: "assm", badge: "۷: مونتاژ", kind: "ASSEMBLY" },
  QC_PACK: { workflowId: "qc", badge: "۸: کنترل کیفیت", kind: "PACK" },
};

function routeNodeToWorkflowStep(node: WorkshopProductionStageNode): WorkflowStep {
  const meta = STATION_META[node.stationCode];
  return {
    id: meta?.workflowId ?? node.stationCode.toLowerCase(),
    stationCode: node.stationCode,
    title: node.titleFa,
    stationBadge: meta?.badge ?? node.stationCode,
    active: true,
    done: false,
    note: node.reason,
    reason: node.reason,
  };
}

function routeNodeToDesignRouteStep(
  node: WorkshopProductionStageNode,
  idx: number,
  nextCode?: string,
): RouteStep {
  const meta = STATION_META[node.stationCode];
  return {
    id: `workshop-step-${idx + 1}-${node.stationCode.toLowerCase()}`,
    kind: meta?.kind ?? "CNC",
    stationCode: node.stationCode,
    title: node.titleFa,
    required: true,
    qc: node.reason,
    ...(nextCode ? { next: nextCode } : {}),
  };
}

export function buildProductionRouteForPart(opts: {
  isCnc: boolean;
  isDoor: boolean;
  hasMiter45: boolean;
  hasGlassCutout: boolean;
  finishMode: WorkshopFinishMode;
  matchedBits?: string[];
  maxDepthMm?: number;
  thicknessMm?: number;
  hasEdges?: boolean;
  cncReasons?: string[];
}): {
  route: WorkshopProductionStageNode[];
  workflowSteps: WorkflowStep[];
  designRouteSteps: RouteStep[];
  materialName: string;
  thicknessMm: number;
} {
  const thicknessMm =
    typeof opts.thicknessMm === "number" && Number.isFinite(opts.thicknessMm) && opts.thicknessMm > 0
      ? opts.thicknessMm
      : opts.isCnc
        ? 18
        : 16;
  const thickText = `${toFa(thicknessMm)} میل`;
  const materialName =
    opts.finishMode === "VACUUM_MEMBRANE"
      ? opts.isCnc
        ? `ام‌دی‌اف خام ممبران‌پذیر ${thickText}`
        : `ام‌دی‌اف سفید ${thickText}`
      : opts.finishMode === "WOOD_VENEER"
        ? `ام‌دی‌اف روکش چوب طبیعی ${thickText}`
        : `ام‌دی‌اف خام رنگ‌پذیر ${thickText}`;

  const route: WorkshopProductionStageNode[] = [
    {
      stationCode: "SAW",
      titleFa: "۱. برش ورق خام (دورکن / پنل‌بر)",
      reason: "خردکردن شیت خام به ابعاد قواره قطعه قبل از ابزارزنی CNC",
    },
  ];

  if (opts.hasMiter45) {
    route.push({
      stationCode: "MITER",
      titleFa: "۲. فارسی‌بر ۴۵ درجه",
      reason: "برش زاویه‌دار لبه‌ها جهت مونتاژ نما و ستون فارسی",
    });
  }

  if (opts.isCnc) {
    const bitInfo = opts.matchedBits?.length ? ` (تیغ‌ها: ${opts.matchedBits.join("، ")})` : "";
    const depthInfo = opts.maxDepthMm ? ` تا عمق ${opts.maxDepthMm}mm` : "";
    const reasonsInfo = opts.cncReasons?.length ? opts.cncReasons.join(" • ") : `اجرای فایل G-Code روی صفحه${bitInfo}`;
    route.push({
      stationCode: "CNC",
      titleFa: `ماشین‌کاری CNC و ابزارزنی${depthInfo}`,
      reason: reasonsInfo,
    });
  }

  if (opts.hasEdges !== false && !opts.isCnc && opts.finishMode !== "WOOD_VENEER") {
    route.push({
      stationCode: "EDGE",
      titleFa: "نوار لبه PVC",
      reason: "نوارکاری لبه‌های برش‌خورده",
    });
  }

  if (opts.isCnc || opts.finishMode === "POLYURETHANE_PAINT" || opts.finishMode === "WOOD_VENEER") {
    route.push({
      stationCode: "SANDING",
      titleFa: "سنباده زبر و نرم (زیرکار سطح و شیار)",
      reason: "پرداخت شیارهای CNC و نرم‌کاری سطح قبل از چسب‌زنی یا رنگ",
    });
  }

  if (opts.finishMode === "VACUUM_MEMBRANE" && opts.isCnc) {
    route.push(
      {
        stationCode: "GLUE",
        titleFa: "پاشش چسب وکیوم",
        reason: "پاشش چسب وکیوم روی قطعه و داخل ابزارهای سی‌ان‌سی",
      },
      {
        stationCode: "VACUUM",
        titleFa: "پرس وکیوم و رول ممبران PVC",
        reason: "روکش‌کشی با رول عریض ممبران PVC تحت حرارت و خلأ + کسر متراژ رول",
      },
    );
  } else if (opts.finishMode === "WOOD_VENEER") {
    route.push({
      stationCode: "VENEER_PRESS",
      titleFa: "پرس روکش چوب طبیعی",
      reason: "پرس روکش روی مغزی خام (بدون نیاز به سالن رنگ)",
    });
  } else if (opts.finishMode === "POLYURETHANE_PAINT") {
    route.push({
      stationCode: "PAINT",
      titleFa: "سالن رنگ و پوشش (توزین بچ با ترازو)",
      reason: "پاشش آستر، سیلر/کیلر یا پلی‌اورتان و کسر گرمی از انبار رنگ",
    });
  }

  if (opts.hasGlassCutout) {
    route.push({
      stationCode: "GLASS",
      titleFa: "شیشه و آلومینیوم",
      reason: "آماده‌سازی و نصب شیشه روی قاب درب شیشه‌خور",
    });
  }

  if (!opts.isDoor) {
    route.push({
      stationCode: "ASSM",
      titleFa: "مونتاژ و یراق‌آلات",
      reason: "مونتاژ بدنه/تاج/ستون و نصب یراق",
    });
  }

  route.push({
    stationCode: "QC_PACK",
    titleFa: opts.hasGlassCutout ? "نصب شیشه، کنترل کیفیت و بسته‌بندی" : "کنترل کیفیت و بسته‌بندی نهایی",
    reason: "بررسی نهایی، لیبل بارکد و ورود به انبار محصول آماده",
  });

  const canonicalOrder = CANONICAL_STATION_ORDER as readonly string[];
  const dedupedRoute: WorkshopProductionStageNode[] = [];
  const seenCodes = new Set<string>();
  for (const node of route) {
    if (seenCodes.has(node.stationCode)) continue;
    seenCodes.add(node.stationCode);
    dedupedRoute.push(node);
  }
  dedupedRoute.sort((a, b) => {
    const idxA = canonicalOrder.indexOf(a.stationCode);
    const idxB = canonicalOrder.indexOf(b.stationCode);
    if (idxA === -1 && idxB === -1) return 0;
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });

  const workflowSteps = dedupedRoute.map((node) => routeNodeToWorkflowStep(node));
  const designRouteSteps = dedupedRoute.map((node, idx) =>
    routeNodeToDesignRouteStep(node, idx, dedupedRoute[idx + 1]?.stationCode),
  );

  return { route: dedupedRoute, workflowSteps, designRouteSteps, materialName, thicknessMm };
}

function matchToolSlotToBits(
  toolSlot: number,
  maxDepthMm: number,
  isMiterCorner3D: boolean,
  isRasterPocket: boolean,
  projectBits: DetectedRouterBit[],
): DetectedRouterBit | null {
  if (projectBits.length === 0) return null;
  if (isMiterCorner3D) {
    return projectBits.find((b) => b.family === "V_BIT") ?? null;
  }
  if (isRasterPocket) {
    return projectBits.find((b) => b.family === "END_MILL") ?? null;
  }
  if (toolSlot === 11) {
    return (
      projectBits.find((b) => b.family === "END_MILL") ??
      projectBits[0] ??
      null
    );
  }
  if (toolSlot === 5) {
    return (
      projectBits.find((b) => b.family === "BALL_NOSE" && (b.diameterMm ?? 0) <= 10) ??
      projectBits.find((b) => b.family === "BALL_NOSE") ??
      projectBits.find((b) => b.family === "V_BIT") ??
      null
    );
  }
  if (toolSlot === 10) {
    return (
      projectBits.find((b) => b.family === "BALL_NOSE" && (b.diameterMm ?? 0) > 10) ??
      projectBits.find((b) => b.family === "BALL_NOSE") ??
      projectBits.find((b) => b.family === "PROFILE_TT") ??
      null
    );
  }
  if (maxDepthMm <= 2.5) {
    return (
      projectBits.find((b) => b.family === "BALL_NOSE") ??
      projectBits.find((b) => b.family === "V_BIT") ??
      null
    );
  }
  return projectBits[0] ?? null;
}

function formatGCodeToolFamily(matchedBits: string[], toolSlots: number[]): string {
  if (matchedBits.length > 0) return matchedBits.join("، ");
  if (toolSlots.length > 0) return toolSlots.map((slot) => `T${slot}`).join("، ");
  return "";
}

function groupWorkshopBlanks(parsed: ReturnType<typeof parseWorkshopGCodeFile>) {
  const declaredCount = parsed.semantics.declaredQuantity ?? 1;
  if (parsed.stripBlanks) {
    return parsed.stripBlanks.map(cluster => ({ cluster, count: declaredCount }));
  }
  const groups = new Map<string, { cluster: GCodeToolpathCluster; count: number }>();
  for (const cluster of parsed.clusters) {
    const key = `${cluster.widthMm}x${cluster.heightMm}x${cluster.toolSlots.join(",")}`;
    const existing = groups.get(key);
    if (existing) existing.count++;
    else groups.set(key, { cluster, count: parsed.clusters.length === 1 ? Math.max(1, declaredCount) : 1 });
  }
  return Array.from(groups.values());
}

export function importWorkshopCustomerFiles(
  files: RawUploadFileInput[],
  finishOverride?: WorkshopFinishMode,
): WorkshopCustomerImportResult {
  const warnings: string[] = [];
  const binaryBits: DetectedRouterBit[] = [];
  let designModelCode: string | null = null;

  const firstPath = files.find((f) => f.path)?.path || "";
  const folderGuess = firstPath.includes("/") || firstPath.includes("\\")
    ? firstPath.split(/[/\\]/).slice(-2, -1)[0] || ""
    : "";
  const projectName =
    folderGuess ||
    files
      .find((f) => /\.(dxf|art)$/i.test(f.name))
      ?.name.replace(/\.(dxf|art)$/i, "") ||
    files[0]?.name.replace(/\.[^.]+$/, "") ||
    "پروژه کارگاهی مشتری";

  // ۱. ابتدا خواندن فایل‌های باینری .TPL، .ART و .TDB برای کشف تیغ‌ها و کد طرح (مثلاً DC 2061)
  for (const f of files) {
    if (/\.(tpl|art|tdb)$/i.test(f.name) && f.bytes) {
      const meta = extractArtcamBinaryMetadata(f.bytes, f.name);
      if (meta.designModelCode && !designModelCode) {
        designModelCode = meta.designModelCode;
      }
      for (const b of meta.bits) {
        if (!binaryBits.some((x) => x.code.toUpperCase() === b.code.toUpperCase())) {
          binaryBits.push(b);
        }
      }
    }
  }

  // ۲. تشخیص نوع پوشش (اگر کاربر تغییر نداده باشد، از روی نام پوشه حدس می‌زنیم)
  const inferredFinish: WorkshopFinishMode =
    finishOverride ??
    (/rukesh|rookesh/i.test(files.map((f) => f.path || f.name).join(" "))
      ? "WOOD_VENEER"
      : "VACUUM_MEMBRANE");

  const batchId = nextWorkshopBatchId();
  const gcFiles = files.filter((f) => /\.(gc|nc|tap|mmg)$/i.test(f.name) && typeof f.text === "string");
  const dxfFiles = files.filter((f) => /\.dxf$/i.test(f.name) && typeof f.text === "string");

  const parts: ImportedWorkshopPart[] = [];
  const sheetFilesSummary: WorkshopCustomerImportResult["sheetFilesSummary"] = [];
  let testOrRevisionPartsCount = 0;

  if (gcFiles.length > 0) {
    let partSeq = 1;
    const toolSlotToBitLabel = new Map<number, string>();

    for (const f of gcFiles) {
      const parsed = parseWorkshopGCodeFile(f.text!, f.name, f.path || "");
      sheetFilesSummary.push({
        fileName: f.name,
        sheetWidthMm: parsed.sheetWidthMm,
        sheetHeightMm: parsed.sheetHeightMm,
        islandsCount: parsed.clusters.length,
        repeatedGrooveCount: parsed.repeatedGrooveCount,
        unplacedGrooves: parsed.unplacedGrooves,
        toolSlots: parsed.toolSlots,
        maxDepthMm: parsed.maxDepthMm,
        isRevisionOrTest: parsed.semantics.isRevisionOrTest,
      });

      if (parsed.clusters.length === 0) {
        warnings.push(`فایل ${f.name} مسیر برش قابل استخراج نداشت.`);
        continue;
      }

      if (parsed.stripBlanks) {
        const sizes = parsed.semantics.dimensionPairs.map(d => `${d.lengthMm}×${d.widthMm}`).join("، ");
        const qty = parsed.semantics.declaredQuantity;
        const outside = parsed.unplacedGrooves?.length ?? 0;
        const quantityNote = qty == null ? "تعداد در نام فایل نیامده و برای هر اندازه ۱ منظور شده است."
          : `تعداد هر اندازه طبق نام فایل: ${qty}.`;
        const notes = [`${f.name} — ابعاد از نام فایل: ${sizes} میلی‌متر.`, quantityNote,
          "ابعاد، تعداد و جای شیارها را تأیید کنید."];
        if (parsed.repeatedGrooveCount) notes.push(`${parsed.repeatedGrooveCount} مسیر تکراری روی میز شناسایی شد.`);
        if (outside) notes.push(`محل ${outside} مسیر روی قطعه مشخص نیست؛ مختصات اصلی میز حفظ شده است.`);
        warnings.push(notes.join(" "));
      }

      for (const { cluster, count } of groupWorkshopBlanks(parsed)) {
        const lengthMm = Math.max(cluster.widthMm, cluster.heightMm);
        const widthMm = Math.min(cluster.widthMm, cluster.heightMm);

        const matchedBits: string[] = [];
        for (const slot of cluster.toolSlots) {
          const slotInfo = cluster.toolDetails?.[slot];
          const matched = matchToolSlotToBits(
            slot,
            slotInfo?.maxDepthMm ?? cluster.maxDepthMm,
            slotInfo?.hasMiterCorner3D ?? (slot === 12),
            slotInfo?.isRasterPocket ?? cluster.primitives.some((p) => p.layer === "POCKET"),
            binaryBits,
          );
          if (matched) {
            matchedBits.push(`T${slot}: ${matched.code}`);
            toolSlotToBitLabel.set(slot, matched.code);
          } else {
            matchedBits.push(`T${slot} (عمق ${slotInfo?.maxDepthMm ?? cluster.maxDepthMm}mm)`);
          }
        }

        const isCnc = Boolean(parsed.stripBlanks) || cluster.maxDepthMm > 0 || parsed.semantics.isDoor;
        const finishMode =
          parsed.semantics.finishHint === "WOOD_VENEER" && !finishOverride
            ? "WOOD_VENEER"
            : inferredFinish;

        const { route, workflowSteps, designRouteSteps, materialName, thicknessMm } = buildProductionRouteForPart({
          isCnc,
          isDoor: parsed.semantics.isDoor,
          hasMiter45: parsed.semantics.hasMiter45,
          hasGlassCutout: parsed.semantics.hasGlassCutout,
          finishMode,
          matchedBits,
          maxDepthMm: cluster.maxDepthMm,
        });

        const crossSections: CrossSectionSpec[] = [];
        if (isCnc && (!parsed.stripBlanks || cluster.toolSlots.length > 0)) {
          crossSections.push({
            kind: "GROOVE",
            title: `ابزار CNC (${matchedBits.join(" / ") || `T${cluster.toolSlots.join(",T")}`})`,
            thicknessMm,
            widthMm: parsed.stripBlanks ? undefined : 10,
            depthMm: parsed.stripBlanks ? cluster.maxDepthMm : cluster.maxDepthMm || 5.5,
          });
        }
        if (parsed.semantics.hasMiter45) {
          crossSections.push({
            kind: "MITER_EDGE",
            title: "برش فارسی ۴۵ درجه",
            thicknessMm,
            miterAngleDeg: 45,
            measureFrom: "LONG_TIP",
          });
        }

        const partId = `gc-part-${batchId}-${partSeq}`;
        const partName = `${parsed.semantics.roleFa} (${lengthMm}×${widthMm})${parsed.semantics.isRevisionOrTest ? " [تست/اصلاحی]" : ""}`;
        const hasCncRoute = routeContainsCnc(designRouteSteps);
        const hasDepth = Number.isFinite(cluster.maxDepthMm) && cluster.maxDepthMm > 0;
        const toolFamily = formatGCodeToolFamily(matchedBits, cluster.toolSlots);
        const snapshot = snapshotFromImportedPart({
          id: partId,
          name: partName,
          lengthMm,
          widthMm,
          thicknessMm,
          material: materialName,
          isDoor: parsed.semantics.isDoor,
          isCnc,
          geometry: cluster.primitives,
          geometryWidthMm: cluster.widthMm,
          geometryHeightMm: cluster.heightMm,
          designSource: "DXF",
          templateCode: designModelCode || "ARTCAM-GC",
          templateLabel: `${projectName} · ${f.name}`,
          notes: matchedBits.join(" | "),
          routeSteps: designRouteSteps,
          cncOps: hasCncRoute
            ? [
                {
                  id: `${partId}-cnc-1`,
                  label: matchedBits.length
                    ? `عملیات CNC (${matchedBits.join("، ")})`
                    : "عملیات CNC فایل G-Code",
                  depthMm: hasDepth ? cluster.maxDepthMm : 0,
                  depthSource: hasDepth ? "SOURCE_FILE" : "UNSET",
                  toolFamily,
                },
              ]
            : [],
        });

        if (snapshot && crossSections.length > 0) {
          snapshot.geometry.crossSections = crossSections;
        }

        if (parsed.semantics.isRevisionOrTest) {
          testOrRevisionPartsCount += count;
        }

        parts.push({
          id: partId,
          baseId: partId,
          barcode: `GC-${batchId}-${partSeq}`,
          name: partName,
          count,
          quantity: count,
          length: lengthMm,
          width: widthMm,
          height: lengthMm,
          thickness: thicknessMm,
          material: materialName,
          isDoor: parsed.semantics.isDoor,
          isCnc,
          grain: "VERTICAL",
          designSnapshot: snapshot,
          notes: `${f.name} • ${matchedBits.join("، ")} • عمق ${cluster.maxDepthMm}mm`,
          sourceFiles: [f.name],
          roleFa: parsed.semantics.roleFa,
          toolSlots: cluster.toolSlots,
          matchedBits,
          maxCutDepthMm: cluster.maxDepthMm,
          isRevisionOrTest: parsed.semantics.isRevisionOrTest,
          productionRoute: route,
          customWorkflowSteps: workflowSteps,
          designRouteSteps,
        });
        partSeq++;
      }
    }

    // اضافه کردن متادیتای شماره ابزار برای تیغ‌های کشف‌شده
    for (const bit of binaryBits) {
      for (const [slot, code] of toolSlotToBitLabel.entries()) {
        if (code === bit.code && bit.toolSlot == null) {
          bit.toolSlot = slot;
        }
      }
    }
  } else if (dxfFiles.length > 0) {
    // اگر فقط DXF آورده شده بود، اول بررسی می‌کنیم بلوم استاندارد است یا ArtCAM سلسله‌مراتبی
    for (const df of dxfFiles) {
      const hierarchical = parseArtcamHierarchicalDxf(df.text!, df.name);
      if (hierarchical.isBlumStandard) {
        const blum = parseBlumDxf(df.text!, df.name);
        warnings.push(...blum.warnings);
        blum.parts.forEach((bp, idx) => {
          const isCnc = Boolean(bp.isCnc);
          const isDoor = Boolean(bp.isDoor);
          const hasEdges = hasAnyEdgeBanding(bp);
          const dxfSteps = bp.customWorkflowSteps;
          let route: WorkshopProductionStageNode[];
          let workflowSteps: WorkflowStep[];
          let designRouteSteps: RouteStep[];

          if (Array.isArray(dxfSteps) && dxfSteps.length > 0) {
            route = dxfSteps.map((step) => ({
              stationCode: step.stationCode,
              titleFa: step.title,
              reason: step.reason || step.note || step.title,
            }));
            workflowSteps = dxfSteps.map((step) => ({ ...step }));
            designRouteSteps = route.map((node, stepIdx) =>
              routeNodeToDesignRouteStep(node, stepIdx, route[stepIdx + 1]?.stationCode),
            );
          } else {
            const built = buildProductionRouteForPart({
              isCnc,
              isDoor,
              hasMiter45: false,
              hasGlassCutout: false,
              finishMode: isCnc ? inferredFinish : "POLYURETHANE_PAINT",
              thicknessMm: bp.thickness,
              hasEdges,
              cncReasons: bp.cncReasons,
            });
            route = built.route;
            workflowSteps = built.workflowSteps;
            designRouteSteps = built.designRouteSteps;
          }

          const syncedSnapshot = bp.designSnapshot
            ? attachRouteStepsToSnapshot(
                bp.designSnapshot,
                designRouteSteps,
                isDoor ? "FRONT" : "CARCASS",
              )
            : bp.designSnapshot;
          parts.push({
            ...bp,
            designSnapshot: syncedSnapshot,
            sourceFiles: [df.name],
            roleFa: isDoor ? "درب (Blum DXF)" : "قطعه یونیت (Blum DXF)",
            toolSlots: [],
            matchedBits: [],
            maxCutDepthMm: 0,
            isRevisionOrTest: false,
            productionRoute: route,
            customWorkflowSteps: workflowSteps,
            designRouteSteps,
          });
          if (idx === 0) {
            sheetFilesSummary.push({
              fileName: df.name,
              islandsCount: blum.parts.length,
              toolSlots: [],
              maxDepthMm: 0,
              isRevisionOrTest: false,
            });
          }
        });
      } else {
        parts.push(...hierarchical.parts);
        warnings.push(...hierarchical.warnings);
        sheetFilesSummary.push({
          fileName: df.name,
          islandsCount: hierarchical.parts.length,
          toolSlots: [],
          maxDepthMm: 0,
          isRevisionOrTest: false,
        });
      }
    }
  }

  return {
    projectName,
    designModelCode,
    finishMode: inferredFinish,
    detectedBits: binaryBits,
    parts,
    testOrRevisionPartsCount,
    totalPartsCount: parts.reduce((sum, p) => sum + (p.count || 1), 0),
    warnings,
    sheetFilesSummary,
  };
}
