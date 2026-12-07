/**
 * ماژول تحلیل و استخراج اطلاعات قطعات، سوراخ‌کاری‌ها و لایه‌ها از فایل‌های DXF خروجی تست بلوم و نرم‌افزارهای CAD
 * Blum / AutoCAD / Cabinet CAD DXF Importer for Kardo AI
 */

import { getMaterialById } from "./materials";
import type { RawPartItem } from "./edge-deduction";
import { snapshotFromImportedPart } from "@/lib/design-library/imported";
import type { GeomPrimitive } from "@/lib/design-library/types";

export interface DxfEntity {
  type: string;
  layer: string;
  points?: Array<{ x: number; y: number }>;
  center?: { x: number; y: number };
  radius?: number;
  text?: string;
  width?: number;
  height?: number;
}

export interface ParsedDxfCabinet {
  projectName?: string;
  sourceFile?: string;
  parts: RawPartItem[];
  totalPartsCount: number;
  hasCncOperations: boolean;
  warnings: string[];
}

/**
 * نمونه استاندارد فایل DXF تست بلوم برای تست فوری در صورت عدم وجود فایل در سیستم کاربر
 */
export function getBlumSampleDxfContent(): string {
  return `0
SECTION
2
HEADER
999
KARDO / BLUM TEST CABINET PROJECT
999
PROJECT: کابینت زمینی دو درب تست بلوم
0
ENDSEC
0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
0.0
10
720.0
20
0.0
10
720.0
20
560.0
10
0.0
20
560.0
0
TEXT
8
LABEL
10
100.0
20
100.0
1
دیواره راست یونیت (Side Right) - MDF سفید ۱۶ میل
0
CIRCLE
8
DRILL_HINGE
10
100.0
20
37.0
40
17.5
0
CIRCLE
8
DRILL_HINGE
10
620.0
20
37.0
40
17.5
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
800.0
20
0.0
10
1520.0
20
0.0
10
1520.0
20
560.0
10
800.0
20
560.0
0
TEXT
8
LABEL
10
900.0
20
100.0
1
دیواره چپ یونیت (Side Left) - MDF سفید ۱۶ میل
0
CIRCLE
8
DRILL_HINGE
10
900.0
20
37.0
40
17.5
0
CIRCLE
8
DRILL_HINGE
10
1420.0
20
37.0
40
17.5
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
700.0
10
868.0
20
700.0
10
868.0
20
1260.0
10
0.0
20
1260.0
0
TEXT
8
LABEL
10
100.0
20
800.0
1
کف یونیت (Bottom Panel) - MDF سفید ۱۶ میل
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
1400.0
10
868.0
20
1400.0
10
868.0
20
1500.0
10
0.0
20
1500.0
0
TEXT
8
LABEL
10
100.0
20
1430.0
1
قید بالای جلو (Front Rail) - MDF سفید ۱۶ میل
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
1600.0
10
868.0
20
1600.0
10
868.0
20
1700.0
10
0.0
20
1700.0
0
TEXT
8
LABEL
10
100.0
20
1630.0
1
قید بالای عقب (Back Rail) - MDF سفید ۱۶ میل
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
1800.0
10
716.0
20
1800.0
10
716.0
20
2246.0
10
0.0
20
2246.0
0
TEXT
8
LABEL
10
100.0
20
1900.0
1
درب چپ یونیت (Door Left) - هایگلاس سفید ۱۶ میل
0
CIRCLE
8
DRILL_HINGE
10
100.0
20
1821.5
40
17.5
0
CIRCLE
8
DRILL_HINGE
10
616.0
20
1821.5
40
17.5
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
800.0
20
1800.0
10
1516.0
20
1800.0
10
1516.0
20
2246.0
10
800.0
20
2246.0
0
TEXT
8
LABEL
10
900.0
20
1900.0
1
درب راست یونیت (Door Right) - هایگلاس سفید ۱۶ میل
0
CIRCLE
8
DRILL_HINGE
10
900.0
20
1821.5
40
17.5
0
CIRCLE
8
DRILL_HINGE
10
1416.0
20
1821.5
40
17.5
0
ENDSEC
0
EOF`;
}

