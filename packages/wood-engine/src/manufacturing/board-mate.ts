import { z } from 'zod';
import type { StudioRow } from '../studio-draft.js';
import { fromUm, toUm } from '../geometry/parametric/coordinates.js';
import { isBoxOverlap3D } from '../geometry/parametric/solver.js';
import { boardPanelRole } from './assembly-placement-3d.js';

const align = z.enum(['MIN', 'CENTER', 'MAX']);
const offset = z.number().min(-1_000_000).max(1_000_000);
export const boardMateSchema = z.strictObject({
  hostId: z.string().min(1),
  face: z.enum(['LEFT', 'RIGHT', 'TOP', 'BOTTOM', 'FRONT', 'BACK']),
  gapMm: offset.nonnegative().default(0),
  insertionMm: offset.nonnegative().optional(),
  alignU: align.default('CENTER'), alignV: align.default('CENTER'),
  offsetU: offset.default(0), offsetV: offset.default(0),
});
export type BoardMate = z.infer<typeof boardMateSchema>;
type Axis = 'x' | 'y' | 'z';
type Vector = Record<Axis, number>;
export type BoardPosition = { parentAssemblyId: string; positionMm: Vector };
export type BoardMateBox = BoardPosition & { id: string; size: Vector };

// Positive means penetration, negative means clearance. Positions are centres
// in the same assembly space, never the exploded or laid-out viewer positions.
export function boardContact(a: BoardMateBox, b: BoardMateBox, normal: Axis) {
  if (a.parentAssemblyId !== b.parentAssemblyId) return null;
  const overlap = (axis: Axis) => {
    const halfA = a.size[axis] / 2, halfB = b.size[axis] / 2;
    const delta = Math.abs(a.positionMm[axis] - b.positionMm[axis]);
    return fromUm(toUm(Math.min(halfA + halfB - delta, 2 * halfA, 2 * halfB)));
  };
  const cross = (['x', 'y', 'z'] as const).filter(k => k !== normal);
  if (cross.some(k => overlap(k) <= 0)) return null;
  const distance = overlap(normal);
  return { insertionMm: Math.max(0, distance), gapMm: Math.max(0, -distance) };
}

export function shelfMateFace(source: StudioRow, host: StudioRow): BoardMate['face'] | undefined {
  const a = boardPanelRole(source.spec), b = boardPanelRole(host.spec);
  if (a === 'SHELF' && b === 'SIDE_LEFT') return 'RIGHT';
  if (a === 'SHELF' && b === 'SIDE_RIGHT') return 'LEFT';
  if ((a === 'SIDE_LEFT' || a === 'SIDE_RIGHT') && b === 'SHELF') return 'TOP';
}

// Assembly directions follow +X right, +Y up, +Z front. Drawing rotation
// affects only the 2D sheet, just as for shelves between side panels.
export const boardMateAxes = {
  LEFT: ['x', -1, 'z', 'y'], RIGHT: ['x', 1, 'z', 'y'],
  BOTTOM: ['y', -1, 'x', 'z'], TOP: ['y', 1, 'x', 'z'],
  BACK: ['z', -1, 'x', 'y'], FRONT: ['z', 1, 'x', 'y'],
} as const;

export function boardMateSize(row: StudioRow, stock = 16): Vector | undefined {
  const s = row.spec;
  if (row.kind !== 'FLAT_PANEL' || !s.boardOriginMm || row.quantity !== 1 ||
      s.panelOutlineMm || s.canvas || s.shapeDocument ||
      (Array.isArray(s.boardOps) && s.boardOps.some(op => op?.kind === 'pad'))) return;
  const [w,h,t] = [s.widthMm, s.heightMm, s.thicknessMm ?? stock].map(v =>
    typeof v === 'number' && v > 0 && v <= 1_000_000 ? fromUm(toUm(v)) : 0);
  if (!w || !h || !t) return;
  const role = boardPanelRole(s);
  if (role === 'SHELF' || role === 'COUNTERTOP') return {x:w,y:t,z:h};
  if (role === 'SIDE_LEFT' || role === 'SIDE_RIGHT') return {x:t,y:h,z:w};
  return {x:w,y:h,z:t};
}

function attach(parent: BoardMateBox, size: Vector, mate: BoardMate) {
  const [normal, sign, u, v] = boardMateAxes[mate.face];
  const point = { ...parent.positionMm };
  const insertion = fromUm(toUm(mate.insertionMm ?? 0));
  if (insertion > 0 && (mate.gapMm > 0 || insertion >= Math.min(parent.size[normal], size[normal])))
    throw Error('ورود باید از ضخامت پایه کمتر و فاصله صفر باشد.');
  point[normal] += sign * ((parent.size[normal] + size[normal])/2 + fromUm(toUm(mate.gapMm)) - insertion);
  function alignAxis(axis: Axis, alignment: BoardMate['alignU'], shift: number) {
    const delta = alignment === 'CENTER' ? 0 :
      (alignment === 'MAX' ? 1 : -1) * (parent.size[axis] - size[axis])/2;
    const distance = delta + fromUm(toUm(shift));
    if (Math.abs(distance) >= (parent.size[axis] + size[axis])/2 - 1e-7)
      throw Error('دو سطح روبه‌روی هم نیستند. جابه‌جایی را کمتر کنید.');
    point[axis] += distance;
  }
  alignAxis(u, mate.alignU, mate.offsetU);
  alignAxis(v, mate.alignV, mate.offsetV);
  return point;
}

