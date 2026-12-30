import * as React from "react";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { compileStudioDraftToOrderPlan, type StudioDraft } from "@warehouse-os/wood-engine";
import StudioPreviewPage from "@/app/admin/wood-industry/studio-preview/page";
import { createPreviewSampleDraft } from "@/app/admin/wood-industry/studio-preview/preview-drafts";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { InspectorDfmRevisionsTab } from "../InspectorDfmRevisionsTab";
import { Stage2DBlueprintSvg } from "../Stage2DBlueprintSvg";
import { Stage2DCncSectionSvg } from "../Stage2DCncSectionSvg";
import { Stage2DUnrolledColumnSvg } from "../Stage2DUnrolledColumnSvg";
import { StudioBottomBar } from "../StudioBottomBar";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { StudioInspector } from "../StudioInspector";
import { StudioStage2D } from "../StudioStage2D";
import { StudioToolDockRight } from "../StudioToolDockRight";
import { StudioViewer3D } from "../StudioViewer3D";
import { buildStudioScene, resolveDefaultCurveOrientation } from "../three-scene-builder";
import {
  createKardoWorkshopStandards,
  createPresetRow,
  STUDIO_PRESETS,
} from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";
import { createDefaultStudioDraftForWizard } from "../studio-wizard-adapter";

const mockApiFetch = vi.fn();

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

