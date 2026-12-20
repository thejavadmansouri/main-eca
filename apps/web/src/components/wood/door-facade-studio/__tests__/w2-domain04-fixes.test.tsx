import React from 'react';
import { afterEach, describe, expect, it, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  faceCanvasSchema,
  getOptionDefinition,
  initialWorkshopStandards,
  studioDraftSchema,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import { BUILTIN_KARDO_DEFAULT_TEMPLATES } from '@/lib/studio-templates-api';
import { InspectorOptionsTab } from '../InspectorOptionsTab';
import { OPTION_UI_REGISTRY } from '../option-ui-registry';
import { ProjectDefaultsBar } from '../ProjectDefaultsBar';
import { createStudioStore, useStudioStore } from '../studio-store';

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
    orderId: 'ORD-W2-UI-1',
    workshopStandards: makeVerifiedStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶',
      thicknessMm: 18,
      sheetId: 'default',
      pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
    },
    rows: [
      {
        studioRowId: 'row-flat-1',
        rowOrder: 0,
        label: 'درب ۱',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
        },
        options: {},
      },
      {
        studioRowId: 'row-flat-2',
        rowOrder: 1,
        label: 'درب ۲ غیرهدف',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 400,
          heightMm: 600,
          thicknessMm: 16,
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'VENEER' },
        },
      },
    ],
  };
}

describe('04.02-F01: edge.thicknessMm UI numeric type & compile chain', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    useStudioStore.getState().loadDraft(makeSampleDraft());
    useStudioStore.getState().setActiveRow('row-flat-1');
  });

  it('stores numeric 1 and 2 on chip click, preserves across JSON save/reload, and compiles without OPTION_VALUE_INVALID', () => {
    render(<InspectorOptionsTab />);

    fireEvent.click(screen.getByTestId('chip-edge.thicknessMm-2'));
    let row = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'row-flat-1')!;
    expect(row.options?.['edge.thicknessMm']).toEqual({ state: 'VALUE', value: 2 });
    expect(typeof (row.options?.['edge.thicknessMm'] as { value: unknown }).value).toBe('number');

    fireEvent.click(screen.getByTestId('chip-edge.thicknessMm-1'));
    row = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'row-flat-1')!;
    expect(row.options?.['edge.thicknessMm']).toEqual({ state: 'VALUE', value: 1 });
    expect(typeof (row.options?.['edge.thicknessMm'] as { value: unknown }).value).toBe('number');

    // Save/reload round-trip
    const reloaded = JSON.parse(JSON.stringify(useStudioStore.getState().draft)) as StudioDraft;
    expect(studioDraftSchema.safeParse(reloaded).success).toBe(true);
    const plan = compileStudioDraftToOrderPlan(reloaded, { orderId: 'ORD-W2-UI-1' });
    expect(plan.dfm.issues.some(i => i.code === 'OPTION_VALUE_INVALID')).toBe(false);
    expect(plan.dfm.status).toBe('OK');
    const bom1 = plan.rows.find(r => r.studioRowId === 'row-flat-1')!.bomItems[0]!;
    expect(bom1.edgeBandsMm).toEqual({ L1: 1, L2: 1, W1: 1, W2: 1 });
    expect(bom1.cutDims).toEqual({ widthMm: 498, heightMm: 718 });
  });

  it('does NOT silently reset an invalid string edge.thicknessMm value and flags OPTION_VALUE_INVALID', () => {
    const badDraft = makeSampleDraft();
    badDraft.rows[0]!.options = {
      'edge.thicknessMm': { state: 'VALUE', value: 'bad-mm' },
    };
    useStudioStore.getState().loadDraft(badDraft);
    render(<InspectorOptionsTab />);

    const rowAfterRender = useStudioStore.getState().draft.rows[0]!;
    expect(rowAfterRender.options?.['edge.thicknessMm']).toEqual({ state: 'VALUE', value: 'bad-mm' });
    expect(screen.getByTestId('options-validation-banner').textContent).toContain('edge.thicknessMm');

    const plan = useStudioStore.getState().compiledPlan;
    expect(plan.dfm.status).toBe('BLOCKED');
    expect(plan.dfm.issues.some(i => i.code === 'OPTION_VALUE_INVALID')).toBe(true);
  });
});

