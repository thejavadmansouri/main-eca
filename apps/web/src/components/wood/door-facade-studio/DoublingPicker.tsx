'use client';

import * as React from 'react';
import {
  compactPanelDoublingValue,
  isPanelDoublingActive,
  normalizePanelDoublingValue,
  type NormalizedPanelDoubling,
  type PanelDoublingOptionValue,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import type { StudioDisplayUnit } from './shorthand-parser';
import { StudioNumberInput } from './StudioNumberInput';

type EdgeKey = 'W1' | 'W2' | 'L1' | 'L2';

const EDGE_LABELS_FA: Record<EdgeKey, string> = {
  W1: 'بالا',
  W2: 'پایین',
  L1: 'چپ',
  L2: 'راست',
};

const SHEET_THICKNESS_CHIPS = [8, 16, 18, 25, 32] as const;
const DEPTH_CHIPS_MM = [50, 70, 100, 150] as const;

export interface DoublingQuickPreset {
  id: string;
  labelFa: string;
  value: PanelDoublingOptionValue;
}

export function buildDoublingQuickPresets(baseThicknessMm = 16): DoublingQuickPreset[] {
  const safeBase =
    typeof baseThicknessMm === 'number' && Number.isFinite(baseThicknessMm) && baseThicknessMm > 0
      ? Math.round(baseThicknessMm * 100) / 100
      : 16;
  return [
    { id: 'none', labelFa: 'ندارد (تک‌لایه)', value: 'none' },
    {
      id: 'full_double',
      labelFa: `سرتاسری دوبل (${safeBase}+${safeBase} = ${safeBase * 2}mm)`,
      value: {
        mode: 'FULL_LAMINATION',
        layerThicknessesMm: [safeBase],
        laminationTrimOversizeMm: 5,
        useSubstructureOffcut: true,
      },
    },
    {
      id: 'full_triple',
      labelFa: `سرتاسری تریپل (${safeBase}+${safeBase}+${safeBase} = ${safeBase * 3}mm)`,
      value: {
        mode: 'FULL_LAMINATION',
        layerThicknessesMm: [safeBase, safeBase],
        laminationTrimOversizeMm: 5,
        useSubstructureOffcut: true,
      },
    },
    {
      id: 'edge_4_double',
      labelFa: '۴ طرف دوبل (۷ سانت)',
      value: {
        mode: 'EDGE_STRIP',
        defaultDepthMm: 70,
        layerThicknessesMm: [safeBase],
        cornerJoint: 'BUTT',
        edges: {
          W1: { enabled: true },
          W2: { enabled: true },
          L1: { enabled: true },
          L2: { enabled: true },
        },
        useSubstructureOffcut: true,
      },
    },
    {
      id: 'edge_4_triple',
      labelFa: '۴ طرف تریپل (۷ سانت)',
      value: {
        mode: 'EDGE_STRIP',
        defaultDepthMm: 70,
        layerThicknessesMm: [safeBase, safeBase],
        cornerJoint: 'BUTT',
        edges: {
          W1: { enabled: true },
          W2: { enabled: true },
          L1: { enabled: true },
          L2: { enabled: true },
        },
        useSubstructureOffcut: true,
      },
    },
    {
      id: 'edge_bottom_double',
      labelFa: 'فقط پایین دوبل (۷ سانت)',
      value: {
        mode: 'EDGE_STRIP',
        defaultDepthMm: 70,
        layerThicknessesMm: [safeBase],
        cornerJoint: 'BUTT',
        edges: { W2: { enabled: true } },
        useSubstructureOffcut: true,
      },
    },
  ];
}

function layerCountWordFa(totalLayers: number): string {
  if (totalLayers <= 1) return 'تک‌لایه';
  if (totalLayers === 2) return 'دوبل';
  if (totalLayers === 3) return 'تریپل';
  return `${totalLayers}لایه`;
}

export function formatDoublingSummary(
  val: unknown,
  baseThicknessMm = 16,
): {
  text: string;
  shortText: string;
  active: boolean;
  totalThicknessMm: number;
  stackText: string;
  normalized: NormalizedPanelDoubling;
} {
  const n = normalizePanelDoublingValue(val, baseThicknessMm);
  const active = isPanelDoublingActive(val);
  if (!active || n.mode === 'NONE') {
    return {
      text: 'ندارد (تک‌لایه)',
      shortText: 'ندارد',
      active: false,
      totalThicknessMm: n.baseThicknessMm,
      stackText: `${n.baseThicknessMm}`,
      normalized: n,
    };
  }

  if (n.mode === 'FULL_LAMINATION') {
    const stack = [n.baseThicknessMm, ...n.defaultLayerThicknessesMm].join('+');
    const word = layerCountWordFa(n.maxTotalLayersCount);
    return {
      text: `${word} سرتاسری ${n.maxEffectiveThicknessMm}mm (${stack})`,
      shortText: `${word} کل ${n.maxEffectiveThicknessMm}`,
      active: true,
      totalThicknessMm: n.maxEffectiveThicknessMm,
      stackText: stack,
      normalized: n,
    };
  }

  const count = n.activeEdgeKeys.length;
  const word = layerCountWordFa(n.maxTotalLayersCount);
  const firstEdge = n.activeEdgeKeys[0] ? n.edges[n.activeEdgeKeys[0]] : null;
  const hasMixedLayers =
    count > 1 &&
    n.activeEdgeKeys.some(
      k => n.edges[k].layerThicknessesMm.join(',') !== firstEdge?.layerThicknessesMm.join(','),
    );
  const depthCm = Math.round((n.defaultDepthMm / 10) * 10) / 10;
  const stack = firstEdge
    ? [n.baseThicknessMm, ...firstEdge.layerThicknessesMm].join('+')
    : String(n.baseThicknessMm);

  const shortText =
    count === 4
      ? `${word} ۴طرف ${depthCm}س`
      : count === 1 && firstEdge
        ? `${word} ${EDGE_LABELS_FA[n.activeEdgeKeys[0]!]} ${Math.round((firstEdge.depthMm / 10) * 10) / 10}س`
        : `${word}${hasMixedLayers ? '*' : ''} ${count}طرف`;

  const edgesFa = n.activeEdgeKeys.map(k => EDGE_LABELS_FA[k]).join('، ');
  const text = `${word} لبه‌ای (${edgesFa}) · حداکثر ${n.maxEffectiveThicknessMm}mm`;

  return {
    text,
    shortText,
    active: true,
    totalThicknessMm: n.maxEffectiveThicknessMm,
    stackText: stack,
    normalized: n,
  };
}

export function DoublingMiniBadge({
  value,
  baseThicknessMm = 16,
  className,
}: {
  value: unknown;
  baseThicknessMm?: number;
  className?: string;
}): React.JSX.Element {
  const n = normalizePanelDoublingValue(value, baseThicknessMm);
  const isTriplePlus = (count: number) => count >= 3;
  const colorFor = (totalLayers: number) => (isTriplePlus(totalLayers) ? '#a78bfa' : '#10b981');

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
        fill={n.mode === 'FULL_LAMINATION' ? `${colorFor(n.maxTotalLayersCount)}40` : '#1e2025'}
        stroke={n.mode === 'FULL_LAMINATION' ? colorFor(n.maxTotalLayersCount) : '#525866'}
        strokeWidth="1.2"
      />
      {n.mode === 'FULL_LAMINATION' && (
        <rect
          x="4.5"
          y="4.5"
          width="7"
          height="7"
          fill="none"
          stroke={colorFor(n.maxTotalLayersCount)}
          strokeWidth="1"
          strokeDasharray="2 1"
        />
      )}
      {n.mode === 'EDGE_STRIP' && (
        <>
          {n.edges.W1.enabled && (
            <rect x="2" y="2" width="12" height="2.8" fill={colorFor(1 + n.edges.W1.layerThicknessesMm.length)} />
          )}
          {n.edges.W2.enabled && (
            <rect x="2" y="11.2" width="12" height="2.8" fill={colorFor(1 + n.edges.W2.layerThicknessesMm.length)} />
          )}
          {n.edges.L1.enabled && (
            <rect x="2" y="2" width="2.8" height="12" fill={colorFor(1 + n.edges.L1.layerThicknessesMm.length)} />
          )}
          {n.edges.L2.enabled && (
            <rect x="11.2" y="2" width="2.8" height="12" fill={colorFor(1 + n.edges.L2.layerThicknessesMm.length)} />
          )}
        </>
      )}
    </svg>
  );
}

