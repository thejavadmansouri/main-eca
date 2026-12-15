export type SidebarNotificationSeverity = 'URGENT' | 'WARNING' | 'TASK' | 'INFO';

export interface SidebarNotificationItem {
  id: string;
  title: string;
  reason: string;
  severity: SidebarNotificationSeverity;
  source: 'staff' | 'system';
  createdAt?: string | null;
  linkUrl?: string | null;
  notificationId?: string;
  sourceLabel?: string;
}

export const SYS_ALERT_PREFIX = 'sysalert:';
export const SYS_ALERT_ALL_KEY = 'sysalert:all';
export const SYS_ALERT_ROUTE_PREFIX = 'sysalert:route:';
export const SYS_ALERT_ID_PREFIX = 'sysalert:id:';

export interface SidebarRouteNotifications {
  count: number;
  urgentCount: number;
  systemCount: number;
  items: SidebarNotificationItem[];
}

export interface SidebarNotificationsSummary {
  generatedAt: string;
  totalCount: number;
  dismissedCount: number;
  globallyHiddenCount?: number;
  routes: Record<string, SidebarRouteNotifications>;
}

export function normalizeNotificationSeverity(type?: string | null): SidebarNotificationSeverity {
  const normalized = String(type || 'INFO').toUpperCase();
  if (normalized === 'URGENT' || normalized === 'ALERT') return 'URGENT';
  if (normalized === 'WARNING') return 'WARNING';
  if (normalized === 'TASK') return 'TASK';
  return 'INFO';
}

export function isMaintenancePlanDue(
  plan: {
    intervalType: string;
    intervalAmount: number;
    lastDoneAt?: Date | null;
    lastDoneUsage?: number | null;
  },
  currentUsage: number,
  now: Date,
): boolean {
  if (plan.intervalType === 'USAGE') {
    const base = plan.lastDoneUsage ?? 0;
    return Math.max(0, currentUsage - base) >= plan.intervalAmount;
  }
  const base =
    (plan.lastDoneAt ? new Date(plan.lastDoneAt) : null)?.getTime() ?? now.getTime();
  return now.getTime() - base >= plan.intervalAmount * 86_400_000;
}

const CANONICAL_PREFIXES = [
  '/admin/warehouses/builder',
  '/admin/warehouses/access',
  '/admin/orders/tracking',
  '/admin/logistics/drivers',
  '/admin/control-center',
  '/admin/shop-floor',
  '/admin/machines',
  '/admin/manufacturing',
  '/admin/inventory-count',
  '/admin/inventory-transfer',
  '/admin/inventory',
  '/admin/purchases',
  '/admin/products',
  '/admin/pricing',
  '/admin/base-data',
  '/admin/labels',
  '/admin/documents',
  '/admin/quotations',
  '/admin/pos',
  '/admin/treasury',
  '/admin/receipts',
  '/admin/vouchers',
  '/admin/reports',
  '/admin/hr',
  '/admin/crm',
  '/admin/appointments',
  '/admin/customers',
  '/admin/chat',
  '/admin/inbox',
  '/admin/settings',
  '/admin/users',
  '/admin/backups',
  '/admin/shop-settings',
  '/admin/sms-templates',
  '/admin/integrations',
] as const;

const ROUTE_ALIASES: Array<[string, string]> = [
  ['/admin/shortages', '/admin/inventory'],
  ['/admin/invoices', '/admin/documents'],
  ['/admin/online-orders', '/admin/documents'],
  ['/admin/returns', '/admin/documents'],
  ['/admin/review', '/admin/inbox'],
  ['/admin/product-requests', '/admin/inbox'],
  ['/admin/notifications', '/admin/inbox'],
  ['/admin/profile', '/admin/inbox'],
  ['/admin/customer-club', '/admin/crm'],
  ['/admin/payouts', '/admin/receipts'],
  ['/admin/bi', '/admin/reports'],
  ['/admin/brands', '/admin/base-data'],
  ['/admin/part-catalog', '/admin/base-data'],
];

/**
 * نگاشت قطعی پیوند یک اعلان به نزدیک‌ترین مسیر برگ در منوی سایدبار.
 */
export function resolveSidebarRoute(linkUrl?: string | null): string {
  const raw = String(linkUrl ?? '').trim();
  if (!raw) return '/admin/inbox';

  let pathname = '';
  let tab: string | null = null;
  try {
    const parsed = new URL(raw, 'https://kardo.local');
    pathname = parsed.pathname;
    tab = parsed.searchParams.get('tab');
  } catch {
    const [pathOnly, query = ''] = raw.split('?');
    pathname = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
    const sp = new URLSearchParams(query);
    tab = sp.get('tab');
  }

  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  if (pathname === '/admin') return '/admin';

  if (pathname.startsWith('/admin/wood-industry/station') || pathname.startsWith('/worker/production')) {
    return '/admin/wood-industry/station';
  }
  if (pathname === '/admin/wood-industry' || pathname.startsWith('/admin/wood-industry/') || pathname === '/admin/wood') {
    if (pathname === '/admin/wood-industry') {
      if (tab === 'live') return '/admin/wood-industry?tab=live';
      if (tab === 'dispatch') return '/admin/wood-industry?tab=dispatch';
      if (tab === 'tools') return '/admin/wood-industry?tab=tools';
    }
    if (pathname.startsWith('/admin/wood-industry/tools')) {
      return '/admin/wood-industry?tab=tools';
    }
    return '/admin/wood-industry';
  }

  if (pathname === '/admin/inventory' && tab === 'operations') {
    return '/admin/inventory?tab=operations';
  }

  if (pathname === '/admin/hr') {
    if (tab === 'payroll') return '/admin/hr?tab=payroll';
    if (tab === 'leaves') return '/admin/hr?tab=leaves';
    if (tab === 'departments') return '/admin/hr?tab=departments';
    return '/admin/hr';
  }

  for (const [alias, target] of ROUTE_ALIASES) {
    if (pathname === alias || pathname.startsWith(`${alias}/`)) {
      return target;
    }
  }

  for (const prefix of CANONICAL_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return prefix;
    }
  }

  return '/admin/inbox';
}
