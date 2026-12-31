'use client';

import * as React from 'react';
import { boardMateSchema, type StudioRow } from '@warehouse-os/wood-engine';
import { type Edge, type VerticalEdge, widthPin } from './edge-resize';

export const pinStyle = 'min-h-8 rounded border border-slate-600 px-1 text-xs hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-800 aria-pressed:text-white';

export function EdgeChoice({value,change,label='لبهٔ ثابت عرض'}:{
  value:Edge; change:(v:Edge)=>void; label?:string;
}) {
  return <div className="grid gap-1.5 text-xs" role="group" aria-label={label}>
    <span className="text-slate-300">{label}</span>
    <div dir="ltr" className="grid grid-cols-3 gap-1">
      {(['LEFT','CENTER','RIGHT'] as const).map((side,i)=>
        <button type="button" key={side} data-testid={'pin-'+side} className={pinStyle} aria-pressed={side===value}
          onClick={()=>change(side)}>{['چپ','وسط','راست'][i]}</button>)}
    </div>
  </div>;
}

export function useResizePins(row?:StudioRow) {
  const [choice,set] = React.useState<{id:string;pin:Edge;vertical:VerticalEdge}>();
  const mate = boardMateSchema.safeParse(row?.spec.boardMate).data;
  const id = JSON.stringify([row?.studioRowId,mate?.hostId,mate?.face]);
  const pin = choice?.id===id ? choice.pin : row ? widthPin(row) : 'LEFT';
  const heightPin = row?.spec.boardHeightAnchor;
  const vertical = choice?.id===id ? choice.vertical :
    heightPin==='BOTTOM' || heightPin==='CENTER' ? heightPin : 'TOP';
  const controls = <div className="grid gap-2 rounded-md border border-slate-600 bg-[#112530] p-2">
    <EdgeChoice value={pin} change={value=>set({id,pin:value,vertical})}/>
    <label className="flex items-center justify-between gap-2 text-xs">لبهٔ ثابت دوم
      <select className="rounded border border-slate-600 bg-slate-900 p-1" data-testid="pin-height"
        value={vertical} onChange={e=>set({id,pin,vertical:e.target.value as VerticalEdge})}>
        <option value="TOP">بالا</option><option value="CENTER">وسط</option><option value="BOTTOM">پایین</option>
      </select>
    </label>
    <span className="text-[11px] leading-4 text-teal-200">{pin==='LEFT' ? 'عرض از راست تغییر می‌کند.' :
      pin==='RIGHT' ? 'عرض از چپ تغییر می‌کند.' : 'عرض از دو طرف تغییر می‌کند.'}
      {mate && ' فاصله از پایه با این انتخاب تنظیم می‌شود.'}</span>
  </div>;
  return {pin,vertical,controls};
}
