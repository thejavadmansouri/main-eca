import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import * as THREE from "three";
import { buildKardoSampleRow, type ParametricAssemblySpec } from "@warehouse-os/wood-engine";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { StudioOutliner } from "../StudioOutliner";
import { ROW_ISOLATION_PART_KEY } from "../scene-part-labels";
import { applySceneDisplayMode, buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(() => Promise.resolve({ templates: [] })),
}));

const DOOR = "p3-door";
const COL = "p3-col";
const ASM = "p3-ks10";

function loadDraft() {
  const door = createPresetRow("door_plain", { rowId: DOOR, rowOrder: 0, thicknessMm: 18 });
  const col = createPresetRow("coffee_bar_concave", { rowId: COL, rowOrder: 1, thicknessMm: 18 });
  const asm = buildKardoSampleRow("KS10", ASM);
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("phase3-order"),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [{ ...door, label: "درب ساده" }, { ...col, label: "ستون کافی‌بار" }, { ...asm, rowOrder: 2 }],
    });
    useStudioStore.getState().setActiveRow(DOOR);
  });
}

const st = () => useStudioStore.getState();
const row = (id: string) => st().draft.rows.find((r) => r.studioRowId === id)!;
const asmSpec = () => row(ASM).spec as unknown as ParametricAssemblySpec;

