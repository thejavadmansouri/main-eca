import { describe, it, expect } from "vitest";
import {
  optimizeMultiMaterial,
  compareSheetSizes,
  type StockOffcutInput,
} from "./nesting-engine";
import { optimize1DLinear, build1DCutListCsv } from "./linear-optimizer";
import {
  optimizeFreeformNesting,
  parseFreeformSvg,
  parseFreeformDxf,
  polygonsConflictOrTooClose,
  getPolygonBBox,
} from "./freeform-nesting";
import {
  buildSingleSheetDxf,
  buildAllSheetsCombinedDxf,
  buildPerSheetDxfFiles,
  buildFreeformSheetDxf,
  buildZipArchive,
} from "./sheet-dxf-exporter";
import {
  build2DCuttingReportHtml,
  build1DReportHtml,
  buildFreeformReportHtml,
} from "./cutting-report-pdf";

describe("1. Multi-Strategy 2D Guillotine, Saw Controls & Sheet Comparison", () => {
  const trickyParts = [
    { id: "p1", name: "درب بلند", width: 590, height: 1180, count: 2, materialId: "white_16", thickness: 16, allowRotation: true },
    { id: "p2", name: "دیواره", width: 560, height: 720, count: 4, materialId: "white_16", thickness: 16, allowRotation: true },
    { id: "p3", name: "طبقه", width: 450, height: 860, count: 4, materialId: "white_16", thickness: 16, allowRotation: true },
    { id: "p4", name: "قید", width: 100, height: 860, count: 6, materialId: "white_16", thickness: 16, allowRotation: true },
  ];

  it("evaluates multiple strategies and generates step-by-step cutting sequences", () => {
    const fast = optimizeMultiMaterial(trickyParts, { searchMode: "fast", deductPvc: false });
    const densest = optimizeMultiMaterial(trickyParts, { searchMode: "densest", deductPvc: false, sawMode: "panel_saw" });

    expect(fast.totalCandidatesEvaluated).toBeGreaterThanOrEqual(2);
    expect(densest.totalCandidatesEvaluated).toBeGreaterThan(fast.totalCandidatesEvaluated);
    expect(densest.grandNewSheets).toBeLessThanOrEqual(fast.grandNewSheets);

    const firstSheet = densest.groups[0].sheets[0];
    expect(firstSheet.cuttingSequence?.length).toBeGreaterThan(0);
    expect(firstSheet.cutLengthMeters).toBeGreaterThan(0);
    expect(firstSheet.cuttingSequence![0].stepNumber).toBe(1);
  });

  it("respects firstCutDirection horizontal vs vertical and maxStages limit", () => {
    const simpleParts = [
      { id: "a", name: "قطعه الف", width: 500, height: 400, count: 4, materialId: "white_16", thickness: 16 },
      { id: "b", name: "قطعه ب", width: 300, height: 250, count: 4, materialId: "white_16", thickness: 16 },
    ];

    const horiz = optimizeMultiMaterial(simpleParts, {
      firstCutDirection: "horizontal",
      deductPvc: false,
      sheetWidth: 2440,
      sheetHeight: 1220,
    });
    const vert = optimizeMultiMaterial(simpleParts, {
      firstCutDirection: "vertical",
      deductPvc: false,
      sheetWidth: 2440,
      sheetHeight: 1220,
    });
    const stageLimited = optimizeMultiMaterial(simpleParts, {
      maxStages: 2,
      deductPvc: false,
      sheetWidth: 2440,
      sheetHeight: 1220,
    });

    expect(horiz.groups[0].sheets[0].cuttingSequence?.[0]?.orientation).toBe("H");
    expect(vert.groups[0].sheets[0].cuttingSequence?.[0]?.orientation).toBe("V");
    for (const s of stageLimited.groups[0].sheets) {
      expect(s.maxCuttingStage).toBeLessThanOrEqual(2);
    }
  });

  it("orders cuts differently between panel_saw and track_saw modes", () => {
    const panel = optimizeMultiMaterial(trickyParts, { sawMode: "panel_saw", deductPvc: false });
    const track = optimizeMultiMaterial(trickyParts, { sawMode: "track_saw", deductPvc: false });

    const pSteps = panel.groups[0].sheets[0].cuttingSequence || [];
    const tSteps = track.groups[0].sheets[0].cuttingSequence || [];
    expect(pSteps[0].description).toContain("مرحله");
    expect(tSteps[0].description).toContain("پاس");
    // در track_saw پاس اول باید طولانی‌ترین برش روی ورق باشد
    expect(tSteps[0].cutLengthMm).toBeGreaterThanOrEqual(tSteps[tSteps.length - 1].cutLengthMm);
  });

  it("compares standard sheet sizes (Which sheet?) and recommends the best fit", () => {
    const largeDoors = [
      { id: "d1", name: "درب کمد قدی", width: 600, height: 2600, count: 4, materialId: "white_16", thickness: 16, allowRotation: false },
    ];
    const comparison = compareSheetSizes(largeDoors, [
      { id: "small", name: "۲۴۴×۱۲۲", width: 2440, height: 1220 },
      { id: "iran", name: "۳۶۶×۱۸۳", width: 3660, height: 1830 },
    ], { deductPvc: false });

    const smallRow = comparison.find((r) => r.id === "small")!;
    const iranRow = comparison.find((r) => r.id === "iran")!;
    expect(smallRow.unplacedCount).toBe(4);
    expect(iranRow.unplacedCount).toBe(0);
    expect(iranRow.isRecommended).toBe(true);
  });

  it("avoids 2D exclusion zones on sheets", () => {
    const parts = [
      { id: "z1", name: "پنل", width: 500, height: 500, count: 1, materialId: "white_16", thickness: 16 },
    ];
    const res = optimizeMultiMaterial(parts, {
      sheetWidth: 1200,
      sheetHeight: 1200,
      trim: 0,
      kerf: 4,
      deductPvc: false,
      exclusionZones: [{ id: "defect", x: 0, y: 0, width: 550, height: 550 }],
    });

    const placed = res.groups[0].sheets[0].parts[0];
    const overlapsDefect =
      placed.x < 550 &&
      placed.x + placed.width > 0 &&
      placed.y < 550 &&
      placed.y + placed.height > 0;
    expect(overlapsDefect).toBe(false);
  });
});

