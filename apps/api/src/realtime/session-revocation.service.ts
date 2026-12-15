import { Injectable, Logger } from '@nestjs/common';

export type UserRevocationListener = (
  userId: string,
  options?: { exceptSessionId?: string | null; reason?: string },
) => void;

/**
 * رجیستری سبک و سراسری برای قطع فوری اتصالات WebSocket هنگام خروج، غیرفعال‌سازی
 * کاربر یا جایگزینی نشست (single-device seat).
 *
 * بدون وابستگی متقابل بین AuthModule / UsersModule و WorkTasksModule (که فقط
 * در APP_ROLE=warehouse لود می‌شود). هر گیت‌وی در زمان ساخت خودش را ثبت می‌کند.
 */
@Injectable()
export class SessionRevocationRegistry {
  private readonly logger = new Logger(SessionRevocationRegistry.name);
  private readonly listeners = new Set<UserRevocationListener>();

  register(listener: UserRevocationListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  revokeUser(
    userId: string,
    options?: { exceptSessionId?: string | null; reason?: string },
  ) {
    if (!userId) return;
    for (const listener of this.listeners) {
      try {
        listener(userId, options);
      } catch (err) {
        this.logger.warn(
          `session revocation listener failed: ${(err as Error).message}`,
        );
      }
    }
  }
}
