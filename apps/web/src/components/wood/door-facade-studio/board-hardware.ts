import {
  compileStudioDraftToOrderPlan, hardwareDrillingSchema, resolveCabinetCalcSettings,
  type CanonicalBomItem, type HardwareDrilling, type ParametricPart, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { assemblyOf } from './board-furniture';
import { resolveRowOptionTree } from './row-option-helpers';
import { isPartOrLayerLocked } from './studio-store';

export function hardwareParts(row: StudioRow, selectedId?: string): ParametricPart[] {
  if (!selectedId || row.kind !== 'PARAMETRIC_ASSEMBLY') return [];
  const parts = assemblyOf(row).parts;
  const selected = parts.find(p => p.partId === selectedId);
  if (!selected) return [];
  if (selected.semanticRole === 'DOOR') return [selected];
  const drawer = /^(.*-drawer-\d+)-(front|side-left|side-right|bottom|back|slides)$/.exec(selected.partId);
  if (!drawer) return [];
  const pair = ['left','right'].map(side => parts.find(p => p.partId === drawer[1] + '-side-' + side));
  return pair[0]?.semanticRole === 'DRAWER_SIDE_LEFT' && pair[1]?.semanticRole === 'DRAWER_SIDE_RIGHT'
    ? [pair[0],pair[1]] : [];
}

export function drillingDefaults(draft: StudioDraft, row: StudioRow, parts: ParametricPart[], item: CanonicalBomItem) {
  const calc = resolveCabinetCalcSettings(draft.workshopStandards, draft.projectSettings).drawersAndHardware;
  const minWeb = Number(row.spec.minRemainingWebMm ?? draft.workshopStandards?.minRemainingWebMm ?? 4);
  const raw = parts.length ? parts[0].metadata?.boardDrilling : row.spec.boardDrilling;
  const saved = hardwareDrillingSchema.safeParse(raw).data;
  const slide = parts.length === 2;
  const maxDepth = Math.max(0, item.thicknessMm - minWeb);
  let pattern: HardwareDrilling;
  if (slide) {
    pattern = saved?.kind === 'slide' ? saved : {
      kind: 'slide', side: 'left', edgeMm: 32, endMm: 37,
      pitchMm: 0, diameterMm: 3, depthMm: Math.min(8,maxDepth),
    };
  } else {
    const tree = parts.length ? undefined : resolveRowOptionTree(row, draft);
    const side = row.spec.hingeSide ?? tree?.['hardware.hingeSide']?.effectiveValue;
    const count = Number(row.spec.hingeCount ?? tree?.['hardware.hingeCount']?.effectiveValue);
    const index = Number(parts[0]?.partKey.match(/-door-(\d+)$/)?.[1] ?? 1);
    pattern = {
      kind: 'hinge', side: index % 2 ? 'left' : 'right', count: 2,
      diameterMm: calc.hingeCupDiameterMm, depthMm: Math.min(calc.hingeCupDepthMm, maxDepth),
      edgeMm: calc.hingeEdgeOffsetMm, endMm: calc.hingeTopBottomOffsetMm,
      ...(saved?.kind === 'hinge' ? saved : {}),
      ...(side === 'left' || side === 'right' || side === 'top' ? { side } : {}),
      ...(count >= 2 && count <= 8 ? { count } : {}),
    };
  }
  return { pattern, saved, minWeb, calc };
}

export function withHardware(draft: StudioDraft, row: StudioRow, selectedId: string | undefined,
    pattern: HardwareDrilling | null): StudioRow {
  const parts = hardwareParts(row, selectedId);
  if (row.locked || isPartOrLayerLocked(draft,row.studioRowId) || parts.some(p => p.locked || isPartOrLayerLocked(draft,row.studioRowId,p.partId)))
    throw Error('قطعه یا لایه قفل است.');
  let result: StudioRow;
  if (row.kind === 'FLAT_PANEL' && !selectedId && !row.spec.panelOutlineMm && pattern?.kind !== 'slide') {
    const spec = { ...row.spec };
    for (const key of ['hingeSide','hingeCount','hasHingeCup','hingeCupDepthMm','boardDrilling']) delete spec[key];
    if (pattern) Object.assign(spec, { boardDrilling: pattern, hingeCupDepthMm: pattern.depthMm });
    result = { ...row, spec, options: { ...row.options,
      'hardware.hingeSide': pattern ? { state: 'VALUE', value: pattern.side } : { state: 'EXPLICIT_ZERO' },
      'hardware.hingeCount': pattern ? { state: 'VALUE', value: pattern.count } : { state: 'EXPLICIT_ZERO' },
    } };
  } else {
    if (!parts.length || (pattern && (parts.length === 2) !== (pattern.kind === 'slide')))
      throw Error('درب یا کشو را انتخاب کنید.');
    const updated = assemblyOf(row).parts.map(p => {
      if (!parts.includes(p)) return p;
      const metadata = { ...p.metadata };
      if (p.semanticRole === 'DOOR') {
        delete metadata.roomProduct;
        delete metadata.roomMotion;
      }
      delete metadata.autoDrilling;
      if(draft.workshopStandards?.roomCalibration) metadata.manualDrilling=true;
      if (!pattern) delete metadata.boardDrilling;
      else metadata.boardDrilling = pattern.kind === 'slide'
        ? { ...pattern, side: p.semanticRole === 'DRAWER_SIDE_LEFT' ? 'left' : 'right' } : pattern;
      return { ...p, metadata };
    });
    result = { ...row, spec: { ...row.spec, parts: updated } };
  }
  if (pattern) {
    const plan = compileStudioDraftToOrderPlan({ ...draft, rows: [result] }, { orderId: draft.orderId ?? 'hardware' });
    const issue = plan.dfm.issues.find(i => i.severity === 'BLOCKED');
    if (issue) throw Error(issue.message);
    const items = plan.rows[0]?.bomItems ?? [];
    const expected = pattern.kind === 'slide' ? 2 : pattern.count;
    for (const key of parts.length ? parts.map(p => p.partKey) : ['panel']) {
      const item = items.find(p => p.partKey === key);
      if (item?.cncOps.filter(op => op.type === 'CIRCULAR_HOLE' && op.hardware === pattern.kind).length !== expected)
        throw Error('سوراخ‌ها در لیست ساخت ثبت نشدند. وضعیت قطعه را بررسی کنید.');
    }
  }
  return result;
}
