import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_CATEGORY_ARCHETYPES,
  DEFAULT_DESIGN_CATEGORIES,
  buildInitialReadyDesigns,
  clearCategoryReadyDesignsCache,
  getCategoryArchetypes,
  getCategoryReadyDesigns,
  getDesignsForCategory,
} from '../src/utils/designCatalogEngine.js';
import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { buildCurvedIslandSpec } from '../src/utils/curvedIslandEngine.js';
import { buildDefaultCatalogs } from '../src/utils/catalogDefaults.js';
import { UNIT_TYPE_TO_TEMPLATE } from '../src/utils/unitPresets.js';

const HEX_RE = /^#[0-9a-f]{6}$/i;

test('تضمین ریاضی یکتایی ۵۵۰۰ طرح (۱۱ دسته × ۵۰۰ طرح): ۰ تکرار، ۱۲ آرکتایپ در صفحه اول، تنوع پالت و سبک درب', () => {
  clearCategoryReadyDesignsCache();

  assert.equal(DEFAULT_DESIGN_CATEGORIES.length, 11, 'باید دقیقاً ۱۱ دسته‌بندی اصلی وجود داشته باشد');
  assert.equal(Object.keys(ALL_CATEGORY_ARCHETYPES).length, 11, 'باید برای همه ۱۱ دسته‌بندی آرکتایپ تعریف شده باشد');

  const allDesigns = buildInitialReadyDesigns();
  assert.equal(allDesigns.length, 5500, `تعداد کل طرح‌ها باید دقیقاً ۵۵۰۰ باشد (فعلی: ${allDesigns.length})`);

  const globalIds = new Set();

  for (const cat of DEFAULT_DESIGN_CATEGORIES) {
    const items = getDesignsForCategory(cat.id, allDesigns);
    assert.equal(items.length, 500, `دسته ${cat.id} باید دقیقاً ۵۰۰ طرح داشته باشد (فعلی: ${items.length})`);

    const uniqueKeys = new Set();
    const uniqueTitles = new Set();
    const uniqueIds = new Set();
    const uniqueCodes = new Set();
    const archetypes = new Set();
    const palettes = new Set();
    const doorStyles = new Set();

    for (const d of items) {
      assert.ok(typeof d.uniqueKey === 'string' && d.uniqueKey.length > 10, `${cat.id}/${d.id}: uniqueKey معتبر نیست`);
      uniqueKeys.add(d.uniqueKey);
      uniqueTitles.add(d.title);
      uniqueIds.add(d.id);
      uniqueCodes.add(d.code);
      globalIds.add(d.id);
      archetypes.add(d.archetypeId);
      palettes.add(d.paletteId);
      doorStyles.add(d.doorStyle);

      // صحت هگز رنگ‌ها، ویژگی‌های بصری و کپی شدن روی unitSpec / units[]
      assert.match(d.doorColorHex || '', HEX_RE, `${cat.id}/${d.id}: doorColorHex نامعتبر`);
      assert.match(d.accentColorHex || '', HEX_RE, `${cat.id}/${d.id}: accentColorHex نامعتبر`);
      assert.match(d.carcassColorHex || '', HEX_RE, `${cat.id}/${d.id}: carcassColorHex نامعتبر`);
      assert.match(d.countertopColorHex || '', HEX_RE, `${cat.id}/${d.id}: countertopColorHex نامعتبر`);
      assert.ok(d.visualTraits && typeof d.visualTraits === 'object', `${cat.id}/${d.id}: visualTraits باید آبجکت باشد`);
      assert.ok(Array.isArray(d.tags) && d.tags.length >= 1, `${cat.id}/${d.id}: tags باید حداقل یک برچسب داشته باشد`);
      assert.ok(d.overlayMode, `${cat.id}/${d.id}: overlayMode باید مقدار داشته باشد`);
      assert.ok(d.finishId, `${cat.id}/${d.id}: finishId باید مقدار داشته باشد`);

      if (cat.id === 'full_kitchen') {
        assert.equal(d.scope, 'kitchen');
        assert.ok(Array.isArray(d.units) && d.units.length >= 6, `${cat.id}/${d.id}: آشپزخانه باید حداقل ۶ یونیت داشته باشد`);
        for (const u of d.units) {
          assert.match(u.doorColorHex || '', HEX_RE, `${cat.id}/${d.id}/${u.id}: doorColorHex روی یونیت کپی نشده`);
          assert.ok(u.visualTraits && typeof u.visualTraits === 'object', `${cat.id}/${d.id}/${u.id}: visualTraits روی یونیت کپی نشده`);
          assert.equal(u.overlayMode, d.overlayMode);
          assert.equal(u.finishId, d.finishId);
        }
      } else {
        assert.equal(d.scope, 'unit');
        assert.ok(d.unitSpec && typeof d.unitSpec === 'object', `${cat.id}/${d.id}: unitSpec موجود نیست`);
        assert.equal(d.unitSpec.doorColorHex, d.doorColorHex);
        assert.equal(d.unitSpec.accentColorHex, d.accentColorHex);
        assert.equal(d.unitSpec.carcassColorHex, d.carcassColorHex);
        assert.equal(d.unitSpec.countertopColorHex, d.countertopColorHex);
        assert.equal(d.unitSpec.overlayMode, d.overlayMode);
        assert.equal(d.unitSpec.finishId, d.finishId);
        assert.equal(d.unitSpec.archetypeId, d.archetypeId);
        assert.equal(d.unitSpec.paletteId, d.paletteId);
        assert.deepEqual(d.unitSpec.visualTraits, d.visualTraits);
      }
    }

    assert.equal(uniqueKeys.size, 500, `${cat.id}: باید ۵۰۰/۵۰۰ اثرانگشت یکتا باشد (فعلی: ${uniqueKeys.size})`);
    assert.equal(uniqueTitles.size, 500, `${cat.id}: باید ۵۰۰/۵۰۰ عنوان یکتا باشد (فعلی: ${uniqueTitles.size})`);
    assert.equal(uniqueIds.size, 500, `${cat.id}: باید ۵۰۰ شناسه یکتا باشد`);
    assert.equal(uniqueCodes.size, 500, `${cat.id}: باید ۵۰۰ کد یکتا باشد`);
    assert.ok(archetypes.size >= 12, `${cat.id}: باید حداقل ۱۲ آرکتایپ متمایز پوشش داده شود (فعلی: ${archetypes.size})`);
    assert.ok(palettes.size >= 12, `${cat.id}: باید حداقل ۱۲ پالت رنگی متمایز پوشش داده شود (فعلی: ${palettes.size})`);
    assert.ok(doorStyles.size >= 4, `${cat.id}: باید حداقل ۴ سبک درب متمایز پوشش داده شود (فعلی: ${doorStyles.size})`);

    // صفحه اول (۱۲ کارت اول): باید ۱۲ آرکتایپ کاملاً متفاوت و ۱۲ پالت متفاوت نمایش دهد
    const page1 = items.slice(0, 12);
    const page1Archetypes = new Set(page1.map((d) => d.archetypeId));
    const page1Palettes = new Set(page1.map((d) => d.paletteId));
    assert.equal(page1Archetypes.size, 12, `${cat.id}: ۱۲ کارت اول باید دقیقاً ۱۲ آرکتایپ متمایز داشته باشند (فعلی: ${page1Archetypes.size})`);
    assert.equal(page1Palettes.size, 12, `${cat.id}: ۱۲ کارت اول باید دقیقاً ۱۲ پالت رنگی متمایز داشته باشند (فعلی: ${page1Palettes.size})`);
  }

  assert.equal(globalIds.size, 5500, 'همه ۵۵۰۰ شناسه در کل کاتالوگ باید به صورت سراسری یکتا باشند');
});

