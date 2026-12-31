import { boardMateSchema, compileStudioDraftToOrderPlan, type CanonicalBomItem, type ParametricAssemblySpec,
  type StudioDraft, type StudioRow } from '@warehouse-os/wood-engine';
import { boardOps, buildSurface, type PanelOperation } from './panel-operations';
import { fitsPanel } from './panel-boolean';
import { extents, faceLoop, offsetEntries, parallelLoop, roundMm, type OffsetEntry } from './offset-profile';
import { centerOf, panelAngle, panelBox, turnPoint } from './panel-layout';
import { mountFor } from './board-assembly';
import { isPartOrLayerLocked } from './studio-store';

export type OffsetFace = NonNullable<ReturnType<typeof offsetFace>>;
export function offsetFace(row:StudioRow, item:CanonicalBomItem, partId?:string) {
  const flat=row.kind==='FLAT_PANEL';
  const asm=row.spec as unknown as ParametricAssemblySpec;
  const part=row.kind==='PARAMETRIC_ASSEMBLY' ? asm.parts.find(p=>p.partId===partId) : undefined;
  if ((!flat && !part) || (flat && (partId || row.spec.shapeDocument)) ||
      item.studioRowId!==row.studioRowId || item.partKey!==(part?.partKey ?? 'panel') ||
      item.partKind!=='COMPONENT' || !item.sheetNestable) return;
  const meta=part?.metadata;
  if (part?.orientation==='CUSTOM' || meta?.wallKind==='CURVED' || meta?.archContour ||
      meta?.doorBend || meta?.archSoffit || meta?.reliefContourMm) return;
  const {widthMm:w,heightMm:h}=item.finishedDims;
  const loop=faceLoop(w,h,flat ? row.spec.panelOutlineMm : meta?.roomOutline);
  if (!loop.length) return;
  const data=flat ? row.spec : meta;
  const entries=offsetEntries(data).filter(e=>e.mode==='guide' || (flat
    ? boardOps(row)?.some(o=>o.id===e.id) : part?.faces.FRONT?.features?.some(f=>f.id===e.id)));
  return {row,part,loop,w,h,thickness:item.thicknessMm,entries,
    name:part?.label || row.label || item.partName || 'پنل',key:item.partKey};
}

export function canExpand(draft:StudioDraft,target:OffsetFace) {
  const {row}=target;
  return !!panelBox(row) && !row.spec.boardDrilling && !boardOps(row)?.length &&
    !row.spec.boardMate && !mountFor(draft.rows,row.studioRowId) &&
    !draft.rows.some(r=>r.boardSupport?.rowId===row.studioRowId ||
      boardMateSchema.safeParse(r.spec.boardMate).data?.hostId===row.studioRowId);
}

function expandPanel(draft:StudioDraft,target:OffsetFace,entry:OffsetEntry) {
  const {row,loop,entries}=target;
  const box=panelBox(row);
  if (!box || !canExpand(draft,target) || entry.mm>=0 || entry.mode!=='guide')
    throw Error('بزرگ‌کردن فقط برای پنل آزاد بدون اتصال و برش در دسترس است.');
  const outer=parallelLoop(loop,entry.mm);
  if (!outer) throw Error('مسیر بیرونی معتبر نیست.');
  const {x,y,w,h}=extents(outer);
  const local=outer.map(p=>({xMm:roundMm(p.xMm-x),yMm:roundMm(p.yMm-y)}));
  // Keep the original outline in place, including on rotated asymmetric panels.
  const center=turnPoint({x:box.x+x+w/2,y:box.y+box.heightMm-y-h/2},centerOf(box),panelAngle(row));
  const boardOriginMm={x:roundMm(center.x-w/2),y:roundMm(center.y-h/2)};
  const guides=[...entries.filter(e=>e.id!==entry.id && e.mm!==entry.mm),{...entry,mm:0}]
    .map(e=>({...e,mm:roundMm(e.mm-entry.mm)}));
  if (guides.some(e=>!parallelLoop(local,e.mm))) throw Error('با این تغییر یکی از خطوط راهنما از بین می‌رود.');
  const spec={...row.spec,boardOriginMm,widthMm:w,heightMm:h,boardOffsets:guides,
    ...(row.spec.panelOutlineMm ? {panelOutlineMm:local} : {})};
  return {...row,spec};
}

