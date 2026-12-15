/**
 * Single Source of Truth for Room & Wall Geometry (2D Plan, 3D Scene, DXF, Validation)
 * Pure functions, all linear dimensions in millimetres (mm) except planToScene (metres).
 * Built on top of the Rust/WASM kernel wrapper (./cadKernel.js).
 */

import {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  freeWallPolygon as kernelFreeWallPolygon,
  wallRect,
  fitWallInterval,
  wallRectsMm,
  columnRectMm,
  openingRectMm,
  cornerTriangle,
  extrudeRectM,
  rectOverlaps,
} from './cadKernel.js';

export {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  wallRect,
  fitWallInterval,
  cornerTriangle as solveCornerTriangle,
  extrudeRectM as extrudeRectMeters,
  rectOverlaps as findRectOverlaps,
};

export const MM_TO_M = 0.001;
export const MIN_COLUMN_DIM_MM = 50;
export const MIN_COLUMN_HEIGHT_MM = 100;
export const DEFAULT_WALL_MOUNT_HEIGHT_MM = 1450;
export const COUNTERTOP_FRONT_OVERHANG_MM = 20;

/**
 * Convert 2D plan coordinates (mm) to 3D scene XZ coordinates (metres).
 * Scene Z equals plan Y in metres everywhere (back wall inner face at z = -0.32m).
 */
export function planToScene(xMm, yMm) {
  return {
    x: (Number(xMm) || 0) * MM_TO_M,
    z: (Number(yMm) || 0) * MM_TO_M,
  };
}

/**
 * Polygon vertices (mm) for a free-drawn CAD wall segment, defaulting thickness to WALL_THICKNESS_MM (40mm).
 */
export function freeWallPolygon(ent) {
  const thicknessNum = Number(ent?.thicknessMm);
  const thicknessMm =
    Number.isFinite(thicknessNum) && thicknessNum > 0
      ? thicknessNum
      : WALL_THICKNESS_MM;
  return kernelFreeWallPolygon({
    ...ent,
    thicknessMm,
  });
}

/**
 * Bottom elevation (mm) of a wall-mounted cabinet.
 * Priority: unit.mountHeightMm -> room.wallMountHeightMm -> 1450.
 */
export function wallMountBottomMm(unit, room) {
  const raw = unit?.mountHeightMm ?? room?.wallMountHeightMm;
  if (raw === undefined || raw === null || raw === '') {
    return DEFAULT_WALL_MOUNT_HEIGHT_MM;
  }
  const val = Number(raw);
  return Number.isFinite(val) ? val : DEFAULT_WALL_MOUNT_HEIGHT_MM;
}

/**
 * Resolve the effective inner span (mm) for a room wall side ('back' | 'left' | 'right').
 */
export function wallSpanForSide(side, layout) {
  if (side === 'left') {
    return Math.max(600, Number(layout?.leftSpanMm) || Number(layout?.room?.leftWallMm) || 2800);
  }
  if (side === 'right') {
    return Math.max(600, Number(layout?.rightSpanMm) || Number(layout?.room?.rightWallMm) || 2800);
  }
  return Math.max(600, Number(layout?.backSpanMm) || Number(layout?.room?.backWallMm) || 4200);
}

/**
 * Compute non-overlapping wall rectangles (mm) from inside corner to end edge:
 * - Back wall rect covers both corners when left/right walls exist.
 * - Left and right wall rects start at y = innerY so they never overlap the back wall corners.
 * - Preserves innerStart, innerEnd, innerLengthMm for dimensioning and layout.
 */
export function computeWallRects(layout, wallThicknessMm = WALL_THICKNESS_MM) {
  const tNum = Number(wallThicknessMm);
  const T = Number.isFinite(tNum) && tNum > 0 ? tNum : WALL_THICKNESS_MM;
  const backSpanMm = wallSpanForSide('back', layout);
  const leftSpanMm = wallSpanForSide('left', layout);
  const rightSpanMm = wallSpanForSide('right', layout);
  const half = backSpanMm / 2;
  const innerY = WALL_BACK_INNER_Y_MM;
  const shape = layout?.effectiveShape || layout?.room?.shape || 'straight';
  const normShape = shape === 'u_shape' ? 'u_shape' : shape !== 'straight' ? 'l_shape' : 'straight';
  const rects = wallRectsMm(normShape, backSpanMm, leftSpanMm, rightSpanMm, T);

  const back = {
    innerStart: { x: -half, y: innerY },
    innerEnd: { x: half, y: innerY },
    innerLengthMm: backSpanMm,
    rect: rects.back,
  };

  const left = rects.left
    ? {
        innerStart: { x: -half, y: innerY },
        innerEnd: { x: -half, y: innerY + leftSpanMm },
        innerLengthMm: leftSpanMm,
        rect: rects.left,
      }
    : null;

  const right = rects.right
    ? {
        innerStart: { x: half, y: innerY },
        innerEnd: { x: half, y: innerY + rightSpanMm },
        innerLengthMm: rightSpanMm,
        rect: rects.right,
      }
    : null;

  return { back, left, right, wallThicknessMm: T, innerY };
}

/**
 * Compute clamped column dimensions and flush 2D plan rectangle (mm) inside the room.
 * - Minimum width & depth: 50 mm.
 * - Offset & width clamped strictly inside target wall span via fitWallInterval.
 * - Flush with inner wall face (0 mm protrusion behind wall).
 */
