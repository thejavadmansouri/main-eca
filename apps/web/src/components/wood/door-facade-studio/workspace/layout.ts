import { z } from 'zod';
import { Boxes, FolderTree, Layers, ListChecks, PanelsTopLeft, Settings2, Table2, Wrench } from 'lucide-react';

export const directions = ['left', 'right', 'top', 'bottom', 'center'] as const;
export type Side = (typeof directions)[number];
export const sideName: Record<Side, string> = {
  left: 'چپ',
  right: 'راست',
  top: 'بالا',
  bottom: 'پایین',
  center: 'هم‌گروه',
};
function panel(
  title: string,
  icon: typeof Boxes,
  category: string,
  side: Side,
  w: number,
  h: number,
  visible = false,
  min = 220,
) {
  return {
    title,
    icon,
    category,
    side,
    w,
    h,
    visible,
    min,
    minHeight: 100,
    workspaces: 'all',
    directions,
    floating: true,
    resizable: true,
    closable: true,
    persist: true,
    state: 'retain while mounted',
    permission: 'studio',
  };
}
export const registry = {
  tools: panel('ابزار', Wrench, 'طراحی', 'right', 150, 460, true, 46),
  inspector: panel('مشخصات', Settings2, 'طراحی', 'left', 340, 480, false, 260),
  tree: panel('ساختار پروژه', FolderTree, 'طراحی', 'left', 280, 350),
  layers: panel('لایه‌ها', Layers, 'طراحی', 'left', 300, 340),
  materials: panel('بانک متریال', Boxes, 'ساخت', 'right', 380, 450),
  grid: panel('جدول قطعات', Table2, 'ساخت', 'bottom', 660, 260, true, 300),
  bom: panel('قطعات و برش', Boxes, 'ساخت', 'bottom', 640, 300, false, 300),
  dfm: panel('کنترل ساخت', ListChecks, 'ساخت', 'right', 360, 350),
};
export type Id = keyof typeof registry;
export const ids = Object.keys(registry) as Id[];
export type Tab = Id | 'canvas';
export const meta = { ...registry, canvas: panel('بوم', PanelsTopLeft, 'طراحی', 'center', 600, 480, true, 240) };
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Group = { tabs: Tab[]; active: Tab };
export type Split = { axis: 'x' | 'y'; ratio: number; a: Tree; b: Tree };
export type Tree = Group | Split;
export type Mode = 'open' | 'closed' | 'minimized' | 'auto' | 'collapsed';
export interface Item {
  mode: Mode;
  float?: Box;
}
export const menuIds = ['file', 'edit', 'insert', 'tools', 'view', 'manufacture', 'settings'] as const;
export type MenuId = (typeof menuIds)[number];
const popupOptions = z.object({
  wide: z.boolean(),
  relaxed: z.boolean(),
  hints: z.boolean(),
});
export type PopupOptions = z.infer<typeof popupOptions>;
export type PopupId = MenuId | 'more' | 'windows';
const menus = z.object({
  order: z.array(z.enum(menuIds)).max(menuIds.length),
  more: z.array(z.enum(menuIds)).max(menuIds.length),
});
export interface Layout {
  popups?: Partial<Record<PopupId, PopupOptions>>;
  menus?: z.infer<typeof menus>;
  tree: Tree;
  items: Record<Id, Item>;
  z: Id[];
  max?: Id;
  compact: boolean;
  toolbar: boolean;
  inspectorWidth?: number;
  gridHeight?: number;
  outlineHeight?: number;
  outlineOpen?: boolean;
  layoutMode?: 'fast_80_20' | 'standard_60_40' | 'pro_30_70';
}
export const builtins = {
  default: 'پیش‌فرض',
  design: 'طراحی',
  assembly: 'مونتاژ',
  manufacturing: 'ساخت',
  minimal: 'حداقلی',
  canvas: 'تمام بوم',
};
export type Builtin = keyof typeof builtins;
export const builtin = (k: string): k is Builtin => Object.hasOwn(builtins, k);
export interface Profile {
  id: string;
  name: string;
  layout: Layout;
  saved?: Layout;
}
export interface Book {
  version: 2;
  active: string;
  profiles: Profile[];
  shortcut: string;
}
export const group = (...tabs: Tab[]): Group => ({ tabs, active: tabs[0] });
export const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(Number.isFinite(n) ? n : lo, Math.max(lo, hi)));
export function preset(key: Builtin): Layout {
  const defaults: Record<Builtin, Id[]> = {
    default: ids.filter((id) => registry[id].visible),
    design: ['tools', 'inspector', 'layers'],
    assembly: ['tools', 'inspector', 'tree', 'grid'],
    manufacturing: ['bom', 'dfm'],
    minimal: ['tools'],
    canvas: [],
  };
  const items = Object.fromEntries(
    ids.map((id) => [id, { mode: defaults[key].includes(id) ? 'open' : 'closed' }]),
  ) as Layout['items'];
  const left: Tree =
    key === 'assembly'
      ? { axis: 'y', ratio: 0.38, a: group('tree', 'layers'), b: group('inspector') }
      : group('inspector', 'tree', 'layers');
  return {
    tree: {
      axis: 'x',
      ratio: 0.87,
      a: {
        axis: 'x',
        ratio: 0.26,
        a: left,
        b: { axis: 'y', ratio: 0.62, a: group('canvas'), b: group('grid', 'bom') },
      },
      b: group('tools', 'dfm', 'materials'),
    },
    items,
    z: [...ids],
    compact: key === 'minimal' || key === 'default',
    toolbar: false,
    menus: { order: [...menuIds], more: [] },
  };
}
export function fresh(): Book {
  return {
    version: 2,
    active: 'default',
    shortcut: 'F8',
    profiles: (Object.keys(builtins) as Builtin[]).map((id) => ({ id, name: builtins[id], layout: preset(id) })),
  };
}
export function find(t: Tree, id: Tab): Group | undefined {
  return 'tabs' in t ? (t.tabs.includes(id) ? t : undefined) : (find(t.a, id) ?? find(t.b, id));
}
export function visit(t: Tree, path: string): Tree {
  if (!path || 'tabs' in t) return t;
  return visit(path[0] === 'a' ? t.a : t.b, path.slice(1));
}
function prune(t: Tree, remove: Set<Tab>): Tree | null {
  if ('tabs' in t) {
    t.tabs = t.tabs.filter((id) => !remove.has(id));
    if (!t.tabs.length) return null;
    if (!t.tabs.includes(t.active)) t.active = t.tabs[0];
    return t;
  }
  const a = prune(t.a, remove),
    b = prune(t.b, remove);
  return a && b ? { ...t, a, b } : (a ?? b);
}
// Mutators only operate on a private copy of the layout. Hidden/floating tabs retain their home.
export function dock(l: Layout, id: Id, target: Tab, side: Side, merge = false) {
  const src = find(l.tree, id);
  if (!src || id === target || !find(l.tree, target) || !directions.includes(side)) return false;
  const moving = merge
    ? src.tabs.filter((x): x is Id => x !== 'canvas' && l.items[x].mode === 'open' && !l.items[x].float)
    : [id];
  if (!moving.includes(id) || moving.some((x) => x === target)) return false;
  const base = prune(l.tree, new Set(moving))!;
  const insert = (t: Tree): Tree => {
    if ('tabs' in t) {
      if (!t.tabs.includes(target)) return t;
      if (side === 'center') {
        t.tabs.splice(t.tabs.indexOf(target) + 1, 0, ...moving);
        t.active = id;
        return t;
      }
      const start = side === 'left' || side === 'top',
        added: Group = { tabs: moving, active: id };
      return {
        axis: side === 'left' || side === 'right' ? 'x' : 'y',
        ratio: start ? 0.32 : 0.68,
        a: start ? added : t,
        b: start ? t : added,
      };
    }
    return { ...t, a: insert(t.a), b: insert(t.b) };
  };
  l.tree = insert(base);
  for (const x of moving) l.items[x] = { mode: 'open' };
  delete l.max;
  return true;
}
export function show(l: Layout, id: Id, mode: Mode = 'open') {
  l.items[id].mode = mode;
  if (mode === 'open' || mode === 'collapsed') {
    if (!l.items[id].float) find(l.tree, id)!.active = id;
    l.z = [...l.z.filter((x) => x !== id), id];
  }
  if (l.max === id || mode === 'open') delete l.max;
}
export function fit(b: Box, w: number, h: number, id: Id): Box {
  const width = clamp(b.w, Math.min(w, Math.max(180, registry[id].min)), w);
  const height = clamp(b.h, Math.min(h, registry[id].minHeight), h);
  return { w: width, h: height, x: clamp(b.x, 0, w - width), y: clamp(b.y, 0, h - height) };
}
export const visible = (l: Layout, id: Tab) =>
  id === 'canvas' || (!l.items[id].float && ['open', 'collapsed'].includes(l.items[id].mode));
