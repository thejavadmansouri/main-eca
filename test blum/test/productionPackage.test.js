import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductionPackage, PACKAGE_SCHEMA, PACKAGE_VERSION } from '../src/utils/productionPackage.js';

const store = {
  orderList: [
    {
      id: 'o1',
      title: 'کابینت زمینی ۶۰۰',
      itemType: 'unit_template',
      quantity: 2,
      width: 600,
      height: 720,
      depth: 560,
      thickness: 18,
      materialId: 'white_16',
      parts: [
        { id: 'p1', name: 'دیواره', length: 620, width: 560, thickness: 16, count: 2, materialId: 'white_16', grainDirection: 'vertical', role: 'carcass', productionRoute: [{ id: 'cut', code: 'SAW', title: 'برش', active: true }, { id: 'banding', code: 'EDGE', title: 'نوار', active: true }] },
        { id: 'p2', name: 'درب', length: 680, width: 290, thickness: 18, count: 2, materialId: 'oak_18', grainDirection: 'vertical', isDoor: true, _hingeCount: 2, productionRoute: [{ id: 'cut', code: 'SAW', title: 'برش', active: true }] },
      ],
      hardwareList: [{ id: 'hw_hinge', label: 'لولا', qty: 4, unit: 'عدد' }],
      accessoriesList: [{ name: 'نوار PVC', qty: 3, unit: 'متر' }],
      productionSummary: [{ id: 'cut', code: 'SAW', title: 'برش', partsCount: 4 }],
      recipeConfig: { width: 600, height: 720, depth: 560, thickness: 18, carcassThickness: 16, backThickness: 4, backMode: 'GROOVED' },
    },
  ],
  wallUnits: [{ id: 'w1', unitType: 'base_standard', width: 600 }],
  roomConfig: { shape: 'straight', backWallMm: 3600, ceilingHeightMm: 2800 },
  catalogs: null,
  cutPartsStatus: { p1: { isCut: true, cutAt: '2026-12-05' } },
  stationPartsStatus: { p1: { banding: true } },
  nestingResult: null,
};

test('پکیج تولید با ساختار کامل تولید می‌شود', () => {
  const pkg = buildProductionPackage(store);
  assert.equal(pkg.schema, PACKAGE_SCHEMA);
  assert.equal(pkg.version, PACKAGE_VERSION);
  assert.ok(pkg.generatedAt);
  assert.equal(pkg.counts.orders, 1);
  assert.equal(pkg.counts.productionParts > 0, true);
  assert.ok(pkg.stationSummary.length > 0);
  assert.ok(pkg.productionRows.length > 0);
});

test('وضعیت ایستگاه‌ها در ردیف‌های تولید منعکس می‌شود', () => {
  const pkg = buildProductionPackage(store);
  const sawRow = pkg.productionRows.find((r) => r.partKey === 'p1');
  assert.ok(sawRow, 'قطعه p1 باید وجود داشته باشد');
  assert.equal(sawRow.stationDone.cut, true);
  assert.equal(sawRow.stationDone.banding, true);
});

test('BOM یراق تجمیع‌شده درست است', () => {
  const pkg = buildProductionPackage(store);
  const hinge = pkg.hardwareAndAccessories.hardware.find((h) => h.id === 'hw_hinge');
  assert.ok(hinge);
  assert.equal(hinge.qty, 8); // 4 × 2 (تیراژ)
});

test('در نبود نستینگ، nestingSummary برابر null است', () => {
  const pkg = buildProductionPackage(store);
  assert.equal(pkg.nestingSummary, null);
});
