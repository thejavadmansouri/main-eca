/**
 * ماژول تحلیل و استخراج اطلاعات قطعات، سوراخ‌کاری‌ها و لایه‌ها از فایل‌های DXF خروجی تست بلوم و نرم‌افزارهای CAD
 * Blum / AutoCAD / Cabinet CAD DXF Importer for Kardo AI
 */

import { getMaterialById } from "./materials";
import type { RawPartItem } from "./edge-deduction";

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
  isDoor?: boolean;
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

  function commitEntity() {
    if (!currentEntity) return;

    if (currentEntity === "LWPOLYLINE" || currentEntity === "POLYLINE") {
      if (tempPoints.length >= 2) {
        polylines.push({ layer: currentLayer, points: [...tempPoints] });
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
    // Trace closed cutting contours independently of entity order or direction.
    const vertices = new Map<string, number[]>();
    const key = (x: number, y: number) => x + "," + y;
    outlines.forEach((line, index) => {
      for (const point of [key(line.x1, line.y1), key(line.x2, line.y2)]) {
        const adjacent = vertices.get(point) ?? [];
        adjacent.push(index);
        vertices.set(point, adjacent);
      }
    });
    const visited = new Set<number>();
    outlines.forEach((_, start) => {
      if (visited.has(start)) return;
      const pending = [start];
      const points: { x: number; y: number }[] = [];
      let closed = true;
      while (pending.length) {
        const index = pending.pop()!;
        if (visited.has(index)) continue;
        visited.add(index);
        const line = outlines[index];
        for (const [x, y] of [[line.x1, line.y1], [line.x2, line.y2]]) {
          points.push({ x, y });
          const adjacent = vertices.get(key(x, y))!;
          if (adjacent.length !== 2) closed = false;
          for (const next of adjacent) if (!visited.has(next)) pending.push(next);
        }
      }
      if (closed) polylines.push({ layer: "CUT_OUTER", points });
      else warnings.push("مسیر برش باز یا دارای انشعاب است.");
    });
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

    if (w >= 50 && h >= 50) {
      partBounds.push({
        minX,
        minY,
        maxX,
        maxY,
        circles: [],
        lines: [...lines],
      });
    }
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

    parts.push({
      id: `dxf-${partIndex}`,
      baseId: `dxf-${partIndex}`,
      name,
      count: 1,
      quantity: 1,
      length,
      height: length,
      width,
      thickness: getMaterialById(materialId).thickness,
      material,
      materialId,
      isDoor,
      isCnc,
      allowRotation: !name.includes("گردو") && !name.includes("طرح‌دار"),
      edges,
      barcode: `DXF-${partIndex}`,
      notes: hasHingeBore
        ? `دارای ${pb.circles.length} سوراخ‌کاری CNC (شامل کاسه لولا ۳۵mm)`
        : isCnc
        ? "نیازمند ابزارزنی CNC"
        : undefined,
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
