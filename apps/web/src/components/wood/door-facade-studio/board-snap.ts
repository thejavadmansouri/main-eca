import {
  boardMateSchema, boardMateSize, resolveBoardMounts, compileStudioDraftToOrderPlan,
  type BoardMate, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { panelAngle, panelBox, rotatedBox, type PanelBox } from './panel-layout';
import { isPartOrLayerLocked } from './studio-store';
import { mountFor } from './board-assembly';

export type SnapGuide = { x1:number; y1:number; x2:number; y2:number };
type Snap = {
  box: PanelBox; guide: SnapGuide; face: BoardMate['face']; hostId: string;
  distance: number; overlap: number;
};

// Only snap real parallel edges, never the empty corners of an oblique bounding box.
export function snapPanel(rows: StudioRow[], id: string, raw: PanelBox, radius: number) {
  const source = rows.find(r => r.studioRowId === id);
  if (!source || !boardMateSize(source) || panelAngle(source) % 90) return;
  const moving = rotatedBox(raw, panelAngle(source));
  let best: Snap | undefined;
  for (const row of rows) {
    const hostId = row.studioRowId;
    if (hostId === id || !boardMateSize(row) || panelAngle(row) % 90) continue;
    const box = panelBox(row);
    if (!box) continue;
    const target = rotatedBox(box, panelAngle(row));
    const x1 = Math.max(moving.x, target.x);
    const x2 = Math.min(moving.x + moving.widthMm, target.x + target.widthMm);
    const y1 = Math.max(moving.y, target.y);
    const y2 = Math.min(moving.y + moving.heightMm, target.y + target.heightMm);
    const consider = (face: Snap['face'], edge: number, from: number, vertical: boolean) => {
      const distance = Math.abs(edge - from);
      const overlap = vertical ? y2-y1 : x2-x1;
      if (distance > radius || overlap <= 0) return;
      if (best && (distance > best.distance || (distance === best.distance &&
        (overlap < best.overlap || (overlap === best.overlap && hostId >= best.hostId))))) return;
      const delta = edge - from;
      best = { face, distance, hostId, overlap,
        box: vertical ? { ...raw, x: raw.x + delta } : { ...raw, y: raw.y + delta },
        guide: vertical ? { x1: edge, x2: edge, y1,y2 } : { x1,x2, y1: edge, y2: edge },
      };
    };
    consider('RIGHT', target.x + target.widthMm, moving.x, true);
    consider('LEFT', target.x, moving.x + moving.widthMm, true);
    consider('TOP', target.y, moving.y + moving.heightMm, false);
    consider('BOTTOM', target.y + target.heightMm, moving.y, false);
  }
  return best;
}

export function prepareMate(draft: StudioDraft, id: string, change: BoardMate | null) {
  const source = draft.rows.find(r => r.studioRowId === id);
  if (!source || isPartOrLayerLocked(draft,id)) throw Error('قطعه قفل است یا در دسترس نیست.');
  const row = { ...source, spec: { ...source.spec } };
  if (change) {
    if (mountFor(draft.rows,id)) throw Error('این قطعه در مونتاژ طبقه است.');
    const parsed = boardMateSchema.safeParse(change);
    if (!parsed.success) throw Error('پایه، فاصله و جابه‌جایی‌ها را بررسی کنید.');
    const previous = boardMateSchema.safeParse(row.spec.boardMate).data;
    if (previous?.face!==parsed.data.face || previous.hostId!==parsed.data.hostId) {
      delete row.spec.boardWidthAnchor;
      delete row.spec.boardHeightAnchor;
    }
    row.spec.boardMate = parsed.data;
  } else delete row.spec.boardMate;
  const rows = draft.rows.map(r => r === source ? row : r);
  const { mates } = resolveBoardMounts(rows, draft.projectDefaults.thicknessMm);
  const group = mates.boxes.get(id)?.parentAssemblyId;
  const boxes = Array.from(mates.boxes.values()).filter(b => b.parentAssemblyId === group);
  const conflicts = mates.collisions.filter(c => mates.boxes.get(c.a)?.parentAssemblyId === group);
  let error = change ? mates.errors.get(id) ?? conflicts[0]?.message : undefined;
  if (!error && change && rows.some(r=>r.boardSupport)) {
    const plan=compileStudioDraftToOrderPlan({...draft,rows},{orderId:draft.orderId ?? 'board'});
    error=plan.dfm.issues.find(i=>i.anchor.field==='boardSupport')?.message;
  }
  return { row, boxes, conflicts, error };
}
