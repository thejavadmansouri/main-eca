import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEdgeDeduction } from '../src/utils/applyEdgeDeduction.js';
import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';

test('کسر نوار برای آرایهٔ چهارطرفه ۲میل موتور قالب یونیت (درب)', () => {
  const door = {
    name: 'درب کابینت',
    width: 450,
    length: 720,
    edges: [
      { side: 'L', bandLabel: 'PVC ۲میل' },
      { side: 'T', bandLabel: 'PVC ۲میل' },
      { side: 'R', bandLabel: 'PVC ۲میل' },
      { side: 'B', bandLabel: 'PVC ۲میل' },
    ],
  };
  const [res] = applyEdgeDeduction([door], { enabled: true, defaultThickness: 2 });
  assert.equal(res.finishedWidth, 450);
  assert.equal(res.finishedHeight, 720);
  assert.equal(res.width, 446);
  assert.equal(res.height, 716);
  assert.equal(res.edgeDeducted, true);
  assert.equal(res.deductedThickness, 2);
});

test('کسر نوار برای آرایهٔ تک‌لبه ۱میل بدنه (دیواره/طبقه)', () => {
  const shelf = {
    name: 'طبقه متحرک',
    width: 560,
    length: 520,
    edges: [{ side: 'T', bandLabel: 'PVC ۱میل' }],
  };
  const [res] = applyEdgeDeduction([shelf], { enabled: true, defaultThickness: 2 });
  assert.equal(res.width, 560);
  assert.equal(res.height, 519);
  assert.equal(res.edgeDeducted, true);
  assert.equal(res.deductedThickness, 1);
});

test('آرایهٔ خالی لبه‌ها (فیبر پشت) بدون کسر باقی می‌ماند', () => {
  const back = { name: 'فیبر پشت', width: 590, length: 710, edges: [] };
  const [res] = applyEdgeDeduction([back], { enabled: true, defaultThickness: 2 });
  assert.equal(res.width, 590);
  assert.equal(res.height, 710);
  assert.equal(res.edgeDeducted, false);
});

test('شیء بولین سنتی { top, bottom, left, right } همچنان دقیق کسر می‌شود', () => {
  const part = {
    name: 'درب تک',
    width: 400,
    height: 700,
    edges: { top: true, bottom: true, left: true, right: true },
    edgeThickness: 2,
  };
  const [res] = applyEdgeDeduction([part], { enabled: true });
  assert.equal(res.width, 396);
  assert.equal(res.height, 696);
  assert.equal(res.edgeDeducted, true);
});

test('خروجی واقعی buildUnitFromTemplate در applyEdgeDeduction کسر نوار می‌گیرد', () => {
  const built = buildUnitFromTemplate('ut_base_standard', { width: 600, height: 720, depth: 560 });
  const processed = applyEdgeDeduction(built.parts, { enabled: true, defaultThickness: 2 });
  const door = processed.find((p) => p.isDoor);
  assert.ok(door, 'یونیت باید قطعه درب داشته باشد');
  assert.equal(door.edgeDeducted, true);
  assert.equal(door.width, door.finishedWidth - 4);
  assert.equal(door.height, door.finishedHeight - 4);

  const deck = processed.find((p) => p.name.includes('Deck'));
  assert.ok(deck, 'یونیت باید قطعه کف (Deck) داشته باشد');
  // bottomW = 600 - 2*18 = 564; نوار جلو (T) باید از عمق ۵۶۰ کسر شود نه از ۵۶۴
  assert.equal(deck.finishedWidth, 564);
  assert.equal(deck.finishedHeight, 560);
  assert.equal(deck.width, 564);
  assert.equal(deck.height, 559);
});

test('اولویت ضخامت هر ضلع (entry.thickness و bandLabel) بر edgeThickness کلی قطعه', () => {
  const mixedArrayPart = {
    name: 'دیواره با نوار ترکیبی',
    width: 560,
    height: 720,
    edgeThickness: 2,
    edges: [
      { side: 'L', bandLabel: 'PVC ۲میل' },
      { side: 'T', bandLabel: 'PVC ۱میل' },
      { side: 'B', thickness: 1 },
    ],
  };
  const [arrRes] = applyEdgeDeduction([mixedArrayPart], { enabled: true, defaultThickness: 2 });
  assert.equal(arrRes.width, 558); // 560 - 2
  assert.equal(arrRes.height, 718); // 720 - (1 + 1)

  const mixedObjPart = {
    name: 'دیواره شیئی با ضخامت مجزا',
    width: 560,
    height: 720,
    edgeThickness: 2,
    edges: { top: 1, bottom: 1, left: true, right: false },
  };
  const [objRes] = applyEdgeDeduction([mixedObjPart], { enabled: true, defaultThickness: 2 });
  assert.equal(objRes.width, 558); // left: true -> fallback to edgeThickness 2
  assert.equal(objRes.height, 718); // top: 1 + bottom: 1
});
