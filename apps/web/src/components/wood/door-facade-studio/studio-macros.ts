import type {
  FaceCanvas,
  StudioColumnFaceOverride,
  StudioColumnRowSpec,
  StudioFlatPanelSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';
import { createRowId, roundMm } from './shorthand-parser';
import type { StudioStoreState } from './studio-store';

export interface MacroExecutionResult {
  applied: boolean;
  messageFa: string;
}

const DEFAULT_REVEAL_MM = 3;

function cloneJson<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') {
    return val;
  }
  const serialized = JSON.stringify(val);
  if (serialized === undefined) {
    return val;
  }
  return JSON.parse(serialized) as T;
}

function mirrorHingeSide(hingeSide: unknown): 'left' | 'right' | 'top' | undefined {
  if (hingeSide === 'left' || hingeSide === 'L') return 'right';
  if (hingeSide === 'right' || hingeSide === 'R') return 'left';
  if (hingeSide === 'top' || hingeSide === 'T') return 'top';
  return undefined;
}

/**
 * Alt+M macro: splits a single FLAT_PANEL door into a symmetric left/right pair
 * subtracting the reveal gap (default 3mm) cleanly and leaving undoable in 1 step.
 */
export function applyMirrorSplitMacro(
  store: Pick<StudioStoreState, 'draft' | 'activeRowId' | 'runBatchCommand'>,
  rowId?: string,
  revealMm = DEFAULT_REVEAL_MM,
): MacroExecutionResult {
  const targetId = rowId ?? store.activeRowId;
  if (!targetId) {
    return { applied: false, messageFa: 'ابتدا یک ردیف درب را انتخاب کنید.' };
  }
  const sourceRow = store.draft.rows.find(r => r.studioRowId === targetId);
  if (!sourceRow || sourceRow.kind !== 'FLAT_PANEL') {
    return { applied: false, messageFa: 'ماکرو تقسیم زوج‌لنگه فقط برای پنل/درب تخت فعال است.' };
  }

  const sp = sourceRow.spec as StudioFlatPanelSpec;
  const fullWidth = typeof sp.widthMm === 'number' ? sp.widthMm : 0;
  const halfWidth = roundMm((fullWidth - revealMm) / 2);
  if (halfWidth <= 0) {
    return { applied: false, messageFa: 'عرض پنل برای تقسیم با درز ۳ میلی‌متری کافی نیست.' };
  }

  const baseLabel = sourceRow.label ?? sp.partName ?? 'درب';
  const origHinge =
    (sourceRow.options?.['hardware.hingeSide']?.state === 'VALUE'
      ? sourceRow.options['hardware.hingeSide'].value
      : undefined) ?? sp.hingeSide;
  const mirroredHinge = mirrorHingeSide(origHinge) ?? 'right';
  const primaryHinge: 'left' | 'right' | 'top' =
    origHinge === 'right' || origHinge === 'R'
      ? 'left'
      : origHinge === 'top' || origHinge === 'T'
        ? 'top'
        : 'left';

  store.runBatchCommand('ماکرو تقسیم قرینه با درز ۳mm', nextDraft => {
    const idx = nextDraft.rows.findIndex(r => r.studioRowId === targetId);
    if (idx < 0) return nextDraft;
    const row = nextDraft.rows[idx]!;
    const leftSpec: StudioFlatPanelSpec = {
      ...(cloneJson(row.spec) as StudioFlatPanelSpec),
      widthMm: halfWidth,
      partName: `${baseLabel} (چپ)`,
      hingeSide: primaryHinge,
    };
    const leftRow: StudioRow = {
      ...row,
      label: `${baseLabel} (چپ)`,
      spec: leftSpec as unknown as Record<string, unknown>,
      options: {
        ...(cloneJson(row.options) ?? {}),
        'hardware.hingeSide': { state: 'VALUE', value: primaryHinge },
      },
    };

    const rightSpec: StudioFlatPanelSpec = {
      ...(cloneJson(sourceRow.spec) as StudioFlatPanelSpec),
      widthMm: halfWidth,
      partName: `${baseLabel} (راست)`,
      hingeSide: mirroredHinge,
    };
    const rightRow: StudioRow = {
      ...cloneJson(sourceRow),
      studioRowId: createRowId('row'),
      label: `${baseLabel} (راست)`,
      spec: rightSpec as unknown as Record<string, unknown>,
      options: {
        ...(cloneJson(sourceRow.options) ?? {}),
        'hardware.hingeSide': { state: 'VALUE', value: mirroredHinge },
      },
    };

    const nextRows = [...nextDraft.rows];
    nextRows.splice(idx, 1, leftRow, rightRow);
    return { ...nextDraft, rows: nextRows };
  });

  return {
    applied: true,
    messageFa: `پنل به دو لنگه ${halfWidth} میلی‌متری با درز ${revealMm}mm تقسیم شد.`,
  };
}

