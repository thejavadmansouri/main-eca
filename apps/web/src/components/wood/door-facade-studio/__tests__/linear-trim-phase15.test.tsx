import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { formatDfmIssueFa } from '../dfm-messages-fa';
import { InspectorLinearTrimTab } from '../InspectorLinearTrimTab';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(() => Promise.resolve([])),
}));

describe('Phase 15 — MOLDER_PLANER Production Line & Web Controls', () => {
  beforeEach(() => {
    const r = createPresetRow('trim_crown_three_step', {
      rowId: 'molder-ui-1',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft('phase15-web'),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [r],
      });
      useStudioStore.getState().setActiveRow('molder-ui-1');
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('01. translates all 4 TRIM_MOLDER_* DFM codes into Persian titles, details, and fixes', () => {
    const codes = [
      'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH',
      'TRIM_MOLDER_EXCEEDS_MAX_WIDTH',
      'TRIM_MOLDER_EXCEEDS_MAX_THICKNESS',
      'TRIM_MOLDER_UNKNOWN_CUTTERHEAD',
    ];
    for (const code of codes) {
      const tr = formatDfmIssueFa({ code, severity: 'BLOCKED', message: code, anchor: {} });
      expect(tr.titleFa.length).toBeGreaterThan(5);
      expect(tr.titleFa).not.toBe('هشدار کنترل مهندسی تولید');
      expect(tr.fixFa.length).toBeGreaterThan(10);
    }
  });

  it('02. InspectorLinearTrimTab switches CNC_SHEET -> MOLDER_PLANER, shows cutterhead selector & activates PLANER + MOLDER', () => {
    render(<InspectorLinearTrimTab />);

    fireEvent.change(screen.getByTestId('trim-production-method-select'), {
      target: { value: 'MOLDER_PLANER' },
    });

    expect(screen.getByTestId('trim-molder-stock-select')).toBeTruthy();
    expect(screen.getByTestId('trim-molder-cutter-select')).toBeTruthy();

    fireEvent.change(screen.getByTestId('trim-molder-cutter-select'), {
      target: { value: 'MLD_CROWN_OGEE' },
    });

    const st = useStudioStore.getState();
    const bomComp = st.compiledPlan.bomItems.find(b => b.partKind === 'COMPONENT');
    expect(bomComp?.route.stations).toContain('PLANER');
    expect(bomComp?.route.stations).toContain('MOLDER');
  });

  it('03. Switching molderStockKind to SOLID_WOOD excludes item from nestingParts while retaining BOM', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.change(screen.getByTestId('trim-production-method-select'), {
      target: { value: 'MOLDER_PLANER' },
    });
    fireEvent.change(screen.getByTestId('trim-molder-stock-select'), {
      target: { value: 'SOLID_WOOD' },
    });

    const st = useStudioStore.getState();
    expect(st.compiledPlan.nestingParts.length).toBe(0);
    expect(st.compiledPlan.bomItems.some(b => b.bomKind === 'INDEPENDENT_PART')).toBe(true);
  });

  it('04. Entering totalLengthMm=300 under MOLDER_PLANER surfaces TRIM_MOLDER_BELOW_MIN_FEED_LENGTH BLOCKED', () => {
    render(<InspectorLinearTrimTab />);
    fireEvent.change(screen.getByTestId('trim-production-method-select'), {
      target: { value: 'MOLDER_PLANER' },
    });
    const lenInput = screen.getByTestId('trim-total-length-input') as HTMLInputElement;
    fireEvent.change(lenInput, { target: { value: '300' } });
    fireEvent.blur(lenInput);

    const st = useStudioStore.getState();
    expect(st.compiledPlan.dfm.status).toBe('BLOCKED');
    expect(
      st.compiledPlan.dfm.issues.some(i => i.code === 'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH'),
    ).toBe(true);
  });
});
