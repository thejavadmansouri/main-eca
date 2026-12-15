import { describe, expect, it } from "vitest";
import {
  canonicalizeOrderPlanForNesting,
  compileStudioDraftToOrderPlan,
  createOrderSnapshot,
  duplicateStudioRow,
  initialWorkshopStandards,
  readOrderSnapshot,
  resolveOptionValueChain,
  roundToCutPrecisionMm,
  studioDraftSchema,
  type CanonicalOrderPlan,
  type StudioDraft,
  type WorkshopStandards,
} from "@warehouse-os/wood-engine";
import {
  adaptCanonicalOrderPlanForNesting,
  adaptCuttingListItemsForNesting,
  adaptOrderSnapshotForNesting,
  type CuttingListItemLike,
} from "@/lib/studio-nesting-adapter";
import { optimizeMultiMaterial } from "./nesting-engine";

function makeCalibratedWorkshopStandards(
  overrides: Partial<WorkshopStandards> = {},
): WorkshopStandards {
  const base = initialWorkshopStandards();
  const verified = { status: "WORKSHOP_VERIFIED" as const };
  return {
    ...base,
    sheetLimits: {
      sheet_5mm_2400: {
        widthMm: 2400,
        heightMm: 1220,
        thicknessMm: 5,
        bendable: true,
        bendDirection: "BOTH",
        allowedGrain: "ANY",
        materialIds: ["fiber_5mm"],
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      sheet_3mm_2750: {
        widthMm: 2750,
        heightMm: 1220,
        thicknessMm: 3,
        bendable: true,
        bendDirection: "BOTH",
        allowedGrain: "ANY",
        materialIds: ["fiber_3mm"],
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      sheet_std_16mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 16,
        bendable: true,
        bendDirection: "BOTH",
        allowedGrain: "ANY",
        materialIds: ["raw_mdf_16", "sub_mdf_16", "white_16", "oak_18"],
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      ...overrides.sheetLimits,
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      ...overrides.cncBedLimits,
    },
    materialLimits: {
      fiber_5mm: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      fiber_3mm: {
        minRadiusMm: 120,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      raw_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      sub_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      white_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      oak_18: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      ...overrides.materialLimits,
    },
    calibration: {
      standards: {
        cncBedLimits: verified,
        sheetLimits: verified,
        materialLimits: verified,
        slotClearanceMm: verified,
        kerfRemainingSkinMm: verified,
        adhesiveMm: verified,
        veneerMm: verified,
        minRadiusMm: verified,
        thicknessToleranceMm: verified,
        standardStudWidthMm: verified,
        minEdgeBearingMm: verified,
      },
    },
    ...overrides,
  };
}

function buildCombinedSixRowDraft(
  standards = makeCalibratedWorkshopStandards(),
): StudioDraft {
  return {
    draftVersion: 2,
    draftId: "draft-stage2-combined-6",
    orderId: "ord-stage2-parity",
    workshopStandards: standards,
    projectDefaults: {
      materialId: "raw_mdf_16",
      materialType: "ام‌دی‌اف خام ۱۶ میل",
      substructureMaterialId: "sub_mdf_16",
      substructureMaterialType: "زیرساخت ام‌دی‌اف ۱۶ میل",
      thicknessMm: 16,
      bindingMode: "STRICT_SLOT_BINDING",
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "VALUE", value: 2 },
    },
    rows: [
      {
        studioRowId: "Row-001",
        rowOrder: 0,
        label: "درب کابینت کلاسیک",
        quantity: 2,
        kind: "FLAT_PANEL",
        spec: {
          productCategory: "DOOR",
          partName: "درب کابینت",
          widthMm: 496.5,
          heightMm: 798.4,
          thicknessMm: 18,
          materialId: "white_16",
          materialType: "ام‌دی‌اف سفید ۱۶ میل",
          edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 1, W2: 1 } },
          pressOversizePerSideMm: { state: "EXPLICIT_ZERO" },
          cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
          canvas: {
            faceId: "door-face-1",
            margins: { top: 40, bottom: 40, left: 40, right: 40 },
            offsetX: 0,
            offsetY: 0,
            mirror: "NONE",
            symmetric: false,
            split: "VERTICAL",
            dividerMm: 10,
            zones: [
              {
                id: "z-top",
                profile: "FLUTED",
                depthMm: 3,
                size: { unit: "MM", value: 220, lockMode: "FIXED_MM" },
              },
              {
                id: "z-bot",
                profile: "FLAT",
                size: { unit: "FLEX", weight: 1 },
              },
            ],
          },
          hasHingeCup: true,
          hingeCupDepthMm: 12,
          minRemainingWebMm: 3,
        },
      },
      {
        studioRowId: "Row-002",
        rowOrder: 1,
        label: "نمای کشو",
        quantity: 3,
        kind: "FLAT_PANEL",
        spec: {
          productCategory: "DRAWER",
          partName: "نمای کشو",
          widthMm: 598,
          heightMm: 178,
          thicknessMm: 16,
          materialId: "white_16",
          materialType: "ام‌دی‌اف سفید ۱۶ میل",
          grainDirection: "LENGTHWISE",
          edgeBandsMm: { state: "VALUE", value: { L1: 1, L2: 1 } },
          pressOversizePerSideMm: { state: "EXPLICIT_ZERO" },
          cncTrimOversizePerSideMm: { state: "DISABLED" },
        },
      },
      {
        studioRowId: "Row-003",
        rowOrder: 2,
        label: "ستون هشت‌ضلعی",
        quantity: 1,
        kind: "COLUMN",
        spec: {
          materialId: "white_16",
          materialType: "ام‌دی‌اف سفید ۱۶ میل",
          substructureMaterialId: "sub_mdf_16",
          substructureMaterialType: "زیرساخت ام‌دی‌اف ۱۶ میل",
          columnSpec: {
            kind: "REGULAR",
            sideCount: 8,
            diameterMm: 600,
            diameterType: "INSCRIBED",
            heightMm: 1800,
            thicknessMm: 16,
            hiddenFaces: ["face-4"],
          },
        },
      },
      {
        studioRowId: "Row-004",
        rowOrder: 3,
        label: "ستون ترکیبی ۱۳ قطعه‌ای",
        quantity: 2,
        kind: "COLUMN",
        spec: {
          materialId: "white_16",
          materialType: "ام‌دی‌اف سفید ۱۶ میل",
          substructureMaterialId: "sub_mdf_16",
          substructureMaterialType: "زیرساخت ام‌دی‌اف ۱۶ میل",
          columnSpec: {
            kind: "COMPOSITE_STRIPS",
            mode: "CUSTOMER_CUTLIST",
            strips: [
              { id: "front", widthMm: 900, heightMm: 750, quantity: 1, thicknessMm: 18 },
              { id: "side", widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18 },
              { id: "inner", widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18, faceRole: "HIDDEN_WALL" },
              { id: "return", widthMm: 84, heightMm: 750, quantity: 4, thicknessMm: 18 },
            ],
          },
        },
      },
      {
        studioRowId: "Row-005",
        rowOrder: 4,
        label: "قوس مقعر ۵+۳ با درز پلکانی",
        quantity: 1,
        kind: "CURVE_ARCH",
        spec: {
          materialId: "fiber_5mm",
          materialType: "فیبر ۵ میل",
          substructureMaterialId: "sub_mdf_16",
          substructureMaterialType: "زیرساخت ام‌دی‌اف ۱۶ میل",
          layerMaterialIds: { 0: "fiber_5mm", 1: "fiber_3mm" },
          layerMaterialTypes: { 0: "فیبر ۵ میل", 1: "فیبر ۳ میل" },
          layerSheetIds: { 0: "sheet_5mm_2400", 1: "sheet_3mm_2750" },
          trimAllowanceStartMm: { state: "VALUE", value: 10 },
          trimAllowanceEndMm: { state: "VALUE", value: 10 },
          seamJointAllowancePerSideMm: { state: "VALUE", value: 5 },
          curveArchSpec: {
            kind: "CONCAVE_ARCH",
            heightMm: 900,
            studSpacingMm: 220,
            seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
            arc: {
              finishedRadiusMm: 900,
              curveStartMm: 50,
              curveEndMm: 600,
              totalPanelLengthMm: 650,
              sweepDeg: 180,
              skin: { method: "5+3" },
            },
          },
        },
      },
      {
        studioRowId: "Row-006",
        rowOrder: 5,
        label: "قوس دولبه نامتقارن + لته‌بندی",
        quantity: 1,
        kind: "CURVE_ARCH",
        spec: {
          materialId: "fiber_5mm",
          materialType: "فیبر ۵ میل",
          substructureMaterialId: "sub_mdf_16",
          substructureMaterialType: "زیرساخت ام‌دی‌اف ۱۶ میل",
          layerMaterialIds: { 0: "fiber_5mm", 1: "fiber_3mm" },
          layerMaterialTypes: { 0: "فیبر ۵ میل", 1: "فیبر ۳ میل" },
          layerSheetIds: { 0: "sheet_5mm_2400", 1: "sheet_3mm_2750" },
          arcOverrides: {
            1: {
              materialId: "oak_18",
              materialType: "بلوط ۱۸ میل",
              layerMaterialIds: { 0: "oak_18" },
              layerMaterialTypes: { 0: "بلوط ۱۸ میل" },
              layerSheetIds: { 0: "sheet_std_16mm" },
            },
          },
          curveArchSpec: {
            kind: "DOUBLE_EDGE",
            heightMm: 1000,
            studSpacingMm: 200,
            seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
            arc: {
              finishedRadiusMm: 420,
              curveStartMm: 0,
              curveEndMm: 600,
              sweepDeg: 90,
              skin: { method: "5+3" },
            },
            secondArc: {
              finishedRadiusMm: 360,
              curveStartMm: 0,
              curveEndMm: 520,
              sweepDeg: 90,
              skin: {
                method: "SEGMENTED_FACETED",
                segmentCount: 5,
                segmentThicknessMm: 18,
                miterTrimAllowanceMm: 2,
                startEndBevelDeg: 4,
                endEndBevelDeg: 6,
                grainDirection: "LENGTHWISE",
              },
            },
          },
        },
      },
    ],
  };
}

