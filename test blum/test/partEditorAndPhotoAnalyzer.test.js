import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TEMPLATE_BUILDERS,
  buildUnitFromTemplate,
} from '../src/utils/unitTemplateEngine.js';
import { buildDefaultCatalogs } from '../src/utils/catalogDefaults.js';
import { UNIT_TYPE_TO_TEMPLATE } from '../src/utils/unitPresets.js';
import {
  buildInitialReadyDesigns,
  getDesignsForCategory,
} from '../src/utils/designCatalogEngine.js';
import {
  EDGE_JOINT_TYPES,
  applyPartEdit,
  applyJointBetweenParts,
  createReinforcementPart,
  normalizeEdgesArray,
} from '../src/utils/partJointEngine.js';
import {
  ANALYZER_TEMPLATE_OPTIONS,
  extractImageVisualHints,
  analyzeDesignPhotoClient,
  recomputePhotoAnalysisWithFeatures,
} from '../src/utils/photoAnalyzer.js';
import { setRuntimeAuthProvider } from '../src/io/kardoApi.js';
import {
  buildKardoStep2Payload,
  buildLockedNestingPlan,
  convertTestBlumPartToKardo,
} from '../src/utils/kardoWizardBridge.js';
import { evaluatePartRouting } from '../src/utils/workflowGenerator.js';

