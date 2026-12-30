import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  compileStudioDraftToOrderPlan,
  type StudioColumnRowSpec,
  type StudioDraft,
  type StaveSpec,
} from '@warehouse-os/wood-engine';
import {
  applyParametricColumnTemplatePayload,
  buildParametricColumnTemplatePayload,
} from '@/lib/studio-templates-api';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { Stage2DBlueprintSvg } from '../Stage2DBlueprintSvg';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioInspector } from '../StudioInspector';
import { StudioStage2D } from '../StudioStage2D';
import { buildStudioScene } from '../three-scene-builder';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, resolveRowFaceCanvas, useStudioStore } from '../studio-store';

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

function make6StaveDraft(): StudioDraft {
  const row = createPresetRow('col_customer_6stave', {
    rowId: 'col-6-sample',
    rowOrder: 0,
    thicknessMm: 16,
  });
  return {
    draftVersion: 2,
    orderId: 'ORD-M4-UI',
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      thicknessMm: 16,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      edgeBandsMm: { state: 'EXPLICIT_ZERO' },
    },
    rows: [row],
  };
}

describe('M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.getState().loadDraft(make6StaveDraft());
    useStudioStore.getState().setDisplayUnit('cm');
  });

  afterEach(() => {
    cleanup();
  });

  it('opens the selected stave editor independently of the advanced inspector', () => {
    render(
      <DoorFacadeStudio
        orderId="ORD-M4-UI"
        stage2DSlot={<StudioStage2D />}
        inspectorSlot={<StudioInspector orderId="ORD-M4-UI" />}
      />,
    );

    // Default closed: clean canvas without left inspector dock
    expect(useStudioStore.getState().isInspectorOpen).toBe(false);
    expect(screen.queryByTestId('studio-inspector')).toBeNull();
    expect(screen.queryByTestId('inspector-dock')).toBeNull();

    // The tree uses the same dedicated face editor as the board.
    fireEvent.click(screen.getByTestId('stave-inspect-btn-stave-3'));
    expect(screen.getByTestId('column-face-editor')).toBeTruthy();
    expect(screen.getByTestId('column-face-2').getAttribute('aria-pressed')).toBe('true');
    expect(useStudioStore.getState().isInspectorOpen).toBe(false);
    expect(useStudioStore.getState().activeStaveId).toBe('stave-3');
    expect(useStudioStore.getState().activeFaceId).toBe('stave-3');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('column-face-editor')).toBeNull();
    act(() => useStudioStore.getState().openInspectorForStave('col-6-sample', 'stave-3'));
    expect(useStudioStore.getState().isInspectorOpen).toBe(true);
    expect(screen.getByTestId('studio-inspector')).toBeTruthy();

    // Secondary structural controls sit inside a collapsed <details> accordion
    const accordion = screen.getByTestId('inspector-secondary-accordion') as HTMLDetailsElement;
    expect(accordion.open).toBe(false);

    // Close via inspector header close button
    fireEvent.click(screen.getByTestId('inspector-close-btn'));
    expect(useStudioStore.getState().isInspectorOpen).toBe(false);
    expect(screen.queryByTestId('studio-inspector')).toBeNull();
  });

  it('renders Tree vs BOM bottom split tabs, supports Persian digits + cm<->mm + Tab navigation, 1-click miter buttons, batch grouping, and route strip', () => {
    render(<StudioCommandGrid />);

    // Tab 1 ("درخت طراحی لت‌ها") active by default
    expect(screen.getByTestId('bottom-tab-staves_tree').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('column-staves-tree-col-6-sample')).toBeTruthy();

    // Verify 6-stave customer sample widths in cm (10, 15, 20, 20, 15, 10)
    expect((screen.getByTestId('stave-width-stave-1') as HTMLInputElement).value).toBe('10');
    expect((screen.getByTestId('stave-width-stave-2') as HTMLInputElement).value).toBe('15');
    expect((screen.getByTestId('stave-width-stave-3') as HTMLInputElement).value).toBe('20');
    expect((screen.getByTestId('stave-width-stave-4') as HTMLInputElement).value).toBe('20');
    expect((screen.getByTestId('stave-width-stave-5') as HTMLInputElement).value).toBe('15');
    expect((screen.getByTestId('stave-width-stave-6') as HTMLInputElement).value).toBe('10');

    // Type Persian digits "۱۲.۵" cm -> converts to 125mm internally
    const w1Input = screen.getByTestId('stave-width-stave-1') as HTMLInputElement;
    const h1Input = screen.getByTestId('stave-height-stave-1') as HTMLInputElement;
    w1Input.focus();
    expect(w1Input.tabIndex).toBeGreaterThanOrEqual(0);
    expect(h1Input.tabIndex).toBeGreaterThanOrEqual(0);

    fireEvent.change(w1Input, { target: { value: '۱۲.۵' } });
    fireEvent.blur(w1Input);
    const stavesAfterWidth = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves;
    expect(stavesAfterWidth[0]!.widthMm).toBe(125);

    // 1-click miter button: switch stave-1 from 1R to 2L and back to NONE (90°)
    fireEvent.click(screen.getByTestId('stave-miter-2L-stave-1'));
    let stave1 = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves[0]!;
    expect(stave1.miterEdges.left.kind).toBe('MITER_45');
    expect(stave1.miterEdges.right.kind).toBe('MITER_45');

    fireEvent.click(screen.getByTestId('stave-miter-NONE-stave-1'));
    stave1 = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves[0]!;
    expect(stave1.miterEdges.left.kind).toBe('NONE');
    expect(stave1.miterEdges.right.kind).toBe('NONE');

    // Batch group action: select stave-5 and stave-6 via checkboxes and mark SEPARATE ("منفک")
    fireEvent.click(screen.getByTestId('stave-checkbox-stave-5'));
    fireEvent.click(screen.getByTestId('stave-checkbox-stave-6'));
    fireEvent.click(screen.getByTestId('btn-group-separate'));
    expect(screen.getByTestId('stave-group-badge-stave-5').textContent).toContain('منفک');
    expect(screen.getByTestId('stave-group-badge-stave-6').textContent).toContain('منفک');

    // Live production route strip shows VENEER_PRESS -> ... -> MITER -> ASSM
    const routeStrip = screen.getByTestId('stave-route-strip-col-6-sample');
    const routeText = routeStrip.textContent ?? '';
    expect(routeText).toContain('VENEER_PRESS');
    expect(routeText).toContain('MITER');
    expect(routeText).toContain('ASSM');
    expect(routeText.indexOf('VENEER_PRESS')).toBeLessThan(routeText.indexOf('MITER'));
    expect(routeText.indexOf('MITER')).toBeLessThan(routeText.indexOf('ASSM'));

    // Switch to Tab 2 ("BOM تولیدی")
    fireEvent.click(screen.getByTestId('bottom-tab-bom_table'));
    expect(screen.getByTestId('studio-bom-table-tab')).toBeTruthy();
    expect(screen.getByTestId('bom-cutlist-summary')).toBeTruthy();
    expect(screen.getByTestId('bom-tab-row-stave-stave-3')).toBeTruthy();
  });

  it('synchronizes active stave highlight across Unrolled Elevation, Top Plan, 3D Viewer, and Stave Tree in 3-View mode', async () => {
    render(
      <div>
        <StudioStage2D />
        <StudioCommandGrid />
      </div>,
    );

    // Combined 3-view is active for COLUMN row
    expect(screen.getByTestId('stage2d-combined-3view')).toBeTruthy();
    expect(screen.getByTestId('stage2d-unrolled-column')).toBeTruthy();
    expect(screen.getByTestId('stage2d-top-plan')).toBeTruthy();
    expect(screen.getByTestId('unrolled-group-bracket-group-A')).toBeTruthy();

    // Wait for lazy 3D viewer slot
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-viewer-3d')).toBeTruthy();
      },
      { timeout: 5000 },
    );

    // Click stave F4 in Top Plan -> highlights F4 in Top Plan, Unrolled Elevation, Tree, and 3D!
    fireEvent.click(screen.getByTestId('top-plan-stave-F4'));
    expect(useStudioStore.getState().activeFaceId).toBe('stave-4');
    expect(useStudioStore.getState().activeStaveId).toBe('stave-4');

    expect(screen.getByTestId('top-plan-stave-F4').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('unrolled-face-F4').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('stave-row-stave-4').getAttribute('data-active-stave')).toBe('true');
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-active-face-id')).toBe('stave-4');
    expect(screen.getByTestId('viewer3d-active-stave-badge').textContent).toContain('stave-4');

    // Verify Three.js scene builder marks exact matching stave group as isActiveStave
    const st = useStudioStore.getState();
    const built = buildStudioScene(st.compiledPlan, {
      scope: 'active_row',
      activeRowId: 'col-6-sample',
      activeFaceId: 'stave-4',
      draft: st.draft,
    });
    const activeNodes = built.rowGroups[0]!.children.filter(c => c.userData?.isActiveStave === true);
    expect(activeNodes).toHaveLength(1);
    expect(activeNodes[0]!.userData?.partKey).toBe('stave-4');
    expect(activeNodes[0]!.userData?.activeFaceId).toBe('stave-4');

    // Click F2 in Unrolled Elevation -> syncs to stave-2 everywhere
    fireEvent.click(screen.getByTestId('unrolled-face-F2'));
    expect(screen.getByTestId('top-plan-stave-F2').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('unrolled-face-F2').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('stave-row-stave-2').getAttribute('data-active-stave')).toBe('true');

    // Lazy 3D viewer can be toggled off and back on cleanly
    fireEvent.click(screen.getByTestId('toggle-3view-3d'));
    expect(screen.queryByTestId('combined-3view-3d-slot')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-3view-3d'));
    expect(screen.getByTestId('combined-3view-3d-slot')).toBeTruthy();
  });

  it('supports direct on-canvas 4-margin editing (6, 10, 10, 14 cm) without leaking across staves', () => {
    act(() => {
      useStudioStore.getState().setActiveFace('stave-3');
    });
    const st0 = useStudioStore.getState();
    render(
      <Stage2DBlueprintSvg
        row={st0.draft.rows[0]!}
        compiledRow={st0.compiledPlan.rows[0]!}
        activeFaceId="stave-3"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="cm"
      />,
    );

    const editMargin = (side: 'top' | 'bottom' | 'left' | 'right', valueCm: string) => {
      fireEvent.click(screen.getByTestId(`blueprint-margin-badge-${side}`));
      const inp = screen.getByTestId('blueprint-margin-popover-input') as HTMLInputElement;
      fireEvent.change(inp, { target: { value: valueCm } });
      fireEvent.click(screen.getByTestId('blueprint-margin-popover-apply'));
    };

    // Scenario 6 asymmetric margins: top=10, bottom=14, left=6, right=10 cm -> 100, 140, 60, 100 mm
    editMargin('top', '۱۰');
    editMargin('bottom', '۱۴');
    editMargin('left', '۶');
    editMargin('right', '۱۰');

    const rowAfter = useStudioStore.getState().draft.rows[0]!;
    const stave3Canvas = resolveRowFaceCanvas(rowAfter, 'stave-3')!;
    expect(stave3Canvas.margins).toEqual({ top: 100, bottom: 140, left: 60, right: 100 });
    expect(stave3Canvas.symmetric).toBe(false);

    // Zero leakage: stave-1 remains FLAT (null canvas), stave-2 remains FLUTED with original margins
    expect(resolveRowFaceCanvas(rowAfter, 'stave-1')).toBeNull();
    expect(resolveRowFaceCanvas(rowAfter, 'stave-2')!.zones[0]!.profile).toBe('FLUTED');
    expect(resolveRowFaceCanvas(rowAfter, 'stave-2')!.margins).toEqual({
      top: 60,
      bottom: 60,
      left: 20,
      right: 20,
    });
    expect(resolveRowFaceCanvas(rowAfter, 'stave-4')!.margins).toEqual({
      top: 60,
      bottom: 60,
      left: 30,
      right: 30,
    });
  });

  it('applies PlusChoob models to both doors and column staves with pinned snapshot, compiles L/U/Box/6-stave presets cleanly, and saves/re-applies parametric COLUMN_PRESET', () => {
    // 1. Verify L, U, Box, and 6-stave customer sample presets all compile with OK status
    const presetIds = [
      'col_customer_6stave',
      'col_l_2stave',
      'col_u_3stave',
      'col_box_4stave',
    ] as const;
    const presetDraft: StudioDraft = {
      draftVersion: 2,
      orderId: 'PRESETS-CHAIN',
      workshopStandards: createKardoWorkshopStandards(),
      projectDefaults: {
        materialId: 'raw_mdf_16',
        materialType: 'ام‌دی‌اف خام ۱۶ میل',
        thicknessMm: 16,
        pressOversizePerSideMm: { state: 'VALUE', value: 10 },
        cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      },
      rows: presetIds.map((id, i) =>
        createPresetRow(id, { rowId: `p-${id}`, rowOrder: i, thicknessMm: 16 }),
      ),
    };
    const presetPlan = compileStudioDraftToOrderPlan(presetDraft, { orderId: 'PRESETS-CHAIN' });
    for (const compiled of presetPlan.rows) {
      expect(compiled.dfmStatus).toBe('OK');
    }

    // 2. Shared PlusChoob catalog model applies cleanly to both FLAT_PANEL door and individual COLUMN stave with pinned snapshot
    const doorRow = createPresetRow('door_plain', { rowId: 'door-cat-1', rowOrder: 1, thicknessMm: 18 });
    act(() => {
      useStudioStore.getState().addRow(doorRow);
      useStudioStore.getState().applyPlusChoobModelToRowOrStave('door-cat-1', 'DN 2030');
      useStudioStore.getState().applyPlusChoobModelToRowOrStave('col-6-sample', 'DL 2090', 'stave-1');
    });

    const stAfterCat = useStudioStore.getState();
    const updatedDoor = stAfterCat.draft.rows.find(r => r.studioRowId === 'door-cat-1')!;
    expect(updatedDoor.appliedTemplateSnapshot?.code).toBe('DN 2030');
    expect(resolveRowFaceCanvas(updatedDoor)?.zones[0]?.profile).toBe('SHAKER');

    const updatedCol = stAfterCat.draft.rows.find(r => r.studioRowId === 'col-6-sample')!;
    expect(resolveRowFaceCanvas(updatedCol, 'stave-1')?.zones[0]?.profile).toBe('FLUTED');
    const stave1Surface = (
      (updatedCol.spec as StudioColumnRowSpec).columnSpec as { staves: StaveSpec[] }
    ).staves[0]!.surface as { appliedTemplateSnapshot?: { code?: string } };
    expect(stave1Surface?.appliedTemplateSnapshot?.code).toBe('DL 2090');

    // 3. Save entire configured column as parametric COLUMN_PRESET and re-apply to new outer dimensions
    const parametricPayload = buildParametricColumnTemplatePayload(updatedCol);
    expect(parametricPayload).toBeTruthy();
    expect(parametricPayload!.templateFormat).toBe('PARAMETRIC_COLUMN_V1');

    const freshCol = createPresetRow('col_l_2stave', { rowId: 'col-reapply-target', thicknessMm: 16 });
    const reapplied = applyParametricColumnTemplatePayload(freshCol, parametricPayload!, {
      targetOuterWidthMm: 1800,
      targetHeightMm: 2600,
    });
    const reappliedStaves = (
      (reapplied.spec as StudioColumnRowSpec).columnSpec as { staves: StaveSpec[] }
    ).staves;
    expect(reappliedStaves).toHaveLength(6);
    expect(reappliedStaves.every(s => s.heightMm === 2600)).toBe(true);
    const totalW = reappliedStaves.reduce((sum, s) => sum + s.widthMm, 0);
    expect(Math.round(totalW)).toBe(1800);
  });

  it('creates a STAVE_CHAIN column with "+ ستون لته‌ای", exposes quick count/form/coating/lock/delete controls, and renders direct margin blueprint immediately in 3-view mode', () => {
    act(() => {
      useStudioStore.getState().loadDraft({
        draftVersion: 2,
        orderId: 'ORD-QUICK-WIRE',
        workshopStandards: createKardoWorkshopStandards(),
        projectDefaults: {
          materialId: 'raw_mdf_16',
          materialType: 'ام‌دی‌اف خام ۱۶ میل',
          thicknessMm: 16,
          pressOversizePerSideMm: { state: 'VALUE', value: 10 },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        },
        rows: [],
      });
    });

    render(
      <div>
        <StudioStage2D />
        <StudioCommandGrid />
      </div>,
    );

    // Click "+ ستون لته‌ای" -> creates STAVE_CHAIN (not legacy col_regular_8) and renders tree + 3-view + direct margins immediately!
    fireEvent.click(screen.getByTestId('grid-add-column-btn'));
    const createdRow = useStudioStore.getState().draft.rows[0]!;
    expect(createdRow.kind).toBe('COLUMN');
    expect((createdRow.spec as StudioColumnRowSpec).columnSpec?.kind).toBe('STAVE_CHAIN');
    expect(screen.getByTestId(`column-staves-tree-${createdRow.studioRowId}`)).toBeTruthy();
    expect(screen.getByTestId('stage2d-combined-3view')).toBeTruthy();
    expect(screen.getByTestId('stage2d-blueprint')).toBeTruthy();
    expect(screen.getByTestId('blueprint-direct-margins-bar')).toBeTruthy();

    // Switch stave count to 3, then add 1 more (+ لت -> 4), then delete stave-4 (-> back to 3)
    fireEvent.click(screen.getByTestId('stave-count-btn-3'));
    let staves = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves;
    expect(staves).toHaveLength(3);

    fireEvent.click(screen.getByTestId('btn-add-stave'));
    staves = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves;
    expect(staves).toHaveLength(4);

    const lastStaveId = staves[3]!.id;
    fireEvent.click(screen.getByTestId(`stave-delete-${lastStaveId}`));
    staves = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves;
    expect(staves).toHaveLength(3);

    // Toggle width lock on stave-1
    expect(Boolean(staves[0]!.lockedWidth)).toBe(true);
    fireEvent.click(screen.getByTestId('stave-lock-stave-1'));
    staves = (
      (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
        staves: StaveSpec[];
      }
    ).staves;
    expect(Boolean(staves[0]!.lockedWidth)).toBe(false);

    // Switch column form to U_3, L_2, BOX_4
    fireEvent.click(screen.getByTestId('stave-form-btn-U_3'));
    let colSpecAfter = (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec)
      .columnSpec as { form?: string; closedLoop?: boolean; staves: StaveSpec[] };
    expect(colSpecAfter.form).toBe('U_3');
    expect(colSpecAfter.staves).toHaveLength(3);

    fireEvent.click(screen.getByTestId('stave-form-btn-BOX_4'));
    colSpecAfter = (useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec)
      .columnSpec as { form?: string; closedLoop?: boolean; staves: StaveSpec[] };
    expect(colSpecAfter.form).toBe('BOX_4');
    expect(colSpecAfter.closedLoop).toBe(true);
    expect(colSpecAfter.staves).toHaveLength(4);

    // Switch coating in quick bar
    fireEvent.change(screen.getByTestId('stave-tree-coating-select'), {
      target: { value: 'POLYURETHANE' },
    });
    expect(useStudioStore.getState().draft.rows[0]!.options?.['finish.coating']).toEqual({
      state: 'VALUE',
      value: 'POLYURETHANE',
    });
  });
});
