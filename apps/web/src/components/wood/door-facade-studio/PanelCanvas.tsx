'use client';

import * as React from 'react';
import {WorkshopSettingsDrawer} from './WorkshopSettingsDrawer';
import { SlidersHorizontal,ArrowRight, Check, ClipboardPaste, Copy, Hand, Magnet, Layers, Maximize, Minus, Plus, Save, Trash2, Combine } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { RotationField, RotationHandle } from './PanelRotation';
import { centerOf, panelAngle, resizeRotated, rotatedBox } from './panel-layout';
import { HistoryButtons, commandBar } from './BoardControls';
import { OffsetCommand } from './OffsetCommand';
import { guideLoops } from './offset-profile';
import type { ShapeKind } from './board-sketch';
import { STANDARD_COLOR_MAP } from '@/lib/ral-colors';
import { BoardMateDialog } from './BoardMate';
import { StudioPairRelationPanel } from './StudioPairRelationPanel';
import { StudioContextMenu, type StudioContextMenuTarget } from './StudioContextMenu';
import { contextHits } from './workspace/part-hit';
import { boardRef } from './piece-pair';
import { snapPanel, type SnapGuide } from './board-snap';
import { BoardMountDialog } from './BoardMountDialog';
import { NewBody, BoardFurniture } from './BoardFurniture';
import { DrawerCommand } from './DrawerCommand';
import { boardBody } from './board-furniture';
import { boardProfile } from './board-profiles';
import { BoardProfile, NewProfile } from './BoardProfiles';
import { BoardShapes, ShapeTools } from './BoardShapes';
import { PanelCombine, type PairSelection } from './PanelCombine';
import { panelRegion, regionPath, shapePanel } from './panel-boolean';
import { useShapeStudioStore } from './shape-studio/shape-studio-store';
import { StudioViewer3DLazy } from './StudioViewer3DLazy';
import { usePanelTools } from './PanelTools';
import { boardOps } from './panel-operations';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { ignoreStudioKey, useRowEditing } from './use-row-editing';
import { corners, makePanel, panelBox, panelSpec, pasteRow, type PanelBox, type Point } from './panel-layout';

export type BoardViewport = { view: ReturnType<typeof fit>; model: boolean; magnet: boolean; split?:boolean };
interface Props {
  initialViewport?: BoardViewport;
  title: string;
  rename: (title: string) => void;
  home: () => void;
  room?: () => void;
  advanced: () => void;
  nest: (viewport: BoardViewport) => void;
  save: () => void;
  saving: boolean;
  saved: boolean;
  error: string | null;
}

type Drag = { pointerId: number; start: Point; base: PanelBox; id?: string; anchor?: Point; pan?: Point };
const snap = (n: number) => Math.round(n / 10) * 10;
const tool = 'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md px-2 text-xs hover:bg-white/10 disabled:pointer-events-none disabled:opacity-35';
const group = 'flex items-center gap-0.5 max-sm:[&_button]:min-w-8 max-sm:[&_button]:px-1';

function fit(rows: StudioRow[]) {
  let x = 0, y = 0, right = 2000, bottom = 1100;
  for (const row of rows) {
    const local = panelBox(row);
    if (!local) continue;
    const box = rotatedBox(local,panelAngle(row));
    x = Math.min(x, box.x - 80);
    y = Math.min(y, box.y - 80);
    right = Math.max(right, box.x + box.widthMm + 80);
    bottom = Math.max(bottom, box.y + box.heightMm + 80);
  }
  return { x, y, width: right - x, height: bottom - y };
}

