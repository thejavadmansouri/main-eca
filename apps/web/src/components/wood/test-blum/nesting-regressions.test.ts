import { expect, it } from "vitest";
import {
  GuillotineSheet,
  doesOffcutMatchMaterial,
  optimizeMultiMaterial,
  type StockOffcutInput,
} from "./nesting-engine";
import { applyEdgeDeduction } from "./edge-deduction";
import { getMaterialById, normalizeMaterialId } from "./materials";
import { getBlumSampleDxfContent, parseBlumDxf } from "./dxf-importer";
import { generateDefaultWorkflow, type WorkflowStep } from "./workflow-generator";

const options = { sheetWidth: 100, sheetHeight: 100, trim: 0, kerf: 0, deductPvc: false, rotationMode: "lock" } as const;
const strip = (width: number, thickness = 16) => ({
  name: "strip", width, height: 100, count: 1, materialId: "white_16", thickness,
});

it("preserves the custom workflow and independent step state for each nested copy", () => {
  const steps: WorkflowStep[] = [{
    id: "inspect", stationCode: "QC_PACK", title: "بازبینی شیار", stationBadge: "کنترل",
    active: true, done: false, note: "با نقشه تطبیق داده شود",
  }];
  const result = optimizeMultiMaterial([{ ...strip(40), count: 2, customWorkflowSteps: steps }], options);
  const copies = result.groups[0].sheets[0].parts;
  expect(copies.map(piece => piece.workflow)).toEqual([steps, steps]);
  copies[0].workflow![0].done = true;
  expect(copies[1].workflow![0].done).toBe(false);
  expect(steps[0].done).toBe(false);
});

it("uses the existing default workflow for absent and empty custom steps", () => {
  const part = strip(40);
  const result = optimizeMultiMaterial([part, { ...part, customWorkflowSteps: [] }], options);
  const workflow = generateDefaultWorkflow(part);
  expect(result.groups[0].sheets[0].parts.map(piece => piece.workflow)).toEqual([workflow, workflow]);
});

it("reports only the free space after the final placement", () => {
  const result = optimizeMultiMaterial([strip(40), strip(40), strip(10)], options);
  expect(result.groups[0].sheets[0].offcuts).toEqual([{ x: 90, y: 0, width: 10, height: 100 }]);
});

it("keeps different thicknesses on separate sheets for the same material ID", () => {
  const result = optimizeMultiMaterial([strip(40), strip(40, 18)], options);
  expect(result.groups.map(group => group.sheets.map(sheet => sheet.parts.map(part => part.thickness))))
    .toEqual([[[16]], [[18]]]);
});

it("fills earlier sheets before opening another", () => {
  const result = optimizeMultiMaterial([60, 60, 40, 40].map(width => strip(width)), options);
  expect(result.groups[0].sheets.map(sheet => sheet.parts.map(part => part.width))).toEqual([[60, 40], [60, 40]]);
});

it("carries the 3 mm DXF backing board thickness into the sheet layout", () => {
  const drawing = getBlumSampleDxfContent().replace("دیواره راست یونیت", "فیبر");
  const { parts } = parseBlumDxf(drawing);
  const board = parts.find(part => part.materialId === "fiber_3");
  expect(board?.thickness).toBe(3);
  const result = optimizeMultiMaterial(parts);
  expect(result.groups.find(group => group.materialId === "fiber_3")?.sheets[0].parts[0].thickness).toBe(3);
});

it("deducts top/bottom PVC from width and left/right PVC from length/height per canonical axis", () => {
  const [deducted] = applyEdgeDeduction([
    {
      id: "edge-axis-1",
      name: "دیواره",
      width: 560,
      height: 720,
      length: 720,
      count: 1,
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
    },
  ]);

  expect(deducted).toMatchObject({
    finishedWidth: 560,
    finishedHeight: 720,
    width: 556,
    height: 718,
    length: 718,
    edgeDeducted: true,
    deductedThickness: 2,
  });
});

