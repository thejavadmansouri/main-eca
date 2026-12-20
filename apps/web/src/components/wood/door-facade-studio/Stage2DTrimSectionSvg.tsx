'use client';

import * as React from 'react';
import {
  solveLinearTrim,
  TRIM_BODY_PROFILES,
  type CompiledStudioRow,
  type SolvedLinearTrimResult,
  type StudioRow,
  type TrimCrossSectionPart2D,
} from '@warehouse-os/wood-engine';
import type { StudioDisplayUnit } from './studio-store';

function formatDimValue(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') return (Math.round((mm / 10) * 100) / 100).toString();
  return (Math.round(mm * 10) / 10).toString();
}
function unitShortLabel(unit: StudioDisplayUnit): string {
  return unit === 'cm' ? 'cm' : 'mm';
}

export interface Stage2DTrimSectionSvgProps {
  row: StudioRow;
  compiledRow?: CompiledStudioRow | null;
  displayUnit?: 'mm' | 'cm';
}

const ROLE_STYLE: Record<
  TrimCrossSectionPart2D['role'],
  { fill: string; stroke: string; dash?: string; badge: string }
> = {
  VISIBLE_FACADE: {
    fill: 'rgba(217, 158, 92, 0.38)',
    stroke: '#f59e0b',
    badge: 'قطعه نمایان',
  },
  LAMINATION_CORE: {
    fill: 'rgba(180, 102, 48, 0.30)',
    stroke: '#fb923c',
    dash: '4 2',
    badge: 'لایه مغز دوبل',
  },
  HIDDEN_SUBSTRUCTURE: {
    fill: 'rgba(148, 163, 184, 0.25)',
    stroke: '#94a3b8',
    dash: '3 2',
    badge: 'پشت‌کار / زیرساخت',
  },
  LINER: {
    fill: 'rgba(56, 189, 248, 0.45)',
    stroke: '#38bdf8',
    badge: 'کانال لاینر نوری',
  },
};

const CATEGORY_FA: Record<string, string> = {
  CROWN: 'تاج (Crown Molding)',
  PLINTH: 'پاخور (Plinth / Toe-Kick)',
  UNDER_LIGHT_STRIP: 'زیرچراغی تریشه‌ای',
  UNDER_LIGHT_COVER: 'زیرچراغی کفی‌پوش لاینردار',
};

const ROUTE_MODE_FA: Record<SolvedLinearTrimResult['routeMode'], string> = {
  STANDARD_SINGLE_PART: 'ساخت تک‌مرحله‌ای استاندارد',
  SEPARATE_BEFORE_COATING: 'برش/CNC و وکیوم مجزا پیش از ASSM',
  ASSEMBLED_BEFORE_PAINT: 'مونتاژ/بتونه پیش از رنگ پلی‌اورتان',
};

