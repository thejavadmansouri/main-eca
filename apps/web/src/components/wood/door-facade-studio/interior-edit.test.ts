import { expect, it } from 'vitest';
import {
  buildParametricFurnitureAssembly, compileStudioDraftToOrderPlan, parametricFurnitureConfigSchema,
  resolveBoardMounts, studioDraftSchema, boardMateSchema, type StudioRow,
} from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { assemblyOf, bodyDefaults, createBoardBody } from './board-furniture';
import { autoFit, doorGap, fitUnitToGap, interiorDefaults, prepareInterior, prepareSupported, shelfGaps, type Interior } from './interior-edit';
import { readLayout, validateUnit } from './board-units';
import { createStudioStore } from './studio-store';
import { makePanel, centerOf, panelBox, turnPoint } from './panel-layout';
import { anchoredSize, resizedPanel } from './edge-resize';
import { prepareMount,startingMount } from './board-assembly';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

const empty=()=>createEmptyFreeEntryDraft('inserts');

it.each(['door','drawers'] as const)('keeps the second %s selected when editing its bay',mode=>{
  const {row,apply}=setup();
  apply({...interiorDefaults(row()),mode,count:2});
  const key=mode==='door'?'zone-base-door-2':'zone-base-drawer-2-front';
  const before=assemblyOf(row()).parts.find(p=>p.partKey===key)!;
  const edited=apply({...interiorDefaults(row(),key),count:3});
  expect(edited.partKey).toBe(key);
  expect(edited.partId).toBe(before.partId);
});
function setup() {
  const draft=empty();
  const body=createBoardBody({...bodyDefaults('UNIT',16),drawers:0,doors:0},draft);
  const state=createStudioStore({...draft,rows:[body]}).getState;
  const row=()=>state().draft.rows[0]!;
  function apply(form:Interior) {
    const {spec,selected}=prepareInterior(row(),state().draft,form);
    validateUnit({...row(),spec:{...spec}},state().draft);
    state().updateParametricAssembly(body.studioRowId,()=>spec);
    return selected!;
  }
  return {state,row,apply};
}

it.each([['LEFT',-84],['CENTER',0],['RIGHT',84]] as const)('pins the same shelf at %s through body rebuild and reload',(anchor,x)=>{
  const {state,row,apply}=setup();
  const part=apply(interiorDefaults(row()));
  expect(part.dimsMm.widthMm).toBe(768);
  const saved=state().compiledPlan.bomItems;
  const result=apply({...interiorDefaults(row(),part.partKey),fit:{anchor,widthMm:600,offsetMm:0,frontGapMm:12,depthMm:450,elevationMm:260}});
  expect(result.partId).toBe(part.partId);
  expect(result.localTransformMm).toMatchObject({xMm:x,yMm:268,zMm:63});
  expect(result.dimsMm).toMatchObject({widthMm:600,heightMm:450});
  expect(state().compiledPlan.bomItems).toHaveLength(saved.length);
  const after=state().compiledPlan;
  expect(after.bomItems).not.toEqual(saved);
  state().undo();
  expect(state().compiledPlan.bomItems).toEqual(saved);
  state().redo();
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(state().compiledPlan.placements3D).toEqual(after.placements3D);
  expect(studioPlanToWizardNestingParts(state().compiledPlan)).toEqual(studioPlanToWizardNestingParts(after));
  const resize=(prior:ReturnType<typeof assemblyOf>)=>buildParametricFurnitureAssembly({
    ...parametricFurnitureConfigSchema.parse(prior.furnitureConfig),totalLengthMm:1000,
  },prior,state().draft.workshopStandards?.cabinetCalc).spec;
  const wider=resize(assemblyOf(row()));
  expect(wider.parts.find(p=>p.partId===part.partId)?.localTransformMm.xMm).toBe(x===0?0:x<0?-184:184);
  expect(resize(wider).parts).toEqual(wider.parts);
});

