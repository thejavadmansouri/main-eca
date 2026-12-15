import * as React from 'react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type StudioColumnRowSpec,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import { applySceneDisplayMode, buildStudioScene, disposeThreeHierarchy } from '../three-scene-builder';
import { Stage2DTopPlanSvg } from '../Stage2DTopPlanSvg';
import { InspectorColumnCurveTab } from '../InspectorColumnCurveTab';
import { StudioViewer3D } from '../StudioViewer3D';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

function makeVerifiedStandards() {
  const std = initialWorkshopStandards();
  for (const key of CALIBRATION_KEYS) {
    std.calibration!.standards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return {
    ...std,
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
  };
}

function makeOctagonPlatesDraft(platesConfig?: StudioColumnRowSpec['platesConfig']): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-UI-PLATES',
    workshopStandards: makeVerifiedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'بلوط ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرسازی ۱۶ میل',
      thicknessMm: 16,
    },
    rows: [
      {
        studioRowId: 'col-oct-1',
        rowOrder: 0,
        label: 'ستون ۸ ضلعی آزمایشی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'RAL 9016',
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
            heightMm: 2400,
            thicknessMm: 18,
            generateBulkheads: true,
          },
          ...(platesConfig ? { platesConfig } : {}),
        },
      },
    ],
  };
}

