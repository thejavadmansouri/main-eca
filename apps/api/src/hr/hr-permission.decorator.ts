import { SetMetadata } from '@nestjs/common';

export const HR_PERMISSION_KEY = 'hr-permission';

/**
 * سطح دسترسی کارگزینی مورد نیاز برای یک مسیر:
 *
 *   • `view`    — خواندن پرونده، احکام و آمار؛ نیازمند `hr:view`.
 *   • `manage`  — عملیات نوشتن کارگزینی (پرسنل، حکم، تأیید مرخصی/مساعده)؛ نیازمند `hr:manage`.
 *   • `payroll` — دوره، فیش حقوقی، تنظیمات حقوق، دیسکت بیمه و پایا؛ نیازمند `hr:payroll` یا `hr:manage`.
 *   • `self`    — سلف‌سرویس پرسنل (مرخصی و مساعدهٔ خودِ کاربر)؛ فقط نقش‌های مجاز
 *                 در `@Roles` و مالکیت رکورد در سرویس بررسی می‌شود.
 *
 * نقش ADMIN همیشه عبور می‌کند؛ بقیه با permissionهای `hr:view` / `hr:manage` / `hr:payroll`.
 */
export type HrPermissionLevel = 'view' | 'approve' | 'manage' | 'payroll' | 'rates_read' | 'self';

export const HrPermission = (level: HrPermissionLevel) =>
  SetMetadata(HR_PERMISSION_KEY, level);
