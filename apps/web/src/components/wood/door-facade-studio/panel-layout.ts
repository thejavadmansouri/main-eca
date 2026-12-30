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
      row.quantity !== 1 || canvas || shapeDocument || !boardOps(row) || cncOps ||
      typeof widthMm !== 'number' || typeof heightMm !== 'number' ||
      !(widthMm > 0 && heightMm > 0) || !Number.isFinite(widthMm + heightMm) ||
      !boardOriginMm || typeof boardOriginMm !== 'object' ||
      !('x' in boardOriginMm) || !('y' in boardOriginMm)) return null;
  if (row.spec.panelOutlineMm !== undefined && !validPanelOutline(row.spec.panelOutlineMm,widthMm,heightMm)) return null;
  const { x, y } = boardOriginMm;
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x + y) && Math.abs(x) < Number.MAX_SAFE_INTEGER && Math.abs(y) < Number.MAX_SAFE_INTEGER
    ? { x, y, widthMm, heightMm } : null;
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
