/**
 * Pure-JS Independent Reference Oracle for Kernel Parity Tests (TEST-ONLY FIXTURE).
 * Contains ZERO imports from cadKernel.js / WASM so parity tests never become tautological
 * after production modules (roomGeometry.js, cadDraftingEngine.js) delegate to Rust/WASM.
 */

export const REF_WALL_THICKNESS_MM = 40;
export const REF_WALL_BACK_INNER_Y_MM = -320;
const MIN_COLUMN_DIM_MM = 50;
const MIN_COLUMN_HEIGHT_MM = 100;

function refWallSpanForSide(side, layout) {
  if (side === 'left') {
    return Math.max(600, Number(layout?.leftSpanMm) || Number(layout?.room?.leftWallMm) || 2800);
  }
  if (side === 'right') {
    return Math.max(600, Number(layout?.rightSpanMm) || Number(layout?.room?.rightWallMm) || 2800);
  }
  return Math.max(600, Number(layout?.backSpanMm) || Number(layout?.room?.backWallMm) || 4200);
}

export function refFitWallInterval(offset, width, span) {
  const clampedW = Math.max(0, Math.min(width, Math.max(0, span)));
  const clampedO = Math.max(0, Math.min(offset, span - clampedW));
  return [clampedO, clampedW];
}

export function refWallRect(side, backSpanMm, offset, width, depth) {
  const half = backSpanMm / 2;
  if (side === 'back') {
    return {
      x: -half + offset,
      y: REF_WALL_BACK_INNER_Y_MM + Math.min(0, depth),
      width,
      height: Math.abs(depth),
    };
  }
  if (side === 'left') {
    return {
      x: -half + Math.min(0, depth),
      y: REF_WALL_BACK_INNER_Y_MM + offset,
      width: Math.abs(depth),
      height: width,
    };
  }
  return {
    x: half - Math.max(0, depth),
    y: REF_WALL_BACK_INNER_Y_MM + offset,
    width: Math.abs(depth),
    height: width,
  };
}

export function refComputeWallRects(layout, wallThicknessMm = REF_WALL_THICKNESS_MM) {
  const tNum = Number(wallThicknessMm);
  const T = Number.isFinite(tNum) && tNum > 0 ? tNum : REF_WALL_THICKNESS_MM;
  const backSpanMm = refWallSpanForSide('back', layout);
  const leftSpanMm = refWallSpanForSide('left', layout);
  const rightSpanMm = refWallSpanForSide('right', layout);
  const half = backSpanMm / 2;
  const innerY = REF_WALL_BACK_INNER_Y_MM;
  const shape = layout?.effectiveShape || layout?.room?.shape || 'straight';
  const hasLeft = shape !== 'straight';
  const hasRight = shape === 'u_shape';

  const back = {
    innerStart: { x: -half, y: innerY },
    innerEnd: { x: half, y: innerY },
    innerLengthMm: backSpanMm,
    rect: {
      x: -half - (hasLeft ? T : 0),
      y: innerY - T,
      width: backSpanMm + (hasLeft ? T : 0) + (hasRight ? T : 0),
      height: T,
    },
  };

  const left = hasLeft
    ? {
        innerStart: { x: -half, y: innerY },
        innerEnd: { x: -half, y: innerY + leftSpanMm },
        innerLengthMm: leftSpanMm,
        rect: {
          x: -half - T,
          y: innerY,
          width: T,
          height: leftSpanMm,
        },
      }
    : null;

  const right = hasRight
    ? {
        innerStart: { x: half, y: innerY },
        innerEnd: { x: half, y: innerY + rightSpanMm },
        innerLengthMm: rightSpanMm,
        rect: {
          x: half,
          y: innerY,
          width: T,
          height: rightSpanMm,
        },
      }
    : null;

  return { back, left, right, wallThicknessMm: T, innerY };
}

