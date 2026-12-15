import React, { useState } from 'react';
import {
  MousePointer2,
  Minus,
  Spline,
  Square,
  Circle,
  Ruler,
  BrickWall,
  Move,
  Copy,
  CopyPlus,
  RotateCw,
  Undo2,
  Redo2,
  Trash2,
  Download,
  Box,
  Scissors,
  Terminal,
  Compass,
  Hand,
} from 'lucide-react';
import {
  CAD_LAYERS,
  CAD_MIN_RADIUS_MM,
  computeEntityMetrics,
  computeThreePointArc,
  getEntityGrips,
  syncCadDraftedCncOps,
} from '../utils/cadDraftingEngine';
import { WALL_THICKNESS_MM } from '../utils/roomGeometry';
import { NumericInput } from './NumericInput';
import { STATION_COLORS } from '../utils/workflowGenerator';

const TOOL_ICONS = {
  select: MousePointer2,
  pan: Hand,
  line: Minus,
  polyline: Spline,
  rect: Square,
  circle: Circle,
  arc: Compass,
  wall: BrickWall,
  dim: Ruler,
  move: Move,
  copy: Copy,
  offset: CopyPlus,
};

/**
 * لایه رندر اشیاء اتوکد درون SVG بوم ۲D (خطوط، دیوارها، مستطیل، دایره، قوس، اندازه‌گذاری، اسنپ و دستگیره‌های ویرایش)
 */
