import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as THREE from "three";
import { createDefaultDesignLayers } from "@warehouse-os/wood-engine";
import { InspectorVolumeStackPanel } from "../InspectorVolumeStackPanel";
import { Stage2DBlueprintSvg } from "../Stage2DBlueprintSvg";
import { Stage2DLiveZSectionBar } from "../Stage2DLiveZSectionBar";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { createKardoWorkshopStandards, createPresetRow } from "../studio-presets";
import {
  createDefaultStudioDraft,
  resolveRowFaceFeatures,
  resolveRowPositiveVolumes,
  useStudioStore,
} from "../studio-store";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn((url: string) => {
    if (url.includes("/revisions")) return Promise.resolve([]);
    return Promise.resolve({ templates: [] });
  }),
}));

const DOOR_ID = "vol-door-1";

function setupDoorDraft() {
  const door = createPresetRow("door_plain", {
    rowId: DOOR_ID,
    rowOrder: 0,
    thicknessMm: 18,
  });
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft("vol-order"),
      workshopStandards: createKardoWorkshopStandards(),
      layers: createDefaultDesignLayers(),
      rows: [door],
    });
    useStudioStore.getState().setActiveRow(DOOR_ID);
  });
}

const st = () => useStudioStore.getState();
const doorRow = () => st().draft.rows.find((r) => r.studioRowId === DOOR_ID)!;

function collectPositiveMeshes(rootGroup: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  rootGroup.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.userData?.positiveVolumeId) {
      found.push(obj as THREE.Mesh);
    }
  });
  return found;
}

