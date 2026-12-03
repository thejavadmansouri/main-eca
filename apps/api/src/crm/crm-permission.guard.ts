import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CRM_PERMISSION_KEY,
  CrmPermissionLevel,
} from './crm-permission.decorator';

/** شکل کاربرِ احراز‌شده در درخواست (خروجی JwtStrategy). */
interface CrmActor {
  role?: string;
  permissions?: string[];
}

/**
 * گارد سطح‌دسترسی CRM.
 *
 * سیاست عمداً «سازگار با گذشته» است تا هیچ کاربر فعلی پشت در نماند:
 *
 *   • ADMIN همیشه عبور می‌کند.
 *   • MANAGER و SALES طبق نقش سازمانی خود دسترسی دارند (همان رفتار قبلی).
 *   • STAFF فقط با مجوز صریح `crm:view` / `crm:manage` وارد می‌شود؛ چون در
 *     منوی سازمانی هم CRM برای STAFF نمایش داده نمی‌شود.
 *   • هر کاربری با `*` یا `crm:manage` همهٔ سطوح را دارد.
 */
@Injectable()
export class CrmPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const level = this.reflector.getAllAndOverride<
      CrmPermissionLevel | undefined
    >(CRM_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    if (!level) return true;

    const request = context.switchToHttp().getRequest<{ user?: CrmActor }>();
    const user = request.user;
    if (!user) throw new ForbiddenException('دسترسی غیرمجاز');

    if (user.role === 'ADMIN') return true;

    const permissions = Array.isArray(user.permissions) ? user.permissions : [];

    if (permissions.includes('*') || permissions.includes('crm:manage')) {
      return true;
    }

    if (level === 'view') {
      if (
        permissions.includes('crm:view') ||
        user.role === 'MANAGER' ||
        user.role === 'SALES'
      ) {
        return true;
      }
    }

    if (
      level === 'manage' &&
      (user.role === 'MANAGER' || user.role === 'SALES')
    ) {
      return true;
    }

    throw new ForbiddenException(
      level === 'manage'
        ? 'برای این عملیات به مجوز «مدیریت CRM» (crm:manage) نیاز دارید'
        : 'برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ CRM» (crm:view) نیاز دارید',
    );
  }
}
