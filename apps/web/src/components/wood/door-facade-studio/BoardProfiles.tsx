'use client';

import * as React from 'react';
import { Spline } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { sidebarStyle } from './BoardControls';
import { ColumnFaceEditor } from './ColumnFaceEditor';
import { Dimension, GuideDialog, field } from './DesignControls';
import { InspectorColumnCurveTab } from './InspectorColumnCurveTab';
import { InspectorFaceCanvasTab, listColumnFaces } from './InspectorFaceCanvasTab';
import { Stage2DSeamPlanSvg } from './Stage2DSeamPlanSvg';
import { Stage2DTopPlanSvg } from './Stage2DTopPlanSvg';
import { StudioViewer3DLazy } from './StudioViewer3DLazy';
import { createBoardProfile, profileDefaults, profileNames, type ProfileKind } from './board-profiles';
import { formatMmForUnit } from './shorthand-parser';
import { isPartOrLayerLocked, useStudioStore } from './studio-store';

const button = 'inline-flex min-h-9 items-center justify-center gap-1 rounded-md border border-[#405768] px-2 text-xs text-slate-100 hover:border-teal-300 aria-pressed:border-teal-300 aria-pressed:bg-teal-300/15 disabled:opacity-50';

export function NewProfile({ created }: { created: (row: StudioRow) => void }) {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState(() => profileDefaults('arch'));
  const { kind, width, height, rise } = form;
  const dimension = (key: 'width' | 'height' | 'rise' | 'depth' | 'radius', label: string) =>
    <Dimension label={label} value={form[key]} change={n => setForm({ ...form, [key]: n })}/>;
  return <>
    <button type="button" className={button} data-testid="board-new-profile"
      onClick={() => { setForm(profileDefaults('arch')); setOpen(true); }}>
      <Spline size={16}/>قوس و ستون
    </button>
    {open && <GuideDialog title="قوس و ستون (میلی‌متر)" close={() => setOpen(false)}
      model={draft=>({rows:[createBoardProfile(form,draft)]})}
      submitLabel={'ساخت ' + profileNames[kind]} apply={() => {
        const store = useStudioStore.getState();
        const row = createBoardProfile(form, store.draft);
        store.addRow(row);
        created(row);
      }}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(Object.keys(profileNames) as ProfileKind[]).map(key =>
          <button type="button" key={key} className={button} data-testid={'profile-' + key}
            aria-pressed={kind === key} onClick={() => {
              if (kind !== key) setForm(profileDefaults(key));
            }}>{profileNames[key]}</button>)}
      </div>
      <div key={kind} className="grid grid-cols-2 gap-3">
        {dimension('width', kind === 'curve' ? 'دهانه' : kind === 'polygon' ? 'قطر دایره داخلی' : 'عرض')}
        {dimension('height', 'ارتفاع کل')}
        {(kind === 'arch' || kind === 'curve') && dimension('rise', 'خیز قوس')}
        {(kind === 'box' || kind === 'fillet') && dimension('depth', 'عمق')}
        {kind === 'fillet' && dimension('radius', 'شعاع دو گوشه جلو')}
        {kind === 'polygon' && <label className="grid gap-1 text-xs">تعداد ضلع
          <select className={field} data-testid="profile-sides" value={form.sides}
            onChange={e => setForm({ ...form, sides: Number(e.target.value) })}>
            {Array.from({ length: 10 }, (_,i) => <option value={i+3} key={i}>{(i+3).toLocaleString('fa-IR')}</option>)}
          </select>
        </label>}
        {kind === 'curve' && <label className="grid gap-1 text-xs">جهت خم
          <select className={field} data-testid="profile-direction" value={form.concave ? 'in' : 'out'}
            onChange={e => setForm({ ...form, concave: e.target.value === 'in' })}>
            <option value="out">محدب</option><option value="in">مقعر</option>
          </select>
        </label>}
      </div>
      {kind === 'arch' && rise > 0 && rise <= width/2 && rise < height && <svg aria-label="نمای پنل قوسی"
        viewBox={`0 0 ${width} ${height}`} className="h-32 w-full rounded-md bg-[#0d1922] p-2">
        <path d={`M0 ${height} H${width} V${rise} A${width**2/(8*rise)+rise/2} ${width**2/(8*rise)+rise/2} 0 0 0 0 ${rise} Z`}
          fill="#60d5c5"/>
      </svg>}
    </GuideDialog>}
  </>;
}

