import {
  type CanonicalOrderPlan,
  type StudioDraft,
  type DoorBend,
  compoundDoor,
  developDoor,
  roundToCutPrecisionMm,
} from "@warehouse-os/wood-engine";
import type { StudioRawPartItem } from "@/lib/studio-nesting-adapter";

const near = (a: number, b: number) =>
  Number.isFinite(a + b) && Math.abs(a - b) < 0.00001;
// Compare the solver, installed 3D geometry, BOM and nesting in their own dimensions.
export function outputProblem(
  plan: CanonicalOrderPlan,
  parts: StudioRawPartItem[],
) {
  const raw = new Map(parts.map((p) => [p.partId, p]));
  if (raw.size !== parts.length) return "شناسهٔ تکراری در قطعات برش";
  for (const row of plan.rows) {
    if (
      !row.parametricAssembly ||
      (!row.parametricAssembly.spec.furnitureConfig?.boardUnits &&
        !row.parametricAssembly.parts.some((p) => p.metadata?.volumeSection))
    )
      continue;
    const byKey = new Map(
      row.parametricAssembly.parts.map((p) => [p.partKey, p]),
    );
    const positions = new Map<string, typeof row.placements3D>();
    for (const item of row.placements3D) {
      const entries = positions.get(item.partId) ?? [];
      entries.push(item);
      positions.set(item.partId, entries);
    }
    for (const b of row.bomItems) {
      if (
        b.sheetNestable === false ||
        b.materialCostExempt ||
        b.partKind !== "COMPONENT" ||
        b.bomKind === "HARDWARE_ACCESSORY" ||
        b.bomKind === "CONSUMABLE"
      )
        continue;
      const label = (row.label ?? "یونیت") + " · " + b.partName + " — ";
      const p = raw.get(b.partId),
        s = byKey.get(b.partKey),
        models = positions.get(b.partId);
      if (!p || !s || !models?.length)
        return label + "قطعه در مدل یا چیدمان پیدا نشد.";
      if (
        p.quantity !== b.quantity ||
        models.length !== b.quantity ||
        p.studioRowId !== row.studioRowId ||
        p.partKey !== b.partKey
      )
        return label + "شناسه یا تعداد قطعات هم‌خوان نیست.";
      if (
        models.some(
          (m) =>
            !near(m.dimsMm.widthMm, s.worldBoxDimsMm.widthMm) ||
            !near(m.dimsMm.heightMm, s.worldBoxDimsMm.heightMm) ||
            !near(m.dimsMm.depthMm, s.worldBoxDimsMm.depthMm),
        )
      )
        return label + "ابعاد سه‌بعدی با مدل حل‌شده متفاوت است.";
      let { widthMm: w, heightMm: h } = s.computedFinishedDimsMm;
      const t = s.effectiveThicknessMm;
      const bend = s.metadata?.doorBend as DoorBend | undefined;
      if (bend) {
        try {
          if (bend.crossRise !== undefined) {
            const stock = compoundDoor(w, h, t, bend, b.materialId).approved;
            if (!stock) return label + "ابعاد پرس تأیید نشده است.";
            w = stock.width;
            h = stock.height;
          } else w = developDoor(w, t, bend).blankMm;
        } catch {
          return label + "پارامتر خم نامعتبر است.";
        }
      }
      if (
        !(w > 0 && h > 0) ||
        !near(roundToCutPrecisionMm(w), p.finishedDims.widthMm) ||
        !near(roundToCutPrecisionMm(h), p.finishedDims.heightMm) ||
        !near(
          roundToCutPrecisionMm(b.finishedDims.widthMm),
          p.finishedDims.widthMm,
        ) ||
        !near(
          roundToCutPrecisionMm(b.finishedDims.heightMm),
          p.finishedDims.heightMm,
        ) ||
        !near(roundToCutPrecisionMm(b.cutDims.widthMm), p.widthMm) ||
        !near(roundToCutPrecisionMm(b.cutDims.heightMm), p.lengthMm) ||
        !near(p.cutDims.widthMm, p.widthMm) ||
        !near(p.cutDims.heightMm, p.lengthMm)
      )
        return label + "ابعاد نهایی یا برش با محاسبات تولید متفاوت است.";
      if (
        p.materialId !== b.materialId ||
        !near(t, p.thicknessMm) ||
        p.grainDirection !== b.grainDirection ||
        JSON.stringify(p.edgeBandsMm ?? {}) !==
          JSON.stringify(b.edgeBandsMm ?? {})
      )
        return label + "جنس، ضخامت، رگه یا نوار مغایرت دارد.";
      if (JSON.stringify(p.cncOps ?? []) !== JSON.stringify(b.cncOps))
        return label + "عملیات CNC هنگام انتقال به چیدمان تغییر کرده است.";
    }
  }
}
export function csv(rows: unknown[][]) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((x) => {
            const v = String(x ?? "");
            return (
              '"' +
              (typeof x === "string" && /^\s*[=+@-]/.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n")
  );
}
export function cutTable(
  parts: StudioRawPartItem[],
  draft: StudioDraft,
  drawings: (string | null)[],
) {
  const rows = new Map(
    draft.rows.map((r, i) => [r.studioRowId, [i + 1, r.label ?? r.kind]]),
  );
  return csv([
    [
      "unit_no",
      "unit",
      "part_id",
      "part",
      "qty",
      "material_id",
      "material",
      "thickness_mm",
      "grain",
      "finished_width_mm",
      "finished_height_mm",
      "cut_width_mm",
      "cut_length_mm",
      "edge_bands_mm",
      "cnc_ops",
      "face_dxf",
      "route",
    ],
    ...parts.map((p, i) => [
      ...(rows.get(p.studioRowId) ?? ["", ""]),
      p.partId,
      p.name,
      p.quantity,
      p.materialId,
      p.materialType,
      p.thicknessMm,
      p.grainDirection,
      p.finishedDims.widthMm,
      p.finishedDims.heightMm,
      p.cutDims.widthMm,
      p.cutDims.heightMm,
      JSON.stringify(p.edgeBandsMm ?? {}),
      p.cncOps?.length ?? 0,
      drawings[i] ?? "REVIEW",
      p.canonicalStationCodes.join(" > "),
    ]),
  ]);
}
