import { expect, it } from 'vitest';
import { studioDraftSchema, type HardwareDrilling } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { hardwareParts, withHardware } from './board-hardware';
import { bodyDefaults, createBoardBody } from './board-furniture';
import { readLayout, rebuildLayout } from './board-units';
import { createStudioStore } from './studio-store';
import { makePanel } from './panel-layout';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

const hinge: HardwareDrilling = { kind:'hinge',side:'right',diameterMm:35,depthMm:12,edgeMm:21.5,endMm:95,count:3 };
const slide: HardwareDrilling = { kind:'slide',side:'left',diameterMm:3,depthMm:8,edgeMm:32,endMm:37,pitchMm:192 };
const init = () => createStudioStore(createEmptyFreeEntryDraft('hardware')).getState;

it('recomputes door bores from finished dimensions and preserves one history step, BOM and nesting', () => {
  const state = init();
  const row = makePanel({ x:0, y:0, widthMm:500, heightMm:900 });
  state().addRow(row);
  const apply = (p: HardwareDrilling | null) => state().updateRow(row.studioRowId,
    withHardware(state().draft,state().draft.rows[0],undefined,p));
  apply(hinge);
  const plan = () => state().compiledPlan.rows[0];
  const holes = () => plan().bomItems[0].cncOps;
  expect(holes().map(op=>[op.centerXMm,op.centerYMm])).toEqual([[478.5,95],[478.5,450],[478.5,805]]);
  expect(holes()[0]).toMatchObject({face:'BACK',through:false,diameterMm:35,depthMm:12});
  expect(plan().placements3D[0].jointAnchors[0].localPosMm).toEqual({x:228.5,y:-355,z:-8});
  state().undo();
  expect(holes()).toHaveLength(0);
  state().redo();
  state().updateRow(row.studioRowId,{spec:{widthMm:600,heightMm:1000}});
  expect(holes()[1]).toMatchObject({centerXMm:578.5,centerYMm:500});
  state().updateRow(row.studioRowId,{spec:{heightMm:205}});
  expect(plan().dfmStatus).toBe('BLOCKED');
  expect(holes()).toHaveLength(0);
  state().undo();
  expect(holes()).toHaveLength(3);
  const before = studioPlanToWizardNestingParts(state().compiledPlan);
  expect(JSON.stringify(before)).toContain('CIRCULAR_HOLE');
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(studioPlanToWizardNestingParts(state().compiledPlan)).toEqual(before);
  apply(null);
  expect(holes()).toHaveLength(0);
});

it('puts rail drills on the outer faces of one pair and preserves them on a rebuild', () => {
  const state = init();
  const row = createBoardBody(bodyDefaults('UNIT',16),state().draft);
  const id = 'part-zone-base-drawer-2-front';
  const parts = hardwareParts(row,id);
  expect(parts).toHaveLength(2);
  const updated = withHardware(state().draft,row,id,slide);
  state().addRow(updated);
  const bores = () => state().compiledPlan.rows[0].bomItems.flatMap(p=>p.cncOps);
  expect(bores().map(op=>[op.side,op.face,op.centerXMm,op.centerYMm])).toEqual([
    ['left','FRONT',32,37],['left','FRONT',32,229],['right','BACK',32,37],['right','BACK',32,229],
  ]);
  const before = bores();
  const rebuilt = rebuildLayout(updated,state().draft,readLayout(updated)!);
  state().updateParametricAssembly(row.studioRowId, () => rebuilt.spec);
  expect(bores()).toEqual(before);
  const locked = { ...updated, spec: { ...updated.spec, parts: (updated.spec.parts as typeof parts)
    .map(p => p.partId === parts[1].partId ? {...p,locked:true} : p) } };
  expect(()=>withHardware({ ...state().draft, rows:[locked] },locked,id,null)).toThrow();
  expect(()=>withHardware(state().draft,updated,id,{ ...slide,pitchMm:600 })).toThrow();
  expect(bores()).toEqual(before);
});

it('targets only one coffee bar door and blocks invalid spacing and depth without a draft change', () => {
  const state = init();
  const row = createBoardBody(bodyDefaults('COFFEE_BAR',16),state().draft);
  const id = 'part-zone-base-door-2';
  state().addRow(row);
  const before = JSON.stringify(state().draft);
  for (const patch of [{depthMm:13},{edgeMm:10},{endMm:500},{count:10}]) {
    expect(()=>withHardware(state().draft,row,id,{...hinge,...patch})).toThrow();
  }
  expect(JSON.stringify(state().draft)).toEqual(before);
  state().updateRow(row.studioRowId,withHardware(state().draft,row,id,hinge));
  const doors = state().compiledPlan.rows[0].bomItems.filter(p=>p.partKey.includes('door-'));
  expect(doors.map(p=>p.cncOps.length)).toEqual([0,3]);
  const placement = state().compiledPlan.rows[0].placements3D.find(p=>p.partId === doors[1].partId)!;
  expect(placement.jointAnchors).toHaveLength(3);
  expect(placement.jointAnchors[0].localPosMm.x).toBeCloseTo(doors[1].finishedDims.widthMm/2 - 21.5,3);
  expect(doors[1].cncOps[0].centerXMm).toBeCloseTo(doors[1].finishedDims.widthMm - 21.5,3);
});
