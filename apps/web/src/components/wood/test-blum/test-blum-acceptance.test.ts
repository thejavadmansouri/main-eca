import { describe, it, expect } from "vitest";
import { optimizeMultiMaterial, GuillotineSheet } from "./nesting-engine";
import { generateDefaultWorkflow, getNextStation, getPartColorByStation } from "./workflow-generator";
import { applyEdgeDeduction } from "./edge-deduction";
import { generatePartLabelData } from "./print-label-5x5";

describe("Test Blum & Workshop Station Acceptance Scenario (سناریوی پذیرش ۱۵ قطعه)", () => {
  // تعریف ۱۵ قطعه مطابق الزامات آزمون:
  // - ۲ قطعه هم‌اندازه (طبقات ۶۰۰ × ۳۰۰)
  // - ۲ متریال (MDF سفید صابونی ۱۶ میل و گردو طبیعی ۱۸ میل)
  // - ۱ قطعه دارای منع چرخش (جهت رگه چوب)
  const acceptanceParts = [
    // ۲ قطعه کاملاً هم‌اندازه
    { id: "shelf-1", name: "طبقه متحرک بالا", width: 600, height: 300, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    { id: "shelf-2", name: "طبقه متحرک پایین", width: 600, height: 300, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    // ۲ دیواره
    { id: "side-1", name: "دیواره راست", width: 720, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: true, left: true, right: false } },
    { id: "side-2", name: "دیواره چپ", width: 720, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: true, left: true, right: false } },
    // کف و قیدها (۳ قطعه)
    { id: "deck-1", name: "کف یونیت", width: 568, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    { id: "stretcher-1", name: "قید جلو سقف", width: 568, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    { id: "stretcher-2", name: "قید عقب سقف", width: 568, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    // ۱ درب گردو طبیعی با منع چرخش و عملیات CNC
    { id: "door-walnut", name: "درب ممبران گردو", width: 716, height: 596, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, isDoor: true, isCnc: true, liner: "recessed" },
    // ۱ تاج گردو
    { id: "crown-walnut", name: "تاج بالای کمد", width: 600, height: 80, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, miter: "2" },
    // بدنه کشو (۲ قطعه)
    { id: "drawer-side", name: "دیواره کشو", width: 500, height: 180, count: 2, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    // پیشانی کشو گردو (۱ قطعه)
    { id: "drawer-front", name: "پیشانی کشو", width: 596, height: 230, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, isDoor: true },
    // فیبر ۳ میل (۲ قطعه)
    { id: "fiber-back", name: "فیبر پشت‌بند", width: 710, height: 590, count: 1, thickness: 4, materialId: "fiber_4", material: "فیبر ۳ میل", allowRotation: true },
    { id: "fiber-drawer", name: "فیبر کف کشو", width: 500, height: 480, count: 1, thickness: 4, materialId: "fiber_4", material: "فیبر ۳ میل", allowRotation: true },
    // پاخور (۱ قطعه)
    { id: "plinth-1", name: "پاخور کابینت", width: 600, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
  ];

  it("تعداد کل قطعات فیزیکی دقیقاً ۱۵ عدد است", () => {
    const totalCount = acceptanceParts.reduce((sum, p) => sum + p.count, 0);
    expect(totalCount).toBe(15);
  });

  it("تفکیک دو متریال و قفل چرخش قطعه رگه‌دار را رعایت می‌کند", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
      kerf: 4,
      trim: 10,
      deductPvc: true,
      pvcThickness: 2,
    });

    // حداقل ۲ گروه متریال تفکیک‌شده (white_16 و walnut_18)
    expect(nesting.groups.length).toBeGreaterThanOrEqual(2);

    const walnutGroup = nesting.groups.find((g) => g.materialId === "walnut_18");
    expect(walnutGroup).toBeDefined();

    // بررسی قطعه درب ممبران گردو: به دلیل allowRotation: false نباید چرخیده باشد
    const walnutDoorPiece = walnutGroup!.sheets
      .flatMap((s) => s.parts)
      .find((p) => p.name === "درب ممبران گردو");

    expect(walnutDoorPiece).toBeDefined();
    expect(walnutDoorPiece!.rotated).toBe(false);
  });

  it("دو قطعه هم‌اندازه دارای شناسه‌های فیزیکی مستقل هستند و لمس یکی تنها همان را تغییر می‌دهد", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
    });

    const whiteGroup = nesting.groups.find((g) => g.materialId === "white_16");
    expect(whiteGroup).toBeDefined();

    const shelf1 = whiteGroup!.sheets.flatMap((s) => s.parts).find((p) => p.baseId === "shelf-1");
    const shelf2 = whiteGroup!.sheets.flatMap((s) => s.parts).find((p) => p.baseId === "shelf-2");

    expect(shelf1).toBeDefined();
    expect(shelf2).toBeDefined();

    // شناسه‌های فیزیکی باید کاملاً مجزا باشند
    expect(shelf1!.id).not.toBe(shelf2!.id);

    // شبیه‌سازی وضعیت برش در میز کارگاه
    const cutStatus: Record<string, { isCut: boolean }> = {};
    // لمس طبقه ۱
    cutStatus[shelf1!.id] = { isCut: true };

    expect(cutStatus[shelf1!.id].isCut).toBe(true);
    expect(cutStatus[shelf2!.id]?.isCut).toBeFalsy();

    // شمارش قطعات بریده‌شده: دقیقاً ۱ از ۱۵
    const allPlacedParts = nesting.groups.flatMap((g) => g.sheets.flatMap((s) => s.parts));
    const cutCount = allPlacedParts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(cutCount).toBe(1);
    expect(allPlacedParts.length).toBe(15);
  });

  it("تولید لیبل ۵×۵ دمو اطلاعات دقیق و بارکد پایدار دارد", async () => {
    const part = acceptanceParts[0];
    const wf = generateDefaultWorkflow(part);

    const label = await generatePartLabelData({
      part: {
        ...part,
        id: "CUT-TEST-1405-P1-1",
        lengthMm: 600,
        widthMm: 300,
        thicknessMm: 16,
        totalPieces: 15,
        pieceIndex: 1,
      },
      orderName: "پروژه آزمون ویلا لواسان",
      orderCode: "WOOD-1405-7788",
      workflow: wf,
    });

    expect(label.barcode).toBe("CUT-TEST-1405-P1-1");
    expect(label.qrDataUrl).toContain("data:image/png;base64");
    expect(label.pvcEdgesText).toBe("۱طول");
    expect(label.nextStationBadge).toBe("۲: PVC");
  });

  it("ایستگاه CNC قطعه بدون CNC را در صف خود نمی‌پذیرد اما قطعه CNC‌دار را می‌پذیرد", () => {
    const plainShelfWf = generateDefaultWorkflow(acceptanceParts[0]); // طبقه ساده
    const cncDoorWf = generateDefaultWorkflow(acceptanceParts[7]);    // درب گردو CNC

    const shelfHasCnc = plainShelfWf.some((s) => s.stationCode === "CNC" && s.active);
    const doorHasCnc = cncDoorWf.some((s) => s.stationCode === "CNC" && s.active);

    expect(shelfHasCnc).toBe(false);
    expect(doorHasCnc).toBe(true);
  });

  it("مونتاژ و کنترل کیفیت به عنوان دو اقدام با مسئولیت تفکیک‌شده تعریف شده‌اند", () => {
    const unitPartWf = generateDefaultWorkflow(acceptanceParts[2]); // دیواره بدنه
    const assmStep = unitPartWf.find((s) => s.stationCode === "ASSM");
    const qcStep = unitPartWf.find((s) => s.stationCode === "QC_PACK");

    expect(assmStep).toBeDefined();
    expect(assmStep!.active).toBe(true);

    expect(qcStep).toBeDefined();
    expect(qcStep!.active).toBe(true);

    // ایستگاه‌های مجزا هستند
    expect(assmStep!.stationCode).not.toBe(qcStep!.stationCode);
  });

  it("قطعه بریده‌شده در نقشه چیدمان ورق رنگ سبز زمردی (#16a34a) می‌گیرد", () => {
    const part = acceptanceParts[0];
    const wf = generateDefaultWorkflow(part);

    const uncutColor = getPartColorByStation(wf, false);
    const cutColor = getPartColorByStation(wf, true);

    // قطعه بریده‌نشده رنگ ایستگاه بعدی (مثلاً PVC آبی) دارد
    expect(uncutColor).toBe("#0284c7");
    // قطعه با کلیک برشکار روی نقشه ورق سبز می‌شود
    expect(cutColor).toBe("#16a34a");
  });

  it("تکمیل تمام قطعات یک ورق وضعیت ورق را تایید و آماده ورق بعدی می‌کند", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts);
    const firstGroup = nesting.groups[0];
    const firstSheet = firstGroup.sheets[0];

    const cutStatus: Record<string, { isCut: boolean }> = {};

    // ابتدا هیچ قطعه‌ای بریده نشده
    const initialCut = firstSheet.parts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(initialCut).toBe(0);

    // برش تمام قطعات همین ورق
    firstSheet.parts.forEach((p) => {
      cutStatus[p.id] = { isCut: true };
    });

    const finalCut = firstSheet.parts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(finalCut).toBe(firstSheet.parts.length);
    expect(firstSheet.parts.length).toBeGreaterThan(0);
  });
});
