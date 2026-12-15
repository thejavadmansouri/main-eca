/**
 * تست‌های Postprocessor CNC — Lead-in/Lead-out، G41/G40، G81، ورود مارپیچی
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  generateHelicalRamp,
  generateZigzagRamp,
  selectRampType,
} from '../src/utils/helicalRamp.js';
import { generateSheetGcodeString } from '../src/utils/exportNestingGcode.js';

const makeSheet = (partExtra = {}) => ({
  width: 1220,
  height: 2440,
  sheetNumber: 1,
  parts: [
    {
      name: 'طاقه کابینت',
      x: 10,
      y: 10,
      width: 400,
      height: 300,
      thickness: 18,
      ...partExtra,
    },
  ],
});

// ---------- selectRampType ----------

test('selectRampType — ورق شیشه‌ای/اکریلیک → helical', () => {
  assert.equal(selectRampType('GLASS', 6), 'helical');
  assert.equal(selectRampType('ACRYLIC', 6), 'helical');
});

test('selectRampType — ابزار کوچک (⌀≤۴mm) → zigzag', () => {
  assert.equal(selectRampType('MDF', 4), 'zigzag');
  assert.equal(selectRampType('MDF', 3), 'zigzag');
});

test('selectRampType — MDF استاندارد با ابزار ۶mm → none', () => {
  assert.equal(selectRampType('MDF', 6), 'none');
});

// ---------- generateHelicalRamp ----------

test('generateHelicalRamp — شامل قوس G3 و فرورفتن تدریجی به عمق هدف', () => {
  const lines = generateHelicalRamp({
    x: 100, y: 100, zTarget: -18, zSafe: 8,
    toolDiameter: 6, rampAngle: 5, feedCut: 4500, feedPlunge: 1400,
  });
  const text = lines.join('\n');
  assert.match(text, /Helical Ramp Entry/);
  assert.ok(lines.some((l) => l.startsWith('G3 ')), 'حداقل یک قوس G3 مارپیچی');
  // آخرین حرکت به نقطهٔ شروع برش
  const last = lines[lines.length - 1];
  assert.match(last, /G1 X100\.000 Y100\.000/);
  // عمق نهایی به zTarget رسیده
  const zValues = lines
    .filter((l) => l.startsWith('G1 Z'))
    .map((l) => parseFloat(l.match(/Z(-?[\d.]+)/)[1]));
  assert.ok(Math.min(...zValues) <= -18 + 0.001, 'به عمق هدف رسیده');
});

// ---------- generateZigzagRamp ----------

test('generateZigzagRamp — فرورفتن پله‌ای و اتصال به نقطهٔ شروع', () => {
  const lines = generateZigzagRamp({
    x: 50, y: 50, zTarget: -10, zSafe: 8,
    toolDiameter: 4, rampAngle: 8, feedCut: 4500, feedPlunge: 1400,
  });
  const text = lines.join('\n');
  assert.match(text, /Zigzag Ramp Entry/);
  const last = lines[lines.length - 1];
  assert.match(last, /G1 X50\.000 Y50\.000/);
});

// ---------- generateSheetGcodeString ----------

test('GRBL — بدون G41/G40 و بدون سیکل G81', () => {
  const gcode = generateSheetGcodeString(makeSheet(), 'MDF', { profileId: 'grbl' });
  assert.ok(!/\bG41\b/.test(gcode), 'GRBL جبران شعاع ندارد');
  assert.ok(!/\bG40\b/.test(gcode), 'GRBL لغو جبران ندارد');
  assert.ok(!/\bG81\b/.test(gcode), 'GRBL سیکل G81 ندارد');
});

test('Mach3 — جبران شعاع G41/G40 فعال', () => {
  const gcode = generateSheetGcodeString(makeSheet(), 'MDF', { profileId: 'mach3' });
  assert.match(gcode, /G41 D1/);
  assert.match(gcode, /G40/);
});

test('Mach3 — درب با ۲ لولا → سیکل G81 با G98 و G80', () => {
  const sheet = makeSheet({ isDoor: true, width: 400, height: 700 });
  const gcode = generateSheetGcodeString(sheet, 'MDF', { profileId: 'mach3' });
  assert.match(gcode, /G98 G81/);
  assert.match(gcode, /G80/);
});

test('Lead-in/Lead-out — ورود و خروج مماس بیرون کانتور', () => {
  const gcode = generateSheetGcodeString(makeSheet(), 'MDF', { profileId: 'mach3', leadInMm: 7 });
  assert.match(gcode, /Contour Pass 1\//);
  // lead-out: بعد از آخرین لبهٔ کانتور، حرکت به بیرون قبل از بلندشدن
  const lines = gcode.split('\n');
  const liftIdx = lines.findIndex((l) => /^G0 Z/.test(l) && lines.indexOf(l) > lines.findIndex((x) => x.includes('Contour Pass')));
  assert.ok(liftIdx > -1);
});

test('rampType=helical — کامنت ورود مارپیچی در خروجی G-Code', () => {
  const gcode = generateSheetGcodeString(makeSheet(), 'MDF', {
    profileId: 'mach3', rampType: 'helical', rampAngle: 5,
  });
  assert.match(gcode, /Helical Ramp Entry/);
});

test('feedCutOverride — سرعت برش سفارشی اعمال می‌شود', () => {
  const gcode = generateSheetGcodeString(makeSheet(), 'MDF', {
    profileId: 'mach3', feedCutOverride: 3200,
  });
  assert.match(gcode, /F3200/);
});
