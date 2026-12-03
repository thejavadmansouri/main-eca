import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  parseBlumExcel,
  generateBlumSampleExcelWorkbook,
  getBlumSampleDetailedParts,
} from "./excel-importer";
import { optimizeMultiMaterial } from "./nesting-engine";
import { generateDefaultWorkflow } from "./workflow-generator";

const USER_EXACT_CSV_REPORT = `"گزارش جامع چیدمان برش، ماشین‌کاری CNC و مراحل تولید کارگاه (کاردو AI)"
"تاریخ صدور:","۱۴۰۵/۹/۳"
"کل ورق‌های نو مورد نیاز:","6 ورق"
"کل پرتی‌های مصرفی از انبار:","0 قطعه"

"=== خلاصه شیت‌ها و راندمان به تفکیک جنس و ضخامت ورق ==="
"ردیف","جنس و ضخامت ورق","ابعاد ورق خام (mm)","تعداد شیت","پرتی مصرفی","متراژ مفید (m²)","راندمان کلی (%)","درصد ضایعات (%)","تعداد قطعات"
"1","ام‌دی‌اف سفید صابونی (۱۶ میل)","3660 × 1830","5","0","24.78","%74","%26","156"
"2","فیبر پشت ۳ یا ۴ میل","3660 × 1830","1","0","2.51","%37.5","%62.5","6"


"=== لیست تفصیلی قطعات، مختصات برش شیت، ماشین‌کاری CNC و مراحل کارگاهی ==="
"ردیف","نام قطعه","نقش قطعه","جنس و متریال","شماره شیت","ابعاد برش (طول mm)","ابعاد برش (عرض mm)","ابعاد نهایی (طول mm)","ابعاد نهایی (عرض mm)","کسر نوار (mm)","چرخش ۹۰°","مختصات X روی ورق","مختصات Y روی ورق","نوار لبه PVC","ضخامت نوار (mm)","عملیات CNC","نوع ماشین‌کاری CNC","شیار فیبر پشت ۴ میل","شیار لاینر LED","سوراخ گازور ۳۵mm","فارسی‌بر ۴۵°","تعداد ایستگاه","پایپ‌لاین کامل مراحل تولید (Workflow)","ایستگاه بعدی","وضعیت برش","توضیحات و یادداشت فنی"
"1","دیواره طرفین (Gables)","بدنه یونیت","ام‌دی‌اف سفید صابونی (۱۶ میل)","ورق #1","558","746","560","750","2 میل","خیر","10","10","بالا + پایین + چپ","۲ mm","ندارد","ندارد","دارد","ندارد","دارد","ندارد","3 ایستگاه","1: برش ➔ 2: PVC ➔ 3: مونتاژ","2: PVC","در انتظار برش",""
"9","دیواره طرفین (Gables)","بدنه یونیت","ام‌دی‌اف سفید صابونی (۱۶ میل)","ورق #1","746","558","560","750","2 میل","بله","2258","10","بالا + پایین + چپ","۲ mm","ندارد","ندارد","دارد","ندارد","دارد","ندارد","3 ایستگاه","1: برش ➔ 2: PVC ➔ 3: مونتاژ","2: PVC","در انتظار برش",""
"14","نمای کشو (fluted)","نمای کشو","ام‌دی‌اف سفید صابونی (۱۶ میل)","ورق #1","596","247","596","247","2 میل","خیر","10","1510","بدون نوار","-","دارد","طرح درب CNC (شیکر/ابزار)","ندارد","ندارد","ندارد","ندارد","7 ایستگاه","1: برش ➔ 2: CNC ➔ 3: سنباده زبر ➔ 4: سنباده نرم ➔ 5: چسب وکیوم ➔ 6: پرس وکیوم ➔ 7: مونتاژ","2: CNC","در انتظار برش",""
"20","پاخور جلو (Plinth)","فیلر / پاخور","ام‌دی‌اف سفید صابونی (۱۶ میل)","ورق #1","598","100","100","600","2 میل","بله","2820","1696","بالا","۲ mm","ندارد","ندارد","ندارد","ندارد","ندارد","ندارد","3 ایستگاه","1: برش ➔ 2: PVC ➔ 3: مونتاژ","2: PVC","در انتظار برش",""
"21","کف یونیت (Deck)","بدنه یونیت","ام‌دی‌اف سفید صابونی (۱۶ میل)","ورق #2","560","562","560","564","2 میل","خیر","10","10","بالا","۲ mm","ندارد","ندارد","دارد","ندارد","ندارد","ندارد","3 ایستگاه","1: برش ➔ 2: PVC ➔ 3: مونتاژ","2: PVC","در انتظار برش",""
"157","فیبر پشت (Back Panel 4mm)","فیبر پشت","فیبر پشت ۳ یا ۴ میل","ورق #1","576","726","576","726","2 میل","خیر","10","10","بدون نوار","-","ندارد","ندارد","ندارد","ندارد","ندارد","ندارد","2 ایستگاه","1: برش ➔ 2: مونتاژ","2: مونتاژ","در انتظار برش",""`;