test('کافی‌بار آرک‌دار شیشه‌خور (ut_coffee_bar_arched): کاتالوگ، کات‌لیست مهندسی، لولای تمام‌خم بلوم و مسیرهای دقیق ۹ گروه قطعه', () => {
  const catalogs = buildDefaultCatalogs();

  // ۱. ثبت در ریجستری، کاتالوگ پیش‌فرض، نگاشت unitType و آیتم ویژه CB-00 در صدر coffee_bar
  assert.equal(typeof TEMPLATE_BUILDERS.ut_coffee_bar_arched, 'function');
  assert.ok(catalogs.unitTemplates.some((t) => t.id === 'ut_coffee_bar_arched'));
  assert.equal(UNIT_TYPE_TO_TEMPLATE.coffee_bar_arched, 'ut_coffee_bar_arched');

  const allDesigns = buildInitialReadyDesigns();
  const coffeeDesigns = getDesignsForCategory('coffee_bar', allDesigns);
  assert.equal(coffeeDesigns[0]?.code, 'CB-00', 'کافی‌بار آرک‌دار باید اولین آیتم ویژه CB-00 در دسته coffee_bar باشد');
  assert.equal(coffeeDesigns[0]?.templateId, 'ut_coffee_bar_arched');

  // ۲. مشخصات پیش‌فرض دقیق و لولای تمام‌خم ۱۸mm بلوم
  const built = buildUnitFromTemplate('ut_coffee_bar_arched', {}, catalogs);
  assert.equal(built.config.width, 1200);
  assert.equal(built.config.height, 2150);
  assert.equal(built.config.depth, 500);
  assert.equal(built.config.lowerHeight, 900);
  assert.equal(built.config.upperDepth, 320);
  assert.equal(built.config.overlayMode, 'inset');
  assert.equal(built.config.doorMaterialId, 'raw_18');
  assert.equal(built.config.carcassMaterialId, 'raw_18');
  assert.equal(built.config.finishId, 'finish_polyurethane');

  const insetHinge = built.hardwareList.find((h) => h.id === 'hw_hinge_inset');
  assert.ok(insetHinge, 'لیست یراق باید دارای لولای تمام‌خم بلوم hw_hinge_inset باشد');
  assert.equal(insetHinge.code, '71B3750');
  assert.equal(insetHinge.qty, 4);

  const findPart = (needle) => built.parts.find((p) => p.name.includes(needle));

  // گروه ۱: قاب آرک قوسی بالای کافی‌بار
  const archFrame = findPart('قاب آرک قوسی بالای کافی‌بار');
  assert.ok(archFrame);
  assert.equal(archFrame.isCnc, true);
  assert.deepEqual(archFrame.edges, []);
  assert.deepEqual(archFrame.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);

  // گروه ۲: پاخور قوس‌دار پایین (CNC)
  const plinth = findPart('پاخور قوس‌دار پایین (CNC)');
  assert.ok(plinth);
  assert.equal(plinth.isCnc, true);
  assert.deepEqual(plinth.edges, []);
  assert.deepEqual(plinth.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);

  // گروه ۳: ریل آویز گیلاس (Stemware Rack)
  const stemRack = findPart('ریل آویز گیلاس');
  assert.ok(stemRack);
  assert.equal(stemRack.isCnc, true);
  assert.deepEqual(stemRack.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);

  // گروه ۴: درب شیشه‌خور ۴خانه چپ و ۶خانه راست (توکار)
  const leftGlass = findPart('درب شیشه‌خور ۴خانه چپ');
  const rightGlass = findPart('درب شیشه‌خور ۶خانه راست');
  assert.ok(leftGlass && rightGlass);
  assert.equal(leftGlass.hasGlassRebate, true);
  assert.equal(rightGlass.hasGlassRebate, true);
  assert.ok(leftGlass.holes.length >= 2);
  assert.ok(rightGlass.holes.length >= 2);
  assert.equal(leftGlass.hingeCranking?.crankingMm, 18);
  assert.deepEqual(leftGlass.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'GLASS', 'ASSM', 'QC_PACK']);
  assert.deepEqual(rightGlass.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'GLASS', 'ASSM', 'QC_PACK']);

  // گروه ۵: نمای کشوی شیکر بالا (۲ عدد — توکار)
  const drawerFront = findPart('نمای کشوی شیکر بالا');
  assert.ok(drawerFront);
  assert.equal(drawerFront.count, 2);
  assert.equal(drawerFront.style, 'shaker');
  assert.deepEqual(drawerFront.canonicalStationCodes, ['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);

  // گروه ۶: قطعات روکش بلوط طبیعی (پرس روکش + نوار + CNC + سنباده + رنگ)
  const oakTop = findPart('صفحه رویه بلوط طبیعی');
  const oakShelf = findPart('طبقه نوری بلوط بالا');
  const oakBack = findPart('پنل پشتی بلوط شیارعمودی');
  assert.ok(oakTop && oakShelf && oakBack);
  assert.equal(oakTop.thickness, 36);
  assert.equal(oakShelf.count, 2);
  [oakTop, oakShelf, oakBack].forEach((p) => {
    assert.equal(p.requiresVeneerPress, true, `${p.name} باید requiresVeneerPress=true داشته باشد`);
    assert.deepEqual(
      p.canonicalStationCodes,
      ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'SANDING', 'TRIM', 'PAINT', 'ASSM', 'QC_PACK'],
      `مسیر تولید ${p.name} باید دقیقاً شامل پرس روکش، نوار، CNC، سنباده، تریم و رنگ باشد`,
    );
  });

  // گروه ۷: بدنه و دیواره‌های مشکی
  const blackBody = findPart('بدنه و دیواره‌های مشکی');
  assert.ok(blackBody);
  assert.equal(blackBody.hasCNC, false);
  assert.deepEqual(blackBody.canonicalStationCodes, ['SAW', 'EDGE', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);

  // گروه ۸: بدنه داخلی کشوها (ملامینه، PVC ۱ میل، بدون CNC و بدون رنگ)
  const drawerBox = findPart('بدنه داخلی کشوها');
  assert.ok(drawerBox);
  assert.equal(drawerBox.isCnc, false);
  assert.deepEqual(drawerBox.canonicalStationCodes, ['SAW', 'EDGE', 'ASSM', 'QC_PACK']);

  // گروه ۹: فیبر ۳ میل پشت بخش پایین (فقط SAW → ASSM → QC_PACK)
  const backFiber = findPart('فیبر ۳ میل پشت بخش پایین');
  assert.ok(backFiber);
  assert.equal(backFiber.thickness, 3);
  assert.deepEqual(backFiber.edges, []);
  assert.equal(backFiber.isCnc, false);
  assert.deepEqual(backFiber.canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK']);
});

test('موتور ویرایش قطعه و اتصالات (partJointEngine): applyPartEdit، فارسی‌بر ۴۵°، اورلپ برگشت‌پذیر بدون کسر مضاعف، کام‌وزبانه، مینی‌فیکس و قطعات تقویتی', () => {
  const catalogs = buildDefaultCatalogs();
  assert.ok(EDGE_JOINT_TYPES.miter_45 && EDGE_JOINT_TYPES.overlap_over && EDGE_JOINT_TYPES.overlap_under);

  // ۱. applyPartEdit — حذف خودکار نوار PVC از لبه فارسی‌بر ۴۵° و بازمحاسبه مسیر CNC
  const edited = applyPartEdit(
    {
      id: 'p1',
      name: 'دیواره راست',
      length: 750,
      width: 560,
      thickness: 18,
      materialId: 'white_16',
      edges: [
        { side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 },
        { side: 'L', bandLabel: 'PVC ۱میل', thickness: 1 },
      ],
    },
    {
      edgeJoints: { T: 'miter_45' },
    },
    catalogs,
  );
  assert.equal(edited.hasMiter45, true);
  assert.equal(edited.hasCNC, true);
  assert.equal(edited.edges.some((e) => e.side === 'T'), false, 'نوار PVC روی لبه فارسی‌بر ۴۵° باید حذف شود');
  assert.equal(edited.edges.some((e) => e.side === 'L'), true, 'نوار PVC سایر لبه‌ها باید حفظ شود');
  assert.ok(edited.canonicalStationCodes.includes('CNC'));
  assert.ok(edited.cncReasons.includes('فارسی‌بر ۴۵ درجه'));

  // ۲. applyJointBetweenParts — اتصال فارسی‌بر ۴۵° بین دو قطعه
  const baseParts = [
    applyPartEdit({
      id: 'top_panel',
      name: 'صفحه رویه',
      length: 1200,
      width: 600,
      thickness: 18,
      materialId: 'oak_18',
      edges: [{ side: 'L', bandLabel: 'PVC ۲میل', thickness: 2 }, { side: 'T', bandLabel: 'PVC ۲میل', thickness: 2 }],
    }, {}, catalogs),
    applyPartEdit({
      id: 'side_panel',
      name: 'پایه آبشاری چپ',
      length: 750,
      width: 600,
      thickness: 18,
      materialId: 'oak_18',
      edges: [{ side: 'T', bandLabel: 'PVC ۲میل', thickness: 2 }, { side: 'R', bandLabel: 'PVC ۲میل', thickness: 2 }],
    }, {}, catalogs),
  ];

  const miterRes = applyJointBetweenParts(baseParts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'miter_45',
  }, catalogs);
  assert.equal(miterRes.parts[0].edgeJoints.L, 'miter_45');
  assert.equal(miterRes.parts[1].edgeJoints.T, 'miter_45');
  assert.equal(miterRes.parts[0].hasMiter45, true);
  assert.equal(miterRes.parts[1].hasMiter45, true);
  assert.equal(miterRes.parts[0].edges.some((e) => e.side === 'L'), false);
  assert.equal(miterRes.parts[1].edges.some((e) => e.side === 'T'), false);
  assert.ok(miterRes.parts[0].canonicalStationCodes.includes('CNC'));
  assert.ok(miterRes.parts[1].canonicalStationCodes.includes('CNC'));
  assert.match(miterRes.parts[0].notes, /فارسی‌بر ۴۵°/);

  // ۳. اورلپ A روی B + عدم کسر مضاعف + برگشت‌پذیری کامل به اورلپ B روی A
  const ovAB1 = applyJointBetweenParts(baseParts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'overlap_a_over_b',
  }, catalogs);
  assert.equal(ovAB1.parts[0].width, 600, 'قطعه روکار A نباید کسر شود');
  assert.equal(ovAB1.parts[1].length, 750 - 18, 'قطعه زیرکار B در لبه T باید ۱۸mm از طول کسر شود');
  assert.equal(ovAB1.parts[1].overlapDeductedMm, 18);

  // فراخوانی مجدد همان اورلپ نباید کسر مضاعف ایجاد کند!
  const ovAB2 = applyJointBetweenParts(ovAB1.parts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'overlap_a_over_b',
  }, catalogs);
  assert.equal(ovAB2.parts[1].length, 732, 'اعمال مجدد اورلپ نباید دوباره ۱۸mm کسر کند');

  // معکوس‌کردن به B روی A: باید طول B دقیقاً به 750 برگردد و عرض A به 600-18=582 برسد!
  const ovBA = applyJointBetweenParts(ovAB2.parts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'overlap_b_over_a',
  }, catalogs);
  assert.equal(ovBA.parts[1].length, 750, 'طول قطعه B باید دقیقاً به مقدار اولیه ۷۵۰ برگردد');
  assert.equal(ovBA.parts[1].overlapDeductedMm, 0);
  assert.equal(ovBA.parts[0].width, 600 - 18, 'عرض قطعه A در لبه L باید ۱۸mm کسر شود');
  assert.equal(ovBA.parts[0].overlapDeductedMm, 18);

  // ۴. شیار کام و زبانه CNC (+8mm روی B، برگشت‌پذیر بدون افزایش مضاعف)
  const dado1 = applyJointBetweenParts(baseParts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'dado_groove',
  }, catalogs);
  assert.ok(dado1.parts[0].grooves.some((g) => g.width === 18 && g.depth === 8));
  assert.equal(dado1.parts[1].length, 758, 'قطعه B باید +8mm وارد شیار شود');
  assert.equal(dado1.parts[1].grooveExtensionMm, 8);
  const dado2 = applyJointBetweenParts(dado1.parts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'dado_groove',
  }, catalogs);
  assert.equal(dado2.parts[1].length, 758, 'تکرار شیار نباید افزایش مضاعف بدهد');

  // ۵. مینی‌فیکس و دوبل CNC
  const mfRes = applyJointBetweenParts(baseParts, {
    partKeyA: 'top_panel',
    edgeA: 'L',
    partKeyB: 'side_panel',
    edgeB: 'T',
    jointType: 'minifix_dowel',
  }, catalogs);
  assert.ok(mfRes.parts[0].holes.some((h) => h.d === 15) && mfRes.parts[0].holes.some((h) => h.d === 8));
  assert.ok(mfRes.parts[1].holes.some((h) => h.d === 15) && mfRes.parts[1].holes.some((h) => h.d === 8));
  assert.ok(mfRes.parts[0].canonicalStationCodes.includes('CNC'));
  assert.ok(mfRes.parts[1].canonicalStationCodes.includes('CNC'));

  // ۶. همه پریست‌های قطعات تقویتی و پایه‌های فارسی‌بر ۴۵°
  const ctx = { unitWidth: 1200, unitHeight: 850, unitDepth: 560, thickness: 18 };
  const [stretcher] = createReinforcementPart('stretcher_h', ctx, catalogs);
  assert.equal(stretcher.length, 1164);
  assert.equal(stretcher.width, 100);
  assert.deepEqual(stretcher.canonicalStationCodes, ['SAW', 'EDGE', 'ASSM', 'QC_PACK']);

  const [braceV] = createReinforcementPart('brace_v', ctx, catalogs);
  assert.equal(braceV.length, 814);
  assert.equal(braceV.width, 540);

  const [gusset] = createReinforcementPart('corner_gusset', ctx, catalogs);
  assert.equal(gusset.length, 180);
  assert.equal(gusset.width, 180);
  assert.equal(gusset.hasMiter45, true);
  assert.ok(gusset.canonicalStationCodes.includes('CNC'));

  const [doubled] = createReinforcementPart('double_up_panel', ctx, catalogs);
  assert.equal(doubled.thickness, 36);
  assert.match(doubled.notes, /دوبل/);

  const boxLeg2 = createReinforcementPart('mitered_box_leg_2', ctx, catalogs);
  assert.equal(boxLeg2.length, 2);
  assert.equal(boxLeg2[0].hasMiter45, true);
  assert.equal(boxLeg2[1].hasMiter45, true);

  const boxLeg4 = createReinforcementPart('mitered_box_leg_4', ctx, catalogs);
  assert.equal(boxLeg4.length, 4);
  boxLeg4.forEach((p) => {
    assert.equal(p.edgeJoints.L, 'miter_45');
    assert.equal(p.edgeJoints.R, 'miter_45');
    assert.equal(p.hasMiter45, true);
    assert.ok(p.canonicalStationCodes.includes('CNC'));
  });
});

