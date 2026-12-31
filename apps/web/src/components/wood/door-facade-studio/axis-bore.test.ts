import { it, expect } from "vitest";
import {
  compileFittings,
  compileStudioDraftToOrderPlan,
  studioDraftSchema,
  type RoomFitting,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { defaults, roomUnit } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { setRoomFittings } from "./room-hardware";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";

const project = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const row = roomUnit(defaults("base"), project),
  part = assemblyOf(row).parts.find((p) => p.semanticRole === "DOOR")!;
const fitting: RoomFitting = {
  id: "a",
  face: "FRONT",
  name: "زاویه",
  tilt: 45,
  azimuth: 30,
  diameter: 8,
  through: true,
  depth: 8,
  count: 1,
  x: 65,
  y: 90,
  dx: 0,
  dy: 0,
};
function build(change: Partial<RoomFitting> = {}) {
  const r = {
    ...row,
    spec: {
      ...row.spec,
      parts: assemblyOf(row).parts.map((p) =>
        p === part
          ? {
              ...p,
              metadata: {
                ...p.metadata,
                roomFittings: [{ ...fitting, ...change }],
              },
            }
          : p,
      ),
    },
  };
  const d = studioDraftSchema.parse(
    JSON.parse(JSON.stringify({ ...project, rows: [r] })),
  );
  const plan = compileStudioDraftToOrderPlan(d, { orderId: "check" });
  expect(
    plan.dfm.issues.some(
      (i) =>
        i.code === "UNSUPPORTED_EXPORTER_OPERATION" && i.severity === "BLOCKED",
    ),
  ).toBe(true);
  const parts = studioPlanToWizardNestingParts(plan).nestableRawParts;
  const p = parts.find((p) => p.partKey === part.partKey)!;
  return { p, op: p.cncOps!.find((o) => o.type === "AXIS_BORE")! };
}
it("preserves oblique entry and axis through nesting and front-datum CAM exchange", () => {
  const { p, op } = build();
  expect(p.requiresCnc || p.isCnc).toBeTruthy();
  expect(op.endXMm).toBeCloseTo(65 + 16 * Math.cos(Math.PI / 6), 5);
  expect(op.endYMm).toBeCloseTo(98, 5);
  expect(op.endZMm).toBeCloseTo(0, 6);
  expect(op.axialLengthMm).toBeCloseTo(16 * Math.SQRT2, 5);
  expect(() =>
    setRoomFittings({ ...project, rows: [row] }, row, part.partId, [fitting]),
  ).toThrow(/AXIS_BORE/);
});
it("uses the back datum and preserves axial blind length", () => {
  const { op } = build({ face: "BACK", through: false, azimuth: 90 });
  expect(op.entryZMm).toBe(0);
  expect(op.endZMm).toBeCloseTo(Math.sqrt(32));
  expect(op.endYMm).toBeCloseTo(90 + Math.sqrt(32));
});
it("rejects an exit past the edge, crossing bores, bottom breakthrough and horizontal axes", () => {
  for (const x of [
    { x: 10, azimuth: 180 },
    { count: 2, dx: 13, azimuth: 0 },
    { depth: 18, through: false },
    { tilt: 90 },
  ])
    expect(() =>
      compileFittings(
        [{ ...fitting, ...x }],
        [],
        undefined,
        "p",
        600,
        600,
        16,
        4,
      ),
    ).toThrow();
});
