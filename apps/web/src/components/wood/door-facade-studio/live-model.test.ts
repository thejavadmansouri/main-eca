import { expect,it } from 'vitest';
import * as THREE from 'three';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { compileStudioDraftToOrderPlan, type StudioRow } from '@warehouse-os/wood-engine';
import { bodyDefaults,createBoardBody } from './board-furniture';
import { withHardware } from './board-hardware';
import { makePanel } from './panel-layout';
import { buildStudioScene,disposeThreeHierarchy } from './three-scene-builder';
import { fitModel,solidBounds } from './model-framing';
import { previewScene } from './LiveModelPreview';
import { autoFit,interiorDefaults,prepareInterior } from './interior-edit';
import { cutPanelSolid } from './profile-solid';

const draftFor=(r:StudioRow)=>({...createEmptyFreeEntryDraft('live'),rows:[r]});
function distance(g:THREE.BufferGeometry,from:number[],dir:number[]){
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());
  const ray=new THREE.Raycaster(new THREE.Vector3().fromArray(from),new THREE.Vector3().fromArray(dir));
  const d=ray.intersectObject(mesh)[0]?.distance;
  mesh.material.dispose();
  return d;
}
it('drills opposing faces and a through hole without shifting the centres or filling the pockets',()=>{
  const cuts=[10,40,70].map((x,i)=>({
    vertices:[{xMm:x,yMm:10},{xMm:x+10,yMm:10},{xMm:x+10,yMm:20},{xMm:x,yMm:20}],
    depthMm:i+3,through:i===2,face:i===1?'BACK':'FRONT',
  }));
  const g=cutPanelSolid(cuts,100,40,16);
  expect(distance(g,[-35,-5,10],[0,0,-1])).toBeCloseTo(5);
  expect(distance(g,[-5,-5,-10],[0,0,1])).toBeCloseTo(6);
  expect(distance(g,[-5,-5,10],[0,0,-1])).toBeCloseTo(2);
  expect(distance(g,[25,-5,-10],[0,0,1])).toBeUndefined();
  g.dispose();
});

function inspect(row:StudioRow,part:string,read:(g:THREE.BufferGeometry)=>void){
  const draft=draftFor(row);
  const {built,selected}=previewScene(draft,()=>({rows:[row],part}));
  try {
    const mesh=selected[0]?.children.find(c=>c.userData.isPrimaryMesh) as THREE.Mesh;
    expect(mesh).toBeDefined();
    read(mesh.geometry);
  } finally {disposeThreeHierarchy(built.scene);}
}
it('renders the 12 mm cup bore on the back at the CNC coordinates',()=>{
  const panel=makePanel({x:0,y:0,widthMm:500,heightMm:900});
  const row=withHardware(draftFor(panel),panel,undefined,{
    kind:'hinge',side:'right',diameterMm:35,depthMm:12,edgeMm:21.5,endMm:95,count:3,
  });
  inspect(row,'panel',g=>{
    for(const y of [-355,0,355]){
      expect(distance(g,[228.5,y,-10],[0,0,1])).toBeCloseTo(14);
      expect(distance(g,[228.5,y,10],[0,0,-1])).toBeCloseTo(2);
      expect(distance(g,[210,y,-10],[0,0,1])).toBeCloseTo(2);
    }
  });
});
it('drills both drawer sides from the outside with the same front reference',()=>{
  const r=createBoardBody(bodyDefaults('UNIT',16),createEmptyFreeEntryDraft('live'));
  const row=withHardware(draftFor(r),r,'part-zone-base-drawer-2-front',{
    kind:'slide',side:'left',diameterMm:3,depthMm:8,edgeMm:32,endMm:37,pitchMm:192,
  });
  for(const side of ['left','right'])inspect(row,'zone-base-drawer-2-side-'+side,g=>{
    g.computeBoundingBox();
    const {x,y,z}=g.boundingBox!.max;
    const sign=side==='left'?-1:1;
    for(const d of [37,229]){
      expect(distance(g,[sign*(x+2),32-y,z-d],[-sign,0,0])).toBeCloseTo(10);
      expect(distance(g,[-sign*(x+2),32-y,z-d],[sign,0,0])).toBeCloseTo(2);
    }
  });
});
it('shows the same pinned shelf before and after apply without changing the open draft',()=>{
  const r=createBoardBody({...bodyDefaults('UNIT',16),doors:0,drawers:0},createEmptyFreeEntryDraft('live'));
  const d=draftFor(r);
  const before=JSON.stringify(d);
  const {spec,selected}=prepareInterior(r,d,{...interiorDefaults(r),fit:{
    ...autoFit,anchor:'RIGHT',widthMm:540,elevationMm:300,depthMm:430,
  }});
  const row={...r,spec:{...spec}};
  const preview=previewScene(d,()=>({rows:[row],part:selected!.partKey}));
  const draft=draftFor(row);
  const built=buildStudioScene(compileStudioDraftToOrderPlan(draft,{orderId:'live'}),{draft});
  const box=solidBounds(preview.selected[0]!);
  expect(box.max.x).toBeCloseTo(384);
  expect(box.min.y).toBeCloseTo(300);
  expect(box.getSize(new THREE.Vector3()).toArray()).toEqual([540,16,430]);
  expect(solidBounds(preview.built.rootGroup)).toEqual(solidBounds(built.rootGroup));
  expect(JSON.stringify(d)).toBe(before);
  disposeThreeHierarchy(preview.built.scene);
  disposeThreeHierarchy(built.scene);
});
it.each([0.41,1,2.3])('keeps all corners on screen at aspect %f',aspect=>{
  const camera=new THREE.PerspectiveCamera(45,aspect,1,50000);
  camera.position.set(2,1,2);
  const box=new THREE.Box3(new THREE.Vector3(-800,0,-200),new THREE.Vector3(3200,2700,750));
  fitModel(camera,new THREE.Vector3(),box);
  for(const x of [box.min.x,box.max.x]) for(const y of [box.min.y,box.max.y]) for(const z of [box.min.z,box.max.z]){
    const p=new THREE.Vector3(x,y,z).project(camera);
    expect(Math.max(Math.abs(p.x),Math.abs(p.y))).toBeLessThan(0.90);
    expect(Math.abs(p.z)).toBeLessThan(1);
  }
});
