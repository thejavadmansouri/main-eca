/**
 * تست پل دسکتاپ آفلاین کاردو (desktopBridge.js + saveFile.js) — اجرا با: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDesignerDesktop,
  invokeDesktop,
  getDesktopInfo,
  saveProjectNative,
  openProjectNative,
  saveTextFileNative,
  readAutosaveNative,
  writeAutosaveNative,
  nestSheetsNative,
  exportDxfNative,
  exportGcodeNative,
  toggleFullscreenNative,
} from '../src/utils/desktopBridge.js';
import { saveTextFile } from '../src/utils/saveFile.js';

function createMockDesktopWin(responder) {
  const calls = [];
  const win = {
    __TAURI_INTERNALS__: {},
    __TAURI__: {
      core: {
        invoke: async (cmd, args) => {
          calls.push({ cmd, args });
          return responder ? responder(cmd, args) : { ok: true, cmd, args };
        },
      },
    },
  };
  return { win, calls };
}

test('isDesignerDesktop محیط وب و Tauri v2 را درست تشخیص می‌دهد', () => {
  assert.equal(isDesignerDesktop(null), false);
  assert.equal(isDesignerDesktop(undefined), false);
  assert.equal(isDesignerDesktop({}), false);
  assert.equal(isDesignerDesktop({ __TAURI_INTERNALS__: {} }), true);
  assert.equal(
    isDesignerDesktop({ __TAURI__: { core: { invoke: async () => null } } }),
    true,
  );
});

test('توابع desktopBridge در محیط غیردسکتاپ به‌صورت ایمن null برمی‌گردانند', async () => {
  const webWin = {};
  assert.equal(await invokeDesktop('get_desktop_info', {}, webWin), null);
  assert.equal(await getDesktopInfo(webWin), null);
  assert.equal(await saveProjectNative({ content: '{}', defaultName: 'p.json' }, webWin), null);
  assert.equal(await openProjectNative(webWin), null);
  assert.equal(await saveTextFileNative({ content: 'abc', defaultName: 'a.txt' }, webWin), null);
  assert.equal(await readAutosaveNative(webWin), null);
  assert.equal(await writeAutosaveNative('{}', webWin), null);
  assert.equal(await nestSheetsNative({ sheetWidth: 1220, sheetHeight: 2440, parts: [] }, webWin), null);
  assert.equal(await exportDxfNative({ entities: [] }, webWin), null);
  assert.equal(await exportGcodeNative({ contours: [] }, webWin), null);
  assert.equal(await toggleFullscreenNative(webWin), null);
});

test('invokeDesktop خطای invoke را می‌گیرد و null برمی‌گرداند', async () => {
  const errWin = {
    __TAURI__: {
      core: {
        invoke: async () => {
          throw new Error('simulated ipc failure');
        },
      },
    },
  };
  const origWarn = console.warn;
  let warned = 0;
  console.warn = () => { warned += 1; };
  try {
    const res = await getDesktopInfo(errWin);
    assert.equal(res, null);
    assert.equal(warned, 1);
  } finally {
    console.warn = origWarn;
  }
});

test('هر ۹ هلپر اصلی + toggleFullscreenNative دستور و پارامتر دقیق Tauri v2 را می‌فرستند', async () => {
  const { win, calls } = createMockDesktopWin((cmd) => {
    switch (cmd) {
      case 'get_desktop_info':
        return { app: 'Kardo Design', version: '0.1.0', platform: 'windows', offline: true, kernel: 'kardo-cad-core' };
      case 'save_project_file':
        return { handled: true, saved: true, path: 'C:\\tmp\\p.json' };
      case 'open_project_file':
        return { opened: true, path: 'C:\\tmp\\p.json', content: '{}' };
      case 'save_text_file_dialog':
        return { handled: true, saved: true, path: 'C:\\tmp\\cut.dxf' };
      case 'read_autosave_draft':
        return '{"draft":1}';
      case 'write_autosave_draft':
        return true;
      case 'native_nest_sheets':
        return { sheets: [], unplaced: [], utilizationPct: 82.5 };
      case 'native_export_dxf':
        return { dxf: '0\nEOF', entityCount: 2 };
      case 'native_export_gcode':
        return { gcode: 'G21\nM30', lineCount: 2 };
      case 'toggle_fullscreen':
        return true;
      default:
        return null;
    }
  });

  const info = await getDesktopInfo(win);
  assert.equal(info.offline, true);
  assert.equal(info.kernel, 'kardo-cad-core');

  const saved = await saveProjectNative({ content: '{"a":1}', defaultName: 'k.json' }, win);
  assert.equal(saved.saved, true);

  const opened = await openProjectNative(win);
  assert.equal(opened.opened, true);

  const txt = await saveTextFileNative(
    { content: 'DXF', defaultName: 'plan.dxf', extension: 'dxf', filterName: 'DXF Drawing' },
    win,
  );
  assert.equal(txt.handled, true);

  const draft = await readAutosaveNative(win);
  assert.equal(draft, '{"draft":1}');

  const wrote = await writeAutosaveNative('{"draft":2}', win);
  assert.equal(wrote, true);

  const nestPayload = { sheetWidth: 1220, sheetHeight: 2440, kerf: 4, parts: [{ id: 'p1', width: 400, height: 600 }] };
  const nested = await nestSheetsNative(nestPayload, win);
  assert.equal(nested.utilizationPct, 82.5);

  const dxfPayload = { entities: [{ type: 'circle', cx: 0, cy: 0, r: 100 }], defaultLayer: 'CAD' };
  const dxf = await exportDxfNative(dxfPayload, win);
  assert.equal(dxf.entityCount, 2);

  const gcodePayload = { contours: [{ points: [[0, 0], [100, 0]], closed: false }], cutDepthMm: 18 };
  const gcode = await exportGcodeNative(gcodePayload, win);
  assert.equal(gcode.lineCount, 2);

  const fsState = await toggleFullscreenNative(win);
  assert.equal(fsState, true);

  assert.deepEqual(
    calls.map((c) => c.cmd),
    [
      'get_desktop_info',
      'save_project_file',
      'open_project_file',
      'save_text_file_dialog',
      'read_autosave_draft',
      'write_autosave_draft',
      'native_nest_sheets',
      'native_export_dxf',
      'native_export_gcode',
      'toggle_fullscreen',
    ],
  );
  assert.deepEqual(calls[1].args, { content: '{"a":1}', defaultName: 'k.json' });
  assert.deepEqual(calls[3].args, {
    content: 'DXF',
    defaultName: 'plan.dxf',
    extension: 'dxf',
    filterName: 'DXF Drawing',
  });
  assert.deepEqual(calls[5].args, { content: '{"draft":2}' });
  assert.deepEqual(calls[6].args, nestPayload);
  assert.deepEqual(calls[7].args, dxfPayload);
  assert.deepEqual(calls[8].args, gcodePayload);
});

test('saveTextFile در حالت دسکتاپ به save_text_file_dialog متصل می‌شود و لغو کاربر را محترم می‌شمارد', async () => {
  const prevWin = globalThis.window;
  let mode = 'save';
  const calls = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {},
    __TAURI__: {
      core: {
        invoke: async (cmd, args) => {
          calls.push({ cmd, args });
          if (mode === 'save') {
            return { handled: true, saved: true, path: 'C:\\exports\\out.nc' };
          }
          return { handled: true, saved: false, path: null };
        },
      },
    },
  };
  try {
    const ok1 = await saveTextFile({
      content: 'G21\nM30',
      defaultName: 'out.nc',
      extension: 'nc',
      filterName: 'CNC G-Code',
    });
    assert.equal(ok1, true);
    assert.equal(calls[0].cmd, 'save_text_file_dialog');
    assert.equal(calls[0].args.extension, 'nc');

    mode = 'cancel';
    const ok2 = await saveTextFile({
      content: 'G21\nM30',
      defaultName: 'out.nc',
      extension: 'nc',
      filterName: 'CNC G-Code',
    });
    assert.equal(ok2, false);
    assert.equal(calls.length, 2);
  } finally {
    if (prevWin === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWin;
    }
  }
});

test('saveTextFile فراخوانی پوزیشنال (filename, content) مثل exportNestingGcode را به فرمت Tauri نرمال‌سازی می‌کند', async () => {
  const prevWin = globalThis.window;
  const calls = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {},
    __TAURI__: {
      core: {
        invoke: async (cmd, args) => {
          calls.push({ cmd, args });
          return { handled: true, saved: true, path: 'C:\\exports\\' + args.defaultName };
        },
      },
    },
  };
  try {
    const ok1 = await saveTextFile('Kardo_AI_MDF_Sheet1.nc', 'G21\nG90\nM30');
    assert.equal(ok1, true);
    assert.equal(calls[0].cmd, 'save_text_file_dialog');
    assert.deepEqual(calls[0].args, {
      content: 'G21\nG90\nM30',
      defaultName: 'Kardo_AI_MDF_Sheet1.nc',
      extension: 'nc',
      filterName: 'Text / CNC File',
    });

    const ok2 = await saveTextFile('plain_export_no_ext', 'hello');
    assert.equal(ok2, true);
    assert.deepEqual(calls[1].args, {
      content: 'hello',
      defaultName: 'plain_export_no_ext',
      extension: 'txt',
      filterName: 'Text / CNC File',
    });
  } finally {
    if (prevWin === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWin;
    }
  }
});
