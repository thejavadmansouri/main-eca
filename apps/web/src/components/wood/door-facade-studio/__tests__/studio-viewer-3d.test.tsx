import * as React from 'react';
import * as THREE from 'three';
import type { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import {
  applySceneDisplayMode,
  buildStudioScene,
  computeCameraPoseForPreset,
  disposeThreeHierarchy,
} from '../three-scene-builder';
import {
  clearSavedViewer3DCameraPoses,
  computeFocusPoseForBox3,
  shouldResetCameraOnSceneUpdate,
  StudioViewer3D,
} from '../StudioViewer3D';
import { StudioViewer3DLazy } from '../StudioViewer3DLazy';
import { createPieceHover, findPickedPiece, outlinePickedPiece, pieceInstance } from '../picked-part-outline';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

function makeVerifiedStandards() {
  const std = initialWorkshopStandards();
  for (const key of CALIBRATION_KEYS) {
    std.calibration!.standards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return std;
}

function makeViewerTestDraft(): StudioDraft {
  // 13-piece CUSTOMER_CUTLIST composite column: 3 + 4 + 4 + 2 = 13 pieces
  const cutlistStrips = [
    { id: 'front-stile', widthMm: 120, heightMm: 2400, quantity: 3, thicknessMm: 18 },
    { id: 'side-panel', widthMm: 200, heightMm: 2400, quantity: 4, thicknessMm: 18 },
    { id: 'inner-cleat', widthMm: 90, heightMm: 2400, quantity: 4, thicknessMm: 18, faceRole: 'HIDDEN_WALL' as const },
    { id: 'back-cover', widthMm: 180, heightMm: 2400, quantity: 2, thicknessMm: 18, faceRole: 'HIDDEN_WALL' as const },
  ];

  return {
    draftVersion: 2,
    orderId: 'ORD-VIEWER-3D-TEST',
    workshopStandards: makeVerifiedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'بلوط ۱۸',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [
      {
        studioRowId: 'Row-Door-Hinge',
        rowOrder: 0,
        label: 'درب شیکر گازورخور',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          grainDirection: 'LENGTHWISE',
          hasHingeCup: true,
          hingeCupDepthMm: 12.5,
          hingeSide: 'left',
          hingeCount: 3,
          canvas: {
            faceId: 'door-face-1',
            margins: { top: 55, bottom: 55, left: 55, right: 55 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 10,
            zones: [
              { id: 'z-top', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 },
              { id: 'z-bot', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Col-8',
        rowOrder: 1,
        label: 'ستون ۸ وجهی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 420,
            diameterType: 'INSCRIBED',
            heightMm: 2400,
            thicknessMm: 18,
            hiddenFaces: ['face-6', 'face-7'],
            faces: [
              {
                faceId: 'face-0',
                margins: { top: 40, bottom: 40, left: 20, right: 20 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'c8-z0', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
              },
              {
                faceId: 'face-1',
                margins: { top: 40, bottom: 40, left: 20, right: 20 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'c8-z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLUTED', depthMm: 3 }],
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Col-Cutlist-13',
        rowOrder: 2,
        label: 'ستون ۱۳ تکه کات‌لیست مشتری',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: cutlistStrips,
          },
        },
      },
      {
        studioRowId: 'Row-Curve-53',
        rowOrder: 3,
        label: 'قوس ۵+۳ با درز متناوب',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          maxSheetSpanMmFallback: 900,
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 1200,
            seams: { minStaggerMm: 200, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 500,
              curveStartMm: 0,
              curveEndMm: 1570,
              sweepDeg: 180,
              curvatureDirection: 'CONCAVE',
              skin: { method: '5+3' },
            },
          },
        },
      },
      {
        studioRowId: 'Row-Curve-Double-Faceted',
        rowOrder: 4,
        label: 'قوس دولبه سگمنتال',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          maxSheetSpanMmFallback: 2400,
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 1100,
            seams: { minStaggerMm: 200, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 480,
              curveStartMm: 0,
              curveEndMm: 1200,
              sweepDeg: 140,
              skin: { method: 'SEGMENTED_FACETED', segmentCount: 6, segmentThicknessMm: 18 },
            },
            secondArc: {
              finishedRadiusMm: 400,
              curveStartMm: 0,
              curveEndMm: 1000,
              sweepDeg: 120,
              skin: { method: 'SEGMENTED_FACETED', segmentCount: 5, segmentThicknessMm: 18 },
            },
          },
        },
      },
    ],
  };
}

describe('2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder', () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(makeViewerTestDraft());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
  });

  it('builds Door (FLAT_PANEL) with 35mm HINGE_CUP cylinders on back face and CNC outlines from resolvedFaceCanvases', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Door-Hinge',
      displayMode: 'finished',
    });

    expect(built.rowGroups).toHaveLength(1);
    const doorGroup = built.rowGroups[0]!;

    const hingeMeshes: THREE.Mesh[] = [];
    const canvasGroups: THREE.Object3D[] = [];
    const recessMeshes: THREE.Object3D[] = [];

    doorGroup.traverse(obj => {
      if (obj.userData?.jointKind === 'HINGE_CUP') {
        hingeMeshes.push(obj as THREE.Mesh);
      }
      if (obj.userData?.canvasOutline) {
        canvasGroups.push(obj);
      }
      if (obj.userData?.cncRecess) {
        recessMeshes.push(obj);
      }
    });

    expect(hingeMeshes).toHaveLength(3);
    for (const hm of hingeMeshes) {
      expect(hm.userData.diameterMm).toBe(35);
      // Positioned on back face (negative Z)
      expect(hm.position.z).toBeLessThan(0);
    }
    expect(canvasGroups.length).toBeGreaterThanOrEqual(1);
    expect(recessMeshes.length).toBe(2);

    const primaryPlacement = doorGroup.children[0]!;
    expect(primaryPlacement.rotation.order).toBe('XYZ');
    expect(primaryPlacement.userData.axisConvention).toBe('RIGHT_HANDED_Y_UP_MM');

    disposeThreeHierarchy(built.scene);
  });

  it('builds 8-sided Column with F1..F8 independent faces, MITER markers, HIDDEN_WALL role, and bulkheads', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Col-8',
      displayMode: 'engineering',
    });

    const colGroup = built.rowGroups[0]!;
    const staveNodes: THREE.Object3D[] = [];
    const bulkheadNodes: THREE.Object3D[] = [];
    const miterMarkers: THREE.Object3D[] = [];
    const canvasGroups: THREE.Object3D[] = [];

    for (const child of colGroup.children) {
      if (child.userData?.partKind === 'COMPONENT') {
        const key = String(child.userData.partKey ?? '');
        if (key.includes('bh') || key.includes('bulkhead')) {
          bulkheadNodes.push(child);
        } else {
          staveNodes.push(child);
        }
      }
    }

    colGroup.traverse(obj => {
      if (obj.userData?.jointKind === 'MITER') miterMarkers.push(obj);
      if (obj.userData?.canvasOutline) canvasGroups.push(obj);
    });

    expect(staveNodes).toHaveLength(8);
    expect(bulkheadNodes.length).toBeGreaterThanOrEqual(2);
    expect(miterMarkers).toHaveLength(16); // 2 miter joints per stave * 8 staves
    expect(canvasGroups.length).toBeGreaterThanOrEqual(2);

    const hiddenStaves = staveNodes.filter(n => n.userData.materialRole === 'HIDDEN_SUBSTRUCTURE');
    const visibleStaves = staveNodes.filter(n => n.userData.materialRole === 'VISIBLE_FACADE');
    expect(hiddenStaves).toHaveLength(2);
    expect(visibleStaves).toHaveLength(6);

    // Distinct spatial positions around octagon
    const uniquePosSignatures = new Set(
      staveNodes.map(n => `${Math.round(n.position.x)},${Math.round(n.position.z)}`),
    );
    expect(uniquePosSignatures.size).toBe(8);

    disposeThreeHierarchy(built.scene);
  });

  it('builds 13-pc CUSTOMER_CUTLIST Column in DETACHED_PARTS non-overlapping rack layout', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Col-Cutlist-13',
      displayMode: 'finished',
    });

    const colGroup = built.rowGroups[0]!;
    const stripNodes = colGroup.children.filter(c => c.userData?.partKind === 'COMPONENT');
    expect(stripNodes).toHaveLength(13);

    for (const node of stripNodes) {
      expect(node.userData.placementMode).toBe('DETACHED_PARTS');
    }

    // Verify monotonically increasing non-overlapping X rack positions
    const sortedXs = stripNodes.map(n => n.position.x).sort((a, b) => a - b);
    for (let i = 1; i < sortedXs.length; i++) {
      expect(sortedXs[i]! - sortedXs[i - 1]!).toBeGreaterThan(80);
    }

    disposeThreeHierarchy(built.scene);
  });

  it('builds Curve/Arch 5+3 stacked skins + ribs + studs + aux double studs and DOUBLE_EDGE SEGMENTED_FACETED both arcs', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });

    // 1. Concave 5+3 arch with seams & auxiliary double studs
    const built53 = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Curve-53',
      displayMode: 'engineering',
    });
    const curve53Group = built53.rowGroups[0]!;
    const keys53 = curve53Group.children.map(c => String(c.userData?.partKey ?? ''));

    expect(keys53.some(k => k.includes('layer-0'))).toBe(true);
    expect(keys53.some(k => k.includes('layer-1'))).toBe(true);
    expect(keys53.some(k => k.includes('rib'))).toBe(true);
    expect(keys53.some(k => k.includes('-stud-'))).toBe(true);
    expect(keys53.some(k => k.includes('aux-stud'))).toBe(true);

    // 2. DOUBLE_EDGE SEGMENTED_FACETED arch
    const builtDouble = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Curve-Double-Faceted',
      displayMode: 'finished',
    });
    const doubleGroup = builtDouble.rowGroups[0]!;
    const arc0Staves = doubleGroup.children.filter(c =>
      String(c.userData?.partKey ?? '').startsWith('arc0-stave-'),
    );
    const arc1Staves = doubleGroup.children.filter(c =>
      String(c.userData?.partKey ?? '').startsWith('arc1-stave-'),
    );

    expect(arc0Staves).toHaveLength(6);
    expect(arc1Staves).toHaveLength(5);
    // Arc 0 sits on +Z, Arc 1 sits on -Z
    expect(arc0Staves[0]!.position.z).toBeGreaterThan(0);
    expect(arc1Staves[0]!.position.z).toBeLessThan(0);

    disposeThreeHierarchy(built53.scene);
    disposeThreeHierarchy(builtDouble.scene);
  });

  it('previews only the latest pointer target per frame and keeps the selected copy blue', () => {
    vi.useFakeTimers();
    const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const b = a.clone();
    const selected = outlinePickedPiece(a);
    const draw = vi.fn();
    const hit = vi.fn((e: PointerEvent) => e.clientX > 10 ? b : null);
    const hover = createPieceHover(hit, draw);
    const move = (clientX: number) => hover.move(new PointerEvent('pointermove', { clientX }));
    try {
      move(0);
      move(20);
      vi.advanceTimersToNextFrame();
      expect(hit).toHaveBeenCalledOnce();
      const blue = a.children[0] as LineSegments2;
      const yellow = b.children[0] as LineSegments2;
      expect(blue.material.color.getHex()).toBe(0x2997ff);
      expect(yellow.material.color.getHex()).toBe(0xffd45e);
      expect(yellow.userData.isSelectionOutline).toBe(true);
      move(21);
      vi.advanceTimersToNextFrame();
      expect(b.children[0]).toBe(yellow);
      expect(draw).toHaveBeenCalledOnce();
      move(0);
      vi.advanceTimersToNextFrame();
      expect(b.children).toHaveLength(0);
      expect(a.children[0]).toBe(blue);
    } finally {
      hover.clear();
      selected();
      disposeThreeHierarchy(a);
      vi.useRealTimers();
    }
  });

  it('cancels pending hover on leave and ignores dragging and touch input', () => {
    vi.useFakeTimers();
    const hit = vi.fn(() => null);
    const hover = createPieceHover(hit, vi.fn());
    try {
      hover.move(new PointerEvent('pointermove'));
      hover.clear();
      vi.advanceTimersToNextFrame();
      hover.move(new PointerEvent('pointermove', { buttons: 1 }));
      vi.advanceTimersToNextFrame();
      hover.move(new PointerEvent('pointermove', { pointerType: 'touch' }));
      vi.advanceTimersToNextFrame();
      expect(hit).not.toHaveBeenCalled();
    } finally {
      hover.clear();
      vi.useRealTimers();
    }
  });

  it('outlines only one physical copy, keeps its finish, and releases the overlay on clear', () => {
    const draft = makeViewerTestDraft();
    const door = draft.rows[0]!;
    door.quantity = 2;
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, { draft, activeRowId: door.studioRowId });
    const panels = built.rowGroups[0]!.children.filter(c => c.userData.partKey === 'panel');
    expect(panels).toHaveLength(2);
    const pick = { rowId: door.studioRowId, partKey: 'panel', instance: pieceInstance(panels[1]!) };
    const piece = findPickedPiece(built.rootGroup, pick)!;
    expect(piece).toBe(panels[1]);
    expect(findPickedPiece(built.rootGroup, { ...pick, rowId: 'another' })).toBeUndefined();
    const primary = piece.children.find(c => c.userData.isPrimaryMesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const finish = primary.material.color.getHex();
    const edge = piece.children.find(c => c.userData.isEdgeOutline)!;
    const clear = outlinePickedPiece(piece);
    const line = edge.children[0] as THREE.Mesh;
    expect(line).toBeDefined();
    expect(panels[0]!.children.find(c => c.userData.isEdgeOutline)!.children).toHaveLength(0);
    const dispose = vi.spyOn(line.geometry, 'dispose');
    const hits: THREE.Intersection[] = [];
    line.raycast(new THREE.Raycaster(), hits);
    expect(hits).toHaveLength(0);
    applySceneDisplayMode(built.rootGroup, 'exploded', 60);
    expect(primary.material.color.getHex()).toBe(finish);
    expect(line.parent).toBe(edge);
    clear();
    expect(edge.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
    disposeThreeHierarchy(built.scene);
  });

  it('outlines a composite mesh without prebuilt edges and leaves its geometry intact', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(50, 80, 16), new THREE.MeshStandardMaterial());
    const original = vi.spyOn(mesh.geometry, 'dispose');
    const clear = outlinePickedPiece(mesh);
    expect(mesh.children).toHaveLength(1);
    clear();
    expect(mesh.children).toHaveLength(0);
    expect(original).not.toHaveBeenCalled();
    disposeThreeHierarchy(mesh);
  });

  it('applies Exploded View offsets along explosionVector and Engineering wireframe/markers cleanly', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, {
      scope: 'active_row',
      activeRowId: 'Row-Col-8',
      displayMode: 'finished',
    });

    const stave = built.rowGroups[0]!.children.find(
      c => c.userData?.partKind === 'COMPONENT' && !String(c.userData?.partKey).includes('bh'),
    )!;
    const basePos = { ...stave.userData.basePosition } as { x: number; y: number; z: number };
    const expVec = { ...stave.userData.explosionVector } as { dx: number; dy: number; dz: number };

    // Finished mode: engineering markers hidden, wireframe false, position == basePosition
    let primaryMat: THREE.MeshStandardMaterial | null = null;
    let engMarker: THREE.Object3D | null = null;
    stave.traverse(obj => {
      if (obj.userData?.isPrimaryMesh) primaryMat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (obj.userData?.engineeringOnly && !engMarker) engMarker = obj;
    });

    expect(primaryMat!.wireframe).toBe(false);
    expect(engMarker!.visible).toBe(false);
    expect(stave.position.x).toBeCloseTo(basePos.x, 4);

    // Engineering mode: wireframe true, markers visible
    applySceneDisplayMode(built.rootGroup, 'engineering', 0);
    expect(primaryMat!.wireframe).toBe(true);
    expect(engMarker!.visible).toBe(true);

    // Exploded mode at 50%
    applySceneDisplayMode(built.rootGroup, 'exploded', 50);
    expect(primaryMat!.wireframe).toBe(false);
    expect(engMarker!.visible).toBe(false);
    expect(stave.position.x).toBeCloseTo(basePos.x + expVec.dx * 0.5, 4);
    expect(stave.position.y).toBeCloseTo(basePos.y + expVec.dy * 0.5, 4);
    expect(stave.position.z).toBeCloseTo(basePos.z + expVec.dz * 0.5, 4);

    // Exploded mode at 100%
    applySceneDisplayMode(built.rootGroup, 'exploded', 100);
    expect(stave.position.x).toBeCloseTo(basePos.x + expVec.dx, 4);
    expect(stave.position.z).toBeCloseTo(basePos.z + expVec.dz, 4);

    // Return to finished mode resets positions
    applySceneDisplayMode(built.rootGroup, 'finished', 100);
    expect(stave.position.x).toBeCloseTo(basePos.x, 4);
    expect(stave.position.z).toBeCloseTo(basePos.z, 4);

    // Whole-order scope lays out all 5 rows without overlap
    const orderBuilt = buildStudioScene(plan, { scope: 'whole_order', displayMode: 'finished' });
    expect(orderBuilt.rowGroups).toHaveLength(5);
    for (let i = 1; i < orderBuilt.rowGroups.length; i++) {
      const prevBox = new THREE.Box3().setFromObject(orderBuilt.rowGroups[i - 1]!);
      const currBox = new THREE.Box3().setFromObject(orderBuilt.rowGroups[i]!);
      expect(currBox.min.x).toBeGreaterThan(prevBox.max.x);
    }

    // Camera presets compute distinct front / back / top / isometric poses
    const frontPose = computeCameraPoseForPreset('front', orderBuilt.boundsCenter, orderBuilt.boundsSize);
    const backPose = computeCameraPoseForPreset('back', orderBuilt.boundsCenter, orderBuilt.boundsSize);
    const topPose = computeCameraPoseForPreset('top', orderBuilt.boundsCenter, orderBuilt.boundsSize);
    expect(frontPose.position.z).toBeGreaterThan(orderBuilt.boundsCenter.z);
    expect(backPose.position.z).toBeLessThan(orderBuilt.boundsCenter.z);
    expect(topPose.position.y).toBeGreaterThan(orderBuilt.boundsCenter.y);

    disposeThreeHierarchy(built.scene);
    disposeThreeHierarchy(orderBuilt.scene);
  });

  it('disposes every BufferGeometry, Material, and Texture via disposeThreeHierarchy', () => {
    const plan = compileStudioDraftToOrderPlan(makeViewerTestDraft(), { orderId: 'ORD-VIEWER-3D-TEST' });
    const built = buildStudioScene(plan, { scope: 'active_row', activeRowId: 'Row-Door-Hinge' });

    // Attach a mock texture to verify texture disposal alongside geometry & material disposal
    const texDispose = vi.fn();
    const dummyTex = { dispose: texDispose } as unknown as THREE.Texture;
    built.scene.traverse(obj => {
      if (obj.userData?.isPrimaryMesh) {
        ((obj as THREE.Mesh).material as THREE.MeshStandardMaterial).map = dummyTex;
      }
    });

    const geomSpy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    const matSpy = vi.spyOn(THREE.Material.prototype, 'dispose');

    disposeThreeHierarchy(built.scene);

    expect(geomSpy).toHaveBeenCalled();
    expect(matSpy).toHaveBeenCalled();
    expect(texDispose).toHaveBeenCalled();
    expect(built.scene.children).toHaveLength(0);
  });

  it('renders StudioViewer3D with graceful WebGL fallback in jsdom, supports mode/explosion/camera/scope controls, and disposes on unmount', () => {
    const geomSpy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    const matSpy = vi.spyOn(THREE.Material.prototype, 'dispose');

    const { unmount } = render(<StudioViewer3D />);

    // Graceful WebGL-unavailable fallback in jsdom (no uncaught error)
    expect(screen.getByTestId('studio-viewer-3d')).toBeTruthy();
    expect(screen.getByTestId('viewer-3d-webgl-fallback')).toBeTruthy();
    expect(screen.getByTestId('viewer-3d-fallback-summary').textContent).toContain('تعداد ردیف نمایشی: 1');

    // Switch to Engineering mode
    fireEvent.click(screen.getByTestId('viewer3d-mode-engineering'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-display-mode')).toBe('engineering');
    expect(screen.queryByTestId('viewer3d-explosion-bar')).toBeNull();

    // Switch to Exploded mode -> slider appears & updates percentage
    fireEvent.click(screen.getByTestId('viewer3d-mode-exploded'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-display-mode')).toBe('exploded');
    expect(screen.getByTestId('viewer3d-explosion-bar')).toBeTruthy();
    const slider = screen.getByTestId('viewer3d-explosion-slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '85' } });
    expect(screen.getByTestId('viewer3d-explosion-value').textContent).toBe('85%');

    // Quick camera presets
    fireEvent.click(screen.getByTestId('viewer3d-camera-back'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-camera-preset')).toBe('back');
    fireEvent.click(screen.getByTestId('viewer3d-camera-front'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-camera-preset')).toBe('front');
    fireEvent.click(screen.getByTestId('viewer3d-camera-top'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-camera-preset')).toBe('top');

    // Row scope toggle -> whole order shows all 5 rows
    fireEvent.click(screen.getByTestId('viewer3d-scope-order'));
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-row-scope')).toBe('whole_order');
    expect(screen.getByTestId('viewer-3d-fallback-summary').textContent).toContain('تعداد ردیف نمایشی: 5');

    // Active row change via store updates viewer cleanly
    act(() => {
      useStudioStore.getState().setActiveRow('Row-Col-8');
    });
    fireEvent.click(screen.getByTestId('viewer3d-scope-active'));
    expect(screen.getByTestId('viewer-3d-fallback-summary').textContent).toContain('تعداد ردیف نمایشی: 1');

    // Unmount triggers complete Three.js hierarchy disposal
    unmount();
    expect(geomSpy).toHaveBeenCalled();
    expect(matSpy).toHaveBeenCalled();
  });

  it('renders StudioViewer3DLazy via next/dynamic without crashing', async () => {
    render(<StudioViewer3DLazy />);
    await waitFor(() => {
      expect(screen.getByTestId('studio-viewer-3d')).toBeTruthy();
    });
  });

  it('preserves 3D camera across same-row edits, provides reset-view & box focus helpers, and only resets when context changes', () => {
    clearSavedViewer3DCameraPoses();

    // Same row & scope across face clicks, PlusChoob pattern edits, or draft edits => never reset camera!
    const sameRowCtx = 'row:Row-Col-8:horizontal';
    expect(shouldResetCameraOnSceneUpdate(null, sameRowCtx)).toBe(true);
    expect(shouldResetCameraOnSceneUpdate(sameRowCtx, sameRowCtx)).toBe(false);

    // Switching row, scope, or curve orientation => context changes => reset/restore camera
    expect(shouldResetCameraOnSceneUpdate(sameRowCtx, 'row:Row-Door-Hinge:horizontal')).toBe(true);
    expect(shouldResetCameraOnSceneUpdate(sameRowCtx, 'whole_order:horizontal')).toBe(true);
    expect(shouldResetCameraOnSceneUpdate('row:Row-Curve-53:horizontal', 'row:Row-Curve-53:vertical_arch')).toBe(true);

    // Focused framing on a picked part Box3 targets its center along current view direction
    const box = new THREE.Box3(
      new THREE.Vector3(100, 0, -50),
      new THREE.Vector3(300, 2400, 50),
    );
    const camPos = new THREE.Vector3(200, 1200, 1200);
    const focusPose = computeFocusPoseForBox3(box, 45, 1.5, camPos);
    expect(focusPose.target.x).toBeCloseTo(200, 3);
    expect(focusPose.target.y).toBeCloseTo(1200, 3);
    expect(focusPose.target.z).toBeCloseTo(0, 3);
    expect(focusPose.position.z).toBeGreaterThan(focusPose.target.z);

    // Component renders reset camera button and stays mounted without losing row view on edits
    act(() => {
      useStudioStore.getState().setActiveRow('Row-Col-8');
    });
    render(<StudioViewer3D />);
    expect(screen.getByTestId('viewer3d-reset-camera')).toBeTruthy();

    act(() => {
      useStudioStore.getState().setActiveFace('face-2');
      useStudioStore.getState().applyPlusChoobModelToRowOrStave('Row-Col-8', 'DN 2030', 'face-2');
    });

    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-active-face-id')).toBe('face-2');
    expect(screen.getByTestId('viewer-3d-fallback-summary').textContent).toContain('Row-Col-8'.length ? 'تعداد ردیف نمایشی: 1' : '');
  });
});
