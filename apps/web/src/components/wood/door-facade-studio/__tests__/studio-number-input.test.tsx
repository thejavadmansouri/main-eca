import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type {
  StudioColumnRowSpec,
  StudioCompositeProjectSpec,
  StudioCurveArchRowSpec,
  StudioDraft,
} from '@warehouse-os/wood-engine';
import { InspectorColumnCurveTab } from '../InspectorColumnCurveTab';
import { ProjectDefaultsBar } from '../ProjectDefaultsBar';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioInspector } from '../StudioInspector';
import { StudioNumberInput } from '../StudioNumberInput';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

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

function makeDraft(rows: StudioDraft['rows']): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-NUM-INPUT-TEST',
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

describe('StudioNumberInput & studio numeric entry', () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft('ORD-NUM-INPUT-RESET'));
  });

  afterEach(() => {
    cleanup();
  });

  describe('StudioNumberInput standalone behavior', () => {
    it('allows clearing and typing multi-digit numbers whose prefix is below min (e.g. 4 -> "" -> "1" -> "11")', () => {
      const committed: number[] = [];
      const Harness = () => {
        const [val, setVal] = React.useState(4);
        return (
          <StudioNumberInput
            aria-label="sides"
            value={val}
            min={3}
            max={12}
            integer
            clampOnBlur
            onCommit={n => {
              committed.push(n);
              setVal(n);
            }}
          />
        );
      };

      render(<Harness />);
      const input = screen.getByLabelText('sides') as HTMLInputElement;
      expect(input.value).toBe('4');

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: '' } });
      expect(input.value).toBe('');
      expect(committed).toEqual([]);

      fireEvent.change(input, { target: { value: '1' } });
      expect(input.value).toBe('1');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(committed).toEqual([]);

      fireEvent.change(input, { target: { value: '11' } });
      expect(input.value).toBe('11');
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(committed).toEqual([11]);
    });

    it('clamps out-of-range values on blur/Enter and reverts invalid/empty drafts', () => {
      const committed: number[] = [];
      const Harness = () => {
        const [val, setVal] = React.useState(6);
        return (
          <StudioNumberInput
            aria-label="clamped"
            value={val}
            min={3}
            max={12}
            integer
            clampOnBlur
            onCommit={n => {
              committed.push(n);
              setVal(n);
            }}
          />
        );
      };

      render(<Harness />);
      const input = screen.getByLabelText('clamped') as HTMLInputElement;

      // Empty blur reverts without committing
      fireEvent.change(input, { target: { value: '' } });
      fireEvent.blur(input);
      expect(input.value).toBe('6');
      expect(committed).toEqual([]);

      // Below min clamps to 3 on blur
      fireEvent.change(input, { target: { value: '1' } });
      fireEvent.blur(input);
      expect(input.value).toBe('3');
      expect(committed).toEqual([3]);

      // Above max clamps to 12 on Enter
      fireEvent.change(input, { target: { value: '99' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input.value).toBe('12');
      expect(committed).toEqual([3, 12]);

      // Escape reverts uncommitted draft
      fireEvent.change(input, { target: { value: 'abc' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(input.value).toBe('12');
      expect(committed).toEqual([3, 12]);
    });

    it('supports decimals ("0." -> "0.5", "12." -> "12.0" -> "12.05"), negatives, Persian digits & decimal separators', () => {
      const committed: number[] = [];
      const Harness = () => {
        const [val, setVal] = React.useState(0);
        return (
          <StudioNumberInput
            aria-label="decimal-neg"
            value={val}
            allowNegative
            onCommit={n => {
              committed.push(n);
              setVal(n);
            }}
          />
        );
      };

      render(<Harness />);
      const input = screen.getByLabelText('decimal-neg') as HTMLInputElement;

      // Trailing decimal preserved while typing
      fireEvent.change(input, { target: { value: '0.' } });
      expect(input.value).toBe('0.');

      fireEvent.change(input, { target: { value: '0.5' } });
      expect(input.value).toBe('0.5');

      fireEvent.change(input, { target: { value: '12.' } });
      expect(input.value).toBe('12.');
      fireEvent.change(input, { target: { value: '12.0' } });
      expect(input.value).toBe('12.0');
      fireEvent.change(input, { target: { value: '12.05' } });
      expect(input.value).toBe('12.05');

      // Negative entry
      fireEvent.change(input, { target: { value: '-' } });
      expect(input.value).toBe('-');
      fireEvent.change(input, { target: { value: '-15' } });
      expect(input.value).toBe('-15');

      // Persian digits and Arabic/Persian decimal separator
      fireEvent.change(input, { target: { value: '۱۲٫۵' } });
      expect(input.value).toBe('۱۲٫۵');
      fireEvent.blur(input);
      expect(input.value).toBe('12.5');
      expect(committed).toEqual([0, 0.5, 12, 12, 12.05, -15, 12.5]);
    });

    it('updates displayed text on external value changes and mm<->cm displayUnit switches', () => {
      const onCommit = vi.fn();
      const { rerender } = render(
        <StudioNumberInput
          aria-label="unit-num"
          displayUnit="mm"
          value={450}
          onCommit={onCommit}
        />,
      );
      const input = screen.getByLabelText('unit-num') as HTMLInputElement;
      expect(input.value).toBe('450');

      rerender(
        <StudioNumberInput
          aria-label="unit-num"
          displayUnit="cm"
          value={450}
          onCommit={onCommit}
        />,
      );
      expect(input.value).toBe('45');

      // Typing in cm commits scaled mm
      fireEvent.change(input, { target: { value: '۱۲٫۵' } });
      expect(onCommit).toHaveBeenCalledWith(125);

      // External update (e.g. Undo) updates display
      rerender(
        <StudioNumberInput
          aria-label="unit-num"
          displayUnit="cm"
          value={600}
          onCommit={onCommit}
        />,
      );
      expect(input.value).toBe('60');
    });

    it('calls onClear on empty blur when provided', () => {
      const onCommit = vi.fn();
      const onClear = vi.fn();
      render(
        <StudioNumberInput
          aria-label="clearable"
          value={5}
          min={0}
          integer
          onCommit={onCommit}
          onClear={onClear}
        />,
      );
      const input = screen.getByLabelText('clearable') as HTMLInputElement;
      fireEvent.change(input, { target: { value: '' } });
      expect(onClear).not.toHaveBeenCalled();
      fireEvent.blur(input);
      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });

  describe('Design Studio integration', () => {
    it('InspectorColumnCurveTab: allows entering 11 and ۱۱ in تعداد وجه (۳ تا ۱۲), clamps out-of-range on blur, and updates BOM', () => {
      const regCol = createPresetRow('col_regular_4', {
        rowId: 'col-reg-11',
        rowOrder: 0,
        thicknessMm: 16,
      });
      act(() => {
        useStudioStore.getState().loadDraft(makeDraft([regCol]));
        useStudioStore.getState().setActiveRow('col-reg-11');
      });

      render(<InspectorColumnCurveTab />);
      const sideInput = screen.getByLabelText('تعداد وجه') as HTMLInputElement;
      expect(sideInput.value).toBe('4');

      // Clear -> type "1" -> type "11"
      fireEvent.focus(sideInput);
      fireEvent.change(sideInput, { target: { value: '' } });
      expect(sideInput.value).toBe('');
      fireEvent.change(sideInput, { target: { value: '1' } });
      expect(sideInput.value).toBe('1');
      fireEvent.change(sideInput, { target: { value: '11' } });
      expect(sideInput.value).toBe('11');
      fireEvent.blur(sideInput);

      const colSpecAfter11 = (
        useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec
      ).columnSpec as { sideCount: number };
      expect(colSpecAfter11.sideCount).toBe(11);
      const staveItems = useStudioStore
        .getState()
        .compiledPlan.rows[0]!.bomItems.filter(b => b.partKey.startsWith('stave-'));
      expect(staveItems).toHaveLength(11);

      // Persian numerals "۹"
      fireEvent.change(sideInput, { target: { value: '۹' } });
      fireEvent.blur(sideInput);
      const colSpecAfter9 = (
        useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec
      ).columnSpec as { sideCount: number };
      expect(colSpecAfter9.sideCount).toBe(9);

      // Out-of-range "2" clamps to 3 on blur
      fireEvent.change(sideInput, { target: { value: '2' } });
      fireEvent.blur(sideInput);
      expect(sideInput.value).toBe('3');
      const colSpecAfter2 = (
        useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec
      ).columnSpec as { sideCount: number };
      expect(colSpecAfter2.sideCount).toBe(3);
    });

    it('InspectorColumnCurveTab: allows clearing and typing multi-digit فاصله قید داخلی (min 50), decimal لقی قید (0..10), and keeps CUSTOM_POLYGON input mounted', () => {
      const regCol = createPresetRow('col_regular_4', {
        rowId: 'col-bh-test',
        rowOrder: 0,
        thicknessMm: 16,
      });
      act(() => {
        useStudioStore.getState().loadDraft(makeDraft([regCol]));
        useStudioStore.getState().setActiveRow('col-bh-test');
      });

      render(<InspectorColumnCurveTab />);

      const spacingInput = screen.getByLabelText('فاصله قید داخلی') as HTMLInputElement;
      fireEvent.change(spacingInput, { target: { value: '' } });
      expect(spacingInput.value).toBe('');
      fireEvent.change(spacingInput, { target: { value: '6' } });
      expect(spacingInput.value).toBe('6');
      fireEvent.change(spacingInput, { target: { value: '600' } });
      fireEvent.blur(spacingInput);
      expect(
        ((useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
          bulkheadSpacingMm?: number;
        }).bulkheadSpacingMm,
      ).toBe(600);

      const clearanceInput = screen.getByLabelText('لقی قید داخلی') as HTMLInputElement;
      fireEvent.change(clearanceInput, { target: { value: '0.' } });
      expect(clearanceInput.value).toBe('0.');
      fireEvent.change(clearanceInput, { target: { value: '0.5' } });
      fireEvent.blur(clearanceInput);
      expect(
        ((useStudioStore.getState().draft.rows[0]!.spec as StudioColumnRowSpec).columnSpec as {
          bulkheadClearanceMm?: number;
        }).bulkheadClearanceMm,
      ).toBe(0.5);

      // Switch to CUSTOM_POLYGON -> verify edge width input does not unmount/remount across keystrokes
      fireEvent.click(screen.getByTestId('column-mode-CUSTOM_POLYGON'));
      const edge1Input = screen.getByLabelText('عرض ضلع 1') as HTMLInputElement;
      fireEvent.change(edge1Input, { target: { value: '2' } });
      expect(screen.getByLabelText('عرض ضلع 1')).toBe(edge1Input);
      fireEvent.change(edge1Input, { target: { value: '250' } });
      expect(screen.getByLabelText('عرض ضلع 1')).toBe(edge1Input);
    });

    it('InspectorColumnCurveTab: allows typing 10 in SEGMENTED_FACETED segmentCount (min 2)', () => {
      const curveRow = createPresetRow('hood_canopy_convex', {
        rowId: 'curve-seg-test',
        rowOrder: 0,
      });
      act(() => {
        useStudioStore.getState().loadDraft(makeDraft([curveRow]));
        useStudioStore.getState().setActiveRow('curve-seg-test');
      });

      render(<InspectorColumnCurveTab />);
      fireEvent.click(screen.getByTestId('curve-skin-SEGMENTED_FACETED'));

      const segInput = screen
        .getByText('تعداد لت (Segments)')
        .parentElement!.querySelector('input') as HTMLInputElement;
      fireEvent.change(segInput, { target: { value: '' } });
      expect(segInput.value).toBe('');
      fireEvent.change(segInput, { target: { value: '1' } });
      expect(segInput.value).toBe('1');
      fireEvent.change(segInput, { target: { value: '10' } });
      fireEvent.blur(segInput);

      const curveRowSpec = useStudioStore.getState().draft.rows[0]!
        .spec as unknown as StudioCurveArchRowSpec;
      const curveArch = curveRowSpec.curveArchSpec as { arc: { skin: { segmentCount?: number } } };
      expect(curveArch.arc.skin.segmentCount).toBe(10);
    });

    it('StudioCommandGrid: clears and edits quantity ("1" -> "" -> "12") and reverts invalid dim1 blur cleanly', () => {
      const door = createPresetRow('door_plain', { rowId: 'door-grid-num', rowOrder: 0 });
      act(() => {
        useStudioStore.getState().loadDraft(makeDraft([door]));
      });

      render(<StudioCommandGrid />);
      const qtyInput = document.querySelector<HTMLInputElement>(
        'input[data-row-qty="door-grid-num"]',
      )!;
      fireEvent.change(qtyInput, { target: { value: '' } });
      expect(qtyInput.value).toBe('');
      fireEvent.change(qtyInput, { target: { value: '12' } });
      fireEvent.blur(qtyInput);
      expect(useStudioStore.getState().draft.rows[0]!.quantity).toBe(12);

      const widthInput = screen.getByLabelText('عرض ردیف 1') as HTMLInputElement;
      const initialWidth = widthInput.value;
      fireEvent.change(widthInput, { target: { value: '0' } });
      fireEvent.blur(widthInput);
      expect(widthInput.value).toBe(initialWidth);
    });

    it('ProjectDefaultsBar: supports clearing press oversize to empty before typing 15 and reflects external updates', () => {
      render(<ProjectDefaultsBar autosaveStatus="saved" />);
      const pressInput = screen.getByLabelText('اورسایز پرس هر طرف') as HTMLInputElement;

      fireEvent.change(pressInput, { target: { value: '' } });
      expect(pressInput.value).toBe('');
      fireEvent.change(pressInput, { target: { value: '15' } });
      expect(useStudioStore.getState().draft.projectDefaults.pressOversizePerSideMm).toEqual({
        state: 'VALUE',
        value: 15,
      });

      act(() => {
        useStudioStore.getState().updateProjectDefaults({
          options: {
            ...useStudioStore.getState().draft.projectDefaults.options,
            'allowance.pressOversizePerSideMm': { state: 'VALUE', value: 18 },
          },
        });
      });
      expect(pressInput.value).toBe('18');
    });

    it('StudioInspector: Transform3D xMm supports negative ("-" -> "-120") and Persian digits ("۱۵۰")', () => {
      const proj = createPresetRow('coffee_bar_project_curved', {
        rowId: 'proj-t3d',
        rowOrder: 0,
      });
      act(() => {
        useStudioStore.getState().loadDraft(makeDraft([proj]));
        useStudioStore.getState().setActiveRow('proj-t3d');
      });

      render(<StudioInspector />);
      const compInspector = screen.getByTestId('composite-project-inspector');
      const xInput = within(compInspector).getByTestId(
        'composite-transform-semi-col-left-xMm',
      ) as HTMLInputElement;

      fireEvent.change(xInput, { target: { value: '-' } });
      expect(xInput.value).toBe('-');
      fireEvent.change(xInput, { target: { value: '-120' } });
      fireEvent.blur(xInput);
      const sub1 = (
        useStudioStore.getState().draft.rows[0]!.spec as unknown as StudioCompositeProjectSpec
      ).subItems.find(s => s.subItemId === 'semi-col-left');
      expect(sub1?.transform3D?.xMm).toBe(-120);

      fireEvent.change(xInput, { target: { value: '۱۵۰' } });
      fireEvent.blur(xInput);
      const sub2 = (
        useStudioStore.getState().draft.rows[0]!.spec as unknown as StudioCompositeProjectSpec
      ).subItems.find(s => s.subItemId === 'semi-col-left');
      expect(sub2?.transform3D?.xMm).toBe(150);
    });
  });
});
