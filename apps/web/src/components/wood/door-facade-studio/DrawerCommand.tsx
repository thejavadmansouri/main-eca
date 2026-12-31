'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import type { StudioDraft, StudioRow } from '@warehouse-os/wood-engine';
import { Dimension, field, GuideDialog } from './DesignControls';
import { assemblyOf, bodyDefaults, createBoardBody } from './board-furniture';
import { readLayout, validateUnit } from './board-units';
import { autoFit, fitUnitToGap, interiorDefaults, prepareInterior, prepareSupported, shelfGaps, supportSize } from './interior-edit';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';

type Destination = {label:string; count:number} & (
  {kind:'unit'} | {kind:'surface';key:string;width:number;depth:number} |
  {kind:'bay';index:number;existing:number;door:boolean} |
  {kind:'gap';index:number;elevation:number}
);

function destinations(draft:StudioDraft,row:StudioRow|undefined,face:string|null) {
  const choices:Destination[]=[];
  if (row && !isPartOrLayerLocked(draft,row.studioRowId)) {
    const layout=row.kind==='PARAMETRIC_ASSEMBLY' && readLayout(row);
    if (layout) {
      const key=assemblyOf(row).parts.find(p=>face?.startsWith('part:'+p.partId+':'))?.partKey;
      const current=interiorDefaults(row,key).index;
      const order=layout.bays.map((_,i)=>i).sort((a,b)=>Number(b===current)-Number(a===current));
      for (const index of order) {
        const bay=layout.bays[index]!;
        const label=(row.label || 'بدنه')+' · دهانه '+(index+1);
        const {gaps,levels}=shelfGaps(row,index);
        const attached=draft.rows.filter(r=>r.boardSupport?.rowId===row.studioRowId);
        if ((!levels.length && !attached.length) || bay.kind==='drawers') {
          const existing=bay.kind==='drawers'?bay.count:0;
          choices.push({kind:'bay',index,label:label+(existing?' · '+existing+' کشو دارد':bay.kind==='door'?' · جایگزینی درب':' · باز'),
            existing,door:bay.kind==='door',count:Math.min(6,existing+1)});
        } else if (!row.boardSupport) {
          const candidates=gaps.map((g,i)=>({g,i})).sort((a,b)=>
            (key?Number(levels[b.i-1]?.key===key)-Number(levels[a.i-1]?.key===key):0)||b.g.space-a.g.space);
          for (const {g,i} of candidates) {
            if (g.space<140) continue;
            const base=levels[i-1]?.key??'bottom-panel';
            if (attached.some(r=>r.boardSupport?.partKey===base && (i>0 || layout.bays.length===1))) continue;
            choices.push({kind:'gap',index,elevation:g.elevation,count:1,
              label:label+' · فضای '+(i+1)+' از پایین · ارتفاع '+Number(g.space.toFixed(2))+' میلی‌متر'});
          }
        }
      }
    } else if (row.kind==='FLAT_PANEL') {
      const surface=supportSize(row);
      if (surface) choices.push({...surface,kind:'surface',label:'روی '+(row.label || 'صفحهٔ انتخابی'),count:1});
    }
  }
  choices.push({kind:'unit',label:'یونیت کشویی مستقل و جدید',count:1});
  return choices;
}

export function DrawerCommand({compact=false,created}:{compact?:boolean;created?:()=>void}) {
  const [open,setOpen]=React.useState(false);
  return <>
    <button type="button" data-testid="drawer-command" onClick={()=>setOpen(true)}
      className={'inline-flex shrink-0 items-center gap-1 rounded-md border border-teal-300 bg-teal-800 font-semibold text-white hover:bg-teal-700 '+
        (compact?'h-7 px-2 text-[11px]':'h-9 px-3 text-xs')}>
      <Plus size={16} aria-hidden="true"/>افزودن کشو
    </button>
    {open && <DrawerForm close={()=>setOpen(false)} created={created}/>}
  </>;
}

