import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Eye, EyeOff, Layers } from 'lucide-react';
import { generateProductionRoute, STATION_COLORS } from '../utils/workflowGenerator';

const ROLE_COLORS = {
  door: '#a78bfa',
  drawer_front: '#38bdf8',
  back_panel: '#94a3b8',
  shelf: '#34d399',
  countertop: '#fbbf24',
  filler: '#fb923c',
  wood_blocking: '#f59e0b',
  carcass: '#60a5fa',
};

function arcSvgPath(cx, cy, r, startDeg = 0, endDeg = 360) {
  let s = startDeg;
  let e = endDeg;
  while (e <= s) e += 360;
  const span = e - s;
  if (span >= 359.5) {
    return `M ${cx - r} ${-cy} A ${r} ${r} 0 1 0 ${cx + r} ${-cy} A ${r} ${r} 0 1 0 ${cx - r} ${-cy}`;
  }
  const rad0 = (s * Math.PI) / 180;
  const rad1 = (e * Math.PI) / 180;
  const x0 = cx + r * Math.cos(rad0);
  const y0 = -(cy + r * Math.sin(rad0));
  const x1 = cx + r * Math.cos(rad1);
  const y1 = -(cy + r * Math.sin(rad1));
  const large = span > 180 ? 1 : 0;
  // چون محور Y در SVG برعکس مختصات CAD است، sweepFlag=0 پاد‌ساعتگرد CAD می‌شود
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} 0 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function computeArrangedParts(parts) {
  const gap = 80;
  const maxRowW = 2400;
  let cx = 0;
  let cy = 0;
  let rowH = 0;
  const placedList = [];
  for (const p of parts) {
    const w = Math.max(40, Number(p.width) || 300);
    const h = Math.max(40, Number(p.length) || 300);
    if (cx > 0 && cx + w > maxRowW) {
      cx = 0;
      cy += rowH + gap;
      rowH = 0;
    }
    placedList.push({ part: p, ox: cx, oy: cy, w, h });
    cx += w + gap;
    rowH = Math.max(rowH, h);
  }
  return placedList;
}

/**
 * نمایشگر تعاملی نقشه واردشده (CAD Blueprint Viewer)
 * نمایش کامل خطوط، قوس‌ها، سوراخ‌ها، شیارها، متون فنی و قطعات استخراج‌شده با قابلیت زوم/پن و انتخاب دوسویه
 */
