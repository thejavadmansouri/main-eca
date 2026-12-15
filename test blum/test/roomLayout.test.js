/**
 * تست‌های چیدمان اتاق کامل — کنج (Corner Fillout)، دیوارهای جانبی، اعتبارسنجی
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeKitchenLayout,
  getDisallowedWallSidesForShape,
  getUnitsOnDisallowedWalls,
  reconcileWallUnitsForShape,
} from '../src/utils/kitchenLayoutEngine.js';
import { validateWallLayout } from '../src/utils/designValidation.js';

const unit = (id, extra = {}) => ({
  id,
  unitType: 'base_standard',
  category: 'base',
  title: id,
  width: 600,
  height: 720,
  depth: 580,
  wallSide: 'back',
  ...extra,
});

// ---------- کنج: شروع ردیف دیوار کناری بعد از عمق یونیت کنج دیوار پشت ----------

test('کنج چپ — ردیف زمینی دیوار چپ بعد از عمق ۵۸۰mm یونیت کنج پشت شروع می‌شود', () => {
  const layout = computeKitchenLayout(
    [
      unit('b1', { wallSide: 'back', depth: 580 }),
      unit('l1', { wallSide: 'left' }),
    ],
    { shape: 'l_shape' },
  );
  const leftFloor = layout.floorPlacements.filter((u) => u.wallSide === 'left');
  assert.equal(leftFloor.length, 1);
  assert.equal(leftFloor[0].startMm, 580, 'کنج چپ باید بعد از عمق یونیت پشت باشد');
  assert.equal(layout.sideFloorStartLeftMm, 580);
});

test('بدون یونیت کنج پشت — ردیف جانبی از ۳۲۰mm پیش‌فرض شروع می‌شود', () => {
  const layout = computeKitchenLayout([unit('l1', { wallSide: 'left' })], { shape: 'l_shape' });
  assert.equal(layout.sideFloorStartLeftMm, 320);
  const leftFloor = layout.floorPlacements.filter((u) => u.wallSide === 'left');
  assert.equal(leftFloor[0].startMm, 320);
});

test('کنج راست — یونیت پشت که به کنج راست می‌رسد ردیف دیوار راست را عقب می‌راند', () => {
  // دو یونیت ۱۴۰۰mm روی دیوار ۱۲۰۰mm پشت → ردیف تا لبهٔ راست پر می‌شود
  const layout = computeKitchenLayout(
    [
      unit('b1', { width: 1400, wallSide: 'back', depth: 600 }),
      unit('b2', { width: 1400, wallSide: 'back', depth: 600 }),
      unit('r1', { wallSide: 'right' }),
    ],
    { backWallMm: 1200 },
  );
  assert.equal(layout.sideFloorStartRightMm, 600, 'کنج راست باید بعد از عمق ۶۰۰mm باشد');
  const rightFloor = layout.floorPlacements.filter((u) => u.wallSide === 'right');
  assert.equal(rightFloor[0].startMm, 600);
});

test('نوار هوایی مستقل — عمق یونیت هوایی کنج (۳۴۰) نه عمق زمینی (۵۸۰) ملاک است', () => {
  const layout = computeKitchenLayout(
    [
      unit('bw1', { category: 'wall', unitType: 'wall_standard', depth: 340, wallSide: 'back' }),
      unit('lw1', { category: 'wall', unitType: 'wall_standard', depth: 340, wallSide: 'left' }),
    ],
    { shape: 'l_shape' },
  );
  assert.equal(layout.sideWallStartLeftMm, 340, 'هوایی چپ بعد از عمق ۳۴۰mm هوایی کنج پشت');
  // ردیف زمینی جانبی: یونیت زمینی کنج پشت ندارد → ۳۲۰
  assert.equal(layout.sideFloorStartLeftMm, 320);
});

test('یونیت پشت وسط دیوار (بدون تماس با کنج) ردیف جانبی را عقب نمی‌راند', () => {
  // یونیت پشت با فاصله از کنج چپ: دیوار ۲۸۰۰ → شروع از -۱۴۰۰ + gap ۲۰۰۰
  const layout = computeKitchenLayout(
    [
      unit('b1', { wallSide: 'back', gapBeforeMm: 2000 }),
      unit('l1', { wallSide: 'left' }),
    ],
    { backWallMm: 2800 },
  );
  assert.equal(layout.sideFloorStartLeftMm, 320, 'کنج چپ خالی است → ۳۲۰ پیش‌فرض');
});

// ---------- فضای باقی‌ماندهٔ دیوارهای کناری ----------

test('remainingLeftWallMm — فضای خالی دیوار چپ محاسبه می‌شود', () => {
  const layout = computeKitchenLayout(
    [
      unit('l1', { wallSide: 'left' }),
    ],
    { shape: 'l_shape' },
  );
  // leftSpan = 2800، شروع ۳۲۰ + عرض ۶۰۰ = انتها ۹۲۰ → باقی ۱۸۸۰
  assert.equal(layout.remainingLeftWallMm, 2800 - 920);
});

test('اتاق مستقیم بدون یونیت جانبی — remaining دیوارهای کناری صفر (بدون نویز)', () => {
  const layout = computeKitchenLayout([unit('b1')], { shape: 'straight' });
  assert.equal(layout.remainingLeftWallMm, 0);
  assert.equal(layout.remainingRightWallMm, 0);
});

test('effectiveShape — یونیت چپ → l_shape، یونیت راست → u_shape', () => {
  const l = computeKitchenLayout([unit('l1', { wallSide: 'left' })], {});
  assert.equal(l.effectiveShape, 'l_shape');
  const u = computeKitchenLayout(
    [
      unit('l1', { wallSide: 'left' }),
      unit('r1', { wallSide: 'right' }),
    ],
    {},
  );
  assert.equal(u.effectiveShape, 'u_shape');
});

// ---------- اعتبارسنجی ----------

test('validateWallLayout — چیدمان سالم L بدون blocker و با پیشنهاد فیلر دیوار چپ', () => {
  const res = validateWallLayout(
    [
      unit('b1', { wallSide: 'back', depth: 580 }),
      unit('l1', { wallSide: 'left' }),
    ],
    { shape: 'l_shape' },
  );
  assert.equal(res.issues.filter((i) => i.severity === 'blocker').length, 0);
  const sideGap = res.issues.find((i) => i.code === 'REMAINING_SIDE_WALL_GAP');
  assert.ok(sideGap, 'پیشنهاد فیلر دیوار جانبی باید بیاید');
  assert.equal(sideGap.meta.wallSide, 'left');
});

test('validateWallLayout — شروع کنج عمیق → اطلاع‌رسانی CORNER_CLEARANCE_APPLIED', () => {
  const res = validateWallLayout(
    [
      unit('b1', { wallSide: 'back', depth: 580 }),
      unit('l1', { wallSide: 'left' }),
    ],
    { shape: 'l_shape' },
  );
  const corner = res.issues.find((i) => i.code === 'CORNER_CLEARANCE_APPLIED');
  assert.ok(corner, 'اطلاع کنج باید بیاید');
  assert.equal(corner.meta.cornerStartMm, 580);
  assert.match(corner.message, /برخورد نکند/);
});

test('validateWallLayout — اتاق مستقیم بدون قوانین دیوار جانبی', () => {
  const res = validateWallLayout([unit('b1')], { shape: 'straight' });
  assert.equal(res.issues.filter((i) => i.code === 'REMAINING_SIDE_WALL_GAP').length, 0);
  assert.equal(res.issues.filter((i) => i.code === 'CORNER_CLEARANCE_APPLIED').length, 0);
});

test('validateWallLayout — دیوار چپ کوتاه که یونیت سرریز می‌کند → blocker', () => {
  const res = validateWallLayout(
    [
      unit('l1', { wallSide: 'left', width: 2000 }),
      unit('l2', { wallSide: 'left', width: 2000 }),
    ],
    { shape: 'l_shape', leftWallMm: 2800 },
  );
  const overflow = res.issues.filter((i) => i.code.endsWith('_OVERFLOW'));
  assert.equal(overflow.length, 1);
  assert.ok(/چپ/.test(overflow[0].title));
});

// ---------- تطبیق یونیت‌ها هنگام تغییر فرم دیوار (U -> L / Straight) ----------

test('getDisallowedWallSidesForShape & getUnitsOnDisallowedWalls — تشخیص یونیت‌های دیوارهای حذف‌شده بدون جزیره', () => {
  assert.deepEqual(getDisallowedWallSidesForShape('u_shape'), []);
  assert.deepEqual(getDisallowedWallSidesForShape('l_shape'), ['right']);
  assert.deepEqual(getDisallowedWallSidesForShape('straight'), ['left', 'right']);

  const units = [
    unit('b1', { wallSide: 'back' }),
    unit('l1', { wallSide: 'left' }),
    unit('r1', { wallSide: 'right' }),
    unit('isl1', { category: 'island', unitType: 'island', wallSide: 'right' }),
  ];

  assert.deepEqual(getUnitsOnDisallowedWalls(units, 'u_shape').map((u) => u.id), []);
  assert.deepEqual(getUnitsOnDisallowedWalls(units, 'l_shape').map((u) => u.id), ['r1']);
  assert.deepEqual(getUnitsOnDisallowedWalls(units, 'straight').map((u) => u.id), ['l1', 'r1']);
});

test('reconcileWallUnitsForShape — تبدیل U به L با انتقال به دیوار پشت/چپ یا حذف و بروزرسانی 3D effectiveShape', () => {
  const units = [
    unit('b1', { wallSide: 'back' }),
    unit('l1', { wallSide: 'left' }),
    unit('r1', { wallSide: 'right' }),
    unit('isl1', { category: 'island', unitType: 'island', wallSide: 'right' }),
  ];

  const movedBack = reconcileWallUnitsForShape(units, 'l_shape', 'move_back');
  assert.equal(movedBack.find((u) => u.id === 'r1').wallSide, 'back');
  assert.equal(movedBack.find((u) => u.id === 'isl1').wallSide, 'right');
  const layoutBack = computeKitchenLayout(movedBack, { shape: 'l_shape' });
  assert.equal(layoutBack.effectiveShape, 'l_shape');
  assert.equal(layoutBack.wallGeometry.right, null);

  const movedLeft = reconcileWallUnitsForShape(units, 'l_shape', 'move_left');
  assert.equal(movedLeft.find((u) => u.id === 'r1').wallSide, 'left');
  const layoutLeft = computeKitchenLayout(movedLeft, { shape: 'l_shape' });
  assert.equal(layoutLeft.effectiveShape, 'l_shape');
  assert.equal(layoutLeft.wallGeometry.right, null);

  const deleted = reconcileWallUnitsForShape(units, 'l_shape', 'delete');
  assert.equal(deleted.some((u) => u.id === 'r1'), false);
  assert.equal(deleted.some((u) => u.id === 'isl1'), true);
  const layoutDel = computeKitchenLayout(deleted, { shape: 'l_shape' });
  assert.equal(layoutDel.effectiveShape, 'l_shape');
  assert.equal(layoutDel.wallGeometry.right, null);

  const straightMoved = reconcileWallUnitsForShape(units, 'straight', 'move_back');
  assert.equal(straightMoved.find((u) => u.id === 'l1').wallSide, 'back');
  assert.equal(straightMoved.find((u) => u.id === 'r1').wallSide, 'back');
  const layoutStraight = computeKitchenLayout(straightMoved, { shape: 'straight' });
  assert.equal(layoutStraight.effectiveShape, 'straight');
  assert.equal(layoutStraight.wallGeometry.left, null);
  assert.equal(layoutStraight.wallGeometry.right, null);
});
