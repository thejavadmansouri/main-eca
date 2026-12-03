import { describe, expect, it } from "vitest";
import { buildTemplate, getTemplate } from "./templates";
import {
  cabinetDoorDefaults,
  cloneDoorRow,
  companionToPart,
  groupDoorRows,
  materializeDoorRow,
  newInstanceId,
  type DoorRowState,
} from "./door-row";
import { evaluateBlumAventosLift, selectBlumRunnerLength, auditCabinetCollisions } from "./hardware";
import { buildOperationsSheetHtml } from "./ops-sheet";
import { buildDesignDxf } from "./dxf";

describe("آزمون‌های پذیرش کاردو (مشابه Blum Cabinet Configurator)", () => {
  // ───────────────────────── آزمون الف: سفارش فقط درب ─────────────────────────
  it("الف) دو لنگهٔ شیکر با رگهٔ پیوسته و یک ستون کناری؛ تغییر عرض یک لنگه بدون تغییر ستون و پایداری بازخوانی", () => {
    // ایجاد لنگه اول شیکر (۴۰۰ × ۷۱۶ × ۱۸)
    const row1: DoorRowState = {
      instanceId: newInstanceId("door1"),
      templateCode: "KD-DOOR-SHAKER",
      mode: "READY",
      name: "درب شیکر لنگه چپ",
      count: 1,
      params: {
        ...cabinetDoorDefaults(400, 716, 18),
        continuousGrain: true,
        grain: "VERTICAL",
      },
    };

    // ایجاد لنگه دوم شیکر (۴۰۰ × ۷۱۶ × ۱۸)
    const row2: DoorRowState = {
      instanceId: newInstanceId("door2"),
      templateCode: "KD-DOOR-SHAKER",
      mode: "READY",
      name: "درب شیکر لنگه راست",
      count: 1,
      params: {
        ...cabinetDoorDefaults(400, 716, 18),
        continuousGrain: true,
        grain: "VERTICAL",
      },
    };

    // ایجاد ستون کناری دکوراتیو به عنوان قطعه همراه (عرض ۸۰، طول ۷۱۶، ضخامت ۳۶)
    const colInstanceId = newInstanceId("col");
    const colPart = companionToPart(
      {
        kind: "CROWN", // نوع اکسسوری
        name: "ستون دکوراتیو کناری",
        cutLengthMm: 716,
        widthMm: 80,
        thicknessMm: 36,
        count: 1,
        material: "MDF-36",
        shared: false,
      },
      colInstanceId,
    );

    const m1 = materializeDoorRow(row1)!;
    const m2 = materializeDoorRow(row2)!;
    expect(m1).not.toBeNull();
    expect(m2).not.toBeNull();

    // تغییر عرض لنگه اول از ۴۰۰ به ۴۵۰ میلی‌متر
    const row1Modified: DoorRowState = {
      ...row1,
      params: {
        ...row1.params,
        width: 450,
      },
    };
    const m1Modified = materializeDoorRow(row1Modified)!;
    expect(m1Modified.build.geometry.widthMm).toBe(450);

    // بررسی استقلال ستون و لنگه دوم: ابعاد ستون و لنگه دوم دست‌نخورده می‌مانند
    expect(colPart.widthMm).toBe(716); // طول برش
    expect(colPart.lengthMm).toBe(80); // عرض پروفیل
    expect(m2.build.geometry.widthMm).toBe(400);

    // تجمیع قطعات سفارش و بازخوانی مجدد (شبیه‌سازی رفت و برگشت پیش‌نویس)
    const combinedOrderParts = [
      ...m1Modified.parts,
      ...m2.parts,
      colPart,
    ];

    // بازخوانی ردیف‌ها
    const reloadedRows = groupDoorRows(combinedOrderParts);
    expect(reloadedRows.length).toBe(2); // دو ردیف درب با شناسه‌های مجزا
    const reloadedDoor1 = reloadedRows.find((r) => r.instanceId === row1.instanceId);
    const reloadedDoor2 = reloadedRows.find((r) => r.instanceId === row2.instanceId);
    expect(reloadedDoor1).toBeDefined();
    expect(reloadedDoor2).toBeDefined();
    expect(reloadedDoor1?.build.geometry.widthMm).toBe(450);
    expect(reloadedDoor2?.build.geometry.widthMm).toBe(400);

    // ستون کناری در قطعات همراه باقی مانده و تعداد ردیف‌ها تکثیر نشده است
    const companionParts = combinedOrderParts.filter((p) => p.partCategory === "ACCESSORY");
    expect(companionParts.length).toBe(1);
    expect(companionParts[0].designInstanceId).toBe(colInstanceId);
  });

  // ───────────────────────── آزمون ب: یونیت دو درب با طبقه ─────────────────────────
  it("ب) ضخامت بدنه ۱۸mm، عرض ۸۰۰ -> مفید ۷۶۴؛ عرض ۹۰۰ -> مفید ۸۶۴؛ محاسبه لقی طبقه و درز نما", () => {
    // ۱. یونیت با عرض بیرونی ۸۰۰ میلی‌متر و بدنه ۱۸ میلی‌متر
    const unit800 = buildTemplate("KD-CABINET-BASE-UNIT", {
      width: 800,
      height: 720,
      depth: 550,
      carcassThickness: 18,
      frontThickness: 18,
      shelfCount: 1,
      frontLeaves: 2,
      frontGap: 3,
      sideClearance: 1.5,
    });
    expect(unit800).not.toBeNull();
    if (!unit800) return;

    // بدنه چپ و راست تمام‌قد (ارتفاع ۷۲۰ - ۱۰۰ پاخور = ۶۲۰)
    const leftSide800 = unit800.parts.find((p) => p.key === "carcass-left");
    const rightSide800 = unit800.parts.find((p) => p.key === "carcass-right");
    expect(leftSide800?.final.thicknessMm).toBe(18);
    expect(rightSide800?.final.thicknessMm).toBe(18);

    // کف یونیت و تیرک بالا باید دقیقا ۸۰۰ - (۲ × ۱۸) = ۷۶۴ میلی‌متر باشند!
    const bottom800 = unit800.parts.find((p) => p.key === "bottom");
    expect(bottom800?.final.widthMm).toBe(764);

    // طبقه با لقی نصب استاندارد (۲ میلی‌متر لقی): ۷۶۴ - ۲ = ۷۶۲ میلی‌متر
    const shelf800 = unit800.parts.find((p) => p.key === "shelf-1");
    expect(shelf800?.final.widthMm).toBe(762);

    // درز نما: عرض دهانه ۸۰۰ - ۲×۱.۵ = ۷۹۷؛ هر لنگه (۷۹۷ - ۳)/۲ = ۳۹۷ میلی‌متر
    const door1_800 = unit800.parts.find((p) => p.key.startsWith("front-1"));
    expect(door1_800?.final.widthMm).toBe(397);

    // ۲. تغییر عرض خارجی به ۹۰۰ میلی‌متر با همان مبنای بدنه ۱۸mm
    const unit900 = buildTemplate("KD-CABINET-BASE-UNIT", {
      width: 900,
      height: 720,
      depth: 550,
      carcassThickness: 18,
      frontThickness: 18,
      shelfCount: 1,
      frontLeaves: 2,
      frontGap: 3,
      sideClearance: 1.5,
    });
    expect(unit900).not.toBeNull();
    if (!unit900) return;

    // کف یونیت باید دقیقا ۹۰۰ - (۲ × ۱۸) = ۸۶۴ میلی‌متر باشد!
    const bottom900 = unit900.parts.find((p) => p.key === "bottom");
    expect(bottom900?.final.widthMm).toBe(864);

    // طبقه با لقی ۲mm: ۸۶۴ - ۲ = ۸۶۲ میلی‌متر
    const shelf900 = unit900.parts.find((p) => p.key === "shelf-1");
    expect(shelf900?.final.widthMm).toBe(862);

    // درز نما: عرض دهانه ۹۰۰ - ۲×۱.۵ = ۸۹۷؛ هر لنگه (۸۹۷ - ۳)/۲ = ۴۴۷ میلی‌متر
    const door1_900 = unit900.parts.find((p) => p.key.startsWith("front-1"));
    expect(door1_900?.final.widthMm).toBe(447);

    // برگه عملیات چاپی کارگاه و DXF
    const opsSheetHtml = buildOperationsSheetHtml(unit800);
    expect(opsSheetHtml).toContain("764");
    expect(opsSheetHtml).toContain("762");
  });

  // ───────────────────────── آزمون ج: یونیت کشودار، بالابر و برخورد گازور با شیشه ─────────────────────────
  it("ج) ترکیب معتبر و ناسازگار یراق‌آلات، آزمون جک بالابر، ریل کشو و تداخل گازور با شیشه", () => {
    // ۱. ریل کشو: ترکیب معتبر عمق ۵۵۰ -> ریل ۵۰۰mm بلوم؛ ترکیب نامعتبر عمق ۲۲۰ -> هشدار
    const validRunner = selectBlumRunnerLength(550, 16, 3, "GROOVED_3MM");
    expect(validRunner.valid).toBe(true);
    expect(validRunner.nominalLengthMm).toBe(500);

    const invalidRunner = selectBlumRunnerLength(220, 16, 3, "GROOVED_3MM");
    expect(invalidRunner.valid).toBe(false);
    expect(invalidRunner.reason).toContain("کوتاه‌ترین ریل بلوم");

    // ۲. جک بالابر AVENTOS: ترکیب معتبر ۹۰۰ × ۷۲۰ × ۱۸ -> جک 20F2500 (MF)
    const validLift = evaluateBlumAventosLift("AVENTOS_HF", 720, 900, 18, "MDF");
    expect(validLift.valid).toBe(true);
    expect(validLift.selectedMechanism?.code).toBe("20F2500");

    // ترکیب نامعتبر: یونیت دیواری با وزن سنگین غیرمجاز فراتر از رده HF
    const invalidLift = evaluateBlumAventosLift("AVENTOS_HF", 1000, 2000, 36, "GLASS");
    expect(invalidLift.valid).toBe(false);
    expect(invalidLift.status).toBe("OUT_OF_RANGE");

    // ۳. آزمون تداخل مستقل: درب شیشه‌خور با عرض بادر کم (۳۵mm) که باعث برخورد گازور ۳۵mm می‌شود
    const glassClashTest = auditCabinetCollisions({
      unitWidthMm: 600,
      unitHeightMm: 720,
      unitDepthMm: 320,
      carcassThicknessMm: 16,
      shelfPositionsYMm: [360],
      leaves: [
        {
          slotKey: "front-1",
          widthMm: 596,
          heightMm: 716,
          thicknessMm: 18,
          style: "GLASS",
          isGlass: true,
          swing: "LEFT",
          frameBorders: { left: 35, top: 60, right: 60, bottom: 60 }, // بادر ۳۵ میل کمتر از ۵۰ میل مجاز است
        },
      ],
    });
    const clash = glassClashTest.find((i) => i.code === "HINGE_CUP_GLASS_CLASH");
    expect(clash).toBeDefined();
    expect(clash?.severity).toBe("ERROR");
    expect(clash?.title).toContain("برخورد کاسه لولای بلوم");

    // آزمون اصلاح: با افزایش عرض بادر به ۶۰mm تداخل برطرف می‌شود
    const glassFixedTest = auditCabinetCollisions({
      unitWidthMm: 600,
      unitHeightMm: 720,
      unitDepthMm: 320,
      carcassThicknessMm: 16,
      shelfPositionsYMm: [360],
      leaves: [
        {
          slotKey: "front-1",
          widthMm: 596,
          heightMm: 716,
          thicknessMm: 18,
          style: "GLASS",
          isGlass: true,
          swing: "LEFT",
          frameBorders: { left: 60, top: 60, right: 60, bottom: 60 }, // اصلاح شد
        },
      ],
    });
    expect(glassFixedTest.filter((i) => i.code === "HINGE_CUP_GLASS_CLASH").length).toBe(0);
  });

  // ───────────────────────── آزمون د: پایداری پیش‌نویس قدیمی کاردو ─────────────────────────
  it("د) ویرایش یک جزء در پیش‌نویس، ذخیره و بازخوانی مجدد با حفظ نسخه و شناسه‌ها", () => {
    // شبیه‌سازی پیش‌نویس ذخیره‌شده شامل یک یونیت زمینی و قطعات همراه
    const baseUnit = buildTemplate("KD-CABINET-BASE-UNIT", {
      width: 800,
      height: 720,
      depth: 550,
      carcassThickness: 16,
      unitName: "یونیت زیر گاز",
    })!;

    const draftParts = baseUnit.parts.map((p) => ({
      ...p,
      id: `draft-${p.key}`,
      designInstanceId: "draft-unit-001",
      design: baseUnit,
      count: p.quantityPerUnit,
      unitRun: 1,
      unitName: "یونیت زیر گاز",
    }));

    // ویرایش عرض یونیت به ۹۰۰ و به‌روزرسانی پیش‌نویس
    const updatedUnit = buildTemplate("KD-CABINET-BASE-UNIT", {
      ...baseUnit.params,
      width: 900,
    })!;

    const updatedParts = updatedUnit.parts.map((p) => ({
      ...p,
      id: `draft-${p.key}`,
      designInstanceId: "draft-unit-001",
      design: updatedUnit,
      count: p.quantityPerUnit,
      unitRun: 1,
      unitName: "یونیت زیر گاز",
    }));

    // بازخوانی از روی قطعات به‌روزرسانی شده
    const reloaded = groupDoorRows(updatedParts);
    expect(reloaded.length).toBe(1);
    expect(reloaded[0].instanceId).toBe("draft-unit-001");
    expect(reloaded[0].build.geometry.widthMm).toBe(900);
    expect(reloaded[0].templateCode).toBe("KD-CABINET-BASE-UNIT");
    expect(reloaded[0].name).toBe("یونیت زیر گاز");
  });
});