export function Stage2DTrimSectionSvg({
  row,
  compiledRow,
  displayUnit = 'mm',
}: Stage2DTrimSectionSvgProps): React.JSX.Element {
  const solved = React.useMemo<SolvedLinearTrimResult>(() => {
    if (compiledRow?.linearTrim) return compiledRow.linearTrim;
    return solveLinearTrim(row.spec as Record<string, unknown>);
  }, [compiledRow, row.spec]);

  const sec = solved.crossSection2D;
  const allPts = [
    ...sec.parts.flatMap(p => p.polygon),
    { xMm: sec.unitGhostRect.xMm, yMm: sec.unitGhostRect.yMm },
    {
      xMm: sec.unitGhostRect.xMm + sec.unitGhostRect.widthMm,
      yMm: sec.unitGhostRect.yMm + sec.unitGhostRect.heightMm,
    },
  ];
  const minX = Math.min(...allPts.map(p => p.xMm), -140);
  const maxX = Math.max(...allPts.map(p => p.xMm), 80);
  const minY = Math.min(...allPts.map(p => p.yMm), -140);
  const maxY = Math.max(...allPts.map(p => p.yMm), 140);

  const pad = 42;
  const vbW = Math.max(180, maxX - minX + pad * 2);
  const vbH = Math.max(160, maxY - minY + pad * 2);
  const mapX = (xMm: number) => xMm - minX + pad;
  // Flip +Y upward into SVG +Y downward
  const mapY = (yMm: number) => maxY - yMm + pad;

  const ghost = sec.unitGhostRect;
  const gx = mapX(ghost.xMm);
  const gy = mapY(ghost.yMm + ghost.heightMm);
  const refLineX = mapX(0);

  const profileLabel =
    TRIM_BODY_PROFILES[solved.spec.mainBody.profile]?.labelFa ?? solved.spec.mainBody.profile;

  return (
    <div
      dir="rtl"
      data-testid="stage2d-trim-section-svg"
      className="flex h-full flex-col gap-2 rounded border border-[#3a3d45] bg-[#16181d] p-2.5 text-[11px] text-[#e5e7eb]"
    >
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2e3139] pb-1.5">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-amber-300">
            مقطع زنده {CATEGORY_FA[solved.spec.trimCategory] ?? solved.spec.trimCategory}
          </span>
          <span className="rounded border border-[#3a3d45] bg-[#22252c] px-1.5 py-0.5 text-[10px] text-[#c4c9d4]">
            طرح: {profileLabel}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            data-testid="trim-section-route-badge"
            className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-200"
          >
            {ROUTE_MODE_FA[solved.routeMode]}
          </span>
          <span
            data-testid="trim-section-web-badge"
            className="rounded border border-[#454a54] bg-[#22252c] px-1.5 py-0.5 font-mono text-[#d1d5db]"
          >
            گوشت باقی‌مانده: {solved.summary.remainingWebMm} mm
          </span>
        </div>
      </div>

      {/* Live 2D CAD Cross-Section SVG */}
      <div className="min-h-[220px] flex-1 overflow-hidden rounded border border-[#2a2d34] bg-[#111317]">
        <svg
          role="img"
          aria-label="نمای مقطع دو‌بعدی تاج، پاخور یا زیرچراغی کنار یونیت کابینت"
          viewBox={`0 0 ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
          className="h-full w-full"
          preserveAspectRatio="xMidYMid meet"
        >
          {/* Reference front face of cabinet unit X = 0 */}
          <line
            x1={refLineX}
            y1={pad / 2}
            x2={refLineX}
            y2={vbH - pad / 2}
            stroke="#4b5563"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          <text
            x={refLineX + 4}
            y={pad / 2 + 8}
            fill="#9ca3af"
            fontSize="8.5"
          >
            لبه یونیت (X=0)
          </text>

          {/* Cabinet unit ghost rectangle */}
          <rect
            data-testid="trim-sec-unit-ghost"
            x={gx}
            y={gy}
            width={ghost.widthMm}
            height={ghost.heightMm}
            fill="rgba(100, 116, 139, 0.14)"
            stroke="#64748b"
            strokeDasharray="5 3"
            strokeWidth={1.2}
          />
          <text
            x={gx + ghost.widthMm / 2}
            y={gy + ghost.heightMm / 2}
            fill="#94a3b8"
            fontSize="10"
            textAnchor="middle"
          >
            بدنه یونیت کابینت
          </text>

          {/* Section parts */}
          {sec.parts.map(part => {
            const st = ROLE_STYLE[part.role];
            const ptsStr = part.polygon
              .map(pt => `${mapX(pt.xMm).toFixed(2)},${mapY(pt.yMm).toFixed(2)}`)
              .join(' ');
            const cx =
              part.polygon.reduce((s, p) => s + mapX(p.xMm), 0) / Math.max(1, part.polygon.length);
            const cy =
              part.polygon.reduce((s, p) => s + mapY(p.yMm), 0) / Math.max(1, part.polygon.length);
            return (
              <g key={part.partKey} data-testid={`trim-sec-part-${part.partKey}`}>
                <polygon
                  points={ptsStr}
                  fill={st.fill}
                  stroke={st.stroke}
                  strokeWidth={1.6}
                  strokeDasharray={st.dash}
                />
                <circle cx={cx} cy={cy} r={1.8} fill={st.stroke} />
              </g>
            );
          })}

          {/* Overall Face Height Dimension Callout */}
          <g data-testid="trim-sec-overall-height-dim">
            <text
              x={vbW - pad + 4}
              y={vbH / 2}
              fill="#fbbf24"
              fontSize="10"
              fontWeight="bold"
              textAnchor="start"
            >
              ارتفاع نما: {formatDimValue(solved.overallFaceHeightMm, displayUnit)} {unitShortLabel(displayUnit)}
            </text>
            {solved.spec.trimCategory === 'CROWN' && (
              <text
                x={vbW - pad + 4}
                y={vbH / 2 + 13}
                fill="#9ca3af"
                fontSize="8.5"
                textAnchor="start"
              >
                برش بدنه: {formatDimValue(solved.bodyCutHeightMm, displayUnit)} {unitShortLabel(displayUnit)} · آفست:{' '}
                {solved.spec.setbackFromUnitFrontMm >= 0
                  ? `+${solved.spec.setbackFromUnitFrontMm}`
                  : solved.spec.setbackFromUnitFrontMm}
                mm
              </text>
            )}
          </g>
        </svg>
      </div>

      {/* Bottom Sticks, Area & Consumables Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2e3139] bg-[#1e2128] px-2.5 py-1.5 text-[10.5px]">
        <div className="flex flex-wrap items-center gap-1.5" data-testid="trim-section-sticks-summary">
          <span className="text-[#9ca3af]">شاخه‌بندی:</span>
          {solved.sticks.map(st => (
            <span
              key={st.stickKey}
              className="rounded border border-[#3a3d45] bg-[#15171c] px-1.5 py-0.5 font-mono text-[#e5e7eb]"
            >
              {st.quantity > 1 ? `${st.quantity}×` : ''}
              {st.finishedLengthMm}mm
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span data-testid="trim-section-area-summary" className="text-emerald-300">
            مساحت ورق: {solved.summary.totalRawSheetAreaSqM} m²
          </span>
          {solved.consumables.map(cons => (
            <span
              key={cons.id}
              data-testid={`trim-section-consumable-${cons.kind}`}
              className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-200"
            >
              {cons.labelFa}: {cons.linearMeters} m
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