export function BoardProfile({ row, model }: { row: StudioRow; model: boolean }) {
  const id = row.studioRowId;
  const compiled = useStudioStore(s => s.compiledPlan.rows.find(item => item.studioRowId === id));
  const active = useStudioStore(s => s.activeFaceId);
  const displayUnit = useStudioStore(s => s.displayUnit);
  const focus = useStudioStore(s => s.focusPartForEditing);
  const locked = useStudioStore(s => isPartOrLayerLocked(s.draft, id));
  const [edit, setEdit] = React.useState<'geometry' | 'surface' | null>(null);
  const [open, setOpen] = React.useState(false);
  const faces = React.useMemo(() => listColumnFaces(row), [row]);
  const chain = (row.spec.columnSpec as { kind?: string } | undefined)?.kind === 'STAVE_CHAIN';
  const Plan = chain ? Stage2DTopPlanSvg : Stage2DSeamPlanSvg;
  const issue = compiled?.dfmIssues.find(i => i.severity === 'BLOCKED');
  const curve = row.kind === 'CURVE_ARCH' && compiled?.curveDevelopments[0];
  const select = (faceId: string) => focus({ rowId: id, faceId });
  const fmt = (mm: number) => formatMmForUnit(mm, displayUnit);
  return <div data-testid="board-profile" className="flex min-h-0 flex-1 max-sm:flex-col-reverse">
    <aside className={sidebarStyle} aria-label="مشخصات قطعه">
      <strong className="text-sm">{row.label}</strong>
      {locked && <p className="text-amber-200">قطعه قفل است.</p>}
      {issue && <p role="alert" className="text-amber-200">{issue.message}</p>}
      {curve && <div className="flex justify-between">
        <span>شعاع {fmt(curve.finishedRadiusMm)} {displayUnit}</span>
        <span dir="ltr">{+curve.sweepDeg.toFixed(2)}°</span>
      </div>}
      <button type="button" className={button} disabled={locked} data-testid="profile-geometry"
        onClick={() => setEdit('geometry')}>{row.kind === 'COLUMN' ? 'ابعاد و فرم ستون' : 'ابعاد و روش خم'}</button>
      {row.kind === 'CURVE_ARCH' && <button type="button" className={button} disabled={locked}
        data-testid="profile-surface" onClick={() => setEdit('surface')}>طرح روی هلال</button>}
      {!!faces.length && <>
        <div className="flex justify-between text-slate-300">
          <span>{chain ? 'ویرایش لت' : 'ویرایش ضلع'}</span><span>ابعاد ({displayUnit})</span>
        </div>
        <div className="grid gap-1.5">
          {faces.map((face,i) => <button key={face.faceId} type="button" data-testid={'profile-face-' + i}
            className={button + ' !justify-between'} aria-pressed={active === face.faceId}
            onClick={() => { select(face.faceId); setOpen(true); }}>
            <span>{chain ? 'لت' : 'ضلع'} {(i+1).toLocaleString('fa-IR')}</span>
            <span dir="ltr">{fmt(face.widthMm)} × {fmt(face.heightMm)}</span>
          </button>)}
        </div>
        <ColumnFaceEditor row={row} displayUnit={displayUnit} compiled={compiled}
          open={open} setOpen={setOpen} showTrigger={false}/>
      </>}
    </aside>
    <div className="min-h-0 min-w-0 flex-1 overflow-auto bg-[#0d1922] [container-type:size]">
      {model ? <StudioViewer3DLazy/> :
        <Plan row={row} compiledRow={compiled ?? null} activeFaceId={active} displayUnit={displayUnit}
          onSelectFace={select} className={chain
            ? 'mx-auto max-w-[max(240px,calc(127cqh-48px))] p-2'
            : 'mx-auto max-w-[max(270px,calc(163cqh-86px))] p-2'}/>}
    </div>
    <Dialog open={!!edit} onOpenChange={value => { if (!value) setEdit(null); }}>
      <DialogContent dir="rtl" className="dark max-h-[90dvh] overflow-auto border-slate-700 bg-[#132430] text-slate-100 [color-scheme:dark]">
        <DialogTitle className="pe-10 text-base">{row.label}</DialogTitle>
        <DialogDescription className="sr-only">مشخصات و ابزار طراحی</DialogDescription>
        {!locked && edit === 'geometry' && <InspectorColumnCurveTab compact/>}
        {!locked && edit === 'surface' && <InspectorFaceCanvasTab/>}
      </DialogContent>
    </Dialog>
  </div>;
}
