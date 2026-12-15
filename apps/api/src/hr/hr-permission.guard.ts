import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  HR_PERMISSION_KEY,
  HrPermissionLevel,
} from './hr-permission.decorator';

/** شکل کاربرِ احراز‌شده در درخواست (خروجی JwtStrategy). */
interface HrActor {
  role?: string;
  permissions?: string[];
}

/**
 * گارد سطح‌دسترسی کارگزینی.
 *
 * `RolesGuard` فقط نقش‌های سازمانی را می‌بیند؛ این گارد permissionهای واقعی
 * (`hr:view` / `hr:manage`) را بررسی می‌کند تا مدیرِ بدون مجوز HR نتواند حقوق
 * پرسنل را بخواند/تغییر دهد یا مدارک هویتی را ببیند.
 *
 * سطح `self` فقط احراز هویت را لازم دارد؛ محدودسازی به رکورد خودِ کاربر در
 * `HrService` انجام می‌شود (مرخصی و مساعدهٔ شخصی).
 */
@Injectable()
export class HrPermissionGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level = this.reflector.getAllAndOverride<
      HrPermissionLevel | undefined
    >(HR_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    if (!level) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: HrActor }>();
    if (!user) throw new ForbiddenException('دسترسی غیرمجاز');

    if (level === 'self') return true;

    if (user.role === 'ADMIN') return true;

    const permissions: string[] = Array.isArray(user.permissions)
      ? user.permissions
      : [];
    if (permissions.includes('*') || permissions.includes('hr:manage'))
      return true;
    if (level === 'view' && permissions.includes('hr:view')) return true;
    if (level === 'approve' && permissions.includes('hr:approve')) return true;
    if (level === 'payroll' && permissions.includes('hr:payroll')) return true;
    if (
      level === 'rates_read' &&
      (permissions.includes('hr:view') || permissions.includes('hr:payroll'))
    )
      return true;

    throw new ForbiddenException(
      level === 'manage'
        ? 'برای این عملیات به مجوز «مدیریت کارگزینی» (hr:manage) نیاز دارید'
        : level === 'approve'
          ? 'برای این عملیات به مجوز «تأیید کارگزینی» (hr:approve) یا «مدیریت کارگزینی» (hr:manage) نیاز دارید'
          : level === 'payroll'
            ? 'برای دسترسی به حقوق و دستمزد به مجوز «حقوق و دستمزد» (hr:payroll) نیاز دارید'
            : 'برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ کارگزینی» (hr:view) نیاز دارید',
    );
  }
}
