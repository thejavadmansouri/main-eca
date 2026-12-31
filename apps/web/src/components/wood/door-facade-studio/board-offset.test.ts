import {expect,it} from 'vitest';
import { Box3, LineLoop, Mesh, Vector3 } from 'three';
import {compileStudioDraftToOrderPlan,studioDraftSchema,type StudioRow} from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore } from './studio-store';
import { makePanel } from './panel-layout';
import { assemblyOf,bodyDefaults,createBoardBody } from './board-furniture';
import { readLayout,rebuildLayout } from './board-units';
import { distanceToBoundary,faceLoop,parallelLoop,type OffsetEntry } from './offset-profile';
import { offsetFace,verifiedOffset } from './board-offset';
import { buildStudioScene,disposeThreeHierarchy } from './three-scene-builder';

const base=()=>createEmptyFreeEntryDraft('offset');
const guide:OffsetEntry={id:'offset-1',mode:'guide',mm:20,depth:6};
const panel=()=>makePanel({x:10,y:20,widthMm:600,heightMm:400});
function setup(initial:StudioRow=panel()) {
  const state=createStudioStore({...base(),rows:[initial]}).getState;
  const row=()=>state().draft.rows[0]!;
  function apply(entry:OffsetEntry,key='panel',remove=false) {
    const item=state().compiledPlan.bomItems.find(b=>b.partKey===key)!;
    const partId=key==='panel'?undefined:assemblyOf(row()).parts.find(p=>p.partKey===key)!.partId;
    const target=offsetFace(row(),item,partId)!;
    const changed=verifiedOffset(state().draft,target,entry,remove);
    state().updateRow(row().studioRowId,()=>changed);
  }
  return {state,row,apply};
}

it('offsets oblique edges normally for either winding and rejects collapse',()=>{
  const loop=[{xMm:0,yMm:0},{xMm:400,yMm:0},{xMm:0,yMm:300}];
  for (const polygon of [loop,[...loop].reverse()]) {
    const inner=parallelLoop(polygon,10)!;
    expect(inner).toHaveLength(3);
    for (const point of inner) expect(distanceToBoundary(loop,point.xMm,point.yMm)).toBeCloseTo(10,2);
    expect(parallelLoop(polygon,100)).toBeNull();
  }
  expect(distanceToBoundary(loop,200,-15)).toBe(-15);
  expect(parallelLoop(faceLoop(600,400),-20)).toEqual(faceLoop(640,440).map(p=>({xMm:p.xMm-20,yMm:p.yMm-20})));
});

it('keeps an outside guide out of CNC output and restores guide edits and removal with history',()=>{
  const {apply,state,row}=setup();
  const before=state().compiledPlan.bomItems;
  apply({...guide,mm:-20});
  const scene=buildStudioScene(state().compiledPlan,{draft:state().draft});
  const lines:LineLoop[]=[];
  scene.rootGroup.traverse(o=>{if(o instanceof LineLoop && o.userData.isOffsetGuide) lines.push(o);});
  expect(lines).toHaveLength(1);
  expect(new Box3().setFromObject(lines[0]!).getSize(new Vector3()).toArray()).toEqual([640,440,0]);
  disposeThreeHierarchy(scene.scene);
  expect(state().compiledPlan.bomItems).toEqual(before);
  apply(guide);
  expect(row().spec.boardOffsets).toEqual([guide]);
  apply(guide,'panel',true);
  expect(row().spec.boardOffsets).toBeUndefined();
  state().undo();
  expect(row().spec.boardOffsets).toEqual([guide]);
  state().redo();
  expect(row().spec.boardOffsets).toBeUndefined();
});

it.each(['pocket','through'] as const)('matches %s volume, contour, CNC, reload and undo',mode=>{
  const {apply,state}=setup();
  apply({...guide,mode});
  const plan=state().compiledPlan;
  const depth=mode==='through'?16:6;
  expect(plan.bomItems[0]!.cncOps).toContainEqual(expect.objectContaining({
    type:'CUSTOM_POLYGON',opId:guide.id,depthMm:depth,through:mode==='through',
    vertices:[{xMm:20,yMm:20},{xMm:580,yMm:20},{xMm:580,yMm:380},{xMm:20,yMm:380}],
  }));
  const scene=buildStudioScene(plan,{draft:state().draft});
  let volume=0;
  scene.rootGroup.traverse(o=>{
    if (!(o instanceof Mesh) || !o.userData.isPrimaryMesh) return;
    const pos=o.geometry.getAttribute('position');
    const p=(i:number)=>new Vector3().fromBufferAttribute(pos,i);
    for(let i=0;i<pos.count;i+=3) volume+=p(i).dot(p(i+1).cross(p(i+2)))/6;
  });
  disposeThreeHierarchy(scene.scene);
  expect(volume).toBeCloseTo(600*400*16-560*360*depth,1);
  const saved=studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft)));
  expect(compileStudioDraftToOrderPlan(saved,{orderId:saved.orderId!}).bomItems).toEqual(plan.bomItems);
  state().undo();
  expect(state().compiledPlan.bomItems[0]!.cncOps).toHaveLength(0);
  state().redo();
  expect(state().compiledPlan.bomItems).toEqual(plan.bomItems);
});

it.each(['side-left','bottom-panel','zone-base-door-1'])('keeps a guide and targets one %s through a rebuild',key=>{
  const body=createBoardBody({...bodyDefaults('UNIT',16),drawers:0,doors:2},base());
  const {apply,state,row}=setup(body);
  apply(guide,key);
  const next=rebuildLayout(row(),state().draft,readLayout(row())!);
  expect(next.spec.parts.find(p=>p.partKey===key)?.metadata?.boardOffsets).toEqual([guide]);
  apply({...guide,mode:'pocket'},key);
  const withCut=state().compiledPlan.bomItems.filter(b=>b.cncOps.some(o=>o.opId===guide.id));
  expect(withCut.map(b=>b.partKey)).toEqual([key]);
  expect(withCut[0]?.cncOps).toContainEqual(expect.objectContaining({depthMm:6}));
  apply(guide,key,true);
  expect(state().compiledPlan.bomItems.some(b=>b.cncOps.some(o=>o.opId===guide.id))).toBe(false);
});

it('expands a free panel, retains the old edge as a guide, and updates the cutting dimensions',()=>{
  const {state,row}=setup();
  const target=offsetFace(row(),state().compiledPlan.bomItems[0]!)!;
  const expanded=verifiedOffset(state().draft,target,{...guide,mm:-25},false,true);
  expect(expanded.spec).toMatchObject({widthMm:650,heightMm:450,
    boardOriginMm:{x:-15,y:-5},boardOffsets:[{mm:25,mode:'guide'}]});
  state().updateRow(row().studioRowId,()=>expanded);
  expect(state().compiledPlan.bomItems[0]?.finishedDims).toEqual({widthMm:650,heightMm:450});
  state().undo();
  expect(row().spec).toEqual(target.row.spec);
});

it('rejects impossible distances, external cuts, thin floors, duplicates and locked parts atomically',()=>{
  const {apply,state}=setup();
  const before=state().draft;
  for (const mm of [NaN,0,200,-5]) expect(()=>apply({...guide,mm,mode:'pocket'})).toThrow();
  expect(()=>apply({...guide,depth:14,mode:'pocket'})).toThrow();
  expect(state().draft).toBe(before);
  apply(guide);
  expect(()=>apply({...guide,id:'other'})).toThrow();
  expect(()=>setup({...panel(),locked:true}).apply(guide)).toThrow();
});
