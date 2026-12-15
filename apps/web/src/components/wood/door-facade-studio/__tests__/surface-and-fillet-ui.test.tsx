import * as React from 'react';
import * as THREE from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  solveRectFilleted,
  type CanonicalOrderPlan,
  type RectFilletedSpec,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioDraft,
  type StudioFlatPanelSpec,
} from '@warehouse-os/wood-engine';
import { InspectorColumnCurveTab } from '../InspectorColumnCurveTab';
import { InspectorFaceCanvasTab } from '../InspectorFaceCanvasTab';
import { Stage2DBlueprintSvg } from '../Stage2DBlueprintSvg';
import { Stage2DSeamPlanSvg } from '../Stage2DSeamPlanSvg';
import { StudioBomTableTab } from '../StudioBomTableTab';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioInspector } from '../StudioInspector';
import { StudioToolDockRight } from '../StudioToolDockRight';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';
import { buildStudioScene } from '../three-scene-builder';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeBaseDraft(rows: StudioDraft['rows']): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-M5-UI',
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_18',
      materialType: 'ام‌دی‌اف خام ۱۸ میل',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      edgeBandsMm: { state: 'EXPLICIT_ZERO' },
    },
    rows,
  };
}

describe('M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar', () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft('ORD-M5-RESET'));
  });

  afterEach(() => {
    cleanup();
  });

  it('RECT_FILLETED: R20 blocked shows Persian DFM + 1-click SOLID_LAMINATED switch; R400 shows 180° semicircle badge; R100 builds 2D & 3D', () => {
    const rowR20 = createPresetRow('col_rect_filleted_r20', {
      rowId: 'col-rf-r20',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([rowR20]));
      useStudioStore.getState().setActiveRow('col-rf-r20');
      useStudioStore.getState().setActiveInspectorTab('column_curve');
    });

    const { unmount } = render(<InspectorColumnCurveTab />);
    expect(screen.getByTestId('rect-filleted-editor')).toBeTruthy();
    expect(screen.getByTestId('rect-filleted-dfm-blocked')).toBeTruthy();
    const altBtn = screen.getByTestId('rect-filleted-alt-btn-SOLID_LAMINATED');
    fireEvent.click(altBtn);

    const updatedColSpec = (
      useStudioStore.getState().draft.rows[0]?.spec as StudioColumnRowSpec
    ).columnSpec as { constructionMethod?: string };
    expect(updatedColSpec.constructionMethod).toBe('SOLID_LAMINATED');
    expect(screen.queryByTestId('rect-filleted-dfm-blocked')).toBeNull();
    unmount();

    // R400 exact 180° semicircle on 800×400
    const rowSemi = createPresetRow('col_rect_filleted_r400_semi', {
      rowId: 'col-rf-semi',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([rowSemi]));
      useStudioStore.getState().setActiveRow('col-rf-semi');
    });

    const { unmount: unmountSemi } = render(<InspectorColumnCurveTab />);
    expect(screen.getByTestId('rect-filleted-semicircle-badge').textContent).toContain('۱۸۰°');
    unmountSemi();

    render(
      <Stage2DSeamPlanSvg
        row={useStudioStore.getState().draft.rows[0]!}
        compiledRow={useStudioStore.getState().compiledPlan.rows[0]!}
        activeFaceId={null}
        onSelectFace={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId('stage2d-seam-plan-rect-filleted')).toBeTruthy();
    expect(screen.getByTestId('seam-plan-semicircle-badge').textContent).toContain('۱۸۰°');
    cleanup();

    // R100 builds 3D curved arcs + flat staves cleanly
    const rowR100 = createPresetRow('col_rect_filleted_r100', {
      rowId: 'col-rf-r100',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([rowR100]));
      useStudioStore.getState().setActiveRow('col-rf-r100');
    });
    const sceneR100 = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: 'col-rf-r100',
      draft: useStudioStore.getState().draft,
    });
    expect(sceneR100.componentCount).toBeGreaterThanOrEqual(4);
  });

  it('Phase 5 Drag & Drop Surface Objects + Scenario 8: LIGHT_LINER 18mm/8mm/10mm + FLUTED, pointer drag & remaining-web DFM', () => {
    const door = createPresetRow('door_shaker', {
      rowId: 'door-sc8',
      rowOrder: 0,
      thicknessMm: 18,
    });
    const doorSpec = door.spec as StudioFlatPanelSpec;
    doorSpec.widthMm = 600;
    doorSpec.heightMm = 2100;
    doorSpec.thicknessMm = 18;
    doorSpec.surface = {
      machiningOperations: [
        {
          id: 'fluted-sc8',
          kind: 'FLUTED',
          orientation: 'VERTICAL',
          grooveWidthMm: 8,
          depthMm: 4,
          pitchMm: 22,
          lineCount: 10,
          withFrame: false,
          margins: { top: 40, bottom: 40, left: 60, right: 60 },
        },
      ],
      surfaceElements: [
        {
          id: 'liner-sc8',
          kind: 'LIGHT_LINER',
          orientation: 'VERTICAL',
          refEdge: 'LEFT',
          offsetMm: 10,
          widthMm: 18,
          depthMm: 8,
          spanMode: 'FULL',
          startMarginMm: 0,
          endMarginMm: 0,
          variant: 'recessed',
        },
      ],
    };

    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([door]));
      useStudioStore.getState().setActiveRow('door-sc8');
    });

    render(
      <Stage2DBlueprintSvg
        row={useStudioStore.getState().draft.rows[0]!}
        compiledRow={useStudioStore.getState().compiledPlan.rows[0]!}
        activeFaceId="face-main"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );

    expect(screen.getByTestId('surface-objects-palette')).toBeTruthy();
    expect(screen.getByTestId('surface-obj-dim-line-liner-sc8')).toBeTruthy();
    expect(screen.getByTestId('surface-remaining-web-status').getAttribute('data-status')).toBe('OK');

    // Drag LIGHT_LINER horizontally via pointer events
    const objGroup = screen.getByTestId('surface-obj-liner-sc8');
    fireEvent.pointerDown(objGroup, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 130, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 130, clientY: 100, pointerId: 1 });

    const movedOffset = (
      useStudioStore.getState().draft.rows[0]?.spec as StudioFlatPanelSpec
    ).surface?.surfaceElements?.[0]?.offsetMm;
    expect(movedOffset).toBeGreaterThan(10);

    // Block when depthMm becomes 15mm on 18mm panel (remaining web 3mm < 5mm)
    const depthInput = screen.getByTestId('surface-obj-depth-input');
    fireEvent.change(depthInput, { target: { value: '15' } });
    expect(screen.getByTestId('surface-remaining-web-status').getAttribute('data-status')).toBe('BLOCKED');

    // Reset to 8mm and verify 3D surface features render
    fireEvent.change(depthInput, { target: { value: '8' } });
    const built3D = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: 'door-sc8',
      draft: useStudioStore.getState().draft,
    });
    let foundLinerMesh = false;
    built3D.rootGroup.traverse(obj => {
      if (obj.userData?.surfaceElementId === 'liner-sc8') foundLinerMesh = true;
    });
    expect(foundLinerMesh).toBe(true);
  });

  it('4-Layer InspectorFaceCanvasTab: PlusChoob catalog, KAF_TARASH 1-4 segments, LIGHT_LINER/STEEL_STRIP, and CAPITAL/SHELF/STEMWARE_RACK', () => {
    const door = createPresetRow('door_shaker', {
      rowId: 'door-4layer',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([door]));
      useStudioStore.getState().setActiveRow('door-4layer');
    });

    render(<InspectorFaceCanvasTab />);
    expect(screen.getByTestId('four-layer-surface-panel')).toBeTruthy();

    // Layer 1: Apply PlusChoob model
    fireEvent.click(screen.getByTestId('apply-pluschoob-btn'));
    expect(screen.getByTestId('applied-catalog-model-badge')).toBeTruthy();

    // Layer 2: Add KAF_TARASH & switch segments to 4
    fireEvent.click(screen.getByTestId('add-kaf-tarash-op-btn'));
    expect(screen.getByTestId('kaf-tarash-op-editor')).toBeTruthy();
    fireEvent.click(screen.getByTestId('kaf-tarash-seg-4'));
    const kafOp = (
      useStudioStore.getState().draft.rows[0]?.spec as StudioFlatPanelSpec
    ).surface?.machiningOperations?.find(o => o.kind === 'KAF_TARASH');
    expect(kafOp && 'segments' in kafOp ? kafOp.segments : null).toBe(4);

    // Layer 3: Add STEEL_STRIP
    fireEvent.click(screen.getByTestId('layer3-add-steel-btn'));
    expect(
      (useStudioStore.getState().draft.rows[0]?.spec as StudioFlatPanelSpec).surface?.surfaceElements
        ?.length,
    ).toBeGreaterThanOrEqual(1);

    // Layer 4: Add STEMWARE_RACK & change mode to INDEPENDENT_PART
    fireEvent.click(screen.getByTestId('add-accessory-STEMWARE_RACK'));
    const accSelect = screen.getByTestId('accessory-mode-stemware_rack-1') as HTMLSelectElement;
    expect(accSelect.value).toBe('HARDWARE_ACCESSORY');
    fireEvent.change(accSelect, { target: { value: 'INDEPENDENT_PART' } });
    expect(
      (useStudioStore.getState().draft.rows[0]?.spec as StudioFlatPanelSpec).surface
        ?.independentAccessories?.[0]?.mode,
    ).toBe('INDEPENDENT_PART');
  });

  it('StudioBomTableTab: renders 3-layer blanks, finishedPieces, assemblyGroups, consumables & accessories', () => {
    const colRow = createPresetRow('col_customer_6stave', {
      rowId: 'col-bom-test',
      rowOrder: 0,
      thicknessMm: 16,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([colRow]));
      // Inject M3 enriched snapshot fields onto compiledPlan to verify UI rendering deterministically
      const curPlan = useStudioStore.getState().compiledPlan;
      const enrichedPlan: CanonicalOrderPlan = {
        ...curPlan,
        bomItems: [
          ...curPlan.bomItems,
          {
            partId: 'cons-liner-1',
            studioRowId: 'col-bom-test',
            partKey: 'liner-1',
            partName: 'لاینر نوری توکار',
            partKind: 'COMPONENT',
            bomKind: 'CONSUMABLE',
            materialRole: 'VISIBLE_FACADE',
            materialId: 'linear_light_recessed',
            materialType: 'لاینر LED',
            thicknessMm: 8,
            finishedDims: { widthMm: 18, heightMm: 2100 },
            rawCutDims: { widthMm: 18, heightMm: 2100 },
            cutDims: { widthMm: 18, heightMm: 2100 },
            edgeBandsMm: {},
            quantity: 1,
            grainDirection: 'NONE',
            hasMiter45: false,
            requiresCnc: false,
            sheetNestable: false,
            materialCostExempt: true,
            consumableMeta: {
              kind: 'LIGHT_LINER',
              variant: 'recessed',
              lengthMm: 2100,
              linearMeters: 2.1,
            },
            cncOps: [],
            route: { profile: null, preserveExplicitOrder: true, stations: ['ASSM'] },
          },
          {
            partId: 'acc-rack-1',
            studioRowId: 'col-bom-test',
            partKey: 'stemware-1',
            partName: 'جالیوانی استیل',
            partKind: 'COMPONENT',
            bomKind: 'HARDWARE_ACCESSORY',
            materialRole: 'VISIBLE_FACADE',
            materialId: 'acc_stemware',
            materialType: 'اکسسوری',
            thicknessMm: 32,
            finishedDims: { widthMm: 360, heightMm: 240 },
            rawCutDims: { widthMm: 360, heightMm: 240 },
            cutDims: { widthMm: 360, heightMm: 240 },
            edgeBandsMm: {},
            quantity: 1,
            grainDirection: 'NONE',
            hasMiter45: false,
            requiresCnc: false,
            sheetNestable: false,
            materialCostExempt: true,
            cncOps: [],
            route: { profile: null, preserveExplicitOrder: true, stations: ['ASSM'] },
          },
        ],
        manufacturingSnapshot: {
          ...curPlan.manufacturingSnapshot,
          assemblyGroups: [
            {
              studioRowId: 'col-bom-test',
              assemblyGroupId: 'grp-front',
              integrityMode: 'MONOLITHIC_BLANK',
              miterTiming: 'AFTER_COATING',
              staveIds: ['F1', 'F2'],
              staveIndices: [0, 1],
              outputPartKind: 'MONOLITHIC_BLANK',
            },
          ],
          manufacturingBlanks: [
            {
              studioRowId: 'col-bom-test',
              blankId: 'blk-front-1',
              partKey: 'blank-front',
              assemblyGroupId: 'grp-front',
              integrityMode: 'MONOLITHIC_BLANK',
              miterTiming: 'AFTER_COATING',
              splitStage: 'AFTER_VENEER_PRESS',
              isMonolithic: true,
              childStaveIds: ['F1', 'F2'],
              materialId: 'raw_mdf_16',
              thicknessMm: 16,
              finishedDims: { widthMm: 450, heightMm: 2400 },
              cutDims: { widthMm: 470, heightMm: 2420 },
              sheetNestable: true,
              materialCostExempt: false,
            },
          ],
          finishedPieces: [
            {
              studioRowId: 'col-bom-test',
              pieceId: 'pc-f1',
              staveId: 'F1',
              partKey: 'stave-F1',
              parentBlankId: 'blk-front-1',
              assemblyGroupId: 'grp-front',
              integrityMode: 'MONOLITHIC_BLANK',
              miterTiming: 'AFTER_COATING',
              splitStage: 'AFTER_VENEER_PRESS',
              finishedDims: { widthMm: 220, heightMm: 2400 },
              cutDims: { widthMm: 220, heightMm: 2400 },
              sheetNestable: false,
              materialCostExempt: true,
            },
          ],
        },
      };
      useStudioStore.setState({ compiledPlan: enrichedPlan });
    });

    render(<StudioBomTableTab />);
    expect(screen.getByTestId('bom-three-layer-summary')).toBeTruthy();
    expect(screen.getByTestId('bom-assembly-groups-section').textContent).toContain('MONOLITHIC_BLANK');
    expect(screen.getByTestId('bom-manufacturing-blanks-section').textContent).toContain('blk-front-1');
    expect(screen.getByTestId('bom-finished-pieces-section').textContent).toContain('blk-front-1');
    expect(screen.getByTestId('bom-consumables-section').textContent).toContain('2.10 m');
    expect(screen.getByTestId('bom-accessories-section').textContent).toContain('جالیوانی استیل');
  });

  it('Phase 8 COMPOSITE_PROJECT (Coffee Bar): tool dock preset insertion, command grid, inspector transform3D & 3D scene', () => {
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([]));
    });

    const { unmount: unmountDock } = render(<StudioToolDockRight />);
    fireEvent.click(screen.getByTestId('tool-dock-composite-btn'));
    expect(screen.getByTestId('tool-dock-flyout-composite_project')).toBeTruthy();
    fireEvent.click(screen.getByTestId('tool-preset-coffee_bar_project_curved'));
    unmountDock();

    const rows = useStudioStore.getState().draft.rows;
    expect(rows.length).toBe(1);
    expect(rows[0]!.kind).toBe('COMPOSITE_PROJECT');
    const rowId = rows[0]!.studioRowId;

    const { unmount: unmountGrid } = render(<StudioCommandGrid />);
    expect(screen.getByTestId(`row-composite-badge-${rowId}`)).toBeTruthy();
    expect(screen.getByTestId(`composite-subitems-row-${rowId}`)).toBeTruthy();
    unmountGrid();

    render(<StudioInspector />);
    const compInspector = screen.getByTestId('composite-project-inspector');
    expect(compInspector).toBeTruthy();
    const xInput = within(compInspector).getByTestId('composite-transform-semi-col-left-xMm');
    fireEvent.change(xInput, { target: { value: '150' } });

    const updatedSub = (
      useStudioStore.getState().draft.rows[0]?.spec as StudioCompositeProjectSpec
    ).subItems.find(s => s.subItemId === 'semi-col-left');
    expect(updatedSub?.transform3D?.xMm).toBe(150);

    const scene = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: rowId,
      draft: useStudioStore.getState().draft,
    });
    expect(scene.componentCount).toBeGreaterThanOrEqual(3);

    const curvedGroup = scene.rowGroups[0]!;
    const curvedChildNames = curvedGroup.children.map(c => c.name);
    expect(new Set(curvedChildNames).size).toBe(curvedChildNames.length);
    expect(curvedGroup.children.length).toBe(10);

    const curvedCompositeSubs = curvedGroup.children.filter(c =>
      c.name.startsWith('composite-sub-'),
    );
    expect(curvedCompositeSubs.map(c => c.name)).toEqual(['composite-sub-semi-col-left']);

    const curvedAccessories = curvedGroup.children.filter(c => c.name.startsWith('accessory-'));
    expect(curvedAccessories.map(c => c.name)).toEqual([
      'accessory-crown-capital',
      'accessory-coffee-shelf-main',
      'accessory-stemware-rack-main',
    ]);

    // Excluded RECT_FILLETED and ACCESSORY placements must not be rendered as generic fallback nodes
    expect(
      curvedGroup.children.some(
        c =>
          typeof c.userData?.partId === 'string' &&
          c.userData.partId.includes(encodeURIComponent(`${rowId}__semi-col-left`)),
      ),
    ).toBe(false);
    expect(
      curvedGroup.children.some(
        c => typeof c.userData?.partKey === 'string' && c.userData.partKey.startsWith('sub-'),
      ),
    ).toBe(false);

    // RECT_FILLETED curved arcs must render with curved skin BufferGeometry (never BoxGeometry fallback)
    const curvedSpec = (
      useStudioStore.getState().draft.rows[0]?.spec as StudioCompositeProjectSpec
    ).subItems.find(s => s.subItemId === 'semi-col-left')?.spec as {
      columnSpec: RectFilletedSpec;
    };
    const solvedCurvedFillet = solveRectFilleted(curvedSpec.columnSpec);
    const semiSub = curvedCompositeSubs[0] as THREE.Group;
    expect(semiSub.children.length).toBe(
      solvedCurvedFillet.flatStaves.length +
        solvedCurvedFillet.curvedArcs.length +
        solvedCurvedFillet.bulkheads.length,
    );
    const curvedArcMeshes = semiSub.children.filter(
      c => c.userData?.isCurvedArc === true,
    ) as THREE.Mesh[];
    expect(curvedArcMeshes.length).toBe(solvedCurvedFillet.curvedArcs.length);
    for (const arcMesh of curvedArcMeshes) {
      expect(arcMesh.geometry).not.toBeInstanceOf(THREE.BoxGeometry);
      expect(arcMesh.geometry.getAttribute('position').count).toBeGreaterThan(24);
    }

    // Verify coffee_bar_project_classic also produces zero duplicate groups/meshes
    const classicRow = createPresetRow('coffee_bar_project_classic', {
      rowId: 'proj-classic-1',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([classicRow]));
      useStudioStore.getState().setActiveRow('proj-classic-1');
    });
    const classicScene = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: 'proj-classic-1',
      draft: useStudioStore.getState().draft,
    });
    const classicGroup = classicScene.rowGroups[0]!;
    const classicNames = classicGroup.children.map(c => c.name);
    expect(new Set(classicNames).size).toBe(classicNames.length);
    expect(classicGroup.children.length).toBe(8);
    expect(classicGroup.children.filter(c => c.name.startsWith('composite-sub-')).map(c => c.name)).toEqual([
      'composite-sub-right-filleted-col',
    ]);
    expect(classicGroup.children.filter(c => c.name.startsWith('accessory-')).map(c => c.name)).toEqual([
      'accessory-coffee-shelf-1',
      'accessory-stemware-rack-1',
    ]);
    const classicFilletSub = classicGroup.children.find(
      c => c.name === 'composite-sub-right-filleted-col',
    ) as THREE.Group;
    const classicFilletSpec = (
      classicRow.spec as StudioCompositeProjectSpec
    ).subItems.find(s => s.subItemId === 'right-filleted-col')?.spec as {
      columnSpec: RectFilletedSpec;
    };
    const solvedClassicFillet = solveRectFilleted(classicFilletSpec.columnSpec);
    expect(classicFilletSub.children.length).toBe(
      solvedClassicFillet.flatStaves.length +
        solvedClassicFillet.curvedArcs.length +
        solvedClassicFillet.bulkheads.length,
    );
    const classicArcMeshes = classicFilletSub.children.filter(
      c => c.userData?.isCurvedArc === true,
    ) as THREE.Mesh[];
    expect(classicArcMeshes.length).toBe(solvedClassicFillet.curvedArcs.length);
    for (const arcMesh of classicArcMeshes) {
      expect(arcMesh.geometry).not.toBeInstanceOf(THREE.BoxGeometry);
    }

    // Verify quantity > 1 renders each unit once without duplicate overlapping meshes
    const multiUnitCurved = createPresetRow('coffee_bar_project_curved', {
      rowId: 'proj-curved-q2',
      rowOrder: 0,
      thicknessMm: 18,
    });
    multiUnitCurved.quantity = 2;
    act(() => {
      useStudioStore.getState().loadDraft(makeBaseDraft([multiUnitCurved]));
      useStudioStore.getState().setActiveRow('proj-curved-q2');
    });
    const multiScene = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: 'proj-curved-q2',
      draft: useStudioStore.getState().draft,
    });
    const multiGroup = multiScene.rowGroups[0]!;
    const multiNames = multiGroup.children.map(c => c.name);
    expect(new Set(multiNames).size).toBe(multiNames.length);
    expect(multiGroup.children.length).toBe(20);
    const multiSubCols = multiGroup.children.filter(c => c.name.startsWith('composite-sub-semi-col-left'));
    expect(multiSubCols.length).toBe(2);
    expect(multiSubCols[1]!.position.x).toBeGreaterThan(multiSubCols[0]!.position.x);
    expect(multiGroup.children.filter(c => c.name.startsWith('accessory-')).length).toBe(6);
  });
});
