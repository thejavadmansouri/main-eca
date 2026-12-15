import { describe, expect, it } from "vitest";
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from "@warehouse-os/wood-engine";
import {
  adaptAggregatedCutlistForNesting,
  adaptCanonicalOrderPlanForNesting,
  adaptCuttingListItemsForNesting,
  type CuttingListItemLike,
} from "@/lib/studio-nesting-adapter";
import { studioPlanToWizardCustomUnits } from "../studio-wizard-adapter";
import { hasAnyEdgeBanding } from "@/lib/piece-routing";

function makeCalibratedStandards(): WorkshopStandards {
  const base = initialWorkshopStandards();
  const calibrationStandards: NonNullable<WorkshopStandards["calibration"]>["standards"] = {
    ...(base.calibration?.standards ?? {}),
  };
  for (const key of CALIBRATION_KEYS) {
    calibrationStandards[key] =
      key === "materialLimits"
        ? { status: "MATERIAL_VERIFIED" }
        : { status: "WORKSHOP_VERIFIED" };
  }
  return {
    ...base,
    sheetLimits: {
      sheet_std_18mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 18,
        bendable: true,
        bendDirection: "BOTH",
        allowedGrain: "ANY",
        materialIds: ["white_18", "sub_mdf_16", "walnut_18"],
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      ...base.sheetLimits,
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: "WORKSHOP_VERIFIED",
      },
      ...base.cncBedLimits,
    },
    calibration: {
      standards: calibrationStandards,
    },
  };
}

function make8SidedPlatesDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "ord-web-plates",
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: "white_18",
      materialType: "MDF سفید ۱۸ میل",
      substructureMaterialId: "sub_mdf_16",
      substructureMaterialType: "ام‌دی‌اف زیرساخت ۱۶ میل",
      thicknessMm: 18,
      sheetId: "sheet_std_18mm",
      cncBedId: "cnc_main",
    },
    rows: [
      {
        studioRowId: "row-oct-col",
        quantity: 1,
        kind: "COLUMN",
        spec: {
          columnSpec: {
            kind: "REGULAR",
            sideCount: 8,
            diameterMm: 400,
            diameterType: "INSCRIBED",
            heightMm: 2400,
            thicknessMm: 18,
            generateBulkheads: false,
          },
          platesConfig: {
            heightMode: "FIXED_TOTAL_HEIGHT",
            topCap: {
              enabled: true,
              fitMode: "OVERLAY",
              overhangMm: 10,
              thicknessMm: 18,
              materialRole: "VISIBLE_FACADE",
              allowOffcut: false,
              defaultEdgeBandMm: 2,
              finish: "PAINT",
            },
            bottomCap: {
              enabled: true,
              fitMode: "INSET",
              thicknessMm: 18,
              materialRole: "HIDDEN_SUBSTRUCTURE",
              allowOffcut: false,
              defaultEdgeBandMm: 0,
            },
            bulkheadLayoutMode: "MANUAL",
            bulkheadItems: [
              {
                id: "bh-vis",
                anchor: "FROM_BOTTOM",
                zMm: 600,
                thicknessMm: 18,
                materialRole: "VISIBLE_FACADE",
                allowOffcut: false,
                defaultEdgeBandMm: 1,
              },
              {
                id: "bh-sub",
                anchor: "FROM_BOTTOM",
                zMm: 1200,
                thicknessMm: 18,
                materialRole: "HIDDEN_SUBSTRUCTURE",
                allowOffcut: true,
                defaultEdgeBandMm: 0,
              },
            ],
          },
        },
      },
    ],
  };
}

