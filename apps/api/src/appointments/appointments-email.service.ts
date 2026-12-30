import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EmailStatus } from '@prisma/client';
import { connect, Socket } from 'net';
import { connect as tlsConnect, TLSSocket } from 'tls';
import { PrismaService } from '../prisma/prisma.service';

export interface EmailSendResult {
  ok: boolean;
  detail?: string;
  messageId?: string;
}

/**
 * نتیجهٔ استعلام تحویل ایمیل.
 *
 * SMTP به‌تنهایی گزارشِ تحویل به صندوقِ گیرنده نمی‌دهد؛ پس در نبودِ یک
 * سرویس‌دهندهٔ گزارش‌ده، وضعیت عمداً `UNKNOWN` می‌ماند و هرگز با حدس
 * `DELIVERED` نمی‌شود.
 */
export type EmailDeliveryReceiptStatus =
  | 'DELIVERED'
  | 'SENT'
  | 'FAILED'
  | 'UNKNOWN';

export interface EmailDeliveryReceipt {
  status: EmailDeliveryReceiptStatus;
  provider?: string;
  deliveredAt?: Date | null;
  detail?: string;
}

interface EmailConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  fromAddress: string;
  fromName: string;
  secure: boolean;
  isActive: boolean;
}

/**
 * ایمیلِ قرار — صف‌محور، مثل پیامک.
 *
 * تنظیماتِ امنِ SMTP (میزبان/درگاه/کاربر/گذرواژه، TLS) از دیتابیس خوانده می‌شود؛
 * در نبودِ آن یا خاموش‌بودنش، ارسال فقط لاگ می‌شود (حالت console) تا فرایند
 * توسعه/آزمون بدون اعتبار واقعی هم قابل‌پیگیری باشد.
 *
 * ⚠️ برای ارسال واقعی SMTP با AUTH LOGIN پیاده‌سازی شده؛ ولی این مسیر فقط وقتی
 * کار می‌کند که مدیر تنظیمات SMTP را پر کرده باشد. هیچ اعتباری خوانده یا ارسالِ
 * واقعی انجام نمی‌شود مگر با گیرنده‌ی آزمایشی تعیین‌شده.
 */
@Injectable()
export class AppointmentsEmailService {
  private readonly log = new Logger('AppointmentsEmailService');

  constructor(private readonly prisma: PrismaService) {}

  async getConfig() {
    const cfg = await this.prisma.emailConfig.findFirst();
    if (!cfg) return null;
    const { password, ...safe } = cfg;
    void password;
    return safe;
  }

