'use client';

import * as React from 'react';
import { Box, MousePointer2, RectangleHorizontal, Spline, SquareDashed } from 'lucide-react';
import { boardPanelRole, boardPanelRoles, type StudioRow } from '@warehouse-os/wood-engine';
import { useStudioStore } from './studio-store';
import { createRowId } from './shorthand-parser';
import { boardOps, buildSurface, crown, opNames, outline, type PanelOperation, type PanelTool } from './panel-operations';
import type { Point, PanelBox } from './panel-layout';
import { fitsPanel, panelBoundary } from './panel-boolean';
import { BoardProperties } from './BoardProperties';
import { useResizePins } from './ResizePins';
import { SurfaceUnit } from './InteriorEditor';
import { anchoredSize, resizedPanel } from './edge-resize';
import { panelBox } from './panel-layout';
import { sidebarStyle } from './BoardControls';
import { ignoreStudioKey } from './use-row-editing';

type Gesture = { pointerId: number; start: Point; mode: 'new' | 'move' | 'curve'; base: PanelOperation };
const symbols = { groove: Spline, pocket: SquareDashed, pad: Box };
const button = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#304957] bg-[#192f3d] px-1 text-slate-100 enabled:hover:bg-white/10 aria-pressed:border-teal-300/70 aria-pressed:bg-teal-300/15 aria-pressed:text-teal-200 disabled:cursor-not-allowed disabled:opacity-50';

function Measure({ name, value, change, signed = false }: {
  name: string; value: number; change: (n: number) => void; signed?: boolean;
}) {
  return <label className="flex items-center justify-between gap-2">
    {name}
    <input type="number" dir="ltr" step="any" min={signed ? undefined : 0.001}
      key={value} defaultValue={value} onFocus={e => e.currentTarget.select()}
      className="h-8 w-20 rounded-md border border-slate-600 bg-[#0e1c25] px-2 text-center text-slate-100 tabular-nums focus-visible:border-teal-300 focus-visible:outline-2 focus-visible:outline-teal-300"
      onKeyDown={e => {
        if (e.key === 'Escape') e.currentTarget.value = String(value);
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }} onBlur={e => {
        const n = e.currentTarget.valueAsNumber;
        e.currentTarget.value = String(value);
        if (Number.isFinite(n) && n !== value && (signed || n > 0)) change(n);
      }}/>
  </label>;
}

