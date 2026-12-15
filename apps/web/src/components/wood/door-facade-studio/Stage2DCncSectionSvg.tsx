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
import { resolveRowOrFaceMiterVisuals } from './catalog-model-canvas';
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
            : { enabled: Boolean(matchingBom?.hasMiter45), left: true, right: true, top: false, bottom: false };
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
          const bevLeft = miterVis.left || miterVis.top ? boardPxH * 0.72 : 0;
          const bevRight = miterVis.right || miterVis.bottom ? boardPxH * 0.72 : 0;
          const polyPts = `${boardX},${boardY} ${boardX + boardW},${boardY} ${boardX + boardW - bevRight},${boardY + boardPxH} ${boardX + bevLeft},${boardY + boardPxH}`;
          return (
            <g data-testid="cnc-miter-bevel-profile">
              <polygon
                points={polyPts}
                fill="#2c2f36"
                stroke="#f59e0b"
                strokeWidth={2}
              />
              <polygon points={polyPts} fill="url(#cncBoardHatch)" opacity={0.45} />
              {bevLeft > 0 && (
                <line
                  x1={boardX}
                  y1={boardY}
                  x2={boardX + bevLeft}
                  y2={boardY + boardPxH}
                  stroke="#fbbf24"
                  strokeWidth={2.4}
                />
              )}
              {bevRight > 0 && (
                <line
                  x1={boardX + boardW}
                  y1={boardY}
                  x2={boardX + boardW - bevRight}
                  y2={boardY + boardPxH}
                  stroke="#fbbf24"
                  strokeWidth={2.4}
                />
              )}
              <text
                x={boardX + boardW / 2}
                y={boardY - 8}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#fbbf24"
              >
                فارسی‌بر ۴۵° لبه فعال
              </text>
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
