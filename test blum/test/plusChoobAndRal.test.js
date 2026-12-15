import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

import { PLUS_CHOOB_DOORS, getPlusChoobDoorByCode } from '../src/utils/plusChoobCatalog.js';
import { RAL_COLORS, NCS_COLORS, NOVA_COLORS, findRalColor } from '../src/utils/ralColors.js';
import { calculateCabinetParts } from '../src/utils/cutlistCalculator.js';
import {
  mapStyleToKardoFacade,
  translatePartToDesignSnapshot,
  convertTestBlumPartToKardo,
  buildKardoStep2Payload,
  mapIncomingKardoPartsToStudioParts,
} from '../src/utils/kardoWizardBridge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let viteServer = null;
async function getViteServer() {
  if (!viteServer) {
    viteServer = await createServer({
      root: rootDir,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
  }
  return viteServer;
}

after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

// ── 1. کاتالوگ، فایل‌ها و اکشن‌های استور ───────────────────────────────
test('useDoorStore: انتخاب درب پلاس چوب، کد رنگ RAL، کد سفارشی، پاک‌سازی، resetAll و partialize', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  // اطمینان از وجود تمام ۳۴ فایل تصویر webp در public/doors/plus-choob
  assert.equal(PLUS_CHOOB_DOORS.length, 34);
  for (const door of PLUS_CHOOB_DOORS) {
    const imgFile = path.join(rootDir, 'public', door.imagePath.replace(/^\//, ''));
    assert.equal(fs.existsSync(imgFile), true, `تصویر ${imgFile} باید موجود باشد`);
  }

  let st = useDoorStore.getState();
  assert.equal(st.doorModelCode, '');
  assert.equal(st.ralCode, '');
  assert.equal(st.ralNameFa, '');
  assert.equal(st.colorAssignMode, 'UNASSIGNED');

  // انتخاب DN 2038 (ورق ۲۵ میل، inset_frame، رنگ پیش‌نمایش بدون ادعای RAL)
  st.selectPlusChoobDoor('DN 2038');
  st = useDoorStore.getState();
  assert.equal(st.doorModelCode, 'DN 2038');
  assert.equal(st.style, 'inset_frame');
  assert.equal(st.thickness, 25);
  assert.equal(st.finish, 'matte');
  assert.equal(st.materialType, 'solid');
  assert.equal(st.colorAssignMode, 'UNASSIGNED');
  assert.equal(st.ralCode, '');
  assert.equal(st.color, getPlusChoobDoorByCode('DN 2038').defaultColorHex);

  // انتخاب رنگ استاندارد RAL 7035
  const ral7035 = findRalColor('7035');
  assert.ok(ral7035);
  st.selectRalColor(ral7035);
  st = useDoorStore.getState();
  assert.equal(st.ralCode, 'RAL 7035');
  assert.equal(st.ralNameFa, ral7035.nameFa);
  assert.equal(st.color, ral7035.hex);
  assert.equal(st.colorAssignMode, 'RAL');

  // اگر بعد از انتخاب RAL مدل درب عوض شود، رنگ RAL باید حفظ شود
  st.selectPlusChoobDoor('DL 2094');
  st = useDoorStore.getState();
  assert.equal(st.doorModelCode, 'DL 2094');
  assert.equal(st.style, 'fluted');
  assert.equal(st.ralCode, 'RAL 7035');
  assert.equal(st.color, ral7035.hex);
  assert.equal(st.colorAssignMode, 'RAL');

  // کد سفارشی کارگاهی
  st.setCustomColorCode('K-317', '#AABBCC');
  st = useDoorStore.getState();
  assert.equal(st.ralCode, 'K-317');
  assert.equal(st.ralNameFa, '');
  assert.equal(st.color, '#AABBCC');
  assert.equal(st.colorAssignMode, 'CUSTOM');

  // پاک‌سازی کد رنگ (تعیین در مراحل بعد)
  st.clearRalColor();
  st = useDoorStore.getState();
  assert.equal(st.ralCode, '');
  assert.equal(st.ralNameFa, '');
  assert.equal(st.colorAssignMode, 'UNASSIGNED');

  // بررسی persist.partialize
  st.selectRalColor('9010');
  const persistOpts = useDoorStore.persist.getOptions();
  const persisted = persistOpts.partialize(useDoorStore.getState());
  assert.equal(persisted.doorModelCode, 'DL 2094');
  assert.equal(persisted.ralCode, 'RAL 9010');
  assert.equal(persisted.colorAssignMode, 'RAL');
  assert.ok('ralNameFa' in persisted);

  // بررسی clearPlusChoobDoor و resetAll
  st.clearPlusChoobDoor();
  assert.equal(useDoorStore.getState().doorModelCode, '');

  st.selectPlusChoobDoor('DC 2056');
  st.selectRalColor('7016');
  st.resetAll();
  st = useDoorStore.getState();
  assert.equal(st.doorModelCode, '');
  assert.equal(st.ralCode, '');
  assert.equal(st.ralNameFa, '');
  assert.equal(st.colorAssignMode, 'UNASSIGNED');
});

test('useDoorStore.addToOrder: ثبت سفارش در حالت door و cabinet با انتشار کد طرح و RAL', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  // حالت درب تک
  useDoorStore.getState().setParams({ mode: 'door', width: 450, height: 720, quantity: 2 });
  useDoorStore.getState().selectPlusChoobDoor('DN 2030');
  useDoorStore.getState().selectRalColor('7035');
  useDoorStore.getState().addToOrder();

  let orderList = useDoorStore.getState().orderList;
  assert.equal(orderList.length, 1);
  const doorOrder = orderList[0];
  assert.equal(doorOrder.itemType, 'door');
  assert.equal(doorOrder.doorModelCode, 'DN 2030');
  assert.equal(doorOrder.ralCode, 'RAL 7035');
  assert.equal(doorOrder.colorAssignMode, 'RAL');
  assert.equal(doorOrder.isCnc, true);
  assert.equal(doorOrder.color, '#D7D7D7');
  assert.match(doorOrder.notes, /DN 2030/);
  assert.match(doorOrder.notes, /RAL 7035/);
  assert.equal(doorOrder.parts[0].doorModelCode, 'DN 2030');
  assert.equal(doorOrder.parts[0].ralCode, 'RAL 7035');
  assert.equal(doorOrder.parts[0].isCnc, true);

  // حالت یونیت تک
  useDoorStore.getState().setParams({
    mode: 'cabinet',
    cabWidth: 800,
    cabHeight: 850,
    cabDepth: 560,
    frontType: 'door_double',
  });
  useDoorStore.getState().selectPlusChoobDoor('DL 2092');
  useDoorStore.getState().selectRalColor('9005');
  useDoorStore.getState().addToOrder();

  orderList = useDoorStore.getState().orderList;
  assert.equal(orderList.length, 2);
  const cabOrder = orderList[0];
  assert.equal(cabOrder.itemType, 'cabinet');
  assert.equal(cabOrder.doorModelCode, 'DL 2092');
  assert.equal(cabOrder.ralCode, 'RAL 9005');
  assert.equal(cabOrder.colorAssignMode, 'RAL');
  assert.equal(cabOrder.isCnc, true);
  const cabDoors = cabOrder.parts.filter((p) => p.isDoor);
  assert.equal(cabDoors.length, 1);
  assert.equal(cabDoors[0].doorModelCode, 'DL 2092');
  assert.equal(cabDoors[0].ralCode, 'RAL 9005');
  assert.equal(cabDoors[0].color, '#0A0A0A');
});

// ── 2. cutlistCalculator ──────────────────────────────────────────────
test('cutlistCalculator: انتشار متادیتای پلاس چوب و RAL روی درب‌ها/کشوها و حفظ رفتار پایه هنگام خالی بودن', () => {
  const plainRes = calculateCabinetParts({
    cabWidth: 600,
    cabHeight: 820,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 100,
    cabType: 'base',
    cabDoorType: 'full_overlay',
    frontType: 'door_single',
    style: 'double_frame',
  });
  const plainDoor = plainRes.parts.find((p) => p.isDoor);
  assert.equal(plainDoor.doorModelCode, null);
  assert.equal(plainDoor.ralCode, null);
  assert.equal(plainDoor.colorAssignMode, 'UNASSIGNED');
  assert.equal(plainDoor.finish, 'membrane');
  assert.equal(plainDoor.features.pvcEdgesCount, 0);

  // مدل پلی‌اورتان DE 2070 + RAL 9010 روی یونیت کشودار
  const puRes = calculateCabinetParts({
    cabWidth: 800,
    cabHeight: 850,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 100,
    cabType: 'base',
    cabDoorType: 'full_overlay',
    frontType: 'drawers',
    drawerCount: 3,
    style: 'shaker',
    thickness: 25,
    color: '#FFFFFF',
    doorModelCode: 'DE 2070',
    ralCode: 'RAL 9010',
    ralNameFa: 'سفید خالص',
    colorAssignMode: 'RAL',
  });
  const drawerFront = puRes.parts.find((p) => p.role === 'drawer_front');
  assert.equal(drawerFront.doorModelCode, 'DE 2070');
  assert.equal(drawerFront.ralCode, 'RAL 9010');
  assert.equal(drawerFront.ralNameFa, 'سفید خالص');
  assert.equal(drawerFront.colorAssignMode, 'RAL');
  assert.equal(drawerFront.color, '#FFFFFF');
  assert.equal(drawerFront.features.hasCNC, true);
  assert.equal(drawerFront.finish, 'polyurethane');
  assert.equal(drawerFront.features.pvcEdgesCount, 4);
  assert.match(drawerFront.notes, /DE 2070/);
  assert.match(drawerFront.notes, /RAL 9010/);

  // قطعات بدنه نباید doorModelCode یا ralCode درب را بگیرند
  const gable = puRes.parts.find((p) => p.role === 'carcass');
  assert.equal(gable.doorModelCode, undefined);
  assert.equal(gable.ralCode, undefined);
});

// ── 3. kardoWizardBridge ──────────────────────────────────────────────
test('kardoWizardBridge: نگاشت سبک‌های پلاس چوب، displayColor پویا، و حفظ material.code', () => {
  assert.equal(mapStyleToKardoFacade('inset_frame'), 'SHAKER_CNC');
  assert.equal(mapStyleToKardoFacade('roman_vacuum'), 'SHAKER_CNC');
  assert.equal(mapStyleToKardoFacade('minimal_vacuum'), 'SHAKER_CNC');
  assert.equal(mapStyleToKardoFacade('raised_panel'), 'DOUBLE_FRAME');
  assert.equal(mapStyleToKardoFacade('fluted'), 'FLUTED');

  const part = {
    id: 'p-1',
    name: 'درب پلاس چوب DN 2033',
    width: 450,
    length: 720,
    thickness: 18,
    materialId: 'raw_18',
    material: 'ام‌دی‌اف خام ۱۸ میل',
    isDoor: true,
    isCnc: true,
    style: 'roman_vacuum',
    doorModelCode: 'DN 2033',
    ralCode: 'RAL 7035',
    ralNameFa: 'طوسی روشن (صنعتی)',
    colorAssignMode: 'RAL',
    color: '#D7D7D7',
  };

  const snap = translatePartToDesignSnapshot(part, { id: 'ord-1', title: 'درب تک' });
  assert.equal(snap.style, 'SHAKER_CNC');
  assert.equal(snap.material.code, 'raw_18');
  assert.equal(snap.material.displayColor, '#D7D7D7');
  assert.equal(snap.params.doorModelCode, 'DN 2033');
  assert.equal(snap.params.ralCode, 'RAL 7035');
  assert.equal(snap.params.ralNameFa, 'طوسی روشن (صنعتی)');
  assert.equal(snap.params.colorAssignMode, 'RAL');
  assert.ok(snap.cncOps.length > 0);

  const { rawPart, customUnit } = convertTestBlumPartToKardo(part, { id: 'ord-1', quantity: 1 }, 0);
  assert.equal(rawPart.doorModelCode, 'DN 2033');
  assert.equal(rawPart.ralCode, 'RAL 7035');
  assert.equal(rawPart.colorAssignMode, 'RAL');
  assert.equal(rawPart.isCnc, true);
  assert.equal(rawPart.materialId, 'raw_18');
  assert.match(rawPart.notes, /DN 2033/);
  assert.match(rawPart.notes, /RAL 7035/);

  assert.equal(customUnit.doorModelCode, 'DN 2033');
  assert.equal(customUnit.ralCode, 'RAL 7035');
  assert.equal(customUnit.colorAssignMode, 'RAL');
  assert.equal(customUnit.isCnc, true);
  assert.equal(customUnit.materialId, 'raw_18');
  assert.match(customUnit.notes, /DN 2033/);

  const payload = buildKardoStep2Payload({
    orderList: [
      {
        id: 'ord-1',
        title: 'درب تک (DN 2033)',
        quantity: 1,
        parts: [part],
      },
    ],
  });
  assert.equal(payload.parts.length, 1);
  assert.equal(payload.customUnits[0].doorModelCode, 'DN 2033');
  assert.equal(payload.customUnits[0].ralCode, 'RAL 7035');
  assert.ok(payload.suggestedMetrics.cncOpsCount > 0);
});

// ── 4. SSR رندر کامپوننت‌ها و قواعد وضوح (R4) ──────────────────────────
test('PlusChoobDoorPicker & RalColorSection: رندر کامل ۳۴ درب، ۴۸ رنگ RAL، حالت بدون انتخاب و بدون «افزودن درب»', async () => {
  const server = await getViteServer();
  const { PlusChoobDoorPicker } = await server.ssrLoadModule('/src/components/PlusChoobDoorPicker.jsx');
  const { RalColorSection } = await server.ssrLoadModule('/src/components/RalColorSection.jsx');

  const pickerHtml = renderToStaticMarkup(
    React.createElement(PlusChoobDoorPicker, {
      doorModelCode: 'DN 2030',
      onSelectDoor: () => {},
      onClearDoor: () => {},
    }),
  );

  for (const door of PLUS_CHOOB_DOORS) {
    assert.ok(pickerHtml.includes(door.code), `کد ${door.code} باید رندر شود`);
    assert.ok(pickerHtml.includes(door.imagePath.replace(/^\//, '')), `مسیر عکس ${door.code} باید رندر شود`);
  }
  assert.ok(pickerHtml.includes('درب CNC'), 'برچسب صریح درب CNC باید نمایش داده شود');
  assert.ok(pickerHtml.includes('<bdi dir="ltr">DN 2030</bdi>'), 'کد باید در <bdi dir="ltr"> رندر شود');
  assert.ok(pickerHtml.includes('انتخاب <bdi dir="ltr">DC 2050</bdi>'), 'متن دکمه انتخاب باید استاندارد باشد');
  assert.equal(/افزودن درب/.test(pickerHtml), false, 'دکمه‌ها نباید متن «افزودن درب» داشته باشند');

  const ralUnassignedHtml = renderToStaticMarkup(
    React.createElement(RalColorSection, {
      ralCode: '',
      ralNameFa: '',
      color: '#e2e8f0',
      colorAssignMode: 'UNASSIGNED',
      onSelectRal: () => {},
      onCustomColor: () => {},
      onClearColor: () => {},
    }),
  );
  assert.ok(
    ralUnassignedHtml.includes('تعیین نشده · بعدی'),
    'حالت تعیین بعدی باید صریح و فشرده نمایش داده شود',
  );
  assert.ok(ralUnassignedHtml.includes('تعیین رنگ در مراحل بعد (بدون کد)'));
  assert.ok(ralUnassignedHtml.includes('RAL 7035'));
  assert.ok(ralUnassignedHtml.includes('NCS S 0502-Y'));
  assert.ok(ralUnassignedHtml.includes('NOVA F497'));
  assert.equal(ralUnassignedHtml.includes('RAL 3020'), false, 'در حالت بسته فقط پیشنهادها نمایش داده می‌شوند');

  const ralExpandedHtml = renderToStaticMarkup(
    React.createElement(RalColorSection, {
      ralCode: '',
      ralNameFa: '',
      color: '#e2e8f0',
      colorAssignMode: 'UNASSIGNED',
      defaultOpen: true,
      onSelectRal: () => {},
      onCustomColor: () => {},
      onClearColor: () => {},
    }),
  );
  assert.ok(RAL_COLORS.length >= 48, 'باید حداقل ۴۸ رنگ استاندارد RAL موجود باشد');
  assert.ok(NCS_COLORS.length >= 40, 'باید حداقل ۴۰ رنگ استاندارد NCS موجود باشد');
  assert.ok(NOVA_COLORS.length >= 40, 'باید حداقل ۴۰ رنگ استاندارد NOVA موجود باشد');
  for (const entry of [...RAL_COLORS, ...NCS_COLORS, ...NOVA_COLORS]) {
    assert.ok(ralExpandedHtml.includes(entry.ralCode), `کد رنگ ${entry.ralCode} باید رندر شود`);
  }

  const ralAssignedHtml = renderToStaticMarkup(
    React.createElement(RalColorSection, {
      ralCode: 'RAL 7035',
      ralNameFa: 'طوسی روشن (صنعتی)',
      color: '#D7D7D7',
      colorAssignMode: 'RAL',
      onSelectRal: () => {},
      onCustomColor: () => {},
      onClearColor: () => {},
    }),
  );
  assert.ok(ralAssignedHtml.includes('<bdi dir="ltr">RAL 7035</bdi>'));
  assert.ok(ralAssignedHtml.includes('تغییر / حذف'));
});

test('DoorControls & CabinetControls: یکپارچه‌سازی کامل و نمایش پیام راهنمای حالت embed=kardo-wizard', async () => {
  const server = await getViteServer();
  const prevWindow = globalThis.window;
  globalThis.window = {
    location: { search: '?embed=kardo-wizard&channel=test-chan' },
  };
  try {
    const { DoorControls } = await server.ssrLoadModule('/src/components/DoorControls.jsx');
    const { CabinetControls } = await server.ssrLoadModule('/src/components/CabinetControls.jsx');

    const doorHtml = renderToStaticMarkup(React.createElement(DoorControls));
    const cabHtml = renderToStaticMarkup(React.createElement(CabinetControls));

    const cueText = 'برای انتقال درب/یونیت و کد رنگ RAL به سفارش کاردو، دکمهٔ «افزودن به لیست سفارش» را بزنید.';
    assert.ok(doorHtml.includes('DN 2030'), 'DoorControls باید کاتالوگ پلاس چوب را رندر کند');
    assert.ok(doorHtml.includes('RAL 7035'), 'DoorControls باید بخش RAL را رندر کند');
    assert.ok(doorHtml.includes(cueText), 'DoorControls در حالت embed باید پیام راهنما را نمایش دهد');

    assert.ok(cabHtml.includes('DN 2030'), 'CabinetControls باید کاتالوگ پلاس چوب را رندر کند');
    assert.ok(cabHtml.includes('RAL 7035'), 'CabinetControls باید بخش RAL را رندر کند');
    assert.ok(cabHtml.includes(cueText), 'CabinetControls در حالت embed باید پیام راهنما را نمایش دهد');
  } finally {
    globalThis.window = prevWindow;
  }
});

test('OrderListPanel: نمایش برچسب‌های فارسی سبک، کد طرح پلاس چوب و کد RAL بدون نمایش خام inset_frame', async () => {
  const server = await getViteServer();
  const { OrderListPanel } = await server.ssrLoadModule('/src/components/OrderListPanel.jsx');

  const testOrders = [
    {
      id: 'ord-dn2037',
      itemType: 'door',
      title: 'درب تک (DN 2037)',
      style: 'inset_frame',
      doorModelCode: 'DN 2037',
      ralCode: 'RAL 7035',
      ralNameFa: 'طوسی روشن (صنعتی)',
      color: '#D7D7D7',
      width: 450,
      height: 720,
      quantity: 1,
      totalArea: 0.324,
      totalHinges: 2,
      totalDrawers: 0,
      totalPrice: 1200000,
      parts: [
        {
          name: 'درب پلاس چوب DN 2037',
          width: 450,
          length: 720,
          count: 1,
          isDoor: true,
          isCnc: true,
          doorModelCode: 'DN 2037',
          ralCode: 'RAL 7035',
        },
      ],
    },
    {
      id: 'ord-inset-no-title',
      itemType: 'door',
      style: 'inset_frame',
      width: 450,
      height: 720,
      quantity: 1,
      totalArea: 0.324,
      totalHinges: 2,
      totalDrawers: 0,
      totalPrice: 1100000,
      parts: [],
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(OrderListPanel, { orderListOverride: testOrders }),
  );
  assert.ok(html.includes('<bdi dir="ltr">DN 2037</bdi>'), 'کد DN 2037 باید با bdi dir=ltr نمایش داده شود');
  assert.ok(html.includes('<bdi dir="ltr">RAL 7035</bdi>'), 'کد RAL 7035 باید با bdi dir=ltr نمایش داده شود');
  assert.ok(html.includes('قاب داخلی (Inset)'), 'سبک inset_frame باید برچسب فارسی داشته باشد');
  assert.equal(/\binset_frame\b/.test(html), false, 'نام خام انگلیسی inset_frame نباید در UI نمایش داده شود');
});

test('KARDO_STEP2_INIT round-trip: mapIncomingKardoPartsToStudioParts + addQuickEntryPartsToOrder + buildKardoStep2Payload', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  const incomingParts = [
    {
      id: 'kardo-door-1',
      name: 'درب پلاس چوب DN 2037',
      widthMm: 450,
      lengthMm: 720,
      thicknessMm: 18,
      count: 2,
      partType: 'DOOR',
      isDoor: true,
      isCnc: true,
      material: 'ام‌دی‌اف خام ۱۸ میل',
      materialId: 'raw_18',
      designSnapshot: {
        params: {
          style: 'inset_frame',
          doorModelCode: 'DN 2037',
          ralCode: 'RAL 7035',
          ralNameFa: 'طوسی روشن (صنعتی)',
          colorAssignMode: 'RAL',
        },
        material: {
          displayColor: '#D7D7D7',
        },
      },
    },
  ];

  const mapped = mapIncomingKardoPartsToStudioParts(incomingParts);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].doorModelCode, 'DN 2037');
  assert.equal(mapped[0].ralCode, 'RAL 7035');
  assert.equal(mapped[0].ralNameFa, 'طوسی روشن (صنعتی)');
  assert.equal(mapped[0].colorAssignMode, 'RAL');
  assert.equal(mapped[0].color, '#D7D7D7');
  assert.equal(mapped[0].style, 'inset_frame');

  useDoorStore.getState().setQuickEntryParts(mapped);
  useDoorStore.getState().addQuickEntryPartsToOrder(mapped);

  const payload = buildKardoStep2Payload(useDoorStore.getState());
  assert.equal(payload.parts.length, 1);
  assert.equal(payload.parts[0].doorModelCode, 'DN 2037');
  assert.equal(payload.parts[0].ralCode, 'RAL 7035');
  assert.equal(payload.parts[0].ralNameFa, 'طوسی روشن (صنعتی)');
  assert.equal(payload.parts[0].colorAssignMode, 'RAL');
  assert.equal(payload.parts[0].designSnapshot.material.displayColor, '#D7D7D7');
  assert.equal(payload.customUnits[0].doorModelCode, 'DN 2037');
  assert.equal(payload.customUnits[0].ralCode, 'RAL 7035');
});
