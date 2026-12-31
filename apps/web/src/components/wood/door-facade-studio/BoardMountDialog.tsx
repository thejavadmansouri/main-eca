'use client';

import * as React from 'react';
import { Blocks, Plus, X } from 'lucide-react';
import { boardPanelRole, boardPanelRoles, type BoardMount } from '@warehouse-os/wood-engine';
import { GuideDialog, field } from './DesignControls';
import { useStudioStore, isPartOrLayerLocked } from './studio-store';
import { mountFor, prepareMount, startingMount, type MountSetup } from './board-assembly';

type Model = ReturnType<typeof prepareMount>['model'];

function Preview({ model }: { model: Model }) {
  const width = Math.max(...model.parts.map(p => Math.abs(p.center.x) * 2 + p.size.x));
  const height = Math.max(...model.parts.map(p => p.center.y + p.size.y / 2));
  const scale = Math.max(width, height) * 0.045;
  return <div className="rounded-lg border border-slate-600 bg-[#0d1922] p-2" data-testid="mount-preview">
    <div className="flex justify-between text-xs text-slate-300">
      <span>نمای روبه‌رو · بدنه</span>
      <span dir="ltr">{model.widthMm} × {model.heightMm} × {model.depthMm} mm</span>
    </div>
    <svg className="h-36 w-full" viewBox={[-width/2-scale,-height-scale,width+2*scale,height+2*scale].join(' ')}
      aria-label="اتصال طبقه بین دو دیواره">
      {model.parts.map(({ id, role, center, size }) =>
        <rect key={id} x={center.x-size.x/2} y={-center.y-size.y/2}
          width={size.x} height={size.y} vectorEffect="non-scaling-stroke"
          fill={role === 'DOOR' ? '#fbbf241c' : role === 'SHELF' ? '#2dd4bf' : '#325570'}
          stroke={role === 'DOOR' ? '#fbbf24' : '#a5e8ea'} />)}
    </svg>
  </div>;
}

