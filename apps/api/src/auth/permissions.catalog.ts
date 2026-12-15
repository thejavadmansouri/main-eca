import { Role } from '@prisma/client';

/**
 * کاتالوگ مرکزی کلیدهای مجوز ساختاریافته (DEC-01).
 *
 * بدون تغییر فوری Role enum (ADMIN | MANAGER | STAFF | SALES)، نقش‌های سازمانی
 * مانند سرپرست کارگاه، کارشناس HR و مالی از طریق کلیدهای استاندارد در
 * `User.permissions` کنترل می‌شوند.
 */
export const STRUCTURED_PERMISSIONS = {
  // انبارداری و کالا
  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_MANAGE: 'inventory:manage',
  INVENTORY_COUNT: 'inventory:count',
  PRODUCTS_MANAGE: 'products:manage',

  // فروش
  SALES_POS: 'sales:pos',
  SALES_INVOICES: 'sales:invoices',
  SALES_RETURNS: 'sales:returns',
  SALES_DISCOUNT: 'sales:discount',

  // کارگاه و تولید چوب
  WOOD_ORDERS: 'wood:orders',
  WOOD_SHOP_FLOOR: 'wood:shop_floor',
  WOOD_INSTALLATIONS: 'wood:installations',
  WOOD_CUTTING: 'wood:cutting',
  WORKSHOP_SUPERVISOR: 'workshop:supervisor',
  WORKSHOP_MANAGE: 'workshop:manage',

  // خزانه و مالی
  TREASURY_VIEW: 'treasury:view',
  TREASURY_MANAGE: 'treasury:manage',
  TREASURY_PAYROLL_PAY: 'treasury:payroll_pay',
  VOUCHERS_MANAGE: 'vouchers:manage',

  // کارگزینی و منابع انسانی
  HR_VIEW: 'hr:view',
  HR_MANAGE: 'hr:manage',
  HR_APPROVE: 'hr:approve',
  HR_PAYROLL: 'hr:payroll',

  // بازرگانی و CRM و تقویم
  CUSTOMERS_MANAGE: 'customers:manage',
  PURCHASES_MANAGE: 'purchases:manage',
  INBOUND_VERIFY: 'inbound:verify',
  CRM_VIEW: 'crm:view',
  CRM_MANAGE: 'crm:manage',
  APPOINTMENTS_VIEW: 'appointments:view',
  APPOINTMENTS_MANAGE: 'appointments:manage',

  // ارتباطات، اتوماسیون اداری، گزارش‌ها و سیستم
  NOTIFICATIONS_MANAGE: 'notifications:manage',
  OFFICE_MANAGE: 'office:manage',
  CORRESPONDENCE_REGISTER: 'correspondence:register',
  REPORTS_VIEW: 'reports:view',
  USERS_MANAGE: 'users:manage',
  SYSTEM_SETTINGS: 'system:settings',
} as const;

export type StructuredPermissionKey =
  (typeof STRUCTURED_PERMISSIONS)[keyof typeof STRUCTURED_PERMISSIONS];

export interface CapabilityActor {
  role?: Role | string | null;
  permissions?: string[] | null;
  canManageSite?: boolean;
}

export function hasStructuredPermission(
  actor: CapabilityActor | null | undefined,
  required: string,
): boolean {
  if (!actor) return false;
  if (actor.role === Role.ADMIN || actor.role === 'ADMIN') return true;
  const perms = Array.isArray(actor.permissions) ? actor.permissions : [];
  return perms.includes('*') || perms.includes(required);
}

export function hasAnyStructuredPermission(
  actor: CapabilityActor | null | undefined,
  requiredKeys: readonly string[],
): boolean {
  if (!actor) return false;
  if (actor.role === Role.ADMIN || actor.role === 'ADMIN') return true;
  const perms = Array.isArray(actor.permissions) ? actor.permissions : [];
  if (perms.includes('*')) return true;
  return requiredKeys.some((k) => perms.includes(k));
}

export function resolveEffectiveCapabilities(actor: CapabilityActor) {
  const isAdmin = actor.role === Role.ADMIN || actor.role === 'ADMIN';
  const isManager = actor.role === Role.MANAGER || actor.role === 'MANAGER';
  const isStaff = actor.role === Role.STAFF || actor.role === 'STAFF';

  return {
    isAdmin,
    canManageSite: isAdmin || actor.canManageSite === true,
    canViewHr: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_VIEW,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canManageHr: hasStructuredPermission(actor, STRUCTURED_PERMISSIONS.HR_MANAGE),
    canApproveHr: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_APPROVE,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canPayroll: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_PAYROLL,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canPayTreasuryPayroll: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.TREASURY_PAYROLL_PAY,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ]),
    canViewTreasury: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.TREASURY_VIEW,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ]),
    canManageTreasury: hasStructuredPermission(
      actor,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ),
    canAccessWorkshop:
      isAdmin ||
      isManager ||
      isStaff ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.WOOD_SHOP_FLOOR,
        STRUCTURED_PERMISSIONS.WOOD_ORDERS,
        STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
      ]),
    canSuperviseWorkshop:
      isAdmin ||
      isManager ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
      ]),
    canManageWorkshop:
      isAdmin ||
      isManager ||
      hasStructuredPermission(actor, STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE),
    canBroadcastNotifications:
      isAdmin ||
      isManager ||
      hasStructuredPermission(
        actor,
        STRUCTURED_PERMISSIONS.NOTIFICATIONS_MANAGE,
      ),
    canManageOffice:
      isAdmin ||
      isManager ||
      hasStructuredPermission(actor, STRUCTURED_PERMISSIONS.OFFICE_MANAGE),
    canRegisterCorrespondence:
      isAdmin ||
      isManager ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.OFFICE_MANAGE,
        STRUCTURED_PERMISSIONS.CORRESPONDENCE_REGISTER,
      ]),
    canViewAppointments: hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.APPOINTMENTS_VIEW,
      STRUCTURED_PERMISSIONS.APPOINTMENTS_MANAGE,
    ]),
    canManageAppointments: hasStructuredPermission(
      actor,
      STRUCTURED_PERMISSIONS.APPOINTMENTS_MANAGE,
    ),
  };
}
