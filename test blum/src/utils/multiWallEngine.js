/**
 * Multi-Angle Polyline Wall Chain Engine.
 * Lets users build arbitrary multi-segment walls (straight -> 90° -> 90° -> left/right/any angle)
 * with exact lengths (mm) and turn angles (deg), emitting CAD `wall` entities that render
 * identically in 2D Plan, 3D scene (`freeWallPolygon`), and DXF export.
 */

import { WALL_BACK_INNER_Y_MM, WALL_THICKNESS_MM } from './roomGeometry.js';

export const WALL_TURN_PRESETS = [
  { deg: 0, labelFa: 'صاف (0°)' },
  { deg: 90, labelFa: 'راست (+90°)' },
  { deg: -90, labelFa: 'چپ (-90°)' },
  { deg: 45, labelFa: 'اریب راست (+45°)' },
  { deg: -45, labelFa: 'اریب چپ (-45°)' },
  { deg: 135, labelFa: 'زاویه تند (+135°)' },
  { deg: -135, labelFa: 'زاویه تند (-135°)' },
];

export const MULTI_WALL_PRESETS = [
  {
    id: 'stepped_z',
    labelFa: 'دیوار پله‌ای Z (صاف ← ۹۰° ← ۹۰°)',
    segments: [
      { lengthMm: 2000, turnDeg: 0 },
      { lengthMm: 900, turnDeg: 90 },
      { lengthMm: 1600, turnDeg: -90 },
    ],
  },
  {
    id: 'u_alcove',
    labelFa: 'فرورفتگی U (۹۰° ← ۹۰° ← ۹۰°)',
    segments: [
      { lengthMm: 1200, turnDeg: 0 },
      { lengthMm: 800, turnDeg: 90 },
      { lengthMm: 1400, turnDeg: -90 },
      { lengthMm: 800, turnDeg: -90 },
      { lengthMm: 1200, turnDeg: 90 },
    ],
  },
  {
    id: 'angled_bay',
    labelFa: 'دیوار زاویه‌دار قناس (۴۵° / ۱۳۵°)',
    segments: [
      { lengthMm: 1800, turnDeg: 0 },
      { lengthMm: 1400, turnDeg: 45 },
      { lengthMm: 1400, turnDeg: 45 },
    ],
  },
  {
    id: 'double_l_90',
    labelFa: 'دیوار L دوبل (صاف ← +۹۰° ← +۹۰°)',
    segments: [
      { lengthMm: 2400, turnDeg: 0 },
      { lengthMm: 1500, turnDeg: 90 },
      { lengthMm: 1200, turnDeg: 90 },
    ],
  },
];

/**
 * Computes preview vertices and total length for a multi-angle wall chain.
 */
export function buildMultiWallPreviewPoints(segments = [], startHeadingDeg = 0) {
  let x = 0;
  let y = 0;
  let headingDeg = Number(startHeadingDeg) || 0;
  const pts = [{ x: 0, y: 0, headingDeg, lengthMm: 0, turnDeg: 0 }];
  let totalLengthMm = 0;

  for (const seg of segments || []) {
    const len = Math.max(100, Math.min(15000, Number(seg?.lengthMm) || 1000));
    const turnDeg = Number(seg?.turnDeg) || 0;
    headingDeg += turnDeg;
    const rad = (headingDeg * Math.PI) / 180;
    x = Number((x + Math.cos(rad) * len).toFixed(1));
    y = Number((y + Math.sin(rad) * len).toFixed(1));
    totalLengthMm += Math.round(len);
    pts.push({
      x,
      y,
      headingDeg: Number((((headingDeg % 360) + 360) % 360).toFixed(1)),
      lengthMm: Math.round(len),
      turnDeg,
    });
  }

  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    points: pts,
    totalLengthMm,
    bbox: {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(200, maxX - minX),
      height: Math.max(200, maxY - minY),
    },
  };
}

/**
 * Converts a sequence of `{ lengthMm, turnDeg }` segments into connected 2D wall segments
 * and CAD `wall` entities ready for `cadEntities` (2D Plan + 3D Room + DXF).
 */
export function buildMultiAngleWallEntities(segments = [], options = {}) {
  const originX = Number.isFinite(Number(options.originX)) ? Number(options.originX) : -1500;
  const originY = Number.isFinite(Number(options.originY)) ? Number(options.originY) : WALL_BACK_INNER_Y_MM;
  const thicknessMm = Math.max(40, Number(options.thicknessMm) || WALL_THICKNESS_MM);
  const heightMm = Math.max(500, Number(options.heightMm) || 2800);
  const ts = Date.now();

  let curX = originX;
  let curY = originY;
  let headingDeg = Number(options.startHeadingDeg) || 0;
  const entities = [];

  (segments || []).forEach((seg, idx) => {
    const len = Math.max(100, Math.min(15000, Number(seg.lengthMm) || 1000));
    headingDeg += Number(seg.turnDeg) || 0;
    const rad = (headingDeg * Math.PI) / 180;
    const nx = Number((curX + Math.cos(rad) * len).toFixed(1));
    const ny = Number((curY + Math.sin(rad) * len).toFixed(1));

    entities.push({
      id: `mwall_${ts}_${idx}`,
      type: 'wall',
      layer: 'walls',
      x1: curX,
      y1: curY,
      x2: nx,
      y2: ny,
      thicknessMm,
      heightMm,
      headingDeg: Number((((headingDeg % 360) + 360) % 360).toFixed(1)),
      lengthMm: Math.round(len),
      isMultiWallChain: true,
    });

    curX = nx;
    curY = ny;
  });

  return entities;
}
