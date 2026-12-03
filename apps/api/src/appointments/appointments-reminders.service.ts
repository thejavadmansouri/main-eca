import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, ReminderStatus, SmsStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from '../sms/sms-sender';
import { renderTemplate } from '../sms/sms-templates';
import { normalizePhone } from '../common/phone.util';
import { AppointmentsEmailService } from './appointments-email.service';

const MAX_ATTEMPTS = 3;

type DbClient = Prisma.TransactionClient | PrismaService;

type ReceiptStatus = 'DELIVERED' | 'SENT' | 'FAILED' | 'UNKNOWN';

interface DeliveryReceipt {
  status: ReceiptStatus;
  deliveredAt?: Date | null;
  detail?: string;
}

export interface DeliveryReceiptReconciliation {
  checked: number;
  delivered: number;
  failed: number;
  pending: number;
}

/**
 * یادآوری پایدارِ قرارها.
 *
 * قاعده‌ها:
 * ۱. **هیچ یادآوری در لحظهٔ ثبت ارسال نمی‌شود.** فقط ردیف‌های QUEUED ساخته
 *    می‌شوند و یک cron جدا آن‌ها را می‌برد (همان الگوی پیامک).
 * ۲. **نسخه‌محور است.** dedupeKey شامل `version` قرار است؛ پس تغییر زمان،
 *    یادآوریِ نسخهٔ قدیم هرگز ارسال نمی‌شود (ردیف‌های کهنه CANCELLED می‌شوند).
 * ۳. **قرار همان‌روز فقط تأییدیه می‌گیرد** (بدون یادآوری ۲۴ ساعته).
 * ۴. وضعیت: QUEUED → SENT → DELIVERED (فقط با شواهد سرویس) یا FAILED با تلاش مجدد.
 */
