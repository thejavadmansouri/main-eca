'use client';

import * as React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type {
  ColumnCapFitMode,
  ColumnHeightMode,
  ColumnPlatesConfig,
  EdgeBands,
  FaceFeatureOp,
  OptionValue,
  ResolvedOptionEntry,
  SteelStripElement,
  StudioColumnRowSpec,
  StudioFlatPanelSpec,
  StudioProjectDefaults,
  StudioRow,
} from '@warehouse-os/wood-engine';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { filterPlusChoobDoors, PLUS_CHOOB_DOORS } from '@/lib/plus-choob-catalog';
import { filterStandardColors } from '@/lib/ral-colors';
import { cn } from '@/lib/utils';
import {
  addPanelFeature,
  applyColumnCapsPatch,
  COLUMN_CAP_MODE_CHOICES,
  formatInlineOptionDisplay,
  getEffectiveCapMode,
  getStudioGridClipboard,
  GRID_INLINE_OPTION_BY_ID,
  isOptionApplicableToRow,
  PANEL_CUTOUT_PRESETS,
  removePanelFeature,
  setStudioGridClipboard,
  STEEL_STRIP_WIDTH_PRESETS,
  upsertSteelStripOnFlatPanel,
  type GridInlineOptionMeta,
} from './row-option-helpers';
import {
  buildDoublingQuickPresets,
  DoublingMiniBadge,
  DoublingPicker,
  formatDoublingSummary,
} from './DoublingPicker';
import {
  formatMiterSummary,
  MITER_QUICK_PRESETS,
  MiterDualSidePicker,
  MiterMiniBadge,
} from './MiterDualSidePicker';
import { faToEn, type StudioDisplayUnit } from './shorthand-parser';
import { StudioNumberInput } from './StudioNumberInput';

interface PvcPreset {
  labelFa: string;
  bands: EdgeBands;
}

const PVC_PRESETS: readonly PvcPreset[] = [
  { labelFa: 'ندارد (0mm)', bands: { L1: 0, L2: 0, W1: 0, W2: 0 } },
  { labelFa: '۴ لبه — ۲mm', bands: { L1: 2, L2: 2, W1: 2, W2: 2 } },
  { labelFa: '۴ لبه — ۱mm', bands: { L1: 1, L2: 1, W1: 1, W2: 1 } },
  { labelFa: '۲ طول (L1,L2) — ۲mm', bands: { L1: 2, L2: 2, W1: 0, W2: 0 } },
  { labelFa: '۱ طول (L1) — ۲mm', bands: { L1: 2, L2: 0, W1: 0, W2: 0 } },
  { labelFa: '۲ عرض (W1,W2) — ۲mm', bands: { L1: 0, L2: 0, W1: 2, W2: 2 } },
];