it("skips PVC deduction when edgeDeducted is true and supports edgeThicknessBySide when default edgeThickness < 0.5", () => {
  const [alreadyDeducted, sideOverride] = applyEdgeDeduction([
    {
      id: "pre-deducted",
      name: "قطعه کسرشده",
      width: 496,
      height: 798,
      finishedWidth: 500,
      finishedHeight: 800,
      count: 1,
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
      edgeDeducted: true,
    },
    {
      id: "side-override",
      name: "نوار ترکیبی",
      width: 500,
      height: 700,
      count: 1,
      edges: { top: true, bottom: false, left: true, right: false },
      edgeThickness: 0.2,
      edgeThicknessBySide: { top: 2, left: 1 },
    },
  ]);

  expect(alreadyDeducted).toMatchObject({
    finishedWidth: 500,
    finishedHeight: 800,
    width: 496,
    height: 798,
    length: 798,
    edgeDeducted: true,
  });

  expect(sideOverride).toMatchObject({
    finishedWidth: 500,
    finishedHeight: 700,
    width: 498,
    height: 699,
    length: 699,
    edgeDeducted: true,
    deductedThickness: 2,
  });
});

it("nests 2200x500 locked-grain tall doors cleanly along sheet X axis (2440x1220) with zero unplaced", () => {
  const result = optimizeMultiMaterial(
    [
      {
        id: "tall-door-1",
        name: "درب کمد قدی",
        width: 500,
        height: 2200,
        length: 2200,
        count: 2,
        thickness: 18,
        materialId: "oak_18",
        material: "بلوط طبیعی",
        grain: "VERTICAL",
        allowRotation: false,
      },
      {
        id: "tall-door-2",
        name: "درب کمد قدی بدون رگه افقی",
        width: 500,
        height: 2200,
        count: 1,
        thickness: 16,
        materialId: "white_16",
        material: "سفید صابونی",
        allowRotation: false,
      },
    ],
    { sheetWidth: 2440, sheetHeight: 1220, trim: 10, kerf: 4, deductPvc: false },
  );

  for (const group of result.groups) {
    expect(group.unplacedParts).toHaveLength(0);
    for (const sheet of group.sheets) {
      for (const placed of sheet.parts) {
        expect(placed.width).toBe(2200);
        expect(placed.height).toBe(500);
        expect(placed.rotated).toBe(true);
      }
    }
  }

  const horiz = optimizeMultiMaterial(
    [
      {
        id: "horiz-panel",
        name: "پنل رگه افقی",
        width: 1000,
        height: 500,
        count: 1,
        thickness: 16,
        materialId: "white_16",
        grain: "HORIZONTAL",
        allowRotation: false,
      },
    ],
    { sheetWidth: 2440, sheetHeight: 1220, trim: 10, kerf: 4, deductPvc: false },
  );
  const placedHoriz = horiz.groups[0].sheets[0].parts[0];
  expect(placedHoriz.width).toBe(1000);
  expect(placedHoriz.height).toBe(500);
  expect(placedHoriz.rotated).toBe(false);
});

it("keeps distinct colors, materials, and WMS products separated and normalizes catalog aliases", () => {
  expect(normalizeMaterialId("mdf-white-16")).toBe("white_16");
  expect(normalizeMaterialId("high_gloss_16")).toBe("highgloss_16");
  expect(getMaterialById("walnut_16")).toMatchObject({ id: "walnut_16", thickness: 16, defaultAllowRotation: false });
  expect(getMaterialById("raw_mdf_16")).toMatchObject({ id: "raw_mdf_16", thickness: 16 });

  const result = optimizeMultiMaterial(
    [
      { id: "p1", name: "پنل کرم", width: 400, height: 600, count: 1, thickness: 16, materialId: "white_16", material: "کرم صدفی" },
      { id: "p2", name: "پنل طوسی", width: 400, height: 600, count: 1, thickness: 16, materialId: "white_16", material: "طوسی مات" },
      { id: "p3", name: "پنل محصول ۱", width: 400, height: 600, count: 1, thickness: 16, materialId: "white_16", material: "سفید پاک‌چوب", materialProductId: "wms-1" },
      { id: "p4", name: "پنل محصول ۲", width: 400, height: 600, count: 1, thickness: 16, materialId: "mdf-white-16", material: "سفید ایزوفام", materialProductId: "wms-2" },
    ],
    { deductPvc: false },
  );

  expect(result.groups).toHaveLength(4);
  expect(result.groups.map((g) => g.materialName)).toEqual([
    "کرم صدفی",
    "طوسی مات",
    "سفید پاک‌چوب",
    "سفید ایزوفام",
  ]);
});

