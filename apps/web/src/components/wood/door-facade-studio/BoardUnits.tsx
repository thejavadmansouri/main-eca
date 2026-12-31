'use client';

import * as React from 'react';
import { Columns3, Plus, X } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { GuideDialog, field } from './DesignControls';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { readLayout, rebuildLayout, validateUnit, type Bay, type Layout } from './board-units';

export function NumberChoice({ id, label, value, min = 0, max, change }: {
  id: string; label: string; value: number; min?: number; max: number; change: (n:number) => void;
}) {
  return <label className="grid min-w-0 gap-1 text-xs">{label}
    <select data-testid={id} className={field} value={value} onChange={e=>change(Number(e.target.value))}>
      {Array.from({length:max-min+1},(_,i)=>i+min).map(n=>
        <option key={n} value={n}>{n ? n.toLocaleString('fa-IR') : 'بدون'}</option>)}
    </select>
  </label>;
}

export function BoardUnits({ row, className }: { row: StudioRow; className: string }) {
  const draft = useStudioStore(s => s.draft);
  const [layout, setLayout] = React.useState<Layout>();
  const initial = React.useMemo(() => readLayout(row), [row]);
  const preview = React.useMemo(() => {
    if (!layout) return;
    try { return rebuildLayout(row, draft, layout); }
    catch (err) { return err instanceof Error ? err.message : 'ابعاد واحدها را بررسی کنید.'; }
  }, [row, draft, layout]);
  if (!initial) return null;
  const trigger = <button type="button" data-testid="body-units" className={className}
    disabled={isPartOrLayerLocked(draft,row.studioRowId)} onClick={() => setLayout(initial)}>
    <Columns3 size={15}/>یونیت، کشو و طبقه
  </button>;
  if (!layout) return trigger;
  const { bays } = layout;
  const patch = (idx: number, props: Partial<Bay>) =>
    setLayout({ ...layout, bays: bays.map((bay,i) => idx === i ? { ...bay, ...props } : bay) });
  const canRack = initial.rack || (row.spec.parts as {partKey:string}[]).some(p=>p.partKey === 'shelf-display');
  return <>{trigger}
    <GuideDialog title="چیدمان داخلی" submitLabel="اعمال چیدمان" close={()=>setLayout(undefined)}
      model={()=>{
        if (!preview || typeof preview==='string') throw Error(preview||'چیدمان قابل ساخت نیست.');
        return {rows:[{...row,spec:{...preview.spec}}]};
      }}
      apply={() => {
        if (!preview || typeof preview === 'string') throw Error('چیدمان قابل ساخت نیست.');
        const state = useStudioStore.getState();
        if (state.draft !== draft || isPartOrLayerLocked(draft,row.studioRowId)) throw Error('بدنه تغییر کرده یا قفل است.');
        validateUnit({ ...row, spec: { ...preview.spec } },draft);
        state.updateParametricAssembly(row.studioRowId,()=>preview.spec);
        if (useStudioStore.getState().draft === draft) throw Error('قفل قطعه یا لایه را بررسی کنید.');
        state.focusPartForEditing({rowId:row.studioRowId,faceId:null});
      }}>
      <div className="grid gap-1 rounded-lg bg-[#0e1c25] p-3" dir="ltr"
        style={{gridTemplateColumns:'repeat('+bays.length+',minmax(0,1fr))'}}>
        {bays.map((b,i) => {
          const n = b.kind==='drawers' ? b.count : b.kind==='door' ? b.count : b.shelves+1;
          return <div key={b.id} className="grid gap-1">
            <div className={'flex h-24 gap-0.5 ' + (b.kind==='door'?'':'flex-col')}>
              {Array.from({length:n},(_,j)=><div key={j}
                className={'grid flex-1 place-items-center rounded-sm border border-teal-300/70 ' +
                  (b.kind==='open'?'':'bg-teal-800/60')}>
                {b.kind==='drawers' && <span className="h-0.5 w-1/4 bg-teal-200"/>}
                {b.kind==='door' && <span className="h-1/4 w-0.5 bg-teal-200"/>}
              </div>)}
            </div>
            <span className="text-center text-xs text-teal-200">{i+1}</span>
          </div>;
        })}
      </div>
      {typeof preview === 'string' ? <p role="alert" className="text-amber-200">{preview}</p> :
        preview && <div className="flex justify-between text-xs text-teal-200" data-testid="bay-size">
          <span>عرض و ارتفاع مفید هر دهانه</span>
          <span dir="ltr">{+preview.widthMm.toFixed(3)} × {+preview.heightMm.toFixed(3)} mm</span>
        </div>}
      {bays.map((b,i)=><fieldset key={b.id} className="grid grid-cols-3 items-end gap-2 border-t border-slate-600 pt-2">
        <legend className="px-1 text-xs text-slate-300">دهانه {i+1} از چپ</legend>
        <label className="grid min-w-0 gap-1 text-xs">نوع
          <select className={field} value={b.kind} data-testid={'bay-kind-'+i} onChange={e=>{
            const kind = e.target.value as Bay['kind'];
            patch(i,{kind,count:kind==='drawers'?3:1,shelves:kind==='open'?1:0});
          }}>
            <option value="door">درب</option><option value="drawers">کشو</option><option value="open">باز</option>
          </select>
        </label>
        {b.kind !== 'open' && <NumberChoice id={'bay-count-'+i} label={b.kind==='door'?'تعداد درب':'تعداد کشو'}
          min={1} max={b.kind==='door'?4:6} value={b.count} change={count=>patch(i,{count})}/>}
        {b.kind !== 'drawers' && <NumberChoice id={'bay-shelves-'+i} label="طبقه داخلی" max={8}
          value={b.shelves} change={shelves=>patch(i,{shelves})}/>}
      </fieldset>)}
      <div className="flex flex-wrap justify-between gap-3 text-xs">
        {bays.length<4 && <button type="button" className="flex gap-1 text-teal-200" data-testid="bay-add"
          onClick={()=>{
            let n=2;
            while(bays.some(b=>b.id==='base-'+n)) n++;
            setLayout({...layout,bays:[...bays,{id:'base-'+n,kind:'open',count:1,shelves:1}]});
          }}><Plus size={15}/>افزودن دهانه</button>}
        {bays.length>1 && <button type="button" className="flex gap-1 text-rose-200" data-testid="bay-remove"
          onClick={()=>setLayout({...layout,bays:bays.slice(0,-1)})}><X size={15}/>حذف دهانه آخر</button>}
      </div>
      {canRack && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={layout.rack} data-testid="bay-rack"
          onChange={e=>setLayout({...layout,rack:e.target.checked})}/>جاگیلاسی زیر طبقه بالا
      </label>}
    </GuideDialog>
  </>;
}
