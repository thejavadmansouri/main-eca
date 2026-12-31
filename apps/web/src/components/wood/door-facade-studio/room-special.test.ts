import { withHardware } from "./board-hardware";
import { faceFiles, faceDrawing } from "./room-exchange";
import { convertOrderPartsToFreeformParts } from "../test-blum/cnc-order-parts";
import { optimizeFreeformNesting } from "../test-blum/freeform-nesting";
import { projectSheetOperations } from "../test-blum/sheet-operations";
import { buildFreeformSheetDxf } from "../test-blum/sheet-dxf-exporter";
import { describe, it, expect } from "vitest";
import {
  compileStudioDraftToOrderPlan,
  studioDraftSchema,
  validPanelOutline,
  doorContour,
  type StudioRow,
  type RoomFitting,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import {
  defaults,
  rectangle,
  roomUnit,
  formOf,
  checkedRoom,
} from "./room-model";
import { assemblyOf } from "./board-furniture";
import { setRoomFittings } from "./room-hardware";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { useStudioStore } from "./studio-store";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const compile = (row: StudioRow) =>
  compileStudioDraftToOrderPlan(
    { ...draft, rows: [row] },
    { orderId: "STUDIO-PREVIEW-1" },
  );
const fixture: RoomFitting = {
  id: "handle",
  name: "دستگیره",
  face: "FRONT",
  x: 75,
  y: 100,
  dx: 0,
  dy: 128,
  count: 2,
  through: true,
  diameter: 5,
  depth: 10,
};
describe("special cabinet fabrication", () => {
  for (const kind of ["corner", "diagonal"] as const)
    for (const mirror of [true, false])
      it(kind + " mirror " + mirror, () => {
        const form = defaults(kind);
        form.corner!.mirror = mirror;
        const row = roomUnit(form, draft);
        expect(formOf(row)?.corner).toEqual(form.corner);
        const plan = compile(row);
        const parts = assemblyOf(row).parts;
        const leaf = parts.filter((p) => p.semanticRole === "DOOR");
        expect(leaf.length).toBe(kind === "corner" ? 2 : 1);
        expect(Math.abs(leaf.at(-1)!.localTransformMm.rotYDeg)).toBeCloseTo(
          kind === "corner" ? 90 : 45,
        );
        expect(
          parts.find((p) => p.partKey === "corner-end")?.dimsMm.widthMm,
        ).toBe(544);
        const flat = studioPlanToWizardNestingParts(
          plan,
        ).nestableRawParts.filter((p) =>
          p.cncOps?.some((op) => op.type === "PANEL_OUTLINE"),
        );
        expect(flat).toHaveLength(3);
        const top = flat.find((p) => p.partKey === "top-panel")!;
        expect(top.isCnc).toBe(true);
        expect(
          top.cncOps?.find((op) => op.type === "PANEL_OUTLINE")?.vertices,
        ).toHaveLength(kind === "corner" ? 6 : 5);
        const room = rectangle();
        room.placements = [
          { rowId: row.studioRowId, wall: 0, start: 0, bottom: 0 },
        ];
        expect(checkedRoom(room, [row])).toEqual(room);
      });
  for (const kind of ["ARCH", "ELLIPSE", "ROUND", "SCOOP"] as const)
    it(kind + " CNC path", () => {
      expect(
        validPanelOutline(
          doorContour(500, 900, { kind, riseMm: 125 }),
          500,
          900,
        ),
      ).toBe(true);
      const model = defaults("base");
      model.bays[0]!.curve = kind;
      const row = roomUnit(model, draft);
      const doors = compile(row).rows[0]!.bomItems.filter((p) =>
        p.partKey?.includes("-door-"),
      );
      expect(doors).toHaveLength(2);
      expect(
        doors.every((p) =>
          p.cncOps.some(
            (op) => op.type === "PANEL_OUTLINE" && op.chordToleranceMm === 0.05,
          ),
        ),
      ).toBe(true);
    });
  it("retains fitting holes, rejects profile intersections, reopens and undoes", () => {
    const model = defaults("base");
    model.bays[0]!.curve = "ARCH";
    const row = roomUnit(model, draft),
      door = assemblyOf(row).parts.find((p) => p.semanticRole === "DOOR")!;
    const get = useStudioStore.getState;
    get().loadDraft({ ...draft, rows: [row] });
    const changed = setRoomFittings(get().draft, row, door.partId, [fixture]);
    get().updateRow(row.studioRowId, () => changed);
    const holes = (r: StudioRow) =>
      compile(r).rows[0]!.bomItems.flatMap((p) =>
        p.cncOps.filter((op) => op.hardware === "fitting"),
      );
    expect(holes(changed).map((op) => op.centerYMm)).toEqual([100, 228]);
    get().undo();
    expect(holes(get().draft.rows[0]!)).toHaveLength(0);
    get().redo();
    const reloaded = studioDraftSchema.parse(
      JSON.parse(JSON.stringify(get().draft)),
    ).rows[0]!;
    expect(holes(reloaded)).toEqual(holes(changed));
    expect(holes(roomUnit({ ...model, width: 900 }, draft, reloaded))).toEqual(
      holes(changed),
    );
    const before = get().draft;
    expect(() =>
      setRoomFittings(before, changed, door.partId, [
        { ...fixture, x: 8, y: door.dimsMm.heightMm - 10, count: 1 },
      ]),
    ).toThrow();
    expect(() =>
      setRoomFittings(before, changed, door.partId, [
        fixture,
        { ...fixture, id: "second" },
      ]),
    ).toThrow();
    expect(get().draft).toBe(before);
  });
});
it("projects a real profiled door with handle bores into a rotated sheet DXF", async () => {
  const form = defaults("base");
  form.bays[0]!.curve = "ARCH";
  const base = roomUnit(form, draft);
  const door = assemblyOf(base).parts.find((p) => p.semanticRole === "DOOR")!;
  const row = setRoomFittings(draft, base, door.partId, [fixture]);
  const part = compile(row).rows[0]!.bomItems.find(
    (p) => p.partKey === door.partKey,
  )!;
  const raw = studioPlanToWizardNestingParts(compile(row)).nestableRawParts;
  const match = raw.find((p) => p.partKey === door.partKey)!;
  const drawings = faceFiles(raw);
  expect(drawings.length).toBe(raw.length + 1);
  expect(faceDrawing(match)?.match(/CIRCLE/g)).toHaveLength(2);
  expect(faceDrawing(match)).toContain("DRILL_FRONT_THROUGH_16MM");
  expect(
    faceDrawing({ ...match, cncOps: [{ type: "UNKNOWN" }] }),
  ).toBeUndefined();
  const input = {
    id: "A",
    name: "arched door",
    width: part.finishedDims.widthMm,
    height: part.finishedDims.heightMm,
    thickness: part.thicknessMm,
    count: 1,
    cncOps: part.cncOps,
  };
  const sheet = optimizeFreeformNesting(
    convertOrderPartsToFreeformParts([input]).parts,
    { sheetWidthMm: 900, sheetHeightMm: 500, edgeClearanceMm: 10 },
  ).sheets[0]!;
  expect(sheet.parts[0]!.rotationDeg).toBe(90);
  const { operations, skipped } = projectSheetOperations(sheet, [input]);
  expect(skipped).toEqual([]);
  expect(operations).toHaveLength(3);
  const drills = operations.filter((o) => o.drill);
  expect(drills[1]!.drill!.center.x - drills[0]!.drill!.center.x).toBeCloseTo(
    128,
  );
  const file = await buildFreeformSheetDxf(sheet, {}, operations);
  expect(file.content).toContain("OP_REVIEW_OUTLINE_16MM");
  expect(file.content).toContain("OP_REVIEW_DRILL_THROUGH_FRONT_16MM");
});
it("does not treat an L as a full rectangle in the floor plan", () => {
  const rows = [
    roomUnit(defaults("corner"), draft),
    roomUnit({ ...defaults("base"), width: 320, depth: 300 }, draft),
  ];
  const room = rectangle();
  room.placements = rows.map((r, i) => ({
    rowId: r.studioRowId,
    wall: 0,
    start: i * 630,
    bottom: 0,
    setback: i * 650,
  }));
  expect(checkedRoom(room, rows)).toEqual(room);
  room.placements[1]!.setback = 500;
  expect(() => checkedRoom(room, rows)).toThrow(/تداخل/);
});
it("keeps hinge cups on solid frame stock, away from the glazed opening", () => {
  const form = defaults("tower");
  form.bays[0]!.front = "GLASS_DOOR";
  const base = roomUnit(form, draft),
    part = assemblyOf(base).parts.find((p) => p.semanticRole === "DOOR")!;
  const pattern = {
    kind: "hinge" as const,
    side: "left" as const,
    count: 3,
    edgeMm: 24,
    endMm: 100,
    diameterMm: 35,
    depthMm: 11,
  };
  const row = withHardware(draft, base, part.partId, pattern);
  const raw = studioPlanToWizardNestingParts(
    compile(row),
  ).nestableRawParts.find((p) => p.partKey === part.partKey)!;
  expect(faceDrawing(raw)?.match(/CIRCLE/g)).toHaveLength(3);
  expect(faceDrawing(raw)).toContain("CUT_FRONT_THROUGH");
  expect(() =>
    withHardware(draft, base, part.partId, { ...pattern, edgeMm: 55 }),
  ).toThrow();
});
it("includes the worktop sink opening in the DXF", () => {
  const row = roomUnit(defaults("sink"), draft);
  const raw = studioPlanToWizardNestingParts(
    compile(row),
  ).nestableRawParts.find((p) => p.partKey === "countertop")!;
  expect(faceDrawing(raw)).toContain("CUT_FRONT_THROUGH");
});