export function active(l: Layout, g: Group) {
  return visible(l, g.active) ? g.active : g.tabs.find((x) => visible(l, x));
}
export type Slot = { box: Box; group: Group; path: string; active: Tab };
export type Divider = { path: string; axis: Split['axis']; box: Box; parent: Box; ratio: number };
export function project(source: Layout, w: number, h: number) {
  const l = { ...source, items: { ...source.items } };
  const overflow = new Set<Id>();
  const slots: Slot[] = [],
    dividers: Divider[] = [];
  function size(t: Tree): { w: number; h: number } | null {
    if ('tabs' in t) {
      const id = active(l, t);
      return id
        ? {
            w: id !== 'canvas' && l.items[id].mode === 'collapsed' ? Math.min(92, meta[id].min) : meta[id].min,
            h: id !== 'canvas' && l.items[id].mode === 'collapsed' ? 30 : id === 'canvas' ? 145 : 100,
          }
        : null;
    }
    const a = size(t.a),
      b = size(t.b);
    if (!a || !b) return a ?? b;
    return {
      w: t.axis === 'x' ? a.w + b.w + 5 : Math.max(a.w, b.w),
      h: t.axis === 'y' ? a.h + b.h + 5 : Math.max(a.h, b.h),
    };
  }
  // Temporary rail overflow on small viewports never changes the saved tree.
  for (const id of source.z) {
    const required = size(l.tree);
    if (!required || (required.w <= w && required.h <= h)) break;
    if (!visible(l, id)) continue;
    const group = find(l.tree, id)!;
    if (group.tabs.includes('canvas')) continue;
    for (const tab of group.tabs) {
      if (tab === 'canvas' || !visible(l, tab)) continue;
      overflow.add(tab);
      l.items[tab] = { mode: 'auto' };
    }
  }
  function walk(t: Tree, box: Box, path: string) {
    if ('tabs' in t) {
      const id = active(l, t);
      if (id) slots.push({ box, group: t, path, active: id });
      return;
    }
    const a = size(t.a),
      b = size(t.b);
    if (!a || !b) {
      if (a || b) walk(a ? t.a : t.b, box, path + (a ? 'a' : 'b'));
      return;
    }
    const x = t.axis === 'x',
      dim = x ? 'w' : 'h',
      len = Math.max(0, box[dim] - 5);
    const first = 'tabs' in t.a ? active(l, t.a) : undefined,
      second = 'tabs' in t.b ? active(l, t.b) : undefined;
    let raw = Math.round(len * t.ratio);
    if (x && first === 'inspector' && l.inspectorWidth) raw = l.inspectorWidth;
    if (!x && second === 'grid' && l.gridHeight) raw = len - l.gridHeight;
    if (x && second === 'tools' && t.ratio === 0.87) raw = len - (l.compact || w < 1050 ? 46 : 152);
    if (!x && a.h === 30) raw = 30;
    if (!x && b.h === 30) raw = len - 30;
    if (x && a.h === 30) raw = a.w;
    if (x && b.h === 30) raw = len - b.w;
    const n =
      a[dim] + b[dim] <= len ? clamp(raw, a[dim], len - b[dim]) : Math.floor((len * a[dim]) / (a[dim] + b[dim]));
    const split = { ...box, [t.axis]: box[t.axis] + n, [dim]: 5 };
    dividers.push({ path, axis: t.axis, box: split, parent: box, ratio: len ? n / len : t.ratio });
    walk(t.a, { ...box, [dim]: n }, path + 'a');
    walk(t.b, { ...box, [t.axis]: box[t.axis] + n + 5, [dim]: len - n }, path + 'b');
  }
  walk(l.tree, { x: 0, y: 0, w, h }, '');
  return { slots, dividers, overflow };
}

