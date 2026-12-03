import { describe, expect, it } from "vitest";

import {
  applyTechnicalProfile,
  buildPartLabelHtml,
  buildTemplate,
  computeKabinetkarTwoDoorBaseCm,
  deduplicateSharedParts,
  DESIGN_TEMPLATES,
  listTemplates,
  parseTabularCuttingRows,
  partSnapshot,
  setInstanceRun,
  toAppliedParts,
} from "./index";
import { buildDesignDxf } from "./dxf";
import { buildOperationsSheetHtml } from "./ops-sheet";
import { planSheets } from "../wood-sheet-plan";
import type { DesignBuild } from "./types";

function requireBuild(code: string, params?: Record<string, unknown>, leafConfigs?: Record<string, unknown>): DesignBuild {
  const build = buildTemplate(code, params as never, leafConfigs as never);
  if (!build) throw new Error(`template ${code} not found`);
  return build;
}

function groovePrimitives(build: DesignBuild) {
  return build.geometry.primitives.filter((p) => p.layer === "GROOVE");
}

describe("کتابخانهٔ طراحی کاردو — سلامت مدل‌ها", () => {
  it("تمام مدل‌های آماده (درب، نما، ستون و یونیت‌های کابینت) از طراحی مستقل کاردو هستند", () => {
    expect(DESIGN_TEMPLATES.length).toBeGreaterThanOrEqual(20);
    for (const tpl of DESIGN_TEMPLATES) {
      expect(tpl.code).toMatch(/^KD-/);
      expect(tpl.version).toBeTruthy();
      expect(tpl.source.kind).toBe("KARDO_ORIGINAL");
      expect(tpl.source.redistributable).toBe(true);
      const build = tpl.build({ ...tpl.defaults });
      expect(build.parts.length).toBeGreaterThan(0);
      expect(build.geometry.widthMm).toBeGreaterThan(0);
      expect(build.geometry.heightMm).toBeGreaterThan(0);
      expect(build.readiness.design).toBe("DESIGN_READY");
    }
  });

  it("همهٔ مدل‌های پایه و یونیت‌های کابینت در فهرست هستند", () => {
    const codes = listTemplates().map((t) => t.code);
    for (const code of [
      "KD-DOOR-FLAT",
      "KD-DOOR-SHAKER",
      "KD-CAB-DOOR-SHAKER-CNC",
      "KD-DOOR-GROOVE-V",
      "KD-DOOR-GROOVE-H",
      "KD-DOOR-DOUBLE-FRAME",
      "KD-DOOR-ARCH-CROWN",
      "KD-DOOR-GLASS",
      "KD-DOOR-SLAT",
      "KD-DOOR-LOBBY-DOUBLE",
      "KD-PANEL-FLUTED",
      "KD-CAB-DECOR-COLUMN",
      "KD-CAB-FIXED-PANEL",
      "KD-DRAWER-FRONT",
      "KD-CLOSET-DOOR",
      "KD-CABINET-BASE-UNIT",
      "KD-CABINET-WALL-UNIT",
      "KD-CABINET-TALL-UNIT",
      "KD-CABINET-DRAWER-UNIT",
      "KD-CABINET-CORNER-UNIT",
      "KD-CABINET-SINK-UNIT",
    ]) {
      expect(codes).toContain(code);
    }
  });

  it("هیچ عمق یا ابزار CNC حدس زده نشده است", () => {
    const grooved = requireBuild("KD-DOOR-SHAKER", { grooveCount: 3 });
    expect(grooved.cncOps.length).toBeGreaterThan(0);
    for (const op of grooved.cncOps) {
      expect(op.depthMm).toBeNull();
      expect(op.toolFamily).toBeNull();
      expect(op.depthSource).toBe("UNSET");
      expect(op.requiresApproval).toBe(true);
    }
    expect(grooved.readiness.production).toBe("DESIGN_READY");
    expect(grooved.readiness.issues.some((i) => i.code === "CNC_DEPTH_UNSET")).toBe(true);
  });
});

