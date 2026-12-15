/**
 * Pure, zero-DOM keyboard shortcut & live numeric typing engine for Kardo Design 2D Studio.
 * Uses physical `event.code` so every AutoCAD shortcut works identically on Persian and English keyboards.
 */

export const STUDIO_TOOL_SHORTCUTS = Object.freeze({
  KeyL: 'line',
  KeyW: 'wall',
  KeyP: 'polyline',
  KeyR: 'rect',
  KeyC: 'circle',
  KeyA: 'arc',
  KeyD: 'dim',
  KeyM: 'move',
  KeyO: 'offset',
  KeyH: 'pan',
  KeyV: 'select',
});

/**
 * Normalize Persian (۰-۹) & Arabic (٠-٩) digits, Persian comma (،), and decimal separators (/, ٫).
 */
export function normalizeNumericText(str) {
  return String(str ?? '')
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/\u060C/g, ',')
    .replace(/[\u066B/]/g, '.')
    .replace(/\u2212/g, '-');
}

/**
 * Resolve a keyboard event into a studio command using physical `event.code`.
 * Returns `null` when the key should not be intercepted (e.g. normal typing inside inputs).
 */
export function resolveStudioShortcut(
  event,
  {
    inInput = false,
    hasDraft = false,
    hasSelection = false,
    hasLiveBuffer = false,
    lastDrawTool = 'line',
  } = {},
) {
  if (!event) return null;
  const code = event.code || '';
  const ctrl = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);
  const shift = Boolean(event.shiftKey);

  // Function toggles & Escape work even while focus is inside an input field.
  if (!ctrl && !alt) {
    if (code === 'F3') return { type: 'action', action: 'toggle_osnap' };
    if (code === 'F8') return { type: 'action', action: 'toggle_ortho' };
    if (code === 'F9') return { type: 'action', action: 'toggle_grid' };
    if (code === 'Escape') {
      return hasLiveBuffer ? { type: 'clear_live_buffer' } : { type: 'cancel_and_select' };
    }
  }

  // Never hijack typing keys or native input Undo/Redo while editing a form input.
  if (inInput) return null;

  if (ctrl && !alt) {
    if (code === 'KeyZ' && !shift) return { type: 'action', action: 'undo' };
    if (code === 'KeyY' || (shift && code === 'KeyZ')) return { type: 'action', action: 'redo' };
    return null;
  }

  if (ctrl || alt) return null;

  if (STUDIO_TOOL_SHORTCUTS[code]) {
    return { type: 'tool', tool: STUDIO_TOOL_SHORTCUTS[code] };
  }

  if (code === 'KeyF') {
    return { type: 'action', action: 'zoom_fit' };
  }

  if (code === 'Space') {
    if (hasLiveBuffer) return { type: 'commit_live_buffer' };
    if (hasDraft) return { type: 'finish_draft' };
    return { type: 'repeat_last_tool', tool: lastDrawTool || 'line' };
  }

  if (code === 'Enter' || code === 'NumpadEnter') {
    return hasLiveBuffer ? { type: 'commit_live_buffer' } : { type: 'finish_draft' };
  }

  if (code === 'Backspace') {
    if (hasLiveBuffer) return { type: 'live_buffer_backspace' };
    if (hasSelection) return { type: 'action', action: 'delete_selected' };
    return null;
  }

  if (code === 'Delete') {
    return hasSelection ? { type: 'action', action: 'delete_selected' } : null;
  }

  return null;
}

/**
 * Append a live numeric typing keystroke (digits, decimal, comma, minus, `@`, `<`) to `buf`.
 * Returns the updated buffer string, or `null` if the key is not a live numeric key.
 */
export function consumeLiveNumericKey(buf = '', event) {
  if (!event || event.ctrlKey || event.metaKey || event.altKey) return null;
  const current = String(buf ?? '');
  const code = event.code || '';
  const shift = Boolean(event.shiftKey);

  // Ignore named navigation/control keys (e.g. NumLock-off 'Delete'/'Home'/'ArrowUp').
  if (typeof event.key === 'string' && event.key.length > 1) return null;

  // Check normalized `event.key` first so shifted symbols ('@', '<', Persian '،', '٫')
  // and Persian/Arabic digits map to the intended character rather than the underlying digit key.
  if (typeof event.key === 'string' && event.key.length === 1) {
    const norm = normalizeNumericText(event.key);
    if (/^[0-9.,@<-]$/.test(norm)) {
      return current + norm;
    }
  }

  if (/^Numpad[0-9]$/.test(code)) {
    return current + code.slice(6);
  }
  if (code === 'NumpadDecimal') return `${current}.`;
  if (code === 'NumpadSubtract') return `${current}-`;

  if (!shift) {
    if (/^Digit[0-9]$/.test(code)) {
      return current + code.slice(5);
    }
    if (code === 'Period') return `${current}.`;
    if (code === 'Comma') return `${current},`;
    if (code === 'Minus') return `${current}-`;
  }

  return null;
}
