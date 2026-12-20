import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as THREE from "three";
import {
  buildKardoSampleRow,
  createDefaultDesignLayers,
  type ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { StudioInspector } from "../StudioInspector";
import { StudioOutliner } from "../StudioOutliner";
import { applySceneDisplayMode, buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";
import { ROW_ISOLATION_PART_KEY } from "../scene-part-labels";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn((url: string) => {
    if (url.includes("/revisions")) return Promise.resolve([]);
    return Promise.resolve({ templates: [] });
  }),
}));

const DOOR = "p4-door";
const COL = "p4-col";
const ASM = "p4-ks10";
const COMP = "p4-comp";

function loadMixedDraft() {
  const door = createPresetRow("door_plain", { rowId: DOOR, rowOrder: 0, thicknessMm: 18 });
  const col = createPresetRow("col_regular_8", { rowId: COL, rowOrder: 1, thicknessMm: 18 });
  const asm = buildKardoSampleRow("KS10", ASM);
  const comp = createPresetRow("coffee_bar_project_classic", { rowId: COMP, rowOrder: 3, thicknessMm: 18 });

  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("phase4-order"),
      workshopStandards: createKardoWorkshopStandards(),
      layers: createDefaultDesignLayers(),
      rows: [
        { ...door, layerId: "layer-facade" },
        col,
        { ...asm, rowOrder: 2 },
        comp,
      ],
    });
    useStudioStore.getState().setActiveRow(DOOR);
  });
}

const st = () => useStudioStore.getState();
const row = (id: string) => st().draft.rows.find((r) => r.studioRowId === id)!;
const asmSpec = () => row(ASM).spec as unknown as ParametricAssemblySpec;

