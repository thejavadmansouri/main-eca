import { describe, it, expect } from 'vitest';
import {
  active,
  decode,
  directions,
  dock,
  find,
  fit,
  fresh,
  ids,
  preset,
  project,
  recover,
  show,
  visit,
  type Tree,
} from './layout';
import { addProfile, current, loadBook, resetProfile } from './useWorkspace';

it('moves excess splits to the rail without changing their saved positions', () => {
  const layout = preset('assembly');
  for (const id of ids) dock(layout, id, 'canvas', 'left');
  const before = structuredClone(layout);
  const small = project(layout, 1280, 530);
  expect(small.overflow.size).toBeGreaterThan(0);
  expect(small.slots.find((s) => s.active === 'canvas')!.box.w).toBeGreaterThanOrEqual(240);
  expect(project(layout, 3840, 1800).overflow.size).toBe(0);
  expect(layout).toEqual(before);
});

function leaves(t: Tree): string[] {
  return 'tabs' in t ? t.tabs : [...leaves(t.a), ...leaves(t.b)];
}
describe('workspace layout contract', () => {
  it.each(directions)('docks at %s and redocks after float', (side) => {
    const l = preset('assembly');
    l.items.tools.float = { w: 260, h: 200, x: 44, y: 51 };
    expect(dock(l, 'tools', 'canvas', side)).toBe(true);
    expect(l.items.tools.float).toBeUndefined();
    expect(find(l.tree, 'tools') === find(l.tree, 'canvas')).toBe(side === 'center');
    expect(leaves(l.tree).sort()).toEqual([...ids, 'canvas'].sort());
    const scene = project(l, 1440, 800);
    const tool = scene.slots.find((x) => x.active === 'tools')!.box;
    const canvas = scene.slots.find((x) => x.active === 'canvas')?.box;
    if (side === 'left') expect(tool.x).toBeLessThan(canvas!.x);
    if (side === 'right') expect(tool.x).toBeGreaterThan(canvas!.x);
    if (side === 'top') expect(tool.y).toBeLessThan(canvas!.y);
    if (side === 'bottom') expect(tool.y).toBeGreaterThan(canvas!.y);
  });
  it('rejects self references, reorders tabs, merges and splits nested groups', () => {
    const l = preset('assembly'),
      orig = structuredClone(l);
    expect(dock(l, 'tools', 'tools', 'left')).toBe(false);
    expect(l).toEqual(orig);
    dock(l, 'tools', 'tree', 'center');
    dock(l, 'grid', 'tree', 'center');
    expect(find(l.tree, 'tree')!.tabs.slice(0, 3)).toEqual(['tree', 'grid', 'tools']);
    dock(l, 'tree', 'tools', 'center');
    expect(find(l.tree, 'tools')!.tabs.indexOf('tree')).toBeGreaterThan(
      find(l.tree, 'tools')!.tabs.indexOf('tools'),
    );
    dock(l, 'tree', 'canvas', 'center', true);
    expect(find(l.tree, 'canvas')!.tabs).toEqual(expect.arrayContaining(['grid', 'tools', 'tree']));
    dock(l, 'grid', 'tools', 'bottom');
    const divider = project(l, 1400, 950).dividers.at(-1)!;
    const split = visit(l.tree, divider.path);
    if ('axis' in split) split.ratio = 0.43;
    expect(recover(l)).toEqual(l);
  });
  it('round trips hidden positions and active tabs, restores closed and pinned panels', () => {
    const book = fresh(),
      l = current(book).layout;
    const float = { x: 15, y: 55, w: 345, h: 295 };
    l.items.tools.float = float;
    for (const mode of ['closed', 'minimized', 'collapsed', 'auto', 'open'] as const) {
      show(l, 'tools', mode);
      expect(current(decode(JSON.stringify(book))).layout).toEqual(l);
      expect(l.items.tools.float).toEqual(float);
    }
    show(l, 'layers');
    show(l, 'tree');
    show(l, 'tree', 'closed');
    expect(active(l, find(l.tree, 'tree')!)).toBe('layers');
    l.max = 'tools';
    expect(current(decode(JSON.stringify(book))).layout.max).toBe('tools');
  });
  it('handles malformed trees, obsolete ids, additions, ratio corruption and version migration', () => {
    const l = preset('default');
    const bad = {
      ...l,
      tree: { axis: 'x', ratio: -20, a: { tabs: ['canvas', 'obsolete', 'canvas'] }, b: { tabs: ['tools'] } },
    };
    const fixed = recover(bad);
    expect(leaves(fixed.tree).sort()).toEqual([...ids, 'canvas'].sort());
    expect(fixed.tree).toMatchObject({ ratio: 0.04 });
    expect(fixed.items.inspector.mode).toBe('closed');
    expect(() => recover({ ...l, tree: {} })).toThrow();
    expect(() => decode('{"version":100}')).toThrow();
    expect(decode(JSON.stringify({ version: 1, layout: l })).version).toBe(2);
    localStorage.setItem('layout-test', '{');
    expect(loadBook(localStorage, 'layout-test').warning).toBeTruthy();
    localStorage.setItem('layout-test.bak', JSON.stringify(fresh()));
    expect(loadBook(localStorage, 'layout-test').book).toEqual(fresh());
  });
  it('isolates custom layouts, retains checkpoint and filters engineering keys', () => {
    const b = fresh();
    const orig = current(b);
    expect(addProfile(b, 'local', orig.layout, 'custom-1')).toBe(true);
    const initial = orig.layout.compact;
    current(b).layout.compact = !initial;
    expect(orig.layout.compact).toBe(initial);
    resetProfile(current(b));
    expect(current(b).layout).toEqual(orig.layout);
    expect(recover({ ...orig.layout, draft: { parts: [1] } })).not.toHaveProperty('draft');
    expect(JSON.stringify(b)).not.toMatch(/bomItems|draftVersion|parts":/);
  });
  it.each([
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
    [620, 390],
  ])('bounds splits and floats at %ix%i', (w, h) => {
    const b = fresh();
    for (const p of b.profiles) {
      for (const s of project(p.layout, w, h - 160).slots) {
        expect(s.box.w).toBeGreaterThan(0);
        expect(s.box.h).toBeGreaterThan(0);
        expect(s.box.x + s.box.w).toBeLessThanOrEqual(w);
        expect(s.box.y + s.box.h).toBeLessThanOrEqual(h);
      }
    }
    const f = fit({ x: 9999, y: -5, w: 5000, h: 30 }, w, h, 'dfm');
    expect(f.x + f.w).toBeLessThanOrEqual(w);
    expect(f.y).toBe(0);
  });
  it('stress: 2000 tab moves, resize projections, float, hide, switch and restore cycles', () => {
    const b = fresh();
    const start = performance.now();
    for (let i = 0; i < 2000; i++) {
      b.active = b.profiles[i % b.profiles.length].id;
      const l = current(b).layout,
        id = ids[i % ids.length];
      dock(l, id, 'canvas', directions[i % 5]);
      show(l, id, 'minimized');
      show(l, id);
      l.items[id].float = { x: 1, y: 1, w: 240, h: 200 };
      project(l, 1280 + (i % 200), 700);
      if (i % 20 === 0) expect(leaves(recover(l).tree).sort()).toEqual([...ids, 'canvas'].sort());
    }
    console.log('workspace 2000 operations ms', Math.round(performance.now() - start));
  });
});
