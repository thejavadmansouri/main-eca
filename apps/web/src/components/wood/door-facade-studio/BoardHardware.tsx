'use client';

import * as React from 'react';
import { Drill } from 'lucide-react';
import { hardwareCenters, type HardwareDrilling, type StudioRow } from '@warehouse-os/wood-engine';
import { Dimension, field, GuideDialog } from './DesignControls';
import { drillingDefaults, hardwareParts, withHardware } from './board-hardware';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';

export function BoardHardware({row, selectedId}: {row: StudioRow; selectedId?: string}) {
  const [form, setForm] = React.useState<HardwareDrilling | null>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  function close() {
    setForm(null);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  const draft = useStudioStore(s => s.draft);
  const compiled = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === row.studioRowId));
  const parts = hardwareParts(row, selectedId);
  const panel = row.kind === 'FLAT_PANEL';
  if (!panel && !parts.length) return null;
  const item = compiled?.bomItems.find(p => p.partKey === (parts[0]?.partKey ?? 'panel'));
  if (!item) return null;
  const { pattern, saved, minWeb, calc } = drillingDefaults(draft,row,parts,item);
  const locked = isPartOrLayerLocked(draft,row.studioRowId) ||
    parts.some(p => isPartOrLayerLocked(draft,row.studioRowId,p.partId));
  const issue = panel && saved && compiled?.dfmIssues.find(i => i.severity === 'BLOCKED');
  const slide = pattern.kind === 'slide';
  const title = slide ? 'ریل دو پهلوی کشو' : 'گازور درب';
  const { widthMm: w, heightMm: h } = item.finishedDims;
  const centers = form ? hardwareCenters(form,w,h) : [];
  if (form?.kind === 'slide' && !form.pitchMm) centers.pop();
  const remaining = item.thicknessMm - (form?.depthMm ?? 0);
  const fmt = (n: number) => Number(n.toFixed(3)).toLocaleString('fa-IR');
  const commit = (next: HardwareDrilling | null) => {
    const store = useStudioStore.getState();
    const current = store.draft.rows.find(r=>r.studioRowId === row.studioRowId);
    if (!current || current !== row) throw Error('قطعه تغییر کرده است. دوباره انتخاب کنید.');
    const result = withHardware(store.draft, current, selectedId, next);
    store.updateRow(row.studioRowId, () => result);
  };
  return <>
    <button type="button" ref={trigger} data-testid="board-hardware" disabled={locked}
      className="col-span-full inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-teal-500/40 bg-teal-900/50 px-2 text-xs text-teal-100 hover:border-teal-300 disabled:opacity-60"
      onClick={() => setForm(pattern)}>
      <Drill size={15}/>{locked ? 'قطعه قفل است' : title}
      {saved && !locked && <span>· {slide ? '۲ × ۲' : pattern.kind === 'hinge' && fmt(pattern.count)}</span>}
    </button>
    {issue && <p role="alert" data-testid="hardware-warning" className="col-span-full text-xs leading-5 text-amber-200">{issue.message}</p>}
    {form && <GuideDialog title={title + ' (میلی‌متر)'} close={close}
      model={()=>({rows:[withHardware(draft,row,selectedId,form)],part:parts[0]?.partKey??'panel',
        view:slide?'side':'back',isolate:true})}
      apply={() => commit(form)} submitLabel={slide ? 'اعمال روی هر دو پهلو' : 'اعمال روی درب'}>
      <div className="rounded-lg border border-slate-700 bg-[#0b1923] p-2 text-xs">
        <div className="mb-2 flex justify-between gap-2">
          <span className="min-w-0 truncate" title={item.partName}>{panel ? row.label || 'پنل' : item.partName} · {slide ? 'نمای بیرونی' : 'محل سوراخ پشت از نمای رو'}</span>
          <bdi className="shrink-0" dir="ltr">{fmt(w)} × {fmt(h)} × {fmt(item.thicknessMm)}</bdi>
        </div>
        <svg className="h-36 w-full" data-testid="hardware-preview" aria-label="محل سوراخ‌ها"
          viewBox={slide ? `0 0 ${h} ${w}` : `0 0 ${w} ${h}`}>
          <rect width="100%" height="100%" fill="#1b3944" stroke="#81aaba" vectorEffect="non-scaling-stroke"/>
          {centers.map((c,i) => <circle key={i} cx={slide ? c.yMm : c.xMm} cy={slide ? w-c.xMm : h-c.yMm}
            r={form.diameterMm/2} fill="#0b1923" stroke="#5eead4" strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
        </svg>
        <div className="mt-2 flex flex-wrap justify-between gap-1 text-slate-300">
          <span>{slide ? 'از جلوی کشو' : form.kind === 'hinge' && form.side === 'top' ? 'از چپ' : 'از پایین'}</span>
          <bdi dir="ltr">{centers.map(c=>fmt(!slide && form.side === 'top' ? c.xMm : c.yMm)).join(' · ')}</bdi>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {form.kind === 'hinge' ? <>
          <label className="grid gap-1 text-xs">سمت لولا
            <select data-testid="hardware-side" className={field} value={form.side}
              onChange={e => setForm({...form,side:e.target.value as typeof form.side})}>
              <option value="left">چپ</option><option value="right">راست</option><option value="top">بالا</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs">تعداد لولا
            <select data-testid="hardware-count" className={field} value={form.count}
              onChange={e => setForm({...form,count:Number(e.target.value)})}>
              {[2,3,4,5,6,7,8].map(n=><option key={n} value={n}>{fmt(n)}</option>)}
            </select>
          </label>
        </> : <>
          <Dimension label="فاصله دو پیچ ریل" value={form.pitchMm} change={pitchMm=>setForm({...form,pitchMm})}/>
          <span className="self-center text-xs leading-5 text-amber-200">اندازه‌ها را با الگوی ریل بسنجید. مبدأ از چپ شکل است.</span>
        </>}
        <Dimension label={slide ? 'ارتفاع از کف پهلو' : 'مرکز تا لبه لولا'} value={form.edgeMm}
          change={edgeMm=>setForm({...form,edgeMm})}/>
        <Dimension label={slide ? 'پیچ اول از جلو' : 'مرکز تا دو انتها'} value={form.endMm}
          change={endMm=>setForm({...form,endMm})}/>
        <Dimension label="قطر سوراخ" value={form.diameterMm} change={diameterMm=>setForm({...form,diameterMm})}/>
        <Dimension label="عمق سوراخ" value={form.depthMm} change={depthMm=>setForm({...form,depthMm})}/>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span data-testid="hardware-web" className={remaining < minWeb ? 'text-rose-300' : 'text-teal-200'}>
          گوشت باقی‌مانده {fmt(remaining)} · حداقل {fmt(minWeb)}
        </span>
        {!slide && calc.hingeCupDepthMm > item.thicknessMm-minWeb &&
          <span className="text-amber-200">عمق پیش‌فرض {fmt(calc.hingeCupDepthMm)} است. عمق را با لولا بررسی کنید.</span>}
        {saved && <button type="button" data-testid="hardware-remove" className="rounded px-2 py-1 text-rose-300 hover:bg-white/10"
          onClick={() => { commit(null); close(); }}>حذف سوراخ‌ها</button>}
      </div>
    </GuideDialog>}
  </>;
}
