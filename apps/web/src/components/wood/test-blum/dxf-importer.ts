/**
 * ماژول تحلیل و استخراج اطلاعات قطعات، سوراخ‌کاری‌ها و لایه‌ها از فایل‌های DXF خروجی تست بلوم و نرم‌افزارهای CAD
 * Blum / AutoCAD / Cabinet CAD DXF Importer for Kardo AI
 */

import { getMaterialById } from "./materials";
import type { RawPartItem } from "./edge-deduction";
import {
  snapshotFromImportedPart,
  workflowStepsToRouteSteps,
  type ImportedCncOpSpec,
} from "@/lib/design-library/imported";
import type { GeomPrimitive } from "@/lib/design-library/types";
import type { WorkflowStep } from "./workflow-generator";
import {
  analyzePieceCncRequirement,
  getStationShortLabelFa,
  isPolylineNonRectangular,
  resolvePieceRoute,
} from "@/lib/piece-routing";

let dxfBatchCounter = 0;

function nextDxfBatchId(): string {
  dxfBatchCounter += 1;
  return `${Date.now().toString(36)}-${dxfBatchCounter}`;
}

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
KARDO CABINET PROJECT
999
PROJECT: کابینت زمینی دو درب کاردو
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
  arcs: Array<{
    cx: number;
    cy: number;
    r: number;
    startAngle: number;
    endAngle: number;
    layer: string;
  }>;
  lines: Array<{ x1: number; y1: number; x2: number; y2: number; layer: string }>;
  innerPolylines: Array<{
    points: Array<{ x: number; y: number }>;
    layer: string;
    hasBulge?: boolean;
  }>;
  openGrooves: Array<{
    points: Array<{ x: number; y: number }>;
    layer: string;
  }>;
  /** کانتور واقعی قطعه به ترتیب اتصال اضلاع (نه پیمایش DFS نامرتب). */
  contour?: Array<{ x: number; y: number }>;
  contourClosed?: boolean;
  hasBulge?: boolean;
  isDoor?: boolean;
}

const DXF_WORKFLOW_META: Record<string, { id: string; badge: string; title: string; note: string }> = {
  SAW: { id: "cut", badge: "۱: برش", title: "برش ورق (دورکن / پنل‌بر)", note: "برش دقیق ابعاد قطعه" },
  EDGE: { id: "pvc", badge: "۲: نوار", title: "نوار لبه PVC", note: "نوارکاری لبه‌های نما" },
  CNC: { id: "cnc", badge: "۳: CNC", title: "ماشین‌کاری CNC", note: "عملیات CNC تشخیص‌داده‌شده از نقشه DXF" },
  ASSM: { id: "assm", badge: "۴: مونتاژ", title: "مونتاژ یونیت و یراق", note: "مونتاژ و نصب یراق‌آلات" },
  QC_PACK: { id: "qc", badge: "۵: کنترل کیفیت", title: "کنترل کیفیت و بسته‌بندی", note: "بازرسی ابعادی و بسته‌بندی" },
};

function buildWorkflowStepsFromRouteCodes(
  routeCodes: string[],
  cncReasons: string[],
): WorkflowStep[] {
  return routeCodes.map((code) => {
    const meta = DXF_WORKFLOW_META[code];
    const reasonText =
      code === "CNC" && cncReasons.length > 0
        ? cncReasons.join(" • ")
        : meta?.note ?? getStationShortLabelFa(code);
    return {
      id: meta?.id ?? code.toLowerCase(),
      stationCode: code,
      title: meta?.title ?? getStationShortLabelFa(code),
      stationBadge: meta?.badge ?? getStationShortLabelFa(code),
      active: true,
      done: false,
      note: reasonText,
      reason: reasonText,
    };
  });
}

function isPointOnOuterBoundary(
  x: number,
  y: number,
  pb: { minX: number; minY: number; maxX: number; maxY: number },
  tol = 0.5,
): boolean {
  return (
    Math.abs(x - pb.minX) <= tol ||
    Math.abs(x - pb.maxX) <= tol ||
    Math.abs(y - pb.minY) <= tol ||
    Math.abs(y - pb.maxY) <= tol
  );
}