export function CadEntitiesSvgLayer({
  cadEntities = [],
  selectedCadId = null,
  activeTool = 'select',
  draftState = null,
  cursorSnap = null,
  vbBounds = null,
  orthoLocked = false,
  offsetDistMm = 200,
  onSelectEntity,
  onEntityMouseDown,
  onGripMouseDown,
  scaleFactor = 1,
}) {
  const swBase = Math.max(3, Math.round(4 * scaleFactor));

  const renderEntity = (ent, isGhost = false) => {
    const lyr = CAD_LAYERS[ent.layer] || CAD_LAYERS.panels;
    const isSel = !isGhost && ent.id === selectedCadId;
    const strokeCol = isGhost ? '#38bdf8' : isSel ? '#2563eb' : ent.color || lyr.color;
    const sw = isSel ? swBase * 1.9 : swBase;
    const commonProps = isGhost
      ? { pointerEvents: 'none', strokeDasharray: '18 10', opacity: 0.9 }
      : {
          style: { cursor: activeTool === 'select' || activeTool === 'move' || activeTool === 'copy' || activeTool === 'offset' ? 'pointer' : 'crosshair' },
          onClick: (e) => {
            if (activeTool !== 'select') return;
            e.stopPropagation();
            onSelectEntity?.(ent.id);
          },
          onPointerDown: (e) => {
            if (activeTool === 'select' || activeTool === 'move' || activeTool === 'copy' || activeTool === 'offset') {
              onEntityMouseDown?.(e, ent);
            }
          },
        };

    if (ent.type === 'line') {
      const m = computeEntityMetrics(ent);
      return (
        <g key={ent.id || 'ghost_line'} {...commonProps}>
          <line x1={ent.x1} y1={ent.y1} x2={ent.x2} y2={ent.y2} stroke="transparent" strokeWidth={sw * 5} />
          <line x1={ent.x1} y1={ent.y1} x2={ent.x2} y2={ent.y2} stroke={strokeCol} strokeWidth={sw} strokeLinecap="round" />
          {(isSel || isGhost) && m.lengthMm > 0 && (
            <text
              x={(ent.x1 + ent.x2) / 2}
              y={(ent.y1 + ent.y2) / 2 - 28 * scaleFactor}
              textAnchor="middle"
              fill={strokeCol}
              fontSize={Math.round(30 * scaleFactor)}
              fontWeight="800"
              fontFamily="monospace"
            >
              {m.lengthMm}mm ({m.angleDeg}°)
            </text>
          )}
        </g>
      );
    }

    if (ent.type === 'wall') {
      const dx = ent.x2 - ent.x1;
      const dy = ent.y2 - ent.y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      const th = ent.thicknessMm || WALL_THICKNESS_MM;
      const nx = -dy / len;
      const ny = dx / len;
      const labelOffset = th / 2 + 20 * scaleFactor;
      const midX = (ent.x1 + ent.x2) / 2 + nx * labelOffset;
      const midY = (ent.y1 + ent.y2) / 2 + ny * labelOffset;
      const showWallDim = isSel || isGhost || len >= 140 * scaleFactor;
      const wallFont = Math.max(10, Math.round(18 * scaleFactor));
      return (
        <g key={ent.id || 'ghost_wall'} {...commonProps}>
          <rect
            x={ent.x1}
            y={ent.y1 - th / 2}
            width={len}
            height={th}
            rx="1"
            transform={`rotate(${ang} ${ent.x1} ${ent.y1})`}
            fill={isGhost ? 'rgba(56,189,248,0.2)' : 'rgba(148,163,184,0.22)'}
            stroke={strokeCol}
            strokeWidth={Math.max(1.5, sw * 0.7)}
          />
          <line
            x1={ent.x1}
            y1={ent.y1}
            x2={ent.x2}
            y2={ent.y2}
            stroke={strokeCol}
            strokeWidth={Math.max(1, sw * 0.35)}
            strokeDasharray={`${14 * scaleFactor} ${8 * scaleFactor}`}
            opacity={0.55}
            pointerEvents="none"
          />
          {showWallDim && (
            <text
              x={midX}
              y={midY}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={isSel || isGhost ? strokeCol : 'var(--t-text-soft)'}
              fontSize={wallFont}
              fontWeight="700"
              fontFamily="monospace"
              pointerEvents="none"
            >
              {Math.round(len)} mm
            </text>
          )}
        </g>
      );
    }

    if (ent.type === 'rect') {
      const rectLabel = `${ent.label ? `${ent.label} ` : ''}${Math.round(ent.width)}×${Math.round(ent.height)}`;
      const fittedRectFont = Math.max(
        9,
        Math.min(
          Math.round(24 * scaleFactor),
          (ent.width * 0.86) / Math.max(1, rectLabel.length * 0.62),
          ent.height * 0.45
        )
      );
      const canShowRectLabel = ent.width >= 35 && ent.height >= 24;
      return (
        <g key={ent.id || 'ghost_rect'} {...commonProps}>
          <rect
            x={ent.x}
            y={ent.y}
            width={ent.width}
            height={ent.height}
            rx="4"
            fill={isGhost ? 'rgba(56,189,248,0.16)' : `${strokeCol}22`}
            stroke={strokeCol}
            strokeWidth={sw}
          />
          {canShowRectLabel && (
            <text
              x={ent.x + ent.width / 2}
              y={ent.y + ent.height / 2}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={isSel ? '#1d4ed8' : 'var(--t-text)'}
              fontSize={fittedRectFont}
              fontWeight="700"
              fontFamily="monospace"
              pointerEvents="none"
            >
              {rectLabel}
            </text>
          )}
        </g>
      );
    }

    if (ent.type === 'circle') {
      const rDisp = Number((ent.r || 0).toFixed(1));
      const dDisp = Number(((ent.r || 0) * 2).toFixed(1));
      const circleFont = Math.max(10, Math.round(20 * scaleFactor));
      const labelY = ent.cy - ent.r - 16 * scaleFactor;
      return (
        <g key={ent.id || 'ghost_circle'} {...commonProps}>
          <circle
            cx={ent.cx}
            cy={ent.cy}
            r={ent.r}
            fill={isGhost ? 'rgba(56,189,248,0.14)' : `${strokeCol}1e`}
            stroke={strokeCol}
            strokeWidth={sw}
          />
          <line x1={ent.cx} y1={ent.cy} x2={ent.cx + ent.r} y2={ent.cy} stroke={strokeCol} strokeWidth={sw * 0.6} strokeDasharray="10 6" />
          <text
            x={ent.cx}
            y={labelY}
            textAnchor="middle"
            fill={strokeCol}
            fontSize={circleFont}
            fontWeight="700"
            fontFamily="monospace"
            pointerEvents="none"
          >
            R={rDisp} (⌀{dDisp})
          </text>
        </g>
      );
    }

    if (ent.type === 'arc') {
      const arc = computeThreePointArc(
        { x: ent.x1, y: ent.y1 },
        { x: ent.mx, y: ent.my },
        { x: ent.x2, y: ent.y2 }
      );
      if (!arc) return null;
      return (
        <g key={ent.id || 'ghost_arc'} {...commonProps}>
          <path d={arc.svgPath} fill="none" stroke="transparent" strokeWidth={sw * 5} />
          <path d={arc.svgPath} fill="none" stroke={strokeCol} strokeWidth={sw} strokeLinecap="round" />
          {!arc.collinear && arc.r > 0 && (
            <text
              x={ent.mx}
              y={ent.my - 22 * scaleFactor}
              textAnchor="middle"
              fill={strokeCol}
              fontSize={Math.round(26 * scaleFactor)}
              fontWeight="800"
              fontFamily="monospace"
            >
              R={Math.round(arc.r)}mm
            </text>
          )}
        </g>
      );
    }

    if (ent.type === 'polyline' && Array.isArray(ent.points) && ent.points.length >= 2) {
      const ptsStr = ent.points.map((p) => `${p.x},${p.y}`).join(' ');
      const m = computeEntityMetrics(ent);
      return (
        <g key={ent.id || 'ghost_poly'} {...commonProps}>
          {ent.closed ? (
            <polygon
              points={ptsStr}
              fill={isGhost ? 'rgba(56,189,248,0.16)' : `${strokeCol}22`}
              stroke={strokeCol}
              strokeWidth={sw}
            />
          ) : (
            <polyline points={ptsStr} fill="none" stroke={strokeCol} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {ent.closed && m.areaM2 > 0 && (
            <text
              x={m.centerX}
              y={m.centerY}
              textAnchor="middle"
              fill={strokeCol}
              fontSize={Math.round(28 * scaleFactor)}
              fontWeight="800"
              fontFamily="monospace"
            >
              {ent.label ? `${ent.label} ` : ''}{m.areaM2} m²
            </text>
          )}
        </g>
      );
    }

    if (ent.type === 'dim') {
      const dx = ent.x2 - ent.x1;
      const dy = ent.y2 - ent.y1;
      const rawLen = Math.hypot(dx, dy);
      const lenDisp = Number(rawLen.toFixed(1));
      const nx = rawLen >= 0.1 ? -dy / rawLen : 0;
      const ny = rawLen >= 0.1 ? dx / rawLen : -1;
      const off = ent.offset ?? 140;
      const dx1 = ent.x1 + nx * off;
      const dy1 = ent.y1 + ny * off;
      const dx2 = ent.x2 + nx * off;
      const dy2 = ent.y2 + ny * off;
      const mx = (dx1 + dx2) / 2;
      const my = (dy1 + dy2) / 2;
      return (
        <g key={ent.id || 'ghost_dim'} {...commonProps}>
          <line x1={ent.x1} y1={ent.y1} x2={dx1} y2={dy1} stroke="#d97706" strokeWidth={sw * 0.6} strokeDasharray="8 6" />
          <line x1={ent.x2} y1={ent.y2} x2={dx2} y2={dy2} stroke="#d97706" strokeWidth={sw * 0.6} strokeDasharray="8 6" />
          <line x1={dx1} y1={dy1} x2={dx2} y2={dy2} stroke={isSel ? '#2563eb' : '#d97706'} strokeWidth={sw} />
          <circle cx={dx1} cy={dy1} r={8 * scaleFactor} fill="#d97706" />
          <circle cx={dx2} cy={dy2} r={8 * scaleFactor} fill="#d97706" />
          <rect x={mx - 105 * scaleFactor} y={my - 26 * scaleFactor} width={210 * scaleFactor} height={46 * scaleFactor} rx="8" fill="var(--t-bg-panel)" stroke="#d97706" strokeWidth="3" />
          <text x={mx} y={my + 6 * scaleFactor} textAnchor="middle" fill="#b45309" fontSize={Math.round(28 * scaleFactor)} fontWeight="800" fontFamily="monospace">
            {lenDisp} mm
          </text>
        </g>
      );
    }

    return null;
  };

  // پیش‌نمایش شبح خط/مستطیل/دایره حین رسم
  const ghostEntity = (() => {
    if (!draftState || !cursorSnap) return null;
    const cPt = cursorSnap;
    if (draftState.tool === 'line' && draftState.p1) {
      return { type: 'line', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, layer: draftState.layer };
    }
    if (draftState.tool === 'wall' && draftState.p1) {
      return { type: 'wall', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, thicknessMm: WALL_THICKNESS_MM, layer: 'walls' };
    }
    if (draftState.tool === 'dim' && draftState.p1) {
      return { type: 'dim', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, offset: 140, layer: 'dims' };
    }
    if (draftState.tool === 'rect' && draftState.p1) {
      return {
        type: 'rect',
        x: Math.min(draftState.p1.x, cPt.x),
        y: Math.min(draftState.p1.y, cPt.y),
        width: Math.max(10, Math.abs(cPt.x - draftState.p1.x)),
        height: Math.max(10, Math.abs(cPt.y - draftState.p1.y)),
        layer: draftState.layer,
      };
    }
    if (draftState.tool === 'circle' && draftState.p1) {
      const rawR = Math.hypot(cPt.x - draftState.p1.x, cPt.y - draftState.p1.y);
      const r = Math.max(CAD_MIN_RADIUS_MM, Number(rawR.toFixed(1)));
      return { type: 'circle', cx: draftState.p1.x, cy: draftState.p1.y, r, layer: draftState.layer || 'curves' };
    }
    if (draftState.tool === 'polyline' && Array.isArray(draftState.points) && draftState.points.length >= 1) {
      return { type: 'polyline', points: [...draftState.points, { x: cPt.x, y: cPt.y }], closed: false, layer: draftState.layer };
    }
    if (draftState.tool === 'arc' && draftState.p1) {
      if (!draftState.pm) {
        return { type: 'line', x1: draftState.p1.x, y1: draftState.p1.y, x2: cPt.x, y2: cPt.y, layer: 'curves' };
      }
      return { type: 'arc', x1: draftState.p1.x, y1: draftState.p1.y, mx: draftState.pm.x, my: draftState.pm.y, x2: cPt.x, y2: cPt.y, layer: 'curves' };
    }
    return null;
  })();

  const selectedEntity = selectedCadId ? cadEntities.find((e) => e.id === selectedCadId) : null;
  const grips = selectedEntity && activeTool === 'select' ? getEntityGrips(selectedEntity) : [];

  const liveDraftBadge = (() => {
    if (!cursorSnap || !draftState) return null;
    const anchor = draftState.p1 || draftState.points?.[draftState.points.length - 1] || draftState.basePt;
    if (!anchor) return null;
    const dx = cursorSnap.x - anchor.x;
    const dy = cursorSnap.y - anchor.y;
    const dist = Math.hypot(dx, dy);
    const angDeg = Number(((Math.atan2(-dy, dx) * 180) / Math.PI).toFixed(1));
    if (draftState.tool === 'rect') {
      return `${Math.round(Math.abs(dx))}×${Math.round(Math.abs(dy))} mm`;
    }
    if (draftState.tool === 'circle') {
      const r = Math.max(CAD_MIN_RADIUS_MM, Number(dist.toFixed(1)));
      return `R=${r} mm (⌀${Number((r * 2).toFixed(1))})`;
    }
    return `${Math.round(dist)} mm | ${angDeg}°`;
  })();

  return (
    <g>
      {cadEntities.map((ent) => renderEntity(ent, false))}
      {ghostEntity && renderEntity(ghostEntity, true)}

      {/* خطوط Crosshair کامل CAD روی نشانه‌گر موس + برچسب زنده طول/زاویه */}
      {cursorSnap && vbBounds && (
        <g pointerEvents="none">
          <line
            x1={vbBounds.minX}
            y1={cursorSnap.y}
            x2={vbBounds.minX + vbBounds.width}
            y2={cursorSnap.y}
            stroke="var(--t-accent)"
            strokeOpacity={0.38}
            strokeWidth={Math.max(1, 1.4 * scaleFactor)}
            strokeDasharray={`${10 * scaleFactor} ${8 * scaleFactor}`}
          />
          <line
            x1={cursorSnap.x}
            y1={vbBounds.minY}
            x2={cursorSnap.x}
            y2={vbBounds.minY + vbBounds.height}
            stroke="var(--t-accent)"
            strokeOpacity={0.38}
            strokeWidth={Math.max(1, 1.4 * scaleFactor)}
            strokeDasharray={`${10 * scaleFactor} ${8 * scaleFactor}`}
          />
          <rect
            x={cursorSnap.x - 10 * scaleFactor}
            y={cursorSnap.y - 10 * scaleFactor}
            width={20 * scaleFactor}
            height={20 * scaleFactor}
            fill="none"
            stroke="var(--t-accent)"
            strokeOpacity={0.75}
            strokeWidth={Math.max(1.2, 2 * scaleFactor)}
          />
        </g>
      )}

      {cursorSnap && liveDraftBadge && (() => {
        const badgeFont = Math.max(11, Math.round(20 * scaleFactor));
        const badgeW = Math.max(120 * scaleFactor, liveDraftBadge.length * badgeFont * 0.64 + 20 * scaleFactor);
        const badgeH = 34 * scaleFactor;
        const bx = cursorSnap.x + 24 * scaleFactor;
        const by = cursorSnap.y - badgeH - 18 * scaleFactor;
        return (
          <g pointerEvents="none">
            <rect
              x={bx}
              y={by}
              width={badgeW}
              height={badgeH}
              rx={6 * scaleFactor}
              fill="var(--t-bg-panel)"
              fillOpacity={0.94}
              stroke="var(--t-accent)"
              strokeWidth={Math.max(1.5, 2.2 * scaleFactor)}
            />
            <text
              x={bx + badgeW / 2}
              y={by + badgeH / 2}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--t-text)"
              fontSize={badgeFont}
              fontWeight="700"
              fontFamily="monospace"
            >
              {liveDraftBadge}
            </text>
          </g>
        );
      })()}

      {/* خط کمکی Ortho سبز / آبی هنگام قفل زاویه */}
      {orthoLocked && draftState?.p1 && cursorSnap && (
        <line
          x1={draftState.p1.x}
          y1={draftState.p1.y}
          x2={cursorSnap.x}
          y2={cursorSnap.y}
          stroke="#10b981"
          strokeWidth={Math.max(1.5, 2 * scaleFactor)}
          strokeDasharray="10 10"
          pointerEvents="none"
        />
      )}

      {/* دستگیره‌های آبی AutoCAD Grips روی شیء انتخاب‌شده */}
      {grips.map((g) => (
        <rect
          key={`grip_${g.idx}`}
          x={g.x - 22 * scaleFactor}
          y={g.y - 22 * scaleFactor}
          width={44 * scaleFactor}
          height={44 * scaleFactor}
          fill="#2563eb"
          stroke="#ffffff"
          strokeWidth={5 * scaleFactor}
          style={{ cursor: 'grab' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onGripMouseDown?.(e, selectedEntity, g.idx);
          }}
        />
      ))}

      {/* نشانگر زنده OSNAP روی مکان‌نما */}
      {cursorSnap && cursorSnap.snapType && cursorSnap.snapType !== 'free' && cursorSnap.snapType !== 'grid' && (
        <g pointerEvents="none">
          {cursorSnap.snapType === 'end' && (
            <rect
              x={cursorSnap.x - 24 * scaleFactor}
              y={cursorSnap.y - 24 * scaleFactor}
              width={48 * scaleFactor}
              height={48 * scaleFactor}
              fill="none"
              stroke="#10b981"
              strokeWidth={6 * scaleFactor}
            />
          )}
          {cursorSnap.snapType === 'mid' && (
            <polygon
              points={`${cursorSnap.x},${cursorSnap.y - 28 * scaleFactor} ${cursorSnap.x - 25 * scaleFactor},${cursorSnap.y + 20 * scaleFactor} ${cursorSnap.x + 25 * scaleFactor},${cursorSnap.y + 20 * scaleFactor}`}
              fill="none"
              stroke="#06b6d4"
              strokeWidth={6 * scaleFactor}
            />
          )}
          {cursorSnap.snapType === 'center' && (
            <circle cx={cursorSnap.x} cy={cursorSnap.y} r={26 * scaleFactor} fill="none" stroke="#f59e0b" strokeWidth={6 * scaleFactor} />
          )}
          {cursorSnap.snapType === 'inter' && (
            <g stroke="#ef4444" strokeWidth={6 * scaleFactor}>
              <line x1={cursorSnap.x - 22 * scaleFactor} y1={cursorSnap.y - 22 * scaleFactor} x2={cursorSnap.x + 22 * scaleFactor} y2={cursorSnap.y + 22 * scaleFactor} />
              <line x1={cursorSnap.x + 22 * scaleFactor} y1={cursorSnap.y - 22 * scaleFactor} x2={cursorSnap.x - 22 * scaleFactor} y2={cursorSnap.y + 22 * scaleFactor} />
            </g>
          )}
          {cursorSnap.snapLabel && (
            <text
              x={cursorSnap.x + 34 * scaleFactor}
              y={cursorSnap.y - 28 * scaleFactor}
              fill="#10b981"
              fontSize={Math.round(24 * scaleFactor)}
              fontWeight="800"
            >
              {cursorSnap.snapLabel}
            </text>
          )}
        </g>
      )}

      {/* برچسب راهنمای ابزار فعال روی نشانه‌گر هنگام Offset */}
      {activeTool === 'offset' && cursorSnap && (
        <text
          x={cursorSnap.x + 30 * scaleFactor}
          y={cursorSnap.y + 42 * scaleFactor}
          fill="#7c3aed"
          fontSize={Math.round(24 * scaleFactor)}
          fontWeight="800"
        >
          Offset {offsetDistMm}mm
        </text>
      )}
    </g>
  );
}

/**
 * نوار ابزار عمودی سبک AutoCAD در لبه راست بوم ۲D
 */
export function CadToolRail({
  activeTool,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onDeleteSelected,
  hasSelection,
  onRotateSelected,
  onExportDxf,
}) {
  return (
    <aside style={toolRailStyle} dir="rtl" aria-label="ابزارهای ترسیم">
      {[
        { id: 'select', label: 'انتخاب و ویرایش گره‌ها (V / ESC)' },
        { id: 'pan', label: 'جابه‌جایی بوم / دستک (Pan - H / Space)' },
        { id: 'line', label: 'خط دقیق (L)' },
        { id: 'polyline', label: 'چندخطی / پنل آزاد (PL)' },
        { id: 'rect', label: 'مستطیل / باکس (REC)' },
        { id: 'circle', label: 'دایره (C)' },
        { id: 'arc', label: 'کمان ۳ نقطه (A)' },
        { id: 'wall', label: 'دیوار معماری (W)' },
        { id: 'dim', label: 'خط‌کش / اندازه‌گذاری دقیق (D)' },
      ].map((t) => {
        const Icon = TOOL_ICONS[t.id] || Square;
        const active = activeTool === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTool(t.id)}
            aria-label={t.label} aria-pressed={active}
            title={t.label}
            style={{
              ...railBtnStyle,
              background: active ? 'var(--t-accent)' : 'transparent',
              color: active ? '#fff' : 'var(--t-text-soft)',
            }}
          >
            <Icon size={16} />
          </button>
        );
      })}

      <div style={railDividerStyle} />

      {[
        { id: 'move', label: 'انتقال با نقطه مبنا (M)' },
        { id: 'copy', label: 'کپی با نقطه مبنا (CO)' },
        { id: 'offset', label: 'آفست موازی (OF)' },
      ].map((t) => {
        const Icon = TOOL_ICONS[t.id];
        const active = activeTool === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTool(t.id)}
            aria-label={t.label} aria-pressed={active}
            title={t.label}
            style={{
              ...railBtnStyle,
              background: active ? '#7c3aed' : 'transparent',
              color: active ? '#fff' : 'var(--t-text-soft)',
            }}
          >
            <Icon size={15} />
          </button>
        );
      })}

      <div style={railDividerStyle} />

      <button type="button" onClick={onRotateSelected} disabled={!hasSelection} title="چرخش ۹۰ درجه (RO)" style={{ ...railBtnStyle, opacity: hasSelection ? 1 : 0.35 }}>
        <RotateCw size={15} />
      </button>
      <button type="button" onClick={onUndo} disabled={!canUndo} title="برگشت (Undo — Ctrl+Z)" style={{ ...railBtnStyle, opacity: canUndo ? 1 : 0.35 }}>
        <Undo2 size={15} />
      </button>
      <button type="button" onClick={onRedo} disabled={!canRedo} title="تکرار (Redo — Ctrl+Y)" style={{ ...railBtnStyle, opacity: canRedo ? 1 : 0.35 }}>
        <Redo2 size={15} />
      </button>
      <button
        type="button"
        onClick={onDeleteSelected}
        disabled={!hasSelection}
        title="حذف شیء انتخابی (Del / E)"
        style={{ ...railBtnStyle, color: hasSelection ? '#ef4444' : 'var(--t-text-mute)', opacity: hasSelection ? 1 : 0.35 }}
      >
        <Trash2 size={15} />
      </button>
      <button type="button" onClick={onExportDxf} title="خروجی فایل استاندارد AutoCAD DXF" style={{ ...railBtnStyle, color: 'var(--t-success)' }}>
        <Download size={15} />
      </button>
    </aside>
  );
}