it("emits sub-kerf edge trim cuts and aligns exclusionZones sheetIndex with sheetNumberLabel when offcuts come first", () => {
  const sheet = new GuillotineSheet(502, 500, 4, 0);
  const placed = sheet.placePart({ name: "تریم باریک", width: 500, height: 500, allowRotation: false });
  expect(placed).not.toBeNull();
  expect(sheet.rawCuts.length).toBe(1);
  expect(sheet.rawCuts[0].orientation).toBe("V");
  expect(sheet.freeRects).toHaveLength(0);

  const offcuts: StockOffcutInput[] = [
    {
      id: "off-first",
      barcode: "OFF-1",
      materialId: "white_16",
      materialType: "سفید",
      lengthMm: 1400,
      widthMm: 1150,
      thicknessMm: 16,
      status: "AVAILABLE",
    },
  ];

  const nested = optimizeMultiMaterial(
    [
      { id: "offcut-part", name: "پنل بزرگ پرتی", width: 1300, height: 1100, count: 1, materialId: "white_16", material: "سفید", thickness: 16 },
      { id: "big", name: "پنل ورق نو", width: 1250, height: 1000, count: 1, materialId: "white_16", material: "سفید", thickness: 16 },
    ],
    {
      sheetWidth: 2440,
      sheetHeight: 1220,
      trim: 0,
      kerf: 4,
      deductPvc: false,
      availableOffcuts: offcuts,
      useOffcutsFirst: true,
      exclusionZones: [{ id: "ez-sheet-2", name: "عیب ورق ۲", x: 0, y: 0, width: 700, height: 800, sheetIndex: 2 }],
    },
  );

  const sheets = nested.groups[0].sheets;
  expect(sheets[0].isOffcut).toBe(true);
  expect(sheets[1].sheetNumber).toBe(2);
  expect(sheets[1].exclusionZones?.map((z) => z.id)).toContain("ez-sheet-2");
  const bigPlaced = sheets[1].parts.find((p) => p.baseId === "big")!;
  const overlapsZone =
    bigPlaced.x < 700 &&
    bigPlaced.x + bigPlaced.width > 0 &&
    bigPlaced.y < 800 &&
    bigPlaced.y + bigPlaced.height > 0;
  expect(overlapsZone).toBe(false);
});

