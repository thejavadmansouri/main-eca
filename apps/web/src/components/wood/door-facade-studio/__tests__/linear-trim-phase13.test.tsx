import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  compileStudioDraftToOrderPlan,
  type LinearTrimSpec,
} from '@warehouse-os/wood-engine';
import { formatDfmIssueFa } from '../dfm-messages-fa';
import { InspectorLinearTrimTab } from '../InspectorLinearTrimTab';
import { Stage2DTrimSectionSvg } from '../Stage2DTrimSectionSvg';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioInspector } from '../StudioInspector';
import { StudioOutliner } from '../StudioOutliner';
import { StudioStage2D } from '../StudioStage2D';
import { StudioToolDockRight } from '../StudioToolDockRight';
import { buildStudioScene, disposeThreeHierarchy } from '../three-scene-builder';
import {
  createKardoWorkshopStandards,
  createPresetRow,
  STUDIO_PRESETS,
  type StudioPresetId,
} from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(() => Promise.resolve({ templates: [] })),
}));

function loadTrimDraft(presetId: StudioPresetId = 'trim_crown_three_step', rowId = 'trim-row-1') {
  const r = createPresetRow(presetId, { rowId, rowOrder: 0, thicknessMm: 18 });
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft('phase13-order'),
      workshopStandards: createKardoWorkshopStandards(),
      rows: [r],
    });
    useStudioStore.getState().setActiveRow(rowId);
  });
  return r;
}

