import { z } from "zod";
import { resolveCurveGeometryFromMode } from "./curve-arch.js";
export const doorBendSchema = z.strictObject({
  direction: z.enum(["CONVEX", "CONCAVE"]),
  rise: z.number().positive(),
  k: z.number().min(0).max(1),
  crossRise: z.number().optional(),
  stock: z
    .strictObject({
      width: z.number().positive().max(50000),
      height: z.number().positive().max(50000),
      key: z.string(),
    })
    .optional(),
  trim: z.number().nonnegative(),
  minimumInsideRadius: z.number().positive().optional(),
});
export type DoorBend = z.infer<typeof doorBendSchema>;
export const mechanismSchema = z.strictObject({
  mode: z.enum([
    "LEFT",
    "RIGHT",
    "UP",
    "DOWN",
    "SLIDE_LEFT",
    "SLIDE_RIGHT",
    "LIFT",
    "DRAWER",
    "FIXED",
    "PARALLEL",
    "FOLD_LEFT",
    "FOLD_RIGHT",
  ]),
  partnerId: z.string().optional(),
  arm: z.number().min(40).max(1000).optional(),
  amount: z.number().positive().max(5000),
});
export type DoorMechanism = z.infer<typeof mechanismSchema>;
export function developDoor(chord: number, thickness: number, input: unknown) {
  const data = doorBendSchema.safeParse(input);
  if (
    !data.success ||
    data.data.crossRise !== undefined ||
    ![chord, thickness].every((v) => Number.isFinite(v) && v > 0)
  )
    throw Error("پارامترهای خم را بررسی کن.");
  const { direction, rise, k, trim, minimumInsideRadius } = data.data;
  const result = resolveCurveGeometryFromMode({
    mode: "CHORD_SAGITTA",
    curvatureDirection: direction,
    chordMm: chord,
    sagittaMm: rise,
  });
  if (!result.ok || rise > chord / 2 || rise < 0.1 || result.value.sweepDeg < 1)
    throw Error(
      "خیز باید متناسب با عرض لنگه باشد. زاویهٔ خم بین ۱ و ۱۸۰ درجه است.",
    );
  // The outside arc sets the installed envelope. K is measured from the inside radius.
  const outer = result.value.finishedRadiusMm,
    inner = outer - thickness;
  if (inner <= 0 || inner < (minimumInsideRadius ?? 0))
    throw Error("شعاع داخلی از حد مجاز متریال کمتر است.");
  const neutral = inner + k * thickness;
  const radians = (result.value.sweepDeg * Math.PI) / 180;
  const developed = neutral * radians;
  return {
    ...data.data,
    chordMm: chord,
    thicknessMm: thickness,
    innerRadiusMm: inner,
    outerRadiusMm: outer,
    neutralRadiusMm: neutral,
    sweepDeg: result.value.sweepDeg,
    developedMm: developed,
    // Round stock up once at the shared cut-list precision, keeping net development exact.
    blankMm: Math.ceil((developed + 2 * trim) * 10 - 1e-8) / 10,
    projectionMm:
      direction === "CONVEX" ? rise * (1 - thickness / outer) : rise,
  };
}
export type BendSheet = ReturnType<typeof developDoor>;
export function bendSection(b: BendSheet) {
  const half = (b.sweepDeg * Math.PI) / 360;
  const n =
    2 * Math.max(8, Math.ceil(half * Math.sqrt(b.outerRadiusMm / (8 * 0.025))));
  const arc = (r: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((2 * i) / n - 1) * half;
      return {
        x: r * Math.sin(a),
        z:
          b.direction === "CONVEX"
            ? r * Math.cos(a) - b.innerRadiusMm * Math.cos(half)
            : b.outerRadiusMm - r * Math.cos(a),
      };
    });
  return [...arc(b.outerRadiusMm), ...arc(b.innerRadiusMm).reverse()];
}

