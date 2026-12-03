import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HR_PERMISSION_KEY, HrPermissionLevel } from './hr-permission.decorator';

/**
 * گارد سطح‌دسترسی کارگزینی.
 *
 * `RolesGuard` فقط نقش‌های سازمانی را می‌بیند؛ این گارد permissionهای واقعی
 * (`hr:view` / `hr:manage`) را بررسی می‌کند تا مدیرِ بدون مجوز HR نتواند پرونده
 * بسازد یا مدارک هویتی را بخواند.
 */
@Injectable()
export class HrPermissionGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level = this.reflector.getAllAndOverride<HrPermissionLevel | undefined>(
      HR_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!level) return true;

    const { user } = context.switchToHttp().getRequest();
    if (!user) throw new ForbiddenException('دسترسی غیرمجاز');

    if (user.role === 'ADMIN') return true;

    const permissions: string[] = Array.isArray(user.permissions) ? user.permissions : [];
    if (permissions.includes('*') || permissions.includes('hr:manage')) return true;
    if (level === 'view' && permissions.includes('hr:view')) return true;

    throw new ForbiddenException(
      level === 'manage'
        ? 'برای این عملیات به مجوز «مدیریت کارگزینی» (hr:manage) نیاز دارید'
        : 'برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ کارگزینی» (hr:view) نیاز دارید',
    );
  }
}
