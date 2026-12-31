import { useEffect } from 'react';
import { panelBox, pasteRow } from './panel-layout';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { useShapeStudioStore } from './shape-studio/shape-studio-store';

export function ignoreStudioKey(e: KeyboardEvent) {
  return e.defaultPrevented || e.isComposing || e.altKey ||
    (e.target instanceof Element && !!e.target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable], [role="textbox"]')) ||
    !!document.querySelector('[data-studio-locked="true"], dialog[open], [role="dialog"]:not([hidden]):not([data-state="closed"]), [role="alertdialog"]');
}

export function useRowEditing({ simple = false, disabled = false, pasteShape, cancel }: {
  simple?: boolean;
  disabled?: boolean;
  pasteShape?: () => void;
  cancel?: () => void;
}) {
  const draft = useStudioStore(s => s.draft);
  const id = useStudioStore(s => s.activeRowId);
  const row = draft.rows.find(r => r.studioRowId === id && (!simple || panelBox(r)));
  const copied = useShapeStudioStore(s => s.copiedRow);
  const canPaste = !!copied && (!simple || !!panelBox(copied));
  const locked = !!row && isPartOrLayerLocked(draft, row.studioRowId);
  const copy = () => {
    if (row) useShapeStudioStore.getState().copyRow(row);
  };
  const insert = (source = copied) => {
    if (!source || (simple && !panelBox(source))) return;
    const next = pasteRow(draft, source);
    const store = useStudioStore.getState();
    store.addRow(next);
    store.setSelectedRows([next.studioRowId]);
  };
  const child = useStudioStore(s => !!(s.selectedParts.length || s.pairAnchorPart ||
    s.activeFaceId || s.activeStaveId || s.activeSubItemId));
  const remove = () => useStudioStore.getState().deleteSelection();
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (ignoreStudioKey(e)) return;
      const store = useStudioStore.getState();
      if (!simple && store.isShapeStudioOpen) return;
      const key = e.code || e.key;
      if (!e.ctrlKey && !e.metaKey && (key === 'Delete' || e.key === 'Delete' || key === 'Backspace')) {
        if (document.querySelector('[data-testid="studio-context-menu"]')) return;
        e.preventDefault();
        if (!e.repeat) store.deleteSelection();
        return;
      }
      if (!simple && (store.selectedParts.length || store.activeSubItemId) && !['KeyZ', 'KeyY'].includes(key)) return;
      if (key === 'Escape') return cancel?.();
      if (simple && store.selectedParts.length && !['KeyZ','KeyY'].includes(key)) return;
      if (e.ctrlKey || e.metaKey) {
        if (key === 'KeyZ' || key === 'KeyY' || /^[zy]$/i.test(key)) {
          e.preventDefault();
          if (e.shiftKey || key === 'KeyY' || /^y$/i.test(key)) store.redo();
          else store.undo();
        } else if (key === 'KeyV' || /^v$/i.test(key)) {
          if (!canPaste && !pasteShape) return;
          e.preventDefault();
          if (canPaste) insert();
          else pasteShape?.();
        } else if (row && !e.shiftKey && (['KeyC','KeyX','KeyD'].includes(key) || /^[cxd]$/i.test(key))) {
          const selection = window.getSelection();
          if (selection && !selection.isCollapsed && selection.toString()) return;
          e.preventDefault();
          if (e.repeat) return;
          if (key === 'KeyD' || /^d$/i.test(key)) insert(row);
          else if (key === 'KeyC' || /^c$/i.test(key)) copy();
          else if (!locked && !store.pairAnchorPart && store.selectedRowIds.length <= 1 &&
            (!child || row.kind === 'FLAT_PANEL')) { copy(); remove(); }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return { row, locked, child, copy, remove, canPaste, paste: () => insert() };
}
