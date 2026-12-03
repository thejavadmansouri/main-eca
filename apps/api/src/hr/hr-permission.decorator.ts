import { SetMetadata } from '@nestjs/common';

export const HR_PERMISSION_KEY = 'hr-permission';

export type HrPermissionLevel = 'view' | 'manage';

/**
 * سطح دسترسی کارگزینی مورد نیاز برای یک مسیر.
 * نقش ADMIN همیشه عبور می‌کند؛ بقیه با permissionهای `hr:view` / `hr:manage`.
 */
export const HrPermission = (level: HrPermissionLevel) =>
  SetMetadata(HR_PERMISSION_KEY, level);
