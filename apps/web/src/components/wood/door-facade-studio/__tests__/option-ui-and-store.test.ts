import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import {
  getOptionUiMeta,
  getVisibleOptionUiList,
  OPTION_UI_REGISTRY,
} from '../option-ui-registry';
import { createStudioStore } from '../studio-store';

function makeVerifiedStandards() {
  const std = initialWorkshopStandards();
  for (const key of CALIBRATION_KEYS) {
    std.calibration!.standards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return std;
}

function makeSampleDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-STORE-1',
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
        studioRowId: 'Row-1',
        rowOrder: 0,
        label: 'درب ۱',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          hasHingeCup: true,
          hingeCupDepthMm: 12.5,
          canvas: {
            faceId: 'f1',
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 8 }],
          },
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
        },
      },
      {
        studioRowId: 'Row-2',
        rowOrder: 1,
        label: 'درب ۲',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 600,
          heightMm: 720,
          thicknessMm: 18,
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
          'facade.glass': { state: 'VALUE', value: '2x2' },
        },
      },
      {
        studioRowId: 'Row-3',
        rowOrder: 2,
        label: 'قوس ۱',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          maxSheetSpanMmFallback: 2400,
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 800,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 300,
              curveStartMm: 0,
              curveEndMm: 400,
              sweepDeg: 90,
              skin: { method: '5+3' },
            },
          },
        },
      },
    ],
  };
}

describe('2.1A Option UI Registry', () => {
  it('registers all 9 ROW_OPTION_DEFS groups plus hardware, allowances, edges, and catalog options', () => {
    const requiredIds = [
      'finish.coating',
      'facade.glass',
      'facade.slat',
      'decor.columnFlower',
      'decor.crownPlinth',
      'facade.striped',
      'decor.steelStrip',
      'lighting.liner',
      'packing.level',
      'hardware.handleType',
      'hardware.handlePosition',
      'finish.doubleSided',
      'edge.backGroove',
      'hardware.shelfPins',
      'facade.cornerRadiusMm',
      'edge.miter',
      'allowance.pressOversizePerSideMm',
      'allowance.cncTrimOversizePerSideMm',
      'grain.direction',
      'edge.bandsMm',
      'edge.thicknessMm',
      'hardware.hingeSide',
      'hardware.hingeCount',
      'finish.ralColor',
      'facade.doorModelCode',
      'column.capital',
      'curve.skin',
    ];
    for (const id of requiredIds) {
      expect(OPTION_UI_REGISTRY[id], `Missing UI registry entry for ${id}`).toBeDefined();
    }
    expect(getOptionUiMeta('finish.coating')?.shortcut).toBe('1');
    expect(getOptionUiMeta('packing.level')?.shortcut).toBe('9');
    expect(getOptionUiMeta('finish.doubleSided')?.badgeFormatter?.('same_color')).toBe('دورو رنگ');
  });

  it('filters visible options dynamically via visibleWhen predicates', () => {
    const flatHidden = getVisibleOptionUiList({
      rowKind: 'FLAT_PANEL',
      scope: 'ROW',
      resolvedValues: { 'hardware.hingeSide': 'none', 'hardware.handleType': 'none' },
    }).map(o => o.id);
    expect(flatHidden).not.toContain('hardware.hingeCount');
    expect(flatHidden).not.toContain('hardware.handlePosition');
    expect(flatHidden).not.toContain('curve.skin');
    expect(flatHidden).not.toContain('column.capital');

    const flatActive = getVisibleOptionUiList({
      rowKind: 'FLAT_PANEL',
      scope: 'ROW',
      resolvedValues: { 'hardware.hingeSide': 'left', 'hardware.handleType': 'two_hole_160' },
    }).map(o => o.id);
    expect(flatActive).toContain('hardware.hingeCount');
    expect(flatActive).toContain('hardware.handlePosition');

    const curveVisible = getVisibleOptionUiList({
      rowKind: 'CURVE_ARCH',
      scope: 'ROW',
      resolvedValues: {},
    }).map(o => o.id);
    expect(curveVisible).toContain('curve.skin');
    expect(curveVisible).not.toContain('hardware.hingeSide');
  });
});