describe('04.02-F02: applyTemplateSnapshot contract across DOOR_STYLE, OPTION_BUNDLE, COMPOSITE_PROJECT & failure safety', () => {
  it('applies KD-DEFAULT-DOOR-NEOCLASSIC DOOR_STYLE cleanly without nesting spec.spec or spec.options, leaving non-target rows untouched', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-TPL-1');
    const nonTargetBefore = JSON.stringify(store.getState().draft.rows[1]);
    const neoTpl = BUILTIN_KARDO_DEFAULT_TEMPLATES.find(t => t.code === 'KD-DEFAULT-DOOR-NEOCLASSIC')!;
    expect(neoTpl).toBeDefined();

    store.getState().applyTemplateSnapshot(
      { rowId: 'row-flat-1' },
      {
        templateId: neoTpl.id,
        code: neoTpl.code,
        nameFa: neoTpl.nameFa,
        level: neoTpl.level,
        category: neoTpl.category,
        schemaVersion: neoTpl.schemaVersion,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: neoTpl.payload,
      },
    );

    const updatedDraft = store.getState().draft;
    const row1 = updatedDraft.rows[0]!;
    expect(row1.spec.widthMm).toBe(500);
    expect(row1.spec.heightMm).toBe(720);
    expect(row1.spec.thicknessMm).toBe(18);
    expect((row1.spec as Record<string, unknown>).spec).toBeUndefined();
    expect((row1.spec as Record<string, unknown>).options).toBeUndefined();
    expect(row1.spec.canvas).toBeDefined();
    expect(row1.options?.['finish.coating']).toEqual({ state: 'VALUE', value: 'POLYURETHANE' });
    expect(JSON.stringify(updatedDraft.rows[1])).toBe(nonTargetBefore);

    expect(studioDraftSchema.safeParse(updatedDraft).success).toBe(true);
    const plan = compileStudioDraftToOrderPlan(updatedDraft, { orderId: 'ORD-TPL-1' });
    expect(plan.dfm.status).toBe('OK');
    expect(plan.rows[0]!.bomItems[0]!.cncOps.some(op => op.type === 'FACE_ZONE')).toBe(true);
  });

  it('applies DOOR_STYLE onto a COLUMN row face from payload.spec.canvas cleanly', () => {
    const colDraft: StudioDraft = {
      ...makeSampleDraft(),
      rows: [
        {
          studioRowId: 'col-row-1',
          rowOrder: 0,
          label: 'ستون ۱',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            columnSpec: {
              kind: 'REGULAR',
              heightMm: 2400,
              thicknessMm: 16,
              sideCount: 4,
              diameterMm: 300,
              diameterType: 'INSCRIBED',
              generateBulkheads: false,
            },
          },
        },
      ],
    };
    const store = createStudioStore(colDraft, 'ORD-COL-DOORSTYLE');
    const neoTpl = BUILTIN_KARDO_DEFAULT_TEMPLATES.find(t => t.code === 'KD-DEFAULT-DOOR-NEOCLASSIC')!;
    store.getState().applyTemplateSnapshot(
      { rowId: 'col-row-1', faceId: 'face-0' },
      {
        templateId: neoTpl.id,
        code: neoTpl.code,
        nameFa: neoTpl.nameFa,
        level: neoTpl.level,
        category: neoTpl.category,
        schemaVersion: neoTpl.schemaVersion,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: neoTpl.payload,
      },
    );
    const updatedCol = store.getState().draft.rows[0]!;
    expect((updatedCol.spec as { faceOverrides?: Record<string, { canvas?: unknown }> }).faceOverrides?.['face-0']?.canvas).toBeDefined();
    expect(studioDraftSchema.safeParse(store.getState().draft).success).toBe(true);
  });

  it('applies wrapped OPTION_BUNDLE { options, partEdges } cleanly without polluting row.options', () => {
    const store = createStudioStore(makeSampleDraft(), 'ORD-TPL-2');
    store.getState().applyTemplateSnapshot(
      { rowId: 'row-flat-1' },
      {
        templateId: 'tpl-opt-wrapped',
        code: 'TPL-OPT-WRAPPED',
        nameFa: 'بسته با لبه',
        level: 'WORKSHOP_SHARED',
        category: 'OPTION_BUNDLE',
        schemaVersion: 1,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: {
          options: {
            'finish.coating': { state: 'VALUE', value: 'VENEER' },
          },
          partEdges: {
            L1: { 'edge.miter': { state: 'VALUE', value: '45_left' } },
          },
        },
      },
    );

    const row1 = store.getState().draft.rows[0]!;
    expect((row1.options as Record<string, unknown>).options).toBeUndefined();
    expect((row1.options as Record<string, unknown>).partEdges).toBeUndefined();
    expect(row1.options?.['finish.coating']).toEqual({ state: 'VALUE', value: 'VENEER' });
    expect(row1.partEdges?.L1?.['edge.miter']).toEqual({ state: 'VALUE', value: '45_left' });

    expect(studioDraftSchema.safeParse(store.getState().draft).success).toBe(true);
    const plan = compileStudioDraftToOrderPlan(store.getState().draft, { orderId: 'ORD-TPL-2' });
    const bom1 = plan.rows[0]!.bomItems[0]!;
    expect(bom1.cncOps.some(op => op.type === 'MITER_45' && op.edge === 'L1')).toBe(true);
    expect(bom1.route.stations).toContain('MITER');
    expect(bom1.route.stations).toContain('VENEER_PRESS');
  });

  it('supports COMPOSITE_PROJECT in FaceCanvas schema and applyTemplateSnapshot, and never corrupts draft on invalid apply', () => {
    // faceCanvasSchema must accept COMPOSITE_PROJECT snapshot category
    const fcRes = faceCanvasSchema.safeParse({
      faceId: 'f1',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      offsetX: 0,
      offsetY: 0,
      mirror: 'NONE',
      symmetric: true,
      split: 'VERTICAL',
      dividerMm: 0,
      zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
      appliedTemplateSnapshot: {
        templateId: 'tpl-comp-1',
        code: 'TPL-COMP-1',
        nameFa: 'پروژه ترکیبی',
        level: 'WORKSHOP_SHARED',
        category: 'COMPOSITE_PROJECT',
        schemaVersion: 1,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: {},
      },
    });
    expect(fcRes.success).toBe(true);

    // Apply COMPOSITE_PROJECT template onto a COMPOSITE_PROJECT row
    const compDraft: StudioDraft = {
      ...makeSampleDraft(),
      rows: [
        {
          studioRowId: 'comp-row-1',
          rowOrder: 0,
          label: 'کافی‌بار',
          quantity: 1,
          kind: 'COMPOSITE_PROJECT',
          spec: {
            partName: 'کافی‌بار اولیه',
            subItems: [
              {
                subItemId: 'sub-panel-1',
                kind: 'FLAT_PANEL',
                label: 'پنل اولیه',
                spec: { widthMm: 600, heightMm: 800, thicknessMm: 18 },
                transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
              },
            ],
          },
        },
      ],
    };
    const compStore = createStudioStore(compDraft, 'ORD-COMP-TPL');
    compStore.getState().applyTemplateSnapshot(
      { rowId: 'comp-row-1' },
      {
        templateId: 'tpl-comp-proj',
        code: 'TPL-COMP-PROJ',
        nameFa: 'قالب کافی‌بار',
        level: 'WORKSHOP_SHARED',
        category: 'COMPOSITE_PROJECT',
        schemaVersion: 1,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: {
          kind: 'COMPOSITE_PROJECT',
          spec: {
            partName: 'کافی‌بار جدید',
            subItems: [
              {
                subItemId: 'sub-panel-2',
                kind: 'FLAT_PANEL',
                label: 'پنل کافی‌بار',
                spec: { widthMm: 900, heightMm: 2200, thicknessMm: 18 },
                transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
              },
            ],
          },
        },
      },
    );
    expect(compStore.getState().draft.rows[0]!.spec.partName).toBe('کافی‌بار جدید');
    expect(studioDraftSchema.safeParse(compStore.getState().draft).success).toBe(true);
    const compPlan = compileStudioDraftToOrderPlan(compStore.getState().draft, { orderId: 'ORD-COMP-TPL' });
    expect(compPlan.dfm.status).toBe('OK');

    // Invalid OPTION_BUNDLE with unknown key must not corrupt draft
    const store = createStudioStore(makeSampleDraft(), 'ORD-TPL-BAD');
    const beforeSnapshot = JSON.stringify(store.getState().draft);
    store.getState().applyTemplateSnapshot(
      { rowId: 'row-flat-1' },
      {
        templateId: 'tpl-bad',
        code: 'TPL-BAD',
        nameFa: 'بسته نامعتبر',
        level: 'WORKSHOP_SHARED',
        category: 'OPTION_BUNDLE',
        schemaVersion: 1,
        appliedAtIso: '2026-12-15T00:00:00Z',
        payloadSnapshot: {
          options: { 'finish.coating': { state: 'VALUE', value: 'VENEER' } },
          rogueField: 123,
        },
      },
    );
    expect(JSON.stringify(store.getState().draft)).toBe(beforeSnapshot);
  });
});

