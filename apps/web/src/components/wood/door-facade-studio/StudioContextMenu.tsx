'use client';

import * as React from 'react';
import { boardPanelRole, type ParametricAssemblySpec } from '@warehouse-os/wood-engine';
import { getContextSections } from './StudioInspector';
import { ContextPartEditor } from './ContextPartEditor';
import { findParametricPartForKey } from './scene-visibility';
import { deriveFaceIdFrom3DPartKey, isPlate3DPartKey } from './scene-part-labels';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Box,
  ClipboardCopy,
  ClipboardPaste,
  Columns3,
  CopyPlus,
  DoorClosed,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hexagon,
  Layers,
  LayoutPanelTop,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Rows3,
  Ruler,
  Scissors,
  Settings,
  SlidersHorizontal,
  Spline,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Wand2,
} from 'lucide-react';
import type {
  FaceCanvas,
  OptionValue,
  StaveSpec,
  StudioColumnRowSpec,
  StudioFlatPanelSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';
import {
  addPanelFeature,
  applyColumnCapsPatch,
  applyRowOptionPatch,
  createQuickCountertopRow,
  dispatchGridAction,
  formatColumnCapsSummary,
  formatInlineOptionDisplay,
  getGridColSpec,
  GRID_INLINE_OPTION_BY_ID,
  isOptionApplicableToRow,
  isRowSpecOrVirtualColId,
  PANEL_CUTOUT_PRESETS,
  resolveRowOptionTree,
  setStudioGridClipboard,
  useStudioGridClipboard,
} from './row-option-helpers';
import {
  convertStudioRowType,
  createRowId,
  detectRowQuickEntryType,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
} from './shorthand-parser';
import {
  applyCopyFaceToAllFacesMacro,
  applyDrawerStackSplitterMacro,
  applyMirrorSplitMacro,
} from './studio-macros';
import { createPresetRow } from './studio-presets';
import { useStudioStore, type StudioPartRef } from './studio-store';
import { PiecePairActions } from './PiecePairActions';
import { resolvePairContext } from './pair-relation-helpers';
import { boardRef } from './piece-pair';
import { InteriorEditor, SurfaceUnit } from './InteriorEditor';
import { OffsetCommand } from './OffsetCommand';
import { BoardMateDialog } from './BoardMate';
import { isPartOrLayerLocked } from './studio-store';

export interface StudioContextMenuTarget {
  x: number;
  y: number;
  rowId: string | null;
  faceId: string | null;
  partId?: string;
  partKey?: string;
  partLabel?: string;
  staveId?: string | null;
  colKey?: string | null;
  cellOptionId?: string | null;
  surface: string | null;
}

export interface StudioContextMenuProps {
  target: StudioContextMenuTarget | null;
  onClose: () => void;
  onOpenRowDetails?: (rowId: string) => void;
  onToggleFullscreen?: () => void;
  has3DViewer?: boolean;
  onBoardDone?: (id:string) => void;
}

function isNativeEditableTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.closest('[contenteditable="true"]')) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();
    return (
      type !== 'checkbox' &&
      type !== 'radio' &&
      type !== 'button' &&
      type !== 'submit' &&
      type !== 'reset'
    );
  }
  return false;
}

export { isNativeEditableTarget };