test('تحلیل‌گر عکس به یونیت (photoAnalyzer): Fallback امن در Node + تشخیص کافی‌بار آرک‌دار، میز کار، میز ناهارخوری و روشویی + تغییر زنده ویژگی‌ها', async () => {
  const hintsFallback = await extractImageVisualHints(null);
  assert.equal(typeof hintsFallback.aspectRatio, 'number');

  // ۱. تشخیص کافی‌بار آرک‌دار مشکی و بلوط با توضیح فارسی
  const resArched = await analyzeDesignPhotoClient({
    hint: 'کافی‌بار آرک‌دار مشکی و بلوط عرض ۱۲۰',
    visualHints: { aspectRatio: 0.62, isDarkDominant: true, hasWarmWood: true, isWhiteDominant: false },
    skipApi: true,
  });
  assert.equal(resArched.templateId, 'ut_coffee_bar_arched');
  assert.equal(resArched.width, 1200);
  assert.equal(resArched.overlayMode, 'inset');
  assert.ok(resArched.canonicalStationCodes.includes('VENEER_PRESS'));
  assert.ok(resArched.canonicalStationCodes.includes('CNC'));
  assert.ok(resArched.canonicalStationCodes.includes('PAINT'));
  assert.ok(resArched.canonicalStationCodes.includes('GLASS'));

  // ۱-ب. تشخیص صرفاً از روی ویژگی‌های بصری (بدون متن راهنما)
  const resVisualOnly = await analyzeDesignPhotoClient({
    hint: '',
    visualHints: { aspectRatio: 0.6, isDarkDominant: true, hasWarmWood: true, isWhiteDominant: false },
    skipApi: true,
  });
  assert.equal(resVisualOnly.templateId, 'ut_coffee_bar_arched');

  // ۲. تشخیص میز کار
  const resDesk = await analyzeDesignPhotoClient({
    hint: 'میز کار کشودار بلوط عرض ۱۵۰',
    skipApi: true,
  });
  assert.equal(resDesk.templateId, 'ut_desk_office');
  assert.equal(resDesk.width, 1500);

  // ۳. تشخیص میز ناهارخوری
  const resDining = await analyzeDesignPhotoClient({
    hint: 'میز ناهارخوری ۱۸۰×۹۵',
    skipApi: true,
  });
  assert.equal(resDining.templateId, 'ut_table_dining');
  assert.equal(resDining.width, 1800);
  assert.equal(resDining.depth, 950);

  // ۴. تشخیص روشویی ضدآب
  const resVanity = await analyzeDesignPhotoClient({
    hint: 'روشویی حمام سفید عرض ۹۰',
    skipApi: true,
  });
  assert.equal(resVanity.templateId, 'ut_bathroom_vanity');
  assert.equal(resVanity.width, 900);
  assert.equal(resVanity.carcassMaterialId, 'pvc_16');

  // ۵. تغییر زنده تگ‌های ویژگی (روشن‌کردن وکیوم و شیشه)
  const toggled = recomputePhotoAnalysisWithFeatures(resDesk, {
    vacuum_membrane: true,
    glass_doors: true,
    inset_overlay: true,
  });
  assert.equal(toggled.overlayMode, 'inset');
  assert.ok(toggled.canonicalStationCodes.includes('GLUE'));
  assert.ok(toggled.canonicalStationCodes.includes('VACUUM'));
  assert.ok(toggled.canonicalStationCodes.includes('GLASS'));
});

