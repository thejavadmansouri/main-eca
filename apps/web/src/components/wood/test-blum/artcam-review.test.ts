import { expect, it } from "vitest";
import { checkArtcamOrder, buildArtcamReviewFiles } from "./artcam-review";
import { convertOrderPartsToFreeformParts } from "./cnc-order-parts";
import { optimizeFreeformNesting } from "./freeform-nesting";
import { parseArtcamHierarchicalDxf } from "./workshop-cnc-importer";

const project = { projectId: "test", revision: 8, planRevision: 12, engineVersion: "test", warnings: [] };
const panel = { id: "A", name: "front", width: 180, height: 90, material: "MDF",
  materialId: "plain", thickness: 16, count: 2, allowRotation: false };
const pocket = { type: "CUSTOM_POLYGON", face: "FRONT", through: false, depthMm: 6,
  vertices: [{xMm:10,yMm:15},{xMm:70,yMm:15},{xMm:50,yMm:55}] };
const back = { type: "CIRCULAR_HOLE", hardware: "hinge", face: "BACK", through: false,
  centerXMm: 40, centerYMm: 45, diameterMm: 35, depthMm: 12 };
const inputs = [
  { ...panel, cncOps: [pocket] },
  { ...panel, id: "B", count: 1, thickness: 18, cncOps: [back] },
  { ...panel, id: "C", count: 1, materialId: "walnut", cncOps: [] },
];
const original = convertOrderPartsToFreeformParts(inputs);
const nest = (parts = original.parts) => optimizeFreeformNesting(parts, {
  sheetWidthMm: 500, sheetHeightMm: 320, edgeClearanceMm: 10, minSeparationMm: 8,
});
const check = (result = nest()) => checkArtcamOrder(result, inputs, original);

it("separates stock by thickness, material and product, keeping equal-stock copies together", () => {
  const result = nest();
  expect(result.sheets.map(s => [s.stock?.materialId,s.stock?.thicknessMm,s.parts.map(p=>p.id)]))
    .toEqual([["plain",16,["A-1","A-2"]],["plain",18,["B-1"]],["walnut",16,["C-1"]]]);
  const differentProduct = { ...original.parts[0], id: "D", count: 1, materialProductId: "special" };
  expect(nest([...original.parts,differentProduct]).totalSheets).toBe(4);
  expect(check(result)).toMatchObject({ issues: [], required: 4, matched: 4, operationCount: 3 });
});

it("exports every closed sheet and binds each pocket and back bore to its copy and revision", async () => {
  const files = await buildArtcamReviewFiles(check(),project);
  expect(files).toHaveLength(4);
  const report = JSON.parse(files[3].content);
  expect(report).toMatchObject({ ...project, origin: "bottom-left", unit: "mm", pieceCount: 4, operationCount: 3 });
  for (const [index,file] of files.slice(0,3).entries()) {
    expect(report.sheets[index].file).toBe(file.name);
    expect(file.content).not.toContain("SHEET_BORDER");
    expect(file.content).toContain("REVIEW ONLY");
    const imported = parseArtcamHierarchicalDxf(file.content,file.name).parts;
    expect(imported.reduce((sum,p) => sum+p.count,0)).toBe(index === 0 ? 2 : 1);
    // The hierarchical importer reads polylines. Check the native bore entity separately.
    expect(imported[0].designSnapshot?.geometry.primitives).toHaveLength(index === 0 ? 2 : 1);
    const circles = file.content.replace(/\r/g, "").split("\n0\n").filter(e => e.startsWith("CIRCLE\n"));
    expect(circles).toHaveLength(index === 1 ? 1 : 0);
    if (index === 1) {
      expect(circles[0]).toContain("\n40\n17.5");
      expect(circles[0]).toContain("\n10\n50\n20\n265");
    }
  }
  expect(report.sheets[0].pieces[0].boundsMm).toEqual({ left: 10, bottom: 220, width: 180, height: 90 });
  expect(report.sheets[0].operations[1]).toMatchObject({pieceId:"A-2",depthMm:6,remainingMm:10});
  expect(report.sheets[1].operations[0]).toMatchObject({pieceId:"B-1",face:"BACK",diameterMm:35,remainingMm:6});
  expect(files[0].content).toContain("OP_REVIEW_POCKET_6MM");
  expect(files[1].content).toContain("OP_REVIEW_DRILL_BACK_12MM");
  expect(files[2].content).not.toContain("OP_REVIEW");
});

it("rejects deleted, duplicate, extra, unplaced and mismatched pieces without modifying the order", async () => {
  const snapshot = JSON.stringify(inputs);
  const duplicate = nest();
  duplicate.sheets[0].parts[1] = duplicate.sheets[0].parts[0];
  const badStock = nest();
  badStock.sheets[0].stock!.thicknessMm = 18;
  const rotated = nest();
  rotated.sheets[0].parts[0].rotationDeg = 90;
  for (const result of [duplicate, badStock, rotated, nest(original.parts.slice(1)),
    nest([...original.parts, {name:"extra",kind:"rect",count:1,widthMm:50,heightMm:50}]),
    optimizeFreeformNesting(original.parts,{ sheetWidthMm:100, sheetHeightMm:200 })]) {
    const review = check(result);
    expect(review.issues.length).toBeGreaterThan(0);
    await expect(buildArtcamReviewFiles(review, project)).rejects.toThrow();
  }
  expect(JSON.stringify(inputs)).toBe(snapshot);
});

it("prevents partial archives when an operation on a later sheet cannot be projected", () => {
  const bad = inputs.map(p => p.id === "B" ? { ...p, cncOps:[{ ...back, depthMm:18 }] } : p);
  const review = checkArtcamOrder(nest(),bad,original);
  expect(review.sheets[0].skipped).toEqual([]);
  expect(review.sheets[1].skipped).toEqual(["front"]);
  expect(review.issues).toHaveLength(1);
});

it("flags incompatible catalog thickness without silently substituting another material", () => {
  const mismatch = [{ ...panel, materialId:"raw_mdf_16", thickness:18 }];
  const converted = convertOrderPartsToFreeformParts(mismatch);
  const result = nest(converted.parts);
  expect(checkArtcamOrder(result, mismatch, converted).issues[0]).toContain("سازگار نیست");
  expect(result.sheets[0].stock).toMatchObject({materialId:"raw_mdf_16",thicknessMm:18});
});
