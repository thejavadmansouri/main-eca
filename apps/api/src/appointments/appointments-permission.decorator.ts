import { SetMetadata } from '@nestjs/common';

export const APPOINTMENTS_PERMISSION_KEY = 'appointments-permission';

export type AppointmentsPermissionLevel = 'view' | 'manage';

/**
 * سطح دسترسی مورد نیاز برای مسیرهای تقویم و قرارها.
 * نقش ADMIN همیشه عبور می‌کند؛ بقیه با permissionهای `appointments:view` /
 * `appointments:manage`.
 */
export const AppointmentsPermission = (level: AppointmentsPermissionLevel) =>
  SetMetadata(APPOINTMENTS_PERMISSION_KEY, level);
