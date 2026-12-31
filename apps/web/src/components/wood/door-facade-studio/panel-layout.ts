import { duplicateStudioRow, validPanelOutline, type StudioDraft, type StudioRow } from '@warehouse-os/wood-engine';
import { boardOps } from './panel-operations';
import { createRowId } from './shorthand-parser';

export type Point = { x: number; y: number };
export type PanelBox = Point & { widthMm: number; heightMm: number };

export function corners(a: Point, b: Point): PanelBox {
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    widthMm: Math.abs(a.x - b.x), heightMm: Math.abs(a.y - b.y),
  };
}

// Placement on the drawing board is distinct from production placement on a sheet.
// Keep it with this panel's editable spec so history and draft storage preserve it.
export function panelSpec({ x, y, widthMm, heightMm }: PanelBox) {
  return { boardOriginMm: { x, y }, widthMm, heightMm };
}

export function panelBox(row: StudioRow): PanelBox | null {
  const { widthMm, heightMm, boardOriginMm, canvas, shapeDocument, cncOps } = row.spec;
  if (row.kind !== 'FLAT_PANEL' || row.hiddenInScene || row.hiddenPartKeys?.length ||
      !Number.isSafeInteger(row.quantity) || row.quantity < 1 || canvas || shapeDocument || !boardOps(row) || cncOps ||
      typeof widthMm !== 'number' || typeof heightMm !== 'number' ||
      !(widthMm > 0 && heightMm > 0) || !Number.isFinite(widthMm + heightMm) ||
      !boardOriginMm || typeof boardOriginMm !== 'object' ||
      !('x' in boardOriginMm) || !('y' in boardOriginMm)) return null;
  if (row.spec.panelOutlineMm !== undefined && !validPanelOutline(row.spec.panelOutlineMm,widthMm,heightMm)) return null;
  const { x, y } = boardOriginMm;
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x + y) && Math.abs(x) < Number.MAX_SAFE_INTEGER && Math.abs(y) < Number.MAX_SAFE_INTEGER
    ? { x, y, widthMm, heightMm } : null;
}

// Quick-entry rows have production dimensions but no drawing position. Only
// assign a position to a preview copy, then commit it with the assembly.
export function withBoardOrigin(row: StudioRow, x = 0): StudioRow {
  if (row.kind !== 'FLAT_PANEL' || row.spec.boardOriginMm !== undefined) return row;
  return {...row,spec:{...row.spec,boardOriginMm:{x,y:0}}};
}

export function nextBoardX(rows: StudioRow[]) {
  return rows.reduce((right,row) => {
    const box = panelBox(row);
    return box ? Math.max(right, box.x + box.widthMm + 60) : right;
  },0);
}

export function makePanel(box: PanelBox): StudioRow {
  return {
    studioRowId: createRowId('panel'), kind: 'FLAT_PANEL', quantity: 1,
    spec: { productCategory: 'PANEL', ...panelSpec(box) },
  };
}

export function pasteRow(draft: StudioDraft, source: StudioRow): StudioRow {
  // Delegate assembly IDs and instance references to the same engine as Duplicate.
  const copy = duplicateStudioRow({ ...draft, rows: [source] }, source.studioRowId, createRowId('row')).rows[1]!;
  const box = panelBox(copy);
  if (box) {
    const occupied = new Set(draft.rows.map(panelBox).map(p => p && p.x + ',' + p.y));
    while (occupied.has(box.x + ',' + box.y)) {
      box.x += 40;
      box.y += 40;
    }
    Object.assign(copy.spec, panelSpec(box));
  }
  return copy;
}

// Board angles are clockwise in SVG space. Part dimensions and machining remain local.
export function wrapDegrees(deg: number) {
  return Math.round(((deg % 360 + 360) % 360) * 1000) % 360000 / 1000;
}

export function panelAngle(row: StudioRow) {
  const value = row.spec.boardRotationDeg;
  return typeof value === 'number' && Number.isFinite(value) ? wrapDegrees(value) : 0;
}

export function centerOf(box: PanelBox) {
  return { x: box.x + box.widthMm / 2, y: box.y + box.heightMm / 2 };
}

export function turnPoint(p: Point, center: Point, deg: number): Point {
  if (!deg) return p;
  const radians = deg * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  const dx = p.x - center.x, dy = p.y - center.y;
  return { x: center.x + dx*c - dy*s, y: center.y + dx*s + dy*c };
}

export function rotatedBox(box: PanelBox, angle: number): PanelBox {
  const {x,y} = centerOf(box);
  const rad = angle * Math.PI / 180;
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  const widthMm = box.widthMm*c + box.heightMm*s;
  const heightMm = box.heightMm*c + box.widthMm*s;
  return { x:x-widthMm/2, y:y-heightMm/2, widthMm, heightMm };
}

// Resize in the original axes, then keep the opposite corner fixed in board space.
export function resizeRotated(box: PanelBox, anchor: Point, delta: Point, angle: number) {
  const local = turnPoint(delta, {x:0,y:0}, -angle);
  const next = corners(anchor, {
    x:2*box.x+box.widthMm-anchor.x+Math.round(local.x/10)*10,
    y:2*box.y+box.heightMm-anchor.y+Math.round(local.y/10)*10,
  });
  const c = centerOf(next);
  const moved = turnPoint(c, centerOf(box), angle);
  return {...next, x:next.x + (moved.x-c.x), y:next.y + (moved.y-c.y)};
}
