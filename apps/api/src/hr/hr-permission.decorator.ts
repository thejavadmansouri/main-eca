import { SetMetadata } from '@nestjs/common';

export const HR_PERMISSION_KEY = 'hr-permission';

/**
 * سطح دسترسی کارگزینی مورد نیاز برای یک مسیر:
 *
 *   • `view`   — خواندن پرونده، احکام، حقوق و آمار؛ نیازمند `hr:view`.
 *   • `manage` — هر عملیات نوشتن (پرسنل، حکم، فیش، تأیید مرخصی/مساعده)؛ نیازمند `hr:manage`.
 *   • `self`   — سلف‌سرویس پرسنل (مرخصی و مساعدهٔ خودِ کاربر)؛ فقط نقش‌های مجاز
 *                در `@Roles` و مالکیت رکورد در سرویس بررسی می‌شود.
 *
 * نقش ADMIN همیشه عبور می‌کند؛ بقیه با permissionهای `hr:view` / `hr:manage`.
 */
export type HrPermissionLevel = 'view' | 'manage' | 'self';

export const HrPermission = (level: HrPermissionLevel) =>
  SetMetadata(HR_PERMISSION_KEY, level);
