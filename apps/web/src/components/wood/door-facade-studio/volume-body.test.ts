import { it, expect } from "vitest";
import {
  studioDraftSchema,
  compileStudioDraftToOrderPlan,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { roomUnit, defaults, rectangle } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { fitCabinet, shapeBody, placeVolume } from "./volume-body";
import { tapered, readVolume, envelope } from "./solid-envelope";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { faceFiles } from "./room-exchange";
import { useStudioStore } from "./studio-store";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const shape = tapered(1200, 1800, [620, 550, 380, 420]);
it("reprofiles every board and retains its production outline after reload", () => {
  const body = shapeBody(shape, 2, 3, draft);
  expect(body.panels).toHaveLength(7);
  expect(body.panels.every((p) => p.min < p.max)).toBe(true);
  const { row, plan } = placeVolume(body, rectangle(), draft, 0, 100, 0, 0);
  const saved = studioDraftSchema.parse(
    JSON.parse(JSON.stringify({ ...draft, rows: [row], roomPlan: plan })),
  );
  const p = compileStudioDraftToOrderPlan(saved, { orderId: "check" });
  const raw = studioPlanToWizardNestingParts(p).nestableRawParts;
  const contours = raw.filter((i) =>
    i.cncOps?.some((o) => o.type === "PANEL_OUTLINE"),
  );
  expect(contours.length).toBe(7);
  expect(
    faceFiles(raw, saved).filter((f) => f.name.endsWith(".dxf")),
  ).toHaveLength(raw.length);
  const parts = assemblyOf(row).parts;
  expect(
    parts.find((p) => p.semanticRole === "TOP")!.dimsMm.heightMm,
  ).toBeLessThan(
    parts.find((p) => p.semanticRole === "BOTTOM")!.dimsMm.heightMm,
  );
  const store = useStudioStore.getState;
  store().loadDraft(draft);
  store().editRoom(plan, row);
  store().undo();
  expect(store().draft.rows).toHaveLength(0);
  store().redo();
  expect(store().draft.roomPlan).toEqual(plan);
});
it("rejects open meshes, collisions, zero depth and oversized gaps", () => {
  expect(() => envelope([])).toThrow();
  expect(() => readVolume(new ArrayBuffer(8), false)).toThrow();
  expect(() => shapeBody(shape, 400, 1, draft)).toThrow();
  expect(() => tapered(1000, 1800, [100, 0, 100, 100])).toThrow();
  const b = shapeBody(shape, 3, 2, draft);
  expect(() => placeVolume(b, rectangle(), draft, 0, 3500, 0, 0)).toThrow();
  expect(draft.rows.length).toBe(0);
});
it("leaves a rectangular volume rectangular", () => {
  const b = shapeBody(tapered(900, 1600, [450, 450, 450, 450]), 5, 1, draft);
  expect(b.frame.w).toBe(890);
  expect(b.frame.h).toBe(1590);
  expect(b.totalDepth).toBe(440);
  expect(b.panels.every((p) => p.min === p.max)).toBe(true);
});

it("rebuilds an existing cabinet rather than duplicating it, conserving the facade", () => {
  const old = roomUnit(defaults("base"), draft);
  const d = { ...draft, rows: [old] };
  const room = rectangle();
  room.placements = [{ wall: 0, start: 0, bottom: 0, rowId: old.studioRowId }];
  const body = fitCabinet(tapered(1000, 1200, [650, 610, 560, 540]), 3, d, old);
  const next = placeVolume(body, room, d, 0, 10, 0, 0);
  expect(next.plan.placements).toHaveLength(1);
  expect(next.row.studioRowId).toBe(old.studioRowId);
  expect(body.frame.w).toBe(994);
  expect(body.totalDepth).toBeLessThan(540);
  expect(
    assemblyOf(next.row).parts.filter((p) => p.semanticRole === "DOOR").length,
  ).toBe(assemblyOf(old).parts.filter((p) => p.semanticRole === "DOOR").length);
  expect(() => fitCabinet(shape, 3, d, { ...old, locked: true })).toThrow();
});
