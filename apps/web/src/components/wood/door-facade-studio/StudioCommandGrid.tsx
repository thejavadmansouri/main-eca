'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Layers,
  Minus,
  Pencil,
  Plus,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  CanonicalBomItem,
  CompiledStudioRow,
  DfmIssue,
  DfmStatus,
  MaterialRole,
  OptionValue,
  StudioColumnRowSpec,
  StudioCompositeProjectSpec,
  StudioCurveArchRowSpec,
  StudioFlatPanelSpec,
  StudioProjectDefaults,
  StudioRow,
} from '@warehouse-os/wood-engine';
import {
  convertStudioRowType,
  createRowId,
  detectRowQuickEntryType,
  faToEn,
  formatMmForUnit,
  parseInputToMm,
  parseShorthandRowInput,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
  type StudioDisplayUnit,
} from './shorthand-parser';
import {
  applyCopyFaceToAllFacesMacro,
  applyDrawerStackSplitterMacro,
  applyMirrorSplitMacro,
} from './studio-macros';
import { CAD_THEME } from './cad-theme';
import { formatDfmIssueFa } from './dfm-messages-fa';
import { createPresetRow } from './studio-presets';
import { SelectiveCopyPopover } from './selective-copy-popover';
import { SmartPasteDialog } from './smart-paste-dialog';
import { StudioBomTableTab } from './StudioBomTableTab';
import { StudioColumnStavesTree } from './StudioColumnStavesTree';
import { StudioTemplatePickerDialog } from './StudioTemplatePickerDialog';
import { buildParametricColumnTemplatePayload } from '@/lib/studio-templates-api';
import { useStudioStore, type SelectiveCopyScope } from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';

export interface StudioCommandGridProps {
  storeHook?: typeof useStudioStore;
  onInspectDfm?: (rowId: string, issues: DfmIssue[]) => void;
}

const OFFCUT_ROLE_META: Record<
  MaterialRole,
  { labelFa: string; badgeClass: string; offcutPriority: boolean }
> = {
  VISIBLE_FACADE: {
    labelFa: 'نمایان (VISIBLE_FACADE)',
    badgeClass: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    offcutPriority: false,
  },
  HIDDEN_SUBSTRUCTURE: {
    labelFa: 'زیرسازی مخفی (HIDDEN_SUBSTRUCTURE)',
    badgeClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    offcutPriority: true,
  },
  LAMINATION_CORE: {
    labelFa: 'مغزی لمینیت (LAMINATION_CORE)',
    badgeClass: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
    offcutPriority: true,
  },
};

const DFM_DOT_STYLE: Record<DfmStatus, { dot: string; labelFa: string }> = {
  OK: { dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]', labelFa: 'تأیید مهندسی (OK)' },
  WARNING: { dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]', labelFa: 'هشدار (WARNING)' },
  BLOCKED: { dot: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]', labelFa: 'خطای ساخت (BLOCKED)' },
};

const ROW_KIND_BADGE: Record<StudioRow['kind'], { labelFa: string; cls: string }> = {
  FLAT_PANEL: { labelFa: 'درب / پنل', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  COLUMN: { labelFa: 'ستون چندوجهی', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  CURVE_ARCH: { labelFa: 'قوس / انحنا', cls: 'bg-teal-500/15 text-teal-300 border-teal-500/30' },
  COMPOSITE_PROJECT: { labelFa: 'پروژه ترکیبی', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
};

const FINISH_CHOICES = [
  { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان' },
  { value: 'MEMBRANE', labelFa: 'ممبران' },
  { value: 'VENEER', labelFa: 'روکش چوب' },
  { value: 'HIGHGLOSS', labelFa: 'هایگلاس' },
  { value: 'RAW', labelFa: 'خام' },
] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable || target.closest('[contenteditable="true"]')) return true;
  return false;
}

function getRowOptionVal(row: StudioRow, key: string): unknown {
  const opt = row.options?.[key];
  if (!opt) return undefined;
  if (opt.state === 'VALUE') return opt.value;
  if (opt.state === 'EXPLICIT_ZERO') return 0;
  return undefined;
}

function formatUniformOptionValue(opt: unknown, inheritedLabel: string): string {
  if (opt === null || opt === undefined) return inheritedLabel;
  if (typeof opt === 'object' && 'state' in opt) {
    const ov = opt as OptionValue<unknown>;
    if (ov.state === 'INHERITED') return inheritedLabel;
    if (ov.state === 'EXPLICIT_ZERO') return '0';
    if (ov.state === 'DISABLED') return 'غیرفعال';
    if (ov.state === 'VALUE') {
      return ov.value === null || ov.value === undefined ? inheritedLabel : String(ov.value);
    }
  }
  return String(opt);
}

function hasRowOverridesVsDefaults(row: StudioRow, defaults: StudioProjectDefaults): boolean {
  const opts = row.options ?? {};
  for (const [k, v] of Object.entries(opts)) {
    if (!v || v.state === 'INHERITED') continue;
    const defVal = defaults.options?.[k];
    if (JSON.stringify(v) !== JSON.stringify(defVal)) return true;
  }
  const sp = row.spec as Record<string, unknown>;
  if (
    typeof sp.thicknessMm === 'number' &&
    typeof defaults.thicknessMm === 'number' &&
    sp.thicknessMm !== defaults.thicknessMm
  ) {
    return true;
  }
  if (
    typeof sp.materialId === 'string' &&
    typeof defaults.materialId === 'string' &&
    sp.materialId !== defaults.materialId
  ) {
    return true;
  }
  if (sp.pressOversizePerSideMm && (sp.pressOversizePerSideMm as OptionValue<unknown>).state !== 'INHERITED') {
    return true;
  }
  if (
    sp.cncTrimOversizePerSideMm &&
    (sp.cncTrimOversizePerSideMm as OptionValue<unknown>).state !== 'INHERITED'
  ) {
    return true;
  }
  return false;
}

function readRowDims(row: StudioRow): { wMm?: number; hMm?: number; dim1Label: string; dim2Label: string } {
  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    return { wMm: sp.widthMm, hMm: sp.heightMm, dim1Label: 'عرض', dim2Label: 'ارتفاع' };
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const cs = (sp.columnSpec ?? {}) as Record<string, unknown>;
    const colKind = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
    let wMm: number | undefined;
    let hMm: number | undefined = typeof cs.heightMm === 'number' ? cs.heightMm : undefined;
    if (colKind === 'REGULAR') {
      wMm = typeof cs.diameterMm === 'number' ? cs.diameterMm : undefined;
    } else if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
      wMm = typeof cs.widthMm === 'number' ? cs.widthMm : undefined;
    } else if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
      const strips = Array.isArray(cs.strips) ? (cs.strips as Array<Record<string, unknown>>) : [];
      const staves = Array.isArray(cs.staves) ? (cs.staves as Array<Record<string, unknown>>) : [];
      if (staves.length > 0) {
        const total = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
        wMm = total > 0 ? Math.round((total + Number.EPSILON) * 100) / 100 : undefined;
        if (hMm === undefined && typeof staves[0]?.heightMm === 'number') {
          hMm = staves[0].heightMm as number;
        }
      } else if (strips.length > 0) {
        const total = strips.reduce(
          (sum, st) => sum + Number(st.widthMm ?? 0) * Math.max(1, Number(st.quantity ?? 1)),
          0,
        );
        wMm = total > 0 ? Math.round((total + Number.EPSILON) * 100) / 100 : undefined;
        if (hMm === undefined && typeof strips[0]?.heightMm === 'number') {
          hMm = strips[0].heightMm as number;
        }
      }
    } else if (colKind === 'CUSTOM_POLYGON') {
      const verts = Array.isArray(cs.vertices) ? (cs.vertices as Array<{ xMm: number; yMm: number }>) : [];
      if (verts.length > 0) {
        const xs = verts.map(v => v.xMm);
        const span = Math.max(...xs) - Math.min(...xs);
        wMm = span > 0 ? Math.round((span + Number.EPSILON) * 100) / 100 : undefined;
      }
    }
    return {
      wMm,
      hMm,
      dim1Label: colKind === 'REGULAR' ? 'قطر' : 'عرض',
      dim2Label: 'ارتفاع',
    };
  }
  if (row.kind === 'COMPOSITE_PROJECT') {
    const sp = row.spec as StudioCompositeProjectSpec;
    const subItems = Array.isArray(sp?.subItems) ? sp.subItems : [];
    const maxX = subItems.reduce(
      (m, s) => Math.max(m, (s.transform3D?.xMm ?? 0) + 400),
      0,
    );
    const maxY = subItems.reduce(
      (m, s) => Math.max(m, (s.transform3D?.yMm ?? 0) + 800),
      0,
    );
    return {
      wMm: maxX > 0 ? Math.round(maxX) : 1200,
      hMm: maxY > 0 ? Math.round(maxY) : 2400,
      dim1Label: 'بازه X',
      dim2Label: 'ارتفاع',
    };
  }
  const sp = row.spec as StudioCurveArchRowSpec;
  const cs = (sp.curveArchSpec ?? {}) as Record<string, unknown>;
  const arc = (cs.arc ?? {}) as Record<string, unknown>;
  return {
    wMm: typeof arc.finishedRadiusMm === 'number' ? arc.finishedRadiusMm : undefined,
    hMm: typeof cs.heightMm === 'number' ? cs.heightMm : undefined,
    dim1Label: 'شعاع',
    dim2Label: 'ارتفاع',
  };
}

