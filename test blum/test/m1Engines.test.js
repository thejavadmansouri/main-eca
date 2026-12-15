import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { applyEdgeDeduction } from '../src/utils/applyEdgeDeduction.js';
import { calculateCabinetParts } from '../src/utils/cutlistCalculator.js';
import { GuillotineSheet, optimizeCutList } from '../src/utils/nestingEngine.js';
import {
  ROUTER_BIT_FAMILIES,
  TOOL_LIBRARY,
  MACHINE_PROFILES,
  findToolsByFamily,
  generateGcodeHeader,
  generateGcodeFooter,
} from '../src/utils/toolLibrary.js';
import { generateSheetGcodeString } from '../src/utils/exportNestingGcode.js';
import { generateHelicalRamp } from '../src/utils/helicalRamp.js';
import { generateSingleSheetDxfString, NESTING_DXF_LAYERS } from '../src/utils/exportNestingDxf.js';
import { generateDoorDxfString, generateCabinetSideDxfString } from '../src/utils/exportDxf.js';

const WORKSHOP_DIR = 'C:\\Users\\K\\Desktop\\New folder';

function parseDxfEntities(dxfText) {
  const lines = dxfText.split(/\r?\n/);
  const entities = [];
  let inEntities = false;
  let current = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0' && val === 'SECTION') continue;
    if (code === '2' && val === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (inEntities && code === '0' && val === 'ENDSEC') {
      if (current) entities.push(current);
      break;
    }
    if (!inEntities) continue;
    if (code === '0') {
      if (current) entities.push(current);
      current = { type: val };
    } else if (current) {
      current[code] = val;
    }
  }
  return entities;
}

/* ─── ۱. موتور قالب یونیت و کسر نوار PVC ─── */

test('unitTemplateEngine — قطعات افقی بدنه width=bottomW و height=length=D دارند و نوار جلو از عمق کسر می‌شود', () => {
  const built = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    topConstruction: 'full_top',
    shelvesCount: 2,
  });
  const bottomW = 800 - 2 * 18; // 764
  const processed = applyEdgeDeduction(built.parts, { enabled: true, defaultThickness: 2 });

  const deck = processed.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  const topDeck = processed.find((p) => p.name.includes('Top Deck'));
  const shelf = processed.find((p) => p.name.includes('Shelves'));

  assert.equal(deck.finishedWidth, bottomW);
  assert.equal(deck.finishedHeight, 560);
  assert.equal(deck.width, bottomW); // عرض بین دیواره‌ها دست‌نخورده
  assert.equal(deck.height, 559); // کسر ۱ میل از عمق

  assert.equal(topDeck.width, bottomW);
  assert.equal(topDeck.height, 559);

  assert.equal(shelf.width, bottomW - 4);
  assert.equal(shelf.height, 560 - 40 - 1);

  const builtStretchers = buildUnitFromTemplate('ut_base_standard', {
    width: 600,
    height: 850,
    depth: 560,
    thickness: 18,
    topConstruction: 'stretchers',
  });
  const stretchers = applyEdgeDeduction(builtStretchers.parts).find((p) => p.name.includes('Stretchers'));
  assert.equal(stretchers.width, 564);
  assert.equal(stretchers.height, 99);
});

test('unitTemplateEngine — کسر فضای تاسیسات (serviceVoidMm) عمق طبقه را کم می‌کند نه عرض بین دیواره را', () => {
  const built = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    shelvesCount: 1,
    serviceVoidMm: 50,
  });
  const shelf = built.parts.find((p) => p.name.includes('Shelves'));
  assert.equal(shelf.width, 760);
  assert.equal(shelf.height, 470); // 560 - 40 - 50
  assert.equal(shelf.length, 470);
});

/* ─── ۲. ماشین‌حساب لیست برش (cutlistCalculator) ─── */