function DrawerForm({close,created}:{close:()=>void;created?:()=>void}) {
  const draft=useStudioStore(s=>s.draft);
  const activeId=useStudioStore(s=>s.activeRowId);
  const face=useStudioStore(s=>s.activeFaceId);
  const row=draft.rows.find(r=>r.studioRowId===activeId);
  const choices=React.useMemo(()=>destinations(draft,row,face),[draft,row,face]);
  const [index,setIndex]=React.useState(0);
  const target=choices[index]??choices[0]!;
  const [count,setCount]=React.useState(target.count);
  const [size,setSize]=React.useState(()=>bodyDefaults('UNIT',draft.projectDefaults.thicknessMm??16));
  const result=React.useMemo(()=>{
    try {
      if (target.kind==='unit') {
        const unit=createBoardBody({...size,drawers:count,doors:0},draft);
        validateUnit(unit,draft);
        return {unit};
      }
      if (!row) throw Error('بدنه را دوباره انتخاب کنید.');
      if (target.kind==='bay') {
        const {spec}=prepareInterior(row,draft,{mode:'drawers',index:target.index,count,fit:autoFit});
        const unit={...row,spec:{...spec}};
        validateUnit(unit,draft);
        const id=readLayout(row)!.bays[target.index]!.id;
        const part=spec.parts.find(p=>p.partKey==='zone-'+id+'-drawer-'+count+'-front');
        return {unit,part,spec};
      }
      const fit=target.kind==='gap'?fitUnitToGap(row,target.index,target.elevation):
        {key:target.key,anchor:'CENTER' as const,width:Math.min(800,target.width),height:size.height,
          depth:Math.min(500,target.depth),offsetMm:0,frontGapMm:0};
      const unit=prepareSupported(row,fit.key,draft,{...fit,kind:'drawers',count});
      return {unit};
    } catch(e) {return e instanceof Error?e.message:'ابعاد و محل نصب را بررسی کنید.';}
  },[target,row,count,size,draft]);
  const existing=target.kind==='bay'?target.existing:0;
  return <GuideDialog title="افزودن کشو" close={close} disabled={typeof result==='string'||existing===count}
    submitLabel={target.kind==='unit'?'ساخت یونیت کشویی':existing?'ثبت تعداد کشوها':'نصب کشو'}
    model={()=>{
      if (typeof result==='string') throw Error(result);
      return {rows:[result.unit],part:result.part?.partKey};
    }}
    apply={()=>{
      const state=useStudioStore.getState();
      if (typeof result==='string') throw Error(result);
      if (state.draft!==draft) throw Error('پروژه تغییر کرده است. محل نصب را بررسی کنید.');
      const {unit,part,spec}=result;
      if (spec) state.updateParametricAssembly(unit.studioRowId,()=>spec);
      else state.addRow(unit);
      if (useStudioStore.getState().draft===draft) throw Error('قفل قطعه یا لایه را بررسی کنید.');
      state.clearSelectedPartPair();
      state.focusPartForEditing({rowId:unit.studioRowId,faceId:part?'part:'+part.partId+':FRONT':null});
      created?.();
    }}>
    <label className="grid gap-1.5 text-xs">محل نصب
      <select className={field} data-testid="drawer-place" value={index} onChange={e=>{
        const i=Number(e.target.value);
        const next=choices[i]!;
        setIndex(i);
        if (existing || (next.kind==='bay' && next.existing)) setCount(next.count);
      }}>{choices.map((c,i)=><option key={i} value={i}>{c.label}</option>)}</select>
    </label>
    {target.kind==='unit' && <>
      <p className="text-xs text-teal-200">یک بدنهٔ جدید با کشو ساخته می‌شود. اندازه‌ها به میلی‌متر هستند.</p>
      <div className="grid grid-cols-2 gap-2">
        <Dimension label="عرض" value={size.length} change={length=>setSize({...size,length})}/>
        <Dimension label="عمق" value={size.depth} change={depth=>setSize({...size,depth})}/>
        <Dimension label="ارتفاع کل" value={size.height} change={height=>setSize({...size,height})}/>
        <Dimension label="ارتفاع پاخور" min={0} value={size.plinth} change={plinth=>setSize({...size,plinth})}/>
      </div>
    </>}
    {target.kind==='surface' && <Dimension label="ارتفاع یونیت روی صفحه (میلی‌متر)" value={size.height} change={height=>setSize({...size,height})}/>}
    {target.kind==='bay' && target.door && <p className="text-xs text-amber-200">کشوها جای درب این دهانه را می‌گیرند. برای حفظ درب، یونیت مستقل را انتخاب کنید.</p>}
    {!!existing && <p className="text-xs text-teal-200">این دهانه {existing} کشو دارد. با تغییر تعداد، ارتفاع کشوها دوباره تقسیم می‌شود.
      {existing===6 && ' برای کشوی بیشتر، یونیت مستقل را انتخاب کنید.'}</p>}
    <label className="grid gap-1.5 text-xs">تعداد نهایی کشوها
      <select className={field} data-testid="drawer-total" value={count} onChange={e=>setCount(Number(e.target.value))}>
        {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n} کشو</option>)}
      </select>
    </label>
    {typeof result==='string' && <p role="alert" className="text-xs text-amber-200">{result}</p>}
  </GuideDialog>;
}
