import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  PARAMETRIC_MODEL_TYPE,
  PARAMETRIC_MODEL_VERSION,
  PARAMETRIC_SCHEMA_VERSION,
  createDefaultDesignLayers,
  type ParametricAssemblySpec,
  type StaveSpec,
  type StudioColumnRowSpec,
  type StudioDraft,
  type StudioFlatPanelSpec,
} from "@warehouse-os/wood-engine";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { StudioPairRelationPanel } from "../StudioPairRelationPanel";
import { StudioStage2D } from "../StudioStage2D";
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

function makeThreePartParametricDraft(): StudioDraft {
  const spec: ParametricAssemblySpec = {
    modelType: PARAMETRIC_MODEL_TYPE,
    modelVersion: PARAMETRIC_MODEL_VERSION,
    schemaVersion: PARAMETRIC_SCHEMA_VERSION,
    assemblyKind: "CARCASS",
    overallDimsMm: { lengthMm: 1200, depthMm: 400, heightMm: 900 },
    layers: createDefaultDesignLayers(),
    parts: [
      {
        partId: "div-a",
        partKey: "div-a",
        label: "جداکننده A",
        semanticRole: "DIVIDER",
        layerId: "layer-structure",
        orientation: "VERTICAL_SIDE",
        dimsMm: { widthMm: 800, heightMm: 380, thicknessMm: 18 },
        localTransformMm: { xMm: -400, yMm: 450, zMm: 0, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0 },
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
        partId: "div-b",
        partKey: "div-b",
        label: "جداکننده B",
        semanticRole: "DIVIDER",
        layerId: "layer-structure",
        orientation: "VERTICAL_SIDE",
        dimsMm: { widthMm: 800, heightMm: 380, thicknessMm: 18 },
        localTransformMm: { xMm: -250, yMm: 450, zMm: 0, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0 },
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
        partId: "div-c",
        partKey: "div-c",
        label: "جداکننده C",
        semanticRole: "DIVIDER",
        layerId: "layer-structure",
        orientation: "VERTICAL_SIDE",
        dimsMm: { widthMm: 800, heightMm: 380, thicknessMm: 18 },
        localTransformMm: { xMm: 200, yMm: 450, zMm: 0, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0 },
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
    orderId: "test-multi-order",
    projectDefaults: { materialId: "raw_mdf_18", thicknessMm: 18 },
    workshopStandards: createKardoWorkshopStandards(),
    layers: createDefaultDesignLayers(),
    rows: [
      {
        studioRowId: "row-para-multi",
        label: "کمد چندبخشی",
        quantity: 1,
        kind: "PARAMETRIC_ASSEMBLY",
        rowOrder: 0,
        spec: spec as unknown as Record<string, unknown>,
        options: {},
      },
    ],
  };
}

function makeThreeStaveColumnDraft(): StudioDraft {
  const preset = createPresetRow("col_customer_6stave", {
    rowId: "row-col-multi",
    rowOrder: 0,
    thicknessMm: 18,
  });
  return {
    draftVersion: 2,
    orderId: "test-col-multi",
    projectDefaults: { materialId: "raw_mdf_18", thicknessMm: 18 },
    workshopStandards: createKardoWorkshopStandards(),
    layers: createDefaultDesignLayers(),
    rows: [preset],
  };
}

function makeFourFlatRowsDraft(): StudioDraft {
  const panel = (idx: number, w: number, h: number): StudioFlatPanelSpec => ({
    productCategory: "DOOR",
    partName: `درب ${idx}`,
    widthMm: w,
    heightMm: h,
    thicknessMm: 18,
  });
  return {
    draftVersion: 2,
    orderId: "test-grid-multi",
    projectDefaults: { materialId: "raw_mdf_18", thicknessMm: 18 },
    workshopStandards: createKardoWorkshopStandards(),
    layers: createDefaultDesignLayers(),
    rows: [
      {
        studioRowId: "row-f1",
        label: "درب ۱",
        quantity: 1,
        kind: "FLAT_PANEL",
        rowOrder: 0,
        spec: panel(1, 400, 700) as unknown as Record<string, unknown>,
        options: {},
      },
      {
        studioRowId: "row-f2",
        label: "درب ۲",
        quantity: 1,
        kind: "FLAT_PANEL",
        rowOrder: 1,
        spec: panel(2, 450, 720) as unknown as Record<string, unknown>,
        options: {},
      },
      {
        studioRowId: "row-f3",
        label: "درب ۳",
        quantity: 1,
        kind: "FLAT_PANEL",
        rowOrder: 2,
        spec: panel(3, 500, 750) as unknown as Record<string, unknown>,
        options: {},
      },
      {
        studioRowId: "row-f4",
        label: "درب ۴",
        quantity: 1,
        kind: "FLAT_PANEL",
        rowOrder: 3,
        spec: panel(4, 600, 800) as unknown as Record<string, unknown>,
        options: {},
      },
    ],
  };
}

describe("Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar", () => {
  beforeEach(() => {
    window.localStorage.removeItem("kardo-studio-pair-hud-pos");
    act(() => {
      useStudioStore.getState().loadDraft(makeThreePartParametricDraft());
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("allows dragging HUD position, persists to localStorage, resets on double-click, and minimizes", () => {
    act(() => {
      useStudioStore.getState().setSelectedPartPair([
        {
          rowId: "row-para-multi",
          partKey: "div-a",
          partId: "div-a",
          faceId: "part:div-a:FRONT",
          labelFa: "جداکننده A",
          kind: "PARAMETRIC_PART",
        },
        {
          rowId: "row-para-multi",
          partKey: "div-b",
          partId: "div-b",
          faceId: "part:div-b:FRONT",
          labelFa: "جداکننده B",
          kind: "PARAMETRIC_PART",
        },
      ]);
    });

    render(
      <div className="relative h-[600px] w-[1000px]">
        <StudioPairRelationPanel />
      </div>,
    );

    const panel = screen.getByTestId("studio-pair-relation-panel");
    const handle = screen.getByTestId("pair-panel-drag-handle");

    fireEvent.mouseDown(handle, { clientX: 50, clientY: 50 });
    fireEvent.mouseMove(window, { clientX: 190, clientY: 130 });
    fireEvent.mouseUp(window);

    expect(panel.style.left).toMatch(/\d+px/);
    expect(panel.style.top).toMatch(/\d+px/);
    expect(window.localStorage.getItem("kardo-studio-pair-hud-pos")).toContain('"x"');

    // Minimize hides body, restore shows it again
    fireEvent.click(screen.getByTestId("pair-panel-minimize-btn"));
    expect(screen.queryByTestId("pair-swap-btn")).toBeTruthy();
    expect(screen.getByTestId("pair-panel-minimize-btn").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByTestId("pair-panel-minimize-btn"));
    expect(screen.getByTestId("pair-panel-minimize-btn").getAttribute("aria-expanded")).toBe("true");

    // Double-click resets position back to default bottom-2 left-2
    fireEvent.doubleClick(handle);
    expect(panel.style.left).toBe("");
    expect(window.localStorage.getItem("kardo-studio-pair-hud-pos")).toBeNull();
  });

  it("supports 3+ Ctrl+Click parametric parts with bulk thickness, equal X distribution, lock, and chip removal", () => {
    render(
      <div className="relative h-[600px] w-[1000px]">
        <StudioPairRelationPanel />
      </div>,
    );

    act(() => {
      const store = useStudioStore.getState();
      store.selectPartForPairing({
        rowId: "row-para-multi",
        partKey: "div-a",
        partId: "div-a",
        faceId: "part:div-a:FRONT",
        labelFa: "جداکننده A",
        kind: "PARAMETRIC_PART",
      });
      store.selectPartForPairing({
        rowId: "row-para-multi",
        partKey: "div-b",
        partId: "div-b",
        faceId: "part:div-b:FRONT",
        labelFa: "جداکننده B",
        kind: "PARAMETRIC_PART",
      });
      store.selectPartForPairing({
        rowId: "row-para-multi",
        partKey: "div-c",
        partId: "div-c",
        faceId: "part:div-c:FRONT",
        labelFa: "جداکننده C",
        kind: "PARAMETRIC_PART",
      });
    });

    expect(useStudioStore.getState().selectedParts).toHaveLength(3);
    expect(screen.getByTestId("studio-multi-part-body")).toBeTruthy();

    // 1. Bulk 25mm thickness
    fireEvent.click(screen.getByTestId("multi-thickness-25"));
    let asm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asm.parts.every(p => p.dimsMm.thicknessMm === 25)).toBe(true);

    // 2. Equal distribute on X axis (centers -400, -250, 200 -> middle part moves to -100)
    fireEvent.click(screen.getByTestId("multi-equal-distribute-btn"));
    asm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const xById = Object.fromEntries(asm.parts.map(p => [p.partId, p.localTransformMm.xMm]));
    expect(xById["div-a"]).toBe(-400);
    expect(xById["div-b"]).toBe(-100);
    expect(xById["div-c"]).toBe(200);

    // 3. Lock all 3 parts
    fireEvent.click(screen.getByTestId("multi-lock-all"));
    asm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asm.parts.every(p => p.locked)).toBe(true);

    // 4. Remove 3rd chip -> drops smoothly back to 2-part pair mode
    fireEvent.click(screen.getByTestId("multi-part-remove-2"));
    expect(useStudioStore.getState().selectedParts).toHaveLength(2);
    expect(screen.queryByTestId("studio-multi-part-body")).toBeNull();
  });

  it("applies chain 45° miter joinery when 3+ column staves are Ctrl+Clicked", () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeThreeStaveColumnDraft());
      useStudioStore.getState().setStage2DViewMode("combined_3view");
    });

    render(
      <div className="relative h-[600px] w-[1000px]">
        <StudioStage2D />
        <StudioPairRelationPanel />
      </div>,
    );

    const f1 = screen.getByTestId("top-plan-stave-F1");
    const f2 = screen.getByTestId("top-plan-stave-F2");
    const f3 = screen.getByTestId("top-plan-stave-F3");

    fireEvent.click(f1, { ctrlKey: true });
    fireEvent.click(f2, { ctrlKey: true });
    fireEvent.click(f3, { ctrlKey: true });

    expect(useStudioStore.getState().selectedParts).toHaveLength(3);
    expect(screen.getByTestId("studio-multi-part-body")).toBeTruthy();

    fireEvent.click(screen.getByTestId("multi-stave-butt-prev"));
    let col = useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec;
    let staves = ((col.columnSpec as { staves?: StaveSpec[] })?.staves ?? []);
    expect(staves[0]!.jointToPrev?.kind).toBe("BUTT");
    expect(staves[1]!.jointToPrev?.kind).toBe("BUTT");
    expect(staves[2]!.jointToPrev?.kind).toBe("BUTT");

    fireEvent.click(screen.getByTestId("multi-stave-miter-all"));

    col = useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec;
    staves = ((col.columnSpec as { staves?: StaveSpec[] })?.staves ?? []);
    expect(staves[0]!.jointToPrev?.kind).toBe("MITER");
    expect(staves[1]!.jointToPrev?.kind).toBe("MITER");
    expect(staves[2]!.jointToPrev?.kind).toBe("MITER");
  });

  it("supports Shift+Click contiguous row range selection and monochrome icon-first bulk actions in StudioCommandGrid", () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeFourFlatRowsDraft());
    });

    render(
      <div className="relative flex h-[700px] w-[1200px] flex-col">
        <StudioPairRelationPanel />
        <StudioCommandGrid />
      </div>,
    );

    const cb1 = screen.getByLabelText("انتخاب ردیف درب ۱");
    const cb3 = screen.getByLabelText("انتخاب ردیف درب ۳");

    // Normal click row 1, then Shift+Click row 3 -> selects row 1, 2, 3
    fireEvent.click(cb1);
    fireEvent.click(cb3, { shiftKey: true });

    expect(useStudioStore.getState().selectedRowIds).toEqual(["row-f1", "row-f2", "row-f3"]);
    expect(screen.getByTestId("bulk-edit-bar")).toBeTruthy();

    // Open dimensions sub-strip -> click 25mm -> updates rows 1..3 (leaves row 4 untouched at 18mm)
    fireEvent.click(screen.getByTestId("bulk-icon-dims"));
    expect(screen.getByTestId("bulk-substrip-dims")).toBeTruthy();
    fireEvent.click(screen.getByTestId("bulk-sub-thickness-25"));

    const rowsAfterThick = useStudioStore.getState().draft.rows;
    expect((rowsAfterThick[0]!.spec as StudioFlatPanelSpec).thicknessMm).toBe(25);
    expect((rowsAfterThick[1]!.spec as StudioFlatPanelSpec).thicknessMm).toBe(25);
    expect((rowsAfterThick[2]!.spec as StudioFlatPanelSpec).thicknessMm).toBe(25);
    expect((rowsAfterThick[3]!.spec as StudioFlatPanelSpec).thicknessMm).toBe(18);

    // Open miter sub-strip -> click 45_all -> updates options['edge.miter']
    fireEvent.click(screen.getByTestId("bulk-icon-miter"));
    fireEvent.click(screen.getByTestId("bulk-sub-miter-45_all"));
    const miterOpt = useStudioStore.getState().draft.rows[1]!.options?.["edge.miter"] as
      | { state: string; value?: unknown }
      | undefined;
    expect(miterOpt?.value).toBe("45_all");

    // Click "اتصال / کنترل" icon -> opens floating StudioPairRelationPanel in 3+ Multi mode
    fireEvent.click(screen.getByTestId("bulk-icon-open-pair-panel"));
    expect(useStudioStore.getState().selectedParts).toHaveLength(3);
    expect(screen.getByTestId("studio-multi-part-body")).toBeTruthy();
  });

  it("portals ProjectDefaultsBar MaterialPicker dropdown to document.body above navbars and closes on Escape", () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeFourFlatRowsDraft());
    });

    const { container } = render(<DoorFacadeStudio orderId="test-grid-multi" />);

    const trigger = screen.getByTestId("project-defaults-material-picker-trigger");
    fireEvent.click(trigger);

    const dropdown = screen.getByTestId("project-defaults-material-picker-dropdown");
    expect(dropdown).toBeTruthy();
    expect(dropdown.parentElement).toBe(document.body);
    expect(container.contains(dropdown)).toBe(false);
    expect(dropdown.className).toContain("fixed");
    expect(Number(dropdown.className.match(/z-\[(\d+)\]/)?.[1])).toBeGreaterThanOrEqual(140);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("project-defaults-material-picker-dropdown")).toBeNull();
  });

  it("displays dark CAD hover tooltip when hovering over icon-only controls and hides on mouseLeave", () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeFourFlatRowsDraft());
    });

    render(<DoorFacadeStudio orderId="test-grid-multi" />);

    fireEvent.click(screen.getByTestId("studio-menu-view"));
    const gridBtn = screen.getByTestId("toggle-cad-grid");
    fireEvent.mouseEnter(gridBtn);

    const tooltip = screen.getByTestId("cad-hover-tooltip");
    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent).toContain("گرید بوم");

    fireEvent.mouseLeave(gridBtn);
    expect(screen.queryByTestId("cad-hover-tooltip")).toBeNull();

    const selectToolBtn = screen.getByTestId("tool-dock-select-btn");
    fireEvent.mouseEnter(selectToolBtn);
    expect(screen.getByTestId("cad-hover-tooltip").textContent).toContain("انتخاب و ویرایش مستقیم");
  });
});