test('cutlistCalculator — دیواره طرفین نوار ۱میل بالا/پایین و ۲میل جلو دارد و فیبر ۴میل از مساحت بدنه حذف است', () => {
  const res = calculateCabinetParts({
    cabWidth: 600,
    cabHeight: 820,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 100,
    cabType: 'base',
    cabDoorType: 'full_overlay',
    frontType: 'door_single',
    shelvesCount: 1,
  });

  const gables = res.parts.find((p) => p.name.includes('Gables'));
  assert.equal(gables.edgeThickness, undefined);
  assert.deepEqual(gables.edges, { top: 1, bottom: 1, left: 2, right: 0 });

  const [deductedGable] = applyEdgeDeduction([gables], { enabled: true, defaultThickness: 2 });
  assert.equal(deductedGable.width, 558); // D(560) - front 2mm
  assert.equal(deductedGable.height, 718); // carcassH(720) - top 1mm - bottom 1mm

  // محاسبه دستی مساحت بدنه بدون فیبر ۴میل و بدون درب
  const expectedCarcassArea = res.parts
    .filter((p) => !p.isDoor && p.materialId !== 'fiber_4' && p.role !== 'back_panel')
    .reduce((sum, p) => sum + ((p.length * p.width) / 1_000_000) * p.count, 0);
  assert.equal(res.totalCarcassArea, Math.round(expectedCarcassArea * 100) / 100);

  const backPanel = res.parts.find((p) => p.role === 'back_panel');
  assert.ok(backPanel);
  const backArea = (backPanel.length * backPanel.width) / 1_000_000;
  assert.ok(res.totalCarcassArea < expectedCarcassArea + backArea - 0.1);
});

/* ─── ۳. موتور چیدمان ورق (nestingEngine) ─── */

test('GuillotineSheet.mergeFreeRects — فقط مستطیل‌های هم‌ردیف دقیق با تلرانس <= 0.01 ادغام می‌شوند', () => {
  const sheet = new GuillotineSheet(2000, 1000, 4, 0);

  // هم‌جوار دقیق با kerf=4 و y/height برابر -> باید ادغام شود
  sheet.freeRects = [
    { x: 0, y: 0, width: 100, height: 200 },
    { x: 104, y: 0, width: 150, height: 200 },
  ];
  sheet.mergeFreeRects();
  assert.equal(sheet.freeRects.length, 1);
  assert.equal(sheet.freeRects[0].width, 254);

  // شکاف بزرگ‌تر (kerf + 1 = 5mm -> فاصله بین لبه و مستطیل بعدی = 9mm) -> نباید ادغام شود
  sheet.freeRects = [
    { x: 0, y: 0, width: 100, height: 200 },
    { x: 109, y: 0, width: 150, height: 200 },
  ];
  sheet.mergeFreeRects();
  assert.equal(sheet.freeRects.length, 2);

  // هم‌پوشانی -> نباید ادغام شود
  sheet.freeRects = [
    { x: 0, y: 0, width: 100, height: 200 },
    { x: 99, y: 0, width: 150, height: 200 },
  ];
  sheet.mergeFreeRects();
  assert.equal(sheet.freeRects.length, 2);

  // اختلاف ارتفاع / y بیش از 0.01 -> نباید ادغام شود
  sheet.freeRects = [
    { x: 0, y: 0, width: 100, height: 200 },
    { x: 104, y: 0.5, width: 150, height: 200 },
  ];
  sheet.mergeFreeRects();
  assert.equal(sheet.freeRects.length, 2);
});

test('optimizeCutList — محافظت از چرخش در grainDirection قفل‌شده در حالت‌های smart و lock', () => {
  const lockedDirections = ['LENGTHWISE', 'WIDTHWISE', 'VERTICAL', 'HORIZONTAL'];
  for (const grainDirection of lockedDirections) {
    // قطعه ۴۰۰x۱۹۰۰ فقط اگر بچرخد در ورق ۳۶۶۰x۱۸۳۰ (ارتفاع ۱۸۳۰) جا می‌شود
    const part = { id: 'p1', name: 'درب قدی', width: 400, height: 1820, count: 1, grainDirection };
    const smartRes = optimizeCutList([part], {
      sheetWidth: 3660,
      sheetHeight: 1830,
      trim: 10,
      kerf: 4,
      rotationMode: 'smart',
      forceAllowRotation: true, // حتی با true بودن متریال، رگه قفل‌شده مانع چرخش می‌شود
    });
    assert.equal(smartRes.totalSheets, 0, `${grainDirection} نباید در smart بچرخد`);
    assert.equal(smartRes.unplaced.length, 1);

    const lockRes = optimizeCutList([part], {
      sheetWidth: 3660,
      sheetHeight: 1830,
      trim: 10,
      kerf: 4,
      rotationMode: 'lock',
    });
    assert.equal(lockRes.totalSheets, 0, `${grainDirection} نباید در lock بچرخد`);
    assert.equal(lockRes.unplaced.length, 1);
  }

  // در حالت free یا without grain lock، قطعه می‌تواند بچرخد و چیده شود
  const freeRes = optimizeCutList(
    [{ id: 'p1', name: 'درب قدی', width: 400, height: 1820, count: 1, grainDirection: 'LENGTHWISE' }],
    { sheetWidth: 3660, sheetHeight: 1830, trim: 10, kerf: 4, rotationMode: 'free' }
  );
  assert.equal(freeRes.totalSheets, 1);
  assert.equal(freeRes.sheets[0].parts[0].rotated, true);

  // قطعه غیرقابل چرخش که در استراتژی نوار افقی (transpose) قرار می‌گیرد نباید rotated=true دروغین بگیرد
  const normalNonRot = optimizeCutList(
    [{ id: 'p2', name: 'پانل افقی', width: 1200, height: 500, count: 3, grainDirection: 'HORIZONTAL' }],
    { sheetWidth: 3660, sheetHeight: 1830, trim: 10, kerf: 4, rotationMode: 'smart' }
  );
  for (const pp of normalNonRot.sheets[0].parts) {
    assert.equal(pp.rotated, false);
    assert.equal(pp.width, 1200);
    assert.equal(pp.height, 500);
  }
});

