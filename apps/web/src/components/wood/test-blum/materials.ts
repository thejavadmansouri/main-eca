/**
 * مشخصات و ابعاد ورق استاندارد هر متریال در کارگاه MDF و چوب (Materials Catalog)
 */

export interface MaterialConfig {
  id: string;
  label: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  kerf: number;
  trim: number;
  defaultAllowRotation: boolean;
  color: string;
  badgeColor: string;
}

export const MATERIALS_CATALOG: Record<string, MaterialConfig> = {
  white_16: {
    id: 'white_16',
    label: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
    thickness: 16,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: true, // بدون رگه چوب -> چرخش آزاد جهت بیشترین راندمان
    color: '#f8fafc',
    badgeColor: '#0284c7',
  },
  oak_18: {
    id: 'oak_18',
    label: 'بلوط طبیعی / روکش چوب (۱۸ میل)',
    thickness: 18,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: false, // دارای رگه چوب -> قفل چرخش برای حفظ جهت بافت
    color: '#d97706',
    badgeColor: '#b45309',
  },
  walnut_18: {
    id: 'walnut_18',
    label: 'گردو طبیعی / روکش چوب (۱۸ میل)',
    thickness: 18,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: false, // قفل چرخش
    color: '#78350f',
    badgeColor: '#78350f',
  },
  walnut_16: {
    id: 'walnut_16',
    label: 'ام‌دی‌اف گردویی (۱۶ میل)',
    thickness: 16,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: false, // دارای رگه چوب -> قفل چرخش
    color: '#78350f',
    badgeColor: '#78350f',
  },
  raw_mdf_16: {
    id: 'raw_mdf_16',
    label: 'ام‌دی‌اف خام ممبران (۱۶ میل)',
    thickness: 16,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: true,
    color: '#d6d3d1',
    badgeColor: '#57534e',
  },
  highgloss_16: {
    id: 'highgloss_16',
    label: 'هایگلاس براق سفید (۱۶ میل)',
    thickness: 16,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: true,
    color: '#e0f2fe',
    badgeColor: '#0284c7',
  },
  fiber_3: {
    id: 'fiber_3',
    label: 'فیبر پشت‌بند ۳ میل',
    thickness: 3,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 3,
    trim: 10,
    defaultAllowRotation: true,
    color: '#94a3b8',
    badgeColor: '#475569',
  },
  fiber_4: {
    id: 'fiber_4',
    label: 'فیبر پشت ۳ یا ۴ میل',
    thickness: 4,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 3,
    trim: 10,
    defaultAllowRotation: true,
    color: '#94a3b8',
    badgeColor: '#475569',
  },
  pvc_16: {
    id: 'pvc_16',
    label: 'PVC فومیزه ضدآب (۱۶ میل)',
    thickness: 16,
    sheetWidth: 2440,
    sheetHeight: 1220,
    kerf: 4,
    trim: 10,
    defaultAllowRotation: true,
    color: '#f0fdfa',
    badgeColor: '#0d9488',
  },
};

export interface SheetDimension {
  name: string;
  width: number;
  height: number;
}

export const STANDARD_SHEETS: Record<string, SheetDimension> = {
  '3660x1830': { name: 'ورق ۳۶۶ × ۱۸۳ سانتی‌متر (استاندارد ایران)', width: 3660, height: 1830 },
  '2440x1220': { name: 'ورق ۲۴۴ × ۱۲۲ سانتی‌متر (ورق کوچک)', width: 2440, height: 1220 },
  '2800x1220': { name: 'ورق ۲۸۰ × ۱۲۲ سانتی‌متر (هایگلاس / ترک)', width: 2800, height: 1220 },
  '2800x2070': { name: 'ورق ۲۸۰ × ۲۰۷ سانتی‌متر (اروپایی)', width: 2800, height: 2070 },
};

export const MATERIAL_ID_ALIASES: Record<string, string> = {
  'mdf-white-16': 'white_16',
  'mdf_white_16': 'white_16',
  'white-16': 'white_16',
  'oak-18': 'oak_18',
  'mdf-oak-18': 'oak_18',
  'mdf_oak_18': 'oak_18',
  'walnut-18': 'walnut_18',
  'mdf-walnut-18': 'walnut_18',
  'mdf_walnut_18': 'walnut_18',
  'walnut-16': 'walnut_16',
  'mdf-walnut-16': 'walnut_16',
  'mdf_walnut_16': 'walnut_16',
  'high_gloss_16': 'highgloss_16',
  'high-gloss-16': 'highgloss_16',
  'mdf-highgloss-16': 'highgloss_16',
  'mdf_highgloss_16': 'highgloss_16',
  'mdf-high-gloss-16': 'highgloss_16',
  'raw-mdf-16': 'raw_mdf_16',
  'mdf-raw-16': 'raw_mdf_16',
  'mdf_raw_16': 'raw_mdf_16',
  'fiber-3': 'fiber_3',
  'fiber-4': 'fiber_4',
  'pvc-16': 'pvc_16',
  'pvc_16': 'pvc_16',
  'pvc': 'pvc_16',
};

export function normalizeMaterialId(id?: string): string {
  const raw = String(id ?? '').trim();
  if (!raw) return 'white_16';
  if (MATERIALS_CATALOG[raw]) return raw;
  const lower = raw.toLowerCase();
  if (MATERIALS_CATALOG[lower]) return lower;
  return MATERIAL_ID_ALIASES[lower] ?? raw;
}

export function getMaterialById(id?: string): MaterialConfig {
  const normalized = normalizeMaterialId(id);
  if (MATERIALS_CATALOG[normalized]) {
    return MATERIALS_CATALOG[normalized];
  }
  return MATERIALS_CATALOG.white_16;
}