it("matches offcuts by normalized Persian material text, colorCode, and ±0.5mm thickness while blocking color/type conflicts", () => {
  const whiteOffcut: StockOffcutInput = {
    id: "off-white-1",
    barcode: "OFC-W16",
    materialType: "ام‌دی‌اف سفید صابونی",
    colorCode: "W101",
    lengthMm: 1400,
    widthMm: 900,
    thicknessMm: 16.4,
    shelfLocation: "A-03",
    status: "AVAILABLE",
  };

  // تطابق نام فارسی با ارقام فارسی و ضخامت در بازه ±0.5mm حتی با materialId جنریک
  expect(doesOffcutMatchMaterial(whiteOffcut, "custom_generic", "MDF سفید ۱۶ میل", 16)).toBe(true);
  // تطابق با کد رنگ داخل عنوان متریال قطعه
  expect(doesOffcutMatchMaterial(whiteOffcut, "custom_generic", "ام‌دی‌اف W101", 16)).toBe(true);
  // عدم تطابق هنگام اختلاف ضخامت بیش از 0.5mm
  expect(doesOffcutMatchMaterial(whiteOffcut, "custom_generic", "MDF سفید ۱۸ میل", 18)).toBe(false);
  // عدم تطابق رنگ متضاد (طوسی در برابر سفید) حتی با شناسه پیش‌فرض white_16
  expect(doesOffcutMatchMaterial(whiteOffcut, "white_16", "MDF طوسی مات ۱۶ میل", 16)).toBe(false);
  // عدم تطابق هایگلاس با ام‌دی‌اف معمولی
  expect(doesOffcutMatchMaterial(whiteOffcut, "highgloss_16", "هایگلاس سفید ۱۶ میل", 16)).toBe(false);
  // عدم تطابق کد رنگ متضاد
  expect(doesOffcutMatchMaterial(whiteOffcut, "custom_generic", "MDF سفید W202 ۱۶ میل", 16)).toBe(false);

  // تطابق پرتی با materialType ساده و colorCode فارسی
  const codedOffcut: StockOffcutInput = {
    id: "off-coded-1",
    barcode: "OFC-C16",
    materialType: "MDF",
    colorCode: "سفید",
    lengthMm: 1200,
    widthMm: 800,
    thicknessMm: 16,
    shelfLocation: "B-12",
    status: "AVAILABLE",
  };
  expect(doesOffcutMatchMaterial(codedOffcut, "generated_persian_id", "MDF سفید ۱۶ میل", 16)).toBe(true);

  // بررسی مصرف واقعی پرتی در optimizeMultiMaterial با حفظ بارکد و قفسه
  const nested = optimizeMultiMaterial(
    [
      {
        id: "p-persian-1",
        name: "طبقه بدنه",
        width: 500,
        height: 700,
        count: 2,
        thickness: 16,
        materialId: "generated_persian_id",
        material: "MDF سفید ۱۶ میل",
        allowRotation: true,
      },
    ],
    {
      deductPvc: false,
      availableOffcuts: [whiteOffcut],
      useOffcutsFirst: true,
    },
  );

  expect(nested.grandReusedOffcuts).toBe(1);
  expect(nested.grandNewSheets).toBe(0);
  expect(nested.grandReusedOffcutIds).toEqual(["off-white-1"]);
  expect(nested.groups[0].sheets[0].isOffcut).toBe(true);
  expect(nested.groups[0].sheets[0].offcutBarcode).toBe("OFC-W16");
  expect(nested.groups[0].sheets[0].shelfLocation).toBe("A-03");
});

