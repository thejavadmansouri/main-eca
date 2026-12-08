import { expect, it } from "vitest";
import { optimizeMultiMaterial } from "./nesting-engine";
import { getBlumSampleDxfContent, parseBlumDxf } from "./dxf-importer";
import { generateDefaultWorkflow, type WorkflowStep } from "./workflow-generator";

const options = { sheetWidth: 100, sheetHeight: 100, trim: 0, kerf: 0, deductPvc: false, rotationMode: "lock" } as const;
const strip = (width: number, thickness = 16) => ({
  name: "strip", width, height: 100, count: 1, materialId: "white_16", thickness,
});

it("preserves the custom workflow and independent step state for each nested copy", () => {
  const steps: WorkflowStep[] = [{
    id: "inspect", stationCode: "QC_PACK", title: "بازبینی شیار", stationBadge: "کنترل",
    active: true, done: false, note: "با نقشه تطبیق داده شود",
  }];
  const result = optimizeMultiMaterial([{ ...strip(40), count: 2, customWorkflowSteps: steps }], options);
  const copies = result.groups[0].sheets[0].parts;
  expect(copies.map(piece => piece.workflow)).toEqual([steps, steps]);
  copies[0].workflow![0].done = true;
  expect(copies[1].workflow![0].done).toBe(false);
  expect(steps[0].done).toBe(false);
});

it("uses the existing default workflow for absent and empty custom steps", () => {
  const part = strip(40);
  const result = optimizeMultiMaterial([part, { ...part, customWorkflowSteps: [] }], options);
  const workflow = generateDefaultWorkflow(part);
  expect(result.groups[0].sheets[0].parts.map(piece => piece.workflow)).toEqual([workflow, workflow]);
});

it("reports only the free space after the final placement", () => {
  const result = optimizeMultiMaterial([strip(40), strip(40), strip(10)], options);
  expect(result.groups[0].sheets[0].offcuts).toEqual([{ x: 90, y: 0, width: 10, height: 100 }]);
});

it("keeps different thicknesses on separate sheets for the same material ID", () => {
  const result = optimizeMultiMaterial([strip(40), strip(40, 18)], options);
  expect(result.groups.map(group => group.sheets.map(sheet => sheet.parts.map(part => part.thickness))))
    .toEqual([[[16]], [[18]]]);
});

it("fills earlier sheets before opening another", () => {
  const result = optimizeMultiMaterial([60, 60, 40, 40].map(width => strip(width)), options);
  expect(result.groups[0].sheets.map(sheet => sheet.parts.map(part => part.width))).toEqual([[60, 40], [60, 40]]);
});

it("carries the 3 mm DXF backing board thickness into the sheet layout", () => {
  const drawing = getBlumSampleDxfContent().replace("دیواره راست یونیت", "فیبر");
  const { parts } = parseBlumDxf(drawing);
  const board = parts.find(part => part.materialId === "fiber_3");
  expect(board?.thickness).toBe(3);
  const result = optimizeMultiMaterial(parts);
  expect(result.groups.find(group => group.materialId === "fiber_3")?.sheets[0].parts[0].thickness).toBe(3);
});
