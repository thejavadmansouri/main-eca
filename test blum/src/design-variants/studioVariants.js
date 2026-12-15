import { applyTheme } from '../utils/theme.js';

export const STUDIO_DESIGN_VARIANTS = [
  {
    id: 'current',
    shortLabel: 'طرح فعلی',
    skillName: 'طرح فعلی (نسخه مبنا)',
    isLight: null,
    tokens: null,
  },
  {
    id: 'A',
    shortLabel: 'A',
    skillName: 'Interface Design — Dammyjay93',
    isLight: false,
    tokens: {
      'bg-app': '#131210',
      'bg-deep': '#0e0d0b',
      'bg-modal': '#201e1b',
      'bg-panel': '#191715',
      'bg-row': '#171513',
      'bg-row2': '#23201c',
      'bg-canvas': '#131210',
      'border': '#2c2823',
      'border-soft': '#211e1a',
      'border-strong': '#3f3932',
      'chip': 'rgba(243,239,232,0.10)',
      'text': '#f3efe8',
      'text-soft': '#ded8ce',
      'text-soft2': '#c8c0b4',
      'text-mute': '#9e968a',
      'text-faint': '#787066',
      'text-faint2': '#554f47',
      'accent': '#d4943a',
      'accent-light': '#e6b05e',
      'accent-deep': '#b57824',
      'success': '#2d8a5e',
      'success-light': '#52b788',
      'warning': '#d4943a',
      'warning-light': '#f0b963',
      'danger': '#c8504b',
      'danger-light': '#e07a75',
    },
  },
  {
    id: 'B',
    shortLabel: 'B',
    skillName: 'UI UX Pro Max — NextLevelBuilder',
    isLight: true,
    tokens: {
      'bg-app': '#f8fafc',
      'bg-deep': '#f1f5f9',
      'bg-modal': '#ffffff',
      'bg-panel': '#ffffff',
      'bg-row': '#f8fafc',
      'bg-row2': '#eff6ff',
      'bg-canvas': '#f8fafc',
      'border': '#e2e8f0',
      'border-soft': '#e8eef5',
      'border-strong': '#cbd5e1',
      'chip': 'rgba(37,99,235,0.10)',
      'text': '#0f172a',
      'text-soft': '#1e293b',
      'text-soft2': '#334155',
      'text-mute': '#475569',
      'text-faint': '#64748b',
      'text-faint2': '#94a3b8',
      'accent': '#2563eb',
      'accent-light': '#3b82f6',
      'accent-deep': '#1d4ed8',
      'success': '#15803d',
      'success-light': '#16a34a',
      'warning': '#b45309',
      'warning-light': '#d97706',
      'danger': '#dc2626',
      'danger-light': '#ef4444',
    },
  },
  {
    id: 'C',
    shortLabel: 'C',
    skillName: 'Frontend Design — Anthropic',
    isLight: true,
    tokens: {
      'bg-app': '#eceee9',
      'bg-deep': '#e3e6df',
      'bg-modal': '#f7f8f5',
      'bg-panel': '#f7f8f5',
      'bg-row': '#f0f2ed',
      'bg-row2': '#d9e4ec',
      'bg-canvas': '#eceee9',
      'border': '#cdd3ca',
      'border-soft': '#dadfd7',
      'border-strong': '#9da9b3',
      'chip': 'rgba(22,50,79,0.10)',
      'text': '#182026',
      'text-soft': '#26323c',
      'text-soft2': '#394854',
      'text-mute': '#4a5863',
      'text-faint': '#64727d',
      'text-faint2': '#9aa6b0',
      'accent': '#16324f',
      'accent-light': '#244b73',
      'accent-deep': '#0f2338',
      'success': '#1f6e5c',
      'success-light': '#2a8c76',
      'warning': '#a16207',
      'warning-light': '#ca8a04',
      'danger': '#b91c1c',
      'danger-light': '#dc2626',
    },
  },
  {
    id: 'D',
    shortLabel: 'D',
    skillName: 'Impeccable (Gemini) — pbakaus',
    isLight: false,
    tokens: {
      'bg-app': '#111317',
      'bg-deep': '#14171d',
      'bg-modal': '#1f242e',
      'bg-panel': '#171a21',
      'bg-row': '#151920',
      'bg-row2': '#202632',
      'bg-canvas': '#111317',
      'border': '#2b313e',
      'border-soft': '#222732',
      'border-strong': '#3b4456',
      'chip': 'rgba(14,165,164,0.14)',
      'text': '#f1f3f7',
      'text-soft': '#d9dfe9',
      'text-soft2': '#c1cad8',
      'text-mute': '#9aa5b8',
      'text-faint': '#79859a',
      'text-faint2': '#4d576b',
      'accent': '#0ea5a4',
      'accent-light': '#2dd4bf',
      'accent-deep': '#0d9488',
      'success': '#22c55e',
      'success-light': '#4ade80',
      'warning': '#eab308',
      'warning-light': '#facc15',
      'danger': '#ef4444',
      'danger-light': '#f87171',
    },
  },
  {
    id: 'E',
    shortLabel: 'E',
    skillName: 'Frontend Design — Junaid-PK',
    isLight: true,
    tokens: {
      'bg-app': '#f9fafb',
      'bg-deep': '#f3f4f6',
      'bg-modal': '#ffffff',
      'bg-panel': '#ffffff',
      'bg-row': '#f9fafb',
      'bg-row2': '#f0fdfa',
      'bg-canvas': '#f9fafb',
      'border': '#e5e7eb',
      'border-soft': '#f0f2f4',
      'border-strong': '#d1d5db',
      'chip': 'rgba(15,118,110,0.09)',
      'text': '#111827',
      'text-soft': '#1f2937',
      'text-soft2': '#374151',
      'text-mute': '#4b5563',
      'text-faint': '#6b7280',
      'text-faint2': '#9ca3af',
      'accent': '#0f766e',
      'accent-light': '#14b8a6',
      'accent-deep': '#115e59',
      'success': '#15803d',
      'success-light': '#16a34a',
      'warning': '#b45309',
      'warning-light': '#d97706',
      'danger': '#dc2626',
      'danger-light': '#ef4444',
    },
  },
];

