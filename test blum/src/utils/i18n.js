/**
 * سیستم چندزبانهٔ سبک (Lightweight i18n) — بدون وابستگی خارجی
 *
 * طراحی: دیکشنری تخت با کلیدهای نقطه‌دار. زبان فعال در localStorage ذخیره
 * می‌شود و اعداد/تاریخ بر اساس آن فرمت می‌شوند.
 */

import { translations } from './translations.js';

export const LANG_STORAGE_KEY = 'kardo_lang';
export const SUPPORTED_LANGS = ['fa', 'en'];
export const DEFAULT_LANG = 'fa';

/** ترجمهٔ کلید نقطه‌دار بر اساس زبان فعال */
export function t(key, lang) {
  const l = lang || getLang();
  return translations?.[l]?.[key] ?? translations?.[DEFAULT_LANG]?.[key] ?? key;
}

/** اعداد فارسی/انگلیسی بر اساس زبان فعال */
export function getLang() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const lang = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (lang && SUPPORTED_LANGS.includes(lang)) return lang;
    }
  } catch { /* ignore */ }
  return DEFAULT_LANG;
}

export function setLang(lang) {
  if (!SUPPORTED_LANGS.includes(lang)) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  } catch { /* ignore */ }
  // emit event for reactivity
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kardo-lang-changed', { detail: lang }));
  }
}

export function isRTL(lang) {
  return lang === 'fa' || lang === 'ar';
}

export function isLTR(lang) {
  return lang === 'en';
}

/** فرمت عدد بر اساس زبان */
export function fmtNum(value, lang) {
  const l = lang || getLang();
  return Number(value || 0).toLocaleString(l === 'fa' ? 'fa-IR' : 'en-US');
}

/** فرمت تاریخ بر اساس زبان */
export function fmtDate(date, lang) {
  const l = lang || getLang();
  const d = typeof date === 'string' ? new Date(date) : date;
  if (!d || isNaN(d.getTime())) return '';
  return d.toLocaleDateString(l === 'fa' ? 'fa-IR' : 'en-US');
}

/** فرمت مبلغ بر اساس زبان */
export function fmtMoney(value, lang) {
  const l = lang || getLang();
  return Number(value || 0).toLocaleString(l === 'fa' ? 'fa-IR' : 'en-US');
}

/** جهت متن */
export function getDirection(lang) {
  return isRTL(lang) ? 'rtl' : 'ltr';
}
