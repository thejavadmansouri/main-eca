import { describe, it, expect } from 'vitest';
import { studioDraftSchema, type StudioColumnRowSpec, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore } from './studio-store';
import { columnPanel, editColumnPanel } from './column-panel';
import { applyRowOptionPatch, GRID_INLINE_OPTION_CATALOG, isOptionApplicableToRow } from './row-option-helpers';
import { convertStudioRowType } from './shorthand-parser';
import { makePanel } from './panel-layout';
import { createPresetRow } from './studio-presets';

describe('Door fields on a column', () => {
  it.each([
    [convertStudioRowType(makePanel({ x: 0, y: 0, widthMm: 650, heightMm: 900 }), 'COLUMN'), 'face-1', 'face-0'],
    [createPresetRow('col_customer_6stave'), 'stave-2', 'stave-1'],
  ] as const)('keeps the column path and adjacent face unchanged (case %#)', (row, id, other) => {
    const state = createStudioStore({ ...createEmptyFreeEntryDraft('column-grid'), rows: [row] }).getState;
    const compiled = () => state().compiledPlan.rows[0]!;
    const current = () => state().draft.rows[0]!;
    const item = (key: string) => compiled().bomItems.find(b => b.faceId === key && b.partKind === 'COMPONENT')!;
    const panel = () => columnPanel(current(), item(id));
    const edit = (patch: (r: StudioRow) => StudioRow) =>
      state().updateRow(row.studioRowId, r => editColumnPanel(r, item(id), patch));
    const set = (key: string, value: unknown) =>
      edit(r => applyRowOptionPatch(r, key, { state: 'VALUE', value }));
    const base = item(id);
    const sibling = item(other);
    const geometry = compiled().columnGeometries;
    const fields = (r: StudioRow) => GRID_INLINE_OPTION_CATALOG.filter(m => isOptionApplicableToRow(r, m.id)).map(m => m.id);
    expect(fields(panel())).toEqual(fields(createPresetRow('door_plain')));
    set('hardware.hingeSide', 'left');
    expect(item(id).cncOps).toContainEqual(expect.objectContaining({ type: 'HINGE_CUP_DRILL', side: 'left' }));
    state().undo();
    expect(item(id)).toEqual(base);
    state().redo();
    set('hardware.handleType', 'two_hole_96');
    set('edge.bandsMm', { L1: 2, L2: 2 });
    set('spec.materialType', 'MDF');
    set('finish.coating', 'RAW');
    set('finish.ralColor', 'RAL 9010');
    edit(r => ({ ...r, label: 'A2' }));
    expect(item(id)).toMatchObject({
      partName: 'A2', materialType: 'MDF', finish: 'RAW', edgeBandsMm: { L1: 2, L2: 2 },
      finishedDims: base.finishedDims,
    });
    expect(item(id).cutDims.widthMm).toBeCloseTo(base.cutDims.widthMm - 4, 1);
    expect(item(id).cncOps).toContainEqual(expect.objectContaining({ type: 'HANDLE_PREP' }));
    expect(compiled().columnGeometries).toEqual(geometry);
    expect((current().spec as StudioColumnRowSpec).columnSpec).toEqual(row.spec.columnSpec);
    expect(item(other)).toEqual(sibling);
    const edited = item(id);
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    expect(item(id)).toEqual(edited);
    expect(panel().options?.['finish.ralColor']).toEqual({ state: 'VALUE', value: 'RAL 9010' });
    expect(state().draft.rows).toHaveLength(1);
    expect(editColumnPanel(current(), item(id), { quantity: 0 })).toBe(current());
    expect(editColumnPanel({ ...current(), locked: true }, item(id), { label: 'blocked' }).label).toBe(row.label);
  });
});
