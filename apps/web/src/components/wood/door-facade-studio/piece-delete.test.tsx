import {act, cleanup, fireEvent, renderHook} from '@testing-library/react';
import {afterEach, expect, it} from 'vitest';
import {boardMateSchema, compileStudioDraftToOrderPlan, studioDraftSchema} from '@warehouse-os/wood-engine';
import {createBoardProfile,profileDefaults} from './board-profiles';
import {createEmptyFreeEntryDraft} from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import {assemblyOf, bodyDefaults, createBoardBody} from './board-furniture';
import {readLayout, rebuildLayout} from './board-units';
import {interiorDefaults, prepareInterior} from './interior-edit';
import {makePanel} from './panel-layout';
import {boardRef} from './piece-pair';
import {useStudioStore} from './studio-store';
import {useRowEditing} from './use-row-editing';

const state = useStudioStore.getState;
const original = state();
const row = () => state().draft.rows[0]!;
const parts = () => assemblyOf(row()).parts;
const press = () => fireEvent.keyDown(window,{key:'Delete',code:'Delete'});
afterEach(() => {
  cleanup();
  useStudioStore.setState(original);
});

function setup(simple = true) {
  const draft = createEmptyFreeEntryDraft('delete-piece');
  const body = createBoardBody({...bodyDefaults('UNIT',16),drawers:0,doors:0},draft);
  state().loadDraft({...draft,rows:[body]});
  state().setActiveRow(body.studioRowId);
  renderHook(() => useRowEditing({simple}));
}
function add(mode:'door'|'shelf'|'drawers' = 'shelf') {
  const built = prepareInterior(row(),state().draft,{...interiorDefaults(row()),mode,count:2});
  act(() => state().updateParametricAssembly(row().studioRowId,() => built.spec));
  return built.selected!;
}
function select(partId:string) {
  act(() => state().focusPartForEditing({rowId:row().studioRowId,faceId:'part:'+partId+':FRONT'}));
}

it('deletes one shelf from the draft, BOM and 3D, and preserves other shelves on reload and insertion',()=>{
  setup();
  const first=add();
  const second=add();
  const third=add();
  const before=state().compiledPlan;
  select(second.partId);
  press();
  expect(parts().map(p=>p.partId)).not.toContain(second.partId);
  expect(state().compiledPlan.bomItems).toHaveLength(before.bomItems.length-1);
  expect(state().compiledPlan.placements3D).toHaveLength(before.placements3D.length-1);
  const after=state().draft;
  press();
  expect(state().draft).toBe(after);
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyZ'});
  expect(state().activeFaceId).toBe('part:'+second.partId+':FRONT');
  expect(state().compiledPlan.bomItems).toEqual(before.bomItems);
  fireEvent.keyDown(window,{ctrlKey:true,code:'KeyY'});
  expect(state().draft).toEqual(after);
  const reopened=studioDraftSchema.parse(JSON.parse(JSON.stringify(after)));
  expect(compileStudioDraftToOrderPlan(reopened,{orderId:after.orderId!}).placements3D)
    .toEqual(state().compiledPlan.placements3D);
  act(()=>state().loadDraft(reopened));
  expect(add().partKey).toBe(second.partKey);
  for (const p of [first,third])
    expect(parts().find(q=>q.partId===p.partId)?.localTransformMm).toEqual(p.localTransformMm);
});

it.each(['door','drawers'] as const)('keeps a removed %s front out of subsequent rebuilds',mode=>{
  setup(false);
  const part=add(mode);
  select(part.partId);
  const keep=parts().filter(p=>p.partId!==part.partId).map(p=>p.partKey);
  press();
  expect(parts().map(p=>p.partKey)).toEqual(keep);
  const rebuilt=rebuildLayout(row(),state().draft,readLayout(row())!);
  expect(rebuilt.spec.parts.map(p=>p.partKey)).toEqual(keep);
  expect(add(mode).partKey).toBe(part.partKey);
});