it('uses empty gaps, preserves existing heights and rejects overlap and overflow atomically',()=>{
  const {state,row,apply}=setup();
  const first=apply({...interiorDefaults(row()),fit:{...autoFit,elevationMm:200}});
  const gap=shelfGaps(row(),0).gaps[1]!;
  const second=apply(interiorDefaults(row()));
  expect(second.localTransformMm.yMm).toBe(gap.elevation+8);
  expect(assemblyOf(row()).parts.find(p=>p.partId===first.partId)?.localTransformMm.yMm).toBe(208);
  const before=state().draft;
  for (const invalid of [{widthMm:950},{offsetMm:250},{elevationMm:200},{depthMm:650}]) {
    expect(()=>apply({...interiorDefaults(row(),second.partKey),fit:{...autoFit,...invalid}})).toThrow();
    expect(state().draft).toBe(before);
  }
});

it('adds a cabinet and edits the selected bay without replacing parts in its neighbour',()=>{
  const {row,apply}=setup();
  const door=apply({...interiorDefaults(row()),mode:'door',count:1});
  apply({...interiorDefaults(row()),mode:'cabinet',count:2});
  expect(readLayout(row())?.bays).toHaveLength(2);
  const drawer=apply({...interiorDefaults(row(),undefined,1),mode:'drawers',count:2});
  const updated=apply({...interiorDefaults(row(),drawer.partKey),count:3});
  expect(updated.partId).toBe(drawer.partId);
  expect(assemblyOf(row()).parts.some(p=>p.partId===door.partId)).toBe(true);
  expect(assemblyOf(row()).parts.filter(p=>p.semanticRole==='DRAWER_FRONT')).toHaveLength(3);
});

it('fits a drawer case in the upper gap and rejects a shelf edit that would crush it',()=>{
  const {row,apply,state}=setup();
  const shelf=apply(interiorDefaults(row()));
  const gap=shelfGaps(row(),0).gaps[1]!;
  const fit=fitUnitToGap(row(),0,gap.elevation);
  expect(fit).toMatchObject({key:shelf.partKey,width:766,height:334,depth:548});
  const child=prepareSupported(row(),fit.key,state().draft,{...fit,kind:'drawers',count:2});
  state().addRow(child);
  const before=state().draft;
  const placements=state().compiledPlan.placements3D;
  const placed=placements.find(p=>p.studioRowId===child.studioRowId && p.partKind==='SUB_ASSEMBLY')!;
  expect(placed.positionMm.y-placed.dimsMm.heightMm/2).toBe(gap.start);
  expect(()=>apply({...interiorDefaults(row(),shelf.partKey),fit:{...autoFit,elevationMm:gap.start+30}})).toThrow();
  expect(state().draft).toBe(before);
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(before))));
  expect(state().compiledPlan.placements3D).toEqual(placements);
});

it('follows the same shelf boundaries for a partial door after a height edit',()=>{
  const {row,apply}=setup();
  const first=apply({...interiorDefaults(row()),fit:{...autoFit,elevationMm:300}});
  apply({...interiorDefaults(row()),fit:{...autoFit,elevationMm:600}});
  const gap=shelfGaps(row(),0).gaps[1]!;
  const door=apply({...interiorDefaults(row()),mode:'door',doorOpening:doorGap(row(),0,gap.elevation)});
  expect(door.dimsMm.heightMm).toBeLessThan(284);
  expect(door.localTransformMm.yMm).toBeCloseTo(458,0);
  apply({...interiorDefaults(row(),first.partKey),fit:{...autoFit,elevationMm:350}});
  const updated=apply(interiorDefaults(row(),door.partKey));
  expect(updated.partId).toBe(door.partId);
  expect(updated.dimsMm.heightMm).toBe(door.dimsMm.heightMm-50);
  expect(updated.localTransformMm.yMm).toBeCloseTo(483,0);
  expect(()=>apply({...interiorDefaults(row(),first.partKey),fit:{...autoFit,elevationMm:560}})).toThrow();
});

