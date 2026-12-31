import { describe, expect, it } from 'vitest';
import { studioDraftSchema, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore, resolveRowFaceCanvas } from './studio-store';
import { createPresetRow } from './studio-presets';
import { convertStudioRowType } from './shorthand-parser';
import { makePanel } from './panel-layout';

function regular() {
  return convertStudioRowType(makePanel({ x: 0, y: 0, widthMm: 650, heightMm: 900 }), 'COLUMN');
}

function workspace(...rows: StudioRow[]) {
  return createStudioStore({ ...createEmptyFreeEntryDraft('column-faces'), rows }).getState;
}

const flute = {
  id: 'test-flute',
  kind: 'FLUTED',
  orientation: 'VERTICAL',
  grooveWidthMm: 8,
  depthMm: 4,
  pitchMm: 22,
  lineCount: 3,
  withFrame: false,
  margins: { top: 40, bottom: 40, left: 20, right: 20 },
} as const;

describe('Column face editing', () => {
  it.each([
    [regular(), 'face-1', 'face-0'],
    [createPresetRow('col_customer_6stave'), 'stave-2', 'stave-1'],
  ] as const)('isolates CNC operations across history and reopen (case %#)', (row, id, other) => {
    const state = workspace(row);
    const rowId = row.studioRowId;
    const item = (faceId: string) => state().compiledPlan.rows[0]!.bomItems.find(
      p => p.faceId === faceId && p.partKind === 'COMPONENT',
    )!;
    const before = item(id);
    const sibling = item(other);
    state().focusPartForEditing({ rowId, faceId: id });
    state().upsertMachiningOperation(rowId, id, flute);
    const edited = item(id);
    expect(edited.finishedDims).toEqual(before.finishedDims);
    expect(edited.cncOps).toContainEqual(expect.objectContaining({
      type: 'FLUTED_GROOVES', depthMm: 4, lineCount: 3, pitchMm: 22,
      grooveLengthMm: before.finishedDims.heightMm - 80,
    }));
    expect(item(other)).toEqual(sibling);
    state().undo();
    expect(item(id)).toEqual(before);
    state().redo();
    expect(item(id)).toEqual(edited);
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    expect(item(other)).toEqual(sibling);
    expect(item(id)).toEqual(edited);
  });

  it('keeps the selected row and clears the previous edge and zone when switching columns', () => {
    const a = createPresetRow('col_customer_6stave');
    const b = createPresetRow('col_customer_6stave');
    const state = workspace(a, b);
    const faceId = 'stave-2';
    state().focusPartForEditing({ rowId: a.studioRowId, faceId });
    state().setActiveZone('old-zone');
    state().setActiveEdge('L1');
    state().focusPartForEditing({ rowId: b.studioRowId, faceId });
    expect(state()).toMatchObject({
      activeRowId: b.studioRowId, activeFaceId: faceId, activeZoneId: null, activeEdgeCode: null,
    });
    state().updateColumnStave(b.studioRowId, faceId, s => ({ ...s, heightMm: 2222 }));
    expect(state().draft.rows[0]).toEqual(a);
    const parts = state().compiledPlan.rows[1]!.bomItems;
    expect(parts.find(p => p.faceId === faceId)?.finishedDims.heightMm).toBe(2222);
    expect(parts.find(p => p.faceId === 'stave-1')?.finishedDims.heightMm).toBe(2400);
  });

  it('retains face options when a door model is applied and leaves adjacent faces untouched', () => {
    const row = regular();
    const state = workspace(row);
    const id = 'face-2';
    const read = () => resolveRowFaceCanvas(state().draft.rows[0]!, id);
    state().applyPlusChoobModelToRowOrStave(row.studioRowId, 'DN 2030', id);
    const color = { state: 'VALUE', value: 'RAW' } as const;
    state().updateFaceCanvas(row.studioRowId, { ...read()!, options: { 'finish.coating': color } }, id);
    state().applyPlusChoobModelToRowOrStave(row.studioRowId, 'DN 2030', id);
    expect(read()?.options?.['finish.coating']).toEqual(color);
    expect(read()?.options?.['facade.doorModelCode']).toEqual({ state: 'VALUE', value: 'DN 2030' });
    expect(resolveRowFaceCanvas(state().draft.rows[0]!, 'face-0')).toBeFalsy();
  });

  it('rejects edits to a locked column without changing its draft or history', () => {
    const row = { ...regular(), locked: true };
    const state = workspace(row);
    const before = state().draft;
    state().upsertMachiningOperation(row.studioRowId, 'face-1', flute);
    state().applyPlusChoobModelToRowOrStave(row.studioRowId, 'DN 2030', 'face-1');
    expect(state().draft).toEqual(before);
    expect(state().canUndo()).toBe(false);
  });
});
