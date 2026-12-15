/**
 * هوشمندسازی ذخیره فایل در محیط وب و دسکتاپ (Tauri v2)
 */

import { isDesignerDesktop, saveTextFileNative } from './desktopBridge.js';

function normalizeSaveOptions(firstArg, secondArg) {
  if (typeof firstArg === 'string') {
    const defaultName = firstArg;
    const dotIdx = defaultName.lastIndexOf('.');
    const rawExt = dotIdx > 0 && dotIdx < defaultName.length - 1
      ? defaultName.slice(dotIdx + 1).trim().toLowerCase()
      : '';
    return {
      content: String(secondArg ?? ''),
      defaultName,
      extension: rawExt || 'txt',
      filterName: 'Text / CNC File',
      mimeType: 'text/plain;charset=utf-8',
    };
  }
  const opts = firstArg && typeof firstArg === 'object' ? firstArg : {};
  const defaultName = opts.defaultName || 'export.txt';
  const dotIdx = defaultName.lastIndexOf('.');
  const derivedExt = dotIdx > 0 && dotIdx < defaultName.length - 1
    ? defaultName.slice(dotIdx + 1).trim().toLowerCase()
    : 'txt';
  return {
    content: String(opts.content ?? ''),
    defaultName,
    extension: opts.extension || derivedExt,
    filterName: opts.filterName || 'Text / CNC File',
    mimeType: opts.mimeType || 'text/plain',
  };
}

export async function saveTextFile(firstArg, secondArg) {
  const { content, defaultName, extension, filterName, mimeType } = normalizeSaveOptions(firstArg, secondArg);

  // مسیر اختصاصی دسکتاپ آفلاین کاردو (Tauri v2 native save dialog + atomic write)
  if (isDesignerDesktop()) {
    const res = await saveTextFileNative({ content, defaultName, extension, filterName });
    if (res && typeof res === 'object') {
      if (res.handled === true || res.saved === true || res.cancelled === true) {
        return Boolean(res.saved);
      }
    } else if (typeof res === 'boolean') {
      return res;
    }
  }

  // بررسی وجود Tauri dialog/fs در پنجره برنامه (مسیر جایگزین)
  const isTauri = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

  if (isTauri && window.__TAURI__) {
    try {
      const dialog = window.__TAURI__.dialog;
      const fs = window.__TAURI__.fs;

      if (dialog && fs) {
        const filePath = await dialog.save({
          defaultPath: defaultName,
          filters: [
            {
              name: filterName,
              extensions: [extension],
            },
          ],
        });

        if (!filePath) return false;

        await fs.writeTextFile(filePath, content);
        return true;
      }
    } catch (error) {
      console.warn('Tauri save dialog error, falling back to browser download:', error);
    }
  }

  // دانلود در مرورگر استاندارد
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = defaultName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    console.error('Error saving file:', err);
    alert('خطا در دانلود فایل: ' + err.message);
    return false;
  }
}
