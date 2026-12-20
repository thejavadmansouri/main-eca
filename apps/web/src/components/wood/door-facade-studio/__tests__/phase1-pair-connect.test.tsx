import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  PARAMETRIC_MODEL_TYPE,
  PARAMETRIC_MODEL_VERSION,
  PARAMETRIC_SCHEMA_VERSION,
  createDefaultDesignLayers,
  type ParametricAssemblySpec,
  type StudioColumnRowSpec,
  type StudioDraft,
  type StudioFlatPanelSpec,
} from "@warehouse-os/wood-engine";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { StudioOutliner } from "../StudioOutliner";
import { StudioStage2D } from "../StudioStage2D";
import { StudioViewer3D } from "../StudioViewer3D";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { useStudioStore } from "../studio-store";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeParametricStemwareDraft(overlapping = false): StudioDraft {
  const spec: ParametricAssemblySpec = {
    modelType: PARAMETRIC_MODEL_TYPE,
    modelVersion: PARAMETRIC_MODEL_VERSION,
    schemaVersion: PARAMETRIC_SCHEMA_VERSION,
    assemblyKind: "CARCASS",
    overallDimsMm: { lengthMm: 800, depthMm: 400, heightMm: 900 },
    layers: createDefaultDesignLayers(),
    parts: [
      {
        partId: "side-left",
        partKey: "side-left",
        label: "دیواره چپ",
        semanticRole: "SIDE_LEFT",
        layerId: "layer-structure",
        orientation: "VERTICAL_SIDE",
        dimsMm: { widthMm: 900, heightMm: 400, thicknessMm: 18 },
        localTransformMm: {
          xMm: -391,
          yMm: 450,
          zMm: 0,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        visibilityFlags: {
          hiddenInScene: false,
          exteriorVisible: true,
          concealedStructure: false,
          excludeFromBuild: false,
        },
        locked: false,
        faces: {},
      },
      {
        partId: "stemware-1",
        partKey: "stemware-rack-1",
        label: "جاگیلاسی ۱",
        semanticRole: "STEMWARE_RACK",
        layerId: "layer-accessory",
        orientation: "HORIZONTAL_BOARD",
        dimsMm: { widthMm: 360, heightMm: 240, thicknessMm: 18 },
        localTransformMm: {
          xMm: overlapping ? -250 : -150,
          yMm: overlapping ? 450 : 750,
          zMm: 0,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        visibilityFlags: {
          hiddenInScene: false,
          exteriorVisible: true,
          concealedStructure: false,
          excludeFromBuild: false,
        },
        locked: false,
        faces: {},
      },
    ],
    joints: [],
    constraints: [],
  };

  return {
    draftVersion: 2,
    orderId: "PAIR-TEST-1",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "raw_mdf_18",
      materialType: "ام‌دی‌اف ۱۸",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
      edgeBandsMm: { state: "EXPLICIT_ZERO" },
    },
    rows: [
      {
        studioRowId: "asm-1",
        rowOrder: 0,
        label: "باکس جاگیلاسی",
        quantity: 1,
        kind: "PARAMETRIC_ASSEMBLY",
        spec: spec as unknown as Record<string, unknown>,
      },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision", () => {
  it("pairs Stemware Rack (جاگیلاسی) and Side Wall via Ctrl+Click in Outliner, applies safe gap & updates joint in-place", () => {
    useStudioStore.getState().loadDraft(makeParametricStemwareDraft(false));

    render(
      <DoorFacadeStudio
        orderId="PAIR-TEST-1"
        stage2DSlot={<StudioStage2D />}
        viewer3DSlot={<StudioViewer3D />}
      />,
    );
    // Also render Outliner to simulate Ctrl+Click on tree items directly
    render(<StudioOutliner />);

    // Note: StudioOutliner auto-expands the active row (asm-1) on mount!
    // Select Stemware Rack as A, then Ctrl+Click Side Wall as B
    const stemNode = screen
      .getByTestId("outliner-part-asm-1-stemware-1")
      .querySelector("button")!;
    const sideNode = screen
      .getByTestId("outliner-part-asm-1-side-left")
      .querySelector("button")!;

    fireEvent.click(stemNode);
    fireEvent.click(sideNode, { ctrlKey: true });

    expect(screen.getByTestId("studio-pair-relation-panel")).toBeTruthy();
    expect(screen.getByTestId("pair-stemware-presets")).toBeTruthy();

    // Apply Stemware Safe Gap (50mm)
    fireEvent.click(screen.getByTestId("pair-preset-stemware-safe50"));

    let asm = useStudioStore.getState().draft.rows[0]
      .spec as unknown as ParametricAssemblySpec;
    expect(asm.joints).toHaveLength(1);
    expect(asm.joints[0]!.kind).toBe("SPACED");
    expect(asm.joints[0]!.clearanceMm).toBe(50);
    expect(asm.constraints.some((c) => c.kind === "GAP_BETWEEN" && c.gapsMm === 50)).toBe(true);

    // Apply Groove inside wall (6mm) -> updates existing joint in-place without duplicating
    fireEvent.click(screen.getByTestId("pair-preset-stemware-groove6"));
    asm = useStudioStore.getState().draft.rows[0]
      .spec as unknown as ParametricAssemblySpec;
    expect(asm.joints).toHaveLength(1);
    expect(asm.joints[0]!.kind).toBe("GROOVE");
    expect(asm.joints[0]!.grooveDepthMm).toBe(6);
  });

  it("detects live 3D collisions between overlapping parametric parts and exposes warning in panel & 3D toolbar", () => {
    useStudioStore.getState().loadDraft(makeParametricStemwareDraft(true));

    render(
      <DoorFacadeStudio
        orderId="PAIR-TEST-1"
        stage2DSlot={<StudioStage2D />}
        viewer3DSlot={<StudioViewer3D />}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /نمای 3D/i }));
    expect(screen.getByTestId("viewer3d-collisions-toggle").textContent).toContain("1");

    // Set pair directly to the colliding parts and verify live warning in HUD
    act(() => {
      useStudioStore.getState().setSelectedPartPair([
        {
          rowId: "asm-1",
          partKey: "stemware-rack-1",
          partId: "stemware-1",
          faceId: "part:stemware-1:FRONT",
          labelFa: "جاگیلاسی ۱",
          kind: "PARAMETRIC_PART",
        },
        {
          rowId: "asm-1",
          partKey: "side-left",
          partId: "side-left",
          faceId: "part:side-left:FRONT",
          labelFa: "دیواره چپ",
          kind: "PARAMETRIC_PART",
        },
      ]);
    });

    expect(screen.getByTestId("pair-collision-warning")).toBeTruthy();
  });

  it("pairs adjacent Column Staves in 2D Top Plan via Ctrl+Click and resolves Overlap A / B + Miter regardless of click order", () => {
    const colRow = createPresetRow("col_customer_6stave", {
      rowId: "col-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    useStudioStore.getState().loadDraft({
      draftVersion: 2,
      orderId: "PAIR-COL-1",
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: { materialId: "raw_mdf_18", thicknessMm: 18 },
      rows: [colRow],
    });

    render(
      <DoorFacadeStudio
        orderId="PAIR-COL-1"
        stage2DSlot={<StudioStage2D />}
        viewer3DSlot={<StudioViewer3D />}
      />,
    );

    const f1 = screen.getByTestId("top-plan-stave-F1");
    const f2 = screen.getByTestId("top-plan-stave-F2");
    fireEvent.click(f1);
    fireEvent.click(f2, { ctrlKey: true });

    expect(screen.getByTestId("studio-pair-relation-panel")).toBeTruthy();

    // A (stave-1) overlaps B (stave-2) -> deductFrom CURR (stave-2)
    fireEvent.click(screen.getByTestId("pair-stave-joint-overlap-a"));
    let staves = ((useStudioStore.getState().draft.rows[0].spec as StudioColumnRowSpec)
      .columnSpec as { staves: Array<{ id: string; jointToPrev?: { kind: string; deductFrom: string } }> })
      .staves;
    expect(staves[1]!.jointToPrev?.kind).toBe("BUTT");
    expect(staves[1]!.jointToPrev?.deductFrom).toBe("CURR");

    // Swap A <-> B, then click A over B -> now B (stave-2) overlaps A (stave-1) -> deductFrom PREV
    fireEvent.click(screen.getByTestId("pair-swap-btn"));
    fireEvent.click(screen.getByTestId("pair-stave-joint-overlap-a"));
    staves = ((useStudioStore.getState().draft.rows[0].spec as StudioColumnRowSpec)
      .columnSpec as { staves: Array<{ id: string; jointToPrev?: { kind: string; deductFrom: string } }> })
      .staves;
    expect(staves[1]!.jointToPrev?.kind).toBe("BUTT");
    expect(staves[1]!.jointToPrev?.deductFrom).toBe("PREV");

    // Double-sided Miter 45
    fireEvent.click(screen.getByTestId("pair-stave-joint-miter"));
    staves = ((useStudioStore.getState().draft.rows[0].spec as StudioColumnRowSpec)
      .columnSpec as { staves: Array<{ id: string; jointToPrev?: { kind: string; deductFrom: string } }> })
      .staves;
    expect(staves[1]!.jointToPrev?.kind).toBe("MITER");
    expect(staves[1]!.jointToPrev?.deductFrom).toBe("NEITHER");
  });

  it("pairs two standalone FLAT_PANEL rows via Outliner Ctrl+Click and applies overlap deduction & common-edge miter", () => {
    useStudioStore.getState().loadDraft({
      draftVersion: 2,
      orderId: "PAIR-FLAT-1",
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: { materialId: "raw_mdf_18", thicknessMm: 18 },
      rows: [
        {
          studioRowId: "door-a",
          rowOrder: 0,
          label: "درب الف",
          quantity: 1,
          kind: "FLAT_PANEL",
          spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        },
        {
          studioRowId: "door-b",
          rowOrder: 1,
          label: "درب ب",
          quantity: 1,
          kind: "FLAT_PANEL",
          spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        },
      ],
    });

    render(<DoorFacadeStudio orderId="PAIR-FLAT-1" stage2DSlot={<StudioStage2D />} />);
    render(<StudioOutliner />);

    fireEvent.click(screen.getByTestId("outliner-row-select-door-a"));
    fireEvent.click(screen.getByTestId("outliner-row-select-door-b"), { ctrlKey: true });

    expect(screen.getByTestId("studio-pair-relation-panel")).toBeTruthy();

    fireEvent.click(screen.getByTestId("pair-standalone-overlap-a"));
    const rowB = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "door-b")!;
    expect((rowB.spec as StudioFlatPanelSpec).widthMm).toBe(482);

    fireEvent.click(screen.getByTestId("pair-standalone-miter"));
    const rowA = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "door-a")!;
    expect(rowA.options?.["edge.miter"]).toEqual({ state: "VALUE", value: "45_right" });
    expect(
      useStudioStore.getState().draft.rows.find((r) => r.studioRowId === "door-b")!.options?.[
        "edge.miter"
      ],
    ).toEqual({ state: "VALUE", value: "45_left" });
  });

  it("supports Tool Dock pair_connect mode banner and cancels cleanly with Escape", () => {
    useStudioStore.getState().loadDraft(makeParametricStemwareDraft(false));
    render(<DoorFacadeStudio orderId="PAIR-TEST-1" stage2DSlot={<StudioStage2D />} />);

    fireEvent.click(screen.getByTestId("tool-dock-pair-btn"));
    expect(useStudioStore.getState().activeTool).toBe("pair_connect");
    expect(screen.getByTestId("pair-connect-mode-banner")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(useStudioStore.getState().activeTool).toBe("select");
    expect(useStudioStore.getState().pairAnchorPart).toBeNull();
    expect(screen.queryByTestId("pair-connect-mode-banner")).toBeNull();
  });
});