describe('Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View', () => {
  beforeEach(() => {
    loadTrimDraft('trim_crown_three_step');
  });

  afterEach(() => {
    cleanup();
  });

  it('01. translates all 13 LINEAR_TRIM & doubling DFM codes into Persian titles and actionable fixes', () => {
    const codes = [
      'DOUBLING_INVALID_SPEC',
      'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH',
      'TRIM_INVALID_SPEC',
      'TRIM_STICK_EXCEEDS_VACUUM_BED',
      'TRIM_BODY_HEIGHT_NON_POSITIVE',
      'TRIM_EXPOSED_UNDERSIDE',
      'TRIM_VACUUM_UNDERCUT_SPLIT',
      'TRIM_COVER_DEPTH_TOO_SMALL',
      'TRIM_FLANGE_WIDTH_INVALID',
      'TRIM_FLANGE_DEPTH_INVALID',
      'TRIM_LINER_OUT_OF_BOUNDS',
      'TRIM_LINER_EDGE_CLEARANCE_LOW',
      'TRIM_COVER_WEB_MARGINAL',
    ];
    for (const code of codes) {
      const tr = formatDfmIssueFa({
        code,
        severity: 'WARNING',
        message: code,
        anchor: {},
      });
      expect(tr.titleFa.length).toBeGreaterThan(5);
      expect(tr.titleFa).not.toBe('هشدار کنترل مهندسی تولید');
      expect(tr.detailFa.length).toBeGreaterThan(10);
      expect(tr.fixFa.length).toBeGreaterThan(10);
    }
  });

  it('02. STUDIO_PRESETS exposes all 5 linear_trim presets and each compiles without BLOCKED errors', () => {
    const trimPresets = STUDIO_PRESETS.filter(p => p.category === 'linear_trim');
    expect(trimPresets.map(p => p.id)).toEqual([
      'trim_crown_three_step',
      'trim_crown_classic_doubled',
      'trim_plinth_liner',
      'trim_underlight_strip',
      'trim_underlight_cover',
    ]);

    for (const preset of trimPresets) {
      const row = createPresetRow(preset.id, { rowId: `id-${preset.id}`, rowOrder: 0, thicknessMm: 18 });
      expect(row.kind).toBe('LINEAR_TRIM');
      const plan = compileStudioDraftToOrderPlan(
        {
          draftVersion: 2,
          workshopStandards: createKardoWorkshopStandards(),
          projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
          rows: [row],
        },
        { orderId: `ORD-${preset.id}` },
      );
      expect(plan.dfm.status).not.toBe('BLOCKED');
      expect(
        plan.dfm.issues.filter(i => i.code !== 'UNVERIFIED_WORKSHOP_STANDARDS'),
      ).toEqual([]);
    }
  });

  it('03. StudioToolDockRight renders linear-trim tool button, opens flyout, and adds LINEAR_TRIM preset row', () => {
    const initialCount = useStudioStore.getState().draft.rows.length;
    render(<StudioToolDockRight />);

    fireEvent.click(screen.getByTestId('tool-dock-linear-trim-btn'));
    expect(screen.getByTestId('tool-dock-flyout-linear_trim')).toBeTruthy();

    fireEvent.click(screen.getByTestId('tool-preset-trim_underlight_cover'));
    const nextRows = useStudioStore.getState().draft.rows;
    expect(nextRows.length).toBe(initialCount + 1);
    const added = nextRows[nextRows.length - 1];
    expect(added.kind).toBe('LINEAR_TRIM');
    expect((added.spec as unknown as LinearTrimSpec).trimCategory).toBe('UNDER_LIGHT_COVER');
  });

  it('04. Stage2DTrimSectionSvg renders CROWN unit ghost, main-body, top-cap, backer, overall dim & sticks summary', () => {
    const row = loadTrimDraft('trim_crown_classic_doubled');
    const cRow = useStudioStore.getState().compiledPlan.rows[0] ?? null;

    render(<Stage2DTrimSectionSvg row={row} compiledRow={cRow} displayUnit="mm" />);
    expect(screen.getByTestId('stage2d-trim-section-svg')).toBeTruthy();
    expect(screen.getByTestId('trim-sec-unit-ghost')).toBeTruthy();
    expect(screen.getByTestId('trim-sec-part-main-body')).toBeTruthy();
    expect(screen.getByTestId('trim-sec-part-top-cap')).toBeTruthy();
    expect(screen.getByTestId('trim-sec-part-backer')).toBeTruthy();
    expect(screen.getByTestId('trim-sec-overall-height-dim').textContent).toContain('132');
    expect(screen.getByTestId('trim-section-sticks-summary').textContent).toContain('2400mm');
  });

  it('05. Stage2DTrimSectionSvg renders UNDER_LIGHT_COVER with 8-point FLANGED_FLUSH liner polygon and front-return-lip', () => {
    loadTrimDraft('trim_underlight_cover');
    act(() => {
      useStudioStore.getState().updateRow('trim-row-1', cur => {
        const sp = cur.spec as Record<string, unknown>;
        return {
          ...cur,
          spec: {
            ...sp,
            coverPanel: {
              ...(sp.coverPanel as Record<string, unknown>),
              frontReturnLipMm: 35,
              frontReturnJoin: 'MITER_45',
            },
          },
        };
      });
    });
    const st = useStudioStore.getState();
    const row = st.draft.rows[0]!;
    const cRow = st.compiledPlan.rows[0] ?? null;

    render(<Stage2DTrimSectionSvg row={row} compiledRow={cRow} />);
    const linerPart = screen.getByTestId('trim-sec-part-liner-channel');
    const poly = linerPart.querySelector('polygon');
    expect(poly).toBeTruthy();
    // 8 points in FLANGED_FLUSH polygon -> 8 space-separated "x,y" tokens
    expect(poly!.getAttribute('points')!.trim().split(/\s+/).length).toBe(8);
    expect(screen.getByTestId('trim-sec-part-front-return-lip')).toBeTruthy();
  });

  it('06. Stage2DTrimSectionSvg renders PLINTH with waterproof seal and light liner consumable badges', () => {
    const row = loadTrimDraft('trim_plinth_liner');
    const cRow = useStudioStore.getState().compiledPlan.rows[0] ?? null;

    render(<Stage2DTrimSectionSvg row={row} compiledRow={cRow} />);
    expect(screen.getByTestId('trim-section-consumable-LIGHT_LINER')).toBeTruthy();
    expect(screen.getByTestId('trim-section-consumable-WATERPROOF_SEAL')).toBeTruthy();
  });

  it('07. StudioStage2D automatically shows Stage2DTrimSectionSvg when active row is LINEAR_TRIM', () => {
    loadTrimDraft('trim_crown_three_step');
    render(<StudioStage2D />);
    expect(screen.getByTestId('stage2d-trim-section-svg')).toBeTruthy();
  });

  it('08. StudioInspector displays linear_trim section expanded by default for LINEAR_TRIM rows', () => {
    loadTrimDraft('trim_crown_three_step');
    render(<StudioInspector />);
    const toggle = screen.getByTestId('inspector-section-toggle-linear_trim');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('inspector-linear-trim-tab')).toBeTruthy();
  });

  it('09. InspectorLinearTrimTab switches trimCategory from CROWN to PLINTH and UNDER_LIGHT_COVER', () => {
    render(<InspectorLinearTrimTab />);
    const sel = screen.getByTestId('trim-category-select') as HTMLSelectElement;

    fireEvent.change(sel, { target: { value: 'PLINTH' } });
    expect((useStudioStore.getState().draft.rows[0]!.spec as Record<string, unknown>).trimCategory).toBe('PLINTH');

    fireEvent.change(sel, { target: { value: 'UNDER_LIGHT_COVER' } });
    const spec = useStudioStore.getState().draft.rows[0]!.spec as Record<string, unknown>;
    expect(spec.trimCategory).toBe('UNDER_LIGHT_COVER');
    expect(spec.coverPanel).toBeTruthy();
  });

  it('10. InspectorLinearTrimTab updating totalLengthMm updates stick count & sheet area live', () => {
    render(<InspectorLinearTrimTab />);
    const lenInput = screen.getByTestId('trim-total-length-input') as HTMLInputElement;
    // 15000mm -> 7 sticks (1.5m^2); update to 6000mm -> 3 sticks (0.6m^2)
    fireEvent.change(lenInput, { target: { value: '6000' } });
    fireEvent.blur(lenInput);

    const trim = useStudioStore.getState().compiledPlan.rows[0]?.linearTrim;
    expect(trim?.summary.stickCount).toBe(3);
    expect(trim?.summary.totalRawSheetAreaSqM).toBeCloseTo(0.6, 2);
  });

  it('11. InspectorLinearTrimTab toggling heightBasis MAIN_BODY -> OVERALL_FACE adjusts bodyCutHeightMm', () => {
    loadTrimDraft('trim_crown_classic_doubled');
    render(<InspectorLinearTrimTab />);
    expect(useStudioStore.getState().compiledPlan.rows[0]?.linearTrim?.bodyCutHeightMm).toBe(100);

    fireEvent.change(screen.getByTestId('trim-height-basis-select'), {
      target: { value: 'OVERALL_FACE' },
    });
    expect(useStudioStore.getState().compiledPlan.rows[0]?.linearTrim?.bodyCutHeightMm).toBe(68);
  });

  it('12. InspectorLinearTrimTab configuring topCap DOUBLED_PROCESSED & CLASSIC_BIT emits doubled topCap BOM items', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.change(screen.getByTestId('trim-topcap-mode-select'), {
      target: { value: 'DOUBLED_PROCESSED' },
    });
    fireEvent.change(screen.getByTestId('trim-topcap-profile-select'), {
      target: { value: 'CLASSIC_BIT' },
    });

    const bom = useStudioStore.getState().compiledPlan.bomItems;
    const capItems = bom.filter(b => b.partKey.includes('topcap'));
    expect(capItems.length).toBeGreaterThan(0);
    expect(capItems.some(c => c.materialRole === 'LAMINATION_CORE')).toBe(true);
  });

  it('13. InspectorLinearTrimTab setting setback +20 emits TRIM_EXPOSED_UNDERSIDE and underCrown SEPARATE_STRIP clears it', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.click(screen.getByTestId('trim-setback-quick-20'));
    expect(
      useStudioStore.getState().compiledPlan.dfm.issues.some(i => i.code === 'TRIM_EXPOSED_UNDERSIDE'),
    ).toBe(true);

    fireEvent.change(screen.getByTestId('trim-undercrown-mode-select'), {
      target: { value: 'SEPARATE_STRIP' },
    });
    expect(
      useStudioStore.getState().compiledPlan.dfm.issues.some(i => i.code === 'TRIM_EXPOSED_UNDERSIDE'),
    ).toBe(false);
  });

  it('14. InspectorLinearTrimTab switching to EXPLICIT_SEGMENTS and adding a wall segment updates compiled sticks', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.click(screen.getByTestId('trim-length-mode-EXPLICIT_SEGMENTS'));
    fireEvent.click(screen.getByTestId('trim-add-segment-btn'));

    const sticks = useStudioStore.getState().compiledPlan.rows[0]?.linearTrim?.sticks ?? [];
    expect(sticks.length).toBe(2);
    expect(sticks[0]!.finishedLengthMm).toBe(2400);
    expect(sticks[1]!.finishedLengthMm).toBe(1200);
  });

  it('15. InspectorLinearTrimTab enabling FULL_LAMINATION doubling increases effective thickness & BOM core layers', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.change(screen.getByTestId('trim-body-doubling-select'), {
      target: { value: 'FULL_LAMINATION' },
    });

    const cRow = useStudioStore.getState().compiledPlan.rows[0]!;
    expect(cRow.linearTrim?.bodyDoubling.effectiveThicknessMm).toBe(36); // 18 + 18
    expect(cRow.bomItems.some(b => b.materialRole === 'LAMINATION_CORE')).toBe(true);
  });

  it('16. InspectorLinearTrimTab UNDER_LIGHT_COVER toggles cover thickness, liner section, seamContinuous & wireExitHole', () => {
    loadTrimDraft('trim_underlight_cover');
    render(<InspectorLinearTrimTab />);

    fireEvent.click(screen.getByTestId('trim-cover-thickness-25'));
    fireEvent.change(screen.getByTestId('trim-wire-hole-side-select'), {
      target: { value: 'BOTH' },
    });
    fireEvent.click(screen.getByTestId('trim-liner-seam-continuous')); // false

    const trim = useStudioStore.getState().compiledPlan.rows[0]?.linearTrim;
    expect(trim?.summary.remainingWebMm).toBe(15); // 25 - 10
    const holes = trim?.sheetParts.flatMap(sp => sp.cncOps.filter(op => op.type === 'CIRCULAR_HOLE')) ?? [];
    // 2 sticks * BOTH ends when seamContinuous=false => 4 holes
    expect(holes.length).toBe(4);
  });

  it('17. InspectorLinearTrimTab toggling coatingMode to PVC_MEMBRANE triggers TRIM_VACUUM_UNDERCUT_SPLIT on overhang', () => {
    loadTrimDraft('trim_crown_classic_doubled');
    render(<InspectorLinearTrimTab />);

    fireEvent.change(screen.getByTestId('trim-coating-mode-select'), {
      target: { value: 'PVC_MEMBRANE' },
    });
    const st = useStudioStore.getState();
    expect(st.compiledPlan.rows[0]?.linearTrim?.routeMode).toBe('SEPARATE_BEFORE_COATING');
    expect(st.compiledPlan.dfm.issues.some(i => i.code === 'TRIM_VACUUM_UNDERCUT_SPLIT')).toBe(true);
  });

  it('18. InspectorLinearTrimTab toggling plinthWaterproofSeal adds and removes WATERPROOF_SEAL consumable in BOM', () => {
    loadTrimDraft('trim_plinth_liner');
    render(<InspectorLinearTrimTab />);

    const cb = screen.getByTestId('trim-plinth-waterproof-seal') as HTMLInputElement;
    expect(cb.checked).toBe(true);
    expect(
      useStudioStore.getState().compiledPlan.bomItems.some(b => b.consumableMeta?.kind === 'WATERPROOF_SEAL'),
    ).toBe(true);

    fireEvent.click(cb);
    expect(
      useStudioStore.getState().compiledPlan.bomItems.some(b => b.consumableMeta?.kind === 'WATERPROOF_SEAL'),
    ).toBe(false);
  });

  it('19. StudioOutliner renders LINEAR_TRIM row with Persian kind label, child parts, and working eye-hide toggle', () => {
    loadTrimDraft('trim_crown_classic_doubled');
    render(<StudioOutliner />);

    const rowNode = screen.getByTestId('outliner-row-trim-row-1');
    expect(rowNode.textContent).toContain('تاج / پاخور / زیرچراغی');

    fireEvent.click(screen.getByTestId('outliner-row-eye-trim-row-1'));
    expect(useStudioStore.getState().draft.rows[0]?.hiddenInScene).toBe(true);
  });

  it('20. buildStudioScene builds ExtrudeGeometry 3D meshes for LINEAR_TRIM with finite bounding box', () => {
    loadTrimDraft('trim_crown_classic_doubled');
    const st = useStudioStore.getState();
    const built = buildStudioScene(st.compiledPlan, {
      draft: st.draft,
      displayMode: 'finished',
    });

    const meshes: unknown[] = [];
    built.scene.traverse(obj => {
      if ((obj as { isMesh?: boolean }).isMesh && obj.userData?.partKind === 'COMPONENT') {
        meshes.push(obj);
      }
    });
    expect(meshes.length).toBeGreaterThan(3);
    expect(built.boundsSize.x).toBeGreaterThan(1000);
    expect(built.boundsSize.y).toBeGreaterThan(50);
    disposeThreeHierarchy(built.scene);
  });

  it('21. buildStudioScene exploded mode offsets top-cap upward & forward and backer backward relative to finished mode', () => {
    loadTrimDraft('trim_crown_classic_doubled');
    const st = useStudioStore.getState();

    const finished = buildStudioScene(st.compiledPlan, {
      draft: st.draft,
      displayMode: 'finished',
    });
    const exploded = buildStudioScene(st.compiledPlan, {
      draft: st.draft,
      displayMode: 'exploded',
      explosionPct: 100,
    });

    type Pos3 = { x: number; y: number; z: number };
    const findPos = (sceneRoot: typeof finished.scene, substr: string): Pos3 | null => {
      let found: Pos3 | null = null;
      sceneRoot.traverse(obj => {
        if (!found && typeof obj.userData?.partKey === 'string' && obj.userData.partKey.includes(substr)) {
          found = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        }
      });
      return found;
    };

    const finCap = findPos(finished.scene, 'topcap');
    const expCap = findPos(exploded.scene, 'topcap');
    const finBack = findPos(finished.scene, 'backer');
    const expBack = findPos(exploded.scene, 'backer');

    expect(expCap!.y).toBeGreaterThan(finCap!.y);
    expect(expCap!.z).toBeGreaterThan(finCap!.z);
    expect(expBack!.z).toBeLessThan(finBack!.z);

    disposeThreeHierarchy(finished.scene);
    disposeThreeHierarchy(exploded.scene);
  });

  it('22. StudioCommandGrid displays LINEAR_TRIM row badge and edits total length cleanly without corrupting spec', () => {
    loadTrimDraft('trim_crown_three_step');
    render(<StudioCommandGrid />);
    const badge = screen.getByTestId('row-linear-trim-badge-trim-row-1');
    expect(badge.textContent).toContain('تاج / پاخور / زیرچراغی');

    const wInput = screen.getByLabelText('متراژ ردیف 1') as HTMLInputElement;
    expect(wInput.value).toBe('15000');
    fireEvent.change(wInput, { target: { value: '7200' } });
    fireEvent.blur(wInput);

    const spec = useStudioStore.getState().draft.rows[0]?.spec as Record<string, unknown>;
    expect(spec.totalLengthMm).toBe(7200);
    expect(spec.trimCategory).toBe('CROWN');
  });
});
