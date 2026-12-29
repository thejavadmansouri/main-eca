'use client';

import React, { useState } from 'react';
import { Maximize2, Minimize2, Minus, Settings2, X, ChevronDown } from 'lucide-react';
import type { PopupId, PopupOptions } from './layout';
import type { Workspace } from './useWorkspace';

const defaults: PopupOptions = { wide: false, relaxed: false, hints: true };

export function MenuWindow({
  ws,
  id,
  title,
  close,
  children,
  style,
  bodyRef,
  preferences,
}: {
  ws: Workspace;
  id: PopupId;
  title: string;
  close: () => void;
  children: React.ReactNode;
  style?: React.CSSProperties;
  bodyRef?: React.Ref<HTMLDivElement>;
  preferences?: React.ReactNode;
}) {
  const [max, setMax] = useState(false);
  const [min, setMin] = useState(false);
  const [editing, setEditing] = useState(false);
  const options = ws.layout.popups?.[id] ?? defaults;
  const windows = id === 'windows';
  function change(key: keyof PopupOptions) {
    ws.edit((layout) => {
      const items = (layout.popups ??= {});
      const previous = items[id] ?? defaults;
      items[id] = { ...previous, [key]: !previous[key] };
    });
  }
  function control(action: string, label: string, Icon: typeof X, run: () => void, expanded?: boolean) {
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={expanded}
        data-testid={action === 'customize' && id === 'settings' ? 'menu-customize' : 'popup-' + action}
        onClick={run}
      >
        <Icon size={13} aria-hidden />
      </button>
    );
  }
  const mode = min ? 'min' : max ? 'max' : 'normal';
  return (
    <>
      {windows && !min && <div className="kw-backdrop" onPointerDown={close} />}
      <div
        dir="rtl"
        className={windows ? 'kw-library ks-window' : 'ks-popup ks-window'}
        role={windows ? 'dialog' : 'group'}
        aria-label={title}
        style={style}
        data-testid={'studio-menu-dropdown-' + id}
        data-mode={mode}
        data-wide={options.wide}
        data-relaxed={options.relaxed}
        data-hints={options.hints}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
      >
        <div className="ks-caption">
          <strong title={title}>{title}</strong>
          {control(
            'customize',
            'شخصی‌سازی ' + title,
            Settings2,
            () => {
              setMin(false);
              setEditing(!editing || min);
            },
            editing && !min,
          )}
          {control('minimize', min ? 'باز کردن منو' : 'کوچک کردن منو', min ? ChevronDown : Minus, () =>
            setMin(!min),
          )}
          {control(
            'maximize',
            max && !min ? 'بازگردانی اندازه منو' : 'بزرگ کردن منو',
            max && !min ? Minimize2 : Maximize2,
            () => {
              setMax(min || !max);
              setMin(false);
            },
          )}
          {control('close', 'بستن منو', X, close)}
        </div>
        <div className="ks-scroll" hidden={min}>
          {editing && (
            <div className="ks-options">
              <label>
                <input type="checkbox" checked={options.wide} onChange={() => change('wide')} />
                عرض بیشتر
              </label>
              <label>
                <input type="checkbox" checked={options.relaxed} onChange={() => change('relaxed')} />
                فاصله بیشتر
              </label>
              {(id === 'edit' || id === 'settings' || id === 'view') && (
                <label>
                  <input type="checkbox" checked={options.hints} onChange={() => change('hints')} />
                  نمایش میانبرها
                </label>
              )}
              <button
                type="button"
                data-testid="popup-reset"
                onClick={() =>
                  ws.edit((l) => {
                    if (l.popups) delete l.popups[id];
                  })
                }
              >
                اندازه و فاصله پیش‌فرض
              </button>
              {preferences}
            </div>
          )}
          <div
            ref={bodyRef}
            className="ks-commands"
            role={id === 'insert' ? 'menu' : undefined}
            aria-label={id === 'insert' ? title : undefined}
            onClick={(e) => {
              if ((e.target as Element).closest('[data-command]')) close();
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </>
  );
}
