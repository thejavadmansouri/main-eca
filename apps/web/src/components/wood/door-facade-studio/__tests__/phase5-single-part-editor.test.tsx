import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import * as THREE from "three";
import {
  buildKardoSampleRow,
  studioDraftSchema,
  type CanonicalBomItem,
  type ParametricAssemblySpec,
  type ParametricPart,
} from "@warehouse-os/wood-engine";
import { getFallbackMaterialProfiles } from "@/lib/studio-free-entry-api";
import { StudioInspector } from "../StudioInspector";
import { StudioOutliner } from "../StudioOutliner";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { createKardoWorkshopStandards } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn((url: string) => {
    if (url.includes("/revisions")) return Promise.resolve([]);
    if (url.includes("/materials")) return Promise.resolve([]);
    return Promise.resolve({ templates: [] });
  }),
}));

const ASM_ID = "p5-ks11";

function loadKs11Draft() {
  const asm = buildKardoSampleRow("KS11", ASM_ID);
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("phase5-order"),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [asm],
    });
    useStudioStore.getState().setActiveRow(ASM_ID);
  });
}

const st = () => useStudioStore.getState();
const asmRow = () => st().draft.rows.find((r) => r.studioRowId === ASM_ID)!;
const asmSpec = () => asmRow().spec as unknown as ParametricAssemblySpec;
const compiledRow = () => st().compiledPlan.rows.find((r) => r.studioRowId === ASM_ID)!;

function findPart(partId: string): ParametricPart {
  return asmSpec().parts.find((p) => p.partId === partId)!;
}

function findBomForPart(part: ParametricPart): CanonicalBomItem | undefined {
  return compiledRow().bomItems.find((b) => b.partKey === part.partKey);
}

function roundTripReload(reselectPartId?: string) {
  const serialized = JSON.parse(JSON.stringify(st().draft));
  const parsed = studioDraftSchema.parse(serialized);
  act(() => {
    st().loadDraft(parsed as typeof serialized);
    st().setActiveRow(ASM_ID);
    if (reselectPartId) {
      st().setActiveFace(`part:${reselectPartId}:FRONT`);
    }
  });
}

