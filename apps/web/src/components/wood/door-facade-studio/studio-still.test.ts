import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { stillCamera } from './studio-still';
it.each([0.7, 16 / 9])('frames every corner of a translated assembly (%s)', (aspect) => {
  const viewer = new PerspectiveCamera(45, 1, 1, 50000);
  viewer.position.set(700, 1400, 2200);
  viewer.lookAt(0, 450, 0);
  const before = viewer.position.clone();
  const bounds = new Box3(new Vector3(5000, 320, -300), new Vector3(6800, 1220, 300));
  const still = stillCamera(bounds, viewer, aspect);
  still.updateMatrixWorld();
  for (const x of [5000, 6800])
    for (const y of [320, 1220])
      for (const z of [-300, 300]) {
        const point = new Vector3(x, y, z).project(still);
        expect(Math.abs(point.x)).toBeLessThan(1);
        expect(Math.abs(point.y)).toBeLessThan(1);
      }
  expect(viewer.position).toEqual(before);
});
