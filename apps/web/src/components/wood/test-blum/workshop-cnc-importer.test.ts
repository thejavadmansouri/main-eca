import { describe, expect, it } from "vitest";
import {
  describeRouterBitCode,
  extractArtcamBinaryMetadata,
  importWorkshopCustomerFiles,
  parseArtcamHierarchicalDxf,
  parseWorkshopFileSemantics,
  parseWorkshopGCodeFile,
} from "./workshop-cnc-importer";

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
});