test('ساخت مهندسی نمونه از همه ۱۰ دسته‌بندی تک‌یونیتی (۳۰ طرح نمونه) و آشپزخانه کامل (۳ چیدمان نمونه)', () => {
  const catalogs = buildDefaultCatalogs();
  const sampleIndices = [0, 167, 499];

  const buildUnitSpecChecked = (spec, label) => {
    const isCurved = spec.unitType === 'curved_island' || Boolean(spec.curvedConfig);
    const built = isCurved
      ? buildCurvedIslandSpec(
          {
            ...spec.curvedConfig,
            length: spec.width || spec.curvedConfig?.length || 2200,
            depth: spec.depth || spec.curvedConfig?.depth || 950,
            height: spec.height || spec.curvedConfig?.height || 900,
          },
          catalogs
        )
      : buildUnitFromTemplate(
          spec.templateId || UNIT_TYPE_TO_TEMPLATE[spec.unitType] || 'ut_base_standard',
          spec,
          catalogs
        );

    assert.ok(built && Array.isArray(built.parts) && built.parts.length >= 3, `${label}: باید حداقل ۳ قطعه مهندسی تولید کند`);
    for (const p of built.parts) {
      assert.ok(Number(p.length) > 0, `${label}/${p.name}: length باید مثبت باشد`);
      assert.ok(Number(p.width) > 0, `${label}/${p.name}: width باید مثبت باشد`);
      assert.ok(Number(p.thickness) > 0, `${label}/${p.name}: thickness باید مثبت باشد`);
      assert.ok(Number(p.count || 1) >= 1, `${label}/${p.name}: count باید >= 1 باشد`);
    }
  };

  for (const cat of DEFAULT_DESIGN_CATEGORIES) {
    const items = getCategoryReadyDesigns(cat.id);
    for (const idx of sampleIndices) {
      const design = items[idx];
      assert.ok(design, `${cat.id}[${idx}] باید موجود باشد`);

      if (cat.id === 'full_kitchen') {
        assert.ok(Array.isArray(design.units) && design.units.length >= 6);
        design.units.forEach((u, uIdx) => {
          buildUnitSpecChecked(u, `${cat.id}[${idx}].units[${uIdx}](${u.unitType})`);
        });
      } else {
        buildUnitSpecChecked(design.unitSpec, `${cat.id}[${idx}](${design.archetypeId}/${design.unitType})`);
      }
    }
  }
});