describe("Blum Excel & CSV Importer for Kardo AI", () => {
  it("parses user exact 26-column Kardo AI / Blum CSV export flawlessly", () => {
    const result = parseBlumExcel(USER_EXACT_CSV_REPORT, "kardo-blum-export.csv");

    expect(result.parts.length).toBe(6);
    expect(result.totalPartsCount).toBe(6);
    expect(result.warnings.length).toBe(0);
    expect(result.issueDate).toBe("۱۴۰۵/۹/۳");
    expect(result.totalSheetsRequired).toBe(6);

    // بررسی خلاصه شیت‌ها
    expect(result.sheetSummaries).toBeDefined();
    expect(result.sheetSummaries?.length).toBe(2);
    expect(result.sheetSummaries![0].material).toContain("ام‌دی‌اف سفید");
    expect(result.sheetSummaries![0].sheetsCount).toBe(5);
    expect(result.sheetSummaries![0].efficiencyPercent).toBe(74);
    expect(result.sheetSummaries![1].material).toContain("فیبر پشت");
    expect(result.sheetSummaries![1].sheetsCount).toBe(1);

    // ۱. بررسی دیواره طرفین با سوراخ لولا و شیار فیبر پشت
    const gable = result.parts[0];
    expect(gable.name).toContain("دیواره طرفین");
    expect(gable.sheetNumber).toBe("ورق #1");
    expect(gable.sheetIndex).toBe(1);
    expect(gable.cutLength).toBe(558);
    expect(gable.cutWidth).toBe(746);
    expect(gable.finishedHeight).toBe(560);
    expect(gable.finishedWidth).toBe(750);
    expect(gable.isRotated).toBe(false);
    expect(gable.x).toBe(10);
    expect(gable.y).toBe(10);
    expect(gable.edges?.top).toBe(true);
    expect(gable.edges?.bottom).toBe(true);
    expect(gable.edges?.left).toBe(true);
    expect(gable.edges?.right).toBe(false);
    expect(gable.edgeThickness).toBe(2);
    expect(gable.hasBackGroove).toBe(true);
    expect(gable.hasHingeHoles).toBe(true);
    expect(gable.isCnc).toBe(true);
    expect(gable.stationCount).toBe(3);
    expect(gable.workflowPipeline).toBe("1: برش ➔ 2: PVC ➔ 3: مونتاژ");
    expect(gable.nextStation).toBe("2: PVC");

    // ۲. بررسی قطعه چرخیده ۹۰ درجه
    const rotatedGable = result.parts[1];
    expect(rotatedGable.cutLength).toBe(746);
    expect(rotatedGable.cutWidth).toBe(558);
    expect(rotatedGable.isRotated).toBe(true);
    expect(rotatedGable.x).toBe(2258);
    expect(rotatedGable.y).toBe(10);

    // ۳. بررسی نمای کشو با عملیات CNC و پایپ‌لاین ۷ مرحله‌ای
    const flutedFront = result.parts.find((p) => p.name.includes("fluted"));
    expect(flutedFront).toBeDefined();
    expect(flutedFront?.isDoor).toBe(true);
    expect(flutedFront?.isCnc).toBe(true);
    expect(flutedFront?.cncType).toContain("طرح درب CNC");
    expect(flutedFront?.stationCount).toBe(7);
    expect(flutedFront?.workflowPipeline).toContain("پرس وکیوم");
    expect(flutedFront?.nextStation).toBe("2: CNC");
    expect(flutedFront?.edgeThickness).toBe(0);

    // ۴. بررسی فیبر پشت با ضخامت ۴ میل و ۲ ایستگاه
    const backPanel = result.parts.find((p) => p.name.includes("Back Panel"));
    expect(backPanel).toBeDefined();
    expect(backPanel?.thickness).toBe(4);
    expect(backPanel?.materialId).toBe("fiber-4");
    expect(backPanel?.stationCount).toBe(2);
    expect(backPanel?.workflowPipeline).toBe("1: برش ➔ 2: مونتاژ");
  });

  it("generates a valid binary Excel workbook with full 26 columns matching Blum sample", () => {
    const buffer = generateBlumSampleExcelWorkbook();
    expect(buffer).toBeDefined();
    expect(buffer.length).toBeGreaterThan(1000);

    const parsed = parseBlumExcel(buffer, "kardo-sample-workbook.xlsx");
    expect(parsed.parts.length).toBe(7);
    expect(parsed.totalPartsCount).toBe(7);
    expect(parsed.hasCncOperations).toBe(true);
    expect(parsed.sheetSummaries?.length).toBe(2);
  });

  it("parses German/English Blum DYNAPLAN headers correctly", () => {
    const germanRows = [
      {
        Pos: 1,
        Bezeichnung: "Front MDF",
        Länge: 716,
        Breite: 446,
        Dicke: 18,
        Menge: 2,
        Werkstoff: "MDF High Gloss",
        Bearbeitung: "Topfbandbohrung",
      },
      {
        Pos: 2,
        Bezeichnung: "Korpusseite",
        Länge: 720,
        Breite: 560,
        Dicke: 16,
        Menge: 2,
        Werkstoff: "Spanplatte weiß",
        Bearbeitung: "",
      },
    ];

    const ws = XLSX.utils.json_to_sheet(germanRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Zuschnittliste");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });

    const result = parseBlumExcel(new Uint8Array(buf), "dynaplan-export.xlsx");
    expect(result.parts.length).toBe(2);
    expect(result.totalPartsCount).toBe(4); // 2 + 2

    const front = result.parts.find((p) => p.name.includes("Front"));
    expect(front).toBeDefined();
    expect(front?.length).toBe(716);
    expect(front?.width).toBe(446);
    expect(front?.count).toBe(2);
    expect(front?.isDoor).toBe(true);
    expect(front?.isCnc).toBe(true);
  });

  it("feeds user Blum parts directly into Kardo AI nesting engine and workflow generator", () => {
    const result = parseBlumExcel(USER_EXACT_CSV_REPORT, "kardo-order.csv");

    const nesting = optimizeMultiMaterial(result.parts, {
      sheetWidth: 3660,
      sheetHeight: 1830,
      kerf: 4,
      trim: 10,
    });

    expect(nesting.grandTotalParts).toBe(6);
    expect(nesting.groups.length).toBe(2); // MDF + Fiber

    const mdfGroup = nesting.groups.find((g) => g.materialName.includes("سفید") || g.materialId.includes("white"));
    expect(mdfGroup).toBeDefined();
    expect(mdfGroup?.sheets.length).toBeGreaterThanOrEqual(1);

    const doorPart = result.parts.find((p) => p.isDoor);
    expect(doorPart).toBeDefined();
    const workflow = generateDefaultWorkflow(doorPart!);
    expect(workflow.some((s) => s.stationCode === "CNC")).toBe(true);
  });
});

it("reads Persian CSV bytes from a file upload without a UTF-8 BOM", () => {
  const expected = parseBlumExcel(USER_EXACT_CSV_REPORT, "order.csv");
  const uploaded = new TextEncoder().encode(USER_EXACT_CSV_REPORT).buffer;
  expect(expected.parts.length).toBeGreaterThan(0);
  expect(parseBlumExcel(uploaded, "order.CSV")).toEqual({ ...expected, sourceFile: "order.CSV" });
});

it("reads individual edge bands, drilling instructions and grain from the workshop template", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["ردیف", "نام قطعه", "طول", "عرض", "نوار طول ۱", "نوار عرض ۲", "عملیات CNC / سوراخکاری", "جهت رگه چوب"],
    [1, "بدنه", 720, 560, "2mm", "1mm", "کاسه لولا ۳۵mm بلوم", "طولی"],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Parts");
  const [part] = parseBlumExcel(XLSX.write(book, { type: "array", bookType: "xlsx" })).parts;
  expect(part).toMatchObject({
    edges: { top: true, bottom: false, left: false, right: true },
    edgeThicknessBySide: { top: 2, right: 1 }, isCnc: true, hasHingeHoles: true, allowRotation: false,
  });
});
