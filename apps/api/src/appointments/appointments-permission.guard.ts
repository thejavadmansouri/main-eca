import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  APPOINTMENTS_PERMISSION_KEY,
  AppointmentsPermissionLevel,
} from './appointments-permission.decorator';

/**
 * گارد سطح‌دسترسی تقویم.
 *
 * کارمند برنامهٔ مجازِ خودش یا تیمش را می‌بیند؛ مدیر دامنهٔ دید و امکان دعوت را
 * تعیین می‌کند. `appointments:view` فقط خواندن، `appointments:manage` ساخت و
 * ویرایش. نقش ADMIN بدون permission هم عبور می‌کند.
 */
@Injectable()
export class AppointmentsPermissionGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level = this.reflector.getAllAndOverride<
      AppointmentsPermissionLevel | undefined
    >(APPOINTMENTS_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    if (!level) return true;

    const { user } = context.switchToHttp().getRequest();
    if (!user) throw new ForbiddenException('دسترسی غیرمجاز');

    if (user.role === 'ADMIN') return true;

    const permissions: string[] = Array.isArray(user.permissions)
      ? user.permissions
      : [];
    if (permissions.includes('*') || permissions.includes('appointments:manage')) {
      return true;
    }
    if (level === 'view' && permissions.includes('appointments:view')) {
      return true;
    }

    throw new ForbiddenException(
      level === 'manage'
        ? 'برای این عملیات به مجوز «مدیریت تقویم و قرارها» (appointments:manage) نیاز دارید'
        : 'برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ تقویم و قرارها» (appointments:view) نیاز دارید',
    );
  }
}