export function PanelCanvas({ room, initialViewport, title, rename, home, advanced, nest, save, saving, saved, error }: Props) {
  const [workshop,settings]=React.useState(false);
  const draft = useStudioStore(s => s.draft);
  const drilling = useStudioStore(s => s.compiledPlan.rows);
  const canUndo = useStudioStore(s => s.undoStack.length > 0);
  const canRedo = useStudioStore(s => s.redoStack.length > 0);
  const svg = React.useRef<SVGSVGElement>(null);
  const drag = React.useRef<Drag | null>(null);
  const [view, setView] = React.useState(() => initialViewport?.view ?? fit(draft.rows));
  const [show3D, setShow3D] = React.useState(initialViewport?.model ?? false);
  const [split,setSplit]=React.useState(initialViewport?.split ?? false);
  const [drawing,setDrawing] = React.useState<ShapeKind | null>(null);
  const [pair, setPair] = React.useState<PairSelection | null>(null);
  const [turn,setTurn] = React.useState<number | null>(null);
  const [clipError, setClipError] = React.useState('');
  const shape = useShapeStudioStore(s => s.clipboard);
  const copied = useShapeStudioStore(s => s.copiedRow);
  const [pan, setPan] = React.useState(false);
  const [magnet, setMagnet] = React.useState(initialViewport?.magnet ?? true);
  const [preview, setPreview] = React.useState<(PanelBox & {creating?:boolean; guide?:SnapGuide}) | null>(null);
  const [unit, setUnit] = React.useState(2);
  const store = useStudioStore.getState();
  const activeId = useStudioStore(s => s.activeRowId);
  const bodies = React.useMemo(() => draft.rows.filter(r => boardBody(r) || boardProfile(r)), [draft.rows]);
  const panels = React.useMemo(() => draft.rows.filter(panelBox), [draft.rows]);
  const body = bodies.find(r => r.studioRowId === activeId);
  const dual=split && !!draft.rows.length && !drawing && !pair;
  const model = !split && show3D && draft.rows.length > 0;
  const [context,setContext] = React.useState<StudioContextMenuTarget | null>(null);
  const parts = useStudioStore(s => s.selectedParts);
  const joining = useStudioStore(s => s.activeTool === 'pair_connect');
  function pairDone(id:string) {
    const rows = useStudioStore.getState().draft.rows;
    setView(fit(rows));
    if (rows.find(r => r.studioRowId === id)?.spec.boardMate) setShow3D(true);
  }
  function requestPair(item:StudioRow) {
    store.selectPartForPairing(boardRef(item),row ? boardRef(row) : null);
  }
  function select(id: string | null) {
    store.clearSelectedPartPair();
    store.setActiveRow(id);
    store.setSelectedRows(id ? [id] : []);
  }
  function cancel() {
    if (parts.length || joining || store.pairAnchorPart) { store.clearSelectedPartPair(); return; }
    if (turn !== null) { setTurn(null); return; }
    if (body) { store.setActiveFace(null); store.setSelectedRows([]); return; }
    if (!drag.current) select(null);
    tools.clear();
    drag.current = null;
    setPreview(null);
    setPan(false);
  }
  const deleteError = useStudioStore(s => s.lockBlockedMessage);
  const { row, locked, copy, paste, canPaste, remove, child } = useRowEditing({
    simple: true, cancel, disabled: !!pair || !!drawing, pasteShape: shape ? () => pasteAdvanced() : undefined,
  });
  const selected = row && panelBox(row);
  const angle = row ? turn ?? panelAngle(row) : 0;
  function rotate(value: number) {
    if (!row || locked || value === panelAngle(row)) return;
    store.updateRow(row.studioRowId, {spec:{boardRotationDeg:value}});
  }
  const tools = usePanelTools(row, selected, locked, pan, setPan, unit);
  function switchView(id: string | null) {
    tools.clear();
    tools.setClip(null);
    setPan(false);
    setShow3D(false);
    setTurn(null);
    setClipError('');
    select(id);
    store.setActiveFace(null);
  }
  function startShape(kind:ShapeKind) {
    setClipError('');
    tools.clear();
    tools.setClip(null);
    setPan(false);
    setDrawing(kind);
  }
  function pasteAdvanced(combine = false) {
    const center = selected ? {x:selected.x+selected.widthMm/2,y:selected.y+selected.heightMm/2}
      : {x:view.x+view.width/2,y:view.y+view.height/2};
    const incoming = shape ? shapePanel(shape,center,row) : copied && canPaste ? pasteRow(draft,copied) : null;
    if (!incoming) return setClipError('فقط مسیر بسته و بدون تقاطع را می‌توان به بوم آورد.');
    setClipError('');
    tools.clear();
    tools.setClip(null);
    if (combine && row) {
      setPair({base:row, other:incoming, copied:true});
      setView(fit([...draft.rows,incoming]));
    } else {
      store.addRow(incoming);
      select(incoming.studioRowId);
      setView(fit([...draft.rows,incoming]));
    }
  }
  function combine(other?: StudioRow) {
    if (!row || !other || row === other) return;
    tools.clear();
    tools.setClip(null);
    setPan(false);
    setPair({base:row, other});
  }
  const copySelection = () => {
    if (tools.active) tools.copy();
    else { tools.setClip(null); copy(); }
  };

  React.useLayoutEffect(() => {
    const el = svg.current;
    if (!el || typeof ResizeObserver === 'undefined' || !el.getScreenCTM) return;
    const measure = () => setUnit(1 / (el.getScreenCTM()?.a || 1));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [view.width, view.height, model, pair, drawing, body]);

  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (ignoreStudioKey(e) || pair || drawing) return;
      if (drag.current && e.key !== 'Escape') {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        if (!saving) save();
        return;
      }
      if (parts.length || joining || !row || !selected || locked || tools.active || tools.tool) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyC' || e.code === 'KeyX') tools.setClip(null);
        return;
      }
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
    if (item && e.button === 0 && (joining || e.ctrlKey || e.metaKey)) return requestPair(item);
    if (item && e.shiftKey && row && row !== item) { store.clearSelectedPartPair(); return combine(item); }
    setClipError('');
    const el = svg.current!;
    el.focus({ preventScroll: true });
    const start = point(e);
    const base = item && panelBox(item);
    const movingView = pan || e.button === 1;
    if (!movingView) {
      const selecting = tools.selectOnly || tools.active || tools.tool;
      tools.clear();
      if (!item && selecting) { select(null); return; }
      if (item) select(item.studioRowId);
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
    const match = magnet && !e.altKey && d.id && !d.anchor && Math.hypot(p.x-d.start.x,p.y-d.start.y) >= 2*unit
      ? snapPanel(panels,d.id,{ ...b, x:b.x+p.x-d.start.x, y:b.y+p.y-d.start.y },8*unit) : undefined;
    const next = d.anchor ? resizeRotated(b,d.anchor,{x:p.x-d.start.x,y:p.y-d.start.y},angle)
      : d.id ? match?.box ?? { ...b, x: b.x + dx, y: b.y + dy } : corners(b, { x: b.x + dx, y: b.y + dy });
    if (!finish) return setPreview({...next,creating:!d.id,guide:match?.guide});
    setPreview(null);
    if (!d.id && (next.widthMm < 1 || next.heightMm < 1)) { select(null); return; }
    if ((next.x===b.x && next.y===b.y && next.widthMm===b.widthMm && next.heightMm===b.heightMm) || next.widthMm < 1 || next.heightMm < 1) return;
    if (d.id) tools.resize(next);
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
  const newPanel = preview?.creating;
  function draw(b: PanelBox, item?: StudioRow) {
    const active = !item || item === row;
    const { x, y, widthMm: w, heightMm: h } = b;
    const features = item ? boardOps(item) ?? [] : [];
    const orientation = item ? active ? angle : panelAngle(item) : 0;
    const c = centerOf(b);
    const color = item?.options?.['finish.ralColor'];
    const hex = color?.state === 'VALUE' ? STANDARD_COLOR_MAP[String(color.value)]?.hex : undefined;
    const index = parts.findIndex(r => r.rowId === item?.studioRowId);
    const fill = index >= 0 ? (index === 0 ? '#1559a3' : '#12796d') : hex ?? (active ? '#155252' : '#254258');
    const label = w + ' × ' + h;
    return <g key={item?.studioRowId ?? 'preview'} data-testid={item ? 'board-panel' : 'board-preview'}
      transform={orientation ? 'rotate('+orientation+' '+c.x+' '+c.y+')' : undefined}
      data-ctx-row-id={item?.studioRowId} data-ctx-part-key="panel"
      role={item ? 'button' : undefined} tabIndex={item ? 0 : undefined} aria-label={label} aria-pressed={parts.length ? index >= 0 : active}
      onKeyDown={e => {
        if (item && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          if (joining || e.ctrlKey || e.metaKey) requestPair(item);
          else select(item.studioRowId);
        }
      }}
      onPointerDown={e => { e.stopPropagation(); begin(e, item); }}
      style={{ cursor: pan ? 'grab' : 'move' }}>
      {item?.spec.panelOutlineMm ? <path d={regionPath([panelRegion(item,b)[0]!])} fill={fill}
        stroke={active ? '#60e3ce' : '#89afc8'} strokeWidth={active ? 2 : 1.5} vectorEffect="non-scaling-stroke" data-testid="board-outline"/> :
      <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={active ? 1 : 0.88}
        stroke={active ? '#60e3ce' : '#89afc8'} strokeWidth={active ? 2 : 1.5} vectorEffect="non-scaling-stroke"/>}
      {item && tools.overlay(b, active, features)}
      {item && guideLoops(item.spec,w,h,item.spec.panelOutlineMm).map((loop,i)=>
        <polygon key={'guide'+i} data-testid="board-offset-guide" pointerEvents="none"
          points={loop.map(p=>(x+p.xMm)+','+(y+h-p.yMm)).join(' ')}
          fill="none" stroke="#fcd34d" strokeWidth={1.6} strokeDasharray="6 3" vectorEffect="non-scaling-stroke"/> )}
      {item?.spec.boardDrilling != null && drilling.find(r=>r.studioRowId === item.studioRowId)
        ?.bomItems.find(p=>p.partKey === 'panel')?.cncOps.map(op => op.hardware === 'hinge' &&
          <circle key={String(op.opId)} data-testid="board-hinge" pointerEvents="none"
            cx={x + Number(op.centerXMm)} cy={y+h-Number(op.centerYMm)} r={Number(op.diameterMm)/2}
            fill="#0d1922" stroke="#7dd3fc" strokeDasharray="4 2" vectorEffect="non-scaling-stroke"/> )}
      {(!features.length && !item?.spec.panelOutlineMm && !tools.tool && (active || (w > unit * 100 && h > unit * 26))) &&
        <text x={x + w / 2} y={h < 30 * unit ? y - unit * 12 : y + h / 2}
          pointerEvents="none" style={{ direction: "ltr", unicodeBidi: "bidi-override" }} textAnchor="middle" dominantBaseline="middle" fill="#ecffff" stroke={hex ? '#122430' : undefined} strokeWidth={3*unit} paintOrder="stroke" fontSize={14 * unit}>{label}</text>}
      {active && item && !locked && !pan && !tools.active && !tools.tool && [0,1,2,3].map(i => {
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
    onContextMenu={e => {
      if (pair || drawing || !(e.target instanceof Element)) return;
      const hit = contextHits.get(e.nativeEvent);
      const el = e.target.closest('[data-ctx-row-id]');
      const rowId = el?.getAttribute('data-ctx-row-id');
      if (!hit && (hit === null || !rowId)) return;
      e.preventDefault();
      const partId = el?.getAttribute('data-ctx-part-id');
      setContext({x:e.clientX,y:e.clientY,surface:hit ? 'canvas-3d' : 'board',...(hit ?? {
        rowId:rowId ?? null,faceId:partId ? 'part:'+partId+':FRONT' : null,partId:partId ?? undefined,
        partKey:el?.getAttribute('data-ctx-part-key') ?? undefined,
        partLabel:el?.getAttribute('data-ctx-part-label') ?? undefined,
      })});
    }}
    className="relative flex h-[calc(100dvh-5.5rem)] min-h-[420px] flex-col overflow-hidden rounded-md border border-[#354955] bg-[#142430] text-slate-100 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-teal-300">
    {!pair && !drawing && <div className="contents [&_[data-testid=pair-connect-mode-banner]]:top-36">
      <StudioPairRelationPanel onPairDone={pairDone}/>
    </div>}
    {context && <StudioContextMenu target={context} onClose={() => setContext(null)}
      onBoardDone={pairDone}/>}
    {!pair && !drawing && <header className="flex flex-wrap items-center gap-1.5 border-b border-[#304550] bg-[#182c39] px-2 py-1.5 max-sm:gap-1 max-sm:[&_button]:px-1.5">
      <button type="button" data-testid="studio-projects-home" className={tool} onClick={home} title="پروژه‌ها"><ArrowRight size={16}/><span className="max-sm:sr-only">پروژه‌ها</span></button>
      <input aria-label="نام پروژه" className="h-9 w-28 min-w-28 flex-1 max-sm:min-w-20 rounded bg-transparent px-2 text-sm font-bold hover:bg-white/5"
        key={title} defaultValue={title} onBlur={e => {
          const name = e.currentTarget.value.trim();
          if (name && name !== title) rename(name);
          else e.currentTarget.value = title;
        }} onKeyDown={e => {
          if (e.key === 'Escape') e.currentTarget.value = title;
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}/>
      <div className="flex flex-wrap items-center gap-1.5 max-sm:order-last max-sm:w-full max-sm:gap-1 max-sm:whitespace-nowrap max-sm:[&_button]:text-[11px]">
      {!body && row && selected && !locked && !tools.active && !tools.tool &&
        <BoardMateDialog key={row.studioRowId} row={row} show={id => {
          switchView(id);
          setShow3D(true);
        }}/>}
      {!body && panels.length > 0 && <BoardMountDialog show={id => {
        switchView(id);
        setView(fit(useStudioStore.getState().draft.rows));
        setShow3D(true);
      }}/>}
      <OffsetCommand disabled={!!tools.tool || !!tools.active}/>
      <DrawerCommand created={()=>{tools.clear();setPan(false);}}/>
      <NewProfile created={item => {
        switchView(item.studioRowId);
        if (panelBox(item)) setView(fit(useStudioStore.getState().draft.rows));
      }}/>
      <NewBody created={() => switchView(useStudioStore.getState().activeRowId)}/>
      </div>
      <button type="button" className={tool} data-testid="board-save" onClick={save} disabled={saving} title="Ctrl+S">
        {saved ? <Check size={16}/> : <Save size={16}/>}<span className="max-sm:sr-only">{saving ? 'در حال ذخیره' : saved ? 'ذخیره شد' : 'ذخیره'}</span>
      </button>
      {workshop&&<WorkshopSettingsDrawer open onOpenChange={settings}/>}
      <button type="button" className={tool} aria-label="تنظیمات کارگاه" title="تنظیمات کارگاه" onClick={()=>settings(true)}><SlidersHorizontal size={16}/></button>
      {room && <button type="button" className={tool} onClick={room}>پلان آشپزخانه</button>}
      <button type="button" className={tool + " max-sm:mr-auto"} data-testid="board-advanced" onClick={advanced}>پیشرفته</button>
      <button type="button" className={tool + ' bg-teal-300 font-bold text-slate-950 hover:bg-teal-200'} data-testid="preview-tab-nesting" onClick={() => nest({view,model,magnet,...(split?{split}: {})})}>
        <Layers size={16}/>چیدمان و برش
      </button>
    </header>}
    {error && <p role="alert" className="px-3 py-1 text-sm text-amber-200">{error}</p>}
    {clipError && <p role="alert" className="p-2 text-amber-200">{clipError}</p>}
    {deleteError && <p role="alert" className="p-2 text-amber-200">{deleteError}
      <button type="button" className="mr-2 underline" onClick={store.clearLockBlockedMessage}>بستن</button></p>}
    {!pair && !drawing && <div className={commandBar}>
      <div className={group}>
        <HistoryButtons canUndo={canUndo} canRedo={canRedo} undo={store.undo} redo={store.redo}/>
        <span className="mx-1 h-5 w-px bg-slate-600"/>
        {body ? <button type="button" className={tool + ' text-rose-300'}
          disabled={!child && isPartOrLayerLocked(draft, body.studioRowId)} onClick={() => store.deleteSelection(!child)}>
          <Trash2 size={16}/>{child ? 'حذف قطعه' : body.kind === 'COLUMN' ? 'حذف ستون' : body.kind === 'CURVE_ARCH' ? 'حذف هلال' : 'حذف بدنه'}</button> : <>
        <button type="button" className={tool} title="کپی (Ctrl+C)" disabled={!row || !!tools.tool} onClick={copySelection}><Copy size={16}/><span className="max-md:sr-only">کپی</span></button>
        <button type="button" className={tool} title="چسباندن (Ctrl+V)" disabled={tools.clip ? !row || locked : !canPaste && !shape} onClick={tools.clip ? tools.paste : shape ? () => pasteAdvanced() : paste}><ClipboardPaste size={16}/><span className="max-md:sr-only">چسباندن</span></button>
        <button type="button" className={tool + ' text-rose-300'} title="حذف (Delete)" disabled={!row || locked || !!tools.tool} onClick={tools.active ? tools.remove : remove}><Trash2 size={16}/><span className="max-md:sr-only">حذف</span></button>
        </>}
      </div>
      {bodies.length > 0 && <select data-testid="board-document" aria-label="نمای پروژه"
        className="h-8 max-w-48 rounded-md border border-[#405768] bg-[#13232e] px-2 text-slate-100"
        value={body?.studioRowId ?? ''} onChange={e => switchView(e.target.value || panels[0]?.studioRowId || null)}>
        <option value="">قطعات آزاد ({panels.length})</option>
        {bodies.map((r,i) => <option key={r.studioRowId} value={r.studioRowId}>{i+1} · {r.label}</option>)}
      </select>}
      <div className="flex items-center gap-2 max-sm:gap-1 max-sm:[&_button]:min-w-8 max-sm:[&_button]:px-1">
      <div className="flex rounded-lg border border-[#364c59] p-0.5" dir="ltr">
        {['2D','2D+3D','3D'].map(mode => <button key={mode} type="button" data-testid={'board-view-'+mode}
          title={mode==='2D+3D'?'نمای هم‌زمان نقشه و مدل سه‌بعدی':mode}
          disabled={mode !== '2D' && !body && !panels.length}
          className={tool + ' aria-pressed:bg-teal-700'} aria-pressed={mode===(dual?'2D+3D':model?'3D':'2D')}
          onClick={() => { tools.clear(); setPan(false); setSplit(mode==='2D+3D'); setShow3D(mode === '3D'); }}>{mode}</button>)}
      </div>
      {!body && !model && <div dir="ltr" className="flex items-center rounded-lg border border-[#364c59] bg-[#182c39] p-0.5">
        <button type="button" aria-label="کوچک‌نمایی" className={tool} onClick={() => zoom(1.25)}><Minus size={16}/></button>
        <button type="button" aria-label="نمایش همه" className={tool} onClick={() => setView(fit(draft.rows))}><Maximize size={16}/></button>
        <button type="button" aria-label="بزرگ‌نمایی" className={tool} onClick={() => zoom(0.8)}><Plus size={16}/></button>
        <button type="button" aria-label="جذب لبه‌ها" title="جذب لبه‌ها · توقف موقت با Alt" data-testid="board-magnet"
          aria-pressed={magnet} className={tool + ' aria-pressed:bg-teal-700'} onClick={() => setMagnet(!magnet)}><Magnet size={16}/></button>
        <button type="button" aria-label="جابه‌جایی بوم" aria-pressed={pan} className={tool + ' aria-pressed:bg-teal-700'} onClick={() => { tools.clear(); setPan(!pan); }}><Hand size={16}/></button>
      </div>}
      </div>
    </div>}
    <div className={dual?'grid min-h-0 flex-1 grid-rows-2 overflow-auto lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-rows-1':'contents'}>
    <div className={dual?'flex min-h-0 min-w-0 overflow-auto':'contents'}>
    {body && boardProfile(body) ? <BoardProfile key={body.studioRowId} row={body} model={model}/> :
    body ? <BoardFurniture key={body.studioRowId} row={body} model={model}/> :
    drawing ? <BoardShapes initialKind={drawing} rows={panels} host={locked ? undefined : row}
      viewBox={[view.x,view.y,view.width,view.height].join(' ')}
      close={()=>setDrawing(null)}
      finish={(incoming,merge)=>{
        setDrawing(null);
        if (merge && row) setPair({base:row,other:incoming,copied:true});
        else {store.addRow(incoming);select(incoming.studioRowId);}
      }}/> : pair ? <PanelCombine pair={pair} close={() => setPair(null)} viewBox={[view.x,view.y,view.width,view.height].join(' ')}
      fit={other => setView(fit([...draft.rows,other]))}/> : model ? <div className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
      {tools.sidebar(null, null, null)}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto"><StudioViewer3DLazy/></div>
    </div> :
    <div className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
    {tools.sidebar(
      <ShapeTools compact={!!row} choose={startShape}/>,
      <RotationField angle={angle} change={rotate}/>,
      <>
      {row && !parts.length && !joining && !tools.active && !tools.tool && panels.length > 1 && <button type="button" className={tool + ' bg-teal-900 text-teal-100'}
        title="انتخاب قطعه دوم با Shift و کلیک" data-testid="combine-panels" onClick={() => combine(panels.find(r => r !== row))}><Combine size={15}/>ترکیب دو قطعه</button>}
      {row && !tools.active && !tools.tool && !tools.clip && (canPaste || shape) && <button type="button" className={tool + ' border border-teal-700 text-teal-100'}
        data-testid="combine-clipboard" onClick={() => pasteAdvanced(true)}><ClipboardPaste size={15}/>ترکیب با کپی</button>}
    </>)}
    <div className="relative min-h-0 min-w-0 flex-1 bg-[#0d1922]">
      <svg ref={svg} data-testid="drawing-board" tabIndex={0} aria-label="بوم طراحی قطعات" direction="ltr"
        viewBox={[view.x, view.y, view.width, view.height].join(' ')}
        className="h-full w-full touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-teal-300"
        style={{ cursor: pan ? 'grab' : tools.selectOnly ? 'default' : 'crosshair' }}
        onPointerDown={e => begin(e)} onPointerMove={e => move(e)} onPointerUp={e => move(e, true)}
        onLostPointerCapture={e => { if (drag.current?.pointerId === e.pointerId) cancel(); }}>
        <defs>
          <pattern id="board-grid" patternUnits="userSpaceOnUse" width={unit > 3 ? 100 : 50} height={unit > 3 ? 100 : 50}>
            <circle cx={25} cy={25} r={unit} fill="#334856"/>
          </pattern>
        </defs>
        <rect x="-200%" y="-200%" width="500%" height="500%" fill="url(#board-grid)" transform={'translate(' + view.x + ' ' + view.y + ')'}/>
        {panels.map(item => item !== row && draw(panelBox(item)!, item))}
        {row && selected && draw(newPanel ? selected : preview ?? selected, row)}
        {newPanel && preview && draw(preview)}
        {preview?.guide && <line data-testid="snap-guide" {...preview.guide} pointerEvents="none"
          stroke="#70ffdf" strokeWidth={4*unit} strokeDasharray={8*unit+' '+4*unit}/>}
        {!newPanel && row && selected && !locked && !pan && !tools.active && !tools.tool &&
          <RotationHandle key={'rotation-'+row.studioRowId} box={preview ?? selected} angle={angle} preview={setTurn} change={rotate}/>}

      </svg>
      {!panels.length && !preview && !pan && <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
        <div className="h-14 w-24 rounded border-2 border-dashed border-teal-300/70 bg-teal-400/10"/>
        <p className="text-base font-medium">{tools.selectOnly ? 'یک ابزار رسم انتخاب کنید' : 'برای رسم مستطیل روی بوم بکشید'}</p>

      </div>}

    </div>
    </div>}
    </div>
    {dual && <div className="min-h-0 min-w-0 overflow-auto border-slate-600 lg:border-r" data-testid="board-live-view">
      <StudioViewer3DLazy/>
    </div>}
    </div>
  </section>;
}
