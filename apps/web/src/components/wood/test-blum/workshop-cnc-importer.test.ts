import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { convertOrderPartsToFreeformParts } from "./cnc-order-parts";
import { optimizeMultiMaterial } from "./nesting-engine";
import { DxfImportCard } from "./DxfImportCard";
import {
  buildProductionRouteForPart,
  describeRouterBitCode,
  extractArtcamBinaryMetadata,
  importWorkshopCustomerFiles,
  parseArtcamHierarchicalDxf,
  parseWorkshopFileSemantics,
  parseWorkshopGCodeFile,
} from "./workshop-cnc-importer";
import { CANONICAL_STATION_ORDER } from "@/lib/workshop-stations";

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

function rectGCodeMoves(minX: number, minY: number, maxX: number, maxY: number, z: number): string {
  return [
    `G0 X${minX.toFixed(3)} Y${minY.toFixed(3)} Z-17.000`,
    `G1 Z${z.toFixed(3)} F2400.000`,
    `G1 X${maxX.toFixed(3)} Y${minY.toFixed(3)} F10800.000`,
    `X${maxX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${minY.toFixed(3)}`,
    `G0 Z-17.000`,
  ].join("\n");
}

describe("Workshop CNC Customer Folder Importer (.GC / .TPL / .ART / .DXF)", () => {
  const parallelGrooves = ["T4", rectGCodeMoves(145, 20, 1705, 30, 3),
    rectGCodeMoves(145, 60, 1705, 70, 3), "M30"].join("\n");

  it("recovers a 1850×100 blank and keeps both actual grooves in sheet coordinates", () => {
    const result = importWorkshopCustomerFiles([{ name: "1850-100.GC", text: parallelGrooves }]);
    expect(result.parts).toHaveLength(1);
    expect(result.parts[0]).toMatchObject({ length: 1850, width: 100, count: 1, toolSlots: [4], maxCutDepthMm: 3 });
    const geometry = result.parts[0].designSnapshot!.geometry;
    expect(geometry.primitives).toMatchObject([
      { kind: "rect", layer: "OUTLINE", role: "cut", w: 1850, h: 100 },
      { layer: "GROOVE", points: [[145,20],[1705,20],[1705,30],[145,30],[145,20]] },
      { layer: "GROOVE", points: [[145,60],[1705,60],[1705,70],[145,70],[145,60]] },
    ]);
    expect(result.warnings.join(" ")).toContain("ابعاد، تعداد و جای شیارها را تأیید کنید");
  });

  it("takes the strip count from 2add even with several grooves", () => {
    const result = importWorkshopCustomerFiles([{ name: "2780-150----2add.GC", text: parallelGrooves }]);
    expect(result.parts).toHaveLength(1);
    expect(result.parts[0]).toMatchObject({ length: 2780, width: 150, count: 2, quantity: 2 });
  });

  it("recognizes a repeated groove on the next blank without inferring another copy", () => {
    const text = ["T4", rectGCodeMoves(145, 20, 1705, 30, 3),
      rectGCodeMoves(145, 120, 1705, 130, 3), "M30"].join("\n");
    const result = importWorkshopCustomerFiles([{ name: "1850-100.GC", text }]);
    expect(result.parts[0].count).toBe(1);
    expect(result.parts[0].designSnapshot!.geometry.primitives).toHaveLength(2);
    expect(result.sheetFilesSummary[0]).toMatchObject({ islandsCount: 2, repeatedGrooveCount: 1, unplacedGrooves: [] });
  });

  it("keeps normal clustering if even one island measures 60 mm across", () => {
    const text = ["T4", rectGCodeMoves(0, 0, 400, 10, 3), rectGCodeMoves(0, 200, 400, 260, 3)].join("\n");
    const result = importWorkshopCustomerFiles([{ name: "1850-100.GC", text }]);
    expect(result.parts).toHaveLength(2);
    expect(result.warnings).toEqual([]);
  });

  it("keeps each named blank and translates its paths without stretching them", () => {
    const text = ["T4", rectGCodeMoves(145, 35, 1305, 45, 3), rectGCodeMoves(1595, 35, 2017, 45, 3),
      rectGCodeMoves(3000, 500, 3010, 501, 3), "M30"].join("\n");
    const result = importWorkshopCustomerFiles([{ name: "1450-150----712--150.GC", text }]);
    expect(result.parts.map(p => [p.length, p.width, p.count])).toEqual([[1450,150,1],[712,150,1]]);
    expect(result.parts[1].designSnapshot!.geometry.primitives[1]).toMatchObject({
      layer: "GROOVE", points: [[145,35],[567,35],[567,45],[145,45],[145,35]],
    });
    expect(result.sheetFilesSummary[0].unplacedGrooves).toHaveLength(1);
  });

  it("sends imported G-code blanks with grooves and through-cuts directly to freeform nesting", () => {
    const imported = importWorkshopCustomerFiles([
      { name: "1850-100.GC", text: parallelGrooves },
      { name: "cut.GC", text: rectGCodeMoves(0, 0, 420, 650, 16) },
    ]);
    const converted = convertOrderPartsToFreeformParts(imported.parts);
    expect(converted.unsupported).toHaveLength(0);
    expect(converted.parts.map(p => [p.kind, p.widthMm, p.heightMm, p.geometryProvenance]))
      .toEqual([["rect",1850,100,"order-design"],["rect",420,650,"order-design"]]);
  });

  it("keeps ambiguous paths in sheet coordinates when equally likely blank layouts disagree", () => {
    const text = ["T4", rectGCodeMoves(320, 20, 430, 30, 3), rectGCodeMoves(20, 120, 130, 130, 3)].join("\n");
    const result = importWorkshopCustomerFiles([{ name: "300-100----200-100.GC", text }]);
    expect(result.parts.map(p => p.designSnapshot!.geometry.primitives.length)).toEqual([1, 1]);
    expect(result.sheetFilesSummary[0].unplacedGrooves).toHaveLength(2);
    expect(result.warnings.join(" ")).toContain("مختصات اصلی میز");
  });

  it("recognizes workshop router bit codes from تیغ.pdf and tools.tdb", () => {
    const vbit = describeRouterBitCode("T-V 150-60");
    expect(vbit.family).toBe("V_BIT");
    expect(vbit.angleDeg).toBe(150);
    expect(vbit.diameterMm).toBe(60);

    const ball = describeRouterBitCode("TBN 25.4-16");
    expect(ball.family).toBe("BALL_NOSE");
    expect(ball.diameterMm).toBe(25.4);
    expect(ball.heightMm).toBe(16);

    const profile = describeRouterBitCode("TT 31.8-15.9");
    expect(profile.family).toBe("PROFILE_TT");
    expect(profile.diameterMm).toBe(31.8);

    const endmill = describeRouterBitCode("Endmill 10");
    expect(endmill.family).toBe("END_MILL");
    expect(endmill.diameterMm).toBe(10);
  });

  it("extracts ArtCAM model code and UTF-16LE tool definitions from .tpl binary buffer", () => {
    const payload = [
      "ArtCAM Toolpath Template",
      "engrave---v150",
      "T-V 150-60",
      "balnose-6mm",
      "TBN 6-5",
      "Endmill 10",
    ].join("\u0000");

    const bytes = new Uint8Array(payload.length * 2);
    for (let i = 0; i < payload.length; i++) {
      const code = payload.charCodeAt(i);
      bytes[i * 2] = code & 0xff;
      bytes[i * 2 + 1] = code >> 8;
    }

    const meta = extractArtcamBinaryMetadata(bytes, "2061 toolpath.tpl");
    expect(meta.designModelCode).toBe("DC 2061");
    expect(meta.bits.map((b) => b.code)).toEqual(["T-V 150-60", "TBN 6-5", "Endmill 10"]);
  });

  it("clusters nested multi-tool ArtCAM doors (.GC), recovers outer 65mm margins, and builds shape + route", () => {
    // شبیه سازی ۲ درب کنار هم روی یک شیت:
    // درب ۱: کادر بیرونی قاب با T10 از X=65..457, Y=65..647 (+ مارجین ۶۵mm -> ۵۲۲×۷۱۲)
    //        قاب میانی با T12 از X=91.5..430.5, Y=91.5..620.5 با زائده فارسی گوشه Z=0
    //        قاب داخلی با T5 از X=110..412, Y=110..602
    // درب ۲: کادر بیرونی قاب با T10 از X=587..954, Y=65..647 (+ مارجین ۶۵mm -> ۴۹۷×۷۱۲)
    const gc = [
      "%",
      "G90",
      "G71",
      "T12",
      `G0 X430.5 Y91.5 Z-17.000`,
      `G1 Z5.500 F2400.000`,
      `G1 X451.0 Y71.0 Z0.000`,
      `X430.5 Y91.5 Z5.500`,
      `X430.5 Y620.5`,
      `X91.5 Y620.5`,
      `X91.5 Y91.5`,
      `X430.5 Y91.5`,
      `G0 Z-17.000`,
      "T5",
      rectGCodeMoves(110, 110, 412, 602, 2.0),
      "T10",
      rectGCodeMoves(65, 65, 457, 647, 2.0),
      rectGCodeMoves(587, 65, 954, 647, 2.0),
      "M30",
      "%",
    ].join("\n");

    const parsed = parseWorkshopGCodeFile(gc, "door1---2add------1019---712.GC");
    expect(parsed.toolSlots).toEqual([5, 10, 12]);
    expect(parsed.maxDepthMm).toBe(5.5);
    expect(parsed.clusters).toHaveLength(2);
    expect(parsed.clusters[0]!.widthMm).toBe(522);
    expect(parsed.clusters[0]!.heightMm).toBe(712);
    expect(parsed.clusters[1]!.widthMm).toBe(497);
    expect(parsed.clusters[1]!.heightMm).toBe(712);

    // درب ۱ باید هر سه ابزار [5, 10, 12] و هر دو لایه GROOVE و INNER را در هندسه داشته باشد
    expect(parsed.clusters[0]!.toolSlots).toEqual([5, 10, 12]);
    expect(parsed.clusters[0]!.primitives.some((p) => p.layer === "GROOVE")).toBe(true);
    expect(parsed.clusters[0]!.primitives.some((p) => p.layer === "INNER")).toBe(true);

    const imported = importWorkshopCustomerFiles([
      { name: "2061 toolpath.tpl", bytes: new Uint8Array(Buffer.from("T-V 150-60\0TBN 6-5\0", "utf16le")) },
      { name: "door1---2add------1019---712.GC", text: gc },
    ]);

    expect(imported.designModelCode).toBe("DC 2061");
    expect(imported.parts).toHaveLength(2);
    expect(imported.parts[0]!.productionRoute.map((r) => r.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "QC_PACK",
    ]);
  });

  it("parses wood-veneer and miter-45 semantics from filenames", () => {
    const sem = parseWorkshopFileSemantics("farsi 2405-450.GC", "arman(khosravi)/rukesh choob");
    expect(sem.hasMiter45).toBe(true);
    expect(sem.finishHint).toBe("WOOD_VENEER");
    expect(sem.dimensionPairs[0]).toEqual({ lengthMm: 2405, widthMm: 450 });
  });

  it("groups concentric ArtCAM DXF polylines into parent parts with inner CNC contours", () => {
    const poly = (x1: number, y1: number, x2: number, y2: number) =>
      `0\nLWPOLYLINE\n8\nDefault Layer\n90\n4\n70\n1\n10\n${x1}\n20\n${y1}\n10\n${x2}\n20\n${y1}\n10\n${x2}\n20\n${y2}\n10\n${x1}\n20\n${y2}`;

    const dxf = [
      "0\nSECTION\n2\nENTITIES",
      poly(0, 0, 500, 720),
      poly(65, 65, 435, 655),
      poly(95, 95, 405, 625),
      "0\nENDSEC\n0\nEOF",
    ].join("\n");

    const res = parseArtcamHierarchicalDxf(dxf, "client-plan.dxf");
    expect(res.isBlumStandard).toBe(false);
    expect(res.parts).toHaveLength(1);
    expect(res.parts[0]!.length).toBe(720);
    expect(res.parts[0]!.width).toBe(500);
    expect(res.parts[0]!.isCnc).toBe(true);
    expect(res.parts[0]!.designSnapshot?.geometry.primitives.length).toBe(3);
  });

  it("keeps exact customWorkflowSteps and designSnapshot.route.steps in sync for membrane vs polyurethane paint", () => {
    const membrane = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "VACUUM_MEMBRANE",
      matchedBits: ["T12: T-V 150-60", "T5: TBN 6-5"],
      maxDepthMm: 5.5,
    });
    expect(membrane.workflowSteps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "QC_PACK",
    ]);
    expect(membrane.designRouteSteps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "QC_PACK",
    ]);
    expect(membrane.workflowSteps.find((s) => s.stationCode === "CNC")?.note).toContain("T-V 150-60");
    expect(membrane.designRouteSteps.find((s) => s.stationCode === "CNC")?.qc).toContain("TBN 6-5");

    const paint = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "POLYURETHANE_PAINT",
      matchedBits: ["T12: T-V 150-60"],
      maxDepthMm: 5.5,
    });
    expect(paint.workflowSteps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "PAINT",
      "QC_PACK",
    ]);
    expect(paint.designRouteSteps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "PAINT",
      "QC_PACK",
    ]);
  });

  it("matches T11 non-raster toolpaths to Endmill 10 and preserves customWorkflowSteps through optimizeMultiMaterial", () => {
    const gcT11 = ["T11", rectGCodeMoves(50, 50, 2000, 180, 3), "M30"].join("\n");
    const tplBytes = new Uint8Array(Buffer.from("T-V 150-60\0TBN 6-5\0Endmill 10\0", "utf16le"));

    const imported = importWorkshopCustomerFiles([
      { name: "2061 toolpath.tpl", bytes: tplBytes },
      { name: "2080-250.GC", text: gcT11 },
    ]);

    expect(imported.parts).toHaveLength(1);
    const part = imported.parts[0]!;
    expect(part.matchedBits).toEqual(["T11: Endmill 10"]);
    expect(part.designSnapshot?.route?.steps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "ASSM",
      "QC_PACK",
    ]);
    expect(part.designSnapshot?.route?.steps.find((s) => s.stationCode === "CNC")?.qc).toContain(
      "Endmill 10",
    );

    const freeform = convertOrderPartsToFreeformParts(imported.parts);
    expect(freeform.unsupported).toHaveLength(0);

    const nested = optimizeMultiMaterial(imported.parts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
      trim: 0,
      kerf: 0,
      deductPvc: false,
      rotationMode: "smart",
    });
    const placed = nested.groups[0]!.sheets[0]!.parts[0]!;
    expect(placed.workflow?.map((s) => s.stationCode)).toEqual(
      part.customWorkflowSteps.map((s) => s.stationCode),
    );
    expect(placed.workflow?.find((s) => s.stationCode === "CNC")?.note).toContain("Endmill 10");
  });

  it("preserves custom board thickness when changing finish mode and defaults only when unset/0", () => {
    const customCnc = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "POLYURETHANE_PAINT",
      thicknessMm: 25,
    });
    expect(customCnc.thicknessMm).toBe(25);
    expect(customCnc.materialName).toContain("۲۵ میل");

    const zeroDefault = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "VACUUM_MEMBRANE",
      thicknessMm: 0,
    });
    expect(zeroDefault.thicknessMm).toBe(18);

    const nonCncDefault = buildProductionRouteForPart({
      isCnc: false,
      isDoor: false,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "VACUUM_MEMBRANE",
    });
    expect(nonCncDefault.thicknessMm).toBe(16);
  });

  it("preserves 3mm backing board thickness in DxfImportCard when switching finish mode", async () => {
    const dxf = [
      "0", "SECTION", "2", "ENTITIES",
      "0", "LWPOLYLINE", "8", "OUTLINE", "90", "4", "70", "1",
      "10", "0", "20", "0", "10", "600", "20", "0", "10", "600", "20", "500", "10", "0", "20", "500",
      "0", "TEXT", "8", "LABEL", "10", "100", "20", "100", "1", "فیبر پشت",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");

    const onImport = vi.fn();
    render(React.createElement(DxfImportCard, { onImport }));
    const fileInput = document.querySelector('input[type="file"][accept*=".dxf"]') as HTMLInputElement;
    const file = new File([dxf], "back-panel.dxf", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await screen.findByText(/600 × 500 × 3/);
    fireEvent.click(screen.getByRole("button", { name: "رنگ پلی‌اورتان" }));
    await waitFor(() => {
      expect(screen.getByText(/600 × 500 × 3/)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید و ورود مستقیم به چیدمان Kardo AI/ }));
    expect(onImport.mock.calls[0][0][0].thickness).toBe(3);
    expect(onImport.mock.calls[0][0][0].designSnapshot?.material.thicknessMm).toBe(3);
  });

  it("parses classic POLYLINE+VERTEX+SEQEND in parseArtcamHierarchicalDxf and generates unique batch IDs", () => {
    const classicPoly = (x1: number, y1: number, x2: number, y2: number) => [
      "0", "POLYLINE", "8", "0", "66", "1", "10", "0", "20", "0", "70", "1",
      "0", "VERTEX", "10", String(x1), "20", String(y1),
      "0", "VERTEX", "10", String(x2), "20", String(y1),
      "0", "VERTEX", "10", String(x2), "20", String(y2),
      "0", "VERTEX", "10", String(x1), "20", String(y2),
      "0", "SEQEND",
    ].join("\n");

    const dxf = ["0\nSECTION\n2\nENTITIES", classicPoly(10, 10, 510, 730), classicPoly(75, 75, 445, 665), "0\nENDSEC\n0\nEOF"].join("\n");
    const r1 = parseArtcamHierarchicalDxf(dxf, "p1.dxf");
    const r2 = parseArtcamHierarchicalDxf(dxf, "p2.dxf");
    expect(r1.parts).toHaveLength(1);
    expect(r1.parts[0].length).toBe(720);
    expect(r1.parts[0].width).toBe(500);
    expect(r1.parts[0].isCnc).toBe(true);
    expect(r1.parts[0].id).not.toBe(r2.parts[0].id);

    const gc1 = importWorkshopCustomerFiles([{ name: "500-400.gc", text: rectGCodeMoves(0, 0, 500, 400, 16) }]);
    const gc2 = importWorkshopCustomerFiles([{ name: "500-400.gc", text: rectGCodeMoves(0, 0, 500, 400, 16) }]);
    expect(gc1.parts[0].id).not.toBe(gc2.parts[0].id);
  });

  it("BUG-10: never treats rukesh choob/test2.GC or eslah mokhtarabadi.GC as test files, while keeping door-ES.GC hidden by default with a warning", async () => {
    const semRukeshTest = parseWorkshopFileSemantics("rukesh choob/test2.GC");
    expect(semRukeshTest.isRevisionOrTest).toBe(false);

    const semRukeshFolder = parseWorkshopFileSemantics("test2.GC", "arman/Rukesh Choob");
    expect(semRukeshFolder.isRevisionOrTest).toBe(false);

    const semEslah = parseWorkshopFileSemantics("eslah mokhtarabadi.GC");
    expect(semEslah.isRevisionOrTest).toBe(false);

    const semDoorEs = parseWorkshopFileSemantics("door-ES.GC");
    expect(semDoorEs.isRevisionOrTest).toBe(true);

    const semBarEs = parseWorkshopFileSemantics("bar_es.gc");
    expect(semBarEs.isRevisionOrTest).toBe(true);

    const gcText = ["T4", rectGCodeMoves(0, 0, 400, 700, 3), "M30"].join("\n");
    const makeGcFile = (name: string, relativePath?: string) => {
      const f = new File([gcText], name, { type: "text/plain" });
      if (relativePath) {
        Object.defineProperty(f, "webkitRelativePath", { value: relativePath });
      }
      return f;
    };

    const onImport = vi.fn();
    render(React.createElement(DxfImportCard, { onImport }));
    const fileInput = document.querySelector('input[type="file"][accept*=".dxf"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          makeGcFile("test2.GC", "client/rukesh choob/test2.GC"),
          makeGcFile("eslah mokhtarabadi.GC", "client/eslah mokhtarabadi.GC"),
          makeGcFile("door-ES.GC", "client/door-ES.GC"),
        ],
      },
    });

    const warning = await screen.findByTestId("hidden-revision-files-warning");
    expect(warning.textContent).toContain("۱ فایل (۱ قطعه) اصلاحی کارگاه در این فهرست مخفی است");

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ورود مستقیم به چیدمان Kardo AI/ }));
    expect(onImport).toHaveBeenCalledTimes(1);
    const importedFiles = onImport.mock.calls[0][0].flatMap((p: any) => p.sourceFiles);
    expect(importedFiles).toContain("test2.GC");
    expect(importedFiles).toContain("eslah mokhtarabadi.GC");
    expect(importedFiles).not.toContain("door-ES.GC");
  });

  it("BUG-11: includes VENEER_PRESS for WOOD_VENEER and GLASS for glass doors in CANONICAL_STATION_ORDER", () => {
    const canonical = CANONICAL_STATION_ORDER as readonly string[];

    const veneerRoute = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: false,
      finishMode: "WOOD_VENEER",
    });
    const veneerCodes = veneerRoute.route.map((r) => r.stationCode);
    expect(veneerCodes).toContain("VENEER_PRESS");
    expect(new Set(veneerCodes).size).toBe(veneerCodes.length);
    for (let i = 1; i < veneerCodes.length; i++) {
      expect(canonical.indexOf(veneerCodes[i]!)).toBeGreaterThan(
        canonical.indexOf(veneerCodes[i - 1]!),
      );
    }

    const glassDoorRoute = buildProductionRouteForPart({
      isCnc: true,
      isDoor: true,
      hasMiter45: false,
      hasGlassCutout: true,
      finishMode: "VACUUM_MEMBRANE",
    });
    const glassCodes = glassDoorRoute.route.map((r) => r.stationCode);
    expect(glassCodes).toContain("GLASS");
    expect(new Set(glassCodes).size).toBe(glassCodes.length);
    for (let i = 1; i < glassCodes.length; i++) {
      expect(canonical.indexOf(glassCodes[i]!)).toBeGreaterThan(
        canonical.indexOf(glassCodes[i - 1]!),
      );
    }

    const combined = buildProductionRouteForPart({
      isCnc: true,
      isDoor: false,
      hasMiter45: true,
      hasGlassCutout: true,
      finishMode: "WOOD_VENEER",
    });
    const combinedCodes = combined.route.map((r) => r.stationCode);
    expect(combinedCodes).toEqual([
      "SAW",
      "VENEER_PRESS",
      "CNC",
      "MITER",
      "SANDING",
      "GLASS",
      "ASSM",
      "QC_PACK",
    ]);
    expect(combinedCodes).not.toContain("PAINT");
  });
});
