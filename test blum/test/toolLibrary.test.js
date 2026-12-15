import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_LIBRARY,
  MACHINE_PROFILES,
  findToolForOperation,
  generateGcodeHeader,
  generateGcodeFooter,
} from '../src/utils/toolLibrary.js';
import {
  computePartToolpath,
  generateToolpathPreviewSvg,
  estimateMachiningTime,
} from '../src/utils/toolpathPreview.js';

test('کتابخانهٔ ابزار شامل ابزارهای ضروری است', () => {
  const ids = TOOL_LIBRARY.map((t) => t.id);
  assert.ok(ids.includes('endmill_6'), 'فریز ⌀۶ برای برش اصلی');
  assert.ok(ids.includes('drill_35'), 'مته گازور ⌀۳۵ برای لولا');
  assert.ok(ids.includes('vbit_60'), 'تیغه V برای حکاکی');
});

test('انتخاب ابزار مناسب برای عملیات', () => {
  const drill = findToolForOperation('drill', 35);
  assert.equal(drill.diameter, 35);
  const endmill = findToolForOperation('profile_cut');
  assert.equal(endmill.type, 'endmill');
});

test('پروفایل‌های ماشین شامل GRBL و Mach3 و Fanuc هستند', () => {
  assert.ok(MACHINE_PROFILES.grbl);
  assert.ok(MACHINE_PROFILES.mach3);
  assert.ok(MACHINE_PROFILES.fanuc);
  assert.ok(MACHINE_PROFILES.ncstudio);
  assert.ok(MACHINE_PROFILES.syntec);
});

test('GRBL از G41/G42 پشتیبانی نمی‌کند ولی Mach3 و Fanuc بله', () => {
  assert.equal(MACHINE_PROFILES.grbl.supportsToolComp, false);
  assert.equal(MACHINE_PROFILES.mach3.supportsToolComp, true);
  assert.equal(MACHINE_PROFILES.fanuc.supportsToolComp, true);
});

test('هدر G-Code برای Mach3 شامل M3 و G17 است', () => {
  const profile = MACHINE_PROFILES.mach3;
  const tool = TOOL_LIBRARY[0];
  const lines = generateGcodeHeader(profile, 'MDF', { width: 2440, height: 1220 }, tool);
  const joined = lines.join('\n');
  assert.ok(joined.includes('M3'));
  assert.ok(joined.includes('G17'));
  assert.ok(joined.includes('M06'));
  assert.ok(joined.includes('MDF'));
});

test('فوتر G-Code شامل M5 و M30 است', () => {
  const profile = MACHINE_PROFILES.grbl;
  const lines = generateGcodeFooter(profile);
  const joined = lines.join('\n');
  assert.ok(joined.includes('M5'));
  assert.ok(joined.includes('M30'));
});

test('مسیر ابزار قطعه شامل کانتور با جبران شعاع است', () => {
  const part = { width: 400, height: 300, x: 100, y: 100, holes: [{ x: 50, y: 50, d: 35 }] };
  const tool = { diameter: 6 };
  const cnc = { bitDiameter: 6, tabs: 2, tabLengthMm: 8 };
  const tp = computePartToolpath(part, tool, cnc);

  const contour = tp.paths.find((p) => p.type === 'contour');
  assert.ok(contour, 'کانتور باید باشد');
  // جبران شعاع: مختصات باید ۳mm بیرون‌تر از قطعه باشد
  assert.ok(contour.points[0].x < 100 - 2, 'کانتور باید جبران‌شده باشد');
  assert.equal(contour.tabs.length, 2);
});

test('مسیر سوراخ در مسیر ابزار وجود دارد', () => {
  const part = { width: 400, height: 300, x: 0, y: 0, holes: [{ x: 50, y: 50, d: 35 }] };
  const tp = computePartToolpath(part, { diameter: 6 }, { bitDiameter: 6, tabs: 0 });
  const hole = tp.paths.find((p) => p.type === 'hole');
  assert.ok(hole);
  assert.equal(hole.shape, 'circle');
  assert.equal(hole.r, 17.5);
});

test('SVG پیش‌نمایش تولید می‌شود', () => {
  const sheet = {
    width: 2440, height: 1220, sheetNumber: 1,
    parts: [
      { name: 'قطعه ۱', width: 400, height: 300, x: 20, y: 20, holes: [{ x: 50, y: 50, d: 35 }], grooves: [] },
      { name: 'قطعه ۲', width: 500, height: 400, x: 450, y: 20, holes: [], grooves: [] },
    ],
  };
  const result = generateToolpathPreviewSvg(sheet, TOOL_LIBRARY[0], { bitDiameter: 6, tabs: 2 });
  assert.ok(result, 'SVG باید تولید شود');
  assert.ok(result.svg.includes('svg'));
  assert.ok(result.svg.includes('circle'), 'سوراخ باید در SVG باشد');
  assert.ok(result.svg.includes('polyline'), 'کانتور باید در SVG باشد');
  assert.equal(result.partCount, 2);
});

test('برآورد زمان ماشین‌کاری منطقی است', () => {
  const sheet = {
    width: 2440, height: 1220,
    parts: [
      { width: 600, height: 400, x: 0, y: 0, holes: [{ x: 50, y: 50, d: 35 }], grooves: [] },
    ],
  };
  const est = estimateMachiningTime(sheet, { feedCut: 4500 }, { bitDiameter: 6, passes: 2 });
  assert.ok(est.minutes > 0, 'زمان باید مثبت باشد');
  assert.ok(est.cutLengthM > 0, 'طول مسیر باید مثبت باشد');
});
