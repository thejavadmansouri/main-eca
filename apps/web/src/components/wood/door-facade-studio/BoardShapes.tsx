'use client';

import * as React from 'react';
import { Circle, RectangleHorizontal, Square, Triangle, Diamond, Hexagon, Spline, Undo2, Redo2 } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { boardRegion, regionPath, sketchPanel } from './panel-boolean';
import { centerOf, panelBox, type Point } from './panel-layout';
import { distance, shapeNames, sketchOutline, suggestSketch, type ShapeKind } from './board-sketch';
import { ignoreStudioKey } from './use-row-editing';

const kinds = Object.keys(shapeNames) as ShapeKind[];
const icons = {circle:Circle,ellipse:Circle,rectangle:RectangleHorizontal,square:Square,triangle:Triangle,polygon:Hexagon,diamond:Diamond,smart:Spline};
const button = 'flex min-h-8 items-center justify-center gap-1 rounded-md border border-[#3a5261] px-1.5 py-1 hover:bg-white/10 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 aria-pressed:text-teal-100 disabled:opacity-40';
const input = 'h-8 w-20 rounded border border-slate-600 bg-[#0e1c25] px-2 text-center';
const path = (points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');

export function BoardShapes({rows,host,viewBox,finish,close}:{
  rows: StudioRow[]; host?: StudioRow; viewBox:string;
  finish:(row:StudioRow,combine:boolean)=>void; close:()=>void;
}) {
  const svg = React.useRef<SVGSVGElement>(null);
  const [kind,setKind] = React.useState<ShapeKind>('circle');
  const [sides,setSides] = React.useState('6');
  const [points,setPoints] = React.useState<Point[]>([]);
  const [redo,setRedo] = React.useState<Point[]>([]);
  const [choice,setChoice] = React.useState('');
  const [hover,setHover] = React.useState<Point|null>(null);
  const [unit,setUnit] = React.useState(1);
  const gesture = React.useRef<{id:number;start:Point}|null>(null);
  const [drag,setDrag] = React.useState<Point[]|null>(null);
  const smart = kind==='smart';
  const round = kind==='circle'||kind==='semicircle';
  const radial = round || kind==='polygon' || kind==='triangle';
  const current = drag ?? points;
  const [a,b] = current;
  const options = React.useMemo(()=>smart?suggestSketch(points):[],[smart,points]);
  const suggestion = options.find(o=>o.id===choice) ?? options[0];
  const outline = React.useMemo(()=>smart ? suggestion?.points ?? [] :
    a && b ? sketchOutline(kind,a,b,Number(sides)) : [],[smart,suggestion,a,b,kind,sides]);
  const label = smart ? suggestion?.name ?? shapeNames.smart : shapeNames[kind];
  const candidate = React.useMemo(()=>sketchPanel(outline,label,host),[outline,label,host]);
  const size = candidate && panelBox(candidate);
  const canUndo = points.length>0, canRedo = redo.length>0;

  React.useLayoutEffect(()=>{
    const el = svg.current!;
    const measure = ()=>setUnit(1/(el.getScreenCTM()?.a || 1));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    el.focus({preventScroll:true});
    return ()=>observer.disconnect();
  },[]);
  function reset(next:ShapeKind) {
    gesture.current=null; setDrag(null); setKind(next); setPoints([]); setHover(null);
    setChoice(''); setRedo([]);
  }
  function history(forward:boolean) {
    if (gesture.current) {gesture.current=null;setDrag(null);return;}
    if (forward ? !canRedo : !canUndo) return;
    if (forward) {
      setPoints([...points,...redo.slice(0,smart?1:2)]);
      setRedo(redo.slice(smart?1:2));
    } else {
      setRedo([...points.slice(smart?-1:-2),...redo]);
      setPoints(points.slice(0,smart?-1:-2));
    }
    setChoice('');
  }
  React.useEffect(()=>{
    function key(e:KeyboardEvent) {
      if (e.key==='Escape') {
        e.preventDefault();
        if (gesture.current) {gesture.current=null;setDrag(null);} else close();
        return;
      }
      if (ignoreStudioKey(e)) return;
      const cmd=e.ctrlKey||e.metaKey;
      if (cmd && (e.code==='KeyZ'||e.code==='KeyY')) {
        e.preventDefault(); history(e.shiftKey||e.code==='KeyY');
      } else if (!cmd && ['Backspace','Delete'].includes(e.key)) {
        e.preventDefault(); history(false);
      } else if (e.key==='Enter' && candidate && !drag && e.target===svg.current) {
        e.preventDefault(); finish(candidate,false);
      }
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  function point(e:React.PointerEvent<SVGSVGElement>) {
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    const step=e.altKey?1:10;
    return {x:Math.round(p.x/step)*step,y:Math.round(p.y/step)*step};
  }
  function begin(e:React.PointerEvent<SVGSVGElement>) {
    if (e.button || gesture.current) return;
    e.preventDefault();
    e.currentTarget.focus({preventScroll:true});
    const p=point(e);
    if (smart) {
      if (points.length>=3 && distance(points[0]!,p)<10*unit) {setChoice('close');return;}
      if (points.length>=128 || points.some(q=>distance(q,p)<1)) return;
      setPoints([...points,p]);setChoice('');setRedo([]);setHover(null);
    } else {
      gesture.current={id:e.pointerId,start:p};
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag([p,p]);
    }
  }
  function move(e:React.PointerEvent<SVGSVGElement>,done=false) {
    const g=gesture.current;
    if (!g || g.id!==e.pointerId) {
      if (smart && !done) setHover(point(e));
      return;
    }
    const end=point(e);
    if (!done) return setDrag([g.start,end]);
    gesture.current=null; setDrag(null);
    if (distance(g.start,end)>=1) {setPoints([g.start,end]);setRedo([]);}
  }
  const hint = smart ? 'گوشه‌ها را به‌ترتیب بزنید' : radial ? 'از مرکز به لبه بکشید' : 'از یک گوشه به گوشهٔ مقابل بکشید';
  const action = <div className="grid gap-2 max-sm:grid-cols-2">
    {host && <button type="button" data-testid="shape-combine" disabled={!candidate}
      className="rounded-md bg-teal-300 max-sm:col-span-2 p-2 font-bold text-slate-950 disabled:opacity-40"
      onClick={()=>candidate && finish(candidate,true)}>برش و ترکیب با قطعه</button>}
    <button type="button" data-testid="shape-add" disabled={!candidate}
      className={button+(host?'':' bg-teal-800')} onClick={()=>candidate && finish(candidate,false)}>افزودن قطعه</button>
    <button type="button" className={button} onClick={close}>انصراف</button>
  </div>;
  return <div data-testid="board-shapes" className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
    <aside className="flex min-h-0 shrink-0 flex-col gap-3 overflow-y-auto border-l border-sidebar-border bg-sidebar p-3 text-xs text-slate-100 [--sidebar:#142430] [--sidebar-border:#304550] [color-scheme:dark] max-sm:max-h-[46%] sm:w-52">
      <div className="flex items-center gap-1"><strong className="flex-1">رسم شکل</strong>
        <button type="button" aria-label="واگرد رسم" className={button} disabled={!canUndo} onClick={()=>history(false)}><Undo2 size={15}/></button>
        <button type="button" aria-label="تکرار رسم" className={button} disabled={!canRedo} onClick={()=>history(true)}><Redo2 size={15}/></button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 max-sm:grid-cols-3">
        {kinds.map(k=>{
          const Icon=k==='semicircle'?null:icons[k];
          return <button type="button" key={k} aria-pressed={kind===k} className={button+(k==='smart'?' sm:col-span-2 max-sm:text-[10px]':'')}
            data-testid={'shape-'+k} onClick={()=>reset(k)}>
            {Icon?<Icon size={15} className={k==='ellipse'?'scale-y-65':''}/>:<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 12a7 7 0 0 1 14 0Z" stroke="currentColor" fill="none"/></svg>}
            {shapeNames[k]}
          </button>;
        })}
      </div>
      {kind==='polygon' && <label className="flex items-center justify-between">تعداد ضلع
        <input type="number" min="3" max="32" dir="ltr" className={input} value={sides}
          onChange={e=>setSides(e.target.value)} data-testid="shape-sides"/></label>}
      {smart && <div className="grid gap-1.5" aria-live="polite">
        {points.length===128 && <span className="text-amber-200">حداکثر ۱۲۸ رأس</span>}
        <span>{points.length} رأس · {Math.max(0,points.length-1)} ضلع رسم‌شده</span>
        {options.length>0 && <strong className="text-teal-200">پیشنهاد تکمیل</strong>}
        {options.map(o=><button type="button" key={o.id} className={button+' justify-between'} data-testid={'suggest-'+o.id}
          aria-pressed={suggestion===o} onClick={()=>setChoice(o.id)}>
          <span>{o.name}</span><span>{o.points.length} ضلع</span>
        </button>)}
        {suggestion && <span className="text-amber-200">{suggestion.points.length-points.length+1} ضلع تا بسته شدن</span>}
      </div>}
      {round && a && b && <label className="flex items-center justify-between">قطر (mm)
        <input type="number" min="1" step="any" dir="ltr" key={distance(a,b)} className={input}
          data-testid="shape-diameter" defaultValue={Math.round(distance(a,b)*2000)/1000}
          onKeyDown={e=>{if(e.key==='Enter') e.currentTarget.blur();}}
          onBlur={e=>{
            const diameter=e.currentTarget.valueAsNumber;
            if (Number.isFinite(diameter) && diameter>=1) setPoints([a,{x:a.x+diameter/2,y:a.y}]);
            else e.currentTarget.value=String(distance(a,b)*2);
          }}/></label>}
      {host && points.length>0 && <button type="button" className={button} data-testid="shape-center"
        disabled={!size} onClick={()=>{
          if (!size) return;
          const target=centerOf(panelBox(host)!), source=centerOf(size);
          setPoints(points.map(p=>({x:p.x+target.x-source.x,y:p.y+target.y-source.y})));
        }}>هم‌مرکز با قطعه</button>}
      {size && <div dir="ltr" className="text-center text-teal-200">{size.widthMm} × {size.heightMm} mm</div>}
      {!candidate && !drag && points.length>=(smart?3:2) && <span role="alert" className="text-amber-200">ابعاد و تقاطع ضلع‌ها را بررسی کنید.</span>}
      {action}
    </aside>
    <div className="relative min-h-0 min-w-0 flex-1 bg-[#0d1922]">
      <svg ref={svg} data-testid="shape-canvas" tabIndex={0} viewBox={viewBox} direction="ltr"
        className="h-full w-full touch-none cursor-crosshair select-none outline-none" aria-label="رسم شکل"
        onPointerDown={begin} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
        onPointerLeave={()=>setHover(null)} onLostPointerCapture={()=>{gesture.current=null;setDrag(null);}}>
        <defs><pattern id="shape-grid" patternUnits="userSpaceOnUse" width="50" height="50">
          <circle cx="25" cy="25" r={unit} fill="#334856"/>
        </pattern></defs>
        <rect x="-200%" y="-200%" width="500%" height="500%" fill="url(#shape-grid)"/>
        {[...rows.filter(r=>r!==host),...(host?[host]:[])].map(r=><path key={r.studioRowId} d={regionPath(boardRegion(r))} fillRule="evenodd"
          fill={r===host?'#155252':'#254258'} stroke={r===host?'#60e3ce':'#7898ad'} strokeWidth={unit*1.5}/>)}
        {!!outline.length && <polygon data-testid="shape-preview" points={path(outline)} fill="#fbbf242f" stroke="#fbbf24"
          strokeWidth={2} strokeDasharray={smart?'7 5':undefined} vectorEffect="non-scaling-stroke"/>}
        {smart && <polyline points={path(points)} stroke="#79ffea" strokeWidth={unit*2.5} fill="none"/>}
        {smart && hover && points.length>0 && <polyline points={path([points[points.length-1]!,hover])} stroke="#88a9c0" strokeWidth={unit} fill="none"/>}
        {(smart?points:radial&&a?[a]:[]).map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={unit*4} fill="#a7fff2" stroke="#0d1922" strokeWidth={unit}/>)}
      </svg>
      <span className="pointer-events-none absolute inset-x-2 top-2 text-center text-xs text-teal-200">{hint}</span>
    </div>
  </div>;
}
