import { offsetPolygonSigned, validPanelOutline } from '@warehouse-os/wood-engine';
import { z } from 'zod';

export type Vertex = {xMm:number; yMm:number};
const entry = z.object({
  id:z.string().min(1), mm:z.number().finite().refine(v=>Math.abs(v)>=0.1),
  mode:z.enum(['guide','pocket','through']), depth:z.number().positive(),
});
export type OffsetEntry = z.infer<typeof entry>;
export function offsetEntries(data?: Record<string,unknown>) {
  return z.array(entry).safeParse(data?.boardOffsets).data ?? [];
}
export const roundMm = (value:number) => Math.round(value*1000)/1000;

export function faceLoop(width:number,height:number,outline?:unknown): Vertex[] {
  if (outline !== undefined) return validPanelOutline(outline,width,height) ? outline : [];
  return [{xMm:0,yMm:0},{xMm:width,yMm:0},{xMm:width,yMm:height},{xMm:0,yMm:height}];
}

export function extents(loop:Vertex[]) {
  const xs=loop.map(p=>p.xMm), ys=loop.map(p=>p.yMm);
  const x=Math.min(...xs), y=Math.min(...ys);
  return {x,y,w:roundMm(Math.max(...xs)-x),h:roundMm(Math.max(...ys)-y)};
}

// Positive distances point into the face. The engine intersects parallel edge
// lines, rejects reversed edges and checks for crossings before rounding.
export function parallelLoop(loop:Vertex[],mm:number) {
  if (!Number.isFinite(mm) || Math.abs(mm)<0.1 || loop.length<3) return null;
  const points=offsetPolygonSigned(loop,mm)?.map(p=>({xMm:roundMm(p.xMm),yMm:roundMm(p.yMm)}));
  if (!points) return null;
  const {x,y,w,h}=extents(points);
  const local=points.map(p=>({xMm:roundMm(p.xMm-x),yMm:roundMm(p.yMm-y)}));
  return w>=0.1 && h>=0.1 && validPanelOutline(local,w,h) ? points : null;
}

export function guideLoops(data: Record<string,unknown> | undefined, w:number, h:number, outline?:unknown) {
  const guides=offsetEntries(data).filter(e=>e.mode==='guide');
  if (!guides.length) return [];
  const loop=faceLoop(w,h,outline);
  return guides.flatMap(e=>{
    const points=parallelLoop(loop,e.mm);
    return points ? [points] : [];
  });
}

// Convert pointer position in face millimetres to signed perpendicular distance.
export function distanceToBoundary(loop:Vertex[],x:number,y:number) {
  let closest=Infinity, inside=false;
  for (let i=0;i<loop.length;i++) {
    const a=loop[i]!, b=loop[(i+1)%loop.length]!;
    const dx=b.xMm-a.xMm, dy=b.yMm-a.yMm, u=x-a.xMm, v=y-a.yMm;
    const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy)));
    closest=Math.min(closest,Math.hypot(u-t*dx,v-t*dy));
    if ((a.yMm>y)!==(b.yMm>y) && u<dx*v/dy) inside=!inside;
  }
  return roundMm(inside ? closest : -closest);
}
