import { arcThrough, bestSnap, intersectSegments, offsetPolyline, offsetSegment } from './cadKernel.js';
import {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  DEFAULT_WALL_MOUNT_HEIGHT_MM,
  freeWallPolygon,
  computeWallRects,
  columnRect,
  openingRect,
  wallSpanForSide,
} from './roomGeometry.js';
import { normalizeLocalizedDigits } from './numericInput.js';
import { saveTextFile } from './saveFile.js';
import { UNIT_TYPE_TO_TEMPLATE } from './unitPresets.js';
import { evaluatePartRouting, isNonRectangularContour } from './workflowGenerator.js';
import { computeKitchenLayout } from './kitchenLayoutEngine.js';

export const CAD_MIN_RADIUS_MM = 1;
export const MIN_CIRCLE_RADIUS_MM = CAD_MIN_RADIUS_MM;

const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);

const UTILITY_SNAP_DEFAULTS = {
  water_pipe: { diameterMm: 50, depthFromWallMm: 50, heightMm: 700, elevationMm: 0 },
  gas_pipe: { diameterMm: 45, depthFromWallMm: 45, heightMm: 1400, elevationMm: 0 },
  outlet: { diameterMm: 90, widthMm: 90, depthFromWallMm: 25, heightMm: 90, elevationMm: 1100 },
  hood_vent: { diameterMm: 150, widthMm: 150, depthFromWallMm: 150, heightMm: 150, elevationMm: 2200 },
  package: { diameterMm: 420, widthMm: 420, depthFromWallMm: 320, heightMm: 720, elevationMm: 1350 },
  drain: { diameterMm: 75, depthFromWallMm: 75, heightMm: 500, elevationMm: 0 },
};

/**
 * تبدیل مختصات نمای دیوار ۲D (فاصله از گوشه چپ دیوار و ارتفاع از کف بر حسب mm)
 * به مختصات جهانی بوم (کف y = 0 و سقف y = -H).
 */
export function elevToWorld(offsetMm, elevationMm) {
  const x = Number(offsetMm) || 0;
  const e = Number(elevationMm) || 0;
  return { x, y: e === 0 ? 0 : -e };
}

/**
 * تبدیل معکوس مختصات جهانی بوم نمای دیوار ۲D به { offsetMm, elevationMm }.
 */
export function worldToElev(wx, wy) {
  const offsetMm = Number(wx) || 0;
  const y = Number(wy) || 0;
  return { offsetMm, elevationMm: y === 0 ? 0 : -y };
}

function circleContour(r, cx = 0, cy = 0) {
  const safeR = Math.max(CAD_MIN_RADIUS_MM, Number(r) || CAD_MIN_RADIUS_MM);
  // At least 32 sides and at most 0.1 mm chord deviation; include the four extrema.
  const sides = 4 * Math.ceil(Math.max(32, Math.PI / Math.acos(Math.max(-1, 1 - 0.1 / safeR))) / 4);
  return Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides;
    return { x: cx + safeR * Math.cos(angle), y: cy + safeR * Math.sin(angle) };
  });
}

export const CAD_LAYERS = {
  OUTLINE: { id: 'OUTLINE', label: 'کانتور بیرونی (OUTLINE)', color: '#16a34a', dxfColor: 3, cncRole: 'outline' },
  GROOVE: { id: 'GROOVE', label: 'شیار CNC (GROOVE)', color: '#7c3aed', dxfColor: 6, cncRole: 'groove' },
  DRILL_35: { id: 'DRILL_35', label: 'جای لولا ۳۵mm (DRILL_35)', color: '#ea580c', dxfColor: 1, cncRole: 'drill_35' },
  POCKET: { id: 'POCKET', label: 'پاکت / فاق (POCKET)', color: '#db2777', dxfColor: 4, cncRole: 'pocket' },
  CUTOUT: { id: 'CUTOUT', label: 'برش داخلی (CUTOUT)', color: '#dc2626', dxfColor: 1, cncRole: 'cutout' },
  panels: { id: 'panels', label: 'قطعه برش / صفحه', color: '#16a34a', dxfColor: 3, cncRole: 'outline' },
  cabinets: { id: 'cabinets', label: 'کابینت / باکس', color: '#0284c7', dxfColor: 5, cncRole: 'outline' },
  curves: { id: 'curves', label: 'قوس و دایره CNC', color: '#7c3aed', dxfColor: 6, cncRole: 'curve' },
  walls: { id: 'walls', label: 'دیوار معماری', color: '#475569', dxfColor: 7, cncRole: 'arch' },
  dims: { id: 'dims', label: 'اندازه‌گذاری', color: '#d97706', dxfColor: 2, cncRole: 'arch' },
};

export const CNC_DRAFT_LAYERS = ['OUTLINE', 'GROOVE', 'DRILL_35', 'POCKET', 'CUTOUT'];

export const CAD_TOOLS = [
  { id: 'select', alias: 'ESC', label: 'انتخاب و گره‌ها', group: 'nav' },
  { id: 'line', alias: 'L', label: 'خط (Line)', group: 'draw' },
  { id: 'polyline', alias: 'PL', label: 'چندخطی (Polyline)', group: 'draw' },
  { id: 'rect', alias: 'REC', label: 'مستطیل (Rect)', group: 'draw' },
  { id: 'circle', alias: 'C', label: 'دایره (Circle)', group: 'draw' },
  { id: 'arc', alias: 'A', label: 'کمان ۳ نقطه (Arc)', group: 'draw' },
  { id: 'wall', alias: 'W', label: 'دیوار معماری (Wall)', group: 'draw' },
  { id: 'dim', alias: 'DIM', label: 'اندازه‌گذاری (Dim)', group: 'draw' },
  { id: 'move', alias: 'M', label: 'انتقال (Move)', group: 'modify' },
  { id: 'copy', alias: 'CO', label: 'کپی (Copy)', group: 'modify' },
  { id: 'offset', alias: 'OF', label: 'آفست موازی (Offset)', group: 'modify' },
];

export function createCadId(prefix = 'cad') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function dist2D(a, b) {
  return Math.hypot((b?.x || 0) - (a?.x || 0), (b?.y || 0) - (a?.y || 0));
}

/**
 * قفل زاویه عمود / افق (Ortho F8) یا ۴۵ درجه هنگام نگه داشتن Shift
 */
export function applyOrthoConstraint(basePt, targetPt, orthoEnabled = false, angle45 = false) {
  if (!basePt || !targetPt || (!orthoEnabled && !angle45)) return targetPt;
  const dx = targetPt.x - basePt.x;
  const dy = targetPt.y - basePt.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return targetPt;

  if (angle45) {
    const rad = Math.atan2(dy, dx);
    const snapped = Math.round(rad / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: (basePt.x + len * Math.cos(snapped)),
      y: (basePt.y + len * Math.sin(snapped)),
    };
  }

  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: (targetPt.x), y: (basePt.y) };
  }
  return { x: (basePt.x), y: (targetPt.y) };
}

/**
 * محاسبه قوس عبوری از ۳ نقطه (شروع، میانه روی قوس، پایان)
 */
