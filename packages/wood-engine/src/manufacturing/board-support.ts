import { z } from 'zod';
import type { CompiledStudioRow, StudioRow } from '../studio-draft.js';
import { boardPanelRole } from './assembly-placement-3d.js';
import { boardMateSize, type BoardPosition } from './board-mate.js';

export const boardSupportSchema = z.strictObject({
  rowId:z.string().min(1), partKey:z.string().min(1),
  anchor:z.enum(['LEFT','CENTER','RIGHT']), offsetMm:z.number(), frontGapMm:z.number().nonnegative(),
});

type Box = {x:number; y:number; z:number; w:number; h:number; d:number};
type Placement = CompiledStudioRow['placements3D'][number];
function box(p:Placement):Box {
  const {widthMm:w,heightMm:h,depthMm:d} = p.dimsMm;
  return {...p.positionMm,w,h,d};
}
function intersects(a:Box,b:Box) {
  return Math.abs(a.x-b.x)<(a.w+b.w)/2-0.001 && Math.abs(a.y-b.y)<(a.h+b.h)/2-0.001 &&
    Math.abs(a.z-b.z)<(a.d+b.d)/2-0.001;
}

// A unit is translated as a whole. Its component IDs, local joints and cut sizes stay intact.
export function resolveSupportedUnits(rows:StudioRow[], compiled:CompiledStudioRow[],
    mounts:Map<string,BoardPosition>,stock?:number) {
  const errors = new Map<string,string>();
  const groups = new Map<string,string>();
  const shifts = new Map<string,Box>();
  const result = {errors,groups,shifts};
  if (!rows.some(r=>r.boardSupport)) return result;
  const model = new Map(compiled.map(c=>[c.studioRowId,c]));
  const occupied = new Map<string,Box[]>();
  const byId = new Map(rows.map(r=>[r.studioRowId,r]));
  for (const row of rows) {
    const link = row.boardSupport;
    if (!link) continue;
    const id = row.studioRowId;
    const host = byId.get(link.rowId);
    const base = model.get(link.rowId);
    const part = base?.placements3D.find(p=>p.partKey===link.partKey);
    const unit = model.get(id)?.placements3D.find(p=>p.partKey==='parametric-assembly');
    if (!part || !unit || !host || host.boardSupport || row.quantity!==1 || host.quantity!==1) {
      errors.set(id,'پایهٔ یونیت حذف شده یا اتصال به این قطعه ممکن نیست.');
      continue;
    }
    const mount = mounts.get(link.rowId);
    const group = mount?.parentAssemblyId ?? 'board:'+link.rowId;
    const surface = box(part);
    const obstacles:Box[] = [];
    if (host.kind==='FLAT_PANEL') {
      const size = boardMateSize(host,stock);
      if (!size || !['SHELF','COUNTERTOP'].includes(boardPanelRole(host.spec) ?? '') ||
          ((host.spec.boardMate || host.spec.boardMount) && !mount)) {
        errors.set(id,'برای پایهٔ یونیت یک طبقه یا صفحهٔ افقی معتبر لازم است.');
        continue;
      }
      Object.assign(surface,mount?.positionMm,{w:size.x,h:size.y,d:size.z});
      for (const [key,pose] of mounts) {
        if (key===link.rowId || pose.parentAssemblyId!==group) continue;
        const other = byId.get(key);
        const s = other && boardMateSize(other,stock);
        if (s) obstacles.push({...pose.positionMm,w:s.x,h:s.y,d:s.z});
      }
    } else {
      const solved = base?.parametricAssembly?.parts.find(p=>p.partKey===link.partKey);
      if (solved?.orientation!=='HORIZONTAL_BOARD' || solved.localTransformMm.rotYDeg) {
        errors.set(id,'سطح افقی پایه در دسترس نیست.');
        continue;
      }
      for (const p of base!.placements3D) if (p.partKind==='COMPONENT' && p!==part) obstacles.push(box(p));
    }
    const body = box(unit);
    const dx = (surface.w-body.w)/2;
    const x = (link.anchor==='LEFT' ? -dx : link.anchor==='RIGHT' ? dx : 0)+link.offsetMm;
    if (Math.abs(x)>dx+0.001 || body.d+link.frontGapMm>surface.d+0.001) {
      errors.set(id,'عرض یا عمق یونیت از سطح پایه بیرون می‌زند.');
      continue;
    }
    const target = {...body,x:surface.x+x,y:surface.y+(surface.h+body.h)/2,
      z:surface.z+(surface.d-body.d)/2-link.frontGapMm};
    // Fronts and component overrides can extend beyond nominal carcass dimensions.
    const shift = {...target,x:target.x-body.x,y:target.y-body.y,z:target.z-body.z};
    const volumes = [target];
    for (const p of model.get(id)!.placements3D) {
      if (p.partKind!=='COMPONENT') continue;
      const b=box(p);
      volumes.push({...b,x:b.x+shift.x,y:b.y+shift.y,z:b.z+shift.z});
    }
    const siblings = occupied.get(group) ?? [];
    if ([...obstacles,...siblings].some(b=>volumes.some(v=>intersects(v,b)))) {
      errors.set(id,'فضای روی این سطح اشغال شده است. ابعاد یا محل یونیت را تغییر دهید.');
      continue;
    }
    siblings.push(...volumes);
    occupied.set(group,siblings);
    shifts.set(id,shift);
    groups.set(link.rowId,group);
    groups.set(id,group);
  }
  return result;
}
