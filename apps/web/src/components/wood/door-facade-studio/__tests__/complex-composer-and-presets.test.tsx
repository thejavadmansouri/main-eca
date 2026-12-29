import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  buildParametricFurnitureAssembly,
  compileStudioDraftToOrderPlan,
  createBlankFurnitureAssembly,
  type ParametricAssemblySpec,
  type StudioCompositeProjectSpec,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import { InspectorCompositeProjectTab } from "../InspectorCompositeProjectTab";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { InspectorParametricAssemblyTab } from "../InspectorParametricAssemblyTab";
import {
  createKardoWorkshopStandards,
  createPresetRow,
  STUDIO_PRESETS,
} from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
}));

const NEW_PRESET_IDS = [
  "island_capsule_fluted",
  "island_l_waterfall_dual",
  "coffee_bar_master_arch",
  "cab_base_gola",
  "cab_sink_pvc",
  "cab_wall_lift",
  "cab_tall_oven_tower",
  "cab_corner_l",
  "cab_corner_45",
] as const;

function makeDraftWithRows(rows: StudioDraft["rows"]): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "COMPLEX-STUDIO-TEST",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "mdf_18_standard",
      materialType: "ام‌دی‌اف ۱۸ میلی‌متر استاندارد",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "EXPLICIT_ZERO" },
      edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows,
  };
}

