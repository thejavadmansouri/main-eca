import {
  BadRequestException, Body, Controller, Get, Header, Patch, ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from './sms-sender';
import { canStoreSmsSecret, encryptSmsSecret, readSmsSecret } from './sms-secret';

@Controller('sms/config')
export class SmsConfigController {
  constructor(private readonly prisma: PrismaService, private readonly sender: SmsSender) {}

  @Roles(Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get()
  async read() {
    const config = await this.prisma.smsConfig.findFirst({ orderBy: { updatedAt: 'desc' } });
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
    if (dto.provider !== 'kavenegar' || typeof dto.isActive !== 'boolean' ||
        typeof dto.sender !== 'string' || typeof dto.otpTemplate !== 'string' ||
        (dto.apiKey !== undefined && typeof dto.apiKey !== 'string')) {
      throw new BadRequestException('فقط تنظیمات کاوه‌نگار پشتیبانی می‌شود.');
    }
    const sender = dto.sender.trim();
    const otpTemplate = dto.otpTemplate.trim();
    const replacement = typeof dto.apiKey === 'string' ? dto.apiKey.trim() : '';
    if ((sender && !/^\+?[0-9]{3,20}$/.test(sender)) ||
        (otpTemplate && !/^[a-zA-Z0-9_-]{1,100}$/.test(otpTemplate)) ||
        (replacement && !/^[a-zA-Z0-9._~=-]{1,512}$/.test(replacement))) {
      throw new BadRequestException('کلید، خط فرستنده یا نام قالب معتبر نیست.');
    }
    if (replacement && !canStoreSmsSecret()) {
      throw new ServiceUnavailableException('کلید رمزنگاری تنظیمات پیامک در سرور تنظیم نشده است.');
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.smsConfig.findFirst({ orderBy: { updatedAt: 'desc' } });
      const stored = previous?.apiKey ?? '';
      let effective = replacement || (process.env.KAVENEGAR_API_KEY ?? '').trim();
      if (!replacement && stored && dto.isActive) {
        try { effective = readSmsSecret(stored); }
        catch { throw new ServiceUnavailableException('خواندن کلید ذخیره‌شده ممکن نیست؛ تنظیمات رمزنگاری سرور را بررسی کنید.'); }
      }
      if (dto.isActive && !effective) throw new BadRequestException('برای فعال‌سازی، کلید API لازم است.');
      const apiKey = replacement
        ? encryptSmsSecret(replacement)
        : stored && !stored.startsWith('gcm:v1:') && canStoreSmsSecret()
          ? encryptSmsSecret(stored) : stored;
      const data = { provider: 'kavenegar', isActive: dto.isActive as boolean, sender, otpTemplate, apiKey };
      return previous
        ? tx.smsConfig.update({ where: { id: previous.id }, data })
        : tx.smsConfig.upsert({ where: { id: 'sms-global-settings' }, create: { ...data, id: 'sms-global-settings' }, update: data });
    });
    this.sender.invalidateCache();
    return this.publicConfig(saved);
  }

  private publicConfig(config: { provider: string; apiKey: string; sender: string; otpTemplate: string; isActive: boolean } | null) {
    const provider = (config?.provider || process.env.SMS_PROVIDER || 'console').trim().toLowerCase();
    const cap = Number(process.env.SMS_DAILY_CAP ?? 200);
    const hasApiKey = !!(config?.apiKey || process.env.KAVENEGAR_API_KEY?.trim());
    let keyUsable = hasApiKey;
    if (config?.apiKey) {
      try { keyUsable = !!readSmsSecret(config.apiKey); }
      catch { keyUsable = false; }
    }
    return {
      provider, isActive: config?.isActive ?? (provider === 'kavenegar' && hasApiKey),
      sender: config?.sender ?? process.env.KAVENEGAR_SENDER?.trim() ?? '',
      otpTemplate: config?.otpTemplate ?? process.env.KAVENEGAR_OTP_TEMPLATE?.trim() ?? '',
      hasApiKey, keyUsable, canStoreApiKey: canStoreSmsSecret(),
      source: config ? 'database' : 'environment',
      dailyCap: Number.isSafeInteger(cap) && cap >= 0 ? cap : null,
    };
  }
}