export function refColumnRect(col, layout) {
  const side = col?.wallSide === 'left' || col?.wallSide === 'right' ? col.wallSide : 'back';
  const backSpanMm = refWallSpanForSide('back', layout);
  const span = refWallSpanForSide(side, layout);
  const ceilingRaw = Number(layout?.room?.ceilingHeightMm);
  const ceiling = Math.max(
    MIN_COLUMN_HEIGHT_MM,
    Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : 2800,
  );

  const rawWidth = col?.widthMm;
  const reqWidth = rawWidth === undefined || rawWidth === null || rawWidth === '' ? 350 : Number(rawWidth);
  const clampedMinWidth = Math.max(MIN_COLUMN_DIM_MM, Number.isFinite(reqWidth) ? reqWidth : 350);

  const rawDepth = col?.depthMm;
  const reqDepth = rawDepth === undefined || rawDepth === null || rawDepth === '' ? 350 : Number(rawDepth);
  const maxDepth =
    side === 'back'
      ? Math.max(refWallSpanForSide('left', layout), refWallSpanForSide('right', layout))
      : backSpanMm;
  const fittedDepth = Math.min(
    maxDepth,
    Math.max(MIN_COLUMN_DIM_MM, Number.isFinite(reqDepth) ? reqDepth : 350),
  );

  const rawOffset = Number(col?.offsetMm);
  const reqOffset = Number.isFinite(rawOffset) ? rawOffset : 0;

  const [fittedOffset, fittedWidth] = refFitWallInterval(reqOffset, clampedMinWidth, span);
  const rect = refWallRect(side, backSpanMm, fittedOffset, fittedWidth, fittedDepth);

  const rawHeight = Number(col?.heightMm);
  const baseHeight = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : ceiling;
  const heightMm = Math.min(ceiling, Math.max(MIN_COLUMN_HEIGHT_MM, baseHeight));

  return {
    ...col,
    wallSide: side,
    offsetMm: fittedOffset,
    widthMm: fittedWidth,
    depthMm: fittedDepth,
    heightMm,
    rect,
  };
}

export function refOpeningRect(op, layout) {
  const side = op?.wallSide === 'left' || op?.wallSide === 'right' ? op.wallSide : 'back';
  const kind = op?.kind === 'door' ? 'door' : 'window';
  const backSpanMm = refWallSpanForSide('back', layout);
  const span = refWallSpanForSide(side, layout);
  const ceilingRaw = Number(layout?.room?.ceilingHeightMm);
  const ceiling = Math.max(100, Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : 2800);

  const rawWidth = op?.widthMm;
  const reqWidth = rawWidth === undefined || rawWidth === null || rawWidth === '' ? 1000 : Number(rawWidth);
  const clampedMinWidth = Math.max(50, Number.isFinite(reqWidth) && reqWidth > 0 ? reqWidth : 1000);

  const rawOffset = Number(op?.offsetMm);
  const reqOffset = Number.isFinite(rawOffset) ? rawOffset : 0;

  const [fittedOffset, fittedWidth] = refFitWallInterval(reqOffset, clampedMinWidth, span);
  const rect = refWallRect(side, backSpanMm, fittedOffset, fittedWidth, -REF_WALL_THICKNESS_MM);

  const sillRaw = op?.sillMm;
  const sillNum = sillRaw === undefined || sillRaw === null || sillRaw === '' ? 1100 : Number(sillRaw);
  const bottomMm = kind === 'door' ? 0 : Math.max(0, Number.isFinite(sillNum) ? sillNum : 1100);

  const defaultHeight = kind === 'door' ? 2100 : 1100;
  const rawHeight = op?.heightMm;
  const reqHeight = rawHeight === undefined || rawHeight === null || rawHeight === '' ? defaultHeight : Number(rawHeight);
  const baseHeight = Number.isFinite(reqHeight) && reqHeight > 0 ? reqHeight : defaultHeight;
  const maxHeight = Math.max(100, ceiling - bottomMm);
  const heightMm = Math.min(maxHeight, Math.max(100, baseHeight));

  return {
    ...op,
    kind,
    wallSide: side,
    offsetMm: fittedOffset,
    widthMm: fittedWidth,
    bottomMm,
    heightMm,
    rect,
  };
}

