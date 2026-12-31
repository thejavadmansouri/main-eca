import clipping, { type Pair, type Polygon } from 'polygon-clipping';
import { boardMateSchema, boardPanelRole, evalPolyarcSegment, scalePolyarcToBox, validPanelOutline, type StudioRow, type StudioDraft } from '@warehouse-os/wood-engine';
import { centerOf, panelAngle, turnPoint, type Point, panelBox, panelSpec, makePanel, type PanelBox } from './panel-layout';
import { boardOps, buildSurface, chordErrorMm, outline, type PanelOperation } from './panel-operations';
import { createRowId } from './shorthand-parser';
import { mountFor } from './board-assembly';
import type { ShapeClipboardItem } from './shape-studio/shape-studio-store';

export const modes = {
  union: 'ادغام', intersection: 'اشتراک', difference: 'A − B', reverse: 'B − A',
  xor: 'حذف اشتراک', pocket: 'حفره با عمق',
};
export type CombineMode = keyof typeof modes;
type XY = { xMm: number; yMm: number };
const mm = (n: number) => Math.round(n * 1000) / 1000;
export function panelBoundary(row: StudioRow, box: PanelBox): XY[] {
  return (row.spec.panelOutlineMm as XY[] | undefined) ?? [
    {xMm:0, yMm:0}, {xMm:box.widthMm, yMm:0},
    {xMm:box.widthMm, yMm:box.heightMm}, {xMm:0, yMm:box.heightMm},
  ];
}

export function panelRegion(row: StudioRow, box = panelBox(row)!): Polygon {
  // World geometry is Y-up. The canvas is Y-down.
  const sx = box.widthMm / Number(row.spec.widthMm), sy = box.heightMm / Number(row.spec.heightMm);
  const project = (p: XY): Pair => [mm(box.x+p.xMm*sx), mm(-box.y-box.heightMm+p.yMm*sy)];
  return [panelBoundary(row,box).map(project),
    ...(boardOps(row) ?? []).filter(o => o.through && o.kind !== 'pad').map(o => outline(o).map(project))];
}

function rotateRegion(region: Polygon, center: Point, angle: number): Polygon {
  if (!angle) return region;
  return region.map(loop => loop.map(([x,y]): Pair => {
    const p = turnPoint({x,y:-y}, center, angle);
    return [mm(p.x),mm(-p.y)];
  }));
}

export function boardRegion(row: StudioRow, box = panelBox(row)!, angle = panelAngle(row)) {
  return rotateRegion(panelRegion(row, box), centerOf(box), angle);
}

export function regionPath(region: Polygon) {
  return region.map(loop => loop.map(([x,y],i) => (i ? 'L' : 'M') + x + ' ' + (-y)).join(' ')+'Z').join(' ');
}

function bounds(path: Pair[]) {
  const xs = path.map(p=>p[0]), ys = path.map(p=>p[1]);
  const x = Math.min(...xs) + 0, y = -Math.max(...ys) + 0;
  return { x, y, widthMm:mm(Math.max(...xs)-x), heightMm:mm(-y-Math.min(...ys)) };
}

function openRing(path: Pair[]) {
  const points = path.map(([x,y]):Pair => [mm(x),mm(y)]);
  return points.filter((p,i) => {
    const next = points[(i+1)%points.length]!;
    return p[0] !== next[0] || p[1] !== next[1];
  });
}

function toCut(path: Pair[], b: PanelBox, depth: number, through: boolean): PanelOperation {
  const box = bounds(path);
  const profile = path.map(([x,y]) => ({
    xMm: (x-box.x)/box.widthMm, yMm: (y+box.y+box.heightMm)/box.heightMm,
  }));
  return { id:createRowId('profile'), kind:'pocket', x:mm(box.x-b.x),
    y:mm(b.y+b.heightMm-box.y-box.heightMm), dx:box.widthMm, dy:box.heightMm,
    profile, depth, through, width:1, rise:0 };
}

export function fitsPanel(loop: XY[], features: PanelOperation[]) {
  const outer = loop.map((p):Pair => [p.xMm,p.yMm]);
  for (const op of features) {
    const cut = outline(op).map((p):Pair => [p.xMm,p.yMm]);
    if (!cut.length || clipping.difference([cut],[outer]).length) return false;
    // No contact with a concave wall, including collinear edges.
    const inset = clipping.difference([outer],[cut]);
    if (inset.length !== 1 || inset[0]!.length !== 2) return false;
  }
  return true;
}

