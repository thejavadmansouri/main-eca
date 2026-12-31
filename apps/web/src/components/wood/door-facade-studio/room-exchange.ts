import { stockFace } from "./room-stock";
import { cutTable, csv } from "./room-output";
import { assemblyOf } from "./board-furniture";
import { surfaceStl } from "./room-surface";
import {
  positionFitting,
  fittingSchema,
  compoundDoor,
  type DoorBend,
  type BendSheet,
  type StudioDraft,
  validPanelOutline,
} from "@warehouse-os/wood-engine";
import type { StudioRawPartItem } from "@/lib/studio-nesting-adapter";

// R12 face drawings in finished millimetres. Never infer a missing CNC path from a bounding box.
export function faceDrawing(p: StudioRawPartItem) {
  const { widthMm: w, heightMm: h } = p.cutDatum ? p.cutDims : p.finishedDims;
  const ops = stockFace(p).cncOps ?? [];
  if (
    ![w, h, p.thicknessMm].every((n) => Number.isFinite(n) && n > 0) ||
    ((p.requiresCnc || p.isCnc) && !ops.length)
  )
    return;
  if (
    ops.some(
      (op) =>
        ![
          "AXIS_BORE",
          "CIRCULAR_HOLE",
          "PANEL_OUTLINE",
          "CUSTOM_POLYGON",
          "WINDOW_OPENING",
          "RECT_CUTOUT",
        ].includes(String(op.type)),
    )
  )
    return;
  const outer = ops.filter((op) => op.type === "PANEL_OUTLINE");
  if (
    outer.length > 1 ||
    outer.some(
      (op) =>
        !op.through ||
        op.face !== "FRONT" ||
        !validPanelOutline(op.vertices, w, h),
    )
  )
    return;
  const records: (number | string)[] = [
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$ACADVER",
    1,
    "AC1009",
    9,
    "$INSUNITS",
    70,
    4,
    0,
    "ENDSEC",
    0,
    "SECTION",
    2,
    "ENTITIES",
  ];
  function loop(layer: string, points: { xMm: number; yMm: number }[]) {
    records.push(0, "POLYLINE", 8, layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1);
    for (const v of points)
      records.push(
        0,
        "VERTEX",
        8,
        layer,
        10,
        +v.xMm.toFixed(6),
        20,
        +v.yMm.toFixed(6),
        30,
        0,
      );
    records.push(0, "SEQEND", 8, layer);
  }
  for (const op of ops) {
    if (op.type === "AXIS_BORE") {
      const v = [
        op.centerXMm,
        op.centerYMm,
        op.entryZMm,
        op.endXMm,
        op.endYMm,
        op.endZMm,
        op.axisI,
        op.axisJ,
        op.axisK,
        op.axialLengthMm,
        op.diameterMm,
      ].map(Number);
      if (!v.every(Number.isFinite) || !op.reviewOnly) return;
      records.push(
        0,
        "LINE",
        8,
        "REFERENCE_AXIS_ONLY",
        10,
        v[0]!,
        20,
        v[1]!,
        30,
        v[2]!,
        11,
        v[3]!,
        21,
        v[4]!,
        31,
        v[5]!,
      );
      continue;
    }
    if (
      typeof op.through !== "boolean" ||
      typeof op.depthMm !== "number" ||
      !Number.isFinite(op.depthMm) ||
      op.depthMm <= 0 ||
      (op.through
        ? op.depthMm !== p.thicknessMm
        : op.depthMm >= p.thicknessMm) ||
      !["FRONT", "BACK"].includes(String(op.face))
    )
      return;
    const suffix =
      String(op.face) +
      "_" +
      (op.through ? "THROUGH" : "BLIND") +
      "_" +
      String(op.depthMm).replace(".", "_") +
      "MM";
    if (op.type === "CIRCULAR_HOLE") {
      const x = Number(op.centerXMm),
        y = Number(op.centerYMm),
        r = Number(op.diameterMm) / 2;
      if (
        ![x, y, r].every(Number.isFinite) ||
        r <= 0 ||
        Math.min(x, w - x, y, h - y) <= r
      )
        return;
      records.push(
        0,
        "CIRCLE",
        8,
        "DRILL_" + suffix,
        10,
        x,
        20,
        y,
        30,
        0,
        40,
        r,
      );
    } else if (op.type === "WINDOW_OPENING" || op.type === "RECT_CUTOUT") {
      const x = Number(op.minXMm),
        y = Number(op.minYMm),
        a = Number(op.maxXMm),
        b = Number(op.maxYMm),
        r = Number(op.cornerRadiusMm ?? 0);
      if (
        ![x, y, a, b, r].every(Number.isFinite) ||
        x <= 0 ||
        y <= 0 ||
        a >= w ||
        b >= h ||
        x >= a ||
        y >= b ||
        r < 0 ||
        2 * r > Math.min(a - x, b - y)
      )
        return;
      const points: { xMm: number; yMm: number }[] = [];
      if (r === 0)
        points.push(
          { xMm: x, yMm: y },
          { xMm: a, yMm: y },
          { xMm: a, yMm: b },
          { xMm: x, yMm: b },
        );
      else {
        const n = Math.max(
          4,
          Math.ceil((Math.PI / 2) * Math.sqrt(r / (8 * 0.05))),
        );
        for (const [i, c] of [
          [a - r, y + r],
          [a - r, b - r],
          [x + r, b - r],
          [x + r, y + r],
        ].entries()) {
          for (let j = 0; j <= n; j++) {
            const t = ((i - 1 + j / n) * Math.PI) / 2,
              px = c[0]! + r * Math.cos(t),
              py = c[1]! + r * Math.sin(t);
            if (
              !points.length ||
              Math.hypot(points.at(-1)!.xMm - px, points.at(-1)!.yMm - py) >
                1e-6
            )
              points.push({ xMm: px, yMm: py });
          }
        }
        if (
          Math.hypot(
            points[0]!.xMm - points.at(-1)!.xMm,
            points[0]!.yMm - points.at(-1)!.yMm,
          ) < 1e-6
        )
          points.pop();
      }
      loop("CUT_" + suffix, points);
    } else if (op.type === "CUSTOM_POLYGON") {
      if (
        !Array.isArray(op.vertices) ||
        op.vertices.length < 3 ||
        !op.vertices.every(
          (v) =>
            v &&
            Number.isFinite(v.xMm) &&
            Number.isFinite(v.yMm) &&
            v.xMm > 0 &&
            v.yMm > 0 &&
            v.xMm < w &&
            v.yMm < h,
        )
      )
        return;
      loop("CUT_" + suffix, op.vertices);
    }
  }
  const vertices = outer[0]?.vertices;
  loop(
    p.cutDatum ? "STOCK_OUTLINE" : "FINISHED_OUTLINE",
    validPanelOutline(vertices, w, h)
      ? vertices
      : [
          { xMm: 0, yMm: 0 },
          { xMm: w, yMm: 0 },
          { xMm: w, yMm: h },
          { xMm: 0, yMm: h },
        ],
  );
  records.push(0, "ENDSEC", 0, "EOF", "");
  return records.join("\r\n");
}

