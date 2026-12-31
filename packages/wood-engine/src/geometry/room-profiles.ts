import { z } from "zod";
import type { ParametricPart } from "./parametric/schema.js";
import { solveFaceFeatures } from "./surface/face-features.js";

export const roomCornerSchema = z.strictObject({
  style: z.enum(["L", "DIAGONAL"]),
  mirror: z.boolean(),
  returnMm: z.number().positive(),
  runMm: z.number().positive(),
});
export type RoomCorner = z.infer<typeof roomCornerSchema>;
export const doorCurveSchema = z.strictObject({
  kind: z.enum(["ARCH", "ELLIPSE", "SCOOP", "ROUND"]),
  riseMm: z.number().positive(),
});
export type DoorCurve = z.infer<typeof doorCurveSchema>;
type Vertex = { xMm: number; yMm: number };
const pt = (xMm: number, yMm: number) => ({ xMm, yMm });
const tolerance = 0.05;
// Horizontal boards are viewed from above. V=0 is the front, increasing toward the rear.
export function cornerContour(
  w: number,
  d: number,
  u: number,
  v: number,
  c: RoomCorner,
) {
  if (Math.min(u, v, w - u, d - v) < 1)
    throw Error("برگشت کنج با ابعاد صفحه سازگار نیست.");
  const p = [
    pt(0, 0),
    pt(u, 0),
    ...(c.style === "L" ? [pt(u, d - v)] : []),
    pt(w, d - v),
    pt(w, d),
    pt(0, d),
  ];
  return c.mirror ? p.map((q) => pt(w - q.xMm, q.yMm)).reverse() : p;
}
export function doorContour(w: number, h: number, curve: DoorCurve) {
  const r = curve.riseMm,
    a = w / 2;
  if (r >= h - 20 || r <= 0 || (curve.kind !== "ELLIPSE" && r > a))
    throw Error("خیز قوس با عرض یا ارتفاع لنگه سازگار نیست.");
  // For a parametric ellipse the norm of the second derivative is bounded by the larger radius.
  const steps = (radius: number, angle: number) =>
    Math.max(
      4,
      2 * Math.ceil((angle * Math.sqrt(radius / (8 * tolerance))) / 2),
    );
  const p = [pt(0, 0), pt(w, 0)];
  if (curve.kind === "ROUND") {
    const n = steps(r, Math.PI / 2);
    for (let i = 0; i <= 2 * n; i++) {
      const t = (i * Math.PI) / (2 * n);
      if (i === n) {
        p.push(pt(w - r, h));
        if (w > 2 * r) p.push(pt(r, h));
        continue;
      }
      p.push(
        pt(
          (i < n ? w - r : r) + r * Math.cos(t),
          h - r + (i === 2 * n ? 0 : r * Math.sin(t)),
        ),
      );
    }
  } else {
    const ellipse = curve.kind === "ELLIPSE",
      inv = curve.kind === "SCOOP";
    const radius = ellipse ? a : (a * a + r * r) / (2 * r);
    const alpha = ellipse ? Math.PI / 2 : Math.asin(a / radius);
    const n = steps(ellipse ? Math.max(r, a) : radius, 2 * alpha);
    for (let i = 0; i <= n; i++) {
      const t = alpha * (1 - (2 * i) / n);
      const x = i === 0 ? w : i === n ? 0 : a + radius * Math.sin(t);
      const delta =
        i === 0 || i === n
          ? r
          : ellipse
            ? r * (1 - Math.cos(t))
            : radius * (1 - Math.cos(t));
      p.push(pt(x, inv ? h - r + delta : h - delta));
    }
  }
  if (p.length > 2048) throw Error("تعداد نقاط قوس از حد مسیر برش بیشتر است.");
  return p;
}
export function applyCorner(
  parts: ParametricPart[],
  c: RoomCorner,
  L: number,
  D: number,
  H: number,
  t: number,
  gap: number,
  add: (p: ParametricPart) => void,
) {
  const u = c.returnMm,
    v = c.runMm,
    sign = c.mirror ? -1 : 1;
  if (Math.min(u, v, L - u, D - v) < Math.max(100, 4 * t + gap))
    throw Error("طول بازوها و عمق کنج را بررسی کن.");
  const doors = parts.filter((p) => p.semanticRole === "DOOR");
  if (doors.length && doors.length !== (c.style === "L" ? 2 : 1))
    throw Error("تعداد درهای کنج نامعتبر است.");
  for (const p of parts) {
    const tr = p.localTransformMm;
    if (p.semanticRole === "SIDE_LEFT" || p.semanticRole === "SIDE_RIGHT") {
      const short = (p.semanticRole === "SIDE_RIGHT") !== c.mirror;
      p.dimsMm.heightMm = short ? v : D;
      tr.zMm = (p.dimsMm.heightMm - D) / 2;
    }
    if (["SHELF", "TOP", "BOTTOM"].includes(p.semanticRole)) {
      const w = p.dimsMm.widthMm,
        d = D - t;
      const inset = (L - w) / 2;
      p.dimsMm.heightMm = d;
      tr.zMm = -t / 2;
      p.metadata = {
        ...p.metadata,
        roomOutline: cornerContour(w, d, u - inset, v, c),
      };
    }
  }
  const end = parts.find((p) => p.semanticRole === "TOP")!;
  if (!end) throw Error("سقف یونیت کنج لازم است.");
  add({
    partKey: "corner-end",
    partId: "part-corner-end",
    label: "پهلوی برگشت کنج",
    semanticRole: "CUSTOM",
    layerId: "layer-structure",
    orientation: "VERTICAL_FACE",
    dimsMm: { widthMm: u - t, heightMm: H, thicknessMm: t },
    localTransformMm: {
      xMm: sign * ((u + t - L) / 2),
      yMm: H / 2,
      zMm: (D - t) / 2,
      rotYDeg: 0,
      rotXDeg: 0,
      rotZDeg: 0,
    },
    materialId: end.materialId,
    materialType: end.materialType,
    locked: false,
    faces: {},
    visibilityFlags: { ...end.visibilityFlags },
  });
  function leaf(
    p: ParametricPart,
    ax: number,
    az: number,
    bx: number,
    bz: number,
  ) {
    const dx = bx - ax,
      dz = bz - az,
      len = Math.hypot(dx, dz);
    if (len < 80) throw Error("عرض مفید در کنج کافی نیست.");
    p.dimsMm.widthMm = len;
    Object.assign(p.localTransformMm, {
      xMm: sign * ((ax + bx - L) / 2 - (dz * t) / (2 * len)),
      zMm: (az + bz - D) / 2 + (dx * t) / (2 * len),
      rotYDeg: (-sign * Math.atan2(dz, dx) * 180) / Math.PI,
    });
    p.metadata = { ...p.metadata, roomYaw: p.localTransformMm.rotYDeg };
  }
  if (!doors.length) return;
  if (c.style === "L") {
    leaf(doors[0]!, u + t + gap, v, L - t - gap, v);
    leaf(doors[1]!, u, D - t - gap, u, v + t + gap);
  } else {
    const dx = L - t - u,
      dz = D - t - v,
      r = gap / Math.hypot(dx, dz);
    leaf(doors[0]!, u + dx * r, D - t - dz * r, L - t - dx * r, v + dz * r);
  }
}

