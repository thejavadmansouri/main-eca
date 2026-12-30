import { expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { profileSolid, cutPanelSolid } from './profile-solid';
const polygon = [
  { xMm: 10, yMm: 10 },
  { xMm: 70, yMm: 10 },
  { xMm: 70, yMm: 40 },
  { xMm: 40, yMm: 60 },
  { xMm: 10, yMm: 40 },
];
function volume(g: BufferGeometry) {
  const pos = g.getAttribute('position');
  const p = (i: number) => new Vector3().fromBufferAttribute(pos, i);
  let sum = 0;
  for (let i = 0; i < pos.count; i += 3) sum += p(i).dot(p(i + 1).cross(p(i + 2))) / 6;
  g.dispose();
  return sum;
}
it('extrudes a pentagon without replacing it with its bounding box', () => {
  expect(volume(profileSolid(polygon, 100, 80, 6))).toBeCloseTo(2400 * 6);
});
it.each([true, false])('removes the specified volume with a closed pocket floor (back %s)', (back) => {
  expect(volume(profileSolid(polygon, 100, 80, 16, { depth: 6, back }))).toBeCloseTo(
    100 * 80 * 16 - 2400 * 6,
  );
});
it('rejects a crossing loop and over-deep pocket', () => {
  expect(() => profileSolid([polygon[0]!, polygon[2]!, polygon[1]!, polygon[4]!], 100, 80, 6)).toThrow();
  expect(() => profileSolid(polygon, 100, 80, 16, { depth: 16, back: false })).toThrow();
});

it('keeps the pocket floor alongside another through cut and closes every mesh edge', () => {
  const g = cutPanelSolid([
    { vertices: polygon, depthMm: 6, through: false },
    { vertices: polygon.map(p => ({ ...p, xMm: p.xMm+80 })), depthMm: 16, through: true },
  ],160,80,16);
  const pos = g.getAttribute('position');
  const edges = new Map<string, number>();
  const at = (i:number) => new Vector3().fromBufferAttribute(pos,i).toArray().join(',');
  for (let i=0; i<pos.count; i+=3) {
    for (let j=0; j<3; j++) {
      const key = [at(i+j),at(i+(j+1)%3)].sort().join('/');
      edges.set(key, (edges.get(key) ?? 0)+1);
    }
  }
  expect([...edges.values()].every(count => count === 2)).toBe(true);
  expect(volume(g)).toBeCloseTo(160*80*16 - 2400*(6+16));
});

it('extrudes a concave outline at its actual area and removes only the pocket depth', () => {
  const boundary = [
    {xMm:0,yMm:0}, {xMm:160,yMm:0}, {xMm:160,yMm:40},
    {xMm:80,yMm:40}, {xMm:80,yMm:80}, {xMm:0,yMm:80},
  ];
  const solid = cutPanelSolid([{vertices:polygon,depthMm:6,through:false}],160,80,16,false,boundary);
  expect(volume(solid)).toBeCloseTo((160*80 - 80*40)*16 - 2400*6);
});