describe("2. Automatic Warehouse Offcut Recycling", () => {
  it("reuses matching available offcuts before opening new stock sheets", () => {
    const parts = [
      { id: "o1", name: "طبقه سفید", width: 500, height: 800, count: 2, materialId: "white_16", thickness: 16, material: "ام‌دی‌اف سفید صابونی" },
    ];
    const offcuts: StockOffcutInput[] = [
      { id: "off-wrong-thick", barcode: "OFF-99", materialType: "ام‌دی‌اف سفید صابونی", lengthMm: 1000, widthMm: 600, thicknessMm: 18, status: "AVAILABLE" },
      { id: "off-consumed", barcode: "OFF-98", materialType: "ام‌دی‌اف سفید صابونی", lengthMm: 1000, widthMm: 600, thicknessMm: 16, status: "CONSUMED" },
      { id: "off-1", barcode: "OFF-01", materialType: "ام‌دی‌اف سفید صابونی ۱۶ میل", lengthMm: 1200, widthMm: 1100, thicknessMm: 16, shelfLocation: "قفسه A2", status: "AVAILABLE" },
    ];

    const res = optimizeMultiMaterial(parts, {
      deductPvc: false,
      availableOffcuts: offcuts,
      useOffcutsFirst: true,
    });

    expect(res.grandReusedOffcuts).toBe(1);
    expect(res.grandNewSheets).toBe(0);
    expect(res.grandReusedOffcutIds).toEqual(["off-1"]);
    expect(res.groups[0].sheets[0].isOffcut).toBe(true);
    expect(res.groups[0].sheets[0].offcutBarcode).toBe("OFF-01");
  });
});

