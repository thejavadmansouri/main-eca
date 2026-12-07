import { Injectable, Logger } from '@nestjs/common';
import { readSmsSecret } from './sms-secret';
import { PrismaService } from '../prisma/prisma.service';

/**
 * فرستنده‌ی پیامک.
 *
 * تنظیمات را **اول از دیتابیس** (`SmsConfig`) می‌خواند و اگر خالی بود به
 * متغیرهای محیطی برمی‌گردد. این‌طوری مدیر از پنل تنظیم می‌کند و نیازی به
 * ویرایش .env نیست.
 *
 * ⚠️ حالت `console` فقط برای توسعه است. `storefront-auth.service` اجازه نمی‌دهد
 * سرور با این حالت روی اینترنت بالا بیاید.
 */
export interface SmsResult {
  ok: boolean;
  provider: string;
  detail?: string;
  /** شناسه‌ی پیام نزد پنل — برای پیگیریِ بعدیِ وضعیت. */
  providerId?: string;
}

/**
 * نتیجهٔ استعلام وضعیت تحویل از پنل پیامک.
 *
 * `DELIVERED` فقط وقتی برمی‌گردد که خودِ سرویس شواهد تحویل داده باشد؛ «پذیرش»
 * یا «ارسال به مخابرات» هنوز تحویل نیست و `SENT` می‌ماند.
 */
export type SmsDeliveryReceiptStatus = 'DELIVERED' | 'SENT' | 'FAILED' | 'UNKNOWN';

export interface SmsDeliveryReceipt {
  status: SmsDeliveryReceiptStatus;
  provider?: string;
  deliveredAt?: Date | null;
  detail?: string;
}

/** تنظیمات خوانده‌شده از دیتابیس یا env — یک‌بار خوانده و ۶۰ ثانیه کش می‌شود. */
interface ResolvedConfig {
  provider: string;
  apiKey: string;
  sender: string;
  otpTemplate: string;
  isActive: boolean;
}

@Injectable()
export class SmsSender {
  private readonly log = new Logger('SmsSender');

  /** کشِ ساده با TTL — هر ۶۰ ثانیه از دیتابیس می‌خواند. */
  private cachedConfig: ResolvedConfig | null = null;
  private cachedAt = 0;
  private static readonly CACHE_TTL = 60_000;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * تنظیمات فعال: اول DB، بعد env.
   *
   * چرا کش: هر پیامک (و هر OTP) اینجا را صدا می‌زند. بدون کش، هر ارسال یک
   * کوئری اضافه دارد. ۶۰ ثانیه TTL یعنی تغییر تنظیمات حداکثر یک دقیقه بعد
   * اعمال می‌شود — برای تنظیماتی که هر چند ماه یک بار عوض می‌شوند بیش از حد
   * کافی است.
   */
  async resolveConfig(): Promise<ResolvedConfig> {
    const now = Date.now();
    if (this.cachedConfig && now - this.cachedAt < SmsSender.CACHE_TTL) {
      return this.cachedConfig;
    }

    const dbConfig = await this.prisma.smsConfig
      .findFirst({ orderBy: { updatedAt: 'desc' } })
      .catch(() => null);

    let apiKey = '';
    try {
      apiKey = (dbConfig?.apiKey ? readSmsSecret(dbConfig.apiKey) : process.env.KAVENEGAR_API_KEY ?? '').trim();
    } catch {
      this.log.error('خواندن کلید رمزنگاری‌شده پیامک ممکن نشد');
    }

    const config: ResolvedConfig = {
      provider: (
        dbConfig?.provider ||
        process.env.SMS_PROVIDER ||
        'console'
      )
        .trim()
        .toLowerCase(),
      apiKey,
      sender: (dbConfig?.sender ?? process.env.KAVENEGAR_SENDER ?? '').trim(),
      otpTemplate: (
        dbConfig?.otpTemplate ??
        process.env.KAVENEGAR_OTP_TEMPLATE ??
        ''
      ).trim(),
      isActive: dbConfig ? dbConfig.isActive : !!process.env.KAVENEGAR_API_KEY,
    };

    this.cachedConfig = config;
    this.cachedAt = now;
    return config;
  }

