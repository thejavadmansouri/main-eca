import { resolveBoardMates } from './board-mate.js';
import { z } from 'zod';
import type { StudioRow } from '../studio-draft.js';
import { fromUm, toUm } from '../geometry/parametric/coordinates.js';
import { boardPanelRole, type BoardPanelRole } from './assembly-placement-3d.js';

const id = z.string().min(1);
const mm = z.number().nonnegative().max(1_000_000);
export const boardMountSchema = z.strictObject({
  left: id, right: id, elevationMm: mm, setbackMm: mm,
  top: id.optional(), door: id.optional(),
  openingWidthMm: mm.positive().optional(),
  shelves: z.array(z.strictObject({ id, elevationMm: mm })).default([]),
});
export type BoardMount = z.infer<typeof boardMountSchema>;
export type MountRole = BoardPanelRole | 'DOOR';
export interface MountedBoard {
  id: string;
  role: MountRole;
  center: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
}

export function mountMembers(anchor: string, mount: BoardMount): [string, MountRole][] {
  const members: [string, MountRole][] = [[anchor, 'SHELF'], [mount.left, 'SIDE_LEFT'], [mount.right, 'SIDE_RIGHT']];
  for (const shelf of mount.shelves) members.push([shelf.id, 'SHELF']);
  if (mount.top) members.push([mount.top, 'COUNTERTOP']);
  if (mount.door) members.push([mount.door, 'DOOR']);
  return members;
}

// Datum: centre of the opening at floor level, front edges at Z=0.
// Board rotation is a drafting transform, not a rotation of the local cut face.
export function solveBoardMount(rows: ReadonlyMap<string, StudioRow>, anchor: string, mount: BoardMount, stock = 16) {
  const parts: MountedBoard[] = [];
  const dimensions = new Map<string, { w: number; h: number; t: number }>();
  for (const [key, role] of mountMembers(anchor, mount)) {
    if (dimensions.has(key)) throw Error('یک قطعه را دوبار انتخاب کرده‌اید.');
    const row = rows.get(key);
    if (!row) throw Error('قطعه‌ای از مونتاژ حذف شده است. جایگزین آن را انتخاب کنید.');
    const sp = row.spec;
    if (row.kind !== 'FLAT_PANEL' || !sp.boardOriginMm || row.quantity !== 1)
      throw Error('برای هر جایگاه یک قطعه با تعداد یک انتخاب کنید.');
    if ((sp.productCategory === 'DOOR' ? 'DOOR' : boardPanelRole(sp)) !== role)
      throw Error('نوع قطعه تغییر کرده است. مونتاژ را بازبینی کنید.');
    if (sp.panelOutlineMm || sp.shapeDocument || sp.canvas ||
        (Array.isArray(sp.boardOps) && sp.boardOps.some(op => op?.kind === 'pad')))
      throw Error('مونتاژ بین دو دیواره به قطعات مستطیلی بدون برجستگی نیاز دارد.');
    const [w, h, t] = [sp.widthMm, sp.heightMm, sp.thicknessMm ?? stock].map(n =>
      typeof n === 'number' && n > 0 && n <= 1_000_000 ? toUm(n) : 0);
    if (!w || !h || !t) throw Error('ابعاد قطعه نامعتبر است.');
    dimensions.set(key, { w, h, t });
  }
  const left = dimensions.get(mount.left)!, right = dimensions.get(mount.right)!;
  const height = left.h, depth = left.w;
  const span = mount.openingWidthMm === undefined ? dimensions.get(anchor)!.w : toUm(mount.openingWidthMm);
  if (right.h !== height || right.w !== depth) throw Error('ارتفاع و عمق دو دیواره باید برابر باشد.');
  const totalWidth = span + left.t + right.t;
  const mid = (right.t - left.t) / 2;
  function place(id: string, role: MountRole, x: number, y: number, z: number, w: number, h: number, d: number) {
    parts.push({ id, role, center: { x: fromUm(x), y: fromUm(y), z: fromUm(z) },
      size: { x: fromUm(w), y: fromUm(h), z: fromUm(d) } });
  }
  place(mount.left, 'SIDE_LEFT', -(span + left.t)/2, height/2, -depth/2, left.t, height, depth);
  place(mount.right, 'SIDE_RIGHT', (span + right.t)/2, height/2, -depth/2, right.t, height, depth);
  const setback = toUm(mount.setbackMm);
  const levels = [{ id: anchor, elevationMm: mount.elevationMm }, ...mount.shelves]
    .sort((a, b) => a.elevationMm - b.elevationMm);
  let next = 0;
  for (const level of levels) {
    const shelf = dimensions.get(level.id)!;
    const bottom = toUm(level.elevationMm);
    const pin = rows.get(level.id)!.spec.boardWidthAnchor;
    if (shelf.w > span) throw Error('عرض طبقه از فاصلهٔ بین دو دیواره بیشتر است.');
    if (shelf.w !== span && pin !== 'LEFT' && pin !== 'RIGHT' && pin !== 'CENTER')
      throw Error('عرض همه طبقه‌ها باید برابر باشد. برای طبقه کوتاه‌تر لبه ثابت را انتخاب کنید.');
    const x = (pin === 'LEFT' ? -1 : pin === 'RIGHT' ? 1 : 0) * (span - shelf.w) / 2;
    if (bottom < next) throw Error('طبقه‌ها با هم تداخل دارند.');
    if (bottom + shelf.t > height) throw Error('طبقه از بالای دیواره بیرون می‌زند.');
    if (setback + shelf.h > depth) throw Error('عمق طبقه و عقب‌نشینی از عمق دیواره بیشتر است.');
    place(level.id, 'SHELF', x, bottom + shelf.t/2, -setback - shelf.h/2, shelf.w, shelf.t, shelf.h);
    next = bottom + shelf.t;
  }
  if (mount.top) {
    const top = dimensions.get(mount.top)!;
    if (top.w < totalWidth || top.h < depth) throw Error('صفحه رویی باید هر دو دیواره را بپوشاند.');
    place(mount.top, 'COUNTERTOP', mid, height + top.t/2, -depth/2, top.w, top.t, top.h);
  }
  if (mount.door) {
    const door = dimensions.get(mount.door)!;
    if (door.w > totalWidth || door.h > height) throw Error('درب از نمای بدنه بزرگ‌تر است.');
    place(mount.door, 'DOOR', mid, height/2, door.t/2, door.w, door.h, door.t);
  }
  return { parts, widthMm: fromUm(totalWidth), heightMm: fromUm(height), depthMm: fromUm(depth) };
}