describe("3. 1D Linear Stock Optimizer", () => {
  it("packs linear profiles with kerf/trim, offcut bars first, and generates cut list CSV", () => {
    // 2500 + 2500 + 850 + 850 = 6700mm -> بدون پرتی ۲ شاخه ۶ متری لازم است، اما با پرتی ۱۸۰۰mm فقط ۱ شاخه نو + ۱ پرتی
    const parts = [
      { id: "p1", name: "فریم قدی", lengthMm: 2500, count: 2, material: "آلومینیوم مشکی" },
      { id: "p2", name: "فریم افقی", lengthMm: 850, count: 2, material: "آلومینیوم مشکی" },
    ];
    const stock = [
      { id: "off-bar", name: "تکه پرتی", lengthMm: 1800, quantity: 1, isOffcut: true, barcode: "BAR-OFF-1", material: "آلومینیوم مشکی" },
      { id: "std-bar", name: "شاخه ۶ متری", lengthMm: 6000, material: "آلومینیوم مشکی" },
    ];

    const res = optimize1DLinear(parts, stock, { kerfMm: 3, trimStartMm: 10, minReusableRemnantMm: 300 });
    expect(res.grandTotalParts).toBe(4);
    expect(res.grandOffcutBars).toBe(1);
    expect(res.grandNewBars).toBe(1);
    expect(res.overallEfficiency).toBeGreaterThan(75);

    const csv = build1DCutListCsv(res);
    expect(csv).toContain("StockLength_mm");
    expect(csv).toContain("فریم قدی");
  });

  it("uses subset DP to eliminate wasted bars compared to greedy orderings", () => {
    // مجموع [3000, 2000, 1000] + [2500, 2500, 1000] روی شاخه 6000mm دقیقاً در ۲ شاخه جا می‌شود
    const parts = [
      { id: "a", name: "تکه ۳۰۰۰", lengthMm: 3000, count: 1 },
      { id: "b", name: "تکه ۲۵۰۰", lengthMm: 2500, count: 2 },
      { id: "c", name: "تکه ۲۰۰۰", lengthMm: 2000, count: 1 },
      { id: "d", name: "تکه ۱۰۰۰", lengthMm: 990, count: 2 },
    ];
    const res = optimize1DLinear(parts, [{ name: "۶ متری", lengthMm: 6000 }], {
      kerfMm: 3,
      trimStartMm: 0,
      strategy: "auto",
    });
    expect(res.grandNewBars).toBe(2);
    expect(res.grandTotalParts).toBe(6);
  });
});

describe("4. 2D Freeform CNC Nesting, Exclusion Zones & SVG/DXF Import", () => {
  it("nests non-rectangular shapes without overlap and respects minSeparation and exclusion zones", () => {
    const shapes = [
      { id: "l1", name: "گوشه L", kind: "l_shape" as const, widthMm: 600, heightMm: 600, armWidthMm: 220, armHeightMm: 220, count: 2 },
      { id: "c1", name: "رینگ گرد", kind: "circle" as const, diameterMm: 300, count: 2 },
      { id: "t1", name: "لچکی مثلث", kind: "triangle" as const, widthMm: 350, heightMm: 300, count: 2 },
    ];

    const res = optimizeFreeformNesting(shapes, {
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      edgeClearanceMm: 10,
      minSeparationMm: 8,
      rotationStepDeg: 90,
      exclusionZones: [{ id: "clamp-1", name: "گیره", x: 0, y: 0, width: 200, height: 200 }],
    });

    expect(res.totalPartsPlaced).toBe(6);
    expect(res.totalSheets).toBe(1);

    const sheet = res.sheets[0];
    // اطمینان از عدم برخورد هیچ دو شکل با هم
    for (let i = 0; i < sheet.parts.length; i++) {
      for (let j = i + 1; j < sheet.parts.length; j++) {
        const conflict = polygonsConflictOrTooClose(
          sheet.parts[i].vertices,
          getPolygonBBox(sheet.parts[i].vertices),
          sheet.parts[j].vertices,
          getPolygonBBox(sheet.parts[j].vertices),
          7.5,
        );
        expect(conflict).toBe(false);
      }
      // اطمینان از عدم برخورد با ناحیه ممنوعه
      const zonePoly = [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 200 },
        { x: 0, y: 200 },
      ];
      expect(
        polygonsConflictOrTooClose(
          sheet.parts[i].vertices,
          getPolygonBBox(sheet.parts[i].vertices),
          zonePoly,
          getPolygonBBox(zonePoly),
          0.5,
        ),
      ).toBe(false);
    }
  });

  it("parses shapes from SVG and DXF files", () => {
    const svg = `<svg><circle id="hole" r="120" /><polygon id="tri" points="0,0 200,0 100,150" /><path id="lpath" d="M 0 0 L 400 0 L 400 150 L 150 150 L 150 400 L 0 400 Z" /></svg>`;
    const svgParts = parseFreeformSvg(svg);
    expect(svgParts).toHaveLength(3);
    expect(svgParts[0].kind).toBe("circle");
    expect(svgParts[0].diameterMm).toBe(240);

    const dxf = [
      "0", "SECTION", "2", "ENTITIES",
      "0", "CIRCLE", "8", "CUT", "10", "100", "20", "100", "40", "150",
      "0", "LWPOLYLINE", "8", "SHAPE", "10", "0", "20", "0", "10", "300", "20", "0", "10", "150", "20", "250",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const dxfParts = parseFreeformDxf(dxf);
    expect(dxfParts).toHaveLength(2);
    expect(dxfParts[0].kind).toBe("circle");
    expect(dxfParts[1].kind).toBe("custom");
  });
});