// Normal offsets of two independent, orthogonal circular mid-surface sections.
// Rise refers to the mid-surface. The installed envelope includes both skins.
export function compoundDoor(
  width: number,
  height: number,
  t: number,
  input: unknown,
  material = "",
) {
  const parsed = doorBendSchema.safeParse(input);
  if (
    !parsed.success ||
    !parsed.data.crossRise ||
    ![width, height, t].every((n) => Number.isFinite(n) && n > 0)
  )
    throw Error("مشخصات خم دومحوره را بررسی کن.");
  const { direction, rise, crossRise, stock, minimumInsideRadius } =
    parsed.data;
  const axis = (chord: number, value: number) => {
    const s = Math.abs(value),
      sign = Math.sign(value);
    if (s < 0.1 || s > (chord - t) * 0.4)
      throw Error("خیز هر محور باید از ۰٫۱ تا ۴۰ درصد دهانهٔ آزاد باشد.");
    let a = chord / 2 - t / 2,
      b = chord / 2;
    for (let i = 0; i < 52; i++) {
      const x = (a + b) / 2;
      if (x + (t * x * s) / (x * x + s * s) > chord / 2) b = x;
      else a = x;
    }
    const halfAngle = 2 * Math.atan(s / b),
      radius = (b * b + s * s) / (2 * s);
    if (
      radius * Math.cos(halfAngle) ** 3 - t / 2 <
      Math.max(0.1, minimumInsideRadius ?? 0)
    )
      throw Error("شعاع موضعی از حد مجاز کمتر است. خیز را کاهش بده.");
    return {
      sign,
      radius,
      halfAngle,
      rise: s,
      span: chord,
      segments:
        2 *
        Math.max(
          6,
          Math.ceil(halfAngle * Math.sqrt((radius + t) / (8 * 0.04))),
        ),
    };
  };
  const x = axis(width, direction === "CONVEX" ? rise : -rise),
    y = axis(height, crossRise);
  const key = JSON.stringify([
    width,
    height,
    t,
    direction,
    rise,
    crossRise,
    material,
  ]);
  const approved =
    stock?.key === key &&
    stock.width >= width &&
    stock.height >= height &&
    [stock.width, stock.height].every(
      (n) => Math.abs(10 * n - Math.round(10 * n)) < 1e-7,
    )
      ? stock
      : undefined;
  return { x, y, t, key, approved, projectionMm: rise + Math.abs(crossRise) };
}
export type CompoundDoor = ReturnType<typeof compoundDoor>;
export function compoundPoint(
  model: CompoundDoor,
  u: number,
  v: number,
  side: -1 | 0 | 1,
) {
  const { x, y, t } = model,
    a = u * x.halfAngle,
    b = v * y.halfAngle;
  const nx = x.sign * Math.tan(a),
    ny = y.sign * Math.tan(b),
    d = (side * t) / 2 / Math.hypot(nx, ny, 1);
  const depth = (angle: number, axis: typeof x) =>
    axis.sign === 1
      ? axis.rise - axis.radius * (1 - Math.cos(angle))
      : axis.radius * (1 - Math.cos(angle));
  return {
    x: x.radius * Math.sin(a) + d * nx,
    y: y.radius * Math.sin(b) + d * ny,
    z: depth(a, x) + depth(b, y) + d,
  };
}
export function compoundMesh(model: CompoundDoor) {
  const w = model.x.segments,
    h = model.y.segments,
    n = (w + 1) * (h + 1);
  const vertices: number[] = [],
    faces: number[] = [];
  function quad(a: number, b: number, c: number, d: number) {
    faces.push(a, b, c, a, c, d);
  }
  for (const side of [1, -1] as const)
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const p = compoundPoint(model, (2 * i) / w - 1, (2 * j) / h - 1, side);
        vertices.push(p.x, p.y, p.z);
        if (side < 0) continue;
        const a = j * (w + 1) + i,
          b = a + 1,
          d = a + w + 1,
          c = d + 1;
        if (i < w && j < h) {
          quad(a, b, c, d);
          quad(a + n, d + n, c + n, b + n);
        }
        if (!i && j < h) quad(a, d, d + n, a + n);
        if (i === w && j < h) quad(a, a + n, d + n, d);
        if (!j && i < w) quad(a, a + n, b + n, b);
        if (j === h && i < w) quad(a, b, b + n, a + n);
      }
  return { vertices, faces };
}
export const PRESS_REVIEW =
  "ابعاد خام خم دومحوره باید برای همین قطعه و متریال تأیید شود.";

