/**
 * موتور نستینگ اشکال غیریکنواخت و آزاد CNC (Freeform Non-Rectangular Shape Nesting)
 * پشتیبانی از دایره، بیضی، مثلث، چندضلعی، L-شکل، قوس، مسیر SVG/DXF
 * به همراه تشخیص برخورد دقیق چندضلعی، جاگذاری تو در تو و نواحی ممنوعه (Exclusion Zones)
 */

export interface Point2D {
  x: number;
  y: number;
}

export type FreeformShapeKind =
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'l_shape'
  | 'polygon'
  | 'arch'
  | 'custom';

/**
 * منبع هندسه‌ای که شکل از آن آمده است؛ برای حفظ شناسنامهٔ قطعه در نستینگ.
 * order: ابعاد مستطیلی ردیف برش سفارش
 * order-design: کانتور واقعی snapshot طراحی سفارش
 * demo/manual/import: نمونه، ورود دستی یا فایل SVG/DXF
 */
export type FreeformGeometryProvenance =
  | 'order'
  | 'order-design'
  | 'demo'
  | 'manual'
  | 'import';

export interface FreeformPartInput {
  id?: string;
  name: string;
  kind: FreeformShapeKind;
  count: number;
  /** منبع هندسه (شناسنامه) برای ردیابی قطعهٔ سفارش تا خروجی DXF */
  geometryProvenance?: FreeformGeometryProvenance;
  /** شناسهٔ قطعهٔ اصلی سفارش پیش از باز شدن به نسخه‌های فیزیکی */
  sourcePartId?: string;
  sourceOrderId?: string;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  armWidthMm?: number;
  armHeightMm?: number;
  sides?: number;
  apexRatio?: number;
  vertices?: Point2D[];
  material?: string;
  materialId?: string;
  materialProductId?: string;
  thicknessMm?: number;
  color?: string;
  allowRotation?: boolean;
  rotationStepDeg?: number;
  notes?: string;
}

export interface FreeformExclusionZone {
  id: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  vertices?: Point2D[];
  sheetIndex?: number;
}

export interface FreeformNestingOptions {
  sheetWidthMm?: number;
  sheetHeightMm?: number;
  edgeClearanceMm?: number;
  minSeparationMm?: number;
  rotationStepDeg?: number;
  exclusionZones?: FreeformExclusionZone[];
}

export interface PlacedFreeformPart {
  id: string;
  baseId?: string;
  pieceIndex: number;
  name: string;
  kind: FreeformShapeKind;
  geometryProvenance?: FreeformGeometryProvenance;
  sourcePartId?: string;
  x: number;
  y: number;
  rotationDeg: number;
  bboxWidth: number;
  bboxHeight: number;
  areaMm2: number;
  vertices: Point2D[];
  localVertices: Point2D[];
  diameterMm?: number;
  color: string;
  material: string;
  notes?: string;
}

export type SheetStock = Pick<FreeformPartInput, 'material' | 'materialId' | 'materialProductId' | 'thicknessMm'>;

export function sheetStockKey(stock: SheetStock) {
  return JSON.stringify([stock.materialProductId, stock.materialId, stock.material, stock.thicknessMm]);
}

export interface FreeformSheetResult {
  stock?: SheetStock;
  sheetNumber: number;
  widthMm: number;
  heightMm: number;
  edgeClearanceMm: number;
  minSeparationMm: number;
  parts: PlacedFreeformPart[];
  exclusionZones: FreeformExclusionZone[];
  usedAreaM2: number;
  totalAreaM2: number;
  wasteAreaM2: number;
  efficiency: number;
}

export interface FreeformUnplacedPart {
  part: FreeformPartInput;
  reason: string;
}

