'use client';

import * as React from 'react';
import type {
  CncCrossSectionMetrics,
  CompiledStudioRow,
  CurveDevelopmentSnapshot,
  StudioProjectDefaults,
  StudioRow,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import {
  resolveRowDoublingVisuals,
  resolveRowOrFaceMiterVisuals,
} from './catalog-model-canvas';
import type { StudioDisplayUnit } from './studio-store';

export interface Stage2DCncSectionSvgProps {
  compiledRow: CompiledStudioRow | null;
  row?: StudioRow | null;
  projectDefaults?: StudioProjectDefaults;
  activeFaceId: string | null;
  displayUnit: StudioDisplayUnit;
  className?: string;
}

function fmtUnit(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm} cm`;
  }
  const rounded = Math.round(mm * 100) / 100;
  return `${rounded} mm`;
}

export function Stage2DCncSectionSvg({
  compiledRow,
  row,
  projectDefaults,
  activeFaceId,
  displayUnit,
  className,
}: Stage2DCncSectionSvgProps): React.JSX.Element {
  const metrics = compiledRow?.cncCrossSectionMetrics ?? [];
  const [selectedIdx, setSelectedIdx] = React.useState(0);

  const activeMetric: CncCrossSectionMetrics | null = React.useMemo(() => {
    if (metrics.length === 0) return null;
    if (activeFaceId) {
      const matched = metrics.find(m => m.faceId === activeFaceId);
      if (matched) return matched;
    }
    return metrics[selectedIdx] ?? metrics[0] ?? null;
  }, [metrics, activeFaceId, selectedIdx]);

  const kerfPlan: CurveDevelopmentSnapshot['kerf'] | undefined =
    compiledRow?.curveDevelopments?.[0]?.kerf;

  if (!compiledRow || !activeMetric) {
    return (
      <div
        data-testid="stage2d-cnc-section-empty"
        className={cn(
          'flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-[#3a3d45] bg-[#1c1e22] p-6 text-center text-xs text-[#9ca3af]',
          className,
        )}
      >
        <p className="font-medium text-[#f3f4f6]">متریک مقطع ضخامت CNC برای این ردیف موجود نیست.</p>
        <p className="mt-1 text-[11px] text-[#b4bac5]">
          ردیف‌های درب/نما، ستون چندوجهی و قوس کرف ۱۶+۳ مقطع ضخامت خود را از موتور مهندسی دریافت می‌کنند.
        </p>
      </div>
    );
  }

  const effectiveThicknessMm = activeMetric.measuredThicknessMm ?? activeMetric.nominalThicknessMm;
  const boardH = Math.max(8, effectiveThicknessMm);
  const svgW = 560;
  const svgH = 300;
  const boardX = 90;
  const boardW = 240;
  const maxBoardPx = 130;
  const pxPerMm = maxBoardPx / Math.max(boardH, activeMetric.slotWidthMm, 16);
  const boardPxH = boardH * pxPerMm;
  const boardY = (svgH - boardPxH) / 2;

  const groovePx = Math.min(boardPxH, Math.max(0, activeMetric.frontGrooveDepthMm * pxPerMm));
  const cupPx = Math.min(boardPxH, Math.max(0, activeMetric.hingeCupDepthMm * pxPerMm));

  const hasWebBlock =
    activeMetric.remainingWebMm <= 0 ||
    compiledRow.dfmIssues.some(
      i =>
        i.code === 'HINGE_GROOVE_INTERFERENCE' &&
        i.severity === 'BLOCKED' &&
        (!i.anchor.partId || i.anchor.partId === activeMetric.partId),
    );
  const hasWebWarn =
    !hasWebBlock &&
    compiledRow.dfmIssues.some(
      i =>
        i.code === 'HINGE_GROOVE_INTERFERENCE' &&
        i.severity === 'WARNING' &&
        (!i.anchor.partId || i.anchor.partId === activeMetric.partId),
    );

  const webColor = hasWebBlock ? '#fb7185' : hasWebWarn ? '#fbbf24' : '#34d399';
  const webBg = hasWebBlock ? '#4c0519' : hasWebWarn ? '#451a03' : '#064e3b';

  // Slot gauge positioned to the right of the board cross-section
  const slotX = 385;
  const slotW = 70;
  const slotPxH = activeMetric.slotWidthMm * pxPerMm;
  const slotY = (svgH - slotPxH) / 2;

  return (
    <div data-testid="stage2d-cnc-section" className={cn('space-y-2', className)}>
      {metrics.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" dir="rtl">
          <span className="text-[11px] font-medium text-slate-600">انتخاب قطعه / وجه:</span>
          {metrics.map((m, idx) => (
            <button
              key={m.partId}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={cn(
                'rounded border px-2 py-0.5 text-[11px] transition-colors',
                activeMetric.partId === m.partId
                  ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              )}
            >
              {m.faceId ?? `قطعه ${idx + 1}`}
            </button>
          ))}
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full rounded border border-[#3a3d45] bg-[#1c1e22]"
        role="img"
        aria-label="CNC Thickness Cross-Section"
      >
        <defs>
          <pattern id="cncBoardHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#4b5563" strokeWidth="1.5" />
          </pattern>
        </defs>

        {/* Title */}
        <text x={20} y={24} fontSize={12} fontWeight={700} fill="#f3f4f6">
          مقطع ضخامت CNC ({activeMetric.faceId ?? 'پانل'})
        </text>
        <text x={20} y={40} fontSize={10} fill="#c4c9d4">
          ضخامت اسمی: {fmtUnit(activeMetric.nominalThicknessMm, displayUnit)} |{' '}
          {activeMetric.measuredThicknessMm !== null
            ? `ضخامت کولیس: ${fmtUnit(activeMetric.measuredThicknessMm, displayUnit)}`
            : 'کولیس: اندازه‌گیری‌نشده (NOMINAL)'}
        </text>

        {/* Board body (with 45° chamfered miter bevel edges when active) */}
        {(() => {
          const matchingBom = compiledRow.bomItems.find(
            b => b.partId === activeMetric.partId || b.faceId === activeMetric.faceId,
          );
          const miterVis = row
            ? resolveRowOrFaceMiterVisuals(row, activeMetric.faceId ?? matchingBom?.faceId, projectDefaults)
            : {
                enabled: Boolean(matchingBom?.hasMiter45),
                left: true,
                right: true,
                top: false,
                bottom: false,
                front: { left: true, right: true, top: false, bottom: false },
                back: { left: false, right: false, top: false, bottom: false },
              };
          const hasMiter = row ? miterVis.enabled : Boolean(matchingBom?.hasMiter45);
          if (!hasMiter) {
            return (
              <>
                <rect
                  x={boardX}
                  y={boardY}
                  width={boardW}
                  height={boardPxH}
                  fill="#2c2f36"
                  stroke="#cbd5e1"
                  strokeWidth={1.8}
                  rx={2}
                />
                <rect
                  x={boardX}
                  y={boardY}
                  width={boardW}
                  height={boardPxH}
                  fill="url(#cncBoardHatch)"
                  opacity={0.45}
                />
              </>
            );
          }
          const frontLeft = miterVis.front.left || miterVis.front.top;
          const frontRight = miterVis.front.right || miterVis.front.bottom;
          const backLeft = miterVis.back.left || miterVis.back.top;
          const backRight = miterVis.back.right || miterVis.back.bottom;
          const bevTopLeft = frontLeft ? boardPxH * 0.48 : 0;
          const bevTopRight = frontRight ? boardPxH * 0.48 : 0;
          const bevBotLeft = backLeft ? boardPxH * 0.48 : 0;
          const bevBotRight = backRight ? boardPxH * 0.48 : 0;
          const midY = boardY + boardPxH / 2;
          const polyPts = [
            `${boardX + bevTopLeft},${boardY}`,
            `${boardX + boardW - bevTopRight},${boardY}`,
            `${boardX + boardW},${midY}`,
            `${boardX + boardW - bevBotRight},${boardY + boardPxH}`,
            `${boardX + bevBotLeft},${boardY + boardPxH}`,
            `${boardX},${midY}`,
          ].join(' ');
          return (
            <g data-testid="cnc-miter-bevel-profile">
              <polygon
                points={polyPts}
                fill="#2c2f36"
                stroke="#f59e0b"
                strokeWidth={2}
              />
              <polygon points={polyPts} fill="url(#cncBoardHatch)" opacity={0.45} />
              {bevTopLeft > 0 && (
                <line
                  x1={boardX}
                  y1={midY}
                  x2={boardX + bevTopLeft}
                  y2={boardY}
                  stroke="#fbbf24"
                  strokeWidth={2.4}
                />
              )}
              {bevTopRight > 0 && (
                <line
                  x1={boardX + boardW}
                  y1={midY}
                  x2={boardX + boardW - bevTopRight}
                  y2={boardY}
                  stroke="#fbbf24"
                  strokeWidth={2.4}
                />
              )}
              {bevBotLeft > 0 && (
                <line
                  x1={boardX}
                  y1={midY}
                  x2={boardX + bevBotLeft}
                  y2={boardY + boardPxH}
                  stroke="#38bdf8"
                  strokeWidth={2.4}
                  strokeDasharray="4 2"
                />
              )}
              {bevBotRight > 0 && (
                <line
                  x1={boardX + boardW}
                  y1={midY}
                  x2={boardX + boardW - bevBotRight}
                  y2={boardY + boardPxH}
                  stroke="#38bdf8"
                  strokeWidth={2.4}
                  strokeDasharray="4 2"
                />
              )}
              <text
                x={boardX + boardW / 2}
                y={boardY - 8}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={backLeft || backRight ? '#7dd3fc' : '#fbbf24'}
              >
                {(frontLeft || frontRight) && (backLeft || backRight)
                  ? 'فارسی‌بر ۴۵° پشت و رو فعال'
                  : backLeft || backRight
                    ? 'فارسی‌بر ۴۵° پشت فعال'
                    : 'فارسی‌بر ۴۵° لبه فعال'}
              </text>
            </g>
          );
        })()}

        {/* Doubling / Tripling Sub-Layers stacked beneath the board */}
        {(() => {
          const dbl = row ? resolveRowDoublingVisuals(row, projectDefaults) : null;
          if (!dbl || dbl.mode === 'NONE') return null;

          if (dbl.mode === 'FULL_LAMINATION') {
            let curY = boardY + boardPxH;
            return (
              <g data-testid="cnc-doubling-layers">
                {dbl.defaultLayerThicknessesMm.map((tMm, idx) => {
                  const h = Math.max(12, Math.min(26, tMm * 0.85));
                  const y = curY;
                  curY += h;
                  const isTriple = idx >= 1;
                  return (
                    <g key={`dbl-full-${idx}`}>
                      <rect
                        x={boardX}
                        y={y}
                        width={boardW}
                        height={h}
                        fill={isTriple ? 'rgba(139, 92, 246, 0.35)' : 'rgba(16, 185, 129, 0.32)'}
                        stroke={isTriple ? '#a78bfa' : '#10b981'}
                        strokeWidth={1.4}
                      />
                      <text
                        x={boardX + boardW / 2}
                        y={y + h / 2 + 3.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={600}
                        fill="#f8fafc"
                      >
                        لایه {idx + 2} (سرتاسری): {tMm}mm
                      </text>
                    </g>
                  );
                })}
                <text
                  x={boardX + boardW / 2}
                  y={curY + 13}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={700}
                  fill="#6ee7b7"
                >
                  ضخامت نهایی: {[dbl.baseThicknessMm, ...dbl.defaultLayerThicknessesMm].join(' + ')} = {dbl.maxEffectiveThicknessMm}mm
                </text>
              </g>
            );
          }

          if (dbl.activeEdgeKeys.length === 0) return null;
          const renderStripStack = (side: 'left' | 'right', edgeKey: 'L1' | 'L2') => {
            const edge = dbl.edges[edgeKey];
            if (!edge.enabled) return null;
            const stripPxW = Math.min(boardW * 0.34, Math.max(36, edge.depthMm * 0.55));
            const sx = side === 'left' ? boardX : boardX + boardW - stripPxW;
            let curY = boardY + boardPxH;
            return edge.layerThicknessesMm.map((tMm, idx) => {
              const h = Math.max(11, Math.min(24, tMm * 0.8));
              const y = curY;
              curY += h;
              const isTriple = idx >= 1;
              return (
                <g key={`dbl-${edgeKey}-${idx}`}>
                  <rect
                    x={sx}
                    y={y}
                    width={stripPxW}
                    height={h}
                    fill={isTriple ? 'rgba(139, 92, 246, 0.35)' : 'rgba(16, 185, 129, 0.32)'}
                    stroke={isTriple ? '#a78bfa' : '#10b981'}
                    strokeWidth={1.3}
                  />
                  <text
                    x={sx + stripPxW / 2}
                    y={y + h / 2 + 3}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight={600}
                    fill="#f8fafc"
                  >
                    L{idx + 2}: {tMm}mm ({edge.depthMm})
                  </text>
                </g>
              );
            });
          };

          return (
            <g data-testid="cnc-doubling-layers">
              {renderStripStack('left', 'L1')}
              {renderStripStack('right', 'L2')}
            </g>
          );
        })()}

        {/* Kerf Groove Profile when present */}
        {activeMetric.kerfRemainingSkinMm !== undefined && (
          <g data-testid="cnc-kerf-profile">
            {Array.from({ length: Math.min(10, kerfPlan?.grooveCount ?? 6) }).map((_, k) => {
              const kx = boardX + 20 + k * ((boardW - 40) / Math.min(10, kerfPlan?.grooveCount ?? 6));
              const kw = Math.max(4, (kerfPlan?.kerfWidthMm ?? 3.2) * pxPerMm * 0.8);
              const kDepth = Math.min(boardPxH - 2, groovePx > 0 ? groovePx : (boardH - activeMetric.kerfRemainingSkinMm!) * pxPerMm);
              return (
                <rect
                  key={k}
                  x={kx}
                  y={boardY}
                  width={kw}
                  height={kDepth}
                  fill="#fed7aa"
                  stroke="#ea580c"
                  strokeWidth={1}
                />
              );
            })}
            <line
              x1={boardX}
              y1={boardY + boardPxH - activeMetric.kerfRemainingSkinMm * pxPerMm}
              x2={boardX + boardW}
              y2={boardY + boardPxH - activeMetric.kerfRemainingSkinMm * pxPerMm}
              stroke="#ea580c"
              strokeDasharray="4 2"
              strokeWidth={1.2}
            />
            <text
              x={boardX + boardW / 2}
              y={boardY + boardPxH + 16}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              fill="#c2410c"
            >
              پوسته باقیمانده کرف: {fmtUnit(activeMetric.kerfRemainingSkinMm, displayUnit)}
              {kerfPlan ? ` (${kerfPlan.grooveCount} شیار، گام ${kerfPlan.groovePitchMm.toFixed(1)}mm)` : ''}
            </text>
          </g>
        )}

        {/* Front CNC Groove (non-kerf or combined) */}
        {activeMetric.frontGrooveDepthMm > 0 && activeMetric.kerfRemainingSkinMm === undefined && (
          <g data-testid="cnc-front-groove">
            <rect
              x={boardX + 60}
              y={boardY}
              width={120}
              height={groovePx}
              fill="#312e81"
              stroke="#818cf8"
              strokeWidth={1.4}
            />
            <text
              x={boardX + 120}
              y={boardY - 8}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              fill="#a5b4fc"
            >
              شیار CNC رو: {fmtUnit(activeMetric.frontGrooveDepthMm, displayUnit)}
            </text>
          </g>
        )}

        {/* Back Hinge Cup */}
        {activeMetric.hingeCupDepthMm > 0 && (
          <g data-testid="cnc-back-hinge-cup">
            <rect
              x={boardX + 80}
              y={boardY + boardPxH - cupPx}
              width={80}
              height={cupPx}
              fill="#3d414a"
              stroke="#e5e7eb"
              strokeWidth={1.4}
            />
            <text
              x={boardX + 120}
              y={boardY + boardPxH + 16}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              fill="#e5e7eb"
            >
              گازور پشت: {fmtUnit(activeMetric.hingeCupDepthMm, displayUnit)}
            </text>
          </g>
        )}

        {/* Remaining Web band between front groove & back hinge cup */}
        {(activeMetric.frontGrooveDepthMm > 0 || activeMetric.hingeCupDepthMm > 0) &&
          activeMetric.kerfRemainingSkinMm === undefined && (
            <g data-testid="cnc-remaining-web">
              {activeMetric.remainingWebMm > 0 ? (
                <rect
                  x={boardX + 82}
                  y={boardY + groovePx}
                  width={76}
                  height={Math.max(4, boardPxH - groovePx - cupPx)}
                  fill={webBg}
                  stroke={webColor}
                  strokeWidth={1.2}
                  strokeDasharray="3 2"
                />
              ) : (
                <line
                  x1={boardX + 75}
                  y1={boardY + groovePx}
                  x2={boardX + 165}
                  y2={boardY + groovePx}
                  stroke={webColor}
                  strokeWidth={2.5}
                />
              )}
              <text
                x={boardX + 120}
                y={boardY + boardPxH / 2 + 3}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={webColor}
              >
                جان باقیمانده: {fmtUnit(activeMetric.remainingWebMm, displayUnit)}
              </text>
            </g>
          )}

        {/* Left Thickness Ruler */}
        <g data-testid="cnc-thickness-ruler">
          <line x1={boardX - 24} y1={boardY} x2={boardX - 24} y2={boardY + boardPxH} stroke="#e5e7eb" strokeWidth={1.2} />
          <line x1={boardX - 30} y1={boardY} x2={boardX - 18} y2={boardY} stroke="#e5e7eb" strokeWidth={1.2} />
          <line x1={boardX - 30} y1={boardY + boardPxH} x2={boardX - 18} y2={boardY + boardPxH} stroke="#e5e7eb" strokeWidth={1.2} />
          <text
            x={boardX - 34}
            y={boardY + boardPxH / 2 + 3}
            textAnchor="end"
            fontSize={10}
            fontWeight={600}
            fill="#f3f4f6"
          >
            {fmtUnit(effectiveThicknessMm, displayUnit)}
          </text>
        </g>

        {/* CNC Slot Width Coupling Gauge */}
        <g data-testid="cnc-slot-width-gauge">
          <path
            d={`M ${slotX} ${slotY - 22} H ${slotX + slotW} V ${slotY + slotPxH + 22} H ${slotX} V ${slotY + slotPxH} H ${slotX + 42} V ${slotY} H ${slotX} Z`}
            fill="#2c2f36"
            stroke="#9ca3af"
            strokeWidth={1.4}
          />
          <line x1={slotX + 82} y1={slotY} x2={slotX + 82} y2={slotY + slotPxH} stroke="#38bdf8" strokeWidth={1.3} />
          <line x1={slotX + 77} y1={slotY} x2={slotX + 87} y2={slotY} stroke="#38bdf8" strokeWidth={1.3} />
          <line x1={slotX + 77} y1={slotY + slotPxH} x2={slotX + 87} y2={slotY + slotPxH} stroke="#38bdf8" strokeWidth={1.3} />
          <text x={slotX + 92} y={slotY + slotPxH / 2 - 4} fontSize={10} fontWeight={700} fill="#7dd3fc">
            عرض شیار CNC
          </text>
          <text x={slotX + 92} y={slotY + slotPxH / 2 + 10} fontSize={10} fontWeight={600} fill="#f3f4f6">
            {fmtUnit(activeMetric.slotWidthMm, displayUnit)}
          </text>
          <text x={slotX + 92} y={slotY + slotPxH / 2 + 24} fontSize={9} fill="#c4c9d4">
            لقی: +{fmtUnit(activeMetric.slotClearanceMm, displayUnit)}
          </text>
        </g>
      </svg>
    </div>
  );
}
