'use client';

import * as React from 'react';

type Point = { x: number; y: number };
type Props = {
  fitViewport?: boolean;
  children: React.ReactNode;
  width: number;
  height: number;
  step: number;
  cm: boolean;
  disabled: boolean;
  viewBox: string;
  scale: number;
  left: number;
  top: number;
};

export function snapAxis(value: number, max: number, step: number, radius: number) {
  const nearest = [0, max / 2, max].reduce((a, b) =>
    Math.abs(value - a) <= Math.abs(value - b) ? a : b);
  if (Math.abs(nearest - value) <= radius) return nearest;
  return Math.max(0, Math.min(max, Math.round(value / step) * step));
}

export function measure(a: Point, b: Point, cm: boolean) {
  const dx = (b.x - a.x) / (cm ? 10 : 1);
  const dy = (a.y - b.y) / (cm ? 10 : 1);
  return {
    dx, dy, distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx) * 180 / Math.PI,
    area: Math.abs(dx * dy), perimeter: 2 * (Math.abs(dx) + Math.abs(dy)),
  };
}

export function BlueprintMeasure({
  fitViewport,
  children, width, height, step, cm, disabled, viewBox, scale, left, top,
}: Props) {
  const [mode, setMode] = React.useState<'line' | 'rect' | null>(null);
  const [points, setPoints] = React.useState<Point[]>([]);
  const [hover, setHover] = React.useState<Point | null>(null);
  const [ortho, setOrtho] = React.useState(false);
  const [snap, setSnap] = React.useState(true);
  const [start, end] = points;
  const cursor = end ?? hover;
  const result = start && cursor && measure(start, cursor, cm);
  const unit = cm ? 'cm' : 'mm';
  const fmt = (n: number) => Number(n.toFixed(cm ? 3 : 2));
  function reset() {
    setPoints([]);
    setHover(null);
  }
  React.useEffect(() => {
    if (!mode) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      reset();
      setMode(null);
    }
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [mode]);

  function locate(e: React.PointerEvent<SVGSVGElement>) {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const radius = 6 / (Math.hypot(matrix.a, matrix.b) * scale);
    const tolerance = snap ? radius : 0;
    if (p.x < left - tolerance * scale || p.x > left + (width + tolerance) * scale ||
        p.y < top - tolerance * scale || p.y > top + (height + tolerance) * scale) return null;
    const axis = (n: number, max: number) => snap
      ? snapAxis(n, max, step, radius)
      : Math.min(max, Math.max(0, n));
    let x = axis((p.x - left) / scale, width);
    let y = axis((p.y - top) / scale, height);
    if (mode === 'line' && start && !end && (ortho || e.shiftKey)) {
      if (Math.abs(x - start.x) >= Math.abs(y - start.y)) y = start.y;
      else x = start.x;
    }
    return { x, y };
  }
  const button = 'min-h-8 rounded border border-slate-500 px-2 hover:border-sky-300 aria-pressed:bg-sky-800 disabled:opacity-50';
  return <>
    <div dir="rtl" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-slate-100">
      {(['line', 'rect'] as const).map(tool =>
        <button key={tool} type="button" className={button} aria-pressed={mode === tool}
          disabled={disabled || !(width > 0 && height > 0 && scale > 0)}
          onClick={() => { reset(); setMode(mode === tool ? null : tool); }}>
          {tool === 'line' ? 'فاصله و زاویه' : 'مساحت مستطیل'}
        </button>)}
      {mode && <>
        <button type="button" className={button} aria-pressed={snap}
          onClick={() => { setSnap(!snap); setHover(null); }}>جذب به لبه، وسط و گام {step} mm</button>
        {mode === 'line' && <button type="button" className={button} aria-pressed={ortho}
          onClick={() => { setOrtho(!ortho); setHover(null); }}>افقی یا عمودی</button>}
        <button type="button" className={button} onClick={() => { reset(); setMode(null); }}>خروج (Esc)</button>
        <span className="basis-full">{end ? 'برای اندازه‌گیری جدید نقطه‌ای بزنید' : start ? 'نقطه دوم را بزنید' : 'نقطه اول را روی قطعه بزنید'}</span>
        <output dir="ltr" className="min-w-0 basis-full overflow-x-auto whitespace-nowrap font-mono text-sky-200">
          {!result ? '—' : mode === 'line'
            ? `L = ${fmt(result.distance)} ${unit} | ΔX = ${fmt(result.dx)} | ΔY = ${fmt(result.dy)} | ${result.distance ? fmt(result.angle) + '°' : '—'}`
            : `${fmt(Math.abs(result.dx))} × ${fmt(Math.abs(result.dy))} ${unit} | A = ${fmt(result.area)} ${unit}² | P = ${fmt(result.perimeter)} ${unit}`}
        </output>
      </>}
    </div>
    <div className={fitViewport ? 'relative min-h-36 flex-1' : 'relative'}>
      {children}
      {mode && <svg viewBox={viewBox} aria-label="اندازه‌گیری موقت روی قطعه"
        className="absolute inset-0 h-full w-full touch-none cursor-crosshair border border-transparent"
        onPointerMove={e => { if (!end) setHover(locate(e)); }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={e => {
          if (e.button !== 0 || e.isPrimary === false) return;
          const point = locate(e);
          if (!point) return;
          e.stopPropagation();
          setPoints(start && !end ? [start, point] : [point]);
          setHover(null);
        }}>
        <g transform={`translate(${left} ${top}) scale(${scale})`} stroke="#fbbf24" strokeWidth={2 / scale}>
          {start && cursor && (mode === 'line'
            ? <line x1={start.x} y1={start.y} x2={cursor.x} y2={cursor.y} />
            : <rect x={Math.min(start.x, cursor.x)} y={Math.min(start.y, cursor.y)}
                width={Math.abs(start.x - cursor.x)} height={Math.abs(start.y - cursor.y)}
                fill="#fbbf24" fillOpacity={0.15} />)}
          {[start, cursor].map((p, i) => p &&
            <circle key={i} cx={p.x} cy={p.y} r={4 / scale} fill="#0f172a" />)}
        </g>
      </svg>}
    </div>
  </>;
}