export function BoardMountDialog({ show }: { show: (id: string) => void }) {
  const draft = useStudioStore(s => s.draft);
  const active = useStudioStore(s => s.activeRowId);
  const broken = useStudioStore(s => s.compiledPlan.rows.find(r =>
    r.dfmIssues.some(i => i.anchor.field === 'boardMount'))?.studioRowId);
  const target = active ?? broken;
  const owner = React.useMemo(() => mountFor(draft.rows, target), [draft.rows, target]);
  const problem = useStudioStore(s => s.compiledPlan.rows.find(r => r.studioRowId === owner?.anchor)
    ?.dfmIssues.find(i => i.anchor.field === 'boardMount')?.message);
  const [form, setForm] = React.useState<MountSetup>();
  const preview = React.useMemo(() => {
    if (!form) return;
    try { return prepareMount(draft, form); }
    catch (err) { return err instanceof Error ? err.message : 'اندازه‌ها را بررسی کنید.'; }
  }, [draft, form]);
  const close = () => setForm(undefined);
  const button = <button type="button" data-testid="board-mount" title={problem}
    className={'inline-flex h-9 items-center gap-1.5 rounded-md border px-2 text-xs ' +
      (problem ? 'border-amber-300 text-amber-200' : 'border-teal-700 bg-teal-900 text-teal-100 hover:border-teal-300')}
    onClick={() => setForm(startingMount(draft.rows, target))}>
    <Blocks size={16}/>{problem ? 'اصلاح مونتاژ' : owner ? 'ویرایش مونتاژ' : 'مونتاژ'}
  </button>;
  if (!form) return button;
  const { mount, choices, editing, anchor, generate } = form;
  const set = (patch: Partial<BoardMount>) => setForm({ ...form, mount: { ...mount, ...patch } });
  const rowChoice = (key: string, label: string, value: string | undefined, change: (id: string) => void, optional = false) =>
    <label className="grid min-w-0 gap-1.5 text-xs">{label}
      <select data-testid={'mount-' + key} className={field} value={value ?? ''} disabled={editing && key === 'anchor'}
        onChange={e => change(e.target.value)}>
        <option value="">{key.startsWith('shelf-') ? 'کپی طبقه اصلی' : optional ? 'ندارد' : 'انتخاب قطعه'}</option>
        {value && !choices.some(r => r.studioRowId === value) && <option value={value}>قطعه در دسترس نیست</option>}
        {choices.map(r => {
          const role = boardPanelRole(r.spec);
          const name = r.label ?? (role ? boardPanelRoles[role].labelFa : r.spec.productCategory === 'DOOR' ? 'درب' : 'پنل');
          return <option key={r.studioRowId} value={r.studioRowId}>
            {draft.rows.indexOf(r)+1} · {name} · {String(r.spec.widthMm)} × {String(r.spec.heightMm)}
          </option>;
        })}
      </select>
    </label>;
  const dimension = (key: string, label: string, value: number, change: (n: number) => void) =>
    <label className="grid min-w-0 gap-1.5 text-xs">{label}
      <input type="number" required min={0} step="any" dir="ltr" className={field} data-testid={'mount-' + key}
        value={Number.isFinite(value) ? value : ''} onChange={e => change(e.target.valueAsNumber)} />
    </label>;
  return <>{button}
    <GuideDialog title="مونتاژ بین دو دیواره (میلی‌متر)" close={close}
      model={()=>{
        if (!preview || typeof preview==='string') throw Error(preview||'انتخاب قطعات را بررسی کنید.');
        return {rows:preview.results,active:form.anchor};
      }}
      submitLabel={editing ? 'ثبت تغییرات' : 'مونتاژ و نمایش سه‌بعدی'} apply={() => {
        const state = useStudioStore.getState();
        if (typeof preview === 'string' || !preview || state.draft !== draft) throw Error('انتخاب قطعات را بررسی کنید.');
        if (!state.replaceBoardPanels(preview.sources, preview.results, 'mount')) throw Error('قطعه قفل است.');
        show(anchor);
      }}>
      {preview && typeof preview !== 'string' && <Preview model={preview.model}/>}
      <div className="grid grid-cols-2 gap-3">
        {rowChoice('anchor','طبقه اصلی',anchor,id => setForm({ ...form, anchor: id }))}
        {dimension('elevation','زیر طبقه از زمین',mount.elevationMm,elevationMm => set({ elevationMm }))}
        {!editing && <label className="col-span-2 flex items-center gap-2 text-xs">
          <input type="checkbox" data-testid="mount-generate" checked={generate}
            onChange={e => setForm({ ...form, generate: e.target.checked })}/>ساخت دو دیواره از ورق پروژه
        </label>}
        {generate ? dimension('height','ارتفاع دیواره‌ها',form.height,height => setForm({ ...form, height })) : <>
          {rowChoice('left','دیواره چپ',mount.left,left => set({ left }))}
          {rowChoice('right','دیواره راست',mount.right,right => set({ right }))}
        </>}
        {dimension('setback','عقب‌نشینی طبقه از جلو',mount.setbackMm,setbackMm => set({ setbackMm }))}
      </div>
      {mount.shelves.map((s,i) => <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        {rowChoice('shelf-'+i,'طبقه '+(i+2),s.id,id => set({ shelves: mount.shelves.map((p,j) => i===j ? { ...p,id } : p) }))}
        {dimension('level-'+i,'از زمین',s.elevationMm,elevationMm => set({ shelves: mount.shelves.map((p,j) => i===j ? { ...p,elevationMm } : p) }))}
        <button type="button" className="p-2" aria-label="حذف طبقه از مونتاژ"
          onClick={() => set({ shelves: mount.shelves.filter((_,j) => i!==j) })}><X size={16}/></button>
      </div>)}
      <div className="flex items-center justify-between gap-2 text-xs">
        <button type="button" className="flex items-center gap-1 text-teal-200" data-testid="mount-add"
          onClick={() => {
            const wall = choices.find(r => r.studioRowId === mount.left);
            const height = generate ? form.height : Number(wall?.spec.heightMm ?? 900);
            const levels = [0, mount.elevationMm, ...mount.shelves.map(s => s.elevationMm), height].sort((a,b) => a-b);
            let gap = 0, elevationMm = 0;
            for (let i = 1; i < levels.length; i++) {
              if (levels[i] - levels[i-1] > gap) {
                gap = levels[i] - levels[i-1];
                elevationMm = Math.floor(levels[i-1] + gap/2);
              }
            }
            set({ shelves: [...mount.shelves, { id: '', elevationMm }] });
          }}><Plus size={14}/>طبقه دیگر</button>
        {editing && <button type="button" data-testid="mount-detach" className="text-rose-200"
          disabled={isPartOrLayerLocked(draft,anchor)} onClick={() => {
            useStudioStore.getState().updateRow(anchor, row => {
              const spec = { ...row.spec };
              delete spec.boardMount;
              return { ...row, spec };
            });
            close();
          }}>جداسازی قطعات</button>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {rowChoice('top','صفحه رویی · وسط',mount.top,top => set({ top: top || undefined }),true)}
        {rowChoice('door','درب · جلوی بدنه',mount.door,door => set({ door: door || undefined }),true)}
      </div>
      {typeof preview === 'string' && <p role="alert" className="text-amber-200">{preview}</p>}
    </GuideDialog>
  </>;
}
