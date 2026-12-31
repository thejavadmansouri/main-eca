import * as React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { BoardProperties } from './BoardProperties';
import { makePanel, panelBox } from './panel-layout';
import { combinePanels, sketchPanel } from './panel-boolean';
import { useStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

const state = useStudioStore.getState;
const previous = state();
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const panel = makePanel({ x: 0, y: 0, widthMm: 600, heightMm: 500 });
  const triangle = sketchPanel([{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 300, y: 400 }], 'triangle')!;
  state().loadDraft({ ...createEmptyFreeEntryDraft('fields'), rows: [panel, triangle] });
});
afterEach(() => {
  cleanup();
  useStudioStore.setState(previous);
  vi.unstubAllGlobals();
});

function Fields({ index }: { index: number }) {
  const row = useStudioStore(s => s.draft.rows[index]);
  return <BoardProperties row={row} thickness={16} />;
}

it('edits only the selected panel, counts copies in nesting and rejects ambiguous combinations', () => {
  const { getByTestId, getByText } = render(<Fields index={0} />);
  const other = state().draft.rows[1];
  expect(getByText('نوار PVC')).toBeTruthy();
  for (const [id, value] of [['board-name', 'front'], ['board-quantity', '3']]) {
    const field = getByTestId(id);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  }
  const draft = state().draft;
  const row = draft.rows[0];
  expect(row).toMatchObject({ label: 'front', quantity: 3 });
  expect(panelBox(row)).toMatchObject({ widthMm: 600, heightMm: 500 });
  expect(draft.rows[1]).toEqual(other);
  expect(studioPlanToWizardNestingParts(state().compiledPlan).summary.totalEligiblePhysicalPieces).toBe(4);
  expect(combinePanels(draft, row, other, 'difference')).toMatchObject({ rows: [], error: expect.any(String) });
  expect(state().draft).toBe(draft);
  act(() => { state().undo(); });
  expect(state().draft.rows[0]).toMatchObject({ label: 'front', quantity: 1 });
  act(() => { state().redo(); });
  expect(state().draft.rows).toEqual(draft.rows);
});

it('preserves the contour while editing finish and omits rectangular edge settings on a sketch', () => {
  const ui = render(<Fields index={1} />);
  const [first, shape] = state().draft.rows;
  expect(shape.spec.panelOutlineMm).toHaveLength(3);
  expect(ui.queryByText('نوار PVC')).toBeNull();
  fireEvent.click(ui.getByTestId('grid-opt-cell-' + shape.studioRowId + '-finish.coating'));
  fireEvent.click(ui.getByTestId('grid-opt-choice-finish.coating-RAW'));
  expect(state().draft.rows[1].options?.['finish.coating']).toMatchObject({ value: 'RAW' });
  expect(state().draft.rows[1].spec.panelOutlineMm).toEqual(shape.spec.panelOutlineMm);
  expect(state().draft.rows[0]).toEqual(first);
});

it('converts a free contour through the board picker without changing sibling panels', () => {
  const ui = render(<Fields index={1} />);
  const [panel, sketch] = state().draft.rows;
  const field = 'grid-opt-cell-' + sketch.studioRowId + '-spec.productCategory';
  const change = (value: string) => {
    fireEvent.click(ui.getByTestId(field));
    fireEvent.click(ui.getByTestId('grid-opt-choice-spec.productCategory-' + value));
  };
  change('SIDE_RIGHT');
  expect(ui.getByTestId(field).textContent).toContain('دیواره راست');
  expect(state().draft.rows[1].spec).toMatchObject({ ...sketch.spec, panelRole: 'SIDE_RIGHT' });
  change('DOOR');
  expect(state().draft.rows[1].spec.panelRole).toBeUndefined();
  expect(state().draft.rows[1].spec.productCategory).toBe('DOOR');
  act(() => { state().undo(); });
  expect(state().draft.rows[1].spec.panelRole).toBe('SIDE_RIGHT');
  act(() => { state().redo(); });
  expect(state().draft.rows[0]).toEqual(panel);
  expect(state().draft.rows[1].spec.panelOutlineMm).toEqual(sketch.spec.panelOutlineMm);
});