test('آیتم ویژه CB-00، تابع getCategoryArchetypes و سرعت و مموآیز شدن تنبل دسته‌بندی‌ها', () => {
  clearCategoryReadyDesignsCache();

  // بررسی CB-00 در صدر coffee_bar
  const coffeeList = getCategoryReadyDesigns('coffee_bar');
  assert.equal(coffeeList[0].code, 'CB-00');
  assert.equal(coffeeList[0].templateId, 'ut_coffee_bar_arched');
  assert.equal(coffeeList[0].archetypeId, 'cb_arched_vitrine');
  assert.equal(coffeeList[0].overlayMode, 'inset');

  // بررسی getCategoryArchetypes برای همه دسته‌ها و alias قدیمی
  for (const cat of DEFAULT_DESIGN_CATEGORIES) {
    const archs = getCategoryArchetypes(cat.id);
    assert.equal(archs.length, 12, `${cat.id} باید ۱۲ آرکتایپ برگرداند`);
    assert.equal(new Set(archs.map((a) => a.archetypeId)).size, 12);
  }
  assert.deepEqual(getCategoryArchetypes('tv_desk'), getCategoryArchetypes('tv_console'));

  // بررسی سرعت ساخت تنبل و یکسان بودن مرجع کش
  clearCategoryReadyDesignsCache();
  const t0 = performance.now();
  const firstCall = getCategoryReadyDesigns('desks_tables');
  const coldMs = performance.now() - t0;
  const secondCall = getCategoryReadyDesigns('desks_tables');

  assert.equal(firstCall.length, 500);
  assert.strictEqual(firstCall, secondCall, 'فراخوانی دوم باید دقیقاً همان آرایه کش‌شده را برگرداند');
  assert.ok(coldMs < 250, `تولید ۵۰۰ طرح یکتا برای یک دسته باید سریع باشد (فعلی: ${coldMs.toFixed(1)}ms)`);
});