test('پل کاردو (kardoWizardBridge): صادرات دقیق قطعات فارسی‌بر ۴۵°، اتصالات لبه، قطعات تقویتی و کافی‌بار آرک‌دار', () => {
  const catalogs = buildDefaultCatalogs();
  const arched = buildUnitFromTemplate('ut_coffee_bar_arched', {}, catalogs);
  const leg4 = createReinforcementPart('mitered_box_leg_4', { unitWidth: 1200, unitHeight: 850, unitDepth: 500 }, catalogs);

  const exportedLeg = convertTestBlumPartToKardo(leg4[0], { id: 'ord_leg', title: 'ستون ۴۵°', quantity: 1 }, 0);
  assert.equal(exportedLeg.rawPart.hasMiter45, true);
  assert.deepEqual(exportedLeg.rawPart.edgeJoints, { L: 'miter_45', R: 'miter_45' });
  assert.ok(exportedLeg.rawPart.cncReasons.includes('فارسی‌بر ۴۵ درجه'));
  assert.ok(exportedLeg.rawPart.canonicalStationCodes.includes('CNC'));
  assert.equal(exportedLeg.customUnit.hasMiter45, true);
  assert.ok(exportedLeg.rawPart.designSnapshot.cncOps.some((op) => op.label.includes('فارسی‌بر')));

  const payload = buildKardoStep2Payload({
    orderList: [
      {
        id: 'ord_arched_cb',
        title: 'کافی‌بار آرک‌دار شیشه‌خور',
        itemType: 'unit_template',
        templateId: 'ut_coffee_bar_arched',
        quantity: 1,
        parts: [...arched.parts, ...leg4],
        hardwareList: arched.hardwareList,
      },
    ],
    catalogs,
  });

  assert.equal(payload.ready, true);
  const allCodes = new Set(payload.parts.flatMap((p) => p.canonicalStationCodes || []));
  assert.ok(allCodes.has('SAW'));
  assert.ok(allCodes.has('VENEER_PRESS'));
  assert.ok(allCodes.has('EDGE'));
  assert.ok(allCodes.has('CNC'));
  assert.ok(allCodes.has('SANDING'));
  assert.ok(allCodes.has('PAINT'));
  assert.ok(allCodes.has('GLASS'));
  assert.ok(allCodes.has('ASSM'));
  assert.ok(allCodes.has('QC_PACK'));
  assert.ok(payload.parts.some((p) => p.hasMiter45 === true && p.edgeJoints?.L === 'miter_45'));
});

