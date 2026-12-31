import type { StudioRow } from "@warehouse-os/wood-engine";
import {
  walls,
  fixtures,
  roomProblem,
  type Fixture,
  type Room,
  type Point,
} from "./room-model";

const settings = (r: Room) => r.points.map((_, i) => r.wallSettings?.[i] ?? {});
export type WallEdit = {
  name: string;
  length: number;
  angle: number;
  height: number;
  thickness: number;
  offset: number;
  anchor: "start" | "end";
};
export function wallEdit(room: Room, i: number): WallEdit {
  const e = walls(room)[i]!;
  return {
    name: e.name,
    length: e.len,
    angle: (e.angle * 180) / Math.PI,
    height: e.height,
    thickness: e.thickness,
    offset: 0,
    anchor: "start",
  };
}
export function updateWall(room: Room, i: number, input: WallEdit): Room {
  const edge = walls(room)[i]!,
    points = [...room.points],
    wallSettings = settings(room);
  const { name, length, angle, height, thickness, offset, anchor } = input;
  if (
    ![length, angle, height, thickness, offset].every(Number.isFinite) ||
    length < 100 ||
    length > 50000
  )
    throw Error("طول دیوار باید بین ۱۰۰ و ۵۰٬۰۰۰ میلی‌متر باشد.");
  const j = (i + 1) % points.length;
  if (
    length !== edge.len ||
    angle !== (edge.angle * 180) / Math.PI ||
    offset !== 0
  ) {
    const rad = (angle * Math.PI) / 180,
      pivot = edge.at(anchor === "start" ? 0 : edge.len, offset);
    const at = (s: number) => ({
      x: pivot.x + s * Math.cos(rad),
      y: pivot.y + s * Math.sin(rad),
    });
    points[i] = anchor === "start" ? pivot : at(-length);
    points[j] = anchor === "start" ? at(length) : pivot;
  }
  wallSettings[i] = {
    name: name.trim() || undefined,
    thickness,
    height: height === room.height ? undefined : height,
  };
  return {
    ...room,
    points,
    wallSettings,
    openings: room.openings.map((o) =>
      o.wall === i && o.kind === "column" ? { ...o, height } : o,
    ),
  };
}

