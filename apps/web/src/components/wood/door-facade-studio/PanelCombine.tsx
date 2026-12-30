'use client';

import * as React from 'react';
import { RotationField, RotationHandle } from './PanelRotation';
import { panelAngle } from './panel-layout';
import { combinePanels, modes, boardRegion, regionPath, type CombineMode } from './panel-boolean';
import { panelBox, type Point } from './panel-layout';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';
import { ignoreStudioKey } from './use-row-editing';
import type { StudioRow } from '@warehouse-os/wood-engine';

export interface PairSelection {
  base: StudioRow;
  other: StudioRow;
  copied?: boolean;
}

const btn = 'rounded-md border border-[#3a5261] px-2 py-2 text-xs text-slate-100 hover:bg-white/10 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 aria-pressed:text-teal-100 disabled:opacity-50';

export function PanelCombine({ pair, close, viewBox, fit }: {
  pair: PairSelection; close: () => void; viewBox: string; fit: (other: StudioRow) => void;
}) {
  const draft = useStudioStore(s => s.draft);
  const { base:a } = pair;
  const [b, setB] = React.useState(pair.other);
  const [rotation,setRotation] = React.useState(() => panelAngle(pair.other));
  const [turn,setTurn] = React.useState<number | null>(null);
  const angle = turn ?? rotation;
  const [mode, setMode] = React.useState<CombineMode>('difference');
  const [depth, setDepth] = React.useState('6');
  const [offset, setOffset] = React.useState({x:0,y:0});
  const [notice, setNotice] = React.useState('');
  const gesture = React.useRef<{ id:number; from: Point; origin: Point } | null>(null);
  const svg = React.useRef<SVGSVGElement>(null);
  const first = panelBox(a)!;
  const second = panelBox(b)!;
  const left = boardRegion(a);
  const moved = {...second, x:second.x+offset.x, y:second.y+offset.y};
  const right = boardRegion(b,moved,angle);
  const result = React.useMemo(() => combinePanels(draft,a,b,mode,offset,Number(depth),angle),[draft,a,b,mode,offset,depth,angle]);
  const locked = isPartOrLayerLocked(draft,a.studioRowId) || (!pair.copied && isPartOrLayerLocked(draft,b.studioRowId));
  const error = locked ? 'قطعه قفل است.' : result.error ?? notice;
  const label = (r: StudioRow) => (r.label || 'قطعه ' + (draft.rows.indexOf(r)+1)) + ' · ' + r.spec.widthMm + ' × ' + r.spec.heightMm;
  function apply() {
    if (error || turn !== null || gesture.current || !result.rows.length) return;
    const store = useStudioStore.getState();
    if (store.replaceBoardPanels(pair.copied ? [a] : [a,b],result.rows)) close();
    else setNotice('قطعه تغییر کرد. دوباره انتخاب کنید.');
  }
  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (ignoreStudioKey(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); close(); return; }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); apply(); }
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        setOffset(p=>({x:p.x + (e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),
          y:p.y + (e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)}));
      }
    }
    window.addEventListener('keydown',key);
    return () => window.removeEventListener('keydown',key);
  });
  const point = (e:React.PointerEvent) => new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  const pos = (axis:'x'|'y', name:string) => <label className="flex items-center justify-between gap-1">
    {name}
    <input type="number" className="h-8 w-20 rounded border border-slate-600 bg-[#0e1c25] px-2" dir="ltr"
      step="any" defaultValue={offset[axis]} ref={input=>{
        if (input && input !== document.activeElement) input.value = String(offset[axis]);
      }} onChange={e => {
        const n = e.currentTarget.valueAsNumber;
        if (Number.isFinite(n)) setOffset({...offset,[axis]:n});
      }} onBlur={e => {e.currentTarget.value = String(offset[axis]);}}/>
  </label>;
  return <div className="flex min-h-0 flex-1 max-sm:flex-col-reverse" data-testid="board-combine">
    <aside className="flex min-h-0 shrink-0 flex-col gap-3 overflow-auto border-l border-sidebar-border bg-sidebar p-3 text-xs [--sidebar:#142430] [--sidebar-border:#304550] [color-scheme:dark] max-sm:max-h-[42%] sm:w-60">
      <strong className="text-sm">ترکیب قطعات</strong>
      <div className="truncate text-sky-200">A · {label(a)}</div>
      <label className="flex items-center gap-2 text-amber-200">B
        {pair.copied ? <span>{b.label || 'کپی'} · {second.widthMm} × {second.heightMm}</span> :
          <select aria-label="قطعه دوم" className="min-w-0 flex-1 rounded border border-slate-600 bg-[#0e1c25] p-2"
            value={b.studioRowId} onChange={e=>{
              const next = draft.rows.find(r=>r.studioRowId===e.target.value);
              if (next) {setB(next);setRotation(panelAngle(next));setTurn(null);setOffset({x:0,y:0});}
            }}>
            {draft.rows.filter(r=>r!==a).map(r=><option value={r.studioRowId} key={r.studioRowId}>{label(r)}</option>)}
          </select>}
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(modes) as CombineMode[]).map(m=><button type="button" className={btn} data-testid={'combine-'+m}
          dir="auto" title={m==='difference'?'کم کردن B از A':m==='reverse'?'کم کردن A از B':modes[m]} key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{modes[m]}</button>)}
      </div>
      {mode==='pocket' && <label className="flex items-center justify-between">عمق (mm)
        <input className="w-20 rounded border border-slate-600 bg-[#0e1c25] p-2" dir="ltr" min={0.1} step="any" type="number"
          value={depth} onChange={e=>setDepth(e.target.value)}/></label>}
      {!locked && <RotationField angle={angle} change={setRotation}/>}
      <button type="button" className={btn} data-testid="combine-center" onClick={()=>setOffset({
        x:first.x-second.x+(first.widthMm-second.widthMm)/2,y:first.y-second.y+(first.heightMm-second.heightMm)/2,
      })}>هم‌مرکز</button>
      <details className="space-y-2"><summary className="cursor-pointer">جابجایی B (mm)</summary>
        {pos('x','افقی')}{pos('y','عمودی')}
      </details>
      {error ? <div role="alert" className="text-amber-200">{error}</div> :
        <div role="status" className="text-teal-200">{result.rows.length} قطعه در نتیجه</div>}
      <div className="flex gap-2">
        <button type="button" className="flex-1 rounded bg-teal-300 p-2 font-bold text-slate-950 disabled:opacity-40"
          data-testid="combine-apply" disabled={!!error} onClick={apply}>اعمال</button>
        <button type="button" className={btn} onClick={close}>انصراف</button>
      </div>
    </aside>
    <div className="relative min-h-0 min-w-0 flex-1 bg-[#0d1922]">
      <svg ref={svg} tabIndex={0} viewBox={viewBox} className="h-full w-full touch-none select-none"
        onPointerMove={e=>{
          const g=gesture.current;
          if (!g || g.id!==e.pointerId) return;
          const p=point(e);
          setOffset({x:g.origin.x+Math.round(p.x-g.from.x),y:g.origin.y+Math.round(p.y-g.from.y)});
        }} onLostPointerCapture={()=>{gesture.current=null;}}>
        <path d={regionPath(left)} fill="#3599d2" fillOpacity=".22" fillRule="evenodd" stroke="#7dd3fc" strokeWidth={2} vectorEffect="non-scaling-stroke"/>
        {result.rows.map(r=><path key={r.studioRowId} d={regionPath(boardRegion(r))} fill="#28b89d" fillOpacity=".64"
          fillRule="evenodd" stroke="#5eead4" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none"/>)}
        <path data-testid="combine-drag" d={regionPath(right)} fill="#fbbf24" fillRule="evenodd" fillOpacity={mode==='pocket' && !error ? '.5':'.09'}
          stroke="#fbbf24" strokeDasharray="7 4" strokeWidth={2} vectorEffect="non-scaling-stroke" cursor="move"
          onPointerDown={e=>{
            if (e.button || gesture.current) return;
            svg.current!.focus();
            svg.current!.setPointerCapture(e.pointerId);
            gesture.current={id:e.pointerId,from:point(e),origin:offset};
          }}/>
        {!locked && <RotationHandle key={b.studioRowId} box={moved} angle={angle} preview={setTurn} change={setRotation}/>}
      </svg>
      <div className="absolute inset-x-3 top-2 flex items-center justify-between text-xs">
        <span className="pointer-events-none text-teal-200">پیش‌نمایش · {modes[mode]}</span>
        <button className={btn} type="button" onClick={()=>fit({...b,spec:{...b.spec,boardRotationDeg:angle,boardOriginMm:{x:moved.x,y:moved.y}}})}>نمایش همه</button>
      </div>
    </div>
  </div>;
}
