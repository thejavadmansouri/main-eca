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
};

export interface SheetDimension {
  name: string;
  width: number;
  height: number;
}

export const STANDARD_SHEETS: Record<string, SheetDimension> = {
  '3660x1830': { name: 'ورق ۳۶۶ × ۱۸۳ سانتی‌متر (استاندارد ایران)', width: 3660, height: 1830 },
  '2440x1220': { name: 'ورق ۲۴۴ × ۱۲۲ سانتی‌متر (ورق کوچک)', width: 2440, height: 1220 },
  '2800x2070': { name: 'ورق ۲۸۰ × ۲۰۷ سانتی‌متر (اروپایی)', width: 2800, height: 2070 },
};

export function getMaterialById(id?: string): MaterialConfig {
  if (id && MATERIALS_CATALOG[id]) {
    return MATERIALS_CATALOG[id];
  }
  return MATERIALS_CATALOG.white_16;
}
