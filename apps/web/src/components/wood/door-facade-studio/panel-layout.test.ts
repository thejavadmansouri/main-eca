import { act, fireEvent, renderHook } from '@testing-library/react';
import { useRowEditing } from './use-row-editing';
import { useShapeStudioStore } from './shape-studio/shape-studio-store';
import { describe, expect, it } from 'vitest';
import { studioDraftSchema } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { corners, makePanel, panelBox, panelSpec, pasteRow } from './panel-layout';
import { createStudioStore, useStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

describe('Panel canvas', () => {
  const initial = createEmptyFreeEntryDraft('free-board');
  const box = { x: -35, y: 25, widthMm: 645, heightMm: 490 };
  it('normalizes reverse drags and persists only the drawing origin with the panel', () => {
    expect(corners({ x: 610, y: 515 }, { x: -35, y: 25 })).toEqual(box);
    const row = makePanel(box);
    const draft = studioDraftSchema.parse(JSON.parse(JSON.stringify({ ...initial, rows: [row] })));
    expect(panelBox(draft.rows[0]!)).toEqual(box);
    expect(panelBox({ ...row, spec: { ...row.spec, widthMm: 0 } })).toBeNull();
    expect(panelBox({ ...row, spec: { ...row.spec, shapeDocument: {} } })).toBeNull();
    expect(panelBox({ ...row, hiddenInScene: true })).toBeNull();
  });

  it('keeps nesting dimensions independent of position through undo, redo and reopen', () => {
    const row = makePanel(box);
    const state = createStudioStore({ ...initial, rows: [row] }).getState;
    const nest = () => studioPlanToWizardNestingParts(state().compiledPlan);
    const parts = nest();
    expect(parts.summary.totalEligiblePhysicalPieces).toBe(1);
    const moved = { ...box, x: 125, y: -90 };
    state().updateRow(row.studioRowId, { spec: panelSpec(moved) });
    expect(nest().nestableRawParts).toEqual(parts.nestableRawParts);
    state().undo();
    expect(panelBox(state().draft.rows[0]!)).toEqual(box);
    state().redo();
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    expect(panelBox(state().draft.rows[0]!)).toEqual(moved);
    expect(nest().nestableRawParts).toEqual(parts.nestableRawParts);
  });

  it('routes Persian keyboard shortcuts to the board and leaves numeric input edits alone', () => {
    const row = makePanel(box);
    const previous = useStudioStore.getState();
    const clipboard = useShapeStudioStore.getState();
    previous.loadDraft({ ...initial, rows: [row] });
    const hook = renderHook(() => useRowEditing({ simple: true }));
    const input = document.createElement('input');
    input.type = 'number';
    document.body.append(input);
    const rows = () => useStudioStore.getState().draft.rows;
    try {
      fireEvent.keyDown(window, { key: 'ز', code: 'KeyC', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'ر', code: 'KeyV', ctrlKey: true });
      expect(rows()).toHaveLength(2);
      fireEvent.keyDown(input, { key: 'Backspace' });
      fireEvent.keyDown(input, { code: 'KeyZ', ctrlKey: true });
      expect(rows()).toHaveLength(2);
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(rows()).toHaveLength(1);
      fireEvent.keyDown(window, { key: 'ظ', code: 'KeyZ', ctrlKey: true });
      expect(rows()).toHaveLength(2);
      fireEvent.keyDown(window, { code: 'KeyZ', ctrlKey: true, shiftKey: true });
      expect(rows()).toHaveLength(1);
      // Redo clears selection. A stray Backspace must not delete another panel.
      fireEvent.keyDown(window, { key: 'Backspace' });
      expect(rows()).toHaveLength(1);
      act(() => useStudioStore.getState().setSelectedRows([rows()[0]!.studioRowId]));
      fireEvent.keyDown(window, { key: 'Backspace' });
      expect(rows()).toHaveLength(0);
    } finally {
      hook.unmount();
      input.remove();
      act(() => {
        useStudioStore.setState(previous);
        useShapeStudioStore.setState(clipboard);
      });
    }
  });

  it('pastes an independent snapshot and respects a locked panel', () => {
    const row = makePanel(box);
    const state = createStudioStore({ ...initial, rows: [row] }).getState;
    const source = state().draft.rows[0]!;
    state().updateRow(row.studioRowId, { spec: { widthMm: 350 } });
    const duplicate = pasteRow(state().draft, source);
    expect(panelBox(duplicate)).toEqual({ ...box, x: 5, y: 65 });
    expect(duplicate.studioRowId).not.toBe(source.studioRowId);
    state().addRow({ ...duplicate, locked: true });
    const saved = state().draft;
    state().deleteRows([duplicate.studioRowId]);
    state().updateRow(duplicate.studioRowId, { spec: { widthMm: 5 } });
    expect(state().draft).toEqual(saved);
    expect(studioPlanToWizardNestingParts(state().compiledPlan).summary.totalEligiblePhysicalPieces).toBe(2);
  });
});
