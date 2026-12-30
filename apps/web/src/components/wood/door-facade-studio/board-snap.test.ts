import { expect, it } from 'vitest';
import { boardMountSchema, boardMateSchema, resolveBoardMounts, studioDraftSchema, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel, panelBox, pasteRow } from './panel-layout';
import { prepareMate, snapPanel } from './board-snap';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { prepareMount, startingMount } from './board-assembly';
import { combinePanels } from './panel-boolean';

function panel(id:string, widthMm=200, heightMm=100, x=0):StudioRow {
  return { ...makePanel({x,y:0,widthMm,heightMm}), studioRowId:id, label:id };
}
const mate = (hostId='a',face='RIGHT') => boardMateSchema.parse({hostId,face});
function setup() {
  const state = createStudioStore({...createEmptyFreeEntryDraft('mates'),
    rows:[panel('a',600,400),panel('b'),panel('c')]}).getState;
  const place = (id:string, change:ReturnType<typeof mate> | null) => {
    const result = prepareMate(state().draft,id,change);
    expect(result.error).toBeUndefined();
    state().updateRow(id,()=>result.row);
  };
  const positions = () => state().compiledPlan.rows.map(r=>r.placements3D[0].positionMm);
  return { state,place,positions };
}

it('snaps only within the supplied screen tolerance and breaks ties by overlap and stable id', () => {
  const a = panel('a'), b = panel('b'), c = panel('c',200,60), moving = panel('m');
  const raw = {...panelBox(moving)!,x:207,y:10};
  const match = () => snapPanel([c,b,a,moving],'m',raw,7);
  expect(match()).toMatchObject({hostId:'a',face:'RIGHT',overlap:90,box:{x:200,y:10}});
  expect(snapPanel([a,moving],'m',raw,6.9)).toBeUndefined();
  expect(snapPanel([a,moving],'m',{...raw,y:100},7)).toBeUndefined();
  moving.spec.boardRotationDeg=90;
  expect(snapPanel([a,moving],'m',{...raw,x:151},2)?.box.x).toBeCloseTo(150);
  moving.spec.boardRotationDeg=30;
  expect(match()).toBeUndefined();
});

it.each([
  ['LEFT',-402,200,0],['RIGHT',402,200,0],['TOP',0,452,0],
  ['BOTTOM',0,-52,0],['FRONT',0,200,18],['BACK',0,200,-18],
] as const)('positions an aligned panel on %s with clearance', (face,x,y,z) => {
  const {place,positions} = setup();
  place('b',{...mate('a',face),gapMm:2});
  expect(positions()[1]).toEqual({x,y,z});
});

it('keeps connections through history, parent resize, draft reload and nesting without duplicating pieces', () => {
  const {state,place,positions} = setup();
  place('b',{...mate(),alignV:'MIN',offsetV:10, gapMm:1.25});
  place('c',mate('b','TOP'));
  expect(positions()).toEqual([{x:0,y:200,z:0},{x:401.25,y:60,z:0},{x:401.25,y:160,z:0}]);
  state().updateRow('a',{spec:{widthMm:800}});
  expect(positions()[2].x).toBe(501.25);
  expect(state().undo()).toBe(true);
  expect(positions()[2].x).toBe(401.25);
  expect(state().redo()).toBe(true);
  const before = positions();
  const nesting = () => studioPlanToWizardNestingParts(state().compiledPlan);
  const output = nesting();
  expect(output.summary.totalEligiblePhysicalPieces).toBe(3);
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(positions()).toEqual(before);
  expect(nesting()).toEqual(output);
  expect(pasteRow(state().draft,state().draft.rows[1]).spec.boardMate).toBeUndefined();
  place('b',null);
  expect(positions()[2]).toEqual({x:0,y:150,z:0});
  state().undo();
  expect(positions()).toEqual(before);
  state().deleteRows(['a']);
  expect(state().compiledPlan.dfm.status).toBe('BLOCKED');
  expect(boardMateSchema.parse(state().draft.rows[0].spec.boardMate).hostId).toBe('a');
  state().undo();
  expect(positions()).toEqual(before);
});

it('rejects cycles, lost overlap, locked panels and interference without changing history', () => {
  const {state,place}=setup();
  place('b',mate());
  const {draft,undoStack}=state();
  const snapshot=JSON.stringify(draft);
  expect(prepareMate(draft,'a',mate('b')).error).toMatch(/حلقه/);
  expect(prepareMate(draft,'c',{...mate(),offsetV:250}).error).toBeTruthy();
  expect(prepareMate(draft,'c',{...mate(),offsetV:100}).conflicts).toHaveLength(0);
  expect(prepareMate(draft,'c',{...mate(),offsetV:99.999}).error).toMatch(/تداخل/);
  expect(() => prepareMate({...draft,rows:draft.rows.map(r=>({...r,locked:true}))},'c',mate())).toThrow();
  expect(() => prepareMate(draft,'c',{...mate(),gapMm:-1})).toThrow();
  expect(combinePanels(draft,draft.rows[0],draft.rows[2],'union').error).toMatch(/اتصال/);
  expect(JSON.stringify(state().draft)).toBe(snapshot);
  expect(state().undoStack).toBe(undoStack);
  place('c',{...mate(),offsetV:100});
  state().updateRow('c',{spec:{heightMm:101}});
  expect(state().compiledPlan.dfm.issues.some(i=>i.code==='PART_COLLISION')).toBe(true);
  expect(state().compiledPlan.dfm.status).toBe('BLOCKED');
});

it('uses world axes of shelves and walls and checks the rest of an existing assembly', () => {
  const {state}=setup();
  const {draft}=state();
  const form=startingMount(draft.rows,'a');
  const {results,sources}=prepareMount(draft,form);
  state().replaceBoardPanels(sources,results,'mount');
  const next=state().draft;
  const right=boardMountSchema.parse(results[0].spec.boardMount).right;
  const preview=prepareMate(next,'b',mate(right,'RIGHT'));
  expect(preview.boxes.find(r=>r.id===right)?.size).toEqual({x:16,y:900,z:400});
  expect(preview.boxes.find(r=>r.id==='b')?.positionMm).toEqual({x:416,y:450,z:-200});
  expect(prepareMate(next,'b',mate('a')).error).toMatch(/تداخل/);
  expect(() => prepareMate(next,right,mate('a'))).toThrow();
  expect(resolveBoardMounts([panel('a'),{...panel('b'),spec:{...panel('b').spec,boardMate:mate(),panelOutlineMm:[]}}])
    .mates.errors.get('b')).toBeTruthy();
});