describe("Column Plates Production Integration (Web Nesting, Routing & Wizard)", () => {
  it("forwards polygonEdgeSpecs, totalEdgeBandLengthMm, allowOffcut, plateKind, and EDGE route through nesting & wizard adapters", () => {
    const plan = compileStudioDraftToOrderPlan(make8SidedPlatesDraft(), {
      orderId: "ord-web-plates",
    });

    const nesting = adaptCanonicalOrderPlanForNesting(plan);
    const topCap = nesting.nestableRawParts.find((p) => p.plateKind === "TOP_CAP");
    const bottomCap = nesting.nestableRawParts.find((p) => p.plateKind === "BOTTOM_CAP");
    const bhVis = nesting.nestableRawParts.find((p) => p.partKey === "bh-vis");
    const bhSub = nesting.nestableRawParts.find((p) => p.partKey === "bh-sub");

    expect(topCap).toBeDefined();
    expect(topCap?.polygonEdgeSpecs?.length).toBe(8);
    expect(topCap?.totalEdgeBandLengthMm).toBeGreaterThan(1000);
    expect(topCap?.allowOffcut).toBe(false);
    expect(topCap?.canonicalStationCodes).toContain("EDGE");

    expect(bottomCap).toBeDefined();
    expect(bottomCap?.polygonEdgeSpecs?.length).toBe(8);
    expect(bottomCap?.totalEdgeBandLengthMm).toBeUndefined();
    expect(bottomCap?.allowOffcut).toBe(false);

    expect(bhVis?.allowOffcut).toBe(false);
    expect(bhVis?.totalEdgeBandLengthMm).toBeGreaterThan(800);
    expect(bhSub?.allowOffcut).toBe(true);
    expect(bhSub?.totalEdgeBandLengthMm).toBeUndefined();

    // Aggregated cutlist separates bh-vis vs bh-sub vs topCap vs bottomCap and carries metadata
    const agg = adaptAggregatedCutlistForNesting(plan);
    const aggTop = agg.nestableRawParts.find((p) => p.plateKind === "TOP_CAP");
    expect(aggTop?.totalEdgeBandLengthMm).toBe(topCap?.totalEdgeBandLengthMm);
    expect(aggTop?.allowOffcut).toBe(false);

    // Wizard units expose exact totalEdgeBandLengthMm for polygon edge-banding pricing
    const wizardUnits = studioPlanToWizardCustomUnits(plan);
    const wizardTop = wizardUnits.find((u) => u.plateKind === "TOP_CAP");
    expect(wizardTop?.totalEdgeBandLengthMm).toBe(topCap?.totalEdgeBandLengthMm);
    expect(wizardTop?.polygonEdgeSpecs?.length).toBe(8);
    expect(wizardTop?.allowOffcut).toBe(false);
  });

  it("round-trips DB CuttingListItem designSnapshot and detects polygon vs unbanded edges safely", () => {
    const bandedPolygonItem: CuttingListItemLike = {
      id: "cli-top-cap",
      studioRowId: "row-oct-col",
      partIdKey: "row-oct-col:top-cap",
      partName: "درپوش بالای ستون",
      materialType: "MDF سفید ۱۸ میل",
      lengthMm: 420,
      widthMm: 420,
      thicknessMm: 18,
      quantity: 1,
      partKind: "COMPONENT",
      materialRole: "VISIBLE_FACADE",
      designSnapshot: {
        plateKind: "TOP_CAP",
        allowOffcut: false,
        totalEdgeBandLengthMm: 1200,
        polygonEdgeSpecs: Array.from({ length: 8 }, (_, idx) => ({
          edgeIndex: idx,
          lengthMm: 150,
          edgeBandMm: 2,
          bevelDeg: 90,
          isCurved: false,
        })),
        finish: "PAINT",
      },
    };

    const unbandedPolygonItem: CuttingListItemLike = {
      id: "cli-bh-sub",
      studioRowId: "row-oct-col",
      partIdKey: "row-oct-col:bh-sub",
      partName: "قید زیرسازی",
      materialType: "ام‌دی‌اف زیرساخت ۱۶ میل",
      lengthMm: 363,
      widthMm: 363,
      thicknessMm: 18,
      quantity: 1,
      partKind: "COMPONENT",
      materialRole: "HIDDEN_SUBSTRUCTURE",
      designSnapshot: {
        plateKind: "BULKHEAD",
        allowOffcut: true,
        polygonEdgeSpecs: Array.from({ length: 8 }, (_, idx) => ({
          edgeIndex: idx,
          lengthMm: 150,
          edgeBandMm: 0,
          bevelDeg: 90,
          isCurved: false,
        })),
      },
    };

    // Routing must detect EDGE only when edgeBandMm > 0 or totalEdgeBandLengthMm > 0
    expect(hasAnyEdgeBanding(bandedPolygonItem as any)).toBe(true);
    expect(hasAnyEdgeBanding(unbandedPolygonItem as any)).toBe(false);

    const adapted = adaptCuttingListItemsForNesting([bandedPolygonItem, unbandedPolygonItem], {
      orderCustomRoute: ["SAW", "EDGE", "CNC", "QC_PACK"],
    });
    expect(adapted.nestableRawParts).toHaveLength(2);
    const adaptedTop = adapted.nestableRawParts.find((p) => p.plateKind === "TOP_CAP");
    const adaptedBh = adapted.nestableRawParts.find((p) => p.plateKind === "BULKHEAD");

    expect(adaptedTop?.totalEdgeBandLengthMm).toBe(1200);
    expect(adaptedTop?.allowOffcut).toBe(false);
    expect(adaptedTop?.polygonEdgeSpecs).toHaveLength(8);
    expect(adaptedTop?.canonicalStationCodes).toContain("EDGE");

    expect(adaptedBh?.allowOffcut).toBe(true);
    expect(adaptedBh?.totalEdgeBandLengthMm).toBeUndefined();
    expect(adaptedBh?.canonicalStationCodes).not.toContain("EDGE");
  });
});
