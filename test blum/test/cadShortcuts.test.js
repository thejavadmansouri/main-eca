import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeNumericText,
  resolveStudioShortcut,
  consumeLiveNumericKey,
} from '../src/utils/cadShortcuts.js';

test('normalizeNumericText converts Persian & Arabic digits, Persian comma, and decimal separators', () => {
  assert.equal(normalizeNumericText('۳۹۳۰'), '3930');
  assert.equal(normalizeNumericText('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(normalizeNumericText('@۸۰۰،۵۶۰'), '@800,560');
  assert.equal(normalizeNumericText('۱۲٫۵'), '12.5');
  assert.equal(normalizeNumericText('۱۲/۵'), '12.5');
  assert.equal(normalizeNumericText('−۴۵'), '-45');
  assert.equal(normalizeNumericText(''), '');
  assert.equal(normalizeNumericText(null), '');
});

test('resolveStudioShortcut maps all 11 single-key CAD tools identically under EN and FA keyboard layouts', () => {
  const cases = [
    ['KeyL', 'l', 'م', 'line'],
    ['KeyW', 'w', 'ص', 'wall'],
    ['KeyP', 'p', 'ح', 'polyline'],
    ['KeyR', 'r', 'ق', 'rect'],
    ['KeyC', 'c', 'ز', 'circle'],
    ['KeyA', 'a', 'ش', 'arc'],
    ['KeyD', 'd', 'ی', 'dim'],
    ['KeyM', 'm', 'ئ', 'move'],
    ['KeyO', 'o', 'خ', 'offset'],
    ['KeyH', 'h', 'ا', 'pan'],
    ['KeyV', 'v', 'ر', 'select'],
  ];

  for (const [code, enKey, faKey, tool] of cases) {
    assert.deepEqual(resolveStudioShortcut({ code, key: enKey }), { type: 'tool', tool });
    assert.deepEqual(resolveStudioShortcut({ code, key: faKey }), { type: 'tool', tool });
    // Inside an input field, tool shortcuts must NOT be intercepted
    assert.equal(resolveStudioShortcut({ code, key: enKey }, { inInput: true }), null);
    assert.equal(resolveStudioShortcut({ code, key: faKey }, { inInput: true }), null);
    // With Ctrl/Alt held, single-key tool shortcuts must NOT hijack browser/system combos
    assert.equal(resolveStudioShortcut({ code, key: enKey, ctrlKey: true }), null);
    assert.equal(resolveStudioShortcut({ code, key: enKey, altKey: true }), null);
  }
});

test('resolveStudioShortcut handles F, Space, Enter, Esc, Del, Backspace, Ctrl+Z/Y/Shift+Z, and F3/F8/F9 in EN & FA', () => {
  // Zoom fit (F / ب)
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyF', key: 'f' }), { type: 'action', action: 'zoom_fit' });
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyF', key: 'ب' }), { type: 'action', action: 'zoom_fit' });

  // Undo / Redo (EN & Persian keys 'ظ' / 'غ')
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyZ', key: 'z', ctrlKey: true }), { type: 'action', action: 'undo' });
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyZ', key: 'ظ', ctrlKey: true }), { type: 'action', action: 'undo' });
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyZ', key: 'ظ', metaKey: true }), { type: 'action', action: 'undo' });

  assert.deepEqual(resolveStudioShortcut({ code: 'KeyY', key: 'y', ctrlKey: true }), { type: 'action', action: 'redo' });
  assert.deepEqual(resolveStudioShortcut({ code: 'KeyY', key: 'غ', ctrlKey: true }), { type: 'action', action: 'redo' });
  assert.deepEqual(
    resolveStudioShortcut({ code: 'KeyZ', key: 'Z', ctrlKey: true, shiftKey: true }),
    { type: 'action', action: 'redo' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'KeyZ', key: 'ك', ctrlKey: true, shiftKey: true }),
    { type: 'action', action: 'redo' },
  );

  // Native input Undo/Redo must NOT be intercepted when inInput is true
  assert.equal(resolveStudioShortcut({ code: 'KeyZ', key: 'ظ', ctrlKey: true }, { inInput: true }), null);
  assert.equal(resolveStudioShortcut({ code: 'KeyY', key: 'غ', ctrlKey: true }, { inInput: true }), null);

  // F3 / F8 / F9 & Escape work both outside AND inside inputs
  for (const inInput of [false, true]) {
    assert.deepEqual(resolveStudioShortcut({ code: 'F3', key: 'F3' }, { inInput }), { type: 'action', action: 'toggle_osnap' });
    assert.deepEqual(resolveStudioShortcut({ code: 'F8', key: 'F8' }, { inInput }), { type: 'action', action: 'toggle_ortho' });
    assert.deepEqual(resolveStudioShortcut({ code: 'F9', key: 'F9' }, { inInput }), { type: 'action', action: 'toggle_grid' });
    assert.deepEqual(
      resolveStudioShortcut({ code: 'Escape', key: 'Escape' }, { inInput, hasLiveBuffer: true }),
      { type: 'clear_live_buffer' },
    );
    assert.deepEqual(
      resolveStudioShortcut({ code: 'Escape', key: 'Escape' }, { inInput, hasLiveBuffer: false }),
      { type: 'cancel_and_select' },
    );
  }

  // Space contexts
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Space', key: ' ' }, { hasLiveBuffer: true, hasDraft: true }),
    { type: 'commit_live_buffer' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Space', key: ' ' }, { hasLiveBuffer: false, hasDraft: true }),
    { type: 'finish_draft' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Space', key: ' ' }, { lastDrawTool: 'wall' }),
    { type: 'repeat_last_tool', tool: 'wall' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Space', key: ' ' }, { lastDrawTool: '' }),
    { type: 'repeat_last_tool', tool: 'line' },
  );
  assert.equal(resolveStudioShortcut({ code: 'Space', key: ' ' }, { inInput: true }), null);

  // Enter / NumpadEnter
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Enter', key: 'Enter' }, { hasLiveBuffer: true }),
    { type: 'commit_live_buffer' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'NumpadEnter', key: 'Enter' }, { hasLiveBuffer: false }),
    { type: 'finish_draft' },
  );

  // Delete & Backspace
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Delete', key: 'Delete' }, { hasSelection: true }),
    { type: 'action', action: 'delete_selected' },
  );
  assert.equal(resolveStudioShortcut({ code: 'Delete', key: 'Delete' }, { hasSelection: false }), null);

  assert.deepEqual(
    resolveStudioShortcut({ code: 'Backspace', key: 'Backspace' }, { hasLiveBuffer: true, hasSelection: true }),
    { type: 'live_buffer_backspace' },
  );
  assert.deepEqual(
    resolveStudioShortcut({ code: 'Backspace', key: 'Backspace' }, { hasLiveBuffer: false, hasSelection: true }),
    { type: 'action', action: 'delete_selected' },
  );
  assert.equal(resolveStudioShortcut({ code: 'Backspace', key: 'Backspace' }, { hasLiveBuffer: false, hasSelection: false }), null);
});

