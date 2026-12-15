/**
 * تبدیل توکن‌های CSS تم (--t-...) به کد رنگ هگز (#rrggbb) برای موتور Three.js / R3F
 * (Three.js Color قادر به پارس کردن رشته‌های var(--t-...) نیست.)
 */

const DEFAULT_THEME_HEX = {
  '--t-bg-app': '#070a12',
  '--t-bg-deep': '#0a0e1a',
  '--t-bg-modal': '#0b1220',
  '--t-bg-panel': '#0f172a',
  '--t-bg-row': '#0d1322',
  '--t-bg-row2': '#131d31',
  '--t-bg-canvas': '#101a2e',
  '--t-border': '#1e293b',
  '--t-border-soft': '#141d30',
  '--t-border-strong': '#334155',
  '--t-text': '#f8fafc',
  '--t-text-soft': '#e2e8f0',
  '--t-text-soft2': '#cbd5e1',
  '--t-text-mute': '#94a3b8',
  '--t-text-faint': '#64748b',
  '--t-text-faint2': '#475569',
  '--t-accent': '#0284c7',
  '--t-accent-light': '#38bdf8',
  '--t-accent-deep': '#0369a1',
  '--t-success': '#16a34a',
  '--t-success-light': '#4ade80',
  '--t-warning': '#d97706',
  '--t-warning-light': '#f59e0b',
  '--t-danger': '#ef4444',
  '--t-danger-light': '#f87171',
};

function toHexByte(n) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

export function normalizeCssColorToHex(raw, fallbackHex = null) {
  if (!raw || typeof raw !== 'string') return fallbackHex;
  const s = raw.trim();
  if (!s) return fallbackHex;

  // #rgb -> #rrggbb
  const shortHex = /^#([0-9a-f]{3})$/i.exec(s);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }

  // #rrggbb or #rrggbbaa -> #rrggbb (Three.js Color expects 6-digit hex)
  const fullHex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (fullHex) {
    return `#${fullHex[1]}`.toLowerCase();
  }

  // rgb(...) or rgba(...)
  const rgbMatch = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/i.exec(s);
  if (rgbMatch) {
    const r = toHexByte(Number(rgbMatch[1]));
    const g = toHexByte(Number(rgbMatch[2]));
    const b = toHexByte(Number(rgbMatch[3]));
    return `#${r}${g}${b}`;
  }

  return fallbackHex;
}

function extractCssVar(input) {
  const s = input.trim();
  if (s.startsWith('var(') && s.endsWith(')')) {
    const inner = s.slice(4, -1).trim();
    const commaIdx = inner.indexOf(',');
    if (commaIdx === -1) {
      return { prop: inner.trim(), innerFallback: null };
    }
    return {
      prop: inner.slice(0, commaIdx).trim(),
      innerFallback: inner.slice(commaIdx + 1).trim(),
    };
  }
  if (s.startsWith('--')) {
    return { prop: s, innerFallback: null };
  }
  if (s.startsWith('t-')) {
    return { prop: `--${s}`, innerFallback: null };
  }
  return { prop: null, innerFallback: null };
}

/**
 * خواندن مقدار واقعی متغیر CSS تم از :root و تبدیل ایمن به هگز برای Three.js
 * @param {string} varName نام متغیر (مثلاً '--t-text-mute' یا 'var(--t-text-mute)') یا رنگ مستقیم
 * @param {string} fallbackHex رنگ هگز جایگزین در محیط بدون DOM یا مقدار نامعتبر
 * @returns {string}
 */
export function resolveThemeHex(varName, fallbackHex = '#94a3b8') {
  if (!varName || typeof varName !== 'string') {
    return fallbackHex;
  }

  const trimmed = varName.trim();
  if (!trimmed) return fallbackHex;

  const { prop, innerFallback } = extractCssVar(trimmed);
  if (!prop) {
    return normalizeCssColorToHex(trimmed, trimmed) || fallbackHex;
  }

  const resolvedFallback =
    normalizeCssColorToHex(innerFallback, null) ||
    fallbackHex ||
    DEFAULT_THEME_HEX[prop] ||
    '#94a3b8';

  if (typeof document !== 'undefined' && document.documentElement) {
    let rawValue = '';
    try {
      if (typeof getComputedStyle === 'function') {
        rawValue = getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
      }
    } catch {
      rawValue = '';
    }
    if (!rawValue && document.documentElement.style?.getPropertyValue) {
      rawValue = document.documentElement.style.getPropertyValue(prop).trim();
    }
    if (rawValue) {
      const hex = normalizeCssColorToHex(rawValue, null);
      if (hex) return hex;
    }
  }

  return resolvedFallback;
}
