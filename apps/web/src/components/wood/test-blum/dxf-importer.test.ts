import { describe, it, expect } from "vitest";
import { parseBlumDxf, getBlumSampleDxfContent, parseDxfGroupCodes } from "./dxf-importer";
import { optimizeMultiMaterial } from "./nesting-engine";
import { generateDefaultWorkflow } from "./workflow-generator";

describe("Blum DXF Importer for Kardo AI", () => {
  it("correctly parses DXF group codes", () => {
    const raw = "0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF";
    const groups = parseDxfGroupCodes(raw);
    expect(groups.length).toBe(4);
    expect(groups[0]).toEqual({ code: 0, value: "SECTION" });
    expect(groups[1]).toEqual({ code: 2, value: "ENTITIES" });
    expect(groups[2]).toEqual({ code: 0, value: "ENDSEC" });
    expect(groups[3]).toEqual({ code: 0, value: "EOF" });
  });

  it("parses the standard Blum test cabinet DXF with all units and CNC holes", () => {
    const sample = getBlumSampleDxfContent();
    const result = parseBlumDxf(sample, "cabinet-test.dxf");

    expect(result.totalPartsCount).toBe(7);
    expect(result.warnings.length).toBe(0);
    expect(result.projectName).toBe("کابینت زمینی دو درب تست بلوم");
    expect(result.hasCncOperations).toBe(true);

    // بررسی ابعاد و نام قطعات
    const doorParts = result.parts.filter((p) => p.isDoor);
    expect(doorParts.length).toBe(2);
    expect(doorParts[0].length).toBe(716);
    expect(doorParts[0].width).toBe(446);
    expect(doorParts[0].isCnc).toBe(true);
    expect(doorParts[0].edges?.top).toBe(true);
    expect(doorParts[0].edges?.left).toBe(true);
    expect(doorParts[0].edges?.right).toBe(true);
    expect(doorParts[0].edges?.bottom).toBe(true);
    expect(doorParts[0].material).toContain("هایگلاس");

    // بررسی دیواره‌های بدنه
    const sideRight = result.parts.find((p) => p.name.includes("دیواره راست"));
    expect(sideRight).toBeDefined();
    expect(sideRight?.length).toBe(720);
    expect(sideRight?.width).toBe(560);
    expect(sideRight?.isCnc).toBe(true); // چون سوراخ کاسه لولا دارد
    expect(sideRight?.notes).toContain("۳۵mm");

    // بررسی کف یونیت
    const bottom = result.parts.find((p) => p.name.includes("کف یونیت"));
    expect(bottom).toBeDefined();
    expect(bottom?.length).toBe(868);
    expect(bottom?.width).toBe(560);
  });

  it("feeds imported DXF parts directly into Kardo AI nesting engine and workflow generator", () => {
    const sample = getBlumSampleDxfContent();
    const result = parseBlumDxf(sample, "cabinet-test.dxf");
    expect(result.parts.length).toBe(7);

    const nesting = optimizeMultiMaterial(result.parts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
      kerf: 4,
      trim: 10,
    });

    expect(nesting.grandTotalParts).toBe(7);
    expect(nesting.grandTotalSheets).toBeGreaterThanOrEqual(1);
    expect(nesting.overallEfficiency).toBeGreaterThan(0);

    // بررسی هدایت قطعات درب به CNC و نوار لبه
    const doorPart = result.parts.find((p) => p.isDoor);
    expect(doorPart).toBeDefined();
    const workflow = generateDefaultWorkflow(doorPart!);
    expect(workflow.some((s) => s.stationCode === "CNC")).toBe(true);
    expect(workflow.some((s) => s.stationCode === "EDGE")).toBe(true);
    expect(workflow[0].stationCode).toBe("SAW");
  });

  it("handles empty or corrupt DXF gracefully with warning", () => {
    const result = parseBlumDxf("0\nSECTION\n0\nENDSEC", "empty.dxf");
    expect(result.totalPartsCount).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

it("counts closed CUT_OUTER line contours independently of the sheet border", () => {
  function rectangle(layer: string, x: number, width: number) {
    const pts = [[x, 0], [x + width, 0], [x + width, 80], [x, 80]];
    return pts.map(([x1, y1], i) => {
      const [x2, y2] = pts[(i + 1) % 4];
      return ["0", "LINE", "8", layer, "10", x1, "20", y1, "11", x2, "21", y2].join("\n");
    }).reverse().join("\n");
  }
  const drawing = ["0\nSECTION\n2\nENTITIES", rectangle("SHEET_BORDER", 0, 500),
    rectangle("CUT_OUTER", 10, 40), rectangle("CUT_OUTER", 70, 100), "0\nENDSEC\n0\nEOF"].join("\n");
  expect(parseBlumDxf(drawing).parts.map(p => p.width)).toEqual([40, 80]);
});