export function StudioContextMenu({
  target,
  onClose,
  onOpenRowDetails,
  onToggleFullscreen,
  has3DViewer = false,
  onBoardDone,
}: StudioContextMenuProps): React.JSX.Element | null {
  const store = useStudioStore();
  const clipboard = useStudioGridClipboard();
  const {
    draft,
    activeRowId,
    selectedRowIds,
    activeViewport,
    isFullscreen,
    displayUnit,
    setDisplayUnit,
    setActiveViewport,
    setBottomDrawerOpen,
    focusPartForEditing,
    updateRow,
    updateRowsBulk,
    updateColumnStave,
    addColumnStave,
    removeColumnStave,
    duplicateColumnStave,
    mirrorColumnStave,
    duplicateRow,
    deleteRows,
    addRow,
    setRowHiddenInScene,
    setRowLocked,
    undo,
    redo,
    canUndo,
    canRedo,
  } = store;

  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !menuRef.current?.querySelector('dialog[open]')) {
        e.stopPropagation();
        const back = menuRef.current?.querySelector<HTMLButtonElement>('[data-testid="ctx-editor-close"]');
        if (back) {
          back.click();
          return;
        }
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onPointerDown, true);
    };
  }, [target, onClose]);

  if (!target) return null;

  const isColHeaderMode = Boolean(target.colKey && !target.rowId);
  const row: StudioRow | null =
    !isColHeaderMode && target.rowId
      ? (draft.rows.find(r => r.studioRowId === target.rowId) ?? null)
      : null;

  const cellOptionMeta = target.cellOptionId
    ? GRID_INLINE_OPTION_BY_ID[target.cellOptionId]
    : undefined;
  const headerOptionMeta =
    isColHeaderMode && target.colKey ? GRID_INLINE_OPTION_BY_ID[target.colKey] : undefined;
  const headerColSpec = isColHeaderMode && target.colKey ? getGridColSpec(target.colKey) : null;

  const colSpec = row?.kind === 'COLUMN' ? (row.spec as StudioColumnRowSpec) : null;
  const staves: StaveSpec[] =
    colSpec && Array.isArray((colSpec.columnSpec as { staves?: StaveSpec[] } | undefined)?.staves)
      ? ((colSpec.columnSpec as { staves: StaveSpec[] }).staves)
      : [];
  // The viewer may normalize a chain key like stave-4 to face-4. Use the real
  // stave ID for edits so that a face never resizes the entire chain.
  const activeStave = staves.find(s => s.id === target.staveId)
    ?? staves.find(s => s.id === target.partKey)
    ?? staves.find(s => s.id === target.faceId)
    ?? null;

  const part = row?.kind === 'PARAMETRIC_ASSEMBLY'
    ? findParametricPartForKey(row.spec as unknown as ParametricAssemblySpec, target.partKey, target.partId)
    : undefined;
  const effectiveFaceId = part ? `part:${part.partId}:FRONT` :
    activeStave?.id ?? target.faceId ?? (target.partKey ? deriveFaceIdFrom3DPartKey(target.partKey) : null);
  const isPlate = row?.kind === 'COLUMN' && isPlate3DPartKey(target.partKey ?? effectiveFaceId ?? '');
  const isFaceMode = Boolean(row?.kind === 'COLUMN' && effectiveFaceId && !isPlate);
  const partOnly = isPlate || Boolean((row?.kind === 'PARAMETRIC_ASSEMBLY' || row?.kind === 'COMPOSITE_PROJECT')
    && (target.partKey || effectiveFaceId || target.partId));
  const isCellMode = Boolean(row && target.cellOptionId && cellOptionMeta && !isFaceMode);
  const role = row && boardPanelRole(row.spec);
  const piece = Boolean(row && !isCellMode && (target.partKey || target.partId || effectiveFaceId ||
    ['board','canvas-2d','canvas-3d'].includes(target.surface ?? '')));
  const clicked = row && !isCellMode && store.selectedParts.length >= 2 && store.selectedParts.find(ref =>
    ref.rowId === row.studioRowId && (row.kind === 'FLAT_PANEL' ||
      (target.partId ? ref.partId === target.partId :
        ref.partKey === target.partKey || (!!effectiveFaceId && ref.faceId === effectiveFaceId))));
  const group = clicked && store.selectedParts;
  const pair = group && group.length === 2 ? resolvePairContext(draft,[group[0]!,group[1]!],store.compiledPlan) : null;
  const anchor: StudioPartRef | undefined = row && !isCellMode && !group ? (
    row.kind === 'FLAT_PANEL' && draft.rows.some(other => other !== row && other.kind === 'FLAT_PANEL') ? boardRef(row) :
    part ? {rowId:row.studioRowId,partId:part.partId,partKey:part.partKey,kind:'PARAMETRIC_PART',
      labelFa:part.label || 'قطعه',faceId:effectiveFaceId} :
    activeStave ? {rowId:row.studioRowId,partId:activeStave.id,partKey:target.partKey ?? activeStave.id,
      labelFa:activeStave.label || 'ضلع',faceId:activeStave.id,kind:'COLUMN_STAVE'} : undefined
  ) : undefined;
  const sections = row && !group && !isCellMode && !isPlate && (!partOnly || part) ?
    getContextSections(row.kind).filter(s => {
      if (s.id === 'selected_part') return !!part && !onBoardDone;
      if (onBoardDone || part || activeStave) return s.id === 'options';
      if (piece && row.kind === 'COLUMN') return ['options','face_canvas'].includes(s.id);
      return true;
    }) : [];
  const primary = sections.find(s => s.id === 'selected_part') ?? sections.find(s => s.defaultOpen) ?? sections[0];
  const isRowMode = Boolean(row && !piece && !group && !isCellMode && !isFaceMode && !partOnly);
  const isolated = store.sceneIsolation?.rowId === target.rowId && store.sceneIsolation?.partKey === target.partKey;

  const currentRowType: QuickEntryPartType | null = row ? detectRowQuickEntryType(row) : null;
  const isFaceHidden = Boolean(
    effectiveFaceId && colSpec?.faceOverrides?.[effectiveFaceId]?.role === 'HIDDEN_WALL',
  );
  const isRowHidden = Boolean(row?.hiddenInScene);

  // Viewport clamping
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuW = 276;
  const approxH = row ? Math.min(570, winH - 20) : 310;
  const leftPx = Math.max(8, Math.min(target.x, Math.max(8, winW - menuW - 12)));
  const topPx = Math.max(8, Math.min(target.y, Math.max(8, winH - approxH - 12)));

  const actAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  const canPasteOption = (optId: string) =>
    Boolean(
      clipboard &&
        ((clipboard.kind === 'option' && clipboard.optionId === optId) ||
          (optId === 'column.caps' && clipboard.kind === 'column_caps')),
    );
  const canPasteRow = Boolean(clipboard && clipboard.kind === 'row');
  const canPasteStave = Boolean(clipboard && clipboard.kind === 'stave');
  const canPasteColumnCaps = Boolean(clipboard && clipboard.kind === 'column_caps');

  const copyOptionFromRow = (srcRow: StudioRow, optId: string) => {
    const meta = GRID_INLINE_OPTION_BY_ID[optId];
    if (!meta) return;
    const tree = resolveRowOptionTree(srcRow, draft);
    const disp = formatInlineOptionDisplay(srcRow, optId, tree);
    if (optId === 'column.caps' && srcRow.kind === 'COLUMN') {
      const pc = (srcRow.spec as StudioColumnRowSpec)?.platesConfig;
      setStudioGridClipboard({
        kind: 'column_caps',
        platesConfig: {
          ...(pc?.topCap ? { topCap: pc.topCap } : {}),
          ...(pc?.bottomCap ? { bottomCap: pc.bottomCap } : {}),
          ...(pc?.heightMode ? { heightMode: pc.heightMode } : {}),
        },
        labelFa: `سقف/کف: ${disp.shortText}`,
      });
      return;
    }
    const val: OptionValue<unknown> =
      isRowSpecOrVirtualColId(optId)
        ? disp.effectiveValue !== undefined
          ? { state: 'VALUE', value: JSON.parse(JSON.stringify(disp.effectiveValue)) as unknown }
          : { state: 'INHERITED' }
        : srcRow.options?.[optId] && srcRow.options[optId]!.state !== 'INHERITED'
          ? srcRow.options[optId]!
          : disp.effectiveValue !== undefined
            ? { state: 'VALUE', value: disp.effectiveValue }
            : { state: 'INHERITED' };
    setStudioGridClipboard({
      kind: 'option',
      optionId: optId,
      value: val,
      labelFa: `${meta.shortLabelFa}: ${disp.shortText}`,
    });
  };

  const menuTitle = isColHeaderMode
    ? `ستون: ${headerColSpec?.labelFa ?? target.colKey}`
    : isCellMode && row && cellOptionMeta
      ? `${row.label ?? 'قطعه'} · ${cellOptionMeta.shortLabelFa}`
      : isFaceMode && row
        ? `${row.label ?? 'ستون'} · ${activeStave?.label ?? effectiveFaceId}`
        : row
          ? row.label ?? row.studioRowId
          : 'عملیات بوم و استودیو کاردو';

  const contextTag = isColHeaderMode
    ? 'ستون'
    : isCellMode
      ? 'سلول'
      : isFaceMode
        ? 'ضلع'
        : isRowMode
          ? 'ردیف'
          : 'بوم';

  const itemCls =
    'flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-right transition hover:bg-[#343841] disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div
      ref={menuRef}
      dir="rtl"
      role="menu"
      aria-label="منوی اختصاصی استودیو کاردو"
      data-testid="studio-context-menu"
      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
      style={{ top: topPx, left: leftPx, width: Math.min(menuW, winW - 16),
        maxHeight: `calc(100dvh - ${topPx + 8}px)`, scrollbarWidth: 'thin' }}
      className="fixed z-[220] overflow-y-auto overscroll-contain rounded border border-[#454a54] bg-[#24262b] p-1 text-[11.5px] text-[#f3f4f6] shadow-2xl"
    >
      {/* Context-Aware Header */}
      <div className="mb-1 flex items-center justify-between border-b border-[#3a3d45] px-2 py-1 text-[10.5px] text-[#9ca3af]">
        <span className="truncate font-semibold text-[#7dd3fc]">{group ? group.length + ' قطعه انتخاب شده' :
          role && row ? boardRef(row).labelFa : target.partLabel || anchor?.labelFa || menuTitle}</span>
        <span className="shrink-0 rounded border border-[#3c3e45] bg-[#18191c] px-1.5 py-px font-mono text-[9.5px] text-[#b2b5bd]">
          {group ? 'گروه' : piece || partOnly ? 'قطعه' : contextTag}
        </span>
      </div>

      {group && clicked && <>
        {pair && <>
          <p className="break-words px-2 py-1">A · {group[0]!.labelFa} / B · {group[1]!.labelFa}</p>
          <PiecePairActions ctx={pair} done={id => {onBoardDone?.(id); onClose();}}/>
          <button type="button" className={itemCls} onClick={() => actAndClose(store.swapSelectedPartPair)}>جابه‌جایی A و B</button>
        </>}
        <button type="button" className={itemCls} data-testid="ctx-remove-part"
          onClick={() => actAndClose(() => store.removePartFromSelection(clicked))}>خروج «{clicked.labelFa}» از انتخاب</button>
        <button type="button" className={itemCls} onClick={() => actAndClose(store.clearSelectedPartPair)}>لغو انتخاب گروه</button>
      </>}
      {anchor && <button type="button" className={itemCls} data-testid="ctx-pair"
        onClick={() => actAndClose(() => {
          store.startPairConnectFromPart(anchor);
          if (has3DViewer && activeViewport === '2D' && anchor.kind === 'STANDALONE_ROW') setActiveViewport('3D');
        })}>انتخاب قطعهٔ دوم<Plus size={14}/></button>}
      {!group && row && target.surface === 'canvas-3d' && target.partKey &&
        <button type="button" className={itemCls} data-testid="ctx-isolate" onClick={() => actAndClose(() =>
          store.setSceneIsolation(isolated ? null : {rowId:row.studioRowId,partKey:target.partKey!}))}>
          {isolated ? 'نمایش همه قطعات' : 'نمایش تکی قطعه'}<Eye size={14}/>
        </button>}
      {row && piece && !group && !isPartOrLayerLocked(draft,row.studioRowId,part?.partId) &&
        (row.kind==='FLAT_PANEL' || (row.kind==='PARAMETRIC_ASSEMBLY' && part)) &&
        <div className="grid gap-1 empty:hidden">
          {row.kind==='FLAT_PANEL' && <BoardMateDialog row={row} show={id=>{
            if (onBoardDone) onBoardDone(id);
            else if (has3DViewer) focusPartForEditing({rowId:id,viewport:'3D'});
            onClose();
          }}/>}
          <OffsetCommand row={row} partId={part?.partId} done={onClose}/>
          {part && <InteriorEditor row={row} partKey={part.partKey} done={onClose}/>}
          <SurfaceUnit row={row} partKey={part?.partKey} done={onClose}/>
        </div>}
      {row && primary && (
        <div className="mb-1 border-b border-[#454a54] pb-1">
          {!onBoardDone && <button type="button" role="menuitem" data-testid="ctx-part-settings"
            className="flex w-full items-center gap-2 rounded-sm bg-[#114c86] px-2 py-1.5 text-white hover:bg-[#1865ae]"
            onClick={() => actAndClose(() => focusPartForEditing({
              rowId: row.studioRowId, faceId: effectiveFaceId, tab: primary.id,
            }))}>
            <Settings size={14} />همه تنظیمات قطعه
          </button>}
          <ContextPartEditor key={JSON.stringify([row.studioRowId, effectiveFaceId, target.partKey, target.x, target.y])}
            row={row} faceId={effectiveFaceId} stave={activeStave} part={part} sections={sections}
            openInspector={onBoardDone ? undefined : tab => actAndClose(() => focusPartForEditing({
              rowId: row.studioRowId, faceId: effectiveFaceId, tab,
            }))} />
          {!piece && onOpenRowDetails && (
            <button type="button" role="menuitem" data-testid="ctx-row-details" className={itemCls}
              onClick={() => actAndClose(() => onOpenRowDetails(row.studioRowId))}>
              ابعاد و مشخصات کامل ردیف<Ruler size={13} />
            </button>
          )}
        </div>
      )}

      {/* 1. COLUMN HEADER CONTEXT MENU */}
      {isColHeaderMode && target.colKey && (
        <div className="space-y-0.5">
          {headerOptionMeta && (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-col-copy"
                onClick={() =>
                  actAndClose(() => {
                    const active =
                      draft.rows.find(r => r.studioRowId === activeRowId) ??
                      draft.rows.find(r => isOptionApplicableToRow(r, target.colKey!)) ??
                      draft.rows[0];
                    if (active) copyOptionFromRow(active, target.colKey!);
                  })
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <ClipboardCopy className="h-3.5 w-3.5 text-[#7dd3fc]" />
                  <span>کپی مقدار ستون (از ردیف فعال)</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-col-paste-all"
                disabled={!canPasteOption(target.colKey)}
                onClick={() =>
                  actAndClose(() =>
                    dispatchGridAction({ type: 'pasteColumnAll', optionId: target.colKey! }),
                  )
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <ClipboardPaste
                    className={`h-3.5 w-3.5 ${canPasteOption(target.colKey) ? 'text-[#5bb872]' : 'text-[#7d818b]'}`}
                  />
                  <span>پیست روی تمام ردیف‌های ستون</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-col-reset-all"
                onClick={() =>
                  actAndClose(() =>
                    dispatchGridAction({ type: 'resetColumnAll', optionId: target.colKey! }),
                  )
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                  <span>بازنشانی کل ستون به پیش‌فرض</span>
                </span>
              </button>
              <div className="my-1 border-t border-[#3a3d45]" />
              <div className="grid grid-cols-2 gap-1 px-1 py-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-move-right"
                  onClick={() =>
                    actAndClose(() =>
                      dispatchGridAction({
                        type: 'moveColumn',
                        colKey: target.colKey!,
                        delta: -1,
                      }),
                    )
                  }
                  className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
                >
                  <ArrowRight className="h-3 w-3" />
                  <span>انتقال به راست</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-move-left"
                  onClick={() =>
                    actAndClose(() =>
                      dispatchGridAction({
                        type: 'moveColumn',
                        colKey: target.colKey!,
                        delta: 1,
                      }),
                    )
                  }
                  className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>انتقال به چپ</span>
                </button>
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-col-hide"
                onClick={() =>
                  actAndClose(() =>
                    dispatchGridAction({ type: 'hideColumn', colKey: target.colKey! }),
                  )
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <EyeOff className="h-3.5 w-3.5 text-[#9fa5b0]" />
                  <span>انتقال به زیرمنوی تکمیلی</span>
                </span>
              </button>
            </>
          )}

          <div className="my-1 border-t border-[#3a3d45]" />
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-col-autofit"
            onClick={() =>
              actAndClose(() =>
                dispatchGridAction({ type: 'autoFitColumn', colKey: target.colKey! }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Ruler className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>تنظیم خودکار عرض این ستون</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => actAndClose(() => dispatchGridAction({ type: 'fitAllColumns' }))}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Maximize2 className="h-3.5 w-3.5 text-[#9fa5b0]" />
              <span>فیت همه ستون‌ها در صفحه</span>
            </span>
          </button>
          {!headerOptionMeta && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                actAndClose(() => setDisplayUnit(displayUnit === 'mm' ? 'cm' : 'mm'))
              }
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <Ruler className="h-3.5 w-3.5 text-amber-300" />
                <span>تغییر واحد به {displayUnit === 'mm' ? 'سانتی‌متر (cm)' : 'میلی‌متر (mm)'}</span>
              </span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              actAndClose(() =>
                dispatchGridAction({
                  type: headerOptionMeta ? 'openColumnManager' : 'openSettings',
                }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              {headerOptionMeta ? (
                <Columns3 className="h-3.5 w-3.5 text-[#9fa5b0]" />
              ) : (
                <Settings className="h-3.5 w-3.5 text-[#9fa5b0]" />
              )}
              <span>{headerOptionMeta ? 'مدیریت فیلدها…' : 'تنظیمات جدول و پیش‌فرض‌ها…'}</span>
            </span>
          </button>
        </div>
      )}

      {/* 2. OPTION CELL CONTEXT MENU */}
      {isCellMode && row && cellOptionMeta && target.cellOptionId && (
        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-edit"
            onClick={() =>
              actAndClose(() =>
                dispatchGridAction({
                  type: 'openOptionCell',
                  rowId: row.studioRowId,
                  optionId: target.cellOptionId!,
                }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>تغییر مقدار…</span>
            </span>
            <kbd className="font-mono text-[10px] text-[#8d939e]">Space</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-copy"
            onClick={() => actAndClose(() => copyOptionFromRow(row, target.cellOptionId!))}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <ClipboardCopy className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>کپی مقدار این سلول</span>
            </span>
            <kbd className="font-mono text-[10px] text-[#8d939e]">Ctrl+C</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-paste"
            disabled={!canPasteOption(target.cellOptionId)}
            onClick={() =>
              actAndClose(() => {
                if (!clipboard) return;
                if (target.cellOptionId === 'column.caps' && clipboard.kind === 'column_caps') {
                  updateRow(row.studioRowId, cur =>
                    applyRowOptionPatch(
                      cur,
                      'column.caps',
                      { state: 'VALUE', value: clipboard.platesConfig },
                      draft.projectDefaults,
                    ),
                  );
                  return;
                }
                if (clipboard.kind !== 'option') return;
                updateRow(row.studioRowId, cur =>
                  applyRowOptionPatch(
                    cur,
                    target.cellOptionId!,
                    clipboard.value,
                    draft.projectDefaults,
                  ),
                );
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <ClipboardPaste
                className={`h-3.5 w-3.5 ${canPasteOption(target.cellOptionId) ? 'text-[#5bb872]' : 'text-[#7d818b]'}`}
              />
              <span>پیست در این سلول</span>
            </span>
            <kbd className="font-mono text-[10px] text-[#8d939e]">Ctrl+V</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-fill-down"
            onClick={() =>
              actAndClose(() => {
                const idx = draft.rows.findIndex(r => r.studioRowId === row.studioRowId);
                if (idx <= 0) return;
                const prevRow = draft.rows[idx - 1]!;
                const optId = target.cellOptionId!;
                if (!isOptionApplicableToRow(prevRow, optId)) return;
                const prevTree = resolveRowOptionTree(prevRow, draft);
                let nextVal: OptionValue<unknown>;
                if (isRowSpecOrVirtualColId(optId)) {
                  const prevDisp = formatInlineOptionDisplay(prevRow, optId, prevTree);
                  nextVal =
                    prevDisp.effectiveValue !== undefined
                      ? {
                          state: 'VALUE',
                          value: JSON.parse(JSON.stringify(prevDisp.effectiveValue)) as unknown,
                        }
                      : { state: 'INHERITED' };
                } else {
                  const prevRaw = prevRow.options?.[optId];
                  nextVal =
                    prevRaw && prevRaw.state !== 'INHERITED'
                      ? (JSON.parse(JSON.stringify(prevRaw)) as OptionValue<unknown>)
                      : prevTree[optId]?.enabled
                        ? {
                            state: 'VALUE',
                            value: JSON.parse(
                              JSON.stringify(prevTree[optId]!.effectiveValue),
                            ) as unknown,
                          }
                        : { state: 'INHERITED' };
                }
                updateRow(row.studioRowId, cur =>
                  applyRowOptionPatch(cur, optId, nextVal, draft.projectDefaults),
                );
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <ArrowDown className="h-3.5 w-3.5 text-[#b2b5bd]" />
              <span>کپی از ردیف بالا</span>
            </span>
            <kbd className="font-mono text-[10px] text-[#8d939e]">Ctrl+D</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-apply-column"
            onClick={() =>
              actAndClose(() => {
                copyOptionFromRow(row, target.cellOptionId!);
                dispatchGridAction({ type: 'pasteColumnAll', optionId: target.cellOptionId! });
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>اعمال روی کل ستون</span>
            </span>
          </button>
          {selectedRowIds.length > 1 && (
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-cell-apply-selected"
              onClick={() =>
                actAndClose(() => {
                  const tree = resolveRowOptionTree(row, draft);
                  const disp = formatInlineOptionDisplay(row, target.cellOptionId!, tree);
                  const val: OptionValue<unknown> =
                    row.options?.[target.cellOptionId!] &&
                    row.options[target.cellOptionId!]!.state !== 'INHERITED'
                      ? row.options[target.cellOptionId!]!
                      : { state: 'VALUE', value: disp.effectiveValue };
                  updateRowsBulk(selectedRowIds, cur =>
                    isOptionApplicableToRow(cur, target.cellOptionId!)
                      ? applyRowOptionPatch(cur, target.cellOptionId!, val, draft.projectDefaults)
                      : cur,
                  );
                })
              }
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-300" />
                <span>اعمال روی {selectedRowIds.length} ردیف انتخاب‌شده</span>
              </span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-cell-reset"
            onClick={() =>
              actAndClose(() =>
                updateRow(row.studioRowId, cur =>
                  applyRowOptionPatch(
                    cur,
                    target.cellOptionId!,
                    { state: 'INHERITED' },
                    draft.projectDefaults,
                  ),
                ),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
              <span>بازنشانی به پیش‌فرض پروژه</span>
            </span>
            <kbd className="font-mono text-[10px] text-[#8d939e]">0</kbd>
          </button>

          <div className="my-1 border-t border-[#3a3d45]" />
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              actAndClose(() => {
                setBottomDrawerOpen(true);
                window.dispatchEvent(
                  new CustomEvent('kardo:toggle-bom', { detail: { rowId: row.studioRowId } }),
                );
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-emerald-300" />
              <span>باز/بستن تکمیلی و BOM</span>
            </span>
          </button>
          <div className="grid grid-cols-2 gap-1 px-1 pt-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => actAndClose(() => duplicateRow(row.studioRowId, createRowId('row')))}
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
            >
              <CopyPlus className="h-3 w-3 text-emerald-300" />
              <span>تکرار ردیف</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => actAndClose(() => deleteRows([row.studioRowId]))}
              className="flex items-center justify-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 py-1 text-[10.5px] text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3 w-3" />
              <span>حذف ردیف</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. COLUMN FACE / STAVE CONTEXT MENU */}
      {isFaceMode && !group && !onBoardDone && activeStave && row && effectiveFaceId && (
        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-face-canvas"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  faceId: effectiveFaceId,
                  tab: 'face_canvas',
                  viewMode: 'unrolled',
                  viewport: '2D',
                }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span>ویرایش قاب و طرح این ضلع</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-face-options"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  faceId: effectiveFaceId,
                  tab: 'options',
                }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Palette className="h-3.5 w-3.5 text-amber-300" />
              <span>رنگ و رگه این ضلع</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-stave-copy"
            onClick={() =>
              actAndClose(() => {
                const faceOv = colSpec?.faceOverrides?.[effectiveFaceId];
                const canvas =
                  activeStave?.canvas ??
                  (activeStave?.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas ??
                  faceOv?.canvas;
                const faceOpts = canvas?.options;
                const coatOpt = faceOpts?.['finish.coating'];
                const ralOpt = faceOpts?.['finish.ralColor'];
                const catOpt = faceOpts?.['facade.doorModelCode'];
                setStudioGridClipboard({
                  kind: 'stave',
                  patch: {
                    ...(canvas ? { canvas } : {}),
                    ...(activeStave?.miterEdges ? { miterEdges: activeStave.miterEdges } : {}),
                    ...(coatOpt?.state === 'VALUE' && typeof coatOpt.value === 'string'
                      ? { coating: coatOpt.value }
                      : {}),
                    ...(ralOpt?.state === 'VALUE' && typeof ralOpt.value === 'string'
                      ? { ralColor: ralOpt.value }
                      : {}),
                    ...(catOpt?.state === 'VALUE' && typeof catOpt.value === 'string'
                      ? { doorModelCode: catOpt.value }
                      : {}),
                    role: isFaceHidden ? 'HIDDEN_WALL' : 'VISIBLE_FACADE',
                  },
                  labelFa: `ضلع: ${activeStave?.label ?? effectiveFaceId}`,
                });
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <ClipboardCopy className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>کپی طرح و خصایص این ضلع</span>
            </span>
          </button>
          {canPasteStave && <button
            type="button"
            role="menuitem"
            data-testid="ctx-stave-paste"
            onClick={() =>
              actAndClose(() => {
                if (!clipboard || clipboard.kind !== 'stave') return;
                const patch = clipboard.patch;
                if (activeStave) {
                  updateColumnStave(row.studioRowId, activeStave.id, st => ({
                    ...st,
                    ...(patch.canvas ? { canvas: patch.canvas } : {}),
                    ...(patch.miterEdges ? { miterEdges: patch.miterEdges } : {}),
                  }));
                }
                updateRow(row.studioRowId, cur => {
                  const sp = cur.spec as StudioColumnRowSpec;
                  const prevOv = sp.faceOverrides ?? {};
                  const prevFace = prevOv[effectiveFaceId] ?? { faceId: effectiveFaceId };
                  const baseCanvas: FaceCanvas = patch.canvas ??
                    prevFace.canvas ?? {
                      faceId: effectiveFaceId,
                      margins: { top: 60, bottom: 60, left: 30, right: 30 },
                      offsetX: 0,
                      offsetY: 0,
                      mirror: 'NONE',
                      symmetric: true,
                      split: 'VERTICAL',
                      dividerMm: 0,
                      zones: [
                        {
                          id: `${effectiveFaceId}-flat`,
                          size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
                          profile: 'FLAT',
                          depthMm: 0,
                        },
                      ],
                    };
                  const nextOpts = { ...(baseCanvas.options ?? {}) };
                  if (patch.coating) nextOpts['finish.coating'] = { state: 'VALUE', value: patch.coating };
                  if (patch.ralColor) nextOpts['finish.ralColor'] = { state: 'VALUE', value: patch.ralColor };
                  if (patch.doorModelCode) {
                    nextOpts['facade.doorModelCode'] = { state: 'VALUE', value: patch.doorModelCode };
                  }
                  const nextCanvas: FaceCanvas = { ...baseCanvas, options: nextOpts };
                  return {
                    ...cur,
                    spec: {
                      ...sp,
                      faceOverrides: {
                        ...prevOv,
                        [effectiveFaceId]: {
                          ...prevFace,
                          faceId: effectiveFaceId,
                          canvas: nextCanvas,
                          ...(patch.coating ? { finish: patch.coating } : {}),
                          ...(patch.role ? { role: patch.role } : {}),
                        },
                      },
                    } as unknown as Record<string, unknown>,
                  };
                });
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <ClipboardPaste
                className={`h-3.5 w-3.5 ${canPasteStave ? 'text-[#5bb872]' : 'text-[#7d818b]'}`}
              />
              <span>پیست طرح روی این ضلع</span>
            </span>
          </button>}
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-copy-face-all"
            onClick={() =>
              actAndClose(() => {
                focusPartForEditing({ rowId: row.studioRowId, faceId: effectiveFaceId });
                applyCopyFaceToAllFacesMacro(useStudioStore.getState());
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Wand2 className="h-3.5 w-3.5 text-violet-300" />
              <span>کپی طرح روی همه وجوه ستون</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-toggle-face-role"
            onClick={() =>
              actAndClose(() => {
                updateRow(row.studioRowId, cur => {
                  const sp = cur.spec as StudioColumnRowSpec;
                  const prevOv = sp.faceOverrides ?? {};
                  const nextRole = isFaceHidden ? 'VISIBLE_FACADE' : 'HIDDEN_WALL';
                  return {
                    ...cur,
                    spec: {
                      ...sp,
                      faceOverrides: {
                        ...prevOv,
                        [effectiveFaceId]: {
                          ...(prevOv[effectiveFaceId] ?? {}),
                          faceId: effectiveFaceId,
                          role: nextRole,
                        },
                      },
                    } as unknown as Record<string, unknown>,
                  };
                });
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              {isFaceHidden ? (
                <Eye className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-[#9ca3af]" />
              )}
              <span>{isFaceHidden ? 'تبدیل به نمای قابل دید' : 'تبدیل به دیوار مخفی'}</span>
            </span>
          </button>

          {activeStave && (
            <>
              <div className="my-1 border-t border-[#3a3d45]" />
              <div className="grid grid-cols-3 gap-1 px-1 py-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-stave-mirror"
                  onClick={() => actAndClose(() => mirrorColumnStave(row.studioRowId, activeStave.id))}
                  className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
                >
                  <FlipHorizontal2 className="h-3 w-3 text-[#7dd3fc]" />
                  <span>قرینه</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-stave-duplicate"
                  onClick={() =>
                    actAndClose(() => duplicateColumnStave(row.studioRowId, activeStave.id))
                  }
                  className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
                >
                  <CopyPlus className="h-3 w-3 text-emerald-300" />
                  <span>تکثیر</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-stave-delete"
                  disabled={staves.length <= 2}
                  onClick={() => actAndClose(() => removeColumnStave(row.studioRowId, activeStave.id))}
                  className="flex items-center justify-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 py-1 text-[10px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-35"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>حذف</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. GRID ROW CONTEXT MENU */}
      {isRowMode && row && (
        <div className="space-y-0.5">
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-row"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  faceId: effectiveFaceId,
                  tab: row.kind === 'FLAT_PANEL' ? 'face_canvas' : primary?.id,
                }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span>ویرایش کامل در بوم CAD</span>
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1 px-1 py-0.5">
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-row-copy-specs"
              onClick={() =>
                actAndClose(() =>
                  setStudioGridClipboard({
                    kind: 'row',
                    options: (row.options ?? {}) as Record<string, OptionValue<unknown>>,
                    labelFa: `خصایص «${row.label ?? row.studioRowId}»`,
                  }),
                )
              }
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
            >
              <ClipboardCopy className="h-3 w-3 text-[#7dd3fc]" />
              <span>کپی خصایص</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-row-paste-specs"
              disabled={!canPasteRow}
              onClick={() =>
                actAndClose(() => {
                  if (!clipboard || clipboard.kind !== 'row') return;
                  updateRow(row.studioRowId, cur => {
                    let acc = cur;
                    for (const [optId, val] of Object.entries(clipboard.options)) {
                      if (!isOptionApplicableToRow(acc, optId)) continue;
                      acc = applyRowOptionPatch(acc, optId, val, draft.projectDefaults);
                    }
                    return acc;
                  });
                })
              }
              className={`flex items-center justify-center gap-1 rounded border py-1 text-[10.5px] disabled:opacity-40 ${
                canPasteRow
                  ? 'border-[#5bb872]/60 bg-[#5bb872]/15 text-[#86efac] hover:bg-[#5bb872]/30'
                  : 'border-[#3d414a] bg-[#1c1e22] text-[#b2b5bd]'
              }`}
            >
              <ClipboardPaste className="h-3 w-3" />
              <span>پیست خصایص</span>
            </button>
          </div>

          <button
            type="button"
            role="menuitem"
            data-testid="ctx-row-selective-copy"
            onClick={() =>
              actAndClose(() =>
                dispatchGridAction({ type: 'openSelectiveCopy', rowId: row.studioRowId }),
              )
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#9fa5b0]" />
              <span>کپی انتخابی پیشرفته…</span>
            </span>
          </button>

          {/* Inline Type Switcher */}
          <div className="px-2 py-1">
            <div className="mb-1 text-[10px] text-[#9ca3af]">تغییر نوع قطعه:</div>
            <div className="grid grid-cols-3 gap-1">
              {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                <button
                  key={opt.type}
                  type="button"
                  data-testid={`ctx-convert-type-${opt.type}`}
                  onClick={() =>
                    actAndClose(() =>
                      updateRow(row.studioRowId, cur =>
                        convertStudioRowType(
                          cur,
                          opt.type,
                          draft.projectDefaults?.thicknessMm ?? 18,
                        ),
                      ),
                    )
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                    currentRowType === opt.type
                      ? 'border-[#38bdf8] bg-[#0284c7] text-white'
                      : 'border-[#454a54] bg-[#1c1e22] text-[#d1d5db] hover:bg-[#2e3138]'
                  }`}
                >
                  {opt.labelFa}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            data-testid="ctx-toggle-bom"
            onClick={() =>
              actAndClose(() => {
                setBottomDrawerOpen(true);
                window.dispatchEvent(
                  new CustomEvent('kardo:toggle-bom', { detail: { rowId: row.studioRowId } }),
                );
              })
            }
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-emerald-300" />
              <span>باز/بستن تکمیلی و BOM</span>
            </span>
          </button>

          {row.kind === 'FLAT_PANEL' && (role === 'COUNTERTOP' || (!role && row.spec.partName === 'صفحه کابینت')) && (
              <div className="px-1 py-1">
                <div className="mb-1 px-1 text-[10px] text-[#9ca3af]">برش سریع صفحه:</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['sink_std', '+ سینک', 'ctx-cutout-sink'],
                      ['hob_5', '+ گاز ۵شعله', 'ctx-cutout-hob'],
                      ['faucet_35', '+ شیر Ø35', 'ctx-cutout-faucet'],
                    ] as const
                  ).map(([presetId, lbl, tid]) => (
                    <button
                      key={presetId}
                      type="button"
                      role="menuitem"
                      data-testid={tid}
                      onClick={() =>
                        actAndClose(() => {
                          const p = PANEL_CUTOUT_PRESETS.find(x => x.id === presetId);
                          if (!p) return;
                          const fp = row.spec as StudioFlatPanelSpec;
                          updateRow(row.studioRowId, cur =>
                            addPanelFeature(cur, p.build(fp.widthMm, fp.heightMm)),
                          );
                        })
                      }
                      className="rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] text-[#7dd3fc] hover:border-[#2f7fe0] hover:bg-[#114c86]/40"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
          )}
          {row.kind === 'FLAT_PANEL' && !role && row.spec.productCategory !== 'PANEL' && (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-mirror-split"
                onClick={() =>
                  actAndClose(() => {
                    focusPartForEditing({ rowId: row.studioRowId });
                    applyMirrorSplitMacro(useStudioStore.getState());
                  })
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Scissors className="h-3.5 w-3.5 text-amber-300" />
                  <span>تبدیل به زوج‌لنگه قرینه</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-drawer-split"
                onClick={() =>
                  actAndClose(() => {
                    focusPartForEditing({ rowId: row.studioRowId });
                    applyDrawerStackSplitterMacro(useStudioStore.getState(), 3);
                  })
                }
                className={itemCls}
              >
                <span className="flex items-center gap-2">
                  <Rows3 className="h-3.5 w-3.5 text-[#7dd3fc]" />
                  <span>تقسیم به ۳ کشو</span>
                </span>
              </button>
            </>
          )}

          {row.kind === 'COLUMN' && (
            <div className="space-y-1 px-1 py-1">
              <div className="px-1 text-[10px] text-[#9ca3af]">بستن بالا و پایین ستون:</div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-inset-both"
                  onClick={() =>
                    actAndClose(() =>
                      updateRow(row.studioRowId, cur =>
                        applyColumnCapsPatch(cur, {
                          topCap: { fitMode: 'INSET' },
                          bottomCap: { fitMode: 'INSET' },
                        }),
                      ),
                    )
                  }
                  className="rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:border-[#2f7fe0] hover:bg-[#114c86]/40"
                >
                  هر دو توکار
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-overlay-both"
                  onClick={() =>
                    actAndClose(() =>
                      updateRow(row.studioRowId, cur =>
                        applyColumnCapsPatch(cur, {
                          topCap: { fitMode: 'OVERLAY' },
                          bottomCap: { fitMode: 'OVERLAY' },
                        }),
                      ),
                    )
                  }
                  className="rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:border-[#2f7fe0] hover:bg-[#114c86]/40"
                >
                  هر دو روکار
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-top-only"
                  onClick={() =>
                    actAndClose(() =>
                      updateRow(row.studioRowId, cur =>
                        applyColumnCapsPatch(cur, {
                          topCap: { fitMode: 'OVERLAY' },
                          bottomCap: { fitMode: 'OPEN' },
                        }),
                      ),
                    )
                  }
                  className="rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:border-[#2f7fe0] hover:bg-[#114c86]/40"
                >
                  فقط سقف روکار
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-open-both"
                  onClick={() =>
                    actAndClose(() =>
                      updateRow(row.studioRowId, cur =>
                        applyColumnCapsPatch(cur, {
                          topCap: { fitMode: 'OPEN' },
                          bottomCap: { fitMode: 'OPEN' },
                        }),
                      ),
                    )
                  }
                  className="rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] text-[#b2b5bd] hover:bg-[#343841]"
                >
                  باز (حذف)
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-copy"
                  onClick={() =>
                    actAndClose(() => {
                      const pc = (row.spec as StudioColumnRowSpec)?.platesConfig;
                      const sum = formatColumnCapsSummary(pc);
                      setStudioGridClipboard({
                        kind: 'column_caps',
                        platesConfig: {
                          ...(pc?.topCap ? { topCap: pc.topCap } : {}),
                          ...(pc?.bottomCap ? { bottomCap: pc.bottomCap } : {}),
                          ...(pc?.heightMode ? { heightMode: pc.heightMode } : {}),
                        },
                        labelFa: `سقف/کف: ${sum.shortText}`,
                      });
                    })
                  }
                  className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
                >
                  <ClipboardCopy className="h-3 w-3 text-[#7dd3fc]" />
                  <span>کپی سقف/کف</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-col-caps-paste"
                  disabled={!canPasteColumnCaps}
                  onClick={() =>
                    actAndClose(() => {
                      if (!clipboard || clipboard.kind !== 'column_caps') return;
                      updateRow(row.studioRowId, cur =>
                        applyColumnCapsPatch(cur, clipboard.platesConfig),
                      );
                    })
                  }
                  className={`flex items-center justify-center gap-1 rounded border py-1 text-[10px] disabled:opacity-40 ${
                    canPasteColumnCaps
                      ? 'border-[#5bb872]/60 bg-[#5bb872]/15 text-[#86efac] hover:bg-[#5bb872]/30'
                      : 'border-[#3d414a] bg-[#1c1e22] text-[#b2b5bd]'
                  }`}
                >
                  <ClipboardPaste className="h-3 w-3" />
                  <span>پیست سقف/کف</span>
                </button>
              </div>
            </div>
          )}

          {row.kind === 'COLUMN' && staves.length > 0 && (
            <button
              type="button"
              role="menuitem"
              data-testid="ctx-col-add-stave"
              onClick={() => actAndClose(() => addColumnStave(row.studioRowId))}
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <Plus className="h-3.5 w-3.5 text-emerald-300" />
                <span>افزودن ضلع جدید (+۱)</span>
              </span>
            </button>
          )}

          <div className="my-1 border-t border-[#3a3d45]" />
          <div className="grid grid-cols-2 gap-1 px-1 py-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => actAndClose(() => setRowLocked(row.studioRowId, !row.locked))}
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
            >
              {row.locked ? (
                <Unlock className="h-3 w-3 text-amber-300" />
              ) : (
                <Lock className="h-3 w-3 text-[#9ca3af]" />
              )}
              <span>{row.locked ? 'بازکردن قفل' : 'قفل ردیف'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => actAndClose(() => setRowHiddenInScene(row.studioRowId, !isRowHidden))}
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10.5px] hover:bg-[#343841]"
            >
              {isRowHidden ? (
                <Eye className="h-3 w-3 text-emerald-300" />
              ) : (
                <EyeOff className="h-3 w-3 text-[#9ca3af]" />
              )}
              <span>{isRowHidden ? 'نمایش' : 'مخفی در نما'}</span>
            </button>
          </div>

          <button
            type="button"
            role="menuitem"
            data-testid="ctx-duplicate-row"
            onClick={() => actAndClose(() => duplicateRow(row.studioRowId, createRowId('row')))}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              <CopyPlus className="h-3.5 w-3.5 text-emerald-300" />
              <span>تکرار ردیف</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="ctx-delete-row"
            onClick={() => actAndClose(() => deleteRows([row.studioRowId]))}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right text-rose-300 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>حذف ردیف</span>
          </button>
        </div>
      )}

      {/* 5. GLOBAL CANVAS CONTEXT MENU */}
      {!isColHeaderMode && !row && (
        <div className="space-y-0.5">
          <div className="grid grid-cols-3 gap-1 px-1 py-0.5">
            <button
              type="button"
              onClick={() =>
                actAndClose(() =>
                  addRow(
                    createPresetRow('door_shaker', {
                      rowId: createRowId('row'),
                      thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
                    }),
                  ),
                )
              }
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
            >
              <DoorClosed className="h-3 w-3 text-[#38bdf8]" />
              <span>+ درب</span>
            </button>
            <button
              type="button"
              onClick={() =>
                actAndClose(() =>
                  addRow(
                    createPresetRow('col_regular_8', {
                      rowId: createRowId('col'),
                      thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
                    }),
                  ),
                )
              }
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
            >
              <Hexagon className="h-3 w-3 text-violet-300" />
              <span>+ ستون</span>
            </button>
            <button
              type="button"
              onClick={() =>
                actAndClose(() =>
                  addRow(createPresetRow('coffee_bar_concave', { rowId: createRowId('curve') })),
                )
              }
              className="flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
            >
              <Spline className="h-3 w-3 text-teal-300" />
              <span>+ هلال</span>
            </button>
            <button
              type="button"
              data-testid="ctx-add-countertop"
              onClick={() =>
                actAndClose(() =>
                  addRow(createQuickCountertopRow(createRowId('row'), draft.projectDefaults)),
                )
              }
              className="col-span-1 flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
            >
              <Square className="h-3 w-3 text-amber-300" />
              <span>+ صفحه</span>
            </button>
            <button
              type="button"
              data-testid="ctx-add-linear-trim"
              onClick={() =>
                actAndClose(() =>
                  addRow(createPresetRow('trim_crown_three_step', { rowId: createRowId('trim') })),
                )
              }
              className="col-span-2 flex items-center justify-center gap-1 rounded border border-[#3d414a] bg-[#1c1e22] py-1 text-[10px] hover:bg-[#343841]"
            >
              <LayoutPanelTop className="h-3 w-3 text-emerald-300" />
              <span>+ تاج / پاخور</span>
            </button>
          </div>

          {has3DViewer && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                actAndClose(() => setActiveViewport(activeViewport === '3D' ? '2D' : '3D'))
              }
              className={itemCls}
            >
              <span className="flex items-center gap-2">
                <Box className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>{activeViewport === '3D' ? 'تغییر به نمای 2D' : 'تغییر به نمای 3D'}</span>
              </span>
            </button>
          )}

          {onToggleFullscreen && <button
            type="button"
            role="menuitem"
            onClick={() => actAndClose(onToggleFullscreen)}
            className={itemCls}
          >
            <span className="flex items-center gap-2">
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5 text-[#9ca3af]" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 text-[#9ca3af]" />
              )}
              <span>{isFullscreen ? 'خروج از تمام‌صفحه' : 'نمایش تمام‌صفحه'}</span>
            </span>
          </button>}

          <div className="flex items-center gap-1 border-t border-[#3a3d45] pt-1">
            <button
              type="button"
              disabled={!canUndo()}
              onClick={() => actAndClose(() => undo())}
              className="flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[10.5px] hover:bg-[#343841] disabled:opacity-40"
            >
              <Undo2 className="h-3 w-3" />
              <span>بازگشت</span>
            </button>
            <button
              type="button"
              disabled={!canRedo()}
              onClick={() => actAndClose(() => redo())}
              className="flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[10.5px] hover:bg-[#343841] disabled:opacity-40"
            >
              <Redo2 className="h-3 w-3" />
              <span>جلو</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
