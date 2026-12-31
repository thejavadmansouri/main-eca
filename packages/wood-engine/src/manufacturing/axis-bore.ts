type XY = { xMm: number; yMm: number };
type Op = Record<string, unknown>;
// Coordinates are always viewed from the front. Z=0 is the back, +Z the front.
export function axisBore(
  op: Op,
  tilt: number,
  azimuth: number,
  t: number,
  web: number,
) {
  const a = (tilt * Math.PI) / 180,
    b = (azimuth * Math.PI) / 180;
  const x = Number(op.centerXMm),
    y = Number(op.centerYMm),
    r = Number(op.diameterMm) / 2;
  const front = op.face === "FRONT",
    z = front ? t : 0;
  const i = Math.sin(a) * Math.cos(b),
    j = Math.sin(a) * Math.sin(b),
    k = (front ? -1 : 1) * Math.cos(a);
  const length = op.through ? t / Math.abs(k) : Number(op.depthMm);
  const tip = length * Math.abs(k),
    rise = r * Math.sin(a);
  if (
    !Number.isFinite(x + y + r + length + t) ||
    Math.abs(k) < 1e-6 ||
    length <= 0 ||
    r <= 0 ||
    (!op.through && (tip <= rise || tip + rise + web > t))
  )
    throw Error("عمق محوری، قطر و لقی پشت سوراخ مایل را بررسی کن.");
  return {
    ...op,
    type: "AXIS_BORE",
    tiltDeg: tilt,
    azimuthDeg: azimuth,
    axisI: i,
    axisJ: j,
    axisK: k,
    entryZMm: z,
    endXMm: x + i * length,
    endYMm: y + j * length,
    endZMm: z + k * length,
    axialLengthMm: length,
    depthMm: tip,
    toolDiameterMm: 2 * r,
    reviewOnly: true,
  };
}
function segmentDistance(a: XY, b: XY, c: XY, d: XY) {
  const cross = (p: XY, q: XY, r: XY) =>
    (q.xMm - p.xMm) * (r.yMm - p.yMm) - (q.yMm - p.yMm) * (r.xMm - p.xMm);
  if (
    cross(a, b, c) * cross(a, b, d) < 0 &&
    cross(c, d, a) * cross(c, d, b) < 0
  )
    return 0;
  function dist(p: XY, l: XY, h: XY) {
    const u = h.xMm - l.xMm,
      v = h.yMm - l.yMm;
    const t = Math.min(
      1,
      Math.max(
        0,
        ((p.xMm - l.xMm) * u + (p.yMm - l.yMm) * v) / (u * u + v * v || 1),
      ),
    );
    return Math.hypot(p.xMm - l.xMm - t * u, p.yMm - l.yMm - t * v);
  }
  return Math.min(dist(a, c, d), dist(b, c, d), dist(c, a, b), dist(d, a, b));
}
export function axisExtent(op: Op) {
  const a = { xMm: Number(op.centerXMm), yMm: Number(op.centerYMm) },
    b =
      op.type === "AXIS_BORE"
        ? { xMm: Number(op.endXMm), yMm: Number(op.endYMm) }
        : a;
  // Swept ellipse support for the complete through shaft (also bounds a blind bore).
  const r = Number(op.diameterMm) / 2,
    k = Math.abs(Number(op.axisK ?? 1)),
    rx = r * Math.hypot(1, Number(op.axisI ?? 0) / k),
    ry = r * Math.hypot(1, Number(op.axisJ ?? 0) / k);
  return {
    a,
    b,
    r: r / k,
    minX: Math.min(a.xMm, b.xMm) - rx,
    maxX: Math.max(a.xMm, b.xMm) + rx,
    minY: Math.min(a.yMm, b.yMm) - ry,
    maxY: Math.max(a.yMm, b.yMm) + ry,
  };
}
export function checkAxes(ops: Op[], w: number, h: number, profile?: XY[]) {
  for (const op of ops) {
    if (op.type !== "AXIS_BORE") continue;
    const { a, b, r, minX, minY, maxX, maxY } = axisExtent(op);
    if (
      !(minX > 0 && minY > 0 && maxX < w && maxY < h) ||
      profile?.some(
        (v, i) =>
          segmentDistance(a, b, v, profile[(i + 1) % profile.length]!) <= r,
      )
    )
      throw Error("مسیر سوراخ مایل از لبه یا پروفیل عبور می‌کند.");
    for (const o of ops) {
      if (o === op || o.type === "PANEL_OUTLINE") continue;
      if (o.type !== "CIRCULAR_HOLE" && o.type !== "AXIS_BORE")
        throw Error(
          "هم‌زمانی سوراخ مایل و ماشین‌کاری سطح نیاز به بازبینی دارد.",
        );
      const q = axisExtent(o);
      if (segmentDistance(a, b, q.a, q.b) <= r + q.r)
        throw Error("مسیر سوراخ‌های مایل یا یراق تداخل دارد.");
    }
  }
}
