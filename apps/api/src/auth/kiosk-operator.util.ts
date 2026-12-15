import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import {
  type CapabilityActor,
  resolveEffectiveCapabilities,
} from './permissions.catalog';

export interface VerifiedKioskOperator {
  employeeId: string;
  linkedUserId: string | null;
  stationUserId: string;
  personnelCode: string;
  fullName: string;
}

/**
 * تبدیل ارقام فارسی (۰-۹) و عربی-هندی (٠-٩) به ارقام ASCII (0-9) برای ورودی پین کیوسک.
 */
export function normalizeKioskPinDigits(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value
    .trim()
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * راستی‌آزمایی امضا، نوع (`kiosk_operator`)، انقضا و تطابق ایستگاه در `X-Operator-Token`.
 * هرگونه خطا با کد ساختاریافته `INVALID_OPERATOR_TOKEN` (یا `OPERATOR_TOKEN_EXPIRED`
 * برای انقضای توکن) برگردانده می‌شود تا کلاینت نشست اصلی تبلت مشترک را خارج نکند.
 */
export function verifyKioskOperatorJwt(
  jwtService: JwtService,
  token: string,
  expectedStationUserId: string,
): VerifiedKioskOperator {
  try {
    const payload = jwtService.verify<{
      typ?: string;
      sub?: string;
      linkedUserId?: string | null;
      stationUserId?: string;
      personnelCode?: string;
      fullName?: string;
    }>(token);

    if (
      payload?.typ !== 'kiosk_operator' ||
      !payload.sub ||
      payload.stationUserId !== expectedStationUserId
    ) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'توکن اپراتور ایستگاه معتبر نیست.',
      });
    }

    return {
      employeeId: String(payload.sub),
      linkedUserId: payload.linkedUserId ?? null,
      stationUserId: String(payload.stationUserId),
      personnelCode: String(payload.personnelCode ?? ''),
      fullName: String(payload.fullName ?? ''),
    };
  } catch (err: any) {
    if (err instanceof UnauthorizedException) throw err;
    throw new UnauthorizedException({
      error: 'INVALID_OPERATOR_TOKEN',
      message: 'توکن اپراتور ایستگاه منقضی یا نامعتبر است.',
    });
  }
}

/**
 * بررسی دقیق مجازبودن هم‌زمان نقش ایستگاه و نقش اپراتور کیوسک روی `@Roles(...)`.
 *
 * هر دو نقش باید در مجموعهٔ مجاز مسیر حضور داشته باشند تا:
 * - هیچ ارتقای مجوزی از پین ۴ رقمی رخ ندهد (`STAFF` روی `MANAGER` یا `MANAGER` روی `STAFF`)؛
 * - نقش‌های ناهم‌تراز `STAFF` و `SALES` هرگز به جای هم پذیرفته نشوند (`STAFF × SALES` و `SALES × STAFF`
 *   روی مسیرهای اختصاصی کارگاه یا اختصاصی فروش هر دو ۴۰۳ می‌گیرند و فقط روی مسیرهای مشترک مجازند).
 */
export function areBothRolesAllowed(
  requiredRoles: readonly (Role | string)[],
  stationRole: Role | string | undefined,
  operatorRole: Role | string | undefined,
): boolean {
  if (!stationRole || !operatorRole) return false;
  return (
    requiredRoles.includes(stationRole) &&
    requiredRoles.includes(operatorRole)
  );
}

/**
 * اشتراک مجوزهای ساختاریافتهٔ ایستگاه و اپراتور کیوسک.
 */
export function intersectKioskPermissions(
  stationRole: Role | string | undefined,
  stationPermissions: string[] | undefined,
  operatorRole: Role | string | undefined,
  operatorPermissions: string[] | undefined,
): string[] {
  const sPerms = Array.isArray(stationPermissions) ? stationPermissions : [];
  const oPerms = Array.isArray(operatorPermissions) ? operatorPermissions : [];
  const stationWildcard = String(stationRole) === 'ADMIN' || sPerms.includes('*');
  const operatorWildcard = String(operatorRole) === 'ADMIN' || oPerms.includes('*');

  if (stationWildcard && operatorWildcard) return ['*'];
  if (stationWildcard) return [...oPerms];
  if (operatorWildcard) return [...sPerms];

  const operatorSet = new Set(oPerms);
  return sPerms.filter((p) => operatorSet.has(p));
}

/**
 * محاسبهٔ قابلیت‌های مؤثر کیوسک به‌صورت اشتراک (AND) کامل بین نشست ایستگاه و اپراتور تأییدشده.
 */
export function resolveEffectiveKioskCapabilities(
  station: CapabilityActor,
  operator: CapabilityActor,
) {
  return resolveEffectiveCapabilities({
    role: station.role,
    permissions: station.permissions,
    canManageSite: station.canManageSite,
    kioskDualActor: { station, operator },
  });
}

/**
 * تعیین نقش نمایشی محافظه‌کارانه صرفاً برای خوانایی لاگ/پاسخ (تصمیم مجوز همیشه با
 * `kioskEffectiveRoles` در `RolesGuard` و `kioskDualActor` در `resolveEffectiveCapabilities` است).
 */
export function narrowKioskRole(
  stationRole: Role | string | undefined,
  operatorRole: Role | string | undefined,
): Role {
  const sRole = (stationRole as Role) ?? Role.STAFF;
  const oRole = (operatorRole as Role) ?? Role.STAFF;
  if (sRole === oRole) return sRole;
  if (sRole === Role.SALES || oRole === Role.SALES) {
    // برای ترکیب ناهم‌تراز STAFF/SALES یا MANAGER/SALES، نقش کارگاهی اعطا نمی‌شود
    return Role.SALES;
  }
  const rank: Record<string, number> = {
    STAFF: 1,
    MANAGER: 2,
    ADMIN: 3,
  };
  return (rank[String(oRole)] ?? 1) < (rank[String(sRole)] ?? 1) ? oRole : sRole;
}