function makeResult(base: StudioRow, region: Polygon, thickness: number, keepId: boolean): StudioRow {
  const ring = openRing(region[0]!);
  const b = bounds(ring);
  const local = ring.map(([x,y]) => ({ xMm:mm(x-b.x), yMm:mm(y+b.y+b.heightMm) }));
  if (b.widthMm < 1 || b.heightMm < 1 || !validPanelOutline(local,b.widthMm,b.heightMm))
    throw Error('مرز قطعه معتبر نیست.');
  const spec = { ...base.spec, ...panelSpec(b) } as StudioRow['spec'];
  delete spec.boardOps;
  delete spec.surface;
  delete spec.panelOutlineMm;
  const rectangle = local.length === 4 && local.every(p =>
    (p.xMm === 0 || p.xMm === b.widthMm) && (p.yMm === 0 || p.yMm === b.heightMm));
  if (!rectangle) spec.panelOutlineMm = local;
  if (region.length > 1) {
    const cuts = region.slice(1).map(path => toCut(openRing(path),b,Math.min(6,thickness/2),true));
    const result = buildSurface(cuts,b.widthMm,b.heightMm,thickness);
    if (!result.spec || !fitsPanel(local,cuts)) throw Error(result.error || 'مرز داخلی معتبر نیست.');
    Object.assign(spec,result.spec);
  }
  return { ...base, spec, studioRowId: keepId ? base.studioRowId : createRowId('panel') };
}

export type CombineResult = { rows: StudioRow[]; error?: string };
export function combinePanels(draft: StudioDraft, a: StudioRow, b: StudioRow, mode: CombineMode,
  offset = {x:0,y:0}, depth = 6, angleB = panelAngle(b)): CombineResult {
  const fail = (error: string) => ({ rows: [], error });
  if (a.spec.boardDrilling || b.spec.boardDrilling) return fail('برای ترکیب ابتدا سوراخ‌های یراق را بردارید.');
  if (a.spec.boardMate || b.spec.boardMate || draft.rows.some(r => {
    if (r.boardSupport?.rowId===a.studioRowId || r.boardSupport?.rowId===b.studioRowId) return true;
    if (!r.spec.boardMate) return false;
    const host = boardMateSchema.safeParse(r.spec.boardMate).data?.hostId;
    return host === a.studioRowId || host === b.studioRowId;
  }))
    return fail('برای ترکیب ابتدا اتصال قطعات را جدا کنید.');
  if (a.spec.boardMount || b.spec.boardMount || mountFor(draft.rows,a.studioRowId) || mountFor(draft.rows,b.studioRowId))
    return fail('ابتدا مونتاژ طبقه را باز کنید.');
  if (mode === 'union' && boardPanelRole(a.spec) !== boardPanelRole(b.spec))
    return fail('برای قطعات با نقش متفاوت از مونتاژ استفاده کنید.');
  const first = panelBox(a), second = panelBox(b);
  if (!first || !second || a === b) return fail('دو قطعهٔ جدا انتخاب کنید.');
  if (a.quantity !== 1 || b.quantity !== 1) return fail('برای ترکیب، تعداد هر قطعه را به یک تغییر دهید.');
  const defaults = draft.projectDefaults;
  const thickness = Number(a.spec.thicknessMm ?? defaults.thicknessMm ?? 16);
  if (mode !== 'pocket' && (thickness !== Number(b.spec.thicknessMm ?? defaults.thicknessMm ?? 16) ||
      (mode === 'union' && (a.spec.materialType ?? defaults.materialType) !== (b.spec.materialType ?? defaults.materialType)) ||
      (a.spec.materialId ?? defaults.materialId) !== (b.spec.materialId ?? defaults.materialId)))
    return fail('جنس و ضخامت قطعه‌ها باید یکسان باشد.');
  if ([a,b].some(r => boardOps(r)?.some(o => o.kind === 'pad' || !o.through)))
    return fail('ترکیب فقط برای قطعهٔ تخت یا دارای برش کامل است.');
  if (![angleB,offset.x,offset.y].every(Number.isFinite)) return fail('زاویه یا موقعیت معتبر نیست.');
  const moved = {...second, x:second.x+offset.x, y:second.y+offset.y};
  const reverse = mode === 'reverse';
  const frame = reverse ? angleB : panelAngle(a);
  const origin = centerOf(reverse ? moved : first);
  // Clip in the retained part's axes. A rotated blank should not grow a second trim.
  function inFrame(row: StudioRow, box: PanelBox, angle: number) {
    const c = centerOf(box);
    const mapped = turnPoint(c, origin, -frame);
    return boardRegion(row, {...box,x:box.x+(mapped.x-c.x), y:box.y+(mapped.y-c.y)},angle-frame);
  }
  const left = inFrame(a,first,panelAngle(a)), right = inFrame(b,moved,angleB);
  try {
    const overlap = clipping.intersection(left,right);
    if (!overlap.length && mode !== 'union') return fail('قطعه‌ها هم‌پوشانی ندارند.');
    if (mode === 'pocket') {
      if (!Number.isFinite(depth) || depth <= 0 || depth >= thickness) return fail('عمق باید مثبت و کمتر از ضخامت باشد.');
      if (right.length !== 1 || clipping.difference(right,left).length)
        return fail('برای حفره، شکل B باید داخل A باشد.');
      const op = toCut(right[0]!, first, depth, false);
      if (!fitsPanel(panelBoundary(a,first),[op])) return fail('حفره به لبه رسیده است.');
      const result = buildSurface([...(boardOps(a) ?? []), op], first.widthMm, first.heightMm, thickness,
        Number(a.spec.minRemainingWebMm ?? draft.workshopStandards?.minRemainingWebMm ?? 4));
      if (!result.spec) return fail(result.error!);
      return { rows: [{ ...a, spec: { ...a.spec, ...result.spec } }] };
    }
    const polygons = mode === 'intersection' ? overlap : mode === 'reverse' ? clipping.difference(right,left)
      : mode === 'difference' ? clipping.difference(left,right) : mode === 'xor' ? clipping.xor(left,right)
        : clipping.union(left,right);
    if (!polygons.length) return fail('نتیجه خالی است.');
    if (mode === 'union' && polygons.length !== 1) return fail('برای ادغام، قطعه‌ها را به هم برسانید.');
    const base = mode === 'reverse' ? b : a;
    return { rows: polygons.map((p,i) => {
      const row = makeResult(base,p,thickness,i===0);
      const box = panelBox(row)!;
      const c = turnPoint(centerOf(box),origin,frame);
      row.spec.boardOriginMm = {x:mm(c.x-box.widthMm/2), y:mm(c.y-box.heightMm/2)};
      row.spec.boardRotationDeg = frame;
      return row;
    }) };
  } catch {
    return fail('این مرز قابل ساخت نیست. موقعیت یا اندازه را تغییر دهید.');
  }
}