export interface FreeformNestingResult {
  sheets: FreeformSheetResult[];
  unplacedParts: FreeformUnplacedPart[];
  totalPartsPlaced: number;
  totalSheets: number;
  totalAreaM2: number;
  usedAreaM2: number;
  overallEfficiency: number;
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const DEFAULT_SHAPE_COLORS = [
  '#0284c7',
  '#7c3aed',
  '#059669',
  '#d97706',
  '#db2777',
  '#0891b2',
  '#4f46e5',
  '#ea580c',
];

export function polygonAreaMm2(poly: Point2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function getPolygonBBox(poly: Point2D[]): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function normalizePolygonToOrigin(poly: Point2D[]): Point2D[] {
  if (poly.length === 0) return [];
  const bb = getPolygonBBox(poly);
  return poly.map((p) => ({
    x: Number((p.x - bb.minX).toFixed(3)),
    y: Number((p.y - bb.minY).toFixed(3)),
  }));
}

export function rotatePolygon(poly: Point2D[], angleDeg: number): Point2D[] {
  if (angleDeg % 360 === 0) return normalizePolygonToOrigin(poly);
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotated = poly.map((p) => ({
    x: p.x * cos - p.y * sin,
    y: p.x * sin + p.y * cos,
  }));
  return normalizePolygonToOrigin(rotated);
}

export function translatePolygon(poly: Point2D[], dx: number, dy: number): Point2D[] {
  return poly.map((p) => ({
    x: Number((p.x + dx).toFixed(3)),
    y: Number((p.y + dy).toFixed(3)),
  }));
}

/**
 * تبدیل مشخصات شکل هندسی به چندضلعی دقیق ۲بعدی در مختصات مبدأ (۰,۰)
 */
export function buildShapePolygon(input: FreeformPartInput): Point2D[] {
  const kind = input.kind;

  if (kind === 'custom' && input.vertices && input.vertices.length >= 3) {
    return normalizePolygonToOrigin(input.vertices);
  }

  if (kind === 'circle') {
    const r = Math.max(5, (input.diameterMm ?? input.widthMm ?? 300) / 2);
    const steps = 28;
    const pts: Point2D[] = [];
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      pts.push({ x: r + r * Math.cos(a), y: r + r * Math.sin(a) });
    }
    return normalizePolygonToOrigin(pts);
  }

  if (kind === 'ellipse') {
    const rx = Math.max(5, (input.widthMm ?? 400) / 2);
    const ry = Math.max(5, (input.heightMm ?? 250) / 2);
    const steps = 28;
    const pts: Point2D[] = [];
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      pts.push({ x: rx + rx * Math.cos(a), y: ry + ry * Math.sin(a) });
    }
    return normalizePolygonToOrigin(pts);
  }

  if (kind === 'triangle') {
    const w = Math.max(10, input.widthMm ?? 400);
    const h = Math.max(10, input.heightMm ?? 350);
    const apex = Math.min(1, Math.max(0, input.apexRatio ?? 0.5));
    return [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w * apex, y: h },
    ];
  }

  if (kind === 'l_shape') {
    const w = Math.max(40, input.widthMm ?? 600);
    const h = Math.max(40, input.heightMm ?? 600);
    const aw = Math.min(w - 10, Math.max(10, input.armWidthMm ?? Math.round(w * 0.4)));
    const ah = Math.min(h - 10, Math.max(10, input.armHeightMm ?? Math.round(h * 0.4)));
    return [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: ah },
      { x: aw, y: ah },
      { x: aw, y: h },
      { x: 0, y: h },
    ];
  }

  if (kind === 'polygon') {
    const sides = Math.max(3, Math.min(24, Math.round(input.sides ?? 6)));
    const rx = Math.max(10, (input.widthMm ?? input.diameterMm ?? 360) / 2);
    const ry = Math.max(10, (input.heightMm ?? input.widthMm ?? input.diameterMm ?? 360) / 2);
    const pts: Point2D[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides - Math.PI / 2;
      pts.push({ x: rx + rx * Math.cos(a), y: ry + ry * Math.sin(a) });
    }
    return normalizePolygonToOrigin(pts);
  }

  if (kind === 'arch') {
    const w = Math.max(20, input.widthMm ?? 450);
    const h = Math.max(20, input.heightMm ?? 700);
    const r = w / 2;
    const baseH = Math.max(0, h - r);
    const pts: Point2D[] = [
      { x: 0, y: baseH },
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: baseH },
    ];
    const arcSteps = 16;
    for (let i = 1; i < arcSteps; i++) {
      const a = (Math.PI * i) / arcSteps;
      pts.push({ x: r + r * Math.cos(a), y: baseH + r * Math.sin(a) });
    }
    return normalizePolygonToOrigin(pts);
  }

  // پیش‌فرض مستطیل
  const w = Math.max(10, input.widthMm ?? 400);
  const h = Math.max(10, input.heightMm ?? 300);
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ccw(a: Point2D, b: Point2D, c: Point2D): number {
  return (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(p: Point2D, a: Point2D, b: Point2D): boolean {
  return (
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    p.x >= Math.min(a.x, b.x) - 1e-6 &&
    p.y <= Math.max(a.y, b.y) + 1e-6 &&
    p.y >= Math.min(a.y, b.y) - 1e-6
  );
}

function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const d1 = ccw(a1, a2, b1);
  const d2 = ccw(a1, a2, b2);
  const d3 = ccw(b1, b2, a1);
  const d4 = ccw(b1, b2, a2);

  if (((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
      ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))) {
    return true;
  }
  if (Math.abs(d1) <= 1e-6 && onSegment(b1, a1, a2)) return true;
  if (Math.abs(d2) <= 1e-6 && onSegment(b2, a1, a2)) return true;
  if (Math.abs(d3) <= 1e-6 && onSegment(a1, b1, b2)) return true;
  if (Math.abs(d4) <= 1e-6 && onSegment(a2, b1, b2)) return true;
  return false;
}

function pointToSegmentDistSq(p: Point2D, v: Point2D, w: Point2D): number {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 < 1e-9) return (p.x - v.x) ** 2 + (p.y - v.y) ** 2;
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = v.x + t * (w.x - v.x);
  const projY = v.y + t * (w.y - v.y);
  return (p.x - projX) ** 2 + (p.y - projY) ** 2;
}