type Mapping = (index: number, lo: number, hi: number) => [number, number];
// Remap in local wall coordinates, including the full fit envelope and the pipe radius.
function remap(room: Room, rows: StudioRow[], map: Mapping): Room {
  const units = new Map(fixtures(room, rows).map((f) => [f.id, f]));
  const placements = room.placements.map((p) => {
    const f = units.get(p.rowId);
    if (!f) throw Error("یونیت متصل به پلان پیدا نشد.");
    let lo = p.start,
      hi = lo + f.width;
    for (const loop of p.fit?.loops ?? [])
      for (const [x] of loop) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
    const [wall, d] = map(p.wall, lo, hi);
    const fit =
      p.fit && d
        ? {
            ...p.fit,
            loops: p.fit.loops.map((loop) =>
              loop.map(([x, y]): [number, number] => [x + d, y]),
            ),
          }
        : p.fit;
    return { ...p, wall, start: p.start + d, fit };
  });
  const openings = room.openings.map((o) => {
    const [wall, d] = map(o.wall, o.start, o.start + o.width);
    return { ...o, wall, start: o.start + d };
  });
  const utilities = room.utilities?.map((u) => {
    const [wall, d] = u.end
      ? map(
          u.wall,
          Math.min(u.x, u.end.x) - u.w / 2,
          Math.max(u.x, u.end.x) + u.w / 2,
        )
      : map(u.wall, u.x, u.x + u.w);
    return {
      ...u,
      wall,
      x: u.x + d,
      end: u.end ? { ...u.end, x: u.end.x + d } : undefined,
    };
  });
  return { ...room, placements, openings, utilities };
}
export function splitWall(
  room: Room,
  rows: StudioRow[],
  i: number,
  s: number,
): Room {
  const e = walls(room)[i]!;
  if (
    room.points.length >= 64 ||
    !Number.isFinite(s) ||
    s < 100 ||
    e.len - s < 100
  )
    throw Error("هر بخش حداقل ۱۰۰ میلی‌متر و کل پلان حداکثر ۶۴ دیوار دارد.");
  const next = remap(room, rows, (k, l, h) => {
    if (k !== i) return [k > i ? k + 1 : k, 0];
    if (h <= s) return [i, 0];
    if (l >= s) return [i + 1, -s];
    throw Error("محل تقسیم از یونیت، فرم، بازشو یا تأسیسات می‌گذرد.");
  });
  const points = [...room.points],
    wallSettings = settings(room);
  points.splice(i + 1, 0, e.at(s));
  wallSettings.splice(i + 1, 0, { ...wallSettings[i], name: undefined });
  return { ...next, points, wallSettings };
}
export function removeWall(
  room: Room,
  rows: StudioRow[],
  i: number,
  merge: boolean,
) {
  const edges = walls(room),
    e = edges[i]!,
    j = merge ? (i + 1) % edges.length : i;
  if (edges.length <= 3) throw Error("پلان حداقل سه دیوار لازم دارد.");
  if (merge) {
    const b = edges[j]!;
    if (
      Math.cos(e.angle - b.angle) < 0 ||
      Math.abs(Math.sin(e.angle - b.angle)) * b.len > 1e-6
    )
      throw Error("فقط دو دیوار هم‌راستا را می‌توان ادغام کرد.");
    if (e.height !== b.height || e.thickness !== b.thickness)
      throw Error("ابتدا ارتفاع و ضخامت دو دیوار را یکسان کن.");
  }
  const index = (k: number) => (k > j ? k - 1 : k);
  const next = remap(room, rows, (k) => {
    if (k !== j) return [index(k), 0];
    if (merge) return [index(i), e.len];
    throw Error("ابتدا یونیت، بازشو یا تأسیسات این دیوار را منتقل کن.");
  });
  return {
    room: {
      ...next,
      points: room.points.filter((_, k) => k !== j),
      wallSettings: settings(room).filter((_, k) => k !== j),
    },
    wall: merge ? index(i) : j % (edges.length - 1),
  };
}
export function checkLockedWalls(
  room: Room,
  next: Room,
  locked: (id: string) => boolean,
) {
  const a = walls(room),
    b = walls(next);
  for (const p of room.placements) {
    if (!locked(p.rowId)) continue;
    const q = next.placements.find((f) => f.rowId === p.rowId);
    if (!q) throw Error("یونیت قفل است.");
    const from = a[p.wall]!,
      to = b[q.wall]!;
    for (const dx of [0, 100]) {
      const u = from.at(p.start + dx),
        v = to.at(q.start + dx);
      if (Math.hypot(u.x - v.x, u.y - v.y) > 1e-5)
        throw Error("ویرایش دیوار باعث جابه‌جایی یونیت قفل‌شده می‌شود.");
    }
  }
}
export function redraw(room: Room, points: Point[]): Room {
  if (
    room.placements.length ||
    room.openings.length ||
    room.utilities?.length ||
    room.wallSettings?.some((s) => s.name || s.height || s.thickness)
  ) {
    throw Error(
      "برای حفظ مشخصات و اجزای دیوارها از مدیریت دیوارها استفاده کن.",
    );
  }
  return { ...room, points, wallSettings: undefined };
}
// Positions where a rectangular footprint touches an edge of the room or a neighbour.
export function wallPositions(
  room: Room,
  items: Fixture[],
  wall: number,
  width: number,
  depth: number,
  gap: number,
) {
  const e = walls(room)[wall]!,
    c = Math.cos(e.angle),
    s = Math.sin(e.angle);
  const values = new Set<number>();
  const add = (x: number) => {
    for (const v of [x, x - width])
      if (v >= -1e-7 && v + width <= e.len + 1e-7)
        values.add(Math.max(0, Number(v.toFixed(9))));
  };
  for (const poly of [room.points, ...items.map((f) => f.poly)]) {
    const pts = poly.map((p) => ({
      x: (p.x - e.p.x) * c + (p.y - e.p.y) * s,
      y: -(p.x - e.p.x) * s + (p.y - e.p.y) * c,
    }));
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]!;
      if (p.y >= gap - 1e-6 && p.y <= gap + depth + 1e-6) add(p.x);
      if (Math.abs(q.y - p.y) < 1e-8) return;
      for (const y of [gap, gap + depth]) {
        const t = (y - p.y) / (q.y - p.y);
        if (t >= 0 && t <= 1) add(p.x + t * (q.x - p.x));
      }
    });
  }
  return [...values].sort((a, b) => a - b);
}
export function suggestStart(
  room: Room,
  rows: StudioRow[],
  f: Fixture,
  wall: number,
) {
  const e = walls(room)[wall]!,
    others = fixtures(room, rows).filter((x) => x.id !== f.id);
  const gap = f.kind === "unit" ? (f.setback ?? 0) : 0;
  const candidates = new Set([
    f.start,
    0,
    ...wallPositions(room, others, wall, f.width, f.depth, gap),
    e.len - f.width,
    (e.len - f.width) / 2,
  ]);
  for (const start of candidates) {
    if (start < 0 || start + f.width > e.len + 1e-6) continue;
    const next = {
      ...room,
      placements: room.placements.map((p) =>
        p.rowId === f.id ? { ...p, wall, start } : p,
      ),
      openings: room.openings.map((o) =>
        o.id === f.id ? { ...o, wall, start } : o,
      ),
    };
    if (!roomProblem(next, rows)) return start;
  }
}
