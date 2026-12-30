'use client';

import * as React from 'react';
import { ArrowRight, Check, ClipboardPaste, Copy, Hand, Layers, Maximize, Minus, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { ignoreStudioKey, useRowEditing } from './use-row-editing';
import { corners, makePanel, panelBox, panelSpec, type PanelBox, type Point } from './panel-layout';

interface Props {
  title: string;
  rename: (title: string) => void;
  home: () => void;
  advanced: () => void;
  nest: () => void;
  save: () => void;
  saving: boolean;
  saved: boolean;
  error: string | null;
}

type Drag = { pointerId: number; start: Point; base: PanelBox; id?: string; anchor?: Point; pan?: Point };
const snap = (n: number) => Math.round(n / 10) * 10;
const tool = 'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md px-2 text-xs hover:bg-white/10 disabled:pointer-events-none disabled:opacity-35';
const group = 'flex items-center gap-0.5';

function fit(rows: StudioRow[]) {
  let x = 0, y = 0, right = 2000, bottom = 1100;
  for (const row of rows) {
    const box = panelBox(row);
    if (!box) continue;
    x = Math.min(x, box.x - 80);
    y = Math.min(y, box.y - 80);
    right = Math.max(right, box.x + box.widthMm + 80);
    bottom = Math.max(bottom, box.y + box.heightMm + 80);
  }
  return { x, y, width: right - x, height: bottom - y };
}

function Dimension({ label, value, commit }: { label: string; value: number; commit: (n: number) => void }) {
  return <label className="flex items-center gap-1.5">
    {label}
    <input dir="ltr" type="number" min={1} step="any" defaultValue={value}
      className="h-8 w-20 rounded border border-slate-600 bg-[#0e1c25] px-2 text-center tabular-nums"
      onFocus={e => e.currentTarget.select()}
      onKeyDown={e => {
        if (e.key === 'Escape') e.currentTarget.value = String(value);
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={e => {
        const n = e.currentTarget.valueAsNumber;
        if (Number.isFinite(n) && n >= 1 && n !== value) commit(n);
        else e.currentTarget.value = String(value);
      }}/>
  </label>;
}

export function PanelCanvas({ title, rename, home, advanced, nest, save, saving, saved, error }: Props) {
  const draft = useStudioStore(s => s.draft);
  const canUndo = useStudioStore(s => s.undoStack.length > 0);
  const canRedo = useStudioStore(s => s.redoStack.length > 0);
  const svg = React.useRef<SVGSVGElement>(null);
  const drag = React.useRef<Drag | null>(null);
  const [view, setView] = React.useState(() => fit(draft.rows));
  const [pan, setPan] = React.useState(false);
  const [preview, setPreview] = React.useState<PanelBox | null>(null);
  const [unit, setUnit] = React.useState(2);
  const store = useStudioStore.getState();
  function select(id: string | null) {
    store.setActiveRow(id);
    store.setSelectedRows(id ? [id] : []);
  }
  function cancel() {
    if (!drag.current) select(null);
    drag.current = null;
    setPreview(null);
    setPan(false);
  }
  const { row, locked, copy, paste, canPaste, remove } = useRowEditing({ simple: true, cancel });
  const selected = row && panelBox(row);

  React.useLayoutEffect(() => {
    const el = svg.current!;
    if (typeof ResizeObserver === 'undefined' || !el.getScreenCTM) return;
    const measure = () => setUnit(1 / (el.getScreenCTM()?.a || 1));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [view.width, view.height]);

  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (ignoreStudioKey(e)) return;
      if (drag.current && e.key !== 'Escape') {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        if (!saving) save();
        return;
      }
      if (!row || !selected || locked || e.ctrlKey || e.metaKey) return;
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      store.updateRow(row.studioRowId, { spec: panelSpec({ ...selected, x: selected.x + dx, y: selected.y + dy }) });
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  function point(e: React.PointerEvent) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  }
  function begin(e: React.PointerEvent, item?: StudioRow, anchor?: Point) {
    if (drag.current || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault();
    const el = svg.current!;
    el.focus({ preventScroll: true });
    const start = point(e);
    const base = item && panelBox(item);
    const movingView = pan || e.button === 1;
    if (!movingView) {
      select(item?.studioRowId ?? null);
      if (item && isPartOrLayerLocked(draft, item.studioRowId)) return;
    }
    el.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId, start, anchor, id: item?.studioRowId,
      base: base || { x: snap(start.x), y: snap(start.y), widthMm: 0, heightMm: 0 },
      pan: movingView ? { x: e.clientX, y: e.clientY } : undefined,
    };
  }
  function move(e: React.PointerEvent, finish = false) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (finish) drag.current = null;
    if (d.pan) {
      const dx = (d.pan.x - e.clientX) * unit;
      const dy = (d.pan.y - e.clientY) * unit;
      d.pan = { x: e.clientX, y: e.clientY };
      setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));
      return;
    }
    const p = point(e);
    const dx = snap(p.x - d.start.x), dy = snap(p.y - d.start.y);
    const b = d.base;
    const next = d.anchor ? corners(d.anchor, {
      x: (d.anchor.x === b.x ? b.x + b.widthMm : b.x) + dx,
      y: (d.anchor.y === b.y ? b.y + b.heightMm : b.y) + dy,
    }) : d.id ? { ...b, x: b.x + dx, y: b.y + dy } : corners(b, { x: b.x + dx, y: b.y + dy });
    if (!finish) return setPreview(next);
    setPreview(null);
    if ((!dx && !dy) || next.widthMm < 1 || next.heightMm < 1) return;
    if (d.id) store.updateRow(d.id, { spec: panelSpec(next) });
    else {
      const panel = makePanel(next);
      store.addRow(panel);
      select(panel.studioRowId);
    }
  }
  function zoom(factor: number) {
    setView(v => {
      const width = v.width * factor, height = v.height * factor;
      if (width < 100 || width > 100000) return v;
      return { width, height, x: v.x + (v.width - width) / 2, y: v.y + (v.height - height) / 2 };
    });
  }
  function draw(b: PanelBox, item?: StudioRow) {
    const active = !item || item === row;
    const { x, y, widthMm: w, heightMm: h } = b;
    const label = w + ' × ' + h;
    return <g key={item?.studioRowId ?? 'preview'} data-testid={item ? 'board-panel' : 'board-preview'}
      role={item ? 'button' : undefined} tabIndex={item ? 0 : undefined} aria-label={label} aria-pressed={active}
      onKeyDown={e => {
        if (item && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(item.studioRowId); }
      }}
      onPointerDown={e => { e.stopPropagation(); begin(e, item); }}
      style={{ cursor: pan ? 'grab' : 'move' }}>
      <rect x={x} y={y} width={w} height={h} fill={active ? '#155252' : '#254258'} fillOpacity={active ? 1 : 0.88}
        stroke={active ? '#60e3ce' : '#89afc8'} strokeWidth={active ? 2 : 1.5} vectorEffect="non-scaling-stroke"/>
      {(active || (w > unit * 100 && h > unit * 26)) &&
        <text x={x + w / 2} y={h < 30 * unit ? y - unit * 12 : y + h / 2}
          pointerEvents="none" style={{ direction: "ltr", unicodeBidi: "bidi-override" }} textAnchor="middle" dominantBaseline="middle" fill="#ecffff" fontSize={14 * unit}>{label}</text>}
      {active && item && !locked && !pan && [0,1,2,3].map(i => {
        const cx = i % 2 ? x + w : x, cy = i < 2 ? y : y + h;
        return <circle key={i} data-testid={'handle-' + i} cx={cx} cy={cy} r={5 * unit}
          stroke="#11222a" strokeWidth={1.5 * unit} fill="#79ffea"
          style={{ cursor: i === 0 || i === 3 ? 'nwse-resize' : 'nesw-resize' }}
          onPointerDown={e => {
            e.stopPropagation();
            begin(e, item, { x: cx === x ? x + w : x, y: cy === y ? y + h : y });
          }}/>;
      })}
    </g>;
  }

  return <section dir="rtl" data-testid="panel-workspace"
    className="flex h-[calc(100dvh-5.5rem)] min-h-[420px] flex-col overflow-hidden rounded-xl border border-[#354955] bg-[#142430] text-slate-100 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-teal-300">
    <header className="flex flex-wrap items-center gap-2 border-b border-[#304550] p-2">
      <button type="button" data-testid="studio-projects-home" className={tool} onClick={home}><ArrowRight size={16}/>بازگشت</button>
      <input aria-label="نام پروژه" className="h-9 w-28 min-w-28 flex-1 rounded bg-transparent px-2 text-sm font-bold hover:bg-white/5"
        key={title} defaultValue={title} onBlur={e => {
          const name = e.currentTarget.value.trim();
          if (name && name !== title) rename(name);
          else e.currentTarget.value = title;
        }} onKeyDown={e => {
          if (e.key === 'Escape') e.currentTarget.value = title;
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}/>
      <button type="button" className={tool} data-testid="board-save" onClick={save} disabled={saving} title="Ctrl+S">
        {saved ? <Check size={16}/> : <Save size={16}/>}{saving ? 'در حال ذخیره' : saved ? 'ذخیره شد' : 'ذخیره'}
      </button>
      <button type="button" className={tool + " max-sm:mr-auto"} data-testid="board-advanced" onClick={advanced}>پیشرفته</button>
      <button type="button" className={tool + ' bg-teal-300 font-bold text-slate-950 hover:bg-teal-200'} data-testid="preview-tab-nesting" onClick={nest}>
        <Layers size={16}/>چیدمان و برش
      </button>
    </header>
    {error && <p role="alert" className="px-3 py-1 text-sm text-amber-200">{error}</p>}
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-1 border-b border-[#304550] px-2 py-1">
      <div className={group}>
        <button type="button" className={tool} title="واگرد (Ctrl+Z)" aria-label="واگرد" disabled={!canUndo} onClick={store.undo}><Undo2 size={17}/></button>
        <button type="button" className={tool} title="انجام دوباره (Ctrl+Y)" aria-label="انجام دوباره" disabled={!canRedo} onClick={store.redo}><Redo2 size={17}/></button>
        <span className="mx-1 h-5 w-px bg-slate-600"/>
        <button type="button" className={tool} title="کپی (Ctrl+C)" disabled={!row} onClick={copy}><Copy size={16}/>کپی</button>
        <button type="button" className={tool} title="چسباندن (Ctrl+V)" disabled={!canPaste} onClick={paste}><ClipboardPaste size={16}/>چسباندن</button>
        <button type="button" className={tool + ' text-rose-300'} title="حذف (Delete)" disabled={!row || locked} onClick={remove}><Trash2 size={16}/>حذف</button>
      </div>
      {selected && row && <div className="flex items-center gap-2 text-xs" key={row.studioRowId}>
        {locked ? 'قطعه قفل است' : <>
          <Dimension label="عرض" key={'w' + selected.widthMm} value={selected.widthMm}
            commit={widthMm => store.updateRow(row.studioRowId, { spec: { widthMm } })}/>
          <Dimension label="ارتفاع" key={'h' + selected.heightMm} value={selected.heightMm}
            commit={heightMm => store.updateRow(row.studioRowId, { spec: { heightMm } })}/>
          <span className="text-slate-300">میلی‌متر</span>
        </>}
      </div>}
    </div>
    <div className="relative min-h-0 flex-1 bg-[#0d1922]">
      <svg ref={svg} data-testid="drawing-board" tabIndex={0} aria-label="بوم طراحی قطعات" direction="ltr"
        viewBox={[view.x, view.y, view.width, view.height].join(' ')}
        className="h-full w-full touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-teal-300"
        style={{ cursor: pan ? 'grab' : 'crosshair' }}
        onPointerDown={e => begin(e)} onPointerMove={e => move(e)} onPointerUp={e => move(e, true)}
        onLostPointerCapture={e => { if (drag.current?.pointerId === e.pointerId) cancel(); }}>
        <defs>
          <pattern id="board-grid" patternUnits="userSpaceOnUse" width={unit > 3 ? 100 : 50} height={unit > 3 ? 100 : 50}>
            <circle cx={25} cy={25} r={unit} fill="#334856"/>
          </pattern>
        </defs>
        <rect x="-200%" y="-200%" width="500%" height="500%" fill="url(#board-grid)" transform={'translate(' + view.x + ' ' + view.y + ')'}/>
        {draft.rows.map(item => item !== row && draw(panelBox(item)!, item))}
        {row && selected && draw(preview ?? selected, row)}
        {!row && preview && draw(preview)}
      </svg>
      {!draft.rows.length && !preview && !pan && <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
        <div className="h-14 w-24 rounded border-2 border-dashed border-teal-300/70 bg-teal-400/10"/>
        <p className="text-base font-medium">برای رسم قطعه، روی بوم بکشید</p>
        <p className="text-xs text-slate-300">اندازه را بعد از رسم هم می‌توانید وارد کنید.</p>
      </div>}
      <div dir="ltr" className="absolute bottom-3 left-3 flex items-center rounded-lg border border-[#364c59] bg-[#182c39] p-0.5">
        <button type="button" aria-label="کوچک‌نمایی" className={tool} onClick={() => zoom(1.25)}><Minus size={16}/></button>
        <button type="button" aria-label="نمایش همه" className={tool} onClick={() => setView(fit(draft.rows))}><Maximize size={16}/></button>
        <button type="button" aria-label="بزرگ‌نمایی" className={tool} onClick={() => zoom(0.8)}><Plus size={16}/></button>
        <button type="button" aria-label="جابه‌جایی بوم" aria-pressed={pan} className={tool + ' aria-pressed:bg-teal-700'} onClick={() => setPan(!pan)}><Hand size={16}/></button>
      </div>
    </div>
  </section>;
}
