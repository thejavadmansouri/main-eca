import { expect, it, describe } from "vitest";
import { Group } from "three";
import {
  compileStudioDraftToOrderPlan,
  developDoor,
  bendSection,
  studioDraftSchema,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { defaults, roomUnit, rectangle, roomProblem } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { useStudioStore } from "./studio-store";
import { faceFiles, bendGauge } from "./room-exchange";
import { motionRig, updateMovingPart, bendGeometry } from "./room-motion";
import {
  fitRunner,
  attachProduct,
  products,
  handleTemplate,
} from "./room-products";
import { withHardware } from "./board-hardware";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const raw = (row: StudioRow) =>
  studioPlanToWizardNestingParts(
    compileStudioDraftToOrderPlan(
      { ...draft, rows: [row] },
      { orderId: "STUDIO-PREVIEW-1" },
    ),
  ).nestableRawParts;
const base = roomUnit(defaults("base"), draft);
const door = assemblyOf(base).parts.find((p) => p.semanticRole === "DOOR")!;
const bend = { direction: "CONVEX", rise: 60, k: 0.5, trim: 6 };
const data = { doorBend: bend, roomMotion: { mode: "LEFT", amount: 90 } };
const get = useStudioStore.getState;
describe("developed fronts and hardware", () => {
  for (const direction of ["CONVEX", "CONCAVE"])
    it(direction + " section and corresponding control gauge", () => {
      const b = developDoor(400, 16, { ...bend, direction, rise: 100 });
      expect(b.outerRadiusMm).toBe(250);
      expect(b.innerRadiusMm).toBe(234);
      expect(b.developedMm).toBeCloseTo(242 * 2 * Math.asin(0.8), 7);
      expect(b.blankMm).toBeGreaterThanOrEqual(b.developedMm + 12);
      expect(b.blankMm - b.developedMm - 12).toBeLessThan(0.1);
      const section = bendSection(b);
      expect(section[0]!.x).toBeCloseTo(-200);
      for (let i = 0; i < section.length / 2; i++) {
        const a = section[i]!,
          c = section.at(-1 - i)!;
        expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeCloseTo(16, 6);
      }
      const geo = bendGeometry(400, 700, 16, { ...bend, direction, rise: 100 });
      geo.computeBoundingBox();
      expect(geo.boundingBox!.max.y).toBeCloseTo(350);
      expect(geo.boundingBox!.min.y).toBeCloseTo(-350);
      geo.dispose();
      expect(bendGauge(b).match(/ARC\r\n/g)).toHaveLength(2);
    });
  it("retains installed width, exact net and the same blank through undo, reload, BOM, CSV and DXF", () => {
    get().loadDraft({ ...draft, rows: [base] });
    const changed = updateMovingPart(get().draft, base, door.partId, data);
    get().updateRow(base.studioRowId, () => changed);
    get().undo();
    expect(raw(get().draft.rows[0]!).some((p) => p.bendDevelopment)).toBe(
      false,
    );
    get().redo();
    const restored = studioDraftSchema.parse(
      JSON.parse(JSON.stringify(get().draft)),
    );
    get().loadDraft(restored);
    const row = get().draft.rows[0]!;
    const list = raw(row),
      formed = list.find((p) => p.bendDevelopment)!;
    expect(formed).toEqual(raw(changed).find((p) => p.bendDevelopment));
    const b = formed.bendDevelopment!;
    expect(b.chordMm).toBe(door.dimsMm.widthMm);
    expect(formed.finishedDims.widthMm).toBe(b.blankMm);
    expect(formed.cutDims.widthMm).toBe(b.blankMm);
    const files = faceFiles(list, restored),
      file = (key: string) => files.find((f) => f.name === key)!.content;
    const meta = JSON.parse(file("manifest.json")).parts.find(
      (p: { bend: unknown }) => p.bend,
    );
    expect(meta.mechanism).toEqual(data.roomMotion);
    expect(file(meta.file)).toContain("\r\n10\r\n" + b.blankMm + "\r\n");
    expect(file("forming.csv")).toContain("," + b.blankMm);
    expect(file(meta.gauge)).toContain("FORM_CHECK_MM");
    const larger = roomUnit({ ...defaults("base"), width: 1000 }, draft, row);
    expect(
      raw(larger).find((p) => p.bendDevelopment)?.bendDevelopment?.chordMm,
    ).toBeGreaterThan(b.chordMm);
    const room = rectangle(1000, 600);
    room.placements = [
      { rowId: base.studioRowId, start: 0, bottom: 0, wall: 0 },
    ];
    expect(roomProblem(room, [base])).toBeUndefined();
    expect(roomProblem(room, [row])).toBeTruthy();
  });
  it("rejects unbuildable bends without mutating the active project", () => {
    const before = JSON.stringify(get().draft);
    for (const extra of [
      { rise: 900 },
      { k: 1.5 },
      { minimumInsideRadius: 500 },
    ])
      expect(() =>
        updateMovingPart(draft, base, door.partId, {
          ...data,
          doorBend: { ...bend, ...extra },
        }),
      ).toThrow();
    expect(JSON.stringify(get().draft)).toEqual(before);
  });
  it("applies real cup depths and clears obsolete brand when changing hardware manually", () => {
    const config = { side: "left" as const, count: 2, end: 100, edge: 22.5 };
    const next = attachProduct(draft, base, door, products[0]!, config);
    const leaf = raw(next).find((p) => p.partKey === door.partKey)!;
    expect(
      leaf.cncOps
        ?.filter((o) => o.hardware === "hinge")
        .map((o) => [o.depthMm, o.centerXMm]),
    ).toEqual([
      [11, 22.5],
      [11, 22.5],
    ]);
    expect(() => updateMovingPart(draft, next, door.partId, data)).toThrow();
    expect(() =>
      attachProduct(draft, base, door, products[5]!, config),
    ).toThrow();
    expect(() =>
      attachProduct(draft, base, door, products[0]!, { ...config, edge: 29 }),
    ).toThrow();
    const plain = withHardware(draft, next, door.partId, null);
    expect(
      assemblyOf(plain).parts.find((p) => p.partId === door.partId)?.metadata
        ?.roomProduct,
    ).toBeUndefined();
    expect(handleTemplate(products[7]!, "a", 400, 700, true).dy).toBe(128);
  });
  it("moves the entire drawer only and resets to the original positions", () => {
    const row = roomUnit({ ...defaults("drawers"), depth: 590 }, draft);
    const parts = assemblyOf(row).parts;
    const drawer = parts.find((p) => p.semanticRole === "DRAWER_FRONT")!;
    const next = attachProduct(draft, row, drawer, products[9]!, {
      side: "left",
      count: 2,
      end: 100,
      edge: 22,
    });
    const sides = (r: StudioRow) =>
      assemblyOf(r)
        .parts.filter((p) => p.semanticRole === "DRAWER_SIDE_LEFT")
        .map((p) => p.dimsMm.heightMm);
    expect(sides(next)).toEqual([450, ...sides(row).slice(1)]);
    expect(() =>
      roomUnit({ ...defaults("drawers"), depth: 430 }, draft, next),
    ).toThrow();
    const fitted = assemblyOf(next).parts.find(
      (p) => p.partId === drawer.partId,
    )!;
    expect(sides(fitRunner(draft, next, fitted))).toEqual(sides(row));
    const group = new Group();
    for (const p of parts) {
      const node = new Group();
      node.userData = { pieceInstanceId: p.partId, partKey: p.partKey };
      group.add(node);
    }
    const rig = motionRig(group, next)[0]!;
    rig.move(0.5);
    expect(group.children.filter((c) => c.position.z === 225)).toHaveLength(5);
    rig.move(0);
    expect(group.children.every((c) => c.position.length() === 0)).toBe(true);
    expect(() =>
      updateMovingPart(draft, next, drawer.partId, {
        roomMotion: { mode: "DRAWER", amount: 500 },
      }),
    ).toThrow();
  });
});
