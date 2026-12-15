import { describe, expect, it } from "vitest";
import { buildPieceLabelData, isCncPiece, normalizeEdgeBand } from "./piece-label";
import { buildTemplate } from "./design-library/templates";

describe("piece-label", () => {
  it("treats empty, '-', '0', and 'بدون نوار' as not banded", () => {
    expect(normalizeEdgeBand("")).toBeUndefined();
    expect(normalizeEdgeBand("  -  ")).toBeUndefined();
    expect(normalizeEdgeBand("0")).toBeUndefined();
    expect(normalizeEdgeBand("بدون نوار")).toBeUndefined();
    expect(normalizeEdgeBand("none")).toBeUndefined();
    expect(normalizeEdgeBand("2mm همرنگ")).toBe("2mm همرنگ");
  });

  it("builds PieceLabelData using pieceStatuses[i].pieceBarcode, pieceBarcodes[i], then legacy fallback", () => {
    const order = {
      code: "WOOD-1405-1001",
      shortCode: "59C01K",
      customerName: "احمد رضایی",
      projectTitle: "آشپزخانه نیاوران",
      totalOrderPieces: 200,
      customRoute: ["SAW", "EDGE", "ASSM", "QC_PACK"],
    };

    const itemFromStatuses = {
      id: "part-1",
      partName: "دیواره کابینت",
      materialType: "ام‌دی‌اف سفید صابونی",
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: "LENGTHWISE",
      edgeL1: "2mm سفید",
      edgeL2: "بدون نوار",
      edgeW1: "-",
      edgeW2: "0",
      barcode: "59C01K-006",
      pieceStatuses: [
        { index: 1, pieceBarcode: "59C01K-006" },
        { index: 2, pieceBarcode: "59C01K-007" },
      ],
    };

    const label = buildPieceLabelData(order, itemFromStatuses, 2);
    expect(label.pieceCode).toBe("59C01K-007");
    expect(label.pieceSeq).toBe(7);
    expect(label.orderTotal).toBe(200);
    expect(label.grain).toBe("VERTICAL");
    expect(label.edges).toEqual({ L1: "2mm سفید", L2: null, W1: null, W2: null });
    expect(label.routeSteps).toEqual(["SAW", "EDGE", "ASSM", "QC_PACK"]);
    expect(label.nextStationCode).toBe("EDGE");
    expect(label.isCnc).toBe(false);

    const itemFromArray = {
      id: "part-2",
      partName: "طبقه",
      materialType: "MDF",
      lengthMm: 500,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 2,
      barcode: "600",
      pieceBarcodes: ["59C01K-011", "59C01K-012"],
    };
    expect(buildPieceLabelData(order, itemFromArray, 1).pieceCode).toBe("59C01K-011");

    const legacyItem = {
      id: "part-3",
      partName: "قید",
      materialType: "MDF",
      lengthMm: 500,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 3,
      barcode: "600",
    };
    expect(buildPieceLabelData(order, legacyItem, 3).pieceCode).toBe("600-3");
  });

  it("resolves route steps priority and detects CNC pieces from route, cncOps, or imported route", () => {
    const build = buildTemplate("KD-CAB-DOOR-SHAKER-CNC");
    expect(build).toBeTruthy();
    const doorPart = build!.parts[0];
    const snapshot = {
      templateCode: build!.templateCode,
      templateVersion: build!.templateVersion,
      nameFa: build!.nameFa,
      family: build!.family,
      style: build!.style,
      params: build!.params,
      source: build!.source,
      readiness: build!.readiness,
      partKey: doorPart.key,
      partName: doorPart.name,
      category: doorPart.category,
      geometry: build!.geometry,
      cncOps: build!.cncOps,
      route: build!.routes[0] ?? null,
      material: doorPart.material,
      workFace: doorPart.workFace,
      installMeta: {
        unitName: "یونیت دیواری ۸۰",
        leafSide: "LEFT" as const,
        installPosition: "بالا چپ",
      },
    };

    const cncItem = {
      id: "cnc-1",
      partName: "درب شیکر",
      materialType: "MDF خام ۱۸",
      lengthMm: 720,
      widthMm: 396,
      thicknessMm: 18,
      quantity: 1,
      designSnapshot: snapshot,
      // حتی اگر customRoute سفارش CNC نداشته باشد، snapshot باید اولویت داشته باشد
      customWorkflowSteps: [
        { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱", active: true, done: false, note: "" },
        { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۷", active: true, done: false, note: "" },
      ],
    };

    const label = buildPieceLabelData({ customRoute: ["SAW", "QC_PACK"] }, cncItem, 1);
    expect(label.isCnc).toBe(true);
    expect(label.routeSteps).toContain("CNC");
    expect(label.installMeta).toEqual({
      unitName: "یونیت دیواری ۸۰",
      leafSide: "LEFT",
      leafSideLabel: "لنگه چپ",
      installPosition: "بالا چپ",
    });

    // مسیر ایمپورت‌شده با CNC در customWorkflowSteps
    const importedCnc = {
      id: "imp-1",
      partName: "درب ممبران",
      customWorkflowSteps: [
        { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱", active: true, done: false, note: "" },
        { id: "cnc", stationCode: "CNC", title: "سی‌ان‌سی", stationBadge: "۲", active: true, done: false, note: "" },
        { id: "qc", stationCode: "QC_PACK", title: "کنترل", stationBadge: "۸", active: true, done: false, note: "" },
      ],
    };
    expect(isCncPiece(null, importedCnc)).toBe(true);
  });
});