/**
 * پارس مقدماتی جفت‌های کُد و مقدار در فایل متنی DXF
 */
export function parseDxfGroupCodes(content: string): Array<{ code: number; value: string }> {
  const lines = content.split(/\r?\n/);
  const groups: Array<{ code: number; value: string }> = [];

  for (let i = 0; i < lines.length - 1; i += 2) {
    const codeStr = lines[i]?.trim();
    const val = lines[i + 1]?.trim() ?? "";
    if (codeStr === "" && val === "") continue;

    const code = parseInt(codeStr, 10);
    if (!isNaN(code)) {
      groups.push({ code, value: val });
    }
  }

  return groups;
}

interface RawPartBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  name?: string;
  material?: string;
  thickness?: number;
  circles: Array<{ x: number; y: number; r: number; layer: string }>;
  lines: Array<{ x1: number; y1: number; x2: number; y2: number; layer: string }>;
  /** کانتور واقعی قطعه به ترتیب اتصال اضلاع (نه پیمایش DFS نامرتب). */
  contour?: Array<{ x: number; y: number }>;
  contourClosed?: boolean;
  isDoor?: boolean;
}

const CONTOUR_TOLERANCE_MM = 0.01;

function sameContourPoint(
  a: { x: number; y: number },
  b: { x: number; y: number },
  tolerance = CONTOUR_TOLERANCE_MM,
): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}

/**
 * Traces LINE entities into closed contours by following the actual connectivity
 * of the drawing. The traversal keeps the segment order from the file (and
 * reverses individual segments when needed) instead of collecting points with an
 * unordered DFS, so the resulting polyline follows the real cut path.
 */
function traceClosedLineContours(
  lines: Array<{ x1: number; y1: number; x2: number; y2: number; layer: string }>,
): { contours: Array<{ points: Array<{ x: number; y: number }> }>; hasInvalid: boolean } {
  const segments = lines.map((line) => ({
    a: { x: line.x1, y: line.y1 },
    b: { x: line.x2, y: line.y2 },
    used: false,
  }));
  const contours: Array<{ points: Array<{ x: number; y: number }> }> = [];
  let hasInvalid = false;

  for (let start = 0; start < segments.length; start++) {
    if (segments[start].used) continue;

    const points: Array<{ x: number; y: number }> = [segments[start].a, segments[start].b];
    segments[start].used = true;
    let closed = sameContourPoint(segments[start].a, segments[start].b);

    while (!closed) {
      const tail = points[points.length - 1];
      let nextIndex = -1;
      let nextPoint: { x: number; y: number } | null = null;

      for (let index = 0; index < segments.length; index++) {
        if (segments[index].used) continue;
        const candidate = segments[index];
        if (sameContourPoint(candidate.a, tail)) {
          nextIndex = index;
          nextPoint = candidate.b;
          break;
        }
        if (sameContourPoint(candidate.b, tail)) {
          nextIndex = index;
          nextPoint = candidate.a;
          break;
        }
      }

      if (nextIndex === -1) break;

      segments[nextIndex].used = true;
      points.push(nextPoint!);
      if (points.length >= 4 && sameContourPoint(points[0], points[points.length - 1])) {
        closed = true;
      }
    }

    if (!closed) {
      hasInvalid = true;
      continue;
    }

    // حذف رأس تکراری پایانی؛ ترتیب بقیهٔ رأس‌ها همان ترتیب واقعی مسیر است.
    points.pop();
    if (points.length < 3) {
      hasInvalid = true;
      continue;
    }
    contours.push({ points });
  }

  return { contours, hasInvalid };
}

/**
 * پارس فایل DXF تست بلوم و تبدیل به اقلام استاندارد کاردو (RawPartItem[])
 */
