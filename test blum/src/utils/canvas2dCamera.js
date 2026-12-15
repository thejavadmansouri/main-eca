/**
 * Pure, zero-DOM 2D Canvas Camera (mm <-> CSS px) and Hit-Testing Engine.
 * Shared foundation for Phase 3 Canvas 2D drafting board and unit interaction.
 */

import {
  WALL_THICKNESS_MM,
  unitPlanRect,
} from './roomGeometry.js';
import { computeThreePointArc } from './cadDraftingEngine.js';

export { unitPlanRect };

const DEFAULT_MIN_ZOOM = 0.25;
const DEFAULT_MAX_ZOOM = 8;

/**
 * Create an immutable uniform-scale, letterbox-centered 2D camera.
 * World coordinates are in millimetres (mm); screen coordinates are in CSS pixels (px).
 */
export function createCamera2D({
  viewportW,
  viewportH,
  baseVbW,
  baseVbH,
  zoom = 1,
  panX = 0,
  panY = 0,
  originY = -900,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
} = {}) {
  const safeVw = Number.isFinite(Number(viewportW)) && Number(viewportW) > 0 ? Number(viewportW) : 1;
  const safeVh = Number.isFinite(Number(viewportH)) && Number(viewportH) > 0 ? Number(viewportH) : 1;
  const safeBaseW = Number.isFinite(Number(baseVbW)) && Number(baseVbW) > 0 ? Number(baseVbW) : 4800;
  const safeBaseH = Number.isFinite(Number(baseVbH)) && Number(baseVbH) > 0 ? Number(baseVbH) : 3400;
  const zMin = Number.isFinite(Number(minZoom)) && Number(minZoom) > 0 ? Number(minZoom) : DEFAULT_MIN_ZOOM;
  const zMax = Number.isFinite(Number(maxZoom)) && Number(maxZoom) >= zMin ? Number(maxZoom) : DEFAULT_MAX_ZOOM;
  const safeZoom = Math.max(zMin, Math.min(zMax, Number(zoom) || 1));
  const safePanX = Number.isFinite(Number(panX)) ? Number(panX) : 0;
  const safePanY = Number.isFinite(Number(panY)) ? Number(panY) : 0;
  const safeOriginY = Number.isFinite(Number(originY)) ? Number(originY) : -900;

  const vbWidth = safeBaseW / safeZoom;
  const vbHeight = safeBaseH / safeZoom;
  const scale = Math.min(safeVw / vbWidth, safeVh / vbHeight);
  const vbMinX = -vbWidth / 2 + safePanX;
  const vbMinY = safeOriginY + safePanY;
  const offsetX = (safeVw - vbWidth * scale) / 2;
  const offsetY = (safeVh - vbHeight * scale) / 2;

  return {
    viewportW: safeVw,
    viewportH: safeVh,
    baseVbW: safeBaseW,
    baseVbH: safeBaseH,
    zoom: safeZoom,
    panX: safePanX,
    panY: safePanY,
    originY: safeOriginY,
    vbWidth,
    vbHeight,
    vbMinX,
    vbMinY,
    scale,
    offsetX,
    offsetY,
  };
}

/**
 * Convert world coordinates (mm) to screen coordinates (CSS px).
 */
export function worldToScreen(wx, wy, cam) {
  return {
    x: cam.offsetX + (wx - cam.vbMinX) * cam.scale,
    y: cam.offsetY + (wy - cam.vbMinY) * cam.scale,
  };
}

/**
 * Exact inverse of worldToScreen: convert screen coordinates (CSS px) to world coordinates (mm).
 */
export function screenToWorld(sx, sy, cam) {
  const inv = cam.scale > 0 ? 1 / cam.scale : 1;
  return {
    x: cam.vbMinX + (sx - cam.offsetX) * inv,
    y: cam.vbMinY + (sy - cam.offsetY) * inv,
  };
}

/**
 * Zoom camera by `factor` anchored at screen pixel `(sx, sy)` so `screenToWorld(sx, sy)` stays invariant.
 */
