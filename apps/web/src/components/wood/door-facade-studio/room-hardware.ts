import {
  PRESS_REVIEW,
  compileStudioDraftToOrderPlan,
  fittingSchema,
  type RoomFitting,
  type StudioDraft,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { assemblyOf } from "./board-furniture";
import { isPartOrLayerLocked } from "./studio-store";

export function setRoomFittings(
  draft: StudioDraft,
  row: StudioRow,
  partId: string,
  patterns: RoomFitting[],
): StudioRow {
  const parts = assemblyOf(row).parts;
  const part = parts.find((p) => p.partId === partId);
  if (
    !part ||
    part.locked ||
    row.locked ||
    isPartOrLayerLocked(draft, row.studioRowId, partId) ||
    isPartOrLayerLocked(draft, row.studioRowId)
  )
    throw Error("قطعه در دسترس نیست یا قفل است.");
  if (
    !fittingSchema.array().max(64).safeParse(patterns).success ||
    new Set(patterns.map((p) => p.id)).size !== patterns.length
  )
    throw Error("مشخصات الگوی یراق را بررسی کن.");
  const metadata = { ...part.metadata };
  if (patterns.length) metadata.roomFittings = patterns;
  else delete metadata.roomFittings;
  const result = {
    ...row,
    spec: {
      ...row.spec,
      parts: parts.map((p) => (p === part ? { ...p, metadata } : p)),
    },
  };
  const plan = compileStudioDraftToOrderPlan(
    { ...draft, rows: [result] },
    { orderId: draft.orderId ?? "room" },
  );
  const error = plan.dfm.issues.find(
    (i) => i.severity === "BLOCKED" && i.message !== PRESS_REVIEW,
  );
  if (error && patterns.length) throw Error(error.message);
  const item = plan.rows[0]?.bomItems.find((i) => i.partKey === part.partKey);
  if (
    !item ||
    item.cncOps.filter((op) => op.hardware === "fitting").length !==
      patterns.reduce((n, p) => n + p.count, 0)
  )
    throw Error("سوراخ‌های یراق در خروجی تولید ثبت نشدند.");
  return result;
}
