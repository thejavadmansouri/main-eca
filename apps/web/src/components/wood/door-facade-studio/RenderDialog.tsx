'use client';
import * as React from 'react';
import { Camera, X } from 'lucide-react';
import type { Lighting, Finish } from './studio-still';

export function RenderDialog({
  capture,
}: {
  capture: (light: Lighting, finish: Finish, hd: boolean) => string;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [light, setLight] = React.useState<Lighting>('day');
  const [finish, setFinish] = React.useState<Finish>('original');
  const [hd, setHd] = React.useState(false);
  const [url, setUrl] = React.useState('');
  const [error, setError] = React.useState('');
  function draw(l: Lighting, f: Finish, quality: boolean) {
    setError('');
    try {
      setUrl(capture(l, f, quality));
    } catch {
      setUrl('');
      setError('ساخت تصویر ممکن نشد. نمایش قطعات و دسترسی به گرافیک را بررسی کن.');
    }
  }
  return (
    <>
      <button
        type="button"
        data-testid="render-open"
        className="inline-flex items-center gap-1 rounded border border-sky-700 bg-sky-950 px-2 py-1 text-xs text-sky-100 hover:bg-sky-800"
        onClick={() => {
          ref.current?.showModal();
          draw(light, finish, hd);
        }}
      >
        <Camera size={14} />
        گرفتن عکس
      </button>
      <dialog
        dir="rtl"
        ref={ref}
        aria-label="عکس سه‌بعدی"
        onClose={() => setUrl('')}
        onKeyDown={(e) => e.stopPropagation()}
        className="fixed inset-0 m-auto max-h-[94dvh] w-[min(90vw,860px)] space-y-3 overflow-auto rounded-xl border border-slate-600 bg-[#20242a] p-4 text-sm text-white backdrop:bg-black/70"
      >
        <header className="flex items-center justify-between">
          <h2>عکس سه‌بعدی از زاویهٔ فعلی</h2>
          <button aria-label="بستن" type="button" onClick={() => ref.current?.close()} className="p-1.5">
            <X size={18} />
          </button>
        </header>
        {url && (
          <img
            data-testid="render-image"
            className="w-full rounded-lg"
            width="800"
            height="450"
            src={url}
            alt="پیش‌نمایش طرح با نور و رنگ انتخابی"
          />
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label>
            نور{' '}
            <select
              className="rounded bg-slate-700 p-2"
              value={light}
              onChange={(e) => {
                const l = e.target.value as Lighting;
                setLight(l);
                draw(l, finish, hd);
              }}
            >
              <option value="day">روز</option>
              <option value="warm">گرم</option>
              <option value="night">شب</option>
            </select>
          </label>
          <label>
            رنگ عکس{' '}
            <select
              className="rounded bg-slate-700 p-2"
              value={finish}
              onChange={(e) => {
                const f = e.target.value as Finish;
                setFinish(f);
                draw(light, f, hd);
              }}
            >
              <option value="original">رنگ طرح</option>
              <option value="oak">بلوطی</option>
              <option value="walnut">گردویی</option>
              <option value="white">سفید</option>
            </select>
          </label>
          <label className="flex gap-1">
            <input
              type="checkbox"
              checked={hd}
              onChange={(e) => {
                setHd(e.target.checked);
                draw(light, finish, e.target.checked);
              }}
            />
            کیفیت بالاتر (۱۲۸۰ × ۷۲۰)
          </label>
          {url && (
            <a className="mr-auto rounded bg-sky-600 px-3 py-2" download="Kardo-Studio.png" href={url}>
              ذخیرهٔ عکس PNG
            </a>
          )}
        </div>
        <p className="text-xs text-slate-300">تغییر رنگ عکس روی جنس و قیمت قطعات اثر ندارد.</p>
      </dialog>
    </>
  );
}