function computeSpacingForCount(spanMm: number, targetCount: number): number {
  const targetIntervals = Math.max(1, targetCount - 1);
  if (targetIntervals === 1) return Math.round((spanMm + 1) * 100) / 100;
  const low = spanMm / targetIntervals;
  const high = spanMm / (targetIntervals - 1);
  const mid = (low + high) * 0.5;
  const candidate = Math.round(mid * 10) / 10;
  if (candidate > 0 && Math.max(1, Math.ceil(spanMm / candidate)) === targetIntervals) {
    return candidate;
  }
  return Math.round((low + (high - low) * 0.25) * 100) / 100;
}

function deriveFaceIdFromPartKey(row: StudioRow, item: CanonicalBomItem): string | null {
  if (row.kind !== 'COLUMN') return null;
  if (item.faceId) return item.faceId;
  const pk = item.partKey;
  const staveMatch = /^(?:stave|face)-(\d+)$/.exec(pk);
  if (staveMatch) return `face-${staveMatch[1]}`;
  const stripMatch = /^strip-(.+)$/.exec(pk);
  if (stripMatch) return stripMatch[1]!;
  return null;
}

function makeDefaultColumnRow(thicknessMm = 18): StudioRow {
  return createPresetRow('col_customer_6stave', {
    rowId: createRowId('col'),
    thicknessMm,
  });
}

function makeDefaultCurveRow(): StudioRow {
  return createPresetRow('coffee_bar_concave', {
    rowId: createRowId('curve'),
  });
}

