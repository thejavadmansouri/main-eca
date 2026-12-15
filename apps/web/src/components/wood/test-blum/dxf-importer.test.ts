import * as React from "react";
import { afterEach, beforeAll, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { parseBlumDxf, getBlumSampleDxfContent, parseDxfGroupCodes } from "./dxf-importer";
import { DxfImportCard, decodeWorkshopTextBytes } from "./DxfImportCard";
import { optimizeMultiMaterial } from "./nesting-engine";
import { generateDefaultWorkflow } from "./workflow-generator";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
});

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
    expect(result.projectName).toBe("کابینت زمینی دو درب کاردو");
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

it("keeps the real LWPOLYLINE contour order in the imported part snapshot", () => {
  const result = parseBlumDxf(getBlumSampleDxfContent(), "cabinet-test.dxf");
  const door = result.parts.find((part) => part.name.includes("درب چپ"));

  expect(door?.designSnapshot).toBeDefined();
  expect(door?.designSnapshot?.geometry.widthMm).toBe(716);
  expect(door?.designSnapshot?.geometry.heightMm).toBe(446);
  expect(door?.designSnapshot?.geometry.primitives[0]).toMatchObject({
    kind: "polyline",
    layer: "OUTLINE",
    role: "cut",
    closed: true,
    points: [
      [0, 0],
      [716, 0],
      [716, 446],
      [0, 446],
    ],
  });
});

it("traces CUT_OUTER LINE entities in connected order instead of an unordered DFS", () => {
  const corners = [
    [10, 0],
    [50, 0],
    [50, 80],
    [10, 80],
  ];
  // خطوط عمداً برعکس و با جهت‌های متناوب نوشته شده‌اند تا پیمایش DFS نامرتب را آشکار کند.
  const lines = corners
    .map(([x1, y1], i) => {
      const [x2, y2] = corners[(i + 1) % corners.length];
      return ["0", "LINE", "8", "CUT_OUTER", "10", x1, "20", y1, "11", x2, "21", y2].join("\n");
    })
    .reverse()
    .join("\n");
  const drawing = ["0\nSECTION\n2\nENTITIES", lines, "0\nENDSEC\n0\nEOF"].join("\n");

  const [part] = parseBlumDxf(drawing).parts;
  const primitive = part?.designSnapshot?.geometry.primitives[0];
  expect(primitive?.kind).toBe("polyline");
  if (primitive?.kind !== "polyline") return;

  const points = primitive.points;
  expect(points).toHaveLength(4);

  // هر دو رأس متوالی باید واقعاً یک ضلع از مستطیل را بسازند؛ پرش‌های قطری DFS ممنوع‌اند.
  const edgeLengths = points.map(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length];
    return Math.abs(x2 - x1) + Math.abs(y2 - y1);
  });
  expect(edgeLengths.sort((a, b) => a - b)).toEqual([40, 40, 80, 80]);

  // مساحت مستطیل ۴۰×۸۰ باید حفظ شود؛ ترتیب نامرتب باعث مساحت اشتباه می‌شد.
  const area = points.reduce((sum, [x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length];
    return sum + x1 * y2 - x2 * y1;
  }, 0);
  expect(Math.abs(area) / 2).toBe(3200);
});