/* ─── ۴. کتابخانه ابزار و انطباق با فایل‌های کارگاهی ─── */

test('toolLibrary — پوشش ۵ خانواده استاندارد ابزار و تطابق پروفایل ArtCAM .GC کارگاهی', () => {
  const families = ['V_BIT', 'BALL_NOSE', 'PROFILE_TT', 'END_MILL', 'CUSTOM'];
  for (const fam of families) {
    assert.ok(ROUTER_BIT_FAMILIES[fam], `خانواده ${fam} باید تعریف شده باشد`);
    assert.ok(findToolsByFamily(fam).length > 0, `ابزار برای خانواده ${fam} باید موجود باشد`);
  }

  const slots = new Set(TOOL_LIBRARY.map((t) => t.toolSlot).filter(Boolean));
  for (let s = 1; s <= 12; s++) {
    assert.ok(slots.has(s), `اسلات T${s} باید در کتابخانه ابزار باشد`);
  }

  const gcProfile = MACHINE_PROFILES.artcam_gc;
  assert.ok(gcProfile);
  assert.equal(gcProfile.supportsToolComp, false);

  const vbit = TOOL_LIBRARY.find((t) => t.artcamCode === 'T-V 150-60');
  assert.ok(vbit);
  const header = generateGcodeHeader(gcProfile, 'MDF', { width: 3660, height: 1830 }, vbit).join('\n');
  const footer = generateGcodeFooter(gcProfile).join('\n');

  assert.ok(header.startsWith('%'));
  assert.match(header, /\bG90\b/);
  assert.match(header, /\bG71\b/);
  assert.match(header, /\bG40\b/);
  assert.match(header, /\bS16000\b/);
  assert.match(header, /\bT7\b/);
  assert.match(footer, /\bM30\b/);
  assert.match(footer, /\bM2\b/);
  assert.ok(footer.trimEnd().endsWith('%'));
});

test('تطابق با مرجع واقعی کارگاه (tools.tdb و فایل‌های .GC در پوشه مشتریان)', () => {
  if (!fs.existsSync(WORKSHOP_DIR)) return;

  const tdbPath = path.join(WORKSHOP_DIR, 'tools.tdb');
  assert.ok(fs.existsSync(tdbPath), 'tools.tdb باید قابل خواندن باشد');
  const tdbText = fs.readFileSync(tdbPath).toString('utf16le');
  assert.match(tdbText, /TBN/);
  assert.match(tdbText, /TT\d+/);
  assert.match(tdbText, /TCU/);

  const sampleGcPath = path.join(WORKSHOP_DIR, 'arman(khosravi)1405.06.02', '650-447---3add.GC');
  if (fs.existsSync(sampleGcPath)) {
    const gcContent = fs.readFileSync(sampleGcPath, 'utf8');
    assert.match(gcContent, /^%/m);
    assert.match(gcContent, /\bG90\b/);
    assert.match(gcContent, /\bG71\b/);
    assert.match(gcContent, /\bG40\b/);
    assert.match(gcContent, /\bS1[56]000\b/);
    assert.match(gcContent, /\bT([1-9]|1[0-2])\b/);
    assert.match(gcContent, /\bM30\b/);
  }
});

/* ─── ۵. رفع خطاهای Postprocessor G-Code و Helical Ramp ─── */

