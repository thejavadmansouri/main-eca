import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWallLayout } from '../src/utils/designValidation.js';

const room = {
  shape: 'straight',
  backWallMm: 3600,
  leftWallMm: 2800,
  rightWallMm: 2800,
  ceilingHeightMm: 2800,
  openings: [],
};

const unit = (overrides = {}) => ({
  id: 'u1',
  title: 'کابینت',
  unitType: 'base_standard',
  category: 'base',
  wallSide: 'back',
  width: 600,
  height: 720,
  depth: 550,
  grainDirection: 'vertical',
  ...overrides,
});

test('یونیت‌های هم‌رگه → بدون هشدار', () => {
  const res = validateWallLayout(
    [unit({ id: 'a', grainDirection: 'vertical' }), unit({ id: 'b', grainDirection: 'vertical' })],
    room,
  );
  assert.equal(res.issues.filter((i) => i.code === 'GRAIN_DIRECTION_MISMATCH').length, 0);
});

test('رگه متفاوت بین مجاورها → warning', () => {
  const res = validateWallLayout(
    [
      unit({ id: 'a', title: 'کابینت چپ', grainDirection: 'vertical' }),
      unit({ id: 'b', title: 'کابینت راست', grainDirection: 'horizontal' }),
    ],
    room,
  );
  const grain = res.issues.filter((i) => i.code === 'GRAIN_DIRECTION_MISMATCH');
  assert.equal(grain.length, 1);
  assert.equal(grain[0].severity, 'warning');
  assert.ok(grain[0].message.includes('کابینت راست'));
  assert.ok(grain[0].message.includes('کابینت چپ'));
});

test('یونیت‌های هوایی با ارتفاع متفاوت → info', () => {
  const res = validateWallLayout(
    [
      unit({ id: 'w1', category: 'wall', unitType: 'wall_standard', height: 720 }),
      unit({ id: 'w2', category: 'wall', unitType: 'wall_standard', height: 900 }),
    ],
    room,
  );
  const height = res.issues.filter((i) => i.code === 'WALL_UNIT_HEIGHT_MISMATCH');
  assert.equal(height.length, 1);
  assert.equal(height[0].severity, 'info');
});
