'use client';

import * as React from 'react';
import {
  KARDO_BUILT_IN_SAMPLES,
  SHAPE_OP_META,
  SHAPE_SKIN_SPECS,
  type ShapeBooleanOp,
  type ShapeSkinMethod,
} from '@warehouse-os/wood-engine';
import { FolderOpen, X } from 'lucide-react';
import { listLocalFreeEntryProjects, type FreeEntryDraftRecord } from '@/lib/studio-free-entry-api';
import { CAD_THEME } from '../cad-theme';
import {
  SHAPE_PROJECT_PRESETS,
  type PasteShapeOptions,
  type ShapeClipboardItem,
} from './shape-studio-store';

export interface ShapePasteModalProps {
  open: boolean;
  clipboard: ShapeClipboardItem | null;
  targetTabTitle: string;
  /** Undefined for shape documents, null for a project without a selected flat panel. */
  mainTarget?: { label: string; thickness?: number } | null;
  onConfirm: (opts: PasteShapeOptions) => void;
  onClose: () => void;
}

const OP_LIST: readonly ShapeBooleanOp[] = ['SUBTRACT', 'ADD', 'INTERSECT', 'FRAME', 'INDEPENDENT'];

export function ShapePasteModal({
  open,
  clipboard,
  targetTabTitle,
  mainTarget,
  onConfirm,
  onClose,
}: ShapePasteModalProps): React.JSX.Element | null {
  const [op, setOp] = React.useState<ShapeBooleanOp>(mainTarget === null ? 'ADD' : 'SUBTRACT');
  const [placement, setPlacement] = React.useState<PasteShapeOptions['placement']>('CENTER');
  const [depthMode, setDepthMode] = React.useState<'THROUGH' | '40' | '18' | '120'>('THROUGH');
  const [skinMethod, setSkinMethod] = React.useState<ShapeSkinMethod>('5+3');

  const [cutDepth, setCutDepth] = React.useState('');
  if (!open || !clipboard) return null;

  const project = mainTarget !== undefined;
  const panelCut = project && (op === 'SUBTRACT' || op === 'FRAME');
  const depth = project
    ? (panelCut && cutDepth !== '' ? Number(cutDepth) : undefined)
    : (depthMode === 'THROUGH' ? undefined : Number(depthMode));
  const invalidDepth = panelCut && depth !== undefined &&
    !(depth > 0 && depth < (mainTarget?.thickness ?? 0));
  const operations = project
    ? OP_LIST.filter(key => key === 'ADD' || key === 'INDEPENDENT' ||
        (mainTarget && (key === 'SUBTRACT' || key === 'FRAME')))
    : OP_LIST;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="انتخاب عملیات پیست شکل"
      data-testid="shape-paste-modal"
      dir="rtl"
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-4"
    >
      <div className="max-h-[95dvh] w-full max-w-lg overflow-y-auto rounded-[3px] border border-[#4a4d55] bg-[#25262a] text-[#e8e9ec] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3c3e45] bg-[#303237] px-3 py-2">
          <div>
            <h2 className="text-xs font-bold text-white">انتخاب عملیات پیست شکل</h2>
            <p className="mt-0.5 text-[10.5px] text-[#b2b5bd]">
              شکل «{clipboard.nameFa}» (
              <span dir="ltr" className="font-mono">
                {clipboard.widthMm}×{clipboard.heightMm}mm
              </span>
              ) در تب «{targetTabTitle}»:
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#4a4d55] bg-[#36383e] text-[#d4d6dc] hover:bg-[#43464e] hover:text-white"
            aria-label="بستن"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-3 p-3">
          <div className="space-y-1.5">
            {project && (
              <p className="mb-2 text-xs text-[#b2d8ff]">
                {mainTarget
                  ? `پنل انتخابی: ${mainTarget.label} · ضخامت ${mainTarget.thickness ?? 'نامشخص'} میلی‌متر`
                  : 'برای برش، ابتدا یک پنل تخت را انتخاب کنید.'}
              </p>
            )}
            {operations.map(opKey => {
              const meta = SHAPE_OP_META[opKey];
              const active = op === opKey;
              const projectLabel = project && ({
                SUBTRACT: ['برش روی پنل', 'مسیر منحنی به چندضلعی روی سطح جلوی پنل تبدیل می‌شود.'],
                FRAME: ['بازشو روی پنل', 'بازشوی مستطیلی یا برش مطابق مسیر شکل روی سطح جلو.'],
                ADD: ['افزودن قطعهٔ قوسی', 'یک ردیف مستقل به پروژه اضافه می‌شود و به پنل متصل نیست.'],
                INDEPENDENT: ['افزودن پنل مستقل', 'یک ردیف پنل جدید در پروژه ایجاد می‌شود.'],
                INTERSECT: undefined,
              })[opKey];
              return (
                <label
                  key={opKey}
                  data-testid={`paste-op-option-${opKey}`}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-[2px] border px-2.5 py-2 text-[11px] transition ${
                    active
                      ? 'border-[#2f7fe0] bg-[#114c86]/45 text-white'
                      : 'border-[#3c3e45] bg-[#1f2024] text-[#d4d6dc] hover:border-[#4a4d55]'
                  }`}
                >
                  <input
                    type="radio"
                    name="shapePasteOp"
                    value={opKey}
                    checked={active}
                    onChange={() => setOp(opKey)}
                    className="mt-0.5 accent-[#2f7fe0]"
                  />
                  <div>
                    <div className="font-semibold">{projectLabel ? projectLabel[0] : meta.labelFa}</div>
                    <div className="mt-0.5 text-[10px] text-[#b2b5bd]">{projectLabel ? projectLabel[1] : meta.descriptionFa}</div>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2 border-t border-[#3c3e45] pt-2.5 text-[10.5px] sm:grid-cols-3">
            {(!project || panelCut) && <label className="space-y-1">
              <span className="text-[#b2b5bd]">جایگذاری اولیه</span>
              <select
                value={placement}
                onChange={e => setPlacement(e.target.value as PasteShapeOptions['placement'])}
                className={`h-7 w-full rounded-[2px] border px-1.5 text-[10.5px] ${CAD_THEME.inputBg}`}
              >
                <option value="CENTER">مرکز</option>
                <option value="FRONT_EDGE">لبه جلو / پایین</option>
                <option value="INSCRIBED">محاط در دهانه</option>
              </select>
            </label>}
            {panelCut && (
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[#b2b5bd]">عمق برش (میلی‌متر) · خالی برای برش سراسری</span>
                <input inputMode="decimal" dir="ltr" placeholder="سراسری"
                  data-testid="panel-cut-depth" value={cutDepth}
                  aria-invalid={invalidDepth} onChange={e => setCutDepth(e.target.value)}
                  className={`h-7 w-full rounded-[2px] border px-1.5 ${CAD_THEME.inputBg}`} />
                {invalidDepth && <span role="alert" className="block text-red-300">
                  عمق باید مثبت و کمتر از ضخامت پنل باشد.
                </span>}
              </label>
            )}
            {!project && <label className="space-y-1">
              <span className="text-[#b2b5bd]">عمق عملیات</span>
              <select
                value={depthMode}
                onChange={e => setDepthMode(e.target.value as typeof depthMode)}
                className={`h-7 w-full rounded-[2px] border px-1.5 text-[10.5px] ${CAD_THEME.inputBg}`}
              >
                <option value="THROUGH">سراسری</option>
                <option value="18">عمق ۱۸mm</option>
                <option value="40">عمق ۴۰mm</option>
                <option value="120">عمق ۱۲۰mm</option>
              </select>
            </label>}
            {(!project || op === 'ADD') && <label className="space-y-1">
              <span className="text-[#b2b5bd]">پوسته خم</span>
              <select
                value={skinMethod}
                onChange={e => setSkinMethod(e.target.value as ShapeSkinMethod)}
                className={`h-7 w-full rounded-[2px] border px-1.5 text-[10.5px] ${CAD_THEME.inputBg}`}
              >
                {(Object.keys(SHAPE_SKIN_SPECS) as ShapeSkinMethod[]).map(k => (
                  <option key={k} value={k}>
                    {SHAPE_SKIN_SPECS[k].labelFa}
                  </option>
                ))}
              </select>
            </label>}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#3c3e45] bg-[#28292d] px-3 py-2">
          <button
            type="button"
            onClick={onClose}
            className={`h-7 rounded-[2px] border px-3 text-[11px] ${CAD_THEME.pillIdle}`}
          >
            انصراف
          </button>
          <button
            type="button"
            data-testid="paste-confirm-btn"
            disabled={invalidDepth}
            onClick={() =>
              onConfirm({
                op,
                placement,
                depthMode: depth === undefined ? 'THROUGH' : 'BLIND',
                ...(depth !== undefined ? { blindDepthMm: depth } : {}),
                skinMethod,
              })
            }
            className={`h-7 rounded-[2px] border px-4 text-[11px] ${CAD_THEME.primaryCta}`}
          >
            اجرای پیست
          </button>
        </div>
      </div>
    </div>
  );
}

export interface OpenProjectTabModalProps {
  open: boolean;
  onSelectPreset: (presetId: string) => void;
  onSelectLocalProject: (rec: FreeEntryDraftRecord) => void;
  onSelectBuiltInSample: (sampleId: string, titleFa: string) => void;
  onClose: () => void;
}

export function OpenProjectTabModal({
  open,
  onSelectPreset,
  onSelectLocalProject,
  onSelectBuiltInSample,
  onClose,
}: OpenProjectTabModalProps): React.JSX.Element | null {
  const localProjects = React.useMemo(
    () => (open ? listLocalFreeEntryProjects().slice(0, 6) : []),
    [open],
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="باز کردن طراحی از پروژه دیگر"
      data-testid="open-project-tab-modal"
      dir="rtl"
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-4"
    >
      <div className="w-full max-w-2xl rounded-[3px] border border-[#4a4d55] bg-[#25262a] text-[#e8e9ec] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3c3e45] bg-[#303237] px-3 py-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[#5ca7f8]" />
            <div>
              <h2 className="text-xs font-bold text-white">باز کردن طراحی از پروژه دیگر</h2>
              <p className="text-[10px] text-[#b2b5bd]">
                پروژه انتخاب‌شده در یک تب جدید باز می‌شود تا شکل‌های آن را کپی و در تب‌های دیگر پیست کنید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#4a4d55] bg-[#36383e] text-[#d4d6dc] hover:bg-[#43464e] hover:text-white"
            aria-label="بستن"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[460px] space-y-3 overflow-y-auto p-3 text-[11px]">
          <section className="space-y-1.5">
            <h3 className="text-[10.5px] font-semibold text-[#b2b5bd]">پروژه‌های نمونه کارگاهی</h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {SHAPE_PROJECT_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`open-project-preset-${p.id}`}
                  onClick={() => onSelectPreset(p.id)}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#1f2024] p-2 text-right transition hover:border-[#2f7fe0] hover:bg-[#2a2d33]"
                >
                  <div className="font-semibold text-[#e8e9ec]">{p.titleFa}</div>
                  <div className="mt-0.5 text-[10px] text-[#9ca3af]">{p.descFa}</div>
                </button>
              ))}
            </div>
          </section>

          {localProjects.length > 0 && (
            <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
              <h3 className="text-[10.5px] font-semibold text-[#b2b5bd]">پروژه‌های ذخیره‌شده شما</h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {localProjects.map(rec => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onSelectLocalProject(rec)}
                    className="rounded-[2px] border border-[#3c3e45] bg-[#1f2024] p-2 text-right transition hover:border-[#2f7fe0] hover:bg-[#2a2d33]"
                  >
                    <div className="font-semibold text-[#e8e9ec]">{rec.projectTitle || rec.title}</div>
                    <div className="mt-0.5 text-[10px] text-[#9ca3af]">
                      {rec.draft?.rows?.length ?? 0} ردیف طراحی
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {KARDO_BUILT_IN_SAMPLES.length > 0 && (
            <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
              <h3 className="text-[10.5px] font-semibold text-[#b2b5bd]">نمونه‌های داخلی کاردو</h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {KARDO_BUILT_IN_SAMPLES.slice(0, 4).map(sample => (
                  <button
                    key={sample.code}
                    type="button"
                    onClick={() => onSelectBuiltInSample(sample.code, sample.nameFa)}
                    className="rounded-[2px] border border-[#3c3e45] bg-[#1f2024] p-2 text-right transition hover:border-[#2f7fe0] hover:bg-[#2a2d33]"
                  >
                    <div className="font-semibold text-[#e8e9ec]">{sample.nameFa}</div>
                    <div className="mt-0.5 text-[10px] text-[#9ca3af]">{sample.code}</div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
