import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InspectorLinearTrimTab } from '../InspectorLinearTrimTab';
import { StudioTemplatePickerDialog } from '../StudioTemplatePickerDialog';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(() => Promise.resolve([])),
}));

describe('Phase 14 — TRIM_STYLE Library & Linear-Meter Costing UI', () => {
  afterEach(() => {
    cleanup();
  });

  it('01. InspectorLinearTrimTab renders live linear-meter cost & suggested sale price readout', () => {
    const row = createPresetRow('trim_crown_classic_doubled', {
      rowId: 'cost-trim-1',
      rowOrder: 0,
      thicknessMm: 18,
    });
    act(() => {
      useStudioStore.getState().loadDraft({
        ...createDefaultStudioDraft('phase14-web'),
        workshopStandards: createKardoWorkshopStandards(),
        rows: [row],
      });
      useStudioStore.getState().setActiveRow('cost-trim-1');
    });

    render(<InspectorLinearTrimTab />);
    const costCard = screen.getByTestId('trim-inspector-cost-card');
    expect(costCard.textContent).toContain('قیمت هر متر طول');
    expect(costCard.textContent).toContain('جمع کل');
  });

  it('02. StudioTemplatePickerDialog supports TRIM_STYLE category and filters built-in KS15–KS20 trim samples', async () => {
    const onSelect = vi.fn();
    render(
      <StudioTemplatePickerDialog
        open
        onOpenChange={() => {}}
        category="TRIM_STYLE"
        allowCategorySwitch
        onApply={onSelect}
      />,
    );

    const catSelect = screen.getByLabelText('دسته‌بندی الگو') as HTMLSelectElement;
    expect(Array.from(catSelect.options).some(o => o.value === 'TRIM_STYLE')).toBe(true);
    fireEvent.change(catSelect, { target: { value: 'TRIM_STYLE' } });

    expect((await screen.findAllByText(/KS15/)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/KS20/)).length).toBeGreaterThan(0);
  });
});
