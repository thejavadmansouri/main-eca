import { describe, expect, it } from "vitest";
import { normalizeOrderPartsForPdf, resolveOrderSmartCutPlan } from "./order-cutlist-precision";

describe("order-cutlist-precision SUB_ASSEMBLY exclusion", () => {
  it("marks SUB_ASSEMBLY and materialCostExempt rows as sheetNestable: false and excludes them from nesting sheets", () => {
    const normalized = normalizeOrderPartsForPdf({
      cuttingListItems: [
        {
          id: "comp-1",
          partName: "کلاف چپ",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 2000,
          widthMm: 100,
          thicknessMm: 16,
          quantity: 2,
          partKind: "COMPONENT",
        },
        {
          id: "sub-1",
          partName: "لنگه درب کامل",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 2100,
          widthMm: 900,
          thicknessMm: 16,
          quantity: 1,
          partKind: "SUB_ASSEMBLY",
          materialCostExempt: true,
        },
      ],
    });

    expect(normalized).toHaveLength(2);
    expect(normalized[0].sheetNestable).toBe(true);
    expect(normalized[1].sheetNestable).toBe(false);

    const plan = resolveOrderSmartCutPlan({}, normalized);
    expect(plan.sheetNestableParts.map((p) => p.id)).toEqual(["comp-1"]);
    expect(plan.nonSheetParts.map((p) => p.id)).toEqual(["sub-1"]);
  });
});
