'use client';

import * as React from 'react';
import { Link2, Unlink } from 'lucide-react';
import {
  boardMateAxes, boardMateSchema, boardMateSize, boardPanelRole, boardPanelRoles, shelfMateFace,
  type BoardMate, type BoardMateBox, type StudioRow,
} from '@warehouse-os/wood-engine';
import { GuideDialog, field } from './DesignControls';
import { useStudioStore } from './studio-store';
import { mountFor } from './board-assembly';
import { panelBox } from './panel-layout';
import { prepareMate, snapPanel } from './board-snap';

const faces = { RIGHT:'راست', LEFT:'چپ', TOP:'بالا', BOTTOM:'زیر', FRONT:'جلو', BACK:'پشت' };
const axes = { x:['عرض','چپ','راست'], y:['ارتفاع','پایین','بالا'], z:['عمق','پشت','جلو'] };
type Axis = keyof typeof axes;
type Preview = ReturnType<typeof prepareMate>;

function pointOnFace(fraction:number, span:number, size:number) {
  const clearance = (span-size)/2;
  if (fraction<=0.06) return {align:'MIN',offset:0} as const;
  if (fraction>=0.94) return {align:'MAX',offset:0} as const;
  if (Math.abs(fraction-0.5)<0.04) return {align:'CENTER',offset:0} as const;
  const shift=(fraction-0.5)*span;
  if (clearance>0 && Math.abs(shift)>=clearance) return {align:shift<0?'MIN':'MAX',offset:0} as const;
  return {align:'CENTER',offset:Math.round(shift*1000)/1000} as const;
}

function FaceTarget({form,base,row,stock,set}:{
  form:BoardMate; base:StudioRow; row:StudioRow; stock?:number; set:(change:Partial<BoardMate>)=>void;
}) {
  const [,,u,v]=boardMateAxes[form.face];
  const surface=boardMateSize(base,stock), piece=boardMateSize(row,stock);
  if (!surface || !piece) return null;
  const center=(align:BoardMate['alignU'],offset:number,axis:Axis)=>
    50+100*((align==='MIN'?-1:align==='MAX'?1:0)*(surface[axis]-piece[axis])/2+
      (Number.isFinite(offset)?offset:0))/surface[axis];
  const x=center(form.alignU,form.offsetU,u), y=center(form.alignV,form.offsetV,v);
  const w=piece[u]/surface[u]*100, h=piece[v]/surface[v]*100;
  return <div className="space-y-1 text-xs text-slate-300">
    <span>روی سطح کلیک کنید یا تراز را از فهرست انتخاب کنید.</span>
    <button type="button" dir="ltr" data-testid="mate-target" aria-label="انتخاب محل اتصال با کلیک، اینتر برای مرکز"
      className="relative block h-24 w-full cursor-crosshair overflow-hidden rounded-md border border-sky-600 bg-sky-950 text-[11px] focus-visible:outline-teal-300"
      onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        const a=pointOnFace(e.detail?(e.clientX-rect.left)/rect.width:0.5,surface[u],piece[u]);
        const b=pointOnFace(e.detail?1-(e.clientY-rect.top)/rect.height:0.5,surface[v],piece[v]);
        set({alignU:a.align,alignV:b.align,offsetU:a.offset,offsetV:b.offset});
      }}>
      <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-sky-700"/>
      <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-sky-700"/>
      <span className="absolute border border-teal-300 bg-teal-300/25"
        style={{left:(x-w/2)+'%',bottom:(y-h/2)+'%',width:w+'%',height:h+'%'}}/>
      <span className="absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-teal-200" style={{left:x+'%',bottom:y+'%'}}/>
      <span className="absolute inset-y-0 left-2 flex items-center">{axes[u][1]}</span>
      <span className="absolute inset-y-0 right-2 flex items-center">{axes[u][2]}</span>
      <span className="absolute inset-x-0 top-1">{axes[v][2]}</span>
      <span className="absolute inset-x-0 bottom-1">{axes[v][1]}</span>
    </button>
  </div>;
}

function View({ boxes, source, host, conflicts, horizontal, vertical, label }: {
  boxes: BoardMateBox[]; source: string; host: string; conflicts: Preview['conflicts'];
  horizontal: Axis; vertical: Axis; label: string;
}) {
  const rects = boxes.map(({id,positionMm:p,size:s}) => ({
    id, x:p[horizontal]-s[horizontal]/2, y:-p[vertical]-s[vertical]/2,
    width:s[horizontal], height:s[vertical],
  }));
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
  const width = Math.max(...rects.map(r => r.x+r.width))-x;
  const height = Math.max(...rects.map(r => r.y+r.height))-y;
  const margin = Math.max(width,height)*0.08;
  const red = new Set(conflicts.flatMap(c => [c.a,c.b]));
  return <figure className="rounded-lg border border-slate-600 bg-[#0e1d28] p-2">
    <figcaption className="text-xs text-slate-300">{label}</figcaption>
    <svg className="h-28 w-full" aria-label={label}
      viewBox={[x-margin,y-margin,width+2*margin,height+2*margin].join(' ')}>
      {rects.map(({id,...rect}) => {
        const color = red.has(id) ? '#fb7185' : id === source ? '#5eead4' : id === host ? '#7dd3fc' : '#94a3b8';
        return <rect key={id} {...rect} fill={color} fillOpacity={id === source ? 0.65 : 0.22}
          stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>;
      })}
    </svg>
  </figure>;
}

