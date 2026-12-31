import {
  boardContact, boardMateAxes, boardMateSchema, boardMateSize, boardPanelRole, boardPanelRoles, resolveBoardMounts, shelfMateFace,
  type BoardMateBox, type SolvedParametricPart, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { mountFor } from './board-assembly';
import { nextBoardX, panelBox, panelAngle, withBoardOrigin } from './panel-layout';
import { boardOps } from './panel-operations';
import { isPartOrLayerLocked, type StudioPartRef } from './studio-store';
import type { PairContext } from './pair-relation-helpers';

const mateOf = (r:StudioRow) => r.spec.boardMate ? boardMateSchema.safeParse(r.spec.boardMate).data : undefined;

export function boardRef(row: StudioRow): StudioPartRef {
  const role = boardPanelRole(row.spec);
  return { rowId: row.studioRowId, partId: row.studioRowId, partKey: 'panel', faceId: null,
    kind: 'STANDALONE_ROW', labelFa: row.label || (role ? boardPanelRoles[role].labelFa : 'پنل') };
}

function solvedBox(part: SolvedParametricPart, parentAssemblyId: string): BoardMateBox {
  const { xMm:x, yMm:y, zMm:z } = part.localTransformMm;
  const { widthMm, heightMm, depthMm } = part.worldBoxDimsMm;
  return {id:part.partId, parentAssemblyId, positionMm:{x,y,z}, size:{x:widthMm,y:heightMm,z:depthMm}};
}

export function pairContact(draft: StudioDraft, ctx: PairContext) {
  if (ctx.category === 'PARAMETRIC_PAIR') {
    const { partA:a, partB:b, row } = ctx;
    const wall = [a,b].find(p => p.semanticRole === 'SIDE_LEFT' || p.semanticRole === 'SIDE_RIGHT');
    const shelf = [a,b].find(p => p.semanticRole === 'SHELF' || p.semanticRole === 'FLOATING_SHELF');
    if (!wall || !shelf || wall.orientation !== 'VERTICAL_SIDE' || shelf.orientation !== 'HORIZONTAL_BOARD') return;
    const s = solvedBox(shelf,row.studioRowId), w = solvedBox(wall,row.studioRowId);
    const horizontal = boardContact(s,w,'x');
    const vertical = boardContact(s,w,'y');
    const upward = vertical && (!horizontal || vertical.insertionMm < horizontal.insertionMm);
    return { source: (upward ? wall : shelf) === a ? 'A' : 'B',
      contact: upward ? vertical : horizontal, wallFirst: !!upward };
  }
  if (ctx.category !== 'STANDALONE_ROW_PAIR') return;
  const {rowA:a,rowB:b} = ctx;
  const shelf = [a,b].find(r => boardPanelRole(r.spec) === 'SHELF');
  const wall = [a,b].find(r => ['SIDE_LEFT','SIDE_RIGHT'].includes(boardPanelRole(r.spec) ?? ''));
  if (!shelf || !wall) return;
  const {placements} = resolveBoardMounts(draft.rows,draft.projectDefaults.thicknessMm);
  const box = (r: StudioRow) => {
    const pose = placements.get(r.studioRowId);
    const size = boardMateSize(r,draft.projectDefaults.thicknessMm);
    return pose && size && { ...pose, size, id:r.studioRowId };
  };
  const s = box(shelf), w = box(wall);
  const wm = mateOf(wall), sm = mateOf(shelf);
  const wallFirst = wm?.hostId === shelf.studioRowId;
  const face = wallFirst ? wm?.face : sm?.hostId === wall.studioRowId ? sm.face : undefined;
  return {source:(wallFirst ? wall : shelf) === a ? 'A' : 'B', wallFirst,
    contact:s && w ? boardContact(s,w,face ? boardMateAxes[face][0] : 'x') : null};
}

export function panelPairActions(draft: StudioDraft, a: StudioRow, b: StudioRow, reverse = false) {
  if (a.kind !== 'FLAT_PANEL' || b.kind !== 'FLAT_PANEL' || a === b ||
      [a,b].some(r => r.quantity !== 1 || !draft.rows.includes(r) ||
        isPartOrLayerLocked(draft,r.studioRowId))) return {};
  const stock = draft.projectDefaults.thicknessMm;
  const related = (r: StudioRow) => !!r.spec.boardMate || !!mountFor(draft.rows,r.studioRowId) ||
    draft.rows.some(child => mateOf(child)?.hostId === r.studioRowId || child.boardSupport?.rowId===r.studioRowId);
  const child = mateOf(a)?.hostId === b.studioRowId ? a :
    mateOf(b)?.hostId === a.studioRowId ? b : undefined;
  const start = a.spec.boardOriginMm && b.spec.boardOriginMm ? 0 : nextBoardX(draft.rows);
  const left = withBoardOrigin(a,start);
  const right = withBoardOrigin(b,start + (left === a ? 0 : Number(a.spec.widthMm)));
  const preferB = child ? child === b : (shelfMateFace(a,b) === 'TOP') !== reverse;
  const source = preferB ? right : left;
  const host = preferB ? left : right;
  const mate = panelBox(source) && panelBox(host) && boardMateSize(source,stock) && boardMateSize(host,stock) &&
    !mountFor(draft.rows,source.studioRowId) && (!source.spec.boardMate || child) &&
    mateOf(host)?.hostId !== source.studioRowId ? {source,host,canReverse: !child && !!shelfMateFace(a,b) &&
      !host.spec.boardMate && !mountFor(draft.rows,host.studioRowId)} : undefined;
  if (related(a) || related(b) || boardPanelRole(a.spec) !== boardPanelRole(b.spec) ||
      (a.spec.thicknessMm ?? stock ?? 16) !== (b.spec.thicknessMm ?? stock ?? 16) ||
      (a.spec.materialType ?? draft.projectDefaults.materialType) !== (b.spec.materialType ?? draft.projectDefaults.materialType) ||
      (a.spec.materialId ?? draft.projectDefaults.materialId) !== (b.spec.materialId ?? draft.projectDefaults.materialId) ||
      [a,b].some(r => r.spec.boardDrilling || boardOps(r)?.some(o => !o.through || o.kind === 'pad'))) return {mate};

  // Preview copies carry board positions. Commit only against the original rows.
  const first = panelBox(left), second = panelBox(right);
  if (!first || !second) return {mate};
  return {mate, union:{left,right,first,second,canAlign:!panelAngle(left) && !panelAngle(right)}};
}
