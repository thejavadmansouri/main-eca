import {
  type StudioDraft,
  type StudioRow,
  compileStudioDraftToOrderPlan,
} from "@warehouse-os/wood-engine";
import type { Polygon } from "polygon-clipping";
import {
  checkedRoom,
  fixtures,
  unitDims,
  walls,
  type Room,
} from "./room-model";
import { cleanForm, fitPositions, limits } from "./room-inscribe";
import { isPartOrLayerLocked } from "./studio-store";
export function fitUnit(
  draft: StudioDraft,
  room: Room,
  wall: number,
  row: StudioRow,
  input: Polygon,
  gap: number,
  setback: number,
  align = 0,
) {
  const id = row.studioRowId;
  if (
    isPartOrLayerLocked(draft, id) ||
    row.quantity !== 1 ||
    row.hiddenInScene ||
    row.boardSupport
  )
    throw Error("یک یونیت مستقل و قابل ویرایش انتخاب کن.");
  const loops = cleanForm(input);
  const edge = walls(room)[wall]!,
    { left, right, low, top } = limits(loops[0]!);
  if (
    left < 0 ||
    right > edge.len + 1e-6 ||
    low < 0 ||
    top > edge.height + 1e-6
  )
    throw Error("فرم از محدودهٔ دیوار بیرون است.");
  const rows = [...draft.rows.filter((r) => r.studioRowId !== id), row];
  const placements = room.placements.filter((p) => p.rowId !== id);
  const { width, height, depth } = unitDims(row);
  const blocked: Polygon[] = [];
  for (const f of fixtures({ ...room, placements }, rows)) {
    const x = f.poly.map(
      (p) =>
        (p.x - edge.p.x) * Math.cos(edge.angle) +
        (p.y - edge.p.y) * Math.sin(edge.angle),
    );
    const z = f.poly.map(
      (p) =>
        -(p.x - edge.p.x) * Math.sin(edge.angle) +
        (p.y - edge.p.y) * Math.cos(edge.angle),
    );
    if (Math.min(...z) >= setback + depth || Math.max(...z) <= setback)
      continue;
    const a = Math.min(...x),
      b = Math.max(...x),
      c = f.bottom,
      d = c + f.height;
    blocked.push([
      [
        [a, c],
        [b, c],
        [b, d],
        [a, d],
      ],
    ]);
  }
  const existing = room.placements.find((p) => p.rowId === id);
  const pos =
    align === 2 && existing
      ? { start: existing.start, bottom: existing.bottom }
      : fitPositions(loops, width, height, gap, blocked, align)[0];
  if (!pos) throw Error("این یونیت با لقی فعلی در بخش آزاد فرم جا نمی‌شود.");
  const plan = checkedRoom(
    {
      ...room,
      placements: [
        ...placements,
        { ...existing, wall, rowId: id, ...pos, setback, fit: { loops, gap } },
      ],
    },
    rows,
  );
  const compiled = compileStudioDraftToOrderPlan(
    { ...draft, rows, roomPlan: plan },
    { orderId: draft.orderId ?? "fit" },
  );
  const issue = compiled.dfm.issues.find(
    (i) =>
      i.severity === "BLOCKED" &&
      (i.anchor.partId?.includes("/" + id + "/") ||
        i.anchor.field === "utilities"),
  );
  if (issue) throw Error(issue.message);
  return { plan, row, pos, width, height };
}