  /** کش را باطل می‌کند — بعد از ذخیره‌ی تنظیمات صدا زده می‌شود. */
  invalidateCache() {
    this.cachedConfig = null;
    this.cachedAt = 0;
  }

  get isReal(): boolean {
    // اگر کش خالی است (هنوز خوانده نشده)، از env می‌خواند.
    if (this.cachedConfig) {
      return (
        this.cachedConfig.isActive &&
        this.cachedConfig.provider !== 'console'
      );
    }
    return (process.env.SMS_PROVIDER ?? 'console').trim().toLowerCase() !== 'console';
  }

  async hasLiveProvider(): Promise<boolean> {
    const cfg = await this.resolveConfig();
    return cfg.isActive && cfg.provider === 'kavenegar' && !!cfg.apiKey;
  }

  async sendOtp(phone: string, code: string, requireLive = false): Promise<SmsResult> {
    const text = `کد ورود شما: ${code}`;
    const cfg = await this.resolveConfig();

    if (requireLive && (!cfg.isActive || cfg.provider !== 'kavenegar' || !cfg.apiKey)) {
      return { ok: false, provider: cfg.provider, detail: 'NO_LIVE_PROVIDER' };
    }
    if (!cfg.isActive || cfg.provider === 'console') {
      this.log.warn(`[SMS-CONSOLE] ${phone} → ${text}`);
      return { ok: true, provider: 'console' };
    }

    if (cfg.provider === 'kavenegar') {
      return this.sendKavenegar(cfg, phone, code, text);
    }

    this.log.error(`سرویس پیامکِ ناشناخته: ${cfg.provider}`);
    return { ok: false, provider: cfg.provider, detail: 'UNKNOWN_PROVIDER' };
  }

