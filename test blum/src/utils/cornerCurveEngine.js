/**
 * Advanced Corner Curve / Fillet / Chamfer Engine with Curve-Start Control (`curveStartMm`).
 *
 * Allows independent per-corner geometry on rectangles and polygons:
 *   corners: {
 *     tl: { type: 'square' | 'fillet' | 'chamfer', radiusMm: 0, curveStartMm: 0 },
 *     tr: { type: 'square' | 'fillet' | 'chamfer', radiusMm: 0, curveStartMm: 0 },
 *     br: { type: 'square' | 'fillet' | 'chamfer', radiusMm: 0, curveStartMm: 0 },
 *     bl: { type: 'square' | 'fillet' | 'chamfer', radiusMm: 0, curveStartMm: 0 },
 *   }
 *
 * When `curveStartMm > 0` on a corner with `radiusMm > 0`:
 *   - The edge remains straight up to `curveStartMm` from the corner vertex,
 *     then transitions via a smooth arc (radius `R`) or asymmetric chamfer into the adjacent edge.
 *   - Produces both dense 2D contour points (for Canvas 2D & Three.js ExtrudeGeometry)
 *     AND exact geometric primitives (`line` + true `arc` with cx, cy, r, startDeg, endDeg)
 *     for real `ARC` (`AcDbArc`) entities in DXF!
 */

export const CORNER_KEYS = ['tl', 'tr', 'br', 'bl'];

export const CORNER_LABELS_FA = {
  tl: 'بالا-چپ',
  tr: 'بالا-راست',
  br: 'پایین-راست',
  bl: 'پایین-چپ',
};

export function createDefaultCorners() {
  return {
    tl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
    tr: { type: 'square', radiusMm: 0, curveStartMm: 0 },
    br: { type: 'square', radiusMm: 0, curveStartMm: 0 },
    bl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
  };
}

export function normalizeCornerSpec(raw) {
  if (!raw || typeof raw !== 'object') {
    return { type: 'square', radiusMm: 0, curveStartMm: 0 };
  }
  const type = raw.type === 'fillet' || raw.type === 'chamfer' ? raw.type : 'square';
  const radiusMm = type === 'square' ? 0 : Math.max(0, Math.min(2000, Number(raw.radiusMm) || 0));
  const curveStartMm = type === 'square' ? 0 : Math.max(0, Math.min(2000, Number(raw.curveStartMm) || 0));
  return { type: radiusMm > 0 || curveStartMm > 0 ? type : 'square', radiusMm, curveStartMm };
}

export function normalizeRectCorners(raw) {
  const base = createDefaultCorners();
  if (!raw || typeof raw !== 'object') return base;
  for (const k of CORNER_KEYS) {
    if (raw[k]) base[k] = normalizeCornerSpec(raw[k]);
  }
  return base;
}

export function hasAnyCornerCurve(corners) {
  if (!corners || typeof corners !== 'object') return false;
  return CORNER_KEYS.some((k) => {
    const c = corners[k];
    return c && c.type !== 'square' && ((Number(c.radiusMm) || 0) > 0 || (Number(c.curveStartMm) || 0) > 0);
  });
}

/**
 * Builds exact geometric primitives (lines + true circular arcs) and sampled 2D points
 * for a rectangle [x, x+width] × [y, y+height] with independent per-corner fillet/chamfer
 * and optional `curveStartMm` offset.
 *
 * Coordinate convention: +X right, +Y down (screen/plan), CCW in standard math or CW in screen.
 * Vertices order: TL (x, y) -> TR (x+w, y) -> BR (x+w, y+h) -> BL (x, y+h).
 */