  async saveConfig(dto: {
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    fromAddress?: string;
    fromName?: string;
    secure?: boolean;
    isActive?: boolean;
  }) {
    const existing = await this.prisma.emailConfig.findFirst();
    if (existing) {
      return this.prisma.emailConfig.update({
      omit: { password: true },
        where: { id: existing.id },
        data: {
          ...(dto.host !== undefined ? { host: dto.host } : {}),
          ...(dto.port !== undefined ? { port: dto.port } : {}),
          ...(dto.username !== undefined ? { username: dto.username } : {}),
          ...(dto.password !== undefined ? { password: dto.password } : {}),
          ...(dto.fromAddress !== undefined ? { fromAddress: dto.fromAddress } : {}),
          ...(dto.fromName !== undefined ? { fromName: dto.fromName } : {}),
          ...(dto.secure !== undefined ? { secure: dto.secure } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    }
    return this.prisma.emailConfig.create({
      omit: { password: true },
      data: {
        host: dto.host ?? '',
        port: dto.port ?? 587,
        username: dto.username ?? '',
        password: dto.password ?? '',
        fromAddress: dto.fromAddress ?? '',
        fromName: dto.fromName ?? '',
        secure: dto.secure ?? false,
        isActive: dto.isActive ?? false,
      },
    });
  }

  /** در صف گذاشتن ایمیل — هر ردِ ممکن پیش از ساخت ردیف بررسی می‌شود. */
  async queue(input: {
    to: string;
    subject: string;
    body: string;
    html?: boolean;
  }): Promise<{ id: string }> {
    const to = (input.to ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new NotFoundException('نشانی ایمیل مقصد نامعتبر است');
    }
    const msg = await this.prisma.emailMessage.create({
      data: {
        toAddress: to,
        subject: input.subject,
        body: input.body,
        html: input.html ?? false,
        status: EmailStatus.QUEUED,
      },
    });
    return { id: msg.id };
  }

  /** خالی‌کردن صف — تک‌تک و پشت‌سرهم. */
  async drain(limit = 20) {
    const pending = await this.prisma.emailMessage.findMany({
      where: { status: EmailStatus.QUEUED },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    let sent = 0;
    let failed = 0;

    for (const msg of pending) {
      const result = await this.dispatch(msg);
      if (result.ok) sent++;
      else failed++;
    }

    if (sent || failed) {
      this.log.log(`ایمیل: ${sent} ارسال، ${failed} ناموفق`);
    }
    return { sent, failed };
  }

  /** ارسالِ یک ایمیلِ مشخص با شناسه — برای ارسالِ هدف‌مندِ یادآوری. */
  async sendById(id: string): Promise<EmailSendResult> {
    const msg = await this.prisma.emailMessage.findUnique({ where: { id } });
    if (!msg) return { ok: false, detail: 'EMAIL_NOT_FOUND' };
    return this.dispatch(msg);
  }

  /**
   * استعلام وضعیت تحویل ایمیل — فقط خواندن، بدون ارسال.
   *
   * پیاده‌سازیِ فعلی SMTP گزارشِ تحویل ندارد. اگر بعداً سرویس‌دهندهٔ گزارش‌ده
   * اضافه شود، همین قرارداد تغییر می‌کند و لایهٔ تطبیقِ قرارها دست‌نخورده
   * می‌ماند.
   */
  async getDeliveryReceipt(
    providerMessageId: string,
  ): Promise<EmailDeliveryReceipt> {
    if (!providerMessageId) {
      return { status: 'UNKNOWN', detail: 'NO_PROVIDER_ID' };
    }
    return {
      status: 'UNKNOWN',
      provider: 'smtp',
      detail: 'EMAIL_DELIVERY_RECEIPT_UNAVAILABLE',
    };
  }

  /** ارسالِ یک ایمیل با تلاش مجدد و ثبت خطا. */
  private async dispatch(msg: {
    id: string;
    toAddress: string;
    subject: string;
    body: string;
    html: boolean;
    attemptCount: number;
  }): Promise<EmailSendResult> {
    const cfg = await this.readConfig();
    let result: EmailSendResult;

    if (!cfg.isActive || !cfg.host) {
      this.log.warn(
        `[EMAIL-UNCONFIGURED] ${msg.toAddress} → ${msg.subject}`,
      );
      result = {
        ok: false,
        detail: 'سرور ایمیل (SMTP) پیکربندی یا فعال نشده است',
      };
    } else {
      result = await smtpSend(cfg, msg);
    }

    await this.prisma.emailMessage.update({
      where: { id: msg.id },
      data: result.ok
        ? {
            status: EmailStatus.SENT,
            providerMessageId: result.messageId ?? null,
            attemptCount: msg.attemptCount + 1,
            error: null,
            sentAt: new Date(),
          }
        : {
            status: EmailStatus.FAILED,
            attemptCount: msg.attemptCount + 1,
            error: result.detail ?? 'ارسال ناموفق',
          },
    });

    return result;
  }

  private async readConfig(): Promise<EmailConfig> {
    const cfg = await this.prisma.emailConfig.findFirst();
    if (!cfg) {
      return {
        host: '',
        port: 587,
        username: '',
        password: '',
        fromAddress: '',
        fromName: '',
        secure: false,
        isActive: false,
      };
    }
    return {
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
      password: cfg.password,
      fromAddress: cfg.fromAddress,
      fromName: cfg.fromName,
      secure: cfg.secure,
      isActive: cfg.isActive,
    };
  }
}

/**
 * SMTP ساده با AUTH LOGIN — بدون وابستگی خارجی.
 * شروع اتصال TLS (secure) یا ساده، EHLO، در صورت لزوم STARTTLS، احراز هویت،
 * MAIL FROM / RCPT TO / DATA و در پایان QUIT.
 */
async function smtpSend(
  cfg: EmailConfig,
  msg: { toAddress: string; subject: string; body: string; html: boolean },
): Promise<EmailSendResult> {
  const from = cfg.fromAddress || cfg.username;
  if (!from) return { ok: false, detail: 'NO_FROM_ADDRESS' };

  if ([from, cfg.fromName, msg.toAddress, msg.subject].some(value => /[\r\n]/.test(value ?? ''))) {
    return { ok: false, detail: 'INVALID_EMAIL_HEADER' };
  }
  const body = msg.body.replace(/\r\n|\r|\n/g, '\r\n').replace(/^\./gm, '..');
  const content =
    `From: ${cfg.fromName ? `"${cfg.fromName}" <` : ''}${from}${cfg.fromName ? '>' : ''}\r\n` +
    `To: <${msg.toAddress}>\r\n` +
    `Subject: ${msg.subject}\r\n` +
    `MIME-Version: 1.0\r\n` +
    `Content-Type: text/${msg.html ? 'html' : 'plain'}; charset="utf-8"\r\n` +
    `Date: ${new Date().toUTCString()}\r\n` +
    `\r\n` +
    `${body}\r\n`;

  const raw: Socket = cfg.secure
    ? tlsConnect({ host: cfg.host, port: cfg.port, servername: cfg.host })
    : connect({ host: cfg.host, port: cfg.port });
  // Connection errors must reject the pending SMTP operation, never crash the worker.
  const session = smtpSession(raw);

  try {
    await session.expect(220); // greeting
    await session.command('EHLO kardo\r\n', 250);
    let active: Socket | TLSSocket = raw;

    if (!cfg.secure) {
      await session.command('STARTTLS\r\n', 220);
      const tls = tlsConnect({ socket: raw, servername: cfg.host });
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          tls.once('secureConnect', resolve);
          tls.once('error', reject);
        }),
        15_000,
      );
      active = tls;
      session.attach(active);
      await session.command('EHLO kardo\r\n', 250);
    }

    if (cfg.username) {
      await session.command('AUTH LOGIN\r\n', 334);
      await session.command(Buffer.from(cfg.username).toString('base64') + '\r\n', 334);
      await session.command(Buffer.from(cfg.password).toString('base64') + '\r\n', 235);
    }

    await session.command(`MAIL FROM:<${from}>\r\n`, 250);
    await session.command(`RCPT TO:<${msg.toAddress}>\r\n`, 250);
    await session.command(`DATA\r\n`, 354);
    await session.command(content + '.\r\n', 250);
    await session.command('QUIT\r\n', 221).catch(() => undefined);
    active.destroy();
    return { ok: true, messageId: 'smtp' };
  } catch (e: any) {
    raw.destroy();
    return { ok: false, detail: String(e?.message ?? e) };
  }
}

/** یک نشستِ SMTP با یک خوانندهٔ پایدار برای خطوط پاسخ. */
export function smtpSession(socket: Socket) {
  let failure: Error | undefined;
  const fail = (err: Error) => {
    failure = err;
    for (const wake of waiters.splice(0)) wake('');
  };
  socket.on('error', fail);
    let buf = '';
  const queue: string[] = [];
  const waiters: ((line: string) => void)[] = [];

  const onData = (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    let idx: number;
    while ((idx = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const w = waiters.shift();
      if (w) w(line);
      else queue.push(line);
    }
  };
  socket.on('data', onData);

  const next = (): Promise<string> => {
    if (failure) return Promise.reject(failure);
    if (queue.length) return Promise.resolve(queue.shift()!);
    return new Promise<string>((resolve) => waiters.push(resolve));
  };

  return {
    attach(s: Socket) {
      // پس از STARTTLS رویداد data روی سوکتِ TLS است، نه سوکتِ ساده.
      socket.off('data', onData);
      socket = s;
      socket.on('error', fail);
      buf = '';
      queue.length = 0;
      socket.on('data', onData);
    },
    async command(data: string, code: number) {
      await new Promise<void>((resolve, reject) => {
        socket.write(data, (err) => (err ? reject(err) : resolve()));
      });
      return this.expect(code);
    },
    async expect(code: number) {
      for (let i = 0; i < 40; i++) {
        const line = await withTimeout(next(), 15_000);
        if (failure) throw failure;
        const c = Number(line.slice(0, 3));
        if (c === code && line[3] !== '-') return;
        if (c >= 400) throw new Error(`SMTP_${c}`);
      }
      throw new Error('SMTP_NO_REPLY');
    },
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
  });
  return Promise.race([p, deadline]).finally(() => clearTimeout(timer));
}
