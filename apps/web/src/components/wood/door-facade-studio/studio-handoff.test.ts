import {saveLocalFreeEntryProject} from '@/lib/studio-free-entry-api';
import {expect,it,vi} from 'vitest';
import {compileStudioDraftToOrderPlan, exportShapeDocumentDxf, normalizePolyarc} from '@warehouse-os/wood-engine';
import {templateStartRow} from '@/app/admin/wood-industry/studio-preview/template-start';
import {createEmptyFreeEntryDraft} from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import {BUILTIN_KARDO_DEFAULT_TEMPLATES,buildAppliedTemplateSnapshot} from '@/lib/studio-templates-api';
import {studioPlanToWizardNestingParts} from './studio-wizard-adapter';
import {parseFreeformDxf} from '../test-blum/freeform-nesting';
import {archGeometry,fromClipboard} from './arch-profile';
import {buildDesign} from './guided-design';

it.each(BUILTIN_KARDO_DEFAULT_TEMPLATES.map(t=>[t.code,t] as const))('opens %s in a new project or requires an existing part',(_,t)=>{
 const snapshot=buildAppliedTemplateSnapshot(t);
 const row=templateStartRow(t,snapshot);
 if(t.category==='OPTION_BUNDLE')return expect(row).toBeUndefined();
 expect(row?.appliedTemplateSnapshot).toEqual(snapshot);
 const draft=createEmptyFreeEntryDraft('free-template');
 draft.rows=[row!];
 const plan=compileStudioDraftToOrderPlan(draft,{orderId:draft.orderId!});
 expect(plan.bomItems.length).toBeGreaterThan(0);
});
it('keeps two copies of each cut blank and retains front operations through nesting',()=>{
 const geom=archGeometry(1320,820,330);
 const attachment=fromClipboard({...normalizePolyarc(geom),nameFa:'arch',sourceTabTitle:'arch',archDepth:6});
 const spec=buildDesign({body:{width:1800,height:900,depth:600,thickness:16,materialId:'raw_mdf_16'},front:true,attachment:{...attachment,op:'pocket'}});
 const draft=createEmptyFreeEntryDraft('free-run');
 draft.rows=[{studioRowId:'body',kind:'PARAMETRIC_ASSEMBLY',quantity:2,spec:{...spec}}];
 const compile=()=>studioPlanToWizardNestingParts(compileStudioDraftToOrderPlan(JSON.parse(JSON.stringify(draft)),{orderId:draft.orderId!}));
 const nest=compile();
 expect(nest.summary.totalEligiblePhysicalPieces).toBe(10);
 expect(nest.nestableRawParts).toEqual(compile().nestableRawParts);
 const front=nest.nestableRawParts.find(p=>p.cncOps?.some(op=>op.opId==='guide-profile'))!;
 expect(front.thicknessMm).toBe(16);
 expect(front.cncOps).toContainEqual(expect.objectContaining({face:'FRONT',type:'CUSTOM_POLYGON',depthMm:6}));
 const dxf=exportShapeDocumentDxf({id:'arch',titleFa:'arch',kind:'SHAPE_CANVAS',widthMm:1320,heightMm:820,depthMm:6,fixedOverallWidth:true,lockLeftCabinet:false,lockRightCabinet:false,canvasShapeName:'arch',canvasGeom:geom,layers:[]});
 const vertices=parseFreeformDxf(dxf)[0]!.vertices!;
 for(const [axis,len] of [['x',1320],['y',820]] as const){
 const values=vertices.map(p=>p[axis]);expect(Math.max(...values)-Math.min(...values)).toBeCloseTo(len,0);
 }
});

it('reports local storage failure instead of acknowledging an unsaved project',()=>{
 const writer=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('quota')});
 try {
 const draft=createEmptyFreeEntryDraft('free-full');
 expect(saveLocalFreeEntryProject({id:'free-full',projectTitle:'full',title:'full',isFreeEntry:true,revision:1,updatedAt:new Date().toISOString(),draft})).toBeNull();
 } finally {writer.mockRestore()}
});
