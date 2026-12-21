'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  RotateCcw,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  EdgeBands,
  MiterOptionValue,
  OptionValue,
  PanelDoublingOptionValue,
  StudioProjectDefaults,
} from '@warehouse-os/wood-engine';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { filterPlusChoobDoors, PLUS_CHOOB_DOORS } from '@/lib/plus-choob-catalog';
import { filterStandardColors, findStandardColor } from '@/lib/ral-colors';
import { cn } from '@/lib/utils';
import {
  DoublingMiniBadge,
  DoublingPicker,
  formatDoublingSummary,
} from './DoublingPicker';
import {
  formatMiterSummary,
  MiterDualSidePicker,
  MiterMiniBadge,
} from './MiterDualSidePicker';
import {
  formatPvcBandsSummary,
  GRID_INLINE_OPTION_BY_ID,
  GRID_INLINE_OPTION_CATALOG,
  type ColumnPresetId,
  type GridInlineOptionMeta,
} from './row-option-helpers';
import type { StudioDisplayUnit } from './shorthand-parser';
import { StudioNumberInput } from './StudioNumberInput';

const PVC_QUICK_PRESETS: readonly { labelFa: string; bands: EdgeBands }[] = [
  { labelFa: 'ندارد (0mm)', bands: { L1: 0, L2: 0, W1: 0, W2: 0 } },
  { labelFa: '۴ لبه — ۲mm', bands: { L1: 2, L2: 2, W1: 2, W2: 2 } },
  { labelFa: '۴ لبه — ۱mm', bands: { L1: 1, L2: 1, W1: 1, W2: 1 } },
  { labelFa: '۲ طول — ۲mm', bands: { L1: 2, L2: 2, W1: 0, W2: 0 } },
];

export type GridSettingsTabId = 'fields' | 'general';

export interface StudioGridSettingsPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: GridSettingsTabId;
  onTabChange: (tab: GridSettingsTabId) => void;
  visibleOptionCols: string[];
  onChangeVisibleOptionCols: React.Dispatch<React.SetStateAction<string[]>>;
  activePreset: ColumnPresetId | 'custom';
  onApplyPreset: (preset: ColumnPresetId) => void;
  onMarkCustomPreset: () => void;
  onClearOverflow: () => void;
  onChangeColWidth: (colId: string, nextWidth: number) => void;
  fitWidths: Record<string, number>;
  fitFloors: Record<string, number>;
  onFitAllColumns: () => void;
  showUnitInHeaders: boolean;
  onChangeShowUnitInHeaders: (next: boolean) => void;
  density: 'ultra' | 'standard';
  onChangeDensity: (next: 'ultra' | 'standard') => void;
  displayUnit: StudioDisplayUnit;
  projectDefaults: StudioProjectDefaults;
  onChangeThicknessDefault: (mm: number) => void;
  onChangeFieldDefault: (optionId: string, nextVal: OptionValue<unknown>) => void;
}

function readRawFieldDefault(
  optionId: string,
  defaults: StudioProjectDefaults,
): { hasExplicit: boolean; value: unknown } {
  if (optionId === 'spec.productCategory') {
    return {
      hasExplicit: Boolean(defaults.productCategory),
      value: defaults.productCategory ?? '',
    };
  }
  if (optionId === 'spec.materialType') {
    return {
      hasExplicit: Boolean(defaults.materialType),
      value: defaults.materialType ?? '',
    };
  }
  if (optionId === 'spec.role') {
    return {
      hasExplicit: Boolean(defaults.role && defaults.role !== 'VISIBLE_FACADE'),
      value: defaults.role ?? 'VISIBLE_FACADE',
    };
  }
  if (optionId === 'spec.routeProfile') {
    return {
      hasExplicit: Boolean(defaults.routeProfile),
      value: defaults.routeProfile ?? 'auto',
    };
  }

  let opt: OptionValue<unknown> | undefined = defaults.options?.[optionId];
  if ((!opt || opt.state === 'INHERITED') && optionId === 'edge.bandsMm') {
    opt = defaults.edgeBandsMm;
  } else if (
    (!opt || opt.state === 'INHERITED') &&
    optionId === 'allowance.pressOversizePerSideMm'
  ) {
    opt = defaults.pressOversizePerSideMm;
  } else if (
    (!opt || opt.state === 'INHERITED') &&
    optionId === 'allowance.cncTrimOversizePerSideMm'
  ) {
    opt = defaults.cncTrimOversizePerSideMm;
  } else if ((!opt || opt.state === 'INHERITED') && optionId === 'allowance.ignoreUnderMm') {
    opt = defaults.ignoreUnderMm;
  }

  if (!opt || opt.state === 'INHERITED') return { hasExplicit: false, value: undefined };
  if (opt.state === 'EXPLICIT_ZERO') return { hasExplicit: true, value: 0 };
  if (opt.state === 'DISABLED') return { hasExplicit: true, value: 'none' };
  return { hasExplicit: true, value: opt.value };
}

