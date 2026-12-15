import { expect, it } from "vitest";
import type { DimensionInput } from "@warehouse-os/wood-engine/dimensions";
import fixtures from "../../../../../../packages/wood-engine/test/dimensions.json";
import { applyEdgeDeduction } from "./edge-deduction";
import { computePartEngineeringMetrics } from "./QuickEntrySchematicPreview";
import { optimizeMultiMaterial } from "./nesting-engine";

const preview = {
  thicknessMm: 18, count: 1, itemKind: "DOOR", hingeSide: "none", pvcCode: "0",
  steelStrip: "none", liner: "none", hasCnc: false,
} as const;

it.each(fixtures)("web preview and nesting agree on $name", ({ input, cutDims }) => {
  const { finishedDims, edgeBandsMm: bands = {}, ...allowances }: DimensionInput = input;
  const edgeThicknessBySide = { top: bands.L1, bottom: bands.L2, left: bands.W1, right: bands.W2 };
  const edges = {
    top: !!bands.L1, bottom: !!bands.L2, left: !!bands.W1, right: !!bands.W2,
  };
  const [cut] = applyEdgeDeduction([{
    name: "test", count: 1, width: finishedDims.widthMm, height: finishedDims.heightMm,
    edges, edgeThicknessBySide, ...allowances,
  }]);
  expect({ widthMm: cut.width, heightMm: cut.height }).toEqual(cutDims);
  expect(applyEdgeDeduction([cut])).toEqual([cut]);
  const metrics = computePartEngineeringMetrics({
    ...preview, ...finishedDims, ...allowances, pvcEdges: edges, edgeThicknessBySide,
  });
  expect(metrics.dimensions.cutDims).toEqual(cutDims);
});

it("blocks an impossible core without manufacturing a placeholder", () => {
  const metrics = computePartEngineeringMetrics({ ...preview, widthMm: 3, heightMm: 100, pvcCode: "4" });
  expect(metrics.dimensions.status).toBe("BLOCKED");
  expect(metrics.cutWidthMm).toBeNull();
  expect(() => applyEdgeDeduction([{ name: "test", count: 1, width: 3, height: 100, pvcCode: "4" }]))
    .toThrow(expect.objectContaining({ status: "BLOCKED" }));
});

it("reports each blocked piece, keeps valid cuts and skips non-nestable assemblies", () => {
  const part = { name: "part", width: 400, height: 750, count: 1, materialId: "white_16" };
  const plan = optimizeMultiMaterial([
    part, { ...part, width: 3, pvcCode: "4", count: 2 },
    { ...part, name: "assembly", sheetNestable: false },
  ]);
  expect(plan.groups[0].totalPartsCount).toBe(3);
  expect(plan.groups[0].placedPartsCount).toBe(1);
  expect(plan.groups[0].unplacedParts.map(p => p.dimensions?.status)).toEqual(["BLOCKED", "BLOCKED"]);
});
