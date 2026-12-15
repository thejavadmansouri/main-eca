/**
 * Precision CNC Geometric Shape Builder Engine (Positive & Negative Volumes).
 *
 * Allows designing exact geometric CNC shapes with configurable:
 *  - shape: 'circle' | 'arc_sector' | 'rounded_rect' | 'regular_polygon' | 'slot_capsule'
 *  - radiusMm, widthMm, heightMm, sides, startAngleDeg, sweepAngleDeg, rotationDeg
 *  - targetFace: 'door' | 'back' | 'left_side' | 'right_side' | 'top' | 'bottom' | 'countertop'
 *  - operation: 'negative' (through-cut / pocket cutout) | 'positive' (extruded CNC relief/appliqué part)
 *  - depthMm (pocket/cut depth or positive extrusion thickness)
 *
 * Outputs exact 2D primitives (`circle` / `arc` / `line`), sampled polygon contours,
 * DXF entities (real `CIRCLE`, `ARC`, `LINE`), and Cutlist / CNC operations.
 */

export const CNC_SHAPE_TYPES = [
  { id: 'circle', labelFa: 'دایره دقیق (شعاع R)' },
  { id: 'arc_sector', labelFa: 'قوس / سکتور زاویه‌دار' },
  { id: 'rounded_rect', labelFa: 'مستطیل با کنج کِرو' },
  { id: 'regular_polygon', labelFa: 'چندضلعی منتظم (N ضلع)' },
  { id: 'slot_capsule', labelFa: 'لوبیایی / اسلات کپسولی' },
];

export const CNC_FACE_TARGETS = [
  { id: 'door', labelFa: 'درب (جلو)' },
  { id: 'back', labelFa: 'پنل پشتی' },
  { id: 'left_side', labelFa: 'بدنه چپ' },
  { id: 'right_side', labelFa: 'بدنه راست' },
  { id: 'top', labelFa: 'سقف' },
  { id: 'bottom', labelFa: 'کف' },
  { id: 'countertop', labelFa: 'صفحه رویه' },
];

const clamp = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};

