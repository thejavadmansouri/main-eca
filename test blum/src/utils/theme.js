/**
 * سیستم تم کاردو AI (Theme System)
 *
 * هر پالت یک نقشه توکن است که به متغیرهای CSS روی :root اعمال می‌شود.
 * کامپوننت‌ها با var(--t-...) مصرف می‌کنند — یعنی تغییر پالت بدون رفرش
 * و بدون بازنویسی استایل‌ها لحظه‌ای اعمال می‌شود.
 *
 * اضافه کردن ظاهر جدید = فقط یک آبجکت به THEMES اضافه کردن.
 */

/* توکن‌های استاندارد — مرجع واحد برای همه پالت‌ها */
const TOKEN_KEYS = [
  'bg-app', 'bg-deep', 'bg-modal', 'bg-panel', 'bg-row', 'bg-row2', 'bg-canvas',
  'border', 'border-soft', 'border-strong', 'chip',
  'text', 'text-soft', 'text-soft2', 'text-mute', 'text-faint', 'text-faint2',
  'accent', 'accent-light', 'accent-deep',
  'success', 'success-light', 'warning', 'warning-light', 'danger', 'danger-light',
];

/**
 * پالت‌های آماده کارگاه
 * night     : شب کاری — تم تیره پیش‌فرض فعلی
 * industrial: آبی صنعتی — تیره با ته‌رنگ فولادی
 * workshop  : سبز کارگاه — تیره با تأکید سبز
 * office    : روشن اداری — برای محیط‌های پرنور
 */
export const THEMES = {
  night: {
    id: 'night',
    label: 'شب کاری',
    isLight: false,
    swatch: ['#070a12', '#0f172a', '#0284c7'],
    tokens: {
      'bg-app': '#070a12', 'bg-deep': '#0a0e1a', 'bg-modal': '#0b1220',
      'bg-panel': '#0f172a', 'bg-row': '#0d1322', 'bg-row2': '#131d31', 'bg-canvas': '#101a2e',
      'border': '#1e293b', 'border-soft': '#141d30', 'border-strong': '#334155',
      'chip': 'rgba(255,255,255,0.15)',
      'text': '#f8fafc', 'text-soft': '#e2e8f0', 'text-soft2': '#cbd5e1',
      'text-mute': '#cbd5e1', 'text-faint': '#94a3b8', 'text-faint2': '#475569',
      'accent': '#0284c7', 'accent-light': '#38bdf8', 'accent-deep': '#0369a1',
      'success': '#16a34a', 'success-light': '#4ade80',
      'warning': '#d97706', 'warning-light': '#f59e0b',
      'danger': '#ef4444', 'danger-light': '#f87171',
    },
  },
  industrial: {
    id: 'industrial',
    label: 'آبی صنعتی',
    isLight: false,
    swatch: ['#04070f', '#0d1626', '#2563eb'],
    tokens: {
      'bg-app': '#04070f', 'bg-deep': '#060c18', 'bg-modal': '#0a1220',
      'bg-panel': '#0d1626', 'bg-row': '#0b1322', 'bg-row2': '#12203a', 'bg-canvas': '#0e1a30',
      'border': '#1d2b45', 'border-soft': '#15213a', 'border-strong': '#2f4569',
      'chip': 'rgba(148,197,255,0.16)',
      'text': '#f1f6ff', 'text-soft': '#dbe7ff', 'text-soft2': '#b8cdf0',
      'text-mute': '#bfd4f2', 'text-faint': '#8ca8d0', 'text-faint2': '#4d6387',
      'accent': '#2563eb', 'accent-light': '#60a5fa', 'accent-deep': '#1e40af',
      'success': '#16a34a', 'success-light': '#4ade80',
      'warning': '#d97706', 'warning-light': '#f59e0b',
      'danger': '#ef4444', 'danger-light': '#f87171',
    },
  },
  workshop: {
    id: 'workshop',
    label: 'سبز کارگاه',
    isLight: false,
    swatch: ['#050a08', '#0d1a14', '#059669'],
    tokens: {
      'bg-app': '#050a08', 'bg-deep': '#07100c', 'bg-modal': '#0a1410',
      'bg-panel': '#0d1a14', 'bg-row': '#0c1712', 'bg-row2': '#13231b', 'bg-canvas': '#0f1f18',
      'border': '#1b2f26', 'border-soft': '#14241c', 'border-strong': '#2e4a3b',
      'chip': 'rgba(134,239,172,0.16)',
      'text': '#f0faf4', 'text-soft': '#d9f2e4', 'text-soft2': '#b4dcc7',
      'text-mute': '#b8dec9', 'text-faint': '#86b59d', 'text-faint2': '#4d7260',
      'accent': '#059669', 'accent-light': '#34d399', 'accent-deep': '#065f46',
      'success': '#16a34a', 'success-light': '#4ade80',
      'warning': '#d97706', 'warning-light': '#f59e0b',
      'danger': '#ef4444', 'danger-light': '#f87171',
    },
  },
  office: {
    id: 'office',
    label: 'روشن اداری',
    isLight: true,
    swatch: ['#f1f5f9', '#ffffff', '#0369a1'],
    tokens: {
      'bg-app': '#f1f5f9', 'bg-deep': '#e2e8f0', 'bg-modal': '#ffffff',
      'bg-panel': '#ffffff', 'bg-row': '#f8fafc', 'bg-row2': '#eef2f7', 'bg-canvas': '#eef4fb',
      'border': '#e2e8f0', 'border-soft': '#e8edf3', 'border-strong': '#cbd5e1',
      'chip': 'rgba(15,23,42,0.08)',
      'text': '#0f172a', 'text-soft': '#1e293b', 'text-soft2': '#334155',
      'text-mute': '#475569', 'text-faint': '#64748b', 'text-faint2': '#a8b3c4',
      'accent': '#0369a1', 'accent-light': '#0284c7', 'accent-deep': '#075985',
      'success': '#15803d', 'success-light': '#16a34a',
      'warning': '#b45309', 'warning-light': '#d97706',
      'danger': '#dc2626', 'danger-light': '#ef4444',
    },
  },
  studio: {
    id: 'studio',
    label: 'معماری روشن (استودیو)',
    isLight: true,
    swatch: ['#f8fafc', '#ffffff', '#2563eb'],
    tokens: {
      'bg-app': '#f8fafc', 'bg-deep': '#f1f5f9', 'bg-modal': '#ffffff',
      'bg-panel': '#ffffff', 'bg-row': '#f8fafc', 'bg-row2': '#eff6ff', 'bg-canvas': '#f8fafc',
      'border': '#e2e8f0', 'border-soft': '#f1f5f9', 'border-strong': '#cbd5e1',
      'chip': 'rgba(37,99,235,0.1)',
      'text': '#0f172a', 'text-soft': '#1e293b', 'text-soft2': '#334155',
      'text-mute': '#475569', 'text-faint': '#64748b', 'text-faint2': '#cbd5e1',
      'accent': '#2563eb', 'accent-light': '#1d4ed8', 'accent-deep': '#1e40af',
      'success': '#16a34a', 'success-light': '#15803d',
      'warning': '#d97706', 'warning-light': '#b45309',
      'danger': '#dc2626', 'danger-light': '#ef4444',
    },
  },
};

