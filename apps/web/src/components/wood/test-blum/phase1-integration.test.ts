import { describe, expect, it } from "vitest";
import {
  createOrderSnapshot,
  initialWorkshopStandards,
  partId as makeEnginePartId,
  pieceInstanceId as makeEnginePieceId,
  placeCurveSeams,
  readOrderSnapshot,
  solveColumnSpec,
  solveCurveArch,
} from "@warehouse-os/wood-engine";
import { resolvePieceRoute, getPieceInitialStation } from "@/lib/piece-routing";
import { WORKSHOP_STATION_REGISTRY } from "@/lib/workshop-stations";
import { normalizeOrderPartsForPdf, resolveOrderSmartCutPlan } from "@/lib/wood-pdf/order-cutlist-precision";
import { isNestableCustomPart } from "./TestBlumStep2Container";
import { doesOffcutMatchMaterial, optimizeMultiMaterial } from "./nesting-engine";

describe("1C Phase 1 Web & Engine Integration", () => {
  it("activates TRIM in 16-station registry and preserves explicit non-canonical SUB_ASSEMBLY routes", () => {
    expect(WORKSHOP_STATION_REGISTRY).toHaveLength(16);
    expect(WORKSHOP_STATION_REGISTRY.some((s) => s.code === "TRIM")).toBe(true);

    const route = resolvePieceRoute(
      ["SAW", "CNC", "ASSM", "VENEER_PRESS", "TRIM", "QC_PACK"],
      {
        partName: "قوس روکش‌شده",
        preserveExplicitOrder: true,
        customWorkflowSteps: ["ASSM", "VENEER_PRESS", "TRIM", "PAINT", "QC_PACK"],
      },
    );
    expect(route).toEqual(["ASSM", "VENEER_PRESS", "TRIM", "QC_PACK"]);
    expect(
      getPieceInitialStation([], {
        preserveExplicitOrder: true,
        customWorkflowSteps: ["ASSM", "VENEER_PRESS", "TRIM", "QC_PACK"],
      }),
    ).toBe("ASSM");
  });

  it("integrates wood-engine ColumnSpec + CurveArchSpec + Snapshot v2 and excludes SUB_ASSEMBLY across Web nesting & PDF cutlist", () => {
    const col = solveColumnSpec(
      {
        kind: "COMPOSITE_STRIPS",
        mode: "CUSTOMER_CUTLIST",
        strips: [
          { id: "s1", widthMm: 900, heightMm: 750, quantity: 1, thicknessMm: 16 },
          { id: "s2", widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 16 },
          { id: "s3", widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 16 },
          { id: "s4", widthMm: 84, heightMm: 750, quantity: 4, thicknessMm: 16 },
        ],
      },
      { columnCount: 3 },
    );
    expect(col.status).toBe("OK");
    if (col.status === "OK" && col.kind === "COMPOSITE_STRIPS") {
      expect(col.summary.totalComponentPieces).toBe(39);
      expect(col.summary.subAssemblyInstances).toBe(3);
    }

    const curve = solveCurveArch({
      kind: "CONCAVE_ARCH",
      heightMm: 800,
      studSpacingMm: 220,
      seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
      arc: {
        finishedRadiusMm: 300,
        curveStartMm: 0,
        curveEndMm: 500,
        sweepDeg: 180,
        skin: { method: "5+3" },
      },
    });
    expect(curve.status).toBe("OK");
    if (curve.status === "OK") {
      expect(curve.ribRadiusMm).toBe(308);
      const seams = placeCurveSeams({
        partId: "web/1/arch",
        layers: curve.layers,
        studs: curve.studs,
        maxSheetSpanMm: 750,
        policy: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
      });
      expect(seams.status).toBe("OK");
      if (seams.status !== "BLOCKED") {
        expect(seams.minAchievedStaggerMm).toBeGreaterThanOrEqual(300);
      }
    }

    const asmPartId = makeEnginePartId("ord-w1", "r1", "asm");
    const compPartId = makeEnginePartId("ord-w1", "r2", "stud");
    const asmPieceId = makeEnginePieceId(asmPartId, "1");
    const snap = createOrderSnapshot("ord-w1", {
      workshopStandardsSnapshot: initialWorkshopStandards(),
      approvedPartsSnapshot: [
        {
          kind: "SUB_ASSEMBLY",
          partId: asmPartId,
          pieces: [{ pieceInstanceId: asmPieceId }],
          finishedDims: { widthMm: 600, heightMm: 800 },
          sheetNestable: false,
          materialCostExempt: true,
        },
        {
          kind: "COMPONENT",
          partId: compPartId,
          pieces: [
            {
              pieceInstanceId: makeEnginePieceId(compPartId, "1"),
              binding: { mode: "STRICT_SLOT_BINDING", parentPieceId: asmPieceId, slotId: "s1" },
            },
          ],
          finishedDims: { widthMm: 100, heightMm: 800 },
          cutDims: { widthMm: 100, heightMm: 800 },
          sheetNestable: true,
          materialCostExempt: false,
          materialId: "raw_mdf_16",
          role: "HIDDEN_SUBSTRUCTURE",
          thickness: {
            measurementStatus: "NOMINAL_ONLY",
            nominalThicknessMm: 16,
            measuredThicknessMm: null,
          },
        },
      ],
    });
    const decoded = readOrderSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(decoded.kind).toBe("APPROVED");
    if (decoded.kind === "APPROVED") expect(decoded.schemaVersion).toBe(2);

    // Web SUB_ASSEMBLY exclusion across Step2, Nesting, and Cutlist PDF
    expect(
      isNestableCustomPart({
        id: "sub-1",
        name: "قوس مونتاژ",
        lengthMm: 800,
        widthMm: 600,
        count: 1,
        partKind: "SUB_ASSEMBLY",
        materialCostExempt: true,
      }),
    ).toBe(false);

    const webNest = optimizeMultiMaterial(
      [
        {
          id: "c1",
          name: "استاد قوس",
          width: 100,
          height: 800,
          count: 2,
          materialId: "raw_mdf_16",
          material: "MDF خام ۱۶ میل",
          thickness: 16,
          partKind: "COMPONENT",
        },
        {
          id: "sub-1",
          name: "قوس کامل",
          width: 1200,
          height: 1800,
          count: 1,
          materialId: "raw_mdf_16",
          material: "MDF خام ۱۶ میل",
          thickness: 16,
          partKind: "SUB_ASSEMBLY",
          sheetNestable: false,
          materialCostExempt: true,
        },
      ],
      { sheetWidth: 2440, sheetHeight: 1220, trim: 0, kerf: 4, deductPvc: false },
    );
    expect(webNest.grandTotalParts).toBe(2);

    const pdfNormalized = normalizeOrderPartsForPdf({
      cuttingListItems: [
        { id: "c1", partName: "استاد", materialType: "MDF خام ۱۶ میل", lengthMm: 800, widthMm: 100, thicknessMm: 16, quantity: 2 },
        { id: "sub-1", partName: "قوس کامل", materialType: "MDF خام ۱۶ میل", lengthMm: 1800, widthMm: 1200, thicknessMm: 16, quantity: 1, partKind: "SUB_ASSEMBLY", materialCostExempt: true },
      ],
    });
    const smartCut = resolveOrderSmartCutPlan({}, pdfNormalized);
    expect(smartCut.sheetNestableParts.map((p) => p.id)).toEqual(["c1"]);
    expect(smartCut.nonSheetParts.map((p) => p.id)).toEqual(["sub-1"]);

    // Unified 3-role offcut parity
    expect(
      doesOffcutMatchMaterial(
        {
          id: "off-sub",
          materialType: "MDF گردویی",
          colorCode: "WALNUT",
          coreMaterial: "STRUCTURAL_MDF",
          lengthMm: 1000,
          widthMm: 500,
          nominalThicknessMm: 16,
          measurementStatus: "NOMINAL_ONLY",
          thicknessMm: 16,
        },
        "raw_mdf_16",
        "MDF سفید ۱۶ میل",
        16,
        { role: "HIDDEN_SUBSTRUCTURE", coreMaterial: "STRUCTURAL_MDF" },
      ),
    ).toBe(true);
  });
});
