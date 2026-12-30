import React from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { ProjectDefaultsBar } from '../ProjectDefaultsBar';
import { StudioBottomBar } from '../StudioBottomBar';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { SelectiveCopyPopover } from '../selective-copy-popover';
import { SmartPasteDialog, parseSmartPasteText } from '../smart-paste-dialog';
import { faToEn, formatMmForUnit, parseShorthandRowInput } from '../shorthand-parser';
import {
  applyCopyFaceToAllFacesMacro,
  applyDrawerStackSplitterMacro,
  applyMirrorSplitMacro,
} from '../studio-macros';
import { useStudioStore } from '../studio-store';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeCalibratedStandards(): WorkshopStandards {
  const std = initialWorkshopStandards();
  const verified: Record<string, { status: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED' }> = {};
  for (const key of CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet_std: {
        widthMm: 2800,
        heightMm: 2070,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['MAT-MDF-16-RAW', 'oak_18', 'sub_mdf_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_5mm: {
        widthMm: 2440,
        heightMm: 1220,
        thicknessMm: 5,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_5'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_3mm: {
        widthMm: 2750,
        heightMm: 1220,
        thicknessMm: 3,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_3'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 1500,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    materialLimits: {
      fiber_3: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.3,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      fiber_5: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.5,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      'MAT-MDF-16-RAW': {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: {
      standards: verified as NonNullable<WorkshopStandards['calibration']>['standards'],
    },
  };
}

function makeSampleDraft(): StudioDraft {
  return {
    draftVersion: 2,
    draftId: 'draft-2-2-test',
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'MAT-MDF-16-RAW',
      materialType: 'MDF_RAW',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶ میل',
      thicknessMm: 16,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      options: {
        'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
        'finish.ralColor': { state: 'VALUE', value: 'RAL 9010' },
      },
    },
    rows: [
      {
        studioRowId: 'row-flat-1',
        rowOrder: 0,
        label: 'درب کابینت ۱',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب کابینت ۱',
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 16,
          hingeSide: 'left',
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
        },
      },
      {
        studioRowId: 'row-flat-2',
        rowOrder: 1,
        label: 'درب کابینت ۲',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب کابینت ۲',
          widthMm: 400,
          heightMm: 720,
          thicknessMm: 16,
          hingeSide: 'right',
        },
        options: {
          'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
          'finish.ralColor': { state: 'VALUE', value: 'RAL 7016' },
          'hardware.hingeSide': { state: 'VALUE', value: 'right' },
        },
      },
      {
        studioRowId: 'row-col-1',
        rowOrder: 2,
        label: 'ستون ۸ ضلعی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2400,
            thicknessMm: 16,
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
          },
        },
      },
      {
        studioRowId: 'row-curve-1',
        rowOrder: 3,
        label: 'قوس مقعر',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
          layerMaterialTypes: { 0: 'فیبر ۳ میل', 1: 'فیبر ۵ میل' },
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 900,
              curveStartMm: 50,
              curveEndMm: 650,
              totalPanelLengthMm: 700,
              sweepDeg: 180,
              skin: { method: '5+3' },
            },
          },
        },
      },
    ],
  };
}

