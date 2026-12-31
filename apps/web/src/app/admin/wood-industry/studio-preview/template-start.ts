import { studioRowSchema, type StudioRow, type AppliedTemplateSnapshot } from "@warehouse-os/wood-engine";
import { applyParametricColumnTemplatePayload, type StudioTemplateRecord } from "@/lib/studio-templates-api";

export function templateStartRow(record: StudioTemplateRecord, snapshot: AppliedTemplateSnapshot,
  dims?: { targetOuterWidthMm?: number; targetHeightMm?: number }): StudioRow | undefined {
  const p = snapshot.payloadSnapshot ?? {};
  const base = { studioRowId: "tpl-" + record.code.toLowerCase(), label: record.nameFa, quantity: 1 };
  let raw: unknown = p.studioRow ?? (p.spec && p.kind ? p : undefined);
  if (!raw) {
    switch (record.category) {
      case "FACE_CANVAS": raw = {kind: "FLAT_PANEL", spec: { canvas: p }}; break;
      case "COLUMN_PRESET": raw = {kind: "COLUMN", spec: { columnSpec: p.columnSpec ?? p }}; break;
      case "CURVE_PRESET": raw = {kind: "CURVE_ARCH", spec: { curveArchSpec: p.curveArchSpec ?? p }}; break;
      case "PARAMETRIC_ASSEMBLY":
      case "COMPOSITE_PROJECT": raw = {kind: record.category, spec: p}; break;
      default: return;
    }
  }
  if (typeof raw !== "object" || !raw) return;
  const parsed = studioRowSchema.safeParse({ ...base, ...raw, studioRowId: base.studioRowId, appliedTemplateSnapshot: snapshot });
  if (!parsed.success) return;
  const row = parsed.data;
  if (row.kind === "FLAT_PANEL") row.spec = {productCategory: "DOOR", partName: record.nameFa, widthMm: 450, heightMm: 720, ...row.spec};
  return dims && row.kind === "COLUMN" ? applyParametricColumnTemplatePayload(row, p, dims) : row;
}