describe("سه رگرسیون شناخته‌شده (بخش ۲)", () => {
  it("رگرسیون ۱: در قاب نامتقارن (چپ ۶۰ و راست ۹۰)، پیش‌نمایش، لیست قطعات و DXF هر عضو اندازهٔ واقعی خودش را می‌دهند", async () => {
    const build = requireBuild("KD-DOOR-SHAKER", {
      width: 500,
      height: 720,
      borderLeft: 60,
      borderRight: 90,
      borderTop: 70,
      borderBottom: 80,
      glass: true,
      glassRebate: 12,
      grooveCount: 0,
    });

    const stileLeft = build.parts.find((p) => p.key === "stile-left")!;
    const stileRight = build.parts.find((p) => p.key === "stile-right")!;
    const railTop = build.parts.find((p) => p.key === "rail-top")!;
    const railBottom = build.parts.find((p) => p.key === "rail-bottom")!;

    expect(stileLeft.final.widthMm).toBe(60);
    expect(stileRight.final.widthMm).toBe(90);
    expect(railTop.final.lengthMm).toBe(70);
    expect(railBottom.final.lengthMm).toBe(80);
    // عرض دهانهٔ داخلی = 500 - 60 - 90 = 350
    expect(railTop.final.widthMm).toBe(350);

    // بررسی پیش‌نمایش هندسی (پنجرهٔ INNER از x=60 شروع و با عرض 350 تا x=410 می‌رود؛ یعنی راست = 90)
    const innerRect = build.geometry.primitives.find((p) => p.kind === "rect" && p.layer === "INNER");
    expect(innerRect && innerRect.kind === "rect" ? innerRect.x : null).toBe(60);
    expect(innerRect && innerRect.kind === "rect" ? innerRect.w : null).toBe(350);

    // بررسی خروجی DXF هر دو ستون قاب
    const dxfLeft = await buildDesignDxf(build, "stile-left");
    const dxfRight = await buildDesignDxf(build, "stile-right");
    expect(dxfLeft?.filename).toContain("stile-left-60x570");
    expect(dxfRight?.filename).toContain("stile-right-90x570");
    expect(dxfLeft?.content).toContain("60×570×40 mm");
    expect(dxfRight?.content).toContain("90×570×40 mm");
  });

  it("رگرسیون ۲: قطعهٔ شیشه با خانوادهٔ مستقل GLASS (نه HDF) ساخته می‌شود و اندازهٔ نمایان و سفارش شیشه جدا هستند", () => {
    const build = requireBuild("KD-DOOR-GLASS", {
      width: 500,
      height: 720,
      borderLeft: 60,
      borderRight: 90,
      borderTop: 60,
      borderBottom: 60,
      glass: true,
      glassThickness: 6,
      glassRebate: 12,
    });
    const glassPart = build.parts.find((p) => p.key === "glass")!;
    expect(glassPart).toBeTruthy();
    expect(glassPart.category).toBe("GLASS");
    expect(glassPart.material.core).toBe("GLASS");
    expect(glassPart.material.core).not.toBe("HDF");

    // دهانهٔ نمایان = 500 - 150 = 350 در 720 - 120 = 600
    expect(glassPart.glassSpec?.visibleWidthMm).toBe(350);
    expect(glassPart.glassSpec?.visibleHeightMm).toBe(600);
    // اندازهٔ سفارش شیشه با نشیمن ۱۲ میلی‌متر در هر طرف و ۲ میلی‌متر لقی کل = 350 + 24 - 2 = 372 در 600 + 24 - 2 = 622
    expect(glassPart.glassSpec?.orderWidthMm).toBe(372);
    expect(glassPart.glassSpec?.orderHeightMm).toBe(622);
    expect(glassPart.final.widthMm).toBe(372);
    expect(glassPart.final.lengthMm).toBe(622);

    const applied = toAppliedParts(build);
    const appliedGlass = applied.find((p) => p.designPartKey === "glass")!;
    expect(appliedGlass.partType).toBe("GLASS");
    expect(appliedGlass.materialCore).toBe("GLASS");
    expect(appliedGlass.sheetNestable).toBe(false);
  });

  it("رگرسیون ۳: تغییر هندسه یا ضخامت پس از تأیید فنی، تأیید عملیات CNC را نیازمند بازبینی (CNC_APPROVAL_STALE) می‌کند", () => {
    const build = requireBuild("KD-DOOR-SHAKER", { width: 900, grooveCount: 3 });
    const approvals = Object.fromEntries(
      build.cncOps.map((op) => [
        op.id,
        {
          opId: op.id,
          depthMm: 6,
          toolFamily: "V-Bit 90",
          machineProfileId: "CNC-01",
          approvedBy: "مسئول فنی",
          approvedAt: new Date().toISOString(),
        },
      ]),
    );
    const approved = applyTechnicalProfile(build, { approvals, machineProfileConfirmed: true });
    expect(approved.readiness.production).toBe("PRODUCTION_READY");

    // اکنون عرض قطعه بدون تأیید مجدد تغییر می‌کند
    const editedAfterApproval: DesignBuild = {
      ...approved,
      geometry: { ...approved.geometry, widthMm: 1050 },
      paramsSignature: undefined,
    };
    const reevaluated = applyTechnicalProfile(editedAfterApproval, { approvals: {}, machineProfileConfirmed: true });
    expect(reevaluated.readiness.production).toBe("DESIGN_READY");
    expect(reevaluated.readiness.issues.some((i) => i.code === "CNC_APPROVAL_STALE")).toBe(true);
  });
});

