'use client';

import * as React from 'react';
import { Box, Coffee, LayoutPanelTop, PencilLine, PanelsTopLeft } from 'lucide-react';
import { solveParametricAssembly, type StudioRow, type ParametricFurnitureConfig } from '@warehouse-os/wood-engine';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { BoardHardware } from './BoardHardware';
import { sidebarStyle } from './BoardControls';
import { StudioViewer3DLazy } from './StudioViewer3DLazy';
import { InspectorParametricAssemblyTab } from './InspectorParametricAssemblyTab';
import { InspectorParametricPartCard } from './InspectorParametricPartCard';
import { InspectorFaceCanvasTab } from './InspectorFaceCanvasTab';
import { BoardUnits, NumberChoice } from './BoardUnits';
import { validateUnit } from './board-units';
import { Dimension, GuideDialog } from './DesignControls';
import { assemblyOf, bodyDefaults, createBoardBody, type BodyKind } from './board-furniture';

const button = 'inline-flex min-h-9 items-center justify-center gap-1 rounded-md border border-[#405768] px-2 text-xs text-slate-100 hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 disabled:opacity-50';

export function NewBody({ created }: { created: () => void }) {
  const [open, setOpen] = React.useState(false);
  const thickness = useStudioStore(s => s.draft.projectDefaults.thicknessMm ?? 16);
  const [form, setForm] = React.useState(() => bodyDefaults('COFFEE_BAR', thickness));
  const island = form.kind === 'ISLAND';
  const unit = form.kind === 'UNIT';
  const stock = (key: 'thickness' | 'top', label: string) =>
    <label className="grid gap-1.5 text-xs text-slate-200">{label}
      <select className="min-w-0 rounded-md border border-slate-600 bg-[#14181f] p-2 text-sm"
        value={form[key]} onChange={e => setForm({ ...form, [key]: Number(e.target.value) })}>
        {Array.from(new Set([thickness, 16, 18, 25, 32, 36])).sort((a,b) => a-b).map(mm =>
          <option key={mm} value={mm}>{mm.toLocaleString('fa-IR')} · {mm === thickness ? 'ورق پروژه' : 'MDF'}</option>)}
      </select>
    </label>;
  const dimension = (key: Exclude<keyof typeof form, 'kind'>, label: string) =>
    <Dimension label={label} value={form[key]} change={v => setForm({ ...form, [key]: v })}/>;
  return <>
    <button type="button" data-testid="board-new-body" title="یونیت، کافی‌بار و جزیره" className={button + ' bg-teal-900'}
      onClick={() => { setForm(bodyDefaults('COFFEE_BAR', thickness)); setOpen(true); }}>
      <Box size={16}/><span className="sm:hidden">بدنه</span><span className="max-sm:sr-only">یونیت، کافی‌بار و جزیره</span>
    </button>
    {open && <GuideDialog title="ساخت بدنه (میلی‌متر)" close={() => setOpen(false)}
      submitLabel={unit ? 'ساخت یونیت' : island ? 'ساخت جزیره' : 'ساخت کافی‌بار'}
      apply={() => {
        const store = useStudioStore.getState();
        const body = createBoardBody(form, store.draft);
        if (unit || form.drawers) validateUnit(body,store.draft);
        store.addRow(body);
        store.focusPartForEditing({ rowId: body.studioRowId, faceId: null });
        created();
      }}>
      <div className="grid grid-cols-3 gap-2">
        {(['COFFEE_BAR', 'ISLAND', 'UNIT'] as BodyKind[]).map(kind =>
          <button key={kind} type="button" data-testid={'body-' + kind} aria-pressed={kind === form.kind}
            className={button} onClick={() => { if (form.kind !== kind) setForm(bodyDefaults(kind, thickness)); }}>
            {kind === 'UNIT' ? <><PanelsTopLeft size={16}/>یونیت</> : kind === 'ISLAND' ? <><LayoutPanelTop size={16}/>جزیره</> : <><Coffee size={16}/>کافی‌بار</>}
          </button>)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {dimension('length', 'عرض کل')}{dimension('depth', 'عمق کل')}{dimension('height', 'ارتفاع کل')}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {stock('thickness', 'ورق بدنه')}{dimension('plinth', 'ارتفاع پاخور')}
        {!unit && (island ? stock('top', 'ورق صفحه') : dimension('lower', 'ارتفاع یونیت پایین'))}
        {!unit && (island ? dimension('overhang', 'پیش‌آمدگی پشت') : dimension('shelf', 'ارتفاع طبقه از زمین'))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs">نمای یونیت
          <select data-testid="body-front" className="rounded-md border border-slate-600 bg-[#14181f] p-2"
            value={form.drawers ? 'drawers' : form.doors ? 'door' : 'open'}
            onChange={e => setForm({ ...form, drawers: e.target.value==='drawers'?3:0,
              doors:e.target.value==='door'?2:0 })}>
            <option value="door">درب</option><option value="drawers">کشو</option><option value="open">باز</option>
          </select>
        </label>
        {form.drawers > 0 ? <NumberChoice label="تعداد کشو" id="body-drawers" min={1} max={6}
          value={form.drawers} change={drawers=>setForm({...form,drawers})}/> :
          form.doors > 0 && <NumberChoice label="تعداد درب" id="body-doors" min={1} max={4}
          value={form.doors} change={doors=>setForm({...form,doors})}/>}
      </div>
      {island && <p className="text-xs text-slate-300">پیش‌آمدگی جلو ۳۰ میلی‌متر است.</p>}
    </GuideDialog>}
  </>;
}

export function BoardFurniture({ row, model }: { row: StudioRow; model: boolean }) {
  const draft = useStudioStore(s => s.draft);
  const focus = useStudioStore(s => s.focusPartForEditing);
  const faceId = useStudioStore(s => s.activeFaceId);
  const [edit, setEdit] = React.useState<'body' | 'properties' | 'part' | null>(null);
  const [side, setSide] = React.useState(false);
  const [inside, setInside] = React.useState(false);
  const solved = React.useMemo(() => solveParametricAssembly(assemblyOf(row), {
    projectSettings: draft.projectSettings, defaultThicknessMm: draft.projectDefaults.thicknessMm,
  }), [row, draft.projectSettings, draft.projectDefaults.thicknessMm]);
  const parts = solved.parts;
  const entries = React.useMemo(() => {
    const cfg = assemblyOf(row).furnitureConfig as unknown as ParametricFurnitureConfig;
    const groups = new Map<string, { label: string; items: typeof parts }>();
    const list: { label: string; items: typeof parts }[] = [];
    for (const p of parts) {
      const match = /^zone-(.+)-drawer-(\d+)-(front|side-left|side-right|back|bottom|slides)$/.exec(p.partKey);
      if (!match) {
        list.push({ label: '', items: [p] });
        continue;
      }
      const key = match[1] + ':' + match[2];
      let group = groups.get(key);
      if (!group) {
        const index = cfg.zones?.findIndex(z => z.id === match[1]) ?? -1;
        const prefix = index >= 0 && cfg.zones.length > 1 ? 'دهانه ' + (index + 1) + ' · ' : '';
        group = { label: prefix + 'کشو ' + match[2], items: [] };
        list.push(group);
        groups.set(key, group);
      }
      group.items.push(p);
    }
    return list;
  }, [row, parts]);
  const selected = parts.find(p => faceId?.startsWith('part:' + p.partId + ':'));
  const select = (id: string) => focus({ rowId: row.studioRowId, faceId: 'part:' + id + ':FRONT' });
  const partButton = (p: typeof parts[number]) =>
    <button type="button" key={p.partId} aria-pressed={p === selected}
      data-testid={'body-part-' + p.partId} className={button + ' justify-start text-right'}
      onClick={() => select(p.partId)}>{p.label}</button>;
  const locked = isPartOrLayerLocked(draft, row.studioRowId, selected?.partId);
  const drawings = parts.filter(p => p.layerVisible && !p.visibilityFlags?.hiddenInScene &&
    !(inside && p.layerId === 'layer-facade' && p.semanticRole !== 'COUNTERTOP')).map(p => {
    const pos = p.localTransformMm, size = p.worldBoxDimsMm;
    const w = side ? size.depthMm : size.widthMm;
    return {
      p, w, h: size.heightMm, z: side ? pos.xMm : pos.zMm,
      x: (side ? -pos.zMm : pos.xMm) - w/2, y: -pos.yMm - size.heightMm/2,
    };
  }).sort((a,b) => a.z - b.z);
  const left = Math.min(0, ...drawings.map(r => r.x)), top = Math.min(0, ...drawings.map(r => r.y));
  const width = Math.max(0, ...drawings.map(r => r.x + r.w)) - left;
  const height = Math.max(0, ...drawings.map(r => r.y + r.h)) - top;
  const compiled = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === row.studioRowId));
  const issue = (compiled?.dfmIssues ?? solved.issues).find(i => i.severity === 'BLOCKED');
  return <div data-testid="board-furniture" className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
    <aside className={sidebarStyle} aria-label="قطعات بدنه">
      <div className="flex items-center justify-between gap-2">
        <strong className="truncate text-sm">{row.label}</strong>
        <span className="shrink-0 text-slate-300">{parts.length} قطعه</span>
      </div>
      <BoardUnits row={row} className={button + ' bg-teal-900'}/>
      <button type="button" data-testid="body-edit" className={button}
        disabled={!!row.locked} onClick={() => setEdit('body')}><PencilLine size={14}/>ابعاد و اجزای بدنه</button>
      {issue && <p role="alert" className="text-amber-200">{issue.message}</p>}
      {selected && <div className="grid gap-2 rounded-lg border border-teal-400/40 bg-teal-900/25 p-2">
        <strong>{selected.label}</strong>
        <span dir="ltr" className="text-center tabular-nums">{selected.computedFinishedDimsMm.widthMm} × {selected.computedFinishedDimsMm.heightMm} × {selected.effectiveThicknessMm} mm</span>
        <BoardHardware key={selected.partId} row={row} selectedId={selected.partId}/>
        <button type="button" data-testid="body-part-properties" className={button}
          onClick={() => setEdit('properties')}>مشخصات قطعه</button>
        <button type="button" data-testid="body-part-edit" className={button} disabled={locked}
          onClick={() => setEdit('part')}>{locked ? 'قطعه قفل است' : 'طرح و ابزار این قطعه'}</button>
      </div>}
      <div className="grid gap-1">
        {entries.map(({ label, items }) => label ? (
          <details key={items[0].partId} open={selected && items.includes(selected)}
            className="rounded-md border border-[#405768] bg-[#11212c] open:border-teal-700">
            <summary className="cursor-pointer px-2 py-2.5 text-xs text-teal-100"
              data-testid={'drawer-group-' + items[0].partKey}>{label}</summary>
            <div className="grid gap-1 px-1 pb-1">{items.map(partButton)}</div>
          </details>
        ) : partButton(items[0]))}
      </div>
    </aside>
    {model ? <div className="min-h-0 min-w-0 flex-1 overflow-auto"><StudioViewer3DLazy/></div> :
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center gap-2 bg-[#0d1922] p-3">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <button type="button" className={button} aria-pressed={!side && !inside} onClick={() => {setSide(false); setInside(false);}}>روبه‌رو</button>
          <button type="button" className={button} data-testid="body-side" aria-pressed={side} onClick={() => {setSide(true); setInside(false);}}>کنار</button>
          <button type="button" className={button} data-testid="body-inside" aria-pressed={inside}
            onClick={() => {setSide(false); setInside(true);}}>داخل</button>
          <span className="text-slate-300">نمای شماتیک</span>
          <span dir="ltr" data-testid="body-extent" className="tabular-nums text-teal-200">{+width.toFixed(2)} × {+height.toFixed(2)} mm</span>
        </div>
        <svg className="min-h-0 w-full flex-1" viewBox={[left-40,top-40,width+80,height+80].join(' ')} aria-label="نمای بدنه">
          {drawings.map(({ p, x, y, w, h }) => <rect key={p.partId} data-testid={'body-view-' + p.partId}
            x={x} y={y} width={w} height={h} vectorEffect="non-scaling-stroke"
            onClick={() => select(p.partId)} fill={p === selected ? '#196e68' : '#213c50'}
            stroke={p === selected ? '#5eead4' : '#91b6cb'} strokeWidth={p === selected ? 2 : 1}
            className="cursor-pointer hover:fill-teal-800"><title>{p.label}</title></rect>)}
        </svg>
      </div>}
    <Dialog open={!!edit} onOpenChange={open => { if (!open) setEdit(null); }}>
      <DialogContent dir="rtl" className="dark max-h-[90dvh] overflow-y-auto border-slate-700 bg-[#132430] text-slate-100 [color-scheme:dark]">
        <DialogTitle className="pe-10 text-base">{edit === 'body' ? row.label : selected?.label}</DialogTitle>
        <DialogDescription className="sr-only">مشخصات و ابزار طراحی</DialogDescription>
        {edit === 'body' && !row.locked && <InspectorParametricAssemblyTab />}
        {edit === 'properties' && selected && <InspectorParametricPartCard onOpenFace={() => setEdit('part')} />}
        {edit === 'part' && selected && !locked && <InspectorFaceCanvasTab />}
      </DialogContent>
    </Dialog>
  </div>;
}