describe('Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell', () => {
  beforeEach(() => {
    cleanup();
    useStudioStore.getState().loadDraft(makeSampleDraft());
    useStudioStore.getState().setDisplayUnit('mm');
    useStudioStore.getState().setLayoutMode('standard_60_40');
    useStudioStore.getState().toggleFullscreen(false);
    useStudioStore.getState().setActiveRow('row-flat-1');
    useStudioStore.getState().setSelectedRows([]);
  });

  it('normalizes Persian digits and parses shorthand inputs across mm and cm units', () => {
    expect(faToEn('۴۰۰×۷۱۶٫۵')).toBe('400*716.5');
    expect(formatMmForUnit(716, 'cm')).toBe('71.6');

    const mmRes = parseShorthandRowInput('400*716*2', 'mm');
    expect(mmRes.ok).toBe(true);
    if (mmRes.ok) {
      expect(mmRes.parsed.widthMm).toBe(400);
      expect(mmRes.parsed.heightMm).toBe(716);
      expect(mmRes.parsed.quantity).toBe(2);
    }

    const cmRes = parseShorthandRowInput('40 72 2 چ', 'cm');
    expect(cmRes.ok).toBe(true);
    if (cmRes.ok) {
      expect(cmRes.parsed.widthMm).toBe(400);
      expect(cmRes.parsed.heightMm).toBe(720);
      expect(cmRes.parsed.quantity).toBe(2);
      expect(cmRes.parsed.hingeSide).toBe('left');
    }

    const faRes = parseShorthandRowInput('۴۰۰*۷۱۶*۲ راست نوار۴ کمد', 'mm');
    expect(faRes.ok).toBe(true);
    if (faRes.ok) {
      expect(faRes.parsed.hingeSide).toBe('right');
      expect(faRes.parsed.edgeBandsMm).toEqual({ L1: 1, L2: 1, W1: 1, W2: 1 });
      expect(faRes.parsed.label).toBe('کمد');
    }
  });

  it('parses multi-line TSV/CSV Smart Paste and inserts rows in one undoable batch', () => {
    const parsed = parseSmartPasteText(
      'عرض\tارتفاع\tتعداد\n450\t720\t2\tچ\n۵۰۰,۸۰۰,۱,راست',
      'mm',
      16,
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.row?.quantity).toBe(2);
    expect((parsed[1]?.row?.spec as { widthMm?: number }).widthMm).toBe(500);

    const onInsertRows = vi.fn();
    render(
      <SmartPasteDialog
        open
        displayUnit="mm"
        defaultThicknessMm={16}
        onClose={vi.fn()}
        onInsertRows={onInsertRows}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '450\t720\t2\n500\t720\t1' } });
    fireEvent.click(screen.getByRole('button', { name: /افزودن 2 ردیف/ }));
    expect(onInsertRows).toHaveBeenCalledTimes(1);
    expect(onInsertRows.mock.calls[0]![0]).toHaveLength(2);
  });

  it('executes mirror split (Alt+M), drawer stack splitter, and column face copy macros in 1 undoable step each', () => {
    const store = useStudioStore.getState();
    const initialCount = store.draft.rows.length;

    // 1) Mirror split macro: 500mm -> two 248.5mm doors ((500 - 3)/2)
    const mirrorRes = applyMirrorSplitMacro(useStudioStore.getState(), 'row-flat-1', 3);
    expect(mirrorRes.applied).toBe(true);
    let after = useStudioStore.getState();
    expect(after.draft.rows).toHaveLength(initialCount + 1);
    const leftSpec = after.draft.rows[0]!.spec as { widthMm?: number; hingeSide?: string };
    const rightSpec = after.draft.rows[1]!.spec as { widthMm?: number; hingeSide?: string };
    expect(leftSpec.widthMm).toBe(248.5);
    expect(rightSpec.widthMm).toBe(248.5);
    expect(leftSpec.hingeSide).toBe('left');
    expect(rightSpec.hingeSide).toBe('right');

    // Undo mirror split in 1 step
    after.undo();
    expect(useStudioStore.getState().draft.rows).toHaveLength(initialCount);

    // 2) Drawer stack splitter: 720mm -> 3 x 238mm ((720 - 6)/3)
    const drawerRes = applyDrawerStackSplitterMacro(useStudioStore.getState(), 3, 'row-flat-1', 3);
    expect(drawerRes.applied).toBe(true);
    after = useStudioStore.getState();
    expect(after.draft.rows).toHaveLength(initialCount + 2);
    expect((after.draft.rows[0]!.spec as { heightMm?: number }).heightMm).toBe(238);
    after.undo();

    // 3) Copy column active face to all 8 faces
    useStudioStore.getState().updateRow('row-col-1', r => ({
      ...r,
      spec: {
        ...r.spec,
        faceOverrides: {
          'face-0': {
            faceId: 'face-0',
            finish: 'MEMBRANE',
            canvas: {
              faceId: 'face-0',
              margins: { top: 45, bottom: 45, left: 45, right: 45 },
              offsetX: 0,
              offsetY: 0,
              mirror: 'NONE',
              symmetric: true,
              split: 'VERTICAL',
              dividerMm: 0,
              zones: [{ id: 'z-col', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' }],
            },
          },
        },
      },
    }));
    const copyFaceRes = applyCopyFaceToAllFacesMacro(
      useStudioStore.getState(),
      'row-col-1',
      'face-0',
    );
    expect(copyFaceRes.applied).toBe(true);
    const colRow = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'row-col-1')!;
    const overrides = (colRow.spec as { faceOverrides?: Record<string, unknown> }).faceOverrides!;
    expect(Object.keys(overrides)).toHaveLength(8);
    const compiledCol = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === 'row-col-1')!;
    expect(compiledCol.resolvedFaceCanvases).toHaveLength(8);
  });

  it('renders ProjectDefaultsBar controls: catalog, separated allowances, double-sided RAL, verification badge, mm/cm, Undo/Redo & autosave', () => {
    render(<ProjectDefaultsBar autosaveStatus="saved" />);

    expect(screen.getByTestId('autosave-indicator').textContent).toContain('ذخیره شد');

    // Toggle mm -> cm
    fireEvent.click(screen.getByRole('button', { name: 'cm' }));
    expect(useStudioStore.getState().displayUnit).toBe('cm');

    // Separated pressOversizePerSideMm & cncTrimOversizePerSideMm syncs both top-level & projectDefaults.options['allowance.*']
    const pressInput = screen.getByLabelText('اورسایز پرس هر طرف') as HTMLInputElement;
    const cncTrimInput = screen.getByLabelText('اورسایز دوربری CNC هر طرف') as HTMLInputElement;
    fireEvent.change(pressInput, { target: { value: '15' } });
    fireEvent.change(cncTrimInput, { target: { value: '2' } });
    expect(useStudioStore.getState().draft.projectDefaults.pressOversizePerSideMm).toEqual({
      state: 'VALUE',
      value: 15,
    });
    expect(useStudioStore.getState().draft.projectDefaults.options?.['allowance.pressOversizePerSideMm']).toEqual({
      state: 'VALUE',
      value: 15,
    });
    expect(useStudioStore.getState().draft.projectDefaults.cncTrimOversizePerSideMm).toEqual({
      state: 'VALUE',
      value: 2,
    });
    expect(useStudioStore.getState().draft.projectDefaults.options?.['allowance.cncTrimOversizePerSideMm']).toEqual({
      state: 'VALUE',
      value: 2,
    });

    // Zero & empty values mirror cleanly into options as EXPLICIT_ZERO & INHERITED
    fireEvent.change(cncTrimInput, { target: { value: '0' } });
    expect(useStudioStore.getState().draft.projectDefaults.cncTrimOversizePerSideMm).toEqual({
      state: 'EXPLICIT_ZERO',
    });
    expect(useStudioStore.getState().draft.projectDefaults.options?.['allowance.cncTrimOversizePerSideMm']).toEqual({
      state: 'EXPLICIT_ZERO',
    });

    // Updating projectDefaults.options['allowance.pressOversizePerSideMm'] directly is reflected in ProjectDefaultsBar
    act(() => {
      useStudioStore.getState().updateProjectDefaults({
        options: {
          ...useStudioStore.getState().draft.projectDefaults.options,
          'allowance.pressOversizePerSideMm': { state: 'VALUE', value: 18 },
        },
      });
    });
    expect((screen.getByLabelText('اورسایز پرس هر طرف') as HTMLInputElement).value).toBe('18');

    // Double-sided RAL toggle
    fireEvent.click(screen.getByLabelText('رنگ دورو'));
    expect(screen.getByLabelText('رنگ پشت درب')).toBeTruthy();

    // Workshop verification badge NEVER flips verification silently; opens Workshop Settings / Calibration drawer
    const badge = screen.getByTestId('workshop-verification-badge');
    expect(badge.textContent).toContain('WORKSHOP_VERIFIED');
    fireEvent.click(badge);
    expect(screen.getByTestId('workshop-verification-badge').textContent).toContain(
      'WORKSHOP_VERIFIED',
    );
    expect(screen.getByTestId('workshop-settings-drawer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'بستن' }));

    // Undo restores previous state (e.g. double-sided RAL toggle)
    fireEvent.click(screen.getByRole('button', { name: /بازگشت/ }));
    expect(screen.queryByLabelText('رنگ پشت درب')).toBeNull();
  });

  it('renders StudioCommandGrid with unified rows, BOM offcut roles + SUB_ASSEMBLY, DFM dots, Mixed multi-select, and safe shortcuts', () => {
    const onInspectDfm = vi.fn();
    render(<StudioCommandGrid onInspectDfm={onInspectDfm} />);

    // Unified rows visible
    expect(screen.getByDisplayValue('درب کابینت ۱')).toBeTruthy();
    expect(screen.getByDisplayValue('ستون ۸ ضلعی')).toBeTruthy();
    expect(screen.getByDisplayValue('قوس مقعر')).toBeTruthy();

    // Expand BOM on CURVE_ARCH row to verify offcut roles + اولویت پرتی انبار + SUB_ASSEMBLY
    const curveExpandBtn = screen.getByRole('button', { name: 'نمایش اقلام BOM قوس مقعر' });
    fireEvent.click(curveExpandBtn);
    const bomPanel = screen.getByTestId('bom-subrows-row-curve-1');
    expect(bomPanel.textContent).toContain('HIDDEN_SUBSTRUCTURE');
    expect(bomPanel.textContent).toContain('اولویت پرتی انبار');
    expect(bomPanel.textContent).toContain('SUB_ASSEMBLY');

    // Expand BOM on COLUMN row to verify VISIBLE_FACADE
    fireEvent.click(screen.getByRole('button', { name: 'نمایش اقلام BOM ستون ۸ ضلعی' }));
    expect(screen.getByTestId('bom-subrows-row-col-1').textContent).toContain('VISIBLE_FACADE');

    // Clickable DFM dot opens DFM detail row
    const dfmDot = screen.getByTestId('dfm-dot-row-flat-1');
    fireEvent.click(dfmDot);
    expect(onInspectDfm).toHaveBeenCalledWith('row-flat-1', expect.any(Array));
    expect(screen.getByTestId('dfm-details-row-flat-1')).toBeTruthy();

    // Multi-select Mixed-aware bulk bar
    fireEvent.click(screen.getByLabelText('انتخاب ردیف درب کابینت ۱'));
    fireEvent.click(screen.getByLabelText('انتخاب ردیف درب کابینت ۲'));
    const bulkBar = screen.getByTestId('bulk-edit-bar');
    expect(bulkBar.textContent).toContain('چندمقداره (2)');
    expect(bulkBar.textContent).not.toContain('[object Object]');

    // Shorthand submit adds row
    const shorthandInput = screen.getByLabelText('ورود سریع شورت‌هند');
    fireEvent.change(shorthandInput, { target: { value: '۴۵۰*۸۰۰*۲ چ کمدتست' } });
    fireEvent.submit(shorthandInput.closest('form')!);
    expect(useStudioStore.getState().draft.rows.some(r => r.label === 'کمدتست')).toBe(true);

    // Non-conflicting shortcuts: single-key "2" inside input must NOT mutate row-flat-1 finish
    const titleInput = screen.getByLabelText('عنوان ردیف 1');
    titleInput.focus();
    fireEvent.keyDown(titleInput, { key: '2' });
    const row1Finish = useStudioStore.getState().draft.rows[0]!.options?.['finish.coating'];
    expect(row1Finish).toEqual({ state: 'VALUE', value: 'POLYURETHANE' });

    // Single-key "2" outside inputs updates active row finish to MEMBRANE
    useStudioStore.getState().setActiveRow('row-flat-1');
    fireEvent.keyDown(document.body, { key: '2' });
    const row1FinishAfter = useStudioStore.getState().draft.rows[0]!.options?.['finish.coating'];
    expect(row1FinishAfter).toEqual({ state: 'VALUE', value: 'MEMBRANE' });

    // Alt+1 globally adds a flat door even if focus is in an input
    const countBeforeAlt = useStudioStore.getState().draft.rows.length;
    fireEvent.keyDown(titleInput, { key: '1', altKey: true });
    expect(useStudioStore.getState().draft.rows.length).toBe(countBeforeAlt + 1);
  });

  it('renders SelectiveCopyPopover and applies selected scope cleanly', () => {
    const onApply = vi.fn();
    const rows = useStudioStore.getState().draft.rows;
    render(
      <SelectiveCopyPopover
        open
        sourceRow={rows[0]!}
        allRows={rows}
        selectedRowIds={['row-flat-1', 'row-flat-2']}
        onClose={vi.fn()}
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByLabelText(/پوشش، رنگ و متریال/));
    fireEvent.click(screen.getByRole('button', { name: /اعمال روی 1 ردیف/ }));
    expect(onApply).toHaveBeenCalledWith('row-flat-1', ['row-flat-2'], 'FINISH_AND_COLOR');
  });

  it('renders DoorFacadeStudio shell with 3 layout ratios, fullscreen toggle, 2D/3D tab toggle & StudioBottomBar', () => {
    const onEnterNesting = vi.fn();
    render(
      <DoorFacadeStudio
        orderId="ord-22"
        onEnterNesting={onEnterNesting}
        stage2DSlot={<div data-testid="custom-2d-stage">STAGE-2D</div>}
        inspectorSlot={<div data-testid="custom-inspector">INSPECTOR</div>}
        viewer3DSlot={<div data-testid="custom-3d-viewer">VIEWER-3D</div>}
        has3DViewer
      />,
    );

    const studio = screen.getByTestId('door-facade-studio');
    expect(studio.getAttribute('data-layout-mode')).toBe('standard_60_40');
    expect(screen.getByTestId('grid-panel-wrapper').getAttribute('data-target-size')).toBe('60');
    expect(screen.getByTestId('visual-panel-wrapper').getAttribute('data-target-size')).toBe('40');

    // Switch layout ratios: fast_80_20 & pro_30_70
    fireEvent.click(screen.getByTestId('studio-menu-view'));
    fireEvent.click(screen.getByTestId('layout-mode-fast_80_20'));
    expect(screen.getByTestId('grid-panel-wrapper').getAttribute('data-target-size')).toBe('80');
    expect(screen.getByTestId('visual-panel-wrapper').getAttribute('data-target-size')).toBe('20');

    fireEvent.click(screen.getByTestId('layout-mode-pro_30_70'));
    expect(screen.getByTestId('grid-panel-wrapper').getAttribute('data-target-size')).toBe('30');
    expect(screen.getByTestId('visual-panel-wrapper').getAttribute('data-target-size')).toBe('70');

    // Fullscreen toggle
    fireEvent.click(screen.getByTestId('fullscreen-toggle'));
    expect(studio.getAttribute('data-fullscreen')).toBe('true');

    // 2D / 3D tab toggle
    expect(screen.getByTestId('custom-2d-stage')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /نمای 3D/ }));
    expect(screen.getByTestId('custom-3d-viewer')).toBeTruthy();

    // Bottom bar summary & Enter Nesting button
    const blockedIssues = useStudioStore
      .getState()
      .compiledPlan.dfm.issues.filter(i => i.severity === 'BLOCKED');
    expect(blockedIssues).toEqual([]);
    const bottomBar = screen.getByTestId('studio-bottom-bar');
    expect(within(bottomBar).getByText(/تعداد قطعات:/)).toBeTruthy();
    expect(within(bottomBar).getByText(/متراژ:/)).toBeTruthy();
    fireEvent.click(within(bottomBar).getByRole('button', { name: /ورود به چیدمان/ }));
    expect(onEnterNesting).toHaveBeenCalledTimes(1);
  });

  it('formats uniform OptionValue states without [object Object] in bulk-edit-bar while keeping mixed badge', () => {
    render(<StudioCommandGrid />);
    fireEvent.click(screen.getByLabelText('انتخاب ردیف درب کابینت ۱'));
    fireEvent.click(screen.getByLabelText('انتخاب ردیف درب کابینت ۲'));
    const bulkBar = screen.getByTestId('bulk-edit-bar');
    expect(bulkBar.textContent).toContain('چندمقداره (2)');
    expect(bulkBar.textContent).not.toContain('[object Object]');

    // Uniform VALUE & DISABLED while RAL remains MIXED
    act(() => {
      useStudioStore.getState().updateRowsBulk(['row-flat-1', 'row-flat-2'], r => ({
        ...r,
        options: {
          ...(r.options ?? {}),
          'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
          'hardware.hingeSide': { state: 'DISABLED' },
        },
      }));
    });
    expect(bulkBar.textContent).toContain('POLYURETHANE');
    expect(bulkBar.textContent).toContain('غیرفعال');
    expect(bulkBar.textContent).toContain('چندمقداره (2)');
    expect(bulkBar.textContent).not.toContain('[object Object]');

    // Uniform INHERITED, VALUE, and EXPLICIT_ZERO
    act(() => {
      useStudioStore.getState().updateRowsBulk(['row-flat-1', 'row-flat-2'], r => ({
        ...r,
        options: {
          ...(r.options ?? {}),
          'finish.coating': { state: 'INHERITED' },
          'finish.ralColor': { state: 'VALUE', value: 'RAL 9010' },
          'hardware.hingeSide': { state: 'EXPLICIT_ZERO' },
        },
      }));
    });
    expect(bulkBar.textContent).toContain('ارث‌بری');
    expect(bulkBar.textContent).toContain('RAL 9010');
    expect(bulkBar.textContent).toContain('0');
    expect(bulkBar.textContent).not.toContain('[object Object]');
  });

  it('syncs orderId in DoorFacadeStudio non-destructively without clearing undo/redo or activeFace/activeZone state', () => {
    const store = useStudioStore.getState();
    store.updateRow('row-flat-1', r => ({ ...r, label: 'درب قبل از تغییر شناسه' }));
    store.updateRow('row-flat-1', r => ({ ...r, label: 'درب بعد از تغییر' }));
    store.undo();
    store.setActiveFace('face-0');
    store.setActiveZone('z-1');
    const undoLenBefore = useStudioStore.getState().undoStack.length;
    const redoLenBefore = useStudioStore.getState().redoStack.length;
    expect(undoLenBefore).toBeGreaterThan(0);
    expect(redoLenBefore).toBeGreaterThan(0);

    render(<DoorFacadeStudio orderId="ord-non-destructive" />);

    const after = useStudioStore.getState();
    expect(after.draft.orderId).toBe('ord-non-destructive');
    expect(after.undoStack).toHaveLength(undoLenBefore);
    expect(after.redoStack).toHaveLength(redoLenBefore);
    expect(after.activeFaceId).toBe('face-0');
    expect(after.activeZoneId).toBe('z-1');
  });

  it('does not throw SyntaxError when copying column face with no canvas yet or mirror-splitting a row without options', () => {
    // 1) Column without any faceOverrides / resolvedFaceCanvases (exact repro of cloneJson(undefined))
    const copyRes = applyCopyFaceToAllFacesMacro(useStudioStore.getState(), 'row-col-1');
    expect(copyRes).toEqual({
      applied: false,
      messageFa: 'وجه مبدا دارای طرح بوم برای کپی نیست.',
    });

    // Clicking the toolbar button on an active COLUMN row with no canvas shows the notice without crashing
    act(() => {
      useStudioStore.getState().setActiveRow('row-col-1');
    });
    render(<StudioCommandGrid />);
    fireEvent.click(screen.getByRole('button', { name: /کپی به همه وجوه/ }));
    expect(screen.getByTestId('macro-notice').textContent).toContain(
      'وجه مبدا دارای طرح بوم برای کپی نیست.',
    );

    // 2) FLAT_PANEL row with undefined options passed to applyMirrorSplitMacro
    act(() => {
      useStudioStore.getState().addRow({
        studioRowId: 'row-flat-no-opts',
        label: 'درب بدون آپشن',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب بدون آپشن',
          widthMm: 600,
          heightMm: 720,
          thicknessMm: 16,
        },
      });
    });
    const mirrorRes = applyMirrorSplitMacro(useStudioStore.getState(), 'row-flat-no-opts', 3);
    expect(mirrorRes.applied).toBe(true);
    const splitLeft = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'row-flat-no-opts');
    expect((splitLeft?.spec as { widthMm?: number })?.widthMm).toBe(298.5);
  });

  it('renders projectTitle and customerName in Top Bar 1 when provided and hides the badge when absent', () => {
    const { rerender } = render(<DoorFacadeStudio />);
    expect(screen.queryByTestId('studio-project-customer-badge')).toBeNull();

    rerender(
      <DoorFacadeStudio
        projectTitle="پروژه آشپزخانه واحد ۴"
        customerName="علی رضایی"
      />,
    );
    const badge = screen.getByTestId('studio-project-customer-badge');
    expect(badge).toBeTruthy();
    expect(screen.getByTestId('studio-header-project-title').textContent).toBe(
      'پروژه آشپزخانه واحد ۴',
    );
    expect(screen.getByTestId('studio-header-customer-name').textContent).toBe('علی رضایی');
  });
});
