/**
 * Pure, zero-DOM, zero-store Canvas 2D renderer for Kardo Design 2D Plan & CAD Drafting Board.
 * Single Source of Truth: walls from `layout.wallGeometry`, columns/openings from `layout.room`,
 * units from `unitPlanRect` (matching `hitTestLayoutUnits`), free walls from `freeWallPolygon`.
 */

import {
  DEFAULT_WALL_MOUNT_HEIGHT_MM,
  WALL_BACK_INNER_Y_MM,
  WALL_THICKNESS_MM,
  freeWallPolygon,
  unitPlanRect,
  wallSpanForSide,
} from './roomGeometry.js';
import { roomUtilityScenePos } from './renderer3dFactory.js';
import {
  CAD_LAYERS,
  CAD_MIN_RADIUS_MM,
  computeEntityMetrics,
  computeThreePointArc,
  elevToWorld,
  getEntityGrips,
} from './cadDraftingEngine.js';
import { screenToWorld, worldToScreen } from './canvas2dCamera.js';
import { resolveHex } from './materialsConfig.js';
import { DEFAULT_FREEFORM_POINTS, generateCurvedContour } from './curvedIslandEngine.js';
import { isLayerVisible } from './studioLayers.js';
import { hasAnyCornerCurve, traceRoundedRectCanvasPath } from './cornerCurveEngine.js';

export const CANVAS_FONT_FAMILY = "'B Nazanin', Vazirmatn, sans-serif";
export const CANVAS_MONO_FAMILY = "'B Nazanin', Vazirmatn, monospace";

export const DEFAULT_CANVAS_THEME = Object.freeze({
  bgCanvas: '#0f172a',
  bgPanel: '#1e293b',
  border: '#334155',
  borderSoft: 'rgba(148, 163, 184, 0.16)',
  borderStrong: '#64748b',
  accent: '#0284c7',
  text: '#f8fafc',
  textSoft: '#cbd5e1',
  textMute: '#94a3b8',
  textFaint: '#64748b',
});

function pxSnap(v) {
  return Math.round(v) + 0.5;
}

function formatMm(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return String(Number(num.toFixed(1)));
}

function makeFont(weight, sizePx, mono = false) {
  const safeSize = Math.max(9, Math.round(sizePx));
  return `${weight} ${safeSize}px ${mono ? CANVAS_MONO_FAMILY : CANVAS_FONT_FAMILY}`;
}

function fitTextFontPx(text, maxW, maxH, maxFontPx, minFontPx = 9) {
  const len = Math.max(1, String(text || '').length);
  const byW = (Math.max(12, maxW) * 0.88) / (len * 0.58);
  const byH = Math.max(10, maxH) * 0.44;
  return Math.max(minFontPx, Math.min(maxFontPx, byW, byH));
}

function drawRoundedRectPath(ctx, x, y, w, h, r = 4) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawPillLabel(ctx, cx, cy, text, { bg, stroke, color, fontPx = 12, padX = 8, padY = 4, mono = false } = {}) {
  ctx.save();
  ctx.font = makeFont('700', fontPx, mono);
  const measured = typeof ctx.measureText === 'function' ? ctx.measureText(text).width : text.length * fontPx * 0.6;
  const w = Math.max(24, measured + padX * 2);
  const h = fontPx + padY * 2;
  drawRoundedRectPath(ctx, cx - w / 2, cy - h / 2, w, h, 5);
  ctx.fillStyle = bg;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawAdaptiveGrid(ctx, cam, theme, baseStepMm = 100) {
  const topLeft = screenToWorld(0, 0, cam);
  const botRight = screenToWorld(cam.viewportW, cam.viewportH, cam);
  const minX = Math.min(topLeft.x, botRight.x);
  const maxX = Math.max(topLeft.x, botRight.x);
  const minY = Math.min(topLeft.y, botRight.y);
  const maxY = Math.max(topLeft.y, botRight.y);

  let minorStep = Math.max(10, Number(baseStepMm) || 100);
  while (minorStep * cam.scale < 14 && minorStep < 5000) minorStep *= 2;
  while (minorStep * cam.scale > 90 && minorStep > 20) minorStep /= 2;
  const majorStep = minorStep * 5;

  const drawLines = (step, strokeStyle, lineWidth) => {
    const startX = Math.floor(minX / step) * step;
    const startY = Math.floor(minY / step) * step;
    const countX = Math.min(400, Math.ceil((maxX - startX) / step) + 1);
    const countY = Math.min(400, Math.ceil((maxY - startY) / step) + 1);

    ctx.beginPath();
    for (let i = 0; i <= countX; i++) {
      const wx = startX + i * step;
      const sx = pxSnap(worldToScreen(wx, 0, cam).x);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cam.viewportH);
    }
    for (let j = 0; j <= countY; j++) {
      const wy = startY + j * step;
      const sy = pxSnap(worldToScreen(0, wy, cam).y);
      ctx.moveTo(0, sy);
      ctx.lineTo(cam.viewportW, sy);
    }
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };

  ctx.save();
  drawLines(minorStep, theme.borderSoft, 1);
  drawLines(majorStep, theme.border, 1);
  ctx.restore();
}

