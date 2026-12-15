import { describe, expect, it } from "vitest";
import {
  ROUTE_PROFILES,
  analyzePieceCncRequirement,
  CANONICAL_STATION_ORDER,
  getNextPieceStation,
  getPieceInitialStation,
  getPreviousPieceStation,
  getSkippedPieceStations,
  getStationShortLabelFa,
  hasAnyEdgeBanding,
  hasPiecePassedStation,
  normalizeRoutingStationCode,
  resolvePieceRoute,
  sortStationCodesCanonically,
} from "./piece-routing";
import { CARCASS_ROUTE, routeForPart } from "./design-library/engine";
import {
  adaptLockedPlanToNestingResult,
  buildLockedNestingPlan,
} from "./locked-nesting-plan";
import { convertToRawPart } from "./kardo-ai/kardo-ai-engine";
import { resolveNextStationCode, resolveRouteSteps } from "./piece-label";

describe("piece-routing deterministic engineering engine", () => {
  it("normalizes station aliases consistently", () => {
    expect(normalizeRoutingStationCode("CUTTING")).toBe("SAW");
    expect(normalizeRoutingStationCode("EDGE_BANDING")).toBe("EDGE");
    expect(normalizeRoutingStationCode("ASSEMBLY")).toBe("ASSM");
    expect(normalizeRoutingStationCode("QC_PACKING")).toBe("QC_PACK");
    expect(normalizeRoutingStationCode("INSTALLED")).toBe("INST");
    expect(normalizeRoutingStationCode("FINISHING")).toBe("PAINT");
    // Specialty stations
    expect(normalizeRoutingStationCode("PRESS")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("VENEER")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("VENEER_PRESS")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("PRESS_VENEER")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("پرس روکش")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("روکش طبیعی")).toBe("VENEER_PRESS");
    expect(normalizeRoutingStationCode("GLUE")).toBe("GLUE");
    expect(normalizeRoutingStationCode("VACUUM_GLUE")).toBe("GLUE");
    expect(normalizeRoutingStationCode("چسب وکیوم")).toBe("GLUE");
    expect(getStationShortLabelFa("VENEER_PRESS")).toBe("پرس روکش");
    expect(getStationShortLabelFa("GLUE")).toBe("چسب وکیوم");
    expect(getStationShortLabelFa("TRIM")).toBe("برش نهایی / تریم");
    expect(getStationShortLabelFa("GLASS")).toBe("شیشه و آلومینیوم");
    expect(normalizeRoutingStationCode("TRIMMING")).toBe("TRIM");
    expect(normalizeRoutingStationCode("تریم")).toBe("TRIM");
    expect(CANONICAL_STATION_ORDER).toEqual([
      "SAW",
      "VENEER_PRESS",
      "EDGE",
      "CNC",
      "DRILL",
      "MITER",
      "SANDING",
      "GLUE",
      "VACUUM",
      "TRIM",
      "PAINT",
      "GLASS",
      "ASSM",
      "QC_PACK",
      "LOAD",
      "INST",
    ]);
    expect(sortStationCodesCanonically(["INST", "PAINT", "SAW", "VENEER_PRESS", "GLUE"])).toEqual([
      "SAW",
      "VENEER_PRESS",
      "GLUE",
      "PAINT",
      "INST",
    ]);
  });

  it("detects edge banding strictly from real edge data (returns false for zero-edge fiber/backboard)", () => {
    expect(
      hasAnyEdgeBanding({
        partName: "فیبر پشت ۳ میل",
        edgeL1: "",
        edgeL2: null,
        edgeW1: "ندارد",
        edgeW2: "0",
      }),
    ).toBe(false);

    expect(
      hasAnyEdgeBanding({
        edgeTop: "none",
        edgeBottom: "-",
        edgeLeft: "بدون نوار",
        edgeRight: "0mm",
        edges: [],
        pvc: "0",
      }),
    ).toBe(false);

    expect(
      hasAnyEdgeBanding({
        edgeTop: "PVC 2mm",
        edgeBottom: "",
      }),
    ).toBe(true);

    expect(
      hasAnyEdgeBanding({
        edges: ["L1: 1mm"],
      }),
    ).toBe(true);

    expect(
      hasAnyEdgeBanding({
        edges: { top: false, bottom: false, left: true, right: false },
      }),
    ).toBe(true);
  });

  it("NEVER triggers CNC just because partName includes درب", () => {
    const flatDoor = {
      partName: "درب کابینت ساده هایگلاس",
      doorPattern: "flat",
      styleId: "slab",
      edgeL1: "PVC 2mm",
      edgeL2: "PVC 2mm",
      edgeW1: "PVC 2mm",
      edgeW2: "PVC 2mm",
    };

    const analysis = analyzePieceCncRequirement(flatDoor);
    expect(analysis.requiresCnc).toBe(false);
    expect(analysis.reasons).toEqual([]);

    const orderRoute = ["CUTTING", "EDGE_BANDING", "CNC", "ASSEMBLY", "QC_PACKING"];
    expect(resolvePieceRoute(orderRoute, flatDoor)).toEqual(["SAW", "EDGE", "ASSM", "QC_PACK"]);
    expect(getNextPieceStation(orderRoute, flatDoor, "EDGE")).toBe("ASSM");
  });

  it("triggers CNC only on real engineering data (ops, holes/grooves, geometry, non-flat pattern, explicit flag)", () => {
    // 1. Structured ops / flags
    expect(
      analyzePieceCncRequirement({
        partName: "بدنه چپ",
        hasBackGroove: true,
      }).requiresCnc,
    ).toBe(true);

    expect(
      analyzePieceCncRequirement({
        partName: "درب شیشه‌خور",
        hasGlassRebate: true,
      }).requiresCnc,
    ).toBe(true);

    expect(
      analyzePieceCncRequirement({
        partName: "ستون فارسی",
        hasMiter45: true,
      }).requiresCnc,
    ).toBe(true);

    expect(
      analyzePieceCncRequirement({
        partName: "دیواره",
        holes: [{ x: 100, y: 37, r: 17.5 }],
      }).requiresCnc,
    ).toBe(true);

    // 2. Non-rectangular / curved / inner geometry
    expect(
      analyzePieceCncRequirement({
        partName: "پنل قوسی",
        isCurved: true,
      }).requiresCnc,
    ).toBe(true);

    expect(
      analyzePieceCncRequirement({
        partName: "قطعه L شکل",
        designSnapshot: {
          geometry: {
            primitives: [
              {
                kind: "polyline",
                layer: "OUTLINE",
                points: [
                  [0, 0],
                  [600, 0],
                  [600, 300],
                  [300, 300],
                  [300, 500],
                  [0, 500],
                ],
              },
            ],
          },
        },
      }).requiresCnc,
    ).toBe(true);

    // Plain 4-corner rectangle should NOT trigger CNC
    expect(
      analyzePieceCncRequirement({
        partName: "درب مستطیلی ساده",
        designSnapshot: {
          style: "FLAT",
          cncOps: [],
          geometry: {
            primitives: [
              {
                kind: "polyline",
                layer: "OUTLINE",
                points: [
                  [0, 0],
                  [400, 0],
                  [400, 720],
                  [0, 720],
                ],
              },
            ],
          },
        },
      }).requiresCnc,
    ).toBe(false);

    // 3. Non-flat pattern
    expect(
      analyzePieceCncRequirement({
        partName: "درب ممبران",
        doorPattern: "shaker",
      }).requiresCnc,
    ).toBe(true);

    // 4. Explicit flag
    expect(
      analyzePieceCncRequirement({
        partName: "پانل",
        requiresCnc: true,
      }).requiresCnc,
    ).toBe(true);

    // 5. Phase 1 specialized control specs (backGroove, shelfPins, cornerRadiusMm, Gola handle)
    expect(
      analyzePieceCncRequirement({
        partName: "بدنه یونیت",
        doorControlSpecs: { backGroove: "back_left" },
      }).requiresCnc,
    ).toBe(true);
    expect(
      analyzePieceCncRequirement({
        partName: "بدنه یونیت",
        doorControlSpecs: { shelfPins: "system32_full" },
      }).requiresCnc,
    ).toBe(true);
    expect(
      analyzePieceCncRequirement({
        partName: "صفحه کنج",
        doorControlSpecs: { cornerRadiusMm: "20" },
      }).requiresCnc,
    ).toBe(true);
    expect(
      analyzePieceCncRequirement({
        partName: "درب مخفی",
        doorControlSpecs: { handleType: "gola_top" },
      }).requiresCnc,
    ).toBe(true);
  });

  it("routes 3mm back fiber directly from SAW to ASSM (skipping both EDGE and CNC)", () => {
    const orderRoute = ["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"];
    const backFiber = {
      partName: "فیبر پشت ۳ میل",
      edgeL1: "",
      edgeL2: "",
      edgeW1: "",
      edgeW2: "",
    };

    expect(resolvePieceRoute(orderRoute, backFiber)).toEqual(["SAW", "ASSM", "QC_PACK"]);
    expect(getNextPieceStation(orderRoute, backFiber, "SAW")).toBe("ASSM");
    expect(getNextPieceStation(orderRoute, backFiber, "ASSM")).toBe("QC_PACK");
    expect(getSkippedPieceStations(orderRoute, backFiber)).toEqual(["EDGE", "CNC"]);
  });

  it("ensures CNC is included when piece requires CNC even if order route omitted it", () => {
    const orderRoute = ["SAW", "EDGE", "ASSM", "QC_PACK"];
    const groovedSide = {
      partName: "دیواره چپ",
      edgeL1: "1mm",
      grooves: [{ x1: 20, y1: 0, x2: 20, y2: 720 }],
    };

    expect(resolvePieceRoute(orderRoute, groovedSide)).toEqual(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"]);
    expect(getNextPieceStation(orderRoute, groovedSide, "EDGE")).toBe("CNC");
    expect(getNextPieceStation(orderRoute, groovedSide, "CNC")).toBe("ASSM");
  });

  it("strips EDGE and CNC from customWorkflowSteps when piece has no edge banding or no CNC requirement", () => {
    const backPanel = {
      partName: "فیبر پشت",
      edges: { top: false, bottom: false, left: false, right: false },
      customWorkflowSteps: [
        { stationCode: "SAW", active: true },
        { stationCode: "EDGE", active: true },
        { stationCode: "CNC", active: true },
        { stationCode: "ASSM", active: true },
        { stationCode: "QC_PACK", active: true },
      ],
    };

    expect(resolvePieceRoute(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backPanel)).toEqual([
      "SAW",
      "ASSM",
      "QC_PACK",
    ]);
  });

  it("fixes CARCASS_ROUTE so edge points to assembly (not hardcoded cnc) and zero-edge carcass/back parts skip EDGE", () => {
    const edgeStep = CARCASS_ROUTE.find((s) => s.id === "edge");
    expect(edgeStep?.next).toBe("assembly");

    const fiberBackRoute = routeForPart(
      {
        key: "back",
        name: "فیبر پشت ۳ میل",
        category: "BACK",
        quantityPerUnit: 1,
        raw: { lengthMm: 700, widthMm: 500, thicknessMm: 3 },
        final: { lengthMm: 700, widthMm: 500, thicknessMm: 3 },
        grain: "NONE",
        edge: {},
        workFace: "FRONT",
        measureFrom: "OUTER",
        material: {
          core: "HDF",
          code: "HDF-3",
          finish: "فیبر ۳ میل",
          displayColor: "#fff",
          thicknessMm: 3,
          grain: "NONE",
          edges: {},
          provenance: "MODEL_DEFAULT",
        },
        geometry: [],
      },
      false,
    );
    expect(fiberBackRoute.steps.map((s) => s.stationCode)).toEqual(["SAW", "ASSM", "PACK"]);
    expect(fiberBackRoute.steps[0]?.next).toBe("assembly");

    const bandedCarcassRoute = routeForPart(
      {
        key: "side-left",
        name: "بدنه چپ",
        category: "CARCASS",
        quantityPerUnit: 1,
        raw: { lengthMm: 720, widthMm: 550, thicknessMm: 16 },
        final: { lengthMm: 720, widthMm: 550, thicknessMm: 16 },
        grain: "VERTICAL",
        edge: { L1: "PVC 1mm" },
        workFace: "FRONT",
        measureFrom: "OUTER",
        material: {
          core: "MDF",
          code: "MDF-16",
          finish: "سفید",
          displayColor: "#fff",
          thicknessMm: 16,
          grain: "VERTICAL",
          edges: { L1: "PVC 1mm" },
          provenance: "MODEL_DEFAULT",
        },
        geometry: [],
      },
      false,
    );
    expect(bandedCarcassRoute.steps.map((s) => s.stationCode)).toEqual(["SAW", "EDGE", "ASSM", "PACK"]);
    expect(bandedCarcassRoute.steps.find((s) => s.id === "edge")?.next).toBe("assembly");
  });

  it("adapts LockedNestingPlanV1 sheets into MultiMaterialNestingResult preserving exact placements", () => {
    const plan = buildLockedNestingPlan({
      source: "studio_3d",
      sawState: { kerfMm: 3.5, trimMm: 12, sheetWidthMm: 2440, sheetHeightMm: 1220 },
      sheets: [
        {
          sheetNumber: 1,
          materialId: "white_16",
          materialName: "MDF سفید ۱۶ میل",
          width: 2440,
          height: 1220,
          parts: [
            {
              id: "p1",
              name: "بدنه چپ",
              width: 560,
              height: 720,
              x: 12,
              y: 12,
              rotated: false,
            },
          ],
        },
      ],
    });

    const adapted = adaptLockedPlanToNestingResult(plan);
    expect(adapted).not.toBeNull();
    expect(adapted?.grandTotalSheets).toBe(1);
    expect(adapted?.grandTotalParts).toBe(1);
    expect(adapted?.groups[0]?.sheets[0]?.parts[0]).toMatchObject({
      name: "بدنه چپ",
      x: 12,
      y: 12,
      width: 560,
      height: 720,
    });
  });

  it("falls through compact studio result summary to plan.sheets and supports widthMm/heightMm/materialLabel", () => {
    const plan = {
      version: 1 as const,
      lockedAt: "2026-12-09T12:00:00.000Z",
      source: "test-blum-3d",
      sawState: { kerfMm: 4, trimMm: 10 },
      // Compact summary lacking totalSheetsCount (like test blum 3D studio payload)
      result: {
        groups: [{ label: "فیبر ۳ میل", sheetCount: 1 }],
      } as any,
      sheets: [
        {
          sheetNumber: 1,
          materialId: "fiber_3",
          materialLabel: "فیبر ۳ میل سفید",
          thicknessMm: 3,
          widthMm: 2440,
          heightMm: 1220,
          parts: [
            {
              id: "back-1",
              name: "فیبر پشت",
              width: 700,
              height: 580,
              x: 10,
              y: 10,
            },
          ],
        } as any,
      ],
    };

    const adapted = adaptLockedPlanToNestingResult(plan);
    expect(adapted).not.toBeNull();
    expect(adapted?.grandTotalSheets).toBe(1);
    expect(adapted?.groups[0]?.materialName).toBe("فیبر ۳ میل سفید");
    expect(adapted?.groups[0]?.totalSheetsCount).toBe(1);
    expect(adapted?.groups[0]?.sheets[0]?.width).toBe(2440);
    expect(adapted?.groups[0]?.sheets[0]?.height).toBe(1220);
  });

  it("supports backend-shaped string[] customWorkflowSteps in resolvePieceRoute, getNextPieceStation, convertToRawPart, and piece-label", () => {
    const backendBandedPart = {
      id: "cli-str-1",
      partName: "بدنه چپ کابینت",
      widthMm: 560,
      lengthMm: 720,
      thicknessMm: 16,
      quantity: 1,
      edgeL1: "PVC 2mm",
      customWorkflowSteps: ["SAW", "EDGE", "ASSM", "QC_PACK"],
    };

    expect(resolvePieceRoute(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backendBandedPart)).toEqual([
      "SAW",
      "EDGE",
      "ASSM",
      "QC_PACK",
    ]);
    expect(getNextPieceStation(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backendBandedPart, "SAW")).toBe(
      "EDGE",
    );
    expect(getNextPieceStation(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backendBandedPart, "EDGE")).toBe(
      "ASSM",
    );
    expect(getNextPieceStation(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backendBandedPart, "ASSM")).toBe(
      "QC_PACK",
    );
    expect(getNextPieceStation(["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"], backendBandedPart, "QC_PACK")).toBeNull();

    // Zero-edge piece with string[] customWorkflowSteps still strips EDGE
    const backendBackFiber = {
      partName: "فیبر پشت ۳ میل",
      edgeL1: "",
      customWorkflowSteps: ["SAW", "EDGE", "ASSM", "QC_PACK"],
    };
    expect(resolvePieceRoute(undefined, backendBackFiber)).toEqual(["SAW", "ASSM", "QC_PACK"]);
    expect(getNextPieceStation(undefined, backendBackFiber, "SAW")).toBe("ASSM");

    // kardo-ai convertToRawPart converts string[] into real WorkflowStep objects (never character-spreading "SAW")
    const rawPart = convertToRawPart(backendBandedPart, 0);
    expect(rawPart.customWorkflowSteps).toHaveLength(4);
    expect(rawPart.customWorkflowSteps?.map((s) => s.stationCode)).toEqual([
      "SAW",
      "EDGE",
      "ASSM",
      "QC_PACK",
    ]);
    expect((rawPart.customWorkflowSteps?.[0] as any)?.[0]).toBeUndefined();
    expect(rawPart.customWorkflowSteps?.[0]?.active).toBe(true);
    expect(rawPart.customWorkflowSteps?.[0]?.done).toBe(false);

    // piece-label resolveRouteSteps & resolveNextStationCode cleanly support string[] customWorkflowSteps
    const labelSteps = resolveRouteSteps(null, backendBandedPart);
    expect(labelSteps).toEqual(["SAW", "EDGE", "ASSM", "QC_PACK"]);
    expect(resolveNextStationCode(labelSteps, backendBandedPart).code).toBe("EDGE");
  });

  it("assigns sequential pieceIndex and distinct pieceBarcodes on legacy locked plans and filters out pieces already past SAW while preserving sheet counts", () => {
    const plan = buildLockedNestingPlan({
      source: "studio_3d",
      sawState: { kerfMm: 4, trimMm: 10, sheetWidthMm: 2440, sheetHeightMm: 1220 },
      sheets: [
        {
          sheetNumber: 1,
          materialId: "white_16",
          materialName: "MDF سفید ۱۶ میل",
          width: 2440,
          height: 1220,
          parts: [
            // Legacy placements missing pieceIndex for a quantity=3 CuttingListItem
            { id: "p-a", name: "طبقه داخلی", width: 500, height: 400, x: 10, y: 10 },
            { id: "p-b", name: "طبقه داخلی", width: 500, height: 400, x: 520, y: 10 },
            { id: "p-c", name: "طبقه داخلی", width: 500, height: 400, x: 1030, y: 10 },
            // Already-transferred CuttingListItem (all pieces past SAW)
            { id: "p-done", name: "پاخور", width: 800, height: 100, x: 10, y: 450 },
          ],
        },
      ],
    });

    const cuttingItems = [
      {
        id: "cli-shelf",
        partName: "طبقه داخلی",
        widthMm: 500,
        lengthMm: 400,
        quantity: 3,
        barcode: "77A01K-001",
        pieceBarcodes: ["77A01K-001", "77A01K-002", "77A01K-003"],
        pieceStatuses: [
          { index: 1, pieceBarcode: "77A01K-001", currentStationCode: "EDGE", completedStations: ["SAW"] },
          { index: 2, pieceBarcode: "77A01K-002", currentStationCode: "SAW", completedStations: [] },
          { index: 3, pieceBarcode: "77A01K-003", currentStationCode: "SAW", completedStations: [] },
        ],
      },
      {
        id: "cli-plinth",
        partName: "پاخور",
        widthMm: 800,
        lengthMm: 100,
        quantity: 1,
        barcode: "77A01K-004",
        pieceBarcodes: ["77A01K-004"],
        pieceStatuses: [
          { index: 1, pieceBarcode: "77A01K-004", currentStationCode: "ASSM", completedStations: ["SAW", "EDGE"] },
        ],
      },
    ];

    const adapted = adaptLockedPlanToNestingResult(plan, cuttingItems);
    expect(adapted).not.toBeNull();
    // Sheet count stays accurate (1 sheet)
    expect(adapted?.grandTotalSheets).toBe(1);
    expect(adapted?.groups[0]?.totalSheetsCount).toBe(1);

    // Only piece #2 and #3 remain active in SAW, with exact sequential indices & distinct barcodes!
    const activeParts = adapted?.groups[0]?.sheets[0]?.parts ?? [];
    expect(activeParts).toHaveLength(2);
    expect(activeParts.map((p) => p.pieceIndex)).toEqual([2, 3]);
    expect(activeParts.map((p) => p.barcode)).toEqual(["77A01K-002", "77A01K-003"]);
    expect(activeParts.map((p) => p.id)).toEqual(["cli-shelf-2", "cli-shelf-3"]);
    expect(adapted?.grandTotalParts).toBe(2);
  });

  it("prioritizes pieceStatuses customWorkflowSteps over designSnapshot ASSM and preserves QC_PACK -> LOAD", () => {
    const orderRoute = ["SAW", "EDGE", "CNC", "SANDING", "PAINT", "QC_PACK", "LOAD"];
    const doorPart = {
      partName: "درب DN 2031",
      pieceStatuses: [
        {
          customWorkflowSteps: ["SAW", "CNC", "SANDING", "PAINT", "QC_PACK", "LOAD"],
        },
      ],
      designSnapshot: {
        cncOps: [{ type: "POCKET", label: "پاکت‌تراشی" }],
        route: {
          steps: [
            { stationCode: "SAW", required: true },
            { stationCode: "CNC", required: true },
            { stationCode: "SAND", required: true },
            { stationCode: "PAINT", required: true },
            { stationCode: "ASSM", required: true },
            { stationCode: "PACK", required: true },
          ],
        },
      },
    };

    expect(resolvePieceRoute(orderRoute, doorPart)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "PAINT",
      "QC_PACK",
      "LOAD",
    ]);
    expect(getNextPieceStation(orderRoute, doorPart, "PAINT")).toBe("QC_PACK");
    expect(getNextPieceStation(orderRoute, doorPart, "QC_PACK")).toBe("LOAD");

    const doorWithoutPieceStatuses = { ...doorPart, pieceStatuses: [] };
    expect(resolvePieceRoute(orderRoute, doorWithoutPieceStatuses)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "PAINT",
      "QC_PACK",
      "LOAD",
    ]);
    expect(getNextPieceStation(orderRoute, doorWithoutPieceStatuses, "PAINT")).toBe("QC_PACK");
  });

  it("supports all 4 canonical route profiles, preserveExplicitOrder, safe CNC insertion, TRIM before QC_PACK, and canonical helpers", () => {
    expect(ROUTE_PROFILES.POLYURETHANE_PAINT.stations).toEqual([
      "SAW", "EDGE", "CNC", "SANDING", "PAINT", "ASSM", "QC_PACK",
    ]);
    expect(ROUTE_PROFILES.NATURAL_VENEER_FLAT.stations).toEqual([
      "SAW", "VENEER_PRESS", "EDGE", "CNC", "SANDING", "TRIM", "ASSM", "QC_PACK",
    ]);
    expect(ROUTE_PROFILES.NATURAL_VENEER_CURVED).toEqual({
      profile: "NATURAL_VENEER_CURVED",
      preserveExplicitOrder: true,
      stations: ["CNC", "ASSM", "VENEER_PRESS", "TRIM", "QC_PACK"],
    });
    expect(ROUTE_PROFILES.PVC_MEMBRANE.stations).toEqual([
      "SAW", "CNC", "SANDING", "GLUE", "VACUUM", "TRIM", "ASSM", "QC_PACK",
    ]);

    const curvedPart = {
      partName: "پانل قوسی روکش طبیعی",
      isCurved: true,
      routeProfile: "NATURAL_VENEER_CURVED" as const,
    };
    expect(resolvePieceRoute(null, curvedPart)).toEqual([
      "CNC", "ASSM", "VENEER_PRESS", "TRIM", "QC_PACK",
    ]);
    expect(getPieceInitialStation(null, curvedPart)).toBe("CNC");
    expect(getNextPieceStation(null, curvedPart, "ASSM")).toBe("VENEER_PRESS");
    expect(getPreviousPieceStation(null, curvedPart, "VENEER_PRESS")).toBe("ASSM");
    expect(
      hasPiecePassedStation(null, curvedPart, { currentStationCode: "VENEER_PRESS", status: "ACCEPTED" }, "ASSM"),
    ).toBe(true);
    expect(
      hasPiecePassedStation(null, curvedPart, { currentStationCode: "ASSM", status: "ACCEPTED" }, "VENEER_PRESS"),
    ).toBe(false);

    // preserveExplicitOrder preserves ASSM -> VENEER_PRESS -> TRIM -> QC_PACK verbatim (stripping PAINT when veneered) and safely inserts CNC before ASSM
    const explicitPartNoCnc = {
      partName: "قطعه مونتاژی روکش",
      customWorkflowSteps: ["ASSM", "VENEER_PRESS", "TRIM", "PAINT", "QC_PACK"],
      preserveExplicitOrder: true,
    };
    expect(resolvePieceRoute(null, explicitPartNoCnc)).toEqual([
      "ASSM", "VENEER_PRESS", "TRIM", "QC_PACK",
    ]);
    const explicitPartNeedsCnc = {
      ...explicitPartNoCnc,
      requiresCnc: true,
    };
    expect(resolvePieceRoute(null, explicitPartNeedsCnc)).toEqual([
      "CNC", "ASSM", "VENEER_PRESS", "TRIM", "QC_PACK",
    ]);

    // Veneer / Vacuum routes must NEVER include PAINT, while paint-only pieces keep PAINT
    expect(
      resolvePieceRoute(["SAW", "CNC", "VENEER_PRESS", "TRIM", "PAINT", "QC_PACK"], {
        partName: "قطعه روکش‌دار",
        requiresCnc: true,
      }),
    ).toEqual(["SAW", "VENEER_PRESS", "CNC", "TRIM", "QC_PACK"]);
    expect(
      resolvePieceRoute(null, {
        partName: "درب ممبران",
        requiresCnc: true,
        customWorkflowSteps: ["SAW", "CNC", "SANDING", "GLUE", "VACUUM", "PAINT", "QC_PACK"],
      }),
    ).toEqual(["SAW", "CNC", "SANDING", "GLUE", "VACUUM", "QC_PACK"]);
    expect(
      resolvePieceRoute(["SAW", "VENEER_PRESS", "CNC", "PAINT", "QC_PACK"], {
        partName: "درب رنگ پلی‌اورتان",
        requiresCnc: true,
        customWorkflowSteps: ["SAW", "CNC", "SANDING", "PAINT", "QC_PACK"],
      }),
    ).toEqual(["SAW", "CNC", "SANDING", "PAINT", "QC_PACK"]);

    expect(() =>
      resolvePieceRoute(null, {
        partName: "بدنه",
        customWorkflowSteps: ["SAW", "QC_PACK", "TRIM"],
        preserveExplicitOrder: true,
      }),
    ).toThrow("TRIM must precede QC_PACK");
  });

  it("matches 59C001-style locked draft-order plan via normalized partIdKey using sheetPlanItems + cuttingListItems without ghosts or 8x duplicates", () => {
    const orderId = "920d8964-5768-4e4e-8be2-a8ab02186b0b";
    const mkPlanPart = (suffix: string, name: string, w: number, h: number, x: number, y: number) => ({
      id: `draft-order/col-1/${suffix}-1`,
      baseId: `draft-order/col-1/${suffix}`,
      pieceIndex: 1,
      name,
      width: w,
      height: h,
      finishedWidth: w,
      finishedHeight: h,
      thickness: 16,
      materialId: "mdf_16",
      material: "MDF 16mm",
      x,
      y,
      rotated: false,
      color: "#0284c7",
      allowRotation: true,
    });

    const planParts = [
      mkPlanPart("strip-strip-front%230", "ستون — strip-front", 750, 900, 10, 10),
      mkPlanPart("strip-strip-front%231", "ستون — strip-front", 750, 900, 770, 10),
      ...Array.from({ length: 8 }, (_, idx) =>
        mkPlanPart(
          `strip-strip-side%23${idx}`,
          "ستون — strip-side",
          750,
          100,
          10 + idx * 110,
          920,
        ),
      ),
      ...Array.from({ length: 4 }, (_, idx) =>
        mkPlanPart(
          `strip-strip-back%23${idx}`,
          "ستون — strip-back",
          750,
          400,
          1540,
          10 + idx * 410,
        ),
      ),
    ];

    const plan = buildLockedNestingPlan({
      source: "studio_3d",
      result: {
        groups: [
          {
            groupKey: "mdf_16",
            materialId: "mdf_16",
            materialName: "MDF 16mm",
            sheets: [
              {
                sheetNumber: 1,
                width: 2440,
                height: 1220,
                usableWidth: 2420,
                usableHeight: 1200,
                kerf: 4,
                trim: 10,
                parts: planParts,
                offcuts: [],
                reusableOffcuts: [],
                usedArea: 1000,
                totalArea: 2976800,
                usableArea: 2904000,
                efficiency: 50,
                unusableArea: 0,
              },
            ],
            unplacedParts: [],
            totalPartsCount: 14,
            placedPartsCount: 14,
            totalSheetsCount: 1,
            newSheetsCount: 1,
            reusedOffcutsCount: 0,
            reusedOffcutsAreaM2: 0,
            reusedOffcutIds: [],
            totalAreaM2: 2.98,
            usedAreaM2: 1.5,
            wasteAreaM2: 1.48,
            reusableOffcutsAreaM2: 0,
            totalCutsCount: 14,
            totalCutLengthMeters: 12,
            averageEfficiency: 50,
            candidateEvaluationsCount: 1,
          },
        ],
        grandTotalSheets: 1,
        grandNewSheets: 1,
        grandReusedOffcuts: 0,
        grandReusedOffcutsAreaM2: 0,
        grandReusedOffcutIds: [],
        grandEstimatedSavedSheets: 0,
        grandEstimatedSavings: 0,
        grandTotalParts: 14,
        grandTotalAreaM2: 2.98,
        grandUsedAreaM2: 1.5,
        grandTotalCuts: 14,
        grandTotalCutMeters: 12,
        overallEfficiency: 50,
        totalCandidatesEvaluated: 1,
      },
    });

    const sheetPlanItems = [
      {
        id: "cli-front-0",
        partName: "ستون — strip-front",
        partIdKey: `${orderId}/col-1/strip-strip-front%230`,
        widthMm: 750,
        lengthMm: 900,
        quantity: 1,
        barcode: "59C001-R02",
        currentStationCode: "MITER",
        pieceStatuses: [{ index: 1, pieceBarcode: "59C001-R02", currentStationCode: "MITER", completedStations: ["SAW", "CNC"], status: "ACCEPTED" }],
      },
      {
        id: "cli-front-1",
        partName: "ستون — strip-front",
        partIdKey: `${orderId}/col-1/strip-strip-front%231`,
        widthMm: 750,
        lengthMm: 900,
        quantity: 1,
        barcode: "59C001-R03",
        currentStationCode: "MITER",
        pieceStatuses: [{ index: 1, pieceBarcode: "59C001-R03", currentStationCode: "MITER", completedStations: ["SAW", "CNC"], status: "ACCEPTED" }],
      },
      ...Array.from({ length: 8 }, (_, idx) => ({
        id: `cli-side-${idx}`,
        partName: "ستون — strip-side",
        partIdKey: `${orderId}/col-1/strip-strip-side%23${idx}`,
        widthMm: 750,
        lengthMm: 100,
        quantity: 1,
        barcode: `59C001-R0${idx + 4}`,
        currentStationCode: idx === 2 ? "SAW" : idx === 3 ? "CNC" : "MITER",
        pieceStatuses: [
          {
            index: 1,
            pieceBarcode: `59C001-R0${idx + 4}`,
            currentStationCode: idx === 2 ? "SAW" : idx === 3 ? "CNC" : "MITER",
            // Even with legacy stale completedStations: ["SAW", "CNC"], piece #6 currently at SAW must show up!
            completedStations: ["SAW", "CNC"],
            status: idx === 2 ? "REWORK" : "ACCEPTED",
            disposition: idx === 2 ? "SCRAP_REMAKE_ORDERED" : "ACCEPTED",
          },
        ],
      })),
      ...Array.from({ length: 4 }, (_, idx) => ({
        id: `cli-back-${idx}`,
        partName: "ستون — strip-back",
        partIdKey: `${orderId}/col-1/strip-strip-back%23${idx}`,
        widthMm: 750,
        lengthMm: 400,
        quantity: 1,
        barcode: `59C001-R1${idx + 2}`,
        currentStationCode: "MITER",
        pieceStatuses: [{ index: 1, pieceBarcode: `59C001-R1${idx + 2}`, currentStationCode: "MITER", completedStations: ["SAW", "CNC"], status: "ACCEPTED" }],
      })),
    ];

    const cuttingListItems = [sheetPlanItems[4]]; // ONLY piece #6 (cli-side-2) is in SAW queue

    // 1. With full sheetPlanItems + cuttingListItems -> ONLY piece #6 at its exact original (x=230, y=920) position!
    const adapted = adaptLockedPlanToNestingResult(plan, cuttingListItems, {
      catalogItems: sheetPlanItems,
    });
    expect(adapted?.grandTotalParts).toBe(1);
    const activeParts = adapted?.groups[0]?.sheets[0]?.parts ?? [];
    expect(activeParts).toHaveLength(1);
    expect(activeParts[0]).toMatchObject({
      id: "cli-side-2-1",
      baseId: "cli-side-2",
      pieceIndex: 1,
      barcode: "59C001-R06",
      x: 230,
      y: 920,
    });
    expect(activeParts.some((p) => String(p.baseId).startsWith("draft-order/"))).toBe(false);

    // 2. Empty SAW queue must NEVER leak raw draft-order parts
    const emptyAdapted = adaptLockedPlanToNestingResult(plan, [], {
      catalogItems: sheetPlanItems,
    });
    expect(emptyAdapted?.grandTotalParts).toBe(0);
    expect(emptyAdapted?.groups[0]?.sheets[0]?.parts).toEqual([]);

    // 3. Ambiguous legacy identical rows without partIdKey/id/barcode must NOT be guessed in operational mode
    const ambiguousPlan = buildLockedNestingPlan({
      source: "studio_3d",
      sheets: [
        {
          sheetNumber: 1,
          width: 2440,
          height: 1220,
          parts: [
            { id: "legacy-1", name: "نوار یکسان", width: 750, height: 100, x: 10, y: 10 },
          ],
        },
      ],
    });
    const ambiguousItems = [
      { id: "row-a", partName: "نوار یکسان", widthMm: 750, lengthMm: 100, quantity: 1, currentStationCode: "SAW" },
      { id: "row-b", partName: "نوار یکسان", widthMm: 750, lengthMm: 100, quantity: 1, currentStationCode: "MITER" },
    ];
    const ambiguousAdapted = adaptLockedPlanToNestingResult(ambiguousPlan, [ambiguousItems[0]], {
      catalogItems: ambiguousItems,
    });
    expect(ambiguousAdapted?.grandTotalParts).toBe(0);
  });

  it("preserves completed earlier stations (SAW green) while marking rework station (CNC red) and downstream (MITER pending) unpassed", () => {
    const orderRoute = ["SAW", "CNC", "MITER", "VENEER_PRESS", "TRIM", "QC_PACK"];
    const part = { partName: "ستون — strip-side", requiresCnc: true };

    const returnedToCnc = {
      currentStationCode: "CNC",
      status: "REWORK",
      completedStations: ["SAW"],
    };
    expect(hasPiecePassedStation(orderRoute, part, returnedToCnc, "SAW")).toBe(true);
    expect(hasPiecePassedStation(orderRoute, part, returnedToCnc, "CNC")).toBe(false);
    expect(hasPiecePassedStation(orderRoute, part, returnedToCnc, "MITER")).toBe(false);

    // Even with stale legacy completedStations: ["SAW", "CNC"], CNC and MITER must NOT show as passed
    const staleReturnedToCnc = {
      currentStationCode: "CNC",
      status: "DEFECT_REPORTED",
      completedStations: ["SAW", "CNC", "MITER"],
    };
    expect(hasPiecePassedStation(orderRoute, part, staleReturnedToCnc, "SAW")).toBe(true);
    expect(hasPiecePassedStation(orderRoute, part, staleReturnedToCnc, "CNC")).toBe(false);
    expect(hasPiecePassedStation(orderRoute, part, staleReturnedToCnc, "MITER")).toBe(false);

    // Returned all the way to SAW -> neither SAW nor CNC nor MITER is passed
    const returnedToSaw = {
      currentStationCode: "SAW",
      status: "REWORK",
      completedStations: ["SAW", "CNC"],
    };
    expect(hasPiecePassedStation(orderRoute, part, returnedToSaw, "SAW")).toBe(false);
    expect(hasPiecePassedStation(orderRoute, part, returnedToSaw, "CNC")).toBe(false);
  });
});