  /**
   * پیامکِ متنِ آزاد — برای اطلاع‌رسانی به مشتری.
   */
  async sendText(phone: string, text: string): Promise<SmsResult> {
    const cfg = await this.resolveConfig();

    if (!cfg.isActive || cfg.provider === 'console') {
      this.log.warn(`[SMS-CONSOLE] ${phone} → ${text}`);
      return { ok: true, provider: 'console' };
    }

    if (cfg.provider !== 'kavenegar') {
      this.log.error(`سرویس پیامکِ ناشناخته: ${cfg.provider}`);
      return { ok: false, provider: cfg.provider, detail: 'UNKNOWN_PROVIDER' };
    }

    if (!cfg.apiKey) {
      this.log.error('KAVENEGAR_API_KEY تنظیم نشده — پیامک ارسال نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NO_API_KEY' };
    }

    const url =
      `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/send.json` +
      `?receptor=${encodeURIComponent(phone)}` +
      `&message=${encodeURIComponent(text)}` +
      (cfg.sender
        ? `&sender=${encodeURIComponent(cfg.sender)}`
        : '');

    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      const status = body?.return?.status;
      const messageId = body?.entries?.[0]?.messageid;

      if (res.ok && status === 200) {
        return {
          ok: true,
          provider: 'kavenegar',
          providerId: messageId != null ? String(messageId) : undefined,
        };
      }

      return {
        ok: false,
        provider: 'kavenegar',
        detail:
          `${Number.isInteger(status) ? status : res.status}`.trim(),
      };
    } catch {
      this.log.error('ارتباط با سرویس پیامک برقرار نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NETWORK' };
    }
  }

  /**
   * استعلام وضعیت تحویل یک پیامِ پذیرفته‌شده از پنل.
   *
   * این متد فقط **می‌خواند** و هیچ پیامی نمی‌فرستد. در حالت console یا وقتی
   * تنظیمات فعال نیست، بدون هیچ درخواست شبکه‌ای `UNKNOWN` برمی‌گرداند تا
   * آزمون‌ها و محیط توسعه هرگز به سرویس بیرونی دست نزنند.
   */
  async getDeliveryReceipt(providerId: string): Promise<SmsDeliveryReceipt> {
    const id = (providerId ?? '').trim();
    if (!id) {
      return { status: 'UNKNOWN', detail: 'NO_PROVIDER_ID' };
    }

    const cfg = await this.resolveConfig();
    if (!cfg.isActive || cfg.provider === 'console') {
      return { status: 'UNKNOWN', provider: cfg.provider, detail: 'CONSOLE' };
    }
    if (cfg.provider !== 'kavenegar') {
      return {
        status: 'UNKNOWN',
        provider: cfg.provider,
        detail: 'UNKNOWN_PROVIDER',
      };
    }
    if (!cfg.apiKey) {
      return {
        status: 'UNKNOWN',
        provider: cfg.provider,
        detail: 'NO_API_KEY',
      };
    }

    const url =
      `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/status.json` +
      `?messageid=${encodeURIComponent(id)}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
      });
      const body: any = await res.json().catch(() => null);
      const entry = body?.entries?.[0];
      if (!res.ok || !entry || body?.return?.status !== 200) {
        return {
          status: 'UNKNOWN',
          provider: 'kavenegar',
          detail: `${Number.isInteger(body?.return?.status) ? body.return.status : res.status}`.trim(),
        };
      }

      return normalizeKavenegarReceipt(entry as KavenegarReceiptEntry);
    } catch {
      this.log.error('ارتباط با سرویس استعلام پیامک برقرار نشد');
      return { status: 'UNKNOWN', provider: 'kavenegar', detail: 'NETWORK' };
    }
  }

  /**
   * کاوه‌نگار — مسیر «لوکاپ» (قالب تأییدشده)، نه ارسال متن آزاد.
   */
  private async sendKavenegar(
    cfg: ResolvedConfig,
    phone: string,
    code: string,
    fallbackText: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey) {
      this.log.error('KAVENEGAR_API_KEY تنظیم نشده — پیامک ارسال نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NO_API_KEY' };
    }

    const url = cfg.otpTemplate
      ? `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/verify/lookup.json` +
        `?receptor=${encodeURIComponent(phone)}` +
        `&token=${encodeURIComponent(code)}` +
        `&template=${encodeURIComponent(cfg.otpTemplate)}`
      : `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/send.json` +
        `?receptor=${encodeURIComponent(phone)}` +
        `&message=${encodeURIComponent(fallbackText)}` +
        (cfg.sender
          ? `&sender=${encodeURIComponent(cfg.sender)}`
          : '');

    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(8_000),
      });
      const body: any = await res.json().catch(() => null);
      const status = body?.return?.status;

      if (res.ok && status === 200) {
        return { ok: true, provider: 'kavenegar' };
      }

      this.log.error(
        `کاوه‌نگار پیامک را نپذیرفت: status=${Number.isInteger(status) ? status : res.status}`,
      );
      return {
        ok: false,
        provider: 'kavenegar',
        detail: String(Number.isInteger(status) ? status : res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس پیامک برقرار نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NETWORK' };
    }
  }
}

/**
 * تبدیل پاسخِ وضعیت کاوه‌نگار به وضعیتِ یکنواخت.
 *
 * فقط متنِ وضعیت ملاک است، نه شماره‌های داخلی که بین نسخه‌های API جابه‌جا
 * می‌شوند. عبارتِ «رسیده به مخابرات» عمداً تحویل حساب نمی‌شود.
 */
interface KavenegarReceiptEntry {
  statustext?: string;
  statusText?: string;
  date?: string | number;
  deliverydate?: string | number;
  delivereddate?: string | number;
}

function normalizeKavenegarReceipt(
  entry: KavenegarReceiptEntry,
): SmsDeliveryReceipt {
  const text = String(entry?.statustext ?? entry?.statusText ?? '').trim();
  const normalized = text.toLowerCase();

  let status: SmsDeliveryReceiptStatus = 'SENT';
  if (/(به\s*گوشی\s*رسید|تحویل|delivered|delivery)/i.test(normalized)) {
    status = 'DELIVERED';
  } else if (
    /(خطا|ناموفق|عدم|نامعتبر|مسدود|failed|failure|error|blocked)/i.test(
      normalized,
    )
  ) {
    status = 'FAILED';
  }

  let deliveredAt: Date | null = null;
  if (status === 'DELIVERED') {
    const unix = Number(
      entry?.date ?? entry?.deliverydate ?? entry?.delivereddate,
    );
    deliveredAt =
      Number.isFinite(unix) && unix > 0 ? new Date(unix * 1000) : new Date();
  }

  return {
    status,
    provider: 'kavenegar',
    deliveredAt,
    detail: undefined,
  };
}