/**
 * پنل جمع‌وجور مشخصات شیء انتخابی و پل تبدیل مستقیم به کابینت ۳D یا لیست برش (Nesting)
 */
export function CadSelectedEntityBar({
  entity,
  cadEntities = [],
  onUpdate,
  onConvertToUnit,
  onSendToNesting,
  onDelete,
}) {
  const [unitKind, setUnitKind] = useState('base_standard');
  if (!entity) return null;
  const metrics = computeEntityMetrics(entity);
  const isCncFeatureLayer = ['GROOVE', 'DRILL_35', 'POCKET', 'CUTOUT'].includes(entity.layer);
  const isConvertible =
    !isCncFeatureLayer && (entity.type === 'rect' || entity.type === 'polyline' || entity.type === 'circle');
  const syncedPart = isConvertible
    ? syncCadDraftedCncOps(cadEntities.length ? cadEntities : [entity], entity.id)[0] || null
    : null;
  const liveRoute = syncedPart?.productionRoute?.filter((s) => s.active) || [];

  return (
    <div style={inspectorBarStyle} dir="rtl">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={typeTag}>{entity.type.toUpperCase()}</span>
        <input
          type="text"
          placeholder="نام قطعه / عملیات..."
          value={entity.label || ''}
          onChange={(e) => onUpdate({ label: e.target.value }, false)}
          style={{ ...miniInput, width: 135 }}
        />

        {entity.type === 'rect' && (
          <>
            <label style={lblInline}>
              <span>عرض:</span>
              <NumericInput
                min={10}
                max={25000}
                value={Math.round(entity.width)}
                onChange={(val) => onUpdate({ width: val })}
                style={{ ...miniInput, width: 66 }}
              />
            </label>
            <label style={lblInline}>
              <span>عمق/ارتفاع:</span>
              <NumericInput
                min={10}
                max={25000}
                value={Math.round(entity.height)}
                onChange={(val) => onUpdate({ height: val })}
                style={{ ...miniInput, width: 66 }}
              />
            </label>
          </>
        )}

        {entity.type === 'circle' && (
          <>
            <label style={lblInline}>
              <span>قطر ⌀:</span>
              <NumericInput
                min={CAD_MIN_RADIUS_MM * 2}
                max={10000}
                allowDecimal
                value={Number(((entity.r || CAD_MIN_RADIUS_MM) * 2).toFixed(2))}
                onChange={(val) => onUpdate({ r: Math.max(CAD_MIN_RADIUS_MM, val / 2) })}
                style={{ ...miniInput, width: 64 }}
              />
            </label>
            <label style={lblInline}>
              <span>مرکز X:</span>
              <NumericInput
                min={-50000}
                max={50000}
                allowDecimal
                allowNegative
                value={Number((entity.cx ?? 0).toFixed(1))}
                onChange={(val) => onUpdate({ cx: val })}
                style={{ ...miniInput, width: 68 }}
              />
            </label>
            <label style={lblInline}>
              <span>مرکز Y:</span>
              <NumericInput
                min={-50000}
                max={50000}
                allowDecimal
                allowNegative
                value={Number((entity.cy ?? 0).toFixed(1))}
                onChange={(val) => onUpdate({ cy: val })}
                style={{ ...miniInput, width: 68 }}
              />
            </label>
          </>
        )}

        {isCncFeatureLayer && (
          <label style={lblInline}>
            <span>عمق CNC (mm):</span>
            <NumericInput
              min={0.5}
              max={50}
              step={0.5}
              allowDecimal
              value={entity.depthMm ?? (entity.layer === 'DRILL_35' ? 12.5 : entity.layer === 'CUTOUT' ? 18 : 8)}
              onChange={(val) => onUpdate({ depthMm: val })}
              style={{ ...miniInput, width: 58 }}
            />
          </label>
        )}

        {entity.layer === 'GROOVE' && (
          <label style={lblInline}>
            <span>عرض شیار:</span>
            <NumericInput
              min={1}
              max={40}
              step={0.5}
              allowDecimal
              value={entity.grooveWidthMm ?? 4}
              onChange={(val) => onUpdate({ grooveWidthMm: val })}
              style={{ ...miniInput, width: 54 }}
            />
          </label>
        )}

        {(entity.type === 'line' || entity.type === 'wall') && (
          <>
            <label style={lblInline}>
              <span>طول (mm):</span>
              <NumericInput
                min={1}
                max={50000}
                allowDecimal
                value={Number((metrics.lengthMm || 0).toFixed(1))}
                onChange={(val) => {
                  const dx = (entity.x2 ?? 0) - (entity.x1 ?? 0);
                  const dy = (entity.y2 ?? 0) - (entity.y1 ?? 0);
                  const rad = dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
                  onUpdate({
                    x2: Number(((entity.x1 ?? 0) + val * Math.cos(rad)).toFixed(2)),
                    y2: Number(((entity.y1 ?? 0) + val * Math.sin(rad)).toFixed(2)),
                  });
                }}
                style={{ ...miniInput, width: 70 }}
              />
            </label>
            <label style={lblInline}>
              <span>زاویه (°):</span>
              <NumericInput
                min={-360}
                max={360}
                allowDecimal
                allowNegative
                value={Number((metrics.angleDeg || 0).toFixed(1))}
                onChange={(val) => {
                  const len = Math.max(1, Math.hypot((entity.x2 ?? 0) - (entity.x1 ?? 0), (entity.y2 ?? 0) - (entity.y1 ?? 0)));
                  const rad = (val * Math.PI) / 180;
                  onUpdate({
                    x2: Number(((entity.x1 ?? 0) + len * Math.cos(rad)).toFixed(2)),
                    y2: Number(((entity.y1 ?? 0) - len * Math.sin(rad)).toFixed(2)),
                  });
                }}
                style={{ ...miniInput, width: 60 }}
              />
            </label>
            {entity.type === 'wall' && (
              <label style={lblInline}>
                <span>ضخامت (mm):</span>
                <NumericInput
                  min={10}
                  max={1000}
                  value={Math.round(entity.thicknessMm ?? WALL_THICKNESS_MM)}
                  onChange={(val) => onUpdate({ thicknessMm: val })}
                  style={{ ...miniInput, width: 58 }}
                />
              </label>
            )}
          </>
        )}

        {entity.type === 'dim' && (
          <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--t-text-soft)' }} dir="ltr">
            L = {metrics.lengthMm}mm | {metrics.angleDeg}°
          </span>
        )}

        <label style={lblInline}>
          <span>لایه:</span>
          <select value={entity.layer || 'OUTLINE'} onChange={(e) => onUpdate({ layer: e.target.value })} style={miniSelect}>
            {Object.values(CAD_LAYERS).map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </label>

        {/* پیش‌نمایش زنده مسیر تولید قطعه (به‌روزرسانی آنی با شیار/سوراخ/پاکت CNC) */}
        {syncedPart && liveRoute.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            {liveRoute.map((st, idx) => {
              const col = STATION_COLORS[st.category] || STATION_COLORS[st.id] || '#38bdf8';
              return (
                <React.Fragment key={`${st.id}_${idx}`}>
                  <span
                    style={{
                      fontSize: 9.5,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: `${col}22`,
                      color: col,
                      border: `1px solid ${col}55`,
                      fontWeight: 700,
                    }}
                  >
                    {st.code}
                  </span>
                  {idx < liveRoute.length - 1 && <span style={{ fontSize: 9, color: 'var(--t-text-faint)' }}>←</span>}
                </React.Fragment>
              );
            })}
            {syncedPart.hasCNC && syncedPart.cncReasons?.length > 0 ? (
              <span style={{ fontSize: 9.5, color: '#c4b5fd', fontWeight: 700 }}>
                ({syncedPart.cncReasons.join('، ')})
              </span>
            ) : (
              <span style={{ fontSize: 9.5, color: '#34d399', fontWeight: 600 }}>بدون CNC</span>
            )}
          </div>
        )}
      </div>

      {isConvertible && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <select value={unitKind} onChange={(e) => setUnitKind(e.target.value)} style={miniSelect}>
            <option value="base_standard">زمینی استاندارد</option>
            <option value="base_drawers">زمینی کشو</option>
            <option value="wall_standard">هوایی دیواری</option>
            <option value="tall_oven">قدی / فر</option>
            <option value="coffee_bar">کافی‌بار</option>
            <option value="island">جزیره</option>
          </select>
          <button
            type="button"
            onClick={() => onConvertToUnit(entity.id, unitKind)}
            style={{ ...bridgeBtnStyle, background: 'var(--t-accent)' }}
            title="تبدیل این ترسیم به یونیت واقعی سه‌بعدی در چیدمان آشپزخانه"
          >
            <Box size={13} />
            <span>تبدیل به یونیت ۳D</span>
          </button>
          <button
            type="button"
            onClick={() => onSendToNesting([entity.id])}
            style={{ ...bridgeBtnStyle, background: '#16a34a' }}
            title="ارسال مستقیم این قطعه به بهینه‌ساز چیدمان ورق (Nesting)"
          >
            <Scissors size={13} />
            <span>ارسال به برش</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete([entity.id])}
            style={{ ...bridgeBtnStyle, background: 'rgba(239,68,68,0.16)', color: '#ef4444', border: '1px solid #ef4444' }}
            title="حذف"
          >
            <Trash2 size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * خط فرمان پایینی سبک AutoCAD (Command Line + OSNAP/Ortho/Grid + مختصات زنده)
 */
export function CadCommandDock({
  activeTool,
  activeLayer = 'OUTLINE',
  onSelectLayer,
  cursorSnap,
  cmdFeedback,
  liveInputBuf = '',
  osnapEnabled,
  orthoEnabled,
  gridSnapEnabled,
  gridStepMm = 10,
  onToggleOsnap,
  onToggleOrtho,
  onToggleGrid,
  onCycleGridStep,
  onSelectRuler,
  onExecuteCommandText,
  inputRef,
}) {
  const [text, setText] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onExecuteCommandText?.(text);
    setText('');
  };

  return (
    <div
      className="studio-command-dock"
      dir="rtl"
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '6px 8px',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flex: '1 1 240px',
          minWidth: 200,
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        <Terminal size={13} color="var(--t-accent)" style={{ flexShrink: 0 }} />
        <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--t-accent)', flexShrink: 0, whiteSpace: 'nowrap' }}>
          فرمان
        </span>
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="خط فرمان" dir="ltr" placeholder="@800,560"
          style={cmdInputStyle}
        />
        <button type="submit" style={cmdRunBtn}>اجرا</button>
      </form>

      {onSelectLayer && (
        <select
          aria-label="لایهٔ فعال"
          className="studio-layer-select"
          value={activeLayer}
          onChange={(e) => onSelectLayer(e.target.value)}
          style={layerSelectStyle}
        >
          {Object.values(CAD_LAYERS).map((layer) => <option value={layer.id} key={layer.id}>{layer.label}</option>)}
        </select>
      )}

      {liveInputBuf && (
        <span
          role="status"
          dir="ltr"
          style={{
            fontSize: 11,
            fontWeight: 800,
            fontFamily: 'monospace',
            padding: '2px 8px',
            borderRadius: 5,
            background: 'var(--t-accent)',
            color: '#fff',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {liveInputBuf} mm ↵
        </span>
      )}

      {cmdFeedback && (
        <span role="status" className="studio-cmd-feedback" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {cmdFeedback}
        </span>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, flexWrap: 'wrap', maxWidth: '100%' }}>
        <button
          type="button"
          onClick={onToggleOsnap}
          style={{
            ...statusBtn,
            background: osnapEnabled ? 'rgba(16,185,129,0.18)' : 'transparent',
            color: osnapEnabled ? '#10b981' : 'var(--t-text-mute)',
            borderColor: osnapEnabled ? '#10b981' : 'var(--t-border)',
          }}
          title="قفل نقطه‌چسبان به انتها، میانه، مرکز و تقاطع (OSNAP — کلید F3)"
        >
          OSNAP
        </button>
        <button
          type="button"
          onClick={onToggleOrtho}
          style={{
            ...statusBtn,
            background: orthoEnabled ? 'rgba(2,132,199,0.18)' : 'transparent',
            color: orthoEnabled ? 'var(--t-accent)' : 'var(--t-text-mute)',
            borderColor: orthoEnabled ? 'var(--t-accent)' : 'var(--t-border)',
          }}
          title="قفل خط عمود/افقی ۹۰ درجه (ORTHO — کلید F8)"
        >
          ORTHO
        </button>
        {onSelectRuler && (
          <button
            type="button"
            onClick={onSelectRuler}
            aria-pressed={activeTool === 'dim'}
            style={{
              ...statusBtn,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              background: activeTool === 'dim' ? 'rgba(217,119,6,0.22)' : 'transparent',
              color: activeTool === 'dim' ? '#d97706' : 'var(--t-text-soft)',
              borderColor: activeTool === 'dim' ? '#d97706' : 'var(--t-border)',
            }}
            title="خط‌کش دقیق زیر ۵۰ میلی‌متر بدون قفل شبکه (کلید D)"
          >
            <Ruler size={12} />
            <span>خط‌کش (D)</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleGrid}
          style={{
            ...statusBtn,
            background: gridSnapEnabled ? 'rgba(217,119,6,0.18)' : 'transparent',
            color: gridSnapEnabled ? 'var(--t-warning)' : 'var(--t-text-mute)',
            borderColor: gridSnapEnabled ? 'var(--t-warning)' : 'var(--t-border)',
          }}
          title="اسنپ روی شبکه میلی‌متری (GRID — کلید F9)"
        >
          GRID
        </button>
        {onCycleGridStep && (
          <button
            type="button"
            onClick={onCycleGridStep}
            style={{
              ...statusBtn,
              background: 'var(--t-bg-deep)',
              color: 'var(--t-text-soft)',
              borderColor: 'var(--t-border-strong)',
              fontVariantNumeric: 'tabular-nums',
            }}
            title="تغییر گام شبکه (۱ → ۱۰ → ۵۰ میلی‌متر)"
          >
            گام: {gridStepMm}mm
          </button>
        )}
        <span style={coordPill} className="studio-coords" dir="ltr">
          {cursorSnap ? `X:${Number(cursorSnap.x.toFixed(2))} Y:${Number(cursorSnap.y.toFixed(2))}` : 'X:0 Y:0'} | {activeTool.toUpperCase()}
        </span>
      </div>
    </div>
  );
}

const toolRailStyle = {
  width: 68,
  background: 'var(--t-bg-panel)',
  borderLeft: '1px solid var(--t-border)',
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 28px)',
  alignContent: 'start',
  justifyContent: 'center',
  padding: '6px 4px',
  gap: 3,
  overflowY: 'auto',
  overflowX: 'hidden',
  flexShrink: 0,
  boxSizing: 'border-box',
};

const railBtnStyle = {
  width: 28,
  height: 28,
  flexShrink: 0,
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: 'var(--t-text-soft)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const railDividerStyle = {
  gridColumn: '1 / -1',
  width: '100%',
  height: 1,
  background: 'var(--t-border)',
  margin: '2px 0',
};

const inspectorBarStyle = {
  padding: '6px 12px',
  background: 'var(--t-bg-panel)',
  borderTop: '1px solid var(--t-border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
};

const typeTag = {
  fontSize: 10,
  fontWeight: 800,
  padding: '2px 7px',
  borderRadius: 4,
  background: 'var(--t-accent)',
  color: '#fff',
  fontFamily: 'monospace',
};

const lblInline = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  fontSize: 11,
  color: 'var(--t-text-mute)',
};

const miniInput = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontVariantNumeric: 'tabular-nums',
};

const miniSelect = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11,
};

const bridgeBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 10px',
  borderRadius: 6,
  border: 'none',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const cmdInputStyle = {
  flex: '1 1 80px',
  minWidth: 0,
  width: '100%',
  boxSizing: 'border-box',
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11.5,
  fontFamily: 'monospace, Tahoma, sans-serif',
};

const cmdRunBtn = {
  flexShrink: 0,
  whiteSpace: 'nowrap',
  padding: '4px 10px',
  borderRadius: 6,
  border: 'none',
  background: 'var(--t-accent)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const layerSelectStyle = {
  flex: '0 1 165px',
  minWidth: 110,
  maxWidth: 185,
  boxSizing: 'border-box',
};

const statusBtn = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border)',
  fontSize: 10,
  fontWeight: 800,
  fontFamily: 'monospace',
  cursor: 'pointer',
  flexShrink: 0,
};

const coordPill = {
  fontSize: 10.5,
  fontFamily: 'monospace',
  padding: '3px 8px',
  borderRadius: 5,
  background: 'var(--t-bg-deep)',
  border: '1px solid var(--t-border)',
  color: 'var(--t-text-soft)',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
};
