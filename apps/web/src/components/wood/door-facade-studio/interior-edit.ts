import {
  parametricFurnitureConfigSchema, buildParametricFurnitureAssembly, boardPanelRole, boardMateSize,
  type StudioRow, type StudioDraft, type ParametricFurnitureConfig,
} from '@warehouse-os/wood-engine';
import { assemblyOf, bodyDefaults, createBoardBody } from './board-furniture';
import { readLayout, rebuildLayout, shelfSlots, validateUnit } from './board-units';
import { isPartOrLayerLocked } from './studio-store';
import type { Edge } from './edge-resize';

export type ShelfFit = NonNullable<ParametricFurnitureConfig['boardShelfFits']>[string];
export type Interior = {
  mode:'shelf'|'edit'|'door'|'drawers'|'cabinet'|'open';
  index:number; count:number; key?:string; fit:ShelfFit;
  doorOpening?:{below?:string;above?:string};
};
export const autoFit:ShelfFit = {anchor:'LEFT',offsetMm:0,frontGapMm:0};

export function interiorDefaults(row:StudioRow,key?:string,index?:number):Interior {
  const cfg = parametricFurnitureConfigSchema.parse(row.spec.furnitureConfig);
  const bays = readLayout(row)!.bays;
  const current = index ?? Math.max(0,bays.findIndex(b=>key?.startsWith('shelf-bay-'+b.id+'-') ||
    key?.startsWith('zone-'+b.id+'-') || key==='divider-bay-'+b.id));
  const bay = bays[current]!;
  const shelf = key && assemblyOf(row).parts.find(p=>p.partKey===key && p.semanticRole==='SHELF');
  const fit = shelf ? cfg.boardShelfFits?.[shelf.partKey] : undefined;
  return {index:current,count:bay.count,doorOpening:cfg.zones[current]?.boardDoorOpening,
    mode:shelf?'edit':key?.startsWith('zone-') || bay.kind==='drawers' ?
    bay.kind : 'shelf',key:shelf ? shelf.partKey : key?.startsWith('zone-') ? key : undefined,fit:shelf ? {
      ...autoFit,...fit,
      widthMm:shelf.overrides?.widthMm?.isOverridden ? shelf.dimsMm.widthMm : fit?.widthMm,
      depthMm:shelf.overrides?.heightMm?.isOverridden ? shelf.dimsMm.heightMm : fit?.depthMm,
    } : {...autoFit}};
}

const shelfKey = (id:string,n:number) => 'shelf-bay-'+id+'-'+n;
export function opening(row:StudioRow,index:number) {
  const cfg = parametricFurnitureConfigSchema.parse(row.spec.furnitureConfig);
  const t = cfg.boardThicknessMm!;
  const counter = cfg.countertop?.enabled ? cfg.countertop : undefined;
  const length = cfg.totalLengthMm-(counter ? counter.overhangLeftMm+counter.overhangRightMm : 0);
  const width = (length-cfg.leftWall.thicknessMm-cfg.rightWall.thicknessMm-t*(cfg.zones.length-1))/cfg.zones.length;
  const base = cfg.plinthHeightMm+t;
  const top = Math.min(cfg.shelves.find(s=>s.id==='work')?.elevationFromFloorMm ?? Infinity,
    cfg.totalHeightMm-(counter?.thicknessMm ?? 0)-cfg.topStyle.thicknessMm);
  const left = (counter?.overhangLeftMm ?? 0)-cfg.totalLengthMm/2+cfg.leftWall.thicknessMm+index*(width+t);
  return {base,top,width,left,t};
}

// Place a new shelf in the largest remaining gap. Keep existing shelf elevations
// when increasing the count, even if the original spacing was automatic.
export function shelfGaps(row:StudioRow,index:number) {
  const {base,top,t} = opening(row,index);
  const bay = readLayout(row)!.bays[index]!;
  const levels = assemblyOf(row).parts.filter(p=>p.partKey.startsWith('shelf-bay-'+bay.id+'-'))
    .map(p=>({bottom:p.localTransformMm.yMm-p.dimsMm.thicknessMm/2,thickness:p.dimsMm.thicknessMm,key:p.partKey}))
    .sort((a,b)=>a.bottom-b.bottom);
  const gaps = [...levels.map(l=>l.bottom),top].map((end,i)=>{
    const start = i===0 ? base : levels[i-1]!.bottom+levels[i-1]!.thickness;
    return {start,end,space:end-start,elevation:Math.round((start+end-t)*500)/1000};
  });
  return {levels,gaps};
}

export function doorGap(row:StudioRow,index:number,elevation:number) {
  const {gaps,levels}=shelfGaps(row,index);
  const at=gaps.findIndex(g=>g.elevation===elevation);
  if (!levels.length || at<0) return;
  return {below:levels[at-1]?.key,above:levels[at]?.key};
}