describe("± Volume Stack (Positive +Z & Negative -Z) + Live Z-Section Bar + 2D/3D", () => {
  beforeEach(() => setupDoorDraft());
  afterEach(() => cleanup());

  it("quick-adds all 3 positive volumes and negative features into unified stack and real BOM", () => {
    render(<InspectorVolumeStackPanel />);

    fireEvent.click(screen.getByTestId("quick-add-raised-pad"));
    fireEvent.click(screen.getByTestId("quick-add-applied-molding"));
    fireEvent.click(screen.getByTestId("quick-add-positive-slats"));
    fireEvent.click(screen.getByTestId("quick-add-pocket"));
    fireEvent.click(screen.getByTestId("quick-add-circular-hole"));
    fireEvent.click(screen.getByTestId("quick-add-corner-notch"));

    const posVols = resolveRowPositiveVolumes(doorRow(), null);
    const negFeats = resolveRowFaceFeatures(doorRow(), null);
    expect(posVols).toHaveLength(3);
    expect(negFeats).toHaveLength(3);

    for (const pv of posVols) {
      expect(screen.getByTestId(`volume-stack-row-${pv.id}`)).toBeTruthy();
    }
    for (const ff of negFeats) {
      expect(screen.getByTestId(`volume-stack-row-${ff.id}`)).toBeTruthy();
    }

    const compiledRow = st().compiledPlan.rows[0]!;
    expect(compiledRow.bomItems.some((b) => b.partKey.startsWith("pos-pad-"))).toBe(true);
    expect(compiledRow.bomItems.some((b) => b.partKey.startsWith("pos-molding-h-"))).toBe(true);
    expect(compiledRow.bomItems.some((b) => b.partKey.startsWith("pos-slats-"))).toBe(true);
  });

  it("supports align center, front<->back flip, lock guard, duplicate, delete, and display-only eye toggle", () => {
    render(<InspectorVolumeStackPanel />);
    fireEvent.click(screen.getByTestId("quick-add-raised-pad"));
    const pad = resolveRowPositiveVolumes(doorRow(), null)[0]!;
    expect(pad.face).toBe("FRONT");

    // Flip face FRONT -> BACK
    fireEvent.click(screen.getByTestId(`vol-flip-face-${pad.id}`));
    expect(resolveRowPositiveVolumes(doorRow(), null)[0]!.face).toBe("BACK");

    // Align center
    fireEvent.click(screen.getByTestId(`vol-align-center-${pad.id}`));
    const centeredPad = resolveRowPositiveVolumes(doorRow(), null)[0]!;
    expect(centeredPad.kind).toBe("RAISED_PAD");
    if (centeredPad.kind === "RAISED_PAD") {
      expect(centeredPad.centered).toBe(true);
    }

    // Lock prevents delete & flips disabled state
    fireEvent.click(screen.getByTestId(`vol-lock-${pad.id}`));
    expect(resolveRowPositiveVolumes(doorRow(), null)[0]!.locked).toBe(true);
    expect((screen.getByTestId(`vol-delete-${pad.id}`) as HTMLButtonElement).disabled).toBe(true);

    // Eye toggle hides visually in 2D/3D while keeping BOM intact
    fireEvent.click(screen.getByTestId(`vol-eye-${pad.id}`));
    expect(resolveRowPositiveVolumes(doorRow(), null)[0]!.hidden).toBe(true);
    expect(
      st().compiledPlan.rows[0]!.bomItems.some((b) => b.partKey === `pos-pad-${pad.id}`),
    ).toBe(true);

    const hiddenScene = buildStudioScene(st().compiledPlan, {
      draft: st().draft,
      scope: "active_row",
      activeRowId: DOOR_ID,
    });
    expect(collectPositiveMeshes(hiddenScene.rootGroup)).toHaveLength(0);
    disposeThreeHierarchy(hiddenScene.scene);

    // Duplicate & delete copy after unlocking
    fireEvent.click(screen.getByTestId(`vol-dup-${pad.id}`));
    expect(resolveRowPositiveVolumes(doorRow(), null)).toHaveLength(2);
    const secondId = resolveRowPositiveVolumes(doorRow(), null)[1]!.id;
    fireEvent.click(screen.getByTestId(`vol-delete-${secondId}`));
    expect(resolveRowPositiveVolumes(doorRow(), null)).toHaveLength(1);
  });

  it("renders Stage2DLiveZSectionBar with accurate +Z/-Z/web telemetry and BLOCKED alert on front/back piercing collision", () => {
    act(() => {
      st().upsertPositiveVolume(DOOR_ID, null, {
        id: "bar-pad",
        kind: "RAISED_PAD",
        refEdgeX: "LEFT",
        refEdgeY: "BOTTOM",
        xMm: 100,
        yMm: 100,
        centered: false,
        widthMm: 180,
        heightMm: 220,
        thicknessMm: 16,
        cornerRadiusMm: 0,
        face: "FRONT",
        mountMethod: "GLUE_PRESS",
      });
      st().upsertFaceFeature(DOOR_ID, null, {
        id: "front-cut",
        kind: "RECT_CUTOUT",
        refEdgeX: "LEFT",
        refEdgeY: "BOTTOM",
        xMm: 100,
        yMm: 100,
        centered: false,
        widthMm: 140,
        heightMm: 140,
        cornerRadiusMm: 4,
        face: "FRONT",
        through: false,
        depthMm: 6,
      });
      st().upsertFaceFeature(DOOR_ID, null, {
        id: "back-cut",
        kind: "CIRCULAR_HOLE",
        refEdgeX: "LEFT",
        refEdgeY: "BOTTOM",
        xMm: 160,
        yMm: 160,
        diameterMm: 35,
        face: "BACK",
        through: false,
        depthMm: 13,
      });
    });

    render(<Stage2DLiveZSectionBar row={doorRow()} activeFaceId={null} />);
    const bar = screen.getByTestId("live-z-section-bar");
    expect(bar.getAttribute("data-web-status")).toBe("BLOCKED");
    expect(screen.getByTestId("live-z-bar-web-badge").textContent).toContain("-1mm");
  });

  it("renders protruding 3D meshes and 2D SVG positive volumes cleanly", () => {
    act(() => {
      st().upsertPositiveVolume(DOOR_ID, null, {
        id: "pad-3d",
        kind: "RAISED_PAD",
        refEdgeX: "LEFT",
        refEdgeY: "BOTTOM",
        xMm: 120,
        yMm: 140,
        centered: false,
        widthMm: 200,
        heightMm: 300,
        thicknessMm: 16,
        cornerRadiusMm: 8,
        face: "FRONT",
        mountMethod: "MITER_BOX",
      });
      st().upsertPositiveVolume(DOOR_ID, null, {
        id: "mold-3d",
        kind: "APPLIED_MOLDING",
        margins: { top: 40, bottom: 40, left: 40, right: 40 },
        moldingWidthMm: 30,
        thicknessMm: 12,
        miterCorners: true,
        face: "FRONT",
      });
    });

    const compiledRow = st().compiledPlan.rows[0]!;
    render(
      <Stage2DBlueprintSvg
        row={doorRow()}
        compiledRow={compiledRow}
        activeFaceId={null}
        activeZoneId={null}
        onSelectZone={() => undefined}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("stage2d-positive-volumes")).toBeTruthy();
    expect(screen.getByTestId("blueprint-positive-pad-3d-pad")).toBeTruthy();
    expect(screen.getByTestId("blueprint-positive-mold-3d-top")).toBeTruthy();

    const built = buildStudioScene(st().compiledPlan, {
      draft: st().draft,
      scope: "active_row",
      activeRowId: DOOR_ID,
    });
    const pvMeshes = collectPositiveMeshes(built.rootGroup);
    // 1 pad + 4 molding bars = 5 meshes
    expect(pvMeshes).toHaveLength(5);
    const padMesh = pvMeshes.find((m) => m.userData.positiveVolumeId === "pad-3d")!;
    expect(padMesh.userData.thicknessMm).toBe(16);
    expect(padMesh.position.z).toBeCloseTo(18 / 2 + 16 / 2, 1);
    disposeThreeHierarchy(built.scene);
  });
});