export function zoomAtScreenPoint(
  cam,
  sx,
  sy,
  factor,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
) {
  const safeFactor = Number.isFinite(Number(factor)) && Number(factor) > 0 ? Number(factor) : 1;
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, cam.zoom * safeFactor));
  const anchor = screenToWorld(sx, sy, cam);

  const nextVbW = cam.baseVbW / nextZoom;
  const nextVbH = cam.baseVbH / nextZoom;
  const nextScale = Math.min(cam.viewportW / nextVbW, cam.viewportH / nextVbH);
  const nextOffsetX = (cam.viewportW - nextVbW * nextScale) / 2;
  const nextOffsetY = (cam.viewportH - nextVbH * nextScale) / 2;
  const invNext = nextScale > 0 ? 1 / nextScale : 1;

  const nextVbMinX = anchor.x - (sx - nextOffsetX) * invNext;
  const nextVbMinY = anchor.y - (sy - nextOffsetY) * invNext;

  return {
    zoom: nextZoom,
    panX: nextVbMinX + nextVbW / 2,
    panY: nextVbMinY - cam.originY,
  };
}

/**
 * Shift pan by a screen drag delta `(dxPx, dyPx)` so world content tracks the pointer 1:1.
 */
export function panByScreenDelta(cam, dxPx, dyPx) {
  const inv = cam.scale > 0 ? 1 / cam.scale : 1;
  return {
    panX: cam.panX - (Number(dxPx) || 0) * inv,
    panY: cam.panY - (Number(dyPx) || 0) * inv,
  };
}

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Hit-test grip handles for a selected CAD entity; returns nearest grip index within `toleranceMm` or `-1`.
 */
export function hitTestCadGrips(worldPt, _entity, grips = [], toleranceMm = 25) {
  if (!worldPt || !Array.isArray(grips) || grips.length === 0) return -1;
  const tol = Math.max(0, Number(toleranceMm) || 0);
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < grips.length; i++) {
    const g = grips[i];
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y)) continue;
    const d = Math.hypot(worldPt.x - g.x, worldPt.y - g.y);
    if (d <= tol && d < bestDist) {
      bestDist = d;
      bestIdx = Number.isInteger(g.idx) ? g.idx : i;
    }
  }
  return bestIdx;
}

