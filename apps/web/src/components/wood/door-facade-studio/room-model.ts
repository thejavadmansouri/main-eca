import { fitsForm } from "./room-inscribe";
import {
  serviceBounds,
  resolveCabinetCalcSettings,
  compoundDoor,
  PRESS_REVIEW,
  developDoor,
  type RoomCorner,
  type DoorCurve,
  cornerContour,
  compileStudioDraftToOrderPlan,
  buildParametricFurnitureAssembly,
  parametricFurnitureConfigSchema,
  studioRoomPlanSchema,
  type StudioDraft,
  type StudioRoomPlan,
  type StudioRow,
  type ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { createRowId } from "./shorthand-parser";

export type Room = StudioRoomPlan;
export type Place = Room["placements"][number];
export type Opening = Room["openings"][number];
export type Point = Room["points"][number];
export const kinds = {
  base: "زمینی",
  upper: "دیواری",
  tower: "قدی",
  drawers: "کشو",
  shelf: "شلف",
  sink: "سینک",
  hob: "اجاق",
  island: "جزیره",
  corner: "کنج L",
  diagonal: "مورب",
  cafe: "کافی‌بار",
};
export type Kind = keyof typeof kinds;
export function rectangle(w = 4000, d = 3000, height = 2800): Room {
  return {
    height,
    points: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: d },
      { x: 0, y: d },
    ],
    placements: [],
    openings: [],
  };
}
export function walls(room: Room) {
  return room.points.map((p, i) => {
    const end = room.points[(i + 1) % room.points.length]!;
    const dx = end.x - p.x,
      dy = end.y - p.y,
      len = Math.hypot(dx, dy);
    return {
      name: room.wallSettings?.[i]?.name ?? "",
      height: room.wallSettings?.[i]?.height ?? room.height,
      thickness: room.wallSettings?.[i]?.thickness ?? 50,
      p,
      end,
      len,
      angle: Math.atan2(dy, dx),
      at: (s: number, t = 0) => ({
        x: p.x + (dx * s - dy * t) / len,
        y: p.y + (dy * s + dx * t) / len,
      }),
    };
  });
}
export function area(room: Room) {
  return (
    walls(room).reduce((n, { p, end }) => n + p.x * end.y - p.y * end.x, 0) / 2
  );
}
function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function cuts(a: Point, b: Point, c: Point, d: Point) {
  // Classify each signed distance separately. Multiplication amplifies
  // round-off at a point that lies flush on a long oblique wall.
  function opposite(p: Point, q: Point, r: Point, s: Point) {
    const tol = 1e-7 * Math.hypot(q.x - p.x, q.y - p.y);
    const x = cross(p, q, r),
      y = cross(p, q, s);
    return (x < -tol && y > tol) || (y < -tol && x > tol);
  }
  return opposite(a, b, c, d) && opposite(c, d, a, b);
}
function inside(room: Room, p: Point) {
  let yes = false;
  for (const { p: a, end: b } of walls(room)) {
    if (
      Math.abs(cross(a, b, p)) < 0.001 &&
      (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) < 0.001
    )
      return true;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      yes = !yes;
  }
  return yes;
}
function intersects(a: Point[], b: Point[]) {
  // Split a concave L across its reentrant corner before the convex SAT tests.
  function convex(p: Point[]) {
    if (p.length !== 6) return [p];
    const k = p.findIndex(
      (q, i) => cross(p[(i + 5) % 6]!, q, p[(i + 1) % 6]!) > 0,
    );
    if (k < 0) return [p];
    const q = [...p.slice(k), ...p.slice(0, k)];
    return [q.slice(0, 4), [...q.slice(3), q[0]!]];
  }
  return convex(a).some((x) => convex(b).some((y) => sat(x, y)));
}
function sat(a: Point[], b: Point[]) {
  return [a, b].every((poly) =>
    poly.every((p, i) => {
      const q = poly[(i + 1) % poly.length]!;
      const project = (r: Point) => cross(p, q, r);
      const v = a.map(project),
        w = b.map(project);
      return (
        Math.min(Math.max(...v), Math.max(...w)) -
          Math.max(Math.min(...v), Math.min(...w)) >
        0.001
      );
    }),
  );
}
export function unitDims(row: StudioRow) {
  const config = parametricFurnitureConfigSchema.safeParse(
    row.spec.furnitureConfig,
  ).data;
  if (config)
    return {
      width: config.totalLengthMm,
      height: config.totalHeightMm,
      depth: config.totalDepthMm,
    };
  const dims = (row.spec as unknown as ParametricAssemblySpec).overallDimsMm;
  return { width: dims.lengthMm, height: dims.heightMm, depth: dims.depthMm };
}
export function fixtures(room: Room, rows: StudioRow[]) {
  const edges = walls(room);
  return [
    ...room.openings.map((o) => ({
      ...o,
      bottom: o.sill,
      label: { door: "در", window: "پنجره", column: "ستون" }[o.kind],
      row: undefined,
    })),
    ...room.placements.flatMap((u) => {
      const row = rows.find((r) => r.studioRowId === u.rowId);
      if (!row?.spec.overallDimsMm) return [];
      return [
        {
          ...u,
          ...unitDims(row),
          id: u.rowId,
          label: row.label || "یونیت",
          row,
          kind: "unit" as const,
        },
      ];
    }),
  ].map((f) => {
    const edge = edges[f.wall];
    let projection = 0;
    if (f.row)
      for (const p of (f.row.spec as unknown as ParametricAssemblySpec).parts ??
        []) {
        if (!p.metadata?.doorBend) continue;
        try {
          projection = Math.max(
            projection,
            (p.metadata.doorBend as { crossRise?: number }).crossRise !==
              undefined
              ? compoundDoor(
                  p.dimsMm.widthMm,
                  p.dimsMm.heightMm,
                  p.dimsMm.thicknessMm,
                  p.metadata.doorBend,
                ).projectionMm
              : developDoor(
                  p.dimsMm.widthMm,
                  p.dimsMm.thicknessMm,
                  p.metadata.doorBend,
                ).projectionMm,
          );
        } catch {
          /* Invalid imported bends are blocked by DFM */
        }
      }
    const s = f.start,
      r = s + f.width,
      d = Math.max(1, f.depth + projection);
    if (edge && f.kind === "door") {
      const hinge = f.reverse ? r : s;
      const poly = [
        edge.at(hinge),
        ...Array.from({ length: 37 }, (_, i) => {
          const a = (i * Math.PI) / 72;
          return edge.at(
            hinge + (f.reverse ? -1 : 1) * f.width * Math.cos(a),
            f.width * Math.sin(a),
          );
        }),
      ];
      return { ...f, poly };
    }
    const gap = f.kind === "unit" ? (f.setback ?? 0) : 0;
    const c = f.row && formOf(f.row)?.corner;
    if (c && edge) {
      const p = cornerContour(f.width, d, c.returnMm, c.runMm, c).map((q) =>
        edge.at(s + q.xMm, gap + d - q.yMm),
      );
      return { ...f, poly: p };
    }
    return {
      ...f,
      poly: edge
        ? [
            edge.at(s, gap),
            edge.at(r, gap),
            edge.at(r, d + gap),
            edge.at(s, d + gap),
          ]
        : [],
    };
  });
}
export type Fixture = ReturnType<typeof fixtures>[number];
export function roomProblem(room: Room, rows: StudioRow[]): string | undefined {
  const service = serviceBounds(room);
  if (service) return service;
  const edges = walls(room);
  if (room.wallSettings && room.wallSettings.length !== edges.length)
    return "تعداد مشخصات دیوارها با پلان هماهنگ نیست.";
  if (edges.some((e) => e.height > room.height))
    return "ارتفاع دیوار از سقف بیشتر است.";
  if (
    edges.some(
      (e, i) =>
        Math.cos(e.angle - edges[(i + 1) % edges.length]!.angle) < -1 + 1e-12,
    )
  )
    return "دو ضلع روی هم برگشته‌اند.";
  if (edges.some((e) => e.len < 100 || e.len > 50000) || area(room) <= 0)
    return "دیوارها را ساعت‌گرد و با طول ۱۰۰ تا ۵۰۰۰۰ میلی‌متر رسم کن.";
  for (const [i, a] of edges.entries()) {
    for (const [j, b] of edges.entries()) {
      if (
        i === j ||
        j === (i + 1) % edges.length ||
        i === (j + 1) % edges.length
      )
        continue;
      if (
        cuts(a.p, a.end, b.p, b.end) ||
        (Math.abs(cross(a.p, a.end, b.p)) < 0.001 &&
          (b.p.x - a.p.x) * (b.p.x - a.end.x) +
            (b.p.y - a.p.y) * (b.p.y - a.end.y) <=
            0)
      )
        return "دیوارها با هم تقاطع دارند.";
    }
  }
  const items = fixtures(room, rows);
  if (items.length !== room.openings.length + room.placements.length)
    return "یونیت متصل به پلان پیدا نشد.";
  if (new Set(items.map((i) => i.id)).size !== items.length)
    return "شناسهٔ تکراری در پلان";
  for (const [i, f] of items.entries()) {
    const edge = edges[f.wall];
    if (f.kind === "unit" && f.fit) {
      try {
        if (
          !edge ||
          f.fit.loops.some((l) =>
            l.some(
              ([x, y]) =>
                x < 0 || x > edge.len + 1e-6 || y < 0 || y > edge.height,
            ),
          ) ||
          !fitsForm(
            f.fit.loops,
            f.start,
            f.bottom,
            f.width,
            f.height,
            f.fit.gap,
          )
        )
          return "یونیت از مرز فرم بیرون می‌زند. جای‌گذاری را اصلاح یا مرز را آزاد کن.";
      } catch {
        return "مرز فرم معتبر نیست.";
      }
    }
    if (f.kind === "column" && f.depth <= 0) return "عمق ستون باید مثبت باشد.";
    if (
      !edge ||
      f.start < 0 ||
      f.start + f.width > edge.len + 0.001 ||
      f.height + f.bottom >
        (f.kind === "unit" && f.setback ? room.height : edge.height) ||
      f.bottom < 0
    )
      return f.label + " از محدودهٔ دیوار خارج است.";
    if (
      f.poly.some(
        (p, j) =>
          !inside(room, p) ||
          edges.some((e) =>
            cuts(p, f.poly[(j + 1) % f.poly.length]!, e.p, e.end),
          ),
      )
    )
      return f.label + " از پلان بیرون می‌زند.";
    for (const other of items.slice(0, i)) {
      if (
        f.bottom >= other.bottom + other.height ||
        other.bottom >= f.bottom + f.height
      )
        continue;
      if (intersects(f.poly, other.poly))
        return (
          "تداخل " +
          f.label +
          " با " +
          other.label +
          " در دیوار " +
          (f.wall + 1)
        );
    }
  }
}
export function checkedRoom(room: Room, rows: StudioRow[]) {
  const parsed = studioRoomPlanSchema.safeParse(room);
  if (!parsed.success)
    throw Error("اندازه و موقعیت را بررسی کن. مقدار منفی یا خالی مجاز نیست.");
  const error = roomProblem(parsed.data, rows);
  if (error) throw Error(error);
  return parsed.data;
}
export const fronts = {
  DOOR: "در ساده",
  GLASS_DOOR: "در شیشه‌خور",
  OPEN: "بدون در",
  DRAWERS: "کشو",
};
export const backs = {
  INSET: "داخل بدنه",
  NONE: "بدون پشت",
  FULL_OVERLAY: "روکار",
  GROOVED: "شیاردار",
  DECORATIVE: "دکوراتیو",
};
export const curves = {
  FLAT: "صاف",
  ARCH: "هلال دایره‌ای",
  ELLIPSE: "بیضی",
  SCOOP: "هلال معکوس",
  ROUND: "گوشه‌های گرد",
};
export const cafeDefaults = () => ({
  stack: 760,
  upper: 1450,
  rise: 180,
  style: "SCOOP" as "SCOOP" | "ROUND" | "ELLIPSE",
  rack: true,
  rackWidth: 360,
  rackDepth: 240,
});
export type Bay = {
  cafe?: ReturnType<typeof cafeDefaults>;
  drawerCurves?: Record<string, DoorCurve>;
  curve: keyof typeof curves;
  rise: number;
  id: string;
  front: keyof typeof fronts;
  weight: number;
  shelves: number;
  leaves: number;
  drawers: number;
  drawerGap: number;
  drawerEdge: number;
  frame: number;
  outer: number;
  gap: number;
  from: number;
  to: number;
};
export function newBay(
  id: string,
  front: Bay["front"] = "DOOR",
  shelves = 1,
  leaves = 1,
): Bay {
  return {
    id,
    curve: "FLAT",
    rise: 100,
    front,
    weight: 1,
    shelves,
    leaves,
    drawers: 3,
    drawerGap: 3,
    drawerEdge: 2,
    frame: 60,
    outer: 2,
    gap: 2,
    from: 0,
    to: 0,
  };
}
export function defaults(kind: Kind) {
  const corner: RoomCorner | undefined =
    kind === "corner" || kind === "diagonal"
      ? {
          style: kind === "corner" ? "L" : "DIAGONAL",
          mirror: false,
          returnMm: 560,
          runMm: 560,
        }
      : undefined;
  const upper = kind === "upper" || kind === "shelf",
    tower = kind === "tower" || kind === "cafe";
  return {
    kind,
    corner,
    width: {
      corner: 1000,
      diagonal: 1000,
      cafe: 1200,
      base: 800,
      upper: 800,
      tower: 600,
      drawers: 500,
      shelf: 600,
      sink: 900,
      hob: 900,
      island: 1600,
    }[kind],
    height: upper ? 700 : tower ? 2200 : kind === "island" ? 900 : 840,
    depth: corner ? 1000 : upper ? 320 : kind === "island" ? 900 : 590,
    bottom: upper ? 1500 : 0,
    plinth: upper || corner ? 0 : 80,
    bays:
      kind === "cafe"
        ? [
            {
              ...newBay("base", "DRAWERS", 0),
              drawers: 4,
              cafe: cafeDefaults(),
            },
          ]
        : corner
          ? [newBay("base", "DOOR", 1, corner.style === "L" ? 2 : 1)]
          : kind === "island"
            ? [newBay("base", "DOOR", 1, 2), newBay("side", "DRAWERS", 0)]
            : [
                newBay(
                  "base",
                  kind === "shelf"
                    ? "OPEN"
                    : kind === "drawers"
                      ? "DRAWERS"
                      : "DOOR",
                  kind === "shelf"
                    ? 2
                    : kind === "tower"
                      ? 4
                      : kind === "base" || kind === "upper"
                        ? 1
                        : 0,
                  2,
                ),
              ],
    back: (corner ? "NONE" : "INSET") as keyof typeof backs,
    top: !upper && !tower && !corner,
    radius: 0,
    cutWidth: kind === "sink" ? 760 : 560,
    cutDepth: kind === "sink" ? 440 : 480,
  };
}
export type UnitForm = ReturnType<typeof defaults>;
export function roomUnit(
  form: UnitForm,
  draft: StudioDraft,
  previous?: StudioRow,
): StudioRow {
  const { kind, width, height, depth, plinth, bays, cutWidth, cutDepth, top } =
    form;
  const old = previous?.spec as ParametricAssemblySpec | undefined;
  const cfg = old
    ? parametricFurnitureConfigSchema.parse(old.furnitureConfig)
    : undefined;
  const calc = draft.projectSettings?.cabinetCalc
    ? resolveCabinetCalcSettings(draft.workshopStandards, draft.projectSettings)
    : draft.workshopStandards?.cabinetCalc;
  const profile = draft.workshopStandards?.roomCalibration;
  const t =
    profile?.sheet ??
    cfg?.boardThicknessMm ??
    draft.projectDefaults.thicknessMm ??
    16;
  const pocket = kind === "sink" || kind === "hob";
  const clear = height - plinth - 2 * t;
  if (
    top &&
    (!Number.isFinite(form.radius) ||
      form.radius < 0 ||
      form.radius > Math.min(width, depth) / 2)
  )
    throw Error("شعاع گوشهٔ صفحه را بررسی کن.");
  const total = bays.reduce((sum, b) => sum + b.weight, 0);
  if (
    ![width, height, depth, plinth].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    clear < 100 ||
    depth < 150 ||
    !bays.length ||
    new Set(bays.map((b) => b.id)).size !== bays.length
  )
    throw Error("ابعاد و تقسیم‌بندی یونیت را بررسی کن.");
  const zones = bays.map((b) => {
    if (
      b.curve !== "FLAT" &&
      b.front === "DOOR" &&
      (!Number.isFinite(b.rise) || b.rise <= 0)
    )
      throw Error("خیز هلال را وارد کن.");
    const zone = cfg?.zones.find((z) => z.id === b.id);
    const drawers = b.front === "DRAWERS" ? b.drawers : 0;
    const shelves = drawers ? 0 : b.shelves;
    const door = b.front === "DOOR" || b.front === "GLASS_DOOR";
    const frame = calc?.doors.frameRailWidthMm ?? b.frame;
    const gap = profile?.doorMiddle ?? calc?.doors.widthGapMm ?? b.gap,
      outer = profile?.doorSide ?? (calc ? gap / 2 : b.outer);
    const span = ((width - (bays.length + 1) * t) * b.weight) / total;
    const leaf = (span - 2 * outer - (b.leaves - 1) * gap) / b.leaves;
    const slot = (clear + t) / (shelves + 1);
    const drawerEdge =
      profile?.drawerEdge ?? (calc ? calc.doors.widthGapMm / 2 : b.drawerEdge);
    const drawerGap = profile?.drawerGap ?? b.drawerGap;
    if (
      drawers &&
      (![drawerEdge, drawerGap].every((n) => Number.isFinite(n) && n >= 0) ||
        span - 2 * drawerEdge < 80 ||
        clear - (drawers + 1) * drawerGap < drawers * 100)
    )
      throw Error("لقی کشو، عرض یا ارتفاع مفید پیشانی را بررسی کن.");
    const frontClear =
      ((b.to || shelves + 1) - b.from) * slot -
      t -
      (profile
        ? 2 * profile.doorVertical
        : (calc?.doors.baseHeightGapMm ?? 2 * outer)) -
      (calc?.doors.golaEnabled ? calc.doors.golaTopDeductionMm : 0);
    if (
      ![b.weight, outer, gap, frame].every(
        (n) => Number.isFinite(n) && n >= 0,
      ) ||
      b.weight <= 0 ||
      frame <= 0 ||
      span < 120 ||
      ![drawers, b.leaves, shelves, b.from, b.to].every(Number.isInteger) ||
      b.leaves < 1 ||
      b.leaves > 4 ||
      shelves < 0 ||
      shelves > 8 ||
      (b.front === "DRAWERS" &&
        (drawers < 1 ||
          drawers > 6 ||
          depth < 280 ||
          clear < drawers * 100 + 3)) ||
      slot < t + 40 ||
      (door &&
        (b.from < 0 ||
          b.from > shelves ||
          b.to > shelves ||
          (b.to !== 0 && b.to <= b.from) ||
          leaf < 80 ||
          frontClear < 60))
    )
      throw Error("ابعاد دهانه، تعداد طبقات و محدودهٔ نما را بررسی کن.");
    if (b.front === "GLASS_DOOR" && Math.min(leaf, frontClear) < frame * 2 + 22)
      throw Error("برای این عرض قاب، فضای شیشه کافی نیست.");
    const key = (n: number) =>
      "shelf-bay-" + b.id + "-" + (zone?.boardShelfSlots?.[n - 1] ?? n);
    const front = b.front === "DRAWERS" ? ("OPEN" as const) : b.front;
    const doorCurve: DoorCurve | undefined =
      b.curve !== "FLAT" && b.front === "DOOR"
        ? { kind: b.curve, riseMm: b.rise }
        : undefined;
    return {
      ...zone,
      roomCutStepMm:
        zone &&
        !profile &&
        !zone.roomCutStepMm &&
        width === cfg?.totalLengthMm &&
        height === cfg?.totalHeightMm
          ? undefined
          : (0.1 as const),
      roomCafe: drawers ? b.cafe : undefined,
      drawerCurves:
        drawers && b.drawerCurves
          ? Object.fromEntries(
              Object.entries(b.drawerCurves).filter(([key]) => +key <= drawers),
            )
          : undefined,
      drawerGapMm: drawers ? drawerGap : undefined,
      drawerSideGapMm: drawers ? drawerEdge : undefined,
      doorCurve,
      id: b.id,
      kind: drawers
        ? ("DRAWER_STACK" as const)
        : door
          ? ("CABINET" as const)
          : ("OPEN" as const),
      front,
      weight: b.weight,
      drawerCount: drawers,
      leafCount: b.leaves,
      boardShelfCount: shelves,
      frameWidthMm: frame,
      doorOuterGapMm: outer,
      doorCenterGapMm: gap,
      boardDoorOpening:
        door && (b.from || b.to)
          ? {
              below: b.from ? key(b.from) : undefined,
              above: b.to ? key(b.to) : undefined,
            }
          : undefined,
    };
  });
  if (pocket && (bays.length !== 1 || bays[0]!.front === "DRAWERS"))
    throw Error("در محل برش سینک و اجاق، جداکننده یا کشو قرار نده.");
  if (
    pocket &&
    (form.radius > Math.min(width - cutWidth, depth - cutDepth) / 2 ||
      !top ||
      ![cutWidth, cutDepth].every(Number.isFinite) ||
      cutWidth <= 0 ||
      cutDepth <= 0 ||
      cutWidth > width - 2 * t ||
      cutDepth > depth - 60)
  )
    throw Error("ابعاد برش را با فضای داخل بدنه و صفحه تطبیق بده.");
  const materialId = cfg?.materialId ?? draft.projectDefaults.materialId;
  const materialType = cfg?.materialType ?? draft.projectDefaults.materialType;
  const name = kinds[kind];
  const built = buildParametricFurnitureAssembly(
    {
      ...cfg,
      roomCorner: form.corner,
      subKind: kind === "island" ? "ISLAND" : "DECOR",
      boardUnits: true,
      roomCalibration: profile,
      partName: name,
      totalLengthMm: width,
      totalDepthMm: depth,
      totalHeightMm: height,
      lowerHeightMm: height - plinth - (top ? t : 0),
      plinthHeightMm: plinth,
      boardThicknessMm: t,
      materialId,
      materialType,
      leftWall: profile
        ? { ...cfg?.leftWall, thicknessMm: t }
        : (cfg?.leftWall ?? { thicknessMm: t }),
      rightWall: profile
        ? { ...cfg?.rightWall, thicknessMm: t }
        : (cfg?.rightWall ?? { thicknessMm: t }),
      topStyle: profile
        ? { ...cfg?.topStyle, thicknessMm: t }
        : (cfg?.topStyle ?? { thicknessMm: t }),
      includeTop: !top,
      back: {
        thicknessMm: t,
        ...cfg?.back,
        ...(profile ? { thicknessMm: profile.back } : {}),
        mode: form.back,
      },
      countertop: top
        ? {
            ...cfg?.countertop,
            enabled: true,
            thicknessMm: t,
            materialId,
            materialType,
            overhangFrontMm: 30,
            overhangBackMm: kind === "island" ? 240 : 0,
            cornerRadiusMm: form.radius,
            cutouts: pocket
              ? [
                  {
                    id: "opening",
                    purpose: kind === "sink" ? "SINK" : "HOB",
                    widthMm: cutWidth,
                    heightMm: cutDepth,
                    xMm: (width - cutWidth) / 2,
                    yMm: (depth - cutDepth) / 2,
                    cornerRadiusMm: 10,
                  },
                ]
              : [],
          }
        : undefined,
      zones,
    },
    old,
    calc,
  );
  if (profile)
    for (const p of built.spec.parts) {
      const product = p.metadata?.roomProduct as
        | { category?: string; min?: number; max?: number; code?: string }
        | undefined;
      if (
        product?.category === "cup" &&
        (p.dimsMm.thicknessMm < (product.min ?? 0) ||
          p.dimsMm.thicknessMm > (product.max ?? Infinity))
      )
        throw Error("ضخامت در با لولای " + product.code + " سازگار نیست.");
    }
  if (built.spec.overrideConflicts?.length)
    throw Error("ابتدا تداخل ویرایش دستی قطعات را در بخش پیشرفته بررسی کن.");
  const blocked = built.solved.issues.find((i) => i.severity === "BLOCKED");
  if (blocked) throw Error(blocked.message);
  const result: StudioRow = {
    ...previous,
    studioRowId: previous?.studioRowId ?? createRowId("room-unit"),
    label: previous?.label ?? name,
    quantity: previous?.quantity ?? 1,
    kind: "PARAMETRIC_ASSEMBLY",
    spec: { ...built.spec },
  };
  if (
    profile ||
    built.spec.parts.some(
      (p) =>
        p.metadata?.boardOffsets ||
        p.metadata?.roomMotion ||
        p.metadata?.doorBend ||
        p.metadata?.roomProduct ||
        p.metadata?.roomOutline ||
        p.metadata?.roomFittings ||
        p.metadata?.boardDrilling,
    )
  ) {
    const check = compileStudioDraftToOrderPlan(
      { ...draft, rows: [result] },
      { orderId: draft.orderId ?? "room" },
    );
    const problem = check.dfm.issues.find(
      (i) =>
        i.severity === "BLOCKED" &&
        i.message !== PRESS_REVIEW &&
        i.anchor.field !== "utilities" &&
        i.anchor.field !== "route",
    );
    if (problem) throw Error(problem.message);
  }
  return result;
}
export function formOf(row: StudioRow): UnitForm | undefined {
  const parsed = parametricFurnitureConfigSchema.safeParse(
    row.spec.furnitureConfig,
  );
  if (!parsed.success) return;
  const cfg = parsed.data,
    z = cfg.zones[0],
    cut = cfg.countertop?.cutouts[0];
  const kind = (Object.keys(kinds) as Kind[]).find(
    (k) => kinds[k] === cfg.partName,
  );
  if (
    !kind ||
    !cfg.boardUnits ||
    (kind === "island" && cfg.subKind !== "ISLAND") ||
    !z ||
    z.id !== "base" ||
    cfg.zones.some(
      (b) =>
        b.side !== "FRONT" ||
        b.widthMode !== "FLEX" ||
        b.startXMm !== undefined ||
        b.bottomElevationMm !== undefined ||
        b.heightMm !== undefined ||
        b.drawerHeightsMm?.length,
    ) ||
    (cfg.countertop?.cutouts.length ?? 0) >
      (kind === "sink" || kind === "hob" ? 1 : 0)
  )
    return;
  const bays = cfg.zones.map((b): Bay => {
    const slot = (key?: string) => {
      if (!key) return 0;
      const n = Number(key.split("-").at(-1));
      return b.boardShelfSlots ? b.boardShelfSlots.indexOf(n) + 1 : n;
    };
    return {
      id: b.id,
      cafe: b.roomCafe,
      drawerCurves: b.drawerCurves,
      curve: b.doorCurve?.kind ?? "FLAT",
      rise: b.doorCurve?.riseMm ?? 100,
      front: b.drawerCount ? "DRAWERS" : b.front,
      weight: b.weight,
      shelves: b.boardShelfCount ?? 0,
      leaves: b.leafCount,
      drawers: b.drawerCount || 3,
      drawerGap: b.drawerGapMm ?? 3,
      drawerEdge: b.drawerSideGapMm ?? 2,
      frame: b.frameWidthMm,
      outer: b.doorOuterGapMm,
      gap: b.doorCenterGapMm,
      from: slot(b.boardDoorOpening?.below),
      to: slot(b.boardDoorOpening?.above),
    };
  });
  return {
    ...defaults(kind),
    corner: cfg.roomCorner,
    ...unitDims(row),
    plinth: cfg.plinthHeightMm,
    back: cfg.back.mode,
    bays,
    top: !!cfg.countertop?.enabled,
    radius: cfg.countertop?.cornerRadiusMm ?? 0,
    cutWidth: cut?.widthMm ?? 0,
    cutDepth: cut?.heightMm ?? 0,
  };
}
