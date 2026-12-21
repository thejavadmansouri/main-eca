import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { StudioColumnRowSpec, StudioFlatPanelSpec, StudioRow } from '@warehouse-os/wood-engine';
import { filterStandardColors } from '@/lib/ral-colors';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioInspector } from '../StudioInspector';
import { StudioOrderSummaryTable } from '../StudioOrderSummaryTable';
import { resolveRowOrFaceMiterVisuals } from '../catalog-model-canvas';
import { formatDoublingSummary } from '../DoublingPicker';
import { formatMiterSummary } from '../MiterDualSidePicker';
import { Stage2DCncSectionSvg } from '../Stage2DCncSectionSvg';
import { buildStudioScene } from '../three-scene-builder';
import {
  applyRowOptionPatch,
  computeFitToViewportColumnWidths,
  computeGridColumnFloorPx,
  getStudioGridClipboard,
  resolveRowOptionTree,
  setStudioGridClipboard,
} from '../row-option-helpers';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

function seedQuickEntryDraft(): StudioRow[] {
  const doorRow: StudioRow = {
    studioRowId: 'qe-door-1',
    label: 'درب تست ۱',
    quantity: 2,
    kind: 'FLAT_PANEL',
    spec: {
      productCategory: 'DOOR',
      partName: 'درب تست ۱',
      widthMm: 450,
      heightMm: 720,
      thicknessMm: 18,
    },
    options: {
      'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
      'edge.miter': { state: 'VALUE', value: 'none' },
    },
  };
  const doorRow2: StudioRow = {
    studioRowId: 'qe-door-2',
    label: 'درب تست ۲',
    quantity: 1,
    kind: 'FLAT_PANEL',
    spec: {
      productCategory: 'DOOR',
      partName: 'درب تست ۲',
      widthMm: 600,
      heightMm: 720,
      thicknessMm: 18,
    },
    options: {
      'finish.coating': { state: 'VALUE', value: 'MEMBRANE' },
    },
  };
  const colRow = createPresetRow('col_regular_8', {
    rowId: 'qe-col-1',
    rowOrder: 2,
    thicknessMm: 18,
  });
  const rows = [doorRow, doorRow2, colRow];
  act(() => {
    useStudioStore.getState().loadDraft({
      ...createDefaultStudioDraft(),
      workshopStandards: createKardoWorkshopStandards(),
      rows,
    });
    useStudioStore.getState().setActiveRow('qe-door-1');
  });
  return rows;
}

