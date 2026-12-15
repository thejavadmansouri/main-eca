import * as React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";
import {
  parseBlumExcel,
  parseCleanNumber,
  generateBlumSampleExcelWorkbook,
  getBlumSampleDetailedParts,
} from "./excel-importer";
import { ExcelImportCard } from "./ExcelImportCard";
import { applyEdgeDeduction } from "./edge-deduction";
import { optimizeMultiMaterial } from "./nesting-engine";
import { generateDefaultWorkflow } from "./workflow-generator";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
});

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
    expect(backPanel?.materialId).toBe("fiber_4");
    expect(backPanel?.stationCount).toBe(2);
    expect(backPanel?.workflowPipeline).toBe("1: برش ➔ 2: مونتاژ");
    expect(gable.edgeDeducted).toBe(true);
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

it("reads Persian CSV bytes from a file upload without a UTF-8 BOM and generates unique batch IDs", () => {
  const expected = parseBlumExcel(USER_EXACT_CSV_REPORT, "order.csv");
  const uploaded = new TextEncoder().encode(USER_EXACT_CSV_REPORT).buffer;
  const actual = parseBlumExcel(uploaded, "order.CSV");
  expect(expected.parts.length).toBeGreaterThan(0);
  expect(actual.parts.length).toBe(expected.parts.length);
  expect(actual.parts[0].id).not.toBe(expected.parts[0].id);
  expect(actual.parts[0].baseId).not.toBe(expected.parts[0].baseId);

  const normalize = (p: (typeof expected.parts)[number]) => ({
    ...p,
    id: undefined,
    baseId: undefined,
    barcode: undefined,
    designSnapshot: undefined,
  });
  expect(actual.parts.map(normalize)).toEqual(expected.parts.map(normalize));
  expect(actual.sheetSummaries).toEqual(expected.sheetSummaries);
  expect(actual.totalSheetsRequired).toBe(expected.totalSheetsRequired);
  expect(actual.issueDate).toBe(expected.issueDate);
  expect(actual.sourceFile).toBe("order.CSV");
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

describe("Excel importer fixes (thousands commas, edgeDeducted, materialId, ExcelImportCard)", () => {
  it("strips thousands commas before decimals and handles Persian digits in parseCleanNumber", () => {
    expect(parseCleanNumber("1,200")).toBe(1200);
    expect(parseCleanNumber("1,250.5")).toBe(1250.5);
    expect(parseCleanNumber("۱,۲۰۰")).toBe(1200);
    expect(parseCleanNumber("۱٬۲۵۰٫۵")).toBe(1250.5);
    expect(parseCleanNumber("1,200,000")).toBe(1200000);
    expect(parseCleanNumber("12,5")).toBe(12.5);
    expect(parseCleanNumber("۱,۲۰۰ میل")).toBe(1200);
  });

  it("preserves finished dimensions and skips double edge deduction when Excel supplies cutLen/cutWid", () => {
    const parsed = parseBlumExcel(USER_EXACT_CSV_REPORT, "cut-order.csv");
    const gable = parsed.parts[0];
    expect(gable.edgeDeducted).toBe(true);
    expect(gable.length).toBe(558);
    expect(gable.width).toBe(746);
    expect(gable.finishedHeight).toBe(560);
    expect(gable.finishedWidth).toBe(750);

    const [deducted] = applyEdgeDeduction([gable]);
    expect(deducted.edgeDeducted).toBe(true);
    expect(deducted.height).toBe(558);
    expect(deducted.width).toBe(746);
    expect(deducted.finishedHeight).toBe(560);
    expect(deducted.finishedWidth).toBe(750);
  });

  it("maps distinct materials accurately instead of collapsing them into mdf-white-16", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["نام قطعه", "جنس و متریال", "طول", "عرض", "ضخامت"],
      ["درب ۱", "روکش گردو طبیعی (۱۸ میل)", 720, 450, 18],
      ["درب ۲", "روکش بلوط ۱۸ میل", 720, 450, 18],
      ["درب ۳", "هایگلاس براق ۱۶ میل", 720, 450, 16],
      ["بدنه طوسی", "ام‌دی‌اف طوسی مات ۱۶ میل", 720, 560, 16],
      ["بدنه مشکی", "ام‌دی‌اف مشکی مات ۱۶ میل", 720, 560, 16],
      ["پشتی", "فیبر ۳ میل", 700, 500, 3],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Parts");
    const parsed = parseBlumExcel(XLSX.write(book, { type: "array", bookType: "xlsx" }));

    expect(parsed.parts[0].materialId).toBe("walnut_18");
    expect(parsed.parts[0].allowRotation).toBe(false);
    expect(parsed.parts[1].materialId).toBe("oak_18");
    expect(parsed.parts[2].materialId).toBe("highgloss_16");
    expect(parsed.parts[3].materialId).not.toBe("mdf-white-16");
    expect(parsed.parts[3].materialId).not.toBe("white_16");
    expect(parsed.parts[3].materialId).not.toBe(parsed.parts[4].materialId);
    expect(parsed.parts[5].materialId).toBe("fiber_3");
  });

  it("handles 6-col paste with Persian digits, thousands commas, raw/fiber no-PVC, per-row skip warnings, and Contract #2 buttons", () => {
    const onImport = vi.fn();
    const onAppend = vi.fn();
    render(
      React.createElement(ExcelImportCard, {
        onImport,
        onAppend,
        existingPartsCount: 3,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /چسباندن مستقیم از اکسل/ }));
    const textarea = screen.getByPlaceholderText(/نام قطعه/) as HTMLTextAreaElement;
    expect(textarea.getAttribute("dir")).toBe("rtl");

    const pasted = [
      "دیواره\t۱,۲۰۰\t560\t۲\t16\tام‌دی‌اف سفید ۱۶ میل",
      "ردیف خراب\tabc\t500\t1\t16\tسفید",
      "فیبر پشت\t710\t590\t1\t۴\tفیبر پشت ۴ میل",
      "قطعه خام\t600\t400\t1\t18\tMDF خام",
    ].join("\n");
    fireEvent.change(textarea, { target: { value: pasted } });
    fireEvent.click(screen.getByRole("button", { name: /استخراج قطعات از متن Paste شده/ }));

    expect(screen.getByText(/موارد نیازمند بررسی پیش از ورود/)).toBeTruthy();
    expect(screen.getByText(/ردیف ۲/)).toBeTruthy();

    const appendBtn = screen.getByRole("button", { name: /افزودن به قطعات فعلی/ });
    const replaceBtn = screen.getByRole("button", { name: /جایگزینی کل لیست/ });
    expect(appendBtn).toBeTruthy();
    expect(replaceBtn).toBeTruthy();

    fireEvent.click(appendBtn);
    expect(onAppend).toHaveBeenCalledTimes(1);
    const appendedParts = onAppend.mock.calls[0][0];
    expect(appendedParts).toHaveLength(3);
    expect(appendedParts[0]).toMatchObject({ length: 1200, width: 560, count: 2, edgeThickness: 2 });
    expect(appendedParts[0].edges?.top).toBe(true);
    // Raw / fiber / back panels must not get forced 1-edge 2mm PVC
    expect(appendedParts[1]).toMatchObject({
      name: "فیبر پشت",
      thickness: 4,
      edgeThickness: 0,
      edges: { top: false, bottom: false, left: false, right: false },
    });
    expect(appendedParts[2]).toMatchObject({
      name: "قطعه خام",
      edgeThickness: 0,
      edges: { top: false, bottom: false, left: false, right: false },
    });

    fireEvent.click(replaceBtn);
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it("accumulates warnings, sheetSummaries, and totalSheetsRequired across multi-file uploads", async () => {
    const csv1 = USER_EXACT_CSV_REPORT;
    const csv2 = [
      '"گزارش جامع چیدمان برش"',
      '"کل ورق‌های نو مورد نیاز:","3 ورق"',
      '"=== خلاصه شیت‌ها و راندمان ==="',
      '"ردیف","جنس و ضخامت ورق","ابعاد ورق خام (mm)","تعداد شیت","پرتی مصرفی","متراژ مفید (m²)","راندمان کلی (%)","درصد ضایعات (%)","تعداد قطعات"',
      '"1","هایگلاس براق ۱۶ میل","3660 × 1830","3","0","12.5","%80","%20","10"',
      '"=== لیست تفصیلی قطعات ==="',
      '"نام قطعه","جنس و متریال","طول","عرض","نوار طول ۱","نوار عرض ۱"',
      '"درب","هایگلاس سفید","716","446","2mm","1mm"',
    ].join("\n");

    const file1 = new File([csv1], "part1.csv", { type: "text/csv" });
    const file2 = new File([csv2], "part2.csv", { type: "text/csv" });
    Object.defineProperty(file1, "arrayBuffer", { value: async () => new TextEncoder().encode(csv1).buffer });
    Object.defineProperty(file2, "arrayBuffer", { value: async () => new TextEncoder().encode(csv2).buffer });

    const onImport = vi.fn();
    render(React.createElement(ExcelImportCard, { onImport }));
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file1, file2] } });

    await waitFor(() => {
      expect(screen.getByText(/۹ ورق نو/)).toBeTruthy();
    });
    // All 3 sheet summaries (2 from file1 + 1 from file2) and warning from file2's mixed PVC thicknesses must be accumulated
    expect(screen.getByText(/هایگلاس براق ۱۶ میل/)).toBeTruthy();
    expect(screen.getByText(/ضخامت نوارهای قطعه یکسان نیست/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ورود مستقیم به چیدمان Kardo AI/ }));
    expect(onImport).toHaveBeenCalledTimes(1);
    const parts = onImport.mock.calls[0][0];
    expect(parts).toHaveLength(7);
    expect(new Set(parts.map((p: any) => p.id)).size).toBe(7);
  });
});
