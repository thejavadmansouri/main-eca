import {
  getStationLabelFa,
  normalizeStationCode,
} from '../wood-industry/station-registry';

export const PROJECT_GROUP_ICON = '🏗️';

const STATION_ALIAS_GROUPS: Record<string, string[]> = {
  SAW: ['SAW', 'CUTTING', 'CUT', 'WOOD_CUT'],
  VENEER_PRESS: ['VENEER_PRESS', 'PRESS', 'VENEER', 'PRESS_VENEER', 'ROOKESH'],
  EDGE: ['EDGE', 'EDGE_BANDING', 'EDGEBANDING', 'PVC'],
  CNC: ['CNC', 'CNC1', 'CNC2', 'CNC_DRILLING', 'CNC_MACHINING', 'CNC_POST'],
  DRILL: ['DRILL', 'DRILLING'],
  MITER: ['MITER', 'MITER_45'],
  SANDING: ['SANDING', 'SAND'],
  GLUE: ['GLUE', 'VACUUM_GLUE', 'ADHESIVE'],
  VACUUM: ['VACUUM', 'MEMBRANE'],
  TRIM: ['TRIM', 'TRIMMING', 'FINAL_TRIM'],
  PAINT: ['PAINT', 'PAINTING', 'FINISHING', 'COLOR', 'PRIMER'],
  GLASS: ['GLASS', 'GLASS_ALUMINUM', 'ALUMINUM'],
  ASSM: ['ASSM', 'ASSEMBLY'],
  QC_PACK: ['QC_PACK', 'QC_PACKING', 'PACKING', 'PACK', 'QC'],
  LOAD: ['LOAD', 'LOADING', 'READY_FOR_DELIVERY', 'READY_TO_INSTALL', 'DELIVERY', 'LOAD_DELIVERY'],
  INST: ['INST', 'INSTALLATION', 'INSTALLED'],
};

const DELIVERY_DESTINATION_LABELS: Record<string, string> = {
  WORKSHOP: 'تحویل در کارگاه',
  PROJECT_ADDRESS: 'ارسال به آدرس پروژه',
  NOT_SPECIFIED: 'هنوز مشخص نیست',
};

const HARDWARE_SCOPE_LABELS: Record<string, string> = {
  NONE: 'بدون یراق',
  WORKSHOP: 'یراق در کارگاه',
  ON_SITE: 'یراق و مونتاژ در محل',
};

const SERVICE_LABELS: Record<string, string> = {
  CUTTING: 'برش',
  EDGE_BANDING: 'نوار لبه',
  CNC: 'CNC',
  ASSEMBLY: 'مونتاژ',
  FINISHING: 'رنگ و پرداخت',
  INSTALLATION: 'نصب',
  VENEER_PRESS: 'پرس روکش',
  GLUE: 'چسب وکیوم',
  GLASS: 'شیشه و آلومینیوم',
};

const PRIORITY_LABELS: Record<number, string> = {
  1: 'عادی',
  2: 'فوری',
  3: 'اضطراری',
};

export interface ProjectGroupSettings {
  showProductionProgress: boolean;
  showMeasurements: boolean;
  showProjectPhotos: boolean;
  showOrderNotes: boolean;
  showCustomerName: boolean;
  showCustomerPhoneToManagers: boolean;
  showDeliveryInfo: boolean;
  allowMemberUploads: boolean;
}

export const DEFAULT_PROJECT_GROUP_SETTINGS: ProjectGroupSettings = {
  showProductionProgress: true,
  showMeasurements: true,
  showProjectPhotos: true,
  showOrderNotes: true,
  showCustomerName: true,
  showCustomerPhoneToManagers: true,
  showDeliveryInfo: false,
  allowMemberUploads: true,
};

export function normalizeProjectGroupSettings(raw?: unknown): ProjectGroupSettings {
  const src =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const boolOr = (key: keyof ProjectGroupSettings) =>
    typeof src[key] === 'boolean' ? (src[key] as boolean) : DEFAULT_PROJECT_GROUP_SETTINGS[key];
  return {
    showProductionProgress: boolOr('showProductionProgress'),
    showMeasurements: boolOr('showMeasurements'),
    showProjectPhotos: boolOr('showProjectPhotos'),
    showOrderNotes: boolOr('showOrderNotes'),
    showCustomerName: boolOr('showCustomerName'),
    showCustomerPhoneToManagers: boolOr('showCustomerPhoneToManagers'),
    showDeliveryInfo: boolOr('showDeliveryInfo'),
    allowMemberUploads: boolOr('allowMemberUploads'),
  };
}

export const PROJECT_GROUP_BLOCKED_REFERENCE_TYPES = new Set([
  'sale_invoice',
  'customer',
  'crm_lead',
  'online_order',
]);

export function isProjectGroupManagerRole(role?: string | null): boolean {
  return ['ADMIN', 'MANAGER'].includes(String(role || '').toUpperCase());
}

