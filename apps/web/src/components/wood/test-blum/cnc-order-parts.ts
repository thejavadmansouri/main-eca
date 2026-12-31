import type { RawPartItem } from "./edge-deduction";
import type {
  FreeformGeometryProvenance,
  FreeformPartInput,
  FreeformShapeKind,
  Point2D,
} from "./freeform-nesting";

interface DesignPrimitive {
  kind: string;
  layer?: string;
  role?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  cx?: number;
  cy?: number;
  r?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: Array<[number, number]>;
  closed?: boolean;
}

interface DesignSnapshotLike {
  geometry?: {
    widthMm?: number;
    heightMm?: number;
    primitives?: DesignPrimitive[];
  } | null;
}

type RawPartWithSnapshot = RawPartItem & { designSnapshot?: DesignSnapshotLike | null };

export interface UnsupportedCncGeometry {
  partId: string;
  name: string;
  reason: string;
  geometryProvenance: FreeformGeometryProvenance;
}

export interface OrderPartsToFreeformResult {
  parts: FreeformPartInput[];
  unsupported: UnsupportedCncGeometry[];
}

interface ExtractedShape {
  kind: FreeformShapeKind;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  vertices?: Point2D[];
}

interface OutlineExtraction {
  shape?: ExtractedShape;
  reason?: string;
}

function positiveNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function isOutlineCut(primitive: DesignPrimitive): boolean {
  return primitive.layer === "OUTLINE" && (primitive.role === "cut" || primitive.role == null);
}

function verticesFromPoints(points: Array<[number, number]> | undefined): Point2D[] {
  if (!Array.isArray(points)) return [];
  return points
    .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
    .map(([x, y]) => ({ x, y }));
}

function samePoint(a: Point2D, b: Point2D, tolerance = 0.01): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}

function chainLinePrimitives(lines: DesignPrimitive[]): Point2D[] | null {
  const segments = lines
    .map((line) => {
      const a = { x: Number(line.x1), y: Number(line.y1) };
      const b = { x: Number(line.x2), y: Number(line.y2) };
      return Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(b.x) && Number.isFinite(b.y)
        ? { a, b, used: false }
        : null;
    })
    .filter((segment): segment is { a: Point2D; b: Point2D; used: boolean } => segment != null);

  if (!segments.length) return null;

  const loop: Point2D[] = [segments[0].a, segments[0].b];
  segments[0].used = true;

  for (let guard = 0; guard < segments.length; guard++) {
    const tail = loop[loop.length - 1];
    const next = segments.find(
      (segment) => !segment.used && (samePoint(segment.a, tail) || samePoint(segment.b, tail)),
    );
    if (!next) break;
    next.used = true;
    loop.push(samePoint(next.a, tail) ? next.b : next.a);
  }

  if (segments.some((segment) => !segment.used)) return null;
  if (loop.length < 4 || !samePoint(loop[0], loop[loop.length - 1])) return null;

  return loop.slice(0, -1);
}

function verticesBBox(vertices: Point2D[]): { widthMm: number; heightMm: number } {
  const xs = vertices.map((v) => v.x);
  const ys = vertices.map((v) => v.y);
  return {
    widthMm: Math.max(...xs) - Math.min(...xs),
    heightMm: Math.max(...ys) - Math.min(...ys),
  };
}

function extractDesignOutline(primitives: DesignPrimitive[] | undefined): OutlineExtraction | null {
  if (!Array.isArray(primitives) || primitives.length === 0) return null;

  const outline = primitives.filter(isOutlineCut);
  if (outline.length === 0) return null;

  if (outline.length === 1) {
    const primitive = outline[0];

    if (primitive.kind === "rect") {
      const widthMm = positiveNumber(primitive.w);
      const heightMm = positiveNumber(primitive.h);
      if (widthMm && heightMm) return { shape: { kind: "rect", widthMm, heightMm } };
      return { reason: "مستطیل کانتور سفارش ابعاد معتبر ندارد." };
    }

    if (primitive.kind === "circle") {
      const radius = positiveNumber(primitive.r);
      if (radius) {
        return { shape: { kind: "circle", diameterMm: radius * 2 } };
      }
      return { reason: "دایره کانتور سفارش شعاع معتبر ندارد." };
    }

    if (primitive.kind === "polyline") {
      const vertices = verticesFromPoints(primitive.points);
      if (vertices.length < 3) {
        return { reason: "چندضلعی کانتور سفارش کمتر از سه رأس دارد." };
      }
      const isClosed =
        primitive.closed === true ||
        (vertices.length > 1 && samePoint(vertices[0], vertices[vertices.length - 1]));
      if (!isClosed) {
        return { reason: "چندضلعی کانتور سفارش بسته نیست و برای نستینگ آزاد معتبر نیست." };
      }
      if (samePoint(vertices[0], vertices[vertices.length - 1])) vertices.pop();
      const bbox = verticesBBox(vertices);
      return { shape: { kind: "custom", vertices, ...bbox } };
    }

    return {
      reason: `نوع کانتور سفارش (${primitive.kind}) برای نستینگ آزاد پشتیبانی نمی‌شود.`,
    };
  }

  if (outline.every((primitive) => primitive.kind === "line")) {
    const vertices = chainLinePrimitives(outline);
    if (vertices && vertices.length >= 3) {
      const bbox = verticesBBox(vertices);
      return { shape: { kind: "custom", vertices, ...bbox } };
    }
    return { reason: "خطوط کانتور سفارش یک حلقه بسته تشکیل نمی‌دهند." };
  }

  return {
    reason: "کانتور سفارش از چند شکل یا قوس ترکیبی تشکیل شده و برای نستینگ آزاد پشتیبانی نمی‌شود.",
  };
}

