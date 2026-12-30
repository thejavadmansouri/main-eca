'use client';

import * as React from 'react';
import { Link2, Unlink } from 'lucide-react';
import {
  boardMateAxes, boardMateSchema, boardMateSize, boardPanelRole, boardPanelRoles,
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

export function BoardMateDialog({ row, show }: { row: StudioRow; show: (id:string) => void }) {
  const draft = useStudioStore(s => s.draft);
  const id = row.studioRowId;
  const problem = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === id)
    ?.dfmIssues.find(i => i.anchor.field === 'boardMate')?.message);
  const [form,setForm] = React.useState<BoardMate>();
  const choices = React.useMemo(() => draft.rows.filter(r => r.studioRowId !== id &&
    panelBox(r) && boardMateSize(r,draft.projectDefaults.thicknessMm)), [draft,id]);
  const preview = React.useMemo(() => {
    if (!form) return;
    try { return prepareMate(draft,id,form); }
    catch (err) { return err instanceof Error ? err.message : 'اطلاعات اتصال نامعتبر است.'; }
  },[draft,id,form]);
  const editing = row.spec.boardMate !== undefined;
  if (!editing && (!choices.length || !boardMateSize(row,draft.projectDefaults.thicknessMm) ||
      mountFor(draft.rows,id))) return null;
  function open() {
    const existing = boardMateSchema.safeParse(row.spec.boardMate);
    if (existing.success) return setForm(existing.data);
    if (editing) return setForm({...boardMateSchema.parse({hostId:id,face:'RIGHT'}),hostId:''});
    const box = panelBox(row);
    const snap = box && snapPanel(draft.rows,id,box,0.01);
    setForm(boardMateSchema.parse({hostId:snap?.hostId ?? choices[0].studioRowId,face:snap?.face ?? 'RIGHT'}));
  }
  const button = <button type="button" data-testid="board-mate" title={problem ?? 'اتصال به سطح قطعه دیگر'}
    className={'inline-flex h-9 items-center gap-1 rounded-md border px-2 text-xs ' +
      (problem ? 'border-amber-300 text-amber-200' : 'border-teal-700 bg-teal-900 text-teal-100 hover:border-teal-300')}
    onClick={open}><Link2 size={16}/>{problem ? 'اصلاح اتصال' : editing ? 'ویرایش اتصال' : 'اتصال'}</button>;
  if (!form) return button;
  const close = () => setForm(undefined);
  const set = (patch: Partial<BoardMate>) => setForm({...form,...patch});
  const [normal,,u,v] = boardMateAxes[form.face];
  const error = typeof preview === 'string' ? preview : preview?.error;
  function commit(change: BoardMate | null) {
    const state = useStudioStore.getState();
    if (state.draft !== draft) throw Error('قطعات تغییر کرده‌اند. دوباره انتخاب کنید.');
    const next = prepareMate(draft,id,change);
    if (next.error) throw Error(next.error);
    state.updateRow(id,() => next.row);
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
      <select className={field} data-testid={'mate-'+key} value={form[key]} onChange={e => set({[key]:e.target.value})}>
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
      disabled={!!error} submitLabel="ثبت و نمایش سه‌بعدی">
      <div className="grid grid-cols-2 items-end gap-3 text-xs">
        <div className="grid gap-1.5 text-teal-200">قطعه انتخابی<span className="py-2">{name(row)}</span></div>
        <label className="grid min-w-0 gap-1.5 text-sky-200">قطعه پایه
          <select className={field} data-testid="mate-host" value={form.hostId} onChange={e => set({hostId:e.target.value})}>
            {!choices.some(r => r.studioRowId === form.hostId) && <option value={form.hostId}>پایه در دسترس نیست</option>}
            {choices.map(r => <option key={r.studioRowId} value={r.studioRowId}>{name(r)}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-3 gap-1 sm:grid-cols-6" role="group" aria-label="سطح پایه">
        {(Object.keys(faces) as BoardMate['face'][]).map(face =>
          <button type="button" className="rounded-md border border-slate-600 py-2 text-xs hover:border-teal-400 aria-pressed:border-teal-300 aria-pressed:bg-teal-800"
            aria-pressed={form.face === face} key={face} data-testid={'mate-'+face}
            onClick={() => set({face})}>{faces[face]}</button>)}
      </div>
      {preview && typeof preview !== 'string' && preview.boxes.length > 0 &&
        <div className="grid grid-cols-2 gap-2" data-testid="mate-preview">
          <View {...preview} source={id} host={form.hostId} horizontal={normal === 'z' ? 'z' : 'x'}
            vertical="y" label={normal === 'z' ? 'از کنار' : 'از روبه‌رو'}/>
          <View {...preview} source={id} host={form.hostId} horizontal="x" vertical="z" label="از بالا"/>
        </div>}
      <div className="grid grid-cols-3 gap-2">
        {number('فاصله','gapMm')}{alignment(u,'alignU')}{alignment(v,'alignV')}
      </div>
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
