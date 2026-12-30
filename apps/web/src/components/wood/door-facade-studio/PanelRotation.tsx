'use client';

import * as React from 'react';
import { RotateCw, RotateCcw } from 'lucide-react';
import { centerOf, wrapDegrees, type PanelBox } from './panel-layout';

interface RotationProps {
  angle: number;
  change: (angle: number) => void;
}

export function RotationField({angle, change}: RotationProps) {
  return <div className="flex items-center justify-between gap-1">
    <label className="flex flex-1 items-center justify-between gap-1">
      زاویه (°)
      <input data-testid="rotation-angle" type="number" dir="ltr" step="any" key={angle}
        className="h-8 w-16 rounded border border-slate-600 bg-[#0e1c25] px-1 text-center text-slate-100"
        defaultValue={angle} onFocus={e => e.currentTarget.select()}
        onKeyDown={e => {
          if (e.key !== 'Escape' && e.key !== 'Enter') return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') e.currentTarget.value = String(angle);
          e.currentTarget.blur();
        }}
        onBlur={e => {
          const n = e.currentTarget.valueAsNumber;
          const value = Number.isFinite(n) ? wrapDegrees(n) : angle;
          e.currentTarget.value = String(value);
          if (value !== angle) change(value);
        }}/>
    </label>
    <button type="button" title="چرخش ۹۰ درجه" aria-label="چرخش ۹۰ درجه" data-testid="rotate-quarter"
      className="rounded p-1.5 hover:bg-white/10" onClick={()=>change(wrapDegrees(angle+90))}><RotateCw size={15}/></button>
    <button type="button" title="بازنشانی زاویه" aria-label="بازنشانی زاویه" data-testid="rotate-reset"
      className="rounded p-1.5 hover:bg-white/10 disabled:opacity-40" disabled={!angle}
      onClick={()=>change(0)}><RotateCcw size={15}/></button>
  </div>;
}

export function RotationHandle({box,angle,change,preview}: RotationProps & {
  box: PanelBox; preview: (angle: number | null) => void;
}) {
  const {x,y} = centerOf(box);
  const handle = React.useRef<SVGGElement>(null);
  const [unit,setUnit] = React.useState(1);
  const drag = React.useRef<{id:number; offset:number} | null>(null);
  React.useLayoutEffect(() => {
    const svg = handle.current!.ownerSVGElement!;
    const measure = () => setUnit(1/(svg.getScreenCTM()?.a || 1));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    const mutation = new MutationObserver(measure);
    mutation.observe(svg,{attributes:true,attributeFilter:['viewBox']});
    return () => {observer.disconnect(); mutation.disconnect();};
  },[]);
  function cancel() {
    if (!drag.current) return;
    drag.current = null;
    preview(null);
  }
  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!drag.current) return;
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ')) cancel();
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancel);
    return () => {
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancel);
    };
  });
  const direction = (e: React.PointerEvent<SVGGElement>) => {
    const svg = e.currentTarget.ownerSVGElement!;
    const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    return Math.atan2(p.y-y,p.x-x)*180/Math.PI;
  };
  function update(e:React.PointerEvent<SVGGElement>, done=false) {
    if (drag.current?.id !== e.pointerId) return;
    const raw = direction(e) + drag.current.offset;
    const next = wrapDegrees(e.shiftKey ? Math.round(raw/15)*15 : Math.round(raw*10)/10);
    if (!done) return preview(next);
    drag.current = null;
    preview(null);
    change(next);
  }
  return <g ref={handle} transform={'rotate('+angle+' '+x+' '+y+') translate('+x+' '+box.y+') scale('+unit+')'}>
    <path d="M0 0V-23" stroke="#83e8df" strokeWidth="1.5" pointerEvents="none"/>
    <g transform="translate(0 -32)" data-testid="rotate-handle" cursor="grab"
      onPointerDown={e=>{
        if (drag.current || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.ownerSVGElement!.focus({preventScroll:true});
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {id:e.pointerId,offset:angle-direction(e)};
      }}
      onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)}
      onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <title>چرخش آزاد · Shift برای گام ۱۵ درجه</title>
      <circle r="15" fill="transparent"/>
      <circle r="10" fill="#103842" stroke="#80f5e2" strokeWidth="1.5"/>
      <path d="M5 0a5 5 0 1 1-1.4-3.5M4-6.5v4H0" stroke="#a3fff0" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
    </g>
  </g>;
}
