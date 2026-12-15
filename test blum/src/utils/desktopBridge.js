/**
 * پل ارتباطی استودیو با برنامهٔ دسکتاپ آفلاین کاردو (Tauri v2)
 *
 * در مرورگر عادی همهٔ توابع به‌صورت ایمن null برمی‌گردانند تا مسیر وب
 * بدون خطا و بدون وابستگی به APIهای Tauri کار کند.
 */

export function isDesignerDesktop(win = globalThis.window) {
  return Boolean(win && ('__TAURI_INTERNALS__' in win || win.__TAURI__?.core?.invoke));
}

export async function invokeDesktop(cmd, args = {}, win = globalThis.window) {
  const invoke = win?.__TAURI__?.core?.invoke || win?.__TAURI_INTERNALS__?.invoke;
  if (typeof invoke !== 'function') return null;
  try {
    return await invoke(cmd, args);
  } catch (err) {
    console.warn(`[desktopBridge] invoke("${cmd}") failed:`, err);
    return null;
  }
}

export function getDesktopInfo(win = globalThis.window) {
  return invokeDesktop('get_desktop_info', {}, win);
}

export function saveProjectNative({ content, defaultName } = {}, win = globalThis.window) {
  return invokeDesktop(
    'save_project_file',
    {
      content: String(content ?? ''),
      defaultName: defaultName || 'kardo-project.json',
    },
    win,
  );
}

export function openProjectNative(win = globalThis.window) {
  return invokeDesktop('open_project_file', {}, win);
}

export function saveTextFileNative(
  { content, defaultName, extension = 'txt', filterName = 'Text File' } = {},
  win = globalThis.window,
) {
  return invokeDesktop(
    'save_text_file_dialog',
    {
      content: String(content ?? ''),
      defaultName: defaultName || `export.${extension}`,
      extension,
      filterName,
    },
    win,
  );
}

export function readAutosaveNative(win = globalThis.window) {
  return invokeDesktop('read_autosave_draft', {}, win);
}

export function writeAutosaveNative(content, win = globalThis.window) {
  return invokeDesktop('write_autosave_draft', { content: String(content ?? '') }, win);
}

export function nestSheetsNative(payload = {}, win = globalThis.window) {
  return invokeDesktop('native_nest_sheets', payload, win);
}

export function exportDxfNative(payload = {}, win = globalThis.window) {
  return invokeDesktop('native_export_dxf', payload, win);
}

export function exportGcodeNative(payload = {}, win = globalThis.window) {
  return invokeDesktop('native_export_gcode', payload, win);
}

export function toggleFullscreenNative(win = globalThis.window) {
  return invokeDesktop('toggle_fullscreen', {}, win);
}
