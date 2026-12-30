'use client';

import * as React from 'react';
import { Box } from 'lucide-react';
import type { StudioRow } from '@warehouse-os/wood-engine';
import { createRowId } from './shorthand-parser';
import { useStudioStore } from './studio-store';
import { buildDesign, fittedProfile, rebuildDesign, type Design } from './guided-design';
import { action, Dimension, field, GuideDialog, PlacementPreview } from './DesignControls';
import type { Attachment } from './face-attachment';
import { fromClipboard } from './arch-profile';
import type { ShapeClipboardItem } from './shape-studio/shape-studio-store';

export function GuidedDesign() {
  const [open, setOpen] = React.useState(false);
  const defaults = useStudioStore((s) => s.draft.projectDefaults);
  return (
    <>
      <button
        type="button"
        data-testid="guided-design"
        onClick={() => setOpen(true)}
        className={action + ' inline-flex items-center gap-2'}
      >
        <Box size={17} /> ساخت کافی‌بار از صفر
      </button>
      {open && (
        <DesignEditor
          initial={{
            body: {
              width: 1800,
              height: 900,
              depth: 600,
              thickness: defaults.thicknessMm ?? 16,
              materialId: defaults.materialId,
              materialType: defaults.materialType,
            },
            front: false,
          }}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function DesignEditor({
  initial,
  row,
  clip,
  close,
}: {
  initial: Design;
  row?: StudioRow;
  clip?: ShapeClipboardItem;
  close: () => void;
}) {
  const [setup] = React.useState(() => {
    try {
      return {
        value: clip
          ? { ...initial, front: true, attachment: fromClipboard(clip), proportional: undefined }
          : initial,
        error: '',
      };
    } catch (err) {
      return { value: initial, error: (err as Error).message };
    }
  });
  const [design, setDesign] = React.useState<Design>(setup.value);
  const { body, attachment: a } = design;
  const change = (patch: Partial<Attachment>) =>
    a && setDesign({ ...design, attachment: { ...a, ...patch } });
  const fit = fittedProfile(design);
  function submit() {
    const store = useStudioStore.getState();
    if (setup.error) throw Error(setup.error);
    if (row) {
      const current = store.draft.rows.find((r) => r.studioRowId === row.studioRowId);
      if (current !== row || row.locked)
        throw Error('این قطعه قفل شده یا تغییر کرده است. دوباره بازش کن.');
      const spec = rebuildDesign(row.spec, design);
      store.updateRow(row.studioRowId, (prev) => ({ ...prev, spec: { ...spec } }));
    } else {
      const spec = buildDesign(design);
      store.addRow({
        studioRowId: createRowId('bar'),
        kind: 'PARAMETRIC_ASSEMBLY',
        quantity: 1,
        label: spec.partName,
        spec: { ...spec },
      });
    }
    store.setActiveViewport('3D');
  }

  return (
    <GuideDialog
      title={
        clip ? 'شکل را روی نمای جلو بگذار' : row ? 'ویرایش اندازه و نما' : 'اندازهٔ بدنه را وارد کن'
      }
      close={close}
      apply={submit}
      submitLabel={row ? 'اعمال تغییر و نمایش سه‌بعدی' : 'ساخت و نمایش سه‌بعدی'}
    >
      {setup.error && <p role="alert">{setup.error}</p>}
      <p className="text-xs text-slate-300">
        همهٔ اندازه‌ها به میلی‌متر است. ضخامت ورق {body.thickness} میلی‌متر است.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {(['width', 'height', 'depth'] as const).map((key, i) => (
          <Dimension
            key={key}
            label={['عرض', 'ارتفاع', 'عمق بدنه'][i]!}
            value={body[key]}
            change={(n) => setDesign({ ...design, body: { ...body, [key]: n } })}
          />
        ))}
      </div>
      {a && fit ? (
        <>
          <PlacementPreview width={body.width} height={body.height} attachment={fit} />
          <div className="grid grid-cols-3 gap-2">
            {(['through', 'pocket', 'relief'] as const).map((op, i) => (
              <button
                key={op}
                type="button"
                aria-pressed={a.op === op}
                data-testid={'op-' + op}
                onClick={() => change({ op })}
                className={
                  'rounded border p-2 text-xs ' +
                  (a.op === op ? 'border-sky-400 bg-sky-900' : 'border-slate-600')
                }
              >
                {['برش کامل', 'فرورفتگی', 'برجستگی'][i]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-xs">
              جای افقی
              <select
                className={field}
                value={a.x}
                onChange={(e) => change({ x: e.target.value as Attachment['x'] })}
              >
                <option value="left">چپ</option>
                <option value="center">وسط</option>
                <option value="right">راست</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              جای عمودی
              <select
                className={field}
                value={a.y}
                onChange={(e) => change({ y: e.target.value as Attachment['y'] })}
              >
                <option value="top">بالا</option>
                <option value="center">وسط</option>
                <option value="bottom">پایین</option>
              </select>
            </label>
            <Dimension label="حداقل فاصله از لبه" value={a.gap} change={(gap) => change({ gap })} />
            <Dimension
              label="عرض شکل"
              value={+fit.width.toFixed(2)}
              change={(width) =>
                change({
                  width: design.proportional ? (width * design.proportional.width) / body.width : width,
                })
              }
            />
            <Dimension
              label="ارتفاع شکل"
              value={+fit.height.toFixed(2)}
              change={(height) =>
                change({
                  height: design.proportional
                    ? (height * design.proportional.height) / body.height
                    : height,
                })
              }
            />
            {a.op !== 'through' && (
              <Dimension label="عمق شکل" value={a.depth} change={(depth) => change({ depth })} />
            )}
          </div>
          <label className="flex gap-2 text-xs">
            <input
              type="checkbox"
              checked={!!design.proportional}
              onChange={(e) =>
                setDesign({
                  ...design,
                  attachment: fit,
                  proportional: e.target.checked
                    ? { width: body.width, height: body.height }
                    : undefined,
                })
              }
            />
            با تغییر اندازهٔ بدنه، شکل هم تغییر کند
          </label>
          {a.op === 'relief' && (
            <p className="text-xs text-amber-300">
              برجستگی یک قطعهٔ جدا است. تولید آن تا تأیید مسیر برش بسته است.
            </p>
          )}
          {!clip && (
            <button
              type="button"
              className="text-xs text-sky-300"
              onClick={() => setDesign({ ...design, attachment: undefined, proportional: undefined })}
            >
              برداشتن شکل از نما
            </button>
          )}
        </>
      ) : (
        <>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={design.front}
              onChange={(e) => setDesign({ ...design, front: e.target.checked })}
            />
            نمای جلو هم بساز
          </label>
          <p className="text-xs leading-6 text-slate-300">
            دو پهلو، کف و سقف با هم ساخته می‌شوند. بعد از ساخت، با «رسم قوس» شکل دلخواهت را اضافه کن.
          </p>
        </>
      )}
    </GuideDialog>
  );
}