describe("Phase 4 — bug fixes + tabless context inspector & fixed DFM bar", () => {
  beforeEach(() => loadMixedDraft());
  afterEach(() => cleanup());

  describe("Part 1 — Phase 2/3 bug-fix regressions", () => {
    it("unhides a layer-hidden non-parametric row via store, outliner, and reflects state in command grid", () => {
      act(() => {
        st().toggleDesignLayerVisible("layer-facade", false);
      });
      render(
        <>
          <StudioOutliner />
          <StudioCommandGrid />
        </>,
      );
      expect(screen.getByTestId(`outliner-row-${DOOR}`).getAttribute("data-hidden")).toBe("true");
      expect(screen.getByTestId(`row-eye-btn-${DOOR}`).getAttribute("aria-pressed")).toBe("true");

      // Clicking the outliner row eye must restore the row (and its layer visibility)
      fireEvent.click(screen.getByTestId(`outliner-row-eye-${DOOR}`));
      expect(screen.getByTestId(`outliner-row-${DOOR}`).getAttribute("data-hidden")).toBe("false");
      expect(screen.getByTestId(`row-eye-btn-${DOOR}`).getAttribute("aria-pressed")).toBe("false");
    });

    it("unhides a single parametric part inside a hidden layer without unhiding siblings", () => {
      const facadeParts = asmSpec().parts.filter((p) => (p.layerId ?? "layer-structure") === "layer-facade");
      // Fallback to whatever layer has >= 2 parts if needed
      const targetLayerId =
        facadeParts.length >= 2
          ? "layer-facade"
          : (asmSpec().parts[0]?.layerId ?? "layer-structure");
      const layerParts = asmSpec().parts.filter((p) => (p.layerId ?? "layer-structure") === targetLayerId);
      expect(layerParts.length).toBeGreaterThanOrEqual(2);

      act(() => {
        st().toggleDesignLayerVisible(targetLayerId, false, ASM);
      });
      const hiddenLayer = (asmSpec().layers ?? []).find((l) => l.layerId === targetLayerId);
      expect(hiddenLayer?.visible).toBe(false);

      const firstPart = layerParts[0]!;
      const secondPart = layerParts[1]!;

      act(() => {
        st().toggleScenePartHidden(ASM, firstPart.partKey ?? firstPart.partId, firstPart.partId);
      });

      const restoredLayer = (asmSpec().layers ?? []).find((l) => l.layerId === targetLayerId);
      expect(restoredLayer?.visible).toBe(true);
      const updatedFirst = asmSpec().parts.find((p) => p.partId === firstPart.partId)!;
      const updatedSecond = asmSpec().parts.find((p) => p.partId === secondPart.partId)!;
      expect(updatedFirst.visibilityFlags?.hiddenInScene).toBe(false);
      expect(updatedSecond.visibilityFlags?.hiddenInScene).toBe(true);
    });

    it("toggleDesignLayerVisible is a single undo step and works even when locked", () => {
      const layerId = asmSpec().parts[0]?.layerId ?? "layer-structure";
      act(() => {
        st().updateDesignLayerFlags(layerId, { locked: true }, ASM);
      });
      const undoBefore = st().undoStack.length;
      act(() => {
        st().toggleDesignLayerVisible(layerId, false, ASM);
      });
      expect(st().undoStack.length).toBe(undoBefore + 1);
      expect((asmSpec().layers ?? []).find((l) => l.layerId === layerId)?.visible).toBe(false);
      expect(
        asmSpec()
          .parts.filter((p) => (p.layerId ?? "layer-structure") === layerId)
          .every((p) => p.visibilityFlags?.hiddenInScene === true),
      ).toBe(true);

      act(() => {
        st().undo();
      });
      expect((asmSpec().layers ?? []).find((l) => l.layerId === layerId)?.visible).toBe(true);
    });

    it("setActiveRow clears stale activeFaceId on row change and keeps it when calling same row", () => {
      act(() => {
        st().setActiveRow(COL);
        st().setActiveFace("face-2");
      });
      expect(st().activeFaceId).toBe("face-2");

      // Re-selecting the same row preserves activeFaceId
      act(() => {
        st().setActiveRow(COL);
      });
      expect(st().activeFaceId).toBe("face-2");

      // Switching to another row clears stale activeFaceId
      act(() => {
        st().setActiveRow(DOOR);
      });
      expect(st().activeFaceId).toBeNull();
    });

    it("COMPOSITE_PROJECT synthesized sub-items respect hiddenPartKeys and row isolation in 3D", () => {
      const builtInitial = buildStudioScene(st().compiledPlan, {
        draft: st().draft,
        scope: "whole_order",
      });
      let initialCompAccessories = 0;
      let accessoryKey: string | null = null;
      builtInitial.rootGroup.traverse((obj: THREE.Object3D) => {
        if (
          obj.userData?.studioRowId === COMP &&
          obj.userData?.partKind === "COMPONENT" &&
          typeof obj.userData?.partKey === "string" &&
          obj.userData.partKey.startsWith("accessory-")
        ) {
          initialCompAccessories += 1;
          accessoryKey ??= obj.userData.partKey;
        }
      });
      disposeThreeHierarchy(builtInitial.scene);

      // Verify row isolation keeps synthesized sub-items visible and hides other rows
      const builtIso = buildStudioScene(st().compiledPlan, {
        draft: st().draft,
        scope: "whole_order",
      });
      applySceneDisplayMode(builtIso.rootGroup, "finished", 0, {
        isolatedPartKey: ROW_ISOLATION_PART_KEY,
        isolatedRowId: COMP,
      });
      let visibleOther = 0;
      let visibleComp = 0;
      builtIso.rootGroup.traverse((obj: THREE.Object3D) => {
        const ud = obj.userData;
        if (ud?.partKind !== "COMPONENT" || typeof ud.partKey !== "string") return;
        if (!obj.visible) return;
        if (ud.studioRowId === COMP) visibleComp += 1;
        else visibleOther += 1;
      });
      expect(visibleComp).toBeGreaterThan(0);
      expect(visibleOther).toBe(0);
      disposeThreeHierarchy(builtIso.scene);

      if (accessoryKey && initialCompAccessories > 0) {
        act(() => {
          st().toggleScenePartHidden(COMP, accessoryKey!);
        });
        const builtAfterHide = buildStudioScene(st().compiledPlan, {
          draft: st().draft,
          scope: "whole_order",
        });
        let remainingWithKey = 0;
        builtAfterHide.rootGroup.traverse((obj: THREE.Object3D) => {
          if (obj.userData?.studioRowId === COMP && obj.userData?.partKey === accessoryKey) {
            remainingWithKey += 1;
          }
        });
        expect(remainingWithKey).toBe(0);
        disposeThreeHierarchy(builtAfterHide.scene);
      }
    });
  });

  describe("Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar", () => {
    it("removes the 6-tab bar completely", () => {
      render(<StudioInspector orderId="phase4-order" />);
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(screen.queryByTestId("inspector-tab-options")).toBeNull();
      expect(screen.queryByTestId("inspector-tab-dfm_revisions")).toBeNull();
    });

    it("filters sections by active row kind and opens only context defaults", () => {
      render(<StudioInspector orderId="phase4-order" />);

      // FLAT_PANEL: options open, face_canvas closed, no column/parametric/joints sections
      expect(screen.getByTestId("inspector-section-body-options")).toBeTruthy();
      expect(screen.queryByTestId("inspector-section-body-face_canvas")).toBeNull();
      expect(screen.queryByTestId("inspector-section-column_curve")).toBeNull();
      expect(screen.queryByTestId("inspector-section-parametric_builder")).toBeNull();

      // Switch to COLUMN: column_curve open, face_canvas + options closed
      act(() => {
        st().setActiveRow(COL);
      });
      expect(screen.getByTestId("inspector-section-body-column_curve")).toBeTruthy();
      expect(screen.queryByTestId("inspector-section-body-options")).toBeNull();
      expect(screen.queryByTestId("inspector-section-body-face_canvas")).toBeNull();
      expect(screen.queryByTestId("inspector-section-parametric_builder")).toBeNull();

      // Switch to PARAMETRIC_ASSEMBLY: parametric_builder open, joints/face_canvas/options present
      act(() => {
        st().setActiveRow(ASM);
      });
      expect(screen.getByTestId("inspector-section-body-parametric_builder")).toBeTruthy();
      expect(screen.getByTestId("inspector-section-joints_constraints")).toBeTruthy();
      expect(screen.queryByTestId("inspector-section-body-joints_constraints")).toBeNull();
      expect(screen.queryByTestId("inspector-section-column_curve")).toBeNull();
    });

    it("toggles accordion sections independently with lazy mounting", () => {
      render(<StudioInspector orderId="phase4-order" />);
      expect(screen.queryByTestId("inspector-section-body-face_canvas")).toBeNull();

      fireEvent.click(screen.getByTestId("inspector-section-toggle-face_canvas"));
      expect(screen.getByTestId("inspector-section-body-face_canvas")).toBeTruthy();
      expect(screen.getByTestId("inspector-section-body-options")).toBeTruthy();

      fireEvent.click(screen.getByTestId("inspector-section-toggle-options"));
      expect(screen.queryByTestId("inspector-section-body-options")).toBeNull();
    });

    it("opens matching accordion or DFM drawer on external store jumps", () => {
      render(<StudioInspector orderId="phase4-order" />);
      expect(screen.queryByTestId("inspector-section-body-face_canvas")).toBeNull();

      act(() => {
        st().focusPartForEditing({ rowId: COL, faceId: "face-1", tab: "face_canvas" });
      });
      expect(screen.getByTestId("inspector-section-body-face_canvas")).toBeTruthy();
      expect(screen.getByTestId("inspector-active-part-badge").textContent).toContain("face-1");

      expect(screen.queryByTestId("inspector-dfm-drawer")).toBeNull();
      act(() => {
        st().setActiveInspectorTab("dfm_revisions");
      });
      expect(screen.getByTestId("inspector-dfm-drawer")).toBeTruthy();
    });

    it("shows fixed bottom DFM bar with accurate pills and toggles DFM drawer", () => {
      render(<StudioInspector orderId="phase4-order" />);
      expect(screen.getByTestId("inspector-dfm-bar-toggle")).toBeTruthy();
      expect(screen.queryByTestId("inspector-dfm-drawer")).toBeNull();

      // Open drawer
      fireEvent.click(screen.getByTestId("inspector-dfm-bar-toggle"));
      expect(screen.getByTestId("inspector-dfm-drawer")).toBeTruthy();
      expect(screen.getByTestId("workshop-standards-status")).toBeTruthy();

      // Close via drawer close button
      fireEvent.click(screen.getByTestId("inspector-dfm-drawer-close"));
      expect(screen.queryByTestId("inspector-dfm-drawer")).toBeNull();
    });

    it("shows quick unlock button in header when active row is locked and unlocks on click", () => {
      render(<StudioInspector orderId="phase4-order" />);
      expect(screen.queryByTestId("inspector-unlock-row-btn")).toBeNull();

      act(() => {
        st().setRowLocked(DOOR, true);
      });
      const unlockBtn = screen.getByTestId("inspector-unlock-row-btn");
      expect(unlockBtn).toBeTruthy();

      fireEvent.click(unlockBtn);
      expect(row(DOOR).locked).toBeUndefined();
      expect(screen.queryByTestId("inspector-unlock-row-btn")).toBeNull();
    });
  });
});