export function DxfBlueprintViewer({
  rawDrawing,
  parts = [],
  assemblies = [],
  selectedPartId = null,
  onSelectPart,
  height = 380,
}) {
  const islands = useMemo(() => rawDrawing?.islands || [], [rawDrawing]);
  const [islandIdx, setIslandIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showTexts, setShowTexts] = useState(true);
  const [showLayersBar, setShowLayersBar] = useState(false);
  const [hiddenLayers, setHiddenLayers] = useState(() => new Set());
  const dragRef = useRef(null);

  const safeIsland = islands[islandIdx] || islands[0] || null;

  // حالت چیدمان شبکه‌ای برای حالت BOM یا فایل‌های SVG/OBJ که مختصات پلان واحد ندارند
  const arrangedParts = useMemo(() => {
    const useRawWorld = Boolean(safeIsland && parts.some((p) => p.worldBounds));
    if (useRawWorld) return null;
    if (!parts.length) return [];
    return computeArrangedParts(parts);
  }, [safeIsland, parts]);

  const viewBox = useMemo(() => {
    if (arrangedParts && arrangedParts.length > 0) {
      let maxX = 400;
      let maxY = 400;
      arrangedParts.forEach((ap) => {
        maxX = Math.max(maxX, ap.ox + ap.w);
        maxY = Math.max(maxY, ap.oy + ap.h);
      });
      const pad = Math.max(maxX, maxY) * 0.06;
      const w = (maxX + pad * 2) / zoom;
      const h = (maxY + pad * 2) / zoom;
      const x = -pad + pan.x + (maxX + pad * 2 - w) / 2;
      const y = -pad + pan.y + (maxY + pad * 2 - h) / 2;
      return { x, y, w, h, strokeBase: Math.max(maxX, maxY) * 0.0022, isYFlipped: false };
    }

    if (!safeIsland) {
      return { x: 0, y: 0, w: 1000, h: 600, strokeBase: 2, isYFlipped: true };
    }

    const b = safeIsland.bounds;
    const bw = Math.max(200, b.maxX - b.minX);
    const bh = Math.max(200, b.maxY - b.minY);
    const pad = Math.max(bw, bh) * 0.08;
    const fullW = bw + pad * 2;
    const fullH = bh + pad * 2;
    const w = fullW / zoom;
    const h = fullH / zoom;
    const centerX = (b.minX + b.maxX) / 2 + pan.x;
    const centerY = -((b.minY + b.maxY) / 2) + pan.y;
    return {
      x: centerX - w / 2,
      y: centerY - h / 2,
      w,
      h,
      strokeBase: Math.max(bw, bh) * 0.002,
      isYFlipped: true,
    };
  }, [arrangedParts, safeIsland, zoom, pan]);

  const islandLayers = useMemo(() => {
    if (!safeIsland) return [];
    return [...new Set(safeIsland.entities.map((e) => e.layer || '0'))];
  }, [safeIsland]);

  const islandParts = useMemo(() => {
    if (!safeIsland || arrangedParts) return [];
    const b = safeIsland.bounds;
    return parts.filter(
      (p) =>
        p.worldBounds &&
        p.worldBounds.maxX >= b.minX - 50 &&
        p.worldBounds.minX <= b.maxX + 50 &&
        p.worldBounds.maxY >= b.minY - 50 &&
        p.worldBounds.minY <= b.maxY + 50
    );
  }, [safeIsland, arrangedParts, parts]);

  const selectedPart = useMemo(() => parts.find((p) => p.id === selectedPartId) || null, [parts, selectedPartId]);
  const selectedRoute = useMemo(
    () => (selectedPart ? generateProductionRoute(selectedPart).filter((s) => s.active) : []),
    [selectedPart]
  );

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const toggleLayer = (layer) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    setZoom((z) => Math.min(24, Math.max(0.4, z * factor)));
  };

  const handleMouseDown = (e) => {
    dragRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
  };
  const handleMouseMove = (e) => {
    if (!dragRef.current) return;
    const dxPx = e.clientX - dragRef.current.sx;
    const dyPx = e.clientY - dragRef.current.sy;
    const scale = viewBox.w / 900;
    setPan({
      x: dragRef.current.px - dxPx * scale,
      y: dragRef.current.py - dyPx * scale,
    });
  };
  const stopDrag = () => {
    dragRef.current = null;
  };

  if (!safeIsland && (!arrangedParts || !arrangedParts.length)) return null;

  return (
    <div style={wrap}>
      {/* نوار بالای نمایشگر نقشه */}
      <div style={topBar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>
            پیش‌نمایش کامل نقشه واردشده
          </span>
          {!arrangedParts && islands.length > 1 && (
            <div style={{ display: 'flex', gap: 4 }}>
              {islands.map((isl, idx) => (
                <button
                  key={isl.id}
                  type="button"
                  onClick={() => { setIslandIdx(idx); resetView(); }}
                  style={{
                    ...miniBtn,
                    background: islandIdx === idx ? '#7c3aed' : '#1e293b',
                    color: islandIdx === idx ? '#fff' : '#cbd5e1',
                  }}
                >
                  {isl.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {!arrangedParts && (
            <>
              <button
                type="button"
                onClick={() => setShowTexts((v) => !v)}
                style={{ ...miniBtn, background: showTexts ? '#0f172a' : '#1e293b' }}
                title="نمایش/مخفی متون نقشه"
              >
                {showTexts ? <Eye size={13} /> : <EyeOff size={13} />} متون
              </button>
              <button
                type="button"
                onClick={() => setShowLayersBar((v) => !v)}
                style={{ ...miniBtn, background: showLayersBar ? '#0f172a' : '#1e293b' }}
                title="فیلتر لایه‌های DXF"
              >
                <Layers size={13} /> لایه‌ها ({islandLayers.length})
              </button>
            </>
          )}
          <button type="button" onClick={() => setZoom((z) => Math.min(24, z * 1.3))} style={iconMiniBtn} title="بزرگ‌نمایی">
            <ZoomIn size={13} />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.4, z * 0.77))} style={iconMiniBtn} title="کوچک‌نمایی">
            <ZoomOut size={13} />
          </button>
          <button type="button" onClick={resetView} style={iconMiniBtn} title="نمای کامل">
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* نوار فیلتر لایه‌های DXF */}
      {showLayersBar && !arrangedParts && (
        <div style={layersRow}>
          {islandLayers.map((layer) => {
            const hidden = hiddenLayers.has(layer);
            return (
              <button
                key={layer}
                type="button"
                onClick={() => toggleLayer(layer)}
                style={{
                  ...miniBtn,
                  fontSize: 10.5,
                  opacity: hidden ? 0.45 : 1,
                  textDecoration: hidden ? 'line-through' : 'none',
                }}
              >
                {layer}
              </button>
            );
          })}
        </div>
      )}

      {/* بوم برداری نقشه CAD */}
      <div
        style={{ position: 'relative', height, background: '#070d19', cursor: 'grab', userSelect: 'none' }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {/* حالت ۱: رندر کامل همه موجودیت‌های DXF (خطوط، قوس‌ها، دایره‌ها، پلی‌لاین‌ها، متون) + هایلایت قطعات */}
          {!arrangedParts && safeIsland && (
            <g>
              {safeIsland.entities.map((e, idx) => {
                if (hiddenLayers.has(e.layer || '0')) return null;
                if (e.type === 'line') {
                  return (
                    <line
                      key={`l_${idx}`}
                      x1={e.x1}
                      y1={-e.y1}
                      x2={e.x2}
                      y2={-e.y2}
                      stroke="#64748b"
                      strokeOpacity={0.75}
                      strokeWidth={viewBox.strokeBase}
                    />
                  );
                }
                if (e.type === 'poly') {
                  const pts = e.vertices.map((v) => `${v.x},${-v.y}`).join(' ');
                  return e.closed ? (
                    <polygon
                      key={`p_${idx}`}
                      points={pts}
                      fill="none"
                      stroke="#94a3b8"
                      strokeOpacity={0.8}
                      strokeWidth={viewBox.strokeBase * 1.1}
                    />
                  ) : (
                    <polyline
                      key={`p_${idx}`}
                      points={pts}
                      fill="none"
                      stroke="#94a3b8"
                      strokeOpacity={0.8}
                      strokeWidth={viewBox.strokeBase}
                    />
                  );
                }
                if (e.type === 'circle') {
                  const isHinge = e.r >= 14 && e.r <= 21;
                  return (
                    <circle
                      key={`c_${idx}`}
                      cx={e.cx}
                      cy={-e.cy}
                      r={e.r}
                      fill={isHinge ? 'rgba(34,197,94,0.22)' : 'none'}
                      stroke={isHinge ? '#4ade80' : '#38bdf8'}
                      strokeWidth={viewBox.strokeBase * 1.2}
                    />
                  );
                }
                if (e.type === 'arc') {
                  return (
                    <path
                      key={`a_${idx}`}
                      d={arcSvgPath(e.cx, e.cy, e.r, e.startAngle, e.endAngle)}
                      fill="none"
                      stroke="#f472b6"
                      strokeOpacity={0.75}
                      strokeWidth={viewBox.strokeBase}
                    />
                  );
                }
                if (e.type === 'text' && showTexts) {
                  return (
                    <text
                      key={`t_${idx}`}
                      x={e.x}
                      y={-e.y}
                      fill="#e2e8f0"
                      fillOpacity={0.85}
                      fontSize={Math.max(8, viewBox.strokeBase * 8.5)}
                      fontFamily="sans-serif"
                    >
                      {e.text}
                    </text>
                  );
                }
                return null;
              })}

              {/* قاب و برچسب یونیت‌های تشخیص‌داده‌شده روی نقشه اتوکد */}
              {(assemblies || [])
                .filter(
                  (a) =>
                    a.worldBounds &&
                    a.worldBounds.maxX >= safeIsland.bounds.minX - 50 &&
                    a.worldBounds.minX <= safeIsland.bounds.maxX + 50 &&
                    a.worldBounds.maxY >= safeIsland.bounds.minY - 50 &&
                    a.worldBounds.minY <= safeIsland.bounds.maxY + 50,
                )
                .map((asm) => {
                  const ab = asm.worldBounds;
                  const uw = ab.maxX - ab.minX;
                  const uh = ab.maxY - ab.minY;
                  return (
                    <g key={`asm_box_${asm.id}`} pointerEvents="none">
                      <rect
                        x={ab.minX - 8}
                        y={-ab.maxY - 8}
                        width={uw + 16}
                        height={uh + 16}
                        rx={8}
                        fill="none"
                        stroke="#f59e0b"
                        strokeDasharray={`${viewBox.strokeBase * 6} ${viewBox.strokeBase * 4}`}
                        strokeWidth={viewBox.strokeBase * 1.9}
                      />
                      <text
                        x={ab.minX + uw / 2}
                        y={-ab.maxY - viewBox.strokeBase * 7}
                        textAnchor="middle"
                        fill="#fde047"
                        fontSize={Math.max(11, viewBox.strokeBase * 9)}
                        fontWeight="700"
                        fontFamily="Vazirmatn, sans-serif"
                      >
                        {asm.title}
                      </text>
                    </g>
                  );
                })}

              {/* روکش رنگی قطعات تشخیص‌داده‌شده (قابل کلیک و انتخاب دوسویه) */}
              {islandParts.map((p) => {
                const color = ROLE_COLORS[p.role] || '#60a5fa';
                const isSel = p.id === selectedPartId;
                const b = p.worldBounds;
                const pts = p.contour?.length >= 3
                  ? p.contour.map((pt) => `${b.minX + pt.x},${-(b.minY + pt.y)}`).join(' ')
                  : `${b.minX},${-b.minY} ${b.maxX},${-b.minY} ${b.maxX},${-b.maxY} ${b.minX},${-b.maxY}`;
                return (
                  <polygon
                    key={`part_${p.id}`}
                    points={pts}
                    fill={color}
                    fillOpacity={isSel ? 0.42 : 0.16}
                    stroke={isSel ? '#ffffff' : color}
                    strokeWidth={isSel ? viewBox.strokeBase * 3 : viewBox.strokeBase * 1.5}
                    style={{ cursor: 'pointer' }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onSelectPart?.(p);
                    }}
                  />
                );
              })}
            </g>
          )}

          {/* حالت ۲: چیدمان مهندسی ریزقطعات BOM / SVG روی ورق باز */}
          {arrangedParts && arrangedParts.map(({ part, ox, oy, w, h }) => {
            const color = ROLE_COLORS[part.role] || '#60a5fa';
            const isSel = part.id === selectedPartId;
            return (
              <g
                key={`ap_${part.id}`}
                transform={`translate(${ox}, ${oy})`}
                style={{ cursor: 'pointer' }}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectPart?.(part);
                }}
              >
                {part.contour?.length >= 3 ? (
                  <polygon
                    points={part.contour.map((pt) => `${pt.x},${h - pt.y}`).join(' ')}
                    fill={color}
                    fillOpacity={isSel ? 0.36 : 0.18}
                    stroke={isSel ? '#fff' : color}
                    strokeWidth={isSel ? viewBox.strokeBase * 2.5 : viewBox.strokeBase * 1.4}
                  />
                ) : (
                  <rect
                    x={0}
                    y={0}
                    width={w}
                    height={h}
                    rx={4}
                    fill={color}
                    fillOpacity={isSel ? 0.36 : 0.18}
                    stroke={isSel ? '#fff' : color}
                    strokeWidth={isSel ? viewBox.strokeBase * 2.5 : viewBox.strokeBase * 1.4}
                  />
                )}
                {(part.grooves || []).map((g, gi) => (
                  <polyline
                    key={`gr_${gi}`}
                    points={(g.path || []).map((pt) => `${pt.x},${h - pt.y}`).join(' ')}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth={viewBox.strokeBase * 1.6}
                  />
                ))}
                {(part.holes || []).map((hole, hi) => (
                  <circle
                    key={`hl_${hi}`}
                    cx={hole.x}
                    cy={h - hole.y}
                    r={(hole.d || 10) / 2}
                    fill="rgba(74,222,128,0.28)"
                    stroke="#4ade80"
                    strokeWidth={viewBox.strokeBase}
                  />
                ))}
                <text
                  x={w / 2}
                  y={h / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#f8fafc"
                  fontSize={Math.max(11, Math.min(w, h) * 0.085)}
                  fontFamily="sans-serif"
                >
                  {`${Math.round(part.length)}×${Math.round(part.width)}`}
                </text>
                <text
                  x={w / 2}
                  y={h + viewBox.strokeBase * 11}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize={Math.max(10, viewBox.strokeBase * 7.5)}
                  fontFamily="sans-serif"
                >
                  {(part.name || '').slice(0, 24)}
                </text>
              </g>
            );
          })}
        </svg>

        {/* کارت شناور مشخصات قطعه انتخاب‌شده روی نقشه */}
        {selectedPart && (
          <div style={hudCard} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: 12, color: '#fff', marginBottom: 3 }}>
              {selectedPart.name}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 5 }} dir="ltr">
              {selectedPart.length} × {selectedPart.width} × {selectedPart.thickness} mm
              {selectedPart.layer ? ` • Layer: ${selectedPart.layer}` : ''}
            </div>
            {selectedPart.parentUnitTitle && (
              <div style={{ fontSize: 11, color: '#38bdf8', marginBottom: 5 }}>
                از یونیت: <strong>{selectedPart.parentUnitTitle}</strong>
              </div>
            )}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {selectedRoute.map((st, idx) => {
                const col = STATION_COLORS[st.category] || STATION_COLORS[st.id] || '#38bdf8';
                return (
                  <span
                    key={`${st.id}_${idx}`}
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: `${col}22`,
                      color: col,
                      border: `1px solid ${col}44`,
                    }}
                  >
                    {st.code}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const wrap = {
  margin: '10px 18px 0',
  borderRadius: 10,
  overflow: 'hidden',
  border: '1px solid var(--t-border-strong)',
  background: '#0b1220',
};
const topBar = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 12px',
  background: '#0f172a',
  borderBottom: '1px solid #1e293b',
  gap: 8,
  flexWrap: 'wrap',
};
const layersRow = {
  display: 'flex',
  gap: 4,
  flexWrap: 'wrap',
  padding: '6px 12px',
  background: '#0b1220',
  borderBottom: '1px solid #1e293b',
};
const miniBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  border: '1px solid #334155',
  background: '#1e293b',
  color: '#cbd5e1',
  borderRadius: 6,
  padding: '3px 8px',
  fontSize: 11,
  cursor: 'pointer',
};
const iconMiniBtn = {
  ...miniBtn,
  padding: '4px 6px',
};
const hudCard = {
  position: 'absolute',
  bottom: 10,
  right: 10,
  background: 'rgba(15,23,42,0.92)',
  border: '1px solid rgba(148,163,184,0.35)',
  borderRadius: 8,
  padding: '8px 11px',
  maxWidth: 340,
  backdropFilter: 'blur(6px)',
};

export default DxfBlueprintViewer;
