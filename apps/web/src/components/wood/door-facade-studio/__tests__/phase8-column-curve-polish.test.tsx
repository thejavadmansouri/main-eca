import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  studioDraftSchema,
  type ColumnChainSpecInput,
  type CurveArchSpec,
  type StudioColumnRowSpec,
  type StudioCurveArchRowSpec,
  type StudioDraft,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { InspectorColumnCurveTab } from "../InspectorColumnCurveTab";
import { InspectorParametricAssemblyTab } from "../InspectorParametricAssemblyTab";
import { StudioColumnStavesTree } from "../StudioColumnStavesTree";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
}));

function makeDraftWithRows(rows: StudioRow[]): StudioDraft {
  return {
    ...createDefaultStudioDraft("phase8-order"),
    workshopStandards: createKardoWorkshopStandards(),
    rows,
  };
}

function roundTripReload(activeRowId: string, activeFaceId?: string | null) {
  const serialized = JSON.parse(JSON.stringify(useStudioStore.getState().draft));
  const parsed = studioDraftSchema.parse(serialized) as StudioDraft;
  act(() => {
    useStudioStore.getState().loadDraft(parsed);
    useStudioStore.getState().setActiveRow(activeRowId);
    if (activeFaceId !== undefined) {
      useStudioStore.getState().setActiveFace(activeFaceId);
    }
  });
}