export function BoardMateDialog({ row, show, host }: { row: StudioRow; show: (id:string) => void; host?: StudioRow }) {
  const current = useStudioStore(s => s.draft);
  const draft = React.useMemo(() => host ? {...current,rows:current.rows.map(r =>
    r.studioRowId === row.studioRowId ? row : r.studioRowId === host.studioRowId ? host : r)} : current,
    [current,row,host]);
  const id = row.studioRowId;
  const problem = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === id)
    ?.dfmIssues.find(i => i.anchor.field === 'boardMate')?.message);
  const [form,setForm] = React.useState<BoardMate>();
  const choices = React.useMemo(() => draft.rows.filter(r => r.studioRowId !== id && (!host || r === host) &&
    panelBox(r) && boardMateSize(r,draft.projectDefaults.thicknessMm)), [draft,id,host]);
  const preview = React.useMemo(() => {
    if (!form) return;
    try { return prepareMate(draft,id,form); }
    catch (err) { return err instanceof Error ? err.message : 'اطلاعات اتصال نامعتبر است.'; }
  },[draft,id,form]);
  const editing = row.spec.boardMate !== undefined;
  if (!editing && (!choices.length || !boardMateSize(row,draft.projectDefaults.thicknessMm) ||
      mountFor(draft.rows,id))) return null;
  function suggest(target:StudioRow, side?:BoardMate['face']) {
    const face = side ?? shelfMateFace(row,target) ?? 'RIGHT';
    const role=boardPanelRole(row.spec);
    const alignU = (face==='TOP'||face==='BOTTOM') && (role==='SIDE_LEFT'||role==='SIDE_RIGHT')
      ? role==='SIDE_LEFT'?'MIN':'MAX' : 'CENTER';
    return boardMateSchema.parse({hostId:target.studioRowId,face,alignU});
  }
  function open() {
    const existing = boardMateSchema.safeParse(row.spec.boardMate);
    if (existing.success) return setForm(existing.data);
    if (editing) return setForm({...boardMateSchema.parse({hostId:id,face:'RIGHT'}),hostId:''});
    if (host) return setForm(suggest(host));
    const box = panelBox(row);
    const snap = box && snapPanel(draft.rows,id,box,0.01);
    const target=choices.find(r=>r.studioRowId===snap?.hostId) ?? choices.find(r=>shelfMateFace(row,r)) ?? choices[0];
    setForm(suggest(target,shelfMateFace(row,target) ?? snap?.face));
  }
  const button = <button type="button" data-testid={host ? 'pair-board-mate' : 'board-mate'} title={problem ?? 'اتصال به سطح قطعه دیگر'}
    className={'inline-flex h-9 items-center gap-1 rounded-md border px-2 text-xs ' +
      (problem ? 'border-amber-300 text-amber-200' : 'border-teal-700 bg-teal-900 text-teal-100 hover:border-teal-300')}
    onClick={open}><Link2 size={16}/>{editing ? 'ویرایش اتصال' : host ? 'مونتاژ دو قطعه' : 'اتصال'}</button>;
  if (!form) return button;
  const close = () => setForm(undefined);
  const set = (patch: Partial<BoardMate>) => setForm({...form,...patch});
  const [normal,,u,v] = boardMateAxes[form.face];
  const base = choices.find(r => r.studioRowId === form.hostId);
  const face = base && shelfMateFace(row,base);
  const canInsert = face === form.face || (face === 'TOP' && form.face === 'BOTTOM');
  const error = typeof preview === 'string' ? preview : preview?.error;
  function commit(change: BoardMate | null) {
    const state = useStudioStore.getState();
    if (state.draft !== current) throw Error('قطعات تغییر کرده‌اند. دوباره انتخاب کنید.');
    const next = prepareMate(draft,id,change);
    if (next.error) throw Error(next.error);
    if (host) {
      const sources = current.rows.filter(r => r.studioRowId === id || r.studioRowId === host.studioRowId);
      if (sources.length !== 2 || !state.replaceBoardPanels(sources,[next.row,host],'mount'))
        throw Error('امکان تغییر این دو قطعه وجود ندارد.');
    } else state.updateRow(id,() => next.row);
    show(id);
    close();
  }
  function name(r: StudioRow) {
    const role = boardPanelRole(r.spec);
    return [draft.rows.indexOf(r)+1, r.label || (role ? boardPanelRoles[role].labelFa :
      r.spec.productCategory === 'DOOR' ? 'درب' : 'پنل'), String(r.spec.widthMm)+' × '+String(r.spec.heightMm)].join(' · ');
  }
  const alignment = (axis: Axis, key: 'alignU'|'alignV') =>
    <label className="grid min-w-0 gap-1.5 text-xs">تراز {axes[axis][0]}
      <select className={field} data-testid={'mate-'+key} value={form[key]}
        onChange={e => set({[key]:e.target.value,[key==='alignU'?'offsetU':'offsetV']:0})}>
        <option value="MIN">{axes[axis][1]}</option><option value="CENTER">وسط</option>
        <option value="MAX">{axes[axis][2]}</option>
      </select>
    </label>;
  const number = (label:string, key:'offsetU'|'offsetV'|'gapMm') =>
    <label className="grid min-w-0 gap-1.5 text-xs">{label}
      <input type="number" dir="ltr" className={field} step="any" min={key === 'gapMm' ? 0 : undefined}
        data-testid={'mate-'+key} required value={Number.isFinite(form[key]) ? form[key] : ''}
        onChange={e => set({[key]:e.target.valueAsNumber})}/>
    </label>;
  return <>{button}
    <GuideDialog title="اتصال قطعات (میلی‌متر)" close={close} apply={() => commit(form)}
      model={()=>{
        if (!preview || typeof preview==='string' || error) throw Error(error||'اتصال معتبر نیست.');
        return {rows:host?[preview.row,host]:[preview.row],active:id};
      }}
      disabled={!!error} submitLabel="ثبت اتصال">
      <div className="grid grid-cols-2 items-end gap-3 text-xs">
        <div className="grid gap-1.5 text-teal-200">قطعه انتخابی<span className="py-2">{name(row)}</span></div>
        <label className="grid min-w-0 gap-1.5 text-sky-200">قطعه پایه
          <select className={field} data-testid="mate-host" disabled={!!host} value={form.hostId}
            onChange={e => setForm(suggest(choices.find(r=>r.studioRowId===e.target.value)!))}>
            {!choices.some(r => r.studioRowId === form.hostId) && <option value={form.hostId}>پایه در دسترس نیست</option>}
            {choices.map(r => <option key={r.studioRowId} value={r.studioRowId}>{name(r)}</option>)}
          </select>
        </label>
      </div>
      <div className="text-xs text-slate-300">سطح اتصال روی پایه را انتخاب کنید.</div>
      <div className="grid grid-cols-3 gap-1 sm:grid-cols-6" role="group" aria-label="سطح پایه">
        {(Object.keys(faces) as BoardMate['face'][]).map(face =>
          <button type="button" className="rounded-md border border-slate-600 py-2 text-xs hover:border-teal-400 aria-pressed:border-teal-300 aria-pressed:bg-teal-800"
            aria-pressed={form.face === face} key={face} data-testid={'mate-'+face}
            onClick={() => {if (base && face!==form.face) setForm(suggest(base,face));}}>{faces[face]}</button>)}
      </div>
      {base && <FaceTarget form={form} row={row} base={base} stock={draft.projectDefaults.thicknessMm} set={set}/>}
      {preview && typeof preview !== 'string' && preview.boxes.length > 0 &&
        <div className="grid grid-cols-2 gap-2" data-testid="mate-preview">
          <View {...preview} source={id} host={form.hostId} horizontal={normal === 'z' ? 'z' : 'x'}
            vertical="y" label={normal === 'z' ? 'از کنار' : 'از روبه‌رو'}/>
          <View {...preview} source={id} host={form.hostId} horizontal="x" vertical="z" label="از بالا"/>
        </div>}
      <div className="grid grid-cols-3 gap-2">
        {number('فاصله','gapMm')}{alignment(u,'alignU')}{alignment(v,'alignV')}
      </div>
      {canInsert && base && <div className="space-y-2 rounded-md border border-sky-700 bg-sky-950/40 p-3 text-xs">
        <label className="flex items-center justify-between gap-2">
          عمق ورود {face === 'TOP' ? 'دیواره در طبقه' : 'طبقه در دیواره'} (mm)
          <input type="number" dir="ltr" min={0} step="0.001" required className={field + ' max-w-24'}
            data-testid="mate-insertion" value={Number.isNaN(form.insertionMm) ? '' : form.insertionMm ?? 0}
            onChange={e => set({insertionMm:e.target.valueAsNumber})}/>
        </label>
        <p>ضخامت پایه <bdi>{Number(base.spec.thicknessMm ?? draft.projectDefaults.thicknessMm ?? 16)} mm</bdi> است. اندازهٔ برش هر دو قطعه حفظ می‌شود.</p>
        {!!form.insertionMm && <p className="text-amber-200">این ورود فقط در مدل ثبت می‌شود. شیار خودکار ایجاد نمی‌شود و کنترل ساخت برای ورود مثبت مسدود است.</p>}
      </div>}
      <details className="text-xs" open={!!form.offsetU || !!form.offsetV || undefined}>
        <summary className="cursor-pointer text-slate-300">جابه‌جایی دقیق</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {number(axes[u][0]+' (+ به '+axes[u][2]+')','offsetU')}
          {number(axes[v][0]+' (+ به '+axes[v][2]+')','offsetV')}
        </div>
      </details>
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {editing && <button type="button" data-testid="mate-detach" className="flex items-center gap-1 text-xs text-rose-300"
        onClick={() => commit(null)}><Unlink size={15}/>جدا کردن قطعه</button>}
    </GuideDialog>
  </>;
}