/** Pure-JS OSNAP priority loop (Phase-1 cadDraftingEngine.js:251-265) */
export function refFindBestSnap(rawPt, snapTargets = [], toleranceMm = 5) {
  if (!rawPt || !Array.isArray(snapTargets) || snapTargets.length === 0) return null;
  let best = null;
  let bestIndex = -1;
  let bestD = Infinity;
  const priority = { end: 0, inter: 1, center: 2, mid: 3 };
  for (let i = 0; i < snapTargets.length; i++) {
    const t = snapTargets[i];
    const p = priority[t.type];
    if (p === undefined) continue;
    const d = Math.hypot(t.x - rawPt.x, t.y - rawPt.y);
    if (d <= toleranceMm && (!best || p < priority[best.type] || (p === priority[best.type] && d < bestD))) {
      bestD = d;
      best = t;
      bestIndex = i;
    }
  }
  return best ? { index: bestIndex, x: best.x, y: best.y, type: best.type, label: best.label ?? null } : null;
}

/** Pure-JS line/wall parallel offset (Phase-1 cadDraftingEngine.js:469-487) */
export function refOffsetLine(entity, distanceMm = 200, refPt = { x: 0, y: 0 }) {
  const dist = Math.abs(Number(distanceMm));
  if (!entity || !Number.isFinite(dist) || dist === 0) return null;
  const dx = entity.x2 - entity.x1;
  const dy = entity.y2 - entity.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;
  const nx = -dy / len;
  const ny = dx / len;
  const midX = (entity.x1 + entity.x2) / 2;
  const midY = (entity.y1 + entity.y2) / 2;
  const sideDot = (refPt.x - midX) * nx + (refPt.y - midY) * ny >= 0 ? 1 : -1;
  return {
    x1: entity.x1 + nx * dist * sideDot,
    y1: entity.y1 + ny * dist * sideDot,
    x2: entity.x2 + nx * dist * sideDot,
    y2: entity.y2 + ny * dist * sideDot,
  };
}

/** Pure-JS polyline parallel offset (Phase-1 cadDraftingEngine.js:517-582) */
export function refOffsetPolyline(points, closed, distanceMm = 200, refPt = { x: 0, y: 0 }) {
  const dist = Math.abs(Number(distanceMm));
  if (!Array.isArray(points) || points.length < 2 || !Number.isFinite(dist) || dist === 0) return null;
  const isClosed = Boolean(closed && points.length >= 3);
  const segCount = isClosed ? points.length : points.length - 1;

  let bestSegDist = Infinity;
  let sideSign = 1;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const t = Math.max(0, Math.min(1, ((refPt.x - a.x) * dx + (refPt.y - a.y) * dy) / (len * len)));
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const d = Math.hypot(refPt.x - px, refPt.y - py);
    if (d < bestSegDist) {
      bestSegDist = d;
      sideSign = (refPt.x - px) * nx + (refPt.y - py) * ny >= 0 ? 1 : -1;
    }
  }

  const offsetEdges = [];
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = (-dy / len) * dist * sideSign;
    const ny = (dx / len) * dist * sideSign;
    offsetEdges.push({ p1: { x: a.x + nx, y: a.y + ny }, p2: { x: b.x + nx, y: b.y + ny } });
  }

  const intersectLines = (e1, e2) => {
    const x1 = e1.p1.x;
    const y1 = e1.p1.y;
    const x2 = e1.p2.x;
    const y2 = e1.p2.y;
    const x3 = e2.p1.x;
    const y3 = e2.p1.y;
    const x4 = e2.p2.x;
    const y4 = e2.p2.y;
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-4) return e1.p2;
    const ix = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / denom;
    const iy = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / denom;
    if (Math.hypot(ix - e1.p2.x, iy - e1.p2.y) > dist * 3.5) {
      return { x: (e1.p2.x + e2.p1.x) / 2, y: (e1.p2.y + e2.p1.y) / 2 };
    }
    return { x: ix, y: iy };
  };

  return points.map((_, idx) => {
    if (!isClosed && idx === 0) return { x: offsetEdges[0].p1.x, y: offsetEdges[0].p1.y };
    if (!isClosed && idx === points.length - 1) {
      const lastE = offsetEdges[offsetEdges.length - 1];
      return { x: lastE.p2.x, y: lastE.p2.y };
    }
    const prevE = offsetEdges[(idx - 1 + offsetEdges.length) % offsetEdges.length];
    const nextE = offsetEdges[idx % offsetEdges.length];
    return intersectLines(prevE, nextE);
  });
}
