'use client';

import * as React from 'react';
import { Box, X } from 'lucide-react';
import { createRowId } from './shorthand-parser';
import { useStudioStore } from './studio-store';
import { makeBody } from './guided-design';

export function GuidedDesign() {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const defaults = useStudioStore(s => s.draft.projectDefaults);
  const [body, setBody] = React.useState({width:1800,height:900,depth:600});
  const [error, setError] = React.useState('');
  const thickness = defaults.thicknessMm ?? 16;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const spec = makeBody({...body, thickness, materialId: defaults.materialId, materialType: defaults.materialType});
      const store = useStudioStore.getState();
      store.addRow({studioRowId:createRowId('bar'),kind:'PARAMETRIC_ASSEMBLY',quantity:1,
        label:spec.partName, spec: {...spec}});
      store.setActiveViewport('3D');
      dialog.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'اندازه‌ها را بررسی کنید.');
    }
  }

  return <>
    <button type="button" data-testid="guided-design" onClick={() => dialog.current?.showModal()}
      className="inline-flex items-center gap-2 rounded-md bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500">
      <Box size={17}/> ساخت کافی‌بار از صفر
    </button>
    <dialog ref={dialog} dir="rtl" aria-label="ساخت گام‌به‌گام"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,600px)] overflow-y-auto rounded-xl border border-slate-600 bg-[#20242a] text-right text-sm text-slate-100 shadow-2xl backdrop:bg-black/65"
      onKeyDown={e=>e.stopPropagation()}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">اندازهٔ بدنه را وارد کن</h2>
          <button type="button" className="rounded p-2 hover:bg-slate-700" aria-label="بستن" onClick={()=>dialog.current?.close()}><X size={18}/></button>
        </div>
        <p className="text-xs text-slate-300">همهٔ اندازه‌ها به میلی‌متر است. ضخامت ورق پروژه {thickness} میلی‌متر است.</p>
        <div className="grid grid-cols-3 gap-3">
          {(['width','height','depth'] as const).map((key,i)=><label key={key} className="grid gap-1.5">
            {['عرض','ارتفاع','عمق'][i]}
            <input type="number" required min={2*thickness+1} step="any" dir="ltr"
              className="w-full rounded-md border border-slate-600 bg-[#12161c] px-2 py-2 focus:border-sky-400"
              value={body[key] || ''} onChange={e=>setBody({...body,[key]:Number(e.target.value)})}/>
          </label>)}
        </div>
        <p className="text-xs text-slate-300">دو پهلو، کف و سقف با هم ساخته می‌شوند.</p>
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        <button className="w-full rounded-md bg-sky-600 p-2.5 font-semibold hover:bg-sky-500" data-testid="guided-apply">ساخت و نمایش سه‌بعدی</button>
      </form>
    </dialog>
  </>;
}