describe("Phase 5 — single-part editing in parametric assembly (full chain + round-trip)", () => {
  beforeEach(() => loadKs11Draft());
  afterEach(() => cleanup());

  it("selecting a part in StudioOutliner auto-opens the single-part editor in StudioInspector", () => {
    const firstPart = asmSpec().parts.find((p) => !p.isHardwareAccessory) ?? asmSpec().parts[0]!;
    render(
      <>
        <StudioOutliner />
        <StudioInspector orderId="phase5-order" />
      </>,
    );

    expect(screen.queryByTestId("inspector-section-body-selected_part")).toBeNull();

    const partRow = screen.getByTestId(`outliner-part-${ASM_ID}-${firstPart.partId}`);
    fireEvent.click(within(partRow).getByTitle(firstPart.label || firstPart.partId));

    expect(st().activeFaceId).toBe(`part:${firstPart.partId}:FRONT`);
    expect(screen.getByTestId("inspector-section-body-selected_part")).toBeTruthy();
    expect(screen.getByTestId("part-editor-card")).toBeTruthy();
  });

  it("edits part dimensions (width/height/thickness), survives config rebuild, BOM, 3D and save/reload round-trip", () => {
    const target =
      asmSpec().parts.find((p) => p.semanticRole === "SHELF") ??
      asmSpec().parts.find((p) => !p.isHardwareAccessory)!;
    const origW = target.dimsMm.widthMm;
    const origT = target.dimsMm.thicknessMm;

    act(() => st().setActiveFace(`part:${target.partId}:FRONT`));
    render(<StudioInspector orderId="phase5-order" />);

    const wInput = screen.getByTestId("part-editor-width") as HTMLInputElement;
    const hInput = screen.getByTestId("part-editor-height") as HTMLInputElement;
    const tInput = screen.getByTestId("part-editor-thickness") as HTMLInputElement;

    fireEvent.change(wInput, { target: { value: "615" } });
    fireEvent.blur(wInput);
    fireEvent.change(hInput, { target: { value: "310" } });
    fireEvent.blur(hInput);
    fireEvent.change(tInput, { target: { value: "25" } });
    fireEvent.blur(tInput);

    expect(findPart(target.partId).dimsMm).toEqual({
      widthMm: 615,
      heightMm: 310,
      thicknessMm: 25,
    });
    const bomAfterEdit = findBomForPart(target)!;
    expect(bomAfterEdit.finishedDims.widthMm).toBe(615);
    expect(bomAfterEdit.finishedDims.heightMm).toBe(310);
    expect(bomAfterEdit.thicknessMm).toBe(25);

    const placementAfterEdit = compiledRow().placements3D.find((pl) => pl.partKey === target.partKey)!;
    expect(placementAfterEdit).toBeDefined();

    // Trigger a ParametricAssembly rebuild via changing overall length
    const lenInput = screen.getByTestId("parametric-total-length") as HTMLInputElement;
    fireEvent.change(lenInput, { target: { value: String(asmSpec().overallDimsMm.lengthMm + 120) } });
    fireEvent.blur(lenInput);
    expect(findPart(target.partId).dimsMm).toEqual({
      widthMm: 615,
      heightMm: 310,
      thicknessMm: 25,
    });

    // Save / reload schema round-trip
    roundTripReload(target.partId);
    expect(findPart(target.partId).dimsMm).toEqual({
      widthMm: 615,
      heightMm: 310,
      thicknessMm: 25,
    });

    // KS11 has two equal flexible bays. Reset follows the resized host bay.
    fireEvent.click(screen.getByTestId("part-editor-reset-dims"));
    const resizedShelfWidth = origW + 120 / 2;
    expect(findPart(target.partId).dimsMm.widthMm).toBe(resizedShelfWidth);
    expect(findBomForPart(target)?.finishedDims.widthMm).toBe(resizedShelfWidth);
    expect(findPart(target.partId).dimsMm.thicknessMm).toBe(origT);
  });

  it("changes part material via MaterialPicker, survives rebuild & round-trip, and resets to inherited", () => {
    const target = asmSpec().parts.find((p) => !p.isHardwareAccessory && !p.isGlass)!;
    const altMaterial = getFallbackMaterialProfiles().find(
      (m) => m.id !== (target.materialId ?? asmSpec().materialId),
    )!;
    expect(altMaterial).toBeDefined();

    act(() => st().setActiveFace(`part:${target.partId}:FRONT`));
    render(<StudioInspector orderId="phase5-order" />);

    fireEvent.click(screen.getByTestId("part-editor-material-trigger"));
    fireEvent.click(screen.getByTestId(`part-editor-material-option-${altMaterial.id}`));

    expect(findPart(target.partId).materialId).toBe(altMaterial.id);
    expect(findBomForPart(target)?.materialId).toBe(altMaterial.id);
    expect(findBomForPart(target)?.materialType).toBe(altMaterial.nameFa);

    // Survives config rebuild & reload round-trip
    const lenInput = screen.getByTestId("parametric-total-length") as HTMLInputElement;
    fireEvent.change(lenInput, { target: { value: String(asmSpec().overallDimsMm.lengthMm + 80) } });
    fireEvent.blur(lenInput);
    roundTripReload(target.partId);
    expect(findPart(target.partId).materialId).toBe(altMaterial.id);
    expect(findBomForPart(target)?.materialId).toBe(altMaterial.id);

    // Reset material back
    fireEvent.click(screen.getByTestId("part-editor-reset-material"));
    expect(findPart(target.partId).overrides?.materialId).toBeUndefined();
  });

  it("sets finish via RAL swatch & hex color picker -> updates BOM finish and 3D mesh color", () => {
    const target = asmSpec().parts.find((p) => !p.isHardwareAccessory && !p.isGlass)!;
    act(() => st().setActiveFace(`part:${target.partId}:FRONT`));
    render(<StudioInspector orderId="phase5-order" />);

    // 1. Click walnut swatch -> updates BOM & survives rebuild
    fireEvent.click(screen.getByTestId("part-editor-swatch-walnut"));
    expect(findPart(target.partId).finish).toBe("walnut");
    expect(findBomForPart(target)?.finish).toBe("walnut");

    // 2. Pick custom hex color -> updates 3D mesh material color
    fireEvent.change(screen.getByTestId("part-editor-color-picker"), {
      target: { value: "#336699" },
    });
    expect(findPart(target.partId).finish).toBe("#336699");
    expect(findBomForPart(target)?.finish).toBe("#336699");

    roundTripReload(target.partId);
    expect(findPart(target.partId).finish).toBe("#336699");

    const built = buildStudioScene(st().compiledPlan, { draft: st().draft });
    let meshHex: number | null = null;
    built.rootGroup.traverse((obj: THREE.Object3D) => {
      if (obj.userData?.partKey !== target.partKey) return;
      obj.traverse((child: THREE.Object3D) => {
        if (child.userData?.isPrimaryMesh && (child as THREE.Mesh).material) {
          const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          meshHex = mat.color.getHex();
        }
      });
    });
    expect(meshHex).toBe(0x336699);
    disposeThreeHierarchy(built.scene);

    // Reset finish
    fireEvent.click(screen.getByTestId("part-editor-reset-finish"));
    expect(findPart(target.partId).overrides?.finish).toBeUndefined();
  });

  it("changes grain direction (LENGTHWISE / WIDTHWISE / NONE) in BOM, 3D and save/reload round-trip", () => {
    const target = asmSpec().parts.find((p) => !p.isHardwareAccessory && !p.isGlass)!;
    act(() => st().setActiveFace(`part:${target.partId}:FRONT`));
    render(<StudioInspector orderId="phase5-order" />);

    fireEvent.click(screen.getByTestId("part-editor-grain-WIDTHWISE"));
    expect(findPart(target.partId).grainDirection).toBe("WIDTHWISE");
    expect(findBomForPart(target)?.grainDirection).toBe("WIDTHWISE");
    expect(compiledRow().placements3D.find((p) => p.partKey === target.partKey)?.grainAxis).toBe("X");

    roundTripReload(target.partId);
    expect(findPart(target.partId).grainDirection).toBe("WIDTHWISE");

    fireEvent.click(screen.getByTestId("part-editor-grain-LENGTHWISE"));
    expect(findBomForPart(target)?.grainDirection).toBe("LENGTHWISE");
    expect(compiledRow().placements3D.find((p) => p.partKey === target.partKey)?.grainAxis).toBe("Y");

    fireEvent.click(screen.getByTestId("part-editor-reset-grain"));
    expect(findPart(target.partId).overrides?.grainDirection).toBeUndefined();
  });

  it("toggles visibility/build flags (excludeFromBuild, concealedStructure, hiddenInScene, exteriorVisible)", () => {
    const target = asmSpec().parts.find(
      (p) => !p.isHardwareAccessory && !p.isGlass && !p.visibilityFlags?.concealedStructure,
    )!;
    const baseBomCount = compiledRow().bomItems.length;

    act(() => st().setActiveFace(`part:${target.partId}:FRONT`));
    render(<StudioInspector orderId="phase5-order" />);

    // 1. concealedStructure switches BOM & 3D role to HIDDEN_SUBSTRUCTURE
    fireEvent.click(screen.getByTestId("part-editor-flag-concealed"));
    expect(findPart(target.partId).visibilityFlags?.concealedStructure).toBe(true);
    expect(findBomForPart(target)?.materialRole).toBe("HIDDEN_SUBSTRUCTURE");
    expect(
      compiledRow().placements3D.find((p) => p.partKey === target.partKey)?.materialRole,
    ).toBe("HIDDEN_SUBSTRUCTURE");

    fireEvent.click(screen.getByTestId("part-editor-flag-concealed"));
    expect(findBomForPart(target)?.materialRole).toBe("VISIBLE_FACADE");

    // 2. hiddenInScene removes from 3D while keeping BOM identical
    fireEvent.click(screen.getByTestId("part-editor-flag-hidden"));
    expect(compiledRow().bomItems.length).toBe(baseBomCount);
    const builtHidden = buildStudioScene(st().compiledPlan, { draft: st().draft });
    let foundHiddenIn3D = false;
    builtHidden.rootGroup.traverse((o) => {
      if (o.userData?.partKey === target.partKey) foundHiddenIn3D = true;
    });
    expect(foundHiddenIn3D).toBe(false);
    disposeThreeHierarchy(builtHidden.scene);
    fireEvent.click(screen.getByTestId("part-editor-flag-hidden"));

    // 3. exteriorVisible persists round-trip
    fireEvent.click(screen.getByTestId("part-editor-flag-exterior"));
    roundTripReload(target.partId);
    expect(findPart(target.partId).visibilityFlags?.exteriorVisible).toBe(false);

    // 4. excludeFromBuild omits from BOM & 3D, unchecking restores it
    fireEvent.click(screen.getByTestId("part-editor-flag-exclude"));
    expect(findBomForPart(target)).toBeUndefined();
    expect(compiledRow().bomItems.length).toBeLessThan(baseBomCount);
    fireEvent.click(screen.getByTestId("part-editor-flag-exclude"));
    expect(findBomForPart(target)).toBeDefined();
    expect(compiledRow().bomItems.length).toBe(baseBomCount);
  });

  it("locked part blocks property edits while allowing scene eye toggle; unlock re-enables edits", () => {
    const target = asmSpec().parts.find((p) => !p.isHardwareAccessory)!;
    const origWidth = target.dimsMm.widthMm;

    act(() => {
      st().setActiveFace(`part:${target.partId}:FRONT`);
      st().togglePartLock(ASM_ID, target.partId, true);
    });
    render(<StudioInspector orderId="phase5-order" />);

    expect(screen.getByTestId("part-editor-lock-banner")).toBeTruthy();
    expect((screen.getByTestId("part-editor-width") as HTMLInputElement).disabled).toBe(true);

    // Even direct store edit must be rejected while locked
    let ok = true;
    act(() => {
      ok = st().updateParametricPart(ASM_ID, target.partId, { dimsMm: { widthMm: 999 } });
    });
    expect(ok).toBe(false);
    expect(findPart(target.partId).dimsMm.widthMm).toBe(origWidth);

    // Display eye remains usable while locked
    fireEvent.click(screen.getByTestId("part-editor-flag-hidden"));
    expect(findPart(target.partId).visibilityFlags?.hiddenInScene).toBe(true);

    // Unlock via quick button re-enables editing
    fireEvent.click(screen.getByTestId("part-editor-unlock-btn"));
    expect((screen.getByTestId("part-editor-width") as HTMLInputElement).disabled).toBe(false);
  });

  it("reset-all clears every manual override in a single undoable step", () => {
    const target = asmSpec().parts.find((p) => !p.isHardwareAccessory && !p.isGlass)!;
    const origW = target.dimsMm.widthMm;

    act(() => {
      st().setActiveFace(`part:${target.partId}:FRONT`);
      st().updateParametricPart(ASM_ID, target.partId, {
        dimsMm: { widthMm: 510 },
        finish: "#123456",
        grainDirection: "WIDTHWISE",
      });
    });

    render(<StudioInspector orderId="phase5-order" />);
    expect(screen.getByTestId("part-editor-override-count").textContent).toContain("3");

    fireEvent.click(screen.getByTestId("part-editor-reset-all"));
    expect(findPart(target.partId).overrides).toBeUndefined();
    expect(findPart(target.partId).dimsMm.widthMm).toBe(origW);
    expect(findPart(target.partId).finish).toBeUndefined();

    // One undo step restores all 3 overrides
    act(() => {
      st().undo();
    });
    expect(findPart(target.partId).dimsMm.widthMm).toBe(510);
    expect(findPart(target.partId).finish).toBe("#123456");
    expect(findPart(target.partId).grainDirection).toBe("WIDTHWISE");
  });
});