test('رگرسیون Bug #1: آداپتور پاسخ بک‌اند analyzeDesignPhotoClient با توکن runtime و ۵ قالب تکمیلی', async () => {
  // بررسی وجود هر ۵ قالب اضافه‌شده در ANALYZER_TEMPLATE_OPTIONS
  const optIds = new Set(ANALYZER_TEMPLATE_OPTIONS.map((o) => o.id));
  ['ut_island_l_shape', 'ut_tall_wardrobe', 'ut_wall_standard', 'ut_tall_oven', 'ut_fridge_side'].forEach((id) => {
    assert.ok(optIds.has(id), `قالب ${id} باید در ANALYZER_TEMPLATE_OPTIONS ثبت شده باشد`);
  });

  const origFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedAuth = '';
  setRuntimeAuthProvider(() => ({
    baseUrl: 'http://kardo-test.local:3000',
    token: 'jwt_embedded_step2_secret',
  }));

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedAuth = init?.headers?.Authorization || '';
    return {
      ok: true,
      json: async () => ({
        mode: 'gemini',
        confidence: 0.96,
        templateId: 'ut_island_l_shape',
        unitType: 'island_l_shape',
        categoryId: 'island_table',
        title: 'جزیره L شکل سفارشی بلوط و پلی‌اورتان',
        dimensions: { width: 2650, height: 920, depth: 1250, upperDepth: 360 },
        overlayMode: 'inset',
        doorStyle: 'fluted',
        carcassMaterialId: 'white_16',
        doorMaterialId: 'oak_18',
        finishId: 'finish_polyurethane',
        features: {
          hasArch: false,
          hasGlassDoors: true,
          hasLedLiner: true,
          hasStemwareRack: false,
          hasScallopedPlinth: false,
          hasMiter45: true,
          hasVeneerWood: true,
          hasDrawers: true,
          drawerCount: 4,
        },
        detectedFeaturesFa: ['فارسی‌بر ۴۵°', 'نور LED', 'درب شیشه‌خور'],
        suggestedStations: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'GLASS', 'ASSM', 'QC_PACK'],
        productionNotesFa: ['برش فارسی‌بر ۴۵ درجه روی کنج جزیره', 'رنگ پلی‌اورتان مات'],
      }),
    };
  };

  try {
    const res = await analyzeDesignPhotoClient({
      imageBase64: 'ZmFrZV9pbWFnZQ==',
      mimeType: 'image/jpeg',
      hint: 'عکس تست بدون کلمه کلیدی',
    });

    assert.equal(capturedUrl, 'http://kardo-test.local:3000/wood-industry/ai/analyze-design-photo');
    assert.equal(capturedAuth, 'Bearer jwt_embedded_step2_secret');
    assert.equal(res.source, 'kardo_api');
    assert.equal(res.templateId, 'ut_island_l_shape');
    assert.equal(res.titleFa, 'جزیره L شکل سفارشی بلوط و پلی‌اورتان');
    assert.equal(res.width, 2650);
    assert.equal(res.height, 920);
    assert.equal(res.depth, 1250);
    assert.equal(res.upperDepth, 360);
    assert.equal(res.drawerCount, 4);
    assert.equal(res.overlayMode, 'inset');
    assert.equal(res.finishId, 'finish_polyurethane');
    assert.equal(res.doorStyle, 'fluted');
    assert.equal(res.doorMaterialId, 'oak_18');
    assert.equal(res.features.miter_45, true);
    assert.equal(res.features.glass_doors, true);
    assert.equal(res.features.led_lighting, true);
    assert.equal(res.features.oak_veneer_press, true);
    assert.equal(res.features.polyurethane_paint, true);
    assert.equal(res.features.drawers, true);
    assert.equal(res.features.inset_overlay, true);
    assert.equal(res.features.arched_cnc, false);
    assert.match(res.rationaleFa, /رنگ پلی‌اورتان مات/);
    assert.ok(res.canonicalStationCodes.includes('VENEER_PRESS'));
    assert.ok(res.canonicalStationCodes.includes('GLASS'));
    assert.ok(res.canonicalStationCodes.includes('PAINT'));
    assert.equal(res.unitConfig.width, 2650);
    assert.equal(res.unitConfig.upperDepth, 360);
    assert.equal(res.unitConfig.drawerCount, 4);
    assert.equal(res.unitConfig.finishId, 'finish_polyurethane');
  } finally {
    globalThis.fetch = origFetch;
    setRuntimeAuthProvider(null);
  }
});