describe("5. Sheet-Level CNC DXF/ZIP & Multi-Section PDF Report Exports", () => {
  it("exports layered CNC DXF with PARTS, SMALL_PARTS, CUT_LINES, DUSTOUT, PART_LABELS and valid ZIP", async () => {
    const parts = [
      { id: "big", name: "Side Panel", width: 560, height: 720, count: 1, materialId: "white_16", thickness: 16 },
      { id: "small", name: "Rail", width: 80, height: 400, count: 1, materialId: "white_16", thickness: 16 },
    ];
    const res = optimizeMultiMaterial(parts, {
      sheetWidth: 1200,
      sheetHeight: 1000,
      trim: 10,
      kerf: 4,
      deductPvc: false,
      exclusionZones: [{ id: "ez", x: 950, y: 800, width: 150, height: 150 }],
    });

    const single = await buildSingleSheetDxf(res.groups[0].sheets[0], "MDF 16", {
      includeDustOutPockets: true,
      dustOutMaxWidthMm: 800,
      dustOutMaxAreaCm2: 8000,
      smallWidthThresholdMm: 100,
    });
    expect(single.content).toContain("PARTS");
    expect(single.content).toContain("SMALL_PARTS");
    expect(single.content).toContain("CUT_LINES");
    expect(single.content).toContain("EXCLUSION_ZONES");
    expect(single.content).toContain("PART_LABELS");
    expect(single.content).toContain("TEXT");

    const combined = await buildAllSheetsCombinedDxf(res);
    expect(combined.content).toContain("KARDO MULTI-SHEET CNC NESTING");

    const perSheet = await buildPerSheetDxfFiles(res);
    expect(perSheet).toHaveLength(1);
    const zipBytes = buildZipArchive(perSheet.map((f) => ({ name: f.filename, content: f.content })));
    // امضای استاندارد Local File Header در ZIP: PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const ff = optimizeFreeformNesting([
      { id: "c", name: "Circle Cut", kind: "circle", diameterMm: 400, count: 1 },
    ]);
    const ffDxf = await buildFreeformSheetDxf(ff.sheets[0]);
    expect(ffDxf.content).toContain("CIRCLE");
  });

  it("generates complete multi-section printable PDF reports in color and B&W modes", () => {
    const res = optimizeMultiMaterial(
      [{ id: "p1", name: "کف یونیت", width: 560, height: 800, count: 2, materialId: "white_16", thickness: 16, edges: { top: true } }],
      { deductPvc: true },
    );

    const colorHtml = build2DCuttingReportHtml(res, { orderName: "پروژه تست", colorMode: "color" });
    const bwHtml = build2DCuttingReportHtml(res, { orderName: "پروژه تست", colorMode: "bw" });

    expect(colorHtml).toContain("window.print()");
    expect(colorHtml).toContain("<svg");
    expect(colorHtml).toContain("دنباله گام‌به‌گام برش اره");
    expect(colorHtml).toContain("لیست تفصیلی قطعات و مختصات برش");
    expect(bwHtml).toContain("سیاه‌سفید کارگاهی");

    const res1D = optimize1DLinear([{ name: "پروفیل", lengthMm: 1200, count: 2 }]);
    const html1D = build1DReportHtml(res1D, { orderName: "پروفیل" });
    expect(html1D).toContain("نقشه برش شاخه‌ای ۱بعدی");

    const resFF = optimizeFreeformNesting([{ name: "قوس", kind: "arch", widthMm: 400, heightMm: 600, count: 1 }]);
    const htmlFF = buildFreeformReportHtml(resFF, { orderName: "CNC" });
    expect(htmlFF).toContain("نقشه نستینگ اشکال CNC");
  });
});