export function normalizeCncGeometricShape(raw = {}) {
  const validShapes = new Set(CNC_SHAPE_TYPES.map((s) => s.id));
  const validFaces = new Set(CNC_FACE_TARGETS.map((f) => f.id));
  const shape = validShapes.has(raw.shape) ? raw.shape : 'circle';
  const targetFace = validFaces.has(raw.targetFace) ? raw.targetFace : 'door';
  const operation = raw.operation === 'positive' ? 'positive' : 'negative';

  const radiusMm = clamp(raw.radiusMm, 5, 1500, 80);
  const widthMm = clamp(raw.widthMm, 10, 3000, radiusMm * 2);
  const heightMm = clamp(raw.heightMm, 10, 3000, shape === 'slot_capsule' ? Math.max(20, radiusMm) : radiusMm * 2);
  const cornerRadiusMm = clamp(raw.cornerRadiusMm, 0, Math.min(widthMm, heightMm) / 2, 20);
  const sides = Math.round(clamp(raw.sides, 3, 24, 6));
  const startAngleDeg = clamp(raw.startAngleDeg, -360, 360, 0);
  const sweepAngleDeg = clamp(raw.sweepAngleDeg, 10, 360, 180);
  const rotationDeg = clamp(raw.rotationDeg, -360, 360, 0);
  const xMm = clamp(raw.xMm, 0, 4000, 200);
  const yMm = clamp(raw.yMm, 0, 4000, 200);
  const throughCut = operation === 'negative' && raw.throughCut !== false;
  const depthMm = clamp(raw.depthMm, 1, 80, operation === 'positive' ? 16 : 18);

  return {
    id: raw.id || `cncshp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: raw.label || (operation === 'positive' ? 'حجم مثبت CNC' : 'حجم منفی CNC'),
    shape,
    targetFace,
    operation,
    xMm,
    yMm,
    radiusMm,
    widthMm,
    heightMm,
    cornerRadiusMm,
    sides,
    startAngleDeg,
    sweepAngleDeg,
    rotationDeg,
    throughCut,
    depthMm,
    materialId: raw.materialId || null,
  };
}

function rotatePoint(px, py, cx, cy, deg) {
  if (!deg) return { x: px, y: py };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

/**
 * Generates exact 2D sampled contour points (for 2D/3D preview & polygon CNC)
 * and exact DXF geometric primitives (`circle`, `arc`, `line`).
 */
export function buildCncShapeGeometry(rawShape) {
  const s = normalizeCncGeometricShape(rawShape);
  const cx = s.xMm;
  const cy = s.yMm;
  const points = [];
  const primitives = [];

  if (s.shape === 'circle') {
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      points.push({ x: Number((cx + Math.cos(a) * s.radiusMm).toFixed(2)), y: Number((cy + Math.sin(a) * s.radiusMm).toFixed(2)) });
    }
    primitives.push({ type: 'circle', cx, cy, r: s.radiusMm });
  } else if (s.shape === 'arc_sector') {
    const startDeg = s.startAngleDeg + s.rotationDeg;
    const endDeg = startDeg + s.sweepAngleDeg;
    const startRad = (startDeg * Math.PI) / 180;
    const endRad = (endDeg * Math.PI) / 180;
    const segs = Math.max(8, Math.round((s.sweepAngleDeg / 360) * 48));
    points.push({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
    for (let i = 0; i <= segs; i++) {
      const a = startRad + ((endRad - startRad) * i) / segs;
      points.push({ x: Number((cx + Math.cos(a) * s.radiusMm).toFixed(2)), y: Number((cy + Math.sin(a) * s.radiusMm).toFixed(2)) });
    }
    const pStart = { x: cx + Math.cos(startRad) * s.radiusMm, y: cy + Math.sin(startRad) * s.radiusMm };
    const pEnd = { x: cx + Math.cos(endRad) * s.radiusMm, y: cy + Math.sin(endRad) * s.radiusMm };
    primitives.push({ type: 'line', x1: cx, y1: cy, x2: pStart.x, y2: pStart.y });
    primitives.push({ type: 'arc', cx, cy, r: s.radiusMm, startDeg, endDeg });
    primitives.push({ type: 'line', x1: pEnd.x, y1: pEnd.y, x2: cx, y2: cy });
  } else if (s.shape === 'regular_polygon') {
    const baseRad = (s.rotationDeg * Math.PI) / 180;
    for (let i = 0; i < s.sides; i++) {
      const a = baseRad + (i / s.sides) * Math.PI * 2;
      points.push({ x: Number((cx + Math.cos(a) * s.radiusMm).toFixed(2)), y: Number((cy + Math.sin(a) * s.radiusMm).toFixed(2)) });
    }
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      primitives.push({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  } else if (s.shape === 'slot_capsule') {
    const hw = Math.max(s.widthMm / 2, s.heightMm / 2);
    const r = Math.min(s.heightMm / 2, hw);
    const straightHalf = Math.max(0, hw - r);
    const segs = 16;
    const rawPts = [];
    // Right semicircle
    for (let i = 0; i <= segs; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / segs;
      rawPts.push({ x: cx + straightHalf + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    // Left semicircle
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / segs;
      rawPts.push({ x: cx - straightHalf + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    for (const p of rawPts) {
      const rp = rotatePoint(p.x, p.y, cx, cy, s.rotationDeg);
      points.push({ x: Number(rp.x.toFixed(2)), y: Number(rp.y.toFixed(2)) });
    }
    const cRight = rotatePoint(cx + straightHalf, cy, cx, cy, s.rotationDeg);
    const cLeft = rotatePoint(cx - straightHalf, cy, cx, cy, s.rotationDeg);
    primitives.push({ type: 'arc', cx: cRight.x, cy: cRight.y, r, startDeg: -90 + s.rotationDeg, endDeg: 90 + s.rotationDeg });
    primitives.push({ type: 'arc', cx: cLeft.x, cy: cLeft.y, r, startDeg: 90 + s.rotationDeg, endDeg: 270 + s.rotationDeg });
    const t1 = rotatePoint(cx - straightHalf, cy - r, cx, cy, s.rotationDeg);
    const t2 = rotatePoint(cx + straightHalf, cy - r, cx, cy, s.rotationDeg);
    const b1 = rotatePoint(cx + straightHalf, cy + r, cx, cy, s.rotationDeg);
    const b2 = rotatePoint(cx - straightHalf, cy + r, cx, cy, s.rotationDeg);
    primitives.push({ type: 'line', x1: t1.x, y1: t1.y, x2: t2.x, y2: t2.y });
    primitives.push({ type: 'line', x1: b1.x, y1: b1.y, x2: b2.x, y2: b2.y });
  } else {
    // rounded_rect
    const hw = s.widthMm / 2;
    const hh = s.heightMm / 2;
    const r = Math.min(s.cornerRadiusMm, hw, hh);
    const corners = [
      { ccx: cx + hw - r, ccy: cy - hh + r, sA: -Math.PI / 2, eA: 0 },
      { ccx: cx + hw - r, ccy: cy + hh - r, sA: 0, eA: Math.PI / 2 },
      { ccx: cx - hw + r, ccy: cy + hh - r, sA: Math.PI / 2, eA: Math.PI },
      { ccx: cx - hw + r, ccy: cy - hh + r, sA: Math.PI, eA: Math.PI * 1.5 },
    ];
    const segs = 8;
    for (const c of corners) {
      if (r < 1) {
        const rp = rotatePoint(c.ccx, c.ccy, cx, cy, s.rotationDeg);
        points.push({ x: Number(rp.x.toFixed(2)), y: Number(rp.y.toFixed(2)) });
      } else {
        for (let i = 0; i <= segs; i++) {
          const a = c.sA + ((c.eA - c.sA) * i) / segs;
          const rp = rotatePoint(c.ccx + Math.cos(a) * r, c.ccy + Math.sin(a) * r, cx, cy, s.rotationDeg);
          points.push({ x: Number(rp.x.toFixed(2)), y: Number(rp.y.toFixed(2)) });
        }
        const rc = rotatePoint(c.ccx, c.ccy, cx, cy, s.rotationDeg);
        primitives.push({
          type: 'arc',
          cx: rc.x,
          cy: rc.y,
          r,
          startDeg: (c.sA * 180) / Math.PI + s.rotationDeg,
          endDeg: (c.eA * 180) / Math.PI + s.rotationDeg,
        });
      }
    }
    // Straight edges between corner arcs
    const edgePairs = [
      [{ x: cx - hw + r, y: cy - hh }, { x: cx + hw - r, y: cy - hh }],
      [{ x: cx + hw, y: cy - hh + r }, { x: cx + hw, y: cy + hh - r }],
      [{ x: cx + hw - r, y: cy + hh }, { x: cx - hw + r, y: cy + hh }],
      [{ x: cx - hw, y: cy + hh - r }, { x: cx - hw, y: cy - hh + r }],
    ];
    for (const [p1, p2] of edgePairs) {
      const rp1 = rotatePoint(p1.x, p1.y, cx, cy, s.rotationDeg);
      const rp2 = rotatePoint(p2.x, p2.y, cx, cy, s.rotationDeg);
      if (Math.hypot(rp2.x - rp1.x, rp2.y - rp1.y) > 0.5) {
        primitives.push({ type: 'line', x1: rp1.x, y1: rp1.y, x2: rp2.x, y2: rp2.y });
      }
    }
  }

  // Compute bounding box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    spec: s,
    points,
    primitives,
    bbox: {
      minX: Number.isFinite(minX) ? minX : cx - s.radiusMm,
      maxX: Number.isFinite(maxX) ? maxX : cx + s.radiusMm,
      minY: Number.isFinite(minY) ? minY : cy - s.radiusMm,
      maxY: Number.isFinite(maxY) ? maxY : cy + s.radiusMm,
      widthMm: Number.isFinite(maxX - minX) ? Math.max(10, Math.round(maxX - minX)) : s.widthMm,
      heightMm: Number.isFinite(maxY - minY) ? Math.max(10, Math.round(maxY - minY)) : s.heightMm,
    },
  };
}

/**
 * Shifts a list of CNC geometric primitives (`circle`, `arc`, `line`) by (dx, dy).
 */
export function translateCncPrimitives(primitives = [], dx = 0, dy = 0) {
  return (primitives || []).map((pr) => {
    if (!pr) return null;
    if (pr.type === 'circle') {
      return { ...pr, cx: Number((pr.cx + dx).toFixed(3)), cy: Number((pr.cy + dy).toFixed(3)) };
    }
    if (pr.type === 'arc') {
      return { ...pr, cx: Number((pr.cx + dx).toFixed(3)), cy: Number((pr.cy + dy).toFixed(3)) };
    }
    if (pr.type === 'line') {
      return {
        ...pr,
        x1: Number((pr.x1 + dx).toFixed(3)),
        y1: Number((pr.y1 + dy).toFixed(3)),
        x2: Number((pr.x2 + dx).toFixed(3)),
        y2: Number((pr.y2 + dy).toFixed(3)),
      };
    }
    return pr;
  }).filter(Boolean);
}

/**
 * Converts CNC geometric primitives (`circle`, `arc`, `line`) into real AutoCAD R12 DXF entities.
 */
export function cncPrimitivesToDxfEntities(primitives = [], layer = 'CNC_MILLING', opts = {}) {
  const offsetX = Number(opts.offsetX) || 0;
  const offsetY = Number(opts.offsetY) || 0;
  const originX = Number(opts.originX) || 0;
  const originY = Number(opts.originY) || 0;
  const flipY = Boolean(opts.flipY);
  const totalHeightMm = Number(opts.totalHeightMm) || 0;

  const mapX = (x) => offsetX + (Number(x) - originX);
  const mapY = (y) => {
    const ly = Number(y) - originY;
    return offsetY + (flipY ? totalHeightMm - ly : ly);
  };
  const normDeg = (d) => ((Number(d) % 360) + 360) % 360;

  const lines = [];
  for (const pr of primitives || []) {
    if (!pr) continue;
    if (pr.type === 'circle') {
      const r = Math.max(1, Number(pr.r) || 10);
      lines.push(
        '0', 'CIRCLE',
        '8', layer,
        '10', mapX(pr.cx).toFixed(3),
        '20', mapY(pr.cy).toFixed(3),
        '40', r.toFixed(3),
      );
    } else if (pr.type === 'arc') {
      const r = Math.max(1, Number(pr.r) || 10);
      const sDeg = flipY ? normDeg(-pr.endDeg) : normDeg(pr.startDeg);
      const eDeg = flipY ? normDeg(-pr.startDeg) : normDeg(pr.endDeg);
      lines.push(
        '0', 'ARC',
        '8', layer,
        '10', mapX(pr.cx).toFixed(3),
        '20', mapY(pr.cy).toFixed(3),
        '40', r.toFixed(3),
        '50', sDeg.toFixed(3),
        '51', eDeg.toFixed(3),
      );
    } else if (pr.type === 'line') {
      lines.push(
        '0', 'LINE',
        '8', layer,
        '10', mapX(pr.x1).toFixed(3),
        '20', mapY(pr.y1).toFixed(3),
        '11', mapX(pr.x2).toFixed(3),
        '21', mapY(pr.y2).toFixed(3),
      );
    }
  }
  return lines;
}

/**
 * Converts a unit's `cncShapes[]` into:
 *  - `negativeCutouts[]` (for attaching to host panel cutouts -> CNC_MILLING / DXF)
 *  - `positiveParts[]` (standalone CNC-routed overlay/relief pieces added to Cutlist & DXF)
 */
export function resolveUnitCncShapesForProduction(unit) {
  const shapes = Array.isArray(unit?.cncShapes) ? unit.cncShapes : [];
  const negativeCutouts = [];
  const positiveParts = [];

  for (const raw of shapes) {
    const geom = buildCncShapeGeometry(raw);
    const s = geom.spec;
    if (s.operation === 'negative') {
      if (s.shape === 'circle') {
        negativeCutouts.push({
          id: s.id,
          source: 'cnc_shape_negative',
          label: s.label,
          targetPanel: s.targetFace,
          shape: 'circle',
          xMm: Math.max(0, Math.round(s.xMm - s.radiusMm)),
          yMm: Math.max(0, Math.round(s.yMm - s.radiusMm)),
          widthMm: Math.round(s.radiusMm * 2),
          heightMm: Math.round(s.radiusMm * 2),
          diameterMm: Math.round(s.radiusMm * 2),
          throughCut: s.throughCut,
          pocketDepthMm: s.throughCut ? null : s.depthMm,
          depthMm: s.depthMm,
          bboxMinX: geom.bbox.minX,
          bboxMinY: geom.bbox.minY,
          primitives: geom.primitives,
          spec: s,
        });
      } else {
        const localPts = geom.points.map((p) => ({
          x: Number((p.x - geom.bbox.minX).toFixed(2)),
          y: Number((p.y - geom.bbox.minY).toFixed(2)),
        }));
        negativeCutouts.push({
          id: s.id,
          source: 'cnc_shape_negative',
          label: s.label,
          targetPanel: s.targetFace,
          shape: 'polygon',
          shapeKind: s.shape,
          xMm: Math.max(0, Math.round(geom.bbox.minX)),
          yMm: Math.max(0, Math.round(geom.bbox.minY)),
          widthMm: geom.bbox.widthMm,
          heightMm: geom.bbox.heightMm,
          polygonPoints: localPts,
          throughCut: s.throughCut,
          pocketDepthMm: s.throughCut ? null : s.depthMm,
          depthMm: s.depthMm,
          bboxMinX: geom.bbox.minX,
          bboxMinY: geom.bbox.minY,
          primitives: geom.primitives,
          spec: s,
        });
      }
    } else {
      // Positive volume: CNC-cut relief/appliqué piece added directly to Cutlist!
      const localContour = geom.points.map((p) => ({
        x: Number((p.x - geom.bbox.minX).toFixed(2)),
        y: Number((p.y - geom.bbox.minY).toFixed(2)),
      }));
      const localPrimitives = translateCncPrimitives(geom.primitives, -geom.bbox.minX, -geom.bbox.minY);
      positiveParts.push({
        id: `${unit?.id || 'u'}_pos_${s.id}`,
        name: `حجم مثبت CNC — ${s.label} (${s.targetFace})`,
        partType: 'cnc_positive_volume',
        role: 'cnc_positive',
        w: geom.bbox.widthMm,
        h: geom.bbox.heightMm,
        width: geom.bbox.widthMm,
        height: geom.bbox.heightMm,
        length: geom.bbox.heightMm,
        qty: 1,
        count: 1,
        thickness: s.depthMm,
        materialId: s.materialId || unit?.doorMaterialId || 'mdf_16_white',
        edges: { top: 0, bottom: 0, left: 0, right: 0 },
        contour: localContour,
        cncPrimitives: localPrimitives,
        isCnc: true,
        cncReasons: [`حجم مثبت CNC (${s.shape})`],
        features: { hasCNC: true, cncType: 'positive_relief' },
        meta: { shapeId: s.id, targetFace: s.targetFace, shape: s.shape, radiusMm: s.radiusMm, rotationDeg: s.rotationDeg, depthMm: s.depthMm },
      });
    }
  }

  return { negativeCutouts, positiveParts };
}
