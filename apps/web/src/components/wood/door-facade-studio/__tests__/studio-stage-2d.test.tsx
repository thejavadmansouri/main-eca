import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  initialWorkshopStandards,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import { StudioStage2D } from '../StudioStage2D';
import { createDefaultStudioDraft, useStudioStore } from '../studio-store';

function makeVerifiedStandards() {
  const std = initialWorkshopStandards();
  for (const key of CALIBRATION_KEYS) {
    std.calibration!.standards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return std;
}

function makeRichTestDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-STAGE2D-TEST',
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
        studioRowId: 'Row-Door-1',
        rowOrder: 0,
        label: 'درب شیکر قفل‌دار',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          hasHingeCup: true,
          hingeCupDepthMm: 12.5,
          hingeSide: 'left',
          hingeCount: 3,
          canvas: {
            faceId: 'door-face-1',
            margins: { top: 60, bottom: 80, left: 55, right: 65 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: false,
            split: 'VERTICAL',
            dividerMm: 12,
            zones: [
              {
                id: 'z-top',
                size: { unit: 'MM', value: 200, lockMode: 'FIXED_MM' },
                profile: 'SHAKER',
                depthMm: 8, // 18 - 8 - 12.5 = -2.5mm -> BLOCKED HINGE_GROOVE_INTERFERENCE
              },
              {
                id: 'z-mid',
                size: { unit: 'FLEX', weight: 1 },
                profile: 'FLAT',
              },
              {
                id: 'z-bot',
                size: { unit: 'FLEX', weight: 1 },
                profile: 'FLAT',
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Col-8',
        rowOrder: 1,
        label: 'ستون ۸ وجهی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
            heightMm: 2400,
            thicknessMm: 18,
            bookmatchGroup: 'BM-A',
            grainSequence: 1,
            hiddenFaces: ['face-6', 'face-7'],
            faces: [
              {
                faceId: 'face-0',
                margins: { top: 40, bottom: 40, left: 20, right: 20 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'c-z0', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
              },
              {
                faceId: 'face-1',
                margins: { top: 40, bottom: 40, left: 20, right: 20 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'c-z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Poly-Custom',
        rowOrder: 2,
        label: 'ستون چندضلعی سفارشی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'CUSTOM_POLYGON',
            heightMm: 2200,
            thicknessMm: 18,
            closedLoop: true,
            vertices: [
              { xMm: 0, yMm: 0 },
              { xMm: 300, yMm: 0 },
              { xMm: 300, yMm: 260 },
              { xMm: 0, yMm: 260 },
              { xMm: 0, yMm: 0 },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Curve-Double',
        rowOrder: 3,
        label: 'قوس دولبه با درز متناوب',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          maxSheetSpanMmFallback: 900,
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 1200,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 500,
              curveStartMm: 0,
              curveEndMm: 1800,
              sweepDeg: 180,
              skin: { method: '5+3' },
            },
            secondArc: {
              finishedRadiusMm: 420,
              curveStartMm: 0,
              curveEndMm: 1600,
              sweepDeg: 150,
              skin: { method: '3+3+3' },
            },
          },
        },
      },
      {
        studioRowId: 'Row-Curve-Kerf',
        rowOrder: 4,
        label: 'قوس کرف ۱۶+۳',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          maxSheetSpanMmFallback: 2400,
          curveArchSpec: {
            kind: 'SINGLE_EDGE',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 450,
              curveStartMm: 0,
              curveEndMm: 800,
              sweepDeg: 90,
              skin: { method: 'Kerf 16+3', remainingSkinMm: 2, kerfWidthMm: 3.2 },
            },
          },
        },
      },
    ],
  };
}

function mockSvgRect(el: Element, width = 680, height = 440) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  });
}