test('consumeLiveNumericKey builds exact ASCII buffers from Persian, English, numpad, @relative, and polar < angle keys', () => {
  const typeSeq = (events) => {
    let buf = '';
    for (const ev of events) {
      const next = consumeLiveNumericKey(buf, ev);
      assert.notEqual(next, null, `expected key ${JSON.stringify(ev)} to be consumed`);
      buf = next;
    }
    return buf;
  };

  // Direct Persian length typing: ۳۹۳۰ -> "3930"
  assert.equal(
    typeSeq([
      { code: 'Digit3', key: '۳' },
      { code: 'Digit9', key: '۹' },
      { code: 'Digit3', key: '۳' },
      { code: 'Digit0', key: '۰' },
    ]),
    '3930',
  );

  // Persian relative coordinate typing: @۸۰۰،۵۶۰ -> "@800,560"
  assert.equal(
    typeSeq([
      { code: 'Digit2', key: '@', shiftKey: true },
      { code: 'Digit8', key: '۸' },
      { code: 'Digit0', key: '۰' },
      { code: 'Digit0', key: '۰' },
      { code: 'KeyT', key: '،', shiftKey: true },
      { code: 'Digit5', key: '۵' },
      { code: 'Digit6', key: '۶' },
      { code: 'Digit0', key: '۰' },
    ]),
    '@800,560',
  );

  // Polar angle & decimals & numpad: -1200.5<45
  assert.equal(
    typeSeq([
      { code: 'NumpadSubtract', key: '-' },
      { code: 'Numpad1', key: '1' },
      { code: 'Numpad2', key: '2' },
      { code: 'Numpad0', key: '0' },
      { code: 'Numpad0', key: '0' },
      { code: 'NumpadDecimal', key: '.' },
      { code: 'Digit5', key: '5' },
      { code: 'Comma', key: '<', shiftKey: true },
      { code: 'Digit4', key: '4' },
      { code: 'Digit5', key: '5' },
    ]),
    '-1200.5<45',
  );

  // Physical unshifted Comma/Period/Minus & code-only synthetic fallback
  assert.equal(consumeLiveNumericKey('800', { code: 'Comma', key: 'و', shiftKey: false }), '800,');
  assert.equal(consumeLiveNumericKey('12', { code: 'Period', key: 'ذ', shiftKey: false }), '12.');
  assert.equal(consumeLiveNumericKey('', { code: 'Minus', key: '-', shiftKey: false }), '-');
  assert.equal(consumeLiveNumericKey('1', { code: 'Digit4' }), '14');
  assert.equal(consumeLiveNumericKey('14', { code: 'Numpad8' }), '148');

  // Non-numeric keys, NumLock-off navigation keys, & modified combos return null
  assert.equal(consumeLiveNumericKey('12', { code: 'NumpadDecimal', key: 'Delete' }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'Numpad7', key: 'Home' }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'KeyL', key: 'l' }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'KeyL', key: 'م' }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'Digit5', key: '%', shiftKey: true }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'Digit5', key: '5', ctrlKey: true }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'Digit5', key: '5', altKey: true }), null);
  assert.equal(consumeLiveNumericKey('12', { code: 'Digit5', key: '5', metaKey: true }), null);
});