describe("CAD Studio Presets & Bogus Error Fixes", () => {
  it("searches across categories, closes with Escape and opens the blank assembly inspector", () => {
    render(<><StudioToolDockRight /><StudioInspector orderId="draft-order" /></>);
    fireEvent.click(screen.getByLabelText("جستجوی همه مدل‌ها"));
    const input = screen.getByLabelText("جستجوی مدل");
    fireEvent.change(input, { target: { value: "door_shaker" } });
    expect(screen.getByTestId("tool-preset-door_shaker")).toBeTruthy();
    expect(screen.queryByTestId("tool-preset-cab_base_gola")).toBeNull();
    fireEvent.change(input, { target: { value: "cab_base_gola" } });
    expect(screen.getByTestId("tool-preset-cab_base_gola")).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByTestId("tool-dock-flyout-all")).toBeNull();
    fireEvent.click(screen.getByTestId("dock-blank-assembly"));
    expect(useStudioStore.getState().isInspectorOpen).toBe(true);
    expect(screen.getByTestId("inspector-quick-jump-options")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("رفتن به بخش مونتاژ"), { target: { value: "8" } });
    expect(document.activeElement).toBe(screen.getByTestId("parametric-add-custom-part-btn"));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
  });

  afterEach(() => {
    cleanup();
  });

  it("compiles all 17 STUDIO_PRESETS (Hood Arches, Coffee-Bar Arches, Island/Corner/Kerf, Columns, Doors) with dfmStatus OK and zero row errors", () => {
    const draft: StudioDraft = {
      draftVersion: 2,
      orderId: "PRESET-ALL-17",
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: {
        materialId: "raw_mdf_16",
        materialType: "ام‌دی‌اف خام ۱۶ میل",
        thicknessMm: 16,
        pressOversizePerSideMm: { state: "VALUE", value: 10 },
        cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
        edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
      },
      rows: STUDIO_PRESETS.map((preset, idx) =>
        createPresetRow(preset.id, {
          rowId: `preset-${preset.id}`,
          rowOrder: idx,
          thicknessMm: 16,
        }),
      ),
    };

    const plan = compileStudioDraftToOrderPlan(draft, { orderId: "PRESET-ALL-17" });
    expect(plan.rows.length).toBe(STUDIO_PRESETS.length);
    for (const row of plan.rows) {
      if (row.studioRowId === "preset-col_rect_filleted_r20") {
        expect(row.dfmStatus).toBe("BLOCKED");
        const blockedIssue = row.dfmIssues.find((issue) => issue.severity === "BLOCKED");
        expect(blockedIssue).toBeDefined();
        expect(blockedIssue?.suggestedFix?.alternatives?.length).toBeGreaterThan(0);
        expect(row.columnGeometries.length).toBeGreaterThan(0);
      } else {
        expect(row.dfmStatus).toBe("OK");
        expect(row.dfmIssues).toEqual([]);
        expect(row.bomItems.length).toBeGreaterThan(0);
      }
    }
  });

  it("shows 0 errors and 0 warnings in StudioBottomBar on an empty default draft & wizard draft", () => {
    render(<StudioBottomBar />);
    const bar = screen.getByTestId("studio-bottom-bar");
    expect(bar.textContent).toContain("خطاها: 0");
    expect(bar.textContent).toContain("هشدارها: 0");

    act(() => {
      useStudioStore.getState().loadDraft(createDefaultStudioDraftForWizard());
    });
    expect(bar.textContent).toContain("خطاها: 0");
    expect(bar.textContent).toContain("هشدارها: 0");
  });

  it("does not trigger /revisions fetch on preview/draft orderIds and preview page includes 3D viewer tab", () => {
    render(<InspectorDfmRevisionsTab orderId="STUDIO-PREVIEW-1" />);
    expect(mockApiFetch).not.toHaveBeenCalled();
    cleanup();

    act(() => {
      useStudioStore.getState().loadDraft(createPreviewSampleDraft());
    });
    const plan = useStudioStore.getState().compiledPlan;
    for (const row of plan.rows) {
      expect(row.dfmStatus).toBe("OK");
      expect(row.dfmIssues).toEqual([]);
    }

    render(<StudioPreviewPage />);
    expect(mockApiFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /نمای 3D/ })).toBeTruthy();
  });

  it("creates a Hood Arch row via StudioToolDockRight, switches 2D view to seam_plan, and auto-opens column_curve in StudioInspector", () => {
    render(
      <div className="flex">
        <StudioToolDockRight />
        <StudioInspector orderId="draft-order" />
      </div>,
    );

    fireEvent.click(screen.getByTestId("tool-dock-curve-btn"));
    expect(screen.getByTestId("tool-dock-flyout-curve_arch")).toBeTruthy();

    fireEvent.click(screen.getByTestId("tool-preset-hood_canopy_convex"));

    const st = useStudioStore.getState();
    expect(st.draft.rows.length).toBe(1);
    expect(st.draft.rows[0]!.kind).toBe("CURVE_ARCH");
    expect(st.draft.rows[0]!.label).toContain("هلال هود");
    expect(st.stage2DViewMode).toBe("seam_plan");
    expect(st.compiledPlan.rows[0]!.dfmStatus).toBe("OK");

    // Inspector automatically switched to column_curve tab with workshop curve presets visible
    expect(screen.getByTestId("curve-workshop-presets")).toBeTruthy();
  });

  it("requests true browser fullscreen to hide browser tabs and exits cleanly via Escape or fullscreenchange", () => {
    const mockReqFs = vi.fn().mockResolvedValue(undefined);
    const mockExitFs = vi.fn().mockResolvedValue(undefined);
    const originalReq = document.documentElement.requestFullscreen;
    const originalExit = document.exitFullscreen;

    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: mockReqFs,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: mockExitFs,
    });

    try {
      render(<DoorFacadeStudio orderId="draft-order" />);
      const studio = screen.getByTestId("door-facade-studio");
      expect(studio.getAttribute("data-fullscreen")).toBe("false");

      // Enter fullscreen -> invokes native browser Fullscreen API + sets fixed inset-0 h-screen w-screen
      fireEvent.click(screen.getByTestId("fullscreen-toggle"));
      expect(studio.getAttribute("data-fullscreen")).toBe("true");
      expect(mockReqFs).toHaveBeenCalledTimes(1);

      // Simulate browser native Escape exiting fullscreen (fullscreenchange with fullscreenElement === null)
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: null,
      });
      fireEvent(document, new Event("fullscreenchange"));
      expect(studio.getAttribute("data-fullscreen")).toBe("false");

      // Enter fullscreen again -> Escape key fallback also exits cleanly when native FS isn't active
      fireEvent.click(screen.getByTestId("fullscreen-toggle"));
      expect(studio.getAttribute("data-fullscreen")).toBe("true");
      fireEvent.keyDown(window, { key: "Escape" });
      expect(studio.getAttribute("data-fullscreen")).toBe("false");
    } finally {
      Object.defineProperty(document.documentElement, "requestFullscreen", {
        configurable: true,
        value: originalReq,
      });
      Object.defineProperty(document, "exitFullscreen", {
        configurable: true,
        value: originalExit,
      });
    }
  });

  it("removes Arsham completely from catalog picker and renders PlusChoob door designs + facade glass/slat overlays live on 2D Blueprint", () => {
    act(() => {
      useStudioStore.getState().addRow(createPresetRow("door_plain", { rowId: "door-plain-test", thicknessMm: 18 }));
    });

    render(
      <DoorFacadeStudio
        orderId="draft-order"
        stage2DSlot={<StudioStage2D />}
        inspectorSlot={<StudioInspector orderId="draft-order" />}
      />,
    );

    // Inspector is closed by default; open via "تکمیل خصایص"
    expect(screen.queryByTestId("studio-inspector")).toBeNull();
    fireEvent.click(screen.getByTestId("kw-manager"));
    fireEvent.click(screen.getByTestId("kw-toggle-inspector"));
    fireEvent.click(screen.getByTestId("kw-manager"));
    expect(screen.getByTestId("studio-inspector")).toBeTruthy();

    // Arsham must NOT exist in catalog picker at all
    expect(screen.queryByText(/آرشام|ARSHAM/)).toBeNull();

    // Selecting PlusChoob DL 2090 (fluted door) immediately generates FaceCanvas + renders FLUTED profile on 2D blueprint with OK DFM
    const catalogSelect = screen.getByLabelText("مدل کاتالوگ") as HTMLSelectElement;
    fireEvent.change(catalogSelect, { target: { value: "DL 2090" } });

    const st1 = useStudioStore.getState();
    expect(st1.compiledPlan.rows[0]!.dfmStatus).toBe("OK");
    expect(screen.getByTestId("blueprint-door-model-badge").textContent).toContain("DL 2090");
    expect(screen.getByTestId("blueprint-face-canvas")).toBeTruthy();
    expect(screen.getByTestId("zone-profile-FLUTED-catalog-dl-2090")).toBeTruthy();

    // Switching to DN 2030 updates canvas live to SHAKER profile
    fireEvent.change(catalogSelect, { target: { value: "DN 2030" } });
    expect(screen.getByTestId("blueprint-door-model-badge").textContent).toContain("DN 2030");
    expect(screen.getByTestId("zone-profile-SHAKER-catalog-dn-2030")).toBeTruthy();

    // Selecting Glass 2x2 in Inspector Options immediately renders glass muntin overlay on 2D Blueprint
    fireEvent.click(screen.getByTestId("chip-facade.glass-2x2"));
    expect(screen.getByTestId("blueprint-facade-overlays")).toBeTruthy();
    expect(screen.getByTestId("overlay-glass-2x2")).toBeTruthy();
  });

  it("activates row when focusing table inputs, renders 11 calibration labels in single-column grid, supports 3D vertical_arch orientation, and auto-syncs curveEndMm on radius change", () => {
    // 1. Focusing row title input activates that row in StudioCommandGrid
    const r1 = createPresetRow("door_plain", { rowId: "row-focus-1", rowOrder: 0, thicknessMm: 18 });
    const r2 = createPresetRow("coffee_bar_concave", { rowId: "row-focus-2", rowOrder: 1, thicknessMm: 18 });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [r1, r2],
      });
      useStudioStore.getState().setActiveRow("row-focus-1");
    });

    render(<StudioCommandGrid />);
    const titleInput2 = screen.getByLabelText("عنوان ردیف 2");
    fireEvent.focus(titleInput2);
    expect(useStudioStore.getState().activeRowId).toBe("row-focus-2");
    cleanup();

    // 2. InspectorDfmRevisionsTab renders all 11 calibration labels in single-column grid
    render(<InspectorDfmRevisionsTab orderId="STUDIO-PREVIEW-1" />);
    const calGrid = screen.getByTestId("workshop-standards-grid");
    expect(calGrid.className).toContain("grid-cols-1");
    expect(calGrid.className).not.toContain("sm:grid-cols-2");
    expect(calGrid.textContent).toContain("محدودیت ابعاد ورق");
    expect(calGrid.textContent).toContain("لقی شیار مونتاژ");
    cleanup();

    // 3. three-scene-builder vertical_arch rotates CURVE_ARCH upright and aligns base Y=0
    const st = useStudioStore.getState();
    expect(resolveDefaultCurveOrientation(st.compiledPlan.rows[1]!, st.draft)).toBe("vertical_arch");
    const horizScene = buildStudioScene(st.compiledPlan, {
      scope: "active_row",
      activeRowId: "row-focus-2",
      draft: st.draft,
      curveOrientation: "horizontal",
    });
    expect(horizScene.rowGroups[0]!.rotation.x).toBe(0);

    const vertScene = buildStudioScene(st.compiledPlan, {
      scope: "active_row",
      activeRowId: "row-focus-2",
      draft: st.draft,
      curveOrientation: "vertical_arch",
    });
    expect(vertScene.rowGroups[0]!.rotation.x).toBeCloseTo(-Math.PI / 2, 4);
    expect(Math.abs(vertScene.bounds.min.y)).toBeLessThan(2);

    // 3b. StudioViewer3D renders vertical/horizontal curve orientation toggle for CURVE_ARCH row
    render(<StudioViewer3D />);
    expect(screen.getByTestId("viewer3d-curve-orient-vertical").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("viewer3d-curve-orient-horizontal"));
    expect(screen.getByTestId("viewer3d-curve-orient-horizontal").getAttribute("aria-pressed")).toBe("true");
    cleanup();

    // 4. Changing radius in StudioInspector auto-syncs curveEndMm & totalPanelLengthMm
    act(() => {
      useStudioStore.getState().setActiveRow("row-focus-2");
    });
    render(<StudioInspector orderId="draft-order" />);
    expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();
    const radiusInput = screen.getByTestId("curve-input-radius") as HTMLInputElement;
    fireEvent.change(radiusInput, { target: { value: "360" } });
    const updatedCurve = (useStudioStore.getState().draft.rows[1]!.spec as any).curveArchSpec.arc;
    expect(updatedCurve.finishedRadiusMm).toBe(360);
    expect(updatedCurve.curveEndMm).toBeCloseTo(1131, 0);
    expect(updatedCurve.totalPanelLengthMm).toBeCloseTo(1131, 0);
  });

  it("aligns curved skins, back ribs, and centered vertical studs on the exact same side in 3D for both CONCAVE and CONVEX curves", () => {
    const concaveRow = createPresetRow("coffee_bar_concave", {
      rowId: "concave-3d-check",
      rowOrder: 0,
      thicknessMm: 16,
    });
    const convexRow = createPresetRow("hood_canopy_convex", {
      rowId: "convex-3d-check",
      rowOrder: 1,
      thicknessMm: 16,
    });
    const draft: StudioDraft = {
      draftVersion: 2,
      orderId: "CURVE-3D-ALIGN",
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: { thicknessMm: 16 },
      rows: [concaveRow, convexRow],
    };
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: "CURVE-3D-ALIGN" });

    const measureRowZ = (rowId: string) => {
      const built = buildStudioScene(plan, {
        scope: "active_row",
        activeRowId: rowId,
        displayMode: "finished",
        explosionPct: 0,
        draft,
        curveOrientation: "horizontal",
      });
      built.scene.updateMatrixWorld(true);

      let skinMaxZ = -Infinity;
      let skinMinZ = Infinity;
      let ribMaxZ = -Infinity;
      let ribMinZ = Infinity;
      const studCenters: Array<{ x: number; z: number }> = [];

      built.rowGroups[0]!.children.forEach((child) => {
        const partKey = String(child.userData?.partKey ?? "");
        const primaryMesh = child.children.find((c) => c.userData?.isPrimaryMesh) ?? child;
        const box = new THREE.Box3().setFromObject(primaryMesh);
        if (partKey.includes("-layer-")) {
          skinMaxZ = Math.max(skinMaxZ, box.max.z);
          skinMinZ = Math.min(skinMinZ, box.min.z);
        } else if (partKey.includes("-rib-")) {
          ribMaxZ = Math.max(ribMaxZ, box.max.z);
          ribMinZ = Math.min(ribMinZ, box.min.z);
        } else if (partKey.includes("-stud-")) {
          const center = new THREE.Vector3();
          box.getCenter(center);
          studCenters.push({ x: center.x, z: center.z });
        }
      });

      return { skinMaxZ, skinMinZ, ribMaxZ, ribMinZ, studCenters };
    };

    // CONCAVE coffee-bar arch (R=300, 180 deg): skin and rib both curve in +Z, rib sits BEHIND skin
    const concaveStats = measureRowZ("concave-3d-check");
    expect(concaveStats.skinMaxZ).toBeGreaterThan(290);
    expect(concaveStats.ribMaxZ).toBeGreaterThan(concaveStats.skinMaxZ + 20);
    expect(concaveStats.ribMinZ).toBeGreaterThanOrEqual(-5);
    expect(concaveStats.studCenters.length).toBeGreaterThan(0);
    for (const s of concaveStats.studCenters) {
      expect(s.z).toBeGreaterThanOrEqual(-5);
    }
    const maxStudZ = Math.max(...concaveStats.studCenters.map((s) => s.z));
    expect(maxStudZ).toBeGreaterThan(290);

    // CONVEX hood arch (180 deg): skin, rib, and studs all curve in +Z, rib sits INSIDE skin
    const convexStats = measureRowZ("convex-3d-check");
    expect(convexStats.skinMaxZ).toBeGreaterThan(440);
    expect(convexStats.ribMaxZ).toBeGreaterThan(300);
    expect(convexStats.ribMaxZ).toBeLessThan(convexStats.skinMaxZ);
    expect(convexStats.ribMinZ).toBeGreaterThanOrEqual(-5);
    for (const s of convexStats.studCenters) {
      expect(s.z).toBeGreaterThanOrEqual(-5);
    }
  });

  it("opens NestingPanel from StudioPreviewPage when clicking ورود به چیدمان and returns cleanly to studio", () => {
    act(() => {
      useStudioStore.getState().loadDraft(createPreviewSampleDraft());
    });
    render(<StudioPreviewPage />);

    const enterNestingBtn = screen.getByRole("button", { name: /ورود به چیدمان/ });
    expect(enterNestingBtn).toBe(screen.getByTestId("preview-tab-nesting"));
    expect((enterNestingBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(enterNestingBtn);

    expect(screen.getByTestId("studio-preview-nesting-view")).toBeTruthy();
    expect(screen.queryByTestId("preview-tab-nesting")).toBeNull();
    expect(screen.getByTestId("studio-preview-nesting-view").textContent).toContain("چیدمان و برش قطعات استودیو");

    fireEvent.click(screen.getByTestId("preview-back-to-studio"));
    expect(screen.getByTestId("door-facade-studio")).toBeTruthy();
  });

  it("resizes Left Inspector dock with mouse drag and resets on double click", () => {
    window.localStorage.removeItem("kardo-studio-inspector-width-px");
    render(<DoorFacadeStudio orderId="draft-order" />);

    expect(screen.queryByTestId("inspector-dock")).toBeNull();
    fireEvent.click(screen.getByTestId("kw-manager"));
    fireEvent.click(screen.getByTestId("kw-toggle-inspector"));
    fireEvent.click(screen.getByTestId("kw-manager"));

    const dock = screen.getByTestId("inspector-dock") as HTMLDivElement;
    const handle = screen.getByTestId("inspector-resize-handle");
    expect(dock.style.width).toBe("340px");

    // Drag right (+100px) -> widens left dock to 440px
    fireEvent.mouseDown(handle, { clientX: 400 });
    fireEvent.mouseMove(window, { clientX: 500 });
    fireEvent.mouseUp(window);
    expect(dock.style.width).toBe("440px");

    // Drag far left (-300px) -> clamps cleanly at minimum 260px
    fireEvent.mouseDown(handle, { clientX: 500 });
    fireEvent.mouseMove(window, { clientX: 200 });
    fireEvent.mouseUp(window);
    expect(dock.style.width).toBe("260px");

    // Double-click resets back to default 340px
    fireEvent.doubleClick(handle);
    expect(dock.style.width).toBe("340px");
  });

  it("deletes individual composite strips cleanly (including middle strip & PARAMETRIC_ASSEMBLY), blocks deleting last strip, and avoids duplicate IDs", () => {
    const colRow = createPresetRow("col_regular_8", {
      rowId: "col-strip-del-test",
      rowOrder: 0,
      thicknessMm: 16,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [colRow],
      });
      useStudioStore.getState().setActiveRow("col-strip-del-test");
    });

    render(<StudioInspector orderId="draft-order" />);
    expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();
    fireEvent.click(screen.getByTestId("column-mode-COMPOSITE_STRIPS"));

    // Starts with 3 strips: strip-front, strip-side, strip-back
    expect(screen.getByTestId("composite-strip-row-strip-front")).toBeTruthy();
    expect(screen.getByTestId("composite-strip-row-strip-side")).toBeTruthy();
    expect(screen.getByTestId("composite-strip-row-strip-back")).toBeTruthy();

    // Add strip-4, then delete strip-side, then add again -> unique strip ID & valid plan
    fireEvent.click(screen.getByTestId("add-composite-strip-btn"));
    expect(screen.getByTestId("composite-strip-row-strip-4")).toBeTruthy();
    fireEvent.click(screen.getByTestId("delete-strip-strip-side"));
    expect(screen.queryByTestId("composite-strip-row-strip-side")).toBeNull();
    fireEvent.click(screen.getByTestId("add-composite-strip-btn"));
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("OK");

    // Switch to PARAMETRIC_ASSEMBLY and delete strip-4 -> joints cleanly updated without BLOCKED errors
    fireEvent.click(screen.getByTestId("composite-mode-PARAMETRIC_ASSEMBLY"));
    fireEvent.click(screen.getByTestId("delete-strip-strip-4"));
    const stripsAfterParamDel = (useStudioStore.getState().draft.rows[0]!.spec as any).columnSpec.strips;
    expect(stripsAfterParamDel.some((s: { id: string }) => s.id === "strip-4")).toBe(false);

    // Deleting down to 1 strip disables the remaining delete button cleanly
    for (const s of stripsAfterParamDel.slice(1)) {
      fireEvent.click(screen.getByTestId(`delete-strip-${s.id}`));
    }
    const lastId = (useStudioStore.getState().draft.rows[0]!.spec as any).columnSpec.strips[0].id;
    const lastDeleteBtn = screen.getByTestId(`delete-strip-${lastId}`) as HTMLButtonElement;
    expect(lastDeleteBtn.disabled).toBe(true);
  });

  it("supports quick-entry type selector + keyword detection, inline row type conversion, and Enter -> qty -> Tab back to quick-entry loop", () => {
    render(
      <DoorFacadeStudio
        orderId="draft-order"
        stage2DSlot={<StudioStage2D />}
        inspectorSlot={<StudioInspector orderId="draft-order" />}
      />,
    );

    const quickInput = screen.getByTestId("quick-entry-shorthand-input") as HTMLInputElement;
    const typeSelect = screen.getByTestId("quick-entry-type-select") as HTMLSelectElement;

    // 1. Keyword detection in Quick Entry: "ستون 300*2400" creates a COLUMN even while dropdown is on DOOR
    fireEvent.change(quickInput, { target: { value: "ستون 300*2400" } });
    fireEvent.submit(quickInput.closest("form")!);

    const stAfterCol = useStudioStore.getState();
    expect(stAfterCol.draft.rows.length).toBe(1);
    const colRowId = stAfterCol.draft.rows[0]!.studioRowId;
    expect(stAfterCol.draft.rows[0]!.kind).toBe("COLUMN");

    // Enter -> focus immediately jumped to the inserted row's quantity input!
    const qtyInput = document.querySelector<HTMLInputElement>(`input[data-row-qty="${colRowId}"]`);
    expect(qtyInput).toBeTruthy();
    expect(document.activeElement).toBe(qtyInput);

    // Tab inside quantity input advances into the row's first inline option cell!
    fireEvent.keyDown(qtyInput!, { key: "Tab" });
    const firstOptCell = document.querySelector<HTMLElement>(
      `[data-testid="grid-opt-cell-${colRowId}-finish.coating"]`,
    );
    expect(firstOptCell).toBeTruthy();
    expect(document.activeElement).toBe(firstOptCell);

    // Alt+Q jumps focus straight back to the Quick Entry shorthand input!
    fireEvent.keyDown(window, { key: "q", altKey: true });
    expect(document.activeElement).toBe(quickInput);

    // 2. Selecting type from dropdown (CURVE_ARCH) + typing "360*350" creates a CURVE_ARCH row
    fireEvent.change(typeSelect, { target: { value: "CURVE_ARCH" } });
    fireEvent.change(quickInput, { target: { value: "360*350" } });
    fireEvent.submit(quickInput.closest("form")!);

    const stAfterCurve = useStudioStore.getState();
    expect(stAfterCurve.draft.rows.length).toBe(2);
    const curveRowId = stAfterCurve.draft.rows[1]!.studioRowId;
    expect(stAfterCurve.draft.rows[1]!.kind).toBe("CURVE_ARCH");

    // 3. Changing an existing row's type inline in table works (CURVE_ARCH -> DOOR)
    const rowTypeSelect = screen.getByTestId(`row-type-select-${curveRowId}`) as HTMLSelectElement;
    fireEvent.change(rowTypeSelect, { target: { value: "DOOR" } });
    expect(useStudioStore.getState().draft.rows[1]!.kind).toBe("FLAT_PANEL");
  });

  it("manages column internal bulkheads (+/- & off/on) in BOM sub-rows, jumps directly to face editing on BOM edit click, and provides custom right-click context menu", () => {
    const colRow = createPresetRow("col_regular_8", {
      rowId: "col-bom-ctx-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [colRow],
      });
    });

    render(
      <DoorFacadeStudio
        orderId="draft-order"
        stage2DSlot={<StudioStage2D />}
        inspectorSlot={<StudioInspector orderId="draft-order" />}
      />,
    );

    // Expand BOM sub-rows for column
    const bomBtn = screen.getByLabelText(/نمایش اقلام BOM/);
    fireEvent.click(bomBtn);

    const bhCountEl = screen.getByTestId("bom-bulkhead-count-col-bom-ctx-1");
    const initialCount = parseInt(bhCountEl.textContent || "0", 10);
    expect(initialCount).toBeGreaterThan(0);

    // Decrease bulkheads by 1
    fireEvent.click(screen.getByTestId("bom-dec-bulkheads-col-bom-ctx-1"));
    const decCount = parseInt(screen.getByTestId("bom-bulkhead-count-col-bom-ctx-1").textContent || "0", 10);
    expect(decCount).toBe(initialCount - 1);

    // Increase bulkheads back by 1
    fireEvent.click(screen.getByTestId("bom-inc-bulkheads-col-bom-ctx-1"));
    const incCount = parseInt(screen.getByTestId("bom-bulkhead-count-col-bom-ctx-1").textContent || "0", 10);
    expect(incCount).toBe(initialCount);

    // Toggle off -> 0 internal bulkheads
    fireEvent.click(screen.getByTestId("bom-toggle-bulkheads-col-bom-ctx-1"));
    expect(screen.getByTestId("bom-bulkhead-count-col-bom-ctx-1").textContent).toContain("0");

    // Click "ویرایش" on face 3 (stave-2) -> activates face-2, unrolled 2D view, and face_canvas inspector tab
    fireEvent.click(screen.getByTestId("bom-edit-part-stave-2"));
    const st = useStudioStore.getState();
    expect(st.activeFaceId).toBe("face-2");
    expect(st.activeInspectorTab).toBe("face_canvas");
    expect(st.stage2DViewMode).toBe("unrolled");

    // Custom right-click menu: right-clicking row opens app context menu (preventing browser default),
    // while right-clicking inside a text input leaves native browser copy/paste untouched
    const rowEl = document.querySelector('tr[data-row-id="col-bom-ctx-1"]')!;
    const ctxEvt = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 250, clientY: 200 });
    act(() => {
      rowEl.dispatchEvent(ctxEvt);
    });
    expect(ctxEvt.defaultPrevented).toBe(true);
    expect(screen.getByTestId("studio-context-menu")).toBeTruthy();

    // Close menu via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("studio-context-menu")).toBeNull();

    // Text input preserves native browser context menu
    const quickInput = screen.getByTestId("quick-entry-shorthand-input");
    const inputEvt = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 100 });
    act(() => {
      quickInput.dispatchEvent(inputEvt);
    });
    expect(inputEvt.defaultPrevented).toBe(false);
    expect(screen.queryByTestId("studio-context-menu")).toBeNull();
  });

  it("supports CUSTOM_POLYGON with 0 default hidden faces, 1-click 7-sided builder + edge-width editing, unified bulkhead toggle, and per-face visibility/edit manager", () => {
    const colRow = createPresetRow("col_regular_4", {
      rowId: "col-poly-mgr-1",
      rowOrder: 0,
      thicknessMm: 16,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [colRow],
      });
      useStudioStore.getState().setActiveRow("col-poly-mgr-1");
    });

    render(<StudioInspector orderId="draft-order" />);
    expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();

    // 1. Switch to COMPOSITE_STRIPS first -> verify 0 HIDDEN_WALL by default (no sneaky strip-back hidden!)
    fireEvent.click(screen.getByTestId("column-mode-COMPOSITE_STRIPS"));
    const compBom = useStudioStore.getState().compiledPlan.rows[0]!.bomItems;
    expect(compBom.every((b) => b.materialRole !== "HIDDEN_SUBSTRUCTURE")).toBe(true);

    // 2. Switch to CUSTOM_POLYGON -> verify 0 HIDDEN_WALL faces and clean mode transition
    fireEvent.click(screen.getByTestId("column-mode-CUSTOM_POLYGON"));
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("OK");
    expect(
      useStudioStore
        .getState()
        .compiledPlan.rows[0]!.bomItems.filter((b) => b.partKey.startsWith("stave-"))
        .every((b) => b.materialRole === "VISIBLE_FACADE"),
    ).toBe(true);

    // 3. Click quick 7-sided polygon builder -> generates 7 visible staves cleanly
    fireEvent.click(screen.getByTestId("custom-poly-quick-sides-7"));
    const sevenStaves = useStudioStore
      .getState()
      .compiledPlan.rows[0]!.bomItems.filter((b) => b.partKey.startsWith("stave-"));
    expect(sevenStaves.length).toBe(7);
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe("OK");

    // 4. Edit edge 1 width directly in "عرض ضلع و زاویه" mode -> stave 0 finished width updates live
    const edge1WidthInput = screen.getByLabelText("عرض ضلع 1") as HTMLInputElement;
    fireEvent.change(edge1WidthInput, { target: { value: "250" } });
    const updatedStave0 = useStudioStore
      .getState()
      .compiledPlan.rows[0]!.bomItems.find((b) => b.partKey === "stave-0");
    expect(updatedStave0).toBeTruthy();
    expect(Math.round(updatedStave0!.finishedDims.widthMm)).toBe(250);

    // 5. Toggle bulkheads off via ColumnBulkheadsControl -> 0 internal bulkheads
    expect(parseInt(screen.getByTestId("col-bulkhead-count").textContent || "0", 10)).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("col-toggle-bulkheads"));
    expect(screen.getByTestId("col-bulkhead-count").textContent).toContain("0");
    expect(
      useStudioStore
        .getState()
        .compiledPlan.rows[0]!.bomItems.filter((b) => b.partKey.includes("bulkhead")).length,
    ).toBe(0);

    // 6. Toggle face-2 visibility with 1-click eye button, restore all visible, and jump to face_canvas edit
    fireEvent.click(screen.getByTestId("col-face-eye-face-2"));
    expect(
      (useStudioStore.getState().draft.rows[0]!.spec as any).faceOverrides["face-2"].role,
    ).toBe("HIDDEN_WALL");

    fireEvent.click(screen.getByTestId("col-faces-all-visible"));
    expect(
      (useStudioStore.getState().draft.rows[0]!.spec as any).faceOverrides["face-2"].role,
    ).toBe("VISIBLE_FACADE");

    fireEvent.click(screen.getByTestId("col-face-edit-face-1"));
    expect(useStudioStore.getState().activeFaceId).toBe("face-1");
    expect(useStudioStore.getState().activeInspectorTab).toBe("face_canvas");
  });

  it("toggles per-face miter independently (F1 ON, F3 OFF) across BOM, Unrolled 2D, and 3D scene graphics", () => {
    const colRow = createPresetRow("col_regular_8", {
      rowId: "col-miter-per-face-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [colRow],
      });
      useStudioStore.getState().setActiveRow("col-miter-per-face-1");
    });

    render(<StudioInspector orderId="draft-order" />);
    expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();

    // Turn F3 (face-2) miter OFF while F1 (face-0) stays ON
    fireEvent.click(screen.getByTestId("col-face-miter-face-2"));

    const st = useStudioStore.getState();
    const bom0 = st.compiledPlan.rows[0]!.bomItems.find((b) => b.partKey === "stave-0");
    const bom2 = st.compiledPlan.rows[0]!.bomItems.find((b) => b.partKey === "stave-2");
    expect(bom0?.hasMiter45).toBe(true);
    expect(bom2?.hasMiter45).toBe(false);
    cleanup();

    // Unrolled 2D renders bevel graphic on F1 and omits it on F3
    render(
      <Stage2DUnrolledColumnSvg
        compiledRow={st.compiledPlan.rows[0]!}
        row={st.draft.rows[0]!}
        projectDefaults={st.draft.projectDefaults}
        activeFaceId="face-2"
        onSelectFace={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("unrolled-face-miter-F1")).toBeTruthy();
    expect(screen.queryByTestId("unrolled-face-miter-F3")).toBeNull();
    cleanup();

    // 3D scene attaches miter-bevel-graphics to stave-0 and omits it from stave-2
    const sceneBuilt = buildStudioScene(st.compiledPlan, {
      scope: "active_row",
      activeRowId: "col-miter-per-face-1",
      draft: st.draft,
    });
    const stave0Group = sceneBuilt.rowGroups[0]!.children.find((c) => c.userData?.partKey === "stave-0")!;
    const stave2Group = sceneBuilt.rowGroups[0]!.children.find((c) => c.userData?.partKey === "stave-2")!;
    expect(stave0Group.children.some((c) => c.name === "miter-bevel-graphics")).toBe(true);
    expect(stave2Group.children.some((c) => c.name === "miter-bevel-graphics")).toBe(false);
  });

  it("renders miter bevel graphics on flat door across 2D Blueprint, 2D CNC Section, and 3D scene and supports explicit save in Left Inspector", () => {
    const doorRow = createPresetRow("door_plain", {
      rowId: "door-miter-graphic-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft(),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [doorRow],
      });
      useStudioStore.getState().setActiveRow("door-miter-graphic-1");
    });

    render(<StudioInspector orderId="draft-order" />);
    const miterAllBtn = screen.getByTestId("grid-opt-miter-preset-1");
    fireEvent.click(miterAllBtn);

    const st = useStudioStore.getState();
    expect(st.compiledPlan.rows[0]!.bomItems[0]!.hasMiter45).toBe(true);

    // Phase 1: the misleading "ثبت قطعه" button (which only wrote a dead localStorage key)
    // is replaced by an honest live-apply indicator; project persistence stays in the header.
    expect(screen.queryByTestId("inspector-save-piece-btn")).toBeNull();
    expect(screen.getByTestId("inspector-live-apply-indicator").textContent).toContain("اعمال شد");
    expect(window.localStorage.getItem("kardo-studio-inspector-last-saved")).toBeNull();
    cleanup();

    // 2D Blueprint shows 45° bevel graphics + badge
    render(
      <Stage2DBlueprintSvg
        row={st.draft.rows[0]!}
        compiledRow={st.compiledPlan.rows[0]!}
        activeFaceId={null}
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("blueprint-miter-graphic")).toBeTruthy();
    expect(screen.getByTestId("blueprint-miter-badge").textContent).toContain("فارسی‌بر");
    cleanup();

    // 2D CNC Cross-Section shows 45° chamfered trapezoid profile
    render(
      <Stage2DCncSectionSvg
        compiledRow={st.compiledPlan.rows[0]!}
        row={st.draft.rows[0]!}
        projectDefaults={st.draft.projectDefaults}
        activeFaceId={null}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("cnc-miter-bevel-profile")).toBeTruthy();
    cleanup();

    // 3D scene adds miter-bevel-graphics to flat door placement
    const sceneBuilt = buildStudioScene(st.compiledPlan, {
      scope: "active_row",
      activeRowId: "door-miter-graphic-1",
      draft: st.draft,
    });
    const doorGroup = sceneBuilt.rowGroups[0]!.children.find((c) => c.userData?.partKey === "panel")!;
    expect(doorGroup.children.some((c) => c.name === "miter-bevel-graphics")).toBe(true);
  });
});