const number = z.number().finite();
const item = z.object({
  mode: z.enum(['open', 'closed', 'minimized', 'auto', 'collapsed']),
  float: z.object({ x: number, y: number, w: number.positive(), h: number.positive() }).optional(),
});
const rawLayout = z.object({
  popups: z
    .partialRecord(z.enum([...menuIds, 'more', 'windows']), popupOptions)
    .optional()
    .catch(undefined),
  tree: z.unknown(),
  items: z.record(z.string(), z.unknown()),
  z: z.array(z.string()).default([]),
  max: z.string().optional(),
  layoutMode: z.enum(['fast_80_20', 'standard_60_40', 'pro_30_70']).optional(),
  compact: z.boolean().default(false),
  toolbar: z.boolean().default(false),
  menus: menus.optional().catch(undefined),
  inspectorWidth: number.optional(),
  gridHeight: number.optional(),
  outlineHeight: number.optional(),
  outlineOpen: z.boolean().optional(),
});
export const isId = (v: unknown): v is Id => ids.includes(v as Id);
export function recover(raw: unknown): Layout {
  const data = rawLayout.parse(raw);
  // Older layouts always pinned manufacturing defaults. Keep them accessible in Settings.
  if (!data.menus) data.toolbar = false;
  data.menus = {
    order: [...new Set([...(data.menus?.order ?? []), ...menuIds])],
    more: [...new Set(data.menus?.more ?? [])].filter((k) => k !== 'settings'),
  };
  const seen = new Set<Tab>();
  let count = 0;
  function read(input: unknown, depth = 0): Tree | null {
    if (depth > 24 || ++count > 128) throw Error('Invalid depth');
    if (!input || typeof input !== 'object') return null;
    const node = input as Record<string, unknown>;
    if (Array.isArray(node.tabs)) {
      const tabs: Tab[] = [];
      for (const id of node.tabs)
        if ((isId(id) || id === 'canvas') && !seen.has(id)) {
          seen.add(id);
          tabs.push(id);
        }
      return tabs.length ? { tabs, active: tabs.find((x) => x === node.active) ?? tabs[0] } : null;
    }
    if (node.axis !== 'x' && node.axis !== 'y') return null;
    const a = read(node.a, depth + 1),
      b = read(node.b, depth + 1);
    if (!a || !b) return a ?? b;
    return { axis: node.axis, ratio: clamp(typeof node.ratio === 'number' ? node.ratio : 0.5, 0.04, 0.96), a, b };
  }
  const tree = read(data.tree);
  if (!tree || !seen.has('canvas')) throw Error('Missing canvas');
  const l: Layout = {
    ...data,
    tree,
    items: {} as Layout['items'],
    z: [...new Set([...data.z.filter(isId), ...ids])],
    max: undefined,
  };
  for (const id of ids) {
    const v = item.safeParse(data.items[id]);
    l.items[id] = v.success && seen.has(id) ? v.data : { mode: 'closed' };
    if (!seen.has(id)) find(tree, 'canvas')!.tabs.push(id);
  }
  if (isId(data.max) && l.items[data.max].mode === 'open') l.max = data.max;
  for (const key of ['inspectorWidth', 'gridHeight', 'outlineHeight'] as const)
    if (l[key] !== undefined) l[key] = clamp(l[key]!, 32, 4096);
  return l;
}
export function decode(text: string): Book {
  if (text.length > 500000) throw Error('Too large');
  const data = JSON.parse(text);
  if (data?.version === 1)
    return {
      ...fresh(),
      profiles: [
        { id: 'default', name: builtins.default, layout: recover(data.layout) },
        ...fresh().profiles.slice(1),
      ],
    };
  if (data?.version !== 2 || !Array.isArray(data.profiles) || data.profiles.length > 40)
    throw Error('Invalid version');
  const book = fresh();
  const seen = new Set<string>();
  for (const p of data.profiles) {
    if (typeof p?.id !== 'string' || seen.has(p.id) || (!builtin(p.id) && !/^custom-[\w-]{1,80}$/.test(p.id)))
      continue;
    seen.add(p.id);
    try {
      const profile: Profile = {
        id: p.id,
        name: builtin(p.id) ? builtins[p.id] : z.string().trim().min(1).max(64).parse(p.name),
        layout: recover(p.layout),
      };
      if (p.saved) profile.saved = recover(p.saved);
      const index = book.profiles.findIndex((q) => q.id === p.id);
      if (index < 0) book.profiles.push(profile);
      else book.profiles[index] = profile;
    } catch {
      continue;
    }
  }
  if (book.profiles.some((p) => p.id === data.active)) book.active = data.active;
  if (['F8', 'F9', 'F10'].includes(data.shortcut)) book.shortcut = data.shortcut;
  return book;
}