describe('2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff', () => {
  beforeEach(() => {
    useStudioStore.getState().setDisplayUnit('mm');
    useStudioStore.getState().loadDraft(makeRichTestDraft());
  });

  afterEach(() => {
    cleanup();
    useStudioStore.getState().setDisplayUnit('mm');
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
  });

  it('renders empty state when draft has no rows', () => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    render(<StudioStage2D />);
    expect(screen.getByTestId('studio-stage-2d-empty')).toBeTruthy();
  });

  it('renders 2D CAD Blueprint with finished vs cutDims (0.1mm), lock badges, hinge cups, and DFM anchor highlights', () => {
    render(<StudioStage2D />);
    expect(screen.getByTestId('stage2d-blueprint')).toBeTruthy();
    expect(screen.getByTestId('blueprint-finished-readout').textContent).toContain('500.0 mm');
    expect(screen.getByTestId('blueprint-finished-readout').textContent).toContain('720.0 mm');
    // 500 - 4 + 20 = 516.0mm, 720 - 4 + 20 = 736.0mm
    expect(screen.getByTestId('blueprint-cut-readout').textContent).toContain('516.0 mm');
    expect(screen.getByTestId('blueprint-cut-readout').textContent).toContain('736.0 mm');

    // Lock badge on FIXED_MM zone
    expect(screen.getByTestId('zone-lock-badge-z-top').textContent).toContain('FIXED_MM');

    // 3 hinge cups rendered
    expect(screen.getByTestId('blueprint-hinge-1')).toBeTruthy();
    expect(screen.getByTestId('blueprint-hinge-2')).toBeTruthy();
    expect(screen.getByTestId('blueprint-hinge-3')).toBeTruthy();

    // DFM BLOCKED status badge
    expect(screen.getByTestId('stage2d-dfm-badge').textContent).toContain('BLOCKED');
  });

  it('supports direct on-canvas inline width/height editing with Persian digits, unit conversion, and Undo/Redo', () => {
    render(<StudioStage2D />);

    // Click width ruler to open inline input, type Persian digits ۵۵۰ -> Enter
    fireEvent.click(screen.getByTestId('blueprint-edit-width'));
    const widthInput = screen.getByTestId('blueprint-inline-input-width');
    fireEvent.change(widthInput, { target: { value: '۵۵۰' } });
    fireEvent.keyDown(widthInput, { key: 'Enter' });

    // Recomputed cutDims: 550 - 4 + 20 = 566.0mm
    expect(screen.getByTestId('blueprint-finished-readout').textContent).toContain('550.0 mm');
    expect(screen.getByTestId('blueprint-cut-readout').textContent).toContain('566.0 mm');

    // Undo restores 500.0 mm
    act(() => {
      expect(useStudioStore.getState().undo()).toBe(true);
    });
    expect(screen.getByTestId('blueprint-finished-readout').textContent).toContain('500.0 mm');
    act(() => {
      expect(useStudioStore.getState().redo()).toBe(true);
    });
    expect(screen.getByTestId('blueprint-finished-readout').textContent).toContain('550.0 mm');

    // Switch to cm display unit and edit height to 80 (800mm)
    act(() => {
      useStudioStore.getState().setDisplayUnit('cm');
    });
    fireEvent.click(screen.getByTestId('blueprint-edit-height'));
    const heightInput = screen.getByTestId('blueprint-inline-input-height');
    fireEvent.change(heightInput, { target: { value: '80' } });
    fireEvent.keyDown(heightInput, { key: 'Enter' });
    const bom = useStudioStore.getState().compiledPlan.rows[0]!.bomItems[0]!;
    expect(bom.finishedDims.heightMm).toBe(800);
    expect(bom.cutDims.heightMm).toBe(816);
  });

  it('supports dragging FaceCanvas margin & divider handles validated via wood-engine with Undo', () => {
    render(<StudioStage2D />);
    const svg = screen.getByRole('img', { name: '2D CAD Blueprint' });
    mockSvgRect(svg, 680, 440);

    // Drag top margin handle down by ~40px -> increases top margin
    const topHandle = screen.getByTestId('canvas-margin-handle-top');
    fireEvent.pointerDown(topHandle, { clientX: 340, clientY: 100 });
    fireEvent.pointerMove(svg, { clientX: 340, clientY: 140 });
    fireEvent.pointerUp(svg);

    const canvasAfterMargin = (useStudioStore.getState().draft.rows[0]!.spec as { canvas: { margins: { top: number } } }).canvas;
    expect(canvasAfterMargin.margins.top).toBeGreaterThan(60);

    // Drag divider handle between z-mid (FLEX) and z-bot (FLEX)
    const divHandle = screen.getByTestId('canvas-divider-handle-1');
    fireEvent.pointerDown(divHandle, { clientX: 340, clientY: 250 });
    fireEvent.pointerMove(svg, { clientX: 340, clientY: 280 });
    fireEvent.pointerUp(svg);

    const zMidAfter = (useStudioStore.getState().draft.rows[0]!.spec as { canvas: { zones: Array<{ size: { weight?: number } }> } }).canvas.zones[1]!.size.weight!;
    expect(zMidAfter).toBeGreaterThan(1);

    // Undo restores previous step
    expect(useStudioStore.getState().undo()).toBe(true);
  });

  it('renders Unrolled Multi-Face Column Elevation (F1..F8) with Bookmatch, HIDDEN_WALL, and updates activeFaceId on click', () => {
    useStudioStore.getState().setActiveRow('Row-Col-8');
    render(<StudioStage2D />);

    fireEvent.click(screen.getByTestId('stage2d-tab-unrolled'));
    expect(screen.getByTestId('stage2d-unrolled-column')).toBeTruthy();

    for (let i = 1; i <= 8; i++) {
      expect(screen.getByTestId(`unrolled-face-F${i}`)).toBeTruthy();
    }
    expect(screen.getByTestId('bookmatch-indicator-F1')).toBeTruthy();
    expect(screen.getByTestId('unrolled-face-F7').getAttribute('data-face-role')).toBe('HIDDEN_WALL');
    expect(screen.getByTestId('unrolled-face-F1').getAttribute('data-face-role')).toBe('VISIBLE_FACADE');

    fireEvent.click(screen.getByTestId('unrolled-face-F3'));
    expect(useStudioStore.getState().activeFaceId).toBe('face-2');
    expect(screen.getByTestId('stage2d-active-face-badge').textContent).toContain('face-2');
  });

  it('renders Interactive Column Cross-Section with bulkheads, clickable faces, and live polygon vertex validation', () => {
    useStudioStore.getState().setActiveRow('Row-Poly-Custom');
    render(<StudioStage2D />);

    fireEvent.click(screen.getByTestId('stage2d-tab-seam_plan'));
    expect(screen.getByTestId('stage2d-seam-plan-column')).toBeTruthy();
    expect(screen.getByTestId('column-bulkhead-polygon')).toBeTruthy();

    // Click face F2 -> updates activeFaceId
    fireEvent.click(screen.getByTestId('seam-face-F2'));
    expect(useStudioStore.getState().activeFaceId).toBe('face-1');

    // Drag vertex 1 across edge to trigger live self-intersection / closure feedback
    const svg = screen.getByRole('img', { name: 'Column Cross-Section Plan' });
    mockSvgRect(svg, 640, 380);
    const vHandle = screen.getByTestId('polygon-vertex-handle-1');
    fireEvent.pointerDown(vHandle, { clientX: 400, clientY: 300 });
    fireEvent.pointerMove(svg, { clientX: 120, clientY: 40 });
    expect(screen.getByTestId('polygon-live-feedback')).toBeTruthy();
    fireEvent.pointerUp(svg);
  });

  it('renders Curve Seam Plan with ribs, studs, both DOUBLE_EDGE arcs, staggered seam markers, stagger ruler, auxiliary double studs & handle drag', () => {
    useStudioStore.getState().setActiveRow('Row-Curve-Double');
    render(<StudioStage2D />);

    fireEvent.click(screen.getByTestId('stage2d-tab-seam_plan'));
    expect(screen.getByTestId('stage2d-seam-plan-curve')).toBeTruthy();

    // Both arcs for DOUBLE_EDGE
    expect(screen.getByTestId('curve-arc-plan-0')).toBeTruthy();
    expect(screen.getByTestId('curve-arc-plan-1')).toBeTruthy();

    // Ribs, layers, staggered seams, and stagger distance ruler
    expect(screen.getByTestId('curve-rib-arc-0')).toBeTruthy();
    expect(screen.getByTestId('curve-skin-layer-0-0')).toBeTruthy();
    expect(screen.getByTestId('curve-skin-layer-0-1')).toBeTruthy();
    expect(screen.getByTestId('curve-stagger-ruler-0')).toBeTruthy();

    // Drag radius handle on arc 0
    const svg = screen.getByRole('img', { name: 'Curve Seam and Substructure Plan' });
    mockSvgRect(svg, 700, 420);
    const radiusHandle = screen.getByTestId('curve-radius-handle-0');
    fireEvent.pointerDown(radiusHandle, { clientX: 175, clientY: 120 });
    fireEvent.pointerMove(svg, { clientX: 175, clientY: 90 });
    fireEvent.pointerUp(svg);

    const updatedRadius = (useStudioStore.getState().draft.rows[3]!.spec as { curveArchSpec: { arc: { finishedRadiusMm: number } } }).curveArchSpec.arc.finishedRadiusMm;
    expect(updatedRadius).not.toBe(500);
  });

  it('renders CNC Thickness Cross-Section from wood-engine cncCrossSectionMetrics including Kerf profile', () => {
    render(<StudioStage2D />);
    fireEvent.click(screen.getByTestId('stage2d-tab-cnc_section'));
    expect(screen.getByTestId('stage2d-cnc-section')).toBeTruthy();
    expect(screen.getByTestId('cnc-front-groove').textContent).toContain('8 mm');
    expect(screen.getByTestId('cnc-back-hinge-cup').textContent).toContain('12.5 mm');
    expect(screen.getByTestId('cnc-remaining-web').textContent).toContain('-2.5 mm');
    expect(screen.getByTestId('cnc-slot-width-gauge').textContent).toContain('18.3 mm');

    // Switch to Kerf 16+3 row
    act(() => {
      useStudioStore.getState().setActiveRow('Row-Curve-Kerf');
    });
    expect(screen.getByTestId('cnc-kerf-profile').textContent).toContain('2 mm');
  });

  it('renders Before/After Quick Fix Diff Overlay via dry-run previewQuickFix and applies in 1 Undoable command', () => {
    render(<StudioStage2D />);

    // Row-Door-1 has BLOCKED HINGE_GROOVE_INTERFERENCE
    const quickFixTrigger = screen.getByTestId('stage2d-quickfix-trigger-HINGE_GROOVE_INTERFERENCE');
    fireEvent.click(quickFixTrigger);

    // Dry-run diff overlay opens without mutating store
    const diffOverlay = screen.getByTestId('stage2d-quickfix-diff');
    expect(diffOverlay).toBeTruthy();
    expect(diffOverlay.textContent).toContain('BLOCKED');
    expect(diffOverlay.textContent).toContain('OK');
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe('BLOCKED');

    // Apply Quick Fix -> 1 Undoable command
    fireEvent.click(screen.getByRole('button', { name: /اعمال اصلاح/ }));
    expect(screen.queryByTestId('stage2d-quickfix-diff')).toBeNull();
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe('OK');

    // Undo reverts cleanly back to BLOCKED
    expect(useStudioStore.getState().undo()).toBe(true);
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe('BLOCKED');
  });
});
