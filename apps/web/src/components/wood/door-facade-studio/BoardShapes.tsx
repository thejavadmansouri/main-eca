'use client';

import * as React from 'react';
import { Circle, RectangleHorizontal, Square, Triangle, Diamond, Hexagon, Spline, Plus, Scissors } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { boardRegion, regionPath, sketchPanel } from './panel-boolean';
import { centerOf, panelBox, type Point } from './panel-layout';
import { distance, shapeNames, sketchOutline, suggestSketch, type ShapeKind } from './board-sketch';
import { PreviewBar, sidebarStyle, usePreviewHistory } from './BoardControls';
import { ignoreStudioKey } from './use-row-editing';

const kinds = Object.keys(shapeNames) as ShapeKind[];
const icons = {circle:Circle,ellipse:Circle,rectangle:RectangleHorizontal,square:Square,triangle:Triangle,polygon:Hexagon,diamond:Diamond,smart:Spline};
const button = 'flex min-h-8 items-center justify-center gap-1 rounded-md border border-[#3a5261] px-1.5 py-1 hover:bg-white/10 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 aria-pressed:text-teal-100 disabled:opacity-40';
const input = 'h-8 w-20 rounded border border-slate-600 bg-[#0e1c25] px-2 text-center';
const path = (points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');

export function ShapeTools({active,choose,compact}:{compact?:boolean; active?: ShapeKind; choose:(kind:ShapeKind)=>void}) {
  const quick = !active;
  return <div className={quick ? "col-span-2 grid grid-cols-4 gap-1" + (compact ? " max-sm:grid-cols-8" : "") : "grid grid-cols-2 gap-1.5 max-sm:grid-cols-3"}>
    {kinds.map(k => {
      if (quick && k === "rectangle") return null;
      const Icon = k === "semicircle" ? null : icons[k];
      return <button key={k} type="button" title={shapeNames[k]} aria-label={shapeNames[k]}
        aria-pressed={quick ? undefined : active === k} data-testid={(quick ? "quick-" : "shape-")+k}
        className={quick ? "flex min-h-11 flex-col items-center justify-center gap-1 rounded text-[10px] text-slate-200 hover:bg-white/10 max-sm:min-h-9 max-sm:flex-row"
          : button + (k==="smart" ? " sm:col-span-2 max-sm:text-[10px]" : "")}
        onClick={()=>choose(k)}>
        {Icon ? <Icon size={16} className={k==="ellipse" ? "scale-y-65" : ""}/> :
          <svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 12a7 7 0 0 1 14 0Z" stroke="currentColor" fill="none"/></svg>}
        <span className={compact ? "max-sm:sr-only" : undefined}>{quick && k==="smart" ? "هوشمند" : shapeNames[k]}</span>
      </button>;
    })}
  </div>;
}

export function BoardShapes({initialKind,rows,host,viewBox,finish,close}:{
  initialKind:ShapeKind;
  rows: StudioRow[]; host?: StudioRow; viewBox:string;
  finish:(row:StudioRow,combine:boolean)=>void; close:()=>void;
}) {
  const svg = React.useRef<SVGSVGElement>(null);
  const history = usePreviewHistory({
    kind:initialKind, sides:'6', points:[] as Point[], choice:'',
  });
  const {kind,sides,points,choice}=history.state;
  const {update}=history;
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
    if (kind===next) return;
    gesture.current=null; setDrag(null); setHover(null);
    update({kind:next,points:[],choice:''});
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
      if (!cmd && ['Backspace','Delete'].includes(e.key)) {
        e.preventDefault(); update({points:smart?points.slice(0,-1):[],choice:''});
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
      if (points.length>=3 && distance(points[0]!,p)<10*unit) {update({choice:'close'});return;}
      if (points.length>=128 || points.some(q=>distance(q,p)<1)) return;
      update({points:[...points,p],choice:''});setHover(null);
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
    if (distance(g.start,end)>=1) {update({points:[g.start,end]});}
  }
  const hint = smart ? 'گوشه‌ها را به‌ترتیب بزنید' : radial ? 'از مرکز به لبه بکشید' : 'از یک گوشه به گوشهٔ مقابل بکشید';
  const action = <div className="flex gap-1">
    {host && <button type="button" data-testid="shape-combine" disabled={!candidate}
      className="flex items-center gap-1 rounded-lg bg-teal-300 p-2 font-bold text-slate-950 disabled:opacity-40"
      onClick={()=>candidate && finish(candidate,true)}><Scissors size={15}/>برش و ترکیب</button>}
    <button type="button" data-testid="shape-add" disabled={!candidate}
      className={button+(host?'':' bg-teal-800')} onClick={()=>candidate && finish(candidate,false)}><Plus size={15}/>افزودن قطعه</button>

  </div>;
  return <><PreviewBar title={smart?'تکمیل هوشمند':'رسم شکل'} history={history} close={close}>{action}</PreviewBar>
  <div data-testid="board-shapes" className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
    <aside className={sidebarStyle}>
      <ShapeTools active={kind} choose={reset}/>
      {kind==='polygon' && <label className="flex items-center justify-between">تعداد ضلع
        <input type="number" min="3" max="32" dir="ltr" className={input} value={sides}
          onChange={e=>update({sides:e.target.value},'sides')} data-testid="shape-sides"/></label>}
      {smart && <div className="grid gap-1.5" aria-live="polite">
        {points.length===128 && <span className="text-amber-200">حداکثر ۱۲۸ رأس</span>}
        <span>{points.length} رأس · {Math.max(0,points.length-1)} ضلع رسم‌شده</span>
        {options.length>0 && <strong className="text-teal-200">پیشنهاد تکمیل</strong>}
        {options.map(o=><button type="button" key={o.id} className={button+' justify-between'} data-testid={'suggest-'+o.id}
          aria-pressed={suggestion===o} onClick={()=>update({choice:o.id})}>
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
            if (Number.isFinite(diameter) && diameter>=1) update({points:[a,{x:a.x+diameter/2,y:a.y}]});
            else e.currentTarget.value=String(distance(a,b)*2);
          }}/></label>}
      {host && points.length>0 && <button type="button" className={button} data-testid="shape-center"
        disabled={!size} onClick={()=>{
          if (!size) return;
          const target=centerOf(panelBox(host)!), source=centerOf(size);
          update({points:points.map(p=>({x:p.x+target.x-source.x,y:p.y+target.y-source.y}))});
        }}>هم‌مرکز با قطعه</button>}
      {size && <div dir="ltr" className="text-center text-teal-200">{size.widthMm} × {size.heightMm} mm</div>}
      {!candidate && !drag && points.length>=(smart?3:2) && <span role="alert" className="text-amber-200">ابعاد و تقاطع ضلع‌ها را بررسی کنید.</span>}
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
  </div></>;
}