export function parseBlumDxf(content: string, fileName = "blum-export.dxf"): ParsedDxfCabinet {
  const warnings: string[] = [];
  const groups = parseDxfGroupCodes(content);

  let projectName = fileName.replace(/\.dxf$/i, "");
  // استخراج کامنت‌های هدر در صورت وجود
  for (let i = 0; i < Math.min(groups.length, 50); i++) {
    if (groups[i].code === 999 && groups[i].value.includes("PROJECT:")) {
      projectName = groups[i].value.replace(/^.*PROJECT:\s*/i, "").trim();
      break;
    }
  }

  const polylines: Array<{
    layer: string;
    points: Array<{ x: number; y: number }>;
    closed?: boolean;
  }> = [];

  const circles: Array<{ x: number; y: number; r: number; layer: string }> = [];
  const texts: Array<{ x: number; y: number; text: string; layer: string }> = [];
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number; layer: string }> = [];

  let inEntities = false;
  let currentEntity: string | null = null;
  let currentLayer = "0";

  let tempPoints: Array<{ x: number; y: number }> = [];
  let tempX: number | null = null;
  let tempY: number | null = null;
  let tempX2: number | null = null;
  let tempY2: number | null = null;
  let tempRadius: number | null = null;
  let tempText: string | null = null;
  let tempClosed: boolean | undefined;

  function commitEntity() {
    if (!currentEntity) return;

    if (currentEntity === "LWPOLYLINE" || currentEntity === "POLYLINE") {
      if (tempPoints.length >= 2) {
        polylines.push({ layer: currentLayer, points: [...tempPoints], closed: tempClosed });
      }
    } else if (currentEntity === "CIRCLE") {
      if (tempX != null && tempY != null && tempRadius != null && tempRadius > 0) {
        circles.push({ x: tempX, y: tempY, r: tempRadius, layer: currentLayer });
      }
    } else if (currentEntity === "TEXT" || currentEntity === "MTEXT") {
      if (tempText && tempX != null && tempY != null) {
        texts.push({ x: tempX, y: tempY, text: tempText, layer: currentLayer });
      }
    } else if (currentEntity === "LINE") {
      if (tempX != null && tempY != null && tempX2 != null && tempY2 != null) {
        lines.push({ x1: tempX, y1: tempY, x2: tempX2, y2: tempY2, layer: currentLayer });
      }
    }

    tempPoints = [];
    tempX = null;
    tempY = null;
    tempX2 = null;
    tempY2 = null;
    tempRadius = null;
    tempText = null;
    tempClosed = undefined;
  }

  for (let i = 0; i < groups.length; i++) {
    const { code, value } = groups[i];

    if (code === 0 && value === "SECTION") {
      if (groups[i + 1]?.code === 2 && groups[i + 1]?.value === "ENTITIES") {
        inEntities = true;
      }
      continue;
    }

    if (code === 0 && value === "ENDSEC") {
      commitEntity();
      inEntities = false;
      continue;
    }

    if (!inEntities) continue;

    if (code === 0) {
      commitEntity();
      currentEntity = value;
      currentLayer = "0";
      continue;
    }

    if (code === 8) {
      currentLayer = value;
      continue;
    }

    if (currentEntity === "LWPOLYLINE" || currentEntity === "POLYLINE") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) {
        tempY = parseFloat(value);
        if (tempX != null && !isNaN(tempX) && !isNaN(tempY)) {
          tempPoints.push({ x: tempX, y: tempY });
          tempX = null;
          tempY = null;
        }
      }
      if (code === 70) tempClosed = (parseInt(value, 10) & 1) === 1;
    } else if (currentEntity === "CIRCLE") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
      if (code === 40) tempRadius = parseFloat(value);
    } else if (currentEntity === "TEXT" || currentEntity === "MTEXT") {
      if (code === 1) tempText = value;
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
    } else if (currentEntity === "LINE") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
      if (code === 11) tempX2 = parseFloat(value);
      if (code === 21) tempY2 = parseFloat(value);
    }
  }
  commitEntity();

  // تفکیک و گروه‌بندی قطعات بر اساس محدوده‌های بستهٔ پلی‌لاین‌ها
  const partBounds: RawPartBounds[] = [];

  const outlines = lines.filter(line => line.layer.toUpperCase() === "CUT_OUTER");
  const nested = outlines.length > 0;
  if (nested) {
    // Trace closed cutting contours by following the real connected order of
    // segments (not an unordered DFS that scrambles the cut path).
    const traced = traceClosedLineContours(outlines);
    for (const contour of traced.contours) {
      polylines.push({ layer: "CUT_OUTER", points: contour.points, closed: true });
    }
    if (traced.hasInvalid) warnings.push("مسیر برش باز یا دارای انشعاب است.");
  }

  for (const pl of polylines) {
    if (nested && pl.layer.toUpperCase() !== "CUT_OUTER") continue;
    if (pl.points.length < 3) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const p of pl.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    const w = Math.round(maxX - minX);
    const h = Math.round(maxY - minY);

    // حداقل ابعاد یک قطعه واقعی کابینت (بزرگتر از ۵۰ میلی‌متر)
    if (nested ? w <= 0 || h <= 0 : w < 50 || h < 50) continue;

    partBounds.push({
      minX,
      minY,
      maxX,
      maxY,
      circles: [],
      lines: [],
      contour: pl.points,
      contourClosed: pl.closed !== false,
    });
  }

  // اگر هیچ پلی‌لاینی پیدا نشد (مثلاً فایل تک‌قطعه که فقط با خطوط LINE رسم شده)
  if (!nested && partBounds.length === 0 && lines.length >= 4) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const l of lines) {
      minX = Math.min(minX, l.x1, l.x2);
      minY = Math.min(minY, l.y1, l.y2);
      maxX = Math.max(maxX, l.x1, l.x2);
      maxY = Math.max(maxY, l.y1, l.y2);
    }

    const w = Math.round(maxX - minX);
    const h = Math.round(maxY - minY);

    // اگر همهٔ خطوط یک حلقهٔ بستهٔ واحد بسازند، همان کانتور واقعی را نگه می‌داریم.
    const traced = traceClosedLineContours(lines);
    const singleContour = traced.contours.length === 1 && !traced.hasInvalid ? traced.contours[0] : null;

    if (w >= 50 && h >= 50) {
      partBounds.push({
        minX,
        minY,
        maxX,
        maxY,
        circles: [],
        lines: [...lines],
        ...(singleContour ? { contour: singleContour.points, contourClosed: true } : {}),
      });
    }
    if (traced.hasInvalid) warnings.push("مسیر برش باز یا دارای انشعاب است.");
  }

  // انتساب دایره‌ها (سوراخ‌های کاسه لولا، سوراخ طبقه، الیت) به هر قطعه
  for (const c of circles) {
    for (const pb of partBounds) {
      if (c.x >= pb.minX - 5 && c.x <= pb.maxX + 5 && c.y >= pb.minY - 5 && c.y <= pb.maxY + 5) {
        pb.circles.push(c);
        break;
      }
    }
  }

  // انتساب متن‌ها (نام قطعه و متریال) به هر قطعه
  for (const t of texts) {
    if (nested && t.layer !== "PART_LABELS") continue;
    const margin = nested ? 0 : 20;
    for (const pb of partBounds) {
      // اگر متن داخل یا بسیار نزدیک به قطعه بود
      if (t.x >= pb.minX - margin && t.x <= pb.maxX + margin && t.y >= pb.minY - margin && t.y <= pb.maxY + margin) {
        if (!pb.name) {
          pb.name = t.text.trim();
        } else {
          pb.name += " - " + t.text.trim();
        }
      }
    }
  }

  const parts: RawPartItem[] = [];
  let partIndex = 1;

  for (const pb of partBounds) {
    const rawW = Math.round(pb.maxX - pb.minX);
    const rawH = Math.round(pb.maxY - pb.minY);

    const length = Math.max(rawW, rawH);
    const width = Math.min(rawW, rawH);

    // تشخیص نام و نوع قطعه
    let name = pb.name || `قطعه ${partIndex}`;
    // حذف کاراکترهای اضافه
    name = name.replace(/[\\/]/g, " ").trim();

    const isDoor =
      !name.includes("قید") &&
      !name.toLowerCase().includes("rail") &&
      (name.includes("درب") ||
        name.toLowerCase().includes("door") ||
        name.includes("نما") ||
        name.toLowerCase().includes("front"));

    // تشخیص وجود عملیات CNC: سوراخ لولا (شعاع ۱۶ تا ۱۹ میل)، سوراخ الیت، یا لایه‌های DRILL/CNC
    const hasHingeBore = pb.circles.some((c) => c.r >= 15 && c.r <= 20);
    const isCnc = isDoor || hasHingeBore || pb.circles.length > 0;

    // تشخیص متریال از نام
    let material = "MDF سفید ۱۶ میل";
    let materialId = "white_16";

    if (name.includes("هایگلاس") || name.toLowerCase().includes("high_gloss")) {
      material = "هایگلاس سفید ۱۶ میل";
      materialId = "high_gloss_16";
    } else if (name.includes("گردو") || name.toLowerCase().includes("walnut")) {
      material = "ام‌دی‌اف گردویی ۱۶ میل";
      materialId = "walnut_16";
    } else if (name.includes("خام") || name.toLowerCase().includes("raw")) {
      material = "ام‌دی‌اف خام ممبران ۱۶ میل";
      materialId = "raw_mdf_16";
    } else if (name.includes("فیبر") || width <= 4 || length <= 4) {
      material = "فیبر پشت‌بند ۳ میل";
      materialId = "fiber_3";
    }

    // استخراج نوار لبه PVC: برای درب‌ها هر ۴ لبه، برای طبقه و بدنه لبه‌های نما
    const edges = isDoor
      ? { top: true, bottom: true, left: true, right: true }
      : name.includes("طبقه")
      ? { top: true, bottom: false, left: false, right: false }
      : { top: true, bottom: true, left: false, right: false };

    const thickness = getMaterialById(materialId).thickness;
    const notes = hasHingeBore
      ? `دارای ${pb.circles.length} سوراخ‌کاری CNC (شامل کاسه لولا ۳۵mm)`
      : isCnc
      ? "نیازمند ابزارزنی CNC"
      : undefined;

    // هندسهٔ واقعی فایل: کانتور بسته را به مختصات محلی قطعه منتقل می‌کنیم و
    // ترتیب رأس‌ها را همان‌طور که از مسیر برش خوانده شده نگه می‌داریم.
    const contourPoints: Array<[number, number]> | undefined =
      pb.contour && pb.contour.length >= 3 && pb.contourClosed !== false
        ? pb.contour.map(
            (point) =>
              [
                Math.round((point.x - pb.minX) * 100) / 100,
                Math.round((point.y - pb.minY) * 100) / 100,
              ] as [number, number],
          )
        : undefined;
    const geometry: GeomPrimitive[] | undefined = contourPoints
      ? [
          {
            id: `dxf-${partIndex}-outline`,
            kind: "polyline",
            layer: "OUTLINE",
            role: "cut",
            points: contourPoints,
            closed: true,
          },
        ]
      : undefined;

    const designSnapshot =
      snapshotFromImportedPart({
        id: `dxf-${partIndex}`,
        name,
        lengthMm: length,
        widthMm: width,
        thicknessMm: thickness,
        material,
        materialId,
        isDoor,
        isCnc,
        edges,
        geometry,
        geometryWidthMm: contourPoints ? rawW : undefined,
        geometryHeightMm: contourPoints ? rawH : undefined,
        designSource: "DXF",
        allowOutlineFallback: false,
        notes,
      }) ?? undefined;

    parts.push({
      id: `dxf-${partIndex}`,
      baseId: `dxf-${partIndex}`,
      name,
      count: 1,
      quantity: 1,
      length,
      height: length,
      width,
      thickness,
      material,
      materialId,
      isDoor,
      isCnc,
      allowRotation: !name.includes("گردو") && !name.includes("طرح‌دار"),
      edges,
      barcode: `DXF-${partIndex}`,
      notes,
      designSnapshot,
    });

    partIndex++;
  }

  if (parts.length === 0) {
    warnings.push("هیچ قطعه معتبری در فایل DXF شناسایی نشد. لطفاً از بسته بودن خطوط مطمئن شوید.");
  }

  const hasCncOperations = parts.some((p) => p.isCnc);

  return {
    projectName,
    sourceFile: fileName,
    parts,
    totalPartsCount: parts.length,
    hasCncOperations,
    warnings,
  };
}
