import { describe, expect, it } from "vitest";
import { normalizeOrderPartsForPdf } from "./order-cutlist-precision";
import {
  buildUnitSheetCards,
  formatWorkshopDim,
  paginateUnitCards,
} from "./unit-grouping";
import { renderUnitIsometricSvg } from "./unit-isometric-svg";

describe("wood-pdf/unit-grouping & isometric SVG", () => {
  it("formats cm and mm dimensions without rounding away decimals", () => {
    expect(formatWorkshopDim(1056, "cm")).toBe("105.6");
    expect(formatWorkshopDim(350, "cm")).toBe("35");
    expect(formatWorkshopDim(2441, "cm")).toBe("244.1");
    expect(formatWorkshopDim(1056, "mm")).toBe("1056");
  });

  it("groups parts by unitInstanceId, prefix, and loose trim cards and paginates 2 per page", () => {
    const order = {
      id: "ord-u",
      cuttingListItems: [
        {
          id: "a1",
          partName: "دیواره",
          materialType: "MDF سفید",
          lengthMm: 720,
          widthMm: 550,
          thicknessMm: 16,
          quantity: 2,
          designSnapshot: {
            templateCode: "KD-CABINET-BASE-UNIT",
            family: "CABINET",
            params: { widthMm: 620, heightMm: 736, depthMm: 550 },
            installMeta: { unitInstanceId: "inst-1", unitName: "زمینی ۶۲" },
          },
        },
        {
          id: "a2",
          partName: "کف",
          materialType: "MDF سفید",
          lengthMm: 620,
          widthMm: 550,
          thicknessMm: 16,
          quantity: 1,
          designSnapshot: {
            templateCode: "KD-CABINET-BASE-UNIT",
            family: "CABINET",
            params: { widthMm: 620, heightMm: 736, depthMm: 550 },
            installMeta: { unitInstanceId: "inst-1", unitName: "زمینی ۶۲" },
          },
        },
        {
          id: "a3",
          partName: "پشت یونیت",
          materialType: "سه‌میل سفید",
          lengthMm: 726,
          widthMm: 602,
          thicknessMm: 3,
          quantity: 1,
          designSnapshot: {
            templateCode: "KD-CABINET-BASE-UNIT",
            family: "CABINET",
            params: { widthMm: 620, heightMm: 736, depthMm: 550 },
            installMeta: { unitInstanceId: "inst-1", unitName: "زمینی ۶۲" },
          },
        },
        {
          id: "b1",
          partName: "یونیت ۲ - دیواره",
          materialType: "MDF سفید",
          lengthMm: 1056,
          widthMm: 350,
          thicknessMm: 16,
          quantity: 2,
        },
        {
          id: "b2",
          partName: "یونیت ۲ - کف",
          materialType: "MDF سفید",
          lengthMm: 718,
          widthMm: 350,
          thicknessMm: 16,
          quantity: 1,
        },
        {
          id: "b3",
          partName: "یونیت ۲ - سقف",
          materialType: "MDF سفید",
          lengthMm: 718,
          widthMm: 330,
          thicknessMm: 16,
          quantity: 1,
        },
        {
          id: "t1",
          partName: "تاج",
          materialType: "هایگلاس سفید",
          lengthMm: 2250,
          widthMm: 60,
          thicknessMm: 16,
          quantity: 4,
          isDoor: true,
        },
      ],
    };

    const parts = normalizeOrderPartsForPdf(order);
    const cards = buildUnitSheetCards(parts);
    expect(cards).toHaveLength(3);
    expect(cards[0].unitTitle).toBe("زمینی ۶۲");
    expect(cards[0].outerDimsMm).toEqual({ width: 620, height: 736, depth: 550 });
    expect(cards[0].backRows).toHaveLength(1);

    expect(cards[1].unitTitle).toBe("یونیت ۲");
    expect(cards[1].outerDimsMm).toEqual({ width: 750, height: 1056, depth: 350 });

    expect(cards[2].isPanelOrTrimCard).toBe(true);

    const pages = paginateUnitCards(cards, 2);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(2);
    expect(pages[1]).toHaveLength(1);

    const svgBox = renderUnitIsometricSvg(cards[0], "cm");
    expect(svgBox).toContain("<svg");
    expect(svgBox).toContain("62");
    expect(svgBox).toContain("73.6");
    expect(svgBox).toContain("55");

    const svgPanel = renderUnitIsometricSvg(cards[2], "cm");
    expect(svgPanel).toContain("<svg");
  });
});
