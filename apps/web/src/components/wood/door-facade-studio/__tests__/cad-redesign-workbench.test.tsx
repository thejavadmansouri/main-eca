import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { StudioInspector } from "../StudioInspector";
import { StudioStage2D } from "../StudioStage2D";
import { StudioViewer3D } from "../StudioViewer3D";
import { createKardoWorkshopStandards } from "../studio-presets";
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

beforeEach(() => {
  localStorage.clear();
  useStudioStore.getState().loadDraft({
    draftVersion: 2,
    orderId: "CAD-WORKBENCH-1",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "raw_mdf_18",
      materialType: "ام‌دی‌اف خام ۱۸ میل",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
      edgeBandsMm: { state: "EXPLICIT_ZERO" },
    },
    rows: [
      {
        studioRowId: "door-1",
        rowOrder: 0,
        label: "درب کابینت ۱",
        quantity: 1,
        kind: "FLAT_PANEL",
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          canvas: {
            faceId: "face-door-1",
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: "NONE",
            symmetric: true,
            split: "VERTICAL",
            dividerMm: 0,
            zones: [
              {
                id: "z-1",
                size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
                profile: "SHAKER",
                depthMm: 6,
              },
            ],
          },
        },
        options: {
          "edge.bandsMm": { state: "VALUE", value: { W1: 2, W2: 0, L1: 2, L2: 0 } },
          "finish.ralColor": { state: "VALUE", value: "RAL 9010" },
        },
      },
    ],
  });
});

afterEach(() => {
  cleanup();
});

describe("AutoCAD / Photoshop / Cabinet-CAD Studio Workbench Redesign", () => {
  it("renders the desktop menu bar, opens dropdown menus, and switches to SPLIT 2D+3D viewport with ViewCube", () => {
    render(
      <DoorFacadeStudio
        orderId="CAD-WORKBENCH-1"
        stage2DSlot={<StudioStage2D />}
        viewer3DSlot={<StudioViewer3D />}
      />,
    );

    expect(screen.getByRole("navigation", { name: "منوی اصلی استودیو" })).toBeTruthy();
    expect(screen.getByTestId("studio-menu-file")).toBeTruthy();

    // Open Insert menu dropdown
    fireEvent.click(screen.getByTestId("studio-menu-insert"));
    expect(screen.getByRole("menu")).toBeTruthy();

    // Switch viewport to SPLIT (2D + 3D simultaneous)
    fireEvent.click(screen.getByTestId("viewport-tab-split"));

    expect(useStudioStore.getState().activeViewport).toBe("SPLIT");
    expect(screen.getByTestId("studio-split-viewport")).toBeTruthy();
    expect(screen.getByTestId("studio-stage-2d")).toBeTruthy();
    expect(screen.getByTestId("studio-viewer-3d")).toBeTruthy();
    expect(screen.getByTestId("viewer3d-viewcube")).toBeTruthy();

    // Clicking ViewCube Top face updates cameraPreset to top
    fireEvent.click(screen.getByTestId("viewcube-face-top"));
    expect(screen.getByTestId("studio-viewer-3d").getAttribute("data-camera-preset")).toBe("top");
  });

  it("supports grain direction toggle in Option Bar and Photoshop History panel in Inspector", () => {
    render(<DoorFacadeStudio orderId="CAD-WORKBENCH-1" />);

    fireEvent.click(screen.getByTestId("grain-direction-widthwise"));

    const opt = useStudioStore.getState().draft.projectDefaults.options?.["grain.direction"];
    expect(opt).toEqual({ state: "VALUE", value: "WIDTHWISE" });

    // Open inspector directly and verify History panel renders recorded steps
    render(<StudioInspector orderId="CAD-WORKBENCH-1" />);
    fireEvent.click(screen.getByTestId("inspector-dock-tab-history"));
    expect(screen.getByTestId("inspector-history-panel")).toBeTruthy();
  });

  it("renders interactive 4-side PVC schematic, RAL swatches grid, and SVG profile thumbnails in Inspector", () => {
    useStudioStore.getState().setInspectorOpen(true);
    useStudioStore.getState().setActiveInspectorTab("face_canvas");
    render(<StudioInspector orderId="CAD-WORKBENCH-1" />);

    // Visual SVG Profile Picker in Face Canvas section
    expect(screen.getByTestId("profile-svg-picker-z-1")).toBeTruthy();

    // Interactive 4-side PVC schematic & RAL swatches in Options section
    expect(screen.getByTestId("edge-4side-schematic")).toBeTruthy();
    expect(screen.getByTestId("ral-swatches-grid")).toBeTruthy();

    // Clicking W2 on schematic toggles W2 from 0 to 2mm
    fireEvent.click(screen.getByTestId("edge-schematic-W2"));
    const row = useStudioStore.getState().draft.rows[0];
    const pvc = row.options?.["edge.bandsMm"];
    expect(pvc?.state).toBe("VALUE");
    expect((pvc as { value?: Record<string, number> }).value?.W2).toBe(2);
  });

  it("allows dragging, stepping, maximizing, resetting, collapsing and pulling up the bottom drawer", () => {
    render(<DoorFacadeStudio orderId="CAD-WORKBENCH-1" />);

    const gridPanel = screen.getByTestId("grid-panel-wrapper");
    const resizeHandle = screen.getByTestId("bottom-drawer-resize-handle");

    // Drag upward by 120px -> increases height from default 260px to 380px
    fireEvent.mouseDown(resizeHandle, { button: 0, clientY: 500 });
    fireEvent.mouseMove(window, { clientY: 380 });
    fireEvent.mouseUp(window);
    expect(gridPanel.style.height).toBe("380px");

    // Step shrink (-80px) -> 300px
    fireEvent.click(screen.getByTestId("bottom-drawer-shrink-btn"));
    expect(gridPanel.style.height).toBe("300px");

    // Step grow (+80px) -> 380px
    fireEvent.click(screen.getByTestId("bottom-drawer-grow-btn"));
    expect(gridPanel.style.height).toBe("380px");

    // Maximize toggle & restore
    fireEvent.click(screen.getByTestId("bottom-drawer-maximize-btn"));
    expect(parseInt(gridPanel.style.height, 10)).toBeGreaterThanOrEqual(600);
    fireEvent.click(screen.getByTestId("bottom-drawer-maximize-btn"));
    expect(gridPanel.style.height).toBe("380px");

    // Double click handle resets to layout default (inline height cleared)
    fireEvent.doubleClick(resizeHandle);
    expect(gridPanel.style.height).toBe("");

    // Collapse & pull back up via pull-up handle
    fireEvent.click(screen.getByTestId("bottom-drawer-collapse-btn"));
    expect(useStudioStore.getState().isBottomDrawerOpen).toBe(false);
    const pullUp = screen.getByTestId("bottom-drawer-pullup-handle");
    fireEvent.click(pullUp);
    expect(useStudioStore.getState().isBottomDrawerOpen).toBe(true);
  });
});