/**
 * بررسی دقیق برخورد یا نزدیک‌تر بودن دو چندضلعی از حداقل فاصله برش CNC (minSeparationMm)
 */
export function polygonsConflictOrTooClose(
  polyA: Point2D[],
  bboxA: BBox,
  polyB: Point2D[],
  bboxB: BBox,
  minSeparationMm: number,
): boolean {
  if (
    bboxA.maxX + minSeparationMm <= bboxB.minX + 1e-4 ||
    bboxB.maxX + minSeparationMm <= bboxA.minX + 1e-4 ||
    bboxA.maxY + minSeparationMm <= bboxB.minY + 1e-4 ||
    bboxB.maxY + minSeparationMm <= bboxA.minY + 1e-4
  ) {
    return false;
  }

  // ۱. برخورد یال‌ها
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }

  // ۲. احاطه کامل یا بخشی (مثلاً داخل فرورفتگی L یا داخل مستطیل)
  if (pointInPolygon(polyA[0], polyB) || pointInPolygon(polyB[0], polyA)) {
    return true;
  }
  for (const p of polyA) {
    if (pointInPolygon(p, polyB)) return true;
  }
  for (const p of polyB) {
    if (pointInPolygon(p, polyA)) return true;
  }

  // ۳. فاصله دقیق رئوس تا اضلاع برای حفظ عرض ابزار CNC
  if (minSeparationMm > 0) {
    const minSq = (minSeparationMm - 1e-3) ** 2;
    for (const p of polyA) {
      for (let j = 0; j < polyB.length; j++) {
        if (pointToSegmentDistSq(p, polyB[j], polyB[(j + 1) % polyB.length]) < minSq) {
          return true;
        }
      }
    }
    for (const p of polyB) {
      for (let i = 0; i < polyA.length; i++) {
        if (pointToSegmentDistSq(p, polyA[i], polyA[(i + 1) % polyA.length]) < minSq) {
          return true;
        }
      }
    }
  }

  return false;
}

interface ObstacleEntry {
  poly: Point2D[];
  bbox: BBox;
  minSep: number;
}

function zoneToPolygon(zone: FreeformExclusionZone): Point2D[] {
  if (zone.vertices && zone.vertices.length >= 3) return zone.vertices;
  return [
    { x: zone.x, y: zone.y },
    { x: zone.x + zone.width, y: zone.y },
    { x: zone.x + zone.width, y: zone.y + zone.height },
    { x: zone.x, y: zone.y + zone.height },
  ];
}

function canPlaceAt(
  localPoly: Point2D[],
  localBBox: BBox,
  x: number,
  y: number,
  usableMaxX: number,
  usableMaxY: number,
  obstacles: ObstacleEntry[],
): { valid: boolean; translated?: Point2D[]; bbox?: BBox } {
  const w = localBBox.maxX - localBBox.minX;
  const h = localBBox.maxY - localBBox.minY;
  if (x + w > usableMaxX + 1e-4 || y + h > usableMaxY + 1e-4) {
    return { valid: false };
  }

  const translated = translatePolygon(localPoly, x, y);
  const bbox: BBox = { minX: x, minY: y, maxX: x + w, maxY: y + h };

  for (const obs of obstacles) {
    if (polygonsConflictOrTooClose(translated, bbox, obs.poly, obs.bbox, obs.minSep)) {
      return { valid: false };
    }
  }

  return { valid: true, translated, bbox };
}

/**
 * اجرای الگوریتم نستینگ اشکال غیریکنواخت CNC روی ورق‌ها با رعایت فاصله برش و نواحی ممنوعه
 */
