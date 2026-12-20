import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  buildKardoSampleRow,
  studioDraftSchema,
  type ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { Stage2DBlueprintSvg } from "../Stage2DBlueprintSvg";
import { StudioCommandGrid } from "../StudioCommandGrid";
import { StudioStage2D } from "../StudioStage2D";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import {
  countHiddenSceneItems,
  isRowHiddenInScene,
  isScenePartHidden,
  stripSceneDisplayState,
} from "../scene-visibility";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(() => Promise.resolve({ templates: [] })),
}));

const DOOR = "p2-door";
const DOOR2 = "p2-door-2";
const ASM = "p2-ks10";

function loadDraft() {
  const door = createPresetRow("door_plain", { rowId: DOOR, rowOrder: 0, thicknessMm: 18 });
  const door2 = createPresetRow("door_plain", { rowId: DOOR2, rowOrder: 1, thicknessMm: 18 });
  const asm = buildKardoSampleRow("KS10", ASM);
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("phase2-order"),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [door, door2, { ...asm, rowOrder: 2 }],
    });
    useStudioStore.getState().setActiveRow(DOOR);
  });
}

const st = () => useStudioStore.getState();
const row = (id: string) => st().draft.rows.find((r) => r.studioRowId === id)!;
const asmSpec = () => row(ASM).spec as unknown as ParametricAssemblySpec;

/** Stable fingerprint of production output (BOM, quantities, dimensions). */
function productionFingerprint() {
  return JSON.stringify(
    st().compiledPlan.rows.map((r) => ({
      id: r.studioRowId,
      bom: (r as unknown as { bom?: unknown }).bom ?? null,
      placements: ((r as unknown as { placements?: Array<Record<string, unknown>> }).placements ?? []).length,
    })),
  );
}