export interface OrderChatGroupNamingInput {
  code: string;
  projectTitle?: string | null;
  customerName?: string | null;
  product?: { name?: string | null } | null;
  targetQuantity?: number | null;
  dueDate?: Date | string | null;
  estimatedCompletionDate?: Date | string | null;
}

export interface ProjectBriefDossierInput {
  code: string;
  projectTitle?: string | null;
  productName?: string | null;
  targetQuantity?: number | null;
  priority?: number | null;
  dueDate?: Date | string | null;
  estimatedCompletionDate?: Date | string | null;
  customerType?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  endClientName?: string | null;
  deliveryDestination?: string | null;
  deliveryAddress?: string | null;
  hardwareScope?: string | null;
  requiredServices?: string[] | null;
  routeNames?: string[];
  totalRows?: number;
  totalPieces?: number;
  cncCount?: number;
  edgeBandedCount?: number;
  materialTypes?: string[];
  profiles?: Array<{
    itemType?: string | null;
    title: string;
    dimensions?: string | null;
    quantity: number;
    unit?: string | null;
  }>;
  bomMaterials?: Array<{
    materialName: string;
    plannedQuantity: number;
    unit?: string | null;
  }>;
  assignedInstaller?: string | null;
  installerPhone?: string | null;
  notes?: string | null;
}

function formatDateFa(value?: Date | string | null): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleDateString('fa-IR');
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function formatQty(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * ساخت عنوان گروه پروژه بر اساس نام سفارش/پروژه و کد یکتای سفارش (حداکثر ۸۰ کاراکتر).
 */
export function buildOrderChatGroupName(order: OrderChatGroupNamingInput): string {
  const code = String(order.code || '').trim();
  const rawLabel =
    order.projectTitle?.trim() ||
    order.customerName?.trim() ||
    order.product?.name?.trim() ||
    '';

  if (!rawLabel) {
    return code ? `سفارش ${code}`.slice(0, 80) : 'گروه پروژه';
  }

  if (!code || rawLabel.toLowerCase().includes(code.toLowerCase())) {
    return rawLabel.slice(0, 80);
  }

  const suffix = ` (${code})`;
  const maxLabelLen = 80 - suffix.length;
  if (maxLabelLen <= 3) {
    return `سفارش ${code}`.slice(0, 80);
  }
  const clipped =
    rawLabel.length > maxLabelLen
      ? `${rawLabel.slice(0, maxLabelLen - 1).trimEnd()}…`
      : rawLabel;
  return `${clipped}${suffix}`;
}

/**
 * خلاصهٔ کوتاه و صرفاً تولیدی برای زیرعنوان گروه پروژه (حداکثر ۳۰۰ کاراکتر، بدون شماره و مبلغ).
 */
export function buildOrderChatGroupDescription(order: OrderChatGroupNamingInput): string {
  const parts: string[] = [`سفارش ${order.code}`];
  if (order.product?.name?.trim()) {
    const qty = order.targetQuantity ? ` (${formatQty(order.targetQuantity)})` : '';
    parts.push(`${order.product.name.trim()}${qty}`);
  }
  const due = formatDateFa(order.dueDate ?? order.estimatedCompletionDate);
  if (due) parts.push(`تحویل: ${due}`);
  return parts.join(' · ').slice(0, 300);
}

/**
 * گسترش کدهای ایستگاه مسیر سفارش به تمام کدهای هم‌ارز (جدید و قدیمی) برای جستجوی Workstation.
 */
export function normalizeStationAliasSet(codes?: Array<string | null | undefined>): string[] {
  const set = new Set<string>();
  for (const raw of codes ?? []) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    set.add(trimmed);
    set.add(trimmed.toUpperCase());
    const norm = normalizeStationCode(trimmed);
    if (norm) {
      set.add(norm);
      for (const alias of STATION_ALIAS_GROUPS[norm] ?? []) {
        set.add(alias);
      }
    }
  }
  return Array.from(set);
}

export function resolveStationDisplayName(code: string, workstationName?: string | null): string {
  if (workstationName?.trim()) return workstationName.trim();
  const label = getStationLabelFa(code);
  return label === 'ایستگاه کارگاه' ? code : label;
}

/**
 * ساخت پیام آغازین شامل روند تولید و لیست اندازه‌ها بدون اطلاعات مالی، شماره تلفن مشتری یا میزان متریال مصرفی.
 */