import {axisBore,checkAxes} from "../manufacturing/axis-bore.js";
export const fittingSchema = z.strictObject({
  tilt:z.number().min(0).lt(90).optional(), azimuth:z.number().min(-360).max(360).optional(),
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  face: z.enum(["FRONT", "BACK"]),
  x: z.number().positive(),
  y: z.number().positive(),
  dx: z.number(),
  dy: z.number(),
  count: z.int().min(1).max(64),
  diameter: z.number().positive(),
  depth: z.number().positive(),
  through: z.boolean(),
  anchorX: z.enum(['LEFT','CENTER','RIGHT']).optional(),
  anchorY: z.enum(['BOTTOM','CENTER','TOP']).optional(),
  referenceWidth: z.number().positive().optional(),
  referenceHeight: z.number().positive().optional(),
});
export type RoomFitting = z.infer<typeof fittingSchema>;
// Preserve the first bore's edge distance or centre offset, never stretch the pitch.
export function positionFitting(p:RoomFitting,w:number,h:number):RoomFitting {
  const fx=p.anchorX==='RIGHT'?1:p.anchorX==='CENTER'?.5:0;
  const fy=p.anchorY==='TOP'?1:p.anchorY==='CENTER'?.5:0;
  if(!fx&&!fy)return p;
  if((fx&&!p.referenceWidth)||(fy&&!p.referenceHeight))throw Error('ابعاد مرجع الگوی یراق موجود نیست.');
  return {...p,x:+(p.x+fx*(w-(p.referenceWidth??w))).toFixed(6),
    y:+(p.y+fy*(h-(p.referenceHeight??h))).toFixed(6),referenceWidth:w,referenceHeight:h};
}
export function insideProfile(
  outline: Vertex[],
  x: number,
  y: number,
  r: number,
) {
  let inside = false;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!,
      b = outline[(i + 1) % outline.length]!,
      dx = b.xMm - a.xMm,
      dy = b.yMm - a.yMm;
    const u = Math.max(
      0,
      Math.min(1, ((x - a.xMm) * dx + (y - a.yMm) * dy) / (dx * dx + dy * dy)),
    );
    if (Math.hypot(x - a.xMm - u * dx, y - a.yMm - u * dy) <= r + tolerance)
      return false;
    if (a.yMm > y !== b.yMm > y && x < a.xMm + ((y - a.yMm) * dx) / dy)
      inside = !inside;
  }
  return inside;
}
export function compileFittings(
  raw: unknown,
  ops: Record<string, unknown>[],
  outline: Vertex[] | undefined,
  partId: string,
  w: number,
  h: number,
  t: number,
  web: number,
  tool?: number,
) {
  const patterns = fittingSchema
    .array()
    .max(64)
    .parse(raw ?? []);
  const result: Record<string, unknown>[] = [];
  for (const pattern of patterns) {
    const p=positionFitting(pattern,w,h);
    const normal=p.depth*Math.cos((p.tilt??0)*Math.PI/180);
    if (
      (!p.through && (normal >= t || t - normal < web)) ||
      (tool && p.diameter < tool)
    )
      throw Error("قطر ابزار یا عمق سوراخ یراق مجاز نیست.");
    const features = Array.from({ length: p.count }, (_, i) => ({
      kind: "CIRCULAR_HOLE" as const,
      id: "fit-" + p.id + "-" + i,
      face: p.face,
      refEdgeX: "LEFT" as const,
      refEdgeY: "BOTTOM" as const,
      xMm: p.x + i * p.dx,
      yMm: p.y + i * p.dy,
      diameterMm: p.diameter,
      depthMm: p.through ? t : normal,
      through: p.through,
    }));
    const plan = solveFaceFeatures({
      features,
      partId,
      panelWidthMm: w,
      panelHeightMm: h,
      panelThicknessMm: t,
      minRemainingWebMm: web,
      toolDiameterMm: tool,
    });
    if (
      plan.issues.some((i) => i.severity === "BLOCKED") ||
      plan.cncOps.length !== p.count
    )
      throw Error("فاصله و موقعیت سوراخ‌های یراق را بررسی کن.");
    for (const op of plan.cncOps)
      result.push({
        ...(p.tilt?axisBore({...op,depthMm:p.through?t:p.depth},p.tilt,p.azimuth??0,t,web):op),
        hardware: "fitting",
        fittingId: p.id,
        fittingName: p.name,
      });
  }
  const all = [...ops, ...result];
  checkAxes(all,w,h,outline);
  for (const [i, hole] of all.entries()) {
    if (hole.type !== "CIRCULAR_HOLE") continue;
    const x = Number(hole.centerXMm),
      y = Number(hole.centerYMm),
      r = Number(hole.diameterMm) / 2;
    if (
      ![r, x, y].every(Number.isFinite) ||
      Math.min(x, w - x, y, h - y) <= r ||
      (outline && !insideProfile(outline, x, y, r))
    )
      throw Error("سوراخ خارج از مرز قطعه است.");
    for (const other of all.slice(0, i)) {
      if (other.type === "CIRCULAR_HOLE") {
        if (
          Math.hypot(
            x - Number(other.centerXMm),
            y - Number(other.centerYMm),
          ) <=
          r + Number(other.diameterMm) / 2
        )
          throw Error("سوراخ‌های یراق هم‌پوشانی دارند.");
      } else if (other.type !== "PANEL_OUTLINE" && other.type!=="AXIS_BORE") {
        const box = [
          other.minXMm,
          other.minYMm,
          other.maxXMm,
          other.maxYMm,
        ].map(Number);
        if (
          !box.every(Number.isFinite) ||
          !(
            x + r < box[0]! ||
            x - r > box[2]! ||
            y + r < box[1]! ||
            y - r > box[3]!
          )
        )
          throw Error("برخورد یراق و ماشین‌کاری سطح را بررسی کن.");
      }
    }
  }
  return result;
}