it("enforces unified 3-role offcut parity with wood-engine (A12 !== A123, UNVERIFIED rejection, core separation, caliper & bendability)", () => {
  const offcutA12: StockOffcutInput = {
    id: "off-a12",
    barcode: "OFC-A12",
    materialType: "MDF A12",
    colorCode: "A12",
    coreMaterial: "STRUCTURAL_MDF",
    lengthMm: 1200,
    widthMm: 600,
    thicknessMm: 16,
    status: "AVAILABLE",
  };
  expect(doesOffcutMatchMaterial(offcutA12, "mat-a12", "MDF A12 16mm", 16)).toBe(true);
  expect(doesOffcutMatchMaterial(offcutA12, "mat-a123", "MDF A123 16mm", 16)).toBe(false);

  const unverifiedOffcut: StockOffcutInput = {
    id: "off-unv",
    barcode: "OFC-UNV",
    materialType: "MDF سفید ۱۶ میل",
    colorCode: "سفید",
    measurementStatus: "UNVERIFIED",
    nominalThicknessMm: 16,
    measuredThicknessMm: null,
    thicknessMm: null,
    lengthMm: 1200,
    widthMm: 600,
    status: "AVAILABLE",
  };
  expect(doesOffcutMatchMaterial(unverifiedOffcut, "white_16", "MDF سفید ۱۶ میل", 16)).toBe(false);

  const missingThickness: StockOffcutInput = {
    id: "off-miss",
    barcode: "OFC-MISS",
    materialType: "MDF سفید",
    colorCode: "سفید",
    lengthMm: 1200,
    widthMm: 600,
    status: "AVAILABLE",
  };
  expect(doesOffcutMatchMaterial(missingThickness, "white_16", "MDF سفید ۱۶ میل", 16)).toBe(false);

  const particleboard: StockOffcutInput = {
    id: "off-pb",
    barcode: "OFC-PB",
    materialType: "نئوپان سفید",
    colorCode: "سفید",
    coreMaterial: "PARTICLEBOARD",
    lengthMm: 1200,
    widthMm: 600,
    thicknessMm: 16,
    status: "AVAILABLE",
  };
  expect(
    doesOffcutMatchMaterial(particleboard, "white_16", "MDF سفید ۱۶ میل", 16, {
      coreMaterial: "STRUCTURAL_MDF",
    }),
  ).toBe(false);

  const walnutMdf: StockOffcutInput = {
    id: "off-wal",
    barcode: "OFC-WAL",
    materialType: "MDF گردویی",
    colorCode: "گردویی",
    coreMaterial: "STRUCTURAL_MDF",
    grainDirection: "WIDTHWISE",
    isBendable: false,
    lengthMm: 1200,
    widthMm: 600,
    nominalThicknessMm: 18,
    measurementStatus: "NOMINAL_ONLY",
    thicknessMm: 18,
    status: "AVAILABLE",
  };
  expect(
    doesOffcutMatchMaterial(walnutMdf, "raw_mdf_18", "MDF سفید ۱۸ میل", 18, {
      role: "HIDDEN_SUBSTRUCTURE",
      coreMaterial: "STRUCTURAL_MDF",
    }),
  ).toBe(true);
  expect(
    doesOffcutMatchMaterial(walnutMdf, "raw_mdf_18", "MDF خام ۱۸ میل", 18, {
      role: "LAMINATION_CORE",
      coreMaterial: "STRUCTURAL_MDF",
    }),
  ).toBe(false);
  expect(
    doesOffcutMatchMaterial(walnutMdf, "raw_mdf_18", "MDF سفید ۱۸ میل", 18, {
      role: "HIDDEN_SUBSTRUCTURE",
      coreMaterial: "STRUCTURAL_MDF",
      requireCaliperVerified: true,
    }),
  ).toBe(false);
});

it("excludes SUB_ASSEMBLY / materialCostExempt parts from sheet nesting and total used area", () => {
  const result = optimizeMultiMaterial(
    [
      {
        id: "comp-1",
        name: "کلاف عمودی",
        width: 120,
        height: 2000,
        count: 2,
        materialId: "raw_mdf_16",
        material: "MDF خام ۱۶ میل",
        thickness: 16,
        partKind: "COMPONENT",
      },
      {
        id: "sub-1",
        name: "درب مونتاژشده",
        width: 900,
        height: 2100,
        count: 1,
        materialId: "raw_mdf_16",
        material: "MDF خام ۱۶ میل",
        thickness: 16,
        partKind: "SUB_ASSEMBLY",
        sheetNestable: false,
        materialCostExempt: true,
      },
    ],
    {
      sheetWidth: 2440,
      sheetHeight: 1220,
      trim: 0,
      kerf: 4,
      deductPvc: false,
    },
  );

  const placedNames = result.groups.flatMap((g) =>
    g.sheets.flatMap((s) => s.parts.map((p) => p.name)),
  );
  expect(placedNames).toContain("کلاف عمودی");
  expect(placedNames).not.toContain("درب مونتاژشده");
  expect(result.grandTotalSheets).toBe(1);
  expect(result.grandTotalParts).toBe(2);
  expect(result.grandUsedAreaM2).toBeCloseTo(0.48, 2);
});