describe("Complex Architectural Composer, Parametric UI & 9 Cabinet/Island Presets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
  });

  afterEach(() => {
    cleanup();
  });

  it("compiles all 9 new island/coffee-bar/cabinet presets with 0 BLOCKED issues and renders 3D scenes cleanly", () => {
    for (const id of NEW_PRESET_IDS) {
      const preset = STUDIO_PRESETS.find((p) => p.id === id);
      expect(preset, `Preset ${id} missing in STUDIO_PRESETS`).toBeDefined();

      const row = createPresetRow(id, {
        rowId: `row-${id}`,
        rowOrder: 0,
        thicknessMm: 18,
      });
      const draft = makeDraftWithRows([row]);
      const plan = compileStudioDraftToOrderPlan(draft, {
        orderId: `TEST-${id}`,
      });
      expect(
        plan.rows[0]?.dfmStatus,
        `Preset ${id} DFM failed: ${JSON.stringify(plan.rows[0]?.dfmIssues)}`,
      ).not.toBe("BLOCKED");
      expect((plan.rows[0]?.bomItems.length ?? 0) > 0).toBe(true);

      const built = buildStudioScene(plan, {
        draft,
        activeRowId: row.studioRowId,
        scope: "whole_order",
      });
      expect(built.scene.children.length).toBeGreaterThan(0);
      disposeThreeHierarchy(built.scene);
    }
  });

  it("M2 opens a blank assembly from the grid and toggles carcass boards independently", () => {
    const state = useStudioStore.getState;
    state().loadDraft(makeDraftWithRows([]));
    render(<><StudioCommandGrid /><InspectorParametricAssemblyTab /></>);
    fireEvent.click(screen.getByTestId("grid-add-blank-assembly-btn"));
    expect(state().activeInspectorTab).toBe("parametric_builder");
    const parts = () => (state().draft.rows[0]!.spec as unknown as ParametricAssemblySpec).parts;
    expect(parts()).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("سقف بدنه"));
    expect(parts().map(p => p.partId)).toEqual(["part-top"]);
    fireEvent.click(screen.getByLabelText("کف بدنه"));
    fireEvent.click(screen.getByLabelText("سقف بدنه"));
    expect(parts().map(p => p.partId)).toEqual(["part-bottom"]);
  });

  it("M2 edits independent copies from blank, keeps edges, blocks locked mutations and restores deleted parts", () => {
    const state = useStudioStore.getState;
    state().loadDraft(makeDraftWithRows([]));
    state().addRow({
      studioRowId: "blank", kind: "PARAMETRIC_ASSEMBLY", quantity: 2,
      spec: createBlankFurnitureAssembly() as unknown as Record<string, unknown>,
      options: { thicknessMm: { state: "VALUE", value: 18 } },
      partEdges: { L1: { edgeBandMm: { state: "EXPLICIT_ZERO" } } },
    });
    state().addRow(createPresetRow("cab_base_gola", { rowId: "other" }));
    const parent = state().mergeRowsIntoCompositeProject(["blank", "other"])!;
    const children = () => (state().draft.rows[0]!.spec as unknown as StudioCompositeProjectSpec).subItems;
    const assembly = (n = 0) => children()[n]!.spec as unknown as ParametricAssemblySpec;
    expect(new Set(children().map(s => s.subItemId)).size).toBe(3);
    expect(children()[1]!.options?.thicknessMm).toEqual({ state: "VALUE", value: 18 });
    expect(children()[1]!.partEdges?.L1?.edgeBandMm?.state).toBe("EXPLICIT_ZERO");
    const unit = children()[0]!.subItemId;
    state().setActiveSubItem(unit);
    const view = render(<InspectorCompositeProjectTab />);
    fireEvent.click(screen.getByTestId("parametric-add-custom-part-btn"));
    const part = assembly().parts[0]!;
    expect(part.partId).toMatch(/^part-custom-/);
    expect(assembly(1).parts).toHaveLength(0);
    fireEvent.click(screen.getByTestId("parametric-delete-custom-part-" + part.partId.slice("part-custom-".length)));
    expect(assembly().parts).toHaveLength(0);
    act(() => { state().undo(); });
    expect(assembly().parts[0]!.partId).toBe(part.partId);
    view.unmount();
    state().loadDraft(JSON.parse(JSON.stringify(state().draft)));
    expect(assembly().parts[0]!.partId).toBe(part.partId);
    state().updateCompositeSubItemSpec(parent, unit, sub => {
      (sub.spec as unknown as ParametricAssemblySpec).parts[0]!.locked = true;
      return sub;
    });
    state().updateCompositeSubItemSpec(parent, unit, sub => ({ ...sub, spec: { ...sub.spec, parts: [] } }));
    expect(assembly().parts[0]!.locked).toBe(true);
    state().updateRowsBulk([parent], { spec: { subItems: children().slice(1) } });
    expect(children()).toHaveLength(3);
    state().removeCompositeSubItem(parent, unit);
    expect(children()).toHaveLength(3);
    expect(state().lockBlockedMessage).toBeTruthy();
  });

  it("supports store composite sub-item CRUD, snap align, and multi-row merge into COMPOSITE_PROJECT", () => {
    const r1 = createPresetRow("cab_base_gola", { rowId: "r1", rowOrder: 0 });
    const r2 = createPresetRow("col_rect_filleted_r400_semi", { rowId: "r2", rowOrder: 1 });
    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([r1, r2]));
    });

    const mergedId = useStudioStore
      .getState()
      .mergeRowsIntoCompositeProject(["r1", "r2"], "مجموعه ادغام‌شده");
    expect(mergedId).toBeTruthy();

    let row = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === mergedId);
    expect(row?.kind).toBe("COMPOSITE_PROJECT");
    const spec0 = row?.spec as StudioCompositeProjectSpec;
    expect(spec0.subItems.length).toBe(2);

    const firstId = spec0.subItems[0]!.subItemId;
    const secondId = spec0.subItems[1]!.subItemId;

    act(() => {
      useStudioStore.getState().snapCompositeSubItem(mergedId!, secondId, firstId, "ATTACH_RIGHT");
      useStudioStore.getState().duplicateCompositeSubItem(mergedId!, secondId);
    });

    row = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === mergedId);
    const specAfterDup = row?.spec as StudioCompositeProjectSpec;
    expect(specAfterDup.subItems.length).toBe(3);

    const dupId = specAfterDup.subItems[2]!.subItemId;
    act(() => {
      useStudioStore.getState().removeCompositeSubItem(mergedId!, dupId);
    });
    row = useStudioStore.getState().draft.rows.find((r) => r.studioRowId === mergedId);
    expect((row?.spec as StudioCompositeProjectSpec).subItems.length).toBe(2);
  });

  it("renders InspectorCompositeProjectTab with add, duplicate, delete and snap controls", () => {
    const islandRow = createPresetRow("island_capsule_fluted", {
      rowId: "comp-ui-1",
      rowOrder: 0,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([islandRow]));
      useStudioStore.getState().setActiveRow("comp-ui-1");
    });

    render(<InspectorCompositeProjectTab />);
    expect(screen.getByTestId("composite-project-inspector")).toBeTruthy();
    expect(screen.getByTestId("composite-snap-panel")).toBeTruthy();

    fireEvent.click(screen.getByTestId("composite-add-subitem-btn"));
    const updated = useStudioStore.getState().draft.rows[0]!.spec as StudioCompositeProjectSpec;
    expect(updated.subItems.length).toBe(4);
  });

  it("exposes curved wall, countertop corner radius/cutouts/bar tier, double-sided zones, attachedTrims and customParts in InspectorParametricAssemblyTab", () => {
    const cfgInput = {
      subKind: "ISLAND" as const,
      totalLengthMm: 2200,
      totalDepthMm: 950,
      totalHeightMm: 900,
      plinthHeightMm: 100,
      materialId: "mdf_18_standard",
      leftWall: { kind: "CURVED" as const, thicknessMm: 18, radiusMm: 220, curveMethod: "5+3" as const, fluted: true },
      rightWall: { kind: "SINGLE_LAYER" as const, thicknessMm: 18, waterfall: true },
      countertop: {
        enabled: true,
        thicknessMm: 36,
        cornerRadiusMm: 50,
        barTier: { enabled: true, elevationAboveCounterMm: 150, depthMm: 320, thicknessMm: 36, side: "BACK" as const },
      },
      zones: [
        {
          id: "z-front-1",
          side: "FRONT" as const,
          kind: "CABINET" as const,
          widthMode: "FLEX" as const,
          front: "DOOR" as const,
          leafCount: 2,
          drawerCount: 0,
        },
      ],
    };
    const builtAsm = buildParametricFurnitureAssembly(cfgInput);
    const asmSpec: ParametricAssemblySpec = {
      ...builtAsm.spec,
      furnitureConfig: cfgInput as unknown as Record<string, unknown>,
    };

    const row = {
      studioRowId: "asm-ui-1",
      rowOrder: 0,
      label: "جزیره تست UI",
      quantity: 1,
      kind: "PARAMETRIC_ASSEMBLY" as const,
      spec: asmSpec as unknown as Record<string, unknown>,
    };

    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([row]));
      useStudioStore.getState().setActiveRow("asm-ui-1");
    });

    render(<InspectorParametricAssemblyTab />);
    expect(screen.getByTestId("inspector-parametric-builder")).toBeTruthy();
    expect(screen.getByTestId("parametric-leftWall-curvemethod")).toBeTruthy();
    expect(screen.getByTestId("parametric-countertop-corner-radius")).toBeTruthy();
    expect(screen.getByTestId("parametric-bar-tier-toggle")).toBeTruthy();
    expect(screen.getByTestId("parametric-zone-side-z-front-1")).toBeTruthy();
    expect(screen.getByTestId("parametric-attached-crown-toggle")).toBeTruthy();
    expect(screen.getByTestId("parametric-add-custom-part-btn")).toBeTruthy();

    fireEvent.click(screen.getByTestId("parametric-add-custom-part-btn"));
    const nextSpec = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const nextCfg = nextSpec.furnitureConfig as { customParts?: unknown[] } | undefined;
    expect(nextCfg?.customParts?.length).toBe(1);
  });
});