function drawRoomWalls(ctx, layout, cam, theme) {
  const wg = layout?.wallGeometry;
  if (!wg) return;

  const entries = [
    { part: wg.back, horizontal: true },
    { part: wg.left, horizontal: false },
    { part: wg.right, horizontal: false },
  ];

  ctx.save();
  for (const { part, horizontal } of entries) {
    if (!part?.rect) continue;
    const r = part.rect;
    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;

    ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
    ctx.fillRect(p0.x, p0.y, sw, sh);

    ctx.strokeStyle = theme.textSoft;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(p0.x, p0.y, sw, sh);

    ctx.beginPath();
    if (horizontal) {
      const midY = pxSnap(p0.y + sh / 2);
      ctx.moveTo(p0.x, midY);
      ctx.lineTo(p1.x, midY);
    } else {
      const midX = pxSnap(p0.x + sw / 2);
      ctx.moveTo(midX, p0.y);
      ctx.lineTo(midX, p1.y);
    }
    ctx.strokeStyle = theme.borderStrong;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoomOpenings(ctx, layout, cam) {
  const openings = layout?.room?.openings;
  if (!Array.isArray(openings) || openings.length === 0) return;

  ctx.save();
  for (const op of openings) {
    const r = op?.rect;
    const side = op?.wallSide || 'back';
    if (!r || !layout?.wallGeometry?.[side]) continue;

    const isWin = op.kind !== 'door';
    const opW = Number(op.widthMm) || (side === 'back' ? r.width : r.height);
    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;

    ctx.fillStyle = isWin ? '#bae6fd' : '#fef3c7';
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.strokeStyle = isWin ? '#0284c7' : '#d97706';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(p0.x, p0.y, sw, sh);

    if (isWin) {
      ctx.beginPath();
      if (side === 'back') {
        const my = pxSnap(p0.y + sh / 2);
        ctx.moveTo(p0.x + 2, my);
        ctx.lineTo(p1.x - 2, my);
      } else {
        const mx = pxSnap(p0.x + sw / 2);
        ctx.moveTo(mx, p0.y + 2);
        ctx.lineTo(mx, p1.y - 2);
      }
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      const rPx = opW * cam.scale;
      ctx.save();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.4;
      if (side === 'back') {
        const hx = p0.x;
        const hy = p1.y;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx, hy + rPx);
        ctx.stroke();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(hx, hy, rPx, Math.PI / 2, 0, true);
        ctx.stroke();
      } else if (side === 'left') {
        const hx = p1.x;
        const hy = p0.y;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + rPx, hy);
        ctx.stroke();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(hx, hy, rPx, 0, Math.PI / 2, false);
        ctx.stroke();
      } else {
        const hx = p0.x;
        const hy = p0.y;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - rPx, hy);
        ctx.stroke();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(hx, hy, rPx, Math.PI, Math.PI / 2, true);
        ctx.stroke();
      }
      ctx.restore();
    }

    const label = `${isWin ? 'پنجره' : 'درب'} (${Math.round(opW)} mm)`;
    ctx.save();
    ctx.font = makeFont('700', 11);
    ctx.fillStyle = isWin ? '#0369a1' : '#b45309';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (side === 'left') {
      ctx.translate(p0.x - 12, p0.y + sh / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(label, 0, 0);
    } else if (side === 'right') {
      ctx.translate(p1.x + 12, p0.y + sh / 2);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(label, 0, 0);
    } else {
      ctx.fillText(label, p0.x + sw / 2, p0.y - 11);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawRoomColumns(ctx, layout, cam) {
  const columns = layout?.room?.columns;
  if (!Array.isArray(columns) || columns.length === 0) return;

  ctx.save();
  for (const col of columns) {
    const r = col?.rect;
    const side = col?.wallSide || 'back';
    if (!r || !layout?.wallGeometry?.[side]) continue;

    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;

    ctx.fillStyle = 'rgba(100, 116, 139, 0.34)';
    ctx.fillRect(p0.x, p0.y, sw, sh);

    // 45° architectural column hatch clipped strictly to column rect
    ctx.save();
    ctx.beginPath();
    ctx.rect(p0.x, p0.y, sw, sh);
    ctx.clip();
    ctx.beginPath();
    const step = 8;
    for (let d = -sh; d < sw + sh; d += step) {
      ctx.moveTo(p0.x + d, p0.y);
      ctx.lineTo(p0.x + d - sh, p0.y + sh);
    }
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    const colW = Math.round(col.widthMm || r.width);
    const colD = Math.round(col.depthMm || r.height);
    if (sw >= 26 && sh >= 16) {
      const compact = sw < 68 || sh < 28;
      const colText = compact ? `${colW}×${colD}` : `${col.label || 'ستون'} (${colW}×${colD})`;
      const fontPx = fitTextFontPx(colText, sw - 4, sh - 4, 12, 8);
      ctx.font = makeFont('700', fontPx);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(colText, p0.x + sw / 2, p0.y + sh / 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(colText, p0.x + sw / 2, p0.y + sh / 2);
    }
    ctx.restore();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(p0.x, p0.y, sw, sh);
  }
  ctx.restore();
}

function drawWallDimensions(ctx, layout, cam, theme, showUnitWarnings = true) {
  if (!layout?.backSpanMm) return;
  const maxSpan = layout.backSpanMm;
  const innerY = layout.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;
  const wallThk = layout.wallGeometry?.wallThicknessMm ?? WALL_THICKNESS_MM;
  const backDimY = innerY - wallThk - 140;
  const sideDimOff = wallThk + 150;
  const totalFloorW = Math.round(layout.backFloorTotalMm || 0);

  const drawDimLine = (a, b, extA, extB, label, rotateAngle = 0) => {
    const sa = worldToScreen(a.x, a.y, cam);
    const sb = worldToScreen(b.x, b.y, cam);
    const sea = worldToScreen(extA.x, extA.y, cam);
    const seb = worldToScreen(extB.x, extB.y, cam);

    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(sea.x, sea.y);
    ctx.lineTo(sa.x, sa.y);
    ctx.moveTo(seb.x, seb.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const mx = (sa.x + sb.x) / 2;
    const my = (sa.y + sb.y) / 2;
    ctx.translate(mx, my);
    if (rotateAngle) ctx.rotate(rotateAngle);
    drawPillLabel(ctx, 0, 0, label, {
      bg: theme.bgPanel,
      stroke: theme.accent,
      color: theme.accent,
      fontPx: 12,
      padX: 10,
      padY: 4,
    });
    ctx.restore();
  };

  const backLabel = `دیوار اصلی: ${Math.round(maxSpan)} mm${totalFloorW > 0 ? ` • کابینت: ${totalFloorW} mm` : ''}`;
  drawDimLine(
    { x: -maxSpan / 2, y: backDimY },
    { x: maxSpan / 2, y: backDimY },
    { x: -maxSpan / 2, y: innerY },
    { x: maxSpan / 2, y: innerY },
    backLabel,
  );

  if (layout.effectiveShape !== 'straight' && layout.wallGeometry?.left) {
    drawDimLine(
      { x: -maxSpan / 2 - sideDimOff, y: innerY },
      { x: -maxSpan / 2 - sideDimOff, y: innerY + layout.leftSpanMm },
      { x: -maxSpan / 2, y: innerY },
      { x: -maxSpan / 2, y: innerY + layout.leftSpanMm },
      `دیوار چپ: ${Math.round(layout.leftSpanMm)} mm`,
      -Math.PI / 2,
    );
  }

  if (layout.effectiveShape === 'u_shape' && layout.wallGeometry?.right) {
    drawDimLine(
      { x: maxSpan / 2 + sideDimOff, y: innerY },
      { x: maxSpan / 2 + sideDimOff, y: innerY + layout.rightSpanMm },
      { x: maxSpan / 2, y: innerY },
      { x: maxSpan / 2, y: innerY + layout.rightSpanMm },
      `دیوار راست: ${Math.round(layout.rightSpanMm)} mm`,
      Math.PI / 2,
    );
  }

  if (showUnitWarnings && Array.isArray(layout.collisionWarnings) && layout.collisionWarnings.length > 0) {
    const pos = worldToScreen(0, backDimY - 120, cam);
    drawPillLabel(ctx, pos.x, pos.y, `توجه: ${layout.collisionWarnings[0].message}`, {
      bg: 'rgba(245, 158, 11, 0.2)',
      stroke: '#f59e0b',
      color: '#b45309',
      fontPx: 12,
      padX: 12,
      padY: 5,
    });
  }
}

function localUnitPointToWorld(r, side, lx, ly, unitW) {
  if (side === 'left') {
    return { x: r.x + ly, y: r.y + unitW - lx };
  }
  if (side === 'right') {
    return { x: r.x + r.width - ly, y: r.y + lx };
  }
  return { x: r.x + lx, y: r.y + ly };
}

function drawUnitUtilities(ctx, u, r, cam) {
  if (!Array.isArray(u.utilities) || u.utilities.length === 0) return;
  const side = u.wallSide || 'back';
  const unitW = Number(u.widthMm || u.width || 600);
  const unitD = Number(u.depthMm || u.depth || 560);

  ctx.save();
  for (const ut of u.utilities) {
    const rawW = Math.max(24, Number(ut.sizeMm) || 50);
    const rawD = Math.max(24, Number(ut.depthMm) || 50);
    const uw = Math.min(rawW, Math.max(20, unitW - 8));
    const ud = Math.min(rawD, Math.max(20, unitD - 8));
    const ux = Math.min(Math.max(4, Number(ut.offsetFromLeftMm) || 60), Math.max(4, unitW - uw - 4));
    const centerW = localUnitPointToWorld(r, side, ux + uw / 2, Math.max(16, ud / 2 + 4), unitW);
    const sc = worldToScreen(centerW.x, centerW.y, cam);
    const radPx = Math.max(5, Math.min(11, (Math.min(uw, ud) / 2) * cam.scale));

    if (ut.kind === 'pillar') {
      const sz = Math.max(6, uw * cam.scale);
      ctx.fillStyle = 'rgba(100, 116, 139, 0.5)';
      ctx.fillRect(sc.x - sz / 2, sc.y - sz / 2, sz, sz);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sc.x - sz / 2, sc.y - sz / 2, sz, sz);
      ctx.beginPath();
      ctx.moveTo(sc.x - sz / 2, sc.y - sz / 2);
      ctx.lineTo(sc.x + sz / 2, sc.y + sz / 2);
      ctx.moveTo(sc.x + sz / 2, sc.y - sz / 2);
      ctx.lineTo(sc.x - sz / 2, sc.y + sz / 2);
      ctx.stroke();
      continue;
    }

    if (ut.kind === 'outlet' || ut.kind === 'power') {
      const hw = Math.max(5, radPx);
      const hh = hw * 0.75;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.fillRect(sc.x - hw, sc.y - hh, hw * 2, hh * 2);
      ctx.strokeRect(sc.x - hw, sc.y - hh, hw * 2, hh * 2);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(sc.x - hw * 0.36, sc.y, 1.4, 0, Math.PI * 2);
      ctx.arc(sc.x + hw * 0.36, sc.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const palette =
      ut.kind === 'gas_pipe' || ut.kind === 'gas'
        ? { fill: '#fef08a', stroke: '#a16207', ch: 'G' }
        : ut.kind === 'hood'
          ? { fill: '#e2e8f0', stroke: '#475569', ch: 'H' }
          : ut.kind === 'package'
            ? { fill: '#fecaca', stroke: '#b91c1c', ch: 'P' }
            : { fill: '#bae6fd', stroke: '#0369a1', ch: 'W' };

    if (ut.orient === 'horizontal') {
      const pA = worldToScreen(
        localUnitPointToWorld(r, side, Math.max(4, ux - 12), Math.max(16, ud / 2 + 4), unitW).x,
        localUnitPointToWorld(r, side, Math.max(4, ux - 12), Math.max(16, ud / 2 + 4), unitW).y,
        cam,
      );
      const pB = worldToScreen(
        localUnitPointToWorld(r, side, Math.min(unitW - 4, ux + uw + 12), Math.max(16, ud / 2 + 4), unitW).x,
        localUnitPointToWorld(r, side, Math.min(unitW - 4, ux + uw + 12), Math.max(16, ud / 2 + 4), unitW).y,
        cam,
      );
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = palette.stroke;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(sc.x, sc.y, radPx, 0, Math.PI * 2);
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (radPx >= 6) {
      ctx.font = makeFont('800', Math.max(8, Math.round(radPx * 1.15)), true);
      ctx.fillStyle = palette.stroke;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(palette.ch, sc.x, sc.y + 0.5);
    }
  }
  ctx.restore();
}

function drawDoorSwingArc(ctx, r, side, unitW, cam, theme) {
  const swingMm = Math.min(unitW / 2, 340);
  const swingPx = swingMm * cam.scale;
  if (swingPx < 4) return;

  ctx.save();
  ctx.strokeStyle = theme.textFaint;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  if (side === 'left') {
    const p = worldToScreen(r.x + r.width, r.y + r.height - 20, cam);
    ctx.arc(p.x, p.y, swingPx, -Math.PI / 2, 0, false);
  } else if (side === 'right') {
    const p = worldToScreen(r.x, r.y + 20, cam);
    ctx.arc(p.x, p.y, swingPx, Math.PI / 2, Math.PI, false);
  } else {
    const p = worldToScreen(r.x + 20, r.y + r.height, cam);
    ctx.arc(p.x, p.y, swingPx, 0, Math.PI / 2, false);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFloorUnits(ctx, layout, scene, cam, theme, resolveColor, unitAlpha = 1) {
  const placements = layout?.floorPlacements || [];
  const { selectedUnitId, dragPreview } = scene;

  for (const u of placements) {
    const baseRect = unitPlanRect(u, layout, 'floor');
    if (!baseRect) continue;

    const side = u.wallSide || 'back';
    const isDraggingThis = dragPreview?.type === 'wall_unit' && dragPreview.unitId === u.id;
    const dragShift = isDraggingThis ? dragPreview.deltaMm || 0 : 0;
    const r = {
      x: baseRect.x + (side === 'back' ? dragShift : 0),
      y: baseRect.y + (side === 'left' || side === 'right' ? dragShift : 0),
      width: baseRect.width,
      height: baseRect.height,
    };

    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;
    const isSelected = u.id === selectedUnitId;
    const isTall = u.category === 'tall' || u.unitType === 'coffee_bar' || u.unitType === 'fridge_box';
    const isGola = u.unitType === 'base_gola';
    const fillHex = resolveColor(u.doorMaterialId, '#cbd5e1');
    const unitW = Number(u.widthMm || u.width || 600);
    const unitD = Number(u.depthMm || u.depth || 560);
    const rotDeg = Number(u.rotationDeg) || 0;
    const rotRad = (rotDeg * Math.PI) / 180;
    const ucx = p0.x + sw / 2;
    const ucy = p0.y + sh / 2;

    ctx.save();
    if (Math.abs(rotRad) > 1e-4) {
      ctx.translate(ucx, ucy);
      ctx.rotate(rotRad);
      ctx.translate(-ucx, -ucy);
    }
    ctx.globalAlpha = unitAlpha * (isTall ? 0.85 : 0.68);
    ctx.fillStyle = fillHex;
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.globalAlpha = unitAlpha;
    ctx.strokeStyle = isSelected ? '#2563eb' : '#475569';
    ctx.lineWidth = isSelected ? 2.5 : 1.25;
    ctx.strokeRect(p0.x, p0.y, sw, sh);

    if (u.unitType !== 'fridge_box' && !isGola) {
      drawDoorSwingArc(ctx, r, side, unitW, cam, theme);
    }

    if (u.unitType === 'base_sink' && sw > 24 && sh > 20) {
      const padX = Math.min(sw * 0.16, 12);
      const padY = Math.min(sh * 0.16, 12);
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.2;
      ctx.fillRect(p0.x + padX, p0.y + padY, sw - padX * 2, sh - padY * 2);
      ctx.strokeRect(p0.x + padX, p0.y + padY, sw - padX * 2, sh - padY * 2);
    }

    drawUnitUtilities(ctx, u, r, cam);

    // Clipped unit labels
    ctx.save();
    ctx.beginPath();
    ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
    ctx.clip();

    const titleText = (u.title || '').length > 14 ? `${u.title.slice(0, 13)}…` : (u.title || '');
    const dimText = isDraggingThis ? `${dragShift > 0 ? '+' : ''}${dragShift}mm` : `${Math.round(unitW)}×${Math.round(unitD)}`;
    const cx = p0.x + sw / 2;
    const cy = p0.y + sh / 2;
    const verticalSide = side === 'left' || side === 'right';
    const textSpanW = verticalSide ? sh - 6 : sw - 6;
    const textSpanH = verticalSide ? sw - 6 : sh - 6;

    if (textSpanW >= 18 && textSpanH >= 14) {
      ctx.translate(cx, cy);
      if (side === 'left') ctx.rotate(-Math.PI / 2);
      else if (side === 'right') ctx.rotate(Math.PI / 2);

      const titlePx = fitTextFontPx(titleText, textSpanW, textSpanH * 0.55, 13, 8);
      const dimPx = fitTextFontPx(dimText, textSpanW, textSpanH * 0.5, 11, 8);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (textSpanW >= 34 && textSpanH >= 28 && titleText) {
        ctx.font = makeFont('800', titlePx);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(titleText, 0, -dimPx * 0.58);
        ctx.font = makeFont('700', dimPx, true);
        ctx.fillStyle = '#1e293b';
        ctx.fillText(dimText, 0, titlePx * 0.65);
      } else {
        ctx.font = makeFont('700', dimPx, true);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(dimText, 0, 0);
      }
    }
    ctx.restore();
    ctx.restore();
  }
}

function drawWallUnits(ctx, layout, scene, cam, unitAlpha = 1) {
  if (!scene.showUpperUnits) return;
  const placements = layout?.wallPlacements || [];
  const { selectedUnitId, dragPreview } = scene;

  for (const u of placements) {
    const baseRect = unitPlanRect(u, layout, 'wall');
    if (!baseRect) continue;

    const side = u.wallSide || 'back';
    const isDraggingThis = dragPreview?.type === 'wall_unit' && dragPreview.unitId === u.id;
    const dragShift = isDraggingThis ? dragPreview.deltaMm || 0 : 0;
    const r = {
      x: baseRect.x + (side === 'back' ? dragShift : 0),
      y: baseRect.y + (side === 'left' || side === 'right' ? dragShift : 0),
      width: baseRect.width,
      height: baseRect.height,
    };

    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;
    const isSelected = u.id === selectedUnitId;
    const unitW = Number(u.widthMm || u.width || 600);
    const rotDeg = Number(u.rotationDeg) || 0;
    const rotRad = (rotDeg * Math.PI) / 180;
    const ucx = p0.x + sw / 2;
    const ucy = p0.y + sh / 2;

    ctx.save();
    if (Math.abs(rotRad) > 1e-4) {
      ctx.translate(ucx, ucy);
      ctx.rotate(rotRad);
      ctx.translate(-ucx, -ucy);
    }
    ctx.globalAlpha = unitAlpha;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.strokeStyle = isSelected ? '#2563eb' : '#0284c7';
    ctx.lineWidth = isSelected ? 2.2 : 1.2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(p0.x, p0.y, sw, sh);
    ctx.setLineDash([]);

    drawUnitUtilities(ctx, u, r, cam);

    ctx.beginPath();
    ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
    ctx.clip();

    const lbl = `↑ ${(u.title || '').length > 12 ? `${u.title.slice(0, 11)}…` : (u.title || '')} (${isDraggingThis ? `${dragShift > 0 ? '+' : ''}${dragShift}mm` : Math.round(unitW)})`;
    const verticalSide = side === 'left' || side === 'right';
    const textSpanW = verticalSide ? sh - 6 : sw - 6;
    const textSpanH = verticalSide ? sw - 6 : sh - 6;
    if (textSpanW >= 22 && textSpanH >= 12) {
      ctx.translate(p0.x + sw / 2, p0.y + sh / 2);
      if (side === 'left') ctx.rotate(-Math.PI / 2);
      else if (side === 'right') ctx.rotate(Math.PI / 2);
      const px = fitTextFontPx(lbl, textSpanW, textSpanH * 0.7, 11, 8);
      ctx.font = makeFont('700', px);
      ctx.fillStyle = '#0369a1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, 0, 0);
    }
    ctx.restore();
  }
}

function drawIslands(ctx, layout, scene, cam, resolveColor, contourFn, unitAlpha = 1) {
  const islands = layout?.islandPlacements || [];
  const { selectedUnitId, dragPreview, showCncSkeleton } = scene;

  for (const rawU of islands) {
    let u = rawU;
    if (dragPreview?.unitId === rawU.id) {
      if (dragPreview.type === 'island') {
        u = { ...rawU, planX: dragPreview.planX, planY: dragPreview.planY };
      } else if (dragPreview.type === 'vertex') {
        u = { ...rawU, curvedConfig: dragPreview.curvedConfig };
      }
    }

    const r = unitPlanRect(u, layout, 'island');
    if (!r) continue;
    const isSelected = u.id === selectedUnitId;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const islRotDeg = Number(u.rotationDeg) || 0;
    const islRotRad = (islRotDeg * Math.PI) / 180;
    const islScreenCenter = worldToScreen(cx, cy, cam);

    if (u.unitType === 'curved_island' || u.curvedConfig) {
      const cfg = {
        ...u.curvedConfig,
        length: u.width || u.curvedConfig?.length || 2200,
        depth: u.depth || u.curvedConfig?.depth || 950,
      };
      const contour = contourFn(cfg);
      const pts = contour?.points || [];

      ctx.save();
      if (Math.abs(islRotRad) > 1e-4) {
        ctx.translate(islScreenCenter.x, islScreenCenter.y);
        ctx.rotate(islRotRad);
        ctx.translate(-islScreenCenter.x, -islScreenCenter.y);
      }
      ctx.globalAlpha = unitAlpha;
      if (pts.length >= 3) {
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const sp = worldToScreen(cx + pt.x, cy + pt.y, cam);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#2563eb' : '#0f172a';
        ctx.lineWidth = isSelected ? 2.6 : 1.6;
        ctx.stroke();

        if (showCncSkeleton) {
          ctx.save();
          ctx.beginPath();
          pts.forEach((pt, idx) => {
            const sp = worldToScreen(cx + pt.x * 0.9, cy + pt.y * 0.9, cam);
            if (idx === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          });
          ctx.closePath();
          ctx.strokeStyle = '#7c3aed';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (cfg.shapeType === 'freeform') {
        const fPts = cfg.freeformPoints || DEFAULT_FREEFORM_POINTS;
        fPts.forEach((pt, idx) => {
          const sp = worldToScreen(cx + pt.x, cy + pt.y, cam);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 9, 0, Math.PI * 2);
          ctx.fillStyle = '#2563eb';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.font = makeFont('700', 10, true);
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), sp.x, sp.y + 0.5);
        });
      }

      const sc = worldToScreen(cx, cy, cam);
      const sw = r.width * cam.scale;
      const sh = r.height * cam.scale;
      const cTitle = `${u.title || 'جزیره'} (${cfg.shapeType || 'capsule'})`;
      const cSub = `کمان: ${contour.arcLengthMm}mm | مساحت: ${contour.areaSqm}m²`;
      ctx.font = makeFont('800', fitTextFontPx(cTitle, sw - 12, sh * 0.35, 13));
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cTitle, sc.x, sc.y - 8);
      ctx.font = makeFont('700', fitTextFontPx(cSub, sw - 12, sh * 0.3, 11), true);
      ctx.fillStyle = '#2563eb';
      ctx.fillText(cSub, sc.x, sc.y + 10);
      ctx.restore();
      continue;
    }

    const p0 = worldToScreen(r.x, r.y, cam);
    const p1 = worldToScreen(r.x + r.width, r.y + r.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;
    ctx.save();
    if (Math.abs(islRotRad) > 1e-4) {
      ctx.translate(islScreenCenter.x, islScreenCenter.y);
      ctx.rotate(islRotRad);
      ctx.translate(-islScreenCenter.x, -islScreenCenter.y);
    }
    ctx.globalAlpha = unitAlpha * 0.68;
    ctx.fillStyle = resolveColor(u.doorMaterialId, '#cbd5e1');
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.globalAlpha = unitAlpha;
    ctx.strokeStyle = isSelected ? '#2563eb' : '#0f172a';
    ctx.lineWidth = isSelected ? 2.6 : 1.5;
    ctx.strokeRect(p0.x, p0.y, sw, sh);

    ctx.beginPath();
    ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
    ctx.clip();
    const tFont = fitTextFontPx(u.title || 'جزیره', sw - 8, sh * 0.38, 13);
    const dStr = `${Math.round(r.width)} × ${Math.round(r.height)} mm`;
    const dFont = fitTextFontPx(dStr, sw - 8, sh * 0.32, 11);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = makeFont('800', tFont);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(u.title || 'جزیره', p0.x + sw / 2, p0.y + sh / 2 - dFont * 0.55);
    ctx.font = makeFont('700', dFont, true);
    ctx.fillStyle = '#1e293b';
    ctx.fillText(dStr, p0.x + sw / 2, p0.y + sh / 2 + tFont * 0.62);
    ctx.restore();
  }
}

function buildGhostEntity(draftState, cursorSnap) {
  if (!draftState || !cursorSnap) return null;
  const cPt = cursorSnap;
  if (draftState.tool === 'line' && draftState.p1) {
    return { type: 'line', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, layer: draftState.layer };
  }
  if (draftState.tool === 'wall' && draftState.p1) {
    return {
      type: 'wall',
      x1: draftState.p1.x,
      y1: draftState.p1.y,
      x2: cPt.x,
      y2: cPt.y,
      thicknessMm: WALL_THICKNESS_MM,
      layer: 'walls',
    };
  }
  if (draftState.tool === 'dim' && draftState.p1) {
    return { type: 'dim', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, offset: 140, layer: 'dims' };
  }
  if (draftState.tool === 'rect' && draftState.p1) {
    return {
      type: 'rect',
      x: Math.min(draftState.p1.x, cPt.x),
      y: Math.min(draftState.p1.y, cPt.y),
      width: Math.max(1, Number(Math.abs(cPt.x - draftState.p1.x).toFixed(1))),
      height: Math.max(1, Number(Math.abs(cPt.y - draftState.p1.y).toFixed(1))),
      layer: draftState.layer,
    };
  }
  if (draftState.tool === 'circle' && draftState.p1) {
    const rawR = Math.hypot(cPt.x - draftState.p1.x, cPt.y - draftState.p1.y);
    return {
      type: 'circle',
      cx: draftState.p1.x,
      cy: draftState.p1.y,
      r: Math.max(CAD_MIN_RADIUS_MM, Number(rawR.toFixed(1))),
      layer: draftState.layer || 'curves',
    };
  }
  if (draftState.tool === 'polyline' && Array.isArray(draftState.points) && draftState.points.length >= 1) {
    return {
      type: 'polyline',
      points: [...draftState.points, { x: cPt.x, y: cPt.y }],
      closed: false,
      layer: draftState.layer,
    };
  }
  if (draftState.tool === 'arc' && draftState.p1) {
    if (!draftState.pm) {
      return { type: 'line', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, layer: 'curves' };
    }
    return {
      type: 'arc',
      x1: draftState.p1.x,
      y1: draftState.p1.y,
      mx: draftState.pm.x,
      my: draftState.pm.y,
      x2: cPt.x,
      y2: cPt.y,
      layer: 'curves',
    };
  }
  return null;
}

function drawCadEntity(ctx, ent, { isGhost, isSel, cam, theme }) {
  const lyr = CAD_LAYERS[ent.layer] || CAD_LAYERS.panels;
  const strokeCol = isGhost ? '#38bdf8' : isSel ? '#2563eb' : ent.color || lyr.color;
  const lw = isSel ? 2.6 : 1.6;

  ctx.save();
  if (isGhost) {
    ctx.setLineDash([6, 4]);
    ctx.globalAlpha = 0.92;
  }

  if (ent.type === 'line') {
    const a = worldToScreen(ent.x1, ent.y1, cam);
    const b = worldToScreen(ent.x2, ent.y2, cam);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.stroke();

    if (isSel || isGhost) {
      const m = computeEntityMetrics(ent);
      if (m.lengthMm >= 0.1) {
        ctx.setLineDash([]);
        ctx.font = makeFont('700', 11, true);
        ctx.fillStyle = strokeCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${formatMm(m.lengthMm)}mm (${m.angleDeg}°)`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
      }
    }
  } else if (ent.type === 'wall') {
    const poly = freeWallPolygon(ent);
    const a = worldToScreen(ent.x1, ent.y1, cam);
    const b = worldToScreen(ent.x2, ent.y2, cam);
    if (Array.isArray(poly) && poly.length >= 3) {
      ctx.beginPath();
      poly.forEach((pt, i) => {
        const sp = worldToScreen(pt.x, pt.y, cam);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = isGhost ? 'rgba(56, 189, 248, 0.22)' : 'rgba(148, 163, 184, 0.24)';
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 0.85;
    ctx.setLineDash([5, 3]);
    ctx.stroke();

    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const len = Math.hypot(dx, dy);
    if (len > 1 && (isSel || isGhost || len * cam.scale >= 36)) {
      const th = ent.thicknessMm || WALL_THICKNESS_MM;
      const nx = -dy / len;
      const ny = dx / len;
      const midW = { x: (ent.x1 + ent.x2) / 2 + nx * (th / 2), y: (ent.y1 + ent.y2) / 2 + ny * (th / 2) };
      const ms = worldToScreen(midW.x, midW.y, cam);
      ctx.setLineDash([]);
      ctx.font = makeFont('700', 11, true);
      ctx.fillStyle = isSel || isGhost ? strokeCol : theme.textSoft;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const angleLabel = ent.isMultiWallChain && Number.isFinite(Number(ent.headingDeg)) ? ` · ${Math.round(ent.headingDeg)}°` : '';
      ctx.fillText(`${Math.round(len)} mm${angleLabel}`, ms.x + nx * 12, ms.y + ny * 12);
    }
    if (ent.isMultiWallChain) {
      ctx.setLineDash([]);
      ctx.fillStyle = isSel ? '#2563eb' : '#0284c7';
      [a, b].forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  } else if (ent.type === 'rect') {
    const w = Number(ent.width ?? ent.w) || 0;
    const h = Number(ent.height ?? ent.h) || 0;
    const p0 = worldToScreen(ent.x, ent.y, cam);
    const p1 = worldToScreen(ent.x + w, ent.y + h, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;
    ctx.fillStyle = isGhost ? 'rgba(56, 189, 248, 0.16)' : `${strokeCol}22`;
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.strokeRect(p0.x, p0.y, sw, sh);

    if (sw >= 24 && sh >= 14) {
      const lbl = `${ent.label ? `${ent.label} ` : ''}${Math.round(w)}×${Math.round(h)}`;
      ctx.save();
      ctx.beginPath();
      ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
      ctx.clip();
      ctx.setLineDash([]);
      ctx.font = makeFont('700', fitTextFontPx(lbl, sw - 4, sh - 4, 12, 8), true);
      ctx.fillStyle = isSel ? '#1d4ed8' : theme.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, p0.x + sw / 2, p0.y + sh / 2);
      ctx.restore();
    }
  } else if (ent.type === 'circle') {
    const c = worldToScreen(ent.cx, ent.cy, cam);
    const rPx = Math.max(1, (ent.r || CAD_MIN_RADIUS_MM) * cam.scale);
    ctx.beginPath();
    ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2);
    ctx.fillStyle = isGhost ? 'rgba(56, 189, 248, 0.14)' : `${strokeCol}1e`;
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + rPx, c.y);
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = makeFont('700', 11, true);
    ctx.fillStyle = strokeCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const rDisp = Number((ent.r || 0).toFixed(1));
    const dDisp = Number(((ent.r || 0) * 2).toFixed(1));
    ctx.fillText(`R=${rDisp} (⌀${dDisp})`, c.x, c.y - rPx - 6);
  } else if (ent.type === 'arc') {
    const arc = computeThreePointArc(
      { x: ent.x1, y: ent.y1 },
      { x: ent.mx, y: ent.my },
      { x: ent.x2, y: ent.y2 },
    );
    if (arc) {
      ctx.beginPath();
      if (arc.collinear || !arc.r) {
        const a = worldToScreen(ent.x1, ent.y1, cam);
        const b = worldToScreen(ent.x2, ent.y2, cam);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      } else {
        const c = worldToScreen(arc.cx, arc.cy, cam);
        ctx.arc(c.x, c.y, arc.r * cam.scale, arc.start, arc.start + arc.sweep, arc.sweep < 0);
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();

      if (!arc.collinear && arc.r > 0) {
        const pm = worldToScreen(ent.mx, ent.my, cam);
        ctx.setLineDash([]);
        ctx.font = makeFont('700', 11, true);
        ctx.fillStyle = strokeCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`R=${Math.round(arc.r)}mm`, pm.x, pm.y - 8);
      }
    }
  } else if (ent.type === 'polyline' && Array.isArray(ent.points) && ent.points.length >= 2) {
    ctx.beginPath();
    ent.points.forEach((pt, idx) => {
      const sp = worldToScreen(pt.x, pt.y, cam);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    if (ent.closed) {
      ctx.closePath();
      ctx.fillStyle = isGhost ? 'rgba(56, 189, 248, 0.16)' : `${strokeCol}22`;
      ctx.fill();
    }
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    if (ent.closed) {
      const m = computeEntityMetrics(ent);
      if (m.areaM2 > 0) {
        const sc = worldToScreen(m.centerX, m.centerY, cam);
        ctx.setLineDash([]);
        ctx.font = makeFont('700', 11, true);
        ctx.fillStyle = strokeCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${ent.label ? `${ent.label} ` : ''}${m.areaM2} m²`, sc.x, sc.y);
      }
    }
  } else if (ent.type === 'dim') {
    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const rawLen = Math.hypot(dx, dy);
    const lenDisp = formatMm(rawLen);
    const nx = rawLen >= 0.1 ? -dy / rawLen : 0;
    const ny = rawLen >= 0.1 ? dx / rawLen : -1;
    const off = ent.offset ?? 140;
    const p1 = worldToScreen(ent.x1, ent.y1, cam);
    const p2 = worldToScreen(ent.x2, ent.y2, cam);
    const d1 = worldToScreen(ent.x1 + nx * off, ent.y1 + ny * off, cam);
    const d2 = worldToScreen(ent.x2 + nx * off, ent.y2 + ny * off, cam);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(d1.x, d1.y);
    ctx.moveTo(p2.x, p2.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = isSel ? '#2563eb' : '#d97706';
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(d1.x, d1.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.stroke();

    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(d1.x, d1.y, 3, 0, Math.PI * 2);
    ctx.arc(d2.x, d2.y, 3, 0, Math.PI * 2);
    ctx.fill();

    drawPillLabel(ctx, (d1.x + d2.x) / 2, (d1.y + d2.y) / 2, `${lenDisp} mm`, {
      bg: theme.bgPanel,
      stroke: '#d97706',
      color: '#b45309',
      fontPx: 11,
      padX: 7,
      padY: 3,
      mono: true,
    });
  }

  ctx.restore();
}

function drawCrosshairAndOsnap(ctx, cursorSnap, cam, theme, { liveInputBuf = '', extraBadge = '', orthoAnchor = null } = {}) {
  if (orthoAnchor && cursorSnap) {
    const a = worldToScreen(orthoAnchor.x, orthoAnchor.y, cam);
    const b = worldToScreen(cursorSnap.x, cursorSnap.y, cam);
    ctx.save();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  if (!cursorSnap) {
    if (liveInputBuf) {
      drawPillLabel(ctx, cam.viewportW / 2, 26, `${liveInputBuf} mm ↵`, {
        bg: theme.bgPanel,
        stroke: theme.accent,
        color: theme.text,
        fontPx: 13,
        padX: 10,
        padY: 5,
        mono: true,
      });
    }
    return;
  }

  const cs = worldToScreen(cursorSnap.x, cursorSnap.y, cam);
  const cx = pxSnap(cs.x);
  const cy = pxSnap(cs.y);

  ctx.save();
  ctx.strokeStyle = theme.accent;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(cam.viewportW, cy);
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, cam.viewportH);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.8;
  ctx.strokeRect(cs.x - 5, cs.y - 5, 10, 10);
  ctx.restore();

  if (cursorSnap.snapType && cursorSnap.snapType !== 'free' && cursorSnap.snapType !== 'grid' && cursorSnap.snapType !== 'ortho') {
    ctx.save();
    ctx.lineWidth = 2;
    if (cursorSnap.snapType === 'end') {
      ctx.strokeStyle = '#10b981';
      ctx.strokeRect(cs.x - 6, cs.y - 6, 12, 12);
    } else if (cursorSnap.snapType === 'mid') {
      ctx.strokeStyle = '#06b6d4';
      ctx.beginPath();
      ctx.moveTo(cs.x, cs.y - 7);
      ctx.lineTo(cs.x - 6, cs.y + 5);
      ctx.lineTo(cs.x + 6, cs.y + 5);
      ctx.closePath();
      ctx.stroke();
    } else if (cursorSnap.snapType === 'center') {
      ctx.strokeStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(cs.x, cs.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    } else if (cursorSnap.snapType === 'inter') {
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(cs.x - 6, cs.y - 6);
      ctx.lineTo(cs.x + 6, cs.y + 6);
      ctx.moveTo(cs.x + 6, cs.y - 6);
      ctx.lineTo(cs.x - 6, cs.y + 6);
      ctx.stroke();
    }
    if (cursorSnap.snapLabel) {
      ctx.font = makeFont('700', 11);
      ctx.fillStyle = '#10b981';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(cursorSnap.snapLabel, cs.x + 12, cs.y - 8);
    }
    ctx.restore();
  }

  let badgeY = cs.y - 22;
  if (extraBadge) {
    drawPillLabel(ctx, cs.x + 82, badgeY, extraBadge, {
      bg: theme.bgPanel,
      stroke: theme.accent,
      color: theme.text,
      fontPx: 11,
      padX: 8,
      padY: 4,
      mono: true,
    });
    badgeY -= 26;
  }

  if (liveInputBuf) {
    drawPillLabel(ctx, cs.x + 82, badgeY, `${liveInputBuf} mm ↵`, {
      bg: theme.accent,
      stroke: '#ffffff',
      color: '#ffffff',
      fontPx: 12,
      padX: 9,
      padY: 4,
      mono: true,
    });
  }
}

function drawCadHud(ctx, scene, cam, theme) {
  const { cadDraftMode, cursorSnap, draftState, orthoLocked, activeTool, offsetDistMm, liveInputBuf } = scene;
  if (!cadDraftMode) return;

  const anchor = draftState?.p1 || draftState?.points?.[draftState.points.length - 1] || draftState?.basePt;
  let extraBadge = '';
  if (anchor && cursorSnap) {
    const dx = cursorSnap.x - anchor.x;
    const dy = cursorSnap.y - anchor.y;
    const dist = Math.hypot(dx, dy);
    const angDeg = Number(((Math.atan2(-dy, dx) * 180) / Math.PI).toFixed(1));
    extraBadge =
      draftState.tool === 'rect'
        ? `${formatMm(Math.abs(dx))}×${formatMm(Math.abs(dy))} mm`
        : draftState.tool === 'circle'
          ? (() => {
              const r = Math.max(CAD_MIN_RADIUS_MM, Number(dist.toFixed(1)));
              return `R=${r} mm (⌀${Number((r * 2).toFixed(1))})`;
            })()
          : `${formatMm(dist)} mm | ${angDeg}°`;
  }

  drawCrosshairAndOsnap(ctx, cursorSnap, cam, theme, {
    liveInputBuf,
    extraBadge,
    orthoAnchor: orthoLocked && draftState?.p1 ? draftState.p1 : null,
  });

  if (activeTool === 'offset' && cursorSnap) {
    const cs = worldToScreen(cursorSnap.x, cursorSnap.y, cam);
    ctx.save();
    ctx.font = makeFont('700', 11, true);
    ctx.fillStyle = '#7c3aed';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`Offset ${offsetDistMm}mm`, cs.x + 12, cs.y + 12);
    ctx.restore();
  }
}

export const ROOM_UTILITY_STYLES = Object.freeze({
  water_pipe: { fill: '#bae6fd', stroke: '#0284c7', pipeStroke: '#0284c7', code: 'W', label: 'آب سرد', shape: 'circle' },
  cold_water: { fill: '#bae6fd', stroke: '#0284c7', pipeStroke: '#0284c7', code: 'C', label: 'آب سرد', shape: 'circle' },
  hot_water: { fill: '#fecaca', stroke: '#dc2626', pipeStroke: '#dc2626', code: 'H', label: 'آب گرم', shape: 'circle' },
  gas_pipe: { fill: '#fef08a', stroke: '#ca8a04', pipeStroke: '#eab308', code: 'G', label: 'گاز', shape: 'circle' },
  outlet: { fill: '#f8fafc', stroke: '#0f172a', pipeStroke: '#0f172a', code: 'E', label: 'پریز', shape: 'outlet' },
  hood_vent: { fill: '#ccfbf1', stroke: '#0f766e', pipeStroke: '#0f766e', code: 'H', label: 'هود', shape: 'duct' },
  package: { fill: '#e2e8f0', stroke: '#334155', pipeStroke: '#334155', code: 'P', label: 'پکیج', shape: 'box' },
  drain: { fill: '#cbd5e1', stroke: '#475569', pipeStroke: '#475569', code: 'D', label: 'فاضلاب', shape: 'ring' },
});

const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);

export function resolveUtilityStyle(ut) {
  if (!ut) return ROOM_UTILITY_STYLES.water_pipe;
  if (ut.kind === 'water_pipe' && ut.subKind === 'hot_water') return ROOM_UTILITY_STYLES.hot_water;
  if (ut.kind === 'water_pipe' && ut.subKind === 'cold_water') return ROOM_UTILITY_STYLES.cold_water;
  return ROOM_UTILITY_STYLES[ut.kind] || ROOM_UTILITY_STYLES.water_pipe;
}

/**
 * Pure SSOT grip handles for a selected room utility in either `'plan'` or `'elev_*'` views.
 */
export function getUtilityGrips(ut, layout, view = 'plan') {
  if (!ut || !layout) return [];
  const pos = roomUtilityScenePos(ut, layout);
  if (!pos) return [];
  const isBox = BOX_UTILITY_KINDS.has(ut.kind);

  if (typeof view === 'string' && view.startsWith('elev_')) {
    const side = view.slice(5);
    if (pos.side !== side) return [];
    if (isBox) {
      const r = pos.elevRect;
      return [
        { kind: 'box_bl', ...elevToWorld(r.leftMm, r.bottomMm) },
        { kind: 'box_br', ...elevToWorld(r.rightMm, r.bottomMm) },
        { kind: 'box_tr', ...elevToWorld(r.rightMm, r.topMm) },
        { kind: 'box_tl', ...elevToWorld(r.leftMm, r.topMm) },
      ];
    }
    if (pos.runMode === 'drawn_path' && Array.isArray(pos.pathPoints) && pos.pathPoints.length > 0) {
      return pos.pathPoints.map((pt, idx) => ({
        kind: 'path_pt',
        idx,
        ...elevToWorld(pt.offsetMm, pt.elevationMm),
      }));
    }
    if (pos.runMode === 'vertical_segment') {
      return [
        { kind: 'v_start', ...elevToWorld(pos.offsetMm, pos.bottomMm) },
        { kind: 'v_end', ...elevToWorld(pos.offsetMm, pos.topMm) },
      ];
    }
    if (pos.runMode === 'horizontal_segment') {
      return [
        { kind: 'h_start', ...elevToWorld(pos.startOffsetMm, pos.elevationMm) },
        { kind: 'h_end', ...elevToWorld(pos.endOffsetMm, pos.elevationMm) },
      ];
    }
    return [];
  }

  // Top-down Plan grips
  const backSpan = wallSpanForSide('back', layout);
  const innerY = layout?.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;
  const depthMid = Math.max(12, pos.depthFromWallMm / 2);
  const wallPt = (off, depth = depthMid) => {
    if (pos.side === 'left') return { x: -backSpan / 2 + depth, y: innerY + off };
    if (pos.side === 'right') return { x: backSpan / 2 - depth, y: innerY + off };
    return { x: -backSpan / 2 + off, y: innerY + depth };
  };

  if (pos.side === 'floor') {
    if (pos.runMode === 'drawn_path' && Array.isArray(pos.pathPoints) && pos.pathPoints.length > 0) {
      return pos.pathPoints.map((pt, idx) => ({
        kind: 'floor_pt',
        idx,
        x: pt.planX,
        y: pt.planY,
      }));
    }
    return [];
  }

  if (isBox) {
    return [
      { kind: 'plan_box_start', ...wallPt(pos.startOffsetMm, pos.depthFromWallMm / 2) },
      { kind: 'plan_box_end', ...wallPt(pos.endOffsetMm, pos.depthFromWallMm / 2) },
      { kind: 'plan_box_depth', ...wallPt(pos.centerOffsetMm, pos.depthFromWallMm) },
    ];
  }
  if (pos.runMode === 'drawn_path' && Array.isArray(pos.pathPoints) && pos.pathPoints.length > 0) {
    return pos.pathPoints.map((pt, idx) => ({
      kind: 'wall_path_pt',
      idx,
      ...wallPt(pt.offsetMm, depthMid),
    }));
  }
  if (pos.runMode === 'horizontal_segment') {
    return [
      { kind: 'h_start', ...wallPt(pos.startOffsetMm, depthMid) },
      { kind: 'h_end', ...wallPt(pos.endOffsetMm, depthMid) },
    ];
  }
  return [];
}

function drawUtilityGrips(ctx, grips, cam) {
  if (!Array.isArray(grips) || grips.length === 0) return;
  ctx.save();
  for (const g of grips) {
    const sp = worldToScreen(g.x, g.y, cam);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(sp.x - 5, sp.y - 5, 10, 10);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
  }
  ctx.restore();
}

function drawUtilityDimItem(ctx, dim, { isSel = false, isGhost = false, cam, theme }) {
  const dx = dim.x2 - dim.x1;
  const dy = dim.y2 - dim.y1;
  const rawLen = Math.hypot(dx, dy);
  const lenDisp = formatMm(rawLen);
  const nx = rawLen >= 0.1 ? -dy / rawLen : 0;
  const ny = rawLen >= 0.1 ? dx / rawLen : -1;
  const off = Number.isFinite(Number(dim.offset)) ? Number(dim.offset) : 140;
  const p1 = worldToScreen(dim.x1, dim.y1, cam);
  const p2 = worldToScreen(dim.x2, dim.y2, cam);
  const d1 = worldToScreen(dim.x1 + nx * off, dim.y1 + ny * off, cam);
  const d2 = worldToScreen(dim.x2 + nx * off, dim.y2 + ny * off, cam);
  const strokeCol = isGhost ? '#38bdf8' : isSel ? '#2563eb' : '#d97706';

  ctx.save();
  if (isGhost) ctx.globalAlpha = 0.92;
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(d1.x, d1.y);
  ctx.moveTo(p2.x, p2.y);
  ctx.lineTo(d2.x, d2.y);
  ctx.stroke();

  ctx.setLineDash(isGhost ? [6, 4] : []);
  ctx.lineWidth = isSel ? 2.4 : 1.6;
  ctx.beginPath();
  ctx.moveTo(d1.x, d1.y);
  ctx.lineTo(d2.x, d2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = strokeCol;
  ctx.beginPath();
  ctx.arc(d1.x, d1.y, 3.2, 0, Math.PI * 2);
  ctx.arc(d2.x, d2.y, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const text = dim.label ? `${dim.label}: ${lenDisp} mm` : `${lenDisp} mm`;
  drawPillLabel(ctx, (d1.x + d2.x) / 2, (d1.y + d2.y) / 2, text, {
    bg: theme.bgPanel,
    stroke: strokeCol,
    color: isSel ? '#2563eb' : isGhost ? '#0284c7' : '#d97706',
    fontPx: 11,
    padX: 7,
    padY: 3,
    mono: true,
  });
  ctx.restore();
}

function drawUtilityDimsLayer(ctx, utilityDims, selectedUtilityDimId, activeView, cam, theme) {
  if (!Array.isArray(utilityDims) || utilityDims.length === 0) return;
  for (const dim of utilityDims) {
    if (!dim || dim.view !== activeView) continue;
    drawUtilityDimItem(ctx, dim, {
      isSel: Boolean(selectedUtilityDimId && dim.id === selectedUtilityDimId),
      isGhost: false,
      cam,
      theme,
    });
  }
}

function drawUtilityDraftPreview(ctx, utilityDraft, cursorSnap, cam, theme, isElevation = false) {
  if (!utilityDraft || !cursorSnap) return;

  if (utilityDraft.kind === 'measure' && utilityDraft.p1) {
    drawUtilityDimItem(
      ctx,
      {
        x1: utilityDraft.p1.x,
        y1: utilityDraft.p1.y,
        x2: cursorSnap.x,
        y2: cursorSnap.y,
        offset: isElevation ? 140 : 120,
      },
      { isGhost: true, cam, theme },
    );
    return;
  }

  if (utilityDraft.kind === 'box' && utilityDraft.p1) {
    const x0 = Math.min(utilityDraft.p1.x, cursorSnap.x);
    const x1 = Math.max(utilityDraft.p1.x, cursorSnap.x);
    const y0 = Math.min(utilityDraft.p1.y, cursorSnap.y);
    const y1 = Math.max(utilityDraft.p1.y, cursorSnap.y);
    const p0 = worldToScreen(x0, y0, cam);
    const p1 = worldToScreen(x1, y1, cam);
    const sw = Math.max(2, p1.x - p0.x);
    const sh = Math.max(2, p1.y - p0.y);
    const style = resolveUtilityStyle({ kind: utilityDraft.tool });

    ctx.save();
    ctx.fillStyle = `${style.fill}99`;
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(p0.x, p0.y, sw, sh);
    ctx.setLineDash([]);
    const wMm = Math.abs(x1 - x0);
    const hMm = Math.abs(y1 - y0);
    drawPillLabel(ctx, p0.x + sw / 2, p0.y + sh / 2, `${formatMm(wMm)}×${formatMm(hMm)} mm`, {
      bg: theme.bgPanel,
      stroke: '#38bdf8',
      color: theme.text,
      fontPx: 11,
      padX: 7,
      padY: 3,
      mono: true,
    });
    ctx.restore();
    return;
  }

  if (utilityDraft.kind === 'pipe' && Array.isArray(utilityDraft.points) && utilityDraft.points.length >= 1) {
    const pts = [...utilityDraft.points, { x: cursorSnap.x, y: cursorSnap.y }];
    const style =
      utilityDraft.tool === 'hot_water'
        ? ROOM_UTILITY_STYLES.hot_water
        : utilityDraft.tool === 'cold_water'
          ? ROOM_UTILITY_STYLES.cold_water
          : ROOM_UTILITY_STYLES[utilityDraft.tool] || ROOM_UTILITY_STYLES.gas_pipe;
    const diamMm = Number(utilityDraft.diameterMm) || (utilityDraft.tool === 'drain' ? 63 : 25);
    const pipeW = Math.max(5, diamMm * cam.scale);

    ctx.save();
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const sp = worldToScreen(pt.x, pt.y, cam);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.strokeStyle = style.pipeStroke || style.stroke;
    ctx.lineWidth = pipeW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.72;
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 4]);
    ctx.globalAlpha = 0.95;
    ctx.stroke();
    ctx.setLineDash([]);

    for (const pt of pts) {
      const sp = worldToScreen(pt.x, pt.y, cam);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(4, pipeW * 0.42), 0, Math.PI * 2);
      ctx.fillStyle = style.fill;
      ctx.fill();
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Per-segment length labels
    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      totalLen += segLen;
      if (segLen >= 0.5) {
        const sa = worldToScreen(a.x, a.y, cam);
        const sb = worldToScreen(b.x, b.y, cam);
        drawPillLabel(ctx, (sa.x + sb.x) / 2, (sa.y + sb.y) / 2 - 12, `${formatMm(segLen)} mm`, {
          bg: theme.bgPanel,
          stroke: style.stroke,
          color: theme.text,
          fontPx: 10,
          padX: 6,
          padY: 2,
          mono: true,
        });
      }
    }
    if (pts.length >= 3 && totalLen >= 1) {
      const last = worldToScreen(pts[pts.length - 1].x, pts[pts.length - 1].y, cam);
      drawPillLabel(ctx, last.x, last.y + 18, `جمع: ${formatMm(totalLen)} mm`, {
        bg: theme.bgPanel,
        stroke: style.stroke,
        color: style.stroke,
        fontPx: 10,
        padX: 6,
        padY: 2,
        mono: true,
      });
    }
    ctx.restore();
  }
}

/**
 * Pure SSOT 2D plan position (mm) for a room-level utility (`layout.room.utilities`).
 * Matches `roomUtilityScenePos` (3D) 1:1 across `back`, `left`, `right`, and `floor`.
 */
export function roomUtilityPlanPos(ut, layout) {
  if (!ut || !layout) return null;
  const side = ['back', 'left', 'right', 'floor'].includes(ut.wallSide) ? ut.wallSide : 'back';
  if (side !== 'floor' && layout.wallGeometry && !layout.wallGeometry[side]) {
    return null;
  }

  const backSpan = wallSpanForSide('back', layout);
  const innerY = layout.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;

  if (side === 'floor') {
    const px = Number(ut.planX);
    const py = Number(ut.planY);
    return {
      side,
      planX: Number.isFinite(px) ? px : 0,
      planY: Number.isFinite(py) ? py : 1250,
      offsetMm: 0,
    };
  }

  const wallSpan = wallSpanForSide(side, layout);
  const rawOff = Number(ut.offsetMm);
  const clampedOffset = Math.max(0, Math.min(wallSpan, Number.isFinite(rawOff) ? rawOff : 0));

  if (side === 'left') {
    return { side, planX: -backSpan / 2 + 25, planY: innerY + clampedOffset, offsetMm: clampedOffset };
  }
  if (side === 'right') {
    return { side, planX: backSpan / 2 - 25, planY: innerY + clampedOffset, offsetMm: clampedOffset };
  }
  return { side, planX: -backSpan / 2 + clampedOffset, planY: innerY + 25, offsetMm: clampedOffset };
}

function drawUtilitySeamFillers(ctx, layout, cam) {
  const allUnits = [...(layout?.floorPlacements || []), ...(layout?.wallPlacements || [])];
  if (allUnits.length === 0) return;

  ctx.save();
  for (const u of allUnits) {
    const filler = u?.utilitySeamFiller;
    if (!filler || !(Number(filler.widthMm) > 0)) continue;
    const kind = u.category === 'wall' ? 'wall' : 'floor';
    const r = unitPlanRect(u, layout, kind);
    if (!r) continue;
    const side = u.wallSide || 'back';
    const fw = Number(filler.widthMm);
    const fr =
      side === 'left' || side === 'right'
        ? { x: r.x, y: r.y - fw, width: r.width, height: fw }
        : { x: r.x - fw, y: r.y, width: fw, height: r.height };

    const p0 = worldToScreen(fr.x, fr.y, cam);
    const p1 = worldToScreen(fr.x + fr.width, fr.y + fr.height, cam);
    const sw = p1.x - p0.x;
    const sh = p1.y - p0.y;

    ctx.fillStyle = 'rgba(22, 163, 74, 0.16)';
    ctx.fillRect(p0.x, p0.y, sw, sh);
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(p0.x, p0.y, sw, sh);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function buildUtilityStatusMap(layout, utilityCollisions = []) {
  const statusById = new Map();
  const allUnits = [...(layout?.floorPlacements || []), ...(layout?.wallPlacements || [])];
  for (const u of allUnits) {
    if (u?.utilitySeamFiller?.utilityId) {
      statusById.set(u.utilitySeamFiller.utilityId, 'resolved');
    }
    if (Array.isArray(u?.utilityNotches)) {
      for (const n of u.utilityNotches) {
        if (n?.utilityId && !statusById.has(n.utilityId)) {
          statusById.set(n.utilityId, 'resolved');
        }
      }
    }
  }
  for (const hit of utilityCollisions || []) {
    if (!hit?.utilityId) continue;
    const prev = statusById.get(hit.utilityId);
    if (hit.trappedGasValve) {
      statusById.set(hit.utilityId, 'blocker');
    } else if (prev !== 'blocker') {
      statusById.set(hit.utilityId, 'warning');
    }
  }
  return statusById;
}

function drawRoomUtilities(ctx, layout, cam, theme, scene = {}) {
  const utilities = layout?.room?.utilities;
  if (!Array.isArray(utilities) || utilities.length === 0) return;

  const backSpan = wallSpanForSide('back', layout);
  const innerY = layout?.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;
  const statusById = buildUtilityStatusMap(layout, scene.utilityCollisions);

  ctx.save();
  for (const rawUt of utilities) {
    const ut =
      (scene.dragPreview?.type === 'room_utility' || scene.dragPreview?.type === 'room_utility_grip') &&
      scene.dragPreview.utilityId === rawUt.id
        ? { ...rawUt, ...(scene.dragPreview.patch || {}) }
        : rawUt;
    const pos = roomUtilityScenePos(ut, layout);
    if (!pos) continue;

    const style = resolveUtilityStyle(ut);
    const isBox = BOX_UTILITY_KINDS.has(ut.kind);
    const sc = worldToScreen(pos.planX, pos.planY, cam);
    const status = statusById.get(ut.id) || 'normal';
    const isSelected = Boolean(scene.selectedUtilityId && scene.selectedUtilityId === ut.id);
    const rPx = Math.max(6, Math.min(18, (pos.diameterMm / 2) * cam.scale));
    const activeStroke =
      status === 'blocker' ? '#dc2626' : status === 'warning' ? '#d97706' : status === 'resolved' ? '#16a34a' : style.stroke;

    ctx.save();

    // 1. Safety clearance dashed corridor box (clearanceMm + depthFromWallMm)
    let corrRect = null;
    if (pos.side === 'back') {
      corrRect = {
        x: pos.planRect.x - pos.clearanceMm,
        y: innerY,
        width: pos.planRect.width + pos.clearanceMm * 2,
        height: pos.depthFromWallMm + pos.clearanceMm,
      };
    } else if (pos.side === 'left') {
      corrRect = {
        x: -backSpan / 2,
        y: pos.planRect.y - pos.clearanceMm,
        width: pos.depthFromWallMm + pos.clearanceMm,
        height: pos.planRect.height + pos.clearanceMm * 2,
      };
    } else if (pos.side === 'right') {
      const corrD = pos.depthFromWallMm + pos.clearanceMm;
      corrRect = {
        x: backSpan / 2 - corrD,
        y: pos.planRect.y - pos.clearanceMm,
        width: corrD,
        height: pos.planRect.height + pos.clearanceMm * 2,
      };
    } else {
      corrRect = {
        x: pos.planRect.x - pos.clearanceMm,
        y: pos.planRect.y - pos.clearanceMm,
        width: pos.planRect.width + pos.clearanceMm * 2,
        height: pos.planRect.height + pos.clearanceMm * 2,
      };
    }

    if (corrRect && (pos.clearanceMm > 0 || status !== 'normal')) {
      const c0 = worldToScreen(corrRect.x, corrRect.y, cam);
      const c1 = worldToScreen(corrRect.x + corrRect.width, corrRect.y + corrRect.height, cam);
      const statusColors =
        status === 'blocker'
          ? { fill: 'rgba(220, 38, 38, 0.2)', stroke: '#dc2626' }
          : status === 'warning'
            ? { fill: 'rgba(245, 158, 11, 0.16)', stroke: '#d97706' }
            : status === 'resolved'
              ? { fill: 'rgba(22, 163, 74, 0.16)', stroke: '#16a34a' }
              : { fill: 'rgba(148, 163, 184, 0.08)', stroke: style.stroke };
      ctx.fillStyle = statusColors.fill;
      ctx.fillRect(c0.x, c0.y, c1.x - c0.x, c1.y - c0.y);
      ctx.strokeStyle = statusColors.stroke;
      ctx.lineWidth = status === 'normal' ? 1 : 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(c0.x, c0.y, c1.x - c0.x, c1.y - c0.y);
      ctx.setLineDash([]);
    }

    // 2. Multi-segment drawn_path / drawn_path_3d pipes (floor or wall) and horizontal spanning strips
    const isHorizontalSpan = pos.runMode === 'horizontal_full' || pos.runMode === 'horizontal_segment';
    const isVerticalRiser = pos.runMode === 'vertical_full' || pos.runMode === 'vertical_segment';
    const isDrawnPath = (pos.runMode === 'drawn_path' || pos.runMode === 'drawn_path_3d') && Array.isArray(pos.pathPoints) && pos.pathPoints.length > 0;

    if (isDrawnPath && (pos.runMode === 'drawn_path_3d' || pos.has3dDepthVariation) && Array.isArray(pos.points3d) && pos.points3d.length >= 2) {
      const pipeW = Math.max(5, pos.diameterMm * cam.scale);
      ctx.save();
      ctx.beginPath();
      pos.points3d.forEach((pt, idx) => {
        const sp = worldToScreen(pt.planX, pt.planY, cam);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.strokeStyle = style.pipeStroke || style.stroke;
      ctx.lineWidth = pipeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const pt of pos.points3d) {
        const sp = worldToScreen(pt.planX, pt.planY, cam);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(3.5, pipeW * 0.42), 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (isSelected) {
          drawPillLabel(ctx, sp.x, sp.y - 14, `Z:${Math.round(pt.elevationMm)} D:${Math.round(pt.depthFromWallMm)}`, {
            bg: theme.bgPanel,
            stroke: activeStroke,
            color: theme.text,
            fontPx: 9,
            padX: 4,
            padY: 1,
            mono: true,
          });
        }
      }
      ctx.restore();
    } else if (isDrawnPath && pos.side === 'floor') {
      const pipeW = Math.max(5, pos.diameterMm * cam.scale);
      ctx.save();
      ctx.beginPath();
      pos.pathPoints.forEach((pt, idx) => {
        const sp = worldToScreen(pt.planX, pt.planY, cam);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.strokeStyle = style.pipeStroke || style.stroke;
      ctx.lineWidth = pipeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const pt of pos.pathPoints) {
        const sp = worldToScreen(pt.planX, pt.planY, cam);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(3.5, pipeW * 0.42), 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    } else if (isDrawnPath && pos.side !== 'floor') {
      const depthMid = Math.max(12, pos.depthFromWallMm / 2);
      const wallToScr = (off) =>
        pos.side === 'back'
          ? worldToScreen(-backSpan / 2 + off, innerY + depthMid, cam)
          : pos.side === 'left'
            ? worldToScreen(-backSpan / 2 + depthMid, innerY + off, cam)
            : worldToScreen(backSpan / 2 - depthMid, innerY + off, cam);
      const pipeW = Math.max(4.5, pos.diameterMm * cam.scale);
      ctx.save();
      ctx.beginPath();
      pos.pathPoints.forEach((pt, idx) => {
        const sp = wallToScr(pt.offsetMm);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.strokeStyle = style.pipeStroke || style.stroke;
      ctx.lineWidth = pipeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      for (const pt of pos.pathPoints) {
        const sp = wallToScr(pt.offsetMm);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, Math.max(3.5, pipeW * 0.45), 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.restore();
    } else if (isHorizontalSpan && pos.side !== 'floor') {
      const depthMid = Math.max(12, pos.depthFromWallMm / 2);
      const pStart =
        pos.side === 'back'
          ? worldToScreen(-backSpan / 2 + pos.startOffsetMm, innerY + depthMid, cam)
          : pos.side === 'left'
            ? worldToScreen(-backSpan / 2 + depthMid, innerY + pos.startOffsetMm, cam)
            : worldToScreen(backSpan / 2 - depthMid, innerY + pos.startOffsetMm, cam);
      const pEnd =
        pos.side === 'back'
          ? worldToScreen(-backSpan / 2 + pos.endOffsetMm, innerY + depthMid, cam)
          : pos.side === 'left'
            ? worldToScreen(-backSpan / 2 + depthMid, innerY + pos.endOffsetMm, cam)
            : worldToScreen(backSpan / 2 - depthMid, innerY + pos.endOffsetMm, cam);
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.strokeStyle = style.pipeStroke || style.stroke;
      ctx.lineWidth = Math.max(4, pos.diameterMm * cam.scale);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 3. Primary utility footprint/marker
    if (isBox && pos.planRect) {
      const b0 = worldToScreen(pos.planRect.x, pos.planRect.y, cam);
      const b1 = worldToScreen(pos.planRect.x + pos.planRect.width, pos.planRect.y + pos.planRect.height, cam);
      const bw = Math.max(12, b1.x - b0.x);
      const bh = Math.max(10, b1.y - b0.y);
      const bx = b1.x - b0.x < 12 ? (b0.x + b1.x) / 2 - bw / 2 : b0.x;
      const by = b1.y - b0.y < 10 ? (b0.y + b1.y) / 2 - bh / 2 : b0.y;

      drawRoundedRectPath(ctx, bx, by, bw, bh, 3);
      ctx.fillStyle = style.fill;
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#2563eb' : activeStroke;
      ctx.lineWidth = isSelected ? 2.4 : 1.6;
      ctx.stroke();

      if (ut.kind === 'outlet') {
        ctx.fillStyle = style.stroke;
        ctx.beginPath();
        ctx.arc(bx + bw * 0.34, by + bh / 2, Math.max(1.5, Math.min(2.6, bw * 0.08)), 0, Math.PI * 2);
        ctx.arc(bx + bw * 0.66, by + bh / 2, Math.max(1.5, Math.min(2.6, bw * 0.08)), 0, Math.PI * 2);
        ctx.fill();
      } else if (ut.kind === 'hood_vent') {
        ctx.beginPath();
        ctx.moveTo(bx + 2, by + 2);
        ctx.lineTo(bx + bw - 2, by + bh - 2);
        ctx.moveTo(bx + bw - 2, by + 2);
        ctx.lineTo(bx + 2, by + bh - 2);
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        // Package boiler flush footprint with subtle front bezel line & code
        ctx.beginPath();
        if (pos.side === 'left') {
          ctx.moveTo(bx + bw - 3, by + 3);
          ctx.lineTo(bx + bw - 3, by + bh - 3);
        } else if (pos.side === 'right') {
          ctx.moveTo(bx + 3, by + 3);
          ctx.lineTo(bx + 3, by + bh - 3);
        } else {
          ctx.moveTo(bx + 3, by + bh - 3);
          ctx.lineTo(bx + bw - 3, by + bh - 3);
        }
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.stroke();

        const boxText = bw >= 42 && bh >= 22 ? `${Math.round(pos.widthMm)}×${Math.round(pos.depthFromWallMm)}` : style.code;
        ctx.font = makeFont('800', fitTextFontPx(boxText, bw - 4, bh - 4, 11, 8), true);
        ctx.fillStyle = style.stroke;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(boxText, bx + bw / 2, by + bh / 2);
      }
    } else if (!isDrawnPath) {
      if (style.shape === 'ring' || isVerticalRiser) {
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, rPx * 0.55, 0, Math.PI * 2);
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.font = makeFont('800', Math.max(8, Math.round(rPx * 0.85)), true);
        ctx.fillStyle = style.stroke;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(style.code, sc.x, sc.y + 0.5);
      } else {
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = activeStroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.font = makeFont('800', Math.max(8, Math.round(rPx * 1.05)), true);
        ctx.fillStyle = style.stroke;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(style.code, sc.x, sc.y + 0.5);
      }
    }

    if (isSelected && !isBox && !isDrawnPath) {
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, rPx + 4, 0, Math.PI * 2);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 4. Valve badge ('شیر') when hasValve is true
    if (pos.hasValve) {
      const vx = pos.side === 'right' ? sc.x - rPx - 18 : sc.x + rPx + 18;
      const vy = sc.y - rPx - 8;
      drawPillLabel(ctx, vx, vy, 'شیر', {
        bg: status === 'blocker' ? '#dc2626' : '#f59e0b',
        stroke: '#ffffff',
        color: '#ffffff',
        fontPx: 9,
        padX: 4,
        padY: 1,
      });
    }

    // 5. Caption label
    if (cam.scale >= 0.12) {
      const baseTitle = ut.label || style.label;
      const lenSuffix = isDrawnPath && pos.totalLengthMm > 0 ? ` • L=${formatMm(pos.totalLengthMm)}` : '';
      const showOffset = cam.scale >= 0.22 && pos.side !== 'floor' && !isDrawnPath;
      const caption = `${baseTitle}${lenSuffix}${showOffset ? ` (${Math.round(pos.offsetMm)}mm)` : ''}`;
      const lx = pos.side === 'left' ? sc.x + rPx + 28 : pos.side === 'right' ? sc.x - rPx - 28 : sc.x;
      const ly = pos.side === 'back' || pos.side === 'floor' ? sc.y + rPx + 12 : sc.y;
      drawPillLabel(ctx, lx, ly, caption, {
        bg: theme.bgPanel,
        stroke: isSelected ? '#2563eb' : activeStroke,
        color: isSelected ? '#2563eb' : activeStroke,
        fontPx: 10,
        padX: 5,
        padY: 2,
      });
    }

    // 6. Selected utility live corner distance badges & interactive grips
    if (isSelected) {
      const grips = getUtilityGrips(ut, layout, 'plan');
      drawUtilityGrips(ctx, grips, cam);
      if (pos.side !== 'floor' && pos.wallSpanMm > 0) {
        const badgeOff = pos.depthFromWallMm + 60;
        const leftPt =
          pos.side === 'back'
            ? worldToScreen(-backSpan / 2 + pos.startOffsetMm / 2, innerY + badgeOff, cam)
            : pos.side === 'left'
              ? worldToScreen(-backSpan / 2 + badgeOff, innerY + pos.startOffsetMm / 2, cam)
              : worldToScreen(backSpan / 2 - badgeOff, innerY + pos.startOffsetMm / 2, cam);
        const rightPt =
          pos.side === 'back'
            ? worldToScreen(-backSpan / 2 + (pos.endOffsetMm + pos.wallSpanMm) / 2, innerY + badgeOff, cam)
            : pos.side === 'left'
              ? worldToScreen(-backSpan / 2 + badgeOff, innerY + (pos.endOffsetMm + pos.wallSpanMm) / 2, cam)
              : worldToScreen(backSpan / 2 - badgeOff, innerY + (pos.endOffsetMm + pos.wallSpanMm) / 2, cam);
        if (pos.leftFromCornerMm >= 1) {
          drawPillLabel(ctx, leftPt.x, leftPt.y, `چپ: ${formatMm(pos.leftFromCornerMm)}mm`, {
            bg: theme.bgPanel,
            stroke: '#2563eb',
            color: '#2563eb',
            fontPx: 10,
            padX: 5,
            padY: 2,
            mono: true,
          });
        }
        if (pos.rightToCornerMm >= 1) {
          drawPillLabel(ctx, rightPt.x, rightPt.y, `راست: ${formatMm(pos.rightToCornerMm)}mm`, {
            bg: theme.bgPanel,
            stroke: '#2563eb',
            color: '#2563eb',
            fontPx: 10,
            padX: 5,
            padY: 2,
            mono: true,
          });
        }
      }
    }

    ctx.restore();
  }
  ctx.restore();
}

function drawElevationDimArrow(ctx, aWorld, bWorld, label, cam, theme, color = '#2563eb') {
  const sa = worldToScreen(aWorld.x, aWorld.y, cam);
  const sb = worldToScreen(bWorld.x, bWorld.y, cam);
  const distPx = Math.hypot(sb.x - sa.x, sb.y - sa.y);
  if (distPx < 8) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(sa.x, sa.y);
  ctx.lineTo(sb.x, sb.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sa.x, sa.y, 2.8, 0, Math.PI * 2);
  ctx.arc(sb.x, sb.y, 2.8, 0, Math.PI * 2);
  ctx.fill();

  drawPillLabel(ctx, (sa.x + sb.x) / 2, (sa.y + sb.y) / 2, label, {
    bg: theme.bgPanel,
    stroke: color,
    color,
    fontPx: 10,
    padX: 6,
    padY: 2,
    mono: true,
  });
  ctx.restore();
}

function resolvePipeElevationPoints(pos, ceiling, span) {
  if (pos.runMode === 'drawn_path' && Array.isArray(pos.pathPoints) && pos.pathPoints.length > 0) {
    return pos.pathPoints;
  }
  if (pos.runMode === 'vertical_full') {
    return [
      { offsetMm: pos.offsetMm, elevationMm: 0 },
      { offsetMm: pos.offsetMm, elevationMm: ceiling },
    ];
  }
  if (pos.runMode === 'vertical_segment') {
    return [
      { offsetMm: pos.offsetMm, elevationMm: pos.bottomMm },
      { offsetMm: pos.offsetMm, elevationMm: pos.topMm },
    ];
  }
  if (pos.runMode === 'horizontal_full') {
    return [
      { offsetMm: 0, elevationMm: pos.elevationMm },
      { offsetMm: span, elevationMm: pos.elevationMm },
    ];
  }
  if (pos.runMode === 'horizontal_segment') {
    return [
      { offsetMm: pos.startOffsetMm, elevationMm: pos.elevationMm },
      { offsetMm: pos.endOffsetMm, elevationMm: pos.elevationMm },
    ];
  }
  return [
    { offsetMm: pos.offsetMm, elevationMm: pos.bottomMm },
    { offsetMm: pos.offsetMm, elevationMm: pos.topMm },
  ];
}

const WALL_VIEW_TITLES = Object.freeze({
  back: 'دیوار پشت',
  left: 'دیوار چپ',
  right: 'دیوار راست',
});

/**
 * Pure, zero-DOM, zero-store Canvas 2D renderer for 2D Wall Elevation (`elev_back`, `elev_left`, `elev_right`).
 * Coordinate system: `elevToWorld(offsetMm, elevationMm) -> { x: offsetMm, y: -elevationMm }` (floor y=0, ceiling y=-H).
 * Strictly isolated from Plan `cadEntities`.
 */
export function drawWallElevation(ctx, scene, cam, opts = {}) {
  if (!ctx || !cam) return;

  const dpr = Number.isFinite(Number(opts.dpr)) && Number(opts.dpr) > 0 ? Number(opts.dpr) : 1;
  const theme = { ...DEFAULT_CANVAS_THEME, ...(opts.theme || {}) };
  const resolveColor = typeof opts.resolveUnitColor === 'function' ? opts.resolveUnitColor : resolveHex;
  const layout = scene?.layout || null;
  const activeView =
    typeof scene?.canvas2dView === 'string' && scene.canvas2dView.startsWith('elev_')
      ? scene.canvas2dView
      : 'elev_back';
  const rawSide = activeView.slice(5);
  const wallSide = rawSide === 'left' || rawSide === 'right' ? rawSide : 'back';
  const span = wallSpanForSide(wallSide, layout);
  const backSpan = wallSpanForSide('back', layout);
  const ceiling = Math.max(100, Number(layout?.room?.ceilingHeightMm) || 2800);

  const parallaxLayers = scene?.parallaxLayers || {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: false,
  };
  const studioLayers = scene?.studioLayers || null;
  const showWallsLayer = isLayerVisible(studioLayers, parallaxLayers, 'wallsColumns');
  const showBaseLayer = isLayerVisible(studioLayers, parallaxLayers, 'baseCabinets');
  const showWallCabLayer = isLayerVisible(studioLayers, parallaxLayers, 'wallCabinets');
  const showUtilitiesLayer = isLayerVisible(studioLayers, parallaxLayers, 'utilities');

  ctx.save();
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // 0. Clear viewport
  ctx.fillStyle = theme.bgCanvas;
  ctx.fillRect(0, 0, cam.viewportW, cam.viewportH);

  // 1. Adaptive mm grid
  drawAdaptiveGrid(ctx, cam, theme, scene?.gridStepMm ?? 100);

  // 2. Wall boundary, floor/ceiling datum lines, overall dimensions, columns & openings
  if (showWallsLayer) {
    const tl = worldToScreen(0, -ceiling, cam);
    const br = worldToScreen(span, 0, cam);
    const wallW = br.x - tl.x;
    const wallH = br.y - tl.y;

    ctx.save();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.fillRect(tl.x, tl.y, wallW, wallH);
    ctx.strokeStyle = theme.textSoft;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(tl.x, tl.y, wallW, wallH);

    // Floor datum line (کف 0 mm)
    const flY = pxSnap(br.y);
    ctx.beginPath();
    ctx.moveTo(tl.x - 42, flY);
    ctx.lineTo(br.x + 42, flY);
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Ceiling datum line (سقف H mm)
    const ceilY = pxSnap(tl.y);
    ctx.beginPath();
    ctx.moveTo(tl.x - 32, ceilY);
    ctx.lineTo(br.x + 32, ceilY);
    ctx.strokeStyle = theme.borderStrong;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    drawPillLabel(ctx, tl.x - 46, flY, 'کف 0 mm', {
      bg: theme.bgPanel,
      stroke: theme.borderStrong,
      color: theme.textSoft,
      fontPx: 10,
      padX: 6,
      padY: 2,
      mono: true,
    });
    drawPillLabel(ctx, tl.x - 52, ceilY, `سقف ${Math.round(ceiling)} mm`, {
      bg: theme.bgPanel,
      stroke: theme.borderStrong,
      color: theme.textSoft,
      fontPx: 10,
      padX: 6,
      padY: 2,
      mono: true,
    });

    // Overall wall span dimension (above ceiling)
    const spanDimY = -ceiling - 180;
    const sA = worldToScreen(0, spanDimY, cam);
    const sB = worldToScreen(span, spanDimY, cam);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(sA.x, tl.y);
    ctx.lineTo(sA.x, sA.y);
    ctx.moveTo(sB.x, tl.y);
    ctx.lineTo(sB.x, sB.y);
    ctx.moveTo(sA.x, sA.y);
    ctx.lineTo(sB.x, sB.y);
    ctx.stroke();
    ctx.setLineDash([]);
    drawPillLabel(
      ctx,
      (sA.x + sB.x) / 2,
      sA.y,
      `نمای ${WALL_VIEW_TITLES[wallSide]}: ${Math.round(span)} mm × ارتفاع ${Math.round(ceiling)} mm`,
      {
        bg: theme.bgPanel,
        stroke: theme.accent,
        color: theme.accent,
        fontPx: 12,
        padX: 10,
        padY: 4,
      },
    );

    // Right vertical ceiling height dimension
    const hDimX = span + 180;
    const hTop = worldToScreen(hDimX, -ceiling, cam);
    const hBot = worldToScreen(hDimX, 0, cam);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(br.x, tl.y);
    ctx.lineTo(hTop.x, hTop.y);
    ctx.moveTo(br.x, br.y);
    ctx.lineTo(hBot.x, hBot.y);
    ctx.moveTo(hTop.x, hTop.y);
    ctx.lineTo(hBot.x, hBot.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.save();
    ctx.translate(hTop.x, (hTop.y + hBot.y) / 2);
    ctx.rotate(Math.PI / 2);
    drawPillLabel(ctx, 0, 0, `${Math.round(ceiling)} mm`, {
      bg: theme.bgPanel,
      stroke: theme.accent,
      color: theme.accent,
      fontPx: 11,
      padX: 7,
      padY: 3,
      mono: true,
    });
    ctx.restore();
    ctx.restore();

    // Columns on wallSide
    for (const col of layout?.room?.columns || []) {
      if (!col || (col.wallSide || 'back') !== wallSide) continue;
      const left = Math.max(0, Math.min(span, Number(col.offsetMm) || 0));
      const width = Math.max(1, Number(col.widthMm) || 200);
      const right = Math.min(span, left + width);
      const rawH = Number(col.heightMm);
      const top = Number.isFinite(rawH) && rawH > 0 ? Math.min(ceiling, rawH) : ceiling;
      const p0 = worldToScreen(left, -top, cam);
      const p1 = worldToScreen(right, 0, cam);
      const sw = p1.x - p0.x;
      const sh = p1.y - p0.y;

      ctx.save();
      ctx.fillStyle = 'rgba(100, 116, 139, 0.32)';
      ctx.fillRect(p0.x, p0.y, sw, sh);
      ctx.beginPath();
      ctx.rect(p0.x, p0.y, sw, sh);
      ctx.clip();
      ctx.beginPath();
      for (let d = -sh; d < sw + sh; d += 10) {
        ctx.moveTo(p0.x + d, p0.y);
        ctx.lineTo(p0.x + d - sh, p0.y + sh);
      }
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (sw >= 26 && sh >= 18) {
        const lbl = `${col.label || 'ستون'} (${Math.round(width)})`;
        ctx.font = makeFont('700', fitTextFontPx(lbl, sw - 4, sh - 4, 12, 8));
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, p0.x + sw / 2, p0.y + sh / 2);
      }
      ctx.restore();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(p0.x, p0.y, sw, sh);
    }

    // Openings (windows & doors) on wallSide
    for (const op of layout?.room?.openings || []) {
      if (!op || (op.wallSide || 'back') !== wallSide) continue;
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
      const p0 = worldToScreen(left, -top, cam);
      const p1 = worldToScreen(right, -sill, cam);
      const sw = p1.x - p0.x;
      const sh = p1.y - p0.y;

      ctx.save();
      ctx.fillStyle = isDoor ? 'rgba(254, 243, 199, 0.34)' : 'rgba(186, 230, 253, 0.34)';
      ctx.fillRect(p0.x, p0.y, sw, sh);
      ctx.strokeStyle = isDoor ? '#d97706' : '#0284c7';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(p0.x, p0.y, sw, sh);

      if (!isDoor) {
        // Window mullions
        ctx.beginPath();
        ctx.moveTo(p0.x + sw / 2, p0.y);
        ctx.lineTo(p0.x + sw / 2, p1.y);
        ctx.moveTo(p0.x, p0.y + sh / 2);
        ctx.lineTo(p1.x, p0.y + sh / 2);
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        // Door swing lines + handle dot
        ctx.beginPath();
        ctx.setLineDash([5, 4]);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p0.y + sh / 2);
        ctx.lineTo(p0.x, p1.y);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(p1.x - Math.min(10, sw * 0.14), p0.y + sh * 0.52, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      if (sw >= 30 && sh >= 20) {
        const lbl = `${isDoor ? 'درب' : 'پنجره'} ${Math.round(width)}×${Math.round(height)}`;
        ctx.font = makeFont('700', fitTextFontPx(lbl, sw - 6, sh - 6, 11, 8));
        ctx.fillStyle = isDoor ? '#b45309' : '#0369a1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, p0.x + sw / 2, p0.y + sh / 2);
      }
      ctx.restore();
    }
  }

  // 3. Base cabinets, countertop & wall cabinets in front elevation
  if (layout && (showBaseLayer || showWallCabLayer)) {
    const unitAlpha = parallaxLayers.xrayUnits ? 0.24 : 1;
    const unitLeftMm = (u) => {
      if (u.startMm !== undefined && u.startMm !== null && Number.isFinite(Number(u.startMm))) {
        return wallSide === 'back' ? Number(u.startMm) + backSpan / 2 : Number(u.startMm);
      }
      return Number(u.offsetFromWallStartMm) || 0;
    };

    ctx.save();
    // Floor / Tall cabinets
    for (const u of (showBaseLayer ? (layout.floorPlacements || []) : [])) {
      if (!u || (u.wallSide || 'back') !== wallSide) continue;
      const left = unitLeftMm(u);
      const width = Math.max(1, Number(u.widthMm ?? u.width) || 600);
      const height = Math.min(ceiling, Math.max(1, Number(u.height ?? u.heightMm) || 850));
      const p0 = worldToScreen(left, -height, cam);
      const p1 = worldToScreen(left + width, 0, cam);
      const sw = p1.x - p0.x;
      const sh = p1.y - p0.y;
      const isSelected = u.id === scene.selectedUnitId;

      ctx.save();
      ctx.globalAlpha = unitAlpha * 0.55;
      ctx.fillStyle = resolveColor(u.doorMaterialId, '#cbd5e1');
      ctx.fillRect(p0.x, p0.y, sw, sh);
      ctx.globalAlpha = unitAlpha;
      ctx.strokeStyle = isSelected ? '#2563eb' : '#475569';
      ctx.lineWidth = isSelected ? 2.2 : 1.25;
      ctx.strokeRect(p0.x, p0.y, sw, sh);

      // Plinth / toe-kick line (100mm)
      const kickY = worldToScreen(left, -100, cam).y;
      ctx.beginPath();
      ctx.moveTo(p0.x, kickY);
      ctx.lineTo(p1.x, kickY);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
      ctx.clip();
      const lbl = u.title || 'زمینی';
      const dimLbl = `${Math.round(width)}×${Math.round(height)}`;
      if (sw >= 24 && sh >= 20) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = makeFont('700', fitTextFontPx(lbl, sw - 6, sh * 0.35, 11, 8));
        ctx.fillStyle = '#0f172a';
        ctx.fillText(lbl, p0.x + sw / 2, p0.y + sh / 2 - 7);
        ctx.font = makeFont('700', fitTextFontPx(dimLbl, sw - 6, sh * 0.3, 10, 8), true);
        ctx.fillStyle = '#334155';
        ctx.fillText(dimLbl, p0.x + sw / 2, p0.y + sh / 2 + 8);
      }
      ctx.restore();
    }

    // Countertop segments
    for (const seg of layout.countertopSegments || []) {
      if (!seg || (seg.wallSide || 'back') !== wallSide) continue;
      const segLeft = wallSide === 'back' ? Number(seg.startMm) + backSpan / 2 : Number(seg.startMm);
      const segRight = wallSide === 'back' ? Number(seg.endMm) + backSpan / 2 : Number(seg.endMm);
      const ctElev = Math.min(ceiling, Math.max(1, Number(seg.height) || 850));
      const p0 = worldToScreen(segLeft, -(ctElev + 32), cam);
      const p1 = worldToScreen(segRight, -ctElev, cam);
      ctx.save();
      ctx.globalAlpha = unitAlpha;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(p0.x, p0.y, p1.x - p0.x, Math.max(3, p1.y - p0.y));
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, Math.max(3, p1.y - p0.y));
      ctx.restore();
    }

    // Wall (upper) cabinets
    if (scene.showUpperUnits !== false) {
      for (const u of layout.wallPlacements || []) {
        if (!u || (u.wallSide || 'back') !== wallSide) continue;
        const left = unitLeftMm(u);
        const width = Math.max(1, Number(u.widthMm ?? u.width) || 600);
        const rawMount = u.elevationMm ?? u.mountFromFloorMm ?? u.mountHeightMm ?? layout?.room?.wallMountHeightMm;
        const bottom =
          rawMount !== undefined && rawMount !== null && rawMount !== '' && Number.isFinite(Number(rawMount))
            ? Math.max(0, Number(rawMount))
            : DEFAULT_WALL_MOUNT_HEIGHT_MM;
        const height = Math.max(1, Number(u.height ?? u.heightMm) || 720);
        const top = Math.min(ceiling, bottom + height);
        const p0 = worldToScreen(left, -top, cam);
        const p1 = worldToScreen(left + width, -bottom, cam);
        const sw = p1.x - p0.x;
        const sh = p1.y - p0.y;
        const isSelected = u.id === scene.selectedUnitId;

        ctx.save();
        ctx.globalAlpha = unitAlpha;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(p0.x, p0.y, sw, sh);
        ctx.strokeStyle = isSelected ? '#2563eb' : '#0284c7';
        ctx.lineWidth = isSelected ? 2.2 : 1.3;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(p0.x, p0.y, sw, sh);
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.rect(p0.x + 2, p0.y + 2, Math.max(1, sw - 4), Math.max(1, sh - 4));
        ctx.clip();
        if (sw >= 24 && sh >= 18) {
          const lbl = `${u.title || 'هوایی'} (${Math.round(width)})`;
          ctx.font = makeFont('700', fitTextFontPx(lbl, sw - 6, sh - 6, 11, 8));
          ctx.fillStyle = '#0369a1';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, p0.x + sw / 2, p0.y + sh / 2);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // 4. Utilities on wallSide at 1:1 mm scale
  const statusById = buildUtilityStatusMap(layout, scene.utilityCollisions);
  let selectedPos = null;
  let selectedUt = null;

  if (layout && showUtilitiesLayer) {
    for (const rawUt of layout.room?.utilities || []) {
      if (!rawUt || (rawUt.wallSide || 'back') !== wallSide) continue;
      const ut =
        (scene.dragPreview?.type === 'room_utility' || scene.dragPreview?.type === 'room_utility_grip') &&
        scene.dragPreview.utilityId === rawUt.id
          ? { ...rawUt, ...(scene.dragPreview.patch || {}) }
          : rawUt;
      const pos = roomUtilityScenePos(ut, layout);
      if (!pos) continue;

      const style = resolveUtilityStyle(ut);
      const isBox = BOX_UTILITY_KINDS.has(ut.kind);
      const status = statusById.get(ut.id) || 'normal';
      const isSelected = Boolean(scene.selectedUtilityId && scene.selectedUtilityId === ut.id);
      const activeStroke =
        isSelected
          ? '#2563eb'
          : status === 'blocker'
            ? '#dc2626'
            : status === 'warning'
              ? '#d97706'
              : status === 'resolved'
                ? '#16a34a'
                : style.stroke;

      if (isSelected) {
        selectedPos = pos;
        selectedUt = ut;
      }

      ctx.save();
      if (isBox) {
        const er = pos.elevRect;
        // Clearance perimeter
        if (pos.clearanceMm > 0 || status !== 'normal') {
          const c0 = worldToScreen(er.leftMm - pos.clearanceMm, -(er.topMm + pos.clearanceMm), cam);
          const c1 = worldToScreen(er.rightMm + pos.clearanceMm, -(er.bottomMm - pos.clearanceMm), cam);
          ctx.fillStyle =
            status === 'blocker'
              ? 'rgba(220, 38, 38, 0.16)'
              : status === 'warning'
                ? 'rgba(245, 158, 11, 0.14)'
                : 'rgba(148, 163, 184, 0.12)';
          ctx.fillRect(c0.x, c0.y, c1.x - c0.x, c1.y - c0.y);
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(c0.x, c0.y, c1.x - c0.x, c1.y - c0.y);
          ctx.setLineDash([]);
        }

        const p0 = worldToScreen(er.leftMm, -er.topMm, cam);
        const p1 = worldToScreen(er.rightMm, -er.bottomMm, cam);
        const sw = Math.max(8, p1.x - p0.x);
        const sh = Math.max(8, p1.y - p0.y);

        if (ut.kind === 'package') {
          // Top coaxial flue chimney collar (100mm above top center)
          const flueW = Math.max(8, 100 * cam.scale);
          const flueH = Math.max(8, 100 * cam.scale);
          const flueX = p0.x + sw / 2 - flueW / 2;
          const flueY = p0.y - flueH;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(flueX, flueY, flueW, flueH);
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(flueX, flueY, flueW, flueH);

          // 4 bottom manifold stubs (blue cold, red hot, yellow gas, slate return)
          const stubColors = ['#0284c7', '#dc2626', '#eab308', '#64748b'];
          const stubH = Math.max(8, 55 * cam.scale);
          stubColors.forEach((col, i) => {
            const frac = 0.2 + i * 0.2;
            const sx = p0.x + sw * frac;
            ctx.beginPath();
            ctx.moveTo(sx, p1.y);
            ctx.lineTo(sx, p1.y + stubH);
            ctx.strokeStyle = col;
            ctx.lineWidth = Math.max(2.5, 16 * cam.scale);
            ctx.lineCap = 'round';
            ctx.stroke();
          });

          // Main boiler casing
          drawRoundedRectPath(ctx, p0.x, p0.y, sw, sh, 5);
          ctx.fillStyle = '#f1f5f9';
          ctx.fill();
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = isSelected ? 2.6 : 1.8;
          ctx.stroke();

          // Front digital display & pressure gauge graphic
          if (sw >= 26 && sh >= 36) {
            const dispW = sw * 0.56;
            const dispH = Math.max(10, sh * 0.18);
            const dispX = p0.x + (sw - dispW) / 2;
            const dispY = p0.y + sh * 0.62;
            drawRoundedRectPath(ctx, dispX, dispY, dispW, dispH, 3);
            ctx.fillStyle = '#0f172a';
            ctx.fill();
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(dispX + 3, dispY + 3, Math.max(4, dispW * 0.45), Math.max(3, dispH - 6));
            ctx.beginPath();
            ctx.arc(dispX + dispW * 0.78, dispY + dispH / 2, Math.max(2.5, dispH * 0.28), 0, Math.PI * 2);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          const cap = `پکیج ${Math.round(pos.widthMm)}×${Math.round(pos.heightMm)}×${Math.round(pos.depthFromWallMm)}mm`;
          drawPillLabel(ctx, p0.x + sw / 2, p0.y + sh * 0.3, cap, {
            bg: theme.bgPanel,
            stroke: activeStroke,
            color: theme.text,
            fontPx: 10,
            padX: 6,
            padY: 2,
            mono: true,
          });
        } else if (ut.kind === 'hood_vent') {
          ctx.fillStyle = style.fill;
          ctx.fillRect(p0.x, p0.y, sw, sh);
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = isSelected ? 2.4 : 1.6;
          ctx.strokeRect(p0.x, p0.y, sw, sh);
          ctx.beginPath();
          ctx.arc(p0.x + sw / 2, p0.y + sh / 2, Math.min(sw, sh) * 0.36, 0, Math.PI * 2);
          ctx.strokeStyle = style.stroke;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          drawPillLabel(ctx, p0.x + sw / 2, p0.y - 12, `هود ${Math.round(pos.widthMm)}×${Math.round(pos.heightMm)}`, {
            bg: theme.bgPanel,
            stroke: activeStroke,
            color: activeStroke,
            fontPx: 10,
            padX: 5,
            padY: 2,
          });
        } else {
          // Outlet
          drawRoundedRectPath(ctx, p0.x, p0.y, sw, sh, 3);
          ctx.fillStyle = style.fill;
          ctx.fill();
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = isSelected ? 2.4 : 1.6;
          ctx.stroke();
          ctx.fillStyle = style.stroke;
          ctx.beginPath();
          ctx.arc(p0.x + sw * 0.34, p0.y + sh / 2, Math.max(1.8, Math.min(3.2, sw * 0.1)), 0, Math.PI * 2);
          ctx.arc(p0.x + sw * 0.66, p0.y + sh / 2, Math.max(1.8, Math.min(3.2, sw * 0.1)), 0, Math.PI * 2);
          ctx.fill();
          drawPillLabel(ctx, p0.x + sw / 2, p0.y - 11, ut.label || 'پریز برق', {
            bg: theme.bgPanel,
            stroke: activeStroke,
            color: activeStroke,
            fontPx: 9,
            padX: 4,
            padY: 1,
          });
        }
      } else {
        // Pipe rendering at true outer diameterMm + clearance + centerline + elbows
        const pts = resolvePipeElevationPoints(pos, ceiling, span);
        const scrPts = pts.map((p) => worldToScreen(p.offsetMm, -p.elevationMm, cam));
        const pipePx = Math.max(5, pos.diameterMm * cam.scale);

        if (scrPts.length >= 2) {
          // Clearance zone envelope
          if (pos.clearanceMm > 0 || status !== 'normal') {
            const clearPx = Math.max(pipePx + 6, (pos.diameterMm + pos.clearanceMm * 2) * cam.scale);
            ctx.beginPath();
            scrPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)));
            ctx.strokeStyle =
              status === 'blocker'
                ? 'rgba(220, 38, 38, 0.24)'
                : status === 'warning'
                  ? 'rgba(245, 158, 11, 0.2)'
                  : `${style.pipeStroke || style.stroke}24`;
            ctx.lineWidth = clearPx;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
          }

          // Outer casing border
          ctx.beginPath();
          scrPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)));
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = pipePx + (isSelected ? 4 : 2);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();

          // Inner pipe fill
          ctx.beginPath();
          scrPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)));
          ctx.strokeStyle = style.pipeStroke || style.stroke;
          ctx.lineWidth = Math.max(3, pipePx);
          ctx.stroke();

          // Dashed centerline
          ctx.beginPath();
          scrPts.forEach((sp, i) => (i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)));
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Rounded elbow caps
          for (const sp of scrPts) {
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, Math.max(3.5, pipePx * 0.56), 0, Math.PI * 2);
            ctx.fillStyle = style.fill;
            ctx.fill();
            ctx.strokeStyle = activeStroke;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        } else if (scrPts.length === 1) {
          const sp = scrPts[0];
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, Math.max(6, pipePx / 2), 0, Math.PI * 2);
          ctx.fillStyle = style.fill;
          ctx.fill();
          ctx.strokeStyle = activeStroke;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        // Valve badge
        if (pos.hasValve) {
          const vOff = Number.isFinite(Number(ut.valveOffsetMm))
            ? Number(ut.valveOffsetMm)
            : pos.runMode === 'drawn_path' && pts.length > 0
              ? pts[0].offsetMm
              : pos.offsetMm;
          const vScr = worldToScreen(vOff, -pos.valveElevationMm, cam);
          ctx.beginPath();
          ctx.arc(vScr.x, vScr.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = status === 'blocker' ? '#dc2626' : '#f59e0b';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          drawPillLabel(ctx, vScr.x + 24, vScr.y - 10, 'شیر', {
            bg: status === 'blocker' ? '#dc2626' : '#f59e0b',
            stroke: '#ffffff',
            color: '#ffffff',
            fontPx: 9,
            padX: 4,
            padY: 1,
          });
        }

        // Pipe label
        const midPt = scrPts[Math.floor(scrPts.length / 2)] || worldToScreen(pos.centerOffsetMm, -pos.elevationMm, cam);
        const totalL = pos.totalLengthMm > 0 ? pos.totalLengthMm : pos.runLengthMm;
        const caption = `${style.label} ⌀${formatMm(pos.diameterMm)}${totalL > 0 ? ` • L=${formatMm(totalL)}mm` : ''}`;
        drawPillLabel(ctx, midPt.x, midPt.y - Math.max(14, pipePx / 2 + 10), caption, {
          bg: theme.bgPanel,
          stroke: activeStroke,
          color: isSelected ? '#2563eb' : style.stroke,
          fontPx: 10,
          padX: 6,
          padY: 2,
          mono: true,
        });
      }
      ctx.restore();
    }
  }

  // 5. Live auto-dimensions & interactive grips on selectedUtilityId
  if (selectedPos && selectedUt) {
    const er = selectedPos.elevRect;
    const midY = (er.bottomMm + er.topMm) / 2;
    const midX = (er.leftMm + er.rightMm) / 2;

    if (selectedPos.leftFromCornerMm >= 0.5) {
      drawElevationDimArrow(
        ctx,
        elevToWorld(0, midY),
        elevToWorld(er.leftMm, midY),
        `از چپ: ${formatMm(selectedPos.leftFromCornerMm)} mm`,
        cam,
        theme,
        '#2563eb',
      );
    }
    if (selectedPos.rightToCornerMm >= 0.5) {
      drawElevationDimArrow(
        ctx,
        elevToWorld(er.rightMm, midY),
        elevToWorld(span, midY),
        `تا راست: ${formatMm(selectedPos.rightToCornerMm)} mm`,
        cam,
        theme,
        '#2563eb',
      );
    }
    if (selectedPos.bottomFromFloorMm >= 0.5) {
      drawElevationDimArrow(
        ctx,
        elevToWorld(midX, 0),
        elevToWorld(midX, er.bottomMm),
        `از کف: ${formatMm(selectedPos.bottomFromFloorMm)} mm`,
        cam,
        theme,
        '#16a34a',
      );
    }
    if (selectedPos.topToCeilingMm >= 0.5) {
      drawElevationDimArrow(
        ctx,
        elevToWorld(midX, er.topMm),
        elevToWorld(midX, ceiling),
        `تا سقف: ${formatMm(selectedPos.topToCeilingMm)} mm`,
        cam,
        theme,
        '#0284c7',
      );
    }

    const grips = getUtilityGrips(selectedUt, layout, activeView);
    drawUtilityGrips(ctx, grips, cam);
  }

  // 6. Pinned utilityDims for this wall elevation
  drawUtilityDimsLayer(
    ctx,
    layout?.room?.utilityDims,
    scene?.selectedUtilityDimId,
    activeView,
    cam,
    theme,
  );

  // 7. Utility draft rubber-band preview (pipe path, box rect, or measure ruler)
  drawUtilityDraftPreview(ctx, scene?.utilityDraft, scene?.cursorSnap, cam, theme, true);

  // 8. Crosshair, OSNAP & Dynamic Input HUD when utility draw tool is active
  if (scene?.activeUtilityDrawTool) {
    let extraBadge = '';
    const ud = scene?.utilityDraft;
    const cs = scene?.cursorSnap;
    if (cs && ud?.kind === 'pipe' && Array.isArray(ud.points) && ud.points.length > 0) {
      const prev = ud.points[ud.points.length - 1];
      const dx = cs.x - prev.x;
      const dy = -(cs.y - prev.y);
      const len = Math.hypot(dx, dy);
      extraBadge = `${formatMm(len)} mm (ΔX:${formatMm(dx)} ΔY:${formatMm(dy)})`;
    } else if (cs && ud?.kind === 'measure' && ud.p1) {
      const len = Math.hypot(cs.x - ud.p1.x, cs.y - ud.p1.y);
      extraBadge = `فاصله: ${formatMm(len)} mm`;
    } else if (cs) {
      extraBadge = `چپ:${formatMm(cs.x)} کف:${formatMm(-cs.y)} mm`;
    }
    const orthoAnchor =
      scene?.orthoLocked && ud?.kind === 'pipe' && ud.points?.length
        ? ud.points[ud.points.length - 1]
        : scene?.orthoLocked && ud?.p1
          ? ud.p1
          : null;
    drawCrosshairAndOsnap(ctx, cs, cam, theme, {
      liveInputBuf: scene?.liveInputBuf || '',
      extraBadge,
      orthoAnchor,
    });
  }

  ctx.restore();
}

/**
 * Draw the complete 2D Kitchen Plan & CAD Drafting scene (or Wall Elevation when `scene.canvas2dView` starts with `elev_`).
 * Null-safe: returns immediately if `ctx` or `cam` is missing (safe in jsdom/SSR).
 */
/**
 * Pure SSOT 4-face resize handles & clickable dimension pill coordinates (world mm)
 * for a selected kitchen unit in 2D Plan view.
 */
export function getUnitFourFaceHandles(unit, layout) {
  if (!unit || !layout) return [];
  const kind = unit.category === 'island' ? 'island' : unit.category === 'wall' ? 'wall' : 'floor';
  const r = unitPlanRect(unit, layout, kind);
  if (!r) return [];
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  return [
    { face: 'left', wx: r.x, wy: cy, label: `${Math.round(unit.gapBeforeMm || 0)}`, valueMm: Math.round(unit.gapBeforeMm || 0), titleFa: 'فاصله چپ / آفست' },
    { face: 'right', wx: r.x + r.width, wy: cy, label: `${Math.round(unit.width || r.width)}`, valueMm: Math.round(unit.width || r.width), titleFa: 'عرض (راست)' },
    { face: 'front', wx: cx, wy: r.y + r.height, label: `${Math.round(unit.depth || r.height)}`, valueMm: Math.round(unit.depth || r.height), titleFa: 'عمق (جلو)' },
    { face: 'top', wx: cx, wy: r.y, label: `${Math.round(unit.height || 850)}`, valueMm: Math.round(unit.height || 850), titleFa: 'ارتفاع (سقف)' },
  ];
}

function drawUnitFourFaceOverlay(ctx, unit, layout, cam, theme) {
  const handles = getUnitFourFaceHandles(unit, layout);
  if (handles.length === 0) return;
  ctx.save();
  for (const h of handles) {
    const sp = worldToScreen(h.wx, h.wy, cam);
    // Square resize handle grip
    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.fillRect(sp.x - 5, sp.y - 5, 10, 10);
    ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);

    // Clickable dimension badge slightly offset outward
    const dx = h.face === 'left' ? -24 : h.face === 'right' ? 24 : 0;
    const dy = h.face === 'top' ? -18 : h.face === 'front' ? 18 : 0;
    drawPillLabel(ctx, sp.x + dx, sp.y + dy, `${h.label}`, {
      bg: theme.bgPanel,
      stroke: '#0ea5e9',
      color: theme.text,
      fontPx: 10,
      padX: 5,
      padY: 2,
      mono: true,
    });
  }
  ctx.restore();
}

function drawNegativeVolumesPlan(ctx, negativeVolumes = [], cam, theme, selectedId = null) {
  if (!Array.isArray(negativeVolumes) || negativeVolumes.length === 0) return;
  ctx.save();
  for (const nv of negativeVolumes) {
    if (!nv) continue;
    const w = Math.max(20, Number(nv.widthMm) || 200);
    const d = Math.max(20, Number(nv.depthMm) || 200);
    const cx = Number(nv.planX) || 0;
    const cy = Number(nv.planY) || 0;
    const isSel = selectedId === nv.id;

    ctx.save();
    ctx.fillStyle = isSel ? 'rgba(239, 68, 68, 0.28)' : 'rgba(245, 158, 11, 0.18)';
    ctx.strokeStyle = isSel ? '#dc2626' : '#d97706';
    ctx.lineWidth = isSel ? 2 : 1.4;
    ctx.setLineDash([6, 4]);

    if (nv.shape === 'circle') {
      const sc = worldToScreen(cx, cy, cam);
      const rPx = Math.max(6, ((nv.diameterMm || w) / 2) * cam.scale);
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (hasAnyCornerCurve(nv.corners)) {
      const p0 = worldToScreen(cx - w / 2, cy - d / 2, cam);
      const p1 = worldToScreen(cx + w / 2, cy + d / 2, cam);
      traceRoundedRectCanvasPath(ctx, p0.x, p0.y, p1.x - p0.x, p1.y - p0.y, nv.corners);
      ctx.fill();
      ctx.stroke();
    } else {
      const p0 = worldToScreen(cx - w / 2, cy - d / 2, cam);
      const p1 = worldToScreen(cx + w / 2, cy + d / 2, cam);
      ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    }
    ctx.setLineDash([]);
    const cSc = worldToScreen(cx, cy, cam);
    drawPillLabel(ctx, cSc.x, cSc.y, nv.label || 'حجم منفی', {
      bg: theme.bgPanel,
      stroke: isSel ? '#dc2626' : '#d97706',
      color: theme.text,
      fontPx: 9,
      padX: 4,
      padY: 1,
    });
    ctx.restore();
  }
  ctx.restore();
}

function drawChainRulerPlan(ctx, points = [], cam, theme) {
  if (!Array.isArray(points) || points.length < 2) return;
  ctx.save();
  let cumulative = 0;
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  points.forEach((pt, idx) => {
    const sp = worldToScreen(pt.x, pt.y, cam);
    if (idx === 0) ctx.moveTo(sp.x, sp.y);
    else ctx.lineTo(sp.x, sp.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    cumulative += segLen;
    const mid = worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2, cam);
    drawPillLabel(ctx, mid.x, mid.y - 12, `${Math.round(segLen)} mm (Σ ${Math.round(cumulative)})`, {
      bg: theme.bgPanel,
      stroke: '#10b981',
      color: theme.text,
      fontPx: 10,
      padX: 5,
      padY: 2,
      mono: true,
    });
  }
  for (const pt of points) {
    const sp = worldToScreen(pt.x, pt.y, cam);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.fill();
  }
  ctx.restore();
}

export function drawPlan(ctx, scene, cam, opts = {}) {
  if (!ctx || !cam) return;

  if (typeof scene?.canvas2dView === 'string' && scene.canvas2dView.startsWith('elev_')) {
    return drawWallElevation(ctx, scene, cam, opts);
  }

  const dpr = Number.isFinite(Number(opts.dpr)) && Number(opts.dpr) > 0 ? Number(opts.dpr) : 1;
  const theme = { ...DEFAULT_CANVAS_THEME, ...(opts.theme || {}) };
  const resolveColor = typeof opts.resolveUnitColor === 'function' ? opts.resolveUnitColor : resolveHex;
  const contourFn = typeof opts.generateCurvedContour === 'function' ? opts.generateCurvedContour : generateCurvedContour;
  const layout = scene?.layout || null;

  ctx.save();
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // 0. Clear viewport
  ctx.fillStyle = theme.bgCanvas;
  ctx.fillRect(0, 0, cam.viewportW, cam.viewportH);

  // 1. Adaptive mm grid
  drawAdaptiveGrid(ctx, cam, theme, scene?.gridStepMm ?? 100);

  // 2–5. Room architecture (walls, openings, columns, dimensions) — synced with 7-layer studioLayers
  const parallaxLayers = scene?.parallaxLayers || {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: false,
  };
  const studioLayers = scene?.studioLayers || null;
  const showWalls = isLayerVisible(studioLayers, parallaxLayers, 'wallsColumns');
  const showUtilities = isLayerVisible(studioLayers, parallaxLayers, 'utilities');
  const showBaseCabs = isLayerVisible(studioLayers, parallaxLayers, 'baseCabinets');
  const showWallCabs = isLayerVisible(studioLayers, parallaxLayers, 'wallCabinets');
  const showSurfaces = isLayerVisible(studioLayers, parallaxLayers, 'surfacesTrim');
  const showDims = isLayerVisible(studioLayers, parallaxLayers, 'dimensionsRulers');
  const showFreeDrafting = isLayerVisible(studioLayers, parallaxLayers, 'freeDrafting');

  if (layout) {
    if (showWalls) {
      drawRoomWalls(ctx, layout, cam, theme);
      drawRoomOpenings(ctx, layout, cam);
      drawRoomColumns(ctx, layout, cam);
      if (showDims) {
        drawWallDimensions(ctx, layout, cam, theme, showBaseCabs || showWallCabs);
      }
    }

    // 6–8. Placed units (SSOT unitPlanRect) with 7-layer visibility & X-Ray opacity
    if (showBaseCabs || showWallCabs || showSurfaces) {
      const unitAlpha = parallaxLayers.xrayUnits ? 0.24 : 1;
      ctx.save();
      if (parallaxLayers.xrayUnits) ctx.globalAlpha = 0.24;
      if (showBaseCabs) {
        drawFloorUnits(ctx, layout, scene, cam, theme, resolveColor, unitAlpha);
        drawIslands(ctx, layout, scene, cam, resolveColor, contourFn, unitAlpha);
      }
      if (showWallCabs) {
        drawWallUnits(ctx, layout, scene, cam, unitAlpha);
      }
      if (showSurfaces) {
        drawUtilitySeamFillers(ctx, layout, cam);
      }
      ctx.restore();
    }

    // 8b. Negative Volumes (Boolean Cutouts) in 2D Plan
    drawNegativeVolumesPlan(ctx, layout?.room?.negativeVolumes, cam, theme, scene?.selectedNegativeVolumeId);

    // 8c. 4-Face Resize Handles & Clickable Dimension Pills on Selected Unit
    if (scene?.selectedUnitId && (showBaseCabs || showWallCabs)) {
      const selPlaced =
        (layout.floorPlacements || []).find((u) => u.id === scene.selectedUnitId) ||
        (layout.wallPlacements || []).find((u) => u.id === scene.selectedUnitId) ||
        (layout.islandPlacements || []).find((u) => u.id === scene.selectedUnitId);
      if (selPlaced) {
        drawUnitFourFaceOverlay(ctx, selPlaced, layout, cam, theme);
      }
    }

    if (showUtilities) {
      drawRoomUtilities(ctx, layout, cam, theme, scene);
    }

    if (showDims) {
      drawUtilityDimsLayer(
        ctx,
        layout?.room?.utilityDims,
        scene?.selectedUtilityDimId,
        'plan',
        cam,
        theme,
      );
      drawChainRulerPlan(ctx, layout?.room?.chainRulerPoints, cam, theme);
    }
  }

  // 9. CAD entities (wall chains follow showWalls, other entities follow showFreeDrafting), ghost preview & selection grips
  const rawCadEntities = Array.isArray(scene?.cadEntities) ? scene.cadEntities : [];
  const cadEntities = rawCadEntities.filter((ent) => {
    if (!ent) return false;
    if (ent.type === 'wall') return showWalls || showFreeDrafting;
    return showFreeDrafting;
  });
  const selectedCadId = scene?.cadDraftMode ? scene?.selectedCadId || null : null;
  for (const ent of cadEntities) {
    if (!ent) continue;
    drawCadEntity(ctx, ent, {
      isGhost: false,
      isSel: ent.id === selectedCadId,
      cam,
      theme,
    });
  }

  const ghost = scene?.cadDraftMode ? buildGhostEntity(scene?.draftState, scene?.cursorSnap) : null;
  if (ghost) {
    drawCadEntity(ctx, ghost, { isGhost: true, isSel: false, cam, theme });
  }

  if (scene?.cadDraftMode && scene?.activeTool === 'select' && selectedCadId) {
    const selEnt = cadEntities.find((e) => e?.id === selectedCadId);
    const grips = selEnt ? getEntityGrips(selEnt) : [];
    ctx.save();
    for (const g of grips) {
      const sp = worldToScreen(g.x, g.y, cam);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(sp.x - 5, sp.y - 5, 10, 10);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
    }
    ctx.restore();
  }

  // 9b. Utility draft preview in Plan mode
  drawUtilityDraftPreview(ctx, scene?.utilityDraft, scene?.cursorSnap, cam, theme, false);

  // 10. AutoCAD Crosshair, OSNAP, live badge & Dynamic Input HUD
  if (scene?.cadDraftMode) {
    drawCadHud(ctx, scene || {}, cam, theme);
  } else if (scene?.activeUtilityDrawTool) {
    let extraBadge = '';
    const ud = scene?.utilityDraft;
    const cs = scene?.cursorSnap;
    if (cs && ud?.kind === 'pipe' && Array.isArray(ud.points) && ud.points.length > 0) {
      const prev = ud.points[ud.points.length - 1];
      extraBadge = `${formatMm(Math.hypot(cs.x - prev.x, cs.y - prev.y))} mm`;
    } else if (cs && ud?.kind === 'measure' && ud.p1) {
      extraBadge = `فاصله: ${formatMm(Math.hypot(cs.x - ud.p1.x, cs.y - ud.p1.y))} mm`;
    }
    const orthoAnchor =
      scene?.orthoLocked && ud?.kind === 'pipe' && ud.points?.length
        ? ud.points[ud.points.length - 1]
        : scene?.orthoLocked && ud?.p1
          ? ud.p1
          : null;
    drawCrosshairAndOsnap(ctx, cs, cam, theme, {
      liveInputBuf: scene?.liveInputBuf || '',
      extraBadge,
      orthoAnchor,
    });
  }

  ctx.restore();
}