function isLineSegmentOnOuterBorder(
  line: { x1: number; y1: number; x2: number; y2: number },
  pb: { minX: number; minY: number; maxX: number; maxY: number },
  tol = 0.5,
): boolean {
  const onLeft = Math.abs(line.x1 - pb.minX) <= tol && Math.abs(line.x2 - pb.minX) <= tol;
  const onRight = Math.abs(line.x1 - pb.maxX) <= tol && Math.abs(line.x2 - pb.maxX) <= tol;
  const onBottom = Math.abs(line.y1 - pb.minY) <= tol && Math.abs(line.y2 - pb.minY) <= tol;
  const onTop = Math.abs(line.y1 - pb.maxY) <= tol && Math.abs(line.y2 - pb.maxY) <= tol;
  return onLeft || onRight || onBottom || onTop;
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
    hasBulge?: boolean;
  }> = [];

  const circles: Array<{ x: number; y: number; r: number; layer: string }> = [];
  const arcs: Array<{
    cx: number;
    cy: number;
    r: number;
    startAngle: number;
    endAngle: number;
    layer: string;
  }> = [];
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
  let tempStartAngle: number | null = null;
  let tempEndAngle: number | null = null;
  let tempText: string | null = null;
  let tempClosed: boolean | undefined;
  let tempHasBulge = false;

  let activePolyline: {
    layer: string;
    closed?: boolean;
    hasBulge: boolean;
    headerPoints: Array<{ x: number; y: number }>;
    vertices: Array<{ x: number; y: number }>;
    hasVertices: boolean;
    inVertex: boolean;
  } | null = null;

  function flushActivePolyline() {
    if (!activePolyline) return;
    if (activePolyline.inVertex && tempX != null && tempY != null && !isNaN(tempX) && !isNaN(tempY)) {
      activePolyline.vertices.push({ x: tempX, y: tempY });
    }
    const rawPts = activePolyline.hasVertices ? activePolyline.vertices : activePolyline.headerPoints;
    const pts = [...rawPts];
    const closedByLoop = pts.length >= 4 && sameContourPoint(pts[0], pts[pts.length - 1]);
    if (closedByLoop) {
      pts.pop();
    }
    if (pts.length >= 2) {
      polylines.push({
        layer: activePolyline.layer,
        points: pts,
        closed: activePolyline.closed === true || closedByLoop ? true : activePolyline.closed,
        hasBulge: activePolyline.hasBulge,
      });
    }
    activePolyline = null;
    tempX = null;
    tempY = null;
  }

  function commitEntity() {
    if (!currentEntity) return;

    if (currentEntity === "LWPOLYLINE") {
      if (tempPoints.length >= 2) {
        const pts = [...tempPoints];
        const closedByLoop = pts.length >= 4 && sameContourPoint(pts[0], pts[pts.length - 1]);
        if (closedByLoop) {
          pts.pop();
        }
        polylines.push({
          layer: currentLayer,
          points: pts,
          closed: tempClosed === true || closedByLoop ? true : tempClosed,
          hasBulge: tempHasBulge,
        });
      }
    } else if (currentEntity === "CIRCLE") {
      if (tempX != null && tempY != null && tempRadius != null && tempRadius > 0) {
        circles.push({ x: tempX, y: tempY, r: tempRadius, layer: currentLayer });
      }
    } else if (currentEntity === "ARC") {
      if (tempX != null && tempY != null && tempRadius != null && tempRadius > 0) {
        arcs.push({
          cx: tempX,
          cy: tempY,
          r: tempRadius,
          startAngle: tempStartAngle ?? 0,
          endAngle: tempEndAngle ?? 180,
          layer: currentLayer,
        });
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
    tempStartAngle = null;
    tempEndAngle = null;
    tempText = null;
    tempClosed = undefined;
    tempHasBulge = false;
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
      flushActivePolyline();
      commitEntity();
      inEntities = false;
      currentEntity = null;
      continue;
    }

    if (!inEntities) continue;

    if (code === 0) {
      if (activePolyline) {
        if (value === "VERTEX") {
          if (activePolyline.inVertex && tempX != null && tempY != null && !isNaN(tempX) && !isNaN(tempY)) {
            activePolyline.vertices.push({ x: tempX, y: tempY });
          } else if (currentEntity === "POLYLINE" && tempX != null && tempY != null && !isNaN(tempX) && !isNaN(tempY)) {
            activePolyline.headerPoints.push({ x: tempX, y: tempY });
          }
          tempX = null;
          tempY = null;
          currentEntity = "VERTEX";
          activePolyline.inVertex = true;
          activePolyline.hasVertices = true;
          continue;
        }
        if (value === "SEQEND") {
          flushActivePolyline();
          currentEntity = null;
          currentLayer = "0";
          continue;
        }
        flushActivePolyline();
      }

      commitEntity();
      currentEntity = value;
      currentLayer = "0";
      if (value === "POLYLINE") {
        activePolyline = {
          layer: "0",
          closed: undefined,
          hasBulge: false,
          headerPoints: [],
          vertices: [],
          hasVertices: false,
          inVertex: false,
        };
      }
      continue;
    }

    if (activePolyline && activePolyline.inVertex) {
      if (code === 8 && activePolyline.layer === "0") activePolyline.layer = value;
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
      if (code === 42 && Math.abs(parseFloat(value)) > 0.001) activePolyline.hasBulge = true;
      continue;
    }

    if (activePolyline && currentEntity === "POLYLINE") {
      if (code === 8) activePolyline.layer = value;
      if (code === 70) activePolyline.closed = (parseInt(value, 10) & 1) === 1;
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) {
        tempY = parseFloat(value);
        if (tempX != null && !isNaN(tempX) && !isNaN(tempY)) {
          activePolyline.headerPoints.push({ x: tempX, y: tempY });
          tempX = null;
          tempY = null;
        }
      }
      continue;
    }

    if (code === 8) {
      currentLayer = value;
      continue;
    }

    if (currentEntity === "LWPOLYLINE") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) {
        tempY = parseFloat(value);
        if (tempX != null && !isNaN(tempX) && !isNaN(tempY)) {
          tempPoints.push({ x: tempX, y: tempY });
          tempX = null;
          tempY = null;
        }
      }
      if (code === 42 && Math.abs(parseFloat(value)) > 0.001) tempHasBulge = true;
      if (code === 70) tempClosed = (parseInt(value, 10) & 1) === 1;
    } else if (currentEntity === "CIRCLE") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
      if (code === 40) tempRadius = parseFloat(value);
    } else if (currentEntity === "ARC") {
      if (code === 10) tempX = parseFloat(value);
      if (code === 20) tempY = parseFloat(value);
      if (code === 40) tempRadius = parseFloat(value);
      if (code === 50) tempStartAngle = parseFloat(value);
      if (code === 51) tempEndAngle = parseFloat(value);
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
  flushActivePolyline();
  commitEntity();

  // تفکیک و گروه‌بندی قطعات بر اساس محدوده‌های بستهٔ پلی‌لاین‌ها (با تشخیص خودکار پاکت داخلی و شیار باز)
  const partBounds: RawPartBounds[] = [];

  const outlines = lines.filter((line) => line.layer.toUpperCase() === "CUT_OUTER");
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

  const openPolylines: Array<{ layer: string; points: Array<{ x: number; y: number }> }> = [];
  const closedCandidates: Array<{
    layer: string;
    points: Array<{ x: number; y: number }>;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    w: number;
    h: number;
    area: number;
    closed: boolean;
    hasBulge?: boolean;
  }> = [];

  for (const pl of polylines) {
    const isExplicitlyOpen = pl.closed === false || pl.points.length < 3;
    if (isExplicitlyOpen) {
      if (pl.points.length >= 2) {
        openPolylines.push({ layer: pl.layer, points: pl.points });
      }
      continue;
    }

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
    if (w <= 0 || h <= 0) continue;

    closedCandidates.push({
      layer: pl.layer,
      points: pl.points,
      minX,
      minY,
      maxX,
      maxY,
      w,
      h,
      area: w * h,
      closed: true,
      hasBulge: pl.hasBulge,
    });
  }

  const innerCandidatePolylines: typeof closedCandidates = [];

  if (nested) {
    for (const cand of closedCandidates) {
      if (cand.layer.toUpperCase() === "CUT_OUTER") {
        partBounds.push({
          minX: cand.minX,
          minY: cand.minY,
          maxX: cand.maxX,
          maxY: cand.maxY,
          circles: [],
          arcs: [],
          lines: [],
          innerPolylines: [],
          openGrooves: [],
          contour: cand.points,
          contourClosed: true,
          hasBulge: cand.hasBulge,
        });
      } else if (cand.layer.toUpperCase() !== "SHEET_BORDER") {
        innerCandidatePolylines.push(cand);
      }
    }
  } else {
    // تشخیص درخت حصر: هر پلی‌لاین بسته که کاملاً داخل پلی‌لاین بزرگ‌تری قرار گیرد، پاکت / برش داخلی آن قطعه است
    const parentOf = new Array<number>(closedCandidates.length).fill(-1);
    for (let i = 0; i < closedCandidates.length; i++) {
      const child = closedCandidates[i]!;
      let bestParent = -1;
      let bestArea = Infinity;
      for (let j = 0; j < closedCandidates.length; j++) {
        if (i === j) continue;
        const cand = closedCandidates[j]!;
        if (cand.layer.toUpperCase() === "SHEET_BORDER") continue;
        if (
          cand.area > child.area * 1.02 &&
          cand.minX <= child.minX + 1 &&
          cand.minY <= child.minY + 1 &&
          cand.maxX >= child.maxX - 1 &&
          cand.maxY >= child.maxY - 1 &&
          cand.area < bestArea
        ) {
          bestArea = cand.area;
          bestParent = j;
        }
      }
      parentOf[i] = bestParent;
    }

    const indexToPart = new Map<number, RawPartBounds>();
    for (let i = 0; i < closedCandidates.length; i++) {
      const cand = closedCandidates[i]!;
      if (parentOf[i] !== -1) continue;
      if (cand.layer.toUpperCase() === "SHEET_BORDER") continue;
      if (cand.w < 50 || cand.h < 50) continue;

      const pb: RawPartBounds = {
        minX: cand.minX,
        minY: cand.minY,
        maxX: cand.maxX,
        maxY: cand.maxY,
        circles: [],
        arcs: [],
        lines: [],
        innerPolylines: [],
        openGrooves: [],
        contour: cand.points,
        contourClosed: true,
        hasBulge: cand.hasBulge,
      };
      partBounds.push(pb);
      indexToPart.set(i, pb);
    }

    // انتساب پلی‌لاین‌های داخلی بسته به قطعهٔ والد ریشه
    for (let i = 0; i < closedCandidates.length; i++) {
      if (parentOf[i] === -1) continue;
      let root = parentOf[i]!;
      let guard = 0;
      while (parentOf[root] !== -1 && guard < 20) {
        root = parentOf[root]!;
        guard++;
      }
      const parentPb = indexToPart.get(root);
      const child = closedCandidates[i]!;
      if (parentPb) {
        parentPb.innerPolylines.push({
          points: child.points,
          layer: child.layer,
          hasBulge: child.hasBulge,
        });
      }
    }
  }

  // در حالت CUT_OUTER، پلی‌لاین‌های غیرمرزی داخل هر قطعه را به عنوان پاکت/برش داخلی الصاق کن
  for (const cand of innerCandidatePolylines) {
    for (const pb of partBounds) {
      if (
        cand.minX >= pb.minX - 1 &&
        cand.maxX <= pb.maxX + 1 &&
        cand.minY >= pb.minY - 1 &&
        cand.maxY <= pb.maxY + 1
      ) {
        pb.innerPolylines.push({
          points: cand.points,
          layer: cand.layer,
          hasBulge: cand.hasBulge,
        });
        break;
      }
    }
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
        arcs: [],
        lines: [...lines],
        innerPolylines: [],
        openGrooves: [],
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

  // انتساب قوس‌ها (ARC) به هر قطعه
  for (const arc of arcs) {
    for (const pb of partBounds) {
      if (
        arc.cx >= pb.minX - arc.r - 5 &&
        arc.cx <= pb.maxX + arc.r + 5 &&
        arc.cy >= pb.minY - arc.r - 5 &&
        arc.cy <= pb.maxY + arc.r + 5
      ) {
        pb.arcs.push(arc);
        break;
      }
    }
  }

  // انتساب پلی‌لاین‌های باز داخلی (شیار / Dado / شیار فیبر) به هر قطعه
  for (const openPl of openPolylines) {
    if (openPl.layer.toUpperCase() === "SHEET_BORDER") continue;
    for (const pb of partBounds) {
      const inside = openPl.points.every(
        (pt) =>
          pt.x >= pb.minX - 2 &&
          pt.x <= pb.maxX + 2 &&
          pt.y >= pb.minY - 2 &&
          pt.y <= pb.maxY + 2,
      );
      if (inside) {
        pb.openGrooves.push({ points: openPl.points, layer: openPl.layer });
        break;
      }
    }
  }

  // انتساب خطوط داخلی (LINE) غیرمرزی به عنوان شیار CNC
  for (const line of lines) {
    const upperLayer = line.layer.toUpperCase();
    if (upperLayer === "CUT_OUTER" || upperLayer === "SHEET_BORDER") continue;
    for (const pb of partBounds) {
      if (pb.lines.length > 0) continue; // فایل صرفاً خطی تک‌قطعه که خطوطش تشکیل‌دهنده محیط هستند
      const inside =
        line.x1 >= pb.minX - 2 &&
        line.x1 <= pb.maxX + 2 &&
        line.y1 >= pb.minY - 2 &&
        line.y1 <= pb.maxY + 2 &&
        line.x2 >= pb.minX - 2 &&
        line.x2 <= pb.maxX + 2 &&
        line.y2 >= pb.minY - 2 &&
        line.y2 <= pb.maxY + 2;
      if (!inside) continue;
      if (isLineSegmentOnOuterBorder(line, pb)) continue;
      if (
        isPointOnOuterBoundary(line.x1, line.y1, pb) &&
        isPointOnOuterBoundary(line.x2, line.y2, pb) &&
        upperLayer === "OUTLINE"
      ) {
        continue;
      }
      pb.openGrooves.push({
        points: [
          { x: line.x1, y: line.y1 },
          { x: line.x2, y: line.y2 },
        ],
        layer: line.layer,
      });
      break;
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

  const batchId = nextDxfBatchId();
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

    // تشخیص متریال از نام (منطبق با شناسه کاتالوگ materials.ts)
    const lowerName = name.toLowerCase();
    let material = "MDF سفید ۱۶ میل";
    let materialId = "white_16";

    if (
      name.includes("هایگلاس") ||
      lowerName.includes("highgloss") ||
      lowerName.includes("high_gloss") ||
      lowerName.includes("high gloss")
    ) {
      material = "هایگلاس براق سفید (۱۶ میل)";
      materialId = "highgloss_16";
    } else if (name.includes("گردو") || lowerName.includes("walnut")) {
      material = "گردو طبیعی / روکش چوب (۱۸ میل)";
      materialId = "walnut_18";
    } else if (name.includes("بلوط") || lowerName.includes("oak")) {
      material = "بلوط طبیعی / روکش چوب (۱۸ میل)";
      materialId = "oak_18";
    } else if (name.includes("خام") || lowerName.includes("raw")) {
      material = "ام‌دی‌اف خام ممبران ۱۶ میل";
      materialId = "raw_mdf_16";
    } else if (name.includes("فیبر") || lowerName.includes("fiber") || width <= 4 || length <= 4) {
      const isFourMm = name.includes("۴") || name.includes("4");
      material = isFourMm ? "فیبر پشت ۴ میل" : "فیبر پشت‌بند ۳ میل";
      materialId = isFourMm ? "fiber_4" : "fiber_3";
    }

    const isBackFiber = materialId === "fiber_3" || materialId === "fiber_4";

    // استخراج نوار لبه PVC: فیبر پشت بدون نوار، درب‌ها ۴ لبه، طبقه ۱ لبه، بدنه ۲ لبه
    const edges = isBackFiber
      ? { top: false, bottom: false, left: false, right: false }
      : isDoor
        ? { top: true, bottom: true, left: true, right: true }
        : name.includes("طبقه")
          ? { top: true, bottom: false, left: false, right: false }
          : { top: true, bottom: true, left: false, right: false };

    const thickness = getMaterialById(materialId).thickness;
    const partId = `dxf-${batchId}-${partIndex}`;

    // هندسهٔ واقعی فایل: کانتور بسته، دایره‌ها، قوس‌ها، پاکت‌های داخلی و شیارهای داخلی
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

    const circlePrimitives: GeomPrimitive[] = [];
    const hingeCircleIds: string[] = [];
    const boringCircleIds: string[] = [];

    pb.circles.forEach((c, cIdx) => {
      const cid = `${partId}-drill-${cIdx + 1}`;
      circlePrimitives.push({
        id: cid,
        kind: "circle",
        layer: "HOLE",
        role: "hole",
        cx: Math.round((c.x - pb.minX) * 100) / 100,
        cy: Math.round((c.y - pb.minY) * 100) / 100,
        r: Math.round(c.r * 100) / 100,
      });
      if (c.r >= 16.5 && c.r <= 18.5) {
        hingeCircleIds.push(cid);
      } else if (c.r >= 2 && c.r <= 8) {
        boringCircleIds.push(cid);
      } else if (c.r > 0) {
        boringCircleIds.push(cid);
      }
    });

    const arcPrimitives: GeomPrimitive[] = pb.arcs.map((arc, aIdx) => ({
      id: `${partId}-arc-${aIdx + 1}`,
      kind: "arc",
      layer: "OUTLINE",
      role: "cut",
      cx: Math.round((arc.cx - pb.minX) * 100) / 100,
      cy: Math.round((arc.cy - pb.minY) * 100) / 100,
      r: Math.round(arc.r * 100) / 100,
      startDeg: Math.round(arc.startAngle * 100) / 100,
      endDeg: Math.round(arc.endAngle * 100) / 100,
    }));

    const innerPocketPrimitives: GeomPrimitive[] = pb.innerPolylines.map((inner, pIdx) => ({
      id: `${partId}-pocket-${pIdx + 1}`,
      kind: "polyline",
      layer: "POCKET",
      role: "pocket",
      closed: true,
      points: inner.points.map(
        (pt) =>
          [
            Math.round((pt.x - pb.minX) * 100) / 100,
            Math.round((pt.y - pb.minY) * 100) / 100,
          ] as [number, number],
      ),
    }));

    const groovePrimitives: GeomPrimitive[] = pb.openGrooves.map((groove, gIdx) => {
      const localPts = groove.points.map(
        (pt) =>
          [
            Math.round((pt.x - pb.minX) * 100) / 100,
            Math.round((pt.y - pb.minY) * 100) / 100,
          ] as [number, number],
      );
      if (localPts.length === 2) {
        return {
          id: `${partId}-groove-${gIdx + 1}`,
          kind: "line",
          layer: "GROOVE",
          role: "groove",
          x1: localPts[0]![0],
          y1: localPts[0]![1],
          x2: localPts[1]![0],
          y2: localPts[1]![1],
        };
      }
      return {
        id: `${partId}-groove-${gIdx + 1}`,
        kind: "polyline",
        layer: "GROOVE",
        role: "groove",
        closed: false,
        points: localPts,
      };
    });

    const isNonRectOrCurved = Boolean(
      pb.hasBulge ||
        arcPrimitives.length > 0 ||
        (contourPoints && isPolylineNonRectangular(contourPoints)),
    );

    const detectedCncOps: ImportedCncOpSpec[] = [];
    const cncReasons: string[] = [];

    if (hingeCircleIds.length > 0) {
      detectedCncOps.push({
        id: `${partId}-cnc-hinge`,
        type: "DRILL",
        label: "جای لولا ۳۵ میلی‌متر (Ø35mm)",
        geometryIds: hingeCircleIds,
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
      });
      cncReasons.push("جای لولا ۳۵ میلی‌متر");
    }

    if (boringCircleIds.length > 0) {
      detectedCncOps.push({
        id: `${partId}-cnc-drill`,
        type: "DRILL",
        label: "سوراخ‌کاری CNC (پین طبقه / الیت / رولپلاک)",
        geometryIds: boringCircleIds,
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
      });
      cncReasons.push("سوراخ‌کاری CNC");
    }

    if (isNonRectOrCurved) {
      detectedCncOps.push({
        id: `${partId}-cnc-contour`,
        type: "PROFILE",
        label: "کانتور غیرمستطیلی / قوس‌دار",
        geometryIds: [
          ...(contourPoints ? [`${partId}-outline`] : []),
          ...arcPrimitives.map((a) => a.id),
        ],
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
      });
      cncReasons.push("کانتور غیرمستطیلی / قوس‌دار");
    }

    if (innerPocketPrimitives.length > 0) {
      detectedCncOps.push({
        id: `${partId}-cnc-pocket`,
        type: "POCKET",
        label: "برش داخلی / پاکت CNC",
        geometryIds: innerPocketPrimitives.map((p) => p.id),
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
      });
      cncReasons.push("برش داخلی / پاکت CNC");
    }

    if (groovePrimitives.length > 0) {
      detectedCncOps.push({
        id: `${partId}-cnc-groove`,
        type: "GROOVE",
        label: "شیار CNC",
        geometryIds: groovePrimitives.map((g) => g.id),
        depthMm: 0,
        depthSource: "UNSET",
        toolFamily: "",
      });
      cncReasons.push("شیار CNC");
    }

    const geometry: GeomPrimitive[] | undefined =
      contourPoints ||
      circlePrimitives.length > 0 ||
      arcPrimitives.length > 0 ||
      innerPocketPrimitives.length > 0 ||
      groovePrimitives.length > 0
        ? [
            ...(contourPoints
              ? [
                  {
                    id: `${partId}-outline`,
                    kind: "polyline" as const,
                    layer: "OUTLINE" as const,
                    role: "cut" as const,
                    points: contourPoints,
                    closed: true,
                  },
                ]
              : []),
            ...arcPrimitives,
            ...circlePrimitives,
            ...innerPocketPrimitives,
            ...groovePrimitives,
          ]
        : undefined;

    // تحلیل قطعی نیاز CNC و تولید مسیر تولید دقیق با resolvePieceRoute
    const cncAnalysis = analyzePieceCncRequirement({
      cncOps: detectedCncOps,
      isCurved: isNonRectOrCurved,
      designSnapshot: {
        geometry: { primitives: (geometry ?? []) as unknown as Array<Record<string, unknown>> },
        cncOps: detectedCncOps,
      },
    });
    const isCnc = cncAnalysis.requiresCnc;
    const resolvedCncReasons = cncReasons.length > 0 ? cncReasons : cncAnalysis.reasons;

    const baseRoute = ["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"];
    const resolvedRouteCodes = resolvePieceRoute(baseRoute, {
      edges,
      cncOps: detectedCncOps,
      isCnc,
      isCurved: isNonRectOrCurved,
      designSnapshot: {
        geometry: { primitives: (geometry ?? []) as unknown as Array<Record<string, unknown>> },
        cncOps: detectedCncOps,
      },
    });
    const customWorkflowSteps = buildWorkflowStepsFromRouteCodes(
      resolvedRouteCodes,
      resolvedCncReasons,
    );
    const designRouteSteps = workflowStepsToRouteSteps(customWorkflowSteps);

    const hasHingeBore = hingeCircleIds.length > 0;
    const notes = hasHingeBore
      ? `دارای ${pb.circles.length} سوراخ‌کاری CNC (شامل جای لولا ۳۵mm)`
      : resolvedCncReasons.length > 0
        ? resolvedCncReasons.join(" • ")
        : undefined;

    const designSnapshot =
      snapshotFromImportedPart({
        id: partId,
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
        routeSteps: designRouteSteps,
        cncOps: detectedCncOps,
        notes,
      }) ?? undefined;

    parts.push({
      id: partId,
      baseId: partId,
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
      cncReasons: resolvedCncReasons,
      customWorkflowSteps,
      allowRotation:
        materialId !== "walnut_18" &&
        materialId !== "oak_18" &&
        !name.includes("گردو") &&
        !name.includes("بلوط") &&
        !name.includes("روکش") &&
        !name.includes("طرح‌دار"),
      edges,
      barcode: `DXF-${batchId}-${partIndex}`,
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
