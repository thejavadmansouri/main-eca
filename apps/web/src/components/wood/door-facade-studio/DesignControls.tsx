import * as React from 'react';
import type { ModelChange } from './LiveModelPreview';
import { X } from 'lucide-react';
import { archGeometry } from './arch-profile';
import { useShapeStudioStore } from './shape-studio/shape-studio-store';
import { useStudioStore } from './studio-store';
import { positionProfile, type Attachment } from './face-attachment';

export const field =
  'min-w-0 w-full rounded-md border border-slate-600 bg-[#14181f] px-2 py-2 text-sm text-white focus:border-sky-400';
export const action =
  'rounded-md bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-sky-500';

export function Dimension({
  label,
  value,
  change,
  min = 0.1,
}: {
  label: string;
  value: number;
  change: (n: number) => void;
  min?: number;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs text-slate-200">
      {label}
      <input
        required
        type="number"
        min={min}
        step="any"
        dir="ltr"
        className={field}
        value={Number.isFinite(value) && (value!==0 || min===0) ? value : ''}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
}

const LivePreview=React.lazy(()=>import('./LiveModelPreview'));

export function GuideDialog({
  model,
  compactPreview,
  title,
  close,
  apply,
  children,
  submitLabel,
  disabled,
}: {
  model?: ModelChange;
  compactPreview?: boolean;
  disabled?: boolean;
  title: string;
  close: () => void;
  apply: () => void;
  children: React.ReactNode;
  submitLabel: string;
}) {
  const draft=useStudioStore(s=>s.draft);
  const [error, setError] = React.useState('');
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      dir="rtl"
      aria-label={title}
      onCancel={close}
      className={'fixed inset-0 m-auto max-h-[92dvh] overflow-y-auto rounded-xl border border-slate-600 bg-[#20242a] text-right text-sm text-slate-100 shadow-2xl backdrop:bg-black/65 '+
        (model?'w-[min(95vw,1100px)]':'w-[min(92vw,580px)]')}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={!model ? '' : compactPreview
        ? 'grid min-w-0 md:grid-cols-[1fr_1.1fr] md:[direction:ltr]'
        : 'grid min-w-0 lg:grid-cols-[1fr_1.1fr] lg:[direction:ltr]'}>
      {model && <React.Suspense fallback={<div/>}><div dir="rtl" className="min-w-0 lg:sticky lg:top-0 lg:self-start">
        <LivePreview draft={draft} change={model}/>
      </div></React.Suspense>}
      <form dir="rtl"
        className={compactPreview ? 'min-w-0 space-y-3 p-4' : 'min-w-0 space-y-4 p-5'}
        onChange={() => setError('')}
        onSubmit={(e) => {
          e.preventDefault();
          if (disabled) return;
          try {
            apply();
            close();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'اندازه‌ها را بررسی کن.');
          }
        }}
      >
        <header className="flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            type="button"
            className="rounded p-2 hover:bg-slate-700"
            aria-label="بستن"
            onClick={close}
          >
            <X size={18} />
          </button>
        </header>
        {children}
        {error && (
          <p role="alert" className="text-rose-300">
            {error}
          </p>
        )}
        <button disabled={disabled} className={action + ' w-full disabled:cursor-not-allowed disabled:opacity-50'} data-testid="guided-apply">
          {submitLabel}
        </button>
      </form>
      </div>
    </dialog>
  );
}

export function DrawArch() {
  const [open, setOpen] = React.useState(false);
  const [w, setW] = React.useState(1320),
    [h, setH] = React.useState(820),
    [rise, setRise] = React.useState(330),
    [depth, setDepth] = React.useState(6);
  return (
    <>
      <button
        className="rounded bg-sky-700 px-2 py-1 text-xs text-white hover:bg-sky-600"
        type="button"
        data-testid="draw-arch"
        onClick={() => setOpen(true)}
      >
        رسم قوس
      </button>
      {open && (
        <GuideDialog
          title="قوس خودت را بکش"
          close={() => setOpen(false)}
          submitLabel="باز کردن در تب جدید"
          apply={() => {
            useShapeStudioStore.getState().openArch(archGeometry(w, h, rise), depth);
            useStudioStore.getState().setShapeStudioOpen(true);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Dimension label="عرض" value={w} change={setW} />
            <Dimension label="ارتفاع کل" value={h} change={setH} />
            <Dimension label="خیز قوس" value={rise} change={setRise} />
            <Dimension label="عمق" value={depth} change={setDepth} />
          </div>
          {w > 0 && h > rise && rise > 0 && rise <= w / 2 && (
            <svg
              aria-label="نمای قوس"
              viewBox={`0 0 ${w} ${h}`}
              className="h-36 w-full bg-slate-950 p-3"
            >
              <path
                d={`M0 ${h} H${w} V${rise} A${(w * w) / (8 * rise) + rise / 2} ${(w * w) / (8 * rise) + rise / 2} 0 0 0 0 ${rise} Z`}
                fill="#70c7ec"
              />
            </svg>
          )}
          <p className="text-xs leading-6 text-slate-300">
            اندازه‌ها به میلی‌متر است. خیز یعنی ارتفاع قسمت گرد. در تب جدید «کپی» را بزن، به «مونتاژ
            اصلی» برگرد و «پیست» را بزن.
          </p>
        </GuideDialog>
      )}
    </>
  );
}

export function PlacementPreview({
  width,
  height,
  attachment: a,
}: {
  width: number;
  height: number;
  attachment?: Attachment;
}) {
  if (!(width > 0 && height > 0)) return null;
  let points = '';
  try {
    if (a)
      points = positionProfile(a, width, height)
        .vertices.map((p) => p.xMm + ',' + (height - p.yMm))
        .join(' ');
  } catch (err) {
    return (
      <p role="alert" className="text-amber-300">
        {(err as Error).message}
      </p>
    );
  }
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      aria-label="پیش‌نمایش نمای جلو"
      className="h-36 w-full rounded-md bg-[#11151c] p-3"
    >
      <rect width={width} height={height} fill="#b99167" />
      {a && (
        <polygon
          points={points}
          fill={a.op === 'through' ? '#11151c' : a.op === 'relief' ? '#f3cd9d' : '#775335'}
          stroke="#7dd3fc"
          strokeWidth={width / 280}
        />
      )}
    </svg>
  );
}