export function optimizeFreeformNesting(
  inputs: FreeformPartInput[],
  options: FreeformNestingOptions = {},
): FreeformNestingResult {
  const sheetWidthMm = options.sheetWidthMm ?? 2440;
  const sheetHeightMm = options.sheetHeightMm ?? 1220;
  const edgeClearanceMm = options.edgeClearanceMm ?? 10;
  const minSeparationMm = options.minSeparationMm ?? 6;
  const defaultRotStep = options.rotationStepDeg ?? 90;
  const exclusionZones = options.exclusionZones ?? [];

  const usableMinX = edgeClearanceMm;
  const usableMinY = edgeClearanceMm;
  const usableMaxX = sheetWidthMm - edgeClearanceMm;
  const usableMaxY = sheetHeightMm - edgeClearanceMm;
  const usableW = Math.max(0, usableMaxX - usableMinX);
  const usableH = Math.max(0, usableMaxY - usableMinY);

  interface ExpandedShape {
    id: string;
    baseId: string;
    pieceIndex: number;
    name: string;
    kind: FreeformShapeKind;
    geometryProvenance?: FreeformGeometryProvenance;
    sourcePartId?: string;
    basePoly: Point2D[];
    areaMm2: number;
    diameterMm?: number;
    color: string;
    material: string;
    allowRotation: boolean;
    rotStep: number;
    notes?: string;
    inputRef: FreeformPartInput;
    stockKey: string;
  }

  const expanded: ExpandedShape[] = [];
  (inputs || []).forEach((inp, rowIdx) => {
    const basePoly = buildShapePolygon(inp);
    const areaMm2 = polygonAreaMm2(basePoly);
    const qty = Math.max(1, Math.floor(Number(inp.count) || 1));
    const color = inp.color || DEFAULT_SHAPE_COLORS[rowIdx % DEFAULT_SHAPE_COLORS.length];
    const baseId = inp.id || `shape-${rowIdx + 1}`;
    const rotStep = inp.rotationStepDeg ?? defaultRotStep;

    for (let i = 1; i <= qty; i++) {
      expanded.push({
        id: `${baseId}-${i}`,
        baseId,
        pieceIndex: i,
        name: inp.name || `شکل ${rowIdx + 1}`,
        kind: inp.kind,
        geometryProvenance: inp.geometryProvenance,
        sourcePartId: inp.sourcePartId,
        basePoly,
        areaMm2,
        diameterMm: inp.diameterMm,
        color,
        material: inp.material || 'MDF / ورق CNC',
        allowRotation: inp.allowRotation ?? true,
        rotStep,
        notes: inp.notes,
        inputRef: inp,
        stockKey: sheetStockKey(inp),
      });
    }
  });

  // مرتب‌سازی از بزرگ‌ترین مساحت به کوچک‌ترین
  expanded.sort((a, b) => b.areaMm2 - a.areaMm2);

  interface SheetState {
    stockKey: string;
    stock: SheetStock;
    sheetNumber: number;
    parts: PlacedFreeformPart[];
    obstacles: ObstacleEntry[];
    zones: FreeformExclusionZone[];
  }

  const sheetStates: SheetState[] = [];
  const unplacedParts: FreeformUnplacedPart[] = [];

  const createSheetState = (sheetNumber: number, piece: ExpandedShape): SheetState => {
    const { material, materialId, materialProductId, thicknessMm } = piece.inputRef;
    const stock = { material, materialId, materialProductId, thicknessMm };
    const zones = exclusionZones.filter(
      (z) => z.sheetIndex == null || z.sheetIndex === sheetNumber,
    );
    const obstacles: ObstacleEntry[] = zones.map((z) => {
      const poly = zoneToPolygon(z);
      return { poly, bbox: getPolygonBBox(poly), minSep: 1 };
    });
    return { sheetNumber, stockKey: piece.stockKey, stock, parts: [], obstacles, zones };
  };

  const gridStep = Math.max(12, Math.min(32, Math.round(Math.min(sheetWidthMm, sheetHeightMm) / 50)));

  const tryPlaceOnSheet = (piece: ExpandedShape, state: SheetState): boolean => {
    const angles: number[] =
      !piece.allowRotation || piece.kind === 'circle'
        ? [0]
        : Array.from(
            { length: Math.max(1, Math.floor(360 / Math.max(15, piece.rotStep))) },
            (_, k) => k * Math.max(15, piece.rotStep),
          );

    const rotVariants = angles.map((deg) => {
      const poly = rotatePolygon(piece.basePoly, deg);
      const bbox = getPolygonBBox(poly);
      return { deg, poly, bbox, w: bbox.maxX - bbox.minX, h: bbox.maxY - bbox.minY };
    });

    // نقاط کاندیدای کلیدی (ابتدای ورق + امتداد اضلاع اشکال/نواحی ممنوعه موجود + شبکه منظم برای حفره‌ها)
    const xSet = new Set<number>([usableMinX]);
    const ySet = new Set<number>([usableMinY]);

    for (const obs of state.obstacles) {
      xSet.add(Math.ceil(obs.bbox.maxX + obs.minSep));
      xSet.add(Math.max(usableMinX, Math.floor(obs.bbox.minX)));
      ySet.add(Math.ceil(obs.bbox.maxY + obs.minSep));
      ySet.add(Math.max(usableMinY, Math.floor(obs.bbox.minY)));
    }
    for (let x = usableMinX; x <= usableMaxX; x += gridStep) xSet.add(x);
    for (let y = usableMinY; y <= usableMaxY; y += gridStep) ySet.add(y);

    const xs = Array.from(xSet).sort((a, b) => a - b);
    const ys = Array.from(ySet).sort((a, b) => a - b);

    let bestMatch: {
      x: number;
      y: number;
      variant: (typeof rotVariants)[number];
      translated: Point2D[];
      bbox: BBox;
      score: number;
    } | null = null;

    for (const variant of rotVariants) {
      if (variant.w > usableW + 1e-4 || variant.h > usableH + 1e-4) continue;

      for (const y of ys) {
        if (y + variant.h > usableMaxY + 1e-4) break;
        for (const x of xs) {
          if (x + variant.w > usableMaxX + 1e-4) break;

          const roughScore = y * 100_000 + x;
          if (bestMatch && roughScore >= bestMatch.score) continue;

          const check = canPlaceAt(
            variant.poly,
            variant.bbox,
            x,
            y,
            usableMaxX,
            usableMaxY,
            state.obstacles,
          );
          if (!check.valid || !check.translated || !check.bbox) continue;

          // لغزش دقیق به سمت پایین و چپ تا نزدیک‌ترین تماس مجاز
          let curX = x;
          let curY = y;
          let curTrans = check.translated;
          let curBox = check.bbox;

          for (const step of [12, 4, 1]) {
            while (curY - step >= usableMinY) {
              const down = canPlaceAt(
                variant.poly,
                variant.bbox,
                curX,
                curY - step,
                usableMaxX,
                usableMaxY,
                state.obstacles,
              );
              if (!down.valid || !down.translated || !down.bbox) break;
              curY -= step;
              curTrans = down.translated;
              curBox = down.bbox;
            }
            while (curX - step >= usableMinX) {
              const left = canPlaceAt(
                variant.poly,
                variant.bbox,
                curX - step,
                curY,
                usableMaxX,
                usableMaxY,
                state.obstacles,
              );
              if (!left.valid || !left.translated || !left.bbox) break;
              curX -= step;
              curTrans = left.translated;
              curBox = left.bbox;
            }
          }

          const finalScore = curY * 100_000 + curX;
          if (!bestMatch || finalScore < bestMatch.score) {
            bestMatch = {
              x: curX,
              y: curY,
              variant,
              translated: curTrans,
              bbox: curBox,
              score: finalScore,
            };
          }
          break; // در این Y اولین X معتبر پیدا شد و لغزش داده شد
        }
      }
    }

    if (!bestMatch) return false;

    state.parts.push({
      id: piece.id,
      baseId: piece.baseId,
      pieceIndex: piece.pieceIndex,
      name: piece.name,
      kind: piece.kind,
      geometryProvenance: piece.geometryProvenance,
      sourcePartId: piece.sourcePartId,
      x: Number(bestMatch.x.toFixed(2)),
      y: Number(bestMatch.y.toFixed(2)),
      rotationDeg: bestMatch.variant.deg,
      bboxWidth: Number(bestMatch.variant.w.toFixed(2)),
      bboxHeight: Number(bestMatch.variant.h.toFixed(2)),
      areaMm2: Number(piece.areaMm2.toFixed(1)),
      vertices: bestMatch.translated,
      localVertices: bestMatch.variant.poly,
      diameterMm: piece.diameterMm,
      color: piece.color,
      material: piece.material,
      notes: piece.notes,
    });

    state.obstacles.push({
      poly: bestMatch.translated,
      bbox: bestMatch.bbox,
      minSep: minSeparationMm,
    });
    return true;
  };

  for (const piece of expanded) {
    const baseBB = getPolygonBBox(piece.basePoly);
    const bw = baseBB.maxX - baseBB.minX;
    const bh = baseBB.maxY - baseBB.minY;
    const fitsAnyRot =
      (bw <= usableW + 1e-4 && bh <= usableH + 1e-4) ||
      (piece.allowRotation && bh <= usableW + 1e-4 && bw <= usableH + 1e-4);

    if (!fitsAnyRot) {
      unplacedParts.push({
        part: piece.inputRef,
        reason: `ابعاد شکل (${Math.round(bw)}×${Math.round(bh)} mm) از فضای قابل استفاده ورق بزرگ‌تر است.`,
      });
      continue;
    }

    let placed = false;
    for (const st of sheetStates) {
      if (st.stockKey !== piece.stockKey) continue;
      if (tryPlaceOnSheet(piece, st)) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      const nextSheet = createSheetState(sheetStates.length + 1, piece);
      if (tryPlaceOnSheet(piece, nextSheet)) {
        sheetStates.push(nextSheet);
      } else {
        unplacedParts.push({
          part: piece.inputRef,
          reason: 'با توجه به نواحی ممنوعه و حاشیه برش، جاگذاری روی ورق ممکن نشد.',
        });
      }
    }
  }

  const totalAreaPerSheetM2 = (sheetWidthMm * sheetHeightMm) / 1_000_000;
  let totalUsedM2 = 0;
  let totalPartsPlaced = 0;

  const sheets: FreeformSheetResult[] = sheetStates.map((st) => {
    const usedAreaM2 = Number(
      (st.parts.reduce((s, p) => s + p.areaMm2, 0) / 1_000_000).toFixed(4),
    );
    const totalAreaM2 = Number(totalAreaPerSheetM2.toFixed(4));
    totalUsedM2 += usedAreaM2;
    totalPartsPlaced += st.parts.length;
    return {
      sheetNumber: st.sheetNumber,
      stock: st.stock,
      widthMm: sheetWidthMm,
      heightMm: sheetHeightMm,
      edgeClearanceMm,
      minSeparationMm,
      parts: st.parts,
      exclusionZones: st.zones,
      usedAreaM2,
      totalAreaM2,
      wasteAreaM2: Number(Math.max(0, totalAreaM2 - usedAreaM2).toFixed(4)),
      efficiency: totalAreaM2 > 0 ? Number(((usedAreaM2 / totalAreaM2) * 100).toFixed(1)) : 0,
    };
  });

  const totalAreaM2 = Number((sheets.length * totalAreaPerSheetM2).toFixed(4));

  return {
    sheets,
    unplacedParts,
    totalPartsPlaced,
    totalSheets: sheets.length,
    totalAreaM2,
    usedAreaM2: Number(totalUsedM2.toFixed(4)),
    overallEfficiency: totalAreaM2 > 0 ? Number(((totalUsedM2 / totalAreaM2) * 100).toFixed(1)) : 0,
  };
}

