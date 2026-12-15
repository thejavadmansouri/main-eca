import test from 'node:test';
import assert from 'node:assert/strict';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import { buildCadBlueprintDxfString } from '../src/utils/cadDraftingEngine.js';
import { serializeProject, applyProject } from '../src/utils/projectIo.js';
import { DEFAULT_TARIFFS, calculateProjectPricing } from '../src/utils/pricingEngine.js';
import {
  normalizeLocalizedDigits,
  parseLocalizedNumber,
  clampNumericValue,
} from '../src/utils/numericInput.js';

test('computeKitchenLayout ستون‌های معماری را برمی‌گرداند و برخورد با یونیت را تشخیص می‌دهد', () => {
  const units = [
    { id: 'u1', title: 'زمینی ۶۰۰', category: 'base', wallSide: 'back', width: 800, height: 850, depth: 560 },
    { id: 'u2', title: 'دیوار چپ', category: 'base', wallSide: 'left', width: 600, height: 850, depth: 560 },
  ];
  const room = {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 3930,
    ceilingHeightMm: 2800,
    columns: [
      { id: 'c1', wallSide: 'back', offsetMm: 200, widthMm: 350, depthMm: 350, heightMm: 2800, label: 'ستون ۱' },
      { id: 'c2', wallSide: 'left', offsetMm: 2000, widthMm: 300, depthMm: 300, heightMm: 2800, label: 'ستون ۲' },
    ],
  };
  const layout = computeKitchenLayout(units, room);
  assert.equal(layout.room.columns.length, 2);
  assert.equal(layout.leftSpanMm, 3930);
  const colWarn = layout.collisionWarnings.find((w) => w.openingKind === 'column');
  assert.ok(colWarn, 'برخورد یونیت با ستون اول باید هشدار تولید کند');
  assert.equal(colWarn.unitId, 'u1');
});

test('buildCadBlueprintDxfString شامل لایه‌های دیوار، ستون، بازشو و یونیت‌ها است', () => {
  const units = [
    { id: 'u1', title: 'زمینی اصلی', category: 'base', wallSide: 'back', width: 800, height: 850, depth: 560 },
    { id: 'u2', title: 'هوایی چپ', category: 'wall', wallSide: 'left', width: 600, height: 720, depth: 340 },
  ];
  const room = {
    shape: 'l_shape',
    backWallMm: 4200,
    leftWallMm: 3000,
    openings: [{ id: 'op1', kind: 'window', wallSide: 'back', offsetMm: 1000, widthMm: 1200 }],
    columns: [{ id: 'col1', wallSide: 'back', offsetMm: 3000, widthMm: 350, depthMm: 350, label: 'COL1' }],
  };
  const dxf = buildCadBlueprintDxfString([], units, room);
  assert.ok(dxf.includes('SECTION\n2\nTABLES'), 'هدر TABLES باید در DXF باشد');
  assert.ok(dxf.includes('CAD_WALLS'));
  assert.ok(dxf.includes('CAD_COLUMNS'));
  assert.ok(dxf.includes('CAD_OPENINGS'));
  assert.ok(dxf.includes('KITCHEN_UNITS'));
  assert.ok(dxf.includes('KITCHEN_WALL_UNITS'));
  assert.ok(dxf.endsWith('EOF'));
});

test('serializeProject و applyProject ستون‌ها و متریال سراسری پروژه را حفظ می‌کنند', () => {
  const state = {
    orderList: [],
    wallUnits: [],
    roomConfig: {
      shape: 'u_shape',
      backWallMm: 4500,
      leftWallMm: 3930,
      rightWallMm: 3200,
      columns: [{ id: 'c1', wallSide: 'back', offsetMm: 500, widthMm: 350, depthMm: 350 }],
    },
    projectMaterials: {
      carcassMaterialId: 'walnut_18',
      doorMaterialId: 'oak_18',
      backType: 'mdf_8',
    },
    catalogs: { materials: [] },
  };
  const pkg = serializeProject(state, { title: 'پروژه فاز ۱' });
  const restored = applyProject(pkg);
  assert.equal(restored.ok, true);
  assert.equal(restored.data.roomConfig.columns.length, 1);
  assert.equal(restored.data.roomConfig.leftWallMm, 3930);
  assert.equal(restored.data.projectMaterials.carcassMaterialId, 'walnut_18');
  assert.equal(restored.data.projectMaterials.backType, 'mdf_8');
});

