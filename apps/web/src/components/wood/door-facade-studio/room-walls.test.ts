import { it, expect } from "vitest";
import {
  studioDraftSchema,
  compileStudioDraftToOrderPlan,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import {
  checkedRoom,
  fixtures,
  rectangle,
  defaults,
  roomUnit,
  walls,
  type Room,
} from "./room-model";
import {
  checkLockedWalls,
  removeWall,
  redraw,
  splitWall,
  suggestStart,
  updateWall,
  wallEdit,
  wallPositions,
} from "./room-walls";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const row = roomUnit(defaults("base"), draft),
  rows = [row];
function placed(wall = 0, start = 1500): Room {
  return {
    ...rectangle(),
    placements: [{ rowId: row.studioRowId, wall, start, bottom: 0 }],
  };
}
it("keeps flush cabinets inside oblique walls, including a wall split and rejoined", () => {
  const a = roomUnit(defaults("cafe"), draft);
  const layout = placed(1, 0);
  layout.placements.push({
    rowId: a.studioRowId,
    wall: 1,
    start: 800,
    bottom: 0,
  });
  for (const angle of [85, 88, 91, 93, 72.5, 106]) {
    const next = updateWall(layout, 1, {
      ...wallEdit(layout, 1),
      length: 2900,
      offset: 40,
      angle,
    });
    if (angle > 90) {
      // An acute inside corner needs space for the front left corner.
      expect(() => checkedRoom(next, [row, a])).toThrow(/بیرون/);
      next.placements = next.placements.map((p) => ({
        ...p,
        start: p.start + 200,
      }));
    }
    expect(checkedRoom(next, [row, a]).placements).toHaveLength(2);
    const restored = removeWall(
      splitWall(next, [row, a], 1, 2200),
      [row, a],
      1,
      true,
    ).room;
    expect(checkedRoom(restored, [row, a]).placements).toHaveLength(2);
  }
});
const u = {
  kind: "water" as const,
  id: "service",
  x: 1700,
  y: 220,
  z: 0,
  w: 50,
  h: 50,
  d: 50,
  round: true,
  gap: 2,
  cut: true,
  wall: 0,
};
it("keeps the fitted footprint, utility datum, cut operations and openings after split, reload and merge", () => {
  const room = placed();
  room.placements[0]!.fit = {
    loops: [
      [
        [1400, 0],
        [2400, 0],
        [2400, 1500],
        [1400, 1500],
        [1400, 0],
      ],
    ],
    gap: 0,
  };
  room.openings = [
    {
      kind: "window",
      id: "win",
      wall: 0,
      start: 2800,
      width: 800,
      height: 900,
      sill: 1200,
      depth: 0,
      reverse: false,
    },
  ];
  room.utilities = [u];
  const raw = (roomPlan: Room) =>
    studioPlanToWizardNestingParts(
      compileStudioDraftToOrderPlan(
        studioDraftSchema.parse({ ...draft, rows, roomPlan }),
        { orderId: "check" },
      ),
    ).nestableRawParts.find((f) => f.partKey === "back-panel")!.cncOps;
  const before = raw(room);
  expect(before).toHaveLength(1);
  const next = checkedRoom(splitWall(room, rows, 0, 1000), rows);
  expect(next.openings[0]).toMatchObject({ wall: 1, start: 1800 });
  expect(next.placements[0]?.fit?.loops[0]?.[0]).toEqual([400, 0]);
  expect(next.utilities?.[0]).toMatchObject({ x: 700, wall: 1 });
  expect(raw(next)).toEqual(before);
  expect(() => checkLockedWalls(room, next, () => true)).not.toThrow();
  const restored = removeWall(next, rows, 0, true).room;
  expect(restored.placements).toEqual(room.placements);
  expect(restored.utilities).toEqual(room.utilities);
  expect(raw(restored)).toEqual(before);
});
it("rejects crossing a pipe, opening or fit, and protects populated walls", () => {
  const room = placed();
  room.utilities = [{ ...u, x: 500, end: { x: 1100, y: 800, z: 30 } }];
  const copy = JSON.stringify(room);
  for (const s of [480, 750, 1115, 1800])
    expect(() => splitWall(room, rows, 0, s)).toThrow(/تقسیم/);
  expect(() => removeWall(room, rows, 0, false)).toThrow(/منتقل/);
  expect(() => redraw(room, rectangle().points)).toThrow();
  expect(() => removeWall(room, rows, 0, true)).toThrow(/هم‌راستا/);
  expect(JSON.stringify(room)).toBe(copy);
  const next = splitWall(room, rows, 0, 300);
  expect(next.utilities?.[0]).toMatchObject({
    wall: 1,
    x: 200,
    end: { x: 800 },
  });
});
it("preserves the closing edge and its attached parts across index zero", () => {
  const room = placed(0, 650);
  room.points.unshift({ x: 1000, y: 0 });
  room.points.splice(1, 1);
  room.points.push({ x: 0, y: 0 });
  const next = removeWall(room, rows, 4, true);
  expect(next.wall).toBe(3);
  expect(next.room.placements[0]).toMatchObject({ wall: 3, start: 1650 });
  expect(fixtures(next.room, rows)[0]!.poly).toEqual(
    fixtures(room, rows)[0]!.poly,
  );
  expect(checkedRoom(next.room, rows)).toBeTruthy();
});
it("reindexes later walls when deleting an empty segment", () => {
  const room = splitWall(placed(2, 200), rows, 0, 800);
  expect(room.placements[0]!.wall).toBe(3);
  const next = removeWall(room, rows, 1, false).room;
  expect(next.placements[0]!.wall).toBe(2);
  expect(next.points).toEqual(rectangle().points);
});
it("uses independent wall dimensions, anchor and orientation and respects locked units", () => {
  const room = placed(0, 1000);
  const next = updateWall(room, 0, {
    ...wallEdit(room, 0),
    name: "قهوه",
    angle: 15,
    length: 3500,
    height: 2500,
    thickness: 135,
    offset: 100,
  });
  const e = walls(checkedRoom(next, rows))[0]!;
  expect(e.len).toBeCloseTo(3500, 8);
  expect(e.p.y).toBe(100);
  expect(e.angle).toBeCloseTo(Math.PI / 12, 8);
  expect(e).toMatchObject({ height: 2500, name: "قهوه", thickness: 135 });
  expect(walls(next)[1]!.height).toBe(2800);
  expect(() => checkLockedWalls(room, next, () => true)).toThrow(/قفل/);
  const anchored = updateWall(room, 0, {
    ...wallEdit(room, 0),
    length: 3550,
    anchor: "end",
  });
  expect(anchored.points[0]!.x).toBe(450);
  expect(anchored.points[1]).toEqual(room.points[1]);
});
it("blocks wall edits that would leave objects or utilities outside, including ceiling reduction", () => {
  const room = placed();
  for (const patch of [
    { length: 1800 },
    { height: 750 },
    { height: 3100 },
    { angle: 180 },
  ]) {
    expect(() =>
      checkedRoom(
        updateWall(room, 0, { ...wallEdit(room, 0), ...patch }),
        rows,
      ),
    ).toThrow();
  }
  const low = updateWall(room, 0, { ...wallEdit(room, 0), height: 1100 });
  expect(() =>
    checkedRoom({ ...low, utilities: [{ ...u, y: 1070 }] }, rows),
  ).toThrow(/تأسیسات/);
});
it("fits all four orientations and proposes space beyond another unit on transfer", () => {
  const room = placed(0, 0),
    f = fixtures(room, rows)[0]!;
  for (let i = 0; i < 4; i++) expect(suggestStart(room, rows, f, i)).toBe(0);
  const second = roomUnit(defaults("base"), draft);
  room.placements.push({
    rowId: second.studioRowId,
    wall: 2,
    start: 0,
    bottom: 0,
  });
  const start = suggestStart(room, [row, second], f, 2)!;
  expect(start).toBeGreaterThanOrEqual(800);
  room.placements[0] = { ...room.placements[0]!, wall: 2, start };
  expect(checkedRoom(room, [row, second])).toBeTruthy();
});
it("finds tangencies to diagonal neighbours for a narrow gap", () => {
  const room = rectangle(2000, 1800);
  room.points[3]!.x = 900;
  const starts = wallPositions(room, [], 0, 800, 590, 0);
  expect(starts).toContain(295);
  expect(
    checkedRoom({ ...placed(0, 295), points: room.points }, rows),
  ).toBeTruthy();
  expect(() =>
    checkedRoom({ ...placed(0, 294), points: room.points }, rows),
  ).toThrow();
});
