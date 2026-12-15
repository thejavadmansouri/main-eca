/**
 * تست‌های موتور متریال PBR — نگاشت متریال کارگاه به پارامترهای فیزیکی سه‌بعدی
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolvePbr,
  pbrKindLabelFa,
  PBR_FINISH_PRESETS,
  PBR_MATERIAL_KINDS,
} from '../src/utils/pbrMaterials.js';
import { MATERIALS_CATALOG } from '../src/utils/materialsConfig.js';

test('هایگلاس — فینیش gloss با roughness بسیار پایین و بازتاب بالا', () => {
  const pbr = resolvePbr('highgloss_16');
  assert.equal(pbr.kind, 'gloss');
  assert.ok(pbr.roughness <= 0.1, 'هایگلاس باید براق باشد');
  assert.ok(pbr.envMapIntensity > 1, 'بازتاب محیطی باید بیشتر از ۱ باشد');
  assert.equal(pbr.known, true);
});

test('بلوط و گردو — فینیش wood با نوع تکسچر رگه', () => {
  const oak = resolvePbr('oak_18');
  assert.equal(oak.kind, 'wood');
  assert.equal(oak.woodType, 'oak');
  assert.equal(oak.metalness, 0);

  const walnut = resolvePbr('walnut_18');
  assert.equal(walnut.kind, 'wood');
  assert.equal(walnut.woodType, 'walnut');
});

test('سنگ مرمر و کوارتز — فینیش stone با roughness پایین', () => {
  const marble = resolvePbr('marble_black');
  assert.equal(marble.kind, 'stone');
  assert.ok(marble.roughness < 0.25);
  const quartz = resolvePbr('quartz_white');
  assert.equal(quartz.kind, 'stone');
});

test('آلومینیوم برنز — فینیش metal با metalness بالا', () => {
  const pbr = resolvePbr('alum_bronze');
  assert.equal(pbr.kind, 'metal');
  assert.ok(pbr.metalness >= 0.8);
});

test('شیشه دودی — فینیش glass', () => {
  const pbr = resolvePbr('glass_smoked');
  assert.equal(pbr.kind, 'glass');
  assert.ok(pbr.roughness <= 0.1);
});

test('متریال ناشناخته — رنگ fallback و فینیش satin', () => {
  const pbr = resolvePbr('custom_unknown_42', '#abc123');
  assert.equal(pbr.known, false);
  assert.equal(pbr.color, '#abc123');
  assert.equal(pbr.kind, 'satin');
  assert.equal(pbr.roughness, PBR_FINISH_PRESETS.satin.roughness);
});

test('kindOverride — اجبار فینیش سنگ مستقل از متریال', () => {
  const pbr = resolvePbr('oak_18', '#000', { kindOverride: 'stone' });
  assert.equal(pbr.kind, 'stone');
  assert.equal(pbr.roughness, PBR_FINISH_PRESETS.stone.roughness);
  // رنگ همچنان از کاتالوگ می‌آید (چون متریال شناخته‌شده است)
  assert.notEqual(pbr.color, '#000');
});

test('همهٔ متریال‌های کاتالوگ نگاشت PBR دارند', () => {
  const missing = Object.keys(MATERIALS_CATALOG).filter((id) => !PBR_MATERIAL_KINDS[id]);
  assert.deepEqual(missing, [], `متریال بدون فینیش: ${missing.join(', ')}`);
});

test('برچسب فارسی فینیش', () => {
  assert.equal(pbrKindLabelFa('gloss'), 'هایگلاس');
  assert.equal(pbrKindLabelFa('wood'), 'روکش چوب');
  assert.equal(pbrKindLabelFa('metal'), 'فلزی');
  assert.equal(pbrKindLabelFa('anything'), 'استاندارد');
});