/**
 * استخراج اشکال هندسی SVG (<rect>, <circle>, <ellipse>, <polygon>, <polyline>, <path>)
 */
export function parseFreeformSvg(svgContent: string): FreeformPartInput[] {
  const parts: FreeformPartInput[] = [];
  const attr = (tag: string, name: string): string | null => {
    const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
    return m ? m[1] : null;
  };
  const num = (v: string | null, fallback = 0): number => {
    if (!v) return fallback;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  };

  let idx = 1;

  // <rect>
  for (const m of svgContent.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = m[0];
    const w = num(attr(tag, 'width'));
    const h = num(attr(tag, 'height'));
    if (w >= 5 && h >= 5) {
      parts.push({
        id: `svg-rect-${idx++}`,
        name: attr(tag, 'id') || `مستطیل SVG ${idx - 1}`,
        kind: 'rect',
        widthMm: Math.round(w),
        heightMm: Math.round(h),
        count: 1,
      });
    }
  }

  // <circle>
  for (const m of svgContent.matchAll(/<circle\b[^>]*>/gi)) {
    const tag = m[0];
    const r = num(attr(tag, 'r'));
    if (r >= 2.5) {
      parts.push({
        id: `svg-circle-${idx++}`,
        name: attr(tag, 'id') || `دایره SVG ${idx - 1}`,
        kind: 'circle',
        diameterMm: Math.round(r * 2),
        count: 1,
      });
    }
  }

  // <ellipse>
  for (const m of svgContent.matchAll(/<ellipse\b[^>]*>/gi)) {
    const tag = m[0];
    const rx = num(attr(tag, 'rx'));
    const ry = num(attr(tag, 'ry'));
    if (rx >= 2.5 && ry >= 2.5) {
      parts.push({
        id: `svg-ellipse-${idx++}`,
        name: attr(tag, 'id') || `بیضی SVG ${idx - 1}`,
        kind: 'ellipse',
        widthMm: Math.round(rx * 2),
        heightMm: Math.round(ry * 2),
        count: 1,
      });
    }
  }

  // <polygon> / <polyline>
  for (const m of svgContent.matchAll(/<(polygon|polyline)\b[^>]*>/gi)) {
    const tag = m[0];
    const ptsAttr = attr(tag, 'points') || '';
    const coords = ptsAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const pts: Point2D[] = [];
    for (let i = 0; i + 1 < coords.length; i += 2) {
      pts.push({ x: coords[i], y: coords[i + 1] });
    }
    if (pts.length >= 3) {
      parts.push({
        id: `svg-poly-${idx++}`,
        name: attr(tag, 'id') || `چندضلعی SVG ${idx - 1}`,
        kind: 'custom',
        vertices: normalizePolygonToOrigin(pts),
        count: 1,
      });
    }
  }

  // <path d="..."> (M, L, H, V, Z و انحناهای ساده)
  for (const m of svgContent.matchAll(/<path\b[^>]*>/gi)) {
    const tag = m[0];
    const d = attr(tag, 'd');
    if (!d) continue;
    const pts = parseSimpleSvgPath(d);
    if (pts.length >= 3 && polygonAreaMm2(pts) > 10) {
      parts.push({
        id: `svg-path-${idx++}`,
        name: attr(tag, 'id') || `مسیر CNC SVG ${idx - 1}`,
        kind: 'custom',
        vertices: normalizePolygonToOrigin(pts),
        count: 1,
      });
    }
  }

  return parts;
}

