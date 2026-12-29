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
  // A continuous side wall and a floor at the requested Z, without internal cap faces.
  const outer = [
    new THREE.Vector2(-w, -h),
    new THREE.Vector2(w, -h),
    new THREE.Vector2(w, h),
    new THREE.Vector2(-w, h),
  ];
  if (THREE.ShapeUtils.isClockWise(path)) path.reverse();
  const vertices: number[] = [];
  const front = depth / 2,
    floor = front - pocket.depth;
  function cap(loop: THREE.Vector2[], holes: THREE.Vector2[][], z: number, flip = false) {
    const all = loop.concat(...holes);
    for (const tri of THREE.ShapeUtils.triangulateShape(loop, holes)) {
      for (const i of flip ? tri.reverse() : tri) vertices.push(all[i]!.x, all[i]!.y, z);
    }
  }
  function walls(loop: THREE.Vector2[], z: number) {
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
        front,
        a.x,
        a.y,
        z,
        b.x,
        b.y,
        front,
        a.x,
        a.y,
        front,
      );
    });
  }
  cap(outer, [path], front);
  cap(path, [], floor);
  cap(outer, [], -front, true);
  walls(outer, -front);
  walls([...path].reverse(), floor);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  if (pocket.back) g.rotateY(Math.PI);
  return g;
}