/**
 * رنگ‌های تأکید اختیاری — کاربر می‌تواند رنگ اصلی برنامه را عوض کند
 * هر گزینه سه‌تایی accent/accent-light/accent-deep را override می‌کند
 */
export const ACCENT_OPTIONS = [
  { id: null, label: 'پیش‌فرض پالت' },
  { id: 'blue', label: 'آبی', accent: '#0284c7', accentLight: '#38bdf8', accentDeep: '#0369a1', swatch: '#0284c7' },
  { id: 'emerald', label: 'سبز', accent: '#059669', accentLight: '#34d399', accentDeep: '#047857', swatch: '#059669' },
  { id: 'violet', label: 'بنفش', accent: '#7c3aed', accentLight: '#a78bfa', accentDeep: '#6d28d9', swatch: '#7c3aed' },
  { id: 'orange', label: 'نارنجی', accent: '#ea580c', accentLight: '#fb923c', accentDeep: '#c2410c', swatch: '#ea580c' },
  { id: 'rose', label: 'قرمز', accent: '#e11d48', accentLight: '#fb7185', accentDeep: '#be123c', swatch: '#e11d48' },
  { id: 'cyan', label: 'فیروزه‌ای', accent: '#0891b2', accentLight: '#22d3ee', accentDeep: '#0e7490', swatch: '#0891b2' },
];

/**
 * اعمال پالت روی متغیرهای CSS ریشه — لحظه‌ای و بدون رفرش
 * @param {string} paletteId شناسه پالت (نامیدنش undefined → پیش‌فرض night)
 * @param {string|null} accentId رنگ تأکید اختیاری
 */
export function applyTheme(paletteId = 'night', accentId = null) {
  const theme = THEMES[paletteId] || THEMES.night;
  const root = document.documentElement;
  const tokens = { ...theme.tokens };

  // override رنگ تأکید اگر انتخاب شده
  if (accentId) {
    const a = ACCENT_OPTIONS.find((x) => x.id === accentId);
    if (a) {
      tokens['accent'] = a.accent;
      tokens['accent-light'] = a.accentLight;
      tokens['accent-deep'] = a.accentDeep;
    }
  }

  TOKEN_KEYS.forEach((key) => {
    root.style.setProperty(`--t-${key}`, tokens[key]);
  });

  // برای اسکرول‌بار مرورگر و انتخاب متن هم پالت را به‌روز می‌کنیم
  root.dataset.theme = theme.id;
  root.dataset.isLight = theme.isLight ? 'true' : 'false';
}

/**
 * اعمال تم ذخیره‌شده قبل از اولین رندر React — جلوگیری از فلش رنگ
 * (مستقیم از localStorage می‌خواند تا وابسته به استور نباشد)
 */
export function applySavedTheme() {
  try {
    const raw = JSON.parse(localStorage.getItem('cabinet_configurator_state_v3') || '{}');
    const theme = raw?.state?.theme || {};
    applyTheme(theme.paletteId || 'studio', theme.accentId);
  } catch {
    applyTheme('studio', null);
  }
}

export const DEFAULT_THEME = { paletteId: 'studio', accentId: null };
