import { hitsBox, pipeOpening, pipeSpan } from "./service-segment.js";
import { z } from "zod";
import { stationSchema } from "../routing/index.js";
import {
  solveFaceFeatures,
  type FaceFeatureOp,
} from "../geometry/surface/face-features.js";
import type {
  StudioRoomPlan,
  CanonicalBomItem,
  CompiledStudioRow,
} from "../studio-draft.js";
import type { DfmIssue } from "../validation/dfm.js";
import { sequenceProductionRoute } from "./production-sequencer.js";
const mm = z.number().nonnegative().max(50000);
const key = z.string().trim().min(1).max(512);
export const utilitySchema = z
  .strictObject({
    id: key,
    wall: z.int().nonnegative(),
    kind: z.enum([
      "gas",
      "water",
      "drain",
      "outlet",
      "boiler",
      "washer",
      "electric",
    ]),
    x: mm,
    y: mm,
    z: mm,
    w: mm.positive(),
    h: mm.positive(),
    d: mm.positive(),
    end: z.strictObject({ x: mm, y: mm, z: mm }).optional(),
    gap: mm,
    round: z.boolean(),
    cut: z.boolean(),
  })
  .refine((v) => !v.round || v.w === v.h)
  .refine(
    (v) =>
      !v.end ||
      (v.round &&
        v.kind !== "boiler" &&
        v.kind !== "outlet" &&
        Math.hypot(v.x - v.end.x, v.y - v.end.y, v.z - v.end.z) >= 0.1),
  );
export type RoomUtility = z.infer<typeof utilitySchema>;
const price = z.number().nonnegative().max(1e12);
export const productionSchema = z.strictObject({
  materials: z.array(z.strictObject({ id: key, rate: price })).max(500),
  stations: z.array(z.strictObject({ id: stationSchema, rate: price })).max(32),
  extras: price,
  markup: z.number().min(0).max(1000),
  routes: z
    .array(
      z.strictObject({
        row: key,
        part: key,
        steps: z.array(stationSchema).min(1).max(32),
      }),
    )
    .max(5000),
});
export type StudioProduction = z.infer<typeof productionSchema>;
export const utilityLabels = {
  gas: "گاز",
  water: "آب",
  drain: "فاضلاب",
  washer: "لباسشویی",
  boiler: "پکیج",
  outlet: "پریز",
  electric: "برق",
};
export function serviceBounds(room: StudioRoomPlan) {
  const ids = new Set<string>();
  for (const u of room.utilities ?? []) {
    const a = room.points[u.wall],
      b = room.points[(u.wall + 1) % room.points.length]!;
    if (u.end) {
      const radius = u.w / 2;
      if (
        ids.has(u.id) ||
        !a ||
        !b ||
        [u, u.end].some(
          (p) =>
            p.x < radius ||
            p.x + radius > Math.hypot(a.x - b.x, a.y - b.y) + 1e-6 ||
            p.y < radius ||
            p.y + radius > (room.wallSettings?.[u.wall]?.height ?? room.height) + 1e-6,
        )
      )
        return "مسیر تأسیسات از ارتفاع یا طول دیوار خارج است.";
      ids.add(u.id);
      continue;
    }
    if (
      ids.has(u.id) ||
      !a ||
      u.x + u.w > Math.hypot(a.x - b.x, a.y - b.y) + 1e-6 ||
      u.y + u.h > (room.wallSettings?.[u.wall]?.height ?? room.height) + 1e-6
    )
      return "حدود یا دیوار تأسیسات " + utilityLabels[u.kind] + " را بررسی کن.";
    ids.add(u.id);
  }
}
type Component = NonNullable<
  CompiledStudioRow["parametricAssembly"]