describe('Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setStudioGridClipboard(null);
    seedQuickEntryDraft();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('navigates inline attributes with Tab/Space/ArrowDown/Enter and updates row options', async () => {
    render(<StudioCommandGrid />);

    const qtyInput = document.querySelector<HTMLInputElement>('input[data-row-qty="qe-door-1"]')!;
    qtyInput.focus();

    // Tab advances from Qty into finish.coating inline cell
    fireEvent.keyDown(qtyInput, { key: 'Tab' });
    const coatingBtn = screen.getByTestId('grid-opt-cell-qe-door-1-finish.coating');
    expect(document.activeElement).toBe(coatingBtn);

    // Jump straight to edge.miter cell -> Space opens popover -> ArrowDown -> Enter selects & advances
    const miterBtn = screen.getByTestId('grid-opt-cell-qe-door-1-edge.miter');
    miterBtn.focus();
    fireEvent.keyDown(miterBtn, { key: ' ' });
    expect(screen.getByTestId('grid-opt-popover-edge.miter')).toBeTruthy();

    const popContainer = screen.getByTestId('grid-opt-popover-edge.miter').firstElementChild as HTMLElement;
    fireEvent.keyDown(popContainer, { key: 'ArrowDown' });
    fireEvent.keyDown(popContainer, { key: 'Enter' });

    const updated = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'qe-door-1')!.options?.['edge.miter'];
    expect(updated).toEqual({ state: 'VALUE', value: '45_all' });

    // Focus advanced automatically to the next cell (hardware.hingeSide)
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('grid-opt-cell-qe-door-1-hardware.hingeSide'),
      );
    });
  });

  it('merges column manager into Settings → Fields tab and moves removed options into the expandable drawer', () => {
    render(<StudioCommandGrid />);

    // Standalone Columns button no longer exists
    expect(screen.queryByTestId('grid-col-manager-btn')).toBeNull();
    expect(screen.getByTestId('grid-opt-cell-qe-door-1-grain.direction')).toBeTruthy();

    // Open Settings -> Fields tab -> remove grain.direction -> promote facade.glass
    fireEvent.click(screen.getByTestId('grid-settings-btn'));
    expect(screen.getByTestId('grid-settings-tab-fields').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByTestId('col-mgr-remove-grain.direction'));
    fireEvent.click(screen.getByTestId('col-mgr-add-facade.glass'));

    expect(screen.queryByTestId('grid-opt-cell-qe-door-1-grain.direction')).toBeNull();
    expect(screen.getByTestId('grid-opt-cell-qe-door-1-facade.glass')).toBeTruthy();

    // Expand chevron drawer for row 1 -> removed grain.direction is now accessible inside the drawer
    fireEvent.click(screen.getByRole('button', { name: 'نمایش اقلام BOM درب تست ۱' }));
    const drawer = screen.getByTestId('bom-subrows-qe-door-1');
    expect(drawer.textContent).toContain('جهت رگه چوب');
  });

  it('keeps thickness compact and protects numeric columns from shrinking below their content floor', () => {
    const state = useStudioStore.getState();
    const layout = computeFitToViewportColumnWidths({
      colKeys: [
        'select',
        'expand',
        'title',
        'dim1',
        'dim2',
        'dim3',
        'qty',
        'finish.coating',
        'finish.ralColor',
        'edge.bandsMm',
        'edge.miter',
        'cutDims',
        'dfm',
        'actions',
      ],
      containerWidth: 1280,
      userWidths: {},
      rows: state.draft.rows,
      draft: state.draft,
      displayUnit: 'mm',
    });

    // Thickness stays tight (42-46px) even on wide screens
    expect(layout.widths.dim3).toBeGreaterThanOrEqual(42);
    expect(layout.widths.dim3).toBeLessThanOrEqual(46);
    expect(layout.hasHorizontalScroll).toBe(false);

    // Wide dimension value automatically raises content floor so numbers are never clipped
    const wideRows: StudioRow[] = state.draft.rows.map((r, i) =>
      i === 0
        ? {
            ...r,
            spec: { ...(r.spec as Record<string, unknown>), widthMm: 1250000 },
          }
        : r,
    );
    const baseFloor = computeGridColumnFloorPx('dim1', state.draft.rows, state.draft, 'mm');
    const wideFloor = computeGridColumnFloorPx('dim1', wideRows, state.draft, 'mm');
    expect(wideFloor).toBeGreaterThan(baseFloor);
  });

  it('controls column side count and renders cascading waterfall faces inside the expandable drawer', () => {
    render(<StudioCommandGrid />);

    const colRow = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    fireEvent.click(screen.getByRole('button', { name: `نمایش اقلام BOM ${colRow.label}` }));

    expect(screen.getByTestId('drawer-column-faces-qe-col-1')).toBeTruthy();
    expect(screen.getByTestId('drawer-col-sides-count-qe-col-1').textContent).toBe('8');
    expect(screen.getByTestId('drawer-face-row-qe-col-1-face-0')).toBeTruthy();

    // Decrease side count 8 -> 7
    fireEvent.click(screen.getByTestId('drawer-col-sides-dec-qe-col-1'));
    expect(screen.getByTestId('drawer-col-sides-count-qe-col-1').textContent).toBe('7');
    expect(screen.queryByTestId('drawer-face-row-qe-col-1-face-7')).toBeNull();
  });

  it('shows context-specific right-click menus for column headers, option cells, rows, and preserves native inputs', () => {
    render(<DoorFacadeStudio orderId="ctx-test-order" />);

    // 1. Right-click option column header -> copy/paste/move/hide/autofit actions ONLY for column
    const miterTh = document.querySelector('th[data-ctx-col-key="edge.miter"]')!;
    act(() => {
      miterTh.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
    });
    expect(screen.getByTestId('ctx-col-copy')).toBeTruthy();
    expect(screen.getByTestId('ctx-col-paste-all')).toBeTruthy();
    expect(screen.getByTestId('ctx-col-move-right')).toBeTruthy();
    expect(screen.queryByTestId('ctx-delete-row')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 2. Right-click option cell -> copy value -> right-click row 2 cell -> paste works!
    const cell1 = screen.getByTestId('grid-opt-cell-qe-door-1-finish.coating');
    act(() => {
      cell1.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 250, clientY: 300 }));
    });
    expect(screen.getByTestId('ctx-cell-copy')).toBeTruthy();
    fireEvent.click(screen.getByTestId('ctx-cell-copy'));
    expect(getStudioGridClipboard()?.kind).toBe('option');

    const cell2 = screen.getByTestId('grid-opt-cell-qe-door-2-finish.coating');
    act(() => {
      cell2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 250, clientY: 350 }));
    });
    fireEvent.click(screen.getByTestId('ctx-cell-paste'));
    const door2Finish = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'qe-door-2')!.options?.['finish.coating'];
    expect(door2Finish).toEqual({ state: 'VALUE', value: 'POLYURETHANE' });

    // 3. Right-click plain row -> row-specific copy/paste/split actions
    const rowEl = document.querySelector('tr[data-row-id="qe-door-1"]')!;
    act(() => {
      rowEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 280 }));
    });
    expect(screen.getByTestId('ctx-row-copy-specs')).toBeTruthy();
    expect(screen.getByTestId('ctx-mirror-split')).toBeTruthy();
    expect(screen.getByTestId('ctx-drawer-split')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 4. Native text input preserves browser context menu
    const quickInput = screen.getByTestId('quick-entry-shorthand-input');
    const inputEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 120 });
    act(() => {
      quickInput.dispatchEvent(inputEvt);
    });
    expect(inputEvt.defaultPrevented).toBe(false);
    expect(screen.queryByTestId('studio-context-menu')).toBeNull();
  });

  it('adds countertop & linear trim rows from toolbar and inherits project-level packing', () => {
    render(<StudioCommandGrid />);

    fireEvent.click(screen.getByTestId('grid-add-countertop-btn'));
    fireEvent.click(screen.getByTestId('grid-add-linear-trim-btn'));

    const rows = useStudioStore.getState().draft.rows;
    const countertop = rows.find(r => r.label === 'صفحه کابینت');
    const trim = rows.find(r => r.kind === 'LINEAR_TRIM');
    expect(countertop).toBeTruthy();
    expect((countertop!.spec as StudioFlatPanelSpec).thicknessMm).toBe(36);
    expect((countertop!.spec as StudioFlatPanelSpec).productCategory).toBe('PANEL');
    expect(trim).toBeTruthy();
    expect(screen.getByTestId(`row-linear-trim-badge-${trim!.studioRowId}`).textContent).toContain(
      'تاج / پاخور / زیرچراغی',
    );

    // Project packing default propagates to rows
    fireEvent.change(screen.getByTestId('grid-project-packing-select'), {
      target: { value: 'premium' },
    });
    const draftAfter = useStudioStore.getState().draft;
    const tree = resolveRowOptionTree(countertop!, draftAfter);
    expect(tree['packing.level']?.effectiveValue).toBe('premium');
  });

  it('configures column top/bottom caps in drawer & right-click menu and generates TOP_CAP/BOTTOM_CAP BOM', () => {
    render(<DoorFacadeStudio orderId="caps-test-order" />);

    const colRow = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    // Open expanded drawer for column row
    const expandBtn = screen.getByRole('button', { name: `نمایش اقلام BOM ${colRow.label}` });
    fireEvent.click(expandBtn);
    expect(screen.getByTestId('drawer-column-caps-qe-col-1')).toBeTruthy();

    fireEvent.change(screen.getByTestId('drawer-col-topcap-mode-qe-col-1'), {
      target: { value: 'INSET' },
    });
    fireEvent.change(screen.getByTestId('drawer-col-bottomcap-mode-qe-col-1'), {
      target: { value: 'OVERLAY' },
    });

    const compiledCol = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === 'qe-col-1');
    expect(compiledCol?.bomItems.some(b => b.plateKind === 'TOP_CAP')).toBe(true);
    expect(compiledCol?.bomItems.some(b => b.plateKind === 'BOTTOM_CAP')).toBe(true);

    // Right-click column row -> copy caps -> apply overlay both
    const colRowEl = document.querySelector('tr[data-row-id="qe-col-1"]')!;
    act(() => {
      colRowEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 280 }));
    });
    fireEvent.click(screen.getByTestId('ctx-col-caps-copy'));
    expect(getStudioGridClipboard()?.kind).toBe('column_caps');

    act(() => {
      colRowEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 280 }));
    });
    fireEvent.click(screen.getByTestId('ctx-col-caps-overlay-both'));
    const updatedCol = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    const plates = (updatedCol.spec as StudioColumnRowSpec).platesConfig;
    expect(plates?.topCap?.fitMode).toBe('OVERLAY');
    expect(plates?.bottomCap?.fitMode).toBe('OVERLAY');
  });

  it('adds countertop cutouts & edits LINEAR_TRIM properties cleanly with zero OPTION_UNREGISTERED issues', () => {
    render(<StudioCommandGrid />);

    // Add countertop & open drawer
    fireEvent.click(screen.getByTestId('grid-add-countertop-btn'));
    const countertop = useStudioStore.getState().draft.rows.find(r => r.label === 'صفحه کابینت')!;
    fireEvent.click(screen.getByLabelText(/نمایش اقلام BOM صفحه کابینت/));

    fireEvent.click(screen.getByTestId('drawer-add-cutout-sink_std'));
    fireEvent.click(screen.getByTestId('drawer-add-cutout-faucet_35'));
    fireEvent.click(screen.getByTestId(`drawer-add-steel-strip-${countertop.studioRowId}`));

    const updatedCt = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === countertop.studioRowId)!;
    const fp = updatedCt.spec as StudioFlatPanelSpec;
    expect(fp.surface?.faceFeatures?.length).toBe(2);
    expect(fp.surface?.surfaceElements?.some(el => el.kind === 'STEEL_STRIP')).toBe(true);

    // Add linear trim & edit category/profile/styleCode
    fireEvent.click(screen.getByTestId('grid-add-linear-trim-btn'));
    const trim = useStudioStore.getState().draft.rows.find(r => r.kind === 'LINEAR_TRIM')!;
    const trimExpandBtns = screen.getAllByLabelText(/نمایش اقلام BOM/);
    const lastTrimBtn = trimExpandBtns.find(btn =>
      btn.getAttribute('aria-label')?.includes(trim.label ?? ''),
    );
    expect(lastTrimBtn).toBeTruthy();
    fireEvent.click(lastTrimBtn!);

    fireEvent.click(screen.getByTestId('drawer-trim-cat-PLINTH'));
    fireEvent.change(screen.getByTestId(`drawer-trim-profile-${trim.studioRowId}`), {
      target: { value: 'CLASSIC_OGEE' },
    });
    fireEvent.change(screen.getByTestId(`drawer-trim-stylecode-${trim.studioRowId}`), {
      target: { value: 'PL-204' },
    });
    const updatedTrim = useStudioStore.getState().draft.rows.find(r => r.studioRowId === trim.studioRowId)!;
    expect((updatedTrim.spec as Record<string, unknown>).trimCategory).toBe('PLINTH');
    expect((updatedTrim.spec as Record<string, unknown>).styleCode).toBe('PL-204');

    // Spec/virtual columns NEVER pollute row.options or emit OPTION_UNREGISTERED
    let checked = applyRowOptionPatch(updatedCt, 'spec.materialType', {
      state: 'VALUE',
      value: 'PVC_WATERPROOF',
    });
    checked = applyRowOptionPatch(checked, 'hardware.hingeCount', { state: 'VALUE', value: 4 });
    checked = applyRowOptionPatch(checked, 'surface.miterTiming', {
      state: 'VALUE',
      value: 'BEFORE_COATING',
    });
    expect(checked.options?.['spec.materialType']).toBeUndefined();
    expect((checked.spec as StudioFlatPanelSpec).materialType).toBe('PVC_WATERPROOF');

    useStudioStore.getState().updateRow(checked.studioRowId, () => checked);
    const compiledCt = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === checked.studioRowId);
    expect(compiledCt?.dfmIssues.some(i => i.code === 'OPTION_UNREGISTERED')).toBe(false);
  });

  it('auto-switches DFM center to ALL scope for order-level warnings and opens from bottom bar pill', async () => {
    render(
      <DoorFacadeStudio
        orderId="dfm-scope-test"
        inspectorSlot={<StudioInspector orderId="dfm-scope-test" />}
      />,
    );

    const warnBtn = screen.getByTestId('bottom-bar-dfm-warnings-btn');
    fireEvent.click(warnBtn);

    await waitFor(() => {
      expect(screen.getByTestId('inspector-dfm-drawer')).toBeTruthy();
    });
    expect(screen.getByTestId('dfm-warning-group')).toBeTruthy();
    expect(screen.getByTestId('dfm-scope-all-btn').className).toContain('bg-[#38bdf8]');
  });

  it('renders printable StudioOrderSummaryTable with LTR dimensions and triggers print window', () => {
    const mockWin = {
      document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
      focus: vi.fn(),
      print: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);

    const state = useStudioStore.getState();
    render(
      <StudioOrderSummaryTable
        draft={state.draft}
        compiledPlan={state.compiledPlan}
        displayUnit="mm"
        projectTitle="پروژه تست چاپ"
        customerName="مشتری نمونه"
      />,
    );

    const table = screen.getByTestId('studio-order-summary-table');
    expect(table.textContent).toContain('پروژه تست چاپ');
    expect(table.textContent).toContain('450×720×18');
    expect(table.querySelector('td[dir="ltr"]')).toBeTruthy();

    fireEvent.click(screen.getByTestId('print-order-summary-btn'));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(mockWin.document.write).toHaveBeenCalledTimes(1);
    const writtenHtml = String(mockWin.document.write.mock.calls[0]?.[0] ?? '');
    expect(writtenHtml).toContain('برگه خلاصه سفارش و دستور کار تولید');
    expect(writtenHtml).toContain('پروژه تست چاپ');
  });

  it('fixes audit bugs: steelStrip cleanup, LTR cut dims, cap thickness placeholder, row paste filter, fill-down spec & popover input typing', async () => {
    // Bug 5: Clearing decor.steelStrip removes STEEL_STRIP from surface.surfaceElements
    const withSteel = applyRowOptionPatch(
      {
        ...useStudioStore.getState().draft.rows[0]!,
        spec: {
          ...(useStudioStore.getState().draft.rows[0]!.spec as Record<string, unknown>),
          surface: {
            surfaceElements: [
              {
                id: 'st-1',
                kind: 'STEEL_STRIP',
                orientation: 'VERTICAL',
                refEdge: 'LEFT',
                offsetMm: 50,
                widthMm: 10,
                depthMm: 2,
                spanMode: 'FULL',
                startMarginMm: 0,
                endMarginMm: 0,
                variant: 'gold',
                mountMode: 'recessed',
              },
            ],
          },
        },
      },
      'decor.steelStrip',
      { state: 'VALUE', value: 'none' },
    );
    expect((withSteel.spec as StudioFlatPanelSpec).surface?.surfaceElements).toEqual([]);

    // Render full studio to test UI/context-menu bugs together
    render(<DoorFacadeStudio orderId="audit-bugs-test" />);

    // Bug 6: Main grid cut-dims span has dir="ltr"
    const cutDimsSpan = document.querySelector('tbody td span[dir="ltr"]');
    expect(cutDimsSpan).toBeTruthy();

    // Bug 7: Inherited column cap thickness input is empty (shows placeholder "ارث") instead of "0"
    const colRow = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    fireEvent.click(screen.getByRole('button', { name: `نمایش اقلام BOM ${colRow.label}` }));
    fireEvent.change(screen.getByTestId('drawer-col-topcap-mode-qe-col-1'), {
      target: { value: 'OVERLAY' },
    });
    const thickInput = screen
      .getByTestId('drawer-column-caps-qe-col-1')
      .querySelector<HTMLInputElement>('input[placeholder="ارث"]');
    expect(thickInput).toBeTruthy();
    expect(thickInput!.value).toBe('');

    // Bug 3: Copying specs from FLAT_PANEL (with hingeSide/edge.bandsMm) and pasting onto COLUMN emits zero OPTION_ROW_KIND_INVALID
    act(() => {
      useStudioStore.getState().updateRow('qe-door-1', cur => ({
        ...cur,
        options: {
          ...(cur.options ?? {}),
          'hardware.hingeSide': { state: 'VALUE', value: 'left' },
          'edge.bandsMm': { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
        },
      }));
    });
    const doorRowEl = document.querySelector('tr[data-row-id="qe-door-1"]')!;
    act(() => {
      doorRowEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 260 }));
    });
    fireEvent.click(screen.getByTestId('ctx-row-copy-specs'));
    const colRowEl = document.querySelector('tr[data-row-id="qe-col-1"]')!;
    act(() => {
      colRowEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 320 }));
    });
    fireEvent.click(screen.getByTestId('ctx-row-paste-specs'));
    const updatedColAfterPaste = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    expect(updatedColAfterPaste.options?.['hardware.hingeSide']).toBeUndefined();
    expect(updatedColAfterPaste.options?.['edge.bandsMm']).toBeUndefined();
    const compiledColAfterPaste = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === 'qe-col-1');
    expect(compiledColAfterPaste?.dfmIssues.some(i => i.code === 'OPTION_ROW_KIND_INVALID')).toBe(false);

    // Bug 4: spec.materialType fill-down copies value instead of clearing it
    act(() => {
      useStudioStore.getState().updateRow('qe-door-1', cur =>
        applyRowOptionPatch(cur, 'spec.materialType', { state: 'VALUE', value: 'PVC_WATERPROOF' }),
      );
    });
    fireEvent.click(screen.getByTestId('grid-preset-countertop'));
    const door2MatCell = screen.getByTestId('grid-opt-cell-qe-door-2-spec.materialType');
    act(() => {
      door2MatCell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 240, clientY: 300 }));
    });
    fireEvent.click(screen.getByTestId('ctx-cell-fill-down'));
    const door2AfterFill = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-door-2')!;
    expect((door2AfterFill.spec as StudioFlatPanelSpec).materialType).toBe('PVC_WATERPROOF');

    // Bug 2: Typing digits inside column.caps overhangMm input does NOT close popover or apply preset
    fireEvent.click(screen.getByTestId('grid-preset-decor'));
    const capCell = screen.getByTestId('grid-opt-cell-qe-col-1-column.caps');
    fireEvent.click(capCell);
    const popover = await screen.findByTestId('grid-opt-popover-column.caps');
    const overhangInput = popover.querySelector<HTMLInputElement>('input');
    expect(overhangInput).toBeTruthy();
    overhangInput!.focus();
    fireEvent.keyDown(overhangInput!, { key: '2' });
    expect(screen.getByTestId('grid-opt-popover-column.caps')).toBeTruthy();
    const colStillOverlay = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-col-1')!;
    expect((colStillOverlay.spec as StudioColumnRowSpec).platesConfig?.topCap?.fitMode).toBe('OVERLAY');

    // Bug 4b: column.caps Ctrl+C produces column_caps clipboard accepted by ctx-cell-paste
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(capCell, { key: 'c', ctrlKey: true });
    expect(getStudioGridClipboard()?.kind).toBe('column_caps');
    act(() => {
      capCell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 220, clientY: 320 }));
    });
    const pasteCellBtn = screen.getByTestId('ctx-cell-paste') as HTMLButtonElement;
    expect(pasteCellBtn.disabled).toBe(false);
    fireEvent.keyDown(window, { key: 'Escape' });
  });

  it('sets per-field defaults inside Settings → Fields and propagates them to rows', () => {
    render(<StudioCommandGrid />);

    fireEvent.click(screen.getByTestId('grid-settings-btn'));
    expect(screen.getByTestId('grid-settings-tab-fields')).toBeTruthy();

    // Set coating default to VENEER
    const coatingSelect = screen.getByTestId('field-default-control-finish.coating') as HTMLSelectElement;
    fireEvent.change(coatingSelect, { target: { value: 'VENEER' } });
    expect(useStudioStore.getState().draft.projectDefaults.options?.['finish.coating']).toEqual({
      state: 'VALUE',
      value: 'VENEER',
    });

    // Set hinge default to right
    const hingeSelect = screen.getByTestId('field-default-control-hardware.hingeSide') as HTMLSelectElement;
    fireEvent.change(hingeSelect, { target: { value: 'right' } });
    expect(useStudioStore.getState().draft.projectDefaults.options?.['hardware.hingeSide']).toEqual({
      state: 'VALUE',
      value: 'right',
    });

    // Set dual-side miter default via graphical inline tray
    fireEvent.click(screen.getByTestId('field-default-control-edge.miter'));
    expect(screen.getByTestId('field-default-tray-edge.miter')).toBeTruthy();
    fireEvent.click(screen.getByTestId('miter-back-W1'));
    fireEvent.click(screen.getByTestId('miter-front-L1'));
    expect(useStudioStore.getState().draft.projectDefaults.options?.['edge.miter']).toEqual({
      state: 'VALUE',
      value: { front: { L1: true }, back: { W1: true } },
    });

    // Row 2 has no explicit miter/hinge override so it inherits both from projectDefaults
    const door2 = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-door-2')!;
    const tree2 = resolveRowOptionTree(door2, useStudioStore.getState().draft);
    expect(tree2['hardware.hingeSide']?.effectiveValue).toBe('right');
    expect(tree2['edge.miter']?.effectiveValue).toEqual({
      front: { L1: true },
      back: { W1: true },
    });

    // Set spec.materialType default
    fireEvent.change(screen.getByTestId('field-default-control-spec.materialType'), {
      target: { value: 'PVC_WATERPROOF' },
    });
    expect(useStudioStore.getState().draft.projectDefaults.materialType).toBe('PVC_WATERPROOF');
  });

  it('toggles front and back 4-side miter edges graphically in the inline popover and compiles MITER_45', () => {
    render(<StudioCommandGrid />);

    const miterBtn = screen.getByTestId('grid-opt-cell-qe-door-1-edge.miter');
    fireEvent.click(miterBtn);
    expect(screen.getByTestId('miter-schematic-front')).toBeTruthy();
    expect(screen.getByTestId('miter-schematic-back')).toBeTruthy();

    // Toggle front W1, front L1, back L2, back W2 independently without closing popover
    fireEvent.click(screen.getByTestId('miter-front-W1'));
    fireEvent.click(screen.getByTestId('miter-front-L1'));
    fireEvent.click(screen.getByTestId('miter-back-L2'));
    fireEvent.click(screen.getByTestId('miter-back-W2'));
    expect(screen.getByTestId('grid-opt-popover-edge.miter')).toBeTruthy();

    const updatedRow = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'qe-door-1')!;
    const expectedMiter = {
      front: { L1: true, W1: true },
      back: { L2: true, W2: true },
    };
    expect(updatedRow.options?.['edge.miter']).toEqual({ state: 'VALUE', value: expectedMiter });
    expect(formatMiterSummary(expectedMiter).shortText).toBe('رو2·پشت2');

    // Visual resolver reports front & back independently
    const visuals = resolveRowOrFaceMiterVisuals(updatedRow, null, useStudioStore.getState().draft.projectDefaults);
    expect(visuals.enabled).toBe(true);
    expect(visuals.front).toEqual({ top: true, bottom: false, left: true, right: false });
    expect(visuals.back).toEqual({ top: false, bottom: true, left: false, right: true });

    // Compiled plan emits MITER_45 op & MITER station
    const compiled = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === 'qe-door-1')!;
    expect(compiled.bomItems[0]?.hasMiter45).toBe(true);
    expect(compiled.bomItems[0]?.route.stations).toContain('MITER');
    expect(compiled.bomItems[0]?.cncOps.some(op => op.type === 'MITER_45')).toBe(true);
  });

  it('supports Tab for next field, Enter & Next Piece button for next size, and Ctrl+Enter from option cell', async () => {
    render(<StudioCommandGrid />);

    // 1. Tab on dim1 moves to dim2 in the same row
    const dim1Row1 = document.querySelector<HTMLInputElement>('input[data-row-dim1="qe-door-1"]')!;
    dim1Row1.focus();
    fireEvent.keyDown(dim1Row1, { key: 'Tab' });
    const dim2Row1 = document.querySelector<HTMLInputElement>(
      'input[data-grid-row="0"][data-grid-col="2"]',
    )!;
    expect(document.activeElement).toBe(dim2Row1);

    // 2. Typing new width + pressing Enter on dim1 commits value AND jumps to next row's dim1
    dim1Row1.focus();
    fireEvent.change(dim1Row1, { target: { value: '520' } });
    fireEvent.keyDown(dim1Row1, { key: 'Enter' });

    const row1After = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-door-1')!;
    expect((row1After.spec as StudioFlatPanelSpec).widthMm).toBe(520);

    await waitFor(() => {
      const dim1Row2 = document.querySelector<HTMLInputElement>('input[data-row-dim1="qe-door-2"]');
      expect(document.activeElement).toBe(dim1Row2);
    });

    // 3. Clicking "اندازه بعدی" button from row 2 moves to row 3 (col)
    fireEvent.click(screen.getByTestId('grid-next-piece-btn'));
    await waitFor(() => {
      const dim1Row3 = document.querySelector<HTMLInputElement>('input[data-row-dim1="qe-col-1"]');
      expect(document.activeElement).toBe(dim1Row3);
    });

    // 4. Pressing "اندازه بعدی" on the last row appends a new row inheriting projectDefaults and focuses its dim1
    act(() => {
      useStudioStore.getState().updateProjectDefaults({
        thicknessMm: 25,
        materialType: 'MELAMINE',
      });
    });
    const beforeCount = useStudioStore.getState().draft.rows.length;
    fireEvent.click(screen.getByTestId('grid-next-piece-btn'));

    await waitFor(() => {
      const rowsNow = useStudioStore.getState().draft.rows;
      expect(rowsNow.length).toBe(beforeCount + 1);
      const newest = rowsNow[rowsNow.length - 1]!;
      expect(document.activeElement).toBe(
        document.querySelector<HTMLInputElement>(`input[data-row-dim1="${newest.studioRowId}"]`),
      );
    });

    // 5. Ctrl+Enter on an option cell jumps to next piece
    const coatingRow1 = screen.getByTestId('grid-opt-cell-qe-door-1-finish.coating');
    coatingRow1.focus();
    fireEvent.keyDown(coatingRow1, { key: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.querySelector<HTMLInputElement>('input[data-row-dim1="qe-door-2"]'),
      );
    });
  });

  it('supports Left/Right arrow navigation immediately in open RAL color menu and enum menus', async () => {
    render(<StudioCommandGrid />);

    // Open RAL color menu -> focus lands in empty search input -> ArrowLeft advances highlight right away
    const ralBtn = screen.getByTestId('grid-opt-cell-qe-door-1-finish.ralColor');
    ralBtn.focus();
    fireEvent.keyDown(ralBtn, { key: ' ' });
    const ralPopover = await screen.findByTestId('grid-opt-popover-finish.ralColor');
    const ralBody = ralPopover.firstElementChild as HTMLElement;
    const searchInput = ralPopover.querySelector<HTMLInputElement>('input')!;
    expect(searchInput.value).toBe('');

    // Move right (ArrowLeft in RTL = +1), then ArrowRight (-1), then ArrowLeft (+1) twice -> Enter selects index 2
    fireEvent.keyDown(ralBody, { key: 'ArrowLeft' });
    fireEvent.keyDown(ralBody, { key: 'ArrowRight' });
    fireEvent.keyDown(ralBody, { key: 'ArrowLeft' });
    fireEvent.keyDown(ralBody, { key: 'ArrowLeft' });
    fireEvent.keyDown(ralBody, { key: 'Enter' });

    const chosenRal = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'qe-door-1')!.options?.['finish.ralColor'];
    const expectedRalCode = filterStandardColors({ family: 'POPULAR', query: '' })[2]!.ralCode;
    expect(chosenRal).toEqual({ state: 'VALUE', value: expectedRalCode });

    // Wait for auto-advance rAF from RAL commit to settle before opening the next popover
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('grid-opt-cell-qe-door-1-facade.doorModelCode'),
      );
    });

    // Open coating enum menu -> ArrowLeft advances choice
    const coatingBtn = screen.getByTestId('grid-opt-cell-qe-door-1-finish.coating');
    coatingBtn.focus();
    fireEvent.keyDown(coatingBtn, { key: ' ' });
    const coatingPop = await screen.findByTestId('grid-opt-popover-finish.coating');
    const coatingBody = coatingPop.firstElementChild as HTMLElement;
    fireEvent.keyDown(coatingBody, { key: 'ArrowLeft' });
    fireEvent.keyDown(coatingBody, { key: 'Enter' });

    const updatedCoating = useStudioStore
      .getState()
      .draft.rows.find(r => r.studioRowId === 'qe-door-1')!.options?.['finish.coating'];
    expect(updatedCoating).toEqual({ state: 'VALUE', value: 'MEMBRANE' });
  });

  it('configures edge & full doubling/tripling with per-layer thicknesses, per-edge overrides, project defaults, BOM, CNC section & 3D', () => {
    render(<StudioCommandGrid />);

    // 1. Open inline edge.doubling popover -> choose EDGE_STRIP -> triple (3 layers) with 16mm + 8mm
    fireEvent.click(screen.getByTestId('grid-opt-cell-qe-door-1-edge.doubling'));
    fireEvent.click(screen.getByTestId('doubling-mode-EDGE_STRIP'));
    expect(screen.getByTestId('doubling-schematic-4side')).toBeTruthy();

    fireEvent.click(screen.getByTestId('doubling-edge-W1'));
    fireEvent.click(screen.getByTestId('doubling-edge-L1'));
    fireEvent.click(screen.getByTestId('doubling-count-3'));

    // Set layer 2 = 16mm, layer 3 = 8mm -> total 18 + 16 + 8 = 42mm
    const l2Input = screen.getByTestId('doubling-layer-thickness-2') as HTMLInputElement;
    const l3Input = screen.getByTestId('doubling-layer-thickness-3') as HTMLInputElement;
    l2Input.focus();
    fireEvent.change(l2Input, { target: { value: '16' } });
    fireEvent.keyDown(l2Input, { key: 'Enter' });
    l3Input.focus();
    fireEvent.change(l3Input, { target: { value: '8' } });
    fireEvent.keyDown(l3Input, { key: 'Enter' });
    expect(screen.getByTestId('doubling-total-thickness').textContent).toContain('42 mm');

    // Customize L1 depth independently to 100mm
    fireEvent.click(screen.getByTestId('doubling-edge-customize-L1'));
    const l1Depth = screen.getByTestId('doubling-edge-depth-L1') as HTMLInputElement;
    l1Depth.focus();
    fireEvent.change(l1Depth, { target: { value: '100' } });
    fireEvent.keyDown(l1Depth, { key: 'Enter' });

    const door1 = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-door-1')!;
    const dblVal = door1.options?.['edge.doubling'];
    expect(dblVal?.state).toBe('VALUE');
    expect(formatDoublingSummary((dblVal as { value: unknown }).value, 18).active).toBe(true);

    // Compiled BOM produces real sub-parts with BUTT deduction: W1 length = 450 - 100 = 350mm
    const compiled1 = useStudioStore
      .getState()
      .compiledPlan.rows.find(r => r.studioRowId === 'qe-door-1')!;
    const w1L2 = compiled1.bomItems.find(b => b.partKey === 'doubling-strip-w1-l2');
    const l1L3 = compiled1.bomItems.find(b => b.partKey === 'doubling-strip-l1-l3');
    expect(w1L2?.finishedDims).toEqual({ widthMm: 70, heightMm: 350 });
    expect(w1L2?.thicknessMm).toBe(16);
    expect(l1L3?.finishedDims).toEqual({ widthMm: 100, heightMm: 720 });
    expect(l1L3?.thicknessMm).toBe(8);

    // 2. Verify Stage2DCncSectionSvg renders physical doubling sub-layers beneath the board
    const { unmount } = render(
      <Stage2DCncSectionSvg
        compiledRow={compiled1}
        row={door1}
        projectDefaults={useStudioStore.getState().draft.projectDefaults}
        activeFaceId={null}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId('cnc-doubling-layers')).toBeTruthy();
    unmount();

    // 3. Verify 3D scene builder emits doubling sub-layer meshes
    const sceneRes = buildStudioScene(useStudioStore.getState().compiledPlan, {
      scope: 'active_row',
      activeRowId: 'qe-door-1',
      draft: useStudioStore.getState().draft,
    });
    let dblMeshCount = 0;
    sceneRes.rootGroup.traverse(obj => {
      if (obj.userData?.isDoublingSubLayer) dblMeshCount += 1;
    });
    expect(dblMeshCount).toBeGreaterThanOrEqual(4); // W1 (2 layers) + W2 (2 layers default) + L1 (2 layers)

    // 4. Project-wide default FULL_LAMINATION inside Settings → Fields
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('grid-settings-btn'));
    fireEvent.click(screen.getByTestId('field-default-control-edge.doubling'));
    const tray = screen.getByTestId('field-default-tray-edge.doubling');
    const fullBtn = tray.querySelector('[data-testid="doubling-mode-FULL_LAMINATION"]') as HTMLElement;
    fireEvent.click(fullBtn);
    const door2 = useStudioStore.getState().draft.rows.find(r => r.studioRowId === 'qe-door-2')!;
    const tree2 = resolveRowOptionTree(door2, useStudioStore.getState().draft);
    expect((tree2['edge.doubling']?.effectiveValue as { mode?: string })?.mode).toBe(
      'FULL_LAMINATION',
    );
  });
});