function parseSimpleSvgPath(d: string): Point2D[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)/g) || [];
  const pts: Point2D[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;

  const readNum = () => (i < tokens.length ? parseFloat(tokens[i++]) : 0);

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        cx = sx;
        cy = sy;
        continue;
      }
    }

    switch (cmd) {
      case 'M':
        cx = readNum();
        cy = readNum();
        sx = cx;
        sy = cy;
        pts.push({ x: cx, y: cy });
        cmd = 'L';
        break;
      case 'm':
        cx += readNum();
        cy += readNum();
        sx = cx;
        sy = cy;
        pts.push({ x: cx, y: cy });
        cmd = 'l';
        break;
      case 'L':
        cx = readNum();
        cy = readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'l':
        cx += readNum();
        cy += readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'H':
        cx = readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'h':
        cx += readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'V':
        cy = readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'v':
        cy += readNum();
        pts.push({ x: cx, y: cy });
        break;
      case 'Q': {
        const qx = readNum();
        const qy = readNum();
        const ex = readNum();
        const ey = readNum();
        for (let s = 1; s <= 6; s++) {
          const t = s / 6;
          const omt = 1 - t;
          pts.push({
            x: omt * omt * cx + 2 * omt * t * qx + t * t * ex,
            y: omt * omt * cy + 2 * omt * t * qy + t * t * ey,
          });
        }
        cx = ex;
        cy = ey;
        break;
      }
      case 'C': {
        const c1x = readNum();
        const c1y = readNum();
        const c2x = readNum();
        const c2y = readNum();
        const ex = readNum();
        const ey = readNum();
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          const omt = 1 - t;
          pts.push({
            x:
              omt ** 3 * cx +
              3 * omt ** 2 * t * c1x +
              3 * omt * t ** 2 * c2x +
              t ** 3 * ex,
            y:
              omt ** 3 * cy +
              3 * omt ** 2 * t * c1y +
              3 * omt * t ** 2 * c2y +
              t ** 3 * ey,
          });
        }
        cx = ex;
        cy = ey;
        break;
      }
      default:
        i++;
        break;
    }
  }

  return pts;
}