export function offsetRow(draft:StudioDraft,target:OffsetFace,entry:OffsetEntry,remove=false,expand=false):StudioRow {
  const {row,part,loop,w,h,thickness,entries}=target;
  if (!draft.rows.includes(row)) throw Error('قطعه تغییر کرده است. دوباره آن را انتخاب کنید.');
  if (isPartOrLayerLocked(draft,row.studioRowId,part?.partId)) throw Error('ابتدا قفل قطعه را باز کنید.');
  if (expand && !remove) return expandPanel(draft,target,entry);
  const prev=entries.find(e=>e.id===entry.id);
  const next=entries.filter(e=>e!==prev);
  const cutting=!remove && entry.mode!=='guide';
  let op:PanelOperation|undefined;
  if (!remove) {
    if (!Number.isFinite(entry.mm) || Math.abs(entry.mm)<0.1) throw Error('فاصله باید حداقل ۰٫۱ میلی‌متر باشد.');
    if (next.some(e=>e.mm===entry.mm)) throw Error('در این فاصله قبلاً آفست ساخته‌اید.');
    const points=parallelLoop(loop,entry.mm);
    if (!points) throw Error('مسیر در این فاصله بسته نمی‌ماند. فاصله را کمتر کنید.');
    if (cutting) {
      if (entry.mm<0) throw Error('برش باید داخل قطعه باشد.');
      const {x,y,w:dx,h:dy}=extents(points);
      op={id:entry.id,kind:'pocket',x,y,dx,dy,width:1,rise:0,depth:entry.depth,
        through:entry.mode==='through',profile:points.map(p=>({xMm:(p.xMm-x)/dx,yMm:(p.yMm-y)/dy}))};
      if (!fitsPanel(loop,[op])) throw Error('مسیر برش باید داخل مرز قطعه باشد.');
    }
    next.push(entry);
  }
  const minWeb=Number(row.spec.minRemainingWebMm ?? draft.workshopStandards?.minRemainingWebMm ?? 4);
  const changeCut=cutting || (prev && prev.mode!=='guide');
  if (!part) {
    const spec={...row.spec};
    if (next.length) spec.boardOffsets=next;
    else delete spec.boardOffsets;
    if (changeCut) {
      const before=boardOps(row);
      if (!before || spec.canvas || spec.cncOps || spec.boardDrilling)
        throw Error('روی این سطح عملیات دیگری وجود دارد. از خط راهنما استفاده کنید.');
      const ops=before.filter(o=>o.id!==entry.id);
      if (op) ops.push(op);
      const built=buildSurface(ops,w,h,thickness,minWeb);
      if (!built.spec) throw Error(built.error);
      if (ops.length) Object.assign(spec,built.spec);
      else { delete spec.surface; delete spec.boardOps; }
    }
    return {...row,spec};
  }
  const metadata={...part.metadata};
  if (next.length) metadata.boardOffsets=next;
  else delete metadata.boardOffsets;
  const faces={...part.faces};
  if (changeCut) {
    const front=faces.FRONT;
    const features=(front?.features ?? []).filter(f=>f.id!==entry.id);
    if (op) {
      if (metadata.boardDrilling || features.length || Object.values(faces).some(f=>
        f.canvas || f.surface || f.cncOps?.length || (f!==front && f.features?.length)))
        throw Error('عملیات دیگری روی قطعه وجود دارد. برای جلوگیری از تداخل، از خط راهنما استفاده کنید.');
      const built=buildSurface([op],w,h,thickness,minWeb);
      if (!built.spec) throw Error(built.error);
      features.push(...built.spec.surface.faceFeatures);
    }
    faces.FRONT={...front,faceId:front?.faceId ?? 'part:'+part.partId+':FRONT',features};
  }
  const asm=row.spec as unknown as ParametricAssemblySpec;
  const parts=asm.parts.map(p=>p===part ? {...p,metadata,faces} : p);
  return {...row,spec:{...row.spec,parts}};
}

export function verifiedOffset(draft:StudioDraft,target:OffsetFace,entry:OffsetEntry,remove=false,expand=false) {
  const changed=offsetRow(draft,target,entry,remove,expand);
  if (!remove && (expand || entry.mode!=='guide')) {
    const plan=compileStudioDraftToOrderPlan({...draft,rows:draft.rows.map(r=>r===target.row?changed:r)},
      {orderId:draft.orderId ?? 'offset'});
    const result=plan.rows.find(r=>r.studioRowId===changed.studioRowId);
    const blocked=result?.dfmIssues.find(i=>i.severity==='BLOCKED');
    if (blocked) throw Error(blocked.message);
    const bom=result?.bomItems.find(b=>b.partKey===target.key);
    if (expand) {
      if (bom?.finishedDims.widthMm!==changed.spec.widthMm || bom?.finishedDims.heightMm!==changed.spec.heightMm)
        throw Error('ابعاد جدید با فهرست برش مطابقت ندارد.');
    } else if (!bom?.cncOps.some(o=>o.type==='CUSTOM_POLYGON' && o.opId===entry.id))
      throw Error('مسیر برش در خروجی ساخت ثبت نشد.');
  }
  return changed;
}
