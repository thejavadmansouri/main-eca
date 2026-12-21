'use client';

import * as React from 'react';
import {
  compactMiterValue,
  normalizeMiterValue,
  type MiterOptionValue,
  type NormalizedMiterConfig,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';

export interface MiterQuickPreset {
  id: string;
  labelFa: string;
  value: MiterOptionValue;
}

/**
 * Index 0 MUST stay `'none'` and index 1 MUST stay `'45_all'`
 * to preserve existing keyboard shortcut order (`ArrowDown` -> `Enter`).
 */
export const MITER_QUICK_PRESETS: readonly MiterQuickPreset[] = [
  { id: 'none', labelFa: 'ندارد (۹۰°)', value: 'none' },
  { id: '45_all', labelFa: 'دور تا دور رو (۴ لبه ۴۵°)', value: '45_all' },
  {
    id: 'back_all',
    labelFa: 'دور تا دور پشت (۴ لبه ۴۵°)',
    value: { back: { L1: true, L2: true, W1: true, W2: true } },
  },
  {
    id: 'both_all',
    labelFa: 'دور تا دور پشت و رو (۸ لبه)',
    value: {
      front: { L1: true, L2: true, W1: true, W2: true },
      back: { L1: true, L2: true, W1: true, W2: true },
    },
  },
  { id: 'front_2', labelFa: '۲ طول رو (چپ و راست)', value: '2' },
  {
    id: 'back_2',
    labelFa: '۲ طول پشت (چپ و راست)',
    value: { back: { L1: true, L2: true } },
  },
];

export function formatMiterSummary(val: unknown): {
  text: string;
  shortText: string;
  active: boolean;
  frontCount: number;
  backCount: number;
  normalized: NormalizedMiterConfig;
} {
  const n = normalizeMiterValue(val);
  const edgeLabels: readonly [keyof NormalizedMiterConfig['front'], string][] = [
    ['W1', 'بالا'],
    ['W2', 'پایین'],
    ['L1', 'چپ'],
    ['L2', 'راست'],
  ];
  const fList = edgeLabels.filter(([k]) => n.front[k]).map(([, lbl]) => lbl);
  const bList = edgeLabels.filter(([k]) => n.back[k]).map(([, lbl]) => lbl);
  const frontCount = fList.length;
  const backCount = bList.length;
  const active = frontCount > 0 || backCount > 0;

  if (!active) {
    return {
      text: 'بدون فارسی‌بر (۹۰°)',
      shortText: 'ندارد',
      active: false,
      frontCount: 0,
      backCount: 0,
      normalized: n,
    };
  }

  const fmtSideShort = (sideFa: string, count: number, list: string[]) => {
    if (count === 4) return `${sideFa}: ۴لبه`;
    if (count === 2 && list.includes('چپ') && list.includes('راست')) return `${sideFa}: ۲طول`;
    if (count === 2 && list.includes('بالا') && list.includes('پایین')) return `${sideFa}: ۲عرض`;
    return `${sideFa}: ${list.join('،')}`;
  };

  if (frontCount > 0 && backCount === 0) {
    const label = fmtSideShort('رو', frontCount, fList);
    return {
      text: `فارسی‌بر ${label}`,
      shortText: frontCount === 4 ? 'رو: ۴لبه' : label,
      active: true,
      frontCount,
      backCount,
      normalized: n,
    };
  }

  if (backCount > 0 && frontCount === 0) {
    const label = fmtSideShort('پشت', backCount, bList);
    return {
      text: `فارسی‌بر ${label}`,
      shortText: backCount === 4 ? 'پشت: ۴لبه' : label,
      active: true,
      frontCount,
      backCount,
      normalized: n,
    };
  }

  return {
    text: `فارسی‌بر ${fmtSideShort('رو', frontCount, fList)} · ${fmtSideShort('پشت', backCount, bList)}`,
    shortText: `رو${frontCount}·پشت${backCount}`,
    active: true,
    frontCount,
    backCount,
    normalized: n,
  };
}

export function MiterMiniBadge({
  value,
  className,
}: {
  value: unknown;
  className?: string;
}): React.JSX.Element {
  const n = normalizeMiterValue(value);
  const f = n.front;
  const b = n.back;
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect
        x="2"
        y="2"
        width="12"
        height="12"
        rx="1"
        fill="#1e2025"
        stroke="#525866"
        strokeWidth="1"
      />
      {/* Front miter edges (amber solid) */}
      {f.W1 && <line x1="2" y1="2" x2="14" y2="2" stroke="#f59e0b" strokeWidth="2.2" />}
      {f.W2 && <line x1="2" y1="14" x2="14" y2="14" stroke="#f59e0b" strokeWidth="2.2" />}
      {f.L1 && <line x1="2" y1="2" x2="2" y2="14" stroke="#f59e0b" strokeWidth="2.2" />}
      {f.L2 && <line x1="14" y1="2" x2="14" y2="14" stroke="#f59e0b" strokeWidth="2.2" />}
      {/* Back miter edges (sky dashed inner) */}
      {b.W1 && (
        <line x1="4" y1="4.2" x2="12" y2="4.2" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="2 1" />
      )}
      {b.W2 && (
        <line x1="4" y1="11.8" x2="12" y2="11.8" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="2 1" />
      )}
      {b.L1 && (
        <line x1="4.2" y1="4" x2="4.2" y2="12" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="2 1" />
      )}
      {b.L2 && (
        <line x1="11.8" y1="4" x2="11.8" y2="12" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="2 1" />
      )}
    </svg>
  );
}