/**
 * استخراج اشکال بسته و دایره‌ها از فایل DXF برای نستینگ آزاد CNC
 */
// Freeform nesting consumes polygons. Subdivide DXF arcs to <= 0.01 mm
// chord error instead of silently replacing them with their endpoint chord.
function expandDxfArcs(vertices: Point2D[], bulges: number[]): Point2D[] {
  const result: Point2D[] = [];
  vertices.forEach((a, i) => {
    result.push(a);
    const b = vertices[(i + 1) % vertices.length]!;
    const k = bulges[i] ?? 0;
    if (k === 0) return;
    const dx = b.x - a.x, dy = b.y - a.y;
    const chord = Math.hypot(dx, dy);
    const radius = chord * (1 + k * k) / (4 * Math.abs(k));
    const sweep = 4 * Math.atan(k);
    const offset = (1 - k * k) / (4 * k);
    const cx = (a.x + b.x) / 2 - dy * offset;
    const cy = (a.y + b.y) / 2 + dx * offset;
    const angle = Math.atan2(a.y - cy, a.x - cx);
    const step = 2 * Math.acos(Math.max(0, 1 - 0.01 / radius));
    const count = Math.max(2, Math.ceil(Math.abs(sweep) / step));
    if (!(radius > 0 && Number.isFinite(radius) && result.length + count <= 100000)) {
      throw new RangeError('Invalid or oversized DXF arc');
    }
    for (let j = 1; j < count; j++) {
      const phi = angle + sweep * j / count;
      result.push({ x: cx + radius * Math.cos(phi), y: cy + radius * Math.sin(phi) });
    }
  });
  return result;
}

