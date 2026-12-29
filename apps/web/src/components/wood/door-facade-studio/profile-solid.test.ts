import { expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { profileSolid } from './profile-solid';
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