@Injectable()
export class AppointmentsRemindersService {
  private readonly log = new Logger('AppointmentsRemindersService');
  private receiptCursor: { sentAt: Date | null; id: string } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly smsSender: SmsSender,
    private readonly emailService: AppointmentsEmailService,
  ) {}

  /**
   * برنامه‌ریزی یادآوری‌های یک قرار — در همان تراکنشِ ثبت/تغییر صدا زده می‌شود.
   * `version` نسخهٔ فعلی قرار است؛ `channels` کانال‌های دعوتِ صریح کاربر.
   */
  async scheduleForAppointment(
    appointmentId: string,
    opts: {
      version: number;
      channels?: string[];
      purpose?: string;
      hoursBefore?: number;
      sendConfirmation?: boolean;
    },
    tx?: DbClient,
  ): Promise<number> {
    const db = tx ?? this.prisma;
    const appointment = await db.appointment.findUnique({
      where: { id: appointmentId },
      include: { type: true, guests: true },
    });
    if (!appointment) return 0;

    const settings = await db.appointmentSettings.findFirst();
    const channels = [
      ...new Set(
        opts.channels?.length
          ? (opts.channels as string[])
          : await this.defaultChannels(appointment.typeId, db),
      ),
    ];

    const now = new Date();
    const hoursBefore = opts.hoursBefore ?? settings?.defaultReminderHoursBefore ?? 24;
    const sameDay = appointment.startTime.getTime() - now.getTime() <=
      hoursBefore * 3600_000;

    const created: string[] = [];
    const purpose = opts.purpose ?? 'REMINDER';

    for (const channel of channels) {
      const isSameDay =
        sameDay || purpose === 'CONFIRMATION' || opts.sendConfirmation === true;
      // قرار همان‌روز فقط تأییدیه می‌گیرد، نه یادآوریِ معوق.
      const reminderPurpose = isSameDay ? 'CONFIRMATION' : 'REMINDER';
      const scheduledFor = isSameDay
        ? now
        : new Date(appointment.startTime.getTime() - hoursBefore * 3600_000);

      // جلوگیری از یادآوریِ معوق برای گذشته.
      if (!isSameDay && scheduledFor.getTime() <= now.getTime()) continue;

      const dedupeKey = this.dedupeKey(
        appointmentId,
        channel,
        reminderPurpose,
        opts.version,
      );

      const existing = await db.appointmentReminder.findUnique({
        where: { dedupeKey },
      });
      if (existing) continue;

      const reminder = await db.appointmentReminder.create({
        data: {
          appointmentId,
          channel: channel as any,
          purpose: reminderPurpose,
          scheduledFor,
          status: ReminderStatus.QUEUED,
          dedupeKey,
        },
      });
      created.push(reminder.id);
    }

    return created.length;
  }

  /** لغو یادآوری‌های در صف — پس از تغییر زمان یا لغوِ قرار. */
  async cancelQueuedForAppointment(appointmentId: string, tx?: DbClient) {
    const db = tx ?? this.prisma;
    return db.appointmentReminder.updateMany({
      where: { appointmentId, status: ReminderStatus.QUEUED },
      data: { status: ReminderStatus.CANCELLED },
    });
  }

  /** ارسال یادآوری‌های سررسیده — توسط cron فراخوانی می‌شود. */
  @Cron(CronExpression.EVERY_MINUTE)
  async dispatchDue(): Promise<{ sent: number; failed: number }> {
    const due = await this.prisma.appointmentReminder.findMany({
      where: { status: ReminderStatus.QUEUED, scheduledFor: { lte: new Date() } },
      orderBy: { scheduledFor: 'asc' },
      take: 50,
      include: { appointment: { include: { type: true, guests: true } } },
    });

    let sent = 0;
    let failed = 0;

    for (const reminder of due) {
      // قرار لغوشده یا ناهمگام با نسخهٔ فعلی — ارسال نمی‌شود.
      const appointment = reminder.appointment;
      if (!appointment || appointment.status === 'CANCELLED') {
        await this.prisma.appointmentReminder.update({
          where: { id: reminder.id },
          data: { status: ReminderStatus.CANCELLED },
        });
        continue;
      }

      const result = await this.send(reminder as any);
      if (result.ok) {
        sent++;
      } else {
        failed++;
        await this.recordFailure(reminder.id, result.detail);
      }
    }

    if (sent || failed) {
      this.log.log(`یادآوری قرار: ${sent} ارسال، ${failed} ناموفق`);
    }
    return { sent, failed };
  }

  private async send(reminder: any): Promise<{ ok: boolean; detail?: string }> {
    if (reminder.channel === 'SMS') {
      return this.sendSms(reminder);
    }
    return this.sendEmail(reminder);
  }

  private async sendSms(reminder: any): Promise<{ ok: boolean; detail?: string }> {
    const phone = this.primaryGuestPhone(reminder.appointment);
    if (!phone) {
      return { ok: false, detail: 'NO_MOBILE' };
    }
    const body = await this.renderBody(reminder, 'SMS');
    const result = await this.smsSender.sendText(phone, body);

    const sms = await this.prisma.smsMessage.create({
      data: {
        phone,
        body,
        status: result.ok ? SmsStatus.SENT : SmsStatus.FAILED,
        provider: result.provider,
        providerId: result.providerId ?? null,
        error: result.ok ? null : result.detail ?? 'ارسال ناموفق',
        sentAt: result.ok ? new Date() : null,
      },
    });

    await this.prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        smsMessageId: sms.id,
        status: result.ok ? ReminderStatus.SENT : ReminderStatus.FAILED,
        sentAt: result.ok ? new Date() : null,
        lastError: result.ok ? null : result.detail ?? 'ارسال ناموفق',
        attemptCount: { increment: 1 },
      },
    });

    return result;
  }

  private async sendEmail(reminder: any): Promise<{ ok: boolean; detail?: string }> {
    const email = this.primaryGuestEmail(reminder.appointment);
    if (!email) {
      return { ok: false, detail: 'NO_EMAIL' };
    }
    const subject = `قرار «${reminder.appointment.title}»`;
    const body = await this.renderBody(reminder, 'EMAIL');

    const { id } = await this.emailService.queue({
      to: email,
      subject,
      body,
      html: false,
    });

    const result = await this.emailService.sendById(id);

    await this.prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        emailMessageId: id,
        status: result.ok ? ReminderStatus.SENT : ReminderStatus.FAILED,
        sentAt: result.ok ? new Date() : null,
        lastError: result.ok ? null : result.detail ?? 'ارسال ناموفق',
        attemptCount: { increment: 1 },
      },
    });

    return result;
  }

  private async recordFailure(reminderId: string, detail?: string) {
    const reminder = await this.prisma.appointmentReminder.findUnique({
      where: { id: reminderId },
    });
    if (!reminder) return;

    const attempts = reminder.attemptCount + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await this.prisma.appointmentReminder.update({
        where: { id: reminderId },
        data: { status: ReminderStatus.FAILED, lastError: detail ?? 'ناموفق' },
      });
      return;
    }

    const backoffMs = Math.pow(2, attempts) * 30_000;
    await this.prisma.appointmentReminder.update({
      where: { id: reminderId },
      data: {
        status: ReminderStatus.QUEUED,
        scheduledFor: new Date(Date.now() + backoffMs),
        lastError: detail ?? 'ناموفق',
      },
    });
  }

  /**
   * تطبیقِ دوره‌ایِ رسیدِ تحویلِ سرویس‌دهنده با یادآوری‌های «ارسال‌شده».
   *
   * فقط یادآوری‌هایی بررسی می‌شوند که پیامِ متناظرشان شناسهٔ سرویس‌دهنده دارد.
   * تغییر وضعیت با `updateMany` و شرطِ `SENT` انجام می‌شود تا اجرای دوباره یا
   * هم‌زمانِ cron اثری دوباره نداشته باشد و یادآوریِ لغوشده دوباره زنده نشود.
   * این متد هیچ پیامی نمی‌فرستد؛ فقط وضعیت را از آداپتر موجود می‌خواند.
   */
  async reconcileDeliveryReceipts(
    opts: { limit?: number } = {},
  ): Promise<DeliveryReceiptReconciliation> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const baseWhere: Prisma.AppointmentReminderWhereInput = {
      status: ReminderStatus.SENT,
      OR: [
        { smsMessageId: { not: null } },
        { emailMessageId: { not: null } },
      ],
    };

    // صفحه‌بندیِ نوبتی: هر اجرا از بعد از آخرین ردیفِ اجرای قبل ادامه می‌دهد تا
    // ردیف‌های قدیمی که سرویس‌دهنده وضعیتشان را نامعلوم نگه داشته، هرگز
    // یادآوری‌های جدیدتر را گرسنه نگذارند. صفحهٔ کوتاه‌تر از حد یعنی پایانِ
    // فهرست؛ پس نشانگر پاک می‌شود و اجرای بعدی از ابتدا شروع می‌کند.
    const fetchPage = (cursor: { sentAt: Date | null; id: string } | null) =>
      this.prisma.appointmentReminder.findMany({
        where: cursor
          ? {
              AND: [
                baseWhere,
                {
                  OR: cursor.sentAt
                    ? [
                        { sentAt: { gt: cursor.sentAt } },
                        { sentAt: cursor.sentAt, id: { gt: cursor.id } },
                        { sentAt: null },
                      ]
                    : [{ sentAt: null, id: { gt: cursor.id } }],
                },
              ],
            }
          : baseWhere,
        orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
        take: limit,
        include: { smsMessage: true, emailMessage: true },
      });

    const reminders = await fetchPage(this.receiptCursor);
    if (reminders.length === limit) {
      const last = reminders[reminders.length - 1];
      this.receiptCursor = { sentAt: last.sentAt ?? null, id: last.id };
    } else {
      this.receiptCursor = null;
    }

    const result: DeliveryReceiptReconciliation = {
      checked: reminders.length,
      delivered: 0,
      failed: 0,
      pending: 0,
    };

    for (const reminder of reminders) {
      const receipt = await this.receiptFor(reminder as any);

      if (receipt.status === 'DELIVERED') {
        const updated = await this.prisma.appointmentReminder.updateMany({
          where: { id: reminder.id, status: ReminderStatus.SENT },
          data: {
            status: ReminderStatus.DELIVERED,
            deliveredAt: receipt.deliveredAt ?? new Date(),
            lastError: null,
          },
        });
        if (updated.count) result.delivered++;
        else result.pending++;
        continue;
      }

      if (receipt.status === 'FAILED') {
        const updated = await this.prisma.appointmentReminder.updateMany({
          where: { id: reminder.id, status: ReminderStatus.SENT },
          data: {
            status: ReminderStatus.FAILED,
            lastError: receipt.detail ?? 'DELIVERY_FAILED',
          },
        });
        if (updated.count) result.failed++;
        else result.pending++;
        continue;
      }

      // SENT/UNKNOWN یعنی هنوز شاهدِ تحویل نداریم — وضعیت دست‌نخورده می‌ماند.
      result.pending++;
    }

    if (result.delivered || result.failed) {
      this.log.log(
        `تطبیق رسید قرار: ${result.delivered} تحویل، ${result.failed} ناموفق`,
      );
    }
    return result;
  }

  /** اجرای دوره‌ایِ تطبیق — بدون ارسال؛ در محیط console نتیجه UNKNOWN است. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcileDueDeliveryReceipts() {
    try {
      await this.reconcileDeliveryReceipts();
    } catch (e: any) {
      this.log.warn(`تطبیق رسید قرار شکست خورد: ${e?.message ?? e}`);
    }
  }

  /** تأیید تحویل — فقط با شواهد سرویس (مثلاً گزارش وضعیت پنل پیامک). */
  async markDelivered(reminderId: string, deliveredAt = new Date()) {
    const existing = await this.prisma.appointmentReminder.findUnique({
      where: { id: reminderId },
    });
    if (!existing) return existing;
    if (existing.status === ReminderStatus.DELIVERED) return existing;

    return this.prisma.appointmentReminder.update({
      where: { id: reminderId },
      data: {
        status: ReminderStatus.DELIVERED,
        deliveredAt: existing.deliveredAt ?? deliveredAt,
      },
    });
  }

  // ── helper ────────────────────────────────────────────────────────────────

  private async receiptFor(reminder: any): Promise<DeliveryReceipt> {
    try {
      if (reminder.channel === 'SMS') {
        const providerId = reminder.smsMessage?.providerId;
        if (!providerId) {
          return { status: 'UNKNOWN', detail: 'NO_PROVIDER_ID' };
        }
        return await this.smsSender.getDeliveryReceipt(providerId);
      }

      if (reminder.channel === 'EMAIL') {
        const providerId = reminder.emailMessage?.providerMessageId;
        if (!providerId) {
          return { status: 'UNKNOWN', detail: 'NO_PROVIDER_ID' };
        }
        return await this.emailService.getDeliveryReceipt(providerId);
      }

      return { status: 'UNKNOWN', detail: 'UNKNOWN_CHANNEL' };
    } catch (e: any) {
      return { status: 'UNKNOWN', detail: String(e?.message ?? e) };
    }
  }

  private dedupeKey(
    appointmentId: string,
    channel: string,
    purpose: string,
    version: number,
  ) {
    return `appt:${appointmentId}:${channel}:${purpose}:v${version}`;
  }

  private async defaultChannels(
    typeId: string,
    db: DbClient,
  ): Promise<string[]> {
    const configs = await db.appointmentReminderConfig.findMany({
      where: { typeId, isActive: true },
      select: { channel: true },
    });
    const channels = [...new Set(configs.map((c) => c.channel))];
    return channels.length ? channels : ['SMS'];
  }

  private async renderBody(reminder: any, channel: string): Promise<string> {
    const appointment = reminder.appointment;
    const purposeMap: Record<string, string> = {
      CONFIRMATION: 'appointment_confirmation',
      REMINDER: 'appointment_reminder',
      RESCHEDULED: 'appointment_rescheduled',
      CANCELLED: 'appointment_cancelled',
    };
    const templateKey =
      channel === 'SMS'
        ? purposeMap[reminder.purpose] ?? 'appointment_reminder'
        : 'appointment_reminder';

    const template = await this.prisma.smsTemplate
      .findUnique({ where: { key: templateKey } })
      .catch(() => null);
    const body = template?.body ?? 'قرار «{title}» در تاریخ {date} ساعت {time}.';

    const date = new Intl.DateTimeFormat('fa-IR', {
      timeZone: appointment.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(appointment.startTime));
    const time = new Intl.DateTimeFormat('fa-IR', {
      timeZone: appointment.timezone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(appointment.startTime));

    const guest = appointment.guests?.[0];
    const customer = guest?.name ?? '';

    return renderTemplate(body, {
      customer,
      title: appointment.title,
      date,
      time,
      shop: '',
    });
  }

  private primaryGuestPhone(appointment: any): string | null {
    const guests = appointment.guests ?? [];
    for (const g of guests) {
      const phone = normalizePhone(g.phone);
      if (phone && /^09\d{9}$/.test(phone)) return phone;
    }
    return null;
  }

  private primaryGuestEmail(appointment: any): string | null {
    const guests = appointment.guests ?? [];
    for (const g of guests) {
      if (g.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email)) return g.email;
    }
    return null;
  }
}