export function StudioCommandGrid({
  storeHook = useStudioStore,
  onInspectDfm,
}: StudioCommandGridProps) {
  const store = storeHook();
  const {
    draft,
    compiledPlan,
    activeRowId,
    selectedRowIds,
    displayUnit,
    activeBottomTab,
    setActiveRow,
    setSelectedRows,
    setActiveBottomTab,
    openInspectorForStave,
    applyTemplateSnapshot,
    addRow,
    updateRow,
    updateRowsBulk,
    deleteRows,
    duplicateRow,
    selectiveCopyRow,
    runBatchCommand,
    getMixedSelectionState,
    focusPartForEditing,
  } = store;

  const [shorthandInput, setShorthandInput] = useState('');
  const [quickEntryType, setQuickEntryType] = useState<QuickEntryPartType>('DOOR');
  const [shorthandError, setShorthandError] = useState<string | null>(null);
  const [expandedBomIds, setExpandedBomIds] = useState<Record<string, boolean>>({});
  const [openDfmRowId, setOpenDfmRowId] = useState<string | null>(null);
  const [smartPasteOpen, setSmartPasteOpen] = useState(false);
  const [copyPopoverRow, setCopyPopoverRow] = useState<StudioRow | null>(null);
  const [columnTemplateRow, setColumnTemplateRow] = useState<StudioRow | null>(null);
  const [macroNotice, setMacroNotice] = useState<string | null>(null);

  const shorthandRef = useRef<HTMLInputElement | null>(null);
  const gridBodyRef = useRef<HTMLTableSectionElement | null>(null);
  const pendingFocusQtyRowIdRef = useRef<string | null>(null);

  const compiledByRowId = useMemo(() => {
    const map = new Map<string, CompiledStudioRow>();
    for (const r of compiledPlan.rows) {
      map.set(r.studioRowId, r);
    }
    return map;
  }, [compiledPlan.rows]);

  const handleAddFlatDoor = () => {
    const nextRow: StudioRow = {
      studioRowId: createRowId('row'),
      label: `درب ${draft.rows.length + 1}`,
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        partName: `درب ${draft.rows.length + 1}`,
        widthMm: 450,
        heightMm: 720,
        ...(draft.projectDefaults?.thicknessMm
          ? { thicknessMm: draft.projectDefaults.thicknessMm }
          : {}),
      },
    };
    addRow(nextRow);
  };

  const handleAddColumn = () => addRow(makeDefaultColumnRow(draft.projectDefaults?.thicknessMm ?? 18));
  const handleAddFilletedColumn = () =>
    addRow(
      createPresetRow('col_rect_filleted_r100', {
        rowId: createRowId('col-fillet'),
        thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
      }),
    );
  const handleAddCoffeeBarProject = () =>
    addRow(
      createPresetRow('coffee_bar_project_classic', {
        rowId: createRowId('coffeebar'),
        thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
      }),
    );
  const handleAddCurve = () => addRow(makeDefaultCurveRow());
  const handleAddHoodArch = () => addRow(createPresetRow('hood_canopy_convex', { rowId: createRowId('hood') }));

  const handleSubmitShorthand = () => {
    const res = parseShorthandRowInput(shorthandInput, displayUnit, {
      rowOrder: draft.rows.length,
      defaultThicknessMm: draft.projectDefaults?.thicknessMm,
      partType: quickEntryType,
    });
    if (!res.ok) {
      setShorthandError(res.errorFa);
      return;
    }
    setShorthandError(null);
    pendingFocusQtyRowIdRef.current = res.row.studioRowId;
    addRow(res.row);
    setShorthandInput('');
  };

  // Focus newly inserted row's quantity cell cleanly after Enter in Quick Entry or CMD bar
  useEffect(() => {
    const targetId = pendingFocusQtyRowIdRef.current;
    if (!targetId || !gridBodyRef.current) return;
    const qtyEl = gridBodyRef.current.querySelector<HTMLInputElement>(
      `input[data-row-qty="${targetId}"]`,
    );
    if (qtyEl) {
      pendingFocusQtyRowIdRef.current = null;
      qtyEl.focus();
      qtyEl.select();
    }
  }, [draft.rows]);

  useEffect(() => {
    const onFocusQtyEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ rowId?: string }>).detail;
      if (!detail?.rowId) return;
      pendingFocusQtyRowIdRef.current = detail.rowId;
      window.requestAnimationFrame(() => {
        const qtyEl = gridBodyRef.current?.querySelector<HTMLInputElement>(
          `input[data-row-qty="${detail.rowId}"]`,
        );
        if (qtyEl) {
          pendingFocusQtyRowIdRef.current = null;
          qtyEl.focus();
          qtyEl.select();
        }
      });
    };
    const onToggleBomEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ rowId?: string }>).detail;
      if (!detail?.rowId) return;
      setExpandedBomIds(prev => ({
        ...prev,
        [detail.rowId!]: !prev[detail.rowId!],
      }));
    };
    window.addEventListener('kardo:focus-row-qty', onFocusQtyEvent);
    window.addEventListener('kardo:toggle-bom', onToggleBomEvent);
    return () => {
      window.removeEventListener('kardo:focus-row-qty', onFocusQtyEvent);
      window.removeEventListener('kardo:toggle-bom', onToggleBomEvent);
    };
  }, []);

  // Global & non-conflicting shortcuts (reads freshest store state to prevent stale closures)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const liveStore = storeHook.getState();

      // Alt+M -> Mirror / split macro with 3mm reveal
      if (e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) {
        e.preventDefault();
        const result = applyMirrorSplitMacro(liveStore);
        setMacroNotice(result.messageFa);
        return;
      }

      // Alt+1..4 -> Global row creation / Smart Paste shortcuts (safe inside inputs)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          const nextRow: StudioRow = {
            studioRowId: createRowId('row'),
            label: `درب ${liveStore.draft.rows.length + 1}`,
            quantity: 1,
            kind: 'FLAT_PANEL',
            spec: {
              productCategory: 'DOOR',
              partName: `درب ${liveStore.draft.rows.length + 1}`,
              widthMm: 450,
              heightMm: 720,
              ...(liveStore.draft.projectDefaults?.thicknessMm
                ? { thicknessMm: liveStore.draft.projectDefaults.thicknessMm }
                : {}),
            },
          };
          liveStore.addRow(nextRow);
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          liveStore.addRow(makeDefaultColumnRow(liveStore.draft.projectDefaults?.thicknessMm ?? 18));
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          liveStore.addRow(makeDefaultCurveRow());
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setSmartPasteOpen(true);
          return;
        }
      }

      // Single-key 1..4 MUST be strictly ignored inside form inputs/textareas/selects/contenteditable
      if (isEditableTarget(e.target)) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        const targetId = liveStore.activeRowId ?? liveStore.draft.rows[0]?.studioRowId;
        if (!targetId) return;
        const finishMap: Record<string, string> = {
          '1': 'POLYURETHANE',
          '2': 'MEMBRANE',
          '3': 'VENEER',
          '4': 'HIGHGLOSS',
        };
        const chosenFinish = finishMap[e.key];
        if (!chosenFinish) return;
        e.preventDefault();
        liveStore.updateRow(targetId, row => ({
          ...row,
          options: {
            ...(row.options ?? {}),
            'finish.coating': { state: 'VALUE', value: chosenFinish },
          },
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [storeHook]);

  const handleCellEnterAdvance = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const tbody = gridBodyRef.current;
    if (!tbody) return;
    const nextSameRow = tbody.querySelector<HTMLInputElement>(
      `input[data-grid-row="${rowIdx}"][data-grid-col="${colIdx + 1}"]`,
    );
    if (nextSameRow) {
      nextSameRow.focus();
      nextSameRow.select();
      return;
    }
    const nextRowFirst = tbody.querySelector<HTMLInputElement>(
      `input[data-grid-row="${rowIdx + 1}"][data-grid-col="0"]`,
    );
    if (nextRowFirst) {
      nextRowFirst.focus();
      nextRowFirst.select();
    }
  };

  const toggleSelectRow = (rowId: string, checked: boolean) => {
    if (checked) {
      setSelectedRows(Array.from(new Set([...selectedRowIds, rowId])));
    } else {
      setSelectedRows(selectedRowIds.filter(id => id !== rowId));
    }
  };

  const toggleSelectAll = (checked: boolean) => {
    setSelectedRows(checked ? draft.rows.map(r => r.studioRowId) : []);
  };

  const allSelected = draft.rows.length > 0 && selectedRowIds.length === draft.rows.length;
  const multiSelected = selectedRowIds.length > 1;

  const mixedFinish = multiSelected
    ? getMixedSelectionState('finish.coating', selectedRowIds)
    : null;
  const mixedRal = multiSelected ? getMixedSelectionState('finish.ralColor', selectedRowIds) : null;
  const mixedHinge = multiSelected
    ? getMixedSelectionState('hardware.hingeSide', selectedRowIds)
    : null;

  const activeRow = draft.rows.find(r => r.studioRowId === activeRowId) ?? null;

  const handleDimensionMmUpdate = (row: StudioRow, which: 'dim1' | 'dim2', mm: number) => {
    if (!Number.isFinite(mm) || mm <= 0) return;

    updateRow(row.studioRowId, current => {
      if (current.kind === 'FLAT_PANEL') {
        const sp = { ...(current.spec as StudioFlatPanelSpec) };
        if (which === 'dim1') sp.widthMm = mm;
        else sp.heightMm = mm;
        return { ...current, spec: sp as unknown as Record<string, unknown> };
      }
      if (current.kind === 'COLUMN') {
        const sp = { ...(current.spec as StudioColumnRowSpec) };
        const cs = { ...((sp.columnSpec ?? {}) as Record<string, unknown>) };
        const colKind = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
        const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
        if (which === 'dim1') {
          if (colKind === 'REGULAR') {
            cs.diameterMm = mm;
          } else if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
            cs.widthMm = mm;
          } else if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
            if (Array.isArray(cs.staves) && cs.staves.length > 0) {
              const staves = cs.staves as Array<Record<string, unknown>>;
              const total = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
              if (total > 0) {
                const scale = mm / total;
                cs.staves = staves.map(st => ({
                  ...st,
                  widthMm: Math.max(1, round2(Number(st.widthMm ?? 0) * scale)),
                }));
              }
            }
            if (Array.isArray(cs.strips) && cs.strips.length > 0) {
              const strips = cs.strips as Array<Record<string, unknown>>;
              const total = strips.reduce(
                (sum, st) => sum + Number(st.widthMm ?? 0) * Math.max(1, Number(st.quantity ?? 1)),
                0,
              );
              if (total > 0) {
                const scale = mm / total;
                cs.strips = strips.map(st => ({
                  ...st,
                  widthMm: Math.max(1, round2(Number(st.widthMm ?? 0) * scale)),
                }));
              }
            }
            if (Array.isArray(cs.faces) && cs.faces.length > 0) {
              const faces = cs.faces as Array<Record<string, unknown>>;
              const total = faces.reduce((sum, f) => sum + Number(f.widthMm ?? 0), 0);
              if (total > 0) {
                const scale = mm / total;
                cs.faces = faces.map(f =>
                  typeof f.widthMm === 'number'
                    ? { ...f, widthMm: Math.max(1, round2(f.widthMm * scale)) }
                    : f,
                );
              }
            }
          } else if (colKind === 'CUSTOM_POLYGON') {
            if (Array.isArray(cs.vertices) && cs.vertices.length > 0) {
              const verts = cs.vertices as Array<{ xMm: number; yMm: number }>;
              const minX = Math.min(...verts.map(v => v.xMm));
              const maxX = Math.max(...verts.map(v => v.xMm));
              const curSpan = maxX - minX;
              if (curSpan > 0) {
                const scaleX = mm / curSpan;
                cs.vertices = verts.map(v => ({
                  ...v,
                  xMm: round2(minX + (v.xMm - minX) * scaleX),
                }));
              }
            }
          }
        } else {
          if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
            if (Array.isArray(cs.staves) && cs.staves.length > 0) {
              cs.staves = (cs.staves as Array<Record<string, unknown>>).map(st => ({
                ...st,
                heightMm: mm,
              }));
            }
            if (Array.isArray(cs.strips) && cs.strips.length > 0) {
              cs.strips = (cs.strips as Array<Record<string, unknown>>).map(st => ({
                ...st,
                heightMm: mm,
              }));
            }
            if (cs.mode === 'PARAMETRIC_ASSEMBLY' || 'heightMm' in cs) {
              cs.heightMm = mm;
            }
          } else {
            cs.heightMm = mm;
          }
        }
        sp.columnSpec = cs;
        return { ...current, spec: sp as unknown as Record<string, unknown> };
      }
      if (current.kind === 'COMPOSITE_PROJECT') {
        return current;
      }
      const sp = { ...(current.spec as StudioCurveArchRowSpec) };
      const cs = { ...((sp.curveArchSpec ?? {}) as Record<string, unknown>) };
      if (which === 'dim1') {
        cs.arc = { ...((cs.arc ?? {}) as Record<string, unknown>), finishedRadiusMm: mm };
      } else {
        cs.heightMm = mm;
      }
      sp.curveArchSpec = cs;
      return { ...current, spec: sp as unknown as Record<string, unknown> };
    });
  };

  return (
    <section
      dir="rtl"
      data-testid="studio-command-grid"
      className={`flex h-full flex-col ${CAD_THEME.panelBg}`}
    >
      {/* Bottom Split Tabs: Tab 1 "درخت طراحی لت‌ها" | Tab 2 "BOM تولیدی" */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a3d45] bg-[#1c1e22] px-2.5 py-1">
        <div role="tablist" aria-label="تب‌های جدول استودیو" className="inline-flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeBottomTab === 'staves_tree'}
            data-testid="bottom-tab-staves_tree"
            onClick={() => setActiveBottomTab('staves_tree')}
            className={`rounded border px-2.5 py-0.5 text-[11px] font-medium transition ${
              activeBottomTab === 'staves_tree' ? CAD_THEME.pillActive : CAD_THEME.pillIdle
            }`}
          >
            درخت طراحی لت‌ها
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBottomTab === 'bom_table'}
            data-testid="bottom-tab-bom_table"
            onClick={() => setActiveBottomTab('bom_table')}
            className={`rounded border px-2.5 py-0.5 text-[11px] font-medium transition ${
              activeBottomTab === 'bom_table' ? CAD_THEME.pillActive : CAD_THEME.pillIdle
            }`}
          >
            BOM تولیدی ({compiledPlan.bomItems.length})
          </button>
        </div>

        <span className="text-[10px] text-[#9ca3af]">
          {activeBottomTab === 'staves_tree'
            ? 'ورود سریع، درخت لت‌ها و تنظیمات ۱-کلیکی'
            : 'خروجی تجمیع‌شده قطعات، مسیر تولید و برش‌لیست'}
        </span>
      </div>

      {activeBottomTab === 'bom_table' ? (
        <StudioBomTableTab />
      ) : (
        <>
      {/* Top Command Toolbar: Shorthand Entry + Add Row + Smart Paste + Macros */}
      <div className="flex shrink-0 flex-nowrap items-center justify-between gap-1.5 overflow-x-auto whitespace-nowrap border-b border-[#3a3d45] bg-[#2a2d34] px-2 py-1">
        <div className="flex shrink-0 flex-nowrap items-center gap-1">
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSubmitShorthand();
            }}
            className="flex shrink-0 items-center gap-1"
          >
            <select
              aria-label="نوع قطعه ورود سریع"
              data-testid="quick-entry-type-select"
              value={quickEntryType}
              onChange={e => setQuickEntryType(e.target.value as QuickEntryPartType)}
              className="h-6 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 text-[10.5px] font-medium text-[#7dd3fc] focus:border-[#38bdf8] focus:outline-none"
            >
              {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                <option key={opt.type} value={opt.type} className="bg-[#24262b] text-[#f3f4f6]">
                  {opt.labelFa}
                </option>
              ))}
            </select>
            <input
              ref={shorthandRef}
              type="text"
              data-testid="quick-entry-shorthand-input"
              aria-label="ورود سریع شورت‌هند"
              value={shorthandInput}
              onChange={e => {
                setShorthandInput(e.target.value);
                if (shorthandError) setShorthandError(null);
              }}
              placeholder={
                quickEntryType === 'COLUMN'
                  ? displayUnit === 'cm'
                    ? 'ستون: 30 240 1 8ضلع'
                    : 'ستون: 300*2400*1'
                  : quickEntryType === 'CURVE_ARCH'
                    ? displayUnit === 'cm'
                      ? 'قوس: 36 35 1'
                      : 'قوس: 360*350*1'
                    : displayUnit === 'cm'
                      ? 'ورود سریع: 40 72 2 چ (سانتی‌متر)'
                      : 'ورود سریع: 400*716*2 چ (میلی‌متر)'
              }
              className="h-6 w-44 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-[11px] text-[#f3f4f6] placeholder:text-[#8b929e] focus:border-[#38bdf8] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded bg-[#0284c7] px-2 text-[11px] font-medium text-white hover:bg-[#0ea5e9]"
            >
              <Plus className="h-3 w-3" />
              <span>درج</span>
            </button>
          </form>

          <button
            type="button"
            onClick={handleAddFlatDoor}
            title="افزودن درب/پنل (Alt+1)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
          >
            <Plus className="h-3 w-3 text-[#38bdf8]" />
            <span>درب</span>
          </button>
          <button
            type="button"
            data-testid="grid-add-column-btn"
            onClick={handleAddColumn}
            title="افزودن ستون لته‌ای (Alt+2)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
          >
            <Plus className="h-3 w-3 text-violet-300" />
            <span>ستون لته‌ای</span>
          </button>
          <button
            type="button"
            data-testid="grid-add-filleted-col-btn"
            onClick={handleAddFilletedColumn}
            title="افزودن ستون مستطیلی گوشه‌گرد / فیلت‌دار (R100)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-2 text-[11px] text-violet-200 hover:bg-violet-500/25"
          >
            <Plus className="h-3 w-3 text-violet-300" />
            <span>ستون فیلت</span>
          </button>
          <button
            type="button"
            data-testid="grid-add-coffeebar-btn"
            onClick={handleAddCoffeeBarProject}
            title="افزودن پروژه ترکیبی کافی‌بار"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 text-[11px] text-amber-200 hover:bg-amber-500/25"
          >
            <Plus className="h-3 w-3 text-amber-300" />
            <span>کافی‌بار</span>
          </button>
          <button
            type="button"
            onClick={handleAddHoodArch}
            title="افزودن هلال هود"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#38bdf8]/40 bg-[#0284c7]/20 px-2 text-[11px] text-[#7dd3fc] hover:bg-[#0284c7]/35"
          >
            <Plus className="h-3 w-3" />
            <span>هلال هود</span>
          </button>
          <button
            type="button"
            onClick={handleAddCurve}
            title="افزودن قوس (Alt+3)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
          >
            <Plus className="h-3 w-3 text-teal-300" />
            <span>قوس</span>
          </button>
          <button
            type="button"
            onClick={() => setSmartPasteOpen(true)}
            title="درج هوشمند از اکسل (Alt+4)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 text-[11px] text-emerald-300 hover:bg-emerald-500/25"
          >
            <ClipboardPaste className="h-3 w-3" />
            <span>اکسل / Smart Paste</span>
          </button>
        </div>

        {/* Macros Toolbar */}
        <div className="flex shrink-0 flex-nowrap items-center gap-1">
          <button
            type="button"
            onClick={() => setMacroNotice(applyMirrorSplitMacro(store).messageFa)}
            title="تقسیم درب به دو لنگه قرینه با درز ۳mm (Alt+M)"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[11px] text-[#e5e7eb] hover:bg-[#383c45]"
          >
            <Scissors className="h-3 w-3 text-amber-300" />
            <span>زوج‌لنگه (Alt+M)</span>
          </button>
          <button
            type="button"
            onClick={() => setMacroNotice(applyDrawerStackSplitterMacro(store, 3).messageFa)}
            title="تقسیم ارتفاع پنل به ۳ پیشانی کشو"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 text-[11px] text-[#e5e7eb] hover:bg-[#383c45]"
          >
            <Layers className="h-3 w-3 text-[#7dd3fc]" />
            <span>تقسیم ۳ کشو</span>
          </button>
          {activeRow?.kind === 'COLUMN' && (
            <button
              type="button"
              onClick={() => setMacroNotice(applyCopyFaceToAllFacesMacro(store).messageFa)}
              title="کپی طرح وجه فعال روی همه وجوه ستون"
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-violet-400/40 bg-violet-500/15 px-2 text-[11px] text-violet-200 hover:bg-violet-500/25"
            >
              <Wand2 className="h-3 w-3" />
              <span>کپی به همه وجوه</span>
            </button>
          )}
        </div>
      </div>

      {shorthandError && (
        <div className="border-b border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-300">
          {shorthandError}
        </div>
      )}

      {macroNotice && (
        <div
          data-testid="macro-notice"
          className="flex items-center justify-between border-b border-sky-500/30 bg-sky-950/40 px-3 py-1 text-xs text-sky-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            {macroNotice}
          </span>
          <button
            type="button"
            onClick={() => setMacroNotice(null)}
            className="text-[11px] text-slate-400 hover:text-white"
          >
            بستن
          </button>
        </div>
      )}

      {/* Multi-Select Mixed-Aware Bulk Edit Bar */}
      {multiSelected && (
        <div
          data-testid="bulk-edit-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/30 px-3 py-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              ویرایش گروهی ({selectedRowIds.length} ردیف)
            </span>

            {/* Coating Mixed Badge + Bulk Picker */}
            <div className="flex items-center gap-1">
              <span className="text-slate-400">پوشش:</span>
              {mixedFinish?.kind === 'MIXED' ? (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] text-amber-200">
                  چندمقداره ({mixedFinish.distinctCount})
                </span>
              ) : (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
                  {formatUniformOptionValue(mixedFinish?.value, 'ارث‌بری')}
                </span>
              )}
              <select
                aria-label="تغییر گروهی پوشش"
                defaultValue=""
                onChange={e => {
                  if (!e.target.value) return;
                  updateRowsBulk(selectedRowIds, r => ({
                    ...r,
                    options: {
                      ...(r.options ?? {}),
                      'finish.coating': { state: 'VALUE', value: e.target.value },
                    },
                  }));
                }}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px]"
              >
                <option value="">اعمال پوشش...</option>
                {FINISH_CHOICES.map(f => (
                  <option key={f.value} value={f.value}>
                    {f.labelFa}
                  </option>
                ))}
              </select>
            </div>

            {/* RAL Mixed Indicator */}
            <div className="flex items-center gap-1">
              <span className="text-slate-400">RAL:</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] ${
                  mixedRal?.kind === 'MIXED'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-slate-800 text-slate-200'
                }`}
              >
                {mixedRal?.kind === 'MIXED'
                  ? `چندمقداره (${mixedRal.distinctCount})`
                  : formatUniformOptionValue(mixedRal?.value, 'پیش‌فرض')}
              </span>
            </div>

            {/* Hinge Mixed Indicator */}
            <div className="flex items-center gap-1">
              <span className="text-slate-400">لولا:</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] ${
                  mixedHinge?.kind === 'MIXED'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-slate-800 text-slate-200'
                }`}
              >
                {mixedHinge?.kind === 'MIXED'
                  ? `چندمقداره (${mixedHinge.distinctCount})`
                  : formatUniformOptionValue(mixedHinge?.value, 'تعیین‌نشده')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => deleteRows(selectedRowIds)}
            className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/25"
          >
            <Trash2 className="h-3 w-3" />
            <span>حذف انتخاب‌شده‌ها</span>
          </button>
        </div>
      )}

      {/* Unified Command Grid Table */}
      <div className="min-h-0 flex-1 overflow-auto bg-[#212328]">
        <table className="w-full border-collapse text-right text-[11.5px]">
          <thead className="sticky top-0 z-10 border-b border-[#3a3d45] bg-[#2a2d34] text-[10.5px] text-[#c4c9d4]">
            <tr>
              <th className="w-8 px-2 py-1.5 text-center">
                <input
                  type="checkbox"
                  aria-label="انتخاب همه ردیف‌ها"
                  checked={allSelected}
                  onChange={e => toggleSelectAll(e.target.checked)}
                  className="accent-sky-500"
                />
              </th>
              <th className="w-8 px-1 py-1.5 text-center">BOM</th>
              <th className="px-2 py-1.5">نوع / عنوان</th>
              <th className="px-2 py-1.5">عرض / قطر ({displayUnit})</th>
              <th className="px-2 py-1.5">ارتفاع ({displayUnit})</th>
              <th className="w-16 px-2 py-1.5">تعداد</th>
              <th className="px-2 py-1.5">برش نهایی (موتور مهندسی)</th>
              <th className="w-20 px-2 py-1.5 text-center">وضعیت DFM</th>
              <th className="px-2 py-1.5 text-left">ابزار</th>
            </tr>
          </thead>

          <tbody ref={gridBodyRef} className="divide-y divide-[#33363e]">
            {draft.rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-6 text-center text-[#9ca3af]">
                  ردیفی ثبت نشده است. از ابزارهای سمت راست (هلال هود، کافی‌بار، ستون، درب) یا ورود
                  سریع (<span className="font-mono text-[#7dd3fc]">400*716*2</span>) استفاده کنید.
                </td>
              </tr>
            )}

            {draft.rows.map((row, rowIdx) => {
              const compiled = compiledByRowId.get(row.studioRowId);
              const isActive = row.studioRowId === activeRowId;
              const isSelected = selectedRowIds.includes(row.studioRowId);
              const isExpanded = Boolean(expandedBomIds[row.studioRowId]);
              const dims = readRowDims(row);
              const kindMeta = ROW_KIND_BADGE[row.kind];
              const dfmStatus: DfmStatus = compiled?.dfmStatus ?? 'OK';
              const dfmMeta = DFM_DOT_STYLE[dfmStatus];
              const firstCut = compiled?.bomItems[0]?.cutDims;
              const hasOverride = hasRowOverridesVsDefaults(row, draft.projectDefaults ?? {});
              const ralBadge = getRowOptionVal(row, 'finish.ralColor');

              return (
                <React.Fragment key={row.studioRowId}>
                  <tr
                    data-row-id={row.studioRowId}
                    data-ctx-row-id={row.studioRowId}
                    onClick={() => setActiveRow(row.studioRowId)}
                    className={`transition ${
                      isActive
                        ? 'bg-sky-950/35'
                        : isSelected
                          ? 'bg-slate-900/80'
                          : 'hover:bg-slate-900/50'
                    }`}
                  >
                    <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`انتخاب ردیف ${row.label ?? row.studioRowId}`}
                        checked={isSelected}
                        onChange={e => toggleSelectRow(row.studioRowId, e.target.checked)}
                        className="accent-sky-500"
                      />
                    </td>

                    <td className="px-1 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={`نمایش اقلام BOM ${row.label ?? row.studioRowId}`}
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedBomIds(prev => ({
                            ...prev,
                            [row.studioRowId]: !prev[row.studioRowId],
                          }))
                        }
                        className="inline-flex items-center gap-0.5 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronLeft className="h-3.5 w-3.5" />
                        )}
                        <span className="font-mono text-[10px] text-slate-500">
                          {compiled?.bomItems.length ?? 0}
                        </span>
                      </button>
                    </td>

                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.kind === 'COMPOSITE_PROJECT' ? (
                          <span
                            data-testid={`row-composite-badge-${row.studioRowId}`}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${kindMeta.cls}`}
                          >
                            پروژه ترکیبی ({((row.spec as StudioCompositeProjectSpec)?.subItems ?? []).length} بخش)
                          </span>
                        ) : (
                          <select
                            aria-label={`نوع ردیف ${rowIdx + 1}`}
                            data-testid={`row-type-select-${row.studioRowId}`}
                            value={detectRowQuickEntryType(row)}
                            onClick={e => e.stopPropagation()}
                            onFocus={() => setActiveRow(row.studioRowId)}
                            onChange={e => {
                              const targetType = e.target.value as QuickEntryPartType;
                              updateRow(row.studioRowId, current =>
                                convertStudioRowType(
                                  current,
                                  targetType,
                                  draft.projectDefaults?.thicknessMm ?? 18,
                                ),
                              );
                            }}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium focus:outline-none ${kindMeta.cls}`}
                          >
                            {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                              <option
                                key={opt.type}
                                value={opt.type}
                                className="bg-[#24262b] text-[#f3f4f6]"
                              >
                                {opt.type === 'DOOR'
                                  ? 'درب / پنل'
                                  : opt.type === 'COLUMN'
                                    ? 'ستون چندوجهی'
                                    : opt.type === 'CURVE_ARCH'
                                      ? 'قوس / انحنا'
                                      : opt.labelFa}
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="text"
                          aria-label={`عنوان ردیف ${rowIdx + 1}`}
                          data-grid-row={rowIdx}
                          data-grid-col={0}
                          value={row.label ?? ''}
                          onFocus={() => setActiveRow(row.studioRowId)}
                          onChange={e =>
                            updateRow(row.studioRowId, r => ({ ...r, label: e.target.value || undefined }))
                          }
                          onKeyDown={e => handleCellEnterAdvance(e, rowIdx, 0)}
                          placeholder="عنوان قطعه..."
                          className="min-w-[110px] rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-slate-100 hover:border-slate-700 focus:border-sky-500 focus:bg-slate-900 focus:outline-none"
                        />
                        {hasOverride && (
                          <span
                            data-testid={`override-badge-${row.studioRowId}`}
                            className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300"
                          >
                            سفارشی{ralBadge ? ` (${String(ralBadge)})` : ''}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-2 py-1.5">
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        commitOnChange={false}
                        aria-label={`${dims.dim1Label} ردیف ${rowIdx + 1}`}
                        data-grid-row={rowIdx}
                        data-grid-col={1}
                        value={dims.wMm}
                        onFocus={() => setActiveRow(row.studioRowId)}
                        onCommit={mm => handleDimensionMmUpdate(row, 'dim1', mm)}
                        onKeyDown={e => handleCellEnterAdvance(e, rowIdx, 1)}
                        className="w-20 rounded border border-slate-800 bg-slate-900/70 px-2 py-0.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                    </td>

                    <td className="px-2 py-1.5">
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        commitOnChange={false}
                        aria-label={`${dims.dim2Label} ردیف ${rowIdx + 1}`}
                        data-grid-row={rowIdx}
                        data-grid-col={2}
                        value={dims.hMm}
                        onFocus={() => setActiveRow(row.studioRowId)}
                        onCommit={mm => handleDimensionMmUpdate(row, 'dim2', mm)}
                        onKeyDown={e => handleCellEnterAdvance(e, rowIdx, 2)}
                        className="w-20 rounded border border-slate-800 bg-slate-900/70 px-2 py-0.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                    </td>

                    <td className="px-2 py-1.5">
                      <StudioNumberInput
                        variant="raw"
                        min={1}
                        integer
                        clampOnBlur
                        aria-label={`تعداد ردیف ${rowIdx + 1}`}
                        data-grid-row={rowIdx}
                        data-grid-col={3}
                        data-row-qty={row.studioRowId}
                        value={row.quantity}
                        onFocus={() => setActiveRow(row.studioRowId)}
                        onCommit={n => updateRow(row.studioRowId, r => ({ ...r, quantity: n }))}
                        onKeyDown={e => {
                          if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter') {
                            e.preventDefault();
                            if (shorthandRef.current) {
                              shorthandRef.current.focus();
                              shorthandRef.current.select();
                            }
                            return;
                          }
                          handleCellEnterAdvance(e, rowIdx, 3);
                        }}
                        className="w-14 rounded border border-slate-800 bg-slate-900/70 px-2 py-0.5 text-center font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                    </td>

                    {/* Engine-computed Cut Dimensions (never duplicated in React) */}
                    <td className="px-2 py-1.5 font-mono text-[11px] text-emerald-300">
                      {firstCut ? (
                        <span>
                          {formatMmForUnit(firstCut.widthMm, displayUnit)} ×{' '}
                          {formatMmForUnit(firstCut.heightMm, displayUnit)} {displayUnit}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>

                    {/* Clickable 3-state DFM Indicator Dot */}
                    <td className="px-2 py-1.5 text-center" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        data-testid={`dfm-dot-${row.studioRowId}`}
                        aria-label={`وضعیت مهندسی ${dfmStatus}`}
                        title={dfmMeta.labelFa}
                        onClick={() => {
                          setActiveRow(row.studioRowId);
                          setOpenDfmRowId(prev => (prev === row.studioRowId ? null : row.studioRowId));
                          onInspectDfm?.(row.studioRowId, compiled?.dfmIssues ?? []);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 hover:border-slate-600"
                      >
                        <span className={`inline-block h-2.5 w-2.5 rounded-full ${dfmMeta.dot}`} />
                        <span className="text-[10px] text-slate-300">{dfmStatus}</span>
                      </button>
                    </td>

                    <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          title="تکمیل خصایص مهندسی"
                          data-testid={`row-inspect-btn-${row.studioRowId}`}
                          onClick={() =>
                            openInspectorForStave(
                              row.studioRowId,
                              null,
                              row.kind === 'FLAT_PANEL' ? 'face_canvas' : 'column_curve',
                            )
                          }
                          className="rounded border border-[#38bdf8]/40 bg-[#0284c7]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/30"
                        >
                          تکمیل خصایص
                        </button>
                        <button
                          type="button"
                          title="کپی انتخابی ویژگی‌ها"
                          aria-label={`کپی انتخابی ${row.label ?? row.studioRowId}`}
                          onClick={() => setCopyPopoverRow(row)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-sky-300"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="تکرار ردیف"
                          aria-label={`تکرار ردیف ${row.label ?? row.studioRowId}`}
                          onClick={() => duplicateRow(row.studioRowId, createRowId('row'))}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-emerald-300"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="حذف ردیف"
                          aria-label={`حذف ردیف ${row.label ?? row.studioRowId}`}
                          onClick={() => deleteRows([row.studioRowId])}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* Hierarchical Stave Design Tree for STAVE_CHAIN / Staves Columns */}
                  {row.kind === 'COLUMN' &&
                    Array.isArray(((row.spec as StudioColumnRowSpec)?.columnSpec as { staves?: unknown[] } | undefined)?.staves) && (
                      <tr data-testid={`staves-tree-row-${row.studioRowId}`}>
                        <td colSpan={9} className="p-0">
                          <StudioColumnStavesTree
                            row={row}
                            compiledRow={compiled}
                            displayUnit={displayUnit}
                            onOpenColumnTemplateDialog={r => setColumnTemplateRow(r)}
                          />
                        </td>
                      </tr>
                    )}

                  {/* Hierarchical Sub-Items Tree for COMPOSITE_PROJECT (Phase 8 Coffee Bar) */}
                  {row.kind === 'COMPOSITE_PROJECT' && (
                    <tr data-testid={`composite-subitems-row-${row.studioRowId}`} className="bg-[#1b1e24]">
                      <td colSpan={9} className="px-6 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-semibold text-amber-300">
                            اجزای پروژه ترکیبی:
                          </span>
                          {((row.spec as StudioCompositeProjectSpec)?.subItems ?? []).map(sub => (
                            <span
                              key={sub.subItemId}
                              data-testid={`composite-subitem-chip-${sub.subItemId}`}
                              className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200"
                            >
                              <span>{sub.label ?? sub.subItemId}</span>
                              <span className="font-mono text-[9.5px] text-amber-300/80" dir="ltr">
                                ({sub.kind}) @{sub.transform3D?.xMm ?? 0},{sub.transform3D?.yMm ?? 0},
                                {sub.transform3D?.zMm ?? 0}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Inline DFM Issues Panel when Dot Clicked */}
                  {openDfmRowId === row.studioRowId && (
                    <tr data-testid={`dfm-details-${row.studioRowId}`} className="bg-[#25272d]">
                      <td colSpan={9} className="px-6 py-2">
                        <div className="space-y-1 rounded border border-[#40444e] bg-[#1c1e22] p-2.5 text-xs">
                          <div className="font-semibold text-[#f3f4f6]">
                            گزارش کنترل مهندسی (DFM) — {dfmMeta.labelFa}
                          </div>
                          {(compiled?.dfmIssues ?? []).length === 0 ? (
                            <div className="text-emerald-400">
                              هیچ خطا یا هشداری برای این ردیف ثبت نشده است.
                            </div>
                          ) : (
                            <ul className="space-y-1">
                              {compiled!.dfmIssues.map((issue, i) => {
                                const fa = formatDfmIssueFa(issue);
                                return (
                                  <li
                                    key={`${issue.code}-${i}`}
                                    className={
                                      issue.severity === 'BLOCKED'
                                        ? 'text-rose-300'
                                        : 'text-amber-300'
                                    }
                                  >
                                    [{issue.severity}] {fa.titleFa} ({issue.code}): {fa.detailFa}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Expandable BOM Sub-rows + Inline Bracing & Per-Part Edit */}
                  {isExpanded && compiled && (
                    <tr
                      data-testid={`bom-subrows-${row.studioRowId}`}
                      data-ctx-row-id={row.studioRowId}
                      className="bg-slate-950/90"
                    >
                      <td colSpan={9} className="px-6 py-2">
                        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-300">
                              زیرقطعات تولید (BOM مهندسی):
                            </span>

                            {/* Inline Bracing Controls for COLUMN */}
                            {row.kind === 'COLUMN' && (() => {
                              const colSp = (row.spec as StudioColumnRowSpec)?.columnSpec as
                                | Record<string, unknown>
                                | undefined;
                              if (!colSp || colSp.kind === 'COMPOSITE_STRIPS') return null;
                              const heightMm =
                                typeof colSp.heightMm === 'number' && colSp.heightMm > 0
                                  ? colSp.heightMm
                                  : 2400;
                              const bulkheadsOn = colSp.generateBulkheads !== false;
                              const bhCount = compiled.bomItems.filter(
                                b =>
                                  b.plateKind === 'BULKHEAD' ||
                                  (!b.plateKind && (b.partKey.includes('bulkhead') || b.partKey.startsWith('bh-'))),
                              ).length;
                              const hasTopCap = compiled.bomItems.some(
                                b => b.plateKind === 'TOP_CAP' || b.partKey === 'top-cap',
                              );
                              const hasBottomCap = compiled.bomItems.some(
                                b => b.plateKind === 'BOTTOM_CAP' || b.partKey === 'bottom-cap',
                              );

                              const setColumnBulkheadState = (enabled: boolean, spacingMm?: number) => {
                                updateRow(row.studioRowId, cur => {
                                  const sp = cur.spec as StudioColumnRowSpec;
                                  const cs = { ...((sp.columnSpec ?? {}) as Record<string, unknown>) };
                                  cs.generateBulkheads = enabled;
                                  if (spacingMm !== undefined && spacingMm > 0) {
                                    cs.bulkheadSpacingMm = spacingMm;
                                  }
                                  return {
                                    ...cur,
                                    spec: { ...sp, columnSpec: cs } as unknown as Record<string, unknown>,
                                  };
                                });
                              };

                              return (
                                <div
                                  data-testid={`bom-bulkhead-controls-${row.studioRowId}`}
                                  className="flex flex-wrap items-center gap-1.5 rounded border border-[#3d414a] bg-[#1c1e22] px-2 py-1 text-[10.5px]"
                                >
                                  <button
                                    type="button"
                                    data-testid={`bom-toggle-bulkheads-${row.studioRowId}`}
                                    onClick={() => setColumnBulkheadState(!bulkheadsOn)}
                                    className={`rounded border px-2 py-0.5 font-medium transition ${
                                      bulkheadsOn
                                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                        : 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                                    }`}
                                  >
                                    قیدهای استحکام داخلی: {bulkheadsOn ? 'فعال' : 'حذف‌شده'}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`bom-dec-bulkheads-${row.studioRowId}`}
                                    aria-label="کاهش تعداد قیدهای داخلی"
                                    disabled={!bulkheadsOn || bhCount <= 0}
                                    onClick={() => {
                                      if (bhCount <= 2) {
                                        setColumnBulkheadState(false);
                                      } else {
                                        setColumnBulkheadState(
                                          true,
                                          computeSpacingForCount(heightMm, bhCount - 1),
                                        );
                                      }
                                    }}
                                    className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45] disabled:opacity-35"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span
                                    data-testid={`bom-bulkhead-count-${row.studioRowId}`}
                                    className="font-mono text-[10.5px] text-[#7dd3fc]"
                                  >
                                    {bhCount} عدد
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`bom-inc-bulkheads-${row.studioRowId}`}
                                    aria-label="افزایش تعداد قیدهای داخلی"
                                    onClick={() => {
                                      if (!bulkheadsOn || bhCount === 0) {
                                        setColumnBulkheadState(
                                          true,
                                          computeSpacingForCount(heightMm, 2),
                                        );
                                      } else {
                                        setColumnBulkheadState(
                                          true,
                                          computeSpacingForCount(heightMm, bhCount + 1),
                                        );
                                      }
                                    }}
                                    className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45]"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                  {(hasTopCap || hasBottomCap) && (
                                    <span className="flex items-center gap-1 text-[10px]">
                                      {hasTopCap && (
                                        <span className="rounded bg-[#0284c7]/20 px-1.5 py-0.5 text-[#7dd3fc]">
                                          سقف
                                        </span>
                                      )}
                                      {hasBottomCap && (
                                        <span className="rounded bg-[#0284c7]/20 px-1.5 py-0.5 text-[#7dd3fc]">
                                          کف
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Inline Substructure Controls for CURVE_ARCH */}
                            {row.kind === 'CURVE_ARCH' && (() => {
                              const curSp = ((row.spec as StudioCurveArchRowSpec)?.curveArchSpec ??
                                {}) as Record<string, unknown>;
                              const subOn = curSp.generateSubstructure !== false;
                              const ribSpacing =
                                typeof curSp.ribSpacingMm === 'number' && curSp.ribSpacingMm > 0
                                  ? curSp.ribSpacingMm
                                  : (draft.workshopStandards?.ribSpacingMm ?? 400);
                              const studSpacing =
                                typeof curSp.studSpacingMm === 'number' && curSp.studSpacingMm > 0
                                  ? curSp.studSpacingMm
                                  : (draft.workshopStandards?.studSpacingMm ?? 220);

                              const patchCurveSub = (patch: Record<string, unknown>) => {
                                updateRow(row.studioRowId, cur => {
                                  const sp = cur.spec as StudioCurveArchRowSpec;
                                  return {
                                    ...cur,
                                    spec: {
                                      ...sp,
                                      curveArchSpec: {
                                        ...((sp.curveArchSpec ?? {}) as Record<string, unknown>),
                                        ...patch,
                                      },
                                    } as unknown as Record<string, unknown>,
                                  };
                                });
                              };

                              return (
                                <div
                                  data-testid={`bom-curve-substructure-controls-${row.studioRowId}`}
                                  className="flex flex-wrap items-center gap-1.5 rounded border border-[#3d414a] bg-[#1c1e22] px-2 py-1 text-[10.5px]"
                                >
                                  <button
                                    type="button"
                                    data-testid={`bom-toggle-curve-sub-${row.studioRowId}`}
                                    onClick={() => patchCurveSub({ generateSubstructure: !subOn })}
                                    className={`rounded border px-2 py-0.5 font-medium transition ${
                                      subOn
                                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                        : 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                                    }`}
                                  >
                                    اسکلت پشت (قید و ستونک): {subOn ? 'فعال' : 'حذف‌شده'}
                                  </button>
                                  {subOn && (
                                    <>
                                      <span className="text-[#9ca3af]">گام قید:</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          patchCurveSub({
                                            ribSpacingMm: Math.min(1200, Math.round(ribSpacing + 60)),
                                          })
                                        }
                                        className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                                        title="قید کمتر"
                                      >
                                        -
                                      </button>
                                      <span className="font-mono text-[#7dd3fc]">
                                        {Math.round(ribSpacing)}mm
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          patchCurveSub({
                                            ribSpacingMm: Math.max(120, Math.round(ribSpacing - 60)),
                                          })
                                        }
                                        className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                                        title="قید بیشتر"
                                      >
                                        +
                                      </button>
                                      <span className="ms-1 text-[#9ca3af]">گام ستونک:</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          patchCurveSub({
                                            studSpacingMm: Math.min(600, Math.round(studSpacing + 40)),
                                          })
                                        }
                                        className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                                        title="ستونک کمتر"
                                      >
                                        -
                                      </button>
                                      <span className="font-mono text-[#7dd3fc]">
                                        {Math.round(studSpacing)}mm
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          patchCurveSub({
                                            studSpacingMm: Math.max(100, Math.round(studSpacing - 40)),
                                          })
                                        }
                                        className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                                        title="ستونک بیشتر"
                                      >
                                        +
                                      </button>
                                    </>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="space-y-1">
                            {compiled.bomItems.map((item: CanonicalBomItem) => {
                              const roleMeta = OFFCUT_ROLE_META[item.materialRole];
                              const faceId = deriveFaceIdFromPartKey(row, item);
                              return (
                                <div
                                  key={item.partId}
                                  data-ctx-row-id={row.studioRowId}
                                  {...(faceId ? { 'data-ctx-face-id': faceId } : {})}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5 text-[11px]"
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium text-slate-200">
                                      {item.partName}
                                    </span>
                                    <span
                                      className={`rounded border px-1.5 py-0.5 text-[10px] ${roleMeta.badgeClass}`}
                                    >
                                      {roleMeta.labelFa}
                                    </span>
                                    {roleMeta.offcutPriority && (
                                      <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                        اولویت پرتی انبار
                                      </span>
                                    )}
                                    {item.partKind === 'SUB_ASSEMBLY' && (
                                      <span className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                                        SUB_ASSEMBLY
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2.5 font-mono text-slate-300">
                                    <span>
                                      برش: {formatMmForUnit(item.cutDims.widthMm, displayUnit)} ×{' '}
                                      {formatMmForUnit(item.cutDims.heightMm, displayUnit)}{' '}
                                      {displayUnit}
                                    </span>
                                    <span>×{item.quantity}</span>
                                    <span className="text-[10px] text-slate-400">
                                      {item.route.stations.join(' → ')}
                                    </span>
                                    {item.partKind !== 'SUB_ASSEMBLY' && (
                                      <button
                                        type="button"
                                        data-testid={`bom-edit-part-${item.partKey}`}
                                        onClick={() => {
                                          if (faceId) {
                                            focusPartForEditing({
                                              rowId: row.studioRowId,
                                              faceId,
                                              tab: 'face_canvas',
                                              viewMode: 'unrolled',
                                              viewport: '2D',
                                            });
                                          } else if (row.kind === 'FLAT_PANEL') {
                                            focusPartForEditing({
                                              rowId: row.studioRowId,
                                              tab: 'face_canvas',
                                              viewMode: 'blueprint',
                                              viewport: '2D',
                                            });
                                          } else {
                                            focusPartForEditing({
                                              rowId: row.studioRowId,
                                              tab: 'column_curve',
                                            });
                                          }
                                        }}
                                        className="inline-flex h-5 items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 font-sans text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/35"
                                      >
                                        <Pencil className="h-2.5 w-2.5" />
                                        <span>ویرایش</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Smart Paste Modal */}
      <SmartPasteDialog
        open={smartPasteOpen}
        displayUnit={displayUnit}
        defaultThicknessMm={draft.projectDefaults?.thicknessMm}
        onClose={() => setSmartPasteOpen(false)}
        onInsertRows={rows => {
          runBatchCommand(`درج گروهی ${rows.length} ردیف`, nextDraft => ({
            ...nextDraft,
            rows: [...nextDraft.rows, ...rows],
          }));
        }}
      />

      {/* Selective Copy Popover */}
      <SelectiveCopyPopover
        open={Boolean(copyPopoverRow)}
        sourceRow={copyPopoverRow}
        allRows={draft.rows}
        selectedRowIds={selectedRowIds}
        onClose={() => setCopyPopoverRow(null)}
        onApply={(srcId: string, targetIds: string[], scope: SelectiveCopyScope) => {
          selectiveCopyRow(srcId, targetIds, scope);
        }}
      />
        </>
      )}

      {/* Parametric Column Template Save/Apply Dialog */}
      <StudioTemplatePickerDialog
        open={Boolean(columnTemplateRow)}
        onOpenChange={open => {
          if (!open) setColumnTemplateRow(null);
        }}
        category="COLUMN_PRESET"
        currentPayload={
          columnTemplateRow ? buildParametricColumnTemplatePayload(columnTemplateRow) : null
        }
        targetDimensionsMm={
          columnTemplateRow ? (() => {
            const d = readRowDims(columnTemplateRow);
            return {
              ...(d.wMm ? { widthMm: d.wMm } : {}),
              ...(d.hMm ? { heightMm: d.hMm } : {}),
            };
          })() : null
        }
        onApply={(snapshot, _record, applyDims) => {
          if (!columnTemplateRow) return;
          applyTemplateSnapshot(
            { rowId: columnTemplateRow.studioRowId },
            snapshot,
            applyDims,
          );
        }}
      />
    </section>
  );
}