describe('04.02-F04: Full UI & ProjectDefaultsBar option registry parity', () => {
  it('verifies every key in OPTION_UI_REGISTRY and ProjectDefaultsBar is registered in ENGINEERING_OPTION_REGISTRY with valid choices', () => {
    for (const [id, meta] of Object.entries(OPTION_UI_REGISTRY)) {
      const def = getOptionDefinition(id);
      expect(def, `OPTION_UI_REGISTRY key "${id}" missing from ENGINEERING_OPTION_REGISTRY`).toBeDefined();
      if (meta.choices && def) {
        for (const ch of meta.choices) {
          const parsed = def.valueSchema.safeParse(ch.value);
          expect(
            parsed.success,
            `Choice value ${JSON.stringify(ch.value)} (${typeof ch.value}) for "${id}" failed EngineeringOptionRegistry valueSchema`,
          ).toBe(true);
        }
      }
    }

    // Verify curve.skin includes SOLID_MACHINED and SOLID_LAMINATED
    const curveChoices = OPTION_UI_REGISTRY['curve.skin']?.choices?.map(c => c.value) ?? [];
    expect(curveChoices).toContain('SOLID_MACHINED');
    expect(curveChoices).toContain('SOLID_LAMINATED');

    // Verify ProjectDefaultsBar double-sided + back RAL color writes registered options with zero OPTION_UNREGISTERED warnings
    useStudioStore.getState().loadDraft(makeSampleDraft());
    render(<ProjectDefaultsBar />);
    act(() => {
      fireEvent.click(screen.getByLabelText('رنگ دورو'));
    });
    const backSelect = screen.getByLabelText('رنگ پشت درب') as HTMLSelectElement;
    act(() => {
      fireEvent.change(backSelect, { target: { value: 'RAL 9010' } });
    });

    const opts = useStudioStore.getState().draft.projectDefaults.options ?? {};
    for (const key of Object.keys(opts)) {
      expect(getOptionDefinition(key), `ProjectDefaultsBar option "${key}" must be registered`).toBeDefined();
    }
    const plan = useStudioStore.getState().compiledPlan;
    expect(plan.dfm.issues.some(i => i.code === 'OPTION_UNREGISTERED')).toBe(false);
  });
});