export function prepareInterior(row:StudioRow,draft:StudioDraft,form:Interior) {
  const layout = readLayout(row);
  const bay = layout?.bays[form.index];
  if (!layout || !bay || !draft.rows.includes(row) || isPartOrLayerLocked(draft,row.studioRowId))
    throw Error('بدنه قفل است یا دهانه در دسترس نیست.');
  const prev = assemblyOf(row);
  const cfg = parametricFurnitureConfigSchema.parse(prev.furnitureConfig);
  const fits = {...cfg.boardShelfFits};
  const {mode,fit} = form;
  let key:string;
  let index = form.index;
  let prior = prev;
  if (mode==='edit' || mode==='shelf') {
    if (mode==='edit') {
      const selected = prev.parts.find(p=>p.partKey===form.key && p.semanticRole==='SHELF');
      if (!selected || isPartOrLayerLocked(draft,row.studioRowId,selected.partId)) throw Error('طبقه قفل است یا وجود ندارد.');
      key=selected.partKey;
      // The fit takes ownership of width and depth. Keep finishes, drilling and unrelated overrides.
      const overrides = {...selected.overrides};
      for (const field of ['widthMm','heightMm','xMm','zMm']) delete overrides[field];
      if (fit.elevationMm!==undefined) delete overrides.yMm;
      prior={...prev,parts:prev.parts.map(p=>p===selected ? {...p,overrides} : p)};
      const native = cfg.shelves.find(s=>'shelf-'+s.id===key);
      if (native && fit.elevationMm!==undefined) {
        native.elevationFromFloorMm=fit.elevationMm;
        if (native.id==='work') cfg.lowerHeightMm=fit.elevationMm-cfg.plinthHeightMm;
      }
    } else {
      if (bay.kind==='drawers') throw Error('این دهانه کشو دارد. یک دهانهٔ دیگر انتخاب کنید.');
      const {levels,gaps} = shelfGaps(row,index);
      for (const l of levels) fits[l.key]={...autoFit,...fits[l.key],elevationMm:l.bottom};
      key=shelfKey(bay.id,shelfSlots(cfg.zones[index],++bay.shelves).at(-1)!);
      const largest = gaps.reduce((a,b)=>a.space>b.space ? a : b);
      fits[key]={...fit,elevationMm:fit.elevationMm ?? largest.elevation};
    }
    if (mode==='edit') fits[key]={...fit};
    cfg.boardShelfFits=fits;
  } else if (mode==='cabinet') {
    const id = ['bay1','bay2','bay3','bay4'].find(id=>!layout.bays.some(b=>b.id===id))!;
    layout.bays.splice(++index,0,{kind:'door',count:form.count,shelves:0,id});
    key='zone-'+id+'-door-1';
  } else {
    if (mode==='drawers' && bay.shelves) throw Error('ابتدا طبقات این دهانه را در چیدمان داخلی بردارید.');
    const zone=cfg.zones.find(z=>z.id===bay.id)!;
    // Explicitly replacing the fronts restores the requested set of parts.
    const prefix = 'zone-'+bay.id+'-'+(mode==='door'?'door-':'drawer-');
    if (mode!=='open' && cfg.omittedPartKeys)
      cfg.omittedPartKeys=cfg.omittedPartKeys.filter(k=>!k.startsWith(prefix));
    zone.boardDoorOpening=mode==='door' ? form.doorOpening : undefined;
    bay.kind=mode;
    bay.count=mode==='open'?1:form.count;
    key=mode==='drawers'?'zone-'+bay.id+'-drawer-1-front':mode==='door'?'zone-'+bay.id+'-door-1':'bottom-panel';
  }
  const source = {...row,spec:{...prior,furnitureConfig:cfg}};
  const built = mode==='edit' ? buildParametricFurnitureAssembly(cfg,prior,draft.workshopStandards?.cabinetCalc) :
    rebuildLayout(source,draft,layout);
  if ('solved' in built) {
    const issue=built.solved.issues.find(i=>i.severity==='BLOCKED');
    if (issue) throw Error(issue.message);
  }
  const spec = built.spec;
  const keep = (mode==='door' || mode==='drawers') && form.key?.startsWith('zone-'+bay.id+'-') &&
    prev.parts.some(p=>p.partKey===form.key);
  const selected = (keep ? spec.parts.find(p=>p.partKey===form.key) : undefined) ?? spec.parts.find(p=>p.partKey===key);
  if (mode!=='open' && !selected) throw Error('قطعهٔ مورد نظر در این دهانه ساخته نمی‌شود.');
  if (selected && (mode==='edit' || mode==='shelf')) {
    if (form.key && form.mode==='edit' && selected.partId!==prev.parts.find(p=>p.partKey===key)?.partId)
      throw Error('شناسهٔ قطعه تغییر کرده است.');
    if (fit.widthMm!==undefined && Math.abs(selected.dimsMm.widthMm-fit.widthMm)>0.001)
      throw Error('عرض طبقه توسط قید دیگری کنترل می‌شود.');
    const hit = spec.parts.find(p=>p!==selected && p.semanticRole==='SHELF' &&
      Math.abs(p.localTransformMm.xMm-selected.localTransformMm.xMm)<(p.dimsMm.widthMm+selected.dimsMm.widthMm)/2-0.001 &&
      Math.abs(p.localTransformMm.yMm-selected.localTransformMm.yMm)<(p.dimsMm.thicknessMm+selected.dimsMm.thicknessMm)/2-0.001);
    if (hit) throw Error('طبقه با «'+hit.label+'» تداخل دارد.');
  }
  return {spec,selected,index};
}

