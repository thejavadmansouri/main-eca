import { expect, it } from 'vitest';
import {
  buildParametricFurnitureAssembly, parametricFurnitureConfigSchema, solveParametricAssembly, studioDraftSchema,
} from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore } from './studio-store';
import { assemblyOf, boardBody, boardCompatible, bodyDefaults, createBoardBody } from './board-furniture';
import { makePanel } from './panel-layout';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

it.each(['COFFEE_BAR', 'ISLAND'] as const)('builds a %s from dimensions and keeps part changes through resize, undo and reload', kind => {
  const state = createStudioStore(createEmptyFreeEntryDraft('simple-board')).getState;
  const body = createBoardBody(bodyDefaults(kind, 16), state().draft);
  state().addRow(body);
  const assembly = () => assemblyOf(state().draft.rows[0]);
  const solved = solveParametricAssembly(assembly());
  const part = (id: string) => solved.parts.find(p => p.partId === id)!;
  const island = kind === 'ISLAND';
  expect(boardBody(body)).toBe(true);
  expect(boardCompatible({ ...body, hiddenInScene: true })).toBe(false);
  expect(part('part-side-left').worldBoxDimsMm).toMatchObject({
    widthMm: 16, heightMm: island ? 764 : 2000, depthMm: 600,
  });
  expect(part('part-zone-base-door-1').effectiveThicknessMm).toBe(16);
  if (island) {
    const top = part('part-countertop');
    expect(top.worldBoxDimsMm).toMatchObject({ widthMm: 1800, depthMm: 900, heightMm: 36 });
    expect(top.localTransformMm.yMm).toBe(882);
  } else {
    expect(part('part-shelf-work').localTransformMm.yMm).toBe(908);
    expect(part('part-shelf-display').localTransformMm.yMm).toBe(1458);
  }
  const id = body.studioRowId;
  expect(state().updateParametricPart(id, 'part-zone-base-door-1', { label: 'my door', grainDirection: 'WIDTHWISE' })).toBe(true);
  const bom = () => state().compiledPlan.rows[0].bomItems;
  const initial = bom();
  const resize = (totalLengthMm: number) => state().updateParametricAssembly(id, asm =>
    buildParametricFurnitureAssembly({
      ...parametricFurnitureConfigSchema.parse(asm.furnitureConfig), totalLengthMm,
    }, asm, state().draft.workshopStandards?.cabinetCalc).spec);
  resize(1900);
  const resized = bom();
  expect(resized).not.toEqual(initial);
  expect(assembly().parts.find(p => p.partId === 'part-zone-base-door-1'))
    .toMatchObject({ label: 'my door', grainDirection: 'WIDTHWISE' });
  expect(assembly().parts.find(p => p.partId === 'part-zone-base-door-2')?.label).not.toBe('my door');
  expect(state().undo()).toBe(true);
  expect(bom()).toEqual(initial);
  expect(state().redo()).toBe(true);
  expect(bom()).toEqual(resized);
  state().addRow(makePanel({ x: 0, y: 0, widthMm: 320, heightMm: 240 }));
  expect(state().draft.rows.every(boardCompatible)).toBe(true);
  const plan = () => studioPlanToWizardNestingParts(state().compiledPlan);
  const nesting = plan();
  expect(state().compiledPlan.rows.flatMap(r => r.dfmIssues.filter(i => i.severity === 'BLOCKED'))).toEqual([]);
  expect(nesting.summary.totalEligiblePhysicalPieces).toBe(assembly().parts.length + 1);
  const reopened = studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft)));
  state().loadDraft(reopened);
  expect(bom()).toEqual(resized);
  expect(plan()).toEqual(nesting);
});

it('rejects invalid shelf or top dimensions without inserting anything', () => {
  const state = createStudioStore(createEmptyFreeEntryDraft('invalid-board')).getState;
  const original = JSON.stringify(state().draft);
  for (const form of [
    { ...bodyDefaults('ISLAND', 16), overhang: 875 },
    { ...bodyDefaults('COFFEE_BAR', 16), shelf: 905 },
    { ...bodyDefaults('ISLAND', 18), top: 55 },
    { ...bodyDefaults('COFFEE_BAR', 18), length: NaN },
  ]) {
    expect(() => state().addRow(createBoardBody(form, state().draft))).toThrow();
    expect(JSON.stringify(state().draft)).toBe(original);
  }
});