function bounds(b: BoardMateBox) {
  return { xMm: b.positionMm.x, yMm: b.positionMm.y, zMm: b.positionMm.z, w:b.size.x, h:b.size.y, d:b.size.z };
}

// Resolve by stable IDs after the per-row compile cache. Existing shelf groups
// can host children, but a board cannot have two independent placement owners.
export function resolveBoardMates(rows: StudioRow[], stock: number | undefined,
    placements: Map<string, BoardPosition>, mounted: ReadonlyMap<string,string>) {
  const errors = new Map<string,string>();
  const collisions: { a: string; b: string; message: string }[] = [];
  const boxes = new Map<string, BoardMateBox>();
  const pending = new Map<string, BoardMate>();
  const insertions = new Map<string, BoardMate>();
  const result = { errors, collisions, boxes, insertions };
  if (!rows.some(r => r.spec.boardMate !== undefined)) return result;
  const byId = new Map(rows.map(r => [r.studioRowId, r]));
  const name = (id: string) => byId.get(id)?.label || 'قطعه ' + (rows.indexOf(byId.get(id)!) + 1);
  const invalid = 'اتصال به دو قطعه مستطیلی بدون برجستگی و با تعداد یک نیاز دارد.';
  for (const row of rows) {
    const id = row.studioRowId;
    if (row.spec.boardMate !== undefined) {
      const parsed = boardMateSchema.safeParse(row.spec.boardMate);
      if (!parsed.success) errors.set(id,'اطلاعات اتصال نامعتبر است.');
      else if (mounted.has(id)) errors.set(id,'قطعه قبلاً بین دو دیواره مونتاژ شده است.');
      else if (!boardMateSize(row,stock)) errors.set(id,invalid);
      else pending.set(id,parsed.data);
    }
    const mount = placements.get(id);
    const size = mount && boardMateSize(row,stock);
    if (mount && size) boxes.set(id, {id,size,...mount});
  }
  // Each node has at most one parent. Unwind chains iteratively, in parent-first order.
  for (const start of pending.keys()) {
    const path = new Set<string>();
    let cursor = start;
    while (pending.has(cursor) && !path.has(cursor)) {
      path.add(cursor);
      cursor = pending.get(cursor)!.hostId;
    }
    if (path.has(cursor)) {
      for (const id of path) {
        errors.set(id,'اتصال حلقه‌ای است. قطعه پایه دیگری انتخاب کنید.');
        pending.delete(id);
      }
      continue;
    }
    for (const id of Array.from(path).reverse()) {
      const mate = pending.get(id)!;
      pending.delete(id);
      const host = byId.get(mate.hostId);
      if (!host || errors.has(mate.hostId) || (mounted.has(mate.hostId) && !placements.has(mate.hostId))) {
        errors.set(id,'قطعه پایه حذف شده یا اتصال آن نامعتبر است. پایه را انتخاب کنید.');
        continue;
      }
      const hostSize = boardMateSize(host,stock);
      if (!hostSize) { errors.set(id,invalid); continue; }
      const parent = boxes.get(mate.hostId) ?? {
        id: mate.hostId, size: hostSize, parentAssemblyId: 'board:' + mate.hostId,
        positionMm: { x:0, y:hostSize.y/2, z:0 },
      };
      const size = boardMateSize(byId.get(id)!,stock)!;
      try {
        if (mate.insertionMm) {
          const face = shelfMateFace(byId.get(id)!, host);
          if ((mate.face !== face && !(face === 'TOP' && mate.face === 'BOTTOM')) || !toUm(mate.insertionMm))
            throw Error('ورود فقط روی سطح داخلی دیواره یا بالا و زیر طبقه مجاز است.');
        }
        const positionMm = attach(parent,size,mate);
        const child = { id, size, positionMm, parentAssemblyId: parent.parentAssemblyId };
        if (mate.insertionMm) insertions.set(id, mate);
        boxes.set(parent.id,parent);
        for (const other of boxes.values()) {
          if (other.id === parent.id && mate.insertionMm) continue;
          if (other.parentAssemblyId === child.parentAssemblyId && isBoxOverlap3D(bounds(child),bounds(other),1e-7)) {
            collisions.push({ a:id, b:other.id, message:'تداخل بین «' + name(id) + '» و «' + name(other.id) + '»' });
          }
        }
        boxes.set(id,child);
        placements.set(parent.id,{ parentAssemblyId: parent.parentAssemblyId, positionMm: parent.positionMm });
        placements.set(id,{ parentAssemblyId: child.parentAssemblyId, positionMm });
      } catch (err) {
        errors.set(id,err instanceof Error ? err.message : invalid);
      }
    }
  }
  return result;
}
