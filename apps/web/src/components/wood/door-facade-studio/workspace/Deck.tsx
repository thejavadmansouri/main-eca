'use client';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Ellipsis, Maximize2, Minimize2, Minus, Pin, PinOff, X } from 'lucide-react';
import {
  active,
  clamp,
  directions,
  dock,
  find,
  fit,
  ids,
  meta,
  project,
  registry,
  show,
  sideName,
  visible,
  visit,
  type Tab,
  type Id,
  type Box,
  type Side,
} from './layout';
import { Button } from './Manager';
import type { Workspace } from './useWorkspace';

type Drag = {
  id: Id;
  group: boolean;
  pointer: number;
  startX: number;
  startY: number;
  base: Box;
  kind: 'move' | 'size';
};
type Drop = { target: Tab; side: Side; box: Box };
const style = (b: Box) => ({ left: b.x, top: b.y, width: b.w, height: b.h });
function inside(b: Box, x: number, y: number) {
  return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
}
export function hit(b: Box, x: number, y: number): Side {
  const u = (x - b.x) / b.w,
    v = (y - b.y) / b.h;
  const edge = Math.min(u, v, 1 - u, 1 - v);
  return edge > 0.27 ? 'center' : edge === u ? 'left' : edge === v ? 'top' : edge === 1 - u ? 'right' : 'bottom';
}
function preview(b: Box, s: Side) {
  if (s === 'center') return b;
  const horizontal = s === 'left' || s === 'right',
    axis = horizontal ? 'x' : 'y',
    dim = horizontal ? 'w' : 'h';
  return { ...b, [axis]: b[axis] + (s === 'right' || s === 'bottom' ? b[dim] * 0.68 : 0), [dim]: b[dim] * 0.32 };
}

