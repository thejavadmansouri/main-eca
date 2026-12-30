'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useAuthStore } from '@/lib/auth-store';
import { useStudioStore } from '../studio-store';
import { Book, Layout, Id, Profile, decode, fresh, show, ids, preset, builtin } from './layout';

export type Action = (layout: Layout) => void;
export function current(book: Book) {
  return book.profiles.find((p) => p.id === book.active)!;
}
export function addProfile(book: Book, name: string, layout: Layout, id: string) {
  if (!name.trim() || book.profiles.length >= 40 || book.profiles.some((p) => p.id === id)) return false;
  book.profiles.push({
    id,
    name: name.trim().slice(0, 64),
    layout: structuredClone(layout),
    saved: structuredClone(layout),
  });
  book.active = id;
  return true;
}
export function resetProfile(p: Profile) {
  p.layout = builtin(p.id) ? preset(p.id) : structuredClone(p.saved ?? preset('default'));
}
export function loadBook(storage: Storage, key: string) {
  const raw = storage.getItem(key);
  if (raw) {
    try {
      const book = decode(raw);
      const parsed = JSON.parse(raw);
      if (
        parsed.version === 2 &&
        (!parsed.profiles.length || !parsed.profiles.some((p: Profile) => p?.id === book.active))
      )
        throw Error('Invalid profile');
      if (parsed.version === 2 && parsed.profiles.some((p: Profile) => !book.profiles.some((q) => q.id === p?.id)))
        return { book, warning: 'بخشی از چیدمان نامعتبر بود و بازیابی نشد.' };
      return { book, warning: '' };
    } catch {
      const last = storage.getItem(key + '.bak');
      if (last)
        try {
          return { book: decode(last), warning: 'نسخه پشتیبان چیدمان بازیابی شد' };
        } catch {}
      return { book: fresh(), warning: 'چیدمان خوانده نشد. تنظیمات پیش‌فرض فعال شد.' };
    }
  }
  return { book: fresh(), warning: '' };
}