function shelf():StudioRow {
  const r=makePanel({x:100,y:200,widthMm:800,heightMm:500});
  r.spec.panelRole='SHELF';
  return r;
}
it('keeps the right edge of a rotated panel fixed',()=>{
  const r=shelf();
  r.spec.boardRotationDeg=37;
  const edge=(box:ReturnType<typeof anchoredSize>)=>turnPoint({x:box.x+box.widthMm,y:box.y},centerOf(box),37);
  const a=edge(panelBox(r)!);
  const b=edge(anchoredSize(r,600,400,'RIGHT','TOP'));
  expect(b.x).toBeCloseTo(a.x,2);
  expect(b.y).toBeCloseTo(a.y,2);
});

it('shortens a mounted shelf without moving either side and rejects overhang',()=>{
  const r=shelf();
  const draft={...empty(),rows:[r]};
  const mount=prepareMount(draft,startingMount([r],r.studioRowId));
  const d={...draft,rows:mount.results};
  const base=d.rows[0]!;
  const next=resizedPanel(d,base,anchoredSize(base,600,500,'RIGHT','TOP'),'RIGHT','TOP');
  const poses=resolveBoardMounts([next,...d.rows.slice(1)],16).placements;
  expect(poses.get(base.studioRowId)?.positionMm.x).toBe(100);
  expect(poses.get(d.rows[1]!.studioRowId)?.positionMm.x).toBe(-408);
  expect(poses.get(d.rows[2]!.studioRowId)?.positionMm.x).toBe(408);
  expect(()=>resizedPanel(d,base,anchoredSize(base,810,500,'LEFT','TOP'),'LEFT','TOP')).toThrow();
});

it('keeps the opposite edge of a mated shelf by increasing the gap',()=>{
  const wall=shelf(), r=shelf();
  wall.spec.panelRole='SIDE_LEFT';
  r.spec.boardMate=boardMateSchema.parse({hostId:wall.studioRowId,face:'RIGHT'});
  const draft={...empty(),rows:[wall,r]};
  const next=resizedPanel(draft,r,anchoredSize(r,600,500,'RIGHT','TOP'),'RIGHT','TOP');
  expect(next.spec.boardMate).toMatchObject({gapMm:200});
  expect(resolveBoardMounts([wall,next],16).placements.get(r.studioRowId)?.positionMm.x).toBe(508);
});

it('supports a physical drawer unit on a shelf, validates fit, reflows and preserves all cuts',()=>{
  const r=shelf();
  const draft={...empty(),rows:[r]};
  const form={width:500,depth:400,height:450,count:2,anchor:'RIGHT' as const,offsetMm:0,frontGapMm:10,kind:'drawers' as const};
  const body=prepareSupported(r,'panel',draft,form);
  const d={...draft,rows:[r,body]};
  const plan=compileStudioDraftToOrderPlan(d,{orderId:'inserts'});
  const base=plan.rows[0].placements3D[0];
  const parent=plan.rows[1].placements3D.find(p=>p.partKind==='SUB_ASSEMBLY')!;
  expect(parent.parentAssemblyId).toEqual('board:'+r.studioRowId);
  expect(parent.parentAssemblyId).toEqual(base.parentAssemblyId);
  expect(parent.positionMm).toEqual({x:150,y:241,z:40});
  expect(plan.dfm.status).not.toBe('BLOCKED');
  expect(()=>prepareSupported(r,'panel',d,form)).toThrow();
  expect(()=>prepareSupported(r,'panel',draft,{...form,width:810})).toThrow();
  const state=createStudioStore(d).getState;
  state().updateRow(r.studioRowId,{spec:{widthMm:1000}});
  const after=state().compiledPlan;
  expect(after.rows[1].placements3D[0].positionMm.x).toBe(250);
  expect(after.rows[1].bomItems).toEqual(plan.rows[1].bomItems);
  state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
  expect(state().compiledPlan.placements3D).toEqual(after.placements3D);
});
