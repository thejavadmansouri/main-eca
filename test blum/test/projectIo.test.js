/**
 * تست ذخیره/بازگردانی پروژه (Schema v2 + مهاجرت v1 -> v2 + دسکتاپ) — اجرا با: npm test
 * (node:test داخلی؛ بدون وابستگی اضافه)
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  PROJECT_SCHEMA,
  PROJECT_VERSION,
  PROJECT_KEYS,
  serializeProject,
  applyProject,
  openProjectFromDesktop,
  downloadProjectFile,
} from '../src/utils/projectIo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
let viteServer = null;

after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

const fakeState = {
  orderList: [{ id: 'o1', title: 'پروژه تست', quantity: 2, parts: [] }],
  wallUnits: [{ id: 'w1', unitType: 'base_standard', width: 600 }],
  roomConfig: {
    shape: 'l_shape',
    backWallMm: 3600,
    wallThicknessMm: 40,
    openings: [],
    columns: [],
    utilities: [{ id: 'u1', kind: 'gas_pipe', wallSide: 'back', offsetMm: 1200, elevationMm: 1200 }],
  },
  catalogs: { materials: [{ id: 'white_16' }] },
  theme: { paletteId: 'kardo_navy' },
  quickEntryParts: [],
  cadEntities: [{ id: 'cad1', type: 'line', x1: 0, y1: 0, x2: 1000, y2: 0 }],
  // فیلدهای خارج از لیست — نباید در فایل بیایند
  activeTab: 'nesting',
  nestingResult: { groups: [] },
};

test('serializeProject نسخه v2 و شمارنده‌های cadEntities/roomUtilities را می‌نویسد', () => {
  const project = serializeProject(fakeState, { title: 'تست' });
  assert.equal(project.schema, PROJECT_SCHEMA);
  assert.equal(project.version, 2);
  assert.equal(PROJECT_VERSION, 2);
  assert.equal(project.app, 'Kardo Design Studio');
  assert.equal(project.title, 'تست');
  assert.ok(project.savedAt, 'savedAt باید داشته باشد');
  assert.equal(project.counts.orders, 1);
  assert.equal(project.counts.wallUnits, 1);
  assert.equal(project.counts.cadEntities, 1);
  assert.equal(project.counts.roomUtilities, 1);
  for (const key of PROJECT_KEYS) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(project.data, key) ===
        Object.prototype.hasOwnProperty.call(fakeState, key),
      `کلید ${key} باید دقیقاً مطابق وضعیت باشد`,
    );
  }
  assert.equal('activeTab' in project.data, false, 'حالت UI نباید در فایل پروژه باشد');
  assert.equal('nestingResult' in project.data, false, 'نستینگ باید دوباره محاسبه شود');
});

test('applyProject خروجی serialize نسخه v2 را کاملاً می‌پذیرد (round-trip)', () => {
  const project = serializeProject(fakeState);
  const res = applyProject(project);
  assert.equal(res.ok, true);
  assert.equal(res.version, 2);
  assert.equal(res.migratedFrom, undefined);
  assert.deepEqual(res.data.orderList, fakeState.orderList);
  assert.deepEqual(res.data.wallUnits, fakeState.wallUnits);
  assert.deepEqual(res.data.roomConfig, fakeState.roomConfig);
  assert.deepEqual(res.data.cadEntities, fakeState.cadEntities);
  assert.deepEqual(res.warnings, []);
});

test('applyProject فایل v1 را به v2 مهاجرت می‌دهد و آرایه‌های roomConfig و cadEntities را هیدراته می‌کند', () => {
  const legacyV1 = {
    schema: PROJECT_SCHEMA,
    version: 1,
    savedAt: '2025-12-01T10:00:00.000Z',
    app: 'Kardo AI (Test Blum)',
    data: {
      orderList: [{ id: 'old_o1', title: 'سفارش قدیمی', quantity: 1, parts: [] }],
      wallUnits: [{ id: 'old_w1', unitType: 'base_standard', width: 800 }],
      roomConfig: { shape: 'straight', backWallMm: 3200 },
      catalogs: { materials: [{ id: 'white_16' }] },
    },
  };
  const res = applyProject(legacyV1);
  assert.equal(res.ok, true);
  assert.equal(res.version, 2);
  assert.equal(res.migratedFrom, 1);
  assert.deepEqual(res.data.roomConfig.openings, []);
  assert.deepEqual(res.data.roomConfig.columns, []);
  assert.deepEqual(res.data.roomConfig.utilities, []);
  assert.equal(res.data.roomConfig.wallThicknessMm, 40);
  assert.equal(res.data.roomConfig.backWallMm, 3200);
  assert.deepEqual(res.data.cadEntities, []);
  assert.deepEqual(res.warnings, []);
});

test('فایل نامعتبر، نسخهٔ کمتر از 1 و نسخهٔ آینده (v3) رد می‌شوند', () => {
  assert.equal(applyProject(null).ok, false);
  assert.equal(applyProject({ schema: 'other', version: 1, data: {} }).ok, false);
  assert.equal(applyProject({ schema: PROJECT_SCHEMA, version: 0, data: {} }).ok, false);
  assert.equal(applyProject({ schema: PROJECT_SCHEMA, version: -1, data: {} }).ok, false);
  const future = serializeProject(fakeState);
  future.version = 3;
  const res = applyProject(future);
  assert.equal(res.ok, false);
  assert.ok(/نسخهٔ جدیدتر/.test(res.error));
});

test('فایل ناقص با هشدار باز می‌شود نه کرش', () => {
  const project = { schema: PROJECT_SCHEMA, version: PROJECT_VERSION, data: {} };
  const res = applyProject(project);
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.wallUnits, []);
  assert.deepEqual(res.data.orderList, []);
  assert.deepEqual(res.data.cadEntities, []);
  assert.ok(res.warnings.length >= 2);
  assert.equal('roomConfig' in res.data, false);
  assert.equal('catalogs' in res.data, false);
});

test('openProjectFromDesktop فایل v1 را می‌خواند، مهاجرت می‌دهد و مسیر را برمی‌گرداند', async () => {
  const legacyV1 = {
    schema: PROJECT_SCHEMA,
    version: 1,
    data: {
      orderList: [],
      wallUnits: [],
      roomConfig: { shape: 'l_shape', backWallMm: 4000 },
      catalogs: { materials: [] },
    },
  };
  const mockWin = {
    __TAURI__: {
      core: {
        invoke: async (cmd) => {
          assert.equal(cmd, 'open_project_file');
          return {
            opened: true,
            path: 'C:\\projects\\kitchen.json',
            content: JSON.stringify(legacyV1),
          };
        },
      },
    },
  };

  const res = await openProjectFromDesktop(mockWin);
  assert.equal(res.ok, true);
  assert.equal(res.migratedFrom, 1);
  assert.equal(res.path, 'C:\\projects\\kitchen.json');
  assert.deepEqual(res.data.roomConfig.utilities, []);
  assert.deepEqual(res.data.roomConfig.columns, []);
  assert.deepEqual(res.data.roomConfig.openings, []);

  // حالت لغو دیالوگ
  const cancelWin = {
    __TAURI__: {
      core: {
        invoke: async () => ({ opened: false, path: null, content: null }),
      },
    },
  };
  const cancelled = await openProjectFromDesktop(cancelWin);
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.cancelled, true);

  // حالت مرورگر (غیردسکتاپ)
  const webRes = await openProjectFromDesktop({});
  assert.equal(webRes.ok, false);
  assert.equal(webRes.cancelled, false);
});

test('downloadProjectFile در حالت دسکتاپ save_project_file را صدا می‌زند', async () => {
  const prevWin = globalThis.window;
  const calls = [];
  globalThis.window = {
    __TAURI__: {
      core: {
        invoke: async (cmd, args) => {
          calls.push({ cmd, args });
          return { handled: true, saved: true, path: 'C:\\projects\\saved.json' };
        },
      },
    },
  };
  try {
    const ok = await downloadProjectFile(fakeState, 'kitchen.json', { title: 'آشپزخانه' });
    assert.equal(ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'save_project_file');
    assert.equal(calls[0].args.defaultName, 'kitchen.json');
    const parsed = JSON.parse(calls[0].args.content);
    assert.equal(parsed.version, 2);
    assert.equal(parsed.app, 'Kardo Design Studio');
  } finally {
    if (prevWin === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWin;
    }
  }
});

test('NOTE-9: useDoorStore.importProject فیلدهای roomConfig را با withRoomDefaults هیدراته می‌کند', async () => {
  viteServer = await createServer({
    root: rootDir,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  const { useDoorStore } = await viteServer.ssrLoadModule('/src/store/useDoorStore.js');
  const legacyV1 = {
    schema: PROJECT_SCHEMA,
    version: 1,
    data: {
      orderList: [],
      wallUnits: [],
      roomConfig: { shape: 'u_shape', backWallMm: 4100 },
      catalogs: { materials: [] },
    },
  };
  const applied = applyProject(legacyV1);
  // شبیه‌سازی ورودی خام ناقص بدون utilities برای تست مستقیم withRoomDefaults
  const partialRes = {
    ...applied,
    data: { ...applied.data, roomConfig: { shape: 'u_shape', backWallMm: 4100 } },
  };
  const res = await useDoorStore.getState().importProject(partialRes);
  assert.equal(res.migratedFrom, 1);
  const rc = useDoorStore.getState().roomConfig;
  assert.equal(rc.shape, 'u_shape');
  assert.equal(rc.backWallMm, 4100);
  assert.ok(Array.isArray(rc.openings));
  assert.ok(Array.isArray(rc.columns));
  assert.ok(Array.isArray(rc.utilities));
  assert.equal(useDoorStore.getState().studioHistoryPast.length, 0);
  assert.equal(useDoorStore.getState().studioHistoryFuture.length, 0);
  useDoorStore.getState().resetAll();
});