// Sketch points are in board space, including when the selected host is rotated.
export function sketchPanel(points: Point[], label: string, stock?: StudioRow) {
  if (points.length < 3 || points.length > 2048) return null;
  const ring = points.map(({x,y}):Pair => [mm(x),mm(-y)]);
  try {
    const panel = makeResult(makePanel(bounds(ring)),[ring],16,true);
    if (stock?.spec.thicknessMm != null) panel.spec.thicknessMm = stock.spec.thicknessMm;
    if (stock?.spec.materialId != null) panel.spec.materialId = stock.spec.materialId;
    panel.label = label;
    return panel;
  } catch { return null; }
}

// Sample each arc at its own radius. Preserve the user’s closed profile, never its bounding box.
export function shapePanel(clip: ShapeClipboardItem, center: {x:number;y:number}, stock?: StudioRow): StudioRow | null {
  if (!clip.normGeom.closed || clip.widthMm < 10 || clip.heightMm < 10) return null;
  try {
    const g = scalePolyarcToBox(clip.normGeom,clip.widthMm,clip.heightMm);
    const ring: Pair[] = [];
    for (const [i, a] of g.nodes.entries()) {
      const b = g.nodes[(i+1)%g.nodes.length]!;
      const arc = evalPolyarcSegment(a,b,g.segments[i]?.bulge ?? 0);
      if (!arc.center || !arc.isArc) { ring.push([a.xMm,a.yMm]); continue; }
      const step = 2*Math.acos(Math.max(-1,1-(chordErrorMm-0.001)/arc.radiusMm));
      const count = Math.max(2,Math.ceil(Math.abs(arc.sweepRad)/step));
      if (!Number.isFinite(count) || ring.length+count > 2048) return null;
      for (let k=0; k<count; k++) {
        const t = arc.startAngle + k*arc.sweepRad/count;
        ring.push([arc.center.xMm+arc.radiusMm*Math.cos(t),arc.center.yMm+arc.radiusMm*Math.sin(t)]);
      }
    }
    const b = bounds(ring);
    const scaled = ring.map(([x,y]):Pair => [center.x + ((x-b.x)/b.widthMm-0.5)*clip.widthMm,
      -center.y + ((y+b.y)/b.heightMm+0.5)*clip.heightMm]);
    const panel = makeResult(makePanel(b),[scaled],16,true);
    if (stock) panel.spec.boardRotationDeg = panelAngle(stock);
    if (stock?.spec.thicknessMm != null) panel.spec.thicknessMm = stock.spec.thicknessMm;
    if (stock?.spec.materialId != null) panel.spec.materialId = stock.spec.materialId;
    panel.label = clip.nameFa;
    return panel;
  } catch { return null; }
}