describe('Deliverable 2: Real 3D ExtrudeGeometry, 2D Top Plan, Visibility & ColumnPlatesManager UI', () => {
  beforeEach(() => {
    act(() => {
      useStudioStore.getState().loadDraft(createDefaultStudioDraft('ORD-RESET'));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('builds ExtrudeGeometry (not BoxGeometry) with exact 420/363 bounds for 8-sided caps & bulkheads and handles display-only hide/isolate/xray', () => {
    const draft = makeOctagonPlatesDraft({
      heightMode: 'FIXED_TOTAL_HEIGHT',
      bulkheadDefaults: { inheritanceMode: 'INHERIT' },
      topCap: { enabled: true, fitMode: 'OVERLAY', overhangMm: 10, materialRole: 'VISIBLE_FACADE' },
      bottomCap: { enabled: true, fitMode: 'INSET', materialRole: 'VISIBLE_FACADE' },
    });
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: draft.orderId! });
    const built = buildStudioScene(plan, { draft });

    built.scene.updateMatrixWorld(true);

    const findGroupByKey = (key: string): THREE.Object3D | undefined => {
      let found: THREE.Object3D | undefined;
      built.rootGroup.traverse(obj => {
        if (obj.userData?.partKind === 'COMPONENT' && obj.userData?.partKey === key) {
          found = obj;
        }
      });
      return found;
    };

    const topCapGroup = findGroupByKey('top-cap');
    const bottomCapGroup = findGroupByKey('bottom-cap');
    const bh1Group = findGroupByKey('bulkhead-1');
    const stave0Group = findGroupByKey('stave-0');

    expect(topCapGroup).toBeTruthy();
    expect(bottomCapGroup).toBeTruthy();
    expect(bh1Group).toBeTruthy();
    expect(stave0Group).toBeTruthy();

    const getPrimaryMesh = (g: THREE.Object3D): THREE.Mesh =>
      g.children.find(c => c.userData?.isPrimaryMesh) as THREE.Mesh;

    const topCapMesh = getPrimaryMesh(topCapGroup!);
    const bottomCapMesh = getPrimaryMesh(bottomCapGroup!);
    const bh1Mesh = getPrimaryMesh(bh1Group!);

    expect(topCapMesh.geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
    expect(bottomCapMesh.geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
    expect(bh1Mesh.geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
    expect(topCapMesh.userData.materialRole).toBe('VISIBLE_FACADE');
    expect(bh1Mesh.userData.materialRole).toBe('VISIBLE_FACADE');

    const topBox = new THREE.Box3().setFromObject(topCapMesh);
    const bh1Box = new THREE.Box3().setFromObject(bh1Mesh);
    const topSize = topBox.getSize(new THREE.Vector3());
    const bh1Size = bh1Box.getSize(new THREE.Vector3());

    expect(Math.round(topSize.x)).toBe(420);
    expect(Math.round(topSize.z)).toBe(420);
    expect(Math.round(bh1Size.x)).toBe(363);
    expect(Math.round(bh1Size.z)).toBe(363);
    expect(Math.round(topBox.getCenter(new THREE.Vector3()).y)).toBe(2391);

    // Display-only hide
    applySceneDisplayMode(built.rootGroup, 'finished', 0, {
      hiddenPartKeys: new Set(['top-cap']),
    });
    expect(topCapGroup!.visible).toBe(false);
    expect(bh1Group!.visible).toBe(true);

    // Display-only isolate
    applySceneDisplayMode(built.rootGroup, 'finished', 0, {
      isolatedPartKey: 'bulkhead-1',
    });
    expect(bh1Group!.visible).toBe(true);
    expect(topCapGroup!.visible).toBe(false);
    expect(stave0Group!.visible).toBe(false);

    // Body X-ray transparency leaves bulkheads opaque
    applySceneDisplayMode(built.rootGroup, 'finished', 0, {
      xrayBody: true,
    });
    const staveMesh = getPrimaryMesh(stave0Group!);
    expect((staveMesh.material as THREE.MeshStandardMaterial).transparent).toBe(true);
    expect((staveMesh.material as THREE.MeshStandardMaterial).opacity).toBeLessThan(0.5);
    expect((bh1Mesh.material as THREE.MeshStandardMaterial).opacity).toBe(1);

    disposeThreeHierarchy(built.scene);
  });

  it('renders bulkhead and overhanging cap contours in Stage2DTopPlanSvg', () => {
    const draft = makeOctagonPlatesDraft({
      topCap: { enabled: true, fitMode: 'OVERLAY', overhangMm: 10 },
    });
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: draft.orderId! });
    const row = draft.rows[0]!;
    const compiledRow = plan.rows[0]!;

    render(
      <Stage2DTopPlanSvg
        row={row}
        compiledRow={compiledRow}
        activeFaceId={null}
        onSelectFace={() => {}}
        displayUnit="mm"
      />,
    );

    expect(screen.getByTestId('top-plan-bulkhead-contour')).toBeTruthy();
    expect(screen.getByTestId('top-plan-cap-overhang-contour')).toBeTruthy();
  });

  it('supports top/bottom caps, heightMode, 1-click inherit body, multi-select batch thickness edit, and persistent IDs in InspectorColumnCurveTab', () => {
    const draft = makeOctagonPlatesDraft();
    act(() => {
      useStudioStore.getState().loadDraft(draft);
      useStudioStore.getState().setActiveRow('col-oct-1');
    });

    render(<InspectorColumnCurveTab />);

    // 1. Expand Top Cap and switch to OVERLAY + 10mm overhang
    const topCapBtn = screen
      .getByTestId('column-top-cap-section')
      .querySelector('button')!;
    fireEvent.click(topCapBtn);

    fireEvent.change(screen.getByTestId('top-cap-fit-mode'), {
      target: { value: 'OVERLAY' },
    });
    const overhangInput = screen.getByTestId('top-cap-overhang') as HTMLInputElement;
    fireEvent.change(overhangInput, { target: { value: '10' } });
    fireEvent.blur(overhangInput);

    let plan = useStudioStore.getState().compiledPlan;
    let row0 = plan.rows[0]!;
    expect(row0.bomItems.some(b => b.partKey === 'top-cap')).toBe(true);
    // Default heightMode = FIXED_TOTAL_HEIGHT -> 2400 - 18 = 2382mm
    expect(row0.bomItems.find(b => b.partKey === 'stave-0')?.finishedDims.heightMm).toBe(2382);

    // 2. Switch heightMode to FIXED_BODY_HEIGHT -> stave becomes 2400mm
    fireEvent.change(screen.getByTestId('column-height-mode-select'), {
      target: { value: 'FIXED_BODY_HEIGHT' },
    });
    plan = useStudioStore.getState().compiledPlan;
    row0 = plan.rows[0]!;
    expect(row0.bomItems.find(b => b.partKey === 'stave-0')?.finishedDims.heightMm).toBe(2400);
    expect(row0.bomItems.find(b => b.partKind === 'SUB_ASSEMBLY')?.finishedDims.heightMm).toBe(2418);

    // 3. One-click inherit body
    fireEvent.click(screen.getByTestId('col-bulkheads-inherit-body'));
    plan = useStudioStore.getState().compiledPlan;
    const bh1 = plan.rows[0]!.bomItems.find(b => b.partKey === 'bulkhead-1')!;
    expect(bh1.materialRole).toBe('VISIBLE_FACADE');
    expect(bh1.materialId).toBe('oak_18');
    expect(bh1.finish).toBe('RAL 9016');

    // 4. Multi-select batch edit thickness on bulkhead-1 & bulkhead-2
    fireEvent.click(screen.getByTestId('bulkhead-select-bulkhead-1'));
    fireEvent.click(screen.getByTestId('bulkhead-select-bulkhead-2'));
    expect(screen.getByTestId('bulkhead-batch-bar')).toBeTruthy();

    const batchThick = screen.getByTestId('bulkhead-batch-thickness') as HTMLInputElement;
    fireEvent.change(batchThick, { target: { value: '25' } });
    fireEvent.blur(batchThick);
    fireEvent.click(screen.getByTestId('bulkhead-batch-apply-thickness'));

    plan = useStudioStore.getState().compiledPlan;
    expect(plan.rows[0]!.bomItems.find(b => b.partKey === 'bulkhead-1')?.thicknessMm).toBe(25);
    expect(plan.rows[0]!.bomItems.find(b => b.partKey === 'bulkhead-2')?.thicknessMm).toBe(25);
    expect(plan.rows[0]!.bomItems.find(b => b.partKey === 'bulkhead-3')?.thicknessMm).toBe(18);

    // 5. Add manual bulkhead & delete middle bulkhead while preserving custom IDs
    fireEvent.click(screen.getByTestId('col-add-manual-bulkhead'));
    const stateAfterAdd = useStudioStore.getState();
    const manualItems = (stateAfterAdd.draft.rows[0]!.spec as StudioColumnRowSpec).platesConfig!.bulkheadItems!;
    const addedId = manualItems[manualItems.length - 1]!.id;
    expect(screen.getByTestId('selected-bulkhead-editor')).toBeTruthy();

    const customThickInput = screen.getByTestId(`plate-thickness-${addedId}`) as HTMLInputElement;
    fireEvent.change(customThickInput, { target: { value: '30' } });
    fireEvent.blur(customThickInput);

    // Delete bulkhead-2
    fireEvent.click(screen.getByTestId('bulkhead-delete-bulkhead-2'));
    plan = useStudioStore.getState().compiledPlan;
    expect(plan.rows[0]!.bomItems.some(b => b.partKey === 'bulkhead-2')).toBe(false);
    expect(plan.rows[0]!.bomItems.find(b => b.partKey === addedId)?.thicknessMm).toBe(30);
  });

  it('shows xray-body control in StudioViewer3D for COLUMN rows without crashing', () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeOctagonPlatesDraft());
      useStudioStore.getState().setActiveRow('col-oct-1');
    });

    render(<StudioViewer3D />);
    const xrayBtn = screen.getByTestId('viewer3d-xray-body');
    expect(xrayBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(xrayBtn);
    expect(xrayBtn.getAttribute('aria-pressed')).toBe('true');
  });
});