describe("Phase 3 — project outliner", () => {
  beforeEach(() => loadDraft());
  afterEach(() => cleanup());

  it("lists every row with eye and lock, and row eye/lock write to the shared store", () => {
    render(<StudioOutliner />);
    for (const id of [DOOR, COL, ASM]) {
      expect(screen.getByTestId(`outliner-row-${id}`)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId(`outliner-row-eye-${COL}`));
    expect(row(COL).hiddenInScene).toBe(true);
    expect(screen.getByTestId(`outliner-row-${COL}`).getAttribute("data-hidden")).toBe("true");
    fireEvent.click(screen.getByTestId(`outliner-row-lock-${DOOR}`));
    expect(row(DOOR).locked).toBe(true);
  });

  it("selection is two-way: outliner click sets the active row, and external selection highlights it", () => {
    render(<StudioOutliner />);
    fireEvent.click(screen.getByTestId(`outliner-row-select-${COL}`));
    expect(st().activeRowId).toBe(COL);
    expect(st().selectedRowIds).toEqual([COL]);
    expect(screen.getByTestId(`outliner-row-${COL}`).getAttribute("data-active")).toBe("true");

    act(() => st().setActiveRow(ASM));
    expect(screen.getByTestId(`outliner-row-${ASM}`).getAttribute("data-active")).toBe("true");
    expect(screen.getByTestId(`outliner-row-${COL}`).getAttribute("data-active")).toBe("false");
    // Active row auto-expands to reveal its layers/parts.
    expect(screen.getByTestId(`outliner-row-${ASM}`).getAttribute("aria-expanded")).toBe("true");
  });

  it("parametric parts are grouped by layer with part eye, part lock, and layer eye", () => {
    act(() => st().setActiveRow(ASM));
    render(<StudioOutliner />);
    const part = asmSpec().parts[0]!;
    const layerId = part.layerId ?? "layer-structure";
    expect(screen.getByTestId(`outliner-layer-${ASM}-${layerId}`)).toBeTruthy();

    fireEvent.click(screen.getByTestId(`outliner-part-eye-${ASM}-${part.partId}`));
    expect(asmSpec().parts[0]!.visibilityFlags?.hiddenInScene).toBe(true);

    fireEvent.click(screen.getByTestId(`outliner-part-lock-${ASM}-${part.partId}`));
    expect(asmSpec().parts[0]!.locked).toBe(true);

    // Clicking the part selects it as the active face (shared with 2D/3D).
    const partRow = screen.getByTestId(`outliner-part-${ASM}-${part.partId}`);
    fireEvent.click(within(partRow).getByTitle(part.label || part.partId));
    expect(st().activeFaceId).toBe(`part:${part.partId}:FRONT`);
    expect(partRow.getAttribute("aria-selected")).toBe("true");

    // Layer eye hides every part on that layer and can be restored.
    fireEvent.click(screen.getByTestId(`outliner-layer-eye-${ASM}-${layerId}`));
    const layers = asmSpec().layers ?? [];
    expect(layers.find((l) => l.layerId === layerId)?.visible).toBe(false);
    fireEvent.click(screen.getByTestId(`outliner-layer-eye-${ASM}-${layerId}`));
    expect((asmSpec().layers ?? []).find((l) => l.layerId === layerId)?.visible).toBe(true);
    expect(
      asmSpec().parts.filter((p) => p.layerId === layerId).some((p) => p.visibilityFlags?.hiddenInScene),
    ).toBe(false);
  });

  it("non-parametric rows list their 3D parts and the part eye uses hiddenPartKeys", () => {
    act(() => st().setActiveRow(COL));
    render(<StudioOutliner />);
    const colPlacement = st()
      .compiledPlan.rows.find((r) => r.studioRowId === COL)!
      .placements3D.find((p) => p.partKind === "COMPONENT")!;
    expect(colPlacement).toBeDefined();
    fireEvent.click(screen.getByTestId(`outliner-part-eye-${COL}-${colPlacement.partKey}`));
    expect(row(COL).hiddenPartKeys).toContain(colPlacement.partKey);
  });

  it("search filters rows and parts; empty search result shows a message", () => {
    render(<StudioOutliner />);
    fireEvent.change(screen.getByTestId("outliner-search"), { target: { value: "کافی" } });
    expect(screen.getByTestId(`outliner-row-${COL}`)).toBeTruthy();
    expect(screen.queryByTestId(`outliner-row-${DOOR}`)).toBeNull();
    fireEvent.change(screen.getByTestId("outliner-search"), { target: { value: "zzzz-nothing" } });
    expect(screen.getByTestId("outliner-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("outliner-search-clear"));
    expect(screen.getByTestId(`outliner-row-${DOOR}`)).toBeTruthy();
  });

  it("isolate keeps only the selected row in 3D; show-all restores everything", () => {
    act(() => st().setActiveRow(COL));
    render(<StudioOutliner />);
    fireEvent.click(screen.getByTestId("outliner-isolate"));
    expect(st().sceneIsolation).toEqual({ rowId: COL, partKey: ROW_ISOLATION_PART_KEY });

    const built = buildStudioScene(st().compiledPlan, { draft: st().draft, scope: "whole_order" });
    applySceneDisplayMode(built.rootGroup, "finished", 0, {
      isolatedPartKey: ROW_ISOLATION_PART_KEY,
      isolatedRowId: COL,
    });
    let visibleOther = 0;
    let visibleCol = 0;
    built.rootGroup.traverse((obj: THREE.Object3D) => {
      const ud = obj.userData;
      if (ud?.partKind !== "COMPONENT" || typeof ud.partKey !== "string") return;
      if (!obj.visible) return;
      if (ud.studioRowId === COL) visibleCol += 1;
      else visibleOther += 1;
    });
    expect(visibleCol).toBeGreaterThan(0);
    expect(visibleOther).toBe(0);
    disposeThreeHierarchy(built.scene);

    fireEvent.click(screen.getByTestId("outliner-isolate"));
    expect(st().sceneIsolation).toBeNull();

    fireEvent.click(screen.getByTestId(`outliner-row-eye-${DOOR}`));
    fireEvent.click(screen.getByTestId("outliner-show-all"));
    expect(row(DOOR).hiddenInScene).toBeUndefined();
  });

  it("bottom drawer no longer has a layers tab; layer manager lives inside the outliner", () => {
    render(<StudioCommandGrid />);
    expect(screen.queryByTestId("bottom-tab-layers_tree")).toBeNull();
    cleanup();
    render(<StudioOutliner />);
    expect(screen.queryByTestId("design-layers-panel")).toBeNull();
    fireEvent.click(screen.getByTestId("outliner-advanced-layers-toggle"));
    expect(screen.getByTestId("design-layers-panel")).toBeTruthy();
  });

  it("the studio dock shows the outliner above the properties and can collapse it", () => {
    act(() => st().setInspectorOpen(true));
    render(<DoorFacadeStudio orderId="phase3-order" />);
    const dock = screen.getByTestId("inspector-dock");
    expect(within(dock).getByTestId("studio-outliner")).toBeTruthy();
    fireEvent.click(screen.getByTestId("outliner-collapse-btn"));
    expect(screen.queryByTestId("studio-outliner")).toBeNull();
    fireEvent.click(screen.getByTestId("outliner-expand-btn"));
    expect(screen.getByTestId("studio-outliner")).toBeTruthy();
  });
});