test('رگرسیون Bug #6: نرمال‌سازی edges آبجکتی (اعداد ضخامت و بولین) بدون پاک‌شدن نوار PVC', () => {
  const normalized = normalizeEdgesArray({ top: 2, bottom: 1, left: 0, right: true });
  assert.deepEqual(normalized, [
    { side: 'T', bandLabel: 'PVC ۲میل', thickness: 2 },
    { side: 'B', bandLabel: 'PVC ۱میل', thickness: 1 },
    { side: 'R', bandLabel: 'PVC ۱میل', thickness: 1 },
  ]);

  const edited = applyPartEdit(
    {
      id: 'cab_side',
      name: 'دیواره کابینت',
      length: 720,
      width: 560,
      thickness: 16,
      materialId: 'white_16',
      edges: { top: 2, bottom: 1, left: 0, right: true },
    },
    { width: 580 },
    buildDefaultCatalogs(),
  );
  assert.equal(edited.edges.length, 3);
  assert.equal(edited.pvc2mm, true);
  assert.equal(edited.pvc1mm, true);
  assert.equal(edited.skipPvc, false);
});

test('رگرسیون Bug #7: خروج تمیز از miter_45 به butt و overlap_a_over_b با پاک‌سازی hasMiter45، یادداشت و مسیر CNC', () => {
  const catalogs = buildDefaultCatalogs();
  const baseParts = [
    applyPartEdit({
      id: 'p_top',
      name: 'صفحه رویه',
      length: 1200,
      width: 600,
      thickness: 18,
      materialId: 'white_16',
      edges: [{ side: 'L', bandLabel: 'PVC ۱میل', thickness: 1 }],
      notes: 'یادداشت دستی کاربر',
    }, {}, catalogs),
    applyPartEdit({
      id: 'p_leg',
      name: 'پایه کناری',
      length: 750,
      width: 600,
      thickness: 18,
      materialId: 'white_16',
      edges: [{ side: 'T', bandLabel: 'PVC ۱میل', thickness: 1 }],
    }, {}, catalogs),
  ];

  // ۱. اعمال miter_45
  const mitered = applyJointBetweenParts(baseParts, {
    partKeyA: 'p_top',
    edgeA: 'L',
    partKeyB: 'p_leg',
    edgeB: 'T',
    jointType: 'miter_45',
  }, catalogs);
  assert.equal(mitered.parts[0].hasMiter45, true);
  assert.equal(mitered.parts[1].hasMiter45, true);
  assert.ok(mitered.parts[0].canonicalStationCodes.includes('CNC'));

  // ۲. تغییر به butt باید hasMiter45 و CNC و یادداشت خودکار فارسی‌بر را کاملاً پاک کند و یادداشت کاربر حفظ شود
  const backToButt = applyJointBetweenParts(mitered.parts, {
    partKeyA: 'p_top',
    edgeA: 'L',
    partKeyB: 'p_leg',
    edgeB: 'T',
    jointType: 'butt',
  }, catalogs);
  assert.equal(backToButt.parts[0].hasMiter45, false);
  assert.equal(backToButt.parts[1].hasMiter45, false);
  assert.equal(backToButt.parts[0].hasCNC, false);
  assert.equal(backToButt.parts[1].hasCNC, false);
  assert.equal(backToButt.parts[0].canonicalStationCodes.includes('CNC'), false);
  assert.equal(backToButt.parts[1].canonicalStationCodes.includes('CNC'), false);
  assert.equal(backToButt.parts[0].notes.includes('فارسی'), false);
  assert.ok(backToButt.parts[0].notes.includes('یادداشت دستی کاربر'));

  // ۳. تغییر مستقیم از miter_45 به overlap_a_over_b نیز باید hasMiter45 و CNC را پاک کند
  const toOverlap = applyJointBetweenParts(mitered.parts, {
    partKeyA: 'p_top',
    edgeA: 'L',
    partKeyB: 'p_leg',
    edgeB: 'T',
    jointType: 'overlap_a_over_b',
  }, catalogs);
  assert.equal(toOverlap.parts[0].hasMiter45, false);
  assert.equal(toOverlap.parts[1].hasMiter45, false);
  assert.equal(toOverlap.parts[0].canonicalStationCodes.includes('CNC'), false);
  assert.equal(toOverlap.parts[1].canonicalStationCodes.includes('CNC'), false);
  assert.equal(toOverlap.parts[0].notes.includes('فارسی'), false);
  assert.equal(toOverlap.parts[1].notes.includes('فارسی'), false);
  assert.equal(toOverlap.parts[1].length, 732);

  // ۴. در workflowGenerator و buildKardoStep2Payload مقدار صریح hasMiter45=false نباید با یادداشت حاوی «فارسی» بازنویسی شود
  const evalExplicitFalse = evaluatePartRouting({
    name: 'دیواره ساده',
    length: 700,
    width: 500,
    thickness: 16,
    materialId: 'white_16',
    hasMiter45: false,
    notes: 'بدون نیاز به برش فارسی',
  });
  assert.equal(evalExplicitFalse.profile.features.hasMiter45, false);
  assert.equal(evalExplicitFalse.hasCNC, false);

  const step2NoMiter = buildKardoStep2Payload({
    orderList: [
      {
        id: 'ord_no_miter',
        title: 'آیتم ساده',
        quantity: 1,
        parts: [
          {
            id: 'p_plain',
            name: 'دیواره ساده',
            length: 700,
            width: 500,
            thickness: 16,
            materialId: 'white_16',
            hasMiter45: false,
            notes: 'بدون نیاز به برش فارسی',
          },
        ],
      },
    ],
    catalogs,
  });
  assert.equal(step2NoMiter.serviceLines.some((s) => s.code === 'MITER45'), false);
});