function simulatePersistedCuttingListItems(
  plan: CanonicalOrderPlan,
  orderCode = "69S201",
): CuttingListItemLike[] {
  let seq = 1;
  return plan.bomItems.map((bom, idx) => {
    const qty = Math.max(1, bom.quantity);
    const pieceStartSeq = seq;
    const pieceBarcodes = Array.from({ length: qty }, () => {
      const code = `${orderCode}-${String(seq).padStart(3, "0")}`;
      seq += 1;
      return code;
    });
    const pieceEndSeq = seq - 1;
    const stations = [...bom.route.stations];
    return {
      id: `cli-${idx + 1}`,
      productionOrderId: plan.orderId,
      studioRowId: bom.studioRowId,
      partIdKey: bom.partId,
      partKey: bom.partKey,
      partName: bom.partName,
      materialType: bom.materialType,
      materialId: bom.materialId,
      lengthMm: bom.cutDims.heightMm,
      widthMm: bom.cutDims.widthMm,
      thicknessMm: bom.thicknessMm,
      quantity: qty,
      grainDirection: bom.grainDirection,
      edgeL1: bom.edgeBandsMm.L1 ? `${bom.edgeBandsMm.L1}mm` : null,
      edgeL2: bom.edgeBandsMm.L2 ? `${bom.edgeBandsMm.L2}mm` : null,
      edgeW1: bom.edgeBandsMm.W1 ? `${bom.edgeBandsMm.W1}mm` : null,
      edgeW2: bom.edgeBandsMm.W2 ? `${bom.edgeBandsMm.W2}mm` : null,
      barcode: `${orderCode}-R${String(idx + 1).padStart(2, "0")}`,
      pieceStartSeq,
      pieceEndSeq,
      pieceBarcodes,
      partKind: bom.partKind,
      materialRole: bom.materialRole,
      sheetNestable: bom.sheetNestable,
      materialCostExempt: bom.materialCostExempt,
      requiresCnc: bom.requiresCnc,
      hasMiter45: bom.hasMiter45,
      customWorkflowSteps: stations,
      preserveExplicitOrder: bom.route.preserveExplicitOrder,
      routeProfile: bom.route.profile,
      pieceStatuses: pieceBarcodes.map((pieceBarcode, pIdx) => ({
        index: pIdx + 1,
        pieceBarcode,
        currentStationCode: stations[0] ?? "SAW",
        completedStations: [],
        status: "PENDING",
        customWorkflowSteps: stations,
        preserveExplicitOrder: bom.route.preserveExplicitOrder,
        routeProfile: bom.route.profile,
      })),
      designSnapshot: {
        studioRowId: bom.studioRowId,
        partId: bom.partId,
        partKey: bom.partKey,
        partKind: bom.partKind,
        materialId: bom.materialId,
        materialRole: bom.materialRole,
        sheetNestable: bom.sheetNestable,
        materialCostExempt: bom.materialCostExempt,
        finishedDims: bom.finishedDims,
        cutDims: bom.cutDims,
        grainDirection: bom.grainDirection,
        edgeBandsMm: bom.edgeBandsMm,
        requiresCnc: bom.requiresCnc,
        hasMiter45: bom.hasMiter45,
        cncOps: bom.cncOps,
        route: bom.route,
        ...(bom.staveMeta ? { staveMeta: bom.staveMeta } : {}),
        ...(bom.seamPartitionMeta ? { seamPartitionMeta: bom.seamPartitionMeta } : {}),
      },
    };
  });
}

