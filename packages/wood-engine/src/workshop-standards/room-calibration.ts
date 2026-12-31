import { z } from "zod";

// Project-specific measurements. Legacy projects have no profile and retain their geometry.
const mm = z
  .number()
  .nonnegative()
  .max(3000)
  .refine((n) => Math.round(n * 10) / 10 === n);
const size = mm.refine((n) => n > 0);
const stock = z.enum([
  "project",
  "raw_mdf_16",
  "mdf_raw_18",
  "mdf_32_standard",
  "fiber_3mm",
  "fiber_5mm",
  "hdf_8mm",
]);
export const roomCalibrationSchema = z
  .strictObject({
    sheetStock: stock,
    drawerStock: stock,
    bottomStock: stock,
    backStock: stock,
    stockTolerance: mm.refine((n) => n <= 1),
    sheet: size,
    back: size,
    drawerSide: size,
    drawerBottom: size,
    bodyEdge: mm,
    faceEdge: mm,
    deduct: z.boolean(),
    cutter: size,
    kerf: size,
    web: mm,
    hinges: z.boolean(),
    cupDiameter: size,
    cupDepth: size,
    cupEdge: size,
    cupEnd: size,
    cupCount: z.number().int().min(2).max(8),
    slides: z.boolean(),
    slideGap: mm,
    slideFront: size,
    slidePitch: size,
    slideHeight: size,
    slideDiameter: size,
    slideDepth: size,
    doorSide: mm,
    doorMiddle: mm,
    doorVertical: mm,
    drawerGap: mm,
    drawerEdge: mm,
    shelfGap: mm,
  })
  .superRefine((c, ctx) => {
    function fail(message: string) {
      ctx.addIssue({ code: "custom", message });
    }
    if (
      c.hinges &&
      (c.cupDepth >= c.sheet ||
        c.cupDepth + c.web > c.sheet + 1e-6 ||
        Math.min(c.cupEdge - c.faceEdge, c.cupEnd - c.faceEdge) <=
          c.cupDiameter / 2)
    )
      fail(
        "عمق یا فاصلهٔ گازور از لبه با ضخامت ورق، نوار و گوشت باقی‌مانده سازگار نیست.",
      );
    if (
      c.slides &&
      (c.slideDepth >= c.drawerSide ||
        c.slideDepth + c.web > c.drawerSide + 1e-6 ||
        c.slidePitch <= c.slideDiameter ||
        Math.min(c.slideHeight, c.slideFront) <= c.slideDiameter / 2)
    )
      fail("عمق، گام یا محل سوراخ ریل با پهلوی کشو سازگار نیست.");
  });
export type RoomCalibration = z.infer<typeof roomCalibrationSchema>;
