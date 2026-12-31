import type { StudioRoomPlan } from "../studio-draft.js";
import type { RoomUtility } from "./room-production.js";
type P = { x: number; y: number; z: number };
type Vec = [number, number, number];
export type PipeSpan = { a: Vec; b: Vec; r: number };
const mm = (x: number) => Math.round(x * 1000) / 1000;
export function pipeSpan(
  room: StudioRoomPlan,
  u: RoomUtility,
  wall: number,
): PipeSpan | undefined {
  if (!u.end) return;
  function frame(i: number) {
    const p = room.points[i],
      q = room.points[(i + 1) % room.points.length];
    if (!p || !q) return;
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (!l) return;
    return { x: p.x, y: p.y, c: (q.x - p.x) / l, s: (q.y - p.y) / l };
  }
  const f = frame(u.wall),
    g = frame(wall);
  if (!f || !g) return;
  function local(p: P): Vec {
    const dx = f!.x - g!.x + p.x * f!.c - p.z * f!.s,
      dy = f!.y - g!.y + p.x * f!.s + p.z * f!.c;
    return [dx * g!.c + dy * g!.s, p.y, -dx * g!.s + dy * g!.c];
  }
  return { a: local(u), b: local(u.end), r: u.w / 2 + u.gap };
}
// Exact minimum squared distance from a finite centreline to a closed box.
// Between successive face crossings it is a quadratic in segment parameter t.
export function hitsBox({ a, b, r }: PipeSpan, lo: Vec, hi: Vec) {
  const d = b.map((n, i) => n - a[i]!);
  const times = [0, 1];
  for (let i = 0; i < 3; i++)
    if (d[i])
      for (const v of [lo[i]!, hi[i]!]) {
        const t = (v - a[i]!) / d[i]!;
        if (t > 0 && t < 1) times.push(t);
      }
  times.sort((x, y) => x - y);
  for (let j = 1; j < times.length; j++) {
    const l = times[j - 1]!,
      h = times[j]!,
      mid = (l + h) / 2;
    let dot = 0,
      norm = 0;
    for (let i = 0; i < 3; i++) {
      const p = a[i]! + d[i]! * mid;
      if (p >= lo[i]! && p <= hi[i]!) continue;
      dot += (a[i]! - (p < lo[i]! ? lo[i]! : hi[i]!)) * d[i]!;
      norm += d[i]! ** 2;
    }
    const t = norm ? Math.max(l, Math.min(h, -dot / norm)) : mid;
    let dist = 0;
    for (let i = 0; i < 3; i++) {
      const p = a[i]! + d[i]! * t;
      dist += Math.max(0, lo[i]! - p, p - hi[i]!) ** 2;
    }
    if (dist < r * r - 1e-8) return true;
  }
  return false;
}
// Orthogonal projection of the swept ball *inside the stock slab*. Intersect
// supporting half-planes, including normals of straight sides. The 0.002 mm
// reserve protects against rounding the resulting vertices to micrometres.
export function pipeOpening(
  { a, b, r }: PipeSpan,
  left: number,
  bottom: number,
  rear: number,
  thickness: number,
) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    top = rear + thickness;
  const near = Math.max(
    0,
    rear - Math.max(a[2], b[2]),
    Math.min(a[2], b[2]) - top,
  );
  const radius = Math.sqrt(Math.max(0, r * r - near * near));
  if (!Math.hypot(dx, dy))
    return {
      radius,
      x: mm(a[0] - left),
      y: mm(a[1] - bottom),
      vertices: undefined,
    };
  const start = Math.atan2(dy, dx);
  const n =
    4 * Math.max(16, Math.ceil(Math.PI / (4 * Math.acos(r / (r + 0.025)))));
  const lines = Array.from({ length: n }, (_, i) => {
    const angle = start + (2 * Math.PI * i) / n,
      c = Math.cos(angle),
      s = Math.sin(angle),
      k = dx * c + dy * s;
    const candidates = [0, 1];
    if (dz) {
      const offset = (r * k * Math.sign(dz)) / Math.hypot(k, dz);
      for (const plane of [rear, top])
        candidates.push((plane - a[2]) / dz, (plane + offset - a[2]) / dz);
    }
    let best = -Infinity;
    for (const t of candidates) {
      if (t < 0 || t > 1) continue;
      const z = a[2] + t * dz,
        h = Math.max(0, rear - z, z - top);
      if (h <= r)
        best = Math.max(best, t * k + Math.sqrt(Math.max(0, r * r - h * h)));
    }
    return { c, s, v: best + 0.002 };
  });
  const vertices = lines.map(({ c, s, v }, i) => {
    const p = lines[(i + 1) % n]!,
      det = c * p.s - s * p.c;
    return {
      xMm: mm(a[0] - left + (v * p.s - s * p.v) / det),
      yMm: mm(a[1] - bottom + (c * p.v - v * p.c) / det),
    };
  });
  return { radius, vertices, x: 0, y: 0 };
}
