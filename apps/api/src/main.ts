// باید اول همه باشد: ماژول‌های پایین‌تر هنگام import شدن به متغیرهای محیطی
// (مثل JWT_SECRET) نیاز دارند، و در CommonJS ترتیب require همان ترتیب نوشتن است.
import './load-env';

import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppExceptionFilter } from './common/filters/app-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  // سفارش‌های بزرگ کارگاهی (۴۰+ قطعه + نقشه برش قفل‌شده) و آپلود عکس تحلیل طرح بیش از سقف پیش‌فرض 100KB هستند.
  app.use(json({ limit: '25mb' }));
  app.use(urlencoded({ extended: true, limit: '25mb' }));

  // Pick-task push channel: raw `ws` sockets (lightweight, no socket.io client
  // needed on the operator phone — OkHttp speaks plain WebSocket natively).
  app.useWebSocketAdapter(new WsAdapter(app));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // هدرهای امنیتی: CSP، X-Frame-Options، nosniff، HSTS، حذف X-Powered-By و…
  // (پیش‌فرض helmet برای API کافی است — این سرور HTML به مرورگر نمی‌دهد.)
  //
  // استثنا: `crossOriginResourcePolicy: cross-origin` برای عکس‌های /storage.
  // پیش‌فرض helmet یعنی `same-origin` و مرورگر تصویرِ سایت را — با وجود پاسخ
  // ۲۰۰ — با `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` رد می‌کند.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  app.useGlobalFilters(new AppExceptionFilter());

  /*
   * CORS — به‌جای `origin: true` (هر اوریجینی).
   *
   * - درخواست بدون Origin (برنامه‌ی اندروید، curl، same-origin) مجاز است —
   *   CORS اصلاً درباره‌ی این‌ها نیست.
   * - اگر `CORS_ORIGINS` ست شده باشد فقط همان اوریجین‌ها (با کاما جدا) مجازند.
   * - اگر ست نشده باشد، پیش‌فرض امنِ نصب‌های LAN: لوپ‌بک، شبکه‌ی خصوصی
   *   (RFC1918) و وب‌ویوی Tauri. صفحه‌ی یک سایت عمومی هرگز نمی‌تواند اوریجینِ
   *   خصوصی ادعا کند، پس این پیش‌فرض به‌جای «همه‌چیز» فقط هم‌شبکه‌ای‌ها را
   *   راه می‌دهد.
   */
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const loopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const privateLan =
    /^https?:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;
  const tauri = /^(tauri:\/\/localhost|http:\/\/tauri\.localhost)$/;
  const codespaces =
    process.env.CODESPACES === 'true'
      ? /^https:\/\/[a-z0-9-]+-\d+\.app\.github\.dev$/
      : null;

  app.enableCors({
    origin: (
      origin: string | undefined,
      cb: (
        err: Error | null,
        origin?: boolean | string | RegExp | (string | RegExp)[],
      ) => void,
    ) => {
      if (!origin) return cb(null, true);
      const strict = allowedOrigins.length > 0;
      const ok = strict
        ? allowedOrigins.includes(origin)
        : loopback.test(origin) ||
          privateLan.test(origin) ||
          tauri.test(origin) ||
          (codespaces ? codespaces.test(origin) : false);
      return cb(null, ok);
    },
    credentials: true,
    // Sliding-session refresh token rides on this header; browsers can only read
    // it if it's explicitly exposed (native clients like the worker app already can).
    exposedHeaders: ['X-Refreshed-Token'],
  });

  // Bound on every interface, not just loopback: the worker phones and the
  // seller PC reach this over the warehouse LAN.
  // In read-only design preview mode, bind strictly to loopback 127.0.0.1.
  const port = Number(process.env.PORT) || 3000;
  const isPreview = process.env.KARDO_DESIGN_PREVIEW_READONLY === '1';
  const host = isPreview ? '127.0.0.1' : '0.0.0.0';

  await app.listen(port, host);
  console.log(
    isPreview
      ? `🛡️ Backend NestJS (READ-ONLY DESIGN PREVIEW) listening on ${host}:${port}`
      : `🚀 Backend NestJS listening on ${host}:${port}`,
  );
}
/*
 * بدونِ catch، شکستِ listen — پورتِ اشغال، JWT_SECRET ناقص، خطای اتصال دیتابیس —
 * پروسه را بی‌لاگ می‌کشت و در سرویس ویندوز فقط «سرور بالای نیامد» می‌ماند.
 */
bootstrap().catch((err: unknown) => {
  new Logger('Bootstrap').error(
    `سرور بالا نیامد: ${err instanceof Error ? err.message : String(err)}`,
    err instanceof Error ? err.stack : undefined,
  );
  process.exit(1);
});