function isCountField(optionId: string): boolean {
  return optionId === 'hardware.hingeCount';
}

export function StudioGridSettingsPopover({
  open,
  onOpenChange,
  activeTab,
  onTabChange,
  visibleOptionCols,
  onChangeVisibleOptionCols,
  activePreset,
  onApplyPreset,
  onMarkCustomPreset,
  onClearOverflow,
  onChangeColWidth,
  fitWidths,
  fitFloors,
  onFitAllColumns,
  showUnitInHeaders,
  onChangeShowUnitInHeaders,
  density,
  onChangeDensity,
  displayUnit,
  projectDefaults,
  onChangeThicknessDefault,
  onChangeFieldDefault,
}: StudioGridSettingsPopoverProps): React.JSX.Element {
  const [draggedColId, setDraggedColId] = React.useState<string | null>(null);
  const [expandedDefaultId, setExpandedDefaultId] = React.useState<string | null>(null);
  const [fieldQuery, setFieldQuery] = React.useState('');
  const [ralQuery, setRalQuery] = React.useState('');
  const [ralHighlightIdx, setRalHighlightIdx] = React.useState(0);
  const ralNavActiveRef = React.useRef(false);
  const [catalogQuery, setCatalogQuery] = React.useState('');

  React.useEffect(() => {
    if (!open) {
      setExpandedDefaultId(null);
      setFieldQuery('');
    }
  }, [open]);

  const ralItems = React.useMemo(
    () =>
      filterStandardColors({
        family: ralQuery.trim() ? 'ALL' : 'POPULAR',
        query: ralQuery,
      }).slice(0, 12),
    [ralQuery],
  );

  const catalogItems = React.useMemo(() => {
    const list = catalogQuery.trim()
      ? filterPlusChoobDoors({ query: catalogQuery }).slice(0, 12)
      : PLUS_CHOOB_DOORS.slice(0, 10);
    return [{ code: '', titleFa: 'ساده / بدون طرح' }, ...list];
  }, [catalogQuery]);

  const matchesSearch = (meta: GridInlineOptionMeta) => {
    const q = fieldQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      meta.labelFa.toLowerCase().includes(q) ||
      meta.shortLabelFa.toLowerCase().includes(q) ||
      meta.groupFa.toLowerCase().includes(q) ||
      meta.id.toLowerCase().includes(q)
    );
  };

  const activeFieldIds = visibleOptionCols.filter(id => {
    const m = GRID_INLINE_OPTION_BY_ID[id];
    return Boolean(m && matchesSearch(m));
  });

  const inactiveFields = GRID_INLINE_OPTION_CATALOG.filter(
    m => !visibleOptionCols.includes(m.id) && matchesSearch(m),
  );

  const toggleExpandDefault = (optId: string) => {
    setExpandedDefaultId(prev => {
      if (prev === optId) return null;
      setRalQuery('');
      setRalHighlightIdx(0);
      ralNavActiveRef.current = false;
      setCatalogQuery('');
      return optId;
    });
  };

  const renderDefaultControl = (meta: GridInlineOptionMeta) => {
    const { hasExplicit, value } = readRawFieldDefault(meta.id, projectDefaults);

    if (meta.kind === 'column_caps' || meta.kind === 'panel_cutouts') {
      return (
        <span className="px-1 text-[9.5px] text-[#7d818b]" title="تنظیم این فیلد روی هر ردیف انجام می‌شود">
          ردیفی
        </span>
      );
    }

    if (meta.kind === 'enum' || meta.kind === 'hinge' || meta.kind === 'spec_enum') {
      const strVal = hasExplicit && value !== undefined && value !== null ? String(value) : '';
      return (
        <select
          aria-label={`پیش‌فرض ${meta.labelFa}`}
          data-testid={`field-default-control-${meta.id}`}
          value={strVal}
          onChange={e => {
            const next = e.target.value;
            if (!next) {
              onChangeFieldDefault(meta.id, { state: 'INHERITED' });
            } else {
              onChangeFieldDefault(meta.id, { state: 'VALUE', value: next });
            }
          }}
          className={cn(
            'h-5 max-w-[112px] rounded-[2px] border px-1 text-[10px] focus:border-[#2f7fe0] focus:outline-none',
            hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#9fa5b0]',
          )}
        >
          <option value="" className="bg-[#242529] text-[#9fa5b0]">
            پیش‌فرض سیستم
          </option>
          {(meta.choices ?? []).map(ch => (
            <option key={ch.value} value={ch.value} className="bg-[#242529] text-[#e8e9ec]">
              {ch.labelFa}
            </option>
          ))}
        </select>
      );
    }

    if (meta.kind === 'number') {
      const numVal =
        typeof value === 'number' && Number.isFinite(value) ? value : undefined;
      const isCount = isCountField(meta.id);
      return (
        <StudioNumberInput
          variant="raw"
          min={0}
          integer={isCount}
          displayUnit={isCount ? undefined : displayUnit}
          aria-label={`پیش‌فرض ${meta.labelFa}`}
          data-testid={`field-default-control-${meta.id}`}
          value={numVal}
          placeholder="—"
          onCommit={v =>
            onChangeFieldDefault(
              meta.id,
              v === 0 ? { state: 'EXPLICIT_ZERO' } : { state: 'VALUE', value: v },
            )
          }
          onClear={() => onChangeFieldDefault(meta.id, { state: 'INHERITED' })}
          className={cn(
            'h-5 w-14 rounded-[2px] border px-1 text-center font-mono text-[10px] focus:border-[#2f7fe0] focus:outline-none',
            hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd]',
          )}
        />
      );
    }

    if (meta.kind === 'ral') {
      const code = hasExplicit && typeof value === 'string' ? value : '';
      const sw = code ? findStandardColor(code) : undefined;
      const isOpen = expandedDefaultId === meta.id;
      return (
        <button
          type="button"
          data-testid={`field-default-control-${meta.id}`}
          aria-expanded={isOpen}
          onClick={() => toggleExpandDefault(meta.id)}
          className={cn(
            'inline-flex h-5 max-w-[112px] items-center gap-1 rounded-[2px] border px-1.5 text-[10px]',
            isOpen || hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd] hover:text-white',
          )}
        >
          {sw && (
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-[1px] border border-white/30"
              style={{ backgroundColor: sw.hex }}
            />
          )}
          <span className="truncate font-mono">{code || 'پیش‌فرض'}</span>
        </button>
      );
    }

    if (meta.kind === 'catalog') {
      const code = hasExplicit && typeof value === 'string' ? value : '';
      const isOpen = expandedDefaultId === meta.id;
      return (
        <button
          type="button"
          data-testid={`field-default-control-${meta.id}`}
          aria-expanded={isOpen}
          onClick={() => toggleExpandDefault(meta.id)}
          className={cn(
            'inline-flex h-5 max-w-[112px] items-center gap-1 rounded-[2px] border px-1.5 text-[10px]',
            isOpen || hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd] hover:text-white',
          )}
        >
          <span className="truncate font-mono">{code || 'پیش‌فرض'}</span>
        </button>
      );
    }

    if (meta.kind === 'pvc') {
      const sum = formatPvcBandsSummary(hasExplicit ? value : undefined);
      const isOpen = expandedDefaultId === meta.id;
      return (
        <button
          type="button"
          data-testid={`field-default-control-${meta.id}`}
          aria-expanded={isOpen}
          onClick={() => toggleExpandDefault(meta.id)}
          className={cn(
            'inline-flex h-5 max-w-[112px] items-center gap-1 rounded-[2px] border px-1.5 text-[10px]',
            isOpen || hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd] hover:text-white',
          )}
        >
          <span className="truncate">{hasExplicit ? sum.shortText : 'پیش‌فرض'}</span>
        </button>
      );
    }

    if (meta.kind === 'miter') {
      const sum = formatMiterSummary(hasExplicit ? value : 'none');
      const isOpen = expandedDefaultId === meta.id;
      return (
        <button
          type="button"
          data-testid={`field-default-control-${meta.id}`}
          aria-expanded={isOpen}
          onClick={() => toggleExpandDefault(meta.id)}
          className={cn(
            'inline-flex h-5 max-w-[112px] items-center gap-1 rounded-[2px] border px-1.5 text-[10px]',
            isOpen || hasExplicit
              ? 'border-[#2f7fe0]/70 bg-[#114c86]/35 text-white'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd] hover:text-white',
          )}
        >
          {hasExplicit && sum.active && <MiterMiniBadge value={value} />}
          <span className="truncate">{hasExplicit ? sum.shortText : 'پیش‌فرض'}</span>
        </button>
      );
    }

    if (meta.kind === 'doubling') {
      const baseT = projectDefaults.thicknessMm ?? 18;
      const sum = formatDoublingSummary(hasExplicit ? value : 'none', baseT);
      const isOpen = expandedDefaultId === meta.id;
      return (
        <button
          type="button"
          data-testid={`field-default-control-${meta.id}`}
          aria-expanded={isOpen}
          onClick={() => toggleExpandDefault(meta.id)}
          className={cn(
            'inline-flex h-5 max-w-[122px] items-center gap-1 rounded-[2px] border px-1.5 text-[10px]',
            isOpen || hasExplicit
              ? 'border-emerald-500/70 bg-emerald-600/25 text-emerald-100'
              : 'border-[#3c3e45] bg-[#18191c] text-[#b2b5bd] hover:text-white',
          )}
        >
          {hasExplicit && sum.active && (
            <DoublingMiniBadge value={value} baseThicknessMm={baseT} />
          )}
          <span className="truncate">{hasExplicit ? sum.shortText : 'پیش‌فرض'}</span>
        </button>
      );
    }

    return null;
  };

  const renderExpandedTray = (meta: GridInlineOptionMeta) => {
    if (expandedDefaultId !== meta.id) return null;
    const { hasExplicit, value } = readRawFieldDefault(meta.id, projectDefaults);

    if (meta.kind === 'ral') {
      return (
        <div
          data-testid={`field-default-tray-${meta.id}`}
          className="mt-1 space-y-1.5 rounded-[2px] border border-[#2f7fe0]/45 bg-[#18191c] p-2"
          onKeyDown={e => {
            const len = ralItems.length;
            if (len === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              ralNavActiveRef.current = true;
              setRalHighlightIdx(prev => (prev + 3) % len);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              ralNavActiveRef.current = true;
              setRalHighlightIdx(prev => (prev - 3 + len) % len);
            } else if (
              (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
              (!(e.target instanceof HTMLInputElement) ||
                ralQuery.trim() === '' ||
                ralNavActiveRef.current)
            ) {
              e.preventDefault();
              ralNavActiveRef.current = true;
              setRalHighlightIdx(prev => (prev + (e.key === 'ArrowLeft' ? 1 : -1) + len) % len);
            } else if (e.key === 'Enter' && ralNavActiveRef.current) {
              const sw = ralItems[ralHighlightIdx];
              if (sw) {
                e.preventDefault();
                onChangeFieldDefault(meta.id, { state: 'VALUE', value: sw.ralCode });
                setExpandedDefaultId(null);
              }
            }
          }}
        >
          <input
            type="text"
            value={ralQuery}
            onChange={e => {
              ralNavActiveRef.current = false;
              setRalQuery(e.target.value);
              setRalHighlightIdx(0);
            }}
            placeholder="جستجوی رنگ RAL..."
            className="h-6 w-full rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-2 text-[10px] text-white focus:border-[#2f7fe0] focus:outline-none"
          />
          <div className="grid grid-cols-3 gap-1">
            {ralItems.map((sw, idx) => (
              <button
                key={sw.ralCode}
                type="button"
                title={`${sw.ralCode} — ${sw.nameFa}`}
                onMouseEnter={() => setRalHighlightIdx(idx)}
                onClick={() => {
                  onChangeFieldDefault(meta.id, { state: 'VALUE', value: sw.ralCode });
                  setExpandedDefaultId(null);
                }}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-[2px] border p-1 text-[9px]',
                  idx === ralHighlightIdx && ralNavActiveRef.current
                    ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                    : value === sw.ralCode
                      ? 'border-[#5bb872] bg-[#28292d] text-white'
                      : 'border-[#33363e] bg-[#212226] text-[#c4c9d4] hover:border-[#4a4d55]',
                )}
              >
                <span
                  className="h-3 w-full rounded-[1px] border border-black/30"
                  style={{ backgroundColor: sw.hex }}
                />
                <span className="font-mono">{sw.ralCode.replace(/^RAL\s*/i, '')}</span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (meta.kind === 'catalog') {
      return (
        <div
          data-testid={`field-default-tray-${meta.id}`}
          className="mt-1 space-y-1.5 rounded-[2px] border border-[#2f7fe0]/45 bg-[#18191c] p-2"
        >
          <input
            type="text"
            value={catalogQuery}
            onChange={e => setCatalogQuery(e.target.value)}
            placeholder="جستجوی کد مدل..."
            className="h-6 w-full rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-2 text-[10px] text-white focus:border-[#2f7fe0] focus:outline-none"
          />
          <div className="max-h-36 space-y-0.5 overflow-y-auto">
            {catalogItems.map(item => (
              <button
                key={item.code || '__plain__'}
                type="button"
                onClick={() => {
                  onChangeFieldDefault(
                    meta.id,
                    item.code ? { state: 'VALUE', value: item.code } : { state: 'INHERITED' },
                  );
                  setExpandedDefaultId(null);
                }}
                className="flex w-full items-center justify-between rounded-[2px] px-2 py-1 text-right text-[10px] text-[#e1e3e8] hover:bg-[#114c86] hover:text-white"
              >
                <span className="truncate">{item.titleFa}</span>
                <span className="font-mono text-[9.5px] text-[#7dd3fc]">{item.code || '—'}</span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (meta.kind === 'pvc') {
      const bands: EdgeBands =
        hasExplicit && value && typeof value === 'object' ? (value as EdgeBands) : {};
      const toggleEdge = (edgeKey: 'L1' | 'L2' | 'W1' | 'W2') => {
        const cur = Number(bands[edgeKey] ?? 0);
        onChangeFieldDefault(meta.id, {
          state: 'VALUE',
          value: { ...bands, [edgeKey]: cur > 0 ? 0 : 2 },
        });
      };
      return (
        <div
          data-testid={`field-default-tray-${meta.id}`}
          className="mt-1 space-y-1.5 rounded-[2px] border border-[#2f7fe0]/45 bg-[#18191c] p-2"
        >
          <div className="flex flex-wrap gap-1">
            {PVC_QUICK_PRESETS.map(p => (
              <button
                key={p.labelFa}
                type="button"
                onClick={() =>
                  onChangeFieldDefault(meta.id, { state: 'VALUE', value: { ...p.bands } })
                }
                className="rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1.5 py-0.5 text-[9.5px] text-[#d9dde4] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
              >
                {p.labelFa}
              </button>
            ))}
          </div>
          <div className="flex flex-col items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => toggleEdge('W1')}
              className={cn(
                'h-5 w-24 rounded-[2px] border font-mono text-[9.5px]',
                Number(bands.W1 ?? 0) > 0
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
              )}
            >
              W1: {Number(bands.W1 ?? 0)}
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => toggleEdge('L2')}
                className={cn(
                  'h-7 w-10 rounded-[2px] border font-mono text-[9.5px]',
                  Number(bands.L2 ?? 0) > 0
                    ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                    : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                )}
              >
                R:{Number(bands.L2 ?? 0)}
              </button>
              <span className="w-12 text-center text-[9px] text-[#7d818b]">نمای درب</span>
              <button
                type="button"
                onClick={() => toggleEdge('L1')}
                className={cn(
                  'h-7 w-10 rounded-[2px] border font-mono text-[9.5px]',
                  Number(bands.L1 ?? 0) > 0
                    ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                    : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                )}
              >
                L:{Number(bands.L1 ?? 0)}
              </button>
            </div>
            <button
              type="button"
              onClick={() => toggleEdge('W2')}
              className={cn(
                'h-5 w-24 rounded-[2px] border font-mono text-[9.5px]',
                Number(bands.W2 ?? 0) > 0
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
              )}
            >
              W2: {Number(bands.W2 ?? 0)}
            </button>
          </div>
        </div>
      );
    }

    if (meta.kind === 'miter') {
      return (
        <div
          data-testid={`field-default-tray-${meta.id}`}
          className="mt-1 rounded-[2px] border border-[#2f7fe0]/45 bg-[#1a1b1f] p-2"
        >
          <MiterDualSidePicker
            value={hasExplicit ? value : 'none'}
            showPresets
            compact
            onChange={(nextMiter: MiterOptionValue) =>
              onChangeFieldDefault(meta.id, { state: 'VALUE', value: nextMiter })
            }
          />
        </div>
      );
    }

    if (meta.kind === 'doubling') {
      return (
        <div
          data-testid={`field-default-tray-${meta.id}`}
          className="mt-1 rounded-[2px] border border-emerald-500/45 bg-[#1a1b1f] p-2"
        >
          <DoublingPicker
            value={hasExplicit ? value : 'none'}
            baseThicknessMm={projectDefaults.thicknessMm ?? 18}
            displayUnit={displayUnit}
            showPresets
            compact
            onChange={(nextDoubling: PanelDoublingOptionValue) =>
              onChangeFieldDefault(meta.id, { state: 'VALUE', value: nextDoubling })
            }
          />
        </div>
      );
    }

    return null;
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="grid-settings-btn"
          aria-label="تنظیمات جدول و فیلدها"
          className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 text-[9.5px] text-[#e8e9ec] hover:border-[#2f7fe0]/70 hover:bg-[#36383e]"
        >
          <Settings className="h-3 w-3" />
          <span>تنظیمات</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        align="end"
        sideOffset={6}
        data-testid="grid-settings-popover"
        className="z-[110] w-[680px] max-w-[95vw] space-y-2.5 rounded-[4px] border border-[#4a4d55] bg-[#242529] p-3 text-xs text-[#e8e9ec] shadow-2xl"
      >
        {/* Header + Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3c3e45] pb-2">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#7dd3fc]" />
            <span className="text-xs font-bold text-white">تنظیمات جدول، فیلدها و پیش‌فرض‌ها</span>
          </div>
          <div
            role="tablist"
            aria-label="بخش‌های تنظیمات ورود سریع"
            className="inline-flex rounded-[2px] border border-[#4a4d55] bg-[#18191c] p-0.5 text-[10.5px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fields'}
              data-testid="grid-settings-tab-fields"
              onClick={() => onTabChange('fields')}
              className={cn(
                'rounded-[2px] px-2.5 py-0.5 transition-colors',
                activeTab === 'fields'
                  ? 'bg-[#114c86] font-semibold text-white'
                  : 'text-[#b2b5bd] hover:text-white',
              )}
            >
              فیلدها ({visibleOptionCols.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              data-testid="grid-settings-tab-general"
              onClick={() => onTabChange('general')}
              className={cn(
                'rounded-[2px] px-2.5 py-0.5 transition-colors',
                activeTab === 'general'
                  ? 'bg-[#114c86] font-semibold text-white'
                  : 'text-[#b2b5bd] hover:text-white',
              )}
            >
              تنظیمات نمایش
            </button>
          </div>
        </div>

        {activeTab === 'fields' ? (
          <div className="space-y-2.5">
            {/* Compact Core Defaults + Layout Presets */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#33363e] bg-[#1d1e21] px-2.5 py-1.5 text-[10.5px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#9fa5b0]">ضخامت پیش‌فرض:</span>
                {([16, 18, 25, 36] as const).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onChangeThicknessDefault(t)}
                    className={cn(
                      'rounded-[2px] border px-1.5 py-px font-mono text-[10px]',
                      (projectDefaults.thicknessMm ?? 18) === t
                        ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                        : 'border-[#3c3e45] bg-[#24262b] text-[#b2b5bd] hover:text-white',
                    )}
                  >
                    {t}
                  </button>
                ))}
                <StudioNumberInput
                  variant="raw"
                  min={1}
                  max={120}
                  aria-label="ضخامت سفارشی پیش‌فرض"
                  value={projectDefaults.thicknessMm ?? 18}
                  onCommit={onChangeThicknessDefault}
                  className="h-5 w-11 rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1 text-center font-mono text-[10px] text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['compact', 'فشرده'],
                    ['default', 'پیش‌فرض'],
                    ['decor', 'دکور'],
                    ['countertop', 'صفحه'],
                    ['full', 'کامل'],
                  ] as const
                ).map(([presetId, labelFa]) => (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => onApplyPreset(presetId)}
                    className={cn(
                      'rounded-[2px] border px-1.5 py-px text-[9.5px]',
                      activePreset === presetId
                        ? 'border-[#2f7fe0] bg-[#114c86] font-semibold text-white'
                        : 'border-[#3c3e45] bg-[#24262b] text-[#9fa5b0] hover:text-white',
                    )}
                  >
                    {labelFa}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={fieldQuery}
                onChange={e => setFieldQuery(e.target.value)}
                placeholder="جستجوی فیلد..."
                className="h-6 flex-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-2 text-[10.5px] text-white placeholder:text-[#6d737f] focus:border-[#2f7fe0] focus:outline-none"
              />
              <span className="shrink-0 text-[10px] text-[#8d939e]">
                ترتیب اینجا = ترتیب حرکت Tab · مقدار پیش‌فرض به کل ردیف‌های پروژه ارث می‌رسد
              </span>
            </div>

            {/* Active & Inactive Fields Lists */}
            <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-0.5 lg:grid-cols-2">
              {/* Active In-Row Fields */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#7dd3fc]">
                  <span>فعال در ردیف ({visibleOptionCols.length})</span>
                </div>
                <div className="space-y-1">
                  {activeFieldIds.map(optId => {
                    const meta = GRID_INLINE_OPTION_BY_ID[optId];
                    if (!meta) return null;
                    const idx = visibleOptionCols.indexOf(optId);
                    const w = fitWidths[optId] ?? meta.idealWidth;
                    const floor = fitFloors[optId] ?? meta.minWidth;
                    const { hasExplicit } = readRawFieldDefault(optId, projectDefaults);
                    return (
                      <div
                        key={optId}
                        draggable
                        onDragStart={() => setDraggedColId(optId)}
                        onDragOver={e => e.preventDefault()}
                        onDrop={e => {
                          e.preventDefault();
                          if (!draggedColId || draggedColId === optId) return;
                          onChangeVisibleOptionCols(prev => {
                            const next = prev.filter(x => x !== draggedColId);
                            next.splice(next.indexOf(optId), 0, draggedColId);
                            return next;
                          });
                          onMarkCustomPreset();
                          setDraggedColId(null);
                        }}
                        className="rounded-[2px] border border-[#2f7fe0]/45 bg-[#114c86]/20 px-1.5 py-1 text-[10.5px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="flex min-w-0 cursor-grab items-center gap-1">
                            <GripVertical className="h-3 w-3 shrink-0 text-[#6c7585]" />
                            <span className="font-mono text-[9.5px] text-[#93c5fd]">{idx + 1}</span>
                            <span className="truncate font-medium text-[#e8e9ec]">
                              {meta.shortLabelFa}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`کاهش عرض ${meta.shortLabelFa}`}
                              onClick={() => onChangeColWidth(optId, Math.max(floor, w - 8))}
                              className="h-4 w-4 rounded font-mono hover:bg-[#2f7fe0]/40"
                            >
                              −
                            </button>
                            <span className="min-w-[22px] text-center font-mono text-[9.5px] text-[#b2b5bd]">
                              {w}
                            </span>
                            <button
                              type="button"
                              aria-label={`افزایش عرض ${meta.shortLabelFa}`}
                              onClick={() =>
                                onChangeColWidth(optId, Math.min(meta.maxWidth, w + 8))
                              }
                              className="h-4 w-4 rounded font-mono hover:bg-[#2f7fe0]/40"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              aria-label={`جابه‌جایی ${meta.shortLabelFa} به راست`}
                              onClick={() => {
                                onChangeVisibleOptionCols(prev => {
                                  const next = [...prev];
                                  [next[idx], next[idx - 1]] = [next[idx - 1]!, next[idx]!];
                                  return next;
                                });
                                onMarkCustomPreset();
                              }}
                              className="rounded p-0.5 hover:bg-[#2f7fe0]/40 disabled:opacity-25"
                            >
                              <ArrowUp className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === visibleOptionCols.length - 1}
                              aria-label={`جابه‌جایی ${meta.shortLabelFa} به چپ`}
                              onClick={() => {
                                onChangeVisibleOptionCols(prev => {
                                  const next = [...prev];
                                  [next[idx], next[idx + 1]] = [next[idx + 1]!, next[idx]!];
                                  return next;
                                });
                                onMarkCustomPreset();
                              }}
                              className="rounded p-0.5 hover:bg-[#2f7fe0]/40 disabled:opacity-25"
                            >
                              <ArrowDown className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`col-mgr-remove-${optId}`}
                              aria-label={`حذف فیلد ${meta.shortLabelFa}`}
                              onClick={() => {
                                onChangeVisibleOptionCols(prev => prev.filter(x => x !== optId));
                                onMarkCustomPreset();
                                onClearOverflow();
                              }}
                              className="rounded px-1 text-[#fca5a5] hover:bg-[#dc5b5b]/35"
                            >
                              ×
                            </button>
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 border-t border-[#2f7fe0]/20 pt-1">
                          <span className="text-[9.5px] text-[#9fa5b0]">پیش‌فرض:</span>
                          <div className="flex items-center gap-1">
                            {renderDefaultControl(meta)}
                            {hasExplicit && (
                              <button
                                type="button"
                                data-testid={`field-default-reset-${optId}`}
                                title="پاک کردن پیش‌فرض"
                                onClick={() =>
                                  onChangeFieldDefault(optId, { state: 'INHERITED' })
                                }
                                className="rounded p-0.5 text-[#9fa5b0] hover:bg-[#dc5b5b]/25 hover:text-[#fca5a5]"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {renderExpandedTray(meta)}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Inactive (Drawer) Fields with Per-Field Defaults */}
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#c4c9d4]">
                  سایر فیلدها / زیرمنوی تکمیلی (
                  {GRID_INLINE_OPTION_CATALOG.filter(m => !visibleOptionCols.includes(m.id)).length}
                  )
                </div>
                <div className="space-y-1">
                  {inactiveFields.map(meta => {
                    const { hasExplicit } = readRawFieldDefault(meta.id, projectDefaults);
                    return (
                      <div
                        key={meta.id}
                        className="rounded-[2px] border border-[#33363e] bg-[#1c1e22] px-1.5 py-1 text-[10.5px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[#d4d6dc]" title={meta.labelFa}>
                            {meta.labelFa}
                          </span>
                          <button
                            type="button"
                            data-testid={`col-mgr-add-${meta.id}`}
                            onClick={() => {
                              onChangeVisibleOptionCols(prev => [...prev, meta.id]);
                              onMarkCustomPreset();
                              onClearOverflow();
                            }}
                            className="shrink-0 rounded-[2px] border border-[#5bb872]/35 bg-[#5bb872]/10 px-1.5 py-px text-[9.5px] font-semibold text-[#86efac] hover:bg-[#5bb872]/25"
                          >
                            + نمایش
                          </button>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 border-t border-[#2a2d35] pt-1">
                          <span className="text-[9.5px] text-[#8d939e]">پیش‌فرض:</span>
                          <div className="flex items-center gap-1">
                            {renderDefaultControl(meta)}
                            {hasExplicit && (
                              <button
                                type="button"
                                data-testid={`field-default-reset-${meta.id}`}
                                title="پاک کردن پیش‌فرض"
                                onClick={() =>
                                  onChangeFieldDefault(meta.id, { state: 'INHERITED' })
                                }
                                className="rounded p-0.5 text-[#9fa5b0] hover:bg-[#dc5b5b]/25 hover:text-[#fca5a5]"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {renderExpandedTray(meta)}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[#3c3e45] pt-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onApplyPreset('default')}
                  className="rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-2 py-1 text-[10.5px] hover:bg-[#36383e]"
                >
                  ↺ چیدمان پیش‌فرض
                </button>
                <button
                  type="button"
                  onClick={onFitAllColumns}
                  className="rounded-[2px] border border-[#2f7fe0]/60 bg-[#114c86]/45 px-2 py-1 text-[10.5px] text-white hover:bg-[#114c86]"
                >
                  ↔ فیت در صفحه
                </button>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-[2px] border border-[#2f7fe0] bg-[#1f6fd0] px-3 py-1 text-[10.5px] font-semibold text-white hover:bg-[#2f7fe0]"
              >
                بستن
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-[11px]">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-[#c4c9d4]">نمایش واحد در سرستون‌ها ({displayUnit}):</span>
              <input
                type="checkbox"
                checked={showUnitInHeaders}
                onChange={e => onChangeShowUnitInHeaders(e.target.checked)}
                className="h-4 w-4 accent-[#2f7fe0]"
              />
            </label>
            <div className="flex items-center justify-between">
              <span className="text-[#c4c9d4]">تراکم ردیف‌ها:</span>
              <div className="inline-flex rounded-[2px] border border-[#4a4d55] bg-[#18191c] p-0.5">
                <button
                  type="button"
                  onClick={() => onChangeDensity('ultra')}
                  className={cn(
                    'rounded-[2px] px-2 py-0.5 text-[10.5px]',
                    density === 'ultra' ? 'bg-[#114c86] font-semibold text-white' : 'text-[#b2b5bd]',
                  )}
                >
                  فوق‌فشرده
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDensity('standard')}
                  className={cn(
                    'rounded-[2px] px-2 py-0.5 text-[10.5px]',
                    density === 'standard'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#b2b5bd]',
                  )}
                >
                  استاندارد
                </button>
              </div>
            </div>
            <div className="space-y-1.5 rounded-[2px] border border-[#33363e] bg-[#1d1e21] p-2.5 text-[10.5px] text-[#c4c9d4]">
              <div className="font-semibold text-[#7dd3fc]">کلیدهای میانبر ورود سریع</div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">Tab</kbd>{' '}
                  رفتن به فیلد بعدی در همان ردیف
                </div>
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">Enter</kbd>{' '}
                  در ابعاد/تعداد: ثبت و رفتن به اندازه بعدی
                </div>
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">Ctrl+Enter</kbd>{' '}
                  از هر سلول آپشن: رفتن به اندازه بعدی
                </div>
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">Space</kbd>{' '}
                  باز کردن منوی سلول فعال
                </div>
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">↑↓←→</kbd>{' '}
                  حرکت در منوها و جدول رنگ RAL
                </div>
                <div>
                  <kbd className="rounded border border-[#4a4d55] bg-[#28292d] px-1 font-mono text-white">Alt+Q</kbd>{' '}
                  فوکوس روی ورود سریع شورت‌هند
                </div>
              </div>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