export interface DoublingPickerProps {
  value: unknown;
  baseThicknessMm?: number;
  displayUnit?: StudioDisplayUnit;
  onChange: (next: PanelDoublingOptionValue) => void;
  showPresets?: boolean;
  highlightIdx?: number;
  onHoverPreset?: (idx: number) => void;
  onSelectPreset?: (idx: number) => void;
  compact?: boolean;
  className?: string;
}

export function DoublingPicker({
  value,
  baseThicknessMm = 16,
  displayUnit = 'mm',
  onChange,
  showPresets = false,
  highlightIdx = -1,
  onHoverPreset,
  onSelectPreset,
  compact = false,
  className,
}: DoublingPickerProps): React.JSX.Element {
  const norm = React.useMemo(
    () => normalizePanelDoublingValue(value, baseThicknessMm),
    [value, baseThicknessMm],
  );
  const presets = React.useMemo(
    () => buildDoublingQuickPresets(baseThicknessMm),
    [baseThicknessMm],
  );
  const [selectedEdgeForEdit, setSelectedEdgeForEdit] = React.useState<EdgeKey | null>(null);

  const emitNormalized = (next: NormalizedPanelDoubling) => {
    const activeKeys =
      next.mode === 'EDGE_STRIP'
        ? (['W1', 'W2', 'L1', 'L2'] as const).filter(k => next.edges[k].enabled)
        : [];
    onChange(compactPanelDoublingValue({ ...next, activeEdgeKeys: activeKeys }));
  };

  const setMode = (nextMode: NormalizedPanelDoubling['mode']) => {
    if (nextMode === 'NONE') {
      onChange('none');
      setSelectedEdgeForEdit(null);
      return;
    }
    const baseSub =
      norm.defaultLayerThicknessesMm.length > 0
        ? norm.defaultLayerThicknessesMm
        : [norm.baseThicknessMm];
    if (nextMode === 'FULL_LAMINATION') {
      setSelectedEdgeForEdit(null);
      emitNormalized({
        ...norm,
        mode: 'FULL_LAMINATION',
        defaultLayerThicknessesMm: baseSub,
      });
      return;
    }
    const anyActive = norm.activeEdgeKeys.length > 0;
    const nextEdges = anyActive
      ? norm.edges
      : {
          ...norm.edges,
          W2: { ...norm.edges.W2, enabled: true },
        };
    emitNormalized({
      ...norm,
      mode: 'EDGE_STRIP',
      defaultLayerThicknessesMm: baseSub,
      edges: nextEdges,
    });
  };

  const setSubLayerCount = (subCount: 1 | 2 | 3, targetEdge?: EdgeKey | null) => {
    const resizeArr = (arr: number[]) => {
      const copy = [...arr];
      while (copy.length < subCount) copy.push(copy[copy.length - 1] ?? norm.baseThicknessMm);
      return copy.slice(0, subCount);
    };
    if (targetEdge) {
      const cur = norm.edges[targetEdge];
      const nextLayers = resizeArr(cur.layerThicknessesMm);
      emitNormalized({
        ...norm,
        edges: {
          ...norm.edges,
          [targetEdge]: { ...cur, layerThicknessesMm: nextLayers },
        },
      });
      return;
    }
    const prevDefaultKey = norm.defaultLayerThicknessesMm.join(',');
    const nextDefaultLayers = resizeArr(norm.defaultLayerThicknessesMm);
    const nextEdges = { ...norm.edges };
    for (const k of ['W1', 'W2', 'L1', 'L2'] as const) {
      if (nextEdges[k].layerThicknessesMm.join(',') === prevDefaultKey) {
        nextEdges[k] = { ...nextEdges[k], layerThicknessesMm: [...nextDefaultLayers] };
      }
    }
    emitNormalized({
      ...norm,
      defaultLayerThicknessesMm: nextDefaultLayers,
      edges: nextEdges,
    });
  };

  const setSubLayerThickness = (
    idx: number,
    thicknessMm: number,
    targetEdge?: EdgeKey | null,
  ) => {
    const safe = Math.max(1, Math.round(thicknessMm * 100) / 100);
    if (targetEdge) {
      const cur = norm.edges[targetEdge];
      const nextLayers = [...cur.layerThicknessesMm];
      nextLayers[idx] = safe;
      emitNormalized({
        ...norm,
        edges: {
          ...norm.edges,
          [targetEdge]: { ...cur, layerThicknessesMm: nextLayers },
        },
      });
      return;
    }
    const prevDefaultKey = norm.defaultLayerThicknessesMm.join(',');
    const nextDefaultLayers = [...norm.defaultLayerThicknessesMm];
    nextDefaultLayers[idx] = safe;
    const nextEdges = { ...norm.edges };
    for (const k of ['W1', 'W2', 'L1', 'L2'] as const) {
      if (nextEdges[k].layerThicknessesMm.join(',') === prevDefaultKey) {
        nextEdges[k] = { ...nextEdges[k], layerThicknessesMm: [...nextDefaultLayers] };
      }
    }
    emitNormalized({
      ...norm,
      defaultLayerThicknessesMm: nextDefaultLayers,
      edges: nextEdges,
    });
  };

  const toggleEdge = (edgeKey: EdgeKey) => {
    const cur = norm.edges[edgeKey];
    const nextEnabled = !cur.enabled;
    const nextEdges = {
      ...norm.edges,
      [edgeKey]: { ...cur, enabled: nextEnabled },
    };
    if (!nextEnabled && selectedEdgeForEdit === edgeKey) {
      setSelectedEdgeForEdit(null);
    }
    emitNormalized({
      ...norm,
      mode: 'EDGE_STRIP',
      edges: nextEdges,
    });
  };

  const setAllEdges = (enabled: boolean) => {
    if (!enabled) {
      setSelectedEdgeForEdit(null);
    }
    const nextEdges = {
      W1: { ...norm.edges.W1, enabled },
      W2: { ...norm.edges.W2, enabled },
      L1: { ...norm.edges.L1, enabled },
      L2: { ...norm.edges.L2, enabled },
    };
    emitNormalized({
      ...norm,
      mode: enabled ? 'EDGE_STRIP' : 'NONE',
      edges: nextEdges,
    });
  };

  const renderLayerStackEditor = (
    layers: number[],
    targetEdge?: EdgeKey | null,
    testIdPrefix = 'doubling',
  ) => {
    const subCount = Math.min(3, Math.max(1, layers.length)) as 1 | 2 | 3;
    const total = Math.round((norm.baseThicknessMm + layers.reduce((s, t) => s + t, 0)) * 100) / 100;
    const formula = [norm.baseThicknessMm, ...layers].join(' + ');

    return (
      <div className="space-y-1.5 rounded-[2px] border border-[#33363e] bg-[#18191c] p-2 text-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-semibold text-[#c4c9d4]">
            {targetEdge ? `لایه‌های زیر لبه ${EDGE_LABELS_FA[targetEdge]}:` : 'تعداد و ضخامت هر لایه:'}
          </span>
          <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#212226]">
            {(
              [
                [1, 'دوبل (۲)'],
                [2, 'تریپل (۳)'],
                [3, '۴ لایه'],
              ] as const
            ).map(([cnt, lbl]) => (
              <button
                key={cnt}
                type="button"
                data-testid={`${testIdPrefix}-count-${cnt + 1}`}
                onClick={() => setSubLayerCount(cnt, targetEdge)}
                className={cn(
                  'px-1.5 py-0.5 text-[9.5px] transition-colors',
                  subCount === cnt
                    ? cnt >= 2
                      ? 'bg-violet-600 font-semibold text-white'
                      : 'bg-emerald-600 font-semibold text-white'
                    : 'text-[#9fa5b0] hover:text-white',
                )}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Layer 1 (Base Panel) */}
        <div className="flex items-center justify-between rounded-[2px] border border-[#2d3038] bg-[#212226] px-2 py-0.5">
          <span className="text-[#9fa5b0]">لایه ۱ (رویی اصلی):</span>
          <span className="font-mono text-[10.5px] font-semibold text-[#e8e9ec]">
            {norm.baseThicknessMm}mm
          </span>
        </div>

        {/* Sub-Layers 2..4 */}
        {layers.map((tMm, idx) => {
          const layerNum = idx + 2;
          const isTriple = layerNum >= 3;
          return (
            <div
              key={`${testIdPrefix}-l-${layerNum}`}
              className="flex flex-wrap items-center justify-between gap-1 rounded-[2px] border border-[#2d3038] bg-[#1e2025] px-1.5 py-1"
            >
              <span className={cn('text-[9.5px] font-medium', isTriple ? 'text-violet-300' : 'text-emerald-300')}>
                لایه {layerNum} (زیرین):
              </span>
              <div className="flex items-center gap-0.5">
                {SHEET_THICKNESS_CHIPS.map(presetT => (
                  <button
                    key={presetT}
                    type="button"
                    onClick={() => setSubLayerThickness(idx, presetT, targetEdge)}
                    className={cn(
                      'h-5 min-w-[22px] rounded-[2px] border px-1 font-mono text-[9.5px]',
                      Math.abs(tMm - presetT) < 0.01
                        ? isTriple
                          ? 'border-violet-400 bg-violet-600 text-white'
                          : 'border-emerald-400 bg-emerald-600 text-white'
                        : 'border-[#3c3e45] bg-[#25272d] text-[#c4c9d4] hover:text-white',
                    )}
                  >
                    {presetT}
                  </button>
                ))}
                <StudioNumberInput
                  variant="raw"
                  min={1}
                  max={100}
                  aria-label={`ضخامت لایه ${layerNum}`}
                  data-testid={`${testIdPrefix}-layer-thickness-${layerNum}`}
                  value={tMm}
                  onCommit={v => setSubLayerThickness(idx, v, targetEdge)}
                  className="h-5 w-10 rounded-[2px] border border-[#4a4d55] bg-[#141518] px-1 text-center font-mono text-[10px] text-white"
                />
              </div>
            </div>
          );
        })}

        {/* Total thickness formula */}
        <div
          data-testid={targetEdge ? `${testIdPrefix}-total` : 'doubling-total-thickness'}
          className="flex items-center justify-between rounded-[2px] border border-[#3c3e45] bg-[#14161a] px-2 py-0.5 text-[10px]"
        >
          <span className="text-[#9fa5b0]">ضخامت نهایی:</span>
          <span dir="ltr" className="font-mono font-semibold text-emerald-300">
            {formula} = {total} mm
          </span>
        </div>
      </div>
    );
  };

  const renderSchematicButton = (edgeKey: EdgeKey, vertical = false) => {
    const e = norm.edges[edgeKey];
    const totalLayers = 1 + e.layerThicknessesMm.length;
    const isTriple = totalLayers >= 3;
    const depthLabel =
      displayUnit === 'cm'
        ? `${Math.round((e.depthMm / 10) * 10) / 10}س`
        : `${Math.round(e.depthMm)}`;
    const activeCls = isTriple
      ? 'border-violet-400/80 bg-violet-500/25 text-violet-200'
      : 'border-emerald-400/80 bg-emerald-500/25 text-emerald-200';
    const idleCls =
      'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:border-[#5b606e] hover:text-white';
    return (
      <button
        type="button"
        data-testid={`doubling-edge-${edgeKey}`}
        aria-pressed={e.enabled}
        onClick={() => toggleEdge(edgeKey)}
        className={cn(
          'rounded-[2px] border font-mono text-[9.5px] transition-colors',
          vertical
            ? 'flex h-14 w-11 shrink-0 flex-col items-center justify-center leading-tight'
            : 'h-5 w-32',
          e.enabled ? activeCls : idleCls,
        )}
      >
        <span>{EDGE_LABELS_FA[edgeKey]}</span>
        {e.enabled ? (
          <span className="text-[8.5px]">
            {layerCountWordFa(totalLayers)} · {depthLabel}
          </span>
        ) : !vertical ? null : (
          <span className="text-[8.5px] opacity-60">—</span>
        )}
      </button>
    );
  };

  const isEdgeSelected =
    norm.mode === 'EDGE_STRIP' &&
    selectedEdgeForEdit &&
    norm.edges[selectedEdgeForEdit].enabled;

  return (
    <div className={cn('space-y-2', className)} dir="rtl">
      {showPresets && (
        <div className="space-y-0.5">
          {presets.map((preset, idx) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`grid-opt-doubling-preset-${idx}`}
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

      {/* Mode Switcher */}
      <div
        role="group"
        aria-label="حالت دوبل‌کاری"
        className="grid grid-cols-3 gap-0.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-0.5 text-[10px]"
      >
        {(
          [
            ['NONE', 'ندارد'],
            ['EDGE_STRIP', 'لبه‌ای (۴ جهت)'],
            ['FULL_LAMINATION', 'سرتاسری (کل)'],
          ] as const
        ).map(([m, lbl]) => (
          <button
            key={m}
            type="button"
            data-testid={`doubling-mode-${m}`}
            aria-pressed={norm.mode === m}
            onClick={() => setMode(m)}
            className={cn(
              'rounded-[2px] py-1 font-medium transition-colors',
              norm.mode === m
                ? 'bg-[#114c86] text-white'
                : 'text-[#9fa5b0] hover:bg-[#28292d] hover:text-white',
            )}
          >
            {lbl}
          </button>
        ))}
      </div>

      {norm.mode !== 'NONE' && (
        <>
          {/* Shared Per-Layer Thickness Editor */}
          {renderLayerStackEditor(norm.defaultLayerThicknessesMm, null, 'doubling')}

          {norm.mode === 'EDGE_STRIP' && (
            <div className="space-y-1.5">
              {/* Interactive 4-Side Schematic */}
              <div
                data-testid="doubling-schematic-4side"
                className="flex flex-col items-center gap-1 rounded-[3px] border border-[#33363e] bg-[#18191c] p-2"
              >
                <div className="flex w-full items-center justify-between px-0.5 text-[9.5px]">
                  <span className="font-semibold text-emerald-300">
                    جهت‌های زیرکار (کلیک روی لبه)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAllEdges(true)}
                      className="rounded-[2px] border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-px text-[9px] text-emerald-200 hover:bg-emerald-500/25"
                    >
                      همه ۴ طرف
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllEdges(false)}
                      className="rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-1.5 py-px text-[9px] text-[#fca5a5] hover:bg-[#3a2628]"
                    >
                      پاک
                    </button>
                  </div>
                </div>

                {renderSchematicButton('W1', false)}

                <div className="flex items-center gap-1">
                  {renderSchematicButton('L2', true)}

                  <svg
                    viewBox="0 0 84 56"
                    className="h-14 w-[84px] shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#212226]"
                    aria-hidden="true"
                  >
                    <rect x="2" y="2" width="80" height="52" fill="#282b33" stroke="#4a4d55" strokeWidth="1" />
                    {norm.edges.W1.enabled && (
                      <rect
                        x="2"
                        y="2"
                        width="80"
                        height={Math.min(18, Math.max(6, norm.edges.W1.depthMm * 0.14))}
                        fill={1 + norm.edges.W1.layerThicknessesMm.length >= 3 ? 'rgba(167,139,250,0.42)' : 'rgba(16,185,129,0.40)'}
                        stroke={1 + norm.edges.W1.layerThicknessesMm.length >= 3 ? '#a78bfa' : '#10b981'}
                        strokeWidth="1"
                        strokeDasharray="3 1.5"
                      />
                    )}
                    {norm.edges.W2.enabled && (() => {
                      const h = Math.min(18, Math.max(6, norm.edges.W2.depthMm * 0.14));
                      return (
                        <rect
                          x="2"
                          y={54 - h}
                          width="80"
                          height={h}
                          fill={1 + norm.edges.W2.layerThicknessesMm.length >= 3 ? 'rgba(167,139,250,0.42)' : 'rgba(16,185,129,0.40)'}
                          stroke={1 + norm.edges.W2.layerThicknessesMm.length >= 3 ? '#a78bfa' : '#10b981'}
                          strokeWidth="1"
                          strokeDasharray="3 1.5"
                        />
                      );
                    })()}
                    {norm.edges.L1.enabled && (
                      <rect
                        x="2"
                        y="2"
                        width={Math.min(20, Math.max(6, norm.edges.L1.depthMm * 0.14))}
                        height="52"
                        fill={1 + norm.edges.L1.layerThicknessesMm.length >= 3 ? 'rgba(167,139,250,0.42)' : 'rgba(16,185,129,0.40)'}
                        stroke={1 + norm.edges.L1.layerThicknessesMm.length >= 3 ? '#a78bfa' : '#10b981'}
                        strokeWidth="1"
                        strokeDasharray="3 1.5"
                      />
                    )}
                    {norm.edges.L2.enabled && (() => {
                      const w = Math.min(20, Math.max(6, norm.edges.L2.depthMm * 0.14));
                      return (
                        <rect
                          x={82 - w}
                          y="2"
                          width={w}
                          height="52"
                          fill={1 + norm.edges.L2.layerThicknessesMm.length >= 3 ? 'rgba(167,139,250,0.42)' : 'rgba(16,185,129,0.40)'}
                          stroke={1 + norm.edges.L2.layerThicknessesMm.length >= 3 ? '#a78bfa' : '#10b981'}
                          strokeWidth="1"
                          strokeDasharray="3 1.5"
                        />
                      );
                    })()}
                    <text
                      x="42"
                      y="31"
                      textAnchor="middle"
                      fontSize="8"
                      fontWeight="600"
                      fill="#d1d5db"
                    >
                      پشت کار
                    </text>
                  </svg>

                  {renderSchematicButton('L1', true)}
                </div>

                {renderSchematicButton('W2', false)}
              </div>

              {/* Shared Depth (how far doubling goes underneath) */}
              <div className="flex flex-wrap items-center justify-between gap-1 rounded-[2px] border border-[#33363e] bg-[#18191c] px-2 py-1 text-[10px]">
                <span className="text-[#c4c9d4]">پهنای تریشه زیرکار ({displayUnit}):</span>
                <div className="flex items-center gap-0.5">
                  {DEPTH_CHIPS_MM.map(mm => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => {
                        const prevDef = norm.defaultDepthMm;
                        const nextEdges = { ...norm.edges };
                        for (const k of ['W1', 'W2', 'L1', 'L2'] as const) {
                          if (Math.abs(nextEdges[k].depthMm - prevDef) < 1e-4) {
                            nextEdges[k] = { ...nextEdges[k], depthMm: mm };
                          }
                        }
                        emitNormalized({ ...norm, defaultDepthMm: mm, edges: nextEdges });
                      }}
                      className={cn(
                        'h-5 rounded-[2px] border px-1.5 font-mono text-[9.5px]',
                        Math.abs(norm.defaultDepthMm - mm) < 0.1
                          ? 'border-emerald-400 bg-emerald-600 text-white'
                          : 'border-[#3c3e45] bg-[#25272d] text-[#c4c9d4] hover:text-white',
                      )}
                    >
                      {displayUnit === 'cm' ? mm / 10 : mm}
                    </button>
                  ))}
                  <StudioNumberInput
                    variant="raw"
                    min={10}
                    max={2000}
                    displayUnit={displayUnit}
                    aria-label="پهنای تریشه دوبل"
                    data-testid="doubling-default-depth"
                    value={norm.defaultDepthMm}
                    onCommit={mm => {
                      const prevDef = norm.defaultDepthMm;
                      const nextEdges = { ...norm.edges };
                      for (const k of ['W1', 'W2', 'L1', 'L2'] as const) {
                        if (Math.abs(nextEdges[k].depthMm - prevDef) < 1e-4) {
                          nextEdges[k] = { ...nextEdges[k], depthMm: mm };
                        }
                      }
                      emitNormalized({ ...norm, defaultDepthMm: mm, edges: nextEdges });
                    }}
                    className="h-5 w-12 rounded-[2px] border border-[#4a4d55] bg-[#141518] px-1 text-center font-mono text-[10px] text-white"
                  />
                </div>
              </div>

              {/* Corner Joint Selector */}
              <div className="flex items-center justify-between rounded-[2px] border border-[#33363e] bg-[#18191c] px-2 py-1 text-[10px]">
                <span className="text-[#c4c9d4]">اتصال گوشه تریشه‌ها:</span>
                <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#212226]">
                  {(
                    [
                      ['BUTT', 'گونیا (ته‌به‌ته)'],
                      ['MITER_45', 'فارسی‌بر ۴۵°'],
                    ] as const
                  ).map(([cj, lbl]) => (
                    <button
                      key={cj}
                      type="button"
                      data-testid={`doubling-corner-${cj}`}
                      onClick={() => emitNormalized({ ...norm, cornerJoint: cj })}
                      className={cn(
                        'px-2 py-0.5 text-[9.5px]',
                        norm.cornerJoint === cj
                          ? 'bg-[#114c86] font-semibold text-white'
                          : 'text-[#9fa5b0] hover:text-white',
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Per-Edge Custom Override Chips */}
              {norm.activeEdgeKeys.length > 0 && (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                    <span className="text-[#8d939e]">تنظیم مستقل هر لبه:</span>
                    {norm.activeEdgeKeys.map(k => {
                      const e = norm.edges[k];
                      const active = selectedEdgeForEdit === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          data-testid={`doubling-edge-customize-${k}`}
                          onClick={() => setSelectedEdgeForEdit(active ? null : k)}
                          className={cn(
                            'rounded-[2px] border px-1.5 py-0.5 font-mono text-[9.5px]',
                            active
                              ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                              : e.hasCustomOverride
                                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                                : 'border-[#3c3e45] bg-[#24262b] text-[#c4c9d4] hover:text-white',
                          )}
                        >
                          {EDGE_LABELS_FA[k]} ({e.depthMm}mm · {1 + e.layerThicknessesMm.length}ل)
                        </button>
                      );
                    })}
                  </div>

                  {isEdgeSelected && selectedEdgeForEdit && (
                    <div
                      data-testid={`doubling-edge-editor-${selectedEdgeForEdit}`}
                      className="space-y-1.5 rounded-[2px] border border-[#2f7fe0]/50 bg-[#141d29] p-2"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-[#93c5fd]">
                          سفارشی‌سازی لبه {EDGE_LABELS_FA[selectedEdgeForEdit]}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            emitNormalized({
                              ...norm,
                              edges: {
                                ...norm.edges,
                                [selectedEdgeForEdit]: {
                                  ...norm.edges[selectedEdgeForEdit],
                                  depthMm: norm.defaultDepthMm,
                                  layerThicknessesMm: [...norm.defaultLayerThicknessesMm],
                                  hasCustomOverride: false,
                                },
                              },
                            });
                          }}
                          className="text-[9.5px] text-[#fca5a5] hover:underline"
                        >
                          بازنشانی به عمومی
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#c4c9d4]">پهنای این لبه ({displayUnit}):</span>
                        <StudioNumberInput
                          variant="raw"
                          min={10}
                          max={2000}
                          displayUnit={displayUnit}
                          data-testid={`doubling-edge-depth-${selectedEdgeForEdit}`}
                          value={norm.edges[selectedEdgeForEdit].depthMm}
                          onCommit={mm =>
                            emitNormalized({
                              ...norm,
                              edges: {
                                ...norm.edges,
                                [selectedEdgeForEdit]: {
                                  ...norm.edges[selectedEdgeForEdit],
                                  depthMm: mm,
                                },
                              },
                            })
                          }
                          className="h-5 w-14 rounded-[2px] border border-[#4a4d55] bg-[#141518] px-1 text-center font-mono text-[10px] text-white"
                        />
                      </div>
                      {renderLayerStackEditor(
                        norm.edges[selectedEdgeForEdit].layerThicknessesMm,
                        selectedEdgeForEdit,
                        `doubling-edge-${selectedEdgeForEdit}`,
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {norm.mode === 'FULL_LAMINATION' && (
            <div className="space-y-1.5 rounded-[2px] border border-[#33363e] bg-[#18191c] p-2">
              <svg
                viewBox="0 0 220 56"
                className={cn('w-full', compact ? 'h-12' : 'h-14')}
                aria-hidden="true"
              >
                {(() => {
                  const allLayers = [norm.baseThicknessMm, ...norm.defaultLayerThicknessesMm];
                  const totalT = allLayers.reduce((s, t) => s + t, 0);
                  const maxH = 44;
                  let y = 6;
                  return allLayers.map((t, idx) => {
                    const h = Math.max(8, (t / totalT) * maxH);
                    const curY = y;
                    y += h;
                    const fill =
                      idx === 0 ? '#334155' : idx === 1 ? '#065f46' : idx === 2 ? '#5b21b6' : '#1e40af';
                    const stroke =
                      idx === 0 ? '#94a3b8' : idx === 1 ? '#10b981' : idx === 2 ? '#a78bfa' : '#60a5fa';
                    return (
                      <g key={`stack-${idx}`}>
                        <rect x="10" y={curY} width="200" height={h} fill={fill} stroke={stroke} strokeWidth="1" />
                        <text
                          x="110"
                          y={curY + h / 2 + 3}
                          textAnchor="middle"
                          fontSize="8.5"
                          fill="#f8fafc"
                          fontFamily="monospace"
                        >
                          {idx === 0 ? `L1: ${t}mm` : `L${idx + 1}: ${t}mm`}
                        </text>
                      </g>
                    );
                  });
                })()}
              </svg>
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[#c4c9d4]">اضافه برش پرس هر طرف (mm):</span>
                <StudioNumberInput
                  variant="raw"
                  min={0}
                  max={50}
                  data-testid="doubling-lamination-trim"
                  value={norm.laminationTrimOversizeMm}
                  onCommit={mm => emitNormalized({ ...norm, laminationTrimOversizeMm: mm })}
                  className="h-5 w-12 rounded-[2px] border border-[#4a4d55] bg-[#141518] px-1 text-center font-mono text-[10px] text-white"
                />
              </div>
            </div>
          )}

          {/* Material role toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-[2px] border border-[#33363e] bg-[#18191c] px-2 py-1 text-[10px] text-[#c4c9d4]">
            <span>برش لایه‌های زیرین از ورق زیرسازی / آفکات</span>
            <input
              type="checkbox"
              checked={norm.useSubstructureOffcut}
              onChange={e =>
                emitNormalized({ ...norm, useSubstructureOffcut: e.target.checked })
              }
              className="h-3.5 w-3.5 accent-emerald-500"
            />
          </label>
        </>
      )}
    </div>
  );
}