describe("دو روش ساخت متفاوت برای دو طرح شیکر هم‌ظاهر (بخش ۵)", () => {
  it("شیکر مونتاژی ۵ قطعه و شیکر یک‌تکه CNC تنها ۱ قطعه تولید می‌کند", () => {
    const assembled = requireBuild("KD-DOOR-SHAKER", { width: 450, height: 716, grooveCount: 0, glass: false });
    const onePieceCnc = requireBuild("KD-CAB-DOOR-SHAKER-CNC", { width: 450, height: 716, grooveCount: 0 });

    expect(assembled.parts.filter((p) => p.category === "FRONT")).toHaveLength(5);
    expect(onePieceCnc.parts.filter((p) => p.category === "FRONT")).toHaveLength(1);
    expect(onePieceCnc.cncOps.some((op) => op.type === "POCKET")).toBe(true);
  });
});

describe("تطبیق با کابینت‌کار (بخش ۳)", () => {
  it("تغییر عرض یونیت دولنگه در فرمول مشاهده‌شدهٔ کابینت‌کار و در کاردو رفتار هم‌ارز دارند", () => {
    const k80 = computeKabinetkarTwoDoorBaseCm(80);
    const k100 = computeKabinetkarTwoDoorBaseCm(100);

    // بدنه چپ و راست با تغییر عرض یونیت تغییر نمی‌کنند
    expect(k80.sideLeft).toEqual(k100.sideLeft);
    expect(k80.sideRight).toEqual(k100.sideRight);
    // کف، تیرک، طبقه، پشت‌بند و لنگه‌ها با تغییر عرض یونیت تغییر می‌کنند
    expect(k100.bottom.lengthCm - k80.bottom.lengthCm).toBeCloseTo(20, 2);
    expect(k100.topRails.lengthCm - k80.topRails.lengthCm).toBeCloseTo(20, 2);
    expect(k100.shelf.lengthCm - k80.shelf.lengthCm).toBeCloseTo(20, 2);
    expect(k100.backboard3mm.widthCm - k80.backboard3mm.widthCm).toBeCloseTo(20, 2);
    expect(k100.doorLeaf.widthCm - k80.doorLeaf.widthCm).toBeCloseTo(10, 2);

    // مقایسه با یونیت زمینی کاردو
    const u800 = requireBuild("KD-CABINET-BASE-UNIT", { width: 800, height: 720, depth: 550 });
    const u1000 = requireBuild("KD-CABINET-BASE-UNIT", { width: 1000, height: 720, depth: 550 });
    expect(u800.parts.find((p) => p.key === "carcass-left")?.final).toEqual(
      u1000.parts.find((p) => p.key === "carcass-left")?.final,
    );
    expect(
      (u1000.parts.find((p) => p.key === "bottom")?.final.widthMm ?? 0) -
        (u800.parts.find((p) => p.key === "bottom")?.final.widthMm ?? 0),
    ).toBe(200);
    expect(
      (u1000.parts.find((p) => p.key === "front-1")?.final.widthMm ?? 0) -
        (u800.parts.find((p) => p.key === "front-1")?.final.widthMm ?? 0),
    ).toBe(100);
  });

  it("خروجی ۱۰ ستونی کابینت‌کار (سانتی‌متر + کدهای لبه N/SH/NG) را به‌درستی به میلی‌متر و قطعات کاردو تبدیل می‌کند", () => {
    const sample10Col = [
      ["طول", "عرض", "تعداد", "متریال", "نام قطعه", "طول 1", "عرض 1", "طول 2", "عرض 2", "نام یونیت"],
      ["70.4", "54.8", "1", "بدنه", "بدنه چپ", "N", "*", "*", "SH", "زمینی 80"],
      ["70.4", "54.8", "1", "بدنه", "بدنه راست", "N", "*", "*", "SH", "زمینی 80"],
      ["70.6", "39.3", "2", "رنگ 1", "درب", "NG", "N", "N", "N", "زمینی 80"],
      ["71", "78.2", "1", "سه میل", "سه میل", "*", "*", "*", "*", "زمینی 80"],
    ];
    const parsed = parseTabularCuttingRows(sample10Col);
    expect(parsed.format).toBe("KABINETKAR_10COL");
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.items).toHaveLength(4);
    expect(parsed.items[0].lengthMm).toBe(704);
    expect(parsed.items[0].widthMm).toBe(548);
    expect(parsed.items[2].partType).toBe("DOOR");
    expect(parsed.items[2].thicknessMm).toBe(18);
    expect(parsed.items[2].edgeL1).toContain("گازور");
    expect(parsed.items[3].partType).toBe("BACK");
    expect(parsed.items[3].thicknessMm).toBe(3);
  });
});

