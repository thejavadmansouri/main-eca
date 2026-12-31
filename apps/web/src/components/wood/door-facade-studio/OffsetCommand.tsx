'use client';

import * as React from 'react';
import { SquareDashed, Trash2 } from 'lucide-react';
import type { ParametricAssemblySpec, StudioRow } from '@warehouse-os/wood-engine';
import { field, GuideDialog } from './DesignControls';
import { isPartOrLayerLocked, parseSubPartFaceAddress, useStudioStore } from './studio-store';
import { ignoreStudioKey } from './use-row-editing';
import { createRowId } from './shorthand-parser';
import { canExpand, offsetFace, offsetRow, verifiedOffset, type OffsetFace } from './board-offset';
import { distanceToBoundary, extents, parallelLoop, roundMm, type OffsetEntry, type Vertex } from './offset-profile';
import type { ModelChange } from './LiveModelPreview';

const modes={guide:'خط راهنما', pocket:'گودی', through:'برش کامل'};
const points=(v:Vertex[])=>v.map(p=>p.xMm+','+p.yMm).join(' ');
const toggle='rounded-md border border-slate-600 px-3 py-2 text-xs aria-pressed:border-teal-300 aria-pressed:bg-teal-900 aria-pressed:text-teal-100';

export function OffsetCommand({row:context,partId,done,disabled}:{row?:StudioRow;partId?:string;done?:()=>void;disabled?:boolean}) {
  const draft=useStudioStore(s=>s.draft);
  const active=useStudioStore(s=>s.activeRowId);
  const face=useStudioStore(s=>s.activeFaceId);
  const multi=useStudioStore(s=>!!s.selectedParts.length || !!s.pairAnchorPart);
  const plan=useStudioStore(s=>s.compiledPlan);
  const row=context ?? draft.rows.find(r=>r.studioRowId===active);
  const target=React.useMemo(()=>{
    if (!row || disabled || multi) return;
    const id=partId ?? (!context && row.kind==='PARAMETRIC_ASSEMBLY' ? parseSubPartFaceAddress(face).partId ?? undefined : undefined);
    if (isPartOrLayerLocked(draft,row.studioRowId,id)) return;
    const key=row.kind==='FLAT_PANEL' ? 'panel' : row.kind==='PARAMETRIC_ASSEMBLY'
      ? (row.spec as unknown as ParametricAssemblySpec).parts.find(p=>p.partId===id)?.partKey : undefined;
    const item=plan.rows.find(r=>r.studioRowId===row.studioRowId)?.bomItems.find(b=>b.partKey===key);
    return item && offsetFace(row,item,id);
  },[row,disabled,multi,face,partId,context,draft,plan]);
  const [open,setOpen]=React.useState(false);
  React.useEffect(()=>{
    if (!target || context || open) return;
    function shortcut(e:KeyboardEvent) {
      if (ignoreStudioKey(e) || e.repeat || e.ctrlKey || e.shiftKey || e.metaKey ||
          (e.code!=='KeyF' && e.key!=='f') || document.querySelector('[data-testid="studio-context-menu"]')) return;
      e.preventDefault();
      setOpen(true);
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[target,context,open]);
  if (!target) return null;
  return <>
    <button type="button" title="آفست (F)" data-testid={context?'ctx-offset':'offset-command'}
      onClick={()=>setOpen(true)}
      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-teal-600 bg-teal-950 px-2 text-xs font-semibold text-teal-100 hover:bg-teal-800">
      <SquareDashed size={16}/>آفست <kbd className="text-[10px] font-normal opacity-75">F</kbd>
    </button>
    {open && <OffsetDialog key={target.row.studioRowId+target.key} target={target} close={()=>{setOpen(false);done?.();}}/>}
  </>;
}

function OffsetDialog({target,close}:{target:OffsetFace;close:()=>void}) {
  const {w,h,loop,entries}=target;
  const draft=useStudioStore(s=>s.draft);
  const fresh=():OffsetEntry=>({id:createRowId('offset'),mm:Math.min(20,roundMm(Math.min(w,h)/5)),
    mode:'guide',depth:roundMm(Math.min(4,Math.max(0.1,target.thickness/3)))});
  const [entry,setEntry]=React.useState<OffsetEntry>(fresh);
  const [remove,setRemove]=React.useState(false);
  const [drag,setDrag]=React.useState<number|null>(null);
  const [outer,setOuter]=React.useState(false);
  const [expand,setExpand]=React.useState(false);
  const expandable=React.useMemo(()=>canExpand(draft,target),[draft,target]);
  const distance=React.useRef<HTMLInputElement>(null);
  React.useEffect(()=>{distance.current?.focus();distance.current?.select();},[]);
  const editing=entries.some(e=>e.id===entry.id);
  const attempted=React.useMemo(()=>{
    try { return {row:offsetRow(draft,target,entry,remove,expand)}; }
    catch(e) {return {error:e instanceof Error?e.message:'فاصله را بررسی کنید.'};}
  },[draft,target,entry,remove,expand]);
  const model=React.useMemo<ModelChange>(()=>()=>({
    rows:[attempted.row ?? target.row],part:target.key,isolate:true,view:'face',
  }),[target,attempted]);
  const contour=React.useMemo(()=>parallelLoop(loop,entry.mm),[loop,entry.mm]);
  const bounds=contour && extents(contour);
  const pad=Math.max(0.2*Math.max(w,h),drag===null && bounds ? Math.max(-bounds.x,-bounds.y,bounds.x+bounds.w-w,bounds.y+bounds.h-h)*1.1 : 0);
  function change(mm:number,out=outer) {
    setOuter(out);
    if (!out) setExpand(false);
    setEntry({...entry,mm:roundMm(out?-mm:mm),mode:out?'guide':entry.mode});
  }
  function move(e:React.PointerEvent<SVGSVGElement>) {
    const matrix=e.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const value=distanceToBoundary(loop,point.x,h-point.y);
    change(Math.max(0.1,Math.round(Math.abs(value)*10)/10),value<0);
  }
  return <GuideDialog compactPreview title={'آفست · '+target.name} close={close} model={model} disabled={!!attempted.error}
    submitLabel={remove?'حذف آفست':expand?'بزرگ کردن پنل':editing?'ذخیره تغییرات':'اعمال آفست'}
    apply={()=>{
      const store=useStudioStore.getState();
      const next=verifiedOffset(store.draft,target,entry,remove,expand);
      store.updateRow(target.row.studioRowId,()=>next);
    }}>
    {!!entries.length && <div className="flex gap-2">
      <select aria-label="انتخاب آفست" className={field} data-testid="offset-existing"
        value={editing?entry.id:''} onChange={e=>{
          const value=entries.find(a=>a.id===e.target.value) ?? fresh();
          setEntry(value);setOuter(value.mm<0);setRemove(false);setExpand(false);
        }}>
        <option value="">آفست جدید</option>
        {entries.map(a=><option key={a.id} value={a.id}>{modes[a.mode]} · {Math.abs(a.mm)} میلی‌متر {a.mm<0?'بیرون':'داخل'}</option>)}
      </select>
      {editing && <button type="button" className={toggle} aria-label="حذف آفست" aria-pressed={remove}
        onClick={()=>setRemove(!remove)}><Trash2 size={16}/></button>}
    </div>}
    <div className="overflow-hidden rounded-lg border border-slate-600 bg-[#0d1922]">
      <svg data-testid="offset-sketch" className="h-[clamp(145px,25dvh,260px)] w-full touch-none cursor-crosshair"
        viewBox={[-pad,-pad,w+2*pad,h+2*pad].join(' ')}
        aria-label="کشیدن خط آفست" onPointerDown={e=>{
          if (remove || e.button!==0) return;
          e.currentTarget.setPointerCapture(e.pointerId); setDrag(e.pointerId);move(e);
        }} onPointerMove={e=>{if (drag===e.pointerId) move(e);}}
        onLostPointerCapture={()=>setDrag(null)}>
        <g transform={'translate(0 '+h+') scale(1 -1)'} strokeLinejoin="round">
          <polygon points={points(loop)} stroke="#cbd5e1" fill="#29485b" vectorEffect="non-scaling-stroke" strokeWidth={1.5}/>
          {entries.filter(e=>e.id!==entry.id && e.mode==='guide').map(e=>
            <polygon key={e.id} points={points(parallelLoop(loop,e.mm) ?? [])} stroke="#91a4af" fill="none"
              strokeDasharray="3 4" vectorEffect="non-scaling-stroke"/>)}
          {!remove && contour && <polygon points={points(contour)} stroke={attempted.error?'#fda4af':'#5eead4'}
            strokeWidth={2} strokeDasharray={entry.mode==='guide'?'6 4':undefined} vectorEffect="non-scaling-stroke"
            fill={entry.mode==='guide'?'none':entry.mode==='through'?'#0d1922':'#165959'}/>}
        </g>
      </svg>
      <div dir="ltr" className="flex justify-center gap-2 bg-slate-800 p-2 text-xs tabular-nums">
        {w} × {h} mm {bounds && !remove && <span className="text-teal-200" data-testid="offset-size">→ {bounds.w} × {bounds.h} mm</span>}
      </div>
    </div>
    {!remove && <>
      <p className="text-xs text-slate-300">روی طرح بکشید یا فاصله از لبه‌ها را وارد کنید.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid flex-1 gap-1 text-xs">فاصله (میلی‌متر)
          <input ref={distance} required dir="ltr" data-testid="offset-mm" className={field} type="number" min="0.1"
            step="any" value={Math.abs(entry.mm)||''} onChange={e=>change(Math.abs(Number(e.target.value)))}/>
        </label>
        {[false,true].map(out=><button type="button" key={String(out)} className={toggle} aria-pressed={outer===out}
          data-testid={out?'offset-out':'offset-in'} onClick={()=>change(Math.abs(entry.mm),out)}>{out?'بیرون':'داخل'}</button>)}
      </div>
      {outer && expandable && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" data-testid="offset-expand" checked={expand} onChange={e=>setExpand(e.target.checked)}/>
        بزرگ کردن پنل تا خط آفست
      </label>}
      {!outer && <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(modes) as OffsetEntry['mode'][]).map(mode=>
          <button key={mode} type="button" className={toggle} aria-pressed={entry.mode===mode}
            data-testid={'offset-'+mode} onClick={()=>setEntry({...entry,mode,depth:entry.depth>0?entry.depth:4})}>{modes[mode]}</button>)}
      </div>}
      {entry.mode==='pocket' ? <label className="grid gap-1 text-xs">عمق گودی (میلی‌متر)
        <input required className={field} type="number" dir="ltr" min="0.1" step="any" data-testid="offset-depth"
          value={entry.depth||''} onChange={e=>setEntry({...entry,depth:Number(e.target.value)})}/>
      </label> : <p className="text-xs text-slate-300">{entry.mode==='through'
        ? 'داخل مسیر از تمام ضخامت قطعه بریده می‌شود.' : expand
          ? 'ابعاد برش تغییر می‌کند و مرز قبلی به خط راهنما تبدیل می‌شود.'
          : 'خط راهنما ابعاد و فهرست برش را تغییر نمی‌دهد.'}</p>}
    </>}
    {attempted.error && <p role="alert" className="text-sm text-rose-300">{attempted.error}</p>}
  </GuideDialog>;
}
