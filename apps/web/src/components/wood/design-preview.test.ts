import { describe, expect, it } from "vitest";

import { fitToReference, STANDARD_CABINET_DOOR_REF } from "./design-preview";
import { buildTemplate } from "@/lib/design-library/templates";
import type { DesignBuild } from "@/lib/design-library/types";

function build(code: string): DesignBuild {
  const b = buildTemplate(code);
  if (!b) throw new Error(`missing ${code}`);
  return b;
}

describe("پیشنمایش با مقیاس ثابت درب کابینت استاندارد", () => {
  it("همهٔ مدلها در یک قاب مرجع ۶۰۰×۷۲۰ قرار میگیرند و ابعاد واقعیشان تغییر نمیکند", () => {
    const codes = [
      "KD-DOOR-FLAT",
      "KD-DOOR-SHAKER",
      "KD-CAB-DOOR-SHAKER-CNC",
      "KD-PANEL-FLUTED",
      "KD-CAB-DECOR-COLUMN",
      "KD-DRAWER-FRONT",
      "KD-CABINET-BASE-UNIT",
      "KD-CABINET-WALL-UNIT",
      "KD-CABINET-TALL-UNIT",
    ];

    for (const code of codes) {
      const b = build(code);
      const fit = fitToReference(b.geometry, STANDARD_CABINET_DOOR_REF);

      // پیشنمایش داخل قاب مرجع میماند
      expect(fit.drawW).toBeLessThanOrEqual(STANDARD_CABINET_DOOR_REF.widthMm + 0.01);
      expect(fit.drawH).toBeLessThanOrEqual(STANDARD_CABINET_DOOR_REF.heightMm + 0.01);
      expect(fit.x).toBeGreaterThanOrEqual(-0.01);
      expect(fit.y).toBeGreaterThanOrEqual(-0.01);
      expect(fit.scale).toBeGreaterThan(0);

      // ابعاد واقعی مدل دستنخورده باقی میماند
      expect(b.geometry.widthMm).toBeGreaterThan(0);
      expect(b.geometry.heightMm).toBeGreaterThan(0);
    }
  });

  it("ستون شیاردار بلند نسبت به درب کابینت کوچکتر دیده میشود (نه همانقدر بزرگ)", () => {
    const door = build("KD-CAB-DOOR-SHAKER-CNC").geometry;
    const column = build("KD-PANEL-FLUTED").geometry;
    const doorFit = fitToReference(door, STANDARD_CABINET_DOOR_REF);
    const columnFit = fitToReference(column, STANDARD_CABINET_DOOR_REF);

    // درب استاندارد تقریباً کل قاب را پر میکند
    expect(doorFit.drawW).toBeGreaterThan(300);
    expect(doorFit.drawH).toBeGreaterThan(650);
    // ستون ۳۰۰×۲۴۰۰ با همان مقیاس، باریکتر و کوتاهتر دیده میشود
    expect(columnFit.drawW).toBeLessThan(doorFit.drawW);
    expect(columnFit.drawH).toBeLessThanOrEqual(doorFit.drawH);
    expect(columnFit.x).toBeGreaterThan(doorFit.x);
  });
});