describe("Stage 2.0 Cross-Consumer Parity & Combined 6-Row Acceptance (D11, S8)", () => {
  it("enforces exact 1-to-1 parity across CanonicalOrderPlan, OrderSnapshot v3, CuttingListItem[], and Nesting (optimizeMultiMaterial) for all 6 product types", () => {
    const draft = buildCombinedSixRowDraft();
    const parsed = studioDraftSchema.safeParse(draft);
    expect(parsed.success).toBe(true);

    const plan = compileStudioDraftToOrderPlan(draft, { orderId: "ord-stage2-parity" });
    expect(plan.dfm.issues.filter((i) => i.severity === "BLOCKED")).toEqual([]);
    expect(plan.dfm.status).toBe("OK");
    expect(plan.rows).toHaveLength(6);

    // Row-001 Door: 0.1mm cut dims with edge bands deducted and explicit zero press/trim
    const row1Items = plan.bomItems.filter((b) => b.studioRowId === "Row-001");
    expect(row1Items).toHaveLength(1);
    expect(row1Items[0]!.cutDims).toEqual({ widthMm: 492.5, heightMm: 796.4 });
    expect(row1Items[0]!.quantity).toBe(2);

    // Row-002 Drawer: explicit zero & disabled oversize + LENGTHWISE grain
    const row2Items = plan.bomItems.filter((b) => b.studioRowId === "Row-002");
    expect(row2Items).toHaveLength(1);
    expect(row2Items[0]!.cutDims).toEqual({ widthMm: 596, heightMm: 178 });
    expect(row2Items[0]!.grainDirection).toBe("LENGTHWISE");
    expect(row2Items[0]!.quantity).toBe(3);

    // Row-003 Polygon 8-sided column: 248.53 -> 248.5mm staves + 1 hidden face + bulkheads + SUB_ASSEMBLY
    const row3Items = plan.bomItems.filter((b) => b.studioRowId === "Row-003");
    const row3Sub = row3Items.find((b) => b.partKind === "SUB_ASSEMBLY");
    const row3Staves = row3Items.filter((b) => b.partKey.startsWith("stave-"));
    const row3Bulkheads = row3Items.filter((b) => b.partKey.startsWith("bulkhead-"));
    expect(row3Sub).toBeDefined();
    expect(row3Staves).toHaveLength(8);
    expect(row3Staves[0]!.cutDims.widthMm).toBe(roundToCutPrecisionMm(248.53));
    expect(row3Staves[0]!.cutDims.widthMm).toBe(248.5);
    expect(row3Staves.some((s) => s.materialRole === "HIDDEN_SUBSTRUCTURE")).toBe(true);
    expect(row3Bulkheads.length).toBeGreaterThanOrEqual(4);

    // Row-004 Composite column CUSTOMER_CUTLIST: 13 parts/column x 2 columns = 26 component pieces + 2 SUB_ASSEMBLY
    const row4Items = plan.bomItems.filter((b) => b.studioRowId === "Row-004");
    const row4Sub = row4Items.find((b) => b.partKind === "SUB_ASSEMBLY");
    const row4Comps = row4Items.filter((b) => b.partKind === "COMPONENT");
    expect(row4Sub?.quantity).toBe(2);
    expect(row4Comps.reduce((s, b) => s + b.quantity, 0)).toBe(26);
    expect(row4Comps.some((b) => b.materialRole === "HIDDEN_SUBSTRUCTURE")).toBe(true);

    // Row-005 Concave arch 5+3: staggered seams on both 2400mm (L0) & 2750mm (L1) + auxiliary double stud
    const row5Items = plan.bomItems.filter((b) => b.studioRowId === "Row-005");
    const row5L0 = row5Items.filter((b) => b.partKey.includes("arc0-layer-0-piece-"));
    const row5L1 = row5Items.filter((b) => b.partKey.includes("arc0-layer-1-piece-"));
    const row5Aux = row5Items.filter((b) => b.partKey.includes("arc0-aux-stud-"));
    expect(row5L0.length).toBeGreaterThanOrEqual(2);
    expect(row5L1.length).toBeGreaterThanOrEqual(2);
    expect(row5Aux.length).toBeGreaterThanOrEqual(1);
    for (const p of row5L0) {
      expect(p.cutDims.widthMm).toBeLessThanOrEqual(2400);
      expect(p.route.stations).toEqual(["SAW", "ASSM"]);
    }
    for (const p of row5L1) {
      expect(p.cutDims.widthMm).toBeLessThanOrEqual(2750);
      expect(p.route.stations).toEqual(["SAW", "ASSM"]);
    }
    const row5SeamPlacements = plan.manufacturingSnapshot.seamPlacements.filter(
      (sp) => sp.partId === "ord-stage2-parity/Row-005/subassembly",
    );
    expect(row5SeamPlacements).toHaveLength(2);
    const l0Placement = row5SeamPlacements.find((sp) => sp.layerIndex === 0)!;
    expect(l0Placement.usefulSheetSpanMm).toBe(2400);
    expect(l0Placement.seamJointAllowancePerSideMm).toBe(5);
    const l0Layer = plan.manufacturingSnapshot.curveDevelopments
      .find((cd) => cd.partId === "ord-stage2-parity/Row-005/subassembly")!
      .layers[0]!;
    const expectedL0TotalWithJoints =
      (l0Layer.rawCutLengthMm ?? l0Layer.cutLengthMm) +
      2 * l0Placement.seams.length * 5;
    const actualRawSum = l0Placement.rawPieceLengthsMm!.reduce((a, b) => a + b, 0);
    expect(Math.abs(actualRawSum - expectedL0TotalWithJoints)).toBeLessThan(1e-6);

    // Row-006 DOUBLE_EDGE asymmetric arch: Arc 0 continuous 5+3 + Arc 1 SEGMENTED_FACETED 5 staves
    const row6Items = plan.bomItems.filter((b) => b.studioRowId === "Row-006");
    const row6Arc1Staves = row6Items.filter((b) => b.partKey.startsWith("arc1-stave-"));
    expect(row6Arc1Staves).toHaveLength(5);
    expect(row6Arc1Staves[0]!.route.stations).toEqual(["SAW", "CNC", "MITER", "ASSM"]);
    expect(row6Arc1Staves[0]!.staveMeta).toMatchObject({
      staveIndex: 0,
      assemblySequenceIndex: 0,
      leftBevelDeg: 4,
      rightBevelDeg: 9,
      grainDirection: "LENGTHWISE",
    });
    expect(row6Arc1Staves[4]!.staveMeta).toMatchObject({
      staveIndex: 4,
      assemblySequenceIndex: 4,
      leftBevelDeg: 9,
      rightBevelDeg: 6,
      grainDirection: "LENGTHWISE",
    });
    const row6CurveDev = plan.manufacturingSnapshot.curveDevelopments.find(
      (cd) => cd.partId === "ord-stage2-parity/Row-006/subassembly",
    )!;
    expect(row6CurveDev.arcs).toHaveLength(2);

    // Build OrderSnapshot v3 (strict Zod round-trip) and simulated persisted CuttingListItem[]
    const snapV3 = createOrderSnapshot("ord-stage2-parity", {
      workshopStandardsSnapshot: plan.workshopStandards,
      approvedPartsSnapshot: plan.approvedPartsSnapshot,
      manufacturingSnapshot: plan.manufacturingSnapshot,
    });
    expect(snapV3.schemaVersion).toBe(3);
    const parsedV3 = readOrderSnapshot(JSON.stringify(snapV3));
    expect(parsedV3.kind).toBe("APPROVED");
    const cuttingItems = simulatePersistedCuttingListItems(plan);

    // Adapt all 3 representations + verify canonicalizeOrderPlanForNesting parity
    const canonicalNesting = canonicalizeOrderPlanForNesting(plan);
    const fromPlan = adaptCanonicalOrderPlanForNesting(plan);
    expect(canonicalNesting).toHaveLength(fromPlan.nestableRawParts.length);
    const fromSnap = adaptOrderSnapshotForNesting(snapV3, {
      bomItems: plan.bomItems,
      cuttingListItems: cuttingItems,
    });
    const fromCli = adaptCuttingListItemsForNesting(cuttingItems);

    // All 4 SUB_ASSEMBLY rows (Row-003, Row-004, Row-005, Row-006) are present in DB & Snapshot and excluded from Nesting
    expect(fromPlan.excludedParts.map((e) => e.studioRowId).sort()).toEqual([
      "Row-003",
      "Row-004",
      "Row-005",
      "Row-006",
    ]);
    expect(fromPlan.summary.totalExcludedPhysicalPieces).toBe(5); // 1 + 2 + 1 + 1
    expect(fromSnap.summary).toEqual(fromPlan.summary);
    expect(fromCli.summary).toEqual(fromPlan.summary);

    // Exact 1-to-1 eligible-part parity across all 3 consumers
    const projectFingerprint = (res: ReturnType<typeof adaptCanonicalOrderPlanForNesting>) =>
      res.nestableRawParts
        .map((p) => ({
          studioRowId: p.studioRowId,
          partId: p.partId,
          partKind: p.partKind,
          cutDims: p.cutDims,
          thicknessMm: p.thicknessMm,
          quantity: p.quantity,
          materialId: p.materialId,
          materialRole: p.materialRole,
          grainDirection: p.grainDirection,
          canonicalStationCodes: p.canonicalStationCodes,
          cncOpsCount: p.cncOps?.length ?? 0,
        }))
        .sort((a, b) => a.partId.localeCompare(b.partId));

    const planFingerprint = projectFingerprint(fromPlan);
    expect(projectFingerprint(fromSnap)).toEqual(planFingerprint);
    expect(projectFingerprint(fromCli)).toEqual(planFingerprint);

    // Every WorkflowStep in customWorkflowSteps is a full object (never raw string[])
    for (const part of fromCli.nestableRawParts) {
      expect(part.edgeDeducted).toBe(true);
      expect(part.customWorkflowSteps.length).toBeGreaterThan(0);
      for (const step of part.customWorkflowSteps) {
        expect(typeof step).toBe("object");
        expect(typeof step.stationCode).toBe("string");
      }
    }

    // Feed all 3 into optimizeMultiMaterial: SUB_ASSEMBLY strictly excluded & all eligible pieces placed
    const nestingOpts = {
      sheetWidth: 2800,
      sheetHeight: 2070,
      trim: 10,
      kerf: 3,
      deductPvc: true,
    } as const;
    const nestPlan = optimizeMultiMaterial(fromPlan.allRawParts, nestingOpts);
    const nestSnap = optimizeMultiMaterial(fromSnap.allRawParts, nestingOpts);
    const nestCli = optimizeMultiMaterial(fromCli.allRawParts, nestingOpts);

    expect(nestPlan.grandTotalParts).toBe(fromPlan.summary.totalEligiblePhysicalPieces);
    expect(nestSnap.grandTotalParts).toBe(fromPlan.summary.totalEligiblePhysicalPieces);
    expect(nestCli.grandTotalParts).toBe(fromPlan.summary.totalEligiblePhysicalPieces);

    const placedAllPlan = nestPlan.groups.flatMap((g) => g.sheets.flatMap((s) => s.parts));
    const placedAllCli = nestCli.groups.flatMap((g) => g.sheets.flatMap((s) => s.parts));
    expect(nestPlan.groups.every((g) => g.unplacedParts.length === 0)).toBe(true);
    expect(nestCli.groups.every((g) => g.unplacedParts.length === 0)).toBe(true);
    expect(
      placedAllPlan.some((p) => (p as unknown as { partKind?: string }).partKind === "SUB_ASSEMBLY"),
    ).toBe(false);
    expect(
      placedAllCli.some((p) => (p as unknown as { partKind?: string }).partKind === "SUB_ASSEMBLY"),
    ).toBe(false);
    expect(placedAllCli).toHaveLength(placedAllPlan.length);

    // Verify 959.76mm cut-dimension precision helper matches golden benchmark
    expect(roundToCutPrecisionMm(959.76)).toBe(959.8);
  });

  it("enforces OrderSnapshot v3, rejects legacy v1/v2 engine envelopes, preserves LEGACY pre-engine compatibility, and handles StudioDraft 4-state OptionValue + duplicateStudioRow", () => {
    const standards = makeCalibratedWorkshopStandards();

    // 4-state OptionValue resolution chain: row -> projectDefaults -> workshopStandards
    expect(
      resolveOptionValueChain({ state: "EXPLICIT_ZERO" }, { state: "VALUE", value: 10 }, 8, 0),
    ).toEqual({ enabled: true, value: 0 });
    expect(
      resolveOptionValueChain({ state: "DISABLED" }, { state: "VALUE", value: 10 }, 8, 0),
    ).toEqual({ enabled: false, value: undefined });
    expect(
      resolveOptionValueChain({ state: "INHERITED" }, { state: "VALUE", value: 7 }, 8, 0),
    ).toEqual({ enabled: true, value: 7 });
    expect(
      resolveOptionValueChain({ state: "INHERITED" }, { state: "INHERITED" }, 8, 0),
    ).toEqual({ enabled: true, value: 8 });

    // duplicateStudioRow creates fresh studioRowId and strips instance/barcode references
    const draftWithIds: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: { materialId: "raw_mdf_16" },
      rows: [
        {
          studioRowId: "Row-Orig",
          rowOrder: 0,
          quantity: 1,
          kind: "COLUMN",
          spec: {
            partId: "stale-part-id",
            pieceBarcodes: ["69S201-001"],
            columnSpec: {
              kind: "REGULAR",
              sideCount: 6,
              diameterMm: 500,
              diameterType: "INSCRIBED",
              heightMm: 1000,
              thicknessMm: 16,
            },
            slotCouplings: [
              {
                jointId: "j-1",
                partId: "stale-part-id",
                allocatedMaterialId: "sub_mdf_16",
                allocatedOffcutId: "off-stale-1",
              },
            ],
          },
        },
      ],
    };
    const dup = duplicateStudioRow(draftWithIds, "Row-Orig", "Row-Dup");
    expect(dup.rows).toHaveLength(2);
    expect(dup.rows[1]!.studioRowId).toBe("Row-Dup");
    expect(dup.rows[1]!.spec.partId).toBeUndefined();
    expect(dup.rows[1]!.spec.pieceBarcodes).toBeUndefined();
    expect(
      (dup.rows[1]!.spec.slotCouplings as Array<Record<string, unknown>>)[0]!.allocatedOffcutId,
    ).toBeUndefined();

    // Legacy v1/v2 engine envelopes are rejected; v3 round-trips cleanly
    const v1Standards = {
      ribSpacingMm: 400,
      studSpacingMm: 220,
      bulkheadSpacingMm: 500,
      bulkheadClearanceMm: 0.5,
      slotClearanceMm: 0.5,
      kerfRemainingSkinMm: 3,
      pressOversizePerSideMm: 10,
      cncTrimOversizePerSideMm: 2,
      defaultSkin: { method: "5+3" as const },
      seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" as const },
      sheetLimits: { std: { widthMm: 2800, heightMm: 2070 } },
      cncBedLimits: { main: { widthMm: 3000, heightMm: 2100 } },
      materialLimits: {
        white_16: { minRadiusMm: 150, thicknessToleranceMm: 0.3, adhesiveMm: 0, veneerMm: 0 },
      },
    };
    const v1Raw = {
      schemaVersion: 1 as const,
      engineVersion: "0.1.0",
      orderId: "ord-v1-compat",
      revision: 1,
      workshopStandardsSnapshot: v1Standards,
      approvedPartsSnapshot: [
        {
          kind: "COMPONENT" as const,
          partId: "ord-v1-compat/Row-A/door",
          pieces: [{ pieceInstanceId: "ord-v1-compat/Row-A/door#1" }],
          finishedDims: { widthMm: 500, heightMm: 700 },
          cutDims: { widthMm: 496, heightMm: 696 },
          sheetNestable: true,
          materialCostExempt: false,
          materialId: "white_16",
          role: "VISIBLE_FACADE" as const,
          thickness: {
            measurementStatus: "NOMINAL_ONLY" as const,
            nominalThicknessMm: 16,
            measuredThicknessMm: null,
          },
        },
        {
          kind: "SUB_ASSEMBLY" as const,
          partId: "ord-v1-compat/Row-B/subassembly",
          pieces: [{ pieceInstanceId: "ord-v1-compat/Row-B/subassembly#1" }],
          finishedDims: { widthMm: 600, heightMm: 1800 },
          sheetNestable: false,
          materialCostExempt: true,
        },
      ],
    };

    expect(() => readOrderSnapshot(v1Raw)).toThrow();
    expect(() => readOrderSnapshot({ ...v1Raw, schemaVersion: 2 })).toThrow();

    const v3Snap = createOrderSnapshot("ord-v3-compat", {
      workshopStandardsSnapshot: standards,
      approvedPartsSnapshot: v1Raw.approvedPartsSnapshot.map((p) => ({
        ...p,
        partId: p.partId.replace("ord-v1-compat", "ord-v3-compat"),
        pieces: p.pieces.map((pc) => ({
          ...pc,
          pieceInstanceId: pc.pieceInstanceId.replace("ord-v1-compat", "ord-v3-compat"),
        })),
      })) as Parameters<typeof createOrderSnapshot>[1]["approvedPartsSnapshot"],
    });
    const readV3 = readOrderSnapshot(v3Snap);
    expect(readV3.kind).toBe("APPROVED");
    if (readV3.kind === "APPROVED") {
      expect(readV3.schemaVersion).toBe(3);
      expect(readV3.snapshot.schemaVersion).toBe(3);
      const v3Adapted = adaptOrderSnapshotForNesting(readV3.snapshot);
      expect(v3Adapted.summary.totalEligiblePhysicalPieces).toBe(1);
      expect(v3Adapted.summary.totalExcludedPhysicalPieces).toBe(1);
      expect(v3Adapted.nestableRawParts[0]!.studioRowId).toBe("Row-A");
    }

    // LEGACY pre-engine snapshot preserves legacy kind without mutation
    const legacyRes = readOrderSnapshot({ legacyTag: "pre-engine-order", items: [1, 2] });
    expect(legacyRes.kind).toBe("LEGACY");
  });
});