describe("DXF importer & DxfImportCard fixes", () => {
  it("parses classic POLYLINE + VERTEX + SEQEND contours cleanly (ignoring header dummy 0,0 point)", () => {
    const classicDxf = [
      "0", "SECTION",
      "2", "ENTITIES",
      "0", "POLYLINE",
      "8", "OUTLINE",
      "66", "1",
      "10", "0.0",
      "20", "0.0",
      "30", "0.0",
      "70", "1",
      "0", "VERTEX",
      "8", "OUTLINE",
      "10", "100.0",
      "20", "200.0",
      "0", "VERTEX",
      "8", "OUTLINE",
      "10", "820.0",
      "20", "200.0",
      "0", "VERTEX",
      "8", "OUTLINE",
      "10", "820.0",
      "20", "650.0",
      "0", "VERTEX",
      "8", "OUTLINE",
      "10", "100.0",
      "20", "650.0",
      "0", "SEQEND",
      "0", "TEXT",
      "8", "LABEL",
      "10", "200.0",
      "20", "300.0",
      "1", "درب کلاسیک - گردو",
      "0", "CIRCLE",
      "8", "DRILL_HINGE",
      "10", "150.0",
      "20", "235.0",
      "40", "17.5",
      "0", "ENDSEC",
      "0", "EOF",
    ].join("\n");

    const parsed = parseBlumDxf(classicDxf, "classic-poly.dxf");
    expect(parsed.parts).toHaveLength(1);
    const part = parsed.parts[0];
    expect(part.length).toBe(720);
    expect(part.width).toBe(450);
    expect(part.materialId).toBe("walnut_18");
    expect(part.thickness).toBe(18);
    expect(part.allowRotation).toBe(false);

    const primitives = part.designSnapshot?.geometry.primitives ?? [];
    expect(primitives[0]).toMatchObject({
      kind: "polyline",
      layer: "OUTLINE",
      points: [[0, 0], [720, 0], [720, 450], [0, 450]],
    });
    expect(primitives.some((p) => p.kind === "circle" && p.layer === "HOLE" && p.r === 17.5)).toBe(true);
  });

  it("includes pb.circles (35mm hinge holes) as DRILL/HOLE primitives in designSnapshot.geometry and aligns materialIds with materials.ts", () => {
    const sample = getBlumSampleDxfContent();
    const res1 = parseBlumDxf(sample, "a.dxf");
    const res2 = parseBlumDxf(sample, "b.dxf");

    expect(res1.parts[0].id).not.toBe(res2.parts[0].id);

    const door = res1.parts.find((p) => p.name.includes("درب چپ"));
    expect(door?.materialId).toBe("highgloss_16");
    expect(door?.thickness).toBe(16);

    const drillCircles = (door?.designSnapshot?.geometry.primitives ?? []).filter(
      (p) => p.kind === "circle" && p.layer === "HOLE" && p.role === "hole",
    );
    expect(drillCircles).toHaveLength(2);
    expect(drillCircles[0]).toMatchObject({ cx: 100, cy: 21.5, r: 17.5 });
    expect(door?.designSnapshot?.cncOps[0]).toMatchObject({
      type: "DRILL",
      geometryIds: drillCircles.map((c) => c.id),
    });

    const oakDxf = sample.replace("دیواره راست یونیت", "پنل بلوط");
    const oakPart = parseBlumDxf(oakDxf).parts.find((p) => p.name.includes("بلوط"));
    expect(oakPart?.materialId).toBe("oak_18");
    expect(oakPart?.thickness).toBe(18);
    expect(oakPart?.allowRotation).toBe(false);
  });

  it("decodes Windows-1256 and UTF-16 DXF bytes cleanly in decodeWorkshopTextBytes", () => {
    // Windows-1256 bytes for "درب" (0xCF 0xD1 0xC8)
    const win1256Bytes = new Uint8Array([0x30, 0x0a, 0xcf, 0xd1, 0xc8]);
    const decoded1256 = decodeWorkshopTextBytes(win1256Bytes);
    expect(decoded1256).toBe("0\nدرب");

    // UTF-16LE with BOM (FF FE) for "0\nTEST"
    const utf16Text = "0\nTEST";
    const utf16Bytes = new Uint8Array(2 + utf16Text.length * 2);
    utf16Bytes[0] = 0xff;
    utf16Bytes[1] = 0xfe;
    for (let i = 0; i < utf16Text.length; i++) {
      const code = utf16Text.charCodeAt(i);
      utf16Bytes[2 + i * 2] = code & 0xff;
      utf16Bytes[2 + i * 2 + 1] = code >> 8;
    }
    expect(decodeWorkshopTextBytes(utf16Bytes)).toBe(utf16Text);
  });

  it("clamps selectedPartIdx when toggling includeTestFiles and renders Contract #2 append vs replace actions", async () => {
    const mainGc = "G0 X0 Y0 Z-17\nG1 Z3 F2000\nG1 X500 Y0\nX500 Y700\nX0 Y700\nX0 Y0\nG0 Z-17\nM30";
    const testGc = "G0 X0 Y0 Z-17\nG1 Z3 F2000\nG1 X300 Y0\nX300 Y400\nX0 Y400\nX0 Y0\nG0 Z-17\nM30";
    const fMain = new File([mainGc], "door1-700-500.gc", { type: "text/plain" });
    const fTest = new File([testGc], "test1-400-300.gc", { type: "text/plain" });

    const onImport = vi.fn();
    const onAppend = vi.fn();
    render(
      React.createElement(DxfImportCard, {
        onImport,
        onAppend,
        existingPartsCount: 2,
      }),
    );

    const fileInput = document.querySelector('input[type="file"][accept*=".dxf"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [fMain, fTest] } });

    const appendBtn = await screen.findByRole("button", { name: /افزودن به قطعات فعلی/ });
    const replaceBtn = screen.getByRole("button", { name: /جایگزینی کل لیست/ });
    expect(appendBtn).toBeTruthy();
    expect(replaceBtn).toBeTruthy();

    // Enable test files, select row 2 (index 1), then disable test files -> selection must clamp to index 0 (still highlighted)
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    const testRow = await screen.findByText(/test1-400-300\.gc/);
    fireEvent.click(testRow.closest("tr")!);
    expect(testRow.closest("tr")?.className).toContain("bg-primary/10");

    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(screen.queryByText(/test1-400-300\.gc/)).toBeNull();
    });
    const remainingRow = screen.getByText(/door1-700-500\.gc/).closest("tr");
    expect(remainingRow?.className).toContain("bg-primary/10");

    fireEvent.click(appendBtn);
    expect(onAppend).toHaveBeenCalledTimes(1);
    expect(onAppend.mock.calls[0][0]).toHaveLength(1);

    fireEvent.click(replaceBtn);
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it("auto-detects curved/non-rectangular contours, Ø35mm hinges, Ø5mm shelf pins, inner pockets, internal grooves, and zero-CNC flat doors", () => {
    const smartDxf = [
      "0", "SECTION",
      "2", "ENTITIES",
      // 1. Flat rectangular door with NO holes/grooves/pockets -> must NOT require CNC!
      "0", "LWPOLYLINE", "8", "OUTLINE", "90", "4", "70", "1",
      "10", "0", "20", "0",
      "10", "400", "20", "0",
      "10", "400", "20", "720",
      "10", "0", "20", "720",
      "0", "TEXT", "8", "LABEL", "10", "50", "20", "100", "1", "درب ساده بدون لولا",
      // 2. Arched / L-shaped notched part -> contour CNC op
      "0", "LWPOLYLINE", "8", "OUTLINE", "90", "6", "70", "1",
      "10", "500", "20", "0",
      "10", "1100", "20", "0",
      "10", "1100", "20", "300",
      "10", "800", "20", "300",
      "10", "800", "20", "600",
      "10", "500", "20", "600",
      "0", "TEXT", "8", "LABEL", "10", "550", "20", "100", "1", "پنل قوس‌دار L شکل",
      // 3. Glass door with inner closed pocket + Ø35mm hinge + Ø5mm pin + internal groove line
      "0", "LWPOLYLINE", "8", "OUTLINE", "90", "4", "70", "1",
      "10", "1200", "20", "0",
      "10", "1650", "20", "0",
      "10", "1650", "20", "720",
      "10", "1200", "20", "720",
      // Inner closed cutout / glass rebate
      "0", "LWPOLYLINE", "8", "POCKET", "90", "4", "70", "1",
      "10", "1270", "20", "70",
      "10", "1580", "20", "70",
      "10", "1580", "20", "650",
      "10", "1270", "20", "650",
      // Ø35mm hinge cup (r = 17.5)
      "0", "CIRCLE", "8", "DRILL_HINGE", "10", "1222", "20", "100", "40", "17.5",
      // Ø5mm shelf pin / dowel (r = 2.5)
      "0", "CIRCLE", "8", "DRILL", "10", "1250", "20", "360", "40", "2.5",
      // Internal open groove line
      "0", "LINE", "8", "GROOVE", "10", "1218", "20", "20", "11", "1218", "21", "700",
      "0", "TEXT", "8", "LABEL", "10", "1300", "20", "100", "1", "درب شیشه‌خور کامل",
      // 4. 3mm back fiber panel -> NO EDGE, NO CNC
      "0", "LWPOLYLINE", "8", "OUTLINE", "90", "4", "70", "1",
      "10", "1800", "20", "0",
      "10", "2400", "20", "0",
      "10", "2400", "20", "700",
      "10", "1800", "20", "700",
      "0", "TEXT", "8", "LABEL", "10", "1900", "20", "100", "1", "فیبر پشت ۳ میل",
      "0", "ENDSEC",
      "0", "EOF",
    ].join("\n");

    const parsed = parseBlumDxf(smartDxf, "smart-analysis.dxf");
    expect(parsed.parts).toHaveLength(4); // Inner pocket must NOT become a 5th part

    const flatDoor = parsed.parts.find((p) => p.name.includes("درب ساده"))!;
    expect(flatDoor.isCnc).toBe(false);
    expect(flatDoor.cncReasons).toEqual([]);
    expect(flatDoor.customWorkflowSteps?.map((s) => s.stationCode)).toEqual([
      "SAW",
      "EDGE",
      "ASSM",
      "QC_PACK",
    ]);

    const lPanel = parsed.parts.find((p) => p.name.includes("L شکل"))!;
    expect(lPanel.isCnc).toBe(true);
    expect(lPanel.cncReasons).toContain("کانتور غیرمستطیلی / قوس‌دار");
    expect(lPanel.customWorkflowSteps?.map((s) => s.stationCode)).toContain("CNC");

    const glassDoor = parsed.parts.find((p) => p.name.includes("شیشه‌خور"))!;
    expect(glassDoor.isCnc).toBe(true);
    expect(glassDoor.cncReasons).toEqual(
      expect.arrayContaining([
        "جای لولا ۳۵ میلی‌متر",
        "سوراخ‌کاری CNC",
        "برش داخلی / پاکت CNC",
        "شیار CNC",
      ]),
    );
    expect(glassDoor.designSnapshot?.cncOps.length).toBeGreaterThanOrEqual(4);

    const backFiber = parsed.parts.find((p) => p.name.includes("فیبر پشت"))!;
    expect(backFiber.isCnc).toBe(false);
    expect(backFiber.edges).toEqual({ top: false, bottom: false, left: false, right: false });
    expect(backFiber.customWorkflowSteps?.map((s) => s.stationCode)).toEqual([
      "SAW",
      "ASSM",
      "QC_PACK",
    ]);
  });
});
