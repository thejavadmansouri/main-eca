import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { Ray, Vector3, Triangle } from "three";
export type V = [number, number, number];
type Face = [V, V, V];
type Bounds = { min: V; max: V };
const axes = [0, 1, 2] as const;
const vec = (p: V) => new Vector3(...p);
function bounds(pts: V[]): Bounds {
  const min: V = [Infinity, Infinity, Infinity],
    max: V = [-Infinity, -Infinity, -Infinity];
  for (const p of pts)
    for (const k of axes) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  return { min, max };
}
export function envelope(faces: Face[]) {
  if (faces.length < 4 || faces.length > 40000)
    throw Error("تعداد مثلث‌های حجم باید بین ۴ و ۴۰۰۰۰ باشد.");
  const edges = new Map<string, number>();
  const all = faces.flat();
  if (all.some((p) => p.some((v) => !Number.isFinite(v))))
    throw Error("مختصات حجم نامعتبر است.");
  const { min, max } = bounds(all);
  const span = axes.map((i) => max[i] - min[i]) as V;
  if (span.some((v) => v < 100 || v > 50000))
    throw Error("ابعاد حجم را بر حسب میلی‌متر بررسی کن.");
  const tris = faces.map((face) => {
    const loop = face.map((p) => axes.map((k) => p[k] - min[k]) as V) as Face;
    const [a, b, c] = loop;
    const tri = new Triangle(vec(a), vec(b), vec(c));
    if (tri.getArea() < 1e-7) throw Error("سطح بدون مساحت در حجم وجود دارد.");
    for (const i of axes) {
      const p = loop[i].join(","),
        q = loop[(i + 1) % 3]!.join(","),
        key = [p, q].sort().join("/");
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    return { loop, tri, ...bounds(loop) };
  });
  if ([...edges.values()].some((v) => v !== 2))
    throw Error("حجم باید بسته باشد و هر یال دقیقاً بین دو مثلث مشترک باشد.");
  function interior(p: V) {
    const votes = [
      [1, 0.1345, 0.047],
      [0.237, 1, 0.184],
      [0.116, 0.214, 1],
    ].map((d) => {
      const ray = new Ray(vec(p), vec(d as V).normalize()),
        hit = new Vector3(),
        ts = new Set<number>();
      for (const { tri } of tris)
        if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit))
          ts.add(Math.round(hit.distanceTo(ray.origin) * 1e6));
      return ts.size % 2;
    });
    return votes.every(Boolean);
  }
  // First boundary anywhere across the complete rectangle, including its corners
  // and internal voids. Clip triangles in XY, retaining their interpolated Z.
  function stop(
    x: number,
    y: number,
    w: number,
    h: number,
    z: number,
    slope?: (p: V) => number,
  ) {
    // Evaluate just inside coincident faces without changing manufactured sizes.
    const within = (n: number, axis: 0 | 1) =>
      Math.max(1e-7, Math.min(span[axis] - 1e-7, n));
    const right = within(x + w, 0),
      top = within(y + h, 1);
    x = within(x, 0);
    y = within(y, 1);
    w = right - x;
    h = top - y;
    z = Math.max(z, 1e-7);
    let front = slope ? Infinity : span[2];
    const lo = [x, y] as const,
      hi = [x + w, y + h] as const;
    for (const f of tris) {
      if (
        f.max[0] < x ||
        f.max[1] < y ||
        f.max[2] < z ||
        f.min[0] > x + w ||
        f.min[1] > y + h ||
        (!slope && f.min[2] >= front)
      )
        continue;
      let poly: V[] = f.loop;
      for (const k of [0, 1] as const)
        for (const s of [1, -1]) {
          const limit = s === 1 ? lo[k] : hi[k],
            out: V[] = [];
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i]!,
              b = poly[(i + 1) % poly.length]!,
              inside = (a[k] - limit) * s >= 0;
            if (inside) out.push(a);
            if (inside !== (b[k] - limit) * s >= 0) {
              const t = (limit - a[k]) / (b[k] - a[k]);
              out.push(axes.map((j) => a[j] + t * (b[j] - a[j])) as V);
            }
          }
          poly = out;
        }
      if (poly.length && poly.some((v) => v[2] >= z)) {
        for (const p of poly) front = Math.min(front, p[2] - (slope?.(p) ?? 0));
        if (front <= z) return z;
      }
    }
    return front;
  }
  return { span, interior, stop, triangles: tris.length };
}
export type Envelope = ReturnType<typeof envelope>;
export function readVolume(data: ArrayBuffer, zUp: boolean) {
  if (data.byteLength > 12 * 1024 * 1024 || data.byteLength < 84)
    throw Error("اندازهٔ فایل STL معتبر نیست.");
  const count = new DataView(data).getUint32(80, true);
  if (84 + 50 * count === data.byteLength && count > 40000)
    throw Error("حجم بیش از ۴۰۰۰۰ مثلث دارد.");
  if (
    84 + 50 * count !== data.byteLength &&
    !new TextDecoder()
      .decode(data.slice(0, 256))
      .trimStart()
      .startsWith("solid")
  )
    throw Error("ساختار فایل STL معتبر نیست.");
  const g = new STLLoader().parse(data);
  try {
    const p = g.getAttribute("position");
    if (!p || p.count % 3 || p.count > 120000)
      throw Error("تعداد رأس‌های STL معتبر نیست.");
    const v = (i: number): V =>
      zUp
        ? [p.getX(i), p.getZ(i), -p.getY(i)]
        : [p.getX(i), p.getY(i), p.getZ(i)];
    return envelope(
      Array.from({ length: p.count / 3 }, (_, i) => [
        v(i * 3),
        v(i * 3 + 1),
        v(i * 3 + 2),
      ]),
    );
  } finally {
    g.dispose();
  }
}
export function tapered(
  w: number,
  h: number,
  depths: [number, number, number, number],
) {
  if (!depths.every((n) => n > 0)) throw Error("عمق گوشه‌ها باید مثبت باشد.");
  const points: V[] = [
    [0, 0, 0],
    [w, 0, 0],
    [w, h, 0],
    [0, h, 0],
    [0, 0, depths[0]],
    [w, 0, depths[1]],
    [w, h, depths[2]],
    [0, h, depths[3]],
  ];
  return envelope(
    [
      [0, 1, 2],
      [0, 2, 3],
      [4, 5, 6],
      [4, 6, 7],
      [0, 1, 5],
      [0, 5, 4],
      [3, 2, 6],
      [3, 6, 7],
      [1, 2, 6],
      [1, 6, 5],
      [0, 3, 7],
      [0, 7, 4],
    ].map((a) => a.map((i) => points[i]!) as Face),
  );
}
export const floorMm = (n: number) => Math.floor((n + 1e-7) * 10) / 10;
export function rearPlane(s: Envelope, gap: number) {
  if (!Number.isFinite(gap) || gap < 0)
    throw Error("لقی باید صفر یا مثبت باشد.");
  const [w, h, d] = s.span;
  // Seek an interior section with a continuous rear datum. Small reserve avoids
  // treating a boundary-coincident plane as an interior point.
  const pad = gap;
  let best:
    | {
        x: number;
        y: number;
        z: number;
        w: number;
        h: number;
        depth: number;
        score: number;
      }
    | undefined;
  for (const scale of [1, 0.95, 0.875, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) {
    const width = floorMm(w * scale - 2 * pad),
      height = floorMm(h * scale - 2 * pad);
    if (width < 180 || height < 180) continue;
    const x = (w - width) / 2,
      y = (h - height) / 2;
    for (const k of [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
      const z = d * k + pad;
      if (!s.interior([w / 2, h / 2, Math.max(z, 1e-7)])) continue;
      const depth = floorMm(
        s.stop(x - gap, y - gap, width + 2 * gap, height + 2 * gap, z - gap) -
          z -
          gap,
      );
      if (depth < 160) continue;
      const score = width * height * depth;
      if (!best || best.score < score)
        best = { x, y, z, w: width, h: height, depth, score };
      if (scale === 1 && k === 0) return best!;
      break;
    }
  }
  if (!best)
    throw Error(
      "صفحهٔ پشت پیوسته با عمق کافی پیدا نشد. جهت یا لقی حجم را بررسی کن.",
    );
  return best;
}
