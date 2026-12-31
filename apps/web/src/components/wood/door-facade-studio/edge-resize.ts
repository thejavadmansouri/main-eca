import {
  boardMateAxes, boardMateSchema, boardPanelRole, resolveBoardMounts, compileStudioDraftToOrderPlan,
  type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { centerOf, panelAngle, panelBox, turnPoint, type PanelBox } from './panel-layout';
import { mountFor } from './board-assembly';
import { isPartOrLayerLocked } from './studio-store';

export type Edge = 'LEFT' | 'CENTER' | 'RIGHT';
export type VerticalEdge = 'TOP' | 'CENTER' | 'BOTTOM';
const round = (n:number) => Math.round(n*1000)/1000;
const fraction = (key:Edge | VerticalEdge) => key==='CENTER' ? 0.5 : key==='RIGHT' || key==='BOTTOM' ? 1 : 0;

export function widthPin(row:StudioRow):Edge {
  const pin = row.spec.boardWidthAnchor;
  if (pin==='LEFT' || pin==='RIGHT' || pin==='CENTER') return pin;
  const face = boardMateSchema.safeParse(row.spec.boardMate).data?.face;
  return face==='LEFT' ? 'RIGHT' : 'LEFT';
}

export function anchoredSize(row:StudioRow,widthMm:number,heightMm:number,pin:Edge,vertical:VerticalEdge) {
  const box = panelBox(row)!;
  const next = {widthMm,heightMm,x:box.x+(box.widthMm-widthMm)*fraction(pin),
    y:box.y+(box.heightMm-heightMm)*fraction(vertical)};
  const local = centerOf(next);
  const fixed = turnPoint(local,centerOf(box),panelAngle(row));
  return {...next,x:round(next.x+fixed.x-local.x),y:round(next.y+fixed.y-local.y)};
}

// The board is a drawing. A mate independently constrains the physical part.
export function resizedPanel(draft:StudioDraft,row:StudioRow,next:PanelBox,pin:Edge,vertical:VerticalEdge) {
  const id = row.studioRowId;
  if (!draft.rows.includes(row) || isPartOrLayerLocked(draft,id)) throw Error('قطعه تغییر کرده یا قفل است.');
  const box = panelBox(row);
  if (!box || ![next.widthMm,next.heightMm].every(n=>Number.isFinite(n) && n>0)) throw Error('ابعاد معتبر نیست.');
  const spec:StudioRow['spec'] = {...row.spec,widthMm:next.widthMm,heightMm:next.heightMm,
    boardOriginMm:{x:next.x,y:next.y},boardWidthAnchor:pin,boardHeightAnchor:vertical};
  const owner = mountFor(draft.rows,id);
  if (owner?.anchor===id && !owner.mount.openingWidthMm)
    spec.boardMount = {...owner.mount,openingWidthMm:box.widthMm};
  if (spec.boardMate) {
    const mate = boardMateSchema.parse(spec.boardMate);
    const [normal,sign,u,v] = boardMateAxes[mate.face];
    const role = boardPanelRole(spec);
    const side = role==='SIDE_LEFT' || role==='SIDE_RIGHT';
    const horizontal = role==='SHELF' || role==='COUNTERTOP';
    const adjust = (axis:'x'|'y'|'z',delta:number,ratio:number) => {
      if (!delta) return;
      if (normal===axis) {
        const distance = round(mate.gapMm-(mate.insertionMm??0)+delta*(sign===1 ? ratio : 1-ratio));
        if (distance<0 && !mate.insertionMm) throw Error('این تغییر از سطح اتصال عبور می‌کند. لبهٔ متصل را ثابت کنید.');
        mate.gapMm=Math.max(0,distance);
        mate.insertionMm=Math.max(0,-distance);
      } else {
        const alignment = axis===u ? mate.alignU : mate.alignV;
        const shift = delta*(ratio-(alignment==='MIN'?0:alignment==='MAX'?1:0.5));
        if (axis===u) mate.offsetU=round(mate.offsetU+shift);
        if (axis===v) mate.offsetV=round(mate.offsetV+shift);
      }
    };
    adjust(side?'z':'x',box.widthMm-next.widthMm,fraction(pin));
    adjust(horizontal?'z':'y',box.heightMm-next.heightMm,1-fraction(vertical));
    spec.boardMate=mate;
  }
  const result = {...row,spec};
  const rows = draft.rows.map(r=>r===row ? result : r);
  const solved = resolveBoardMounts(rows,draft.projectDefaults.thicknessMm);
  const group = solved.placements.get(id)?.parentAssemblyId;
  const error = solved.issues.get(owner?.anchor ?? id) ?? solved.mates.errors.get(id) ??
    solved.mates.collisions.find(c=>group && solved.placements.get(c.a)?.parentAssemblyId===group)?.message;
  if (error) throw Error(error);
  if (rows.some(r=>r.boardSupport)) {
    const plan = compileStudioDraftToOrderPlan({...draft,rows},{orderId:draft.orderId ?? 'board'});
    const conflict = plan.dfm.issues.find(i=>i.anchor.field==='boardSupport');
    if (conflict) throw Error(conflict.message);
  }
  return result;
}