describe("Phase 8 — Column & Curve Polish (axisOrientation, stave jointToPrev editor, curve rib/stud settings)", () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft("phase8-reset"));
  });

  afterEach(() => {
    cleanup();
  });

  it("moves axisOrientation to InspectorColumnCurveTab (STAVE_CHAIN only), updates 3D horizontal beam rotation & respects row lock, and removes it from InspectorParametricAssemblyTab", () => {
    const chainCol = createPresetRow("col_u_3stave", {
      rowId: "col-chain-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    const regularCol = createPresetRow("col_regular_4", {
      rowId: "col-reg-1",
      rowOrder: 1,
      thicknessMm: 18,
    });

    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([chainCol, regularCol]));
      useStudioStore.getState().setActiveRow("col-chain-1");
    });

    // Parametric tab no longer hijacks COLUMN rows for axisOrientation
    const { unmount: unmountParam } = render(<InspectorParametricAssemblyTab />);
    expect(screen.queryByTestId("inspector-column-beam-orientation")).toBeNull();
    expect(screen.getByTestId("inspector-parametric-empty")).toBeTruthy();
    unmountParam();

    // Column tab renders axisOrientation for STAVE_CHAIN
    const vertPlanPlacements =
      useStudioStore
        .getState()
        .compiledPlan.rows.find((r) => r.studioRowId === "col-chain-1")
        ?.placements3D.filter((p) => p.partKind === "COMPONENT") ?? [];
    expect(vertPlanPlacements.length).toBeGreaterThan(0);
    const vertFirstRot = { ...vertPlanPlacements[0]!.rotationRad };

    render(<InspectorColumnCurveTab />);
    expect(screen.getByTestId("inspector-column-beam-orientation")).toBeTruthy();
    fireEvent.click(screen.getByTestId("column-orientation-horizontal"));

    const colSpec = (
      useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec
    ).columnSpec as ColumnChainSpecInput;
    expect(colSpec.axisOrientation).toBe("HORIZONTAL");

    // Survives save/reload schema validation and changes 3D beam orientation
    roundTripReload("col-chain-1");
    const horizPlacements =
      useStudioStore
        .getState()
        .compiledPlan.rows.find((r) => r.studioRowId === "col-chain-1")
        ?.placements3D.filter((p) => p.partKind === "COMPONENT") ?? [];
    expect(horizPlacements[0]!.rotationRad).not.toEqual(vertFirstRot);
    expect(
      Math.abs(horizPlacements[0]!.rotationRad.x) +
        Math.abs(horizPlacements[0]!.rotationRad.z),
    ).toBeGreaterThan(0.5);

    // Locked row prevents switching back to VERTICAL via updateRow
    act(() => {
      useStudioStore.getState().setRowLocked("col-chain-1", true);
    });
    fireEvent.click(screen.getByTestId("column-orientation-vertical"));
    const lockedSpec = (
      useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec
    ).columnSpec as ColumnChainSpecInput;
    expect(lockedSpec.axisOrientation).toBe("HORIZONTAL");

    // Non-STAVE_CHAIN column (REGULAR) does NOT show axisOrientation
    act(() => {
      useStudioStore.getState().setActiveRow("col-reg-1");
    });
    expect(screen.queryByTestId("inspector-column-beam-orientation")).toBeNull();
  });

  it("edits stave jointToPrev (kind, angleDeg, deductFrom) with BOM finishedWidth effect, tree badge sync, and round-trip persistence", () => {
    const chainCol = createPresetRow("col_u_3stave", {
      rowId: "col-joint-1",
      rowOrder: 0,
      thicknessMm: 18,
    });
    // Ensure stave-2 has MITER default so we can compare finishedWidth before/after BUTT + CURR deduction
    const chainSpec = (chainCol.spec as StudioColumnRowSpec).columnSpec as ColumnChainSpecInput;
    const stave1Id = chainSpec.staves[0]!.id;
    const stave2Id = chainSpec.staves[1]!.id;
    const stave2OrigWidth = chainSpec.staves[1]!.widthMm;
    const stave1Thickness = chainSpec.staves[0]!.thicknessMm;

    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([chainCol]));
      useStudioStore.getState().setActiveRow("col-joint-1");
      useStudioStore.getState().setActiveFace(stave1Id);
    });

    const { rerender } = render(
      <>
        <InspectorColumnCurveTab />
        <StudioColumnStavesTree
          row={useStudioStore.getState().draft.rows[0]!}
          compiledRow={useStudioStore.getState().compiledPlan.rows[0]}
          displayUnit="mm"
        />
      </>,
    );

    // F1 on open chain has no jointToPrev editor
    expect(screen.queryByTestId("stave-joint-to-prev-editor")).toBeNull();

    // Switch to F2 -> shows jointToPrev editor
    act(() => {
      useStudioStore.getState().setActiveFace(stave2Id);
    });
    expect(screen.getByTestId("stave-joint-to-prev-editor")).toBeTruthy();

    // Before: BUTT deduction isn't active
    const findStave2Bom = () =>
      useStudioStore
        .getState()
        .compiledPlan.rows[0]!.bomItems.find(
          (b) =>
            b.faceId === stave2Id ||
            b.partKey === stave2Id ||
            b.partKey === `stave-${stave2Id}`,
        )!;
    const beforeBom = findStave2Bom();
    expect(beforeBom.finishedDims.widthMm).toBe(stave2OrigWidth);
    const beforeRawCutW = beforeBom.rawCutDims.widthMm;

    // Change kind -> BUTT, deductFrom -> CURR
    fireEvent.change(screen.getByTestId("stave-joint-kind-select"), {
      target: { value: "BUTT" },
    });
    fireEvent.change(screen.getByTestId("stave-joint-deduct-select"), {
      target: { value: "CURR" },
    });

    const afterButtBom = findStave2Bom();
    expect(afterButtBom.rawCutDims.widthMm).toBeCloseTo(
      beforeRawCutW - stave1Thickness,
      2,
    );

    // Change angle to -90 using preset button & verify badge + MITER restore
    fireEvent.change(screen.getByTestId("stave-joint-kind-select"), {
      target: { value: "MITER" },
    });
    fireEvent.click(screen.getByTestId("stave-joint-angle-preset--90"));

    const updatedStave2 = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec)
        .columnSpec as ColumnChainSpecInput
    ).staves.find((s) => s.id === stave2Id)!;
    expect(updatedStave2.jointToPrev).toEqual({
      kind: "MITER",
      angleDeg: -90,
      deductFrom: "NEITHER",
    });

    // Re-render tree with updated row props and verify badge text
    rerender(
      <>
        <InspectorColumnCurveTab />
        <StudioColumnStavesTree
          row={useStudioStore.getState().draft.rows[0]!}
          compiledRow={useStudioStore.getState().compiledPlan.rows[0]}
          displayUnit="mm"
        />
      </>,
    );
    const badge = screen.getByTestId(`stave-joint-badge-${stave2Id}`);
    expect(badge.textContent).toContain("میتر");
    expect(badge.textContent).toContain("-90°");

    // Round-trip save/reload preserves jointToPrev
    roundTripReload("col-joint-1", stave2Id);
    const reloadedStave2 = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec)
        .columnSpec as ColumnChainSpecInput
    ).staves.find((s) => s.id === stave2Id)!;
    expect(reloadedStave2.jointToPrev?.angleDeg).toBe(-90);
  });

  it("controls curve ribSpacingMm, studSpacingMm, and generateSubstructure with compiled BOM & readout updates and round-trip", () => {
    const curveRow = createPresetRow("coffee_bar_concave", {
      rowId: "curve-sub-1",
      rowOrder: 0,
      thicknessMm: 18,
    });

    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([curveRow]));
      useStudioStore.getState().setActiveRow("curve-sub-1");
    });

    render(<InspectorColumnCurveTab />);
    expect(screen.getByTestId("curve-substructure-settings")).toBeTruthy();

    const countSubs = () => {
      const bom = useStudioStore.getState().compiledPlan.rows[0]!.bomItems;
      return {
        ribs: bom.filter((b) => b.partKey.includes("-rib-")).length,
        studs: bom.filter((b) => b.partKey.includes("-stud-")).length,
      };
    };

    const initialCounts = countSubs();
    expect(initialCounts.ribs).toBeGreaterThan(0);
    expect(initialCounts.studs).toBeGreaterThan(0);

    // Tighten ribSpacingMm -> 180 and studSpacingMm -> 100
    const ribInput = screen.getByTestId("curve-rib-spacing-input") as HTMLInputElement;
    fireEvent.change(ribInput, { target: { value: "180" } });
    fireEvent.blur(ribInput);

    const studInput = screen.getByTestId("curve-stud-spacing-input") as HTMLInputElement;
    fireEvent.change(studInput, { target: { value: "100" } });
    fireEvent.blur(studInput);

    const denserCounts = countSubs();
    expect(denserCounts.ribs).toBeGreaterThan(initialCounts.ribs);
    expect(denserCounts.studs).toBeGreaterThan(initialCounts.studs);

    // Live readout matches compiled BOM counts
    const readout = screen.getByTestId("curve-skin-cut-readout");
    expect(readout.textContent).toContain(`قید: ${denserCounts.ribs}`);
    expect(readout.textContent).toContain(`ستونک: ${denserCounts.studs}`);

    // Reset button restores workshop defaults
    fireEvent.click(screen.getByTestId("curve-substructure-reset-btn"));
    expect(countSubs()).toEqual(initialCounts);
    const resetCurveSpec = (
      useStudioStore.getState().draft.rows[0]!.spec as StudioCurveArchRowSpec
    ).curveArchSpec as CurveArchSpec;
    expect(resetCurveSpec.ribSpacingMm).toBeUndefined();
    expect(resetCurveSpec.studSpacingMm).toBeUndefined();

    // Unchecking generateSubstructure disables all ribs & studs and survives reload
    const toggle = screen.getByTestId("curve-generate-substructure-toggle") as HTMLInputElement;
    fireEvent.click(toggle);
    expect(countSubs()).toEqual({ ribs: 0, studs: 0 });
    expect(screen.queryByTestId("curve-rib-spacing-input")).toBeNull();

    roundTripReload("curve-sub-1");
    expect(countSubs()).toEqual({ ribs: 0, studs: 0 });
    const reloadedCurve = (
      useStudioStore.getState().draft.rows[0]!.spec as StudioCurveArchRowSpec
    ).curveArchSpec as CurveArchSpec;
    expect(reloadedCurve.generateSubstructure).toBe(false);
  });
});
