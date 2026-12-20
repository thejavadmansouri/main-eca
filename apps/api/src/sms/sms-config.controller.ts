import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from './sms-sender';
import { canStoreSmsSecret, encryptSmsSecret, readSmsSecret } from './sms-secret';

export const SUPPORTED_SMS_PROVIDERS = [
  'console',
  'kavenegar',
  'sms_ir',
  'melipayamak',
  'farazsms',
  'payamresan',
  'generic_http',
] as const;

export type SupportedSmsProvider = (typeof SUPPORTED_SMS_PROVIDERS)[number];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function normalizeProvider(raw: unknown): SupportedSmsProvider | null {
  if (typeof raw !== 'string') return null;
  const val = raw.trim().toLowerCase();
  if (val === 'smsir') return 'sms_ir';
  if ((SUPPORTED_SMS_PROVIDERS as readonly string[]).includes(val)) {
    return val as SupportedSmsProvider;
  }
  return null;
}

@Controller('sms/config')
export class SmsConfigController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: SmsSender,
  ) {}

  @Roles(Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get()
  async read() {
    const config = await this.prisma.smsConfig.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    return this.publicConfig(config);
  }

  @Roles(Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Patch()
  async save(@Body() body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('تنظیمات پیامک معتبر نیست.');
    }
    const dto = body as Record<string, unknown>;
    const provider = normalizeProvider(dto.provider);
    if (!provider || typeof dto.isActive !== 'boolean') {
      throw new BadRequestException('ارائه‌دهنده پیامک یا وضعیت فعال‌سازی معتبر نیست.');
    }

    const sender = typeof dto.sender === 'string' ? dto.sender.trim() : '';
    const otpTemplate =
      typeof dto.otpTemplate === 'string' ? dto.otpTemplate.trim() : '';
    const patternCode =
      typeof dto.patternCode === 'string' ? dto.patternCode.trim() : '';
    const apiUrl = typeof dto.apiUrl === 'string' ? dto.apiUrl.trim() : '';
    const username = typeof dto.username === 'string' ? dto.username.trim() : '';
    const replacementKey =
      typeof dto.apiKey === 'string' ? dto.apiKey.trim() : '';
    const replacementPassword =
      typeof dto.password === 'string' ? dto.password.trim() : '';

    let dailyCap: number | undefined;
    if (dto.dailyCap !== undefined && dto.dailyCap !== null) {
      const n = Number(dto.dailyCap);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
        throw new BadRequestException('سقف روزانه پیامک باید عددی بین ۰ تا ۱٬۰۰۰٬۰۰۰ باشد.');
      }
      dailyCap = n;
    }

    if (sender && !/^\+?[a-zA-Z0-9._-]{3,24}$/.test(sender)) {
      throw new BadRequestException('فرمت خط فرستنده معتبر نیست.');
    }
    if (otpTemplate && !/^[a-zA-Z0-9_.-]{1,100}$/.test(otpTemplate)) {
      throw new BadRequestException('نام قالب کد ورود معتبر نیست.');
    }
    if (patternCode && !/^[a-zA-Z0-9_.-]{1,100}$/.test(patternCode)) {
      throw new BadRequestException('کد الگو (Pattern) معتبر نیست.');
    }
    if (apiUrl) {
      let parsed: URL;
      try {
        parsed = new URL(apiUrl);
      } catch {
        throw new BadRequestException('آدرس وب‌سرویس (API URL) معتبر نیست.');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new BadRequestException('آدرس وب‌سرویس (API URL) معتبر نیست.');
      }
      if (isPrivateOrLocalHostname(parsed.hostname)) {
        throw new BadRequestException(
          'آدرس‌های داخلی یا لوکال‌هوشت برای وب‌سرویس پیامک مجاز نیستند.',
        );
      }
    }
    if (replacementKey && !/^[a-zA-Z0-9._~:/+=-]{1,512}$/.test(replacementKey)) {
      throw new BadRequestException('فرمت کلید API معتبر نیست.');
    }

    let extraConfig: Record<string, unknown> | undefined;
    if (dto.extraConfig !== undefined) {
      if (
        dto.extraConfig !== null &&
        (typeof dto.extraConfig !== 'object' || Array.isArray(dto.extraConfig))
      ) {
        throw new BadRequestException('تنظیمات تکمیلی درگاه معتبر نیست.');
      }
      extraConfig = (dto.extraConfig as Record<string, unknown> | null) ?? undefined;
    }

    if ((replacementKey || replacementPassword) && !canStoreSmsSecret()) {
      throw new ServiceUnavailableException(
        'کلید رمزنگاری تنظیمات پیامک در سرور تنظیم نشده است.',
      );
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.smsConfig.findFirst({
        orderBy: { updatedAt: 'desc' },
      });

      const storedKey = previous?.apiKey ?? '';
      const storedPass = previous?.passwordEncrypted ?? '';

      let effectiveKey =
        replacementKey || (process.env.KAVENEGAR_API_KEY ?? '').trim();
      if (!replacementKey && storedKey && dto.isActive) {
        try {
          effectiveKey = readSmsSecret(storedKey);
        } catch {
          throw new ServiceUnavailableException(
            'خواندن کلید ذخیره‌شده ممکن نیست؛ تنظیمات رمزنگاری سرور را بررسی کنید.',
          );
        }
      }

      let effectivePass = replacementPassword;
      if (!replacementPassword && storedPass && dto.isActive) {
        try {
          effectivePass = readSmsSecret(storedPass);
        } catch {
          throw new ServiceUnavailableException(
            'خواندن رمز ذخیره‌شده ممکن نیست؛ تنظیمات رمزنگاری سرور را بررسی کنید.',
          );
        }
      }

      if (dto.isActive && provider !== 'console') {
        if (
          (provider === 'kavenegar' || provider === 'sms_ir' || provider === 'payamresan') &&
          !effectiveKey
        ) {
          throw new BadRequestException('برای فعال‌سازی این درگاه، کلید API لازم است.');
        }
        if (
          provider === 'melipayamak' &&
          !effectiveKey &&
          !(username && effectivePass)
        ) {
          throw new BadRequestException(
            'برای ملی‌پیامک، کلید API یا نام کاربری و رمز عبور لازم است.',
          );
        }
        if (
          provider === 'farazsms' &&
          !effectiveKey &&
          !(username && effectivePass)
        ) {
          throw new BadRequestException(
            'برای فراز اس‌ام‌اس، کلید API یا نام کاربری و رمز عبور لازم است.',
          );
        }
        if (provider === 'generic_http' && !apiUrl) {
          throw new BadRequestException(
            'برای درگاه HTTP عمومی، وارد کردن آدرس وب‌سرویس (API URL) الزامی است.',
          );
        }
      }

      const apiKey = replacementKey
        ? encryptSmsSecret(replacementKey)
        : storedKey && !storedKey.startsWith('gcm:v1:') && canStoreSmsSecret()
          ? encryptSmsSecret(storedKey)
          : storedKey;

      const passwordEncrypted = replacementPassword
        ? encryptSmsSecret(replacementPassword)
        : storedPass
          ? storedPass
          : null;

      const data: any = {
        provider,
        isActive: dto.isActive as boolean,
        sender,
        otpTemplate,
        apiKey,
        apiUrl: apiUrl || null,
        username: username || null,
        passwordEncrypted,
        patternCode: patternCode || null,
        ...(extraConfig !== undefined ? { extraConfig } : {}),
        ...(dailyCap !== undefined ? { dailyCap } : {}),
      };

      return previous
        ? tx.smsConfig.update({ where: { id: previous.id }, data })
        : tx.smsConfig.upsert({
            where: { id: 'sms-global-settings' },
            create: { ...data, id: 'sms-global-settings' },
            update: data,
          });
    });

    this.sender.invalidateCache();
    return this.publicConfig(saved);
  }

  @Roles(Role.ADMIN)
  @Post('test')
  async testSend(@Body() body: { phone?: string; message?: string }) {
    const phone = String(body?.phone ?? '').trim();
    if (!phone || !/^\+?[0-9]{10,15}$/.test(phone.replace(/[\s-]/g, ''))) {
      throw new BadRequestException('شماره موبایل معتبر برای ارسال آزمایشی وارد کنید.');
    }
    const message =
      String(body?.message ?? '').trim() ||
      'پیامک آزمایشی سامانه کاردو (Warehouse OS)';
    const res = await this.sender.sendText(phone.replace(/[\s-]/g, ''), message, false);
    return {
      ok: res.ok,
      provider: res.provider,
      providerId: res.providerId,
      message: res.ok
        ? res.provider === 'console'
          ? 'در حالت آزمایشی (Console) در لاگ سرور ثبت شد.'
          : 'پیامک آزمایشی با موفقیت به درگاه ارسال شد.'
        : `ارسال آزمایشی ناموفق بود (${res.detail || 'خطای درگاه'})`,
    };
  }

  private publicConfig(
    config: {
      provider: string;
      apiKey: string;
      apiUrl?: string | null;
      username?: string | null;
      passwordEncrypted?: string | null;
      patternCode?: string | null;
      extraConfig?: unknown;
      sender: string;
      otpTemplate: string;
      dailyCap?: number;
      isActive: boolean;
    } | null,
  ) {
    const provider =
      normalizeProvider(config?.provider || process.env.SMS_PROVIDER || 'console') ??
      'console';
    const envCap = Number(process.env.SMS_DAILY_CAP ?? 200);
    const cap = config?.dailyCap ?? (Number.isSafeInteger(envCap) && envCap >= 0 ? envCap : null);
    const hasApiKey = !!(config?.apiKey || process.env.KAVENEGAR_API_KEY?.trim());
    let keyUsable = hasApiKey;
    if (config?.apiKey) {
      try {
        keyUsable = !!readSmsSecret(config.apiKey);
      } catch {
        keyUsable = false;
      }
    }
    const hasPassword = !!config?.passwordEncrypted;
    return {
      provider,
      apiUrl: config?.apiUrl ?? null,
      username: config?.username ?? null,
      hasPassword,
      patternCode: config?.patternCode ?? null,
      extraConfig: (config?.extraConfig as Record<string, unknown> | null) ?? null,
      isActive: config?.isActive ?? (provider === 'kavenegar' && hasApiKey),
      sender: config?.sender ?? process.env.KAVENEGAR_SENDER?.trim() ?? '',
      otpTemplate:
        config?.otpTemplate ?? process.env.KAVENEGAR_OTP_TEMPLATE?.trim() ?? '',
      hasApiKey,
      keyUsable,
      canStoreApiKey: canStoreSmsSecret(),
      source: config ? 'database' : 'environment',
      dailyCap: cap,
    };
  }
}
