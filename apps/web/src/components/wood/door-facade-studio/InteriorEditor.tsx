'use client';

import * as React from 'react';
import { Box, PanelsTopLeft } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { field, GuideDialog } from './DesignControls';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';
import { assemblyOf } from './board-furniture';
import { readLayout, validateUnit } from './board-units';
import { EdgeChoice, pinStyle } from './ResizePins';
import {
  autoFit, doorGap, fitUnitToGap, interiorDefaults, opening, prepareInterior, prepareSupported, shelfGaps, supportSize,
  type Interior, type ShelfFit, type SupportedUnit,
} from './interior-edit';

const button = pinStyle+' flex items-center justify-center gap-1 bg-teal-950 px-2 text-teal-100';
const modes = {shelf:'طبقه جدید',edit:'ویرایش طبقه',door:'درب',drawers:'کشو',cabinet:'کمد',open:'بدون نما'};
type Props = {row:StudioRow; partKey?:string; done?:(id:string)=>void};
type Space = {index:number;elevation:number};

function Mm({label,id,value,change,optional=false,signed=false}:{
  label:string; id:string; value?:number; change:(n:number)=>void; optional?:boolean; signed?:boolean;
}) {
  return <label className="grid min-w-0 gap-1 text-xs text-slate-200">{label}
    <input className={field} type="number" dir="ltr" step="0.001" required={!optional} min={signed?undefined:0}
      placeholder={optional?'خودکار':undefined} data-testid={'inside-'+id}
      value={value!=null && Number.isFinite(value)?value:''} onChange={e=>change(e.target.valueAsNumber)}/>
  </label>;
}