describe('2.1A Studio Store (Zustand + Incremental Compile + 50-Step Undo/Redo + Mixed Multi-Select)', () => {
  it('compiles incrementally on single-row edits and tracks recovery state', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-STORE-1');
    expect(store.getState().recovery.clientRequestId).toBeTruthy();
    store.getState().setRecoveryState({ pendingOrderId: 'ORD-REAL-99', expectedRevision: 2 });
    expect(store.getState().recovery.pendingOrderId).toBe('ORD-REAL-99');
    expect(store.getState().recovery.expectedRevision).toBe(2);

    store.getState().updateRow('Row-2', { spec: { widthMm: 650 } });
    expect(store.getState().recomputedRowIds).toEqual(['Row-2']);
    expect(store.getState().reusedRowIds.sort()).toEqual(['Row-1', 'Row-3']);
    const row2Bom = store.getState().compiledPlan.rows.find(r => r.studioRowId === 'Row-2')?.bomItems[0];
    // 650 - 2 - 2 + 2*10 = 666
    expect(row2Bom?.cutDims.widthMm).toBe(666);
  });

  it('supports Mixed multi-select aggregation and preserves differing options on bulk edit', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-STORE-1');
    store.getState().setSelectedRows(['Row-1', 'Row-2']);

    expect(store.getState().getMixedSelectionState('hardware.hingeSide')).toEqual({
      kind: 'UNIFORM',
      value: { state: 'VALUE', value: 'left' },
    });
    expect(store.getState().getMixedSelectionState('finish.coating')).toEqual({
      kind: 'MIXED',
      distinctCount: 2,
    });

    // Bulk edit hardware.hingeSide -> right; finish.coating differences & facade.glass MUST stay intact!
    store.getState().updateRowsBulk(['Row-1', 'Row-2'], {
      options: { 'hardware.hingeSide': { state: 'VALUE', value: 'right' } },
    });
    const rows = store.getState().draft.rows;
    expect(rows[0]!.options?.['finish.coating']).toEqual({ state: 'VALUE', value: 'POLYURETHANE' });
    expect(rows[1]!.options?.['finish.coating']).toEqual({ state: 'VALUE', value: 'MEMBRANE' });
    expect(rows[1]!.options?.['facade.glass']).toEqual({ state: 'VALUE', value: '2x2' });
    expect(rows[0]!.options?.['hardware.hingeSide']).toEqual({ state: 'VALUE', value: 'right' });
    expect(rows[1]!.options?.['hardware.hingeSide']).toEqual({ state: 'VALUE', value: 'right' });
  });

  it('enforces 50-step command Undo/Redo, selectiveCopyRow, duplicateRow, reorderRows, and zero-bug edgeDeducted reset', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-STORE-1');

    // Push 55 edits -> undo stack capped at 50
    for (let i = 1; i <= 55; i++) {
      store.getState().updateRow('Row-2', { spec: { widthMm: 600 + i, edgeDeducted: true, cutWidthMm: 999 } });
    }
    expect(store.getState().undoStack.length).toBe(50);
    // Verify stale edgeDeducted / cutWidthMm were reset and cutDims computed cleanly from finishedDims (655 - 4 + 20 = 671)
    expect((store.getState().draft.rows[1]!.spec as Record<string, unknown>).edgeDeducted).toBeUndefined();
    const bomAfter55 = store.getState().compiledPlan.rows[1]!.bomItems[0]!;
    expect(bomAfter55.cutDims.widthMm).toBe(671);

    expect(store.getState().undo()).toBe(true);
    expect(store.getState().canRedo()).toBe(true);
    expect((store.getState().draft.rows[1]!.spec as Record<string, unknown>).widthMm).toBe(654);
    expect(store.getState().redo()).toBe(true);
    expect((store.getState().draft.rows[1]!.spec as Record<string, unknown>).widthMm).toBe(655);

    // selectiveCopyRow FRAME_ONLY copies canvas from Row-1 to Row-2 without overwriting Row-2 widthMm
    store.getState().selectiveCopyRow('Row-1', ['Row-2'], 'FRAME_ONLY');
    expect((store.getState().draft.rows[1]!.spec as Record<string, unknown>).widthMm).toBe(655);
    expect((store.getState().draft.rows[1]!.spec as Record<string, unknown>).canvas).toBeTruthy();

    // duplicateRow generates fresh studioRowId; reorderRows preserves IDs
    const dupId = store.getState().duplicateRow('Row-1');
    expect(dupId).toBe('Row-1-copy-1');
    store.getState().reorderRows([dupId, 'Row-2', 'Row-1', 'Row-3']);
    expect(store.getState().draft.rows.map(r => r.studioRowId)).toEqual([
      dupId,
      'Row-2',
      'Row-1',
      'Row-3',
    ]);
  });

  it('supports previewQuickFix (dry-run), 1-step undoable applyQuickFix, updateZone, and immutable applyTemplateSnapshot', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-STORE-1');

    // Row-1 has 18mm thickness, 12.5mm hinge cup, 8mm front groove -> remaining web = -2.5mm -> BLOCKED HINGE_GROOVE_INTERFERENCE
    const row1Before = store.getState().compiledPlan.rows.find(r => r.studioRowId === 'Row-1')!;
    const interferenceIssue = row1Before.dfmIssues.find(i => i.code === 'HINGE_GROOVE_INTERFERENCE')!;
    expect(interferenceIssue).toBeDefined();

    // Dry-run previewQuickFix does NOT mutate store
    const preview = store.getState().previewQuickFix(interferenceIssue);
    expect(preview.changed).toBe(true);
    expect(preview.afterRow?.dfmStatus).toBe('OK');
    expect(store.getState().compiledPlan.rows[0]!.dfmStatus).toBe('BLOCKED');

    // Apply as 1 undoable command
    store.getState().applyQuickFix(interferenceIssue);
    expect(store.getState().compiledPlan.rows[0]!.dfmStatus).toBe('OK');
    expect(store.getState().undo()).toBe(true);
    expect(store.getState().compiledPlan.rows[0]!.dfmStatus).toBe('BLOCKED');

    // updateZone modifies zone depthMm cleanly (18 - 4 - 12.5 = 1.5mm < 2mm min web -> WARNING)
    store.getState().updateZone('Row-1', 'z1', { depthMm: 4 }, 'f1');
    expect(store.getState().compiledPlan.rows[0]!.dfmStatus).toBe('WARNING');

    // applyTemplateSnapshot embeds immutable snapshot on row
    store.getState().applyTemplateSnapshot(
      { rowId: 'Row-2' },
      {
        templateId: 'tpl-shaker',
        code: 'KD-DOOR-SHAKER',
        nameFa: 'درب شیکر',
        level: 'WORKSHOP_SHARED',
        category: 'OPTION_BUNDLE',
        schemaVersion: 1,
        appliedAtIso: '2026-12-13T01:40:00Z',
        payloadSnapshot: {
          'finish.coating': { state: 'VALUE', value: 'VENEER' },
        },
      },
    );
    const row2 = store.getState().draft.rows.find(r => r.studioRowId === 'Row-2')!;
    expect(row2.appliedTemplateSnapshot?.code).toBe('KD-DOOR-SHAKER');
    expect(row2.options?.['finish.coating']).toEqual({ state: 'VALUE', value: 'VENEER' });
  });
});
