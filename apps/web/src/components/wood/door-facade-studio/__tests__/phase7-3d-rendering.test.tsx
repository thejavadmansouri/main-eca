import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as THREE from "three";
import {
  buildKardoSampleRow,
  buildParametricFurnitureAssembly,
  compileStudioDraftToOrderPlan,
  solveSurfaceSpec,
  type ParametricAssemblySpec,
  type ParametricFurnitureConfigInput,
  type StaveSurfaceSpecInput,
  type StudioDraft,
  type StudioFlatPanelSpec,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { InspectorFaceCanvasTab } from "../InspectorFaceCanvasTab";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
}));

function compileStudioDraft(draft: StudioDraft) {
  return compileStudioDraftToOrderPlan(draft, {
    orderId: draft.orderId ?? "phase7-3d-order",
  });
}

function makeFlatPanelRow(
  rowId: string,
  rowOrder: number,
  label: string,
  widthMm: number,
  heightMm: number,
  surface?: StaveSurfaceSpecInput,
): StudioRow {
  const base = createPresetRow("door_shaker", {
    rowId,
    rowOrder,
    thicknessMm: 18,
  });
  const spec = base.spec as StudioFlatPanelSpec;
  spec.widthMm = widthMm;
  spec.heightMm = heightMm;
  spec.thicknessMm = 18;
  delete spec.canvas;
  if (surface) {
    spec.surface = surface as StudioFlatPanelSpec["surface"];
  }
  return {
    ...base,
    label,
  };
}

function makeDraftWithRows(rows: StudioRow[]): StudioDraft {
  return {
    ...createDefaultStudioDraft("phase7-3d-order"),
    workshopStandards: createKardoWorkshopStandards(),
    rows,
  };
}

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });
  return meshes;
}

function collectLineLoops(root: THREE.Object3D): THREE.LineLoop[] {
  const loops: THREE.LineLoop[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.LineLoop).isLineLoop) {
      loops.push(obj as THREE.LineLoop);
    }
  });
  return loops;
}

