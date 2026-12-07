import { describe, expect, it } from "vitest";
import { convertOrderPartsToFreeformParts } from "./cnc-order-parts";
import { optimizeFreeformNesting } from "./freeform-nesting";
import type { RawPartItem } from "./edge-deduction";

describe("convertOrderPartsToFreeformParts", () => {
  it("preserves order provenance, source ids and quantities while expanding per-copy ids", () => {
    const conversion = convertOrderPartsToFreeformParts(
      [
        {
          id: "door-1",
          name: "درب CNC سفارش",
          width: 400,
          height: 700,
          count: 3,
          material: "MDF 16",
          allowRotation: false,
        },
      ],
      { sourceOrderId: "order-42" },
    );

    expect(conversion.unsupported).toHaveLength(0);
    expect(conversion.parts).toHaveLength(1);
    expect(conversion.parts[0]).toMatchObject({
      id: "door-1",
      name: "درب CNC سفارش",
      kind: "rect",
      count: 3,
      geometryProvenance: "order",
      sourcePartId: "door-1",
      sourceOrderId: "order-42",
      allowRotation: false,
    });

    const nested = optimizeFreeformNesting(conversion.parts, {
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      edgeClearanceMm: 10,
      minSeparationMm: 4,
    });
    const placed = nested.sheets.flatMap((sheet) => sheet.parts);

    expect(placed.map((piece) => piece.id).sort()).toEqual(["door-1-1", "door-1-2", "door-1-3"]);
    expect(placed.every((piece) => piece.sourcePartId === "door-1")).toBe(true);
  });

  it("uses the real design outline snapshot and keeps its provenance", () => {
    const orderPart = {
      id: "arch-door",
      name: "درب قوسی طراحی",
      width: 400,
      height: 700,
      count: 2,
      designSnapshot: {
        geometry: {
          primitives: [
            {
              id: "outline-1",
              kind: "polyline",
              layer: "OUTLINE",
              role: "cut",
              closed: true,
              points: [
                [0, 0],
                [400, 0],
                [400, 500],
                [200, 700],
                [0, 500],
              ],
            },
          ],
        },
      },
    } as unknown as RawPartItem;

    const conversion = convertOrderPartsToFreeformParts([orderPart]);

    expect(conversion.unsupported).toHaveLength(0);
    expect(conversion.parts[0].kind).toBe("custom");
    expect(conversion.parts[0].geometryProvenance).toBe("order-design");
    expect(conversion.parts[0].count).toBe(2);
    expect(conversion.parts[0].vertices).toHaveLength(5);
  });

  it("surfaces unsupported order geometry and invalid dimensions instead of silently sketching a rectangle", () => {
    const unsupportedGeometry = {
      id: "arc-part",
      name: "قطعه با کانتور قوسی",
      width: 400,
      height: 400,
      count: 1,
      designSnapshot: {
        geometry: {
          primitives: [
            {
              id: "arc-1",
              kind: "arc",
              layer: "OUTLINE",
              role: "cut",
              cx: 200,
              cy: 200,
              r: 200,
            },
          ],
        },
      },
    } as unknown as RawPartItem;

    const invalidDimensions = {
      id: "bad-dims",
      name: "قطعه بدون ابعاد",
      width: 0,
      height: 0,
      count: 1,
    } as RawPartItem;

    const conversion = convertOrderPartsToFreeformParts([unsupportedGeometry, invalidDimensions]);

    expect(conversion.parts).toHaveLength(0);
    expect(conversion.unsupported).toHaveLength(2);
    expect(conversion.unsupported[0]).toMatchObject({
      partId: "arc-part",
      geometryProvenance: "order-design",
    });
    expect(conversion.unsupported[0].reason).toMatch(/پشتیبانی نمی‌شود/);
    expect(conversion.unsupported[1]).toMatchObject({
      partId: "bad-dims",
      geometryProvenance: "order",
    });
    expect(conversion.unsupported[1].reason).toMatch(/ابعاد/);
  });
});