describe("سناریوی کامل پذیرش نهایی (بخش ۸)", () => {
  it("یونیت زمینی دولنگه (لنگه ۱ شیشه‌خور نامتقارن ۶۰/۹۰ + لنگه ۲ ساده) + ستون تزئینی سه‌شیار با تغییر عرض، تیراژ ۲، تعویض تب و بازیابی پیش‌نویس", async () => {
    // ۱. ساخت یونیت زمینی دولنگه: لنگه چپ شیشه‌خور با قاب چپ ۶۰ و راست ۹۰، لنگه راست ساده تخت
    const initialUnit = requireBuild(
      "KD-CABINET-BASE-UNIT",
      { width: 800, height: 720, depth: 550, toeKick: 100 },
      {
        "front-1": {
          slotKey: "front-1",
          label: "لنگه چپ (شیشه‌خور نامتقارن)",
          kind: "DOOR",
          leafSide: "LEFT",
          pairedWithKey: "front-2",
          style: "GLASS",
          colorSlot: 1,
          borderLeft: 60,
          borderRight: 90,
          borderTop: 60,
          borderBottom: 60,
          glass: true,
          glassThickness: 6,
          glassRebate: 12,
        },
        "front-2": {
          slotKey: "front-2",
          label: "لنگه راست (ساده تخت)",
          kind: "DOOR",
          leafSide: "RIGHT",
          pairedWithKey: "front-1",
          style: "FLAT",
          colorSlot: 2,
          glass: false,
        },
      },
    );

    // ۲. ساخت ستون تزئینی مستقل سه‌شیار کنار یونیت
    const decorColumn = requireBuild("KD-CAB-DECOR-COLUMN", {
      width: 100,
      height: 720,
      thickness: 18,
      grooveCount: 3,
      grooveDirection: "V",
    });

    // ۳. تغییر عرض یونیت از ۸۰۰ به ۹۰۰ میلی‌متر با حفظ تنظیمات هر دو لنگه
    const resizedUnit = requireBuild(
      "KD-CABINET-BASE-UNIT",
      { ...initialUnit.params, width: 900 },
      initialUnit.leafConfigs,
    );

    // افزودن هر دو محصول به سفارش (با شناسه‌های نمونه مستقل)
    const unitParts = toAppliedParts(resizedUnit, {
      instanceId: "unit-base-1",
      unitRun: 1,
      unitName: "یونیت زمینی دولنگه ۱",
    });
    const columnParts = toAppliedParts(decorColumn, {
      instanceId: "col-decor-1",
      unitRun: 1,
      unitName: "ستون تزئینی کنار یونیت",
    });

    // ۴. تغییر تیراژ یونیت به ۲ (تیراژ ستون تزئینی = ۱ باقی می‌ماند)
    let orderParts = setInstanceRun([...unitParts, ...columnParts], "unit-base-1", 2);

    // ۵. شبیه‌سازی تعویض تب و ذخیره/بازکردن پیش‌نویس در مرورگر (Draft Serialization)
    const savedDraftJson = JSON.stringify({
      customUnits: orderParts,
      productSections: ["CABINET", "DOOR"],
      activeTab: "DOOR",
    });
    const restoredDraft = JSON.parse(savedDraftJson);
    orderParts = restoredDraft.customUnits;

    // معیار پذیرش ۱: چهار لنگه (۲ عدد لنگه چپ شیشه‌خور + ۲ عدد لنگه راست ساده) و ۱ ستون مستقل در سفارش داریم
    const leftStileLeft = orderParts.find((p) => p.designPartKey === "front-1-stile-left")!;
    const leftStileRight = orderParts.find((p) => p.designPartKey === "front-1-stile-right")!;
    const rightSimpleLeaf = orderParts.find((p) => p.designPartKey === "front-2")!;
    const columnLeaf = orderParts.find((p) => p.designInstanceId === "col-decor-1" && p.designPartKey === "leaf")!;

    expect(leftStileLeft.count).toBe(2); // برای ۲ یونیت = ۲ لنگه چپ
    expect(leftStileRight.count).toBe(2);
    expect(rightSimpleLeaf.count).toBe(2); // برای ۲ یونیت = ۲ لنگه راست ساده
    // جمع لنگه‌ها در سفارش = ۲ لنگه چپ + ۲ لنگه راست = ۴ لنگه
    expect(leftStileLeft.count + rightSimpleLeaf.count).toBe(4);
    expect(columnLeaf.count).toBe(1); // تیراژ ستون مستقل تغییر نکرده و ۱ است

    // معیار پذیرش ۲: عرض دو عضو قاب در تصویر، لیست برش و فایل DXF دقیقاً ۶۰ و ۹۰ میلی‌متر است
    expect(leftStileLeft.widthMm).toBe(60);
    expect(leftStileRight.widthMm).toBe(90);
    const dxfStileLeft = await buildDesignDxf(resizedUnit, "front-1-stile-left", {
      orderCode: "WOOD-1405-TEST",
      partBarcode: "CUT-00101",
    });
    const dxfStileRight = await buildDesignDxf(resizedUnit, "front-1-stile-right", {
      orderCode: "WOOD-1405-TEST",
      partBarcode: "CUT-00102",
    });
    expect(dxfStileLeft?.content).toContain("60×");
    expect(dxfStileRight?.content).toContain("90×");

    // معیار پذیرش ۳: ابعاد شیشه و جنس GLASS در سفارش خرید درست است و سه شیار ستون به انبار پرتی اضافه نمی‌شوند
    const glassRow = orderParts.find((p) => p.designPartKey === "front-1-glass")!;
    expect(glassRow).toBeTruthy();
    expect(glassRow.materialCore).toBe("GLASS");
    expect(glassRow.partType).toBe("GLASS");
    expect(glassRow.sheetNestable).toBe(false);
    expect(glassRow.count).toBe(2); // ۲ جام شیشه برای ۲ یونیت
    expect(glassRow.glassSpec?.orderWidthMm).toBe(glassRow.widthMm);

    // چیدمان ورق فقط قطعات ورق (sheetNestable !== false) را می‌چیند؛ شیارهای سطحی ستون هیچ تکهٔ داخلی تولید نمی‌کنند
    const nestable = orderParts.filter((p) => p.sheetNestable !== false);
    expect(nestable.some((p) => p.materialCore === "GLASS")).toBe(false);
    const colOnlyPlan = planSheets([
      {
        id: columnLeaf.id,
        name: columnLeaf.name,
        material: columnLeaf.material,
        thicknessMm: columnLeaf.thicknessMm,
        lengthMm: columnLeaf.lengthMm,
        widthMm: columnLeaf.widthMm,
        count: columnLeaf.count,
        grain: columnLeaf.grain,
      },
    ]);
    // یک ستون روی یک ورق فقط ۱ برش بیرونی دارد؛ ۳ شیار سطحی هیچ قطعه یا پرتی داخلی اضافه نمی‌سازند
    expect(colOnlyPlan.sheets).toHaveLength(1);
    expect(colOnlyPlan.sheets[0].cuts).toHaveLength(1);

    // معیار پذیرش ۴: عملیات CNC تأییدنشده متوقف است و پس از تأیید معتبر آمادهٔ تولید می‌شود
    expect(columnLeaf.designSnapshot?.readiness.production).toBe("DESIGN_READY");
    expect(
      columnLeaf.designSnapshot?.readiness.issues.some((i) => i.code === "CNC_DEPTH_UNSET"),
    ).toBe(true);
    const colApproved = applyTechnicalProfile(decorColumn, {
      machineProfileConfirmed: true,
      approvals: Object.fromEntries(
        decorColumn.cncOps.map((op) => [
          op.id,
          {
            opId: op.id,
            depthMm: 4,
            toolFamily: "Core Box 6mm",
            machineProfileId: "CNC-BIESSE-01",
            approvedBy: "مهندس مسئول فنی",
            approvedAt: new Date().toISOString(),
          },
        ]),
      ),
    });
    expect(colApproved.readiness.production).toBe("PRODUCTION_READY");

    // معیار پذیرش ۵: برگهٔ ساخت و لیبل مشخص می‌کنند قطعه متعلق به کدام سفارش، یونیت، لنگه و محل نصب است
    const opsHtml = buildOperationsSheetHtml(resizedUnit, {
      orderCode: "WOOD-1405-9901",
      partBarcode: "CUT-00101",
      partKey: "front-1-stile-left",
    });
    expect(opsHtml).toContain("WOOD-1405-9901");
    expect(opsHtml).toContain("CUT-00101");
    expect(opsHtml).toContain("یونیت کابینت زمینی با دو نمای مستقل");
    expect(opsHtml).toContain("لنگه چپ");

    const labelHtml = buildPartLabelHtml(leftStileLeft.designSnapshot!, {
      orderCode: "WOOD-1405-9901",
      partBarcode: "CUT-00101-1",
      pieceIndex: 1,
      totalPieces: 2,
    });
    expect(labelHtml).toContain("WOOD-1405-9901");
    expect(labelHtml).toContain("CUT-00101-1");
    expect(labelHtml).toContain("یونیت زمینی دولنگه ۱");
    expect(labelHtml).toContain("لنگه چپ");

    // معیار پذیرش ۶: تغییر بعدی کاتالوگ، طرح ذخیره‌شدهٔ سفارش قبلی را عوض نمی‌کند
    const mutatedCatalogUnit = requireBuild("KD-CABINET-BASE-UNIT", { width: 1600, height: 900 });
    expect(mutatedCatalogUnit.geometry.widthMm).toBe(1600);
    expect(leftStileLeft.designSnapshot?.params.width).toBe(900);
    expect(leftStileLeft.widthMm).toBe(60);
    expect(leftStileRight.widthMm).toBe(90);
  });

  it("تاج و پاخور مشترک بین دو یونیت فقط یک بار با طول تجمیعی در لیست قطعات وارد می‌شوند", () => {
    const u1 = requireBuild("KD-CABINET-BASE-UNIT", { width: 800, hasSharedToeKick: true, hasSharedCrown: true });
    const u2 = requireBuild("KD-CABINET-BASE-UNIT", { width: 600, hasSharedToeKick: true, hasSharedCrown: true });
    const combined = deduplicateSharedParts([
      ...toAppliedParts(u1, { instanceId: "u1", unitName: "یونیت ۱" }),
      ...toAppliedParts(u2, { instanceId: "u2", unitName: "یونیت ۲" }),
    ]);
    const sharedToes = combined.filter((p) => p.sharedGroupKey === "SHARED-TOE-KICK");
    const sharedCrowns = combined.filter((p) => p.sharedGroupKey === "SHARED-CROWN");
    expect(sharedToes).toHaveLength(1);
    expect(sharedCrowns).toHaveLength(1);
    expect(sharedToes[0].widthMm).toBe(1400); // 800 + 600
    expect(sharedCrowns[0].widthMm).toBe(1400);
  });
});
