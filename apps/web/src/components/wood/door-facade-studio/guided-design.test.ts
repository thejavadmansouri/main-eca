import { expect, it } from 'vitest';
import { solveParametricAssembly, compileStudioDraftToOrderPlan } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makeBody } from './guided-design';
import { attachFront,positionProfile,type Attachment } from './face-attachment';

const body={width:1800,height:900,depth:600,thickness:16,materialId:'raw_mdf_16'};
const arch:Attachment={op:'through',x:'center',y:'center',width:1320,height:820,gap:20,depth:6,
  points:[{xMm:0,yMm:0},{xMm:1,yMm:0},{xMm:1,yMm:.7},{xMm:.5,yMm:1},{xMm:0,yMm:.7}]};
it('centres a profile, then seats against the selected edges',()=>{
 expect(positionProfile(arch,1800,900)).toMatchObject({x:240,y:40});
 expect(positionProfile({...arch,x:'right',y:'bottom'},1800,900)).toMatchObject({x:460,y:20});
 expect(()=>positionProfile(arch,1200,900)).toThrow();
});
it.each(['through','pocket','relief'] as const)('builds a flush front and %s with one host',op=>{
 const spec=attachFront(makeBody(body),16,{...arch,op});
 const front=spec.parts.find(p=>p.partId==='guide-front')!;
 expect(front.localTransformMm.zMm-8).toBe(300);
 const solved=solveParametricAssembly(spec);
 expect(solved.issues.filter(i=>i.severity==='BLOCKED')).toEqual([]);
 if(op==='relief'){
   expect(spec.parts.find(p=>p.partId==='guide-relief')!.localTransformMm.zMm-3).toBe(316);
 }else{
   const draft=createEmptyFreeEntryDraft('guide-check');
   draft.rows.push({studioRowId:'bar',kind:'PARAMETRIC_ASSEMBLY',spec:{...spec},quantity:1});
   const plan=compileStudioDraftToOrderPlan(draft,{orderId:draft.orderId});
   expect(JSON.stringify(plan)).toContain('CUSTOM_POLYGON');
   expect(front.faces.FRONT!.surface?.faceFeatures?.[0]).toMatchObject({through:op==='through'});
 }
});
it('rejects invalid depth without mutating the host',()=>{
 const base=makeBody(body);
 expect(()=>attachFront(base,16,{...arch,op:'pocket',depth:16})).toThrow();
 expect(base.parts).toHaveLength(4);
});
