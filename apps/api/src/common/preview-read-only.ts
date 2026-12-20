import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * حالت پیش‌نمایشِ فقط‌خواندنی (پیش‌فرض خاموش).
 *
 * فقط وقتی `KARDO_DESIGN_PREVIEW_READONLY === '1'` باشد فعال می‌شود و هیچ اثری
 * روی اجرای عادی سرویس توسعه یا تولید ندارد.
 */
export function isPreviewReadOnly(): boolean {
  return process.env.KARDO_DESIGN_PREVIEW_READONLY === '1';
}

/**
 * نشست‌های موقتِ پیش‌نمایش در حافظه تا ورود و خروجِ واقعیِ کاربر در پیش‌نمایش
 * بدون نوشتن `activeSessionId` روی دیتابیس و بدون بیرون‌انداختنِ نشست‌های واقعی
 * کاربر انجام شود.
 */
const previewSessions = new Map<string, string>();

export function setPreviewSession(userId: string, sid: string): void {
  previewSessions.set(userId, sid);
}

export function getPreviewSession(userId: string): string | undefined {
  return previewSessions.get(userId);
}

export function clearPreviewSession(userId: string): void {
  previewSessions.delete(userId);
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_PREVIEW_POST_PATHS = new Set(['/auth/login', '/auth/logout']);

/**
 * گارد سراسری پیش‌نمایشِ فقط‌خواندنی:
 * هر درخواست تغییردهنده (POST/PUT/PATCH/DELETE به‌جز `/auth/login` و `/auth/logout`
 * که در این حالت هیچ نوشتنی در دیتابیس ندارند) را پیش از کنترلرها مسدود می‌کند.
 */
@Injectable()
export class PreviewReadOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (!isPreviewReadOnly()) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{
      method?: string;
      path?: string;
      url?: string;
    }>();

    const method = (req?.method ?? 'GET').toUpperCase();
    if (READ_METHODS.has(method)) {
      return true;
    }

    const rawPath = (req?.path || req?.url || '').split('?')[0];
    const normalizedPath =
      rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;

    if (method === 'POST' && ALLOWED_PREVIEW_POST_PATHS.has(normalizedPath)) {
      return true;
    }

    throw new ForbiddenException({
      code: 'PREVIEW_READ_ONLY',
      error: 'PREVIEW_READ_ONLY',
      message:
        'در حالت پیش‌نمایش فقط‌خواندنی، ثبت یا تغییر اطلاعات برای حفاظت از داده‌ها مسدود شده است.',
    });
  }
}