describe("Phase 2 — unified eye & lock (2D / 3D / saved draft)", () => {
  beforeEach(() => loadDraft());
  afterEach(() => cleanup());

  it("row eye removes the row from the 3D scene and shows a notice in 2D", () => {
    const before = buildStudioScene(st().compiledPlan, { draft: st().draft });
    const countBefore = before.rowGroups.length;
    disposeThreeHierarchy(before.scene);

    act(() => st().setRowHiddenInScene(DOOR, true));
    expect(isRowHiddenInScene(st().draft, row(DOOR))).toBe(true);

    const after = buildStudioScene(st().compiledPlan, { draft: st().draft });
    expect(after.rowGroups.length).toBe(countBefore - 1);
    disposeThreeHierarchy(after.scene);

    render(<StudioStage2D />);
    expect(screen.getByTestId("stage2d-active-row-hidden")).toBeTruthy();
    fireEvent.click(screen.getByTestId("stage2d-unhide-active-row"));
    expect(row(DOOR).hiddenInScene).toBeUndefined();
  });

  it("hiding never changes BOM / compiled production output", () => {
    const before = productionFingerprint();
    act(() => {
      st().setRowHiddenInScene(DOOR, true);
      st().setRowLocked(DOOR2, true);
      const part = asmSpec().parts[0]!;
      st().toggleScenePartHidden(ASM, part.partKey ?? part.partId, part.partId);
    });
    expect(countHiddenSceneItems(st().draft)).toBe(2);
    expect(productionFingerprint()).toBe(before);
  });

  it("parametric part eye is stored on the part and hides it in the blueprint and 3D", () => {
    const part = asmSpec().parts[0]!;
    const key = part.partKey ?? part.partId;
    act(() => st().toggleScenePartHidden(ASM, key, part.partId));
    expect(asmSpec().parts[0]!.visibilityFlags?.hiddenInScene).toBe(true);
    expect(isScenePartHidden(st().draft, row(ASM), key, part.partId)).toBe(true);

    const compiledRow = st().compiledPlan.rows.find((r) => r.studioRowId === ASM)!;
    render(
      <Stage2DBlueprintSvg
        row={row(ASM)}
        compiledRow={compiledRow}
        activeFaceId={`part:${part.partId}:FRONT`}
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("stage2d-blueprint-hidden")).toBeTruthy();

    // Toggle back
    act(() => st().toggleScenePartHidden(ASM, key, part.partId));
    expect(asmSpec().parts[0]!.visibilityFlags?.hiddenInScene).toBe(false);
  });

  it("flat panel part eye maps to the row eye", () => {
    act(() => st().toggleScenePartHidden(DOOR, "anything", null));
    expect(row(DOOR).hiddenInScene).toBe(true);
    act(() => st().toggleScenePartHidden(DOOR, "anything", null));
    expect(row(DOOR).hiddenInScene).toBeUndefined();
  });

  it("show-all clears every eye in a single undo step", () => {
    const part = asmSpec().parts[0]!;
    act(() => {
      st().setRowHiddenInScene(DOOR, true);
      st().setRowHiddenInScene(DOOR2, true);
      st().toggleScenePartHidden(ASM, part.partKey ?? part.partId, part.partId);
    });
    expect(countHiddenSceneItems(st().draft)).toBe(3);
    act(() => st().showAllInScene());
    expect(countHiddenSceneItems(st().draft)).toBe(0);
    act(() => {
      st().undo();
    });
    expect(countHiddenSceneItems(st().draft)).toBe(3);
  });

  it("hidden / locked state survives save → reload (schema round-trip)", () => {
    const part = asmSpec().parts[0]!;
    act(() => {
      st().setRowHiddenInScene(DOOR, true);
      st().setRowLocked(DOOR2, true);
      st().toggleScenePartHidden(ASM, part.partKey ?? part.partId, part.partId);
    });
    const serialized = JSON.parse(JSON.stringify(st().draft));
    const parsed = studioDraftSchema.parse(serialized);
    act(() => st().loadDraft(parsed as typeof serialized));
    expect(row(DOOR).hiddenInScene).toBe(true);
    expect(row(DOOR2).locked).toBe(true);
    expect(asmSpec().parts[0]!.visibilityFlags?.hiddenInScene).toBe(true);
  });

  it("locked row rejects edits until unlocked", () => {
    act(() => st().setRowLocked(DOOR, true));
    const labelBefore = row(DOOR).label;
    act(() => st().updateRow(DOOR, (r) => ({ ...r, label: "تغییر غیرمجاز" })));
    expect(row(DOOR).label).toBe(labelBefore);
    act(() => st().setRowLocked(DOOR, false));
    act(() => st().updateRow(DOOR, (r) => ({ ...r, label: "تغییر مجاز" })));
    expect(row(DOOR).label).toBe("تغییر مجاز");
  });

  it("templates never capture hidden / locked display state", () => {
    const part = asmSpec().parts[0]!;
    act(() => {
      st().setRowHiddenInScene(ASM, true);
      st().setRowLocked(ASM, true);
    });
    act(() => st().setRowLocked(ASM, false));
    act(() => st().toggleScenePartHidden(ASM, part.partKey ?? part.partId, part.partId));
    const stripped = stripSceneDisplayState({ ...row(ASM), locked: true });
    expect(stripped.hiddenInScene).toBeUndefined();
    expect(stripped.locked).toBeUndefined();
    const strippedAsm = stripped.spec as unknown as ParametricAssemblySpec;
    expect(strippedAsm.parts.some((p) => p.visibilityFlags?.hiddenInScene)).toBe(false);
  });

  it("command grid exposes eye and lock per row", () => {
    render(<StudioCommandGrid />);
    fireEvent.click(screen.getByTestId(`row-eye-btn-${DOOR}`));
    expect(row(DOOR).hiddenInScene).toBe(true);
    fireEvent.click(screen.getByTestId(`row-lock-btn-${DOOR2}`));
    expect(row(DOOR2).locked).toBe(true);
    fireEvent.click(screen.getByTestId(`row-lock-btn-${DOOR2}`));
    expect(row(DOOR2).locked).toBeUndefined();
  });
});