function PanelHeader({
  ws,
  id,
  tabs,
  start,
  box,
  w,
  h,
}: {
  w: number;
  h: number;
  ws: Workspace;
  id: Tab;
  tabs: Tab[];
  start: (event: React.PointerEvent, id: Id, box: Box, group: boolean, kind: Drag['kind']) => void;
  box: Box;
}) {
  const [options, setOptions] = useState(false);
  const l = ws.layout;
  const group = find(l.tree, id)!;
  const item = id === 'canvas' ? null : l.items[id];
  const isPeek = ws.peek === id;
  const narrow = box.w < 185;
  const [target, setTarget] = useState<Tab>('canvas');
  const dest = target !== 'canvas' && !visible(l, target) ? 'canvas' : target;
  const menuButton = useRef<HTMLButtonElement>(null);
  function close() {
    setOptions(false);
    menuButton.current?.focus();
  }
  return (
    <>
      <div
        className="kw-header"
        dir="rtl"
        onPointerDown={(e) => {
          if (id !== 'canvas' && !(e.target as Element).closest('button') && !l.max)
            start(e, id, box, e.shiftKey, 'move');
        }}
        onDoubleClick={(e) => {
          if (id !== 'canvas' && !(e.target as Element).closest('button')) ws.maximize(id);
        }}
      >
        <div className="kw-tabs">
          {tabs.map((tab) => {
            const Icon = meta[tab].icon;
            return (
              <button
                type="button"
                key={tab}
                data-dock-tab={tab}
                title={meta[tab].title}
                aria-label={meta[tab].title}
                aria-pressed={id === tab}
                onPointerDown={(e) => {
                  if (tab !== 'canvas' && !l.max) start(e, tab, box, e.shiftKey, 'move');
                }}
                onClick={() => {
                  if (tab !== 'canvas') ws.select(tab);
                  if (id !== tab)
                    ws.edit((d) => {
                      find(d.tree, tab)!.active = tab;
                    });
                }}
              >
                <Icon size={14} />
                {!narrow && <span>{meta[tab].title}</span>}
              </button>
            );
          })}
        </div>
        {id !== 'canvas' && item && (
          <>
            {!narrow && (
              <>
                <Button
                  icon={item.mode === 'collapsed' ? ChevronDown : ChevronUp}
                  label={item.mode === 'collapsed' ? 'باز کردن پنل' : 'جمع کردن پنل'}
                  run={() => ws.panel(id, item.mode === 'collapsed' ? 'open' : 'collapsed')}
                />
                <Button
                  icon={l.max === id ? Minimize2 : Maximize2}
                  label={l.max === id ? 'بازگردانی پنل' : 'بزرگ کردن پنل'}
                  run={() => ws.maximize(id)}
                />
              </>
            )}
            <button
              type="button"
              className="kw-icon"
              data-testid={'kw-options-' + id}
              ref={menuButton}
              aria-label="گزینه‌های پنل"
              title="گزینه‌های پنل"
              aria-expanded={options}
              onClick={() => setOptions(!options)}
            >
              <Ellipsis size={15} />
            </button>
            {box.w >= 100 && (
              <Button
                icon={X}
                test={'kw-close-' + id}
                label={'بستن پنل ' + meta[id].title}
                run={() => ws.panel(id, 'closed')}
              />
            )}
          </>
        )}
      </div>
      {options && id !== 'canvas' && item && (
        <>
          <div className="kw-backdrop" onPointerDown={close} />
          <div
            role="dialog"
            aria-label="گزینه‌های پنل"
            dir="rtl"
            className="kw-options"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
              }
            }}
            style={{
              left: clamp(box.x, 4, w - 210) - box.x,
              top: clamp(box.y + 29, 4, h - 346) - box.y,
              maxHeight: Math.min(340, h - 8),
              maxWidth: Math.min(215, w - 8),
            }}
          >
            <strong>{registry[id].title}</strong>
            <button
              type="button"
              onClick={() => {
                close();
                ws.panel(id, isPeek ? 'open' : 'auto');
              }}
            >
              {isPeek ? <Pin size={13} /> : <PinOff size={13} />}
              {isPeek ? 'سنجاق کردن' : 'پنهان‌سازی خودکار'}
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                ws.panel(id, 'minimized');
              }}
            >
              <Minus size={13} />
              کوچک کردن
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                ws.maximize(id);
              }}
            >
              {l.max === id ? 'بازگردانی' : 'بزرگ کردن'}
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                ws.panel(id, item.mode === 'collapsed' ? 'open' : 'collapsed');
              }}
            >
              {item.mode === 'collapsed' ? 'گسترش' : 'جمع کردن'}
            </button>
            <button
              type="button"
              data-testid={'kw-float-' + id}
              onClick={() => {
                close();
                ws.reveal();
                ws.edit((d) => {
                  show(d, id);
                  if (item.float) {
                    delete d.items[id].float;
                    show(d, id);
                  } else
                    d.items[id].float = {
                      x: box.x + 32,
                      y: box.y + 24,
                      w: Math.max(230, Math.min(box.w, 650)),
                      h: Math.max(200, Math.min(box.h, 490)),
                    };
                });
              }}
            >
              {item.float ? 'بازگشت به جای قبلی' : 'شناور کردن'}
            </button>
            <label>
              کنار{' '}
              <select aria-label="مقصد اتصال" value={dest} onChange={(e) => setTarget(e.target.value as Tab)}>
                {(['canvas', ...ids] as Tab[])
                  .filter((x) => x !== id && visible(l, x))
                  .map((x) => (
                    <option key={x} value={x}>
                      {meta[x].title}
                    </option>
                  ))}
              </select>
            </label>
            <div className="kw-line">
              {directions.map((side) => (
                <button
                  type="button"
                  key={side}
                  data-testid={'kw-dock-' + side}
                  onClick={() => {
                    close();
                    ws.reveal();
                    ws.edit((d) => {
                      dock(d, id, dest, side);
                    });
                  }}
                >
                  {sideName[side]}
                </button>
              ))}
            </div>
            {tabs.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    ws.edit((d) => {
                      const g = find(d.tree, id)!;
                      g.tabs = g.tabs.filter((x) => x !== id);
                      g.tabs.unshift(id);
                    });
                  }}
                >
                  انتقال به ابتدای گروه
                </button>
                {!group.tabs.includes(dest) && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      ws.edit((d) => {
                        dock(d, id, dest, 'center', true);
                      });
                    }}
                  >
                    ادغام گروه
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => {
                close();
                ws.panel(id, 'closed');
              }}
            >
              بستن پنل
            </button>
          </div>
        </>
      )}
    </>
  );
}

