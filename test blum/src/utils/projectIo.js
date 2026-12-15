/**
 * ذخیره و بازگردانی کامل پروژه (Save/Open Project JSON)
 *
 * چرا؟ تا امروز کل وضعیت فقط در localStorage بود؛ یعنی پروژه بین دو دستگاه
 * جابه‌جا نمی‌شد، نسخه/تاریخچه نداشت و پشتیبان‌گیری ممکن نبود.
 *
 * این ماژول عمداً «خالص» است: هیچ وابستگی به store یا JSX ندارد تا در
 * تست‌های node هم قابل اجرا باشد.
 */

import { saveTextFile } from './saveFile.js';
import {
  isDesignerDesktop,
  openProjectNative,
  saveProjectNative,
} from './desktopBridge.js';

export const PROJECT_SCHEMA = 'kardo.project';
export const PROJECT_VERSION = 2;

/**
 * کلیدهایی از store که «دادهٔ پروژه» هستند — دقیقاً هم‌خوان با partialize
 * استور تا ذخیره/بازگردانی با همان رفتار ماندگاری پیش‌فرض هم‌خوان باشد.
 */
export const PROJECT_KEYS = [
  'orderList',
  'basePricePerSqm',
  'pvcRate1mm',
  'pvcRate2mm',
  'cutPartsStatus',
  'stationPartsStatus',
  'partWorkflows',
  'quickEntryParts',
  'wallUnits',
  'roomConfig',
  'projectMaterials',
  'cadEntities',
  'designCategories',
  'userDesigns',
  'designOverrides',
  'deletedDesignIds',
  'catalogs',
  'theme',
  'patternParams',
  'customPatterns',
  'style',
];

function safeTimestamp() {
  try {
    return new Date().toISOString();
  } catch {
    return '';
  }
}

/**
 * ساخت فایل پروژه از وضعیت فعلی store
 * @param {object} state وضعیت کامل store (مثلاً نتیجه get())
 * @param {object} meta  { title, notes }
 */
export function serializeProject(state, meta = {}) {
  const data = {};
  for (const key of PROJECT_KEYS) {
    if (state && Object.prototype.hasOwnProperty.call(state, key)) {
      data[key] = state[key];
    }
  }
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION,
    savedAt: safeTimestamp(),
    app: 'Kardo Design Studio',
    title: String(meta.title || '').slice(0, 120),
    notes: String(meta.notes || '').slice(0, 500),
    counts: {
      wallUnits: Array.isArray(data.wallUnits) ? data.wallUnits.length : 0,
      orders: Array.isArray(data.orderList) ? data.orderList.length : 0,
      quickParts: Array.isArray(data.quickEntryParts) ? data.quickEntryParts.length : 0,
      cadEntities: Array.isArray(data.cadEntities) ? data.cadEntities.length : 0,
      roomUtilities: Array.isArray(data.roomConfig?.utilities) ? data.roomConfig.utilities.length : 0,
    },
    data,
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeRoomConfigForV2(room) {
  const thickness = Number(room.wallThicknessMm);
  return {
    ...room,
    openings: Array.isArray(room.openings) ? room.openings : [],
    columns: Array.isArray(room.columns) ? room.columns : [],
    utilities: Array.isArray(room.utilities) ? room.utilities : [],
    wallThicknessMm: Number.isFinite(thickness) && thickness > 0 ? thickness : 40,
  };
}

/**
 * اعتبارسنجی، مهاجرت خودکار (v1 -> v2) و استخراج دادهٔ قابل ریختن روی store
 * @returns {{ ok: true, data: object, warnings: string[], version: number, migratedFrom?: number } | { ok: false, error: string }}
 */
export function applyProject(project) {
  if (!isPlainObject(project)) {
    return { ok: false, error: 'فایل پروژه نامعتبر است.' };
  }
  if (project.schema !== PROJECT_SCHEMA) {
    return {
      ok: false,
      error: `این فایل پروژه کاردو نیست (schema: ${String(project.schema || '—')}).`,
    };
  }
  const version = Number(project.version || 0);
  if (!Number.isFinite(version) || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'شماره نسخهٔ فایل پروژه نامعتبر است.' };
  }
  if (version > PROJECT_VERSION) {
    return {
      ok: false,
      error: `فایل با نسخهٔ جدیدتری ساخته شده (${version}) — این نسخه از نرم‌افزار فقط تا نسخهٔ ${PROJECT_VERSION} را می‌خواند.`,
    };
  }
  if (!isPlainObject(project.data)) {
    return { ok: false, error: 'دادهٔ پروژه داخل فایل یافت نشد.' };
  }

  const warnings = [];
  const patch = {};
  for (const key of PROJECT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(project.data, key)) {
      patch[key] = project.data[key];
    }
  }

  if (!Array.isArray(patch.wallUnits)) {
    patch.wallUnits = [];
    warnings.push('لیست یونیت‌های دیوار در فایل نبود — خالی بازگردانی شد.');
  }
  if (!Array.isArray(patch.orderList)) {
    patch.orderList = [];
    warnings.push('لیست سفارش‌ها در فایل نبود — خالی بازگردانی شد.');
  }
  if (!Array.isArray(patch.cadEntities)) {
    patch.cadEntities = [];
  }
  if (!isPlainObject(patch.roomConfig)) {
    delete patch.roomConfig;
    warnings.push('تنظیمات اتاق در فایل نبود — تنظیمات فعلی حفظ شد.');
  } else {
    patch.roomConfig = normalizeRoomConfigForV2(patch.roomConfig);
  }
  if (!isPlainObject(patch.catalogs)) {
    delete patch.catalogs;
    warnings.push('کاتالوگ‌های سفارشی در فایل نبودند — کاتالوگ فعلی حفظ شد.');
  }

  const result = { ok: true, data: patch, warnings, version: PROJECT_VERSION };
  if (version < PROJECT_VERSION) {
    result.migratedFrom = version;
  }
  return result;
}

