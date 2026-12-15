import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_DESIGN_CATEGORIES,
  buildInitialReadyDesigns,
  buildDesignProductionStages,
  getDesignsForCategory,
  resolveDesignCategoryId,
  summarizeDesignProduction,
} from '../src/utils/designCatalogEngine.js';
import {
  TEMPLATE_BUILDERS,
  buildUnitFromTemplate,
} from '../src/utils/unitTemplateEngine.js';
import { buildDefaultCatalogs } from '../src/utils/catalogDefaults.js';
import { UNIT_TYPE_TO_TEMPLATE } from '../src/utils/unitPresets.js';
import {
  buildKardoStep2Payload,
  parseEmbedParams,
} from '../src/utils/kardoWizardBridge.js';
import { runNestingOptimization } from '../src/utils/nestingEngine.js';
import { getPartRoute } from '../src/utils/routingEngine.js';

const NEW_15_BUILDERS = [
  'ut_desk_office',
  'ut_desk_executive',
  'ut_desk_l_shaped',
  'ut_table_dining',
  'ut_table_meeting',
  'ut_table_bar',
  'ut_table_coffee',
  'ut_tv_console',
  'ut_tv_wall',
  'ut_console_vanity',
  'ut_bathroom_vanity',
  'ut_shoe_cabinet',
  'ut_reception_counter',
  'ut_wardrobe_sliding',
  'ut_island_l_shape',
];

const CANONICAL_ALLOWED = new Set([
  'SAW',
  'VENEER_PRESS',
  'EDGE',
  'CNC',
  'SANDING',
  'GLUE',
  'VACUUM',
  'TRIM',
  'PAINT',
  'GLASS',
  'ASSM',
  'QC_PACK',
]);

test('کاتالوگ ۵۵۰۰+ یونیت: ۱۱ دسته‌بندی فارسی و حداقل ۵۰۰ طرح متمایز در هر دسته + سازگاری tv_desk', () => {
  assert.equal(DEFAULT_DESIGN_CATEGORIES.length, 11, 'باید دقیقاً ۱۱ دسته‌بندی اصلی وجود داشته باشد');

  const allDesigns = buildInitialReadyDesigns();
  assert.ok(allDesigns.length >= 5500, `مجموع طرح‌های آماده باید >= 5500 باشد (فعلی: ${allDesigns.length})`);

  const countByCat = new Map();
  allDesigns.forEach((d) => {
    countByCat.set(d.categoryId, (countByCat.get(d.categoryId) || 0) + 1);
  });

  DEFAULT_DESIGN_CATEGORIES.forEach((cat) => {
    const count = countByCat.get(cat.id) || 0;
    assert.ok(count >= 500, `دسته‌بندی ${cat.id} باید حداقل ۵۰۰ طرح داشته باشد (فعلی: ${count})`);
  });

  // سازگاری عقب‌رو برای شناسه قدیمی tv_desk
  assert.equal(resolveDesignCategoryId('tv_desk'), 'tv_console');
  const legacyTv = getDesignsForCategory('tv_desk', allDesigns);
  assert.ok(legacyTv.length >= 500, 'فراخوانی tv_desk باید به tv_console نگاشت شود');

  // بررسی استفاده از سازنده‌های واقعی در دسته‌های جدید
  const deskDesigns = getDesignsForCategory('desks_tables', allDesigns);
  assert.ok(deskDesigns.some((d) => d.templateId === 'ut_desk_office'));
  assert.ok(deskDesigns.some((d) => d.templateId === 'ut_desk_executive'));
  assert.ok(deskDesigns.some((d) => d.templateId === 'ut_table_dining'));
  assert.ok(deskDesigns.some((d) => d.templateId === 'ut_table_meeting'));

  const vanityDesigns = getDesignsForCategory('vanity_entry', allDesigns);
  assert.ok(vanityDesigns.some((d) => d.templateId === 'ut_bathroom_vanity'));
  assert.ok(vanityDesigns.some((d) => d.templateId === 'ut_shoe_cabinet'));

  const commercialDesigns = getDesignsForCategory('commercial_counter', allDesigns);
  assert.ok(commercialDesigns.some((d) => d.templateId === 'ut_reception_counter'));
  assert.ok(commercialDesigns.some((d) => d.templateId === 'ut_table_bar'));
});