export interface MiterDualSidePickerProps {
  value: unknown;
  onChange: (next: MiterOptionValue) => void;
  showPresets?: boolean;
  highlightIdx?: number;
  onHoverPreset?: (idx: number) => void;
  onSelectPreset?: (idx: number) => void;
  compact?: boolean;
  className?: string;
}

type SideKey = 'front' | 'back';
type EdgeKey = 'L1' | 'L2' | 'W1' | 'W2';

export function MiterDualSidePicker({
  value,
  onChange,
  showPresets = false,
  highlightIdx = -1,
  onHoverPreset,
  onSelectPreset,
  compact = false,
  className,
}: MiterDualSidePickerProps): React.JSX.Element {
  const normalized = React.useMemo(() => normalizeMiterValue(value), [value]);

  const toggleEdge = (side: SideKey, edge: EdgeKey) => {
    const next: NormalizedMiterConfig = {
      front: { ...normalized.front },
      back: { ...normalized.back },
    };
    next[side][edge] = !next[side][edge];
    onChange(compactMiterValue(next));
  };

  const setSideAll = (side: SideKey, enabled: boolean) => {
    const next: NormalizedMiterConfig = {
      front: { ...normalized.front },
      back: { ...normalized.back },
    };
    next[side] = { L1: enabled, L2: enabled, W1: enabled, W2: enabled };
    onChange(compactMiterValue(next));
  };

  const renderFaceSchematic = (side: SideKey) => {
    const isFront = side === 'front';
    const edges = normalized[side];
    const activeCount = Number(edges.L1) + Number(edges.L2) + Number(edges.W1) + Number(edges.W2);
    const allOn = activeCount === 4;

    const accentBtn = isFront
      ? 'border-amber-500/80 bg-amber-500/25 text-amber-200'
      : 'border-sky-400/80 bg-sky-500/25 text-sky-200';
    const idleBtn = 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:border-[#5b606e] hover:text-white';
    const bevelStroke = isFront ? '#f59e0b' : '#38bdf8';
    const bevelFill = isFront ? 'rgba(245, 158, 11, 0.30)' : 'rgba(56, 189, 248, 0.25)';

    return (
      <div
        data-testid={`miter-schematic-${side}`}
        className="flex flex-1 flex-col items-center gap-1 rounded-[3px] border border-[#33363e] bg-[#18191c] p-1.5"
      >
        <div className="flex w-full items-center justify-between gap-1 px-0.5 text-[10px]">
          <span className={cn('font-semibold', isFront ? 'text-amber-300' : 'text-sky-300')}>
            {isFront ? 'رو (نمای کار)' : 'پشت (پشت کار)'}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid={`miter-${side}-toggle-all`}
              onClick={() => setSideAll(side, !allOn)}
              className={cn(
                'rounded-[2px] border px-1 py-px text-[9px] transition-colors',
                allOn
                  ? 'border-[#4a4d55] bg-[#2d3038] text-[#fca5a5] hover:bg-[#3a2628]'
                  : isFront
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/25'
                    : 'border-sky-400/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/25',
              )}
            >
              {allOn ? 'پاک' : 'همه'}
            </button>
          </div>
        </div>

        {/* Top Edge W1 */}
        <button
          type="button"
          data-testid={`miter-${side}-W1`}
          aria-pressed={edges.W1}
          title={`فارسی‌بر ${isFront ? 'رو' : 'پشت'} — بالا (W1)`}
          onClick={() => toggleEdge(side, 'W1')}
          className={cn(
            'h-5 w-full max-w-[116px] rounded-[2px] border font-mono text-[9.5px] transition-colors',
            edges.W1 ? accentBtn : idleBtn,
          )}
        >
          بالا {edges.W1 ? '۴۵°' : '۹۰°'}
        </button>

        {/* Middle Row: Right (L2) - Center SVG - Left (L1) in RTL */}
        <div className="flex w-full items-center justify-center gap-1">
          <button
            type="button"
            data-testid={`miter-${side}-L2`}
            aria-pressed={edges.L2}
            title={`فارسی‌بر ${isFront ? 'رو' : 'پشت'} — راست (L2)`}
            onClick={() => toggleEdge(side, 'L2')}
            className={cn(
              'flex h-12 w-9 shrink-0 flex-col items-center justify-center rounded-[2px] border font-mono text-[9px] leading-tight transition-colors',
              edges.L2 ? accentBtn : idleBtn,
            )}
          >
            <span>راست</span>
            <span>{edges.L2 ? '۴۵°' : '۹۰°'}</span>
          </button>

          <svg
            viewBox="0 0 60 48"
            className="h-12 w-14 shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#212226]"
            aria-hidden="true"
          >
            <rect x="4" y="4" width="52" height="40" fill="#282b33" stroke="#4a4d55" strokeWidth="1" />
            {edges.W1 && (
              <polygon
                points="4,4 56,4 48,12 12,12"
                fill={bevelFill}
                stroke={bevelStroke}
                strokeWidth="1"
                strokeDasharray={isFront ? undefined : '3 1.5'}
              />
            )}
            {edges.W2 && (
              <polygon
                points="4,44 56,44 48,36 12,36"
                fill={bevelFill}
                stroke={bevelStroke}
                strokeWidth="1"
                strokeDasharray={isFront ? undefined : '3 1.5'}
              />
            )}
            {/* Visually left side in LTR SVG coordinate = L1 */}
            {edges.L1 && (
              <polygon
                points="4,4 12,12 12,36 4,44"
                fill={bevelFill}
                stroke={bevelStroke}
                strokeWidth="1"
                strokeDasharray={isFront ? undefined : '3 1.5'}
              />
            )}
            {/* Visually right side in LTR SVG coordinate = L2 */}
            {edges.L2 && (
              <polygon
                points="56,4 48,12 48,36 56,44"
                fill={bevelFill}
                stroke={bevelStroke}
                strokeWidth="1"
                strokeDasharray={isFront ? undefined : '3 1.5'}
              />
            )}
            <text
              x="30"
              y="27"
              textAnchor="middle"
              fontSize="9"
              fontWeight="600"
              fill={isFront ? '#fcd34d' : '#7dd3fc'}
            >
              {activeCount > 0 ? `${activeCount}×45°` : '90°'}
            </text>
          </svg>

          <button
            type="button"
            data-testid={`miter-${side}-L1`}
            aria-pressed={edges.L1}
            title={`فارسی‌بر ${isFront ? 'رو' : 'پشت'} — چپ (L1)`}
            onClick={() => toggleEdge(side, 'L1')}
            className={cn(
              'flex h-12 w-9 shrink-0 flex-col items-center justify-center rounded-[2px] border font-mono text-[9px] leading-tight transition-colors',
              edges.L1 ? accentBtn : idleBtn,
            )}
          >
            <span>چپ</span>
            <span>{edges.L1 ? '۴۵°' : '۹۰°'}</span>
          </button>
        </div>

        {/* Bottom Edge W2 */}
        <button
          type="button"
          data-testid={`miter-${side}-W2`}
          aria-pressed={edges.W2}
          title={`فارسی‌بر ${isFront ? 'رو' : 'پشت'} — پایین (W2)`}
          onClick={() => toggleEdge(side, 'W2')}
          className={cn(
            'h-5 w-full max-w-[116px] rounded-[2px] border font-mono text-[9.5px] transition-colors',
            edges.W2 ? accentBtn : idleBtn,
          )}
        >
          پایین {edges.W2 ? '۴۵°' : '۹۰°'}
        </button>
      </div>
    );
  };

  return (
    <div className={cn('space-y-2', className)} dir="rtl">
      {showPresets && (
        <div className="space-y-0.5">
          {MITER_QUICK_PRESETS.map((preset, idx) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`grid-opt-miter-preset-${idx}`}
              onMouseEnter={() => onHoverPreset?.(idx)}
              onClick={() => {
                if (onSelectPreset) onSelectPreset(idx);
                else onChange(preset.value);
              }}
              className={cn(
                'flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-right text-[10.5px] transition-colors',
                idx === highlightIdx
                  ? 'bg-[#114c86] text-white ring-1 ring-[#2f7fe0]'
                  : 'bg-[#1c1e22] text-[#e1e3e8] hover:bg-[#303237]',
              )}
            >
              <kbd className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#18191c] font-mono text-[9.5px] text-[#b2b5bd]">
                {idx + 1}
              </kbd>
              <span className="truncate">{preset.labelFa}</span>
            </button>
          ))}
        </div>
      )}

      <div className={cn('grid gap-1.5', compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
        {renderFaceSchematic('front')}
        {renderFaceSchematic('back')}
      </div>
    </div>
  );
}