test('exportNestingGcode — حذف جبران مضاعف G41 + halfBit و اصلاح zSafe در مبدأ کف (bed)', () => {
  const sheet = {
    width: 1220,
    height: 2440,
    sheetNumber: 1,
    parts: [
      { name: 'قطعه تست', x: 100, y: 200, width: 400, height: 300, thickness: 18 },
    ],
  };
  // xMin = 100, yMin = 2440 - 200 - 300 = 1940, bitDiameter = 6 (halfBit = 3)

  // حالت کنترلر جبران (G41 D1): مختصات کانتور باید اسمی باشد (X100.000..X500.000)، نه 97..503
  const gcodeComp = generateSheetGcodeString(sheet, 'MDF', {
    profileId: 'mach3',
    bitDiameter: 6,
    useControllerComp: true,
    rampType: 'none',
  });
  assert.match(gcodeComp, /\bG41 D1\b/);
  assert.match(gcodeComp, /\bG40\b/);
  assert.match(gcodeComp, /G1 X100\.000 Y1940\.000/);
  assert.match(gcodeComp, /G1 X500\.000 Y1940\.000/);
  assert.ok(!/X97\.000/.test(gcodeComp), 'نباید همزمان G41 و halfBit اعمال شود');
  // با G41 (جبران چپ)، پیمایش باید ساعتگرد باشد: ابتدا بالا (100,2240)، سپس راست (500,2240)
  assert.ok(
    gcodeComp.indexOf('G1 X100.000 Y2240.000') < gcodeComp.indexOf('G1 X500.000 Y2240.000'),
    'پیمایش G41 باید ساعتگرد (CW) باشد تا بیرون قطعه برش بخورد'
  );

  // حالت پیش‌آفست CAM (useControllerComp: false یا artcam_gc): بدون G41 و با halfBit
  const gcodePreOffset = generateSheetGcodeString(sheet, 'MDF', {
    profileId: 'mach3',
    bitDiameter: 6,
    useControllerComp: false,
    rampType: 'none',
  });
  assert.ok(!/\bG41\b/.test(gcodePreOffset), 'در حالت pre-offset نباید G41 صادر شود');
  assert.match(gcodePreOffset, /G1 X97\.000 Y1937\.000/);
  assert.match(gcodePreOffset, /G1 X503\.000 Y1937\.000/);

  // حالت zOrigin = 'bed' با رمپ مارپیچی: zSafe باید travelZ + thickness = 8 + 18 = 26 باشد
  const gcodeBedRamp = generateSheetGcodeString(sheet, 'MDF', {
    profileId: 'mach3',
    zOrigin: 'bed',
    rampType: 'helical',
    rampAngle: 5,
  });
  assert.match(gcodeBedRamp, /\( Helical Ramp Entry/);
  assert.match(gcodeBedRamp, /G0 Z26\.000/);
  assert.ok(!/G0 Z8\.000/.test(gcodeBedRamp), 'نباید هنگام ramp روی zOrigin=bed به Z8 داخل ورق سقوط کند');

  // ورق ضخیم ۳۶ میلی‌متر در مبدأ کف (bed): هدر و فوتر باید safeZ + 36 = 61mm داشته باشند
  const thickSheet = {
    ...sheet,
    parts: [{ name: 'صفحه تاپس ۳۶ میل', x: 100, y: 200, width: 600, height: 400, thickness: 36 }],
  };
  const gcodeThickBed = generateSheetGcodeString(thickSheet, 'MDF', {
    profileId: 'mach3',
    zOrigin: 'bed',
    rampType: 'none',
  });
  assert.match(gcodeThickBed, /G0 Z61\b/, 'هدر و فوتر در ورق ۳۶mm روی bed باید safeZ + 36 = 61mm باشد');
});

test('helicalRamp — کامنت Rev داخل پرانتز استاندارد G-Code است', () => {
  const lines = generateHelicalRamp({
    x: 100,
    y: 100,
    zTarget: -18,
    zSafe: 8,
    toolDiameter: 6,
    rampAngle: 5,
  });
  const g3Lines = lines.filter((l) => l.startsWith('G3 '));
  assert.ok(g3Lines.length >= 1);
  for (const line of g3Lines) {
    assert.match(line, /\( Rev \d+ \)$/);
    assert.ok(!line.includes('—'));
  }
});

/* ─── ۶. خروجی DXF کارتزین Y-up، جهت شیار چرخیده و اصلاح مستطیل بسته ─── */

test('exportNestingDxf — مختصات Y-up، لایه‌های CNC و چرخش جهت شیار fluted و cnc_kerf', () => {
  const sheet = {
    sheetNumber: 1,
    width: 3660,
    height: 1830,
    trim: 10,
    efficiency: 75,
    parts: [
      {
        name: 'درب راه‌راه چرخیده',
        x: 100,
        y: 50,
        width: 700,
        height: 400,
        originalWidth: 400,
        originalHeight: 700,
        rotated: true,
        isDoor: true,
        isCnc: true,
        style: 'fluted',
        fluteSpacing: 50,
      },
      {
        name: 'درب قوس‌دار شیار خم',
        x: 900,
        y: 100,
        width: 500,
        height: 800,
        originalWidth: 800,
        originalHeight: 500,
        rotated: true,
        isDoor: true,
        isCnc: true,
        features: { hasCNC: true, cncType: 'cnc_kerf' },
        kerfSpacingMm: 50,
      },
    ],
    offcuts: [{ x: 1500, y: 100, width: 500, height: 300 }],
  };

  const dxf = generateSingleSheetDxfString(sheet, 'MDF');
  const entities = parseDxfEntities(dxf);

  // بررسی تعریف لایه‌های استاندارد
  for (const layer of NESTING_DXF_LAYERS) {
    assert.ok(dxf.includes(layer.name));
  }

  // بررسی مختصات Y-up قطعه اول: py = 1830 - 50 - 400 = 1380 تا 1780
  const outerLines = entities.filter((e) => e.type === 'LINE' && e['8'] === 'CUT_OUTER');
  assert.ok(
    outerLines.some(
      (e) =>
        Number(e['10']) === 100 &&
        Number(e['20']) === 1380 &&
        Number(e['11']) === 800 &&
        Number(e['21']) === 1380
    ),
    'کادر قطعه باید با Y-up در y=1380 ترسیم شود'
  );

  // بررسی offcut با Y-up: offY = 1830 - 100 - 300 = 1430
  const offcutLines = entities.filter((e) => e.type === 'LINE' && e['8'] === 'OFFCUT_USABLE');
  assert.ok(offcutLines.some((e) => Number(e['20']) === 1430));

  // درب راه‌راه ۴۰۰×۷۰۰ چرخیده (pw=700, ph=400): شیارها باید افقی (در راستای ۷۰۰mm یعنی y1 === y2) باشند
  const millingLines = entities.filter((e) => e.type === 'LINE' && e['8'] === 'CNC_MILLING');
  const flutedHorizontal = millingLines.filter(
    (e) => Number(e['10']) === 110 && Number(e['11']) === 790 && Number(e['20']) === Number(e['21'])
  );
  assert.ok(flutedHorizontal.length >= 5, 'شیارهای fluted قطعه چرخیده باید افقی رسم شوند');

  // درب cnc_kerf (800×500 چرخیده -> pw=500, ph=800): خطوط kerf باید افقی (y ثابت، x از 905 تا 1395) باشند
  const kerfHorizontal = millingLines.filter(
    (e) => Number(e['10']) >= 905 && Number(e['11']) <= 1395 && Number(e['20']) === Number(e['21'])
  );
  assert.ok(kerfHorizontal.length >= 5, 'شیارهای cnc_kerf قطعه چرخیده باید افقی رسم شوند');
});

test('exportDxf — مستطیل CUT_OUTER بدون خط قطری و کاملاً بسته است', () => {
  const doorDxf = generateDoorDxfString({
    width: 450,
    height: 720,
    style: 'flat',
    hingeSide: 'left',
    handleType: 'none',
  });
  const doorEntities = parseDxfEntities(doorDxf).filter(
    (e) => e.type === 'LINE' && e['8'] === 'CUT_OUTER'
  );
  assert.equal(doorEntities.length, 4);
  assert.ok(
    doorEntities.some(
      (e) =>
        Number(e['10']) === 0 &&
        Number(e['20']) === 720 &&
        Number(e['11']) === 0 &&
        Number(e['21']) === 0
    ),
    'ضلع چپ باید از (0,720) به (0,0) بسته شود و قطر نزند'
  );

  const sideDxf = generateCabinetSideDxfString({
    cabType: 'base',
    cabWidth: 600,
    cabHeight: 820,
    cabDepth: 560,
    plinthHeight: 100,
  });
  const sideOuter = parseDxfEntities(sideDxf).filter(
    (e) => e.type === 'LINE' && e['8'] === 'CUT_OUTER'
  );
  assert.equal(sideOuter.length, 4);
  assert.ok(
    sideOuter.some(
      (e) =>
        Number(e['10']) === 0 &&
        Number(e['20']) === 720 &&
        Number(e['11']) === 0 &&
        Number(e['21']) === 0
    )
  );
});
