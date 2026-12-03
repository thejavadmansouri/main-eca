import { describe, expect, it } from "vitest";
import {
  calculatePartWeightKg,
  calculateBlumHingeCount,
  calculateHingeYPositionsMm,
  selectBlumRunnerLength,
  evaluateBlumAventosLift,
  auditCabinetCollisions,
  BLUM_HINGES,
  BLUM_RUNNER_SERIES,
  BLUM_AVENTOS_MODELS,
} from "./hardware";

describe("موتور مهندسی یراق‌آلات بلوم و پایش تداخل کاردو", () => {
  it("محاسبهٔ فیزیکی وزن بر اساس حجم و چگالی واقعی متریال", () => {
    // لنگه MDF استاندارد ۴۰۰ × ۷۱۶ × ۱۸ میلی‌متر
    const mdf = calculatePartWeightKg(400, 716, 18, "MDF");
    expect(mdf.weightKg).toBeCloseTo(3.87, 1);
    expect(mdf.isEstimated).toBe(false);

    // پنل شیشه سکوریت ۴۰۰ × ۷۱۶ × ۶ میلی‌متر
    const glass = calculatePartWeightKg(400, 716, 6, "GLASS");
    expect(glass.weightKg).toBeCloseTo(4.3, 1);

    // متریال نامشخص باید یادداشت تخمین داشته باشد
    const unknown = calculatePartWeightKg(400, 716, 18, "UNKNOWN_CORE");
    expect(unknown.isEstimated).toBe(true);
  });

  it("تعیین تعداد استاندارد لولای بلوم طبق کاتالوگ رسمی ۲۰۲۴/۲۰۲۵", () => {
    // درب استاندارد ۷۱۶mm و وزن ۴kg -> ۲ عدد لولا
    const h1 = calculateBlumHingeCount(716, 4);
    expect(h1.count).toBe(2);

    // درب متوسط ۱۲۰۰mm و وزن ۸kg -> ۳ عدد لولا
    const h2 = calculateBlumHingeCount(1200, 8);
    expect(h2.count).toBe(3);

    // درب بلند ۱۸۰۰mm و وزن ۱۴kg -> ۴ عدد لولا
    const h3 = calculateBlumHingeCount(1800, 14);
    expect(h3.count).toBe(4);

    // درب کمد قدی ۲۲۰۰mm -> ۵ عدد لولا
    const h4 = calculateBlumHingeCount(2200, 20);
    expect(h4.count).toBe(5);

    // موقعیت لولاها در بالا و پایین لنگه
    const pos = calculateHingeYPositionsMm(720, 2);
    expect(pos.length).toBe(2);
    expect(pos[0]).toBe(72);
    expect(pos[1]).toBe(648);
  });

  it("انتخاب طول نامی ریل کشو بلوم متناسب با عمق یونیت", () => {
    // یونیت زمینی استاندارد عمق ۵۵۰mm
    const r1 = selectBlumRunnerLength(550, 16, 3, "GROOVED_3MM");
    expect(r1.valid).toBe(true);
    expect(r1.nominalLengthMm).toBe(500); // ۵۰۰mm استاندارد
    expect(r1.actualInternalDepthMm).toBeGreaterThanOrEqual(503);

    // یونیت باریک عمق ۳۳۰mm -> ریل ۳۰۰mm (حداقل عمق ۳۰۳mm)
    const r2 = selectBlumRunnerLength(330, 16, 3, "GROOVED_3MM");
    expect(r2.valid).toBe(true);
    expect(r2.nominalLengthMm).toBe(300);

    // یونیت با عمق ناکافی کمتر از حداقل ریل بلوم (۲۷۳mm)
    const r3 = selectBlumRunnerLength(250, 16, 3, "GROOVED_3MM");
    expect(r3.valid).toBe(false);
  });

  it("محاسبهٔ فاکتور توان و مکانیزم جک بالابر AVENTOS بلوم", () => {
    // یونیت دیواری ۹۰۰ × ۷۲۰ × ۱۸mm MDF با جک دوتکه HF
    const liftHF = evaluateBlumAventosLift("AVENTOS_HF", 720, 900, 18, "MDF");
    expect(liftHF.valid).toBe(true);
    expect(liftHF.status).toBe("OK");
    expect(liftHF.selectedMechanism?.code).toBe("20F2500"); // مکانیزم متوسط MF (5350 - 10150)
    expect(liftHF.powerFactor).toBeGreaterThanOrEqual(5350);
    expect(liftHF.powerFactor).toBeLessThanOrEqual(10150);

    // یونیت بیش از حد سنگین خارج از محدوده توان
    const liftOver = evaluateBlumAventosLift("AVENTOS_HF", 1000, 1800, 32, "GLASS");
    expect(liftOver.valid).toBe(false);
    expect(liftOver.status).toBe("OUT_OF_RANGE");
  });

  it("تشخیص برخورد کاسه گازور لولا با نشیمن شیشه یا شیار در قاب باریک", () => {
    const issues = auditCabinetCollisions({
      unitWidthMm: 800,
      unitHeightMm: 720,
      unitDepthMm: 550,
      carcassThicknessMm: 16,
      shelfPositionsYMm: [360],
      leaves: [
        {
          slotKey: "front-1",
          widthMm: 397,
          heightMm: 716,
          thicknessMm: 18,
          style: "GLASS",
          isGlass: true,
          swing: "LEFT",
          frameBorders: { left: 40, top: 60, right: 60, bottom: 60 }, // عرض قاب در سمت لولا ۴۰mm است که کمتر از ۵۰mm است
        },
      ],
    });

    const glassClash = issues.find((i) => i.code === "HINGE_CUP_GLASS_CLASH");
    expect(glassClash).toBeDefined();
    expect(glassClash?.severity).toBe("ERROR");
    expect(glassClash?.remedyAction).toContain("۵۵mm");
  });

  it("تشخیص تداخل پایه لولا روی بدنه با طبقهٔ متحرک یا ثابت", () => {
    const issues = auditCabinetCollisions({
      unitWidthMm: 800,
      unitHeightMm: 720,
      unitDepthMm: 550,
      carcassThicknessMm: 16,
      shelfPositionsYMm: [105], // طبقه در ارتفاع ۱۰۵ میلی‌متری است
      leaves: [
        {
          slotKey: "front-1",
          widthMm: 397,
          heightMm: 716,
          thicknessMm: 18,
          style: "FLAT",
          swing: "LEFT",
          hingePositionsYMm: [100, 616], // لولا در ارتفاع ۱۰۰mm قرار دارد (اختلاف ۵mm)
        },
      ],
    });

    const shelfClash = issues.find((i) => i.code === "HINGE_SHELF_CLASH");
    expect(shelfClash).toBeDefined();
    expect(shelfClash?.severity).toBe("ERROR");
    expect(shelfClash?.description).toContain("تداخل فیزیکی دارد");
  });

  it("تشخیص برخورد درب بازشو با ستون کناری در نبود فیلر", () => {
    const issues = auditCabinetCollisions({
      unitWidthMm: 800,
      unitHeightMm: 720,
      unitDepthMm: 550,
      carcassThicknessMm: 16,
      shelfPositionsYMm: [360],
      hasLeftProtrusion: true,
      leftFillerMm: 0, // فیلر صفر در مجاورت ستون
      leaves: [
        {
          slotKey: "front-1",
          widthMm: 397,
          heightMm: 716,
          thicknessMm: 18,
          style: "FLAT",
          swing: "LEFT",
        },
      ],
    });

    const colClash = issues.find((i) => i.code === "DOOR_COLUMN_COLLISION");
    expect(colClash).toBeDefined();
    expect(colClash?.severity).toBe("WARNING");
    expect(colClash?.remedyAction).toContain("فیلر");
  });
});