describe("Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm)", () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft("phase7-reset"));
  });

  afterEach(() => {
    cleanup();
  });

  it("renders FLUTED_GROOVES for both VERTICAL and HORIZONTAL orientations, FLUTED_PERIMETER_FRAME, and coffee_bar_project_classic back-fluted-liner", () => {
    const vertRow = makeFlatPanelRow("row-fluted-v", 0, "درب فلوت عمودی", 600, 2000, {
      machiningOperations: [
        {
          id: "flute-v",
          kind: "FLUTED",
          orientation: "VERTICAL",
          lineCount: 6,
          pitchMm: 40,
          grooveWidthMm: 8,
          depthMm: 4,
          withFrame: true,
          margins: { top: 40, bottom: 40, left: 30, right: 30 },
        },
      ],
    });
    const horizRow = makeFlatPanelRow("row-fluted-h", 1, "درب فلوت افقی", 800, 1200, {
      machiningOperations: [
        {
          id: "flute-h",
          kind: "FLUTED",
          orientation: "HORIZONTAL",
          lineCount: 4,
          pitchMm: 60,
          grooveWidthMm: 10,
          depthMm: 3,
          withFrame: false,
          margins: { top: 50, bottom: 50, left: 40, right: 40 },
        },
      ],
    });

    const draft = makeDraftWithRows([vertRow, horizRow]);
    const plan = compileStudioDraft(draft);

    const solvedV = solveSurfaceSpec({
      faceId: "face-main",
      panelWidthMm: 600,
      panelHeightMm: 2000,
      panelThicknessMm: 18,
      surface: (vertRow.spec as { surface: never }).surface,
    });
    const expectedVOffsets = (
      solvedV.cncOps.find((o) => o.type === "FLUTED_GROOVES")?.grooveOffsetsMm as number[]
    );
    expect(expectedVOffsets).toHaveLength(6);

    const builtV = buildStudioScene(plan, { scope: "active_row", activeRowId: "row-fluted-v", draft });
    const flutedMeshesV = collectMeshes(builtV.rootGroup).filter(
      (m) => m.userData?.kind === "FLUTED",
    );
    expect(flutedMeshesV).toHaveLength(expectedVOffsets.length);
    for (let i = 0; i < expectedVOffsets.length; i++) {
      expect(flutedMeshesV[i]!.position.x).toBeCloseTo(-300 + expectedVOffsets[i]!, 2);
      expect(flutedMeshesV[i]!.userData.grooveOffsetMm).toBeCloseTo(expectedVOffsets[i]!, 2);
    }
    const frameLoopsV = collectLineLoops(builtV.rootGroup).filter(
      (l) => l.userData?.kind === "FLUTED_PERIMETER_FRAME",
    );
    expect(frameLoopsV).toHaveLength(1);
    disposeThreeHierarchy(builtV.scene);

    const solvedH = solveSurfaceSpec({
      faceId: "face-main",
      panelWidthMm: 800,
      panelHeightMm: 1200,
      panelThicknessMm: 18,
      surface: (horizRow.spec as { surface: never }).surface,
    });
    const expectedHOffsets = (
      solvedH.cncOps.find((o) => o.type === "FLUTED_GROOVES")?.grooveOffsetsMm as number[]
    );
    expect(expectedHOffsets).toHaveLength(4);

    const builtH = buildStudioScene(plan, { scope: "active_row", activeRowId: "row-fluted-h", draft });
    const flutedMeshesH = collectMeshes(builtH.rootGroup).filter(
      (m) => m.userData?.kind === "FLUTED",
    );
    expect(flutedMeshesH).toHaveLength(expectedHOffsets.length);
    for (let i = 0; i < expectedHOffsets.length; i++) {
      expect(flutedMeshesH[i]!.position.y).toBeCloseTo(600 - expectedHOffsets[i]!, 2);
    }
    disposeThreeHierarchy(builtH.scene);

    // Real composite preset: coffee_bar_project_classic's back-fluted-liner must render FLUTED meshes in 3D
    const classic = createPresetRow("coffee_bar_project_classic", {
      rowId: "proj-classic",
      rowOrder: 0,
      thicknessMm: 18,
    });
    const classicDraft = makeDraftWithRows([classic]);
    const classicBuilt = buildStudioScene(compileStudioDraft(classicDraft), {
      scope: "active_row",
      activeRowId: "proj-classic",
      draft: classicDraft,
    });
    const classicFluted = collectMeshes(classicBuilt.rootGroup).filter(
      (m) => m.userData?.kind === "FLUTED",
    );
    expect(classicFluted.length).toBeGreaterThan(5);
    disposeThreeHierarchy(classicBuilt.scene);
  });

  it("renders KAF_TARASH_POCKETS segments with accurate dimensions and distinct pocket centers", () => {
    const kafRow = makeFlatPanelRow("row-kaf", 0, "درب کف‌تراش ۳ تکه", 600, 2100, {
      machiningOperations: [
        {
          id: "kaf-3",
          kind: "KAF_TARASH",
          segments: 3,
          split: "VERTICAL",
          dividerGapMm: 45,
          depthMm: 6,
          margins: { top: 60, bottom: 60, left: 60, right: 60 },
        },
      ],
    });
    const draft = makeDraftWithRows([kafRow]);
    const plan = compileStudioDraft(draft);
    const built = buildStudioScene(plan, { scope: "active_row", activeRowId: "row-kaf", draft });

    const pocketMeshes = collectMeshes(built.rootGroup).filter(
      (m) => m.userData?.kind === "KAF_TARASH",
    );
    expect(pocketMeshes).toHaveLength(3);
    const centersY = pocketMeshes.map((m) => m.position.y);
    expect(new Set(centersY).size).toBe(3);
    // Vertical split runs top-to-bottom: pocket 0 has largest Y, pocket 2 lowest Y
    expect(centersY[0]!).toBeGreaterThan(centersY[1]!);
    expect(centersY[1]!).toBeGreaterThan(centersY[2]!);
    expect(pocketMeshes[0]!.userData.rect.widthMm).toBeCloseTo(480, 2);
    expect(pocketMeshes[0]!.userData.depthMm).toBe(6);
    disposeThreeHierarchy(built.scene);
  });

  it("renders CNC_GROOVE ops in 3D matching exact solved coordinates and dims", () => {
    const grooveRow = makeFlatPanelRow("row-groove", 0, "پنل با شیار CNC", 700, 1800, {
      machiningOperations: [
        {
          id: "g-vert",
          kind: "CNC_GROOVE",
          orientation: "VERTICAL",
          refEdge: "LEFT",
          offsetMm: 120,
          widthMm: 12,
          depthMm: 5,
          spanMode: "MARGINED",
          startMarginMm: 50,
          endMarginMm: 50,
        },
      ],
    });
    const draft = makeDraftWithRows([grooveRow]);
    const plan = compileStudioDraft(draft);
    const built = buildStudioScene(plan, { scope: "active_row", activeRowId: "row-groove", draft });

    const grooveMeshes = collectMeshes(built.rootGroup).filter(
      (m) => m.userData?.kind === "CNC_GROOVE",
    );
    expect(grooveMeshes).toHaveLength(1);
    const gm = grooveMeshes[0]!;
    expect(gm.userData.rect.widthMm).toBeCloseTo(12, 2);
    expect(gm.userData.rect.heightMm).toBeCloseTo(1700, 2);
    expect(gm.position.x).toBeCloseTo(-350 + 120 + 6, 2);
    expect(gm.position.y).toBeCloseTo(0, 2);
    disposeThreeHierarchy(built.scene);
  });

  it("renders STEMWARE_RACK with custom railCount (2, 3, 5) and pitchMm across face, COMPOSITE_PROJECT, PARAMETRIC_ASSEMBLY, and UI", () => {
    // 1) Face-level STEMWARE_RACK on FLAT_PANEL with railCount 2, 3, 5
    for (const count of [2, 3, 5]) {
      const rackRow = makeFlatPanelRow(`row-rack-${count}`, 0, `جالیوانی ${count} ریل`, 800, 1000, {
        independentAccessories: [
          {
            id: `rack-${count}`,
            kind: "STEMWARE_RACK",
            mode: "HARDWARE_ACCESSORY",
            quantity: 1,
            widthMm: 500,
            depthMm: 220,
            heightMm: 36,
            offsetYMm: 600,
            railCount: count,
            pitchMm: 75,
            slotWidthMm: 24,
          },
        ],
      });
      const d = makeDraftWithRows([rackRow]);
      const built = buildStudioScene(compileStudioDraft(d), {
        scope: "active_row",
        activeRowId: `row-rack-${count}`,
        draft: d,
      });
      const rails = collectMeshes(built.rootGroup).filter((m) => m.userData?.isStemwareRail === true);
      expect(rails).toHaveLength(count);
      if (count === 3) {
        // pitchMm = 75 -> centers at -75, 0, +75
        expect(rails.map((r) => r.position.x)).toEqual([-75, 0, 75]);
      }
      disposeThreeHierarchy(built.scene);
    }

    // 2) COMPOSITE_PROJECT ACCESSORY subItem preserves railCount: 5
    const compRackRow: StudioRow = {
      studioRowId: "comp-rack",
      rowOrder: 0,
      label: "پروژه جالیوانی",
      quantity: 1,
      kind: "COMPOSITE_PROJECT",
      spec: {
        subItems: [
          {
            subItemId: "rack-sub-5",
            kind: "ACCESSORY",
            label: "جالیوانی ۵ ریل",
            spec: {
              id: "rack-sub-5",
              kind: "STEMWARE_RACK",
              mode: "INDEPENDENT_PART",
              quantity: 1,
              widthMm: 600,
              depthMm: 250,
              heightMm: 32,
              offsetYMm: 1200,
              railCount: 5,
              pitchMm: 95,
              slotWidthMm: 22,
            },
          },
        ],
      },
    };
    const compDraft = makeDraftWithRows([compRackRow]);
    const compBuilt = buildStudioScene(compileStudioDraft(compDraft), {
      scope: "active_row",
      activeRowId: "comp-rack",
      draft: compDraft,
    });
    const compRails = collectMeshes(compBuilt.rootGroup).filter(
      (m) => m.userData?.isStemwareRail === true,
    );
    expect(compRails).toHaveLength(5);
    disposeThreeHierarchy(compBuilt.scene);

    // 3) PARAMETRIC_ASSEMBLY (KS11) with HARDWARE_ACCESSORY (railCount=5) and MACHINING_ONLY on shelf (railCount=3)
    const ks11 = buildKardoSampleRow("KS11", "ks11-stemware");
    const asmSpec = ks11.spec as unknown as ParametricAssemblySpec;
    const furnitureCfg = asmSpec.furnitureConfig as unknown as ParametricFurnitureConfigInput;
    const shelfId = furnitureCfg.shelves![0]!.id;
    const ks11Draft = makeDraftWithRows([ks11]);
    useStudioStore.getState().loadDraft(ks11Draft);
    useStudioStore.getState().setActiveRow("ks11-stemware");
    const rebuiltKs11Asm = buildParametricFurnitureAssembly(
      {
        ...furnitureCfg,
        stemwareRacks: [
          {
            id: "rack-hw-5",
            mode: "HARDWARE_ACCESSORY",
            widthMm: 520,
            depthMm: 220,
            heightMm: 32,
            railCount: 5,
            pitchMm: 85,
            slotWidthMm: 22,
          },
          {
            id: "rack-cnc-3",
            mode: "MACHINING_ONLY",
            shelfId,
            widthMm: 420,
            depthMm: 200,
            heightMm: 20,
            xMm: 30,
            yMm: 20,
            railCount: 3,
            pitchMm: 80,
            slotWidthMm: 22,
          },
        ],
      },
      asmSpec,
    );
    const rebuiltKs11: StudioRow = {
      ...ks11,
      spec: rebuiltKs11Asm.spec as unknown as StudioRow["spec"],
    };
    const ks11WithRacksDraft = makeDraftWithRows([rebuiltKs11]);
    const ks11Built = buildStudioScene(compileStudioDraft(ks11WithRacksDraft), {
      scope: "active_row",
      activeRowId: "ks11-stemware",
      draft: ks11WithRacksDraft,
    });
    const ks11Meshes = collectMeshes(ks11Built.rootGroup);
    expect(ks11Meshes.filter((m) => m.userData?.isStemwareRail === true)).toHaveLength(5);
    expect(ks11Meshes.filter((m) => m.userData?.kind === "STEMWARE_RACK_SLOTS")).toHaveLength(3);
    disposeThreeHierarchy(ks11Built.scene);

    // 4) UI test: InspectorFaceCanvasTab adds STEMWARE_RACK & edits railCount to 5 -> 3D renders 5 rails
    const uiPanel = makeFlatPanelRow("ui-rack-row", 0, "درب با جالیوانی UI", 600, 1000);
    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([uiPanel]));
      useStudioStore.getState().setActiveRow("ui-rack-row");
    });
    render(<InspectorFaceCanvasTab />);
    fireEvent.click(screen.getByTestId("create-face-canvas-btn"));
    fireEvent.click(screen.getByTestId("add-accessory-STEMWARE_RACK"));

    const railInput = screen.getByTestId("accessory-rail-count-stemware_rack-1") as HTMLInputElement;
    expect(railInput.value).toBe("3");
    fireEvent.change(railInput, { target: { value: "5" } });
    fireEvent.blur(railInput);

    const uiState = useStudioStore.getState();
    const uiBuilt = buildStudioScene(uiState.compiledPlan, {
      scope: "active_row",
      activeRowId: "ui-rack-row",
      draft: uiState.draft,
    });
    const uiRails = collectMeshes(uiBuilt.rootGroup).filter(
      (m) => m.userData?.isStemwareRail === true,
    );
    expect(uiRails).toHaveLength(5);
    disposeThreeHierarchy(uiBuilt.scene);
  });

  it("renders rounded-corner cutouts, rounded WINDOW_OPENING glass, rounded blind pockets, and safely clamps huge cornerRadiusMm", () => {
    const makeCutoutRow = (
      id: string,
      cornerRadiusMm: number,
      extraFeature?: { id: string; kind: "WINDOW_OPENING" | "RECT_CUTOUT"; through: boolean; widthMm: number; heightMm: number },
    ): StudioRow =>
      makeFlatPanelRow(id, 0, `درب برش ${cornerRadiusMm}`, 600, 1200, {
        faceFeatures: [
          {
            id: extraFeature?.id ?? "cut-1",
            kind: extraFeature?.kind ?? "RECT_CUTOUT",
            refEdgeX: "LEFT",
            refEdgeY: "BOTTOM",
            xMm: 150,
            yMm: 300,
            widthMm: extraFeature?.widthMm ?? 300,
            heightMm: extraFeature?.heightMm ?? 500,
            cornerRadiusMm,
            face: "FRONT",
            through: extraFeature?.through ?? true,
            ...(extraFeature?.kind === "WINDOW_OPENING"
              ? { glassInfill: { enabled: true, clearanceMm: 2, thicknessMm: 4 } }
              : {}),
          },
        ],
      });

    const sharpRow = makeCutoutRow("cut-sharp", 0);
    const roundRow = makeCutoutRow("cut-round", 25);
    const sharpDraft = makeDraftWithRows([sharpRow]);
    const roundDraft = makeDraftWithRows([roundRow]);

    const sharpBuilt = buildStudioScene(compileStudioDraft(sharpDraft), {
      scope: "active_row",
      activeRowId: "cut-sharp",
      draft: sharpDraft,
    });
    const roundBuilt = buildStudioScene(compileStudioDraft(roundDraft), {
      scope: "active_row",
      activeRowId: "cut-round",
      draft: roundDraft,
    });

    const sharpMain = collectMeshes(sharpBuilt.rootGroup).find(
      (m) => m.userData?.isPrimaryMesh === true,
    )!;
    const roundMain = collectMeshes(roundBuilt.rootGroup).find(
      (m) => m.userData?.isPrimaryMesh === true,
    )!;
    const sharpCount = sharpMain.geometry.getAttribute("position").count;
    const roundCount = roundMain.geometry.getAttribute("position").count;
    expect(roundCount).toBeGreaterThan(sharpCount);

    // No sharp inner corner vertex at (x0=-150, y0=-300) when cornerRadiusMm=25
    const posAttr = roundMain.geometry.getAttribute("position");
    let hasSharpCornerVertex = false;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      if (Math.abs(vx - -150) < 0.01 && Math.abs(vy - -300) < 0.01) {
        hasSharpCornerVertex = true;
      }
    }
    expect(hasSharpCornerVertex).toBe(false);
    disposeThreeHierarchy(sharpBuilt.scene);
    disposeThreeHierarchy(roundBuilt.scene);

    // Rounded WINDOW_OPENING glass pane & blind pocket
    const windowRow = makeCutoutRow("cut-window", 20, {
      id: "win-1",
      kind: "WINDOW_OPENING",
      through: true,
      widthMm: 300,
      heightMm: 500,
    });
    const windowDraft = makeDraftWithRows([windowRow]);
    const windowBuilt = buildStudioScene(compileStudioDraft(windowDraft), {
      scope: "active_row",
      activeRowId: "cut-window",
      draft: windowDraft,
    });
    const glassMesh = collectMeshes(windowBuilt.rootGroup).find(
      (m) => m.name === "window-glass-win-1",
    )!;
    expect(glassMesh).toBeTruthy();
    expect(glassMesh.geometry).not.toBeInstanceOf(THREE.BoxGeometry);
    expect(glassMesh.geometry.getAttribute("position").count).toBeGreaterThan(36);
    disposeThreeHierarchy(windowBuilt.scene);

    const blindRow = makeCutoutRow("cut-blind", 20, {
      id: "pocket-1",
      kind: "RECT_CUTOUT",
      through: false,
      widthMm: 220,
      heightMm: 320,
    });
    const blindDraft = makeDraftWithRows([blindRow]);
    const blindBuilt = buildStudioScene(compileStudioDraft(blindDraft), {
      scope: "active_row",
      activeRowId: "cut-blind",
      draft: blindDraft,
    });
    const pocketMesh = collectMeshes(blindBuilt.rootGroup).find(
      (m) => m.name === "rect-pocket-pocket-1",
    )!;
    expect(pocketMesh).toBeTruthy();
    expect(pocketMesh.geometry).not.toBeInstanceOf(THREE.BoxGeometry);
    disposeThreeHierarchy(blindBuilt.scene);

    // Oversized cornerRadiusMm (greater than width/2) clamps cleanly without throwing or NaN
    const hugeRow = makeCutoutRow("cut-huge", 500, {
      id: "huge-1",
      kind: "RECT_CUTOUT",
      through: true,
      widthMm: 200,
      heightMm: 300,
    });
    const hugeDraft = makeDraftWithRows([hugeRow]);
    const hugeBuilt = buildStudioScene(compileStudioDraft(hugeDraft), {
      scope: "active_row",
      activeRowId: "cut-huge",
      draft: hugeDraft,
    });
    const hugeMain = collectMeshes(hugeBuilt.rootGroup).find(
      (m) => m.userData?.isPrimaryMesh === true,
    )!;
    const hugePos = hugeMain.geometry.getAttribute("position");
    expect(hugePos.count).toBeGreaterThan(sharpCount);
    for (let i = 0; i < hugePos.count; i++) {
      expect(Number.isFinite(hugePos.getX(i))).toBe(true);
      expect(Number.isFinite(hugePos.getY(i))).toBe(true);
      expect(Number.isFinite(hugePos.getZ(i))).toBe(true);
    }
    disposeThreeHierarchy(hugeBuilt.scene);
  });
});
