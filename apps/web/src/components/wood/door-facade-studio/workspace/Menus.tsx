'use client';
import React, { useRef, useState, useEffect } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Ellipsis, RotateCcw } from 'lucide-react';
import { MenuWindow } from './MenuWindow';
import { menuIds, type MenuId } from './layout';
import { useShapeStudioStore } from '../shape-studio/shape-studio-store';
import type { Workspace } from './useWorkspace';

const titles: Record<MenuId, string> = {
  file: 'پرونده',
  edit: 'ویرایش',
  insert: 'درج',
  tools: 'ابزار',
  view: 'نمایش',
  manufacture: 'ساخت',
  settings: 'تنظیمات',
};
export const ZoomContext = React.createContext<{
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  inline: boolean;
} | null>(null);

export function ShapeHistory() {
  const tab = useShapeStudioStore((s) => s.tabs.find((t) => t.doc.id === s.activeTabId) ?? s.tabs[0]);
  return (
    <>
      <button
        type="button"
        data-command
        disabled={!tab?.undoStack.length}
        onClick={() => useShapeStudioStore.getState().undo()}
      >
        بازگشت در سند شکل<kbd>Ctrl + Z</kbd>
      </button>
      <button
        type="button"
        data-command
        disabled={!tab?.redoStack.length}
        onClick={() => useShapeStudioStore.getState().redo()}
      >
        انجام دوباره در سند شکل<kbd>Ctrl + Y</kbd>
      </button>
    </>
  );
}

function Preferences({ ws }: { ws: Workspace }) {
  const prefs = ws.layout.menus ?? { order: [...menuIds], more: [] };
  const commit = (order: MenuId[], more: MenuId[]) =>
    ws.edit((l) => {
      l.menus = { order, more };
    });
  function move(i: number, step: number) {
    const order = [...prefs.order];
    const [value] = order.splice(i, 1);
    order.splice(i + step, 0, value);
    commit(order, prefs.more);
  }
  return (
    <div className="ks-prefs">
      <small>ترتیب از راست به چپ است. موارد بدون تیک در «بیشتر» می‌مانند.</small>
      {prefs.order.map((id, i) => (
        <div key={id}>
          <label>
            <input
              type="checkbox"
              data-testid={'menu-check-' + id}
              disabled={id === 'settings'}
              checked={!prefs.more.includes(id)}
              onChange={(e) =>
                commit(prefs.order, e.target.checked ? prefs.more.filter((k) => k !== id) : [...prefs.more, id])
              }
            />
            {titles[id]}
          </label>
          <button
            type="button"
            title="جلوتر"
            aria-label={'جلوتر بردن ' + titles[id]}
            disabled={!i}
            onClick={() => move(i, -1)}
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            title="عقب‌تر"
            aria-label={'عقب‌تر بردن ' + titles[id]}
            disabled={i === prefs.order.length - 1}
            onClick={() => move(i, 1)}
          >
            <ArrowDown size={13} />
          </button>
        </div>
      ))}
      <button type="button" data-testid="menu-reset" onClick={() => commit([...menuIds], [])}>
        <RotateCcw size={13} />
        بازنشانی منوها
      </button>
    </div>
  );
}

export function Menus({ ws, content, shape }: { ws: Workspace; shape?: boolean; content: Record<MenuId, React.ReactNode> }) {
  const [open, setOpen] = useState<MenuId | 'more' | null>(null);

  const [right, setRight] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const prefs = ws.layout.menus ?? { order: [...menuIds], more: [] };
  const more = shape ? [] : prefs.more;
  const order: MenuId[] = shape ? ['file', 'edit'] : prefs.order;
  const trigger = open && open !== 'more' && more.includes(open) ? 'more' : open;
  function close(focus = false) {
    if (focus) nav.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus();
    setOpen(null);
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (nav.current?.querySelector('[data-mode="min"]') && !(e.target as Element).closest?.('.kw-manager'))
        return;
      if (!nav.current?.contains(e.target as Node)) setOpen(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        nav.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus();
        setOpen(null);
      }
    }
    function resize() {
      setOpen(null);
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);
  return (
    <nav
      ref={nav}
      className="ks-menus"
      dir="rtl"
      aria-label="منوی اصلی استودیو"
      onKeyDown={(e) => {
        if (
          e.target instanceof HTMLSelectElement ||
          !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
        )
          return;
        const top = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
        const root = top ? nav.current : panel.current;
        if (!top && panel.current?.closest('[hidden]')) return;
        if (!root) return;
        const nodes = Array.from(
          root.querySelectorAll<HTMLElement>(
            top ? ':scope > button' : 'button:not(:disabled),select,input:not(:disabled)',
          ),
        );
        if (!nodes.length) return;
        e.preventDefault();
        e.stopPropagation();
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? -1 : 1;
        const next = nodes[index < 0 ? 0 : (index + step + nodes.length) % nodes.length];
        next.focus();
        if (top && open && next.getAttribute('aria-expanded') !== 'true') next.click();
      }}
    >
      {[...order.filter((id) => !more.includes(id)), ...(more.length ? ['more' as const] : [])].map((id) => (
        <button
          key={id}
          type="button"
          aria-expanded={trigger === id}
          data-testid={'studio-menu-' + id}
          onClick={(e) => {
            if (trigger === id) {
              close();
              return;
            }
            const container = nav.current!.getBoundingClientRect(),
              button = e.currentTarget.getBoundingClientRect();
            setRight(Math.min(container.right - button.right, container.right - 354));

            ws.setMenu(false);
            setOpen(id);
          }}
        >
          {id === 'more' ? (
            <>
              <Ellipsis size={14} />
              بیشتر
            </>
          ) : (
            titles[id]
          )}
        </button>
      ))}
      {open && (
        <MenuWindow
          key={open}
          ws={ws}
          id={open}
          title={open === 'more' ? 'بیشتر' : titles[open]}
          style={{ right }}
          bodyRef={panel}
          close={() => close(true)}
          preferences={open === 'settings' ? <Preferences ws={ws} /> : undefined}
        >
          {open === 'more'
            ? prefs.order
                .filter((id) => more.includes(id))
                .map((id) => (
                  <button type="button" key={id} onClick={() => setOpen(id)}>
                    {titles[id]}
                    <ChevronDown size={12} />
                  </button>
                ))
            : content[open]}
        </MenuWindow>
      )}
    </nav>
  );
}