export function computeThreePointArc(p1, pm, p2) {
  if (!p1 || !pm || !p2) return null;
  const arc = arcThrough(p1, pm, p2);
  if (!arc) {
    return { collinear: true, svgPath: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`, cx: (p1.x + p2.x) / 2, cy: (p1.y + p2.y) / 2, r: 0 };
  }
  const sweepFlag = arc.sweep > 0 ? 1 : 0;
  const largeArcFlag = Math.abs(arc.sweep) > Math.PI ? 1 : 0;
  return { ...arc, collinear: false, sweepFlag, largeArcFlag,
    svgPath: `M ${p1.x} ${p1.y} A ${arc.r} ${arc.r} 0 ${largeArcFlag} ${sweepFlag} ${p2.x} ${p2.y}`,
  };
}

function sweepIntersections(segmentsList, targetPts) {
  const bounds = segmentsList
    .map(([a, b]) => ({
      a,
      b,
      left: Math.min(a.x, b.x),
      right: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y),
      bottom: Math.max(a.y, b.y),
    }))
    .sort((a, b) => a.left - b.left);
  for (let i = 0; i < bounds.length; i++) {
    const a = bounds[i];
    for (let j = i + 1; j < bounds.length && bounds[j].left <= a.right; j++) {
      const b = bounds[j];
      if (b.top > a.bottom || a.top > b.bottom) continue;
      const hit = intersectSegments(a.a, a.b, b.a, b.b);
      if (hit) targetPts.push({ ...hit, type: 'inter', label: 'تقاطع' });
    }
  }
}

/**
 * استخراج نقاط اسنپ اتوکد (Endpoint, Midpoint, Center, Intersection) از اشیاء ترسیم و یونیت‌های اتاق
 */
export function extractSnapTargets(cadEntities = [], layout = null, excludeEntityId = null) {
  const pts = [];
  const segs = [];

  const pushSeg = (a, b) => {
    pts.push({ x: a.x, y: a.y, type: 'end', label: 'نقطه انتهایی' });
    pts.push({ x: b.x, y: b.y, type: 'end', label: 'نقطه انتهایی' });
    pts.push({ x: ((a.x + b.x) / 2), y: ((a.y + b.y) / 2), type: 'mid', label: 'نقطه میانی' });
    segs.push([a, b]);
  };

  (cadEntities || []).forEach((ent) => {
    if (!ent || ent.id === excludeEntityId) return;
    if (ent.type === 'line' || ent.type === 'wall' || ent.type === 'dim') {
      pushSeg({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 });
    } else if (ent.type === 'rect') {
      const p1 = { x: ent.x, y: ent.y };
      const p2 = { x: ent.x + ent.width, y: ent.y };
      const p3 = { x: ent.x + ent.width, y: ent.y + ent.height };
      const p4 = { x: ent.x, y: ent.y + ent.height };
      pushSeg(p1, p2);
      pushSeg(p2, p3);
      pushSeg(p3, p4);
      pushSeg(p4, p1);
      pts.push({ x: (ent.x + ent.width / 2), y: (ent.y + ent.height / 2), type: 'center', label: 'مرکز مستطیل' });
    } else if (ent.type === 'circle') {
      pts.push({ x: ent.cx, y: ent.cy, type: 'center', label: 'مرکز دایره' });
      pts.push({ x: ent.cx + ent.r, y: ent.cy, type: 'end', label: 'ربع دایره' });
      pts.push({ x: ent.cx - ent.r, y: ent.cy, type: 'end', label: 'ربع دایره' });
      pts.push({ x: ent.cx, y: ent.cy + ent.r, type: 'end', label: 'ربع دایره' });
      pts.push({ x: ent.cx, y: ent.cy - ent.r, type: 'end', label: 'ربع دایره' });
    } else if (ent.type === 'arc') {
      pts.push({ x: ent.x1, y: ent.y1, type: 'end', label: 'شروع کمان' });
      pts.push({ x: ent.x2, y: ent.y2, type: 'end', label: 'پایان کمان' });
      const arc = computeThreePointArc({ x: ent.x1, y: ent.y1 }, { x: ent.mx, y: ent.my }, { x: ent.x2, y: ent.y2 });
      if (arc && !arc.collinear) {
        pts.push({ x: (arc.cx), y: (arc.cy), type: 'center', label: 'مرکز کمان' });
      }
    } else if (ent.type === 'polyline' && Array.isArray(ent.points)) {
      for (let i = 0; i < ent.points.length - 1; i++) {
        pushSeg(ent.points[i], ent.points[i + 1]);
      }
      if (ent.closed && ent.points.length >= 3) {
        pushSeg(ent.points[ent.points.length - 1], ent.points[0]);
      }
    }
  });

  // نقاط دیوارهای اتاق و گوشه‌های کابینت‌های موجود (از داخل دیوار تا لبه پایانی)
  if (layout?.backSpanMm) {
    const half = layout.backSpanMm / 2;
    const wg = layout.wallGeometry || computeWallRects(layout);
    const innerY = wg.back.innerStart.y ?? WALL_BACK_INNER_Y_MM;
    pushSeg(wg.back.innerStart, wg.back.innerEnd);
    if (wg.left) {
      pushSeg(wg.left.innerStart, wg.left.innerEnd);
    }
    if (wg.right) {
      pushSeg(wg.right.innerStart, wg.right.innerEnd);
    }

    const pushUnitBox = (u) => {
      const uw = u.widthMm || u.width || 600;
      const ud = u.depthMm || u.depth || 560;
      if (u.wallSide === 'left') {
        const x0 = -half;
        const y0 = u.startMm + innerY;
        const y1 = y0 + uw;
        pushSeg({ x: x0, y: y0 }, { x: x0 + ud, y: y0 });
        pushSeg({ x: x0 + ud, y: y0 }, { x: x0 + ud, y: y1 });
        pushSeg({ x: x0 + ud, y: y1 }, { x: x0, y: y1 });
      } else if (u.wallSide === 'right') {
        const x1 = half;
        const x0 = x1 - ud;
        const y0 = u.startMm + innerY;
        const y1 = y0 + uw;
        pushSeg({ x: x0, y: y0 }, { x: x1, y: y0 });
        pushSeg({ x: x0, y: y0 }, { x: x0, y: y1 });
        pushSeg({ x: x0, y: y1 }, { x: x1, y: y1 });
      } else {
        const x0 = u.startMm;
        const x1 = x0 + uw;
        const y0 = innerY;
        const y1 = y0 + ud;
        pushSeg({ x: x0, y: y0 }, { x: x1, y: y0 });
        pushSeg({ x: x1, y: y0 }, { x: x1, y: y1 });
        pushSeg({ x: x1, y: y1 }, { x: x0, y: y1 });
        pushSeg({ x: x0, y: y1 }, { x: x0, y: y0 });
      }
    };

    (layout.floorPlacements || []).forEach(pushUnitBox);
    (layout.wallPlacements || []).forEach(pushUnitBox);
  }

  const layoutWg = layout?.wallGeometry || (layout?.backSpanMm ? computeWallRects(layout) : null);
  for (const col of layout?.room?.columns || []) {
    const side = col?.wallSide || 'back';
    if (layoutWg && !layoutWg[side]) continue;
    const r = col?.rect || (layout?.backSpanMm ? columnRect(col, layout).rect : null);
    if (!r) continue;
    const { x, y, width, height } = r;
    const corners = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
    corners.forEach((point, i) => pushSeg(point, corners[(i + 1) % 4]));
  }
  for (const op of layout?.room?.openings || []) {
    const side = op?.wallSide || 'back';
    if (layoutWg && !layoutWg[side]) continue;
    const r = op?.rect || (layout?.backSpanMm ? openingRect(op, layout).rect : null);
    if (!r) continue;
    const { x, y, width, height } = r;
    const corners = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
    corners.forEach((point, i) => pushSeg(point, corners[(i + 1) % 4]));
  }

  for (const ut of layout?.room?.utilities || []) {
    if (!ut) continue;
    const rawSide = ut.wallSide;
    const side =
      rawSide === 'back' || rawSide === 'left' || rawSide === 'right' || rawSide === 'floor'
        ? rawSide
        : 'back';
    if (side !== 'floor' && layoutWg && !layoutWg[side]) continue;

    const defs = UTILITY_SNAP_DEFAULTS[ut.kind] || UTILITY_SNAP_DEFAULTS.water_pipe;
    const isBox = BOX_UTILITY_KINDS.has(ut.kind);
    const diameterMm = Math.max(1, Number(ut.diameterMm ?? ut.sizeMm) || defs.diameterMm);
    const radiusMm = diameterMm / 2;
    const boxWidth = Math.max(
      1,
      Number(ut.widthMm ?? ut.sizeMm ?? ut.diameterMm) || defs.widthMm || defs.diameterMm,
    );
    const depthFromWallMm = Math.max(1, Number(ut.depthFromWallMm ?? ut.depthMm) || defs.depthFromWallMm);
    const runMode = ut.runMode || (ut.subKind === 'gas_riser' ? 'vertical_full' : 'point');
    const centerLabel = ut.label || 'مرکز تأسیسات';

    if (side === 'floor') {
      if (isBox) {
        const cx = Number(ut.planX) || 0;
        const rawPlanY = ut.planY;
        const cy =
          rawPlanY !== undefined && rawPlanY !== null && rawPlanY !== '' && Number.isFinite(Number(rawPlanY))
            ? Number(rawPlanY)
            : 1250;
        const hw = boxWidth / 2;
        const hd = depthFromWallMm / 2;
        const c1 = { x: cx - hw, y: cy - hd };
        const c2 = { x: cx + hw, y: cy - hd };
        const c3 = { x: cx + hw, y: cy + hd };
        const c4 = { x: cx - hw, y: cy + hd };
        pushSeg(c1, c2);
        pushSeg(c2, c3);
        pushSeg(c3, c4);
        pushSeg(c4, c1);
        pts.push({ x: cx, y: cy, type: 'center', label: centerLabel });
        continue;
      }

      if (runMode === 'drawn_path' && Array.isArray(ut.points) && ut.points.length > 0) {
        const floorPts = ut.points
          .filter((p) => p && Number.isFinite(Number(p.planX)) && Number.isFinite(Number(p.planY)))
          .map((p) => ({ x: Number(p.planX), y: Number(p.planY) }));
        if (floorPts.length >= 2) {
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const fp of floorPts) {
            minX = Math.min(minX, fp.x);
            maxX = Math.max(maxX, fp.x);
            minY = Math.min(minY, fp.y);
            maxY = Math.max(maxY, fp.y);
            pts.push({ x: fp.x, y: fp.y, type: 'end', label: 'زانو لوله' });
          }
          for (let i = 0; i < floorPts.length - 1; i++) {
            const a = floorPts[i];
            const b = floorPts[i + 1];
            pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, type: 'mid', label: 'نقطه میانی' });
            segs.push([a, b]);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy);
            if (len > 1e-6) {
              const nx = (-dy / len) * radiusMm;
              const ny = (dx / len) * radiusMm;
              const a1 = { x: a.x + nx, y: a.y + ny };
              const b1 = { x: b.x + nx, y: b.y + ny };
              const a2 = { x: a.x - nx, y: a.y - ny };
              const b2 = { x: b.x - nx, y: b.y - ny };
              pts.push({ ...a1, type: 'end', label: 'لبه لوله' });
              pts.push({ ...b1, type: 'end', label: 'لبه لوله' });
              pts.push({ ...a2, type: 'end', label: 'لبه لوله' });
              pts.push({ ...b2, type: 'end', label: 'لبه لوله' });
              segs.push([a1, b1], [a2, b2]);
            }
          }
          pts.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, type: 'center', label: centerLabel });
          continue;
        }
        if (floorPts.length === 1) {
          const { x: cx, y: cy } = floorPts[0];
          pts.push({ x: cx, y: cy, type: 'center', label: centerLabel });
          pts.push({ x: cx - radiusMm, y: cy, type: 'end', label: 'لبه لوله' });
          pts.push({ x: cx + radiusMm, y: cy, type: 'end', label: 'لبه لوله' });
          pts.push({ x: cx, y: cy - radiusMm, type: 'end', label: 'لبه لوله' });
          pts.push({ x: cx, y: cy + radiusMm, type: 'end', label: 'لبه لوله' });
          continue;
        }
      }

      const cx = Number(ut.planX) || 0;
      const rawPlanY = ut.planY;
      const cy =
        rawPlanY !== undefined && rawPlanY !== null && rawPlanY !== '' && Number.isFinite(Number(rawPlanY))
          ? Number(rawPlanY)
          : 1250;
      pts.push({ x: cx, y: cy, type: 'center', label: centerLabel });
      pts.push({ x: cx - radiusMm, y: cy, type: 'end', label: 'لبه لوله' });
      pts.push({ x: cx + radiusMm, y: cy, type: 'end', label: 'لبه لوله' });
      pts.push({ x: cx, y: cy - radiusMm, type: 'end', label: 'لبه لوله' });
      pts.push({ x: cx, y: cy + radiusMm, type: 'end', label: 'لبه لوله' });
      continue;
    }

    const backSpan = wallSpanForSide('back', layout);
    const half = backSpan / 2;
    const innerY = layoutWg?.back?.innerStart?.y ?? WALL_BACK_INNER_Y_MM;
    const span = wallSpanForSide(side, layout);
    const rawOff = Number(ut.offsetMm);
    const offset = Math.max(0, Math.min(span, Number.isFinite(rawOff) ? rawOff : 0));
    const centerDepth = depthFromWallMm / 2;

    const wallPt = (wallOff, depthMm) => {
      if (side === 'left') return { x: -half + depthMm, y: innerY + wallOff };
      if (side === 'right') return { x: half - depthMm, y: innerY + wallOff };
      return { x: -half + wallOff, y: innerY + depthMm };
    };

    if (isBox) {
      const leftOff = Math.max(0, offset - boxWidth / 2);
      const rightOff = Math.min(span, offset + boxWidth / 2);
      const c1 = wallPt(leftOff, 0);
      const c2 = wallPt(rightOff, 0);
      const c3 = wallPt(rightOff, depthFromWallMm);
      const c4 = wallPt(leftOff, depthFromWallMm);
      pushSeg(c1, c2);
      pushSeg(c2, c3);
      pushSeg(c3, c4);
      pushSeg(c4, c1);
      pts.push({ ...wallPt((leftOff + rightOff) / 2, centerDepth), type: 'center', label: centerLabel });
      continue;
    }

    if (runMode === 'drawn_path' && Array.isArray(ut.points) && ut.points.length > 0) {
      const wallPts = ut.points
        .filter((p) => p && Number.isFinite(Number(p.offsetMm)))
        .map((p) => ({
          offsetMm: Math.max(0, Math.min(span, Number(p.offsetMm))),
          pt: wallPt(Math.max(0, Math.min(span, Number(p.offsetMm))), centerDepth),
        }));
      if (wallPts.length > 0) {
        let minOff = Infinity;
        let maxOff = -Infinity;
        for (const wp of wallPts) {
          minOff = Math.min(minOff, wp.offsetMm);
          maxOff = Math.max(maxOff, wp.offsetMm);
          pts.push({ ...wp.pt, type: 'end', label: 'زانو لوله' });
        }
        for (let i = 0; i < wallPts.length - 1; i++) {
          const a = wallPts[i];
          const b = wallPts[i + 1];
          const dx = b.pt.x - a.pt.x;
          const dy = b.pt.y - a.pt.y;
          const len = Math.hypot(dx, dy);
          if (len > 1e-6) {
            pts.push({ x: (a.pt.x + b.pt.x) / 2, y: (a.pt.y + b.pt.y) / 2, type: 'mid', label: 'نقطه میانی' });
            segs.push([a.pt, b.pt]);
            const nx = (-dy / len) * radiusMm;
            const ny = (dx / len) * radiusMm;
            const a1 = { x: a.pt.x + nx, y: a.pt.y + ny };
            const b1 = { x: b.pt.x + nx, y: b.pt.y + ny };
            const a2 = { x: a.pt.x - nx, y: a.pt.y - ny };
            const b2 = { x: b.pt.x - nx, y: b.pt.y - ny };
            pts.push({ ...a1, type: 'end', label: 'لبه لوله' });
            pts.push({ ...b1, type: 'end', label: 'لبه لوله' });
            pts.push({ ...a2, type: 'end', label: 'لبه لوله' });
            pts.push({ ...b2, type: 'end', label: 'لبه لوله' });
            segs.push([a1, b1], [a2, b2]);
          } else {
            pts.push({ ...wallPt(Math.max(0, a.offsetMm - radiusMm), centerDepth), type: 'end', label: 'لبه لوله' });
            pts.push({ ...wallPt(Math.min(span, a.offsetMm + radiusMm), centerDepth), type: 'end', label: 'لبه لوله' });
            pts.push({ ...wallPt(a.offsetMm, depthFromWallMm), type: 'end', label: 'نوک لوله' });
          }
        }
        const midOff = (minOff + maxOff) / 2;
        pts.push({ ...wallPt(midOff, centerDepth), type: 'center', label: centerLabel });
        pts.push({ ...wallPt(midOff, depthFromWallMm), type: 'end', label: 'نوک لوله' });
        continue;
      }
    }

    if (runMode === 'horizontal_full' || runMode === 'horizontal_segment') {
      let startOff = 0;
      let endOff = span;
      if (runMode === 'horizontal_segment') {
        const rawEnd = Number(ut.endOffsetMm);
        const clampedEnd = Math.max(0, Math.min(span, Number.isFinite(rawEnd) ? rawEnd : offset));
        startOff = Math.min(offset, clampedEnd);
        endOff = Math.max(offset, clampedEnd);
      }
      const centerOff = (startOff + endOff) / 2;
      const pStart = wallPt(startOff, centerDepth);
      const pEnd = wallPt(endOff, centerDepth);
      const pCenter = wallPt(centerOff, centerDepth);
      const pFront = wallPt(centerOff, depthFromWallMm);
      pts.push({ ...pStart, type: 'end', label: 'لبه لوله' });
      pts.push({ ...pEnd, type: 'end', label: 'لبه لوله' });
      pts.push({ ...pCenter, type: 'center', label: centerLabel });
      pts.push({ ...pFront, type: 'end', label: 'نوک لوله' });
      segs.push([pStart, pEnd]);
    } else {
      const edgeLow = Math.max(0, offset - radiusMm);
      const edgeHigh = Math.min(span, offset + radiusMm);
      const pCenter = wallPt(offset, centerDepth);
      const pEdgeA = wallPt(edgeLow, centerDepth);
      const pEdgeB = wallPt(edgeHigh, centerDepth);
      const pFront = wallPt(offset, depthFromWallMm);
      pts.push({ ...pCenter, type: 'center', label: centerLabel });
      pts.push({ ...pEdgeA, type: 'end', label: 'لبه لوله' });
      pts.push({ ...pEdgeB, type: 'end', label: 'لبه لوله' });
      pts.push({ ...pFront, type: 'end', label: 'نوک لوله' });
    }
  }

  // Sweep along X so separated segments never enter the intersection kernel.
  sweepIntersections(segs, pts);

  return pts;
}

/**
 * استخراج نقاط و پاره‌خط‌های اسنپ برای نمای روبه‌روی دیوار ۲D (Wall Elevation):
 * گوشه‌های دیوار، ستون‌ها، بازشوها، پکیج و باکس‌های تأسیسات، لوله‌های مسیر آزاد و استاندارد (با لبه‌های بیرونی ±r)،
 * شیر قطع‌کن، کابینت‌های زمینی/هوایی + صفحه کانترتاپ، و ابعاد پین‌شده (utilityDims).
 * خروجی `{ points, segments }` کاملاً سازگار با `findBestSnapPoint` است.
 */
export function extractWallElevationSnapTargets(
  wallSide = 'back',
  layout = null,
  utilityDims = [],
  opts = {},
) {
  const side = wallSide === 'left' || wallSide === 'right' ? wallSide : 'back';
  const span = wallSpanForSide(side, layout);
  const backSpan = wallSpanForSide('back', layout);
  const ceiling = Math.max(100, Number(layout?.room?.ceilingHeightMm) || 2800);
  const pts = [];
  const segs = [];

  const pushSeg = (a, b, endLabel = 'نقطه انتهایی', midLabel = 'نقطه میانی') => {
    pts.push({ x: a.x, y: a.y, type: 'end', label: endLabel });
    pts.push({ x: b.x, y: b.y, type: 'end', label: endLabel });
    pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, type: 'mid', label: midLabel });
    segs.push([a, b]);
  };

  const pushElevRect = (leftMm, bottomMm, rightMm, topMm, endLabel, centerLabel) => {
    const bl = elevToWorld(leftMm, bottomMm);
    const br = elevToWorld(rightMm, bottomMm);
    const tr = elevToWorld(rightMm, topMm);
    const tl = elevToWorld(leftMm, topMm);
    pushSeg(bl, br, endLabel);
    pushSeg(br, tr, endLabel);
    pushSeg(tr, tl, endLabel);
    pushSeg(tl, bl, endLabel);
    pts.push({
      ...elevToWorld((leftMm + rightMm) / 2, (bottomMm + topMm) / 2),
      type: 'center',
      label: centerLabel,
    });
  };

  // 1. Wall corners & boundary edges
  const blCorner = elevToWorld(0, 0);
  const brCorner = elevToWorld(span, 0);
  const tlCorner = elevToWorld(0, ceiling);
  const trCorner = elevToWorld(span, ceiling);
  pts.push({ ...blCorner, type: 'end', label: 'کف چپ' });
  pts.push({ ...brCorner, type: 'end', label: 'کف راست' });
  pts.push({ ...tlCorner, type: 'end', label: 'سقف چپ' });
  pts.push({ ...trCorner, type: 'end', label: 'سقف راست' });
  pts.push({ x: (blCorner.x + brCorner.x) / 2, y: blCorner.y, type: 'mid', label: 'میانه کف' });
  pts.push({ x: (tlCorner.x + trCorner.x) / 2, y: tlCorner.y, type: 'mid', label: 'میانه سقف' });
  pts.push({ x: blCorner.x, y: (blCorner.y + tlCorner.y) / 2, type: 'mid', label: 'لبه چپ دیوار' });
  pts.push({ x: brCorner.x, y: (brCorner.y + trCorner.y) / 2, type: 'mid', label: 'لبه راست دیوار' });
  segs.push([blCorner, brCorner], [tlCorner, trCorner], [blCorner, tlCorner], [brCorner, trCorner]);

  // 2. Columns on wallSide
  for (const col of layout?.room?.columns || []) {
    if (!col || (col.wallSide || 'back') !== side) continue;
    const left = Math.max(0, Math.min(span, Number(col.offsetMm) || 0));
    const width = Math.max(1, Number(col.widthMm) || 200);
    const right = Math.min(span, left + width);
    const rawH = Number(col.heightMm);
    const top = Number.isFinite(rawH) && rawH > 0 ? Math.min(ceiling, rawH) : ceiling;
    pushElevRect(left, 0, right, top, 'گوشه ستون', col.label || 'مرکز ستون');
  }

  // 3. Openings (windows & doors) on wallSide
  for (const op of layout?.room?.openings || []) {
    if (!op || (op.wallSide || 'back') !== side) continue;
    const left = Math.max(0, Math.min(span, Number(op.offsetMm) || 0));
    const isDoor = op.kind === 'door';
    const width = Math.max(1, Number(op.widthMm) || (isDoor ? 900 : 1200));
    const right = Math.min(span, left + width);
    const rawSill = op.sillMm;
    const sill = isDoor
      ? Math.max(0, Number(rawSill) || 0)
      : Math.max(
          0,
          rawSill !== undefined && rawSill !== null && rawSill !== '' && Number.isFinite(Number(rawSill))
            ? Number(rawSill)
            : 950,
        );
    const height = Math.max(1, Number(op.heightMm) || (isDoor ? 2100 : 1200));
    const top = Math.min(ceiling, sill + height);
    pushElevRect(
      left,
      sill,
      right,
      top,
      isDoor ? 'گوشه درب' : 'گوشه پنجره',
      isDoor ? 'مرکز درب' : 'مرکز پنجره',
    );
  }

  // 4. Utilities on wallSide
  const pushPipeSegmentElev = (aOff, aElev, bOff, bElev, radiusMm) => {
    const pa = elevToWorld(aOff, aElev);
    const pb = elevToWorld(bOff, bElev);
    pts.push({ ...pa, type: 'end', label: 'مسیر لوله' });
    pts.push({ ...pb, type: 'end', label: 'مسیر لوله' });
    pts.push({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, type: 'mid', label: 'میانه لوله' });
    segs.push([pa, pb]);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      const nx = (-dy / len) * radiusMm;
      const ny = (dx / len) * radiusMm;
      const a1 = { x: pa.x + nx, y: pa.y + ny };
      const b1 = { x: pb.x + nx, y: pb.y + ny };
      const a2 = { x: pa.x - nx, y: pa.y - ny };
      const b2 = { x: pb.x - nx, y: pb.y - ny };
      pts.push({ ...a1, type: 'end', label: 'لبه لوله' });
      pts.push({ ...b1, type: 'end', label: 'لبه لوله' });
      pts.push({ x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2, type: 'mid', label: 'لبه لوله' });
      pts.push({ ...a2, type: 'end', label: 'لبه لوله' });
      pts.push({ ...b2, type: 'end', label: 'لبه لوله' });
      pts.push({ x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2, type: 'mid', label: 'لبه لوله' });
      segs.push([a1, b1], [a2, b2]);
    } else {
      pts.push({ ...elevToWorld(aOff - radiusMm, aElev), type: 'end', label: 'لبه لوله' });
      pts.push({ ...elevToWorld(aOff + radiusMm, aElev), type: 'end', label: 'لبه لوله' });
      pts.push({ ...elevToWorld(aOff, aElev - radiusMm), type: 'end', label: 'لبه لوله' });
      pts.push({ ...elevToWorld(aOff, aElev + radiusMm), type: 'end', label: 'لبه لوله' });
    }
  };

  for (const ut of layout?.room?.utilities || []) {
    if (!ut || (ut.wallSide || 'back') !== side) continue;
    const defs = UTILITY_SNAP_DEFAULTS[ut.kind] || UTILITY_SNAP_DEFAULTS.water_pipe;
    const isBox = BOX_UTILITY_KINDS.has(ut.kind);
    const diameterMm = Math.max(1, Number(ut.diameterMm ?? ut.sizeMm) || defs.diameterMm);
    const radiusMm = diameterMm / 2;
    const centerLabel = ut.label || 'مرکز تأسیسات';
    const rawOff = Number(ut.offsetMm);
    const off = Math.max(0, Math.min(span, Number.isFinite(rawOff) ? rawOff : 0));
    const rawElev = ut.elevationMm ?? ut.offsetFromBottomMm;
    const elev = Math.max(
      0,
      Math.min(
        ceiling,
        rawElev !== undefined && rawElev !== null && rawElev !== '' && Number.isFinite(Number(rawElev))
          ? Number(rawElev)
          : defs.elevationMm,
      ),
    );

    if (isBox) {
      const boxW = Math.max(
        1,
        Number(ut.widthMm ?? ut.sizeMm ?? ut.diameterMm) || defs.widthMm || defs.diameterMm,
      );
      const rawH = Number(ut.heightMm);
      const boxH = Number.isFinite(rawH) && rawH > 0 ? rawH : defs.heightMm;
      const left = Math.max(0, off - boxW / 2);
      const right = Math.min(span, off + boxW / 2);
      const bottom = elev;
      const top = Math.min(ceiling, bottom + boxH);
      pushElevRect(
        left,
        bottom,
        right,
        top,
        ut.kind === 'package' ? 'گوشه پکیج' : 'گوشه تأسیسات',
        centerLabel,
      );
      if (ut.kind === 'package') {
        const wSpan = right - left;
        pts.push({ ...elevToWorld((left + right) / 2, top), type: 'end', label: 'دودکش پکیج' });
        for (const frac of [0.2, 0.4, 0.6, 0.8]) {
          pts.push({ ...elevToWorld(left + wSpan * frac, bottom), type: 'end', label: 'انشعاب پکیج' });
        }
      }
      continue;
    }

    const runMode = ut.runMode || (ut.subKind === 'gas_riser' ? 'vertical_full' : 'point');
    let valveAnchorOff = off;

    if (runMode === 'drawn_path' && Array.isArray(ut.points) && ut.points.length > 0) {
      const normPts = ut.points
        .filter((p) => p && Number.isFinite(Number(p.offsetMm)) && Number.isFinite(Number(p.elevationMm)))
        .map((p) => ({
          offsetMm: Math.max(0, Math.min(span, Number(p.offsetMm))),
          elevationMm: Math.max(0, Math.min(ceiling, Number(p.elevationMm))),
        }));
      if (normPts.length >= 2) {
        let minO = Infinity;
        let maxO = -Infinity;
        let minE = Infinity;
        let maxE = -Infinity;
        for (const np of normPts) {
          minO = Math.min(minO, np.offsetMm);
          maxO = Math.max(maxO, np.offsetMm);
          minE = Math.min(minE, np.elevationMm);
          maxE = Math.max(maxE, np.elevationMm);
        }
        for (let i = 0; i < normPts.length - 1; i++) {
          pushPipeSegmentElev(
            normPts[i].offsetMm,
            normPts[i].elevationMm,
            normPts[i + 1].offsetMm,
            normPts[i + 1].elevationMm,
            radiusMm,
          );
        }
        pts.push({ ...elevToWorld((minO + maxO) / 2, (minE + maxE) / 2), type: 'center', label: centerLabel });
        valveAnchorOff = Number.isFinite(rawOff) ? off : normPts[0].offsetMm;
      } else if (normPts.length === 1) {
        pushPipeSegmentElev(normPts[0].offsetMm, normPts[0].elevationMm, normPts[0].offsetMm, normPts[0].elevationMm, radiusMm);
        pts.push({ ...elevToWorld(normPts[0].offsetMm, normPts[0].elevationMm), type: 'center', label: centerLabel });
        valveAnchorOff = normPts[0].offsetMm;
      }
    } else if (runMode === 'vertical_full') {
      pushPipeSegmentElev(off, 0, off, ceiling, radiusMm);
      pts.push({ ...elevToWorld(off, ceiling / 2), type: 'center', label: centerLabel });
    } else if (runMode === 'vertical_segment') {
      const rawStart = ut.startElevationMm;
      const startElev = Math.max(
        0,
        Math.min(
          ceiling,
          rawStart !== undefined && rawStart !== null && rawStart !== '' && Number.isFinite(Number(rawStart))
            ? Number(rawStart)
            : elev,
        ),
      );
      const rawEnd = ut.endElevationMm;
      const endElev = Math.max(
        0,
        Math.min(
          ceiling,
          rawEnd !== undefined && rawEnd !== null && rawEnd !== '' && Number.isFinite(Number(rawEnd))
            ? Number(rawEnd)
            : Math.min(ceiling, startElev + (Number(ut.heightMm) || defs.heightMm)),
        ),
      );
      const bottom = Math.min(startElev, endElev);
      const top = Math.max(startElev, endElev);
      pushPipeSegmentElev(off, bottom, off, top, radiusMm);
      pts.push({ ...elevToWorld(off, (bottom + top) / 2), type: 'center', label: centerLabel });
    } else if (runMode === 'horizontal_full') {
      pushPipeSegmentElev(0, elev, span, elev, radiusMm);
      pts.push({ ...elevToWorld(span / 2, elev), type: 'center', label: centerLabel });
    } else if (runMode === 'horizontal_segment') {
      const rawEndOff = ut.endOffsetMm;
      const endOff =
        rawEndOff !== undefined && rawEndOff !== null && rawEndOff !== '' && Number.isFinite(Number(rawEndOff))
          ? Math.max(0, Math.min(span, Number(rawEndOff)))
          : Math.min(span, off + diameterMm);
      const sOff = Math.min(off, endOff);
      const eOff = Math.max(off, endOff);
      pushPipeSegmentElev(sOff, elev, eOff, elev, radiusMm);
      pts.push({ ...elevToWorld((sOff + eOff) / 2, elev), type: 'center', label: centerLabel });
    } else {
      const rawH = Number(ut.heightMm);
      const pointH = Number.isFinite(rawH) && rawH > 0 ? rawH : defs.heightMm;
      const bottom = elev;
      const top = Math.min(ceiling, elev + pointH);
      pushPipeSegmentElev(off, bottom, off, top, radiusMm);
      pts.push({ ...elevToWorld(off, (bottom + top) / 2), type: 'center', label: centerLabel });
    }

    if (ut.hasValve) {
      const rawValveElev = ut.valveElevationMm;
      const valveElev = Math.max(
        0,
        Math.min(
          ceiling,
          rawValveElev !== undefined &&
            rawValveElev !== null &&
            rawValveElev !== '' &&
            Number.isFinite(Number(rawValveElev))
            ? Number(rawValveElev)
            : 1050,
        ),
      );
      const rawValveOff = ut.valveOffsetMm;
      const valveOff =
        rawValveOff !== undefined &&
        rawValveOff !== null &&
        rawValveOff !== '' &&
        Number.isFinite(Number(rawValveOff))
          ? Math.max(0, Math.min(span, Number(rawValveOff)))
          : valveAnchorOff;
      pts.push({ ...elevToWorld(valveOff, valveElev), type: 'center', label: 'شیر قطع‌کن' });
    }
  }

  // 5. Cabinets & countertop on wallSide
  if (opts?.includeUnits !== false) {
    const unitLeftMm = (u) => {
      if (u.startMm !== undefined && u.startMm !== null && Number.isFinite(Number(u.startMm))) {
        return side === 'back' ? Number(u.startMm) + backSpan / 2 : Number(u.startMm);
      }
      return Number(u.offsetFromWallStartMm) || 0;
    };

    for (const u of layout?.floorPlacements || []) {
      if (!u || (u.wallSide || 'back') !== side) continue;
      const left = unitLeftMm(u);
      const width = Math.max(1, Number(u.widthMm ?? u.width) || 600);
      const right = left + width;
      const height = Math.min(ceiling, Math.max(1, Number(u.height ?? u.heightMm) || 850));
      pushElevRect(left, 0, right, height, 'گوشه یونیت زمینی', u.title || 'یونیت زمینی');
    }

    for (const seg of layout?.countertopSegments || []) {
      if (!seg || (seg.wallSide || 'back') !== side) continue;
      const segLeft = side === 'back' ? Number(seg.startMm) + backSpan / 2 : Number(seg.startMm);
      const segRight = side === 'back' ? Number(seg.endMm) + backSpan / 2 : Number(seg.endMm);
      const ctElev = Math.min(ceiling, Math.max(1, Number(seg.height) || 850));
      pushSeg(elevToWorld(segLeft, ctElev), elevToWorld(segRight, ctElev), 'لبه کانترتاپ', 'صفحه کانترتاپ');
    }

    for (const u of layout?.wallPlacements || []) {
      if (!u || (u.wallSide || 'back') !== side) continue;
      const left = unitLeftMm(u);
      const width = Math.max(1, Number(u.widthMm ?? u.width) || 600);
      const right = left + width;
      const rawMount = u.elevationMm ?? u.mountFromFloorMm ?? u.mountHeightMm ?? layout?.room?.wallMountHeightMm;
      const bottom =
        rawMount !== undefined && rawMount !== null && rawMount !== '' && Number.isFinite(Number(rawMount))
          ? Math.max(0, Number(rawMount))
          : DEFAULT_WALL_MOUNT_HEIGHT_MM;
      const height = Math.max(1, Number(u.height ?? u.heightMm) || 720);
      const top = Math.min(ceiling, bottom + height);
      pushElevRect(left, bottom, right, top, 'گوشه یونیت هوایی', u.title || 'یونیت هوایی');
    }
  }

  // 6. Pinned utilityDims matching elev_${side}
  const targetView = `elev_${side}`;
  for (const dim of utilityDims || []) {
    if (!dim || dim.view !== targetView) continue;
    const x1 = Number(dim.x1);
    const y1 = Number(dim.y1);
    const x2 = Number(dim.x2);
    const y2 = Number(dim.y2);
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) continue;
    pushSeg({ x: x1, y: y1 }, { x: x2, y: y2 }, 'اندازه تأسیسات', 'میانه اندازه');
  }

  // Sweep-line intersections across all elevation segments
  sweepIntersections(segs, pts);

  return { points: pts, segments: segs };
}

/**
 * پیدا کردن نزدیک‌ترین نقطه اسنپ (OSNAP اولویت بالاتری از Grid دارد)
 */
export function findBestSnapPoint(
  rawPt,
  snapTargets = [],
  { osnapEnabled = true, gridSnapEnabled = true, gridStepMm = 50, toleranceMm = 5 } = {}
) {
  if (!rawPt) return { x: 0, y: 0, snapType: 'free', snapLabel: null };

  const targetList = Array.isArray(snapTargets)
    ? snapTargets
    : Array.isArray(snapTargets?.points)
      ? snapTargets.points
      : [];

  if (osnapEnabled && targetList.length > 0) {
    const hit = bestSnap(rawPt, targetList, toleranceMm);
    if (hit) {
      return {
        x: hit.x,
        y: hit.y,
        snapType: hit.type,
        snapLabel: targetList[hit.index]?.label,
      };
    }
  }

  if (gridSnapEnabled && Number.isFinite(gridStepMm) && gridStepMm > 0) {
    return {
      x: Number((Math.round(rawPt.x / gridStepMm) * gridStepMm).toFixed(4)),
      y: Number((Math.round(rawPt.y / gridStepMm) * gridStepMm).toFixed(4)),
      snapType: 'grid',
      snapLabel: null,
    };
  }

  return {
    x: Number(Number(rawPt.x || 0).toFixed(1)),
    y: Number(Number(rawPt.y || 0).toFixed(1)),
    snapType: 'free',
    snapLabel: null,
  };
}

/**
 * پارسر خط فرمان اتوکد و مقادیر عددی لحظه‌ای (مثل L, REC, C, 1200, @800,560, 1200<45)
 */
export function parseCadCommandOrValue(rawInput, { activeTool = 'select', basePt = null, cursorPt = null } = {}) {
  const txt = normalizeLocalizedDigits(String(rawInput ?? '').replace(/،/g, ',')).replace(/−/g, '-').trim();
  if (!txt) return null;
  const upper = txt.toUpperCase();

  const toolAliases = {
    ESC: 'select',
    S: 'select',
    SEL: 'select',
    H: 'pan',
    PAN: 'pan',
    L: 'line',
    LINE: 'line',
    P: 'polyline',
    V: 'select',
    R: 'rect',
    PL: 'polyline',
    PLINE: 'polyline',
    POLY: 'polyline',
    REC: 'rect',
    RECT: 'rect',
    RECTANGLE: 'rect',
    C: 'circle',
    CI: 'circle',
    CIRCLE: 'circle',
    A: 'arc',
    ARC: 'arc',
    W: 'wall',
    WALL: 'wall',
    D: 'dim',
    DIM: 'dim',
    M: 'move',
    MOVE: 'move',
    CO: 'copy',
    CP: 'copy',
    COPY: 'copy',
    OF: 'offset',
    O: 'offset',
    OFFSET: 'offset',
  };

  // اگر در حین رسم چندخطی حرف C زده شود یعنی بستن حلقه چندخطی (Close)
  if (upper === 'C' && activeTool === 'polyline' && basePt) {
    return { kind: 'action', action: 'close_polyline' };
  }

  if (toolAliases[upper]) {
    return { kind: 'tool', tool: toolAliases[upper] };
  }

  const actionAliases = {
    E: 'erase',
    DEL: 'erase',
    ERASE: 'erase',
    U: 'undo',
    UNDO: 'undo',
    REDO: 'redo',
    Z: 'zoom_fit',
    ZE: 'zoom_fit',
    F: 'zoom_fit',
    ZOOM: 'zoom_fit',
    F3: 'toggle_osnap',
    OSNAP: 'toggle_osnap',
    F8: 'toggle_ortho',
    ORTHO: 'toggle_ortho',
    F9: 'toggle_grid',
    GRID: 'toggle_grid',
    CAB: 'convert_to_unit',
    CUT: 'send_to_nesting',
    DXF: 'export_dxf',
    RO: 'rotate_90',
    ROTATE: 'rotate_90',
    CLEAR: 'clear_all',
  };

  if (actionAliases[upper]) {
    return { kind: 'action', action: actionAliases[upper] };
  }

  // انتخاب مستقیم لایه CNC (OUTLINE, GROOVE, DRILL_35, POCKET, CUTOUT)
  if (CNC_DRAFT_LAYERS.includes(upper)) {
    return { kind: 'layer', layer: upper };
  }

  // قطر مستقیم دایره/سوراخ: D35 یا D 35 یا DIAM 15
  const diamMatch = txt.match(/^(?:D|DIAM)\s*(\d+(?:\.\d+)?)$/i);
  if (diamMatch) {
    const diameterMm = Number(diamMatch[1]);
    if (Number.isFinite(diameterMm) && diameterMm > 0) {
      return { kind: 'diameter', value: diameterMm, radius: Number((diameterMm / 2).toFixed(2)) };
    }
  }

  // طول مستقیم خط: L 600 یا L600
  const lenMatch = txt.match(/^L\s*(\d+(?:\.\d+)?)$/i);
  if (lenMatch) {
    const lenVal = Number(lenMatch[1]);
    if (Number.isFinite(lenVal) && lenVal > 0) {
      if (basePt) {
        const dx = (cursorPt?.x ?? basePt.x + 1) - basePt.x;
        const dy = (cursorPt?.y ?? basePt.y) - basePt.y;
        const len = Math.hypot(dx, dy);
        const ux = len > 0 ? dx / len : 1;
        const uy = len > 0 ? dy / len : 0;
        return {
          kind: 'point',
          x: (basePt.x + ux * lenVal),
          y: (basePt.y + uy * lenVal),
        };
      }
      return { kind: 'distance', value: (lenVal) };
    }
  }

  // مشخصات شیار مستقیم: G 16,8 یا GROOVE 16,8 (فاصله از لبه و عمق شیار به میلی‌متر)
  const grooveMatch = txt.match(/^(?:G|GROOVE)\s*(\d+(?:\.\d+)?)\s*[,*xX\s]\s*(\d+(?:\.\d+)?)$/i);
  if (grooveMatch) {
    return {
      kind: 'groove_spec',
      offsetMm: Math.max(0, Number(grooveMatch[1])),
      depthMm: Math.max(1, Number(grooveMatch[2])),
    };
  }

  // مختصات قطبی مثل 1200<45
  const polarMatch = txt.match(/^@?(-?\d+(?:\.\d+)?)<(-?\d+(?:\.\d+)?)$/);
  if (polarMatch && basePt) {
    const dist = Number(polarMatch[1]);
    const deg = Number(polarMatch[2]);
    const rad = (deg * Math.PI) / 180;
    return {
      kind: 'point',
      x: (basePt.x + dist * Math.cos(rad)),
      y: (basePt.y - dist * Math.sin(rad)),
    };
  }

  // مختصات نسبی یا مطلق دکارتی مثل @800,560 یا 800,560 یا 800*560
  const pairMatch = txt.match(/^(@?)([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*([,*xX])\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);
  if (pairMatch) {
    const relative = pairMatch[1] === '@';
    const x = Number(pairMatch[2]);
    const y = Number(pairMatch[4]);
    if (pairMatch[3] !== ',') {
      if (activeTool !== 'rect' || !basePt || relative) return null;
      return { kind: 'point', x: basePt.x + (cursorPt?.x < basePt.x ? -1 : 1) * Math.abs(x),
        y: basePt.y + (cursorPt?.y < basePt.y ? -1 : 1) * Math.abs(y) };
    }
    if (relative && !basePt) return null;
    return { kind: 'point', x: (relative ? basePt.x : 0) + x, y: (relative ? basePt.y : 0) + y };
  }

  // عدد تک (طول مستقیم خط/جابه جایی، شعاع دایره، یا فاصله آفست — بدون محدودیت >= 50mm)
  const numVal = Number(txt);
  if (Number.isFinite(numVal) && numVal > 0) {
    if (activeTool === 'offset') {
      return { kind: 'distance', value: numVal };
    }
    if (activeTool === 'circle' && basePt) {
      return { kind: 'radius', value: numVal };
    }
    if (basePt) {
      const dx = (cursorPt?.x ?? basePt.x + 1) - basePt.x;
      const dy = (cursorPt?.y ?? basePt.y) - basePt.y;
      const len = Math.hypot(dx, dy);
      const ux = len > 0 ? dx / len : 1;
      const uy = len > 0 ? dy / len : 0;
      return {
        kind: 'point',
        x: basePt.x + ux * numVal,
        y: basePt.y + uy * numVal,
      };
    }
    return { kind: 'distance', value: numVal };
  }

  return null;
}

/**
 * آفست موازی دقیق اتوکد (Offset) روی خط، دیوار، مستطیل، دایره و چندخطی
 */
export function offsetCadEntity(entity, distanceMm = 200, refPt = { x: 0, y: 0 }) {
  const dist = Math.abs(Number(distanceMm));
  if (!entity || !Number.isFinite(dist) || dist === 0) return null;
  const id = createCadId(entity.type);

  if (entity.type === 'line' || entity.type === 'wall') {
    const dx = entity.x2 - entity.x1;
    const dy = entity.y2 - entity.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const nx = -dy / len;
    const ny = dx / len;
    const midX = (entity.x1 + entity.x2) / 2;
    const midY = (entity.y1 + entity.y2) / 2;
    const sideDot = (refPt.x - midX) * nx + (refPt.y - midY) * ny >= 0 ? 1 : -1;
    const shifted = offsetSegment(
      { x: entity.x1, y: entity.y1 },
      { x: entity.x2, y: entity.y2 },
      dist * sideDot,
    );
    if (!shifted || shifted.length < 2) return null;
    return {
      ...entity,
      id,
      x1: shifted[0].x,
      y1: shifted[0].y,
      x2: shifted[1].x,
      y2: shifted[1].y,
    };
  }

  if (entity.type === 'rect') {
    const isOutside =
      refPt.x < entity.x ||
      refPt.x > entity.x + entity.width ||
      refPt.y < entity.y ||
      refPt.y > entity.y + entity.height;
    const sign = isOutside ? 1 : -1;
    const nextW = entity.width + sign * dist * 2;
    const nextH = entity.height + sign * dist * 2;
    if (nextW < 30 || nextH < 30) return null;
    return {
      ...entity,
      id,
      x: (entity.x - sign * dist),
      y: (entity.y - sign * dist),
      width: (nextW),
      height: (nextH),
    };
  }

  if (entity.type === 'circle') {
    const dCenter = Math.hypot(refPt.x - entity.cx, refPt.y - entity.cy);
    const sign = dCenter >= entity.r ? 1 : -1;
    const nextR = entity.r + sign * dist;
    if (nextR < CAD_MIN_RADIUS_MM) return null;
    return { ...entity, id, r: (nextR) };
  }

  if (entity.type === 'polyline' && Array.isArray(entity.points) && entity.points.length >= 2) {
    const shifted = offsetPolyline(entity.points, Boolean(entity.closed), dist, refPt);
    if (!shifted || shifted.length < 2) return null;
    return { ...entity, id, points: shifted };
  }

  return null;
}

export function moveCadEntity(entity, dx, dy) {
  if (!entity) return entity;
  const rx = (dx);
  const ry = (dy);
  if (entity.type === 'line' || entity.type === 'wall' || entity.type === 'dim') {
    return { ...entity, x1: entity.x1 + rx, y1: entity.y1 + ry, x2: entity.x2 + rx, y2: entity.y2 + ry };
  }
  if (entity.type === 'rect') {
    return { ...entity, x: entity.x + rx, y: entity.y + ry };
  }
  if (entity.type === 'circle') {
    return { ...entity, cx: entity.cx + rx, cy: entity.cy + ry };
  }
  if (entity.type === 'arc') {
    return { ...entity, x1: entity.x1 + rx, y1: entity.y1 + ry, mx: entity.mx + rx, my: entity.my + ry, x2: entity.x2 + rx, y2: entity.y2 + ry };
  }
  if (entity.type === 'polyline' && Array.isArray(entity.points)) {
    return { ...entity, points: entity.points.map((p) => ({ x: p.x + rx, y: p.y + ry })) };
  }
  return entity;
}

export function rotateCadEntity90(entity) {
  if (!entity) return entity;
  if (entity.type === 'circle') {
    return { ...entity };
  }
  if (entity.type === 'rect') {
    const cx = entity.x + entity.width / 2;
    const cy = entity.y + entity.height / 2;
    return {
      ...entity,
      x: (cx - entity.height / 2),
      y: (cy - entity.width / 2),
      width: entity.height,
      height: entity.width,
    };
  }
  if (entity.type === 'arc') {
    const arc = computeThreePointArc(
      { x: entity.x1, y: entity.y1 },
      { x: entity.mx, y: entity.my },
      { x: entity.x2, y: entity.y2 },
    );
    const acx = arc ? arc.cx : (entity.x1 + entity.x2) / 2;
    const acy = arc ? arc.cy : (entity.y1 + entity.y2) / 2;
    const rotArcPt = (px, py) => ({
      x: acx - (py - acy),
      y: acy + (px - acx),
    });
    const p1 = rotArcPt(entity.x1, entity.y1);
    const pm = rotArcPt(entity.mx, entity.my);
    const p2 = rotArcPt(entity.x2, entity.y2);
    return { ...entity, x1: p1.x, y1: p1.y, mx: pm.x, my: pm.y, x2: p2.x, y2: p2.y };
  }
  const metrics = computeEntityMetrics(entity);
  const cx = metrics.centerX;
  const cy = metrics.centerY;
  const rotPt = (px, py) => ({
    x: (cx - (py - cy)),
    y: (cy + (px - cx)),
  });
  if (entity.type === 'line' || entity.type === 'wall' || entity.type === 'dim') {
    const p1 = rotPt(entity.x1, entity.y1);
    const p2 = rotPt(entity.x2, entity.y2);
    return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  if (entity.type === 'polyline' && Array.isArray(entity.points)) {
    return { ...entity, points: entity.points.map((p) => rotPt(p.x, p.y)) };
  }
  return entity;
}

export function getEntityGrips(entity) {
  if (!entity) return [];
  if (entity.type === 'line' || entity.type === 'wall' || entity.type === 'dim') {
    return [
      { idx: 0, x: entity.x1, y: entity.y1 },
      { idx: 1, x: entity.x2, y: entity.y2 },
    ];
  }
  if (entity.type === 'rect') {
    return [
      { idx: 0, x: entity.x, y: entity.y },
      { idx: 1, x: entity.x + entity.width, y: entity.y },
      { idx: 2, x: entity.x + entity.width, y: entity.y + entity.height },
      { idx: 3, x: entity.x, y: entity.y + entity.height },
    ];
  }
  if (entity.type === 'circle') {
    return [
      { idx: 0, x: entity.cx, y: entity.cy },
      { idx: 1, x: entity.cx + entity.r, y: entity.cy },
    ];
  }
  if (entity.type === 'arc') {
    return [
      { idx: 0, x: entity.x1, y: entity.y1 },
      { idx: 1, x: entity.mx, y: entity.my },
      { idx: 2, x: entity.x2, y: entity.y2 },
    ];
  }
  if (entity.type === 'polyline' && Array.isArray(entity.points)) {
    return entity.points.map((p, idx) => ({ idx, x: p.x, y: p.y }));
  }
  return [];
}

export function applyGripDrag(entity, gripIdx, newPt) {
  if (!entity || !newPt) return entity;
  const nx = (newPt.x);
  const ny = (newPt.y);

  if (entity.type === 'line' || entity.type === 'wall' || entity.type === 'dim') {
    return gripIdx === 0 ? { ...entity, x1: nx, y1: ny } : { ...entity, x2: nx, y2: ny };
  }
  if (entity.type === 'rect') {
    const x1 = entity.x;
    const y1 = entity.y;
    const x2 = entity.x + entity.width;
    const y2 = entity.y + entity.height;
    let a = x1;
    let b = y1;
    let c = x2;
    let d = y2;
    if (gripIdx === 0) { a = nx; b = ny; }
    else if (gripIdx === 1) { c = nx; b = ny; }
    else if (gripIdx === 2) { c = nx; d = ny; }
    else if (gripIdx === 3) { a = nx; d = ny; }
    return {
      ...entity,
      x: Math.min(a, c),
      y: Math.min(b, d),
      width: Math.max(20, Math.abs(c - a)),
      height: Math.max(20, Math.abs(d - b)),
    };
  }
  if (entity.type === 'circle') {
    if (gripIdx === 0) return { ...entity, cx: nx, cy: ny };
    const r = Math.max(CAD_MIN_RADIUS_MM, Math.hypot(nx - entity.cx, ny - entity.cy));
    return { ...entity, r };
  }
  if (entity.type === 'arc') {
    if (gripIdx === 0) return { ...entity, x1: nx, y1: ny };
    if (gripIdx === 1) return { ...entity, mx: nx, my: ny };
    return { ...entity, x2: nx, y2: ny };
  }
  if (entity.type === 'polyline' && Array.isArray(entity.points)) {
    return {
      ...entity,
      points: entity.points.map((p, idx) => (idx === gripIdx ? { x: nx, y: ny } : p)),
    };
  }
  return entity;
}

export function computeEntityMetrics(entity) {
  if (!entity) return { centerX: 0, centerY: 0, widthMm: 0, heightMm: 0, lengthMm: 0, areaM2: 0, angleDeg: 0 };

  if (entity.type === 'line' || entity.type === 'wall' || entity.type === 'dim') {
    const dx = entity.x2 - entity.x1;
    const dy = entity.y2 - entity.y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(-dy, dx) * 180 / Math.PI;
    const thicknessMm = Number(entity.thicknessMm) > 0 ? Number(entity.thicknessMm) : WALL_THICKNESS_MM;
    return {
      centerX: (entity.x1 + entity.x2) / 2,
      centerY: (entity.y1 + entity.y2) / 2,
      widthMm: Math.abs(Math.round(dx)),
      heightMm: Math.abs(Math.round(dy)),
      lengthMm: Number(len.toFixed(1)),
      areaM2: Number(((len * thicknessMm) / 1_000_000).toFixed(3)),
      angleDeg: ang,
    };
  }

  if (entity.type === 'rect') {
    const rw = Number(entity.width ?? entity.w ?? 0);
    const rh = Number(entity.height ?? entity.h ?? 0);
    return {
      centerX: entity.x + rw / 2,
      centerY: entity.y + rh / 2,
      widthMm: rw,
      heightMm: rh,
      lengthMm: Math.round((rw + rh) * 2),
      areaM2: Number(((rw * rh) / 1_000_000).toFixed(3)),
      angleDeg: 0,
    };
  }

  if (entity.type === 'circle') {
    const r = entity.r;
    return {
      centerX: entity.cx,
      centerY: entity.cy,
      widthMm: r * 2,
      heightMm: r * 2,
      lengthMm: Math.round(2 * Math.PI * r),
      areaM2: Number(((Math.PI * r * r) / 1_000_000).toFixed(3)),
      angleDeg: 0,
      radiusMm: r,
    };
  }

  if (entity.type === 'arc') {
    const arc = computeThreePointArc({ x: entity.x1, y: entity.y1 }, { x: entity.mx, y: entity.my }, { x: entity.x2, y: entity.y2 });
    return {
      centerX: arc.cx,
      centerY: arc.cy,
      widthMm: Math.abs(entity.x2 - entity.x1),
      heightMm: arc.r,
      lengthMm: arc.collinear ? Math.hypot(entity.x2 - entity.x1, entity.y2 - entity.y1) : arc.r * Math.abs(arc.sweep),
      areaM2: 0,
      angleDeg: 0,
      radiusMm: Math.round(arc?.r || 0),
    };
  }

  if (entity.type === 'polyline' && Array.isArray(entity.points) && entity.points.length > 0) {
    const pts = entity.points;
    let perimeter = 0;
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (i < pts.length - 1 || entity.closed) perimeter += Math.hypot(b.x - a.x, b.y - a.y);
      area2 += a.x * b.y - b.x * a.y;
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
      widthMm: Math.round(maxX - minX),
      heightMm: Math.round(maxY - minY),
      lengthMm: Math.round(perimeter),
      areaM2: entity.closed ? Number((Math.abs(area2) / 2_000_000).toFixed(3)) : 0,
      angleDeg: 0,
    };
  }

  return { centerX: 0, centerY: 0, widthMm: 0, heightMm: 0, lengthMm: 0, areaM2: 0, angleDeg: 0 };
}

/**
 * تبدیل شیء ترسیم‌شده در اتوکد به یک یونیت واقعی کابینت سه‌بعدی برای صحنه ۳D و محاسبه BOM
 */
export function cadEntityToKitchenUnit(entity, unitType = 'base_standard', roomLayout = null) {
  if (!entity) return null;
  const m = computeEntityMetrics(entity);
  const w = m.widthMm;
  const d = m.heightMm;

  if ((entity.type === 'polyline' && entity.points?.length >= 3) || entity.type === 'circle') {
    const freeformPoints =
      entity.type === 'circle'
        ? circleContour(entity.r)
        : entity.points.map((p) => ({ x: p.x - m.centerX, y: p.y - m.centerY }));

    return {
      id: createCadId('cad_unit'),
      unitType: 'curved_island',
      category: 'island',
      title: entity.label || `فرم سفارشی اتوکد (${Math.round(w / 10)}×${Math.round(d / 10)} cm)`,
      width: w,
      height: 900,
      depth: d,
      planX: m.centerX,
      planY: m.centerY,
      doorMaterialId: entity.materialId || 'walnut_18',
      carcassMaterialId: 'white_16',
      curvedConfig: {
        shapeType: 'freeform',
        length: w,
        depth: d,
        height: 900,
        skinMethod: 'kerf_mdf',
        freeformPoints: freeformPoints.map((point) => ({ ...point, radius: 0 })),
      },
    };
  }

  if (entity.type === 'rect') {
    const resolvedType = unitType || (entity.layer === 'panels' ? 'island' : 'base_standard');
    const isIsland = resolvedType === 'island';
    const isWall = resolvedType.startsWith('wall_') || resolvedType === 'hood_unit';
    const isTall = resolvedType.startsWith('tall_') || resolvedType === 'coffee_bar' || resolvedType === 'fridge_box';

    const wg = roomLayout?.wallGeometry || (roomLayout ? computeWallRects(roomLayout) : null);
    const half = (roomLayout?.backSpanMm ?? wg?.back?.innerLengthMm ?? 4200) / 2;
    const backInnerY = wg?.back?.innerStart?.y ?? WALL_BACK_INNER_Y_MM;
    const leftInnerX = wg?.left?.innerStart?.x ?? -half;
    const rightInnerX = wg?.right?.innerStart?.x ?? half;

    // تشخیص دیوار چپ/راست/پشت بر اساس فاصله از سطح داخلی دیوارهای اتاق (حداکثر ۶۰۰mm)
    let wallSide = isIsland ? 'island' : 'back';
    let unitW = w;
    let unitD = d;
    if (!isIsland) {
      const distBack = Math.abs(entity.y - backInnerY);
      const distLeft = Math.abs(entity.x - leftInnerX);
      const distRight = Math.abs((entity.x + w) - rightInnerX);
      const SIDE_WALL_MAX_DIST_MM = 600;
      const minSideDist = Math.min(distLeft, distRight);
      if (minSideDist <= SIDE_WALL_MAX_DIST_MM && minSideDist < distBack) {
        wallSide = distLeft <= distRight ? 'left' : 'right';
        unitW = d;
        unitD = w;
      }
    }

    const wallOffsetMm = !isIsland
      ? Math.max(
          0,
          Math.round(
            wallSide === 'back'
              ? entity.x - (-half)
              : entity.y - backInnerY,
          ),
        )
      : undefined;

    let gapBeforeMm;
    if (!isIsland) {
      let prevEndFromWallStart = wallSide === 'back' ? 0 : 320;
      if (roomLayout) {
        const bandPlacements = (isWall ? roomLayout.wallPlacements : roomLayout.floorPlacements) || [];
        const sameWall = bandPlacements.filter((u) => (u.wallSide || 'back') === wallSide);
        if (sameWall.length > 0) {
          const last = sameWall[sameWall.length - 1];
          prevEndFromWallStart = (Number(last.offsetFromWallStartMm) || 0) + (Number(last.widthMm ?? last.width) || 0);
        } else if (wallSide === 'left') {
          prevEndFromWallStart = (isWall ? roomLayout.sideWallStartLeftMm : roomLayout.sideFloorStartLeftMm) ?? 320;
        } else if (wallSide === 'right') {
          prevEndFromWallStart = (isWall ? roomLayout.sideWallStartRightMm : roomLayout.sideFloorStartRightMm) ?? 320;
        } else {
          prevEndFromWallStart = 0;
        }
      }
      gapBeforeMm = Math.max(0, Math.round(wallOffsetMm - prevEndFromWallStart));
    }

    return {
      id: createCadId('cad_unit'),
      templateId: UNIT_TYPE_TO_TEMPLATE[resolvedType] || 'ut_base_standard',
      unitType: resolvedType,
      category: isIsland ? 'island' : isWall ? 'wall' : isTall ? 'tall' : 'base',
      title: entity.label || `یونیت ترسیمی اتوکد (${Math.round(unitW / 10)}×${Math.round(unitD / 10)} cm)`,
      width: unitW,
      height: isTall ? 2150 : isWall ? 720 : isIsland ? 900 : 850,
      depth: unitD,
      wallSide,
      planX: m.centerX,
      planY: m.centerY,
      ...(!isIsland ? { gapBeforeMm, wallOffsetMm } : {}),
      doorMaterialId: entity.materialId || 'oak_18',
      carcassMaterialId: 'white_16',
      handleStyle: 'bar',
      baseMode: isWall ? 'floating' : 'legs_plinth',
      backType: 'fiber_4',
    };
  }

  return null;
}

const CNC_FEATURE_LAYERS = new Set(['GROOVE', 'DRILL_35', 'POCKET', 'CUTOUT']);

function getEntityBounds2D(ent) {
  if (!ent) return null;
  if (ent.type === 'rect') {
    const rw = Number(ent.width ?? ent.w ?? 0);
    const rh = Number(ent.height ?? ent.h ?? 0);
    return { minX: ent.x, minY: ent.y, maxX: ent.x + rw, maxY: ent.y + rh };
  }
  if (ent.type === 'circle') {
    return { minX: ent.cx - ent.r, minY: ent.cy - ent.r, maxX: ent.cx + ent.r, maxY: ent.cy + ent.r };
  }
  if (ent.type === 'line') {
    return {
      minX: Math.min(ent.x1, ent.x2),
      minY: Math.min(ent.y1, ent.y2),
      maxX: Math.max(ent.x1, ent.x2),
      maxY: Math.max(ent.y1, ent.y2),
    };
  }
  if (ent.type === 'polyline' && Array.isArray(ent.points) && ent.points.length) {
    const xs = ent.points.map((p) => p.x);
    const ys = ent.points.map((p) => p.y);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }
  return null;
}

function isFeatureInsidePartBounds(partBounds, featBounds, tol = 2) {
  if (!partBounds || !featBounds) return false;
  return (
    featBounds.minX >= partBounds.minX - tol &&
    featBounds.maxX <= partBounds.maxX + tol &&
    featBounds.minY >= partBounds.minY - tol &&
    featBounds.maxY <= partBounds.maxY + tol
  );
}

function isInsideEnclosingPart(partEnt, partBounds, featEnt, featBounds, tol = 2) {
  if (!partBounds || !featBounds) return false;
  if (partEnt?.type === 'circle' && featEnt?.type === 'circle') {
    return Math.hypot(featEnt.cx - partEnt.cx, featEnt.cy - partEnt.cy) + featEnt.r <= partEnt.r + tol;
  }
  return isFeatureInsidePartBounds(partBounds, featBounds, tol);
}

/**
 * همگام‌سازی خودکار عملیات CNC (شیار، سوراخ ۳۵mm، پاکت و برش داخلی) ترسیم‌شده روی هر قطعه
 * و محاسبه زنده مسیر تولید آن قطعه
 */
export function syncCadDraftedCncOps(entities = [], targetEntityId = null) {
  const all = Array.isArray(entities) ? entities : [];
  const isSmallCircle = (e) => e && e.type === 'circle' && Number(e.r) <= 25;
  const isHoleEligibleSmallCircle = (e) =>
    isSmallCircle(e) &&
    e.layer !== 'walls' &&
    e.layer !== 'dims' &&
    e.layer !== 'GROOVE' &&
    e.layer !== 'POCKET' &&
    e.layer !== 'CUTOUT';

  // کانتورهای بیرونی قابل میزبانی سوراخ: مستطیل، چندخطی یا دایره با شعاع بزرگ‌تر از ۲۵mm
  const enclosingOutlines = all
    .filter((e) => {
      if (!e) return false;
      if (CNC_FEATURE_LAYERS.has(e.layer)) return false;
      if (e.layer === 'walls' || e.layer === 'dims') return false;
      return e.type === 'rect' || e.type === 'polyline' || (e.type === 'circle' && Number(e.r) > 25);
    })
    .map((ent) => ({ ent, bounds: getEntityBounds2D(ent) }));

  // دایره‌های با r <= 25 فقط وقتی داخل کانتور یک قطعه دیگر باشند سوراخ CNC محسوب می‌شوند؛
  // در غیر این صورت (دایره کوچک مستقل) همچنان به‌عنوان قطعه برش‌خورنده حفظ می‌شوند.
  const enclosedSmallCircles = new Set();
  for (const e of all) {
    if (!isHoleEligibleSmallCircle(e)) continue;
    const fBounds = getEntityBounds2D(e);
    const enclosed = enclosingOutlines.some(
      ({ ent: p, bounds: pBounds }) =>
        p !== e &&
        (p.id == null || p.id !== e.id) &&
        ((p.id != null && e.parentEntityId === p.id) || isInsideEnclosingPart(p, pBounds, e, fBounds, 2)),
    );
    if (enclosed) enclosedSmallCircles.add(e);
  }

  const featureEntities = all.filter((e) => {
    if (!e) return false;
    if (enclosedSmallCircles.has(e)) return true;
    if (e.layer === 'DRILL_35' && isSmallCircle(e)) return false;
    return CNC_FEATURE_LAYERS.has(e.layer);
  });

  const outlineEntities = all.filter((e) => {
    if (!e) return false;
    if (e.layer === 'walls' || e.layer === 'dims') return false;
    if (isHoleEligibleSmallCircle(e)) {
      return !enclosedSmallCircles.has(e);
    }
    if (CNC_FEATURE_LAYERS.has(e.layer)) return false;
    return e.type === 'rect' || e.type === 'polyline' || e.type === 'circle';
  });

  const selectedOutlines = targetEntityId
    ? outlineEntities.filter((e) => e.id === targetEntityId)
    : outlineEntities;

  return selectedOutlines.map((ent, idx) => {
    const pBounds = getEntityBounds2D(ent);
    const m = computeEntityMetrics(ent);
    const w = m.widthMm;
    const h = m.heightMm;
    const contour =
      ent.type === 'polyline'
        ? ent.points.map((pt) => ({ x: Math.round(pt.x - pBounds.minX), y: Math.round(pt.y - pBounds.minY) }))
        : ent.type === 'circle'
          ? circleContour(ent.r, ent.r, ent.r)
          : null;
    const isNonRect = ent.type === 'circle' || (ent.type === 'polyline' && isNonRectangularContour(contour));

    const grooves = [];
    const holes = [];
    const pockets = [];
    const cncOps = [];

    if (isNonRect) {
      cncOps.push({
        id: `${ent.id}_contour`,
        type: 'PROFILE',
        face: 'FRONT',
        label: 'کانتور غیرمستطیلی',
        depthMm: Number(ent.thicknessMm || 18),
        order: cncOps.length + 1,
      });
    }

    featureEntities.forEach((feat) => {
      if (feat === ent || (feat.id != null && feat.id === ent.id)) return;
      const fBounds = getEntityBounds2D(feat);
      const attached =
        (ent.id != null && feat.parentEntityId === ent.id) ||
        isInsideEnclosingPart(ent, pBounds, feat, fBounds, 2);
      if (!attached) return;

      const lyr = feat.layer;
      const isSmallCircleHole = enclosedSmallCircles.has(feat);
      if (isSmallCircleHole && isSmallCircle(ent)) return;
      if (lyr === 'DRILL_35' || isSmallCircleHole) {
        const d = Math.round((feat.r || (lyr === 'DRILL_35' ? 17.5 : 2.5)) * 2);
        const depth = Number(feat.depthMm ?? (d >= 30 ? 12.5 : 13));
        const cx = feat.type === 'circle' ? feat.cx : (fBounds.minX + fBounds.maxX) / 2;
        const cy = feat.type === 'circle' ? feat.cy : (fBounds.minY + fBounds.maxY) / 2;
        const label = d >= 30 && d <= 40 ? 'جای لولا ۳۵ میلی‌متر' : `سوراخ CNC ⌀${d}mm`;
        holes.push({
          id: feat.id,
          x: Math.round(cx - pBounds.minX),
          y: Math.round(cy - pBounds.minY),
          d,
          depth,
          fromSide: 'B',
          label,
        });
        cncOps.push({
          id: `op_${feat.id}`,
          type: 'DRILL',
          face: 'BACK',
          label,
          diameterMm: d,
          widthMm: d,
          depthMm: depth,
          order: cncOps.length + 1,
        });
      } else if (lyr === 'GROOVE') {
        const path =
          feat.type === 'line'
            ? [
                { x: Math.round(feat.x1 - pBounds.minX), y: Math.round(feat.y1 - pBounds.minY) },
                { x: Math.round(feat.x2 - pBounds.minX), y: Math.round(feat.y2 - pBounds.minY) },
              ]
            : feat.type === 'polyline' && Array.isArray(feat.points)
              ? feat.points.map((pt) => ({ x: Math.round(pt.x - pBounds.minX), y: Math.round(pt.y - pBounds.minY) }))
              : feat.type === 'rect'
                ? [
                    { x: Math.round(feat.x - pBounds.minX), y: Math.round(feat.y - pBounds.minY) },
                    { x: Math.round(feat.x + feat.width - pBounds.minX), y: Math.round(feat.y - pBounds.minY) },
                  ]
                : [];
        const widthMm = Number(feat.grooveWidthMm ?? feat.widthMm ?? 4);
        const depthMm = Number(feat.depthMm ?? 8);
        grooves.push({
          id: feat.id,
          label: feat.label || 'شیار CNC',
          path,
          width: widthMm,
          depth: depthMm,
        });
        cncOps.push({
          id: `op_${feat.id}`,
          type: 'GROOVE',
          face: 'BACK',
          label: feat.label || 'شیار CNC',
          widthMm,
          depthMm,
          order: cncOps.length + 1,
        });
      } else if (lyr === 'POCKET' || lyr === 'CUTOUT') {
        const isCutout = lyr === 'CUTOUT';
        const depthMm = isCutout ? Number(ent.thicknessMm || 18) : Number(feat.depthMm ?? 8);
        const label = feat.label || (isCutout ? 'برش داخلی (CUTOUT)' : 'پاکت / فاق CNC');
        const pkMetrics = computeEntityMetrics(feat);
        pockets.push({
          id: feat.id,
          label,
          width: pkMetrics.widthMm,
          height: pkMetrics.heightMm,
          depth: isCutout ? 'عبور' : depthMm,
        });
        cncOps.push({
          id: `op_${feat.id}`,
          type: 'POCKET',
          face: 'FRONT',
          label,
          widthMm: pkMetrics.widthMm,
          depthMm,
          order: cncOps.length + 1,
        });
      }
    });

    const basePart = {
      id: `cad_part_${ent.id || idx}`,
      entityId: ent.id,
      name: ent.label || `قطعه ترسیمی ${idx + 1}${cncOps.length > 0 ? ' (CNC)' : ''}`,
      count: 1,
      width: Math.min(w, h),
      length: Math.max(w, h),
      height: Math.max(w, h),
      thickness: Number(ent.thicknessMm || 18),
      materialId: ent.materialId || 'white_16',
      material: ent.materialId === 'oak_18' ? 'بلوط طبیعی / روکش چوب (۱۸ میل)' : 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      allowRotation: ent.layer !== 'cabinets',
      edges: { top: true, bottom: true, left: true, right: true },
      edgeThickness: 2,
      contour,
      isNonRectangular: isNonRect,
      grooves,
      holes,
      pockets,
      cncOps,
    };

    const evalRes = evaluatePartRouting(basePart);
    return {
      ...basePart,
      isCnc: evalRes.hasCNC,
      hasCNC: evalRes.hasCNC,
      cncReasons: evalRes.cncReasons,
      productionRoute: evalRes.route,
      canonicalStationCodes: evalRes.canonicalStationCodes,
    };
  });
}

/**
 * تبدیل اشیاء مستطیلی/چندخطی/دایره ترسیم‌شده در اتوکد به قطعات آماده چیدمان برش (Nesting)
 * همراه با همگام‌سازی خودکار شیار/سوراخ/پاکت‌های CNC روی هر قطعه
 */
export function cadEntitiesToCutParts(entities = [], defaultMaterialId = 'white_16') {
  return syncCadDraftedCncOps(entities).map((p) => ({
    ...p,
    materialId: p.materialId || defaultMaterialId,
  }));
}

/**
 * خروجی استاندارد AutoCAD DXF (AC1021) از تمام خطوط، دیوارها، قوس‌ها، ابعاد و کابینت‌های ترسیمی
 */
export function buildCadBlueprintDxfString(cadEntities = [], wallUnits = [], roomConfig = {}) {
  let handle = 256;
  const tags = (...pairs) => pairs.join('\n') + '\n';
  const nextHandle = () => (++handle).toString(16);
  const entity = (kind, layer, subclass, ...fields) =>
    tags(0, kind, 5, nextHandle(), 100, 'AcDbEntity', 8, layer, 100, subclass, ...fields);
  const dxfLine = (layer, x1, y1, x2, y2) =>
    entity('LINE', layer, 'AcDbLine', 10, x1, 20, -y1, 30, 0, 11, x2, 21, -y2, 31, 0);
  const dxfPolyline = (layer, points, closed) => points.length < 2 ? '' :
    entity('LWPOLYLINE', layer, 'AcDbPolyline', 90, points.length, 70, closed ? 1 : 0,
      ...points.flatMap(({ x, y }) => [10, x, 20, -y]));
  const dxfRect = (layer, x, y, w, h) => dxfPolyline(layer, [
    { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
  ], true);
  const dxfCircle = (layer, x, y, r) =>
    entity('CIRCLE', layer, 'AcDbCircle', 10, x, 20, -y, 30, 0, 40, r);
  const dxfText = (layer, x, y, height, text) =>
    entity('TEXT', layer, 'AcDbText', 10, x, 20, -y, 30, 0, 40, height,
      1, String(text ?? '').replace(/[\r\n]/g, ' '), 100, 'AcDbText');

  const dxfLayers = [
    ['CAD_WALLS', '7'],
    ['CAD_COLUMNS', '8'],
    ['CAD_OPENINGS', '4'],
    ['KITCHEN_UNITS', '3'],
    ['KITCHEN_WALL_UNITS', '5'],
    ['KITCHEN_ISLAND', '6'],
    ['CAD_DIMS', '2'],
    ['CAD_PANELS', '1'],
  ];
  for (const [name, def] of Object.entries(CAD_LAYERS)) {
    const layer = 'CAD_' + name.toUpperCase();
    if (!dxfLayers.some(([id]) => id === layer)) dxfLayers.push([layer, def.dxfColor]);
  }
  const header = tags(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1021',
    9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES') +
    tags(0, 'TABLE', 2, 'LAYER', 5, '2', 100, 'AcDbSymbolTable', 70, dxfLayers.length) +
    dxfLayers.map(([name, color]) => tags(0, 'LAYER', 5, nextHandle(), 330, '2',
      100, 'AcDbSymbolTableRecord', 100, 'AcDbLayerTableRecord', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS')).join('') +
    tags(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');

  let body = '';
  const layout = computeKitchenLayout(wallUnits, roomConfig);
  const backW = layout.backSpanMm;

  // دیوارهای اتاق (پشت، چپ، راست — از کنج داخلی تا لبه پایانی)
  const wg = layout.wallGeometry || computeWallRects(layout);
  const innerY = wg.back.innerStart.y ?? WALL_BACK_INNER_Y_MM;
  body += dxfRect('CAD_WALLS', wg.back.rect.x, wg.back.rect.y, wg.back.rect.width, wg.back.rect.height);
  if (wg.left) {
    body += dxfRect('CAD_WALLS', wg.left.rect.x, wg.left.rect.y, wg.left.rect.width, wg.left.rect.height);
  }
  if (wg.right) {
    body += dxfRect('CAD_WALLS', wg.right.rect.x, wg.right.rect.y, wg.right.rect.width, wg.right.rect.height);
  }

  // پنجره‌ها و درب‌های اتاق
  for (const op of layout.room.openings || []) {
    const side = op?.wallSide || 'back';
    if (!wg[side]) continue;
    const r = op?.rect || openingRect(op, layout).rect;
    if (!r) continue;
    const { x, y, width, height } = r;
    body += dxfRect('CAD_OPENINGS', x, y, width, height);
  }
  for (const col of layout.room.columns || []) {
    const side = col?.wallSide || 'back';
    if (!wg[side]) continue;
    const r = col?.rect || columnRect(col, layout).rect;
    if (!r) continue;
    const { x, y, width, height } = r;
    body += dxfRect('CAD_COLUMNS', x, y, width, height);
    body += dxfText('CAD_COLUMNS', x, y + height / 2, 26, col.label || 'COL');
  }

  (cadEntities || []).forEach((ent) => {
    const lyr = `CAD_${String(ent.layer || 'PANELS').toUpperCase()}`;
    if (ent.type === 'line') {
      body += dxfLine(lyr, ent.x1, ent.y1, ent.x2, ent.y2);
    } else if (ent.type === 'wall') {
      body += dxfPolyline(lyr, freeWallPolygon(ent), true);
    } else if (ent.type === 'rect') {
      body += dxfRect(lyr, ent.x, ent.y, ent.width, ent.height);
      if (ent.label) body += dxfText(lyr, ent.x + 25, ent.y + ent.height / 2, 36, ent.label);
    } else if (ent.type === 'circle') {
      body += dxfCircle(lyr, ent.cx, ent.cy, ent.r);
    } else if (ent.type === 'arc') {
      const p1 = { x: ent.x1, y: ent.y1 };
      const pm = { x: ent.mx, y: ent.my };
      const p2 = { x: ent.x2, y: ent.y2 };
      const arc = arcThrough(p1, pm, p2);
      if (arc) {
        const toDxfAngle = (radians) => ((-radians * 180 / Math.PI) % 360 + 360) % 360;
        const start = toDxfAngle(arc.start);
        const end = toDxfAngle(arc.start + arc.sweep);
        body += entity('ARC', lyr, 'AcDbCircle', 10, arc.cx, 20, -arc.cy, 30, 0, 40, arc.r,
          100, 'AcDbArc', 50, arc.sweep > 0 ? end : start, 51, arc.sweep > 0 ? start : end);
      } else {
        body += dxfLine(lyr, p1.x, p1.y, p2.x, p2.y);
      }
    } else if (ent.type === 'polyline' && Array.isArray(ent.points)) {
      body += dxfPolyline(lyr, ent.points, ent.closed);
    } else if (ent.type === 'dim') {
      const len = Math.round(Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1));
      body += dxfLine('CAD_DIMS', ent.x1, ent.y1, ent.x2, ent.y2);
      body += dxfText('CAD_DIMS', (ent.x1 + ent.x2) / 2, (ent.y1 + ent.y2) / 2 - 30, 32, `${len} mm`);
    }
  });

  // یونیت‌های زمینی و قدی چیده‌شده روی همه دیوارها
  const placeUnitRect = (layer, u) => {
    const uw = Number(u.widthMm || u.width || 600);
    const ud = Number(u.depthMm || u.depth || 560);
    if (u.wallSide === 'left') {
      body += dxfRect(layer, -backW / 2, u.startMm + innerY, ud, uw);
      body += dxfText(layer, -backW / 2 + 20, u.startMm + innerY + uw / 2, 26, `${u.title || 'Unit'} (${uw}x${u.height}mm)`);
    } else if (u.wallSide === 'right') {
      body += dxfRect(layer, backW / 2 - ud, u.startMm + innerY, ud, uw);
      body += dxfText(layer, backW / 2 - ud + 20, u.startMm + innerY + uw / 2, 26, `${u.title || 'Unit'} (${uw}x${u.height}mm)`);
    } else {
      body += dxfRect(layer, u.startMm, innerY, uw, ud);
      body += dxfText(layer, u.startMm + 20, innerY + ud / 2, 26, `${u.title || 'Unit'} (${uw}x${u.height}mm)`);
    }
  };
  layout.floorPlacements.forEach((u) => placeUnitRect('KITCHEN_UNITS', u));
  layout.wallPlacements.forEach((u) => placeUnitRect('KITCHEN_WALL_UNITS', u));
  layout.islandPlacements.forEach((u) => {
    const uw = Number(u.widthMm || u.width || 1600);
    const ud = Number(u.depthMm || u.depth || 950);
    body += dxfRect('KITCHEN_ISLAND', (u.planX ?? 0) - uw / 2, (u.planY ?? 1250) - ud / 2, uw, ud);
    body += dxfText('KITCHEN_ISLAND', (u.planX ?? 0) - uw / 4, u.planY ?? 1250, 28, `${u.title || 'Island'} (${uw}x${ud}mm)`);
  });

  return header + body + '0\nENDSEC\n0\nEOF';
}

export async function exportCadBlueprintDxf(cadEntities = [], wallUnits = [], roomConfig = {}, filename) {
  const dxf = buildCadBlueprintDxfString(cadEntities, wallUnits, roomConfig);
  const defaultName = filename || `Kardo_Project_${new Date().toISOString().slice(0, 10)}.dxf`;
  return await saveTextFile({
    content: dxf,
    defaultName,
    extension: 'dxf',
    filterName: 'AutoCAD DXF',
    mimeType: 'application/dxf;charset=utf-8',
  });
}
