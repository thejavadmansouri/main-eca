import { type StudioRow } from "@warehouse-os/wood-engine";
import {
  type Fixture,
  type Room,
  type UnitForm,
  fixtures,
  roomUnit,
  checkedRoom,
} from "./room-model";
import { type StudioDraft } from "@warehouse-os/wood-engine";
import { isPartOrLayerLocked } from "./studio-store";

export const tenth = (n: number) => Math.round(n * 10) / 10;
export function dimensions(text: string) {
  const clean = text
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replaceAll("٫", ".")
    .trim();
  const tokens = clean.replace(/\s*[xX×،,]\s*/g, " ").split(/\s+/);
  if (
    tokens.some(
      (n) =>
        !/^\d+(?:\.\d+)?$/.test(n) ||
        !Number.isFinite(+n) ||
        +n <= 0 ||
        tenth(+n) !== +n,
    )
  )
    return [];
  return tokens.map(Number);
}
export function snapOffset(
  n: number,
  f: Fixture,
  items: Fixture[],
  wallLength: number,
  scale: number,
  free = false,
) {
  const raw = tenth(n);
  if (free) return { start: raw, hint: "" };
  const targets = [
    { at: 0, label: "ابتدای دیوار" },
    { at: wallLength - f.width, label: "انتهای دیوار" },
    { at: (wallLength - f.width) / 2, label: "مرکز دیوار" },
  ];
  for (const t of items) {
    if (t.wall !== f.wall || t.id === f.id) continue;
    const left = t.start,
      right = left + t.width;
    for (const [at, label] of [
      [right, "اتصال به انتهای "],
      [left - f.width, "اتصال به ابتدای "],
      [left, "لبهٔ اول "],
      [right - f.width, "لبهٔ دوم "],
      [(left + right - f.width) / 2, "مرکز "],
    ] as const)
      if (at >= 0 && at + f.width <= wallLength + 0.001)
        targets.push({ at, label: label + t.label });
  }
  const best = targets.sort(
    (a, b) => Math.abs(n - a.at) - Math.abs(n - b.at),
  )[0]!;
  return Math.abs(n - best.at) * scale <= 8
    ? { start: best.at, hint: best.label }
    : { start: raw, hint: "" };
}
// Only contiguous units installed on the same baseline and wall move together.
// This is an explicit single edit. No persistent constraint is inferred from a drag.
export function editWidth(
  room: Room,
  draft: StudioDraft,
  f: Fixture,
  form: UnitForm,
  start: number,
  bottom: number,
  wall: number,
  setback: number,
  follow: boolean,
) {
  if (
    !f.row ||
    f.kind !== "unit" ||
    f.row.locked ||
    isPartOrLayerLocked(draft, f.id)
  )
    throw Error("یونیت یا لایه قفل است.");
  const row = roomUnit(form, draft, f.row);
  const rows = draft.rows.map((r) => (r.studioRowId === f.id ? row : r));
  const delta = start + form.width - f.start - f.width;
  const shift = new Set<string>();
  if (
    follow &&
    Math.abs(delta) > 0.00001 &&
    wall === f.wall &&
    bottom === f.bottom &&
    setback === (f.setback ?? 0)
  ) {
    let edge = f.start + f.width;
    for (const t of fixtures(room, draft.rows).sort(
      (a, b) => a.start - b.start,
    )) {
      if (
        t.kind !== "unit" ||
        t.id === f.id ||
        t.wall !== wall ||
        t.bottom !== bottom ||
        (t.setback ?? 0) !== setback ||
        Math.abs(t.start - edge) > 0.001
      )
        continue;
      if (t.row.locked || isPartOrLayerLocked(draft, t.id))
        throw Error("یونیت مجاور قفل است.");
      shift.add(t.id);
      edge = t.start + t.width;
    }
  }
  const placements = room.placements.map((p) =>
    p.rowId === f.id
      ? { ...p, start, bottom, wall, setback }
      : shift.has(p.rowId)
        ? { ...p, start: +(p.start + delta).toFixed(6) }
        : p,
  );
  return { row, room: checkedRoom({ ...room, placements }, rows) };
}