test('همه ۱۵ سازنده مهندسی جدید: قطعات معتبر، ابعاد مثبت، یراق BOM، عملیات CNC و کدهای استاندارد ایستگاه', () => {
  const catalogs = buildDefaultCatalogs();

  NEW_15_BUILDERS.forEach((tplId) => {
    assert.equal(typeof TEMPLATE_BUILDERS[tplId], 'function', `${tplId} باید در TEMPLATE_BUILDERS ثبت شده باشد`);
    const meta = catalogs.unitTemplates.find((t) => t.id === tplId);
    assert.ok(meta, `${tplId} باید در DEFAULT_UNIT_TEMPLATES ثبت شده باشد`);
    assert.equal(UNIT_TYPE_TO_TEMPLATE[meta.unitType], tplId, `UNIT_TYPE_TO_TEMPLATE[${meta.unitType}] باید به ${tplId} اشاره کند`);

    const built = buildUnitFromTemplate(tplId, {}, catalogs);
    assert.ok(built.parts.length >= 4, `${tplId} باید حداقل ۴ قطعه مهندسی تولید کند`);
    assert.ok(built.hardwareList.length >= 2, `${tplId} باید لیست یراق BOM معتبر تولید کند`);

    let hasAnyCncPart = false;
    built.parts.forEach((p) => {
      assert.ok(Number(p.length) > 0, `${tplId}/${p.name}: length باید مثبت باشد`);
      assert.ok(Number(p.width) > 0, `${tplId}/${p.name}: width باید مثبت باشد`);
      assert.ok(Number(p.thickness) > 0, `${tplId}/${p.name}: thickness باید مثبت باشد`);
      assert.ok(Number(p.count) >= 1, `${tplId}/${p.name}: count باید >= 1 باشد`);
      assert.ok(Array.isArray(p.canonicalStationCodes) && p.canonicalStationCodes.length >= 2);
      p.canonicalStationCodes.forEach((code) => {
        assert.ok(CANONICAL_ALLOWED.has(code), `${tplId}/${p.name}: کد ایستگاه ناشناخته ${code}`);
      });

      if (p.hasCNC) hasAnyCncPart = true;

      // قانون قطعی: فیبر پشت بدون لبه هرگز نباید EDGE یا CNC بگیرد
      if (p.role === 'back_panel' && Array.isArray(p.edges) && p.edges.length === 0) {
        assert.equal(p.canonicalStationCodes.includes('EDGE'), false, `${tplId}/${p.name}: فیبر نباید EDGE بگیرد`);
        assert.equal(p.canonicalStationCodes.includes('CNC'), false, `${tplId}/${p.name}: فیبر نباید CNC بگیرد`);
        assert.deepEqual(p.canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK']);
      }
    });

    assert.equal(hasAnyCncPart, true, `${tplId} باید حداقل یک عملیات CNC مهندسی (داکت کابل/پریز/لگن/شیار/فارسی‌بر/غلطک) تولید کند`);
  });

  // بررسی ویژگی‌های تخصصی کلیدی در سازنده‌های خاص
  const deskOffice = buildUnitFromTemplate('ut_desk_office', {}, catalogs);
  const deskTop = deskOffice.parts.find((p) => p.holes?.some((h) => h.d === 60));
  assert.ok(deskTop, 'میز کار باید سوراخ عبور کابل ۶۰ میل CNC روی صفحه داشته باشد');

  const deskL = buildUnitFromTemplate('ut_desk_l_shaped', {}, catalogs);
  const totalGrommets = deskL.parts.reduce((s, p) => s + (p.holes || []).filter((h) => h.d === 60).length, 0);
  assert.equal(totalGrommets, 2, 'میز ال باید ۲ عدد سوراخ عبور کابل ۶۰ میل داشته باشد');

  const vanity = buildUnitFromTemplate('ut_bathroom_vanity', {}, catalogs);
  assert.equal(vanity.config.carcassMaterialId, 'pvc_16', 'روشویی حمام باید پیش‌فرض PVC ضدآب ۱۶ میل باشد');
  assert.ok(vanity.parts.some((p) => p.cutouts?.some((c) => c.label.includes('لگن'))), 'روشویی باید برش CNC لگن داشته باشد');
  assert.ok(vanity.parts.some((p) => p.cutouts?.some((c) => c.label.includes('سیفون'))), 'روشویی باید کشو U-شکل عبور سیفون داشته باشد');

  const sliding = buildUnitFromTemplate('ut_wardrobe_sliding', {}, catalogs);
  assert.ok(sliding.hardwareList.some((h) => h.id === 'hw_sliding_track'), 'کمد ریلی باید یراق ریل آلومینیومی در BOM داشته باشد');
});

test('مسیرهای تولید کارگاهی: VENEER_PRESS، GLUE + VACUUM، SANDING + PAINT، GLASS و معافیت کامل فیبر بدون لبه', () => {
  const catalogs = buildDefaultCatalogs();

  // ۱. روکش طبیعی + پرس روکش (VENEER_PRESS)
  const veneerDesk = buildUnitFromTemplate('ut_desk_executive', {
    finishId: 'finish_veneer_press',
    requiresVeneerPress: true,
  }, catalogs);
  const topVeneer = veneerDesk.parts.find((p) => p.role === 'countertop');
  assert.ok(topVeneer.canonicalStationCodes.includes('VENEER_PRESS'), 'روکش طبیعی باید ایستگاه VENEER_PRESS بگیرد');
  const fiberVeneer = veneerDesk.parts.find((p) => p.role === 'back_panel');
  assert.deepEqual(fiberVeneer.canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK'], 'فیبر پشت حتی با فینیش پرس روکش فقط SAW→ASSM→QC_PACK است');

  // ۲. وکیوم / ممبران (GLUE + VACUUM)
  const vacuumCabinet = buildUnitFromTemplate('ut_shoe_cabinet', {
    doorMaterialId: 'raw_18',
    doorStyle: 'shaker',
    finishId: 'finish_vacuum',
  }, catalogs);
  const vacuumDoor = vacuumCabinet.parts.find((p) => p.isDoor);
  assert.ok(vacuumDoor.canonicalStationCodes.includes('GLUE'), 'وکیوم باید ایستگاه GLUE داشته باشد');
  assert.ok(vacuumDoor.canonicalStationCodes.includes('VACUUM'), 'وکیوم باید ایستگاه VACUUM داشته باشد');

  // ۳. رنگ پلی‌اورتان (SANDING + PAINT)
  const paintVanity = buildUnitFromTemplate('ut_console_vanity', {
    doorMaterialId: 'raw_18',
    finishId: 'finish_polyurethane',
  }, catalogs);
  const paintTop = paintVanity.parts.find((p) => p.role === 'countertop');
  assert.ok(paintTop.canonicalStationCodes.includes('SANDING'), 'رنگ پلی‌اورتان باید SANDING داشته باشد');
  assert.ok(paintTop.canonicalStationCodes.includes('PAINT'), 'رنگ پلی‌اورتان باید PAINT داشته باشد');

  // ۴. شیشه و آلومینیوم (GLASS)
  const glassWall = buildUnitFromTemplate('ut_wall_alu_glass', {}, catalogs);
  const glassDoor = glassWall.parts.find((p) => p.materialType === 'alu_glass' || p.hasGlassRebate);
  assert.ok(glassDoor.canonicalStationCodes.includes('GLASS'), 'درب شیشه‌ای/آلومینیومی باید ایستگاه GLASS بگیرد');

  // ۵. بررسی هماهنگی routingEngine و designCatalogEngine
  const routeCheck = getPartRoute(topVeneer, catalogs);
  assert.ok(routeCheck.canonicalStationCodes.includes('VENEER_PRESS'));
  const summaryVeneer = summarizeDesignProduction({ unitType: 'desk_executive', finishId: 'finish_veneer_press', requiresVeneerPress: true });
  assert.equal(summaryVeneer.hasVeneerPress, true);
  assert.match(summaryVeneer.stageShort, /پرس روکش/);

  const stages = buildDesignProductionStages({
    id: 'test_exec_1',
    title: 'میز مدیریت تست',
    scope: 'unit',
    unitSpec: { templateId: 'ut_desk_executive', unitType: 'desk_executive', finishId: 'finish_veneer_press', requiresVeneerPress: true },
  }, catalogs);
  assert.ok(stages.stages.some((st) => st.stationId === 'veneer_press'), 'مراحل تولید زنده باید شامل ایستگاه پرس روکش باشد');
});

test('پل کاردو Step 2: خروجی buildKardoStep2Payload برای میز/کانتر/روشویی با lockedNestingPlan و customWorkflowSteps + پارس URL کتابخانه', () => {
  const catalogs = buildDefaultCatalogs();
  const desk = buildUnitFromTemplate('ut_desk_office', { finishId: 'finish_veneer_press', requiresVeneerPress: true }, catalogs);
  const counter = buildUnitFromTemplate('ut_reception_counter', {}, catalogs);
  const vanity = buildUnitFromTemplate('ut_bathroom_vanity', {}, catalogs);

  const orderList = [
    { id: 'ord_desk', title: 'میز کار ۱', quantity: 1, parts: desk.parts, hardwareList: desk.hardwareList },
    { id: 'ord_rec', title: 'کانتر پذیرش ۱', quantity: 1, parts: counter.parts, hardwareList: counter.hardwareList },
    { id: 'ord_van', title: 'روشویی PVC ۱', quantity: 1, parts: vanity.parts, hardwareList: vanity.hardwareList },
  ];

  const allParts = orderList.flatMap((o) => o.parts);
  const nestingResult = runNestingOptimization(allParts, { kerf: 4, trim: 10 });

  const payload = buildKardoStep2Payload({
    orderList,
    wallUnits: [],
    roomConfig: {},
    catalogs,
    nestingResult,
    shopCurrency: { storedUnit: 'RIAL', panelUnit: 'TOMAN' },
  });

  assert.equal(payload.ready, true);
  assert.ok(payload.parts.length >= 20, 'همه قطعات میز/کانتر/روشویی باید در پی‌لود صادر شوند');
  assert.ok(payload.lockedNestingPlan, 'lockedNestingPlan باید تولید شده باشد');
  assert.equal(payload.lockedNestingPlan.version, 1);
  assert.ok(payload.lockedNestingPlan.sheets.length >= 1);
  assert.ok(payload.suggestedMetrics.cncOpsCount > 0, 'عملیات CNC میز و روشویی باید شمارش شوند');

  // بررسی وجود کدهای استاندارد در customWorkflowSteps
  const allCodes = new Set(payload.parts.flatMap((p) => p.canonicalStationCodes || []));
  assert.ok(allCodes.has('SAW'));
  assert.ok(allCodes.has('CNC'));
  assert.ok(allCodes.has('VENEER_PRESS'));
  assert.ok(allCodes.has('ASSM'));
  assert.ok(allCodes.has('QC_PACK'));

  // بررسی پارس پارامترهای باز کردن مستقیم کتابخانه از ویزارد کاردو
  const parsed = parseEmbedParams('?embed=kardo-wizard&channel=ch123&openLibrary=1&category=desks_tables');
  assert.equal(parsed.isEmbedded, true);
  assert.equal(parsed.channel, 'ch123');
  assert.equal(parsed.openLibrary, true);
  assert.equal(parsed.category, 'desks_tables');
});
