import { isPolygonSelfIntersecting } from '@warehouse-os/wood-engine';
import { chordErrorMm } from './panel-operations';
import { corners, turnPoint, type Point } from './panel-layout';

export const shapeNames = {
  circle:'دایره', ellipse:'بیضی', rectangle:'مستطیل', square:'مربع',
  triangle:'مثلث', polygon:'چندضلعی', semicircle:'نیم‌دایره', diamond:'لوزی', smart:'تکمیل هوشمند',
};
export type ShapeKind = keyof typeof shapeNames;
export type Suggestion = { id: string; name: string; points: Point[] };
export const distance = (a:Point,b:Point) => Math.hypot(b.x-a.x,b.y-a.y);

function oval(center:Point, rx:number, ry:number, half=false): Point[] {
  // Parameter-space chord error scaled by the larger radius. Include all extrema.
  const r = Math.max(rx,ry);
  const count = 4*Math.ceil(Math.PI/(4*Math.acos(1-(chordErrorMm-0.001)/r)));
  if (!Number.isFinite(count) || count>2048) return [];
  return Array.from({length:half ? count/2+1 : count},(_,i)=>{
    const a = i*2*Math.PI/count;
    return {x:center.x+rx*Math.cos(a), y:center.y-ry*Math.sin(a)};
  });
}

export function sketchOutline(kind:ShapeKind, a:Point, b:Point, sides:number): Point[] {
  const radius = distance(a,b);
  if (!Number.isFinite(radius) || radius<0.5) return [];
  if (kind==='circle' || kind==='semicircle') return oval(a,radius,radius,kind==='semicircle');
  if (kind==='polygon' || kind==='triangle') {
    const n = kind==='triangle' ? 3 : sides;
    if (!Number.isInteger(n) || n<3 || n>32) return [];
    return Array.from({length:n},(_,i)=>turnPoint(b,a,i*360/n));
  }
  const {x,y,widthMm:w,heightMm:h} = corners(a,b);
  if (kind==='square') {
    const side = Math.max(w,h);
    return sketchOutline('rectangle',a,{
      x:a.x+(b.x<a.x?-side:side), y:a.y+(b.y<a.y?-side:side),
    },4);
  }
  if (w<1 || h<1) return [];
  if (kind==='diamond') return [{x:x+w/2,y},{x:x+w,y:y+h/2},{x:x+w/2,y:y+h},{x,y:y+h/2}];
  if (kind==='ellipse') return oval({x:x+w/2,y:y+h/2},w/2,h/2);
  return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
}

function regularFromEdge(a:Point,b:Point,n:number,sign:number) {
  const points = [a,b];
  for (let i=2;i<n;i++) {
    const prev = points[i-1]!;
    const step = turnPoint({x:b.x-a.x,y:b.y-a.y},{x:0,y:0},sign*360*(i-1)/n);
    points.push({x:prev.x+step.x,y:prev.y+step.y});
  }
  return points;
}

export function validSketch(points:Point[]) {
  if (points.length<3) return false;
  let area = 0;
  for (const [i,p] of points.entries()) {
    const q = points[(i+1)%points.length]!;
    if (!Number.isFinite(p.x+p.y) || points.slice(i+1).some(r=>distance(p,r)<0.01)) return false;
    area += p.x*q.y-q.x*p.y;
  }
  return Math.abs(area)>0.01 && !isPolygonSelfIntersecting(points.map(p=>({xMm:p.x,yMm:p.y})));
}

// Preserve measured vertices unless a separately labeled right-angle correction is chosen.
export function suggestSketch(points:Point[]):Suggestion[] {
  const [a,b,c] = points;
  if (!a || !b || distance(a,b)<1) return [];
  const choices:Suggestion[] = [];
  function add(id:string,name:string,path:Point[]) {
    if (validSketch(path)) choices.push({id,name,points:path});
  }
  if (!c) {
    for (const [n,name] of [[3,'مثلث'],[4,'مربع'],[6,'شش‌ضلعی']] as const)
      add('regular-'+n,name,regularFromEdge(a,b,n,1));
    return choices;
  }
  const ux=b.x-a.x, uy=b.y-a.y, vx=c.x-b.x, vy=c.y-b.y;
  const turn = Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy);
  const n = Math.round(2*Math.PI/Math.abs(turn));
  const edge = distance(a,b);
  if (points.length===3 && Math.abs(turn)>0.01) {
    const right = Math.abs(Math.cos(turn))<0.001;
    const equal = Math.abs(edge-distance(b,c))<0.01;
    if (!right && Math.abs(Math.cos(turn))<0.12) {
      const along = (ux*vx+uy*vy)/(edge*edge);
      const dx = vx-along*ux, dy = vy-along*uy;
      add('rectify','اصلاح به مستطیل',[a,b,{x:b.x+dx,y:b.y+dy},{x:a.x+dx,y:a.y+dy}]);
    }
    add('fourth',right ? equal?'مربع':'مستطیل' : 'متوازی‌الاضلاع',
      [...points,{x:a.x+vx,y:a.y+vy}]);
  }
  if (n>points.length && n<=32 && !(n===4 && points.length===3)) {
    const regular = regularFromEdge(a,b,n,Math.sign(turn));
    if (points.every((p,i)=>distance(p,regular[i]!)<=edge*0.08))
      add('regular-'+n,'ادامه الگو',[...points,...regular.slice(points.length)]);
  }
  const names:Record<number,string> = {3:'مثلث',4:'چهارضلعی',5:'پنج‌ضلعی',6:'شش‌ضلعی'};
  add('close',names[points.length] ?? 'بستن مسیر',points);
  return choices.sort((u,v)=>Number(v.id.startsWith('regular'))-Number(u.id.startsWith('regular')));
}