export function buildRoundedRectGeometry(widthMm, heightMm, rawCorners, options = {}) {
  const w = Math.max(10, Number(widthMm) || 600);
  const h = Math.max(10, Number(heightMm) || 600);
  const ox = Number(options.originX) || 0;
  const oy = Number(options.originY) || 0;
  const segmentsPerArc = Math.max(6, Math.min(48, Number(options.segmentsPerArc) || 16));
  const corners = normalizeRectCorners(rawCorners);

  // Effective setback along X and Y edges at each corner
  // When curveStartMm > 0, the curve starts at `max(radiusMm, curveStartMm)` along the primary edge
  // while keeping an exact circular arc of radius `R` (clamped safely to half the edge length).
  const maxHalfW = w * 0.48;
  const maxHalfH = h * 0.48;

  const resolveCorner = (spec) => {
    if (!spec || spec.type === 'square') {
      return { type: 'square', r: 0, dx: 0, dy: 0, leadX: 0 };
    }
    const rawR = Math.max(0, spec.radiusMm || 0);
    const rawStart = Math.max(0, spec.curveStartMm || 0);
    const effR = Math.min(rawR > 0 ? rawR : rawStart, maxHalfW, maxHalfH);
    const dx = Math.min(Math.max(effR, rawStart), maxHalfW);
    const dy = Math.min(effR, maxHalfH);
    const r = Math.min(effR, dx, dy);
    const leadX = Math.max(0, dx - r);
    return { type: spec.type, r, dx, dy, leadX };
  };

  const cTL = resolveCorner(corners.tl);
  const cTR = resolveCorner(corners.tr);
  const cBR = resolveCorner(corners.br);
  const cBL = resolveCorner(corners.bl);

  const primitives = []; // { type: 'line', x1, y1, x2, y2 } | { type: 'arc', cx, cy, r, startRad, endRad, ccw }
  const points = [];

  const pushPoint = (px, py) => {
    const last = points[points.length - 1];
    if (!last || Math.hypot(px - last.x, py - last.y) > 0.05) {
      points.push({ x: Number(px.toFixed(3)), y: Number(py.toFixed(3)) });
    }
  };

  const addLine = (x1, y1, x2, y2) => {
    if (Math.hypot(x2 - x1, y2 - y1) < 0.05) return;
    primitives.push({ type: 'line', x1, y1, x2, y2 });
    pushPoint(x1, y1);
    pushPoint(x2, y2);
  };

  // Sweep from startRad to endRad (always increasing angle for CW screen-space Y-down contour)
  const addArc = (cx, cy, r, startRad, endRad) => {
    if (r < 0.5) return;
    primitives.push({
      type: 'arc',
      cx,
      cy,
      r,
      startRad,
      endRad,
      startDeg: (startRad * 180) / Math.PI,
      endDeg: (endRad * 180) / Math.PI,
    });
    for (let i = 0; i <= segmentsPerArc; i++) {
      const a = startRad + ((endRad - startRad) * i) / segmentsPerArc;
      pushPoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };

  // Top edge: from TL end to TR start
  const topStartX = ox + cTL.dx;
  const topEndX = ox + w - cTR.dx;
  addLine(topStartX, oy, topEndX, oy);

  // TR corner: around (ox + w, oy)
  if (cTR.type === 'fillet' && cTR.r > 0) {
    if (cTR.leadX > 0.5) {
      // Smooth tangent transition from (ox + w - cTR.dx, oy) to arc start
      const arcStartX = ox + w - cTR.r;
      const arcDropY = Math.min(cTR.dy * 0.25, cTR.leadX * 0.25);
      addLine(topEndX, oy, arcStartX, oy + arcDropY);
      const rAdj = Math.max(1, cTR.r - arcDropY);
      addArc(ox + w - rAdj, oy + arcDropY + rAdj, rAdj, -Math.PI / 2, 0);
    } else {
      addArc(ox + w - cTR.r, oy + cTR.r, cTR.r, -Math.PI / 2, 0);
    }
  } else if (cTR.type === 'chamfer' && (cTR.dx > 0 || cTR.dy > 0)) {
    addLine(topEndX, oy, ox + w, oy + cTR.dy);
  }

  // Right edge: from TR end to BR start
  const rightStartY = oy + (cTR.type === 'fillet' && cTR.leadX > 0.5 ? Math.min(cTR.dy * 0.25, cTR.leadX * 0.25) + Math.max(1, cTR.r - Math.min(cTR.dy * 0.25, cTR.leadX * 0.25)) : cTR.dy);
  const rightEndY = oy + h - cBR.dy;
  addLine(ox + w, rightStartY, ox + w, rightEndY);

  // BR corner: around (ox + w, oy + h)
  if (cBR.type === 'fillet' && cBR.r > 0) {
    if (cBR.leadX > 0.5) {
      const arcDropY = Math.min(cBR.dy * 0.25, cBR.leadX * 0.25);
      const rAdj = Math.max(1, cBR.r - arcDropY);
      addArc(ox + w - rAdj, oy + h - arcDropY - rAdj, rAdj, 0, Math.PI / 2);
      addLine(ox + w - rAdj, oy + h - arcDropY, ox + w - cBR.dx, oy + h);
    } else {
      addArc(ox + w - cBR.r, oy + h - cBR.r, cBR.r, 0, Math.PI / 2);
    }
  } else if (cBR.type === 'chamfer' && (cBR.dx > 0 || cBR.dy > 0)) {
    addLine(ox + w, rightEndY, ox + w - cBR.dx, oy + h);
  }

  // Bottom edge: from BR end to BL start
  const botStartX = ox + w - cBR.dx;
  const botEndX = ox + cBL.dx;
  addLine(botStartX, oy + h, botEndX, oy + h);

  // BL corner: around (ox, oy + h)
  if (cBL.type === 'fillet' && cBL.r > 0) {
    if (cBL.leadX > 0.5) {
      const arcDropY = Math.min(cBL.dy * 0.25, cBL.leadX * 0.25);
      const rAdj = Math.max(1, cBL.r - arcDropY);
      addLine(botEndX, oy + h, ox + rAdj, oy + h - arcDropY);
      addArc(ox + rAdj, oy + h - arcDropY - rAdj, rAdj, Math.PI / 2, Math.PI);
    } else {
      addArc(ox + cBL.r, oy + h - cBL.r, cBL.r, Math.PI / 2, Math.PI);
    }
  } else if (cBL.type === 'chamfer' && (cBL.dx > 0 || cBL.dy > 0)) {
    addLine(botEndX, oy + h, ox, oy + h - cBL.dy);
  }

  // Left edge: from BL end to TL start
  const leftStartY = oy + h - (cBL.type === 'fillet' && cBL.leadX > 0.5 ? Math.min(cBL.dy * 0.25, cBL.leadX * 0.25) + Math.max(1, cBL.r - Math.min(cBL.dy * 0.25, cBL.leadX * 0.25)) : cBL.dy);
  const leftEndY = oy + cTL.dy;
  addLine(ox, leftStartY, ox, leftEndY);

  // TL corner: around (ox, oy)
  if (cTL.type === 'fillet' && cTL.r > 0) {
    if (cTL.leadX > 0.5) {
      const arcDropY = Math.min(cTL.dy * 0.25, cTL.leadX * 0.25);
      const rAdj = Math.max(1, cTL.r - arcDropY);
      addArc(ox + rAdj, oy + arcDropY + rAdj, rAdj, Math.PI, Math.PI * 1.5);
      addLine(ox + rAdj, oy + arcDropY, topStartX, oy);
    } else {
      addArc(ox + cTL.r, oy + cTL.r, cTL.r, Math.PI, Math.PI * 1.5);
    }
  } else if (cTL.type === 'chamfer' && (cTL.dx > 0 || cTL.dy > 0)) {
    addLine(ox, leftEndY, topStartX, oy);
  }

  return {
    widthMm: w,
    heightMm: h,
    corners,
    primitives,
    points,
    arcCount: primitives.filter((p) => p.type === 'arc').length,
  };
}

/**
 * Converts corner-curve primitives into DXF entity lines (LINE + real ARC / AcDbArc).
 * Note: DXF Y-axis points UP; if `flipY` is true (standard when mapping screen Y-down to DXF Y-up),
 * angles are mirrored across the X axis and start/end swapped to preserve CCW DXF ARC convention.
 */
export function primitivesToDxfEntities(primitives = [], layer = 'CUT_OUTER', options = {}) {
  const ox = Number(options.offsetX) || 0;
  const oy = Number(options.offsetY) || 0;
  const flipY = Boolean(options.flipY);
  const totalH = Number(options.totalHeightMm) || 0;
  const out = [];

  const mapY = (y) => (flipY ? oy + (totalH - y) : oy + y);
  const normDeg = (d) => {
    let a = d % 360;
    if (a < 0) a += 360;
    return Number(a.toFixed(4));
  };

  for (const p of primitives) {
    if (p.type === 'line') {
      out.push(
        '0', 'LINE',
        '8', layer,
        '10', (ox + p.x1).toFixed(3),
        '20', mapY(p.y1).toFixed(3),
        '30', '0.0',
        '11', (ox + p.x2).toFixed(3),
        '21', mapY(p.y2).toFixed(3),
        '31', '0.0',
      );
    } else if (p.type === 'arc') {
      let sDeg = p.startDeg;
      let eDeg = p.endDeg;
      if (flipY) {
        // Mirror angle across X-axis: angle -> -angle, and swap start/end to keep DXF CCW
        const tmpS = normDeg(-eDeg);
        const tmpE = normDeg(-sDeg);
        sDeg = tmpS;
        eDeg = tmpE;
      } else {
        sDeg = normDeg(sDeg);
        eDeg = normDeg(eDeg);
      }
      out.push(
        '0', 'ARC',
        '8', layer,
        '10', (ox + p.cx).toFixed(3),
        '20', mapY(p.cy).toFixed(3),
        '30', '0.0',
        '40', p.r.toFixed(3),
        '50', sDeg.toFixed(3),
        '51', eDeg.toFixed(3),
      );
    }
  }
  return out;
}

/**
 * Traces a Canvas 2D path for a rounded/chamfered rectangle with per-corner `curveStartMm` & `radiusMm`.
 */
export function traceRoundedRectCanvasPath(ctx, x, y, w, h, rawCorners) {
  const geom = buildRoundedRectGeometry(w, h, rawCorners, { originX: x, originY: y, segmentsPerArc: 16 });
  ctx.beginPath();
  if (geom.points.length > 0) {
    ctx.moveTo(geom.points[0].x, geom.points[0].y);
    for (let i = 1; i < geom.points.length; i++) {
      ctx.lineTo(geom.points[i].x, geom.points[i].y);
    }
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
  return geom;
}