export function resolveBoardMounts(rows: StudioRow[], stock?: number) {
  const issues = new Map<string, string>();
  const placements = new Map<string, { parentAssemblyId: string; positionMm: MountedBoard['center'] }>();
  const assemblies = new Map<string, BoardMount>();
  const claimed = new Map<string, string>();
  for (const row of rows) {
    if (row.kind !== 'FLAT_PANEL' || row.spec.boardMount === undefined) continue;
    const anchor = row.studioRowId;
    const result = boardMountSchema.safeParse(row.spec.boardMount);
    if (!result.success) { issues.set(anchor, 'اطلاعات مونتاژ معتبر نیست.'); continue; }
    assemblies.set(anchor, result.data);
    for (const [key] of mountMembers(anchor, result.data)) {
      const first = claimed.get(key);
      if (first) {
        const reason = 'هر قطعه فقط در یک جایگاه مونتاژ می‌شود.';
        issues.set(first, reason);
        issues.set(anchor, reason);
      } else claimed.set(key, anchor);
    }
  }
  if (assemblies.size) {
    const byId = new Map(rows.map(row => [row.studioRowId, row]));
    for (const [anchor, mount] of assemblies) {
      if (issues.has(anchor)) continue;
      try {
        for (const part of solveBoardMount(byId, anchor, mount, stock).parts)
          placements.set(part.id, { parentAssemblyId: 'board:' + anchor, positionMm: part.center });
      } catch (err) {
        issues.set(anchor, err instanceof Error ? err.message : 'خطای مونتاژ');
      }
    }
  }
  const mates = resolveBoardMates(rows, stock, placements, claimed);
  return { placements, issues, mates };
}
