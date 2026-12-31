'use client';

import * as React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { compileStudioDraftToOrderPlan, type StudioDraft, type StudioRow } from '@warehouse-os/wood-engine';
import { buildStudioScene, disposeThreeHierarchy } from './three-scene-builder';
import { fitModel, solidBounds } from './model-framing';

export type ModelChange = (draft:StudioDraft)=>{
  rows:StudioRow[]; active?:string; part?:string; view?:'back'|'side'|'face'; isolate?:boolean;
};

export function previewScene(draft:StudioDraft, change:ModelChange) {
  const {rows,active=rows[0]?.studioRowId,part,view,isolate}=change(draft);
  if (!active) throw Error('قطعه‌ای برای نمایش وجود ندارد.');
  const replaced=new Map(rows.map(row=>[row.studioRowId,row]));
  const model={...draft,rows:[...draft.rows.filter(r=>!replaced.has(r.studioRowId)),...rows]};
  const plan=compileStudioDraftToOrderPlan(model,{orderId:draft.orderId ?? 'model-preview'});
  const issue=plan.rows.find(r=>r.studioRowId===active)?.dfmIssues.find(i=>i.severity==='BLOCKED');
  const built=buildStudioScene(plan,{draft:model,activeRowId:active,scope:'active_row'});
  const selected:THREE.Object3D[]=[];
  built.rootGroup.traverse(o=>{
    if (o.userData.partKind!=='COMPONENT') return;
    if (o.userData.studioRowId===active && (!part || part===o.userData.partKey)) selected.push(o);
  });
  const highlight=!!part || built.rowGroups.length>1;
  if (highlight && !isolate) for (const node of selected) node.traverse(o=>{
    if (o instanceof THREE.Mesh && o.userData.isPrimaryMesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material.emissive.setHex(0x008979);
      o.material.emissiveIntensity=0.75;
    }
  });
  return {built,selected,view,highlight,isolate,warning:issue?.message};
}

type Props={draft:StudioDraft;change:ModelChange};
type Snapshot=ReturnType<typeof previewScene>;
function createView(el:HTMLDivElement) {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  const camera=new THREE.PerspectiveCamera(38,1,0.1,50000);
  const orbit=new OrbitControls(camera,renderer.domElement);
  orbit.enablePan=false;
  orbit.minDistance=2;
  renderer.domElement.style.display='block';
  el.appendChild(renderer.domElement);
  let model:Snapshot|undefined;
  let first=true;
  function draw() {if (model) renderer.render(model.built.scene,camera);}
  function frame() {
    if (!model) return;
    fitModel(camera,orbit.target,solidBounds(model.built.rootGroup));
    orbit.update();
    draw();
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=el;
    if (!w || !h) return;
    renderer.setSize(w,h);
    camera.aspect=w/h;
    frame();
  }
  function pose(which?:'back'|'side'|'front') {
    camera.position.copy(orbit.target).add(which==='back'?new THREE.Vector3(0,0,-1):
      which==='side'?new THREE.Vector3(-1,0,0):which==='front'?new THREE.Vector3(0,0,1):new THREE.Vector3(0.75,0.48,1));
    frame();
  }
  orbit.addEventListener('change',draw);
  const observer=new ResizeObserver(resize);
  observer.observe(el);
  resize();
  function clear(){
    if (model) disposeThreeHierarchy(model.built.scene);
    model=undefined;
    renderer.clear();
  }
  return {
    pose,clear,
    show(next:Snapshot,alone:boolean) {
      clear();
      model=next;
      next.built.rootGroup.traverse(o=>{
        if (o.userData.partKind==='COMPONENT') o.visible=!alone || next.selected.includes(o);
      });
      if (first && next.view==='face' && next.selected.length) {
        const node=next.selected[0]!;
        const direction=new THREE.Vector3(0.32,0.35,1);
        if (node.userData.faceOrientation==='HORIZONTAL_BOARD') direction.set(0.25,1,0.45);
        if (node.userData.faceOrientation==='VERTICAL_SIDE') direction.set(-1,0.35,0.32);
        direction.applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()));
        camera.position.copy(orbit.target).add(direction);
        frame();
      }
      else if (first) pose(next.view==='face'?undefined:next.view);
      else frame();
      first=false;
    },
    dispose(){
      observer.disconnect();
      orbit.dispose();
      clear();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export default function LiveModelPreview({draft,change}:Props) {
  const el=React.useRef<HTMLDivElement>(null);
  const viewer=React.useRef<ReturnType<typeof createView>|null>(null);
  const [alone,setAlone]=React.useState<boolean>();
  const [status,setStatus]=React.useState({pending:true,error:'',warning:'',selectable:false,isolated:false});
  React.useEffect(()=>{
    if (!el.current || typeof WebGLRenderingContext==='undefined' || typeof ResizeObserver==='undefined') return;
    try {viewer.current=createView(el.current);}
    catch {return;}
    return ()=>{viewer.current?.dispose();viewer.current=null;};
  },[]);
  React.useEffect(()=>{
    const view=viewer.current;
    if (!view) {
      setStatus(s=>({...s,pending:false,error:'نمای سه‌بعدی در این مرورگر در دسترس نیست.'}));
      return;
    }
    setStatus(s=>({...s,pending:true,error:'',warning:''}));
    const timer=setTimeout(()=>{
      try {
        const next=previewScene(draft,change);
        const selectable=next.highlight && !!next.selected.length;
        const isolated=selectable && (alone ?? next.isolate ?? false);
        view.show(next,isolated);
        setStatus({error:'',warning:next.warning??'',selectable,isolated,pending:false});
      } catch(e) {
        view.clear();
        setStatus(s=>({...s,pending:false,error:e instanceof Error?e.message:'نمایش مدل ممکن نیست.'}));
      }
    },125);
    return ()=>clearTimeout(timer);
  },[change,draft,alone]);
  const btn='min-h-8 rounded border border-slate-600 px-2 hover:border-teal-400 aria-pressed:bg-teal-800';
  return <aside className="min-w-0 bg-[#161c23] p-3 text-xs lg:sticky lg:top-0 lg:self-start">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <strong className="text-teal-200">پیش‌نمایش سه‌بعدی</strong>
      <span className="text-slate-300">چرخش با کشیدن · بزرگ‌نمایی با چرخ ماوس</span>
    </div>
    <div data-testid="live-model" aria-busy={status.pending} className="relative overflow-hidden rounded-lg">
      <div className="h-[24dvh] min-h-36 lg:h-[min(54dvh,480px)]" ref={el}/>
      {(status.pending||status.error) && <div className="absolute inset-0 grid place-items-center bg-slate-900/90 p-4 text-center leading-6" role="status">
        {status.error||'در حال محاسبه…'}
      </div>}
    </div>
    {!status.error && <div className="mt-2 flex flex-wrap gap-1">
      <button className={btn} type="button" onClick={()=>viewer.current?.pose()}>سه‌بعدی</button>
      <button className={btn} type="button" onClick={()=>viewer.current?.pose('front')}>روبه‌رو</button>
      <button className={btn} type="button" onClick={()=>viewer.current?.pose('back')}>پشت</button>
      {status.selectable && <button className={btn} type="button" data-testid="live-isolate"
        aria-pressed={status.isolated} onClick={()=>setAlone(!status.isolated)}>فقط قطعهٔ انتخابی</button>}
    </div>}
    {status.warning && <p className="mt-2 leading-5 text-amber-200">{status.warning}</p>}
  </aside>;
}