it('ignores typing, repeats, stale faces and locked groups, and deletes the whole selection atomically',()=>{
  setup();
  const part=add();
  select(part.partId);
  const draft=state().draft;
  const input=document.createElement('input');
  document.body.append(input);
  fireEvent.keyDown(input,{key:'Delete'});
  input.remove();
  fireEvent.keyDown(window,{key:'Delete',repeat:true});
  select('missing');
  press();
  expect(state().draft).toBe(draft);
  const a=makePanel({x:0,y:0,widthMm:200,heightMm:300});
  const b=makePanel({x:500,y:0,widthMm:200,heightMm:300});
  for (const locked of [true,false]) {
    act(()=>{
      state().loadDraft({...draft,rows:[a,{...b,locked}]});
      state().setSelectedParts([boardRef(a),boardRef(b)]);
    });
    const before=state().draft;
    press();
    if (locked) {
      expect(state().draft).toBe(before);
      expect(state().lockBlockedMessage).toBeTruthy();
    } else {
      expect(state().draft.rows).toHaveLength(0);
      act(()=>{state().undo()});
      expect(state().draft).toEqual(before);
      expect(state().selectedParts).toHaveLength(2);
    }
  }
});

it('deletes a column cap without changing its staves',()=>{
  const draft=createEmptyFreeEntryDraft('cap');
  const profile=createBoardProfile(profileDefaults('polygon'),draft);
  const cap={enabled:true, fitMode:'OVERLAY'};
  state().loadDraft({...draft,rows:[{...profile,spec:{...profile.spec,platesConfig:{topCap:cap}}}]});
  const bom=()=>state().compiledPlan.bomItems.map(b=>b.partKey);
  const before=bom();
  expect(before).toContain('top-cap');
  state().setActiveFace('top-cap');
  state().deleteSelection();
  // Automatic layout restores the end bulkhead when the cap no longer covers it.
  expect(bom()).not.toContain('top-cap');
  expect(bom().filter(k=>k.startsWith('stave-'))).toEqual(before.filter(k=>k.startsWith('stave-')));
  const extra=bom().filter(k=>!before.includes(k));
  expect(extra).toEqual(['bulkhead-5']);
  state().setActiveFace(extra[0]!);
  state().deleteSelection();
  expect(bom()).toEqual(before.filter(k=>k!=='top-cap'));
});

it('removes dependent snap references with the host, and restores them on undo',()=>{
  const draft=createEmptyFreeEntryDraft('linked');
  const a=makePanel({x:0,y:0,widthMm:400,heightMm:300});
  const b=makePanel({x:500,y:0,widthMm:200,heightMm:300});
  b.spec.boardMate=boardMateSchema.parse({hostId:a.studioRowId,face:'RIGHT'});
  state().loadDraft({...draft,rows:[a,b]});
  state().deleteSelection();
  expect(row().studioRowId).toBe(b.studioRowId);
  expect(row().spec.boardMate).toBeUndefined();
  state().undo();
  expect(state().draft.rows[1]?.spec.boardMate).toEqual(b.spec.boardMate);
});

it('removes two body parts together while respecting locks on only the targeted pieces',()=>{
  setup();
  const a=add();
  const b=add();
  const refs=[a,b].map(p=>({rowId:row().studioRowId,partId:p.partId,faceId:null,partKey:p.partKey,
    labelFa:p.partKey,kind:'PARAMETRIC_PART' as const}));
  act(()=>{
    state().updateParametricAssembly(row().studioRowId,s=>({...s,parts:s.parts.map(p=>
      p.partId===b.partId?{...p,locked:true}:p)}));
    state().setSelectedParts(refs);
  });
  const before=state().draft;
  press();
  expect(state().draft).toBe(before);
  act(()=>state().clearSelectedPartPair());
  select(a.partId);
  press();
  expect(parts().some(p=>p.partId===b.partId)).toBe(true);
  expect(parts().some(p=>p.partId===a.partId)).toBe(false);
  act(()=>{
    state().undo();
    state().undo();
    state().setSelectedParts(refs);
  });
  press();
  expect(parts().filter(p=>[a.partId,b.partId].includes(p.partId))).toHaveLength(0);
});
