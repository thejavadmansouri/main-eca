import * as React from 'react';
import { Plus, Trash2, PanelsTopLeft } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { GuideDialog, field, Dimension } from './DesignControls';
import { kitchenSpec, kitchenUpdate, readKitchen, type Kitchen, type Unit } from './kitchen-layout';
import { createRowId } from './shorthand-parser';
import { useStudioStore } from './studio-store';

export function KitchenDesigner({ row, compact = false }: { row?: StudioRow; compact?: boolean }) {
  const defaults = useStudioStore((s) => s.draft.projectDefaults);
  const [open, setOpen] = React.useState(false);
  const saved = React.useMemo(
    () => (row?.kind === 'PARAMETRIC_ASSEMBLY' ? readKitchen(row.spec) : undefined),
    [row],
  );
  return (
    <>
      <button
        type="button"
        data-testid="kitchen"
        onClick={() => setOpen(true)}
        className={
          compact
            ? 'rounded border border-sky-800 px-2 py-1 text-xs text-sky-200'
            : 'inline-flex items-center gap-2 rounded-md border border-sky-600 px-3 py-2.5 text-sm text-sky-100 hover:bg-sky-950'
        }
      >
        <PanelsTopLeft size={16} />
        {saved ? 'ویرایش یونیت‌ها' : compact ? 'یونیت جدید' : 'یونیت و آشپزخانه'}
      </button>
      {open && (
        <KitchenForm
          close={() => setOpen(false)}
          row={saved ? row : undefined}
          initial={
            saved ?? {
              units: [{ id: 1, width: 600, shelves: 1, front: 'single' }],
              height: 840,
              depth: 560,
              thickness: defaults.thicknessMm ?? 16,
              gap: 2,
              upper: false,
              upperDepth: 320,
              upperHeight: 720,
              clearance: 550,
              counter: true,
              materialId: defaults.materialId,
              materialType: defaults.materialType,
            }
          }
        />
      )}
    </>
  );
}

function KitchenForm({ initial, close, row }: { initial: Kitchen; close: () => void; row?: StudioRow }) {
  const [k, set] = React.useState(initial);
  const patch = (v: Partial<Kitchen>) => set({ ...k, ...v });
  const change = (id: number, v: Partial<Unit>) =>
    patch({ units: k.units.map((u) => (u.id === id ? { ...u, ...v } : u)) });
  const length = k.units.reduce((n, u) => n + u.width, 0);
  const dims = (
    key: 'upperDepth' | 'upperHeight' | 'clearance' | 'height' | 'depth' | 'gap',
    label: string,
  ) => <Dimension label={label} value={k[key]} change={(n) => patch({ [key]: n })} />;
  function apply() {
    const store = useStudioStore.getState();
    if (row) {
      if (row.locked || !store.draft.rows.includes(row)) throw Error('یونیت تغییر کرده یا قفل است.');
      const spec = kitchenUpdate(row.spec, k);
      store.updateRow(row.studioRowId, (r) => ({ ...r, label: spec.partName, spec: { ...spec } }));
    } else {
      const spec = kitchenSpec(k);
      store.addRow({
        studioRowId: createRowId('kitchen'),
        label: spec.partName,
        kind: 'PARAMETRIC_ASSEMBLY',
        quantity: 1,
        spec: { ...spec },
      });
    }
    store.setActiveViewport('3D');
  }
  return (
    <GuideDialog
      title="چیدمان کابینت‌ها کنار هم"
      close={close}
      apply={apply}
      submitLabel={row ? 'ذخیرهٔ تغییرها' : 'ساخت کابینت‌ها'}
    >
      <p className="text-xs text-slate-300">
        اندازه‌ها به میلی‌متر است. از سمت چپ بچین. عرض کل {length} میلی‌متر
      </p>
      <div
        dir="ltr"
        className="flex gap-1 overflow-hidden rounded bg-slate-950 p-3"
        aria-label="پیش‌نمایش ردیف"
      >
        {k.units.map((u, i) => (
          <div key={u.id} style={{ flex: Math.max(u.width, 1) }} className="min-w-0 text-center">
            {k.upper && <div className="mb-3 h-6 rounded-sm bg-sky-900" />}
            {k.counter && <div className="mb-1 h-1 bg-amber-200" />}
            <div className="flex h-10 items-center justify-center rounded-sm border border-sky-500 bg-sky-950">
              {i + 1}
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {dims('height', 'ارتفاع بدنه')}
        {dims('depth', 'عمق بدنه')}
        {dims('gap', 'فاصلهٔ درها')}
      </div>
      <div className="flex gap-4 text-xs">
        <label>
          <input
            type="checkbox"
            checked={k.counter}
            onChange={(e) => patch({ counter: e.target.checked })}
          />{' '}
          صفحه روی کابینت
        </label>
        <label>
          <input
            type="checkbox"
            data-testid="upper"
            checked={k.upper}
            onChange={(e) => patch({ upper: e.target.checked })}
          />{' '}
          کابینت دیواری هم بساز
        </label>
      </div>
      {k.upper && (
        <div className="grid grid-cols-3 gap-2">
          {dims('upperHeight', 'ارتفاع بالا')}
          {dims('upperDepth', 'عمق بالا')}
          {dims('clearance', 'فاصلهٔ دو ردیف')}
        </div>
      )}
      {k.units.map((u, i) => (
        <fieldset
          className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 rounded-lg border border-slate-600 p-3"
          key={u.id}
        >
          <legend className="px-2 text-xs text-sky-200">یونیت {i + 1}</legend>
          <Dimension label="عرض" value={u.width} change={(width) => change(u.id, { width })} />
          <label className="grid gap-1.5 text-xs">
            طبقه
            <select
              className={field}
              value={u.shelves}
              onChange={(e) => change(u.id, { shelves: +e.target.value })}
            >
              {Array.from({ length: 9 }, (_, j) => (
                <option key={j}>{j}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs">
            در
            <select
              className={field}
              value={u.front}
              onChange={(e) => change(u.id, { front: e.target.value as Unit['front'] })}
            >
              <option value="open">بدون در</option>
              <option value="single">تکی</option>
              <option value="pair">دوتایی</option>
            </select>
          </label>
          {k.units.length > 1 && (
            <button
              type="button"
              aria-label={'حذف یونیت ' + (i + 1)}
              className="p-2 text-rose-300"
              onClick={() => patch({ units: k.units.filter((v) => v.id !== u.id) })}
            >
              <Trash2 size={16} />
            </button>
          )}
        </fieldset>
      ))}
      {k.units.length < 12 && (
        <button
          type="button"
          data-testid="add-unit"
          className="flex items-center gap-1 text-sky-300"
          onClick={() =>
            patch({
              units: [
                ...k.units,
                { id: Math.max(...k.units.map((u) => u.id)) + 1, width: 800, shelves: 1, front: 'pair' },
              ],
            })
          }
        >
          <Plus size={16} /> افزودن یونیت
        </button>
      )}
      <p className="text-xs text-slate-300">
        نمای اولیهٔ چیدمان با ورق {k.thickness} میلی‌متری. پشت، یراق و اتصالات نصب را جداگانه بررسی کن.
      </p>
    </GuideDialog>
  );
}
