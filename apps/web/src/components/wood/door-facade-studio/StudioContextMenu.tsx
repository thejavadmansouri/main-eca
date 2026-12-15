'use client';

import * as React from 'react';
import {
  Box,
  CopyPlus,
  DoorClosed,
  Eye,
  EyeOff,
  Hexagon,
  Layers,
  Maximize2,
  Minimize2,
  Palette,
  Pencil,
  Redo2,
  Scissors,
  Spline,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { StudioColumnRowSpec, StudioRow } from '@warehouse-os/wood-engine';
import {
  convertStudioRowType,
  createRowId,
  detectRowQuickEntryType,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
} from './shorthand-parser';
import { applyCopyFaceToAllFacesMacro, applyMirrorSplitMacro } from './studio-macros';
import { createPresetRow } from './studio-presets';
import { useStudioStore } from './studio-store';

export interface StudioContextMenuTarget {
  x: number;
  y: number;
  rowId: string | null;
  faceId: string | null;
  surface: string | null;
}

export interface StudioContextMenuProps {
  target: StudioContextMenuTarget | null;
  onClose: () => void;
  onToggleFullscreen: () => void;
  has3DViewer?: boolean;
}

function isNativeEditableTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.closest('[contenteditable="true"]')) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();
    return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit' && type !== 'reset';
  }
  return false;
}

export { isNativeEditableTarget };

export function StudioContextMenu({
  target,
  onClose,
  onToggleFullscreen,
  has3DViewer = false,
}: StudioContextMenuProps): React.JSX.Element | null {
  const store = useStudioStore();
  const {
    draft,
    activeViewport,
    isFullscreen,
    setActiveViewport,
    setBottomDrawerOpen,
    focusPartForEditing,
    updateRow,
    duplicateRow,
    deleteRows,
    addRow,
    undo,
    redo,
    canUndo,
    canRedo,
  } = store;

  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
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

  const row: StudioRow | null =
    (target.rowId ? draft.rows.find(r => r.studioRowId === target.rowId) : null) ?? null;
  const currentRowType: QuickEntryPartType | null = row ? detectRowQuickEntryType(row) : null;
  const colSpec = row?.kind === 'COLUMN' ? (row.spec as StudioColumnRowSpec) : null;
  const isFaceHidden =
    Boolean(target.faceId && colSpec?.faceOverrides?.[target.faceId]?.role === 'HIDDEN_WALL');

  // Keep menu inside viewport cleanly
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuW = 264;
  const menuH = 420;
  const leftPx = Math.max(8, Math.min(target.x, Math.max(8, winW - menuW - 12)));
  const topPx = Math.max(8, Math.min(target.y, Math.max(8, winH - menuH - 12)));

  const actAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      dir="rtl"
      role="menu"
      aria-label="منوی اختصاصی استودیو کاردو"
      data-testid="studio-context-menu"
      style={{ top: `${topPx}px`, left: `${leftPx}px`, width: `${menuW}px` }}
      onContextMenu={e => e.preventDefault()}
      className="fixed z-[120] overflow-hidden rounded-lg border border-[#454a54] bg-[#24262b] p-1 text-[11.5px] text-[#f3f4f6] shadow-2xl"
    >
      {/* Target Header */}
      <div className="mb-1 flex items-center justify-between border-b border-[#3a3d45] px-2 py-1 text-[10.5px] text-[#9ca3af]">
        <span className="truncate font-semibold text-[#7dd3fc]">
          {target.faceId && row
            ? `${row.label || 'ستون'} · ${target.faceId}`
            : row
              ? row.label || row.studioRowId
              : 'عملیات بوم و استودیو کاردو'}
        </span>
        <span className="font-mono text-[9.5px]">KARDO</span>
      </div>

      {/* Face-specific actions (Column side editing) */}
      {row && row.kind === 'COLUMN' && target.faceId && (
        <div className="mb-1 space-y-0.5 border-b border-[#3a3d45] pb-1">
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-face-canvas"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  faceId: target.faceId,
                  tab: 'face_canvas',
                  viewMode: 'unrolled',
                  viewport: '2D',
                }),
              )
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Pencil className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>ویرایش قاب و طرح این ضلع</span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-face-options"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  faceId: target.faceId,
                  tab: 'options',
                }),
              )
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Palette className="h-3.5 w-3.5 text-amber-300" />
            <span>رنگ و رگه این ضلع</span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-toggle-face-role"
            onClick={() =>
              actAndClose(() => {
                updateRow(row.studioRowId, cur => {
                  const sp = cur.spec as StudioColumnRowSpec;
                  const fId = target.faceId!;
                  const prevOv = sp.faceOverrides ?? {};
                  const nextRole = isFaceHidden ? 'VISIBLE_FACADE' : 'HIDDEN_WALL';
                  return {
                    ...cur,
                    spec: {
                      ...sp,
                      faceOverrides: {
                        ...prevOv,
                        [fId]: { ...(prevOv[fId] ?? {}), faceId: fId, role: nextRole },
                      },
                    } as unknown as Record<string, unknown>,
                  };
                });
              })
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            {isFaceHidden ? (
              <Eye className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-[#9ca3af]" />
            )}
            <span>{isFaceHidden ? 'تبدیل به نمای قابل دید' : 'تبدیل به دیوار مخفی'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-copy-face-all"
            onClick={() =>
              actAndClose(() => {
                focusPartForEditing({ rowId: row.studioRowId, faceId: target.faceId });
                applyCopyFaceToAllFacesMacro(useStudioStore.getState());
              })
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Wand2 className="h-3.5 w-3.5 text-violet-300" />
            <span>کپی طرح روی همه وجوه ستون</span>
          </button>
        </div>
      )}

      {/* Row actions */}
      {row && (
        <div className="mb-1 space-y-0.5 border-b border-[#3a3d45] pb-1">
          <button
            type="button"
            role="menuitem"
            data-testid="ctx-edit-row"
            onClick={() =>
              actAndClose(() =>
                focusPartForEditing({
                  rowId: row.studioRowId,
                  tab: row.kind === 'FLAT_PANEL' ? 'face_canvas' : 'column_curve',
                }),
              )
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Pencil className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>ویرایش کامل ردیف</span>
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
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Layers className="h-3.5 w-3.5 text-emerald-300" />
            <span>باز/بستن اجزای داخلی (BOM)</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="ctx-duplicate-row"
            onClick={() => actAndClose(() => duplicateRow(row.studioRowId, createRowId('row')))}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <CopyPlus className="h-3.5 w-3.5 text-emerald-300" />
            <span>تکرار ردیف</span>
          </button>

          {row.kind === 'FLAT_PANEL' && (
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
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
            >
              <Scissors className="h-3.5 w-3.5 text-amber-300" />
              <span>تبدیل به زوج‌لنگه قرینه</span>
            </button>
          )}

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

      {/* Global Create & Studio View Actions */}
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
        </div>

        {has3DViewer && (
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              actAndClose(() => setActiveViewport(activeViewport === '3D' ? '2D' : '3D'))
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
          >
            <Box className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>{activeViewport === '3D' ? 'تغییر به نمای 2D' : 'تغییر به نمای 3D'}</span>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={() => actAndClose(onToggleFullscreen)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-right hover:bg-[#343841]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5 text-[#9ca3af]" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5 text-[#9ca3af]" />
          )}
          <span>{isFullscreen ? 'خروج از تمام‌صفحه' : 'نمایش تمام‌صفحه'}</span>
        </button>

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
    </div>
  );
}
