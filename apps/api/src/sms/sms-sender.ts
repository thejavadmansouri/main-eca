import { Injectable, Logger } from '@nestjs/common';
import { readSmsSecret } from './sms-secret';
import { PrismaService } from '../prisma/prisma.service';

export interface SmsResult {
  ok: boolean;
  provider: string;
  detail?: string;
  providerId?: string;
}

export type SmsDeliveryReceiptStatus = 'DELIVERED' | 'SENT' | 'FAILED' | 'UNKNOWN';

export interface SmsDeliveryReceipt {
  status: SmsDeliveryReceiptStatus;
  provider?: string;
  deliveredAt?: Date | null;
  detail?: string;
}

export interface ResolvedConfig {
  provider: string;
  apiKey: string;
  apiUrl: string;
  username: string;
  password: string;
  patternCode: string;
  extraConfig: Record<string, unknown> | null;
  sender: string;
  otpTemplate: string;
  dailyCap: number;
  isActive: boolean;
}

@Injectable()
export class SmsSender {
  private readonly log = new Logger('SmsSender');

  private cachedConfig: ResolvedConfig | null = null;
  private cachedAt = 0;
  private static readonly CACHE_TTL = 60_000;

  constructor(private readonly prisma: PrismaService) {}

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
      apiKey = (
        dbConfig?.apiKey
          ? readSmsSecret(dbConfig.apiKey)
          : process.env.KAVENEGAR_API_KEY ?? ''
      ).trim();
    } catch {
      this.log.error('خواندن کلید رمزنگاری‌شده پیامک ممکن نشد');
    }

    let password = '';
    try {
      password = dbConfig?.passwordEncrypted
        ? readSmsSecret(dbConfig.passwordEncrypted).trim()
        : '';
    } catch {
      this.log.error('خواندن رمز عبور رمزنگاری‌شده پیامک ممکن نشد');
    }

    const rawProvider = (
      dbConfig?.provider ||
      process.env.SMS_PROVIDER ||
      'console'
    )
      .trim()
      .toLowerCase();
    const provider = rawProvider === 'smsir' ? 'sms_ir' : rawProvider;

    const envCap = Number(process.env.SMS_DAILY_CAP ?? 200);
    const config: ResolvedConfig = {
      provider,
      apiKey,
      apiUrl: (dbConfig?.apiUrl ?? '').trim(),
      username: (dbConfig?.username ?? '').trim(),
      password,
      patternCode: (dbConfig?.patternCode ?? '').trim(),
      extraConfig:
        (dbConfig?.extraConfig as Record<string, unknown> | null) ?? null,
      sender: (dbConfig?.sender ?? process.env.KAVENEGAR_SENDER ?? '').trim(),
      otpTemplate: (
        dbConfig?.otpTemplate ??
        process.env.KAVENEGAR_OTP_TEMPLATE ??
        ''
      ).trim(),
      dailyCap:
        typeof dbConfig?.dailyCap === 'number'
          ? dbConfig.dailyCap
          : Number.isFinite(envCap)
            ? envCap
            : 200,
      isActive: dbConfig ? dbConfig.isActive : !!process.env.KAVENEGAR_API_KEY,
    };

    this.cachedConfig = config;
    this.cachedAt = now;
    return config;
  }

  invalidateCache() {
    this.cachedConfig = null;
    this.cachedAt = 0;
  }

  get isReal(): boolean {
    if (this.cachedConfig) {
      return (
        this.cachedConfig.isActive &&
        this.cachedConfig.provider !== 'console'
      );
    }
    return (
      (process.env.SMS_PROVIDER ?? 'console').trim().toLowerCase() !== 'console'
    );
  }

  private hasCredentials(cfg: ResolvedConfig): boolean {
    switch (cfg.provider) {
      case 'kavenegar':
      case 'sms_ir':
      case 'payamresan':
        return !!cfg.apiKey;
      case 'melipayamak':
      case 'farazsms':
        return !!cfg.apiKey || (!!cfg.username && !!cfg.password);
      case 'generic_http':
        return !!cfg.apiUrl;
      default:
        return false;
    }
  }

  async hasLiveProvider(): Promise<boolean> {
    const cfg = await this.resolveConfig();
    return cfg.isActive && cfg.provider !== 'console' && this.hasCredentials(cfg);
  }

  async sendOtp(
    phone: string,
    code: string,
    requireLive = false,
  ): Promise<SmsResult> {
    const text = `کد ورود شما: ${code}`;
    const cfg = await this.resolveConfig();

    if (
      requireLive &&
      (!cfg.isActive || cfg.provider === 'console' || !this.hasCredentials(cfg))
    ) {
      return { ok: false, provider: cfg.provider, detail: 'NO_LIVE_PROVIDER' };
    }
    if (!cfg.isActive || cfg.provider === 'console') {
      this.log.warn(`[SMS-CONSOLE] ${phone} → ${text}`);
      return { ok: true, provider: 'console' };
    }

    return this.dispatchProvider(cfg, phone, text, code);
  }

  async sendText(
    phone: string,
    text: string,
    requireLive = true,
  ): Promise<SmsResult> {
    const cfg = await this.resolveConfig();

    if (
      requireLive &&
      (!cfg.isActive || cfg.provider === 'console' || !this.hasCredentials(cfg))
    ) {
      this.log.warn(`[SMS-UNCONFIGURED] پیامک به ${phone} ارسال نشد (درگاه فعال نیست).`);
      return {
        ok: false,
        provider: cfg.provider || 'console',
        detail: 'درگاه پیامک فعال یا پیکربندی نشده است',
      };
    }

    if (!cfg.isActive || cfg.provider === 'console') {
      this.log.warn(`[SMS-CONSOLE] ${phone} → ${text}`);
      return { ok: true, provider: 'console' };
    }

    return this.dispatchProvider(cfg, phone, text);
  }

  private async dispatchProvider(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
    otpCode?: string,
  ): Promise<SmsResult> {
    switch (cfg.provider) {
      case 'kavenegar':
        return otpCode
          ? this.sendKavenegarOtp(cfg, phone, otpCode, text)
          : this.sendKavenegarText(cfg, phone, text);
      case 'sms_ir':
        return this.sendSmsIr(cfg, phone, text, otpCode);
      case 'melipayamak':
        return this.sendMelipayamak(cfg, phone, text, otpCode);
      case 'farazsms':
        return this.sendFarazSms(cfg, phone, text, otpCode);
      case 'payamresan':
        return this.sendPayamresan(cfg, phone, text);
      case 'generic_http':
        return this.sendGenericHttp(cfg, phone, text, otpCode);
      default:
        this.log.error(`سرویس پیامکِ ناشناخته: ${cfg.provider}`);
        return { ok: false, provider: cfg.provider, detail: 'UNKNOWN_PROVIDER' };
    }
  }

  private async sendKavenegarText(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey) {
      return { ok: false, provider: 'kavenegar', detail: 'NO_API_KEY' };
    }
    const url =
      `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/send.json` +
      `?receptor=${encodeURIComponent(phone)}` +
      `&message=${encodeURIComponent(text)}` +
      (cfg.sender ? `&sender=${encodeURIComponent(cfg.sender)}` : '');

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
        detail: `${Number.isInteger(status) ? status : res.status}`.trim(),
      };
    } catch {
      this.log.error('ارتباط با سرویس کاوه‌نگار برقرار نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NETWORK' };
    }
  }

  private async sendKavenegarOtp(
    cfg: ResolvedConfig,
    phone: string,
    code: string,
    fallbackText: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey) {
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
        (cfg.sender ? `&sender=${encodeURIComponent(cfg.sender)}` : '');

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
      return {
        ok: false,
        provider: 'kavenegar',
        detail: String(Number.isInteger(status) ? status : res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس کاوه‌نگار برقرار نشد');
      return { ok: false, provider: 'kavenegar', detail: 'NETWORK' };
    }
  }

  private async sendSmsIr(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
    otpCode?: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey) {
      return { ok: false, provider: 'sms_ir', detail: 'NO_API_KEY' };
    }
    const base = cfg.apiUrl || 'https://api.sms.ir';
    const templateId = Number(cfg.patternCode || cfg.otpTemplate);
    const isVerify = !!otpCode && Number.isInteger(templateId) && templateId > 0;
    const url = isVerify
      ? `${base.replace(/\/+$/, '')}/v1/send/verify`
      : `${base.replace(/\/+$/, '')}/v1/send/bulk`;
    const payload = isVerify
      ? {
          mobile: phone,
          templateId,
          parameters: [{ name: 'Code', value: otpCode }],
        }
      : {
          lineNumber: cfg.sender ? Number(cfg.sender) || cfg.sender : undefined,
          messageText: text,
          mobiles: [phone],
        };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-api-key': cfg.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && (body?.status === 1 || body?.data)) {
        const id = body?.data?.messageId ?? body?.data?.packId;
        return {
          ok: true,
          provider: 'sms_ir',
          providerId: id != null ? String(id) : undefined,
        };
      }
      return {
        ok: false,
        provider: 'sms_ir',
        detail: String(body?.message || res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس SMS.ir برقرار نشد');
      return { ok: false, provider: 'sms_ir', detail: 'NETWORK' };
    }
  }

  private async sendMelipayamak(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
    otpCode?: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey && !(cfg.username && cfg.password)) {
      return { ok: false, provider: 'melipayamak', detail: 'NO_CREDENTIALS' };
    }
    const base = cfg.apiUrl || 'https://rest.payamak-panel.com/api/SendSMS';
    const cleanBase = base.replace(/\/+$/, '');
    const pattern = cfg.patternCode || cfg.otpTemplate;
    const usePattern = !!otpCode && !!pattern && /^\d+$/.test(pattern);
    const url = usePattern
      ? `${cleanBase}/BaseServiceNumber`
      : `${cleanBase}/SendSMS`;
    const payload = usePattern
      ? {
          username: cfg.username || undefined,
          password: cfg.password || undefined,
          text: otpCode,
          to: phone,
          bodyId: Number(pattern),
        }
      : {
          username: cfg.username || undefined,
          password: cfg.password || undefined,
          to: phone,
          from: cfg.sender,
          text,
          isFlash: false,
        };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && (body?.RetStatus === 1 || body?.StrRetStatus === 'Ok')) {
        return {
          ok: true,
          provider: 'melipayamak',
          providerId: body?.Value != null ? String(body.Value) : undefined,
        };
      }
      return {
        ok: false,
        provider: 'melipayamak',
        detail: String(body?.StrRetStatus || body?.RetStatus || res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس ملی‌پیامک برقرار نشد');
      return { ok: false, provider: 'melipayamak', detail: 'NETWORK' };
    }
  }

  private async sendFarazSms(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
    otpCode?: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey && !(cfg.username && cfg.password)) {
      return { ok: false, provider: 'farazsms', detail: 'NO_CREDENTIALS' };
    }
    const base = cfg.apiUrl || 'https://api2.ippanel.com/api/v1';
    const cleanBase = base.replace(/\/+$/, '');
    const pattern = cfg.patternCode || cfg.otpTemplate;
    const usePattern = !!otpCode && !!pattern;
    const url = usePattern
      ? `${cleanBase}/sms/pattern/normal/send`
      : `${cleanBase}/sms/send/webservice/single`;

    const payload = usePattern
      ? {
          code: pattern,
          sender: cfg.sender,
          recipient: phone,
          variable: { code: otpCode, verificationCode: otpCode },
        }
      : {
          recipient: [phone],
          sender: cfg.sender,
          message: text,
        };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { apikey: cfg.apiKey } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && (body?.status === 'OK' || body?.code === 200 || body?.data)) {
        const id = body?.data?.message_id ?? body?.data?.bulk_id;
        return {
          ok: true,
          provider: 'farazsms',
          providerId: id != null ? String(id) : undefined,
        };
      }
      return {
        ok: false,
        provider: 'farazsms',
        detail: String(body?.error_message || body?.message || res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس فراز اس‌ام‌اس برقرار نشد');
      return { ok: false, provider: 'farazsms', detail: 'NETWORK' };
    }
  }

  private async sendPayamresan(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
  ): Promise<SmsResult> {
    if (!cfg.apiKey) {
      return { ok: false, provider: 'payamresan', detail: 'NO_API_KEY' };
    }
    const url =
      cfg.apiUrl || 'https://api.sms-webservice.com/api/V3/Send';
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ApiKey: cfg.apiKey,
          Sender: cfg.sender,
          Text: text,
          Recipients: [{ Destination: phone, UserTraceId: Date.now() }],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && (body?.StatusCode === 200 || body?.Success === true)) {
        return {
          ok: true,
          provider: 'payamresan',
          providerId: body?.Result?.[0]?.Id ? String(body.Result[0].Id) : undefined,
        };
      }
      return {
        ok: false,
        provider: 'payamresan',
        detail: String(body?.Message || res.status),
      };
    } catch {
      this.log.error('ارتباط با سرویس پیام‌رسان برقرار نشد');
      return { ok: false, provider: 'payamresan', detail: 'NETWORK' };
    }
  }

  private async sendGenericHttp(
    cfg: ResolvedConfig,
    phone: string,
    text: string,
    otpCode?: string,
  ): Promise<SmsResult> {
    if (!cfg.apiUrl) {
      return { ok: false, provider: 'generic_http', detail: 'NO_API_URL' };
    }

    const customHeaders =
      cfg.extraConfig &&
      typeof cfg.extraConfig.headers === 'object' &&
      cfg.extraConfig.headers !== null &&
      !Array.isArray(cfg.extraConfig.headers)
        ? (cfg.extraConfig.headers as Record<string, string>)
        : {};

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...customHeaders,
    };
    if (cfg.apiKey && !headers.Authorization && !headers['x-api-key']) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    } else if (cfg.username && cfg.password && !headers.Authorization) {
      headers.Authorization =
        'Basic ' + Buffer.from(`${cfg.username}:${cfg.password}`).toString('base64');
    }

    try {
      const res = await fetch(cfg.apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: phone,
          phone,
          message: text,
          sender: cfg.sender || undefined,
          patternCode: (otpCode ? cfg.patternCode || cfg.otpTemplate : cfg.patternCode) || undefined,
          code: otpCode,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok) {
        const id = body?.id ?? body?.messageId ?? body?.data?.id;
        return {
          ok: true,
          provider: 'generic_http',
          providerId: id != null ? String(id) : undefined,
        };
      }
      return {
        ok: false,
        provider: 'generic_http',
        detail: String(body?.message || res.status),
      };
    } catch {
      this.log.error('ارتباط با درگاه HTTP سفارشی برقرار نشد');
      return { ok: false, provider: 'generic_http', detail: 'NETWORK' };
    }
  }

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
        detail: 'UNSUPPORTED_RECEIPT_PROVIDER',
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
}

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
