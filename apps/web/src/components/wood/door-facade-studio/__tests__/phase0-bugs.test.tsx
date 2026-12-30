import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type FaceCanvas,
  type StudioDraft,
  type StudioRow,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { Stage2DBlueprintSvg, extractRawFaceCanvas } from '../Stage2DBlueprintSvg';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { convertStudioRowType, parseShorthandRowInput } from '../shorthand-parser';
import { createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, resolveRowFaceCanvas, useStudioStore } from '../studio-store';
import { createPreviewSampleDraft } from "@/app/admin/wood-industry/studio-preview/preview-drafts";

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
        materialIds: ['raw_mdf_16', 'oak_18', 'sub_mdf_16'],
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
      raw_mdf_16: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      oak_18: {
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

function makeDraftWithRows(rows: StudioRow[]): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'ORD-PHASE0-BUGS',
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: 16,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
    },
    rows,
  };
}

function makeFaceCanvas(faceId: string, profile: FaceCanvas['zones'][number]['profile'] = 'SHAKER'): FaceCanvas {
  return {
    faceId,
    margins: { top: 45, bottom: 45, left: 45, right: 45 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [
      {
        id: `zone-${faceId}`,
        size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
        profile,
        depthMm: 4,
      },
    ],
  };
}

describe('Phase 0 Web Bugs (R3): columnCount removal, dim1 kind dispatch, and zero canvas leakage', () => {
  beforeEach(() => {
    useStudioStore.getState().loadDraft(createDefaultStudioDraft());
    useStudioStore.getState().setDisplayUnit('mm');
  });

  afterEach(() => {
    cleanup();
  });

  it('Bug 1: removes columnCount from presets, shorthand, conversion, and preview sample; StudioCommandGrid updates row.quantity exclusively', () => {
    const regularPreset = createPresetRow('col_regular_8', { rowId: 'col-p1', thicknessMm: 16 });
    const chamferPreset = createPresetRow('col_rect_chamfered', { rowId: 'col-p2', thicknessMm: 16 });
    const compositePreset = createPresetRow('col_composite_strips', { rowId: 'col-p3', thicknessMm: 16 });
    for (const r of [regularPreset, chamferPreset, compositePreset]) {
      expect('columnCount' in r.spec).toBe(false);
    }

    const parsedShorthand = parseShorthandRowInput('ستون 300*2400*3', 'mm');
    expect(parsedShorthand.ok).toBe(true);
    if (parsedShorthand.ok) {
      expect(parsedShorthand.row.kind).toBe('COLUMN');
      expect(parsedShorthand.row.quantity).toBe(3);
      expect('columnCount' in parsedShorthand.row.spec).toBe(false);
    }

    const convertedCol = convertStudioRowType(createPresetRow('door_plain', { rowId: 'door-conv' }), 'COLUMN', 16);
    expect(convertedCol.kind).toBe('COLUMN');
    expect('columnCount' in convertedCol.spec).toBe(false);

    const previewDraft = createPreviewSampleDraft();
    expect(previewDraft.draftVersion).toBe(2);
    for (const row of previewDraft.rows) {
      expect('columnCount' in row.spec).toBe(false);
    }

    // StudioCommandGrid quantity input updates row.quantity and compiles 3 * 4 = 12 stave pieces + 3 SUB_ASSEMBLY
    const colRow = createPresetRow('col_regular_4', { rowId: 'col-qty-grid', rowOrder: 0, thicknessMm: 16 });
    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([colRow]));
    });
    render(<StudioCommandGrid />);

    const qtyInput = document.querySelector<HTMLInputElement>('input[data-row-qty="col-qty-grid"]')!;
    expect(qtyInput).toBeTruthy();
    fireEvent.change(qtyInput, { target: { value: '3' } });

    const st = useStudioStore.getState();
    expect(st.draft.rows[0]!.quantity).toBe(3);
    expect('columnCount' in st.draft.rows[0]!.spec).toBe(false);

    const compiledRow = st.compiledPlan.rows[0]!;
    expect(compiledRow.dfmStatus).toBe('OK');
    const subBom = compiledRow.bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
    expect(subBom?.quantity).toBe(3);
    const staveBoms = compiledRow.bomItems.filter(b => b.partKey.startsWith('stave-'));
    expect(staveBoms).toHaveLength(4);
    expect(staveBoms.every(b => b.quantity === 3)).toBe(true);
  });

  it('Bug 2: StudioCommandGrid dim1/dim2 dispatches by columnSpec.kind without injecting diameterMm onto non-REGULAR columns', () => {
    const rectRow = createPresetRow('col_rect_chamfered', { rowId: 'col-rect', rowOrder: 0, thicknessMm: 16 });
    const compRow = createPresetRow('col_composite_strips', { rowId: 'col-comp', rowOrder: 1, thicknessMm: 16 });
    const polyRow: StudioRow = {
      studioRowId: 'col-poly',
      rowOrder: 2,
      label: 'ستون چندضلعی',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'CUSTOM_POLYGON',
          heightMm: 2400,
          thicknessMm: 16,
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
    };
    const regRow = createPresetRow('col_regular_4', { rowId: 'col-reg', rowOrder: 3, thicknessMm: 16 });

    act(() => {
      useStudioStore.getState().loadDraft(makeDraftWithRows([rectRow, compRow, polyRow, regRow]));
    });
    render(<StudioCommandGrid />);

    // 1) RECT_CHAMFERED: dim1 edits widthMm (320 -> 450), dim2 edits heightMm (2400 -> 2500), never injects diameterMm
    const rectWidthInput = screen.getByLabelText('عرض ردیف 1') as HTMLInputElement;
    fireEvent.change(rectWidthInput, { target: { value: '450' } });
    fireEvent.blur(rectWidthInput);
    const rectHeightInput = screen.getByLabelText('ارتفاع ردیف 1') as HTMLInputElement;
    fireEvent.change(rectHeightInput, { target: { value: '2500' } });
    fireEvent.blur(rectHeightInput);

    const rectSpecAfter = (useStudioStore.getState().draft.rows[0]!.spec as any).columnSpec;
    expect(rectSpecAfter.widthMm).toBe(450);
    expect(rectSpecAfter.heightMm).toBe(2500);
    expect('diameterMm' in rectSpecAfter).toBe(false);
    expect(useStudioStore.getState().compiledPlan.rows[0]!.dfmStatus).toBe('OK');

    // 2) COMPOSITE_STRIPS (strips total = 300*1 + 200*2 + 300*1 = 1000): editing dim1 to 1500 scales strip widths by 1.5x
    const compWidthInput = screen.getByLabelText('عرض ردیف 2') as HTMLInputElement;
    fireEvent.change(compWidthInput, { target: { value: '1500' } });
    fireEvent.blur(compWidthInput);
    const compHeightInput = screen.getByLabelText('ارتفاع ردیف 2') as HTMLInputElement;
    fireEvent.change(compHeightInput, { target: { value: '2600' } });
    fireEvent.blur(compHeightInput);

    const compSpecAfter = (useStudioStore.getState().draft.rows[1]!.spec as any).columnSpec;
    expect('diameterMm' in compSpecAfter).toBe(false);
    expect('widthMm' in compSpecAfter).toBe(false);
    expect('heightMm' in compSpecAfter).toBe(false); // CUSTOMER_CUTLIST strictObject forbids top-level heightMm
    expect(compSpecAfter.strips.map((s: any) => s.widthMm)).toEqual([450, 300, 450]);
    expect(compSpecAfter.strips.every((s: any) => s.heightMm === 2600)).toBe(true);
    expect(useStudioStore.getState().compiledPlan.rows[1]!.dfmStatus).toBe('OK');

    // 3) CUSTOM_POLYGON: editing dim1 from 300 to 600 scales vertices X by 2x without injecting diameterMm or widthMm
    const polyWidthInput = screen.getByLabelText('عرض ردیف 3') as HTMLInputElement;
    fireEvent.change(polyWidthInput, { target: { value: '600' } });
    fireEvent.blur(polyWidthInput);
    const polySpecAfter = (useStudioStore.getState().draft.rows[2]!.spec as any).columnSpec;
    expect('diameterMm' in polySpecAfter).toBe(false);
    expect('widthMm' in polySpecAfter).toBe(false);
    expect(polySpecAfter.vertices.map((v: any) => v.xMm)).toEqual([0, 600, 600, 0, 0]);
    expect(useStudioStore.getState().compiledPlan.rows[2]!.dfmStatus).toBe('OK');

    // 4) REGULAR: editing dim1 updates diameterMm cleanly
    const regDiamInput = screen.getByLabelText('قطر ردیف 4') as HTMLInputElement;
    fireEvent.change(regDiamInput, { target: { value: '420' } });
    fireEvent.blur(regDiamInput);
    const regSpecAfter = (useStudioStore.getState().draft.rows[3]!.spec as any).columnSpec;
    expect(regSpecAfter.diameterMm).toBe(420);
    expect(useStudioStore.getState().compiledPlan.rows[3]!.dfmStatus).toBe('OK');
  });

  it('Bug 3: resolveRowFaceCanvas, extractRawFaceCanvas, and Stage2DBlueprintSvg return null for F2 when only F1 has a canvas', () => {
    const f1Canvas = makeFaceCanvas('F1', 'SHAKER');
    const colWithOverrideOnlyOnF1: StudioRow = {
      studioRowId: 'col-leak-test',
      rowOrder: 0,
      label: 'ستون تست عدم نشت',
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 4,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 16,
        },
        faceOverrides: {
          'face-0': {
            faceId: 'F1',
            role: 'VISIBLE_FACADE',
            canvas: f1Canvas,
          },
        },
      },
    };

    // Direct store & blueprint helper checks
    expect(resolveRowFaceCanvas(colWithOverrideOnlyOnF1, 'face-0')?.faceId).toBe('F1');
    expect(resolveRowFaceCanvas(colWithOverrideOnlyOnF1, 'F1')?.faceId).toBe('F1');
    expect(resolveRowFaceCanvas(colWithOverrideOnlyOnF1, 'face-1')).toBeNull();
    expect(resolveRowFaceCanvas(colWithOverrideOnlyOnF1, 'F2')).toBeNull();
    // Even without faceId, never steal faceOverrides['face-0'] when columnSpec.faces is absent
    expect(resolveRowFaceCanvas(colWithOverrideOnlyOnF1)).toBeNull();

    expect(extractRawFaceCanvas(colWithOverrideOnlyOnF1, 'face-0')?.faceId).toBe('F1');
    expect(extractRawFaceCanvas(colWithOverrideOnlyOnF1, 'F1')?.faceId).toBe('F1');
    expect(extractRawFaceCanvas(colWithOverrideOnlyOnF1, 'face-1')).toBeNull();
    expect(extractRawFaceCanvas(colWithOverrideOnlyOnF1, 'F2')).toBeNull();
    expect(extractRawFaceCanvas(colWithOverrideOnlyOnF1, null)).toBeNull();

    // Also test columnSpec.faces = [F1] (without faceOverrides): F2 must still be null
    const colWithFacesArrayOnlyF1: StudioRow = {
      ...colWithOverrideOnlyOnF1,
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          sideCount: 4,
          diameterMm: 400,
          diameterType: 'INSCRIBED',
          heightMm: 2400,
          thicknessMm: 16,
          faces: [makeFaceCanvas('face-0', 'FLUTED')],
        },
      },
    };
    expect(resolveRowFaceCanvas(colWithFacesArrayOnlyF1, 'face-0')?.faceId).toBe('face-0');
    expect(resolveRowFaceCanvas(colWithFacesArrayOnlyF1, 'face-1')).toBeNull();
    expect(resolveRowFaceCanvas(colWithFacesArrayOnlyF1, 'F2')).toBeNull();
    expect(resolveRowFaceCanvas(colWithFacesArrayOnlyF1)?.faceId).toBe('face-0');

    expect(extractRawFaceCanvas(colWithFacesArrayOnlyF1, 'face-1')).toBeNull();
    expect(extractRawFaceCanvas(colWithFacesArrayOnlyF1, 'F2')).toBeNull();

    // Render Stage2DBlueprintSvg with compiledPlan: F1 shows SHAKER canvas, F2 renders NO canvas
    const draft = makeDraftWithRows([colWithOverrideOnlyOnF1]);
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-PHASE0-BUGS' });
    const compiledRow = plan.rows[0]!;

    const { rerender } = render(
      <Stage2DBlueprintSvg
        row={colWithOverrideOnlyOnF1}
        compiledRow={compiledRow}
        activeFaceId="F1"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId('blueprint-face-canvas')).toBeTruthy();
    expect(screen.getByTestId('zone-profile-SHAKER-zone-F1')).toBeTruthy();

    rerender(
      <Stage2DBlueprintSvg
        row={colWithOverrideOnlyOnF1}
        compiledRow={compiledRow}
        activeFaceId="F2"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.queryByTestId('blueprint-face-canvas')).toBeNull();
    expect(screen.queryByTestId('zone-profile-SHAKER-zone-F1')).toBeNull();

    rerender(
      <Stage2DBlueprintSvg
        row={colWithOverrideOnlyOnF1}
        compiledRow={compiledRow}
        activeFaceId="face-1"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.queryByTestId('blueprint-face-canvas')).toBeNull();
  });
});
