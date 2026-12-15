import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseDxfFile } from '../src/io/dxfImport.js';
import { extractPartsFrom3dScene } from '../src/io/model3dImport.js';
import { generateProductionRoute } from '../src/utils/workflowGenerator.js';
import { computeOrderLifecycle } from '../src/utils/routingEngine.js';

/** ساخت سریع رشتهٔ DXF از مستطیل‌های بسته، دایره‌ها و متون */
function buildSyntheticDxf({ rects = [], circles = [], texts = [] }) {
  const lines = ['0', 'SECTION', '2', 'ENTITIES'];

  rects.forEach((r) => {
    lines.push(
      '0', 'LWPOLYLINE',
      '8', r.layer || '0',
      '70', '1',
      '10', String(r.x), '20', String(r.y),
      '10', String(r.x + r.w), '20', String(r.y),
      '10', String(r.x + r.w), '20', String(r.y + r.h),
      '10', String(r.x), '20', String(r.y + r.h),
    );
  });

  circles.forEach((c) => {
    lines.push(
      '0', 'CIRCLE',
      '8', c.layer || '0',
      '10', String(c.x),
      '20', String(c.y),
      '40', String(c.r),
    );
  });

  texts.forEach((t) => {
    lines.push(
      '0', 'TEXT',
      '8', t.layer || '0',
      '10', String(t.x),
      '20', String(t.y),
      '1', t.text,
    );
  });

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

test('DXF بدون هیچ نوشته و لایه استاندارد — تشخیص هندسی کافی‌بار، کشودار، هوایی و هود از روی نما', () => {
  const dxf = buildSyntheticDxf({
    rects: [
      // ۱. یونیت قدی کافی‌بار (۱۱۰۰×۲۱۵۰) همراه با نیش میانی در ارتفاع ۸۵۰
      { x: 0, y: 0, w: 1100, h: 2150 },
      { x: 20, y: 850, w: 1060, h: 550 },

      // ۲. یونیت زمینی ۳ کشو (۸۰۰×۸۵۰) با ۳ نمای کشوی افقی
      { x: 1150, y: 0, w: 800, h: 850 },
      { x: 1155, y: 20, w: 790, h: 250 },
      { x: 1155, y: 285, w: 790, h: 250 },
      { x: 1155, y: 550, w: 790, h: 250 },

      // ۳. کابینت هوایی استاندارد (۸۰۰×۷۲۰) در تراز ۱۴۳۰
      { x: 1150, y: 1430, w: 800, h: 720 },

      // ۴. یونیت هود کوتاه‌تر در تراز بالاتر (۹۰۰×۵۰۰ در تراز ۱۶۵۰) + دهانه لوله دودکش
      { x: 2000, y: 1650, w: 900, h: 500 },
    ],
    circles: [
      { x: 2450, y: 1900, r: 75 }, // دایره ۱۵۰mm دودکش هود
    ],
  });

  const parsed = parseDxfFile(dxf);
  const unitTypes = parsed.detectedAssemblies.map((a) => a.unitType);

  assert.ok(unitTypes.includes('coffee_bar'), 'باید کافی‌بار را از هندسه نیش میانی تشخیص دهد');
  assert.ok(unitTypes.includes('base_drawers'), 'باید یونیت کشودار را از ۳ ردیف افقی تشخیص دهد');
  assert.ok(unitTypes.includes('wall_standard'), 'باید کابینت هوایی استاندارد را تشخیص دهد');
  assert.ok(unitTypes.includes('hood_unit'), 'باید یونیت هود را از ارتفاع کوتاه‌تر/دودکش تشخیص دهد');

  const coffee = parsed.detectedAssemblies.find((a) => a.unitType === 'coffee_bar');
  assert.equal(coffee.width, 1100);
  assert.equal(coffee.height, 2150);
  assert.ok(coffee.parts.length >= 5, 'کافی‌بار باید ریزقطعات کامل BOM تولید کند');
});

test('DXF با نوشته‌های فارسی — تشخیص دقیق باکس یخچال و زیرسینک و اتصال قطعات به یونیت مادر', () => {
  const dxf = buildSyntheticDxf({
    rects: [
      { x: 0, y: 0, w: 1000, h: 2150 },
      { x: 1100, y: 0, w: 900, h: 850 },
      { x: 1104, y: 10, w: 442, h: 830 },
      { x: 1554, y: 10, w: 442, h: 830 },
    ],
    texts: [
      { x: 400, y: 1900, text: 'باکس یخچال ساید' },
      { x: 1450, y: 400, text: 'زیرسینک ضدآب' },
    ],
  });

  const parsed = parseDxfFile(dxf);
  const types = parsed.detectedAssemblies.map((a) => a.unitType);
  assert.ok(types.includes('fridge_box'));
  assert.ok(types.includes('base_sink'));

  const doorContours = parsed.parts.filter((p) => p.role === 'door');
  assert.equal(doorContours.length, 2, 'دو لنگه داخل زیرسینک باید درب تشخیص داده شوند');
  assert.ok(doorContours.every((d) => d.parentUnitType === 'base_sink'));
});

test('مدل 3ds Max بدون نام‌گذاری (Box001..) با واحد سانتی‌متر — تشخیص مقیاس و تفکیک درب، بدنه، طبقه و فیبر', () => {
  const group = new THREE.Group();
  const addBoxCm = (name, sx, sy, sz, cx, cy, cz) => {
    const geom = new THREE.BoxGeometry(sx, sy, sz);
    const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(cx, cy, cz);
    group.add(mesh);
  };

  // یونیت ۸۰×۸۵×۵۶ سانتی‌متر در مکس (بدون هیچ نام معنادار روی مش‌ها!)
  addBoxCm('Box001', 1.8, 85, 56, -39.1, 42.5, 0);   // دیواره چپ
  addBoxCm('Box002', 1.8, 85, 56, 39.1, 42.5, 0);    // دیواره راست
  addBoxCm('Box003', 76.4, 1.8, 56, 0, 0.9, 0);      // کف یونیت
  addBoxCm('Box004', 76, 1.8, 50, 0, 42, 0);         // طبقه میانی
  addBoxCm('Box005', 79, 84, 0.4, 0, 42.5, -27.8);   // فیبر پشت ۴ میل
  addBoxCm('Box006', 39.6, 84.6, 1.8, -19.9, 42.5, 28.9); // درب چپ جلو
  addBoxCm('Box007', 39.6, 84.6, 1.8, 19.9, 42.5, 28.9);  // درب راست جلو

  const res = extractPartsFrom3dScene(group);
  assert.match(res.unit, /cm → mm/);
  assert.equal(res.parts.length, 7);
  assert.equal(res.detectedAssemblies.length, 1);

  const roles = res.parts.map((p) => p.role);
  assert.equal(roles.filter((r) => r === 'door').length, 2, 'دو پنل جلویی باید درب تشخیص داده شوند');
  assert.equal(roles.filter((r) => r === 'back_panel').length, 1, 'پنل نازک پشتی باید فیبر پشت شود');
  assert.equal(roles.filter((r) => r === 'shelf').length, 1, 'پنل افقی میانی باید طبقه متحرک شود');
  assert.equal(roles.filter((r) => r === 'carcass').length, 3, 'دو دیواره و کف باید بدنه شوند');
});

test('ترتیب استاندارد کارگاه MDF و استپر هوشمند مرحله بعدی (computeOrderLifecycle)', () => {
  // درب ملامینه معمولی: اول برش ← نوار PVC ← سوراخ‌کاری گازور ← مونتاژ یونیت مادر
  const melamineDoorRoute = generateProductionRoute({
    name: 'درب کابینت',
    role: 'door',
    isDoor: true,
    materialType: 'melamine_mdf',
    parentUnitTitle: 'کافی‌بار ۱',
    features: { hasCNC: true, cncType: 'nesting_drill', pvcEdgesCount: 4, hasHingeDrill: true },
  });
  const ids = melamineDoorRoute.map((s) => s.id);
  assert.deepEqual(ids, ['cut', 'pvc_edge', 'cnc', 'qc_assembly']);
  assert.match(melamineDoorRoute[3].title, /کافی‌بار ۱/);

  // تست پیشروی مرحله بعدی سفارش
  const orderList = [
    {
      id: 'ord_coffee',
      title: 'کافی‌بار مدرن',
      unitType: 'coffee_bar',
      quantity: 1,
      parts: [
        {
          id: 'p_door_1',
          name: 'درب کافی‌بار',
          length: 720,
          width: 450,
          thickness: 18,
          count: 1,
          role: 'door',
          isDoor: true,
          materialType: 'melamine_mdf',
          features: { hasCNC: true, cncType: 'nesting_drill', pvcEdgesCount: 4, hasHingeDrill: true },
        },
      ],
    },
  ];

  // ۱. بلافاصله بعد از ثبت سفارش (قبل از نستینگ) → مرحله بعدی: چیدمان برش ورق
  const s1 = computeOrderLifecycle({ orderList, nestingResult: null });
  assert.equal(s1.nextAction.stepNum, 2);
  assert.equal(s1.nextAction.actionKey, 'goto_nesting');

  // ۲. پس از نستینگ → مرحله بعدی: ایستگاه برش
  const fakeNesting = { groups: [{ materialId: 'white_16', sheets: [{}] }] };
  const s2 = computeOrderLifecycle({ orderList, nestingResult: fakeNesting });
  assert.equal(s2.nextAction.stepNum, 3);
  assert.equal(s2.nextAction.stationId, 'cut');

  // ۳. پس از تیک خوردن برش → خودکار می‌رود سراغ نوار PVC!
  const s3 = computeOrderLifecycle({
    orderList,
    nestingResult: fakeNesting,
    cutPartsStatus: { p_door_1: { isCut: true } },
  });
  assert.equal(s3.nextAction.stationId, 'banding');

  // ۴. پس از تیک خوردن نوار PVC و گازور/CNC → آماده مونتاژ یونیت!
  const s4 = computeOrderLifecycle({
    orderList,
    nestingResult: fakeNesting,
    cutPartsStatus: { p_door_1: { isCut: true } },
    stationPartsStatus: { p_door_1: { banding: true, cnc: true } },
  });
  assert.equal(s4.nextAction.stepNum, 4);
  assert.equal(s4.unitStatuses[0].isReadyForAssembly, true);
});