>["parts"][number];
const round = (n: number) => Math.round(n * 1000) / 1000;
// All wall-local dimensions use the same lower-left, floor and rear datums as RoomView.
export function serviceCuts(
  room: StudioRoomPlan | undefined,
  rowId: string,
  part: Component,
  parts: Component[],
  partId: string,
  other: Record<string, unknown>[],
  issues: DfmIssue[],
  cutter: number | undefined,
  qty: number,
) {
  const loc = room?.placements.find((l) => l.rowId === rowId);
  if (!room?.utilities?.length || !loc) return [];
  const physical = parts.filter((p) => !p.visibilityFlags.excludeFromBuild);
  const minX = Math.min(
    ...physical.map(
      (p) => p.localTransformMm.xMm - p.worldBoxDimsMm.widthMm / 2,
    ),
  );
  const minY = Math.min(
    ...physical.map(
      (p) => p.localTransformMm.yMm - p.worldBoxDimsMm.heightMm / 2,
    ),
  );
  const minZ = Math.min(
    ...physical.map(
      (p) => p.localTransformMm.zMm - p.worldBoxDimsMm.depthMm / 2,
    ),
  );
  const { widthMm: w, heightMm: h, depthMm: d } = part.worldBoxDimsMm,
    t = part.localTransformMm;
  const left = loc.start + t.xMm - minX - w / 2,
    bottom = loc.bottom + t.yMm - minY - h / 2,
    rear = (loc.setback ?? 0) + t.zMm - minZ - d / 2;
  const cuts: FaceFeatureOp[] = [];
  const occupied: { x: number; y: number; r: number; b: number }[] = [];
  for (const u of room.utilities) {
    if (!u.end && u.wall !== loc.wall) continue;
    const span = pipeSpan(room, u, loc.wall);
    if (
      span &&
      !hitsBox(span, [left, bottom, rear], [left + w, bottom + h, rear + d])
    )
      continue;
    const path = span ? pipeOpening(span, left, bottom, rear, d) : undefined;
    let x = round(u.x - u.gap - left),
      y = round(u.y - u.gap - bottom),
      a = round(u.w + 2 * u.gap),
      b = round(u.h + 2 * u.gap);
    if (path) {
      if (path.vertices) {
        const xs = path.vertices.map((p) => p.xMm),
          ys = path.vertices.map((p) => p.yMm);
        x = Math.min(...xs);
        y = Math.min(...ys);
        a = Math.max(...xs) - x;
        b = Math.max(...ys) - y;
      } else {
        a = b = Math.ceil(path.radius * 2000) / 1000;
        x = path.x - a / 2;
        y = path.y - b / 2;
      }
    }
    if (
      !path &&
      (x >= w ||
        y >= h ||
        x + a <= 0 ||
        y + b <= 0 ||
        u.z - u.gap >= rear + d ||
        u.z + u.d + u.gap <= rear)
    )
      continue;
    const fail = (msg: string) =>
      issues.push({
        code: "PART_COLLISION",
        severity: "BLOCKED",
        message: utilityLabels[u.kind] + " · " + part.label + " · " + msg,
        anchor: { partId, field: "utilities" },
      });
    if (
      !u.cut ||
      part.semanticRole !== "BACK" ||
      u.kind === "boiler" ||
      qty !== 1 ||
      part.locked ||
      t.rotXDeg ||
      t.rotYDeg ||
      t.rotZDeg ||
      other.length ||
      part.metadata?.roomOutline ||
      part.metadata?.doorBend
    ) {
      fail("تداخل تأسیسات را رفع کن یا بازشوی مجاز پشت‌بند را تأیید کن.");
      continue;
    }
    if (
      Math.min(x, y, w - x - a, h - y - b) <= 0 ||
      Math.min(a, b) <= (cutter ?? 0) ||
      (path &&
        (!Number.isFinite(x + y + a + b) ||
          path.radius * 2 <= Math.max(0.1, cutter ?? 0))) ||
      occupied.some((o) => x < o.r && x + a > o.x && y < o.b && y + b > o.y)
    ) {
      fail("بازشو به لبه، ابزار یا برش دیگر می‌رسد.");
      continue;
    }
    occupied.push({ x, y, r: x + a, b: y + b });
    const id = "utility-" + u.id;
    if (path?.vertices)
      cuts.push({
        kind: "CUSTOM_POLYGON",
        id,
        vertices: path.vertices,
        face: "FRONT",
        through: true,
      });
    else if (u.round)
      cuts.push({
        kind: "CIRCULAR_HOLE",
        id,
        refEdgeX: "LEFT",
        refEdgeY: "BOTTOM",
        xMm: round(x + a / 2),
        yMm: round(y + b / 2),
        diameterMm: a,
        through: true,
        face: "FRONT",
        purpose: "PIPE",
      });
    else {
      const r = (cutter ?? 0) / 2;
      const vertices: { xMm: number; yMm: number }[] = [];
      for (const [i, [cx, cy]] of (
        [
          [x + a - r, y + r],
          [x + a - r, y + b - r],
          [x + r, y + b - r],
          [x + r, y + r],
        ] as const
      ).entries()) {
        const n = r
          ? Math.max(4, Math.ceil((Math.PI / 2) * Math.sqrt(r / 0.32)))
          : 0;
        for (let k = 0; k <= n; k++) {
          const theta = ((i - 1 + k / (n || 1)) * Math.PI) / 2;
          vertices.push({
            xMm: round(cx + r * Math.cos(theta)),
            yMm: round(cy + r * Math.sin(theta)),
          });
        }
      }
      cuts.push({
        kind: "CUSTOM_POLYGON",
        id,
        vertices,
        face: "FRONT",
        through: true,
      });
    }
  }
  if (!cuts.length) return [];
  const solved = solveFaceFeatures({
    partId,
    panelWidthMm: w,
    panelHeightMm: h,
    panelThicknessMm: part.effectiveThicknessMm,
    features: cuts,
    toolDiameterMm: cutter,
  });
  issues.push(...solved.issues);
  return solved.cncOps.map((op) => ({
    ...op,
    utility: true,
    ...(op.type === "CIRCULAR_HOLE"
      ? { hardware: "fitting", fittingName: "تأسیسات" }
      : {}),
  }));
}
export function applyRoutes(
  row: string,
  items: CanonicalBomItem[],
  prod: StudioProduction | undefined,
  issues: DfmIssue[],
) {
  for (const custom of prod?.routes ?? []) {
    if (custom.row !== row) continue;
    const matched = items.filter(
      (b) => b.partId.split("/").slice(2).join("/") === custom.part,
    );
    if (!matched.length) continue;
    const item = matched[0]!;
    const required = item.route.stations;
    if (
      matched.length !== 1 ||
      required.some((s) => !custom.steps.includes(s)) ||
      new Set(custom.steps).size !== custom.steps.length
    ) {
      issues.push({
        code: "INVALID_DIMENSIONS",
        severity: "BLOCKED",
        message:
          item.partName +
          " · مراحل الزامی تولید تغییر کرده‌اند. مسیر را بازبینی کن.",
        anchor: { partId: item.partId, field: "route" },
      });
      continue;
    }
    const result = sequenceProductionRoute({
      partId: item.partId,
      profile: item.route.profile,
      stations: custom.steps,
      preserveExplicitOrder: true,
      requiresCnc: item.requiresCnc || undefined,
      hasMiter: item.hasMiter45,
    });
    issues.push(...result.issues);
    item.route = result.route;
  }
}
