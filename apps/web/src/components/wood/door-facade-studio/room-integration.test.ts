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
import { roomUnit, defaults, formOf, rectangle } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { faceFiles } from "./room-exchange";
import { useStudioStore } from "./studio-store";
import { estimate, productionDefaults } from "./room-estimate";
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
it("applies a round wall penetration in the backing and changes the datum after a move, undo and reload", () => {
  const d = scene();
  const cache = createIncrementalCompileCache(opts.orderId);
  const refresh = () => compileStudioDraftIncremental(d, opts, cache).plan;
  const first = refresh();
  good(first);
  const b = raw(first).find((x) => x.partKey === "back-panel")!;
  expect(b.cncOps).toHaveLength(1);
  const op = b.cncOps![0]!;
  expect(op).toMatchObject({
    centerXMm: 209,
    diameterMm: 54,
    through: true,
    depthMm: 16,
  });
  expect(b.canonicalStationCodes).toContain("CNC");
  expect(faceFiles([b], d)[0]!.content).toContain("CIRCLE");
  d.roomPlan!.placements[0]!.start = 120;
  expect(
    raw(refresh()).find((x) => x.partKey === "back-panel")!.cncOps![0]!
      .centerXMm,
  ).toBe(189);
  const saved = studioDraftSchema.parse(JSON.parse(JSON.stringify(d)));
  expect(
    raw(compile(saved)).find((x) => x.partKey === "back-panel")!.cncOps,
  ).toEqual(raw(refresh()).find((x) => x.partKey === "back-panel")!.cncOps);
  const get = useStudioStore.getState;
  get().loadDraft(saved);
  get().editRoom({ ...saved.roomPlan!, utilities: [] });
  expect(get().compiledPlan.bomItems.flatMap((x) => x.cncOps)).toHaveLength(0);
  get().undo();
  expect(get().compiledPlan.bomItems.flatMap((x) => x.cncOps)).toHaveLength(1);
  get().redo();
  expect(get().compiledPlan.bomItems.flatMap((x) => x.cncOps)).toHaveLength(0);
});
it("blocks clearance conflicts, edge breaches, boiler and unintended cuts", () => {
  for (const changes of [
    { cut: false },
    { x: 96 },
    { kind: "boiler" as const },
    { x: 4000 },
    { wall: 8 },
    { d: 590 },
  ]) {
    const p = compile(scene(changes));
    expect(
      p.dfm.issues.some(
        (i) => i.severity === "BLOCKED" && i.anchor.field === "utilities",
      ),
      JSON.stringify(changes),
    ).toBe(true);
  }
  const p = compile(scene({ wall: 1 }));
  good(p);
  expect(p.bomItems.flatMap((i) => i.cncOps)).toHaveLength(0);
});
it("generates an outlet through path, excluding other walls and cabinets beyond its depth", () => {
  const d = scene({ round: false, kind: "outlet", w: 100, h: 85 });
  const p = compile(d);
  good(p);
  expect(p.bomItems.flatMap((x) => x.cncOps)[0]).toMatchObject({
    type: "CUSTOM_POLYGON",
    through: true,
  });
  d.roomPlan!.placements[0]!.setback = 150;
  expect(compile(d).bomItems.flatMap((i) => i.cncOps)).toHaveLength(0);
});
it("builds four fronts with a single profiled one, two shelves, a curved top rail and a rack", () => {
  const f = defaults("cafe");
  f.bays[0]!.drawerCurves = { "2": { kind: "ROUND", riseMm: 28 } };
  const row = roomUnit(f, draft);
  const d = { ...draft, rows: [row] };
  const p = compile(d);
  good(p);
  const parts = assemblyOf(row).parts;
  expect(parts.filter((x) => x.semanticRole === "DRAWER_FRONT")).toHaveLength(
    4,
  );
  expect(parts.filter((x) => x.semanticRole === "SHELF")).toHaveLength(2);
  expect(parts.filter((x) => x.semanticRole === "STEMWARE_RACK")).toHaveLength(
    1,
  );
  expect(parts.filter((x) => x.metadata?.roomOutline)).toHaveLength(2);
  const out = raw(p);
  expect(
    out.filter((x) => x.cncOps?.some((o) => o.type === "PANEL_OUTLINE")),
  ).toHaveLength(2);
  const rebuilt = roomUnit({ ...formOf(row)!, width: 1300 }, d, row);
  expect(
    assemblyOf(rebuilt).parts.filter((x) => x.metadata?.roomOutline),
  ).toHaveLength(2);
  expect(faceFiles(out, d).filter((f) => f.name.endsWith(".dxf"))).toHaveLength(
    out.length,
  );
});
it("applies additional stations to only the requested part, calculates prices and keeps mandatory operations", () => {
  const d = scene();
  const p = compile(d);
  const b = p.bomItems.find((x) => x.partKey === "back-panel")!;
  const rate = productionDefaults();
  const steps = [...b.route.stations];
  steps.splice(steps.indexOf("ASSM"), 0, "SANDING");
  rate.routes.push({
    row: b.studioRowId,
    part: b.partId.split("/").slice(2).join("/"),
    steps,
  });
  const custom = compile({ ...d, production: rate });
  good(custom);
  expect(
    raw(custom).filter((x) => x.canonicalStationCodes.includes("SANDING")),
  ).toHaveLength(1);
  const data = estimate([b], rate);
  expect(data.missing).toBeGreaterThan(0);
  rate.materials = [...data.materials.keys()].map((id) => ({ id, rate: 1000 }));
  rate.stations = [...data.stations.keys()].map((id) => ({ id, rate: 10 }));
  rate.extras = 200;
  rate.markup = 10;
  const priced = estimate([b], rate);
  expect(priced.missing).toBe(0);
  expect(priced.total).toBe(
    Math.round(
      ((b.cutDims.widthMm * b.cutDims.heightMm) / 1000 +
        b.route.stations.length * 10 +
        200) *
        1.1,
    ),
  );
  rate.routes[0]!.steps = ["SAW"];
  expect(compile({ ...d, production: rate }).dfm.status).toBe("BLOCKED");
});
