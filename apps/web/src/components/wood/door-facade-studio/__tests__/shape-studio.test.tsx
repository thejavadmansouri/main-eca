import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { StudioFlatPanelSpec } from '@warehouse-os/wood-engine';
import { loadLocalFreeEntryProject, saveLocalFreeEntryProject } from '@/lib/studio-free-entry-api';
import { StudioDocumentTabBar } from '../StudioDocumentTabBar';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { ShapeStudioCanvas3D } from '../shape-studio/ShapeStudioCanvas3D';
import { ShapeStudioWorkspace } from '../shape-studio/ShapeStudioWorkspace';
import { resetShapeStudioStore, useShapeStudioStore } from '../shape-studio/shape-studio-store';
import { createKardoWorkshopStandards } from '../studio-presets';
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

beforeEach(() => {
  localStorage.clear();
  resetShapeStudioStore();
  useStudioStore.getState().loadDraft({
    draftVersion: 2,
    orderId: 'SHAPE-STUDIO-TEST-1',
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_18',
      materialType: 'ام‌دی‌اف خام ۱۸ میل',
      thicknessMm: 18,
    },
    rows: [],
  });
  useStudioStore.getState().setShapeStudioOpen(false);
});

afterEach(() => {
  cleanup();
});

describe('Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace)', () => {
  it('does not crash when dragging/releasing pointer in ShapeStudioCanvas3D (yaw null-ref regression)', () => {
    const doc = useShapeStudioStore.getState().tabs[0]!.doc;
    const { container } = render(
      <ShapeStudioCanvas3D
        doc={doc}
        explodePct={0}
        showRemoved
        onExplodeChange={() => {}}
        onShowRemovedChange={() => {}}
      />,
    );
    const canvas = container.querySelector('canvas');
    expect(canvas).toBeTruthy();

    fireEvent.pointerDown(canvas!, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas!, { clientX: 140, clientY: 120, pointerId: 1 });
    fireEvent.pointerUp(canvas!, { clientX: 140, clientY: 120, pointerId: 1 });
    fireEvent.pointerMove(canvas!, { clientX: 180, clientY: 150, pointerId: 1 });
    fireEvent.pointerCancel(canvas!, { pointerId: 1 });
    fireEvent.wheel(canvas!, { deltaY: -120 });
  });

  it('renders a single unified document tab bar inside DoorFacadeStudio with main project and two editing tabs', () => {
    render(<DoorFacadeStudio orderId="SHAPE-STUDIO-TEST-1" projectTitle="پروژه تست" />);

    expect(screen.getByTestId('studio-document-tab-bar')).toBeTruthy();
    expect(screen.getByTestId('studio-doc-tab-main')).toBeTruthy();
    expect(screen.getByTestId('shape-tab-shape-tab-1')).toBeTruthy();
    expect(screen.getByTestId('shape-tab-shape-tab-5')).toBeTruthy();
    expect(screen.queryByTestId('shape-studio-workspace')).toBeNull();

    // Switch directly to a shape tab from the unified bar (no duplicate tab strip inside)
    fireEvent.click(screen.getByTestId('shape-tab-shape-tab-1'));
    expect(screen.getByTestId('shape-studio-workspace')).toBeTruthy();
    expect(screen.queryByTestId('shape-studio-tab-strip')).toBeNull();

    // Switch back to Main Project tab
    fireEvent.click(screen.getByTestId('studio-doc-tab-main'));
    expect(screen.queryByTestId('shape-studio-workspace')).toBeNull();
  });

  it('copies a shape from library tab, switches to Main Project tab, pastes via modal into useStudioStore', () => {
    render(<DoorFacadeStudio orderId="SHAPE-STUDIO-TEST-1" projectTitle="پروژه تست" />);

    // Go to Shape Canvas tab and copy a library shape
    fireEvent.click(screen.getByTestId('shape-tab-shape-tab-1'));
    fireEvent.click(screen.getByTestId('shape-copy-lib-hood_semi'));

    // Switch back to Main Project tab and paste using unified bar
    fireEvent.click(screen.getByTestId('studio-doc-tab-main'));
    fireEvent.click(screen.getByTestId('studio-doc-paste-btn'));
    expect(screen.getByTestId('shape-paste-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('paste-op-option-ADD'));
    fireEvent.click(screen.getByTestId('paste-confirm-btn'));

    expect(useStudioStore.getState().draft.rows.length).toBe(1);
    expect(useStudioStore.getState().draft.rows[0]?.kind).toBe('CURVE_ARCH');
  });

  it.each(['', '6'])('pastes a centred Cafe Bar arch at depth "%s" and preserves it through history and local storage', depth => {
    const state = useStudioStore.getState;
    state().addRow({
      kind: 'FLAT_PANEL', studioRowId: 'front', label: 'Front', rowOrder: 0, quantity: 1,
      spec: { widthMm: 1800, heightMm: 900, thicknessMm: 16 },
    });
    const panel = () => state().draft.rows[0]!.spec as StudioFlatPanelSpec;
    render(<><StudioDocumentTabBar projectTitle="Cafe Bar" /><ShapeStudioWorkspace /></>);
    const click = (id: string) => fireEvent.click(screen.getByTestId(id));
    expect((screen.getByTestId('studio-doc-paste-btn') as HTMLButtonElement).disabled).toBe(true);
    click('studio-doc-new-tab-btn');
    click('shape-copy-lib-arch_three_center');
    click('studio-doc-tab-main');
    click('studio-doc-paste-btn');
    const change = (value: string) =>
      fireEvent.change(screen.getByTestId('panel-cut-depth'), { target: { value } });
    const before = state().draft;
    change('16');
    click('paste-confirm-btn');
    expect(state().draft).toBe(before);
    change(depth);
    click('paste-confirm-btn');
    expect(state().draft.rows).toHaveLength(1);
    const feature = panel().surface?.faceFeatures?.[0];
    if (feature?.kind !== 'CUSTOM_POLYGON') throw Error('Missing arch contour');
    expect(feature.through).toBe(!depth);
    expect(feature.depthMm).toBe(depth ? 6 : undefined);
    const xs = feature.vertices.map(v => v.xMm);
    const ys = feature.vertices.map(v => v.yMm);
    expect(new Set(ys).size).toBeGreaterThan(6);
    const bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    [240, 1560, 40, 860].forEach((n, i) => expect(Math.abs(bounds[i]! - n)).toBeLessThan(0.1));
    act(() => { state().undo(); });
    expect(panel().surface?.faceFeatures).toBeUndefined();
    act(() => { state().redo(); });
    expect(panel().surface?.faceFeatures).toEqual([feature]);
    saveLocalFreeEntryProject({
      id: 'cafe', title: 'Cafe', projectTitle: 'Cafe', revision: 1,
      isFreeEntry: true, updatedAt: new Date().toISOString(), draft: state().draft,
    });
    const saved = loadLocalFreeEntryProject('cafe')!;
    act(() => { state().loadDraft(saved.draft); });
    expect(panel().surface?.faceFeatures).toEqual([feature]);
  });

  it('opens another project directly as a new tab from the unified tab bar', () => {
    render(<DoorFacadeStudio orderId="SHAPE-STUDIO-TEST-1" projectTitle="پروژه تست" />);

    expect(useShapeStudioStore.getState().tabs.length).toBe(2);
    fireEvent.click(screen.getByTestId('studio-doc-open-project-btn'));
    expect(screen.getByTestId('open-project-tab-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('open-project-preset-prj_hood'));

    expect(useShapeStudioStore.getState().tabs.length).toBe(3);
    expect(useStudioStore.getState().isShapeStudioOpen).toBe(true);
    expect(screen.getByTestId('shape-studio-workspace')).toBeTruthy();
  });

  it('displays 60 standard shapes, filters by category, and supports Persian search in standalone mode', () => {
    render(<ShapeStudioWorkspace />);

    expect(screen.getByTestId('shape-studio-tab-strip')).toBeTruthy();
    const grid = screen.getByTestId('shape-library-grid');
    expect(grid.querySelectorAll('[data-testid^="shape-card-"]').length).toBe(60);

    fireEvent.click(screen.getByTestId('shape-cat-HOOD_CROWN'));
    expect(grid.querySelectorAll('[data-testid^="shape-card-"]').length).toBe(8);

    fireEvent.click(screen.getByTestId('shape-cat-ALL'));
    fireEvent.change(screen.getByTestId('shape-library-search'), {
      target: { value: 'طاق جناغی' },
    });
    expect(grid.querySelectorAll('[data-testid^="shape-card-"]').length).toBe(1);
  });

  it('moves, rotates, mirrors and copies a pasted cut with undo', () => {
    render(<ShapeStudioWorkspace />);

    fireEvent.click(screen.getByTestId('shape-copy-lib-arch_pointed'));
    expect(screen.getByTestId('shape-clipboard-badge').textContent).toContain('طاق جناغی');

    fireEvent.click(screen.getByTestId('shape-tab-shape-tab-5'));
    fireEvent.click(screen.getByTestId('shape-paste-btn'));
    expect(screen.getByTestId('shape-paste-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('paste-op-option-SUBTRACT'));
    fireEvent.click(screen.getByTestId('paste-confirm-btn'));

    const layers = () => useShapeStudioStore.getState().tabs.find(t => t.doc.id === 'shape-tab-5')!.doc.layers;
    const original = layers()[0]!;
    const x = screen.getByLabelText('X (mm)');
    fireEvent.change(x, { target: { value: '-15.25' } });
    fireEvent.blur(x);
    expect(layers()[0]!.xMm).toBe(-15.25);
    fireEvent.click(screen.getByText('چرخش 90°'));
    expect(layers()[0]!.rotDeg).toBe(90);
    fireEvent.click(screen.getByText('قرینه افقی'));
    expect(layers()[0]!.normGeom).not.toBe(original.normGeom);
    fireEvent.click(screen.getByText(/کپی با جابه/));
    expect(layers()).toHaveLength(2);
    expect(layers()[1]).toMatchObject({ xMm: 24.75, rotDeg: 90, op: 'SUBTRACT' });
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByTestId('shape-undo-btn'));
    expect(layers()).toEqual([original]);
  });

  it('supports cross-tab Copy/Paste modal with Undo/Redo between shape tabs', () => {
    render(<ShapeStudioWorkspace />);

    fireEvent.click(screen.getByTestId('shape-copy-lib-arch_pointed'));
    expect(screen.getByTestId('shape-clipboard-badge').textContent).toContain('طاق جناغی');

    fireEvent.click(screen.getByTestId('shape-tab-shape-tab-5'));
    fireEvent.click(screen.getByTestId('shape-paste-btn'));
    expect(screen.getByTestId('shape-paste-modal')).toBeTruthy();
    fireEvent.click(screen.getByTestId('paste-op-option-SUBTRACT'));
    fireEvent.click(screen.getByTestId('paste-confirm-btn'));

    expect(useShapeStudioStore.getState().tabs.find(t => t.doc.id === 'shape-tab-5')?.doc.layers.length).toBe(1);

    fireEvent.click(screen.getByTestId('shape-undo-btn'));
    expect(useShapeStudioStore.getState().tabs.find(t => t.doc.id === 'shape-tab-5')?.doc.layers.length).toBe(0);

    fireEvent.click(screen.getByTestId('shape-redo-btn'));
    expect(useShapeStudioStore.getState().tabs.find(t => t.doc.id === 'shape-tab-5')?.doc.layers.length).toBe(1);
  });
});