export function supportSize(row:StudioRow,key?:string) {
  if (row.boardSupport || row.quantity!==1) return;
  if (row.kind==='FLAT_PANEL') {
    const size=boardMateSize(row);
    if (size && ['SHELF','COUNTERTOP'].includes(boardPanelRole(row.spec) ?? ''))
      return {key:'panel',width:size.x,depth:size.z};
  } else if (row.kind==='PARAMETRIC_ASSEMBLY') {
    const part=assemblyOf(row).parts.find(p=>p.partKey===key);
    if (part?.orientation==='HORIZONTAL_BOARD' && ['SHELF','BOTTOM','TOP','COUNTERTOP'].includes(part.semanticRole))
      return {key:part.partKey,width:part.dimsMm.widthMm,depth:part.dimsMm.heightMm};
  }
}

export type SupportedUnit = {width:number;depth:number;height:number;anchor:Edge;offsetMm:number;frontGapMm:number;
  kind:'cabinet'|'shelf'|'drawers'|'door';count:number};

export function fitUnitToGap(row:StudioRow,index:number,elevation:number) {
  const {levels,gaps}=shelfGaps(row,index);
  const i=gaps.findIndex(g=>g.elevation===elevation);
  if (i<0) throw Error('فضای انتخاب‌شده تغییر کرده است.');
  const gap=gaps[i]!;
  const area=opening(row,index);
  const key=i===0?'bottom-panel':levels[i-1]!.key;
  const parts=assemblyOf(row).parts;
  const support=parts.find(p=>p.partKey===key);
  const back=parts.find(p=>p.semanticRole==='BACK');
  if (!support || !supportSize(row,key)) throw Error('این فضا سطح اتکای افقی ندارد.');
  const center=support.localTransformMm;
  const left=Math.max(area.left,center.xMm-support.dimsMm.widthMm/2);
  const right=Math.min(area.left+area.width,center.xMm+support.dimsMm.widthMm/2);
  const rear=back ? back.localTransformMm.zMm+back.dimsMm.thicknessMm/2 : -Infinity;
  const depth=Math.min(support.dimsMm.heightMm,center.zMm+support.dimsMm.heightMm/2-rear);
  // Reserve space for the inset unit's front and 1 mm at each side.
  return {key,width:Math.floor(right-left-2),height:Math.floor(gap.space-2),depth:Math.floor(depth-area.t-2),
    anchor:'CENTER' as const,offsetMm:(left+right)/2-center.xMm,frontGapMm:area.t+1};
}

export function prepareSupported(row:StudioRow,key:string,draft:StudioDraft,form:SupportedUnit) {
  const surface = supportSize(row,key);
  if (!surface || !draft.rows.includes(row) || isPartOrLayerLocked(draft,row.studioRowId))
    throw Error('پایه قفل است یا سطح مناسب ندارد.');
  if (!Number.isInteger(form.count) || form.count<1 || ![form.width,form.height,form.depth,form.frontGapMm,form.offsetMm].every(Number.isFinite))
    throw Error('تعداد و اندازه‌های یونیت را بررسی کنید.');
  const t = draft.projectDefaults.thicknessMm ?? 16;
  const body = createBoardBody({...bodyDefaults('UNIT',t),length:form.width,depth:form.depth,height:form.height,
    plinth:0,doors:form.kind==='door'||form.kind==='cabinet'?form.count:0,drawers:form.kind==='drawers'?form.count:0},draft);
  if (form.kind==='shelf') {
    const layout=readLayout(body)!;
    layout.bays[0]!.shelves=form.count;
    body.spec={...rebuildLayout(body,draft,layout).spec};
  }
  body.label=form.kind==='drawers'?'یونیت کشو':form.kind==='shelf'?'قفسه':'کمد';
  body.boardSupport={rowId:row.studioRowId,partKey:surface.key,anchor:form.anchor,
    offsetMm:form.offsetMm,frontGapMm:form.frontGapMm};
  validateUnit(body,draft);
  return body;
}
