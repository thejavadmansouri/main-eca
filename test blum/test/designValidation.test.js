import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateWallLayout,
  validateOrderItems,
  validateDesign,
} from '../src/utils/designValidation.js';

const baseRoom = {
  shape: 'straight',
  backWallMm: 3600,
  leftWallMm: 2800,
  rightWallMm: 2800,
  ceilingHeightMm: 2800,
  countertopEnabled: false,
  plinthEnabled: false,
  backsplashEnabled: false,
  crownEnabled: false,
  openings: [],
};

const unit = (overrides = {}) => ({
  id: 'u1',
  title: 'کابینت زمینی',
  unitType: 'base_standard',
  category: 'base',
  wallSide: 'back',
  width: 800,
  height: 720,
  depth: 550,
  ...overrides,
});

test('سرریز دیوار اصلی → blocker', () => {
  const res = validateWallLayout(
    [unit({ id: 'a', width: 1800 }), unit({ id: 'b', width: 1900 })],
    baseRoom,
  );
  const overflow = res.issues.filter((i) => i.code === 'FLOOR_WALL_OVERFLOW');
  assert.equal(overflow.length, 1);
  assert.equal(overflow[0].severity, 'blocker');
  assert.equal(overflow[0].meta.overflowMm, 100);
  assert.deepEqual(overflow[0].unitIds.sort(), ['b']);
});

test('داخل محدوده → بدون سرریز', () => {
  const res = validateWallLayout(
    [unit({ id: 'a', width: 1800 }), unit({ id: 'b', width: 1790 })],
    baseRoom,
  );
  assert.equal(res.issues.filter((i) => i.code.endsWith('_OVERFLOW')).length, 0);
});

test('دیوارها جانبی جدا سرریز حساب می‌شوند', () => {
  const res = validateWallLayout(
    [unit({ id: 'l1', wallSide: 'left', width: 2700 }), unit({ id: 'l2', wallSide: 'left', width: 400 })],
    baseRoom,
  );
  const overflow = res.issues.filter((i) => i.code === 'FLOOR_WALL_OVERFLOW');
  assert.equal(overflow.length, 1);
  assert.ok(/چپ/.test(overflow[0].title));
});

test('یونیت هوایی بالاتر از سقف → blocker', () => {
  const res = validateWallLayout(
    [unit({ id: 'w1', category: 'wall', wallSide: 'back', unitType: 'wall_standard', width: 800, height: 1500 })],
    { ...baseRoom, ceilingHeightMm: 2600 },
  );
  assert.ok(res.issues.some((i) => i.code === 'WALL_UNIT_ABOVE_CEILING' && i.severity === 'blocker'));
});

test('شناسهٔ تکراری و ابعاد صفر → blocker', () => {
  const res = validateWallLayout(
    [unit({ id: 'dup', width: 0 }), unit({ id: 'dup', width: 600 })],
    baseRoom,
  );
  assert.ok(res.issues.some((i) => i.code === 'UNIT_DUPLICATE_ID'));
  assert.ok(res.issues.some((i) => i.code === 'UNIT_INVALID_DIMS'));
});

test('برخورد با پنجره → warning از موتور چیدمان', () => {
  const room = {
    ...baseRoom,
    openings: [{ id: 'op1', kind: 'window', wallSide: 'back', offsetMm: 100, widthMm: 1200, heightMm: 1300, sillMm: 900 }],
  };
  const res = validateWallLayout([unit({ id: 'w1', width: 900, height: 2200 })], room);
  assert.ok(res.issues.some((i) => i.code === 'OPENING_COLLISION' && i.severity === 'warning'));
});

test('عمق کافی برای ریل → بدون blocker', () => {
  const order = {
    id: 'o1',
    title: 'کابینت کشویی ۶۰۰',
    depth: 560,
    recipeConfig: { carcassThickness: 16, backThickness: 4, backMode: 'GROOVED', lowerFrontType: 'drawers', drawerCount: 3 },
    totalDrawers: 3,
    parts: [],
  };
  const res = validateOrderItems([order]);
  assert.equal(res.issues.filter((i) => i.code === 'RUNNER_TOO_SHORT').length, 0);
});

test('عمق کم → RUNNER_TOO_SHORT blocker', () => {
  const order = {
    id: 'o2',
    title: 'کابینت کم‌عمق',
    depth: 260,
    recipeConfig: { carcassThickness: 16, backThickness: 4, backMode: 'GROOVED', lowerFrontType: 'drawers', drawerCount: 2 },
    totalDrawers: 2,
    parts: [],
  };
  const res = validateOrderItems([order]);
  const runner = res.issues.filter((i) => i.code === 'RUNNER_TOO_SHORT');
  assert.equal(runner.length, 1);
  assert.equal(runner[0].severity, 'blocker');
});

test('درِ بلند با لولای کمتر از استاندارد → warning', () => {
  const order = {
    id: 'o3',
    title: 'کمد قدی',
    height: 2000,
    parts: [
      {
        isDoor: true,
        name: 'لنگه قدی',
        width: 450,
        height: 2000,
        length: 2000,
        thickness: 18,
        materialId: 'oak_18',
        _hingeCount: 3,
        holes: [],
      },
    ],
  };
  const res = validateOrderItems([order]);
  const hinge = res.issues.filter((i) => i.code === 'HINGE_COUNT_LOW');
  assert.equal(hinge.length, 1);
  assert.equal(hinge[0].severity, 'warning');
  assert.ok(hinge[0].message.includes('لنگه قدی'));
});

test('validateDesign خلاصهٔ آماری می‌دهد و مرتب است', () => {
  const res = validateDesign({
    wallUnits: [unit({ id: 'a', width: 1800 }), unit({ id: 'b', width: 1900 })],
    room: baseRoom,
    orderList: [
      {
        id: 'o2',
        title: 'کم‌عمق',
        depth: 260,
        recipeConfig: { carcassThickness: 16, backThickness: 4, backMode: 'GROOVED', lowerFrontType: 'drawers', drawerCount: 2 },
        totalDrawers: 2,
        parts: [],
      },
    ],
  });
  assert.equal(res.summary.blockers >= 2, true);
  assert.equal(res.issues[0].severity, 'blocker', 'اولین issue باید شدیدترین باشد');
  assert.ok(res.layout, 'layout باید برگردد');
});