/**
 * Splits a tall panel/door into N stacked drawer fronts with uniform reveal gaps (default 3mm).
 */
export function applyDrawerStackSplitterMacro(
  store: Pick<StudioStoreState, 'draft' | 'activeRowId' | 'runBatchCommand'>,
  drawerCount: number,
  rowId?: string,
  revealMm = DEFAULT_REVEAL_MM,
): MacroExecutionResult {
  const count = Math.max(2, Math.min(8, Math.round(drawerCount)));
  const targetId = rowId ?? store.activeRowId;
  if (!targetId) {
    return { applied: false, messageFa: 'ابتدا یک ردیف را انتخاب کنید.' };
  }
  const sourceRow = store.draft.rows.find(r => r.studioRowId === targetId);
  if (!sourceRow || sourceRow.kind !== 'FLAT_PANEL') {
    return { applied: false, messageFa: 'تقسیم کشوها فقط برای ردیف پنل تخت پشتیبانی می‌شود.' };
  }

  const sp = sourceRow.spec as StudioFlatPanelSpec;
  const totalHeight = typeof sp.heightMm === 'number' ? sp.heightMm : 0;
  const totalReveal = revealMm * (count - 1);
  const eachHeight = roundMm((totalHeight - totalReveal) / count);
  if (eachHeight <= 0) {
    return { applied: false, messageFa: 'ارتفاع پنل برای تقسیم به این تعداد کشو کافی نیست.' };
  }

  const baseLabel = sourceRow.label ?? sp.partName ?? 'پیشانی کشو';

  store.runBatchCommand(`تقسیم به ${count} کشو`, nextDraft => {
    const startIdx = nextDraft.rows.findIndex(r => r.studioRowId === targetId);
    if (startIdx < 0) return nextDraft;

    const generatedRows: StudioRow[] = [];
    for (let i = 0; i < count; i += 1) {
      const cloned = cloneJson(sourceRow);
      const drawerLabel = `${baseLabel} (کشو ${i + 1})`;
      generatedRows.push({
        ...cloned,
        studioRowId: i === 0 ? targetId : createRowId('row'),
        label: drawerLabel,
        spec: {
          ...(cloned.spec as StudioFlatPanelSpec),
          productCategory: 'DRAWER',
          partName: drawerLabel,
          heightMm: eachHeight,
        } as unknown as Record<string, unknown>,
      });
    }

    const nextRows = [...nextDraft.rows];
    nextRows.splice(startIdx, 1, ...generatedRows);
    return { ...nextDraft, rows: nextRows };
  });

  return {
    applied: true,
    messageFa: `${count} پیشانی کشو با ارتفاع ${eachHeight}mm و درز ${revealMm}mm ساخته شد.`,
  };
}

/**
 * Copies the active column face's FaceCanvas (and finish/cncOps if overridden) across all faces F1..FN
 * of the active COLUMN row in one undoable batch.
 */