interface Props {
  ws: Workspace;
  canvas: React.ReactNode;
  panels: Record<Id, React.ReactNode>;
  direction?: 'rtl' | 'ltr';
  gridRatio: number;
  shape?: boolean;
}
export function Deck({ ws, canvas, panels, direction = 'rtl', gridRatio, shape }: Props) {
  const l = ws.layout;
  const [size, resize] = useState({ w: 1280, h: 680 });
  const [drag, setDrag] = useState<Drag>();
  const [motion, move] = useState<{ box: Box; drop?: Drop; invalid: boolean }>();
  const [bar, setBar] = useState<{ path: string; ratio: number; box: Box }>();
  const [seen, setSeen] = useState<Id[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    function update() {
      if (el?.clientWidth && el.clientHeight)
        resize((prev) =>
          prev.w === el.clientWidth && prev.h === el.clientHeight
            ? prev
            : { w: el.clientWidth, h: el.clientHeight },
        );
    }
    update();
    const ob = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ob?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ob?.disconnect();
      window.removeEventListener('resize', update);
      clearTimeout(timer.current);
    };
  }, [ref]);
  const { w, h } = size;
  const full = { x: 0, y: 0, w, h };
  const focus = ws.focus || shape;
  const layout = { ...l, gridHeight: l.gridHeight ?? Math.round(h * gridRatio) };
  const { slots, dividers, overflow } = project(layout, w, h);
  const canvasSlot = slots.find((s) => s.group.tabs.includes('canvas'));
  const hidden = ids.filter((id) => overflow.has(id) || !['open', 'collapsed'].includes(l.items[id].mode));
  const visibleList = ids.filter((id) => l.items[id].mode === 'open' || ws.peek === id);
  const missing = visibleList.filter((id) => !seen.includes(id));
  if (missing.length) setSeen([...seen, ...missing]);
  function cancel() {
    setDrag(undefined);
    move(undefined);
    setBar(undefined);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel();
    }
    window.addEventListener('keydown', key);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', cancel);
    };
  }, []);
  function start(e: React.PointerEvent, id: Id, base: Box, group: boolean, kind: Drag['kind']) {
    if (e.button !== 0 || (!e.isPrimary && e.pointerType === 'touch')) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ pointer: e.pointerId, id, group, base, startX: e.clientX, startY: e.clientY, kind });
  }
  function track(e: React.PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { id, base, kind } = drag,
      dx = e.clientX - drag.startX,
      dy = e.clientY - drag.startY;
    if (!motion && Math.abs(dx) + Math.abs(dy) < 5) return;
    if (kind === 'size') {
      move({ box: fit({ ...base, w: base.w + dx, h: base.h + dy }, w, h, id), invalid: false });
      return;
    }
    const bounds = ref.current!.getBoundingClientRect(),
      x = e.clientX - bounds.left,
      y = e.clientY - bounds.top;
    const box = fit(
      { x: base.x + dx, y: base.y + dy, w: Math.min(base.w, 680), h: Math.min(base.h, 500) },
      w,
      h,
      id,
    );
    const slot = slots.find((s) => inside(s.box, x, y));
    let drop: Drop | undefined;
    const floating = Boolean(l.items[id].float);
    if (slot && !e.altKey) {
      const tab = document.elementFromPoint?.(e.clientX, e.clientY)?.closest<HTMLElement>('[data-dock-tab]')
        ?.dataset.dockTab as Tab | undefined;
      const edge = tab ? 'center' : hit(slot.box, x, y);
      const target =
        tab && tab !== id && slot.group.tabs.includes(tab)
          ? tab
          : slot.active === id
            ? slot.group.tabs.find((t) => t !== id && visible(l, t))
            : slot.active;
      const middle =
        Math.abs(x - slot.box.x - slot.box.w / 2) < 32 && Math.abs(y - slot.box.y - slot.box.h / 2) < 20;
      if (target && (!floating || edge !== 'center' || e.shiftKey || middle || tab))
        drop = { target, side: edge, box: slot.box };
    }
    move({
      box,
      drop,
      invalid: !inside(full, x, y) || Boolean(drop && drag.group && find(l.tree, id)?.tabs.includes(drop.target)),
    });
  }
  function finish() {
    if (drag && motion && !motion.invalid) {
      const { id } = drag,
        { drop, box } = motion;
      ws.reveal();
      ws.edit((d) => {
        if (drop) dock(d, id, drop.target, drop.side, drag.group && !d.items[id].float);
        else {
          show(d, id);
          d.items[id].float = box;
        }
      });
    }
    cancel();
  }
  function ratio(path: string, value: number) {
    ws.edit((d) => {
      const t = visit(d.tree, path);
      if (!('axis' in t)) return;
      t.ratio = clamp(value, 0.04, 0.96);
      if (t.axis === 'x' && 'tabs' in t.a && active(d, t.a) === 'inspector') delete d.inspectorWidth;
      if (t.axis === 'y' && 'tabs' in t.b && active(d, t.b) === 'grid')
        d.gridHeight = Math.round((1 - t.ratio) * ((dividers.find((v) => v.path === path)?.parent.h ?? h) - 5));
    });
  }
  function header(id: Tab, box: Box, tabs: Tab[]) {
    return <PanelHeader key={id + ':head'} ws={ws} id={id} tabs={tabs} box={box} w={w} h={h} start={start} />;
  }
  function peek(id: Id) {
    clearTimeout(timer.current);
    ws.setPeek(id);
  }
  function leave() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => ws.setPeek(undefined), 320);
  }
  return (
    <div className="kw-surface" data-compact={l.compact} dir={direction}>
      <div
        ref={ref}
        data-testid="kw-deck"
        onLostPointerCapture={cancel}
        className="kw-deck"
        onPointerMove={track}
        onPointerUp={finish}
        onPointerCancel={cancel}
      >
        <div
          data-testid="kw-canvas"
          className="kw-slot kw-canvas"
          style={{
            ...style(focus ? full : (canvasSlot?.box ?? full)),
            visibility: !focus && (l.max || canvasSlot?.active !== 'canvas') ? 'hidden' : 'visible',
          }}
        >
          {!focus &&
          !l.max &&
          canvasSlot?.active === 'canvas' &&
          canvasSlot.group.tabs.filter((t) => visible(l, t)).length > 1
            ? header(
                'canvas',
                canvasSlot.box,
                canvasSlot.group.tabs.filter((t) => visible(l, t)),
              )
            : null}
          <div key="canvas" className="kw-body">
            {canvas}
          </div>
        </div>
        {ids.map((id) => {
          const item = l.items[id],
            isPeek = ws.peek === id,
            slot = slots.find((s) => s.active === id);
          const shown =
            !focus &&
            (l.max
              ? l.max === id
              : isPeek ||
                !!slot ||
                (!!item.float && visibleList.includes(id)) ||
                (!!item.float && item.mode === 'collapsed'));
          if (!seen.includes(id) && !shown) return null;
          const isFloat = isPeek || !!item.float,
            collapsed = item.mode === 'collapsed';
          const initial = item.float ?? {
            x: 12,
            y: h - registry[id].h - 8,
            w: Math.max(240, registry[id].w),
            h: registry[id].h,
          };
          const box = l.max === id ? full : isFloat ? fit(initial, w, h, id) : (slot?.box ?? full);
          const tabs = !slot || isFloat || l.max ? [id] : slot.group.tabs.filter((t) => visible(l, t));
          return (
            <div
              key={id}
              data-testid={'kw-slot-' + id}
              data-floating={isFloat}
              data-narrow={box.w < 125}
              dir={direction}
              hidden={!shown}
              className="kw-slot"
              onPointerDownCapture={() => {
                ws.select(id);
                if (item.float && l.z.at(-1) !== id)
                  ws.edit((d) => {
                    d.z = d.z.filter((x) => x !== id).concat(id);
                  });
              }}
              onMouseEnter={() => {
                if (isPeek) clearTimeout(timer.current);
              }}
              onMouseLeave={() => {
                if (isPeek) leave();
              }}
              style={{
                ...style(box),
                height: collapsed ? 30 : box.h,
                zIndex: isPeek ? 40 : isFloat ? 12 + l.z.indexOf(id) : undefined,
              }}
            >
              {shown && header(id, box, tabs)}
              <div key="body" className="kw-body" hidden={collapsed}>
                {panels[id]}
              </div>
              {item.float && !l.max && !collapsed && (
                <div
                  className="kw-grip"
                  role="separator"
                  tabIndex={0}
                  aria-label="اندازه پنل شناور"
                  onPointerDown={(e) => start(e, id, box, false, 'size')}
                  onKeyDown={(e) => {
                    if (!e.key.startsWith('Arrow')) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const b = {
                      ...box,
                      w: box.w + (e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0),
                      h: box.h + (e.key === 'ArrowDown' ? 16 : e.key === 'ArrowUp' ? -16 : 0),
                    };
                    ws.edit((d) => {
                      d.items[id].float = fit(b, w, h, id);
                    });
                  }}
                />
              )}
            </div>
          );
        })}
        {!focus &&
          !l.max &&
          dividers.map((v) => {
            const x = v.axis === 'x',
              dim = x ? 'w' : 'h';
            return (
              <div
                role="separator"
                tabIndex={0}
                key={v.path}
                aria-label="تغییر اندازه گروه"
                aria-orientation={x ? 'vertical' : 'horizontal'}
                aria-valuenow={Math.round(v.ratio * 100)}
                className="kw-divider"
                style={{ ...style(v.box), cursor: x ? 'col-resize' : 'row-resize' }}
                onDoubleClick={() => ratio(v.path, 0.5)}
                onKeyDown={(e) => {
                  if (e.key.startsWith('Arrow')) {
                    e.stopPropagation();
                    e.preventDefault();
                    ratio(v.path, v.ratio + (['ArrowUp', 'ArrowLeft'].includes(e.key) ? -0.04 : 0.04));
                  }
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setBar(v);
                }}
                onPointerMove={(e) => {
                  if (!bar || bar.path !== v.path) return;
                  const bounds = ref.current!.getBoundingClientRect();
                  const pos = (x ? e.clientX - bounds.left : e.clientY - bounds.top) - v.parent[v.axis];
                  setBar({
                    path: v.path,
                    ratio: pos / Math.max(1, v.parent[dim] - 5),
                    box: { ...v.box, [v.axis]: v.parent[v.axis] + clamp(pos, 0, v.parent[dim]) },
                  });
                }}
                onPointerUp={() => {
                  if (bar && bar.ratio !== v.ratio) ratio(v.path, bar.ratio);
                }}
              />
            );
          })}
        {bar && <div className="kw-guide" style={style(bar.box)} />}
        {motion && (
          <div className="kw-feedback">
            <div
              className="kw-preview"
              data-invalid={motion.invalid}
              style={style(motion.drop ? preview(motion.drop.box, motion.drop.side) : motion.box)}
            >
              {motion.invalid ? 'محل نامعتبر' : motion.drop ? sideName[motion.drop.side] : 'شناور'}
            </div>
            {motion.drop && (
              <div className="kw-targets" style={style(motion.drop.box)}>
                {directions.map((side) => (
                  <span key={side} data-side={side} data-hot={side === motion.drop?.side}>
                    {sideName[side]}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {!focus && hidden.length > 0 && (
        <div className="kw-rail" aria-label="پنل‌های پنهان" dir="rtl">
          {hidden.map((id) => {
            const Icon = registry[id].icon,
              auto = overflow.has(id) || l.items[id].mode === 'auto';
            return (
              <button
                type="button"
                key={id}
                data-testid={'kw-restore-' + id}
                title={registry[id].title}
                onClick={() => {
                  clearTimeout(timer.current);
                  if (overflow.has(id)) ws.maximize(id);
                  else ws.panel(id, 'open');
                }}
                onMouseEnter={() => {
                  clearTimeout(timer.current);
                  if (auto) peek(id);
                  else timer.current = setTimeout(() => peek(id), 400);
                }}
                onMouseLeave={leave}
                onFocus={() => {
                  if (auto) peek(id);
                }}
              >
                <Icon size={13} />
                <span>{registry[id].title}</span>
                {auto && <PinOff size={12} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