export function parseFreeformDxf(dxfContent: string): FreeformPartInput[] {
  const lines = dxfContent.split(/\r?\n/).map((l) => l.trim());
  const parts: FreeformPartInput[] = [];
  let inEntities = false;
  let bulges: number[] = [];
  let pendingBulge = 0;
  let readingUnits = false;
  let closed: boolean | undefined;
  let entity = '';
  let layer = '0';
  let pts: Point2D[] = [];
  let tx: number | null = null;
  let ty: number | null = null;
  let tr: number | null = null;
  let idx = 1;

  const commit = () => {
    if (entity === 'LWPOLYLINE' || entity === 'POLYLINE') {
      if (layer.toUpperCase().startsWith('OP_')) {
        throw new RangeError('Machining layers cannot be nested as independent parts');
      }
      const first = pts[0], last = pts[pts.length - 1];
      if (!first || !last || tx !== null || ty !== null ||
          (closed === false && (first.x !== last.x || first.y !== last.y))) {
        throw new RangeError('Incomplete or open DXF polyline');
      }
    }
    if (bulges.some(Boolean)) pts = expandDxfArcs(pts, bulges);
    bulges = [];
    pendingBulge = 0;
    closed = undefined;
    if ((entity === 'LWPOLYLINE' || entity === 'POLYLINE') && pts.length >= 3) {
      const area = polygonAreaMm2(pts);
      if (area >= 100) {
        parts.push({
          id: `dxf-poly-${idx++}`,
          name: `قطعه چندضلعی ${layer !== '0' ? layer : idx - 1}`,
          kind: 'custom',
          vertices: normalizePolygonToOrigin(pts),
          count: 1,
        });
      }
    } else if (entity === 'CIRCLE' && tr != null && tr >= 10 && layer.toUpperCase() !== 'DRILL_HINGE') {
      parts.push({
        id: `dxf-circle-${idx++}`,
        name: `دایره DXF ${idx - 1}`,
        kind: 'circle',
        diameterMm: Math.round(tr * 2),
        count: 1,
      });
    }
    pts = [];
    tx = null;
    ty = null;
    tr = null;
  };

  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i], 10);
    const val = lines[i + 1];
    if (readingUnits && code === 70 && val !== '4' && val !== '0') {
      throw new RangeError('Expected DXF units in mm');
    }
    readingUnits = code === 9 && val === '$INSUNITS';
    if (code === 2 && val === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (code === 0 && val === 'ENDSEC') {
      commit();
      entity = '';
      inEntities = false;
      continue;
    }
    if (!inEntities) continue;

    if (code === 0) {
      if (entity === 'POLYLINE' && val === 'VERTEX') continue;
      if (['ARC', 'ELLIPSE', 'SPLINE', 'INSERT'].includes(val)) {
        throw new RangeError('Unsupported DXF entity: ' + val);
      }
      commit();
      entity = val;
      layer = '0';
      continue;
    }
    if (code === 8) {
      layer = val;
      continue;
    }

    if (entity === 'LWPOLYLINE' || entity === 'POLYLINE') {
      if (code === 70 && closed === undefined) closed = (Number(val) & 1) === 1;
      if (code === 42) {
        const k = Number(val);
        if (!Number.isFinite(k)) throw new RangeError('Invalid DXF bulge');
        if (tx !== null) pendingBulge = k;
        else if (pts.length) bulges[pts.length - 1] = k;
        else throw new RangeError('Missing DXF vertex');
      }
      if (code === 10) {
        if (tx !== null || !val || !Number.isFinite(Number(val))) throw new RangeError('Invalid DXF vertex X');
        tx = Number(val);
      }
      if (code === 20) {
        if (tx === null || !val || !Number.isFinite(Number(val))) throw new RangeError('Invalid DXF vertex Y');
        ty = Number(val);
        if (tx != null && Number.isFinite(tx) && Number.isFinite(ty)) {
          pts.push({ x: tx, y: ty });
          bulges.push(pendingBulge);
          pendingBulge = 0;
          tx = null;
          ty = null;
        }
      }
    } else if (entity === 'CIRCLE') {
      if (code === 40) tr = parseFloat(val);
    }
  }
  commit();

  return parts;
}
