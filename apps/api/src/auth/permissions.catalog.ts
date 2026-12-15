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

export interface SingleCapabilityActor {
  role?: Role | string | null;
  permissions?: string[] | null;
  canManageSite?: boolean;
}

export interface CapabilityActor extends SingleCapabilityActor {
  /**
   * در حالت کیوسک مشترک (STAB-28)، هر قابلیت فقط زمانی برقرار است که
   * هم حساب ایستگاه و هم اپراتور تأییدشده هر دو آن قابلیت را داشته باشند.
   */
  kioskDualActor?: {
    station: SingleCapabilityActor;
    operator: SingleCapabilityActor;
  };
}

function hasSingleStructuredPermission(
  actor: SingleCapabilityActor | null | undefined,
  required: string,
): boolean {
  if (!actor) return false;
  if (actor.role === Role.ADMIN || actor.role === 'ADMIN') return true;
  const perms = Array.isArray(actor.permissions) ? actor.permissions : [];
  return perms.includes('*') || perms.includes(required);
}

function hasSingleAnyStructuredPermission(
  actor: SingleCapabilityActor | null | undefined,
  requiredKeys: readonly string[],
): boolean {
  if (!actor) return false;
  if (actor.role === Role.ADMIN || actor.role === 'ADMIN') return true;
  const perms = Array.isArray(actor.permissions) ? actor.permissions : [];
  if (perms.includes('*')) return true;
  return requiredKeys.some((k) => perms.includes(k));
}

export function hasStructuredPermission(
  actor: CapabilityActor | null | undefined,
  required: string,
): boolean {
  if (!actor) return false;
  if (actor.kioskDualActor) {
    return (
      hasSingleStructuredPermission(actor.kioskDualActor.station, required) &&
      hasSingleStructuredPermission(actor.kioskDualActor.operator, required)
    );
  }
  return hasSingleStructuredPermission(actor, required);
}

export function hasAnyStructuredPermission(
  actor: CapabilityActor | null | undefined,
  requiredKeys: readonly string[],
): boolean {
  if (!actor) return false;
  if (actor.kioskDualActor) {
    return (
      hasSingleAnyStructuredPermission(actor.kioskDualActor.station, requiredKeys) &&
      hasSingleAnyStructuredPermission(actor.kioskDualActor.operator, requiredKeys)
    );
  }
  return hasSingleAnyStructuredPermission(actor, requiredKeys);
}

function resolveSingleCapabilities(actor: SingleCapabilityActor) {
  const isAdmin = actor.role === Role.ADMIN || actor.role === 'ADMIN';
  const isManager = actor.role === Role.MANAGER || actor.role === 'MANAGER';
  const isStaff = actor.role === Role.STAFF || actor.role === 'STAFF';

  return {
    isAdmin,
    canManageSite: isAdmin || actor.canManageSite === true,
    canViewHr: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_VIEW,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canManageHr: hasSingleStructuredPermission(actor, STRUCTURED_PERMISSIONS.HR_MANAGE),
    canApproveHr: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_APPROVE,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canPayroll: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.HR_PAYROLL,
      STRUCTURED_PERMISSIONS.HR_MANAGE,
    ]),
    canPayTreasuryPayroll: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.TREASURY_PAYROLL_PAY,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ]),
    canViewTreasury: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.TREASURY_VIEW,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ]),
    canManageTreasury: hasSingleStructuredPermission(
      actor,
      STRUCTURED_PERMISSIONS.TREASURY_MANAGE,
    ),
    canAccessWorkshop:
      isAdmin ||
      isManager ||
      isStaff ||
      hasSingleAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.WOOD_SHOP_FLOOR,
        STRUCTURED_PERMISSIONS.WOOD_ORDERS,
        STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
      ]),
    canSuperviseWorkshop:
      isAdmin ||
      isManager ||
      hasSingleAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
      ]),
    canManageWorkshop:
      isAdmin ||
      isManager ||
      hasSingleStructuredPermission(actor, STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE),
    canBroadcastNotifications:
      isAdmin ||
      isManager ||
      hasSingleStructuredPermission(
        actor,
        STRUCTURED_PERMISSIONS.NOTIFICATIONS_MANAGE,
      ),
    canManageOffice:
      isAdmin ||
      isManager ||
      hasSingleStructuredPermission(actor, STRUCTURED_PERMISSIONS.OFFICE_MANAGE),
    canRegisterCorrespondence:
      isAdmin ||
      isManager ||
      hasSingleAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.OFFICE_MANAGE,
        STRUCTURED_PERMISSIONS.CORRESPONDENCE_REGISTER,
      ]),
    canViewAppointments: hasSingleAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.APPOINTMENTS_VIEW,
      STRUCTURED_PERMISSIONS.APPOINTMENTS_MANAGE,
    ]),
    canManageAppointments: hasSingleStructuredPermission(
      actor,
      STRUCTURED_PERMISSIONS.APPOINTMENTS_MANAGE,
    ),
  };
}

export type EffectiveCapabilities = ReturnType<typeof resolveSingleCapabilities>;

export function resolveEffectiveCapabilities(
  actor: CapabilityActor,
): EffectiveCapabilities {
  if (!actor?.kioskDualActor) {
    return resolveSingleCapabilities(actor ?? {});
  }
  const stationCaps = resolveSingleCapabilities(actor.kioskDualActor.station);
  const operatorCaps = resolveSingleCapabilities(actor.kioskDualActor.operator);
  return {
    isAdmin: stationCaps.isAdmin && operatorCaps.isAdmin,
    canManageSite: stationCaps.canManageSite && operatorCaps.canManageSite,
    canViewHr: stationCaps.canViewHr && operatorCaps.canViewHr,
    canManageHr: stationCaps.canManageHr && operatorCaps.canManageHr,
    canApproveHr: stationCaps.canApproveHr && operatorCaps.canApproveHr,
    canPayroll: stationCaps.canPayroll && operatorCaps.canPayroll,
    canPayTreasuryPayroll:
      stationCaps.canPayTreasuryPayroll && operatorCaps.canPayTreasuryPayroll,
    canViewTreasury: stationCaps.canViewTreasury && operatorCaps.canViewTreasury,
    canManageTreasury:
      stationCaps.canManageTreasury && operatorCaps.canManageTreasury,
    canAccessWorkshop:
      stationCaps.canAccessWorkshop && operatorCaps.canAccessWorkshop,
    canSuperviseWorkshop:
      stationCaps.canSuperviseWorkshop && operatorCaps.canSuperviseWorkshop,
    canManageWorkshop:
      stationCaps.canManageWorkshop && operatorCaps.canManageWorkshop,
    canBroadcastNotifications:
      stationCaps.canBroadcastNotifications &&
      operatorCaps.canBroadcastNotifications,
    canManageOffice: stationCaps.canManageOffice && operatorCaps.canManageOffice,
    canRegisterCorrespondence:
      stationCaps.canRegisterCorrespondence &&
      operatorCaps.canRegisterCorrespondence,
    canViewAppointments:
      stationCaps.canViewAppointments && operatorCaps.canViewAppointments,
    canManageAppointments:
      stationCaps.canManageAppointments && operatorCaps.canManageAppointments,
  };
}
