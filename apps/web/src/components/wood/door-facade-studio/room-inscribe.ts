import clipping, { type Polygon, type Pair } from "polygon-clipping";
import { isPolygonSelfIntersecting } from "@warehouse-os/wood-engine";

function edges(loop: Pair[]) {
  return loop.map((a, i) => [a, loop[(i + 1) % loop.length]!] as const);
}
export function limits(loop: Pair[]) {
  const x = loop.map((a) => a[0]),
    y = loop.map((a) => a[1]);
  return {
    left: Math.min(...x),
    right: Math.max(...x),
    low: Math.min(...y),
    top: Math.max(...y),
  };
}
export function cleanForm(input: Polygon): Polygon {
  if (!input.length || input.length > 128) throw Error("مرز بسته انتخاب کن.");
  const loops = input.map((r) =>
    r.filter(([x, y], i) => {
      const p = r[(i + 1) % r.length]!;
      return x !== p[0] || y !== p[1];
    }),
  );
  for (const r of loops) {
    if (
      r.length < 3 ||
      r.length > 8192 ||
      r.some((p) => !Number.isFinite(p[0] + p[1])) ||
      isPolygonSelfIntersecting(r.map(([xMm, yMm]) => ({ xMm, yMm })))
    )
      throw Error("نقاط مرز تکراری یا متقاطع‌اند.");
  }
  const shape = clipping.union(loops);
  if (shape.length !== 1 || shape[0]!.length !== loops.length)
    throw Error("فرم باید پیوسته و حفره‌ها جدا و داخل مرز باشند.");
  return loops;
}
function box(x: number, y: number, w: number, h: number): Polygon {
  return [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
  ];
}
export function fitsForm(
  loops: Polygon,
  x: number,
  y: number,
  w: number,
  h: number,
  gap: number,
) {
  return !clipping.difference(
    box(x - gap, y - gap, w + 2 * gap, h + 2 * gap),
    loops,
  ).length;
}
// Convex hull of a boundary edge translated by the four corners of the
// clearance rectangle. Its interior is forbidden for the cabinet centre.
function swept(a: Pair, b: Pair, rx: number, ry: number): Polygon {
  const p: Pair[] = [];
  for (const [x, y] of [a, b])
    for (const dx of [-rx, rx])
      for (const dy of [-ry, ry]) p.push([x + dx, y + dy]);
  p.sort((l, r) => l[0] - r[0] || l[1] - r[1]);
  function half(points: Pair[]) {
    const stack: Pair[] = [];
    for (const c of points) {
      while (stack.length >= 2) {
        const l = stack[stack.length - 2]!,
          r = stack[stack.length - 1]!;
        if ((r[0] - l[0]) * (c[1] - l[1]) > (r[1] - l[1]) * (c[0] - l[0]))
          break;
        stack.pop();
      }
      stack.push(c);
    }
    return stack.slice(0, -1);
  }
  return [[...half(p), ...half(p.reverse())]];
}
export function fitPositions(
  loops: Polygon,
  w: number,
  h: number,
  gap: number,
  blocked: Polygon[] = [],
  align = 0,
) {
  if (![w, h, gap].every(Number.isFinite) || w <= 0 || h <= 0 || gap < 0)
    return [];
  const { left, right, low, top } = limits(loops[0]!);
  const x = (left + right) / 2,
    y =
      align < 0
        ? low + gap + h / 2
        : align > 0
          ? top - gap - h / 2
          : (low + top) / 2;
  const rx = w / 2 + gap,
    ry = h / 2 + gap;
  if (right - left < 2 * rx - 1e-7 || top - low < 2 * ry - 1e-7) return [];
  const valid = (a: number, b: number) =>
    fitsForm(loops, a, b, w, h, gap) &&
    !blocked.some((p) => clipping.intersection(p, box(a, b, w, h)).length);
  const places: { start: number; bottom: number }[] = [];
  const seen = new Set<string>();
  function add(px: number, py: number) {
    const start = +(px - w / 2).toFixed(6),
      bottom = +(py - h / 2).toFixed(6);
    const key = start + ":" + bottom;
    if (seen.has(key)) return;
    seen.add(key);
    if (valid(start, bottom)) places.push({ start, bottom });
  }
  add(x, y);
  if (places.length) return places;
  // Leave a micrometre-wide search region for exact fits. Independently
  // verify every proposed position against the original, unshrunk polygon.
  const obstacles: Polygon[] = [];
  for (const poly of [loops, ...blocked])
    for (const ring of poly)
      for (const [a, b] of edges(ring)) {
        if (a[0] === b[0] && a[1] === b[1]) continue;
        const g = poly === loops ? gap : 0;
        obstacles.push(swept(a, b, w / 2 + g - 0.00001, h / 2 + g - 0.00001));
      }
  const available = clipping.difference(loops, ...blocked, ...obstacles);
  const candidates: Pair[] = [];
  for (const poly of available)
    for (const ring of poly) {
      const r = limits(ring);
      candidates.push([(r.left + r.right) / 2, (r.low + r.top) / 2]);
      for (const [a, b] of edges(ring)) {
        const u = b[0] - a[0],
          v = b[1] - a[1],
          k = Math.max(
            0,
            Math.min(
              1,
              ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1),
            ),
          );
        candidates.push([a[0] + k * u, a[1] + k * v], a, [
          (a[0] + b[0]) / 2,
          (a[1] + b[1]) / 2,
        ]);
      }
    }
  const distance = ([a, b]: Pair) =>
    align ? Math.abs(y - b) * 1e7 + Math.abs(x - a) : Math.hypot(x - a, y - b);
  for (const [a, b] of candidates.sort((p, q) => distance(p) - distance(q))) {
    for (const dx of [0, -0.00002, 0.00002])
      for (const dy of [0, -0.00002, 0.00002]) {
        add(
          Math.round((a + dx - w / 2) * 1000) / 1000 + w / 2,
          Math.round((b + dy - h / 2) * 1000) / 1000 + h / 2,
        );
        add(a + dx, b + dy);
        if (places.length) return places;
      }
  }
  return places;
}