export function applyCopyFaceToAllFacesMacro(
  store: Pick<
    StudioStoreState,
    'draft' | 'activeRowId' | 'activeFaceId' | 'compiledPlan' | 'runBatchCommand'
  >,
  rowId?: string,
  sourceFaceId?: string,
): MacroExecutionResult {
  const targetId = rowId ?? store.activeRowId;
  if (!targetId) {
    return { applied: false, messageFa: 'ابتدا یک ستون چندوجهی را انتخاب کنید.' };
  }
  const sourceRow = store.draft.rows.find(r => r.studioRowId === targetId);
  if (!sourceRow || sourceRow.kind !== 'COLUMN') {
    return { applied: false, messageFa: 'کپی وجه روی همه وجوه فقط برای ستون‌های چندوجهی است.' };
  }

  const compiled = store.compiledPlan.rows.find(r => r.studioRowId === targetId);
  const resolvedFaces = compiled?.resolvedFaceCanvases ?? [];
  const edgeFaceIds = (compiled?.columnGeometries[0]?.edges ?? []).map(
    (e, idx) => e.faceId ?? `F${idx + 1}`,
  );
  const allFaceIds =
    edgeFaceIds.length > 0
      ? edgeFaceIds
      : resolvedFaces.map(f => f.faceId).filter((id): id is string => Boolean(id));
  if (allFaceIds.length < 2) {
    return { applied: false, messageFa: 'تعداد وجوه قابل کپی در این ستون کافی نیست.' };
  }

  const srcKey = sourceFaceId ?? store.activeFaceId ?? allFaceIds[0] ?? 'F1';
  const sp = sourceRow.spec as StudioColumnRowSpec;
  const existingOverrides = sp.faceOverrides ?? {};
  const sourceCompiled = resolvedFaces.find(f => f.faceId === srcKey) ?? resolvedFaces[0];
  const sourceCanvas: FaceCanvas | undefined = cloneJson(
    existingOverrides[srcKey]?.canvas ??
      (sourceCompiled
        ? ({
            faceId: srcKey,
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: sourceCompiled.zones.map(z => ({
              id: z.id,
              size: { unit: 'FLEX' as const, weight: 1 },
              profile: z.profile,
              lockMode: z.lockMode,
              ...(typeof z.depthMm === 'number' ? { depthMm: z.depthMm } : {}),
            })),
          } as FaceCanvas)
        : undefined),
  );
  if (!sourceCanvas) {
    return { applied: false, messageFa: 'وجه مبدا دارای طرح بوم برای کپی نیست.' };
  }

  store.runBatchCommand(`کپی طرح وجه ${srcKey} به همه وجوه`, nextDraft => {
    const nextRows = nextDraft.rows.map(row => {
      if (row.studioRowId !== targetId) return row;
      const colSpec = cloneJson(row.spec) as StudioColumnRowSpec;
      const nextOverrides: Record<string, StudioColumnFaceOverride> = {
        ...(colSpec.faceOverrides ?? {}),
      };
      const sourceOv = existingOverrides[srcKey];
      for (const fid of allFaceIds) {
        nextOverrides[fid] = {
          ...(nextOverrides[fid] ?? {}),
          faceId: fid,
          canvas: cloneJson({ ...sourceCanvas, faceId: fid }),
          ...(sourceOv?.finish ? { finish: sourceOv.finish } : {}),
          ...(sourceOv?.materialId ? { materialId: sourceOv.materialId } : {}),
          ...(sourceOv?.materialType ? { materialType: sourceOv.materialType } : {}),
          ...(sourceOv?.grainDirection ? { grainDirection: sourceOv.grainDirection } : {}),
          ...(sourceOv?.cncOps ? { cncOps: cloneJson(sourceOv.cncOps) } : {}),
        };
      }
      return {
        ...row,
        spec: {
          ...colSpec,
          faceOverrides: nextOverrides,
        } as unknown as Record<string, unknown>,
      };
    });
    return { ...nextDraft, rows: nextRows };
  });

  return {
    applied: true,
    messageFa: `طرح و مشخصات وجه ${srcKey} به ${allFaceIds.length} وجه کپی شد.`,
  };
}
