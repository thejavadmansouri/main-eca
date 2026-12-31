import * as THREE from 'three';
import { isPolygonSelfIntersecting } from '@warehouse-os/wood-engine';

export type XY = { xMm: number; yMm: number };

export function validProfile(points: unknown): points is XY[] {
  if (!Array.isArray(points) || points.length < 3 || points.length > 2048) return false;
  if (!points.every((p) => p && Number.isFinite(p.xMm) && Number.isFinite(p.yMm))) return false;
  const area = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.xMm * q.yMm - p.yMm * q.xMm;
  }, 0);
  return Math.abs(area) > 1e-6 && !isPolygonSelfIntersecting(points);
}

// Input coordinates measured from the bottom left of the workpiece, in mm.
export function profileSolid(
  points: XY[],
  width: number,
  height: number,
  depth: number,
  pocket?: { depth: number; back: boolean },
): THREE.BufferGeometry {
  if (!validProfile(points) || ![width, height, depth].every((n) => Number.isFinite(n) && n > 0))
    throw new RangeError('Invalid profile or extrusion');
  const w = width / 2,
    h = height / 2;
  const path = points.map((p) => new THREE.Vector2((pocket?.back ? -1 : 1) * (p.xMm - w), p.yMm - h));
  if (!pocket) {
    const mesh = new THREE.ExtrudeGeometry(new THREE.Shape(path), { depth, bevelEnabled: false });
    return mesh.translate(0, 0, -depth / 2);
  }
  if (
    !(pocket.depth > 0 && pocket.depth < depth) ||
    path.some((p) => Math.abs(p.x) >= w || Math.abs(p.y) >= h)
  )
    throw new RangeError('Pocket must fit inside stock');
  return cutPanelSolid([{ vertices: points, depthMm: pocket.depth, through: false }], width, height, depth, pocket.back);
}

// Each disjoint opening has one continuous wall. Only through cuts open the back cap.
export function cutPanelSolid(
  cuts: Array<{ vertices: XY[]; depthMm: number; through: boolean; face?:string }>,
  width: number, height: number, depth: number, back = false, boundary?: XY[],
): THREE.BufferGeometry {
  const w = width/2, h = height/2;
  // A continuous side wall and a floor at the requested Z, without internal cap faces.
  const outer = boundary ? boundary.map(p => new THREE.Vector2(p.xMm-w,p.yMm-h)) : [
    new THREE.Vector2(-w, -h),
    new THREE.Vector2(w, -h),
    new THREE.Vector2(w, h),
    new THREE.Vector2(-w, h),
  ];
  if (outer.length>1 && outer[0]!.equals(outer[outer.length-1]!)) outer.pop();
  if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
  const contours = cuts.map(cut => {
    const loop = cut.vertices.map(p => new THREE.Vector2(p.xMm-w, p.yMm-h));
    if (loop.length>1 && loop[0]!.equals(loop[loop.length-1]!)) loop.pop();
    if (THREE.ShapeUtils.isClockWise(loop)) loop.reverse();
    return { ...cut, loop, rear:!cut.through && (back || cut.face==='BACK') };
  });
  const vertices: number[] = [];
  const front = depth/2;
  function cap(loop: THREE.Vector2[], holes: THREE.Vector2[][], z: number, flip = false) {
    const all = loop.concat(...holes);
    let faces = THREE.ShapeUtils.triangulateShape(loop, holes);
    // Aligned openings can make Earcut bridge along a boundary, dropping
    // a wall vertex. Retry in a rotated basis, retaining the original XYZs.
    if (holes.length > 1 && faces.length < all.length + 2*holes.length - 2) {
      const origin = new THREE.Vector2();
      const rotate = (points: THREE.Vector2[]) => points.map(p => p.clone().rotateAround(origin, Math.PI/6));
      faces = THREE.ShapeUtils.triangulateShape(rotate(loop), holes.map(rotate));
    }
    for (const tri of faces) {
      for (const i of flip ? tri.reverse() : tri) vertices.push(all[i]!.x, all[i]!.y, z);
    }
  }
  function walls(loop: THREE.Vector2[], z: number, upper=front) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      vertices.push(
        a.x,
        a.y,
        z,
        b.x,
        b.y,
        z,
        b.x,
        b.y,
        upper,
        a.x,
        a.y,
        z,
        b.x,
        b.y,
        upper,
        a.x,
        a.y,
        upper,
      );
    });
  }
  cap(outer, contours.filter(c => !c.rear).map(c => c.loop), front);
  cap(outer, contours.filter(c => c.through || c.rear).map(c => c.loop), -front, true);
  walls(outer, -front);
  for (const cut of contours) {
    const floor = cut.through ? -front : cut.rear ? -front+cut.depthMm : front-cut.depthMm;
    if (!cut.through) cap(cut.loop, [], floor, cut.rear);
    walls([...cut.loop].reverse(), cut.rear ? -front : floor, cut.rear ? floor : front);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  return g;
}