type Leaf = {
  partId: string;
  partKey: string;
  semanticRole: string;
  metadata?: Record<string, unknown>;
  dimsMm: { widthMm: number; heightMm: number; thicknessMm: number };
  localTransformMm: { xMm: number; yMm: number; zMm: number; rotYDeg?: number };
};
export function folding(m: DoorMechanism["mode"]) {
  return m === "FOLD_LEFT" || m === "FOLD_RIGHT";
}
export function linkedDoors<T extends Leaf>(parts: T[]) {
  const pairs = new Map<string, T>(),
    used = new Set<string>();
  for (const p of parts) {
    const raw = p.metadata?.roomMotion;
    if (!raw) continue;
    const result = mechanismSchema.safeParse(raw);
    if (!result.success) throw Error("تنظیمات مکانیزم نامعتبر است.");
    const m = result.data;
    if (m.mode === "PARALLEL") {
      if (
        p.semanticRole !== "DOOR" ||
        !m.arm ||
        m.amount > 120 ||
        p.dimsMm.heightMm < 140 ||
        p.metadata?.boardDrilling ||
        p.metadata?.doorBend
      )
        throw Error(
          "بالابر چهارمفصلی به لنگهٔ تخت بدون گازور و زاویه تا ۱۲۰ درجه نیاز دارد.",
        );
    }
    if (!folding(m.mode)) continue;
    const q = parts.find((t) => t.partId === m.partnerId);
    const compatible = (l: T) =>
      l.semanticRole === "DOOR" &&
      !l.metadata?.doorBend &&
      !l.metadata?.boardDrilling &&
      !l.metadata?.roomYaw &&
      !l.metadata?.roomOutline &&
      !l.localTransformMm.rotYDeg;
    if (
      !q ||
      !compatible(p) ||
      !compatible(q) ||
      m.amount > 90 ||
      (q.metadata?.roomMotion &&
        mechanismSchema.parse(q.metadata.roomMotion).mode !== "FIXED") ||
      used.has(p.partId) ||
      used.has(q.partId)
    )
      throw Error(
        "دو لنگهٔ تخت مجاور بدون لولا و با زاویه تا ۹۰ درجه انتخاب کن. لنگهٔ دوم باید آزاد یا ثابت باشد.",
      );
    const a = p.localTransformMm,
      b = q.localTransformMm;
    const gap =
      (b.xMm - a.xMm) * (m.mode === "FOLD_LEFT" ? 1 : -1) -
      (p.dimsMm.widthMm + q.dimsMm.widthMm) / 2;
    if (
      gap < -0.001 ||
      gap > 15 ||
      Math.abs(a.yMm - b.yMm) > 0.01 ||
      Math.abs(a.zMm - b.zMm) > 0.01 ||
      p.dimsMm.heightMm !== q.dimsMm.heightMm ||
      p.dimsMm.thicknessMm !== q.dimsMm.thicknessMm ||
      p.partKey.replace(/-door-\d+$/, "") !==
        q.partKey.replace(/-door-\d+$/, "")
    )
      throw Error("جهت تا و هم‌راستایی دو لنگهٔ یک دهانه را بررسی کن.");
    pairs.set(p.partId, q);
    used.add(p.partId);
    used.add(q.partId);
  }
  return pairs;
}
