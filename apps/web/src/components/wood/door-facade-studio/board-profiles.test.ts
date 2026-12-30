import { expect, it } from 'vitest';
import { studioDraftSchema } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore } from './studio-store';
import { boardCompatible } from './board-furniture';
import { createBoardProfile, profileDefaults } from './board-profiles';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

it.each(['arch','curve','polygon','box','fillet'] as const)('keeps %s geometry and nesting through history and reload', kind => {
  const state = createStudioStore(createEmptyFreeEntryDraft('board-profile')).getState;
  const form = profileDefaults(kind);
  if (kind === 'box') form.width = 460;
  const row = createBoardProfile(form, state().draft);
  expect(boardCompatible(row)).toBe(true);
  state().addRow(row);
  const plan = state().compiledPlan.rows[0];
  const nesting = () => studioPlanToWizardNestingParts(state().compiledPlan);
  const initial = nesting();
  expect(initial.summary.totalEligiblePhysicalPieces).toBeGreaterThan(0);
  const vertices = plan.columnGeometries[0]?.outerVertices;
  if (kind === 'arch') {
    const points = row.spec.panelOutlineMm as {xMm: number; yMm: number}[];
    expect(points.slice(0,3)).toEqual([{ xMm: 0, yMm: 0 }, { xMm: 900, yMm: 0 }, { xMm: 900, yMm: 980 }]);
    expect(Math.max(...points.map(p => p.yMm))).toBeCloseTo(1200, 1);
    expect(plan.bomItems[0].finishedDims).toMatchObject({ widthMm: 900, heightMm: 1200 });
  }
  if (kind === 'box') {
    expect(vertices).toEqual([{ xMm: 0, yMm: 0 }, { xMm: 460, yMm: 0 },
      { xMm: 460, yMm: 300 }, { xMm: 0, yMm: 300 }]);
    expect(plan.bomItems.filter(p => p.faceId?.startsWith('stave-')).map(p => p.finishedDims.widthMm))
      .toEqual([460,300,460,300]);
  }
  if (kind === 'polygon') {
    expect(vertices).toHaveLength(8);
    expect(vertices![1].xMm).toBeCloseTo(300 * Math.tan(Math.PI / 8), 3);
  }
  if (kind === 'fillet') {
    expect(vertices![1]).toEqual({ xMm: 0, yMm: 100 });
    expect(plan.curveDevelopments[0]).toMatchObject({ finishedRadiusMm: 100, sweepDeg: 90 });
  }
  if (kind === 'curve') {
    const arc = plan.curveDevelopments[0];
    expect(arc.finishedRadiusMm).toBeCloseTo(900**2/(8*220)+110, 4);
    expect(arc.sweepDeg).toBeCloseTo(104.214, 3);
    expect(arc.ribRadiusMm).toBeCloseTo(arc.finishedRadiusMm - 8, 3);
  }
  expect(plan.bomItems.length).toBeGreaterThan(0);
  expect(state().undo()).toBe(true);
  expect(state().draft.rows).toHaveLength(0);
  expect(state().redo()).toBe(true);
  expect(state().compiledPlan.rows[0].bomItems).toEqual(plan.bomItems);
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(nesting()).toEqual(initial);
});

it('rejects invalid profiles before changing the current drawing', () => {
  const state = createStudioStore(createEmptyFreeEntryDraft('board-reject')).getState;
  const before = JSON.stringify(state().draft);
  for (const form of [
    { ...profileDefaults('arch'), rise: 600 },
    { ...profileDefaults('curve'), rise: 700 },
    { ...profileDefaults('polygon'), sides: 13 },
    { ...profileDefaults('box'), depth: 12 },
    { ...profileDefaults('fillet'), radius: 450 },
  ]) expect(() => createBoardProfile(form,state().draft)).toThrow();
  expect(JSON.stringify(state().draft)).toBe(before);
  expect(state().canUndo()).toBe(false);
});

it('keeps the box footprint and one history step when Enter and blur submit the same height', () => {
  const state = createStudioStore(createEmptyFreeEntryDraft('board-staves')).getState;
  const row = createBoardProfile({ ...profileDefaults('box'), width: 460 }, state().draft);
  state().addRow(row);
  const footprint = () => state().compiledPlan.rows[0].columnGeometries[0].outerVertices;
  const original = footprint();
  const heights = () => state().compiledPlan.rows[0].bomItems
    .filter(p => p.faceId?.startsWith('stave-')).map(p => p.finishedDims.heightMm);
  const submit = () => state().updateColumnStave(row.studioRowId, 'stave-2', s => ({ ...s, heightMm: 2200 }));
  submit();
  submit();
  expect(footprint()).toEqual(original);
  expect(heights()).toEqual([2400,2200,2400,2400]);
  state().undo();
  expect(heights()).toEqual([2400,2400,2400,2400]);
  state().redo();
  expect(heights()).toEqual([2400,2200,2400,2400]);
});
