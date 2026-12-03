import { SetMetadata } from '@nestjs/common';

export const CRM_PERMISSION_KEY = 'crm_permission';

export type CrmPermissionLevel = 'view' | 'manage';

/**
 * سطح دسترسی لازم برای مسیرهای CRM.
 *
 * `view` = دیدن پایپ‌لاین و تیکت‌ها، `manage` = ساخت/ویرایش/بایگانی/پاسخ.
 */
export const CrmPermission = (level: CrmPermissionLevel) =>
  SetMetadata(CRM_PERMISSION_KEY, level);