export function useWorkspace(toggleFullscreen: () => void) {
  const user = useAuthStore((s) => s.user?.id);
  const key = 'kardo.studio.workspace.' + (user ?? 'local');
  const [book, setBook] = useState(() => {
    const initial = fresh(),
      state = useStudioStore.getState(),
      l = current(initial).layout;
    if (state.isInspectorOpen) show(l, 'inspector');
    if (!state.isBottomDrawerOpen) show(l, 'grid', 'closed');
    return initial;
  });
  // Fast Refresh may retain a book from before a registry addition.
  if (book.profiles.some((p) => ids.some((id) => !p.layout.items[id]))) setBook(decode(JSON.stringify(book)));
  const [ready, setReady] = useState('');
  const [warning, warn] = useState('');
  const [focus, setFocus] = useState(false);
  const [menu, setMenu] = useState(false);
  const [minimized, minimize] = useState(false);
  const [expanded, expand] = useState(false);
  const [peek, setPeek] = useState<Id>();
  const [selected, select] = useState<Id>('tools');
  const profile = current(book);
  const layout = ids.every((id) => profile.layout.items[id]) ? profile.layout : preset('default');
  const change = useCallback((fn: (b: Book) => void) => {
    setBook((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  }, []);
  const edit = useCallback((fn: Action) => change((b) => fn(current(b).layout)), [change]);
  const reveal = useCallback(() => {
    setFocus(false);
    minimize(false);
    setPeek(undefined);
  }, []);
  const toggleFocus = useCallback(() => {
    minimize(false);
    setPeek(undefined);
    setMenu(false);
    setFocus((f) => !f);
  }, []);
  const panel = useCallback(
    (id: Id, mode: Layout['items'][Id]['mode']) => {
      reveal();
      select(id);
      edit((l) => show(l, id, mode));
    },
    [edit, reveal],
  );
  const switchTo = useCallback(
    (id: string) => {
      reveal();
      setMenu(false);
      change((b) => {
        if (b.profiles.some((p) => p.id === id)) b.active = id;
      });
    },
    [change, reveal],
  );
  const reset = useCallback(() => {
    reveal();
    expand(false);
    change((b) => resetProfile(current(b)));
  }, [reveal, change]);
  const restore = useCallback(() => {
    reveal();
    expand(false);
    edit((l) => {
      delete l.max;
    });
  }, [edit, reveal]);
  const maximize = useCallback(
    (id: Id) => {
      reveal();
      select(id);
      edit((l) => {
        if (l.max === id) delete l.max;
        else {
          show(l, id);
          l.max = id;
        }
      });
    },
    [edit, reveal],
  );

  // Hydrate after SSR. Never serialize the engineering store.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const init = loadBook(localStorage, key);
        if (!localStorage.getItem(key)) {
          const state = useStudioStore.getState(),
            l = current(init.book).layout;
          l.layoutMode = state.layoutMode;
          const width = Number(localStorage.getItem('kardo-studio-inspector-width-px'));
          const height = Number(localStorage.getItem('kardo-studio-bottom-drawer-height-px'));
          if (width >= 260 && width <= 720) l.inspectorWidth = width;
          if (height >= 120 && height <= 1200) l.gridHeight = height;
          if (state.isInspectorOpen) show(l, 'inspector');
          if (!state.isBottomDrawerOpen) show(l, 'grid', 'closed');
        }
        setBook(init.book);
        warn(init.warning);
      } catch {
        setBook(fresh());
        warn('ذخیره محلی چیدمان در دسترس نیست');
      }
      setReady(key);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const pending = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      pending.current?.();
      pending.current = null;
    },
    [key],
  );
  useEffect(() => {
    if (ready !== key) return;
    const save = () => {
      try {
        const raw = JSON.stringify(book),
          last = localStorage.getItem(key);
        if (last === raw) return;
        if (last)
          try {
            decode(last);
            localStorage.setItem(key + '.bak', last);
          } catch {}
        localStorage.setItem(key, raw);
      } catch {
        warn('ذخیره چیدمان ممکن نیست؛ از خروجی فایل استفاده کنید.');
      }
    };
    pending.current = save;
    const token = setTimeout(save, 180);
    window.addEventListener('pagehide', save);
    return () => {
      clearTimeout(token);
      window.removeEventListener('pagehide', save);
    };
  }, [book, key, ready]);

  // Legacy commands remain usable by the grid, scene picker and inspector.
  const syncing = useRef(false);
  useEffect(() => {
    if (ready && ready !== key) return;
    syncing.current = true;
    const st = useStudioStore.getState();
    const open = (id: Id) => ['open', 'collapsed'].includes(layout.items[id].mode);
    const layoutMode = layout.layoutMode ?? 'standard_60_40';
    if (
      st.layoutMode !== layoutMode ||
      st.isInspectorOpen !== open('inspector') ||
      st.isBottomDrawerOpen !== open('grid')
    ) {
      useStudioStore.setState({
        layoutMode,
        isInspectorOpen: open('inspector'),
        isBottomDrawerOpen: open('grid'),
      });
    }
    syncing.current = false;
  }, [layout, key, ready]);
  useEffect(
    () =>
      useStudioStore.subscribe((s, prev) => {
        if (syncing.current) return;
        if (s.layoutMode !== prev.layoutMode)
          edit((l) => {
            l.layoutMode = s.layoutMode;
            delete l.gridHeight;
          });
        if (
          s.isInspectorOpen !== prev.isInspectorOpen ||
          (s.explicitFocusNonce !== prev.explicitFocusNonce && s.isInspectorOpen)
        )
          panel('inspector', s.isInspectorOpen ? 'open' : 'closed');
        if (s.isBottomDrawerOpen !== prev.isBottomDrawerOpen)
          panel('grid', s.isBottomDrawerOpen ? 'open' : 'closed');
      }),
    [panel, edit],
  );

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]'))
      )
        return;
      if (document.querySelector('[role=dialog][aria-modal=true]')) return;
      if (e.key === 'Escape') {
        if (document.querySelector('.ks-popup')) return;
        if (menu) setMenu(false);
        else if (peek) setPeek(undefined);
        else if (focus) toggleFocus();
        else if (minimized || layout.max || expanded) restore();
        else return;
      } else if (e.key === book.shortcut && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) toggleFocus();
      else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        switch (e.code) {
          case 'KeyW':
            setMenu((v) => !v);
            break;
          case 'KeyF':
            toggleFullscreen();
            break;
          case 'KeyR':
            restore();
            break;
          case 'KeyD':
            reset();
            break;
          case 'KeyM':
            maximize(selected);
            break;
          case 'KeyH':
            panel(selected, layout.items[selected].mode === 'open' ? 'closed' : 'open');
            break;
          case 'KeyS':
            switchTo(book.profiles[(book.profiles.indexOf(profile) + 1) % book.profiles.length].id);
            break;
          case 'BracketLeft':
          case 'BracketRight': {
            const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.kw-deck [data-dock-tab]'));
            const index = buttons.findIndex((btn) => btn === document.activeElement);
            const next = buttons[(index + buttons.length + (e.code === 'BracketLeft' ? -1 : 1)) % buttons.length];
            next?.click();
            next?.focus();
            break;
          }
          default:
            return;
        }
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [
    book,
    expanded,
    focus,
    layout,
    maximize,
    menu,
    minimized,
    panel,
    peek,
    profile,
    reset,
    restore,
    selected,
    switchTo,
    toggleFocus,
    toggleFullscreen,
  ]);
  return {
    book,
    profile,
    layout,
    focus,
    menu,
    setMenu,
    toggleFocus,
    minimized,
    minimize,
    expanded,
    expand,
    peek,
    setPeek,
    selected,
    select,
    change,
    edit,
    panel,
    switchTo,
    reset,
    restore,
    maximize,
    reveal,
    warning,
    warn,
    ready: ready === key,
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