function measureCadEntityHit(worldPt, ent, tol) {
  const px = worldPt.x;
  const py = worldPt.y;

  if (ent.type === 'line') {
    const d = distPointToSegment(px, py, ent.x1, ent.y1, ent.x2, ent.y2);
    return d <= tol ? { dist: d, interior: false } : null;
  }

  if (ent.type === 'wall') {
    const thk = Number(ent.thicknessMm) > 0 ? Number(ent.thicknessMm) : WALL_THICKNESS_MM;
    const halfThk = thk / 2;
    const d = distPointToSegment(px, py, ent.x1, ent.y1, ent.x2, ent.y2);
    return d <= halfThk + tol ? { dist: Math.max(0, d - halfThk), interior: false } : null;
  }

  if (ent.type === 'rect') {
    const x = Number(ent.x) || 0;
    const y = Number(ent.y) || 0;
    const w = Number(ent.width ?? ent.w) || 0;
    const h = Number(ent.height ?? ent.h) || 0;
    const x0 = Math.min(x, x + w);
    const x1 = Math.max(x, x + w);
    const y0 = Math.min(y, y + h);
    const y1 = Math.max(y, y + h);
    const edgeDist = Math.min(
      distPointToSegment(px, py, x0, y0, x1, y0),
      distPointToSegment(px, py, x1, y0, x1, y1),
      distPointToSegment(px, py, x1, y1, x0, y1),
      distPointToSegment(px, py, x0, y1, x0, y0),
    );
    if (edgeDist <= tol) return { dist: edgeDist, interior: false };
    if (px >= x0 && px <= x1 && py >= y0 && py <= y1) {
      return { dist: edgeDist, interior: true };
    }
    return null;
  }

  if (ent.type === 'circle') {
    const cx = Number(ent.cx) || 0;
    const cy = Number(ent.cy) || 0;
    const r = Math.max(0, Number(ent.r) || 0);
    const dc = Math.hypot(px - cx, py - cy);
    const perimDist = Math.abs(dc - r);
    if (perimDist <= tol) return { dist: perimDist, interior: false };
    if (dc <= r) return { dist: perimDist, interior: true };
    return null;
  }

  if (ent.type === 'arc') {
    const p1 = { x: Number(ent.x1) || 0, y: Number(ent.y1) || 0 };
    const pm = { x: Number(ent.mx) || 0, y: Number(ent.my) || 0 };
    const p2 = { x: Number(ent.x2) || 0, y: Number(ent.y2) || 0 };
    const arc = computeThreePointArc(p1, pm, p2);
    if (!arc || arc.collinear || !arc.r) {
      const d = distPointToSegment(px, py, p1.x, p1.y, p2.x, p2.y);
      return d <= tol ? { dist: d, interior: false } : null;
    }
    const tau = Math.PI * 2;
    const ang = Math.atan2(py - arc.cy, px - arc.cx);
    const rel =
      arc.sweep >= 0
        ? (((ang - arc.start) % tau) + tau) % tau
        : (((arc.start - ang) % tau) + tau) % tau;
    const inSweep = rel <= Math.abs(arc.sweep) + 1e-6;
    const d = inSweep
      ? Math.abs(Math.hypot(px - arc.cx, py - arc.cy) - arc.r)
      : Math.min(Math.hypot(px - p1.x, py - p1.y), Math.hypot(px - p2.x, py - p2.y));
    return d <= tol ? { dist: d, interior: false } : null;
  }

  if (ent.type === 'polyline' && Array.isArray(ent.points) && ent.points.length >= 2) {
    const pts = ent.points;
    const segCount = ent.closed && pts.length >= 3 ? pts.length : pts.length - 1;
    let minDist = Infinity;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const d = distPointToSegment(px, py, a.x, a.y, b.x, b.y);
      if (d < minDist) minDist = d;
    }
    return minDist <= tol ? { dist: minDist, interior: false } : null;
  }

  if (ent.type === 'dim') {
    const x1 = Number(ent.x1) || 0;
    const y1 = Number(ent.y1) || 0;
    const x2 = Number(ent.x2) || 0;
    const y2 = Number(ent.y2) || 0;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const nx = len > 0 ? -dy / len : 0;
    const ny = len > 0 ? dx / len : -1;
    const off = Number.isFinite(Number(ent.offset)) ? Number(ent.offset) : 140;
    const dx1 = x1 + nx * off;
    const dy1 = y1 + ny * off;
    const dx2 = x2 + nx * off;
    const dy2 = y2 + ny * off;
    const d = Math.min(
      distPointToSegment(px, py, x1, y1, x2, y2),
      distPointToSegment(px, py, dx1, dy1, dx2, dy2),
      distPointToSegment(px, py, x1, y1, dx1, dy1),
      distPointToSegment(px, py, x2, y2, dx2, dy2),
    );
    return d <= tol ? { dist: d, interior: false } : null;
  }

  return null;
}

/**
 * Hit-test CAD entities in reverse (topmost) order.
 * Stroke/border hits take priority over interior fill hits; nearest (then topmost) wins.
 */
export function hitTestCadEntities(worldPt, entities = [], toleranceMm = 25) {
  if (!worldPt || !Array.isArray(entities) || entities.length === 0) return null;
  const tol = Math.max(0, Number(toleranceMm) || 0);
  let bestStroke = null;
  let bestStrokeDist = Infinity;
  let bestInterior = null;

  for (let i = entities.length - 1; i >= 0; i--) {
    const ent = entities[i];
    if (!ent) continue;
    const hit = measureCadEntityHit(worldPt, ent, tol);
    if (!hit) continue;
    if (!hit.interior) {
      if (hit.dist < bestStrokeDist) {
        bestStrokeDist = hit.dist;
        bestStroke = ent;
      }
    } else if (!bestInterior) {
      bestInterior = ent;
    }
  }
  return bestStroke || bestInterior;
}