export interface InlineGridOptionCellProps {
  row: StudioRow;
  rowIdx: number;
  colIdx: number;
  optionId: string;
  resolvedTree: Record<string, ResolvedOptionEntry>;
  displayUnit: StudioDisplayUnit;
  projectDefaults?: StudioProjectDefaults;
  /** Optional row-above lookup for Ctrl+D fill-down */
  prevRow?: StudioRow | null;
  prevRowResolvedTree?: Record<string, ResolvedOptionEntry> | null;
  /** Incremented externally (e.g. from right-click "تغییر مقدار...") to open popover */
  openNonce?: number;
  /** Show compact label inside drawers; false inside tight table cells */
  compactCell?: boolean;
  onActivateRow?: () => void;
  onChangeOption: (optionId: string, nextVal: OptionValue<unknown>) => void;
  onUpdateRow?: (rowId: string, updater: (row: StudioRow) => StudioRow) => void;
  onMoveCell?: (rowIdx: number, colIdx: number, dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right') => void;
  onNextPiece?: () => void;
  onToggleExpandDrawer?: () => void;
  onNotify?: (msgFa: string) => void;
  onLiveNumberText?: (colKey: string, text: string) => void;
}

const CAP_QUICK_PRESETS: readonly {
  id: string;
  labelFa: string;
  topMode: ColumnCapFitMode;
  bottomMode: ColumnCapFitMode;
}[] = [
  { id: 'open_both', labelFa: 'باز (بدون سقف و کف)', topMode: 'OPEN', bottomMode: 'OPEN' },
  { id: 'inset_both', labelFa: 'بستن هر دو — توکار (پیش‌فرض)', topMode: 'INSET', bottomMode: 'INSET' },
  { id: 'overlay_both', labelFa: 'بستن هر دو — روکار', topMode: 'OVERLAY', bottomMode: 'OVERLAY' },
  { id: 'top_overlay', labelFa: 'فقط سقف روکار', topMode: 'OVERLAY', bottomMode: 'OPEN' },
];

const QUICK_POPOVER_CUTOUT_IDS = [
  'sink_std',
  'hob_5',
  'hob_4',
  'faucet_35',
  'cable_60',
  'notch_l',
] as const;

export function InlineGridOptionCell({
  row,
  rowIdx,
  colIdx,
  optionId,
  resolvedTree,
  displayUnit,
  projectDefaults,
  prevRow,
  prevRowResolvedTree,
  openNonce = 0,
  compactCell = true,
  onActivateRow,
  onChangeOption,
  onUpdateRow,
  onMoveCell,
  onNextPiece,
  onToggleExpandDrawer,
  onNotify,
  onLiveNumberText,
}: InlineGridOptionCellProps): React.JSX.Element {
  const meta: GridInlineOptionMeta | undefined = GRID_INLINE_OPTION_BY_ID[optionId];
  const [open, setOpen] = React.useState(false);
  const [highlightIdx, setHighlightIdx] = React.useState(0);
  const [searchQuery, setSearchQuery] = React.useState('');
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const popoverBodyRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const lastOpenNonceRef = React.useRef(openNonce);
  const gridNavActiveRef = React.useRef(false);

  const display = React.useMemo(
    () => formatInlineOptionDisplay(row, optionId, resolvedTree, projectDefaults),
    [row, optionId, resolvedTree, projectDefaults],
  );

  // Respond to external right-click "تغییر مقدار..." trigger
  React.useEffect(() => {
    if (openNonce > 0 && openNonce !== lastOpenNonceRef.current) {
      lastOpenNonceRef.current = openNonce;
      setSearchQuery('');
      setOpen(true);
    }
  }, [openNonce]);

  const ralItems = React.useMemo(() => {
    if (meta?.kind !== 'ral') return [];
    return filterStandardColors({
      family: searchQuery.trim() ? 'ALL' : 'POPULAR',
      query: searchQuery,
    }).slice(0, 12);
  }, [meta?.kind, searchQuery]);

  const catalogItems = React.useMemo(() => {
    if (meta?.kind !== 'catalog') return [];
    const list = searchQuery.trim()
      ? filterPlusChoobDoors({ query: searchQuery }).slice(0, 12)
      : PLUS_CHOOB_DOORS.slice(0, 10);
    return [{ code: '', titleFa: 'ساده / بدون طرح' }, ...list];
  }, [meta?.kind, searchQuery]);

  const quickCutoutPresets = React.useMemo(
    () =>
      QUICK_POPOVER_CUTOUT_IDS.map(id => PANEL_CUTOUT_PRESETS.find(p => p.id === id)).filter(
        (p): p is NonNullable<typeof p> => Boolean(p),
      ),
    [],
  );

  const rowBaseThicknessMm = React.useMemo(() => {
    const sp = (row.spec ?? {}) as Record<string, unknown>;
    if (typeof sp.thicknessMm === 'number' && sp.thicknessMm > 0) return sp.thicknessMm;
    const colSpec = sp.columnSpec as { thicknessMm?: number } | undefined;
    if (typeof colSpec?.thicknessMm === 'number' && colSpec.thicknessMm > 0) {
      return colSpec.thicknessMm;
    }
    return projectDefaults?.thicknessMm ?? 16;
  }, [row.spec, projectDefaults?.thicknessMm]);

  const doublingPresets = React.useMemo(
    () => (meta?.kind === 'doubling' ? buildDoublingQuickPresets(rowBaseThicknessMm) : []),
    [meta?.kind, rowBaseThicknessMm],
  );

  const choiceListLength = React.useMemo(() => {
    if (!meta) return 0;
    if (meta.kind === 'enum' || meta.kind === 'hinge' || meta.kind === 'spec_enum') {
      return meta.choices?.length ?? 0;
    }
    if (meta.kind === 'pvc') return PVC_PRESETS.length;
    if (meta.kind === 'miter') return MITER_QUICK_PRESETS.length;
    if (meta.kind === 'doubling') return doublingPresets.length;
    if (meta.kind === 'ral') return ralItems.length;
    if (meta.kind === 'catalog') return catalogItems.length;
    if (meta.kind === 'column_caps') return CAP_QUICK_PRESETS.length;
    if (meta.kind === 'panel_cutouts') return quickCutoutPresets.length;
    return 0;
  }, [meta, doublingPresets.length, ralItems.length, catalogItems.length, quickCutoutPresets.length]);

  // Seed highlightIdx whenever popover opens
  React.useEffect(() => {
    if (!open || !meta) return;
    gridNavActiveRef.current = false;
    if (meta.kind === 'enum' || meta.kind === 'hinge' || meta.kind === 'spec_enum') {
      const idx = (meta.choices ?? []).findIndex(c => c.value === display.effectiveValue);
      setHighlightIdx(idx >= 0 ? idx : 0);
    } else if (meta.kind === 'miter') {
      const curStr = JSON.stringify(display.effectiveValue ?? 'none');
      const idx = MITER_QUICK_PRESETS.findIndex(p => JSON.stringify(p.value) === curStr);
      setHighlightIdx(idx >= 0 ? idx : 0);
    } else if (meta.kind === 'doubling') {
      const curStr = JSON.stringify(display.effectiveValue ?? 'none');
      const idx = doublingPresets.findIndex(p => JSON.stringify(p.value) === curStr);
      setHighlightIdx(idx >= 0 ? idx : 0);
    } else if (meta.kind === 'ral') {
      const idx = ralItems.findIndex(c => c.ralCode === display.effectiveValue);
      setHighlightIdx(idx >= 0 ? idx : 0);
    } else if (meta.kind === 'catalog') {
      const idx = catalogItems.findIndex(c => c.code === display.effectiveValue);
      setHighlightIdx(idx >= 0 ? idx : 0);
    } else {
      setHighlightIdx(0);
    }
    const raf = window.requestAnimationFrame(() => {
      if (meta.kind === 'ral' || meta.kind === 'catalog') {
        searchInputRef.current?.focus();
      } else {
        popoverBodyRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, meta?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!meta || !isOptionApplicableToRow(row, optionId)) {
    return (
      <span
        className="block text-center text-[11px] text-[#5c606a]"
        title="برای این نوع قطعه کاربرد ندارد"
      >
        —
      </span>
    );
  }

  // Numeric inline option (cornerRadius, pressOversize, cncTrim, ignoreUnder)
  if (meta.kind === 'number') {
    const numVal =
      typeof display.effectiveValue === 'number' && Number.isFinite(display.effectiveValue)
        ? display.effectiveValue
        : 0;
    return (
      <StudioNumberInput
        variant="raw"
        displayUnit={displayUnit}
        min={0}
        commitOnChange={false}
        aria-label={`${meta.labelFa} ردیف ${rowIdx + 1}`}
        data-grid-cell="true"
        data-grid-row={rowIdx}
        data-grid-col={colIdx}
        data-ctx-row-id={row.studioRowId}
        data-ctx-cell-opt={optionId}
        data-ctx-col-key={optionId}
        value={numVal}
        onFocus={() => onActivateRow?.()}
        onCommit={mm => onChangeOption(optionId, { state: 'VALUE', value: mm })}
        onKeyDown={e => {
          if (e.altKey && e.key === 'ArrowDown') {
            e.preventDefault();
            onToggleExpandDrawer?.();
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            if (onNextPiece) {
              onNextPiece();
            } else {
              onMoveCell?.(rowIdx, colIdx, 'next');
            }
            return;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            onMoveCell?.(rowIdx, colIdx, e.shiftKey ? 'prev' : 'next');
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            onMoveCell?.(rowIdx, colIdx, e.key === 'ArrowDown' ? 'down' : 'up');
            return;
          }
          const nextText = (e.currentTarget.value ?? '') + (e.key.length === 1 ? e.key : '');
          if (e.key.length === 1) onLiveNumberText?.(optionId, nextText);
        }}
        className={cn(
          'h-6 w-full rounded-[2px] border px-0.5 text-center font-mono text-[11px] focus:border-[#2f7fe0] focus:bg-[#142235] focus:text-white focus:outline-none',
          !display.isInherited && numVal > 0
            ? 'border-[#2f7fe0]/70 bg-[#114c86]/25 text-[#dbeafe]'
            : 'border-[#3c3e45] bg-[#1d1e21] text-[#b2b5bd]',
        )}
      />
    );
  }

  const commitIndex = (idx: number, autoAdvance: boolean) => {
    if (idx < 0 || idx >= choiceListLength) return;
    if (meta.kind === 'enum' || meta.kind === 'hinge' || meta.kind === 'spec_enum') {
      const ch = meta.choices?.[idx];
      if (!ch) return;
      onChangeOption(optionId, { state: 'VALUE', value: ch.value });
      if (
        optionId === 'decor.steelStrip' &&
        row.kind === 'FLAT_PANEL' &&
        onUpdateRow &&
        (ch.value === 'gold' || ch.value === 'silver' || ch.value === 'black')
      ) {
        onUpdateRow(row.studioRowId, cur =>
          upsertSteelStripOnFlatPanel(cur, { variant: ch.value as SteelStripElement['variant'] }),
        );
      }
      onNotify?.(`${meta.shortLabelFa}: ${ch.labelFa}`);
    } else if (meta.kind === 'column_caps') {
      const p = CAP_QUICK_PRESETS[idx];
      if (!p) return;
      onChangeOption(optionId, {
        state: 'VALUE',
        value: {
          topCap: { fitMode: p.topMode, enabled: p.topMode !== 'OPEN' },
          bottomCap: { fitMode: p.bottomMode, enabled: p.bottomMode !== 'OPEN' },
        },
      });
      onNotify?.(`سقف/کف: ${p.labelFa}`);
    } else if (meta.kind === 'panel_cutouts') {
      const preset = quickCutoutPresets[idx];
      if (!preset) return;
      if (onUpdateRow && row.kind === 'FLAT_PANEL') {
        const sp = row.spec as StudioFlatPanelSpec;
        onUpdateRow(row.studioRowId, cur =>
          addPanelFeature(cur, preset.build(sp.widthMm, sp.heightMm)),
        );
      } else if (row.kind === 'FLAT_PANEL') {
        const sp = row.spec as StudioFlatPanelSpec;
        const prevFeats = sp.surface?.faceFeatures ?? [];
        onChangeOption(optionId, {
          state: 'VALUE',
          value: [...prevFeats, preset.build(sp.widthMm, sp.heightMm)],
        });
      }
      onNotify?.(`افزوده شد: ${preset.labelFa}`);
    } else if (meta.kind === 'pvc') {
      const preset = PVC_PRESETS[idx];
      if (!preset) return;
      onChangeOption(optionId, { state: 'VALUE', value: { ...preset.bands } });
      onNotify?.(`نوار PVC: ${preset.labelFa}`);
    } else if (meta.kind === 'miter') {
      const preset = MITER_QUICK_PRESETS[idx];
      if (!preset) return;
      onChangeOption(optionId, { state: 'VALUE', value: preset.value });
      onNotify?.(`فارسی‌بر: ${preset.labelFa}`);
    } else if (meta.kind === 'doubling') {
      const preset = doublingPresets[idx];
      if (!preset) return;
      onChangeOption(optionId, { state: 'VALUE', value: preset.value });
      onNotify?.(`دوبل‌کاری: ${preset.labelFa}`);
    } else if (meta.kind === 'ral') {
      const sw = ralItems[idx];
      if (!sw) return;
      onChangeOption(optionId, { state: 'VALUE', value: sw.ralCode });
      onNotify?.(`رنگ: ${sw.ralCode}`);
    } else if (meta.kind === 'catalog') {
      const item = catalogItems[idx];
      if (!item) return;
      onChangeOption(optionId, { state: 'VALUE', value: item.code });
      onNotify?.(`مدل: ${item.code || 'ساده'}`);
    }

    setOpen(false);
    setSearchQuery('');
    window.requestAnimationFrame(() => {
      if (autoAdvance && onMoveCell) {
        onMoveCell(rowIdx, colIdx, 'next');
      } else {
        triggerRef.current?.focus();
      }
    });
  };

  const resetToInherited = (restoreFocus = true) => {
    onChangeOption(optionId, { state: 'INHERITED' });
    onNotify?.(`بازنشانی «${meta.shortLabelFa}» به پیش‌فرض پروژه`);
    if (restoreFocus) {
      setOpen(false);
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  const copyCurrentOption = () => {
    if (optionId === 'column.caps' && row.kind === 'COLUMN') {
      const pc = (row.spec as StudioColumnRowSpec)?.platesConfig;
      setStudioGridClipboard({
        kind: 'column_caps',
        platesConfig: {
          ...(pc?.topCap ? { topCap: pc.topCap } : {}),
          ...(pc?.bottomCap ? { bottomCap: pc.bottomCap } : {}),
          ...(pc?.heightMode ? { heightMode: pc.heightMode } : {}),
        },
        labelFa: `سقف/کف: ${display.shortText}`,
      });
      onNotify?.(`کپی شد ← سقف/کف: ${display.shortText}`);
      return;
    }
    const val: OptionValue<unknown> =
      meta.kind === 'spec_enum' || meta.kind === 'panel_cutouts'
        ? display.effectiveValue !== undefined
          ? { state: 'VALUE', value: display.effectiveValue }
          : { state: 'INHERITED' }
        : row.options?.[optionId] && row.options[optionId]!.state !== 'INHERITED'
          ? row.options[optionId]!
          : display.effectiveValue !== undefined
            ? { state: 'VALUE', value: display.effectiveValue }
            : { state: 'INHERITED' };
    setStudioGridClipboard({
      kind: 'option',
      optionId,
      value: val,
      labelFa: `${meta.shortLabelFa}: ${display.shortText}`,
    });
    onNotify?.(`کپی شد ← ${meta.shortLabelFa}: ${display.shortText}`);
  };

  const pasteClipboardOption = () => {
    const clip = getStudioGridClipboard();
    if (optionId === 'column.caps' && clip?.kind === 'column_caps') {
      onChangeOption(optionId, { state: 'VALUE', value: clip.platesConfig });
      onNotify?.(`پیست شد ← ${clip.labelFa}`);
      return;
    }
    if (!clip || clip.kind !== 'option' || clip.optionId !== optionId) {
      onNotify?.(`مقدار کپی‌شده با ستون «${meta.shortLabelFa}» هم‌نوع نیست.`);
      return;
    }
    onChangeOption(optionId, clip.value);
    onNotify?.(`پیست شد ← ${clip.labelFa}`);
  };

  const fillDownFromPrevRow = () => {
    if (!prevRow || !isOptionApplicableToRow(prevRow, optionId)) return;
    if (optionId === 'column.caps' && prevRow.kind === 'COLUMN') {
      const pc = (prevRow.spec as StudioColumnRowSpec)?.platesConfig;
      onChangeOption(optionId, {
        state: 'VALUE',
        value: pc ? (JSON.parse(JSON.stringify(pc)) as ColumnPlatesConfig) : {},
      });
      onNotify?.('کپی سقف/کف از ردیف بالا انجام شد.');
      return;
    }
    if (meta.kind === 'spec_enum' || meta.kind === 'panel_cutouts') {
      const prevDisp = formatInlineOptionDisplay(prevRow, optionId, prevRowResolvedTree ?? {});
      if (prevDisp.effectiveValue !== undefined) {
        onChangeOption(optionId, {
          state: 'VALUE',
          value: JSON.parse(JSON.stringify(prevDisp.effectiveValue)) as unknown,
        });
        onNotify?.(`کپی «${meta.shortLabelFa}» از ردیف بالا انجام شد.`);
      }
      return;
    }
    const prevRaw = prevRow.options?.[optionId];
    if (prevRaw && prevRaw.state !== 'INHERITED') {
      onChangeOption(optionId, JSON.parse(JSON.stringify(prevRaw)) as OptionValue<unknown>);
      onNotify?.(`کپی «${meta.shortLabelFa}» از ردیف بالا انجام شد.`);
    } else if (prevRowResolvedTree?.[optionId]?.enabled) {
      onChangeOption(optionId, {
        state: 'VALUE',
        value: JSON.parse(JSON.stringify(prevRowResolvedTree[optionId]!.effectiveValue)) as unknown,
      });
      onNotify?.(`کپی «${meta.shortLabelFa}» از ردیف بالا انجام شد.`);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      onToggleExpandDrawer?.();
      return;
    }
    if (e.key === 'Tab') {
      if (onMoveCell) {
        e.preventDefault();
        onMoveCell(rowIdx, colIdx, e.shiftKey ? 'prev' : 'next');
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      copyCurrentOption();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      pasteClipboardOption();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      fillDownFromPrevRow();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      onNextPiece?.();
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      setSearchQuery('');
      setOpen(true);
      return;
    }
    if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      resetToInherited(false);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      onMoveCell?.(rowIdx, colIdx, e.key === 'ArrowDown' ? 'down' : 'up');
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      onMoveCell?.(rowIdx, colIdx, e.key === 'ArrowLeft' ? 'left' : 'right');
    }
  };

  const handlePopoverKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const activeEl = document.activeElement;
    const targetEl = e.target as EventTarget | null;
    const isInputOrSelectFocused =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLSelectElement ||
      activeEl instanceof HTMLTextAreaElement ||
      targetEl instanceof HTMLInputElement ||
      targetEl instanceof HTMLSelectElement ||
      targetEl instanceof HTMLTextAreaElement;
    const isSearchFocused =
      (activeEl instanceof HTMLInputElement && activeEl === searchInputRef.current) ||
      (targetEl instanceof HTMLInputElement && targetEl === searchInputRef.current);

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setSearchQuery('');
      window.requestAnimationFrame(() => triggerRef.current?.focus());
      return;
    }
    // Let non-search inputs/selects inside popovers (e.g. overhangMm, top/bottom cap mode)
    // handle digits, Backspace, Space, Arrow keys, Enter, and Tab natively.
    if (isInputOrSelectFocused && !isSearchFocused) {
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      setOpen(false);
      setSearchQuery('');
      const dir = e.shiftKey ? 'prev' : 'next';
      window.requestAnimationFrame(() => onMoveCell?.(rowIdx, colIdx, dir));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        if (choiceListLength > 0) commitIndex(highlightIdx, false);
        else {
          setOpen(false);
          setSearchQuery('');
        }
        window.requestAnimationFrame(() => onNextPiece?.());
        return;
      }
      if (choiceListLength > 0) commitIndex(highlightIdx, true);
      return;
    }
    if (e.key === ' ' && !isSearchFocused) {
      e.preventDefault();
      e.stopPropagation();
      if (choiceListLength > 0) commitIndex(highlightIdx, false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (choiceListLength === 0) return;
      gridNavActiveRef.current = true;
      const step = meta.kind === 'ral' ? 3 : 1;
      setHighlightIdx(prev => (prev + step) % choiceListLength);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (choiceListLength === 0) return;
      gridNavActiveRef.current = true;
      const step = meta.kind === 'ral' ? 3 : 1;
      setHighlightIdx(prev => (prev - step + choiceListLength) % choiceListLength);
      return;
    }
    if (
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
      (!isSearchFocused || searchQuery.trim() === '' || gridNavActiveRef.current)
    ) {
      e.preventDefault();
      if (choiceListLength === 0) return;
      gridNavActiveRef.current = true;
      // In RTL, ArrowLeft visually moves to the next item (+1) and ArrowRight moves to the previous (-1)
      setHighlightIdx(
        prev => (prev + (e.key === 'ArrowLeft' ? 1 : -1) + choiceListLength) % choiceListLength,
      );
      return;
    }
    if (!isSearchFocused && /^[1-9]$/.test(faToEn(e.key))) {
      const idx = Number(faToEn(e.key)) - 1;
      if (idx < choiceListLength) {
        e.preventDefault();
        e.stopPropagation();
        commitIndex(idx, true);
      }
      return;
    }
    if (!isSearchFocused && (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete')) {
      e.preventDefault();
      resetToInherited(true);
    }
  };

  const currentBands: EdgeBands =
    meta.kind === 'pvc' && display.effectiveValue && typeof display.effectiveValue === 'object'
      ? (display.effectiveValue as EdgeBands)
      : {};

  const togglePvcEdge = (edgeKey: 'L1' | 'L2' | 'W1' | 'W2') => {
    const cur = Number(currentBands[edgeKey] ?? 0);
    const next: EdgeBands = { ...currentBands, [edgeKey]: cur > 0 ? 0 : 2 };
    onChangeOption(optionId, { state: 'VALUE', value: next });
  };

  const hingeCountEntry = resolvedTree['hardware.hingeCount'];
  const currentHingeCount =
    hingeCountEntry?.enabled && typeof hingeCountEntry.effectiveValue === 'number'
      ? hingeCountEntry.effectiveValue
      : 0;

  return (
    <Popover
      open={open}
      onOpenChange={nextOpen => {
        setOpen(nextOpen);
        if (!nextOpen) setSearchQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={`${meta.labelFa} ردیف ${rowIdx + 1}`}
          data-testid={`grid-opt-cell-${row.studioRowId}-${optionId}`}
          data-grid-cell="true"
          data-grid-row={rowIdx}
          data-grid-col={colIdx}
          data-ctx-row-id={row.studioRowId}
          data-ctx-cell-opt={optionId}
          data-ctx-col-key={optionId}
          title={`${meta.labelFa}: ${display.text} (Space بازکردن · راست‌کلیک کپی/پیست)`}
          onFocus={() => onActivateRow?.()}
          onKeyDown={handleTriggerKeyDown}
          onClick={e => {
            e.stopPropagation();
            onActivateRow?.();
          }}
          className={cn(
            'flex h-6 w-full items-center justify-between gap-0.5 overflow-hidden rounded-[2px] border px-1 text-right text-[11px] transition-colors focus:border-[#2f7fe0] focus:bg-[#142235] focus:text-white focus:outline-none focus:ring-1 focus:ring-[#2f7fe0]/50',
            open
              ? 'border-[#2f7fe0] bg-[#114c86] text-white'
              : display.isActive && !display.isInherited
                ? 'border-[#2f7fe0]/55 bg-[#114c86]/30 text-[#e0f2fe]'
                : display.isActive && display.isInherited
                  ? 'border-[#3c3e45] bg-[#1d1e21] text-[#b2b5bd]'
                  : 'border-[#33363e] bg-[#1b1c20] text-[#7d818b] hover:border-[#4a4d55] hover:text-[#d4d6dc]',
            !compactCell && 'h-7 px-2 text-[11.5px]',
          )}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            {meta.kind === 'miter' && display.isActive && (
              <MiterMiniBadge value={display.effectiveValue} />
            )}
            {meta.kind === 'doubling' && display.isActive && (
              <DoublingMiniBadge value={display.effectiveValue} baseThicknessMm={rowBaseThicknessMm} />
            )}
            {display.swatchHex && (
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-[1px] border border-black/40"
                style={{ backgroundColor: display.swatchHex }}
              />
            )}
            {!display.isInherited && display.isActive && (
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#5ca7f8]" />
            )}
            <span className="truncate">{compactCell ? display.shortText : display.text}</span>
          </span>
          <span className="shrink-0 text-[9px] opacity-60">▾</span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        dir="rtl"
        align="start"
        sideOffset={4}
        data-testid={`grid-opt-popover-${optionId}`}
        className={cn(
          'z-[110] rounded-[4px] border border-[#4a4d55] bg-[#242529] p-2.5 text-[#e8e9ec] shadow-2xl',
          meta.kind === 'doubling'
            ? 'max-h-[82vh] w-[392px] max-w-[95vw] overflow-y-auto'
            : meta.kind === 'miter'
              ? 'w-[356px] max-w-[94vw]'
              : 'w-64',
        )}
        onOpenAutoFocus={e => e.preventDefault()}
      >
        <div
          ref={popoverBodyRef}
          tabIndex={-1}
          onKeyDown={handlePopoverKeyDown}
          className="space-y-2 outline-none"
        >
          <div className="flex items-center justify-between border-b border-[#3c3e45] pb-1.5">
            <span className="text-[11.5px] font-semibold text-white">{meta.labelFa}</span>
            {!display.isInherited ? (
              <button
                type="button"
                onClick={() => resetToInherited(true)}
                className="inline-flex items-center gap-1 text-[10.5px] text-[#93c5fd] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>ارث‌بری</span>
              </button>
            ) : (
              <span className="text-[10px] text-[#7d818b]">پیش‌فرض</span>
            )}
          </div>

          {(meta.kind === 'enum' || meta.kind === 'hinge' || meta.kind === 'spec_enum') && (
            <>
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {(meta.choices ?? []).map((ch, idx) => {
                  const isActive = display.effectiveValue === ch.value;
                  const isHighlighted = idx === highlightIdx;
                  return (
                    <button
                      key={ch.value}
                      type="button"
                      data-testid={`grid-opt-choice-${optionId}-${ch.value}`}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => commitIndex(idx, false)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1 text-right text-[11.5px] transition-colors',
                        isHighlighted
                          ? 'bg-[#114c86] text-white ring-1 ring-[#2f7fe0]'
                          : isActive
                            ? 'bg-[#2d323c] text-[#93c5fd]'
                            : 'text-[#e1e3e8] hover:bg-[#303237]',
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <kbd className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#18191c] font-mono text-[10px] text-[#b2b5bd]">
                          {idx + 1}
                        </kbd>
                        <span>{ch.labelFa}</span>
                      </span>
                      {isActive && <Check className="h-3 w-3 text-[#5bb872]" />}
                    </button>
                  );
                })}
              </div>

              {optionId === 'decor.steelStrip' &&
                row.kind === 'FLAT_PANEL' &&
                onUpdateRow &&
                (display.effectiveValue === 'gold' ||
                  display.effectiveValue === 'silver' ||
                  display.effectiveValue === 'black') &&
                (() => {
                  const steelEl = (row.spec as StudioFlatPanelSpec)?.surface?.surfaceElements?.find(
                    el => el.kind === 'STEEL_STRIP',
                  ) as SteelStripElement | undefined;
                  const curWidth = steelEl?.widthMm ?? 10;
                  const curMount = steelEl?.mountMode ?? 'recessed';
                  const curOrient = steelEl?.orientation ?? 'VERTICAL';
                  return (
                    <div
                      data-testid="grid-steel-strip-detail-popover"
                      className="space-y-1.5 border-t border-[#3c3e45] pt-1.5 text-[10.5px]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[#b2b5bd]">عرض (mm):</span>
                        <div className="flex items-center gap-0.5">
                          {STEEL_STRIP_WIDTH_PRESETS.map(w => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                onUpdateRow(row.studioRowId, cur =>
                                  upsertSteelStripOnFlatPanel(cur, {
                                    variant: display.effectiveValue as SteelStripElement['variant'],
                                    widthMm: w,
                                  }),
                                )
                              }
                              className={cn(
                                'h-5 min-w-[22px] rounded-[2px] border px-1 font-mono text-[10px]',
                                curWidth === w
                                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                                  : 'border-[#3c3e45] bg-[#1d1e21] text-[#c4c9d4] hover:bg-[#303237]',
                              )}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#1d1e21]">
                          {(
                            [
                              ['recessed', 'توکار'],
                              ['surface', 'روکار'],
                            ] as const
                          ).map(([mode, lbl]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() =>
                                onUpdateRow(row.studioRowId, cur =>
                                  upsertSteelStripOnFlatPanel(cur, { mountMode: mode }),
                                )
                              }
                              className={cn(
                                'flex-1 py-0.5 text-[10px]',
                                curMount === mode
                                  ? 'bg-[#114c86] text-white'
                                  : 'text-[#b2b5bd] hover:text-white',
                              )}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#1d1e21]">
                          {(
                            [
                              ['VERTICAL', 'عمودی'],
                              ['HORIZONTAL', 'افقی'],
                            ] as const
                          ).map(([ori, lbl]) => (
                            <button
                              key={ori}
                              type="button"
                              onClick={() =>
                                onUpdateRow(row.studioRowId, cur =>
                                  upsertSteelStripOnFlatPanel(cur, { orientation: ori }),
                                )
                              }
                              className={cn(
                                'flex-1 py-0.5 text-[10px]',
                                curOrient === ori
                                  ? 'bg-[#114c86] text-white'
                                  : 'text-[#b2b5bd] hover:text-white',
                              )}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {meta.kind === 'hinge' &&
                display.effectiveValue &&
                display.effectiveValue !== 'none' && (
                  <div className="flex items-center justify-between border-t border-[#3c3e45] pt-1.5 text-[11px]">
                    <span className="text-[#b2b5bd]">تعداد گازور:</span>
                    <div className="flex items-center gap-1">
                      {[2, 3, 4, 5].map(cnt => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            onChangeOption('hardware.hingeCount', { state: 'VALUE', value: cnt })
                          }
                          className={cn(
                            'h-6 w-6 rounded-[2px] border font-mono text-[11px]',
                            currentHingeCount === cnt
                              ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                              : 'border-[#3c3e45] bg-[#1d1e21] text-[#c4c9d4] hover:bg-[#303237]',
                          )}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </>
          )}

          {meta.kind === 'column_caps' &&
            (() => {
              const platesConfig =
                row.kind === 'COLUMN'
                  ? ((row.spec as StudioColumnRowSpec)?.platesConfig ?? {})
                  : {};
              const topMode = getEffectiveCapMode(platesConfig.topCap);
              const bottomMode = getEffectiveCapMode(platesConfig.bottomCap);
              const heightMode: ColumnHeightMode =
                platesConfig.heightMode ?? 'FIXED_TOTAL_HEIGHT';
              const patchCap = (patch: {
                topCap?: { fitMode?: ColumnCapFitMode; overhangMm?: number };
                bottomCap?: { fitMode?: ColumnCapFitMode; overhangMm?: number };
                heightMode?: ColumnHeightMode;
              }) => {
                if (onUpdateRow && row.kind === 'COLUMN') {
                  onUpdateRow(row.studioRowId, cur => applyColumnCapsPatch(cur, patch));
                } else {
                  onChangeOption(optionId, {
                    state: 'VALUE',
                    value: {
                      ...platesConfig,
                      ...(patch.topCap
                        ? {
                            topCap: {
                              ...(platesConfig.topCap ?? {}),
                              ...patch.topCap,
                              enabled: (patch.topCap.fitMode ?? topMode) !== 'OPEN',
                            },
                          }
                        : {}),
                      ...(patch.bottomCap
                        ? {
                            bottomCap: {
                              ...(platesConfig.bottomCap ?? {}),
                              ...patch.bottomCap,
                              enabled: (patch.bottomCap.fitMode ?? bottomMode) !== 'OPEN',
                            },
                          }
                        : {}),
                      ...(patch.heightMode ? { heightMode: patch.heightMode } : {}),
                    },
                  });
                }
              };
              return (
                <div className="space-y-2">
                  <div className="space-y-0.5">
                    {CAP_QUICK_PRESETS.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`grid-opt-cap-preset-${p.id}`}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => commitIndex(idx, false)}
                        className={cn(
                          'flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-right text-[11px]',
                          idx === highlightIdx
                            ? 'bg-[#114c86] text-white ring-1 ring-[#2f7fe0]'
                            : 'text-[#e1e3e8] hover:bg-[#303237]',
                        )}
                      >
                        <kbd className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#18191c] font-mono text-[10px] text-[#b2b5bd]">
                          {idx + 1}
                        </kbd>
                        <span>{p.labelFa}</span>
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1.5 border-t border-[#3c3e45] pt-1.5 text-[10.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#b2b5bd]">سقف (بالا):</span>
                      <select
                        aria-label="حالت سقف ستون"
                        value={topMode}
                        onChange={e =>
                          patchCap({ topCap: { fitMode: e.target.value as ColumnCapFitMode } })
                        }
                        className="h-6 w-32 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1 text-[10.5px] text-white focus:border-[#2f7fe0] focus:outline-none"
                      >
                        {COLUMN_CAP_MODE_CHOICES.map(ch => (
                          <option key={ch.value} value={ch.value}>
                            {ch.labelFa}
                          </option>
                        ))}
                      </select>
                    </div>
                    {topMode === 'OVERLAY' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#9fa5b0]">لب‌پر سقف (mm):</span>
                        <StudioNumberInput
                          variant="raw"
                          min={0}
                          displayUnit={displayUnit}
                          value={platesConfig.topCap?.overhangMm ?? 0}
                          onCommit={mm => patchCap({ topCap: { fitMode: 'OVERLAY', overhangMm: mm } })}
                          className="h-6 w-16 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[10.5px] text-white"
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#b2b5bd]">کف (پایین):</span>
                      <select
                        aria-label="حالت کف ستون"
                        value={bottomMode}
                        onChange={e =>
                          patchCap({ bottomCap: { fitMode: e.target.value as ColumnCapFitMode } })
                        }
                        className="h-6 w-32 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1 text-[10.5px] text-white focus:border-[#2f7fe0] focus:outline-none"
                      >
                        {COLUMN_CAP_MODE_CHOICES.map(ch => (
                          <option key={ch.value} value={ch.value}>
                            {ch.labelFa}
                          </option>
                        ))}
                      </select>
                    </div>
                    {bottomMode === 'OVERLAY' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#9fa5b0]">لب‌پر کف (mm):</span>
                        <StudioNumberInput
                          variant="raw"
                          min={0}
                          displayUnit={displayUnit}
                          value={platesConfig.bottomCap?.overhangMm ?? 0}
                          onCommit={mm =>
                            patchCap({ bottomCap: { fitMode: 'OVERLAY', overhangMm: mm } })
                          }
                          className="h-6 w-16 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[10.5px] text-white"
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span className="text-[#9fa5b0]">ارتفاع:</span>
                      <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#18191c]">
                        {(
                          [
                            ['FIXED_TOTAL_HEIGHT', 'کل ثابت'],
                            ['FIXED_BODY_HEIGHT', 'اضافه شود'],
                          ] as const
                        ).map(([hm, lbl]) => (
                          <button
                            key={hm}
                            type="button"
                            onClick={() => patchCap({ heightMode: hm })}
                            className={cn(
                              'px-1.5 py-0.5 text-[10px]',
                              heightMode === hm
                                ? 'bg-[#114c86] text-white'
                                : 'text-[#9fa5b0] hover:text-white',
                            )}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

          {meta.kind === 'panel_cutouts' &&
            (() => {
              const feats: FaceFeatureOp[] =
                row.kind === 'FLAT_PANEL'
                  ? ((row.spec as StudioFlatPanelSpec)?.surface?.faceFeatures ?? [])
                  : [];
              return (
                <div className="space-y-2">
                  <div className="space-y-0.5">
                    {quickCutoutPresets.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`grid-opt-cutout-preset-${p.id}`}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => commitIndex(idx, false)}
                        className={cn(
                          'flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-right text-[11px]',
                          idx === highlightIdx
                            ? 'bg-[#114c86] text-white ring-1 ring-[#2f7fe0]'
                            : 'text-[#e1e3e8] hover:bg-[#303237]',
                        )}
                      >
                        <kbd className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#18191c] font-mono text-[10px] text-[#b2b5bd]">
                          {idx + 1}
                        </kbd>
                        <span className="truncate">{p.labelFa}</span>
                      </button>
                    ))}
                  </div>
                  {feats.length > 0 && (
                    <div className="max-h-28 space-y-1 overflow-y-auto border-t border-[#3c3e45] pt-1.5 text-[10.5px]">
                      {feats.map(f => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-1 rounded-[2px] border border-[#33363e] bg-[#18191c] px-1.5 py-0.5"
                        >
                          <span className="truncate text-[#d9dde4]">
                            {f.label ?? f.kind}
                            {f.kind === 'RECT_CUTOUT' || f.kind === 'WINDOW_OPENING'
                              ? ` (${Math.round(f.widthMm)}×${Math.round(f.heightMm)})`
                              : f.kind === 'CIRCULAR_HOLE'
                                ? ` (Ø${Math.round(f.diameterMm)})`
                                : f.kind === 'CORNER_NOTCH_L'
                                  ? ` (${Math.round(f.notchWidthMm)}×${Math.round(f.notchHeightMm)})`
                                  : ''}
                          </span>
                          <button
                            type="button"
                            aria-label="حذف برش"
                            onClick={() => {
                              if (onUpdateRow) {
                                onUpdateRow(row.studioRowId, cur => removePanelFeature(cur, f.id));
                              } else {
                                onChangeOption(optionId, {
                                  state: 'VALUE',
                                  value: feats.filter(x => x.id !== f.id),
                                });
                              }
                            }}
                            className="px-1 text-[#fca5a5] hover:text-white"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {onToggleExpandDrawer && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onToggleExpandDrawer();
                      }}
                      className="w-full rounded-[2px] border border-[#2f7fe0]/55 bg-[#114c86]/35 py-1 text-[10.5px] font-medium text-[#7dd3fc] hover:bg-[#114c86]/60"
                    >
                      ویرایش ابعاد و مختصات در زیرمنو ⌄
                    </button>
                  )}
                </div>
              );
            })()}

          {meta.kind === 'pvc' && (
            <div className="space-y-1.5">
              <div className="space-y-0.5">
                {PVC_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.labelFa}
                    type="button"
                    data-testid={`grid-opt-pvc-preset-${idx}`}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => commitIndex(idx, false)}
                    className={cn(
                      'flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-right text-[11.5px]',
                      idx === highlightIdx
                        ? 'bg-[#114c86] text-white ring-1 ring-[#2f7fe0]'
                        : 'text-[#e1e3e8] hover:bg-[#303237]',
                    )}
                  >
                    <kbd className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#18191c] font-mono text-[10px] text-[#b2b5bd]">
                      {idx + 1}
                    </kbd>
                    <span>{preset.labelFa}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-col items-center gap-1 rounded-[2px] border border-[#33363e] bg-[#18191c] p-2">
                <button
                  type="button"
                  onClick={() => togglePvcEdge('W1')}
                  className={cn(
                    'h-5 w-28 rounded-[2px] border font-mono text-[10px]',
                    Number(currentBands.W1 ?? 0) > 0
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                  )}
                >
                  W1: {Number(currentBands.W1 ?? 0)}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => togglePvcEdge('L2')}
                    className={cn(
                      'h-8 w-11 rounded-[2px] border font-mono text-[10px]',
                      Number(currentBands.L2 ?? 0) > 0
                        ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                        : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                    )}
                  >
                    R:{Number(currentBands.L2 ?? 0)}
                  </button>
                  <span className="w-16 text-center text-[10px] text-[#7d818b]">نمای درب</span>
                  <button
                    type="button"
                    onClick={() => togglePvcEdge('L1')}
                    className={cn(
                      'h-8 w-11 rounded-[2px] border font-mono text-[10px]',
                      Number(currentBands.L1 ?? 0) > 0
                        ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                        : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                    )}
                  >
                    L:{Number(currentBands.L1 ?? 0)}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => togglePvcEdge('W2')}
                  className={cn(
                    'h-5 w-28 rounded-[2px] border font-mono text-[10px]',
                    Number(currentBands.W2 ?? 0) > 0
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                  )}
                >
                  W2: {Number(currentBands.W2 ?? 0)}
                </button>
              </div>
            </div>
          )}

          {meta.kind === 'miter' && (
            <MiterDualSidePicker
              value={display.effectiveValue}
              showPresets
              compact
              highlightIdx={highlightIdx}
              onHoverPreset={setHighlightIdx}
              onSelectPreset={idx => commitIndex(idx, false)}
              onChange={nextMiter => {
                onChangeOption(optionId, { state: 'VALUE', value: nextMiter });
                const sum = formatMiterSummary(nextMiter);
                onNotify?.(`فارسی‌بر: ${sum.text}`);
              }}
            />
          )}

          {meta.kind === 'doubling' && (
            <DoublingPicker
              value={display.effectiveValue}
              baseThicknessMm={rowBaseThicknessMm}
              displayUnit={displayUnit}
              showPresets
              compact
              highlightIdx={highlightIdx}
              onHoverPreset={setHighlightIdx}
              onSelectPreset={idx => commitIndex(idx, false)}
              onChange={nextDoubling => {
                onChangeOption(optionId, { state: 'VALUE', value: nextDoubling });
                const sum = formatDoublingSummary(nextDoubling, rowBaseThicknessMm);
                onNotify?.(`دوبل‌کاری: ${sum.text}`);
              }}
            />
          )}

          {meta.kind === 'ral' && (
            <div className="space-y-1.5">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={e => {
                  gridNavActiveRef.current = false;
                  setSearchQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                placeholder="جستجوی کد یا نام رنگ..."
                className="h-7 w-full rounded-[2px] border border-[#4a4d55] bg-[#18191c] px-2 text-[11px] text-white focus:border-[#2f7fe0] focus:outline-none"
              />
              <div className="grid grid-cols-3 gap-1">
                {ralItems.map((sw, idx) => (
                  <button
                    key={sw.ralCode}
                    type="button"
                    title={`${sw.ralCode} — ${sw.nameFa}`}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => commitIndex(idx, false)}
                    className={cn(
                      'flex flex-col items-center gap-0.5 rounded-[2px] border p-1 text-[10px]',
                      idx === highlightIdx
                        ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                        : display.effectiveValue === sw.ralCode
                          ? 'border-[#5bb872] bg-[#28292d] text-white'
                          : 'border-[#33363e] bg-[#1c1e22] text-[#c4c9d4]',
                    )}
                  >
                    <span
                      className="h-4 w-full rounded-[1px] border border-black/30"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="font-mono">{sw.ralCode.replace(/^RAL\s*/i, '')}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {meta.kind === 'catalog' && (
            <div className="space-y-1.5">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={e => {
                  gridNavActiveRef.current = false;
                  setSearchQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                placeholder="جستجوی کد طرح..."
                className="h-7 w-full rounded-[2px] border border-[#4a4d55] bg-[#18191c] px-2 text-[11px] text-white focus:border-[#2f7fe0] focus:outline-none"
              />
              <div className="max-h-48 space-y-0.5 overflow-y-auto">
                {catalogItems.map((item, idx) => (
                  <button
                    key={item.code || '__plain__'}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => commitIndex(idx, false)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1 text-right text-[11px]',
                      idx === highlightIdx
                        ? 'bg-[#114c86] text-white'
                        : 'text-[#e1e3e8] hover:bg-[#303237]',
                    )}
                  >
                    <span className="truncate">{item.titleFa}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-[#7dd3fc]">
                      {item.code || '—'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-[#33363e] pt-1.5 text-[9.5px] text-[#8d939e]">
            <span>
              <kbd className="font-mono text-[#d4d6dc]">↑↓←→</kbd> حرکت
            </span>
            <span>
              <kbd className="font-mono text-[#d4d6dc]">Enter</kbd> ثبت
            </span>
            <span>
              <kbd className="font-mono text-[#d4d6dc]">Ctrl+Enter</kbd> اندازه بعدی
            </span>
            <span>
              <kbd className="font-mono text-[#d4d6dc]">Esc</kbd> بستن
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
