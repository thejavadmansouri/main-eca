import { SetMetadata } from '@nestjs/common';

export const TREASURY_PERMISSION_KEY = 'treasury-permission';

/**
 * سطح دسترسی خزانه‌داری:
 *
 *   • `view`   — دیدن حساب‌ها، چک‌ها، تراکنش‌ها و گزارش‌ها؛ نیازمند `treasury:view`.
 *   • `manage` — هر عملیات مالی (ساخت حساب، ثبت/وصول/برگشت چک، انتقال وجه)؛
 *                نیازمند `treasury:manage`.
 *
 * نقش ADMIN همیشه عبور می‌کند؛ بقیه با permissionهای واقعی کاربر.
 */
export type TreasuryPermissionLevel = 'view' | 'manage';

export const TreasuryPermission = (level: TreasuryPermissionLevel) =>
  SetMetadata(TREASURY_PERMISSION_KEY, level);
