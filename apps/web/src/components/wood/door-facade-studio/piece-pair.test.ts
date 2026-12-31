import { expect, it } from 'vitest';
import { boardMateSchema, studioDraftSchema, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel } from './panel-layout';
import { prepareMate } from './board-snap';
import { combinePanels } from './panel-boolean';
import { createStudioStore } from './studio-store';
import { boardRef, pairContact, panelPairActions } from './piece-pair';
import { resolvePairContext } from './pair-relation-helpers';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

function setup(wall = true) {
  const a = makePanel({x:0,y:0,widthMm:wall ? 400 : 600,heightMm:wall ? 900 : 400});
  const b = makePanel({x:600,y:0,widthMm:wall ? 600 : 300,heightMm:400});
  if (wall) {
    a.spec.panelRole = 'SIDE_LEFT';
    b.spec.panelRole = 'SHELF';
  }
  const state = createStudioStore({...createEmptyFreeEntryDraft('selection'),rows:[a,b]}).getState;
  const contact = (flip=false) => {
    const {draft,compiledPlan} = state();
    const refs = draft.rows.map(boardRef);
    return pairContact(draft,resolvePairContext(draft,flip ? [refs[1],refs[0]] : [refs[0],refs[1]],compiledPlan));
  };
  const output = () => state().compiledPlan.rows.map(r => ({bom:r.bomItems,pose:r.placements3D}));
  const reopen = () => state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  return {state,contact,output,reopen,a:state().draft.rows[0],b:state().draft.rows[1]};
}

const attach = (host:StudioRow,face:string,insertionMm:number,gapMm=0) =>
  boardMateSchema.parse({hostId:host.studioRowId,face,insertionMm,gapMm});

it('keeps two manufacturing pieces when a shelf enters a side and preserves direction on swap and reload', () => {
  const {state,a,b,contact,output,reopen} = setup();
  const {draft} = state();
  expect(contact()?.contact).toBeNull();
  expect(panelPairActions(draft,a,b).union).toBeUndefined();
  expect(combinePanels(draft,a,b,'union').rows).toHaveLength(0);
  expect(panelPairActions(draft,a,b).mate?.source).toBe(b);
  expect(panelPairActions(draft,a,b,true).mate?.source).toBe(a);
  const next = prepareMate(draft,b.studioRowId,attach(a,'RIGHT',6.25));
  expect(next.error).toBeUndefined();
  expect(state().replaceBoardPanels([a,b],[next.row,a],'mount')).toBe(true);
  expect(contact()).toMatchObject({source:'B',wallFirst:false,contact:{insertionMm:6.25,gapMm:0}});
  expect(contact(true)?.source).toBe('A');
  const saved = output();
  expect(saved[1].pose[0].positionMm.x).toBe(301.75);
  expect(saved.flatMap(r => r.bom)).toHaveLength(2);
  expect(saved[0].pose[0].parentAssemblyId).toBe('board:'+a.studioRowId);
  expect(saved[1].pose[0].parentAssemblyId).toBe(saved[0].pose[0].parentAssemblyId);
  expect(state().compiledPlan.rows.flatMap(r => r.dfmIssues)).toContainEqual(expect.objectContaining({
    code:'PART_COLLISION',severity:'BLOCKED',anchor:expect.objectContaining({field:'boardMate'}),
  }));
  expect(state().undo()).toBe(true);
  expect(contact()?.contact).toBeNull();
  expect(state().redo()).toBe(true);
  expect(output()).toEqual(saved);
  reopen();
  expect(output()).toEqual(saved);
  expect(contact()?.contact?.insertionMm).toBe(6.25);
  expect(studioPlanToWizardNestingParts(state().compiledPlan).summary.totalEligiblePhysicalPieces).toBe(2);
});

it.each([[0,0],[0,2],[4,0]])('measures side into shelf with insertion %d mm and clearance %d mm',(depth,gap) => {
  const {state,a,b,contact} = setup();
  const next = prepareMate(state().draft,a.studioRowId,attach(b,'TOP',depth,gap));
  expect(next.error).toBeUndefined();
  state().updateRow(a.studioRowId,()=>next.row);
  expect(contact()).toMatchObject({source:'A',wallFirst:true,contact:{insertionMm:depth,gapMm:gap}});
});

it('rejects impossible insertion, external faces, simultaneous gap, collisions and locked source without mutation', () => {
  const {state,a,b} = setup();
  const draft = state().draft;
  const before = JSON.stringify(draft);
  for (const form of [attach(a,'RIGHT',16),attach(a,'LEFT',5),attach(a,'RIGHT',4,1)])
    expect(prepareMate(draft,b.studioRowId,form).error).toBeTruthy();
  const third = {...b,studioRowId:'third',spec:{...b.spec,boardMate:attach(a,'RIGHT',0)}};
  expect(prepareMate({...draft,rows:[a,b,third]},b.studioRowId,attach(a,'RIGHT',2)).conflicts.length).toBeGreaterThan(0);
  expect(JSON.stringify(state().draft)).toBe(before);
  state().setRowLocked(a.studioRowId,true);
  const locked = state().draft;
  expect(panelPairActions(locked,locked.rows[0],locked.rows[1])).toEqual({});
});

it('does not offer merging pieces made from different materials or quantities', () => {
  const {state,a,b} = setup(false);
  const draft = state().draft;
  for (const other of [{...b,quantity:2},{...b,spec:{...b.spec,materialType:'other'}},
    {...b,spec:{...b.spec,thicknessMm:18}}]) {
    const different = {...draft,rows:[a,other]};
    expect(panelPairActions(different,a,other).union).toBeUndefined();
    expect(combinePanels(different,a,other,'union').rows).toEqual([]);
  }
});

it('previews only connected unions and preserves one 900 by 400 cut through history and reload', () => {
  const {state,a,b,output,reopen} = setup(false);
  const {draft} = state();
  const {left,right} = panelPairActions(draft,a,b).union!;
  expect(combinePanels(draft,left,right,'union',{x:1,y:0}).rows).toEqual([]);
  expect(state().draft).toBe(draft);
  const merged = combinePanels(draft,left,right,'union');
  expect(merged.rows).toHaveLength(1);
  expect(merged.rows[0].spec).toMatchObject({widthMm:900,heightMm:400});
  expect(state().replaceBoardPanels([a,b],merged.rows)).toBe(true);
  expect(state().replaceBoardPanels([a,b],merged.rows)).toBe(false);
  const saved = output();
  expect(saved.flatMap(r => r.bom)).toHaveLength(1);
  state().undo();
  expect(output()).toHaveLength(2);
  state().redo();
  reopen();
  expect(output()).toEqual(saved);
});
