import { buildOrderSummaryRows } from "./StudioOrderSummaryTable";
import { useStudioStore } from "./studio-store";
import { expect, it } from "vitest";
import {
  studioDraftSchema,
  compileStudioDraftToOrderPlan,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import {
  defaults,
  newBay,
  rectangle,
  roomUnit,
  formOf,
  checkedRoom,
  area,
} from "./room-model";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
it("compiles an actual kitchen with doors, drawers, upper cabinets and countertop machining", () => {
  const room = rectangle();
  const rows = (
    ["base", "drawers", "sink", "hob", "upper", "upper"] as const
  ).map((k, i) => {
    const form = defaults(k);
    const row = roomUnit(form, draft);
    room.placements.push({
      rowId: row.studioRowId,
      wall: 0,
      start: [0, 800, 1300, 2200, 0, 3200][i]!,
      bottom: form.bottom,
    });
    expect(formOf(row)).toMatchObject({
      kind: k,
      width: form.width,
      height: form.height,
    });
    return row;
  });
  const data = studioDraftSchema.parse(
    JSON.parse(
      JSON.stringify({ ...draft, rows, roomPlan: checkedRoom(room, rows) }),
    ),
  );
  const plan = compileStudioDraftToOrderPlan(data, {
    orderId: "STUDIO-PREVIEW-1",
  });
  const nest = studioPlanToWizardNestingParts(plan);
  const summary = buildOrderSummaryRows(data, plan, "mm");
  expect(summary[0]?.finishedDimsStr).toBe("800×840×590");
  expect(summary.reduce((n, r) => n + (r.sheetPieces ?? 0), 0)).toBe(62);
  const cnc = nest.nestableRawParts.filter((p) => p.isCnc);
  expect(cnc).toHaveLength(2);
  expect(cnc.every((p) => p.partKey === "countertop" && p.cncOps?.length)).toBe(
    true,
  );
  expect(nest.nestableRawParts.reduce((n, p) => n + p.quantity, 0)).toBe(62);
  expect(plan.dfm.status).not.toBe("BLOCKED");
  expect(new Set(nest.nestableRawParts.map((p) => p.studioRowId)).size).toBe(6);
  expect(
    nest.nestableRawParts.filter((p) => p.partKey === "countertop").length,
  ).toBe(4);
});
it("prevents overlapping runs at a corner and preserves an opening above the lower run", () => {
  const room = rectangle(),
    rows = [
      roomUnit(defaults("base"), draft),
      roomUnit(defaults("upper"), draft),
    ];
  expect(area(room)).toBe(12000000);
  room.openings = [
    {
      id: "w",
      kind: "window",
      width: 1200,
      height: 1200,
      sill: 1000,
      wall: 0,
      start: 1400,
      depth: 0,
      reverse: false,
    },
  ];
  room.placements = [
    { rowId: rows[0]!.studioRowId, wall: 0, start: 1400, bottom: 0 },
  ];
  expect(checkedRoom(room, rows)).toEqual(room);
  room.placements.push({
    rowId: rows[1]!.studioRowId,
    wall: 0,
    start: 1400,
    bottom: 1500,
  });
  expect(() => checkedRoom(room, rows)).toThrow(/تداخل/);
  room.placements[0]!.start = 3200;
  room.placements[1] = {
    rowId: rows[1]!.studioRowId,
    wall: 1,
    start: 0,
    bottom: 0,
  };
  expect(() => checkedRoom(room, rows)).toThrow(/تداخل/);
});
it("updates cutting dimensions, preserves the row id and undoes the layout and parts together", () => {
  const state = useStudioStore.getState;
  state().loadDraft(draft);
  const row = roomUnit(defaults("base"), draft),
    room = rectangle();
  room.placements = [{ rowId: row.studioRowId, wall: 0, start: 0, bottom: 0 }];
  state().editRoom(room, row);
  const cutWidth = () =>
    studioPlanToWizardNestingParts(state().compiledPlan).nestableRawParts.find(
      (p) => p.partKey === "countertop",
    )?.widthMm;
  expect(
    studioPlanToWizardNestingParts(state().compiledPlan).nestableRawParts.find(
      (p) => p.partKey === "countertop",
    )?.lengthMm,
  ).toBe(590);
  const len = cutWidth();
  expect(len).toBe(800);
  const next = roomUnit({ ...formOf(row)!, width: 950 }, state().draft, row);
  expect(next.studioRowId).toBe(row.studioRowId);
  state().editRoom(room, next);
  expect(cutWidth()).toBe(950);
  state().undo();
  expect(cutWidth()).toBe(len);
  state().redo();
  expect(cutWidth()).toBe(950);
  state().deleteRows([row.studioRowId]);
  expect(state().draft.roomPlan?.placements).toHaveLength(0);
  state().undo();
  expect(state().draft.roomPlan).toEqual(room);
  expect(cutWidth()).toBe(950);
});
it("checks door swing, angled rooms and self-intersection", () => {
  const room = rectangle();
  room.openings = [
    {
      id: "door",
      kind: "door",
      width: 900,
      height: 2100,
      sill: 0,
      wall: 0,
      start: 100,
      depth: 0,
      reverse: false,
    },
  ];
  const row = roomUnit(defaults("base"), draft);
  room.placements = [
    { rowId: row.studioRowId, wall: 3, start: 1900, bottom: 0 },
  ];
  expect(() => checkedRoom(room, [row])).toThrow(/تداخل/);
  room.openings[0]!.reverse = true;
  room.placements[0]!.start = 1350;
  expect(checkedRoom(room, [row])).toEqual(room);
  const angled = {
    ...rectangle(),
    points: [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 1800 },
      { x: 2800, y: 3000 },
      { x: 0, y: 3000 },
    ],
  };
  expect(checkedRoom(angled, [])).toEqual(angled);
  angled.points[2] = { x: 1000, y: 3400 };
  expect(() => checkedRoom(angled, [])).toThrow();
});
it("generates a cabinet with a glazed half front, drawers and open shelves from the same draft", () => {
  const form = defaults("tower");
  form.width = 1800;
  form.bays = [
    { ...newBay("base", "GLASS_DOOR", 3, 2), from: 2, weight: 2 },
    newBay("right", "DRAWERS", 0),
    newBay("end", "OPEN", 4),
  ];
  const row = roomUnit(form, draft);
  expect(formOf(row)?.bays).toEqual(form.bays);
  const plan = compileStudioDraftToOrderPlan(
    { ...draft, rows: [row] },
    { orderId: "STUDIO-PREVIEW-1" },
  );
  const parts = studioPlanToWizardNestingParts(plan).nestableRawParts;
  const doors = parts.filter((p) => p.partKey?.includes("-door-"));
  expect(plan.dfm.status).not.toBe("BLOCKED");
  expect(parts.filter((p) => p.partKey?.startsWith("divider-"))).toHaveLength(
    2,
  );
  expect(parts.filter((p) => p.partKey?.startsWith("shelf-"))).toHaveLength(7);
  expect(parts.filter((p) => p.partKey?.endsWith("-front"))).toHaveLength(3);
  expect(doors).toHaveLength(2);
  expect(doors.every((p) => p.isCnc && p.cncOps?.length)).toBe(true);
  expect(doors.every((p) => Math.max(p.lengthMm, p.widthMm) < 1100)).toBe(true);
  expect(() => roomUnit({ ...form, width: 600 }, draft)).toThrow();
});
it("generates a shelf tower, a floating open box and rejects interference with cutouts", () => {
  for (const k of ["tower", "shelf"] as const)
    expect(formOf(roomUnit(defaults(k), draft))?.kind).toBe(k);
  expect(() =>
    roomUnit({ ...defaults("sink"), bays: [newBay("base", "DRAWERS")] }, draft),
  ).toThrow();
});
it("keeps an island clear of wall cabinets and applies its rounded worktop", () => {
  const island = roomUnit({ ...defaults("island"), radius: 50 }, draft);
  const rows = [roomUnit(defaults("sink"), draft), island];
  const room = rectangle();
  room.placements = rows.map((r, i) => ({
    rowId: r.studioRowId,
    wall: 0,
    start: 1000,
    bottom: 0,
    setback: i * 1100,
  }));
  expect(checkedRoom(room, rows)).toEqual(room);
  expect(formOf(island)?.radius).toEqual(50);
  const plan = compileStudioDraftToOrderPlan(
    { ...draft, rows, roomPlan: room },
    { orderId: "STUDIO-PREVIEW-1" },
  );
  expect(plan.dfm.status).not.toBe("BLOCKED");
  expect(
    studioPlanToWizardNestingParts(plan).nestableRawParts.some(
      (p) =>
        p.studioRowId === island.studioRowId &&
        p.partKey === "countertop" &&
        p.isCnc,
    ),
  ).toBe(true);
  room.placements[1]!.setback = 400;
  expect(() => checkedRoom(room, rows)).toThrow(/تداخل/);
});