export function usePanelTools(row: StudioRow | undefined, box: PanelBox | null | undefined, locked: boolean,
  pan: boolean, setPan: (b: boolean) => void, unit: number) {
  const store = useStudioStore.getState();
  const panels = React.useMemo(() => store.draft.rows.filter(panelBox), [store.draft.rows]);
  const pins = useResizePins(row);
  const role = row && boardPanelRole(row.spec);
  const plane = role && boardPanelRoles[role].plane;
  const [selectOnly, setSelectOnly] = React.useState(false);
  const [tool, setTool] = React.useState<PanelTool | null>(null);
  const [id, setId] = React.useState<string | null>(null);
  const [clip, setClip] = React.useState<PanelOperation | null>(null);
  const [error, setError] = React.useState('');
  const [preview, setPreview] = React.useState<PanelOperation | null>(null);
  const gesture = React.useRef<Gesture | null>(null);
  const ops = row ? boardOps(row) ?? [] : [];
  const active = ops.find(o => o.id === id);
  const current = preview ?? active;
  const thickness = Number(row?.spec.thicknessMm ?? store.draft.projectDefaults.thicknessMm ?? 16);
  const minWeb = Number(row?.spec.minRemainingWebMm ?? store.draft.workshopStandards?.minRemainingWebMm ?? 4);

  function clear() {
    gesture.current = null;
    setPreview(null);
    setId(null);
    setTool(null);
    setError('');
  }
  React.useEffect(clear, [row?.studioRowId]);

  function apply(next: PanelOperation[], nextBox = box, t = thickness) {
    if (!row || !nextBox || locked) return false;
    const boundary = row.spec.panelOutlineMm && box ? panelBoundary(row,box).map(p => ({
      xMm:p.xMm/box.widthMm*nextBox.widthMm, yMm:p.yMm/box.heightMm*nextBox.heightMm,
    })) : undefined;
    const result = buildSurface(next, nextBox.widthMm, nextBox.heightMm, t, minWeb);
    if (!result.spec) { setError(result.error); return false; }
    if (boundary && !fitsPanel(boundary,next)) { setError('شکل خارج از مرز قطعه است.'); return false; }
    let resized = row;
    if (box && (box.widthMm!==nextBox.widthMm || box.heightMm!==nextBox.heightMm)) {
      try { resized=resizedPanel(store.draft,row,nextBox,pins.pin,pins.vertical); }
      catch (e) { setError(e instanceof Error ? e.message : 'اندازهٔ قطعه معتبر نیست.'); return false; }
    }
    store.updateRow(row.studioRowId, prev => {
      const spec = { ...resized.spec, ...result.spec, widthMm: nextBox.widthMm, heightMm: nextBox.heightMm,
        boardOriginMm: { x: nextBox.x, y: nextBox.y } };
      if (boundary) Object.assign(spec, {panelOutlineMm:boundary});
      if (t !== thickness) Object.assign(spec, { thicknessMm: t });
      if (!next.length) {
        Reflect.deleteProperty(spec, 'boardOps');
        Reflect.deleteProperty(spec, 'surface');
      }
      return { ...prev, spec };
    });
    setError('');
    return true;
  }
  function commit(op: PanelOperation) {
    const next = ops.some(o => o.id === op.id) ? ops.map(o => o.id === op.id ? op : o) : [...ops, op];
    if (!apply(next)) return false;
    setId(op.id);
    setTool(null);
    return true;
  }
  function remove() {
    if (active && apply(ops.filter(o => o !== active))) setId(null);
  }
  function paste(source = clip) {
    if (!source || !box || locked) return;
    const path = outline(source);
    const xs = path.map(p => p.xMm), ys = path.map(p => p.yMm);
    const w = Math.ceil(Math.max(...xs) - Math.min(...xs)) + 10;
    const h = Math.ceil(Math.max(...ys) - Math.min(...ys)) + 10;
    const newId = createRowId(source.kind);
    const shifts = [[0,0],[w,0],[-w,0],[0,h],[0,-h],[w,h],[-w,-h]] as const;
    for (const [dx,dy] of shifts) {
      if (commit({ ...source, id: newId, x: source.x+dx, y: source.y+dy })) return;
    }
    setError('برای چسباندن شکل جا نیست.');
  }
  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (ignoreStudioKey(e)) return;
      const cmd = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape' && (tool || active || gesture.current)) { e.preventDefault(); clear(); return; }
      if (gesture.current) { e.preventDefault(); return; }
      if (cmd && e.code === 'KeyV' && clip && row) { e.preventDefault(); paste(); return; }
      if (tool && !cmd && ['Delete','Backspace'].includes(e.key)) { e.preventDefault(); clear(); return; }
      if (!active) return;
      if (cmd && ['KeyC','KeyX','KeyD'].includes(e.code)) {
        e.preventDefault();
        if (e.repeat) return;
        if (e.code === 'KeyD') paste(active);
        else { setClip(active); if (e.code === 'KeyX') remove(); }
      } else if (!cmd && ['Delete','Backspace'].includes(e.key)) {
        e.preventDefault();
        if (!e.repeat) remove();
      } else if (!cmd && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        commit({ ...active, x: active.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
          y: active.y + (e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0) });
      }
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  function local(e: React.PointerEvent<SVGGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }
  function begin(e: React.PointerEvent<SVGGElement>) {
    if (pan || e.button !== 0 || locked || gesture.current) return;
    const target = e.target as SVGElement;
    const hit = ops.find(o => o.id === target.dataset.operation);
    if (!hit && !tool) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.ownerSVGElement?.focus({preventScroll:true});
    const start = local(e);
    setError('');
    const mode = tool ? 'new' : target.dataset.crown ? 'curve' : 'move';
    const base = tool ? {
      id: createRowId(tool), kind: tool, ...start, dx: 0, dy: 0, rise: 0, width: 12,
      depth: tool === 'pad' ? thickness : Math.min(6, thickness - minWeb), through: false,
    } : hit!;
    setId(hit && !tool ? hit.id : null);
    gesture.current = { pointerId: e.pointerId, mode, start, base };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<SVGGElement>, finish = false) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    e.stopPropagation();
    const p = local(e), { base, start, mode } = g;
    const dx = p.x - start.x, dy = p.y - start.y;
    const op = { ...base };
    if (mode === 'move') { op.x += dx; op.y += dy; }
    else if (mode === 'curve') {
      const length = Math.hypot(op.dx,op.dy);
      op.rise += Math.round((op.dx * dy - op.dy * dx)/length);
    } else if (op.kind === 'groove') {
      op.dx = dx;
      op.dy = dy;
      op.rise = Math.round(Math.hypot(dx,dy)/5) * (dx < 0 ? -1 : 1);
    } else {
      op.x = Math.min(start.x,p.x); op.y = Math.min(start.y,p.y);
      op.dx = Math.abs(dx); op.dy = Math.abs(dy);
    }
    if (!finish) return setPreview(op);
    gesture.current = null;
    setPreview(null);
    if (dx || dy) commit(op);
  }

  function overlay(b: PanelBox, interactive: boolean, features = ops) {
    const shown = interactive && preview ? [...features.filter(o => o.id !== preview.id), preview] : features;
    return <g transform={'translate(' + b.x + ' ' + (b.y + b.heightMm) + ') scale(1 -1)'}
      pointerEvents={interactive && !pan ? 'auto' : 'none'}
      onPointerDown={begin} onPointerMove={move} onPointerUp={e => move(e,true)}
      onLostPointerCapture={() => { gesture.current = null; setPreview(null); }}>
      {interactive && tool && <rect width={b.widthMm} height={b.heightMm} fill="transparent" cursor="crosshair"/>}
      {shown.map(op => {
        const points = outline(op);
        const selected = interactive && op.id === current?.id;
        const color = op.kind === 'pad' ? '#7ce7b0' : '#ffbc70';
        const c = crown(op);
        return <g key={op.id}>
          <polygon data-testid={'feature-' + op.kind} data-operation={op.id}
            points={points.map(p => p.xMm + ',' + p.yMm).join(' ')}
            stroke={selected ? '#fff' : color} strokeWidth={selected ? 2 : 1.4} vectorEffect="non-scaling-stroke"
            fill={op.kind === 'pad' ? '#278867' : op.through ? '#08151f' : '#9a5726'}
            cursor={tool ? 'crosshair' : 'move'}/>
          {selected && op.kind === 'groove' && !tool &&
            <circle data-testid="curve-crown" data-crown="1" data-operation={op.id}
              cx={c.x} cy={c.y} r={6*unit} fill="#ffbc70" stroke="#fff" strokeWidth={unit} cursor="grab"/>}
        </g>;
      })}
    </g>;
  }

  function field(name: string, prop: 'dx'|'dy'|'width'|'depth'|'rise'|'x'|'y', signed = false) {
    return current && <Measure name={name} value={current[prop]} signed={signed}
      change={n => commit({ ...current, [prop]: n })}/>;
  }
  // The admin theme also styles native aside elements via these two variables.
  const sidebar = (draw: React.ReactNode, rotation: React.ReactNode, commands: React.ReactNode) =>
  <aside data-testid="panel-tools" aria-label="ابزار طراحی" className={sidebarStyle}>
    {draw && <div className="grid grid-cols-2 gap-1.5">
      <button type="button" data-testid="board-select" className={button} aria-pressed={selectOnly && !tool && !active && !pan}
        onClick={() => { clear(); setPan(false); setSelectOnly(true); }}><MousePointer2 size={15}/>انتخاب</button>
      <button type="button" data-testid="board-rectangle" className={button} aria-pressed={!selectOnly && !tool && !active && !pan}
        onClick={() => { clear(); setPan(false); setSelectOnly(false); }}><RectangleHorizontal size={16}/>مستطیل</button>
      {!tool && !active && draw}
    </div>}
    {draw && row && !locked && <div className="grid grid-cols-3 gap-1.5 border-t border-[#354955] pt-3">
      {(['groove','pocket','pad'] as const).map(kind => {
        const Icon = symbols[kind];
        return <button type="button" key={kind} data-testid={'tool-' + kind} className={button + ' h-auto min-h-14 flex-col gap-1 py-1 text-[11px] max-sm:min-h-9 max-sm:flex-row'} title={opNames[kind]}
          disabled={locked} aria-pressed={tool === kind} onClick={() => {
            clear(); setPan(false); setTool(tool === kind ? null : kind);
          }}><Icon size={16}/>{{groove:'شیار',pocket:'برش',pad:'برجسته'}[kind]}</button>;
      })}
      <div className="contents [&>button]:col-span-full">{commands}</div>
    </div>}
    {error && <p role="alert" className="text-amber-200">{error}</p>}
    {(row || !draw || panels.length > 0) && <div className="space-y-3 border-t border-[#354955] pt-3">
      {panels.length > 1 || !row ? <select aria-label="قطعه فعال" data-testid="board-select-panel"
        className="h-8 w-full rounded-md border border-[#385264] bg-[#0e1c25] px-2 text-slate-100"
        value={row?.studioRowId ?? ''} onChange={event=>{
          clear(); setPan(false); store.setActiveRow(event.target.value); store.setSelectedRows([event.target.value]);
        }}>
        {!row && <option value="" disabled>انتخاب قطعه</option>}
        {panels.map((r, i) => {
          const kind = boardPanelRole(r.spec);
          const label = kind ? boardPanelRoles[kind].labelFa : r.spec.productCategory === 'DOOR' ? 'درب' : 'قطعه';
          return <option key={r.studioRowId} value={r.studioRowId}>
            {i+1} · {r.label || label} · {String(r.spec.widthMm)} × {String(r.spec.heightMm)}
          </option>;
        })}
      </select> : null}
      {row && box && <>
      <div className="flex items-center justify-between">
        <strong>{current?.profile ? 'برش آزاد' : current ? opNames[current.kind] : tool ? opNames[tool] : 'مشخصات قطعه'}</strong>
        <span className="text-slate-400">میلی‌متر</span>
      </div>
      {locked ? <p>قطعه قفل است</p> : tool && !current ? <p className="text-teal-200">داخل قطعه بکشید</p> :
        <div key={current?.id ?? row.studioRowId} className="grid gap-2 max-sm:grid-cols-2">
          {current ? <>
            {current.kind === 'groove' ? <>
              {field('عرض شیار','width')}
              {field('خیز','rise',true)}
            </> : <>{field('عرض','dx')}{field('ارتفاع','dy')}</>}
            {current.kind !== 'pad' && <label className="flex items-center justify-between py-1">برش کامل
              <input type="checkbox" className="accent-teal-300" checked={current.through} onChange={e => commit({ ...current, through: e.target.checked })}/>
            </label>}
            {!current.through && field(current.kind === 'pad' ? 'ضخامت حجم' : 'عمق','depth')}
            {current.kind !== 'pad' && !current.through && <span className="text-slate-300">باقی‌مانده {Number((thickness-current.depth).toFixed(3))}</span>}
            <details className="space-y-2"><summary className="cursor-pointer text-slate-300">موقعیت</summary>
              {field('از چپ','x')}{field('از پایین','y')}
              {current.kind === 'groove' && <>{field('طول افقی','dx',true)}{field('طول عمودی','dy',true)}</>}
            </details>
          </> : <>
            <BoardProperties row={row} thickness={thickness}>
              <SurfaceUnit row={row}/>
              {pins.controls}
              <Measure name={plane === 'LEFT' || plane === 'RIGHT' ? 'عمق' : 'عرض'} value={box.widthMm}
                change={widthMm => apply(ops,anchoredSize(row,widthMm,box.heightMm,pins.pin,pins.vertical))}/>
              <Measure name={plane === 'TOP' ? 'عمق' : 'ارتفاع'} value={box.heightMm}
                change={heightMm => apply(ops,anchoredSize(row,box.widthMm,heightMm,pins.pin,pins.vertical))}/>
              <Measure name="ضخامت" value={thickness} change={n => apply(ops,box,n)}/>
              {rotation}
            </BoardProperties>
          </>}
        </div>}
      </>}
    </div>}
  </aside>;

  return {
    sidebar, overlay, selectOnly, clear, remove, tool, active, clip, setClip, paste: () => paste(),
    copy: () => active && setClip(active), resize: (next: PanelBox) => apply(ops,next),
  };
}