export function formatProjectBriefMessage(dossier: ProjectBriefDossierInput): string {
  const lines: string[] = [];
  const title = dossier.projectTitle?.trim() || dossier.customerName?.trim() || dossier.code;
  lines.push(`🏗️ شروع تولید سفارش «${title}» (${dossier.code})`);

  const specParts: string[] = [];
  if (dossier.productName?.trim()) specParts.push(`محصول: ${dossier.productName.trim()}`);
  if (typeof dossier.targetQuantity === 'number' && dossier.targetQuantity > 0) {
    specParts.push(`تعداد: ${formatQty(dossier.targetQuantity)}`);
  }
  const priorityLabel = PRIORITY_LABELS[Number(dossier.priority ?? 1)] || 'عادی';
  specParts.push(`اولویت: ${priorityLabel}`);
  const due = formatDateFa(dossier.dueDate);
  const est = formatDateFa(dossier.estimatedCompletionDate);
  if (due) specParts.push(`موعد تحویل: ${due}`);
  else if (est) specParts.push(`تحویل برآوردی: ${est}`);
  if (specParts.length) lines.push(`📋 مشخصات: ${specParts.join(' | ')}`);

  if (dossier.routeNames?.length) {
    lines.push(`🏭 مسیر تولید: ${dossier.routeNames.join(' ← ')}`);
  }

  const serviceBits: string[] = [];
  if (dossier.hardwareScope) {
    serviceBits.push(HARDWARE_SCOPE_LABELS[dossier.hardwareScope] || dossier.hardwareScope);
  }
  if (dossier.requiredServices?.length) {
    const names = dossier.requiredServices
      .map((s) => SERVICE_LABELS[s] || s)
      .filter(Boolean);
    if (names.length) serviceBits.push(`خدمات: ${names.join('، ')}`);
  }
  if (serviceBits.length) lines.push(`🔧 دامنه کار: ${serviceBits.join(' | ')}`);

  if ((dossier.totalRows ?? 0) > 0 || (dossier.totalPieces ?? 0) > 0) {
    const cutBits: string[] = [
      `${dossier.totalRows ?? 0} ردیف (${dossier.totalPieces ?? 0} قطعه)`,
    ];
    if ((dossier.cncCount ?? 0) > 0) cutBits.push(`CNC: ${dossier.cncCount} ردیف`);
    if ((dossier.edgeBandedCount ?? 0) > 0) cutBits.push(`نوار لبه: ${dossier.edgeBandedCount} ردیف`);
    lines.push(`📐 لیست اندازه‌ها و برش: ${cutBits.join(' | ')}`);
  }

  if (dossier.profiles?.length) {
    const profileText = dossier.profiles
      .slice(0, 5)
      .map((p) => `${p.title}${p.dimensions ? ` (${p.dimensions})` : ''} × ${formatQty(p.quantity)} ${p.unit || ''}`.trim())
      .join('، ');
    const more = dossier.profiles.length > 5 ? ` (+${dossier.profiles.length - 5} مورد)` : '';
    lines.push(`🪟 پروفیل و شیشه: ${profileText}${more}`);
  }

  if (dossier.notes?.trim()) {
    const cleanNotes = dossier.notes.trim().slice(0, 600);
    lines.push(`📝 توضیحات فنی سفارش:\n${cleanNotes}`);
  }

  lines.push('ℹ️ روند تولید، لیست اندازه‌ها و عکس‌های پروژه در پنل «اطلاعات پروژه» بالای همین گروه در دسترس است.');
  return lines.join('\n');
}

export interface SanitizedStageUpdate {
  id: string;
  stationCode: string;
  title: string;
  notes: string | null;
  photos: string[];
  photosCount: number;
  operatorName: string | null;
  createdAt: Date | string;
}

/**
 * پالایش گزارش‌های مراحل تولید برای گروه پروژه:
 * حذف امضای کارفرما از گالری و حذف مقادیر متریال مصرفی (متر روکش، گرم رنگ و ...).
 */
export function sanitizeStageUpdateForProjectGroup(u: {
  id: string;
  stationCode: string;
  title: string;
  notes?: string | null;
  photos?: string[] | null;
  operatorName?: string | null;
  createdAt: Date | string;
}): SanitizedStageUpdate {
  const rawTitle = String(u.title || '').trim();
  const isSignatureUpdate = rawTitle.includes('امضای رضایت');
  const rawPhotos = Array.isArray(u.photos) ? u.photos.filter((p) => typeof p === 'string' && p.trim()) : [];
  const photos = isSignatureUpdate ? [] : rawPhotos;

  let title = rawTitle;
  let notes = u.notes ?? null;

  if (title.startsWith('مصرف روکش')) {
    const stripped = title.replace(/^مصرف روکش\s*/u, '').replace(/\s*\([^)]*متر[^)]*\)\s*$/u, '').trim();
    title = stripped ? `اجرای روکش ${stripped}` : 'اجرای روکش در ایستگاه';
    notes = null;
  } else if (
    notes &&
    (/وزن کل\s*[\d,.\u06F0-\u06F9]+\s*گرم/u.test(notes) || /بچ رنگ/u.test(notes))
  ) {
    notes = 'آماده‌سازی و ترکیب رنگ در ایستگاه انجام شد.';
  }

  return {
    id: u.id,
    stationCode: u.stationCode,
    title,
    notes,
    photos,
    photosCount: photos.length,
    operatorName: u.operatorName ?? null,
    createdAt: u.createdAt,
  };
}