export function InteriorEditor({row,partKey,done,space,closeSpace}:Props & {space?:Space;closeSpace?:()=>void}) {
  const draft = useStudioStore(s=>s.draft);
  const [form,set] = React.useState<Interior>();
  const layout = React.useMemo(()=>readLayout(row),[row]);
  const slot=React.useMemo(()=> {
    if (!space || row.boardSupport) return;
    try {return fitUnitToGap(row,space.index,space.elevation);}
    catch {return;}
  },[row,space]);
  const inset=slot && space?.index===form?.index && (form?.mode==='drawers'||form?.mode==='cabinet') ? slot : undefined;
  const preview = React.useMemo(()=>{
    if (!form || inset) return;
    try {return prepareInterior(row,draft,form);}
    catch(e){return e instanceof Error?e.message:'ابعاد را بررسی کنید.';}
  },[row,draft,form,inset]);
  React.useEffect(()=>{
    if (space) set({...interiorDefaults(row,undefined,space.index),mode:'shelf',fit:{...autoFit,elevationMm:space.elevation}});
  },[space,row]);
  if (!layout || isPartOrLayerLocked(draft,row.studioRowId)) return null;
  const initial=interiorDefaults(row,partKey);
  const trigger = <button type="button" className={button} data-testid="inside-command"
    onClick={()=>set(initial)}><PanelsTopLeft size={14}/>{initial.mode==='edit'?'ویرایش طبقه یا افزودن':partKey?.startsWith('zone-')?'ویرایش دهانه':'افزودن داخل بدنه'}</button>;
  if (!form) return trigger;
  const {mode,index,fit} = form;
  const bay=layout.bays[index]!;
  const part=initial.mode==='edit' && assemblyOf(row).parts.find(p=>p.partKey===initial.key);
  const area=opening(row,index);
  const gaps=shelfGaps(row,index).gaps;
  const doorSpace=space?.index===index ? doorGap(row,index,space.elevation) : interiorDefaults(row,undefined,index).doorOpening;
  const shelfMode=mode==='edit'||mode==='shelf';
  const patch=(change:Partial<ShelfFit>)=>set({...form,fit:{...fit,...change}});
  const close=()=>{set(undefined);closeSpace?.();};
  const selected=preview && typeof preview!=='string'?preview.selected:undefined;
  const optional=(n:number)=>Number.isFinite(n)?n:undefined;
  const length=assemblyOf(row).overallDimsMm.lengthMm;
  return <>{trigger}
    <GuideDialog title="چیدمان و ویرایش داخل بدنه · میلی‌متر" close={close}
      model={()=>{
        if (inset && (mode==='drawers'||mode==='cabinet'))
          return {rows:[prepareSupported(row,inset.key,draft,{...inset,kind:mode,count:form.count})]};
        if (!preview || typeof preview==='string') throw Error(preview||'ابعاد را بررسی کنید.');
        return {rows:[{...row,spec:{...preview.spec}}],part:mode==='open'?undefined:selected?.partKey};
      }}
      submitLabel={inset?'نصب در همین فضا':mode==='edit'?'ذخیره تغییرات طبقه':'اعمال در بدنه'}
      disabled={!inset && (!preview || typeof preview==='string')}
      apply={()=>{
        const state=useStudioStore.getState();
        if (state.draft!==draft) throw Error('قطعه را دوباره انتخاب کنید.');
        if (inset && (mode==='drawers'||mode==='cabinet')) {
          const unit=prepareSupported(row,inset.key,draft,{...inset,kind:mode,count:form.count});
          state.addRow(unit);
          state.focusPartForEditing({rowId:unit.studioRowId,faceId:null});
          done?.(unit.studioRowId);
          return;
        }
        if (!preview || typeof preview==='string') throw Error('قطعه را دوباره انتخاب کنید.');
        validateUnit({...row,spec:{...preview.spec}},draft);
        state.updateParametricAssembly(row.studioRowId,()=>preview.spec);
        if (useStudioStore.getState().draft===draft) throw Error('قفل قطعه یا لایه را بررسی کنید.');
        state.focusPartForEditing({rowId:row.studioRowId,faceId:selected?'part:'+selected.partId+':FRONT':null});
        done?.(row.studioRowId);
      }}>
      <div dir="ltr" className="flex gap-2 rounded-lg bg-[#101c25] p-2">
        {layout.bays.map((b,i)=><button key={b.id} type="button" data-testid={'inside-bay-'+i}
          className={pinStyle+' flex-1 py-2'} aria-pressed={i===index} onClick={()=>set(interiorDefaults(row,undefined,i))}>
          دهانه {i+1} · {b.kind==='open'?'باز':modes[b.kind]}</button>)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(modes) as Interior['mode'][]).map(m=>{
          if ((m==='edit' && (!part || initial.index!==index)) || (m==='cabinet' && !slot && layout.bays.length>=4) ||
              (m==='drawers' && bay.shelves>0 && !slot) ||
              (m==='shelf' && (bay.kind==='drawers'||bay.shelves>=8)) || (m==='open' && bay.kind==='open')) return null;
          return <button type="button" key={m} data-testid={'inside-mode-'+m} aria-pressed={mode===m} className={pinStyle+' px-3'}
            onClick={()=>set(m==='edit'?initial:{index,mode:m,key:m===initial.mode && index===initial.index ? initial.key : undefined,
              doorOpening:m==='door'?doorSpace:undefined,
              fit:{...autoFit,elevationMm:space?.index===index?space.elevation:undefined},
              count:bay.kind===m?bay.count:m==='drawers'&&!slot?3:1})}>
            {modes[m]}</button>;
        })}
      </div>
      {shelfMode ? <>
        {mode==='edit' && part && <p className="text-teal-200">{part.label} · <bdi>{part.dimsMm.widthMm} × {part.dimsMm.heightMm} mm</bdi></p>}
        {mode==='shelf' && <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span>فضای نصب از کف</span>
          {gaps.map((g,i)=><button key={i} type="button" dir="ltr" data-testid={'inside-gap-'+i}
            className={pinStyle} aria-pressed={fit.elevationMm===g.elevation} disabled={g.space<=area.t}
            onClick={()=>patch({elevationMm:g.elevation})}>{+g.start.toFixed(2)} – {+g.end.toFixed(2)}</button>)}
        </div>}
        <EdgeChoice value={fit.anchor} change={anchor=>patch({anchor})} label="اتصال عرض به دهانه"/>
        <div className="grid grid-cols-2 gap-3">
          <Mm id="width" label="عرض · خالی برای تمام دهانه" optional value={fit.widthMm} change={v=>patch({widthMm:optional(v)})}/>
          <Mm id="offset" label="جابجایی افقی (+ به راست)" signed value={fit.offsetMm} change={offsetMm=>patch({offsetMm})}/>
          <Mm id="depth" label="عمق · خالی برای تمام عمق" optional value={fit.depthMm} change={v=>patch({depthMm:optional(v)})}/>
          <Mm id="front" label="عقب‌نشینی از جلو" value={fit.frontGapMm} change={frontGapMm=>patch({frontGapMm})}/>
          <Mm id="level" label="ارتفاع زیر طبقه از زمین" optional value={fit.elevationMm} change={v=>patch({elevationMm:optional(v)})}/>
          {selected && <div className="self-end text-xs leading-6 text-teal-200" data-testid="inside-result">
            <bdi>{selected.dimsMm.widthMm} × {selected.dimsMm.heightMm} mm</bdi>
            <div>ارتفاع زیر طبقه <bdi>{+(selected.localTransformMm.yMm-selected.dimsMm.thicknessMm/2).toFixed(3)} mm</bdi></div>
          </div>}
        </div>
        {selected && <svg className="h-14 w-full rounded bg-slate-950" viewBox={[-length/2,0,length,90].join(' ')} aria-label="محل طبقه از روبه‌رو">
          <rect x={area.left} y={8} width={area.width} height={74} fill="#213447"/>
          <rect x={selected.localTransformMm.xMm-selected.dimsMm.widthMm/2} width={selected.dimsMm.widthMm} y={35} height={20} fill="#5eead4"/>
        </svg>}
      </> : <>
        {mode!=='open' && <label className="grid gap-1 text-xs">{mode==='drawers'?'تعداد کشو':'تعداد لنگه درب'}
          <select className={field} data-testid="inside-count" value={form.count} onChange={e=>set({...form,count:Number(e.target.value)})}>
            {Array.from({length:mode==='drawers'?6:4},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
          </select>
        </label>}
        {mode==='door' && doorSpace && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" data-testid="door-in-gap" checked={!!form.doorOpening}
            onChange={e=>set({...form,doorOpening:e.target.checked?doorSpace:undefined})}/>
          درب فقط برای همین فضای بین طبقات
        </label>}
        {mode==='door' && form.doorOpening ? <p className="text-xs leading-6 text-teal-200" data-testid="door-fit">
          ارتفاع درب <bdi>{selected?.dimsMm.heightMm} mm</bdi> · با تغییر ارتفاع طبقه، درب هم تنظیم می‌شود.
          {bay.kind==='door' && ' نمای قبلی همین دهانه به‌روزرسانی می‌شود.'}
        </p> : inset ? <p className="text-xs leading-6 text-teal-200" data-testid="space-fit">
          یونیت مستقل داخل فضای انتخاب‌شده · عرض، ارتفاع و عمق <bdi>{inset.width} × {inset.height} × {inset.depth} mm</bdi>
        </p> : <p className="text-xs leading-6 text-sky-200">{mode==='cabinet'?
          'یک کمد در سمت راست این دهانه ساخته می‌شود. عرض داخلی بین دهانه‌ها به طور مساوی تقسیم می‌شود.' :
          'این تغییر روی تمام دهانه اعمال می‌شود و درب یا کشوی فعلی این دهانه را جایگزین می‌کند.'}</p>}
      </>}
      {typeof preview==='string' && <p role="alert" className="text-amber-200">{preview}</p>}
    </GuideDialog>
  </>;
}

export function SurfaceUnit({row,partKey,done}:Props) {
  const draft=useStudioStore(s=>s.draft);
  const [form,set]=React.useState<SupportedUnit>();
  const support=row.boardSupport;
  const host=support ? draft.rows.find(r=>r.studioRowId===support.rowId) : row;
  const size=host && supportSize(host,support?.partKey ?? partKey);
  const selected=row.kind==='PARAMETRIC_ASSEMBLY' ? assemblyOf(row).parts.find(p=>p.partKey===partKey) : undefined;
  if ((!size && !support) || isPartOrLayerLocked(draft,row.studioRowId,selected?.partId)) return null;
  const close=()=>set(undefined);
  const patch=(change:Partial<SupportedUnit>)=>set({...form!,...change});
  const open=()=>set({kind:'cabinet',count:1,width:Math.min(800,size?.width??0),depth:Math.min(500,size?.depth??0),
    height:400,anchor:support?.anchor??'CENTER',offsetMm:support?.offsetMm??0,frontGapMm:support?.frontGapMm??0});
  const update=(link:StudioRow['boardSupport'])=>{
    const state=useStudioStore.getState();
    if (state.draft!==draft) throw Error('بدنه تغییر کرده است.');
    const next={...row,boardSupport:link};
    if (link) validateUnit(next,draft);
    state.updateRow(row.studioRowId,()=>next);
    done?.(row.studioRowId);
    close();
  };
  return <>
    <button type="button" data-testid="unit-on-surface" className={button} onClick={open}>
      <Box size={14}/>{support?'محل نصب یونیت':'افزودن روی این سطح'}
    </button>
    {form && <GuideDialog title={support?'ویرایش محل نصب':'ساخت روی قطعه · میلی‌متر'}
      model={()=>{
        if (!size) throw Error('پایه تغییر کرده است.');
        const unit=support?{...row,boardSupport:{...support,anchor:form.anchor,
          offsetMm:form.offsetMm,frontGapMm:form.frontGapMm}}:prepareSupported(row,size.key,draft,form);
        if (support) validateUnit(unit,draft);
        return {rows:[unit]};
      }}
      close={close} apply={()=>{
        if (support) return update({...support,anchor:form.anchor,offsetMm:form.offsetMm,frontGapMm:form.frontGapMm});
        const state=useStudioStore.getState();
        if (!size || state.draft!==draft) throw Error('پایه تغییر کرده است.');
        const unit=prepareSupported(row,size.key,draft,form);
        state.addRow(unit);
        state.focusPartForEditing({rowId:unit.studioRowId,faceId:null});
        done?.(unit.studioRowId);
      }} submitLabel={support?'ثبت موقعیت':'افزودن و ویرایش یونیت'}>
      {size && <p className="text-xs text-teal-200">سطح پایه <bdi>{size.width} × {size.depth} mm</bdi></p>}
      {!support && <>
        <div className="grid grid-cols-3 gap-2">
          {(['cabinet','drawers','shelf'] as const).map((kind,i)=>
            <button key={kind} data-testid={'unit-on-'+kind} type="button" aria-pressed={form.kind===kind}
              className={pinStyle} onClick={()=>patch({kind,count:kind==='drawers'?2:1})}>
              {['کمد درب‌دار','یونیت کشو','قفسه'][i]}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Mm label="عرض" id="unit-w" value={form.width} change={width=>patch({width})}/>
          <Mm label="ارتفاع" id="unit-h" value={form.height} change={height=>patch({height})}/>
          <Mm label="عمق" id="unit-d" value={form.depth} change={depth=>patch({depth})}/>
          <Mm label={form.kind==='drawers'?'تعداد کشو':form.kind==='shelf'?'تعداد طبقه':'تعداد درب'} id="unit-count"
            value={form.count} change={count=>patch({count})}/>
        </div>
      </>}
      <EdgeChoice label="تراز روی پایه" value={form.anchor} change={anchor=>patch({anchor})}/>
      <div className="grid grid-cols-2 gap-3">
        <Mm signed id="unit-x" label="جابجایی (+ به راست)" value={form.offsetMm} change={offsetMm=>patch({offsetMm})}/>
        <Mm id="unit-z" label="فاصله از جلو" value={form.frontGapMm} change={frontGapMm=>patch({frontGapMm})}/>
      </div>
      {support && <button type="button" data-testid="unit-unlink" className="text-xs text-rose-200" onClick={()=>update(undefined)}>جدا کردن از پایه</button>}
    </GuideDialog>}
  </>;
}