test('calculateProjectPricing خدمات سفارشی CNC و ورق خام جدید را محاسبه می‌کند', () => {
  const customSheetId = 'sheet_poya_wood';
  const customTariffs = {
    ...DEFAULT_TARIFFS,
    sheetPrices: { ...DEFAULT_TARIFFS.sheetPrices, [customSheetId]: 4000000 },
    customSheets: [{ id: customSheetId, label: 'پویا طرح چوب', thickness: 18, pricePerSheet: 4000000 }],
    customServices: [
      { id: 'svc_carve', name: 'حکاکی کلاسیک', category: 'CNC', unit: 'عدد', rate: 250000, quantity: 3, enabled: true },
      { id: 'svc_off', name: 'خدمت غیرفعال', category: 'CNC', unit: 'عدد', rate: 500000, quantity: 2, enabled: false },
    ],
  };
  const orders = [
    {
      id: 'o1',
      quantity: 1,
      totalArea: 2.0,
      totalPvc1mm: 0,
      totalPvc2mm: 0,
      parts: [{ length: 1000, width: 2000, count: 1, materialId: customSheetId }],
    },
  ];
  const res = calculateProjectPricing(orders, null, customTariffs, { currencyUnit: 'TOMAN' });
  assert.equal(res.sheetUsage[customSheetId].totalCost, 4000000);
  assert.equal(res.servicesBreakdown.customServicesTotal, 750000);
  assert.equal(res.servicesBreakdown.customServices.length, 1);
});

test('numericInput ارقام انگلیسی و فارسی را بدون پرش در حین پاک کردن پارس و محدودسازی می‌کند', () => {
  assert.equal(normalizeLocalizedDigits('۵۵۰۳'), '5503');
  assert.equal(normalizeLocalizedDigits('٢٫۵'), '2.5');
  assert.equal(Number.isNaN(parseLocalizedNumber('')), true);
  assert.equal(Number.isNaN(parseLocalizedNumber('-')), true);
  assert.equal(parseLocalizedNumber('5503'), 5503);
  assert.equal(parseLocalizedNumber('۵۵۰۳'), 5503);
  assert.equal(parseLocalizedNumber('۲٫۵', { allowDecimal: true }), 2.5);
  assert.equal(parseLocalizedNumber('-۱۲', { allowNegative: true }), -12);
  assert.equal(clampNumericValue(5503, { min: 600, max: 25000 }), 5503);
  assert.equal(clampNumericValue(10, { min: 50, max: 10000 }), 50);
  assert.equal(clampNumericValue(2.5, { min: 0, max: 10, allowDecimal: true }), 2.5);
});

test('wallGeometry طول دیوارها را دقیقاً از داخل دیوار (کنج داخلی) تا لبه پایانی محاسبه می‌کند', () => {
  const straight = computeKitchenLayout([], { shape: 'straight', backWallMm: 5503 });
  assert.equal(straight.wallGeometry.back.rect.width, 5503);
  assert.equal(straight.wallGeometry.back.innerLengthMm, 5503);
  assert.equal(straight.wallGeometry.left, null);

  const lShape = computeKitchenLayout([], { shape: 'l_shape', backWallMm: 5503, leftWallMm: 3930 });
  const backRightEdge = lShape.wallGeometry.back.rect.x + lShape.wallGeometry.back.rect.width;
  assert.equal(backRightEdge, 5503 / 2);
  assert.equal(backRightEdge - lShape.wallGeometry.back.innerStart.x, 5503);
  const leftEndEdge = lShape.wallGeometry.left.rect.y + lShape.wallGeometry.left.rect.height;
  assert.equal(leftEndEdge - lShape.wallGeometry.left.innerStart.y, 3930);

  const uShape = computeKitchenLayout([], { shape: 'u_shape', backWallMm: 2000, leftWallMm: 1500, rightWallMm: 1600 });
  assert.equal(uShape.backSpanMm, 2000);
  assert.equal(uShape.leftSpanMm, 1500);
  assert.equal(uShape.rightSpanMm, 1600);
  assert.equal(uShape.wallGeometry.back.innerLengthMm, 2000);
  assert.equal(uShape.wallGeometry.left.innerLengthMm, 1500);
  assert.equal(uShape.wallGeometry.right.innerLengthMm, 1600);
});