/**
 * دانلود فایل پروژه (در مرورگر یا دسکتاپ Tauri v2)
 */
export async function downloadProjectFile(state, filename, meta = {}) {
  const project = serializeProject(state, meta);
  const name = filename || `kardo-project-${(project.savedAt || '').slice(0, 10)}.json`;
  const content = JSON.stringify(project, null, 2);

  if (isDesignerDesktop()) {
    const res = await saveProjectNative({ content, defaultName: name });
    if (res && typeof res === 'object') {
      if (res.handled === true || res.saved === true || res.cancelled === true) {
        return Boolean(res.saved);
      }
    } else if (typeof res === 'boolean') {
      return res;
    }
  }

  const ok = await saveTextFile({
    content,
    defaultName: name,
    extension: 'json',
    filterName: 'Kardo Project',
    mimeType: 'application/json;charset=utf-8',
  });
  return ok;
}

/**
 * بازکردن فایل پروژه با دیالوگ بومی دسکتاپ آفلاین کاردو (Tauri v2)
 */
export async function openProjectFromDesktop(win = globalThis.window) {
  if (!isDesignerDesktop(win)) {
    return { ok: false, cancelled: false, error: 'محیط دسکتاپ کاردو در دسترس نیست.' };
  }
  const nativeRes = await openProjectNative(win);
  if (!nativeRes) {
    return { ok: false, cancelled: false, error: 'باز کردن فایل پروژه در دسکتاپ ناموفق بود.' };
  }
  if (typeof nativeRes === 'string') {
    try {
      return applyProject(JSON.parse(nativeRes));
    } catch {
      return { ok: false, cancelled: false, error: 'فایل JSON معتبر نیست.' };
    }
  }
  if (nativeRes.opened === false || nativeRes.cancelled === true || nativeRes.content == null) {
    return { ok: false, cancelled: true, error: 'باز کردن پروژه لغو شد.' };
  }
  try {
    const parsed = JSON.parse(String(nativeRes.content));
    const applied = applyProject(parsed);
    if (applied.ok && nativeRes.path) {
      return { ...applied, path: nativeRes.path };
    }
    return applied;
  } catch {
    return { ok: false, cancelled: false, error: 'فایل JSON معتبر نیست.' };
  }
}

/**
 * خواندن فایل پروژه از دیسک
 * @param {File} file
 */
export function readProjectFile(file) {
  return new Promise((resolve) => {
    if (typeof FileReader === 'undefined') {
      resolve({ ok: false, error: 'خواندن فایل در این محیط ممکن نیست.' });
      return;
    }
    if (!file) {
      resolve({ ok: false, error: 'فایلی انتخاب نشده است.' });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'خواندن فایل ناموفق بود.' });
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        resolve(applyProject(parsed));
      } catch {
        resolve({ ok: false, error: 'فایل JSON معتبر نیست.' });
      }
    };
    reader.readAsText(file, 'utf-8');
  });
}