/**
 * Hit-test placed kitchen units (islands, wall units, floor units) in top-to-bottom visual order.
 */
export function hitTestLayoutUnits(
  worldPt,
  layout,
  wallUnits = [],
  { includeIsland = true, includeWall = true, includeFloor = true } = {},
) {
  if (!worldPt || !layout) return null;
  const byId = new Map();
  for (const wu of wallUnits || []) {
    if (wu?.id) byId.set(wu.id, wu);
  }

  const layers = [];
  if (includeIsland) layers.push({ kind: 'island', list: layout.islandPlacements || [] });
  if (includeWall) layers.push({ kind: 'wall', list: layout.wallPlacements || [] });
  if (includeFloor) layers.push({ kind: 'floor', list: layout.floorPlacements || [] });

  for (const { kind, list } of layers) {
    for (let i = list.length - 1; i >= 0; i--) {
      const placed = list[i];
      const fullUnit = (placed.id && byId.get(placed.id)) || placed;
      const r = unitPlanRect(placed, layout, kind);
      if (!r) continue;
      let tx = worldPt.x;
      let ty = worldPt.y;
      const rotDeg = Number(fullUnit?.rotationDeg ?? placed?.rotationDeg) || 0;
      if (Math.abs(rotDeg) > 0.05) {
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        const rad = (-rotDeg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = worldPt.x - cx;
        const dy = worldPt.y - cy;
        tx = cx + dx * cos - dy * sin;
        ty = cy + dx * sin + dy * cos;
      }
      if (
        tx >= r.x &&
        tx <= r.x + r.width &&
        ty >= r.y &&
        ty <= r.y + r.height
      ) {
        return {
          unit: fullUnit,
          kind,
          wallSide: kind === 'island' ? 'island' : (placed.wallSide || 'back'),
        };
      }
    }
  }

  return null;
}

/**
 * Hit-test placed kitchen units in 2D Wall Elevation coordinates
 * (`worldPt.x` = offset along wall mm, `worldPt.y = -elevationMm`).
 */
export function hitTestElevationUnits(
  worldPt,
  layout,
  wallUnits = [],
  wallSide = 'back',
  showUpperUnits = true,
) {
  if (!worldPt || !layout) return null;
  const byId = new Map();
  for (const wu of wallUnits || []) {
    if (wu?.id) byId.set(wu.id, wu);
  }
  const backHalf = (layout.backSpanMm || 4200) / 2;
  const mountBottomDefault = Number(layout?.room?.wallMountHeightMm ?? 1450);
  const unitLeftMm = (u) => {
    if ((u.wallSide || 'back') === 'back') return (u.startMm ?? 0) + backHalf;
    return Number(u.startMm ?? u.offsetFromWallStartMm ?? 0);
  };

  const checkList = (list, isWall) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const u = list[i];
      if (!u || (u.wallSide || 'back') !== wallSide) continue;
      const full = (u.id && byId.get(u.id)) || u;
      const left = unitLeftMm(u);
      const width = Math.max(1, Number(u.widthMm ?? u.width) || 600);
      const height = Math.max(1, Number(u.height) || (isWall ? 720 : 850));
      const bottomMm = isWall
        ? Number(full?.mountHeightMm ?? u.mountHeightMm ?? mountBottomDefault)
        : 0;
      const topMm = bottomMm + height;
      if (
        worldPt.x >= left &&
        worldPt.x <= left + width &&
        worldPt.y >= -topMm &&
        worldPt.y <= -bottomMm
      ) {
        return {
          unit: full,
          kind: isWall ? 'wall' : 'floor',
          wallSide,
        };
      }
    }
    return null;
  };

  if (showUpperUnits) {
    const hitW = checkList(layout.wallPlacements || [], true);
    if (hitW) return hitW;
  }
  return checkList(layout.floorPlacements || [], false);
}
