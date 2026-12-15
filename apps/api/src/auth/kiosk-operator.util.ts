import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';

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
 * هرگونه خطا با کد ساختاریافته `INVALID_OPERATOR_TOKEN` برگردانده می‌شود تا کلاینت
 * فقط توکن اپراتور کیوسک را پاک کند و نشست اصلی تبلت مشترک را خارج نکند.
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
  } catch (err) {
    if (err instanceof UnauthorizedException) throw err;
    throw new UnauthorizedException({
      error: 'INVALID_OPERATOR_TOKEN',
      message: 'توکن اپراتور ایستگاه منقضی یا نامعتبر است.',
    });
  }
}

const ROLE_RANK: Record<string, number> = {
  STAFF: 1,
  SALES: 1,
  MANAGER: 2,
  ADMIN: 3,
};

/**
 * جلوگیری از ارتقای مجوز در هر دو جهت:
 * نقش مؤثر اپراتور کیوسک هرگز از نقش نشست ایستگاه بالاتر نمی‌رود
 * و اگر اپراتور نقش پایین‌تری دارد، به همان نقش پایین‌تر محدود می‌شود.
 */
export function narrowKioskRole(
  stationRole: Role | string | undefined,
  operatorRole: Role | string | undefined,
): Role {
  const sRole = (stationRole as Role) ?? Role.STAFF;
  const oRole = (operatorRole as Role) ?? Role.STAFF;
  const sRank = ROLE_RANK[String(sRole)] ?? 1;
  const oRank = ROLE_RANK[String(oRole)] ?? 1;
  if (oRank < sRank) {
    return oRole;
  }
  return sRole;
}

/**
 * اشتراک مجوزهای ایستگاه و اپراتور کیوسک برای منع هرگونه ارتقای دسترسی با پین ۴ رقمی.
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
