import { it, expect } from "vitest";
import {
  compileStudioDraftToOrderPlan,
  compileStudioDraftIncremental,
  createIncrementalCompileCache,
  studioDraftSchema,
  type StudioDraft,
  type RoomUtility,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { roomUnit, defaults, rectangle } from "./room-model";

import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { faceFiles } from "./room-exchange";
import { useStudioStore } from "./studio-store";

const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const base = roomUnit(defaults("base"), draft);
const loc = { rowId: base.studioRowId, wall: 0, start: 100, bottom: 0 };
const u: RoomUtility = {
  kind: "water",
  id: "fixture",
  x: 300,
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
const scene = (a: Partial<RoomUtility> = {}): StudioDraft => ({
  ...draft,
  rows: [base],
  roomPlan: { ...rectangle(), placements: [loc], utilities: [{ ...u, ...a }] },
});
const opts = { orderId: "check" };
const compile = (d: StudioDraft) => compileStudioDraftToOrderPlan(d, opts);
const good = (p: ReturnType<typeof compile>) =>
  expect(p.dfm.issues.filter((x) => x.severity === "BLOCKED")).toEqual([]);
const raw = (p: ReturnType<typeof compile>) =>
  studioPlanToWizardNestingParts(p).nestableRawParts;
const pipe = (change: Partial<RoomUtility> = {}) =>
  scene({ x: 180, y: 160, z: 8, end: { x: 540, y: 310, z: 8 }, ...change });
it("projects diagonal routes as through profiles and exports them", () => {
  const p = compile(pipe());
  good(p);
  const b = raw(p).find((x) => x.partKey === "back-panel")!;
  const op = b.cncOps![0]!;
  expect(op.type).toBe("CUSTOM_POLYGON");
  expect(op.through).toBe(true);
  const v = op.vertices as { xMm: number; yMm: number }[];
  const xs = v.map((q) => q.xMm),
    ys = v.map((q) => q.yMm);
  // The back starts at Z=18. At Z=8 only the circular segment 10 mm off axis intersects it.
  const chord = 2 * Math.sqrt(27 ** 2 - 10 ** 2);
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(360 + chord, 1);
  expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(150 + chord, 1);
  expect(faceFiles([b], pipe())[0]!.content).toContain(
    "CUT_FRONT_THROUGH_16MM",
  );
  const other = compile(
    pipe({ x: 540, y: 310, end: { x: 180, y: 160, z: 8 } }),
  );
  good(other);
  const op2 = raw(other).find((x) => x.partKey === "back-panel")!.cncOps![0]!;
  expect(
    new Set((op2.vertices as typeof v).map((p) => JSON.stringify(p))),
  ).toEqual(new Set(v.map((p) => JSON.stringify(p))));
});
it("clips the swept clearance at the stock, handles depth-only paths, invalid paths and off-plane misses", () => {
  const p = compile(pipe({ z: 0, end: { x: 540, y: 310, z: 300 } }));
  good(p);
  const op = raw(p).find((x) => x.partKey === "back-panel")!.cncOps![0]!;
  const v = op.vertices as { xMm: number; yMm: number }[];
  expect(Math.max(...v.map((q) => q.xMm))).toBeLessThan(200);
  const straight = compile(pipe({ z: 0, end: { x: 180, y: 160, z: 50 } }));
  good(straight);
  expect(
    raw(straight).find((x) => x.partKey === "back-panel")!.cncOps![0],
  ).toMatchObject({ diameterMm: 54, through: true });
  expect(
    studioDraftSchema.safeParse(pipe({ end: { x: 180, y: 160, z: 8 } }))
      .success,
  ).toBe(false);
  for (const patch of [
    { cut: false },
    { end: { x: 890, y: 300, z: 8 } },
    { end: { x: 200, y: 7, z: 0 } },
  ])
    expect(
      compile(pipe(patch)).dfm.issues.some((i) => i.severity === "BLOCKED"),
    ).toBe(true);
});

it("rejects a pipe crossing a shelf even with backing approval", () => {
  expect(
    compile(pipe({ end: { x: 540, y: 450, z: 8 } })).dfm.issues.some(
      (i) => i.severity === "BLOCKED" && i.anchor.partId?.includes("shelf"),
    ),
  ).toBe(true);
});

import type { Polygon } from "polygon-clipping";
import { fitUnit } from "./room-fit";
import { cleanForm, fitPositions, fitsForm } from "./room-inscribe";
import { roomProblem } from "./room-model";
import { sketchOutline } from "./board-sketch";
const frame: Polygon = [
  [
    [0, 0],
    [2000, 0],
    [2000, 1800],
    [0, 1800],
  ],
];
const concave: Polygon = [
  [
    [0, 0],
    [2000, 0],
    [2000, 1800],
    [1250, 1800],
    [1250, 600],
    [900, 600],
    [900, 1800],
    [0, 1800],
  ],
];
it("honours concavity, openings, exact fits and zero-clearance edges", () => {
  for (const outline of [
    concave,
    [
      ...frame,
      [
        [900, 800],
        [900, 1000],
        [1100, 1000],
        [1100, 800],
      ],
    ] as Polygon,
  ]) {
    expect(fitsForm(outline, 600, 480, 800, 840, 5)).toBe(false);
    const q = fitPositions(outline, 800, 840, 5)[0]!;
    expect(q.start).toBeLessThanOrEqual(95);
    expect(fitsForm(outline, q.start, q.bottom, 800, 840, 5)).toBe(true);
  }
  expect(fitPositions(concave, 800, 840, 0, [], -1)[0]!.bottom).toBe(0);
  expect(fitPositions(concave, 800, 840, 5, [], 1)[0]!.bottom).toBe(955);
  expect(fitPositions(frame, 1990, 1790, 5)).toEqual([{ start: 5, bottom: 5 }]);
  expect(fitPositions(frame, 1990.1, 1790, 5)).toEqual([]);
  expect(() =>
    cleanForm([
      [
        [0, 0],
        [2000, 1000],
        [2000, 0],
        [0, 1000],
      ],
    ]),
  ).toThrow();
});
it("uses a curved boundary and can avoid an occupied centre without changing the source", () => {
  const circle: Polygon = [
    sketchOutline("circle", { x: 1250, y: 1250 }, { x: 2450, y: 1250 }, 0).map(
      (p) => [p.x, p.y],
    ),
  ];
  const first = fitUnit(draft, rectangle(), 0, base, circle, 10, 0);
  expect(
    fitUnit({ ...draft, rows: [base] }, first.plan, 0, base, circle, 10, 0, 2)
      .pos,
  ).toEqual(first.pos);
  expect(first.pos).toEqual({ start: 850, bottom: 830 });
  const second = roomUnit(defaults("drawers"), draft);
  const next = fitUnit(
    { ...draft, rows: [base] },
    first.plan,
    0,
    second,
    circle,
    10,
    0,
  );
  expect(next.plan.placements.length).toBe(2);
  expect(first.plan.placements.length).toBe(1);
  expect(roomProblem(next.plan, [base, second])).toBeUndefined();
  expect(fitsForm(circle, next.pos.start, next.pos.bottom, 500, 840, 10)).toBe(
    true,
  );
});
it("persists fitted constraints, rejects escapes and restores placements on undo and redo", () => {
  const store = useStudioStore.getState;
  store().loadDraft(draft);
  const snapshot = store().draft;
  expect(() =>
    fitUnit(snapshot, rectangle(), 0, base, frame, 700, 0),
  ).toThrow();
  expect(store().draft).toBe(snapshot);
  const result = fitUnit(snapshot, rectangle(), 0, base, concave, 5, 0);
  store().editRoom(result.plan, result.row);
  const saved = studioDraftSchema.parse(
    JSON.parse(JSON.stringify(store().draft)),
  );
  expect(saved.roomPlan!.placements[0]!.fit?.gap).toBe(5);
  expect(roomProblem(saved.roomPlan!, saved.rows)).toBeUndefined();
  store().undo();
  expect(store().draft.rows).toHaveLength(0);
  store().redo();
  expect(store().draft.roomPlan).toEqual(saved.roomPlan);
  saved.roomPlan!.placements[0]!.start = 500;
  expect(roomProblem(saved.roomPlan!, saved.rows)).toBeTruthy();
});
it("checks a pipe referenced from the adjoining wall and handles reversed depth", () => {
  const p = compile(
    pipe({
      wall: 3,
      x: 2972,
      y: 160,
      z: 180,
      end: { x: 2972, y: 310, z: 540 },
    }),
  );
  good(p);
  const profile = raw(p).find((x) => x.partKey === "back-panel")!.cncOps![0]!;
  expect(profile.type).toBe("CUSTOM_POLYGON");
  const normal = compile(pipe({ z: 0, end: { x: 540, y: 310, z: 300 } }));
  const reversed = compile(
    pipe({ x: 540, y: 310, z: 300, end: { x: 180, y: 160, z: 0 } }),
  );
  good(reversed);
  const pts = (p: typeof normal) =>
    new Set(
      (
        raw(p).find((x) => x.partKey === "back-panel")!.cncOps![0]!
          .vertices as unknown[]
      ).map((x) => JSON.stringify(x)),
    );
  expect(pts(normal)).toEqual(pts(reversed));
});
