import { describe, it, expect } from "vitest";
import {
  kardoAiProcessOrder,
  calculateHardwarePackage,
  convertToRawPart,
  WORKSTATION_DEFINITIONS,
} from "./kardo-ai-engine";

describe("Kardo AI Engine (Test Blum Powered)", () => {
  it("converts database cutting item to raw part with edge and CNC specs", () => {
    const raw = convertToRawPart(
      {
        id: "part-1",
        partName: "درب ممبران کابینت",
        lengthMm: 720,
        widthMm: 450,
        thicknessMm: 18,
        quantity: 2,
        isCnc: true,
        pvcTop: true,
        pvcBottom: true,
      },
      0
    );

    expect(raw.name).toBe("درب ممبران کابینت");
    expect(raw.length).toBe(720);
    expect(raw.width).toBe(450);
    expect(raw.isCnc).toBe(true);
    expect(raw.isDoor).toBe(true);
    expect(raw.edges?.top).toBe(true);
    expect(raw.edges?.bottom).toBe(true);
  });

  it("calculates System 32 hardware package (hinges, slides, legs, screws)", () => {
    const parts = [
      convertToRawPart({ partName: "درب بلند کمد", lengthMm: 1800, widthMm: 500, count: 2, isDoor: true }, 0),
      convertToRawPart({ partName: "باکس کشو ۱", lengthMm: 450, widthMm: 150, count: 3 }, 1),
      convertToRawPart({ partName: "کف یونیت زمینی", lengthMm: 900, widthMm: 550, count: 1 }, 2),
      convertToRawPart({ partName: "طبقه متحرک", lengthMm: 864, widthMm: 520, count: 2 }, 3),
    ];

    const hardware = calculateHardwarePackage(parts);

    // 2 doors of 1800mm height require 4 hinges each = 8 hinges
    const hinges = hardware.find((h) => h.category === "hinge");
    expect(hinges).toBeDefined();
    expect(hinges?.quantity).toBe(8);

    // 3 drawers require 3 slide pairs
    const slides = hardware.find((h) => h.category === "slide");
    expect(slides).toBeDefined();
    expect(slides?.quantity).toBe(3);

    // 1 carcass deck requires 4 legs
    const legs = hardware.find((h) => h.category === "leg");
    expect(legs).toBeDefined();
    expect(legs?.quantity).toBe(4);

    // 2 shelves require 8 shelf pins
    const pins = hardware.find((h) => h.category === "accessory");
    expect(pins).toBeDefined();
    expect(pins?.quantity).toBe(8);
  });

  it("processes entire order through Kardo AI with nesting, routing and blueprint specs", () => {
    const order = {
      id: "WOOD-1405-TEST",
      code: "WOOD-1405-TEST",
      customerName: "احمدی",
      projectTitle: "کابینت آشپزخانه مدرن",
    };

    const cuttingItems = [
      { id: "p1", partName: "دیواره چپ", lengthMm: 720, widthMm: 550, quantity: 1, materialType: "MDF سفید" },
      { id: "p2", partName: "دیواره راست", lengthMm: 720, widthMm: 550, quantity: 1, materialType: "MDF سفید" },
      { id: "p3", partName: "کف یونیت", lengthMm: 868, widthMm: 550, quantity: 1, materialType: "MDF سفید" },
      { id: "p4", partName: "درب CNC نئوکلاسیک", lengthMm: 714, widthMm: 446, quantity: 2, isCnc: true, materialType: "MDF خام" },
    ];

    const analysis = kardoAiProcessOrder(order, cuttingItems);

    expect(analysis.orderCode).toBe("WOOD-1405-TEST");
    expect(analysis.totalParts).toBe(5); // 1 + 1 + 1 + 2 = 5
    expect(analysis.totalSheets).toBeGreaterThanOrEqual(1);
    expect(analysis.overallEfficiency).toBeGreaterThan(0);
    expect(analysis.sheetGroups.length).toBeGreaterThanOrEqual(1);

    // Workstations must include SAW, CNC, ASSM, QC_PACK
    expect(analysis.activeWorkstations).toContain("SAW");
    expect(analysis.activeWorkstations).toContain("CNC");
    expect(analysis.activeWorkstations).toContain("ASSM");
    expect(analysis.activeWorkstations).toContain("QC_PACK");

    // All workstations must have definitions
    for (const code of analysis.activeWorkstations) {
      expect(WORKSTATION_DEFINITIONS[code]).toBeDefined();
    }
  });
});