test('رگرسیون Bug #2: buildLockedNestingPlan هر دو جفت فیلد width/height/materialName و widthMm/heightMm/materialLabel را با source=studio_3d صادر می‌کند', () => {
  const fromGroups = buildLockedNestingPlan({
    lockedAt: '2026-12-09T15:00:00.000Z',
    groups: [
      {
        materialId: 'white_16',
        label: 'ام‌دی‌اف سفید ۱۶ میل',
        thickness: 16,
        sheetWidth: 3660,
        sheetHeight: 1830,
        sheets: [
          {
            sheetNumber: 1,
            width: 3660,
            height: 1830,
            efficiency: 84,
            parts: [{ id: 'p1', name: 'دیواره', x: 10, y: 10, width: 560, height: 720, rotated: false }],
          },
        ],
      },
    ],
  });
  assert.equal(fromGroups.source, 'studio_3d');
  assert.equal(fromGroups.sheets[0].width, 3660);
  assert.equal(fromGroups.sheets[0].height, 1830);
  assert.equal(fromGroups.sheets[0].widthMm, 3660);
  assert.equal(fromGroups.sheets[0].heightMm, 1830);
  assert.equal(fromGroups.sheets[0].materialName, 'ام‌دی‌اف سفید ۱۶ میل');
  assert.equal(fromGroups.sheets[0].materialLabel, 'ام‌دی‌اف سفید ۱۶ میل');

  const fromFlat = buildLockedNestingPlan({
    sheets: [
      {
        sheetNumber: 1,
        materialId: 'oak_18',
        materialLabel: 'بلوط ۱۸ میل',
        thicknessMm: 18,
        widthMm: 2440,
        heightMm: 1220,
        parts: [],
      },
    ],
  });
  assert.equal(fromFlat.source, 'studio_3d');
  assert.equal(fromFlat.sheets[0].width, 2440);
  assert.equal(fromFlat.sheets[0].height, 1220);
  assert.equal(fromFlat.sheets[0].widthMm, 2440);
  assert.equal(fromFlat.sheets[0].heightMm, 1220);
  assert.equal(fromFlat.sheets[0].materialName, 'بلوط ۱۸ میل');
  assert.equal(fromFlat.sheets[0].materialLabel, 'بلوط ۱۸ میل');
});