export const VALID_VARIANT_IDS = new Set(STUDIO_DESIGN_VARIANTS.map((v) => v.id));

export function getDesignVariantMeta(variantId) {
  return STUDIO_DESIGN_VARIANTS.find((v) => v.id === variantId) || STUDIO_DESIGN_VARIANTS[0];
}

export function parseInitialDesignVariant(search = '') {
  try {
    const query =
      search ||
      (typeof window !== 'undefined' && window.location ? window.location.search : '');
    const params = new URLSearchParams(query);
    const raw = (params.get('variant') || '').trim();
    if (raw && VALID_VARIANT_IDS.has(raw)) {
      return raw;
    }
  } catch {
    // ignore URL parse errors
  }
  return 'current';
}

export function applyDesignVariantTokens(variantId = 'current', fallbackTheme = null) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  if (!variantId || variantId === 'current') {
    delete root.dataset.designVariant;
    applyTheme(fallbackTheme?.paletteId || 'studio', fallbackTheme?.accentId || null);
    return;
  }
  const variant = getDesignVariantMeta(variantId);
  if (!variant || !variant.tokens) {
    delete root.dataset.designVariant;
    applyTheme(fallbackTheme?.paletteId || 'studio', fallbackTheme?.accentId || null);
    return;
  }
  root.dataset.designVariant = variant.id;
  root.dataset.isLight = variant.isLight ? 'true' : 'false';
  Object.entries(variant.tokens).forEach(([key, val]) => {
    root.style.setProperty(`--t-${key}`, val);
  });
}
