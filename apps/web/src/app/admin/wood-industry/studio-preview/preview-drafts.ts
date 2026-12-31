import type { StudioDraft } from '@warehouse-os/wood-engine';
import {
  createKardoWorkshopStandards,
  createPresetRow,
} from '@/components/wood/door-facade-studio/studio-presets';
import { createNewFreeEntryProjectId } from '@/lib/studio-free-entry-api';

export function createPreviewSampleDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'STUDIO-PREVIEW-1',
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'mdf_raw_18',
      materialType: 'ام‌دی‌اف خام ۱۸ میل',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 0 },
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
      options: {
        'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
        'allowance.pressOversizePerSideMm': { state: 'VALUE', value: 10 },
      },
    },
    rows: [
      createPresetRow('col_customer_6stave', {
        rowId: 'preview-col-6stave',
        rowOrder: 0,
        thicknessMm: 16,
      }),
      createPresetRow('col_rect_filleted_r100', {
        rowId: 'preview-col-fillet',
        rowOrder: 1,
        thicknessMm: 18,
      }),
      createPresetRow('door_shaker', {
        rowId: 'preview-door-1',
        rowOrder: 2,
        thicknessMm: 18,
      }),
      createPresetRow('hood_canopy_convex', {
        rowId: 'preview-curve-1',
        rowOrder: 3,
        thicknessMm: 18,
      }),
    ],
  };
}

export function createEmptyFreeEntryDraft(
  projectId = createNewFreeEntryProjectId(),
  projectTitle = 'پروژه جدید',
): StudioDraft {
  return {
    draftVersion: 2,
    orderId: projectId,
    projectTitle,
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      thicknessMm: 16,
      pressOversizePerSideMm: { state: 'INHERITED' },
      cncTrimOversizePerSideMm: { state: 'INHERITED' },
      edgeBandsMm: { state: 'INHERITED' },
    },
    rows: [],
  };
}
