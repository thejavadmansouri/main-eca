import { expect, it } from "vitest";
import { optimizeMultiMaterial } from "./nesting-engine";
import { getBlumSampleDxfContent, parseBlumDxf } from "./dxf-importer";

const options = { sheetWidth: 100, sheetHeight: 100, trim: 0, kerf: 0, deductPvc: false, rotationMode: "lock" } as const;
const strip = (width: number, thickness = 16) => ({
  name: "strip", width, height: 100, count: 1, materialId: "white_16", thickness,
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