/**
 * تبدیل ردیف‌های واقعی سفارش (RawPartItem) به ورودی نستینگ آزاد CNC.
 * شناسهٔ قطعه، تعداد نسخه‌ها و منبع هندسه (ابعاد سفارش یا snapshot طراحی)
 * حفظ می‌شود؛ هندسه‌های پشتیبانی‌نشده به‌صورت فهرست جداگانه برگردانده می‌شوند
 * تا در رابط کاربری به‌صورت واضح نمایش داده شوند.
 */
export function convertOrderPartsToFreeformParts(
  orderParts: RawPartItem[] | undefined | null,
  options: { sourceOrderId?: string } = {},
): OrderPartsToFreeformResult {
  const parts: FreeformPartInput[] = [];
  const unsupported: UnsupportedCncGeometry[] = [];

  (orderParts ?? []).forEach((part, index) => {
    const partId = String(part.id || part.baseId || `order-part-${index + 1}`);
    const name = String(part.name || `قطعه ${index + 1}`).trim();

    const rawCount = Number(part.count ?? part.quantity ?? 1);
    const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.max(1, Math.floor(rawCount)) : 1;

    const snapshot = (part as RawPartWithSnapshot).designSnapshot;
    const primitives = snapshot?.geometry?.primitives;
    const hasDesignGeometry = Array.isArray(primitives) && primitives.length > 0;
    const geometryProvenance: FreeformGeometryProvenance = hasDesignGeometry ? "order-design" : "order";

    const outline = extractDesignOutline(primitives);
    if (outline?.reason) {
      unsupported.push({ partId, name, reason: outline.reason, geometryProvenance });
      return;
    }

    const shape = outline?.shape;
    const rawWidth = positiveNumber(part.width, part.finishedWidth, part.length);
    const rawHeight = positiveNumber(part.height, part.finishedHeight, part.length, part.width);
    const widthMm = rawWidth ?? positiveNumber(snapshot?.geometry?.widthMm, shape?.widthMm, shape?.diameterMm);
    const heightMm = rawHeight ?? positiveNumber(snapshot?.geometry?.heightMm, shape?.heightMm, shape?.diameterMm);

    const resolvedWidth = widthMm ?? (shape?.vertices?.length ? verticesBBox(shape.vertices).widthMm : null);
    const resolvedHeight = heightMm ?? (shape?.vertices?.length ? verticesBBox(shape.vertices).heightMm : null);

    if (!resolvedWidth || !resolvedHeight) {
      unsupported.push({
        partId,
        name,
        reason: "ابعاد قطعه سفارش معتبر نیست و نمی‌توان آن را روی ورق نست کرد.",
        geometryProvenance,
      });
      return;
    }

    parts.push({
      id: partId,
      name,
      kind: shape?.kind ?? "rect",
      count,
      geometryProvenance,
      sourcePartId: partId,
      sourceOrderId: options.sourceOrderId,
      widthMm: shape?.widthMm ?? resolvedWidth,
      heightMm: shape?.heightMm ?? resolvedHeight,
      diameterMm: shape?.diameterMm,
      vertices: shape?.vertices,
      material: part.material || part.materialProductName || part.materialId || undefined,
      materialId: part.materialId,
      materialProductId: part.materialProductId,
      thicknessMm: positiveNumber(part.thickness) ?? undefined,
      allowRotation: part.allowRotation !== false,
      notes: [part.cncType, part.notes].filter(Boolean).join(" · ") || undefined,
    });
  });

  return { parts, unsupported };
}
