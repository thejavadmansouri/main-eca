import { it, expect } from "vitest";
import {
  compileStudioDraftToOrderPlan,
  studioDraftSchema,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { measurements, calibrateRoom } from "./calibrate-room";
import { formOf, roomUnit, defaults } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { useStudioStore } from "./studio-store";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { faceFiles } from "./room-exchange";
const empty = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const draft = {
  ...empty,
  rows: [
    roomUnit(defaults("base"), empty),
    roomUnit(defaults("drawers"), empty),
  ],
};
const cal = {
  ...measurements(empty),
  stockTolerance: 0.4,
  backStock: "hdf_8mm" as const,
  sheet: 15.8,
  drawerSide: 15.6,
  back: 7.8,
  drawerBottom: 7.9,
  bodyEdge: 0.4,
  faceEdge: 1.2,
  deduct: true,
  web: 2,
  cupEdge: 22,
  cupEnd: 90,
  cupDepth: 12,
  hinges: true,
  slides: true,
  slideGap: 12.7,
  slideFront: 41,
  slidePitch: 64,
  slideHeight: 30,
  slideDepth: 7,
  doorMiddle: 3,
  doorSide: 2.5,
  doorVertical: 3,
  drawerEdge: 1.5,
  drawerGap: 2.2,
  shelfGap: 0.5,
  cutter: 6,
  kerf: 3.1,
};
function parts(d: StudioDraft) {
  const plan = compileStudioDraftToOrderPlan(d, { orderId: "room" });
  expect(plan.dfm.issues.filter((i) => i.severity === "BLOCKED")).toEqual([]);
  return studioPlanToWizardNestingParts(plan).nestableRawParts;
}
it("regenerates installed geometry, blanks and holes at measured sizes", () => {
  const d = calibrateRoom(draft, cal);
  const p = parts(d);
  const pick = (key: string) => p.find((a) => a.partKey === key)!;
  const first = pick("zone-base-door-1");
  expect(first.thicknessMm).toBe(15.8);
  expect(first.finishedDims).toEqual({ widthMm: 380.2, heightMm: 738.2 });
  expect(first.cutDims).toEqual({ widthMm: 377.8, heightMm: 735.8 });
  expect(
    first.cncOps?.map((o) => [o.centerXMm, o.centerYMm, o.depthMm, o.face]),
  ).toEqual([
    [22, 90, 12, "BACK"],
    [22, 648.2, 12, "BACK"],
  ]);
  expect(pick("shelf-bay-base-1").finishedDims.widthMm).toBe(767.4);
  expect(pick("shelf-bay-base-1").cutDims.heightMm).toBeCloseTo(
    pick("shelf-bay-base-1").finishedDims.heightMm - 0.4,
  );
  expect(
    pick("zone-base-drawer-1-side-left").cncOps?.map((o) => [
      o.centerXMm,
      o.centerYMm,
      o.depthMm,
    ]),
  ).toEqual([
    [30, 41, 7],
    [30, 105, 7],
  ]);
  expect(pick("zone-base-drawer-1-side-right").cncOps?.[0]?.face).toBe("BACK");
  expect(pick("zone-base-drawer-1-back").finishedDims.widthMm).toBe(411.8);
  expect(pick("zone-base-drawer-1-front").finishedDims.widthMm).toBe(465.4);
  expect(pick("zone-base-drawer-1-bottom").thicknessMm).toBe(7.9);
  expect(p.some((x) => x.thicknessMm === 7.8)).toBe(true);
  const reopened = studioDraftSchema.parse(JSON.parse(JSON.stringify(d)));
  expect(parts(reopened).map((x) => [x.cutDims, x.cncOps])).toEqual(
    p.map((x) => [x.cutDims, x.cncOps]),
  );
});
it("refuses invalid dimensions and locked rows without changing history", () => {
  const get = useStudioStore.getState;
  get().loadDraft(draft);
  const before = get().draft;
  expect(() => get().calibrateRoom({ ...cal, cupDepth: 14.5 })).toThrow();
  expect(() => get().calibrateRoom({ ...cal, slidePitch: 900 })).toThrow();
  expect(get().draft).toBe(before);
  expect(() =>
    calibrateRoom(
      { ...draft, rows: [{ ...draft.rows[0]!, locked: true }] },
      cal,
    ),
  ).toThrow(/قفل/);
  get().calibrateRoom(cal);
  expect(get().draft.workshopStandards?.roomCalibration).toEqual(cal);
  get().undo();
  expect(get().draft.workshopStandards?.roomCalibration).toBeUndefined();
  get().redo();
  expect(get().draft.workshopStandards?.roomCalibration).toEqual(cal);
});
it("updates automatic drilling once, supports no deduction and applies to new units", () => {
  const d = calibrateRoom(calibrateRoom(draft, cal), {
    ...cal,
    cupCount: 3,
    deduct: false,
  });
  const added = roomUnit(defaults("base"), d);
  const a = parts({ ...d, rows: [added] }).find(
    (x) => x.partKey === "zone-base-door-1",
  )!;
  expect(a.cncOps).toHaveLength(3);
  expect(a.cutDims).toEqual(a.finishedDims);
  expect(a.edgeBandsMm?.L1).toBe(1.2);
  const reset = calibrateRoom(d, { ...cal, hinges: false, slides: false });
  expect(parts(reset).flatMap((x) => x.cncOps ?? [])).toHaveLength(0);
});
import { withHardware } from "./board-hardware";
import { stockFace } from "./room-stock";
import { fitRunner, products } from "./room-products";
it("aligns raw DXF, raw CAM and drilling CSV while keeping installed references", () => {
  const d = calibrateRoom(draft, cal);
  const door = parts(d).find((p) => p.partKey === "zone-base-door-1")!;
  const files = faceFiles([door], d);
  const txt = (name: string) => files.find((x) => x.name === name)!.content;
  expect(door.cutDatum).toEqual({ x: 1.2, y: 1.2 });
  expect(files[0]!.content).toContain("10\r\n20.8\r\n20\r\n88.8");
  expect(files[0]!.content).toContain("STOCK_OUTLINE");
  expect(txt("drilling.csv")).toContain('"20.8","88.8"');
  expect(JSON.parse(txt("manifest.json")).parts[0].operations).toEqual(
    stockFace(door).cncOps,
  );
  expect(stockFace(stockFace(door))).toEqual(stockFace(door));
  expect(door.cncOps?.[0]?.centerXMm).toBe(22);
});
it("keeps a custom cup on the first leaf and recomputes the automatic one after resize", () => {
  const d = calibrateRoom(draft, cal);
  const row = d.rows[0]!;
  const door = assemblyOf(row).parts.find((p) => p.semanticRole === "DOOR")!;
  const custom = withHardware(d, row, door.partId, {
    kind: "hinge",
    side: "left",
    edgeMm: 23,
    endMm: 110,
    count: 2,
    diameterMm: 35,
    depthMm: 11,
  });
  const updated = calibrateRoom(
    { ...d, rows: [custom] },
    { ...cal, cupCount: 3 },
  );
  const resized = roomUnit(
    { ...formOf(custom)!, width: 900 },
    updated,
    updated.rows[0],
  );
  const leaves = parts({ ...updated, rows: [resized] }).filter((p) =>
    p.partKey?.includes("door-"),
  );
  expect(leaves[0]!.cncOps).toHaveLength(2);
  expect(leaves[0]!.cncOps![0]).toMatchObject({
    centerXMm: 23,
    centerYMm: 110,
    depthMm: 11,
  });
  expect(leaves[1]!.cncOps).toHaveLength(3);
  expect(leaves[1]!.cncOps![0]?.centerXMm).toBeCloseTo(
    leaves[1]!.finishedDims.widthMm - 22,
  );
});
it("leaves branded runners in charge of their box and omits generic bores on that box", () => {
  const d = calibrateRoom(draft, { ...cal, slideGap: 14 });
  const row = d.rows[1]!;
  const front = assemblyOf(row).parts.find(
    (p) => p.semanticRole === "DRAWER_FRONT",
  )!;
  const fitted = fitRunner(
    d,
    row,
    front,
    products.find((x) => x.category === "runner")!,
  );
  const boxes = parts({ ...d, rows: [fitted] });
  const side = boxes.find((p) => p.partKey === "zone-base-drawer-1-side-left")!;
  expect(side.finishedDims.heightMm).toBe(450);
  expect(side.cncOps ?? []).toHaveLength(0);
  expect(
    boxes.find((p) => p.partKey === "zone-base-drawer-2-side-left")!.cncOps,
  ).toHaveLength(2);
});
it("blocks stock mismatches and an oversized tool, retains valid small drills with a larger router", () => {
  expect(() => calibrateRoom(draft, { ...cal, stockTolerance: 0.1 })).toThrow();
  const sink = roomUnit(defaults("sink"), empty);
  expect(() =>
    calibrateRoom({ ...empty, rows: [sink] }, { ...cal, cutter: 22 }),
  ).toThrow();
  const d = calibrateRoom({ ...empty, rows: [sink] }, cal);
  expect(
    parts(d).some((p) => p.cncOps?.some((op) => op.type === "RECT_CUTOUT")),
  ).toBe(true);
});
