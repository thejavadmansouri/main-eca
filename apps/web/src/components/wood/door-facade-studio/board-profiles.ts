import {
  compileStudioDraftToOrderPlan, type ColumnChainSpecInput, type CurveArchSpec,
  type RectFilletedSpec, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { archGeometry } from './arch-profile';
import { shapePanel } from './panel-boolean';
import { panelAngle, panelBox, rotatedBox } from './panel-layout';
import { createRowId } from './shorthand-parser';
import { buildChordSagittaArc, createPresetRow } from './studio-presets';

export const profileNames = {
  arch: 'پنل قوسی', curve: 'هلال خمیده', box: 'ستون چهارلت',
  polygon: 'ستون چندضلعی', fillet: 'ستون گوشه‌گرد',
};
export type ProfileKind = keyof typeof profileNames;

export function profileDefaults(kind: ProfileKind) {
  return {
    kind, width: { arch: 900, curve: 900, box: 300, polygon: 600, fillet: 800 }[kind],
    height: kind === 'arch' ? 1200 : kind === 'curve' ? 900 : 2400,
    depth: kind === 'fillet' ? 400 : 300, radius: 100, sides: 8, rise: 220, concave: false,
  };
}

export function boardProfile(row: StudioRow) {
  if (row.hiddenInScene || row.hiddenPartKeys?.length) return false;
  if (row.kind === 'CURVE_ARCH') return !!(row.spec.curveArchSpec as CurveArchSpec | undefined)?.arc;
  if (row.kind !== 'COLUMN') return false;
  const kind = (row.spec.columnSpec as {kind?: string} | undefined)?.kind;
  return !!kind && ['STAVE_CHAIN', 'REGULAR', 'RECT_FILLETED', 'RECT_CHAMFERED', 'CUSTOM_POLYGON'].includes(kind);
}

export function createBoardProfile(form: ReturnType<typeof profileDefaults>, draft: StudioDraft) {
  const { kind, width, height, rise, sides, radius, depth, concave } = form;
  const { materialId, thicknessMm = 16 } = draft.projectDefaults;
  if (![width, height, rise, depth, radius].every(v => v > 0 && Number.isFinite(v)) ||
      Math.min(width, height) < 10) throw Error('ابعاد قطعه را بررسی کنید.');
  if (kind === 'curve' && rise > width / 2) throw Error('خیز هلال نباید از نصف دهانه بیشتر باشد.');
  if (kind === 'polygon' && (!Number.isInteger(sides) || sides < 3 || sides > 12))
    throw Error('تعداد ضلع باید عدد صحیح بین ۳ تا ۱۲ باشد.');
  if ((kind === 'box' || kind === 'polygon' || kind === 'fillet') &&
      Math.min(width, kind === 'polygon' ? width : depth) <= 2 * thicknessMm)
    throw Error('ابعاد ستون باید از دو برابر ضخامت ورق بیشتر باشد.');
  const label = profileNames[kind];
  const opts = { rowId: createRowId('board-profile'), thicknessMm };
  let row: StudioRow;
  if (kind === 'arch') {
    let left = 80;
    for (const item of draft.rows) {
      const box = panelBox(item);
      if (!box) continue;
      const extent = rotatedBox(box, panelAngle(item));
      left = Math.max(left, extent.x + extent.widthMm + 80);
    }
    // Fit the original circular arc directly to its bounds. Normalizing the axes
    // independently first would change the rise on non-square parts.
    const panel = shapePanel({
      nameFa: label, sourceTabTitle: label, normGeom: archGeometry(width, height, rise),
      widthMm: width, heightMm: height,
    }, { x: left + width / 2, y: 80 + height / 2 });
    if (!panel || !panelBox(panel)) throw Error('مسیر قوس معتبر نیست.');
    row = { ...panel, spec: { ...panel.spec, materialId, thicknessMm } };
  } else if (kind === 'curve') {
    const curveArchSpec: CurveArchSpec = {
      kind: concave ? 'CONCAVE_ARCH' : 'SINGLE_EDGE', heightMm: height,
      seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
      arc: buildChordSagittaArc({ chordMm: width, sagittaMm: rise, direction: concave ? 'CONCAVE' : 'CONVEX' }),
    };
    row = { studioRowId: opts.rowId, label: concave ? 'هلال مقعر' : 'هلال محدب',
      quantity: 1, kind: 'CURVE_ARCH', spec: { curveArchSpec } };
  } else if (kind === 'polygon') {
    row = createPresetRow('col_regular_8', opts);
    row.label = 'ستون ' + sides.toLocaleString('fa-IR') + ' ضلعی';
    row.spec = { materialId, columnSpec: { ...row.spec.columnSpec as object,
      diameterMm: width, sideCount: sides, heightMm: height } };
  } else if (kind === 'box') {
    row = createPresetRow('col_box_4stave', opts);
    const col = row.spec.columnSpec as ColumnChainSpecInput;
    row.spec = { materialId, columnSpec: { ...col, heightMm: height, outerWidthMm: width, outerDepthMm: depth,
      staves: col.staves.map((stave, i) => ({ ...stave, heightMm: height, widthMm: i % 2 ? depth : width })) } };
  } else {
    row = createPresetRow('col_rect_filleted_r100', opts);
    const col = row.spec.columnSpec as RectFilletedSpec;
    if (radius <= col.thicknessMm || radius * 2 >= width || radius >= depth)
      throw Error('شعاع باید از ضخامت بیشتر و از عمق و نصف عرض کمتر باشد.');
    row.label = label;
    row.spec.columnSpec = { ...col, heightMm: height, widthMm: width, depthMm: depth,
      corners: { ...col.corners, tl: { ...col.corners.tl, radiusMm: radius }, tr: { ...col.corners.tr, radiusMm: radius } } };
  }
  const plan = compileStudioDraftToOrderPlan({ ...draft, rows: [row] }, { orderId: draft.orderId ?? 'board-profile' });
  const issue = plan.dfm.issues.find(i => i.severity === 'BLOCKED');
  if (issue) throw Error(issue.message);
  return row;
}
