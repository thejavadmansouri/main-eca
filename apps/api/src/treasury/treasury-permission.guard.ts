import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  TREASURY_PERMISSION_KEY,
  TreasuryPermissionLevel,
} from './treasury-permission.decorator';

/** شکل کاربرِ احراز‌شده در درخواست (خروجی JwtStrategy). */
interface TreasuryActor {
  role?: string;
  permissions?: string[];
}

/**
 * گارد سطح‌دسترسی خزانه‌داری.
 *
 * `RolesGuard` فقط نقش سازمانی را می‌بیند؛ این گارد مجوز واقعی (`treasury:view` /
 * `treasury:manage`) را بررسی می‌کند تا مدیری که مجوز خزانه ندارد نتواند وجه
 * جابه‌جا کند یا وضعیت چک را تغییر دهد.
 */
@Injectable()
export class TreasuryPermissionGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level = this.reflector.getAllAndOverride<
      TreasuryPermissionLevel | undefined
    >(TREASURY_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    if (!level) return true;

    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: TreasuryActor }>();
    if (!user) throw new ForbiddenException('دسترسی غیرمجاز');

    if (user.role === 'ADMIN') return true;

    const permissions: string[] = Array.isArray(user.permissions)
      ? user.permissions
      : [];
    if (permissions.includes('*') || permissions.includes('treasury:manage')) {
      return true;
    }
    if (level === 'view' && permissions.includes('treasury:view')) return true;

    throw new ForbiddenException(
      level === 'manage'
        ? 'برای این عملیات به مجوز «مدیریت خزانه‌داری» (treasury:manage) نیاز دارید'
        : 'برای مشاهدهٔ خزانه‌داری به مجوز «مشاهدهٔ خزانه» (treasury:view) نیاز دارید',
    );
  }
}