export function columnRect(col, layout) {
  const ceilingRaw = Number(layout?.room?.ceilingHeightMm);
  const ceiling = Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : 2800;
  const rawWidth = col?.widthMm;
  const reqWidth = rawWidth === undefined || rawWidth === null || rawWidth === '' ? 350 : Number(rawWidth);
  const rawDepth = col?.depthMm;
  const reqDepth = rawDepth === undefined || rawDepth === null || rawDepth === '' ? 350 : Number(rawDepth);
  const reqHeight = Number(col?.heightMm);

  // Freestanding floor column (wallSide === 'floor') inside the kitchen area
  if (col?.wallSide === 'floor') {
    const widthMm = Math.max(MIN_COLUMN_DIM_MM, Number.isFinite(reqWidth) ? reqWidth : 350);
    const depthMm = Math.max(MIN_COLUMN_DIM_MM, Number.isFinite(reqDepth) ? reqDepth : 350);
    const heightMm = Math.max(
      MIN_COLUMN_HEIGHT_MM,
      Math.min(ceiling, Number.isFinite(reqHeight) && reqHeight > 0 ? reqHeight : ceiling),
    );
    const planX = Number.isFinite(Number(col?.planX)) ? Number(col.planX) : 0;
    const planY = Number.isFinite(Number(col?.planY)) ? Number(col.planY) : 1200;
    return {
      ...col,
      wallSide: 'floor',
      offsetMm: 0,
      planX,
      planY,
      widthMm,
      depthMm,
      heightMm,
      rect: {
        x: planX - widthMm / 2,
        y: planY - depthMm / 2,
        width: widthMm,
        height: depthMm,
      },
    };
  }

  const side = col?.wallSide === 'left' || col?.wallSide === 'right' ? col.wallSide : 'back';
  const backSpanMm = wallSpanForSide('back', layout);
  const leftSpanMm = wallSpanForSide('left', layout);
  const rightSpanMm = wallSpanForSide('right', layout);
  const reqOffset = Number(col?.offsetMm);

  const solved = columnRectMm(
    side,
    backSpanMm,
    leftSpanMm,
    rightSpanMm,
    ceiling,
    reqOffset,
    reqWidth,
    reqDepth,
    reqHeight,
  );

  return {
    ...col,
    wallSide: side,
    ...solved,
  };
}

/**
 * Compute clamped opening (door/window) dimensions, vertical bounds, and 2D plan rect (mm).
 * - Plan rect sits strictly inside wall thickness (-WALL_THICKNESS_MM).
 * - Door bottomMm is always 0; window bottomMm defaults to op.sillMm ?? 1100.
 */
export function openingRect(op, layout) {
  const side = op?.wallSide === 'left' || op?.wallSide === 'right' ? op.wallSide : 'back';
  const kind = op?.kind === 'door' ? 'door' : 'window';
  const backSpanMm = wallSpanForSide('back', layout);
  const leftSpanMm = wallSpanForSide('left', layout);
  const rightSpanMm = wallSpanForSide('right', layout);
  const ceilingRaw = Number(layout?.room?.ceilingHeightMm);
  const ceiling = Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : 2800;

  const rawWidth = op?.widthMm;
  const reqWidth = rawWidth === undefined || rawWidth === null || rawWidth === '' ? 1000 : Number(rawWidth);

  const reqOffset = Number(op?.offsetMm);

  const sillRaw = op?.sillMm;
  const reqSill = sillRaw === undefined || sillRaw === null || sillRaw === '' ? 1100 : Number(sillRaw);

  const defaultHeight = kind === 'door' ? 2100 : 1100;
  const rawHeight = op?.heightMm;
  const reqHeight = rawHeight === undefined || rawHeight === null || rawHeight === '' ? defaultHeight : Number(rawHeight);

  const solved = openingRectMm(
    side,
    kind === 'door',
    backSpanMm,
    leftSpanMm,
    rightSpanMm,
    ceiling,
    reqOffset,
    reqWidth,
    reqSill,
    reqHeight,
  );

  return {
    ...op,
    kind,
    wallSide: side,
    ...solved,
  };
}

/**
 * Compute world-space 2D footprint rectangle (mm) for a placed kitchen unit
 * (shared by 2D Canvas renderer and hit-testing).
 */
export function unitPlanRect(u, layout, kind = 'floor') {
  if (!u) return null;
  if (kind === 'island' || u.category === 'island') {
    const cx = u.planX ?? u.centerMm ?? 0;
    const cy = u.planY ?? 1250;
    const w = Number(u.widthMm || u.width || u.curvedConfig?.length || 1600);
    const d = Number(u.depthMm || u.depth || u.curvedConfig?.depth || 950);
    return { x: cx - w / 2, y: cy - d / 2, width: w, height: d };
  }

  const backSpanMm = wallSpanForSide('back', layout);
  const half = backSpanMm / 2;
  const innerY = layout?.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;
  const w = Number(u.widthMm || u.width || 600);
  const d = Number(u.depthMm || u.depth || (kind === 'wall' || u.category === 'wall' ? 340 : 560));
  const side = u.wallSide || 'back';

  if (side === 'left') {
    return { x: -half, y: innerY + (Number(u.startMm) || 0), width: d, height: w };
  }
  if (side === 'right') {
    return { x: half - d, y: innerY + (Number(u.startMm) || 0), width: d, height: w };
  }
  return { x: Number(u.startMm) || 0, y: innerY, width: w, height: d };
}
