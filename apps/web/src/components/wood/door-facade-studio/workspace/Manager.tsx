'use client';
import React, { useRef, useState } from 'react';
import { Fullscreen, Minimize, Maximize2, PanelsTopLeft, type LucideIcon } from 'lucide-react';
import { MenuWindow } from './MenuWindow';
import { builtin, ids, registry, recover, show, type Mode } from './layout';
import { addProfile, current, type Workspace } from './useWorkspace';

export function Button({
  icon: Icon,
  label,
  run,
  active,
  test,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  run: () => void;
  active?: boolean;
  test?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={test}
      className="kw-icon"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={run}
    >
      <Icon size={14} />
    </button>
  );
}
const modes: Record<Mode, string> = {
  open: 'باز',
  closed: 'بسته',
  minimized: 'کوچک',
  collapsed: 'جمع',
  auto: 'خودکار',
};
function Library({ ws }: { ws: Workspace }) {
  const { book, change, profile, layout } = ws;
  const [name, setName] = useState('');
  const [search, filter] = useState('');
  const [message, say] = useState('');
  const [confirm, ask] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const built = builtin(profile.id);
  function create(title: string, source = layout) {
    if (book.profiles.length >= 40) {
      say('حداکثر ۴۰ محیط مجاز است.');
      return;
    }
    if (!title.trim()) {
      say('نام محیط را وارد کنید.');
      return;
    }
    const id = 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    change((b) => addProfile(b, title, source, id));
    ws.reveal();
  }
  function exportLayout() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 2, name: profile.name, layout })], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kardo-workspace.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <div className="kw-line">
        <input
          aria-label="جستجوی پنل"
          placeholder="جستجوی پنل"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <button
          type="button"
          onClick={() => {
            ws.reveal();
            ws.edit((l) => {
              for (const id of ids) show(l, id);
            });
          }}
        >
          نمایش همه
        </button>
        <button
          type="button"
          onClick={() => {
            ws.reveal();
            ws.edit((l) => {
              for (const id of ids) show(l, id, 'closed');
            });
          }}
        >
          بستن همه
        </button>
      </div>
      {Array.from(new Set(ids.map((id) => registry[id].category))).map((category) => (
        <div key={category} className="kw-category">
          <strong>{category}</strong>
          {ids
            .filter((id) => registry[id].category === category && registry[id].title.includes(search.trim()))
            .map((id) => {
              const item = layout.items[id],
                open = item.mode === 'open',
                Icon = registry[id].icon;
              return (
                <button
                  type="button"
                  key={id}
                  data-testid={'kw-toggle-' + id}
                  aria-pressed={open}
                  onClick={() => ws.panel(id, open ? 'closed' : 'open')}
                >
                  <Icon size={14} />
                  {registry[id].title}
                  <small>{open && item.float ? 'شناور' : modes[item.mode]}</small>
                </button>
              );
            })}
        </div>
      ))}
      <div className="kw-line">
        <label>
          <input
            type="checkbox"
            checked={layout.compact}
            onChange={() =>
              ws.edit((l) => {
                l.compact = !l.compact;
              })
            }
          />{' '}
          فشرده
        </label>
        <label>
          تمرکز{' '}
          <select
            value={book.shortcut}
            onChange={(e) => {
              const key = e.target.value;
              change((b) => {
                b.shortcut = key;
              });
            }}
          >
            {['F8', 'F9', 'F10'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="kw-line">
        <input
          aria-label="نام محیط"
          maxLength={64}
          placeholder="نام محیط جدید"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="button" onClick={() => create(name)}>
          ذخیره با نام
        </button>
        <button type="button" onClick={() => create(profile.name + ' (کپی)')}>
          تکثیر
        </button>
        {!built && (
          <>
            <button
              type="button"
              disabled={!name.trim()}
              onClick={() => {
                change((b) => {
                  current(b).name = name.trim();
                });
                setName('');
              }}
            >
              تغییر نام
            </button>
            <button
              type="button"
              onClick={() => {
                change((b) => {
                  current(b).saved = structuredClone(current(b).layout);
                });
                say('نقطه بازگشت ذخیره شد');
              }}
            >
              ذخیره چیدمان
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirm) {
                  ask(true);
                  return;
                }
                change((b) => {
                  b.profiles = b.profiles.filter((p) => p.id !== profile.id);
                  b.active = 'default';
                });
                ws.reveal();
              }}
            >
              {confirm ? 'تأیید حذف محیط' : 'حذف محیط'}
            </button>
          </>
        )}
      </div>
      <div className="kw-line">
        <button type="button" onClick={exportLayout}>
          خروجی JSON
        </button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            e.target.value = '';
            try {
              if (f.size > 500000) throw Error();
              const data = JSON.parse(await f.text());
              if (data.version !== 2 || typeof data.name !== 'string') throw Error();
              create(data.name, recover(data.layout));
            } catch {
              say('فایل چیدمان معتبر نیست.');
            }
          }}
        />
        <button type="button" onClick={() => file.current?.click()}>
          ورود از فایل
        </button>
        <button
          type="button"
          onClick={() => {
            ws.reset();
            say('چیدمان بازیابی شد');
          }}
        >
          {built ? 'بازنشانی محیط' : 'بازگشت به نسخه ذخیره‌شده'}
        </button>
        <button type="button" onClick={() => ws.switchTo('default')}>
          محیط پیش‌فرض
        </button>
      </div>
      <div role="status">{message}</div>
      <small>تغییرات روی این مرورگر ذخیره می‌شود. برای ساخت محیط شخصی «ذخیره با نام» را بزنید.</small>
      <details>
        <summary>میانبرها</summary>Alt + Shift همراه با W پنل‌ها، M بزرگ‌نمایی پنل، H نمایش پنل، R بازگردانی، D
        بازنشانی، S محیط بعد، F تمام‌صفحه و [ یا ] گردش بین پنل‌ها
      </details>
    </>
  );
}
export function Manager({ ws, fullscreen, toggleFullscreen }: { ws: Workspace; fullscreen:boolean; toggleFullscreen:()=>void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="kw-manager" dir="ltr">
      <button
        className="kw-icon"
        ref={trigger}
        data-testid="kw-manager"
        type="button"
        title="پنجره‌ها و مدیریت محیط"
        aria-label="پنجره‌ها و مدیریت محیط"
        aria-expanded={ws.menu}
        onClick={() => ws.setMenu(!ws.menu)}
      >
        <PanelsTopLeft size={14} /> پنجره‌ها
      </button>
      <select aria-label="محیط کاری" dir="rtl" value={ws.profile.id} onChange={(e) => ws.switchTo(e.target.value)}>
        {ws.book.profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <Button
        icon={fullscreen ? Minimize : Fullscreen}
        test="fullscreen-toggle"
        label={fullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه (Alt + Shift + F)'}
        active={fullscreen}
        run={toggleFullscreen}
      />
      {ws.minimized && <Button icon={Maximize2} label="نمایش محیط" run={() => ws.minimize(false)} />}
      {ws.warning && (
        <button type="button" role="status" onClick={() => ws.warn('')}>
          {ws.warning}
        </button>
      )}
      {ws.menu && (
        <MenuWindow
          id="windows"
          ws={ws}
          title={'پنجره‌ها · ' + ws.profile.name}
          close={() => {
            ws.setMenu(false);
            trigger.current?.focus();
          }}
        >
          <Library key={ws.profile.id} ws={ws} />
        </MenuWindow>
      )}
    </div>
  );
}