// Separate gauge for the finished section. Never nest this as a blank.
export function bendGauge(b: BendSheet) {
  const center = b.direction === "CONVEX" ? 90 : 270,
    a = center - b.sweepDeg / 2,
    z = center + b.sweepDeg / 2;
  const cy =
    b.direction === "CONVEX"
      ? -b.innerRadiusMm * Math.cos((b.sweepDeg * Math.PI) / 360)
      : b.outerRadiusMm;
  const cx = b.chordMm / 2;
  const out: (string | number)[] = [
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$ACADVER",
    1,
    "AC1009",
    0,
    "ENDSEC",
    0,
    "SECTION",
    2,
    "ENTITIES",
  ];
  for (const radius of [b.innerRadiusMm, b.outerRadiusMm])
    out.push(
      0,
      "ARC",
      8,
      "FORM_CHECK_MM",
      10,
      cx,
      20,
      cy,
      30,
      0,
      40,
      radius,
      50,
      a,
      51,
      z,
    );
  for (const angle of [a, z]) {
    const c = Math.cos((angle * Math.PI) / 180),
      s = Math.sin((angle * Math.PI) / 180);
    out.push(
      0,
      "LINE",
      8,
      "FORM_CHECK_MM",
      10,
      cx + c * b.innerRadiusMm,
      20,
      cy + s * b.innerRadiusMm,
      30,
      0,
      11,
      cx + c * b.outerRadiusMm,
      21,
      cy + s * b.outerRadiusMm,
      31,
      0,
    );
  }
  return [...out, 0, "ENDSEC", 0, "EOF", ""].join("\r\n");
}
export function faceFiles(parts: StudioRawPartItem[], draft?: StudioDraft) {
  const files: { name: string; content: string }[] = [];
  const forming = [
    "file,qty,direction,chord_mm,height_mm,thickness_mm,rise_mm,r_inside_mm,r_outside_mm,min_inside_mm,angle_deg,K,developed_mm,trim_per_end_mm,blank_mm",
  ];
  const pressed = [
    "drawing,formed_stl,qty,installed_width_mm,installed_height_mm,thickness_mm,signed_rise_x_mm,signed_rise_y_mm,mid_radius_x_mm,mid_radius_y_mm,approved_stock_width_mm,approved_stock_height_mm",
  ];
  const sources = new Map(
    draft?.rows
      .filter((r) => r.kind === "PARAMETRIC_ASSEMBLY")
      .map((r) => [
        r.studioRowId,
        new Map(assemblyOf(r).parts.map((p) => [p.partKey, p])),
      ]),
  );
  const manifest = parts.map((p, i) => {
    const content = faceDrawing(p);
    const file = content
      ? "part-" + String(i + 1).padStart(3, "0") + "-qty-" + p.quantity + ".dxf"
      : null;
    if (content && file) files.push({ name: file, content });
    const bend = p.bendDevelopment;
    const source = sources.get(p.studioRowId)?.get(p.partKey ?? "");
    const meta = source?.metadata;
    const surface = meta?.doorBend as DoorBend | undefined;
    let formed;
    if (source && surface?.crossRise !== undefined) {
      const { widthMm: w, heightMm: h } = source.dimsMm;
      const model = compoundDoor(w, h, p.thicknessMm, surface, p.materialId);
      if (
        !model.approved ||
        model.approved.width !== p.finishedDims.widthMm ||
        model.approved.height !== p.finishedDims.heightMm
      )
        throw Error("ابعاد خام با فرم قطعه منطبق نیست.");
      const stl = "formed-" + (i + 1) + "-mm.stl";
      files.push({ name: stl, content: surfaceStl(model) });
      pressed.push(
        [
          file,
          stl,
          p.quantity,
          w,
          h,
          p.thicknessMm,
          model.x.sign * model.x.rise,
          surface.crossRise,
          model.x.radius,
          model.y.radius,
          model.approved.width,
          model.approved.height,
        ].join(","),
      );
      formed = {
        stl,
        model,
        axes: "Circular mid-surface X/Y, thickness along normals. STL mm. DXF is the workshop-confirmed blank.",
      };
    }
    const gauge = bend && file ? "check-section-" + file : undefined;
    if (bend && gauge) files.push({ name: gauge, content: bendGauge(bend) });
    if (bend)
      forming.push(
        [
          file,
          p.quantity,
          bend.direction,
          bend.chordMm,
          p.finishedDims.heightMm,
          bend.thicknessMm,
          bend.rise,
          bend.innerRadiusMm,
          bend.outerRadiusMm,
          bend.minimumInsideRadius,
          bend.sweepDeg,
          bend.k,
          bend.developedMm,
          bend.trim,
          bend.blankMm,
        ].join(","),
      );
    return {
      file,
      formed,
      bend,
      gauge,
      mechanism: meta?.roomMotion,
      product: meta?.roomProduct,
      fittings: meta?.roomFittings
        ? fittingSchema
            .array()
            .parse(meta.roomFittings)
            .map((q) =>
              positionFitting(
                q,
                p.finishedDims.widthMm,
                p.finishedDims.heightMm,
              ),
            )
        : undefined,
      status: p.cncOps?.some((o) => o.type === "AXIS_BORE")
        ? "multi-axis-review"
        : file
          ? "geometry"
          : "manual-review-required",
      partId: p.partId,
      studioRowId: p.studioRowId,
      partKey: p.partKey,
      name: p.name,
      quantity: p.quantity,
      material: p.materialId,
      thicknessMm: p.thicknessMm,
      grain: p.grainDirection,
      edgeBands: p.edgeBandsMm,
      finished: p.finishedDims,
      cut: p.cutDims,
      cutOriginOnFinishedFaceMm: p.cutDatum,
      operations: stockFace(p).cncOps,
    };
  });
  const axes = manifest.flatMap((p) =>
    (p.operations ?? [])
      .filter((o) => o.type === "AXIS_BORE")
      .map((o) => [
        p.file,
        p.partId,
        p.quantity,
        o.fittingId,
        o.face,
        o.through ? "through" : "blind",
        o.diameterMm,
        o.centerXMm,
        o.centerYMm,
        o.entryZMm,
        o.endXMm,
        o.endYMm,
        o.endZMm,
        o.axisI,
        o.axisJ,
        o.axisK,
        o.axialLengthMm,
        o.tiltDeg,
        o.azimuthDeg,
      ]),
  );
  if (axes.length)
    files.push({
      name: "multi-axis-review.csv",
      content: csv([
        [
          "file",
          "part_id",
          "quantity",
          "pattern",
          "face",
          "mode",
          "diameter_mm",
          "entry_x",
          "entry_y",
          "entry_z",
          "end_x",
          "end_y",
          "end_z",
          "I",
          "J",
          "K",
          "axis_length_mm",
          "tilt_deg",
          "azimuth_deg",
        ],
        ...axes,
      ]),
    });
  if (draft) {
    files.push({
      name: "cutlist.csv",
      content: cutTable(
        parts,
        draft,
        manifest.map((m) => m.file),
      ),
    });
    const bores = manifest.flatMap((p) =>
      (p.operations ?? [])
        .filter((op) => op.type === "CIRCULAR_HOLE")
        .map((op) => [
          p.file,
          p.partId,
          p.name,
          p.quantity,
          op.fittingName ?? op.hardware,
          op.hardware === "hinge"
            ? (p.product as { code?: string } | undefined)?.code
            : op.fittingId,
          op.face,
          op.centerXMm,
          op.centerYMm,
          op.diameterMm,
          op.depthMm,
          op.through ? "THROUGH" : "BLIND",
        ]),
    );
    if (bores.length)
      files.push({
        name: "drilling.csv",
        content: csv([
          [
            "face_dxf",
            "part_id",
            "part",
            "qty",
            "fitting",
            "code",
            "face",
            "X_mm",
            "Y_mm",
            "diameter_mm",
            "depth_mm",
            "type",
          ],
          ...bores,
        ]),
      });
  }
  if (pressed.length > 1)
    files.push({ name: "compound.csv", content: pressed.join("\r\n") });
  if (forming.length > 1)
    files.push({ name: "forming.csv", content: forming.join("\r\n") });
  files.push({
    name: "manifest.json",
    content: JSON.stringify(
      {
        units: "mm",
        multiAxis: axes.length
          ? "Review only. Origin lower left at back Z=0, +Z toward front. IJK from entry into stock. Through length to centre exit, blind length to flat end. No tool overtravel, machine axes or compensation. DXF REFERENCE_AXIS_ONLY lines are not cutting paths."
          : undefined,
        calibration: draft?.workshopStandards?.roomCalibration,
        purpose: "CAM geometry exchange, not machine instructions",
        coordinates:
          "All layers viewed from front, origin at lower left. Register reverse faces in CAM. Operations on STOCK_OUTLINE are relative to raw stock. Fittings use the finished datum. No tool compensation.",
        forming:
          forming.length > 1
            ? "Single layer blank. Verify material, K and minimum radius with a test piece before cutting. Trim both ends after forming."
            : undefined,
        parts: manifest,
      },
      null,
      2,
    ),
  });
  return files;
}
