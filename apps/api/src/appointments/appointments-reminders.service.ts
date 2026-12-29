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
  private dispatching = false;
  private reconciling = false;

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

    const now = new Date();
    // برای قرارهایی که زمان پایان یا شروعشان گذشته، یادآوری صف نمی‌شود (به‌جز لغو صریح).
    if (
      opts.purpose !== 'CANCELLED' &&
      appointment.startTime.getTime() <= now.getTime()
    ) {
      return 0;
    }

    const rawChannels =
      opts.channels !== undefined
        ? opts.channels
        : await this.defaultChannels(appointment.typeId, db);
    const channels = [...new Set(rawChannels.filter(Boolean))];
    if (channels.length === 0) return 0;

    const settings = await db.appointmentSettings.findFirst();
    const sameDayOnly = settings?.sameDayOnlyConfirmation ?? true;
    const hoursBefore =
      opts.hoursBefore ?? settings?.defaultReminderHoursBefore ?? 24;
    const reminderAt = new Date(
      appointment.startTime.getTime() - hoursBefore * 3600_000,
    );
    const isWithinWindow =
      appointment.startTime.getTime() - now.getTime() <= hoursBefore * 3600_000;

    const jobs: Array<{ purpose: string; scheduledFor: Date }> = [];
    const purpose = opts.purpose;

    if (purpose === 'CONFIRMATION' || purpose === 'CANCELLED') {
      jobs.push({ purpose, scheduledFor: now });
    } else if (purpose === 'RESCHEDULED') {
      if (isWithinWindow && sameDayOnly) {
        if (opts.sendConfirmation !== false) {
          jobs.push({ purpose: 'RESCHEDULED', scheduledFor: now });
        }
      } else {
        if (opts.sendConfirmation === true) {
          jobs.push({ purpose: 'RESCHEDULED', scheduledFor: now });
        }
        if (reminderAt.getTime() > now.getTime()) {
          jobs.push({ purpose: 'REMINDER', scheduledFor: reminderAt });
        }
      }
    } else {
      if (isWithinWindow && sameDayOnly) {
        if (opts.sendConfirmation !== false) {
          jobs.push({ purpose: 'CONFIRMATION', scheduledFor: now });
        }
      } else {
        if (opts.sendConfirmation === true) {
          jobs.push({ purpose: 'CONFIRMATION', scheduledFor: now });
        }
        if (reminderAt.getTime() > now.getTime()) {
          jobs.push({ purpose: 'REMINDER', scheduledFor: reminderAt });
        }
      }
    }

    if (jobs.length === 0) return 0;

    const created: string[] = [];

    for (const channel of channels) {
      for (const job of jobs) {
        const dedupeKey = this.dedupeKey(
          appointmentId,
          channel,
          job.purpose,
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
            purpose: job.purpose,
            scheduledFor: job.scheduledFor,
            status: ReminderStatus.QUEUED,
            dedupeKey,
          },
        });
        created.push(reminder.id);
      }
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

  /**
   * تعیین تکلیفِ یادآوری‌های کهنه در راه‌اندازی سرویس:
   * - قرارهای گذشته یا بسته‌شده لغو می‌شوند تا پیامک معوق نرود.
   * - یادآوری‌های قدیمیِ گیرکرده با خطای دائمی (`NO_MOBILE`/`NO_EMAIL`) FAILED می‌شوند
   *   تا با فعال‌شدن fallback شماره مشتری ناگهان پیامک قدیمی ارسال نشود.
   */
  async settleStaleQueuedReminders(now = new Date()) {
    const expired = await this.prisma.appointmentReminder.updateMany({
      where: {
        status: ReminderStatus.QUEUED,
        purpose: { not: 'CANCELLED' },
        appointment: {
          OR: [
            { endTime: { lte: now } },
            { status: { in: ['CANCELLED', 'COMPLETED', 'NO_SHOW'] as any } },
          ],
        },
      },
      data: {
        status: ReminderStatus.CANCELLED,
        lastError: 'EXPIRED_APPOINTMENT',
      },
    });

    const legacyPermanent = await this.prisma.appointmentReminder.updateMany({
      where: {
        status: ReminderStatus.QUEUED,
        attemptCount: 0,
        lastError: { in: ['NO_MOBILE', 'NO_EMAIL'] },
      },
      data: {
        status: ReminderStatus.FAILED,
        attemptCount: 1,
      },
    });

    if (expired.count || legacyPermanent.count) {
      this.log.log(
        `پاکسازی یادآوری‌های قدیمی: ${expired.count} لغو (منقضی/بسته)، ${legacyPermanent.count} مختومه (بدون مخاطب)`,
      );
    }
    return { expired: expired.count, legacyPermanent: legacyPermanent.count };
  }

  /** ارسال یادآوری‌های سررسیده — توسط cron فراخوانی می‌شود. */
  @Cron(CronExpression.EVERY_MINUTE)
  async dispatchDue(): Promise<{ sent: number; failed: number }> {
    if (this.dispatching) return { sent: 0, failed: 0 };
    this.dispatching = true;
    try {
      const now = new Date();
      const due = await this.prisma.appointmentReminder.findMany({
        where: { status: ReminderStatus.QUEUED, scheduledFor: { lte: now } },
        orderBy: { scheduledFor: 'asc' },
        take: 50,
        include: {
          appointment: {
            include: {
              type: true,
              guests: true,
              bookingLinks: {
                where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
                orderBy: { createdAt: 'desc' },
              },
              customer: { include: { phones: true } },
              crmLead: true,
            },
          },
        },
      });

      let sent = 0;
      let failed = 0;

      for (const reminder of due) {
        const appointment = reminder.appointment;
        if (
          !appointment ||
          (reminder.purpose === 'CANCELLED' ? appointment.status !== 'CANCELLED' : (
          appointment.status === 'CANCELLED' ||
          appointment.status === 'COMPLETED' ||
          appointment.status === 'NO_SHOW' ||
          appointment.endTime.getTime() <= now.getTime()))
        ) {
          await this.prisma.appointmentReminder.update({
            where: { id: reminder.id },
            data: {
              status: ReminderStatus.CANCELLED,
              lastError: 'APPOINTMENT_PAST_OR_CLOSED',
            },
          });
          continue;
        }

        const result = await this.send(reminder as any);
        if (result.ok) {
          sent++;
        } else {
          failed++;
          await this.recordFailure(reminder, result);
        }
      }

      if (sent || failed) {
        this.log.log(`یادآوری قرار: ${sent} ارسال، ${failed} ناموفق`);
      }
      return { sent, failed };
    } finally {
      this.dispatching = false;
    }
  }

  private async send(reminder: any): Promise<{
    ok: boolean;
    detail?: string;
    permanent?: boolean;
    smsMessageId?: string;
    emailMessageId?: string;
  }> {
    if (reminder.channel === 'SMS') {
      return this.sendSms(reminder);
    }
    return this.sendEmail(reminder);
  }

  private async sendSms(reminder: any): Promise<{
    ok: boolean;
    detail?: string;
    permanent?: boolean;
    smsMessageId?: string;
  }> {
    const resolved = this.resolveRecipientPhone(reminder.appointment);
    if (!resolved.phone) {
      return {
        ok: false,
        detail: resolved.optOut ? 'CUSTOMER_SMS_OPT_OUT' : 'NO_MOBILE',
        permanent: true,
      };
    }
    const body = await this.renderBody(reminder, 'SMS');
    const result = await this.smsSender.sendText(resolved.phone, body);

    const sms = await this.prisma.smsMessage.create({
      data: {
        phone: resolved.phone,
        body,
        status: result.ok ? SmsStatus.SENT : SmsStatus.FAILED,
        provider: result.provider,
        providerId: result.providerId ?? null,
        error: result.ok ? null : result.detail ?? 'ارسال ناموفق',
        sentAt: result.ok ? new Date() : null,
      },
    });

    if (result.ok) {
      await this.prisma.appointmentReminder.update({
        where: { id: reminder.id },
        data: {
          smsMessageId: sms.id,
          status: ReminderStatus.SENT,
          sentAt: new Date(),
          lastError: null,
          attemptCount: { increment: 1 },
        },
      });
      return { ok: true, smsMessageId: sms.id };
    }

    return {
      ok: false,
      detail: result.detail ?? 'ارسال ناموفق',
      smsMessageId: sms.id,
    };
  }

  private async sendEmail(reminder: any): Promise<{
    ok: boolean;
    detail?: string;
    permanent?: boolean;
    emailMessageId?: string;
  }> {
    const email = this.primaryGuestEmail(reminder.appointment);
    if (!email) {
      return { ok: false, detail: 'NO_EMAIL', permanent: true };
    }
    const subject = `${reminder.purpose === 'CANCELLED' ? 'لغو ' : ''}قرار «${reminder.appointment.title}»`;
    const body = await this.renderBody(reminder, 'EMAIL');

    const { id } = await this.emailService.queue({
      to: email,
      subject,
      body,
      html: false,
    });

    const result = await this.emailService.sendById(id);

    if (result.ok) {
      await this.prisma.appointmentReminder.update({
        where: { id: reminder.id },
        data: {
          emailMessageId: id,
          status: ReminderStatus.SENT,
          sentAt: new Date(),
          lastError: null,
          attemptCount: { increment: 1 },
        },
      });
      return { ok: true, emailMessageId: id };
    }

    return {
      ok: false,
      detail: result.detail ?? 'ارسال ناموفق',
      emailMessageId: id,
    };
  }

  private async recordFailure(
    reminder: { id: string; attemptCount?: number },
    result: {
      detail?: string;
      permanent?: boolean;
      smsMessageId?: string;
      emailMessageId?: string;
    },
  ) {
    const nextAttempts = (reminder.attemptCount ?? 0) + 1;
    const terminal = Boolean(result.permanent) || nextAttempts >= MAX_ATTEMPTS;
    const backoffMs = Math.pow(2, nextAttempts) * 30_000;

    await this.prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        attemptCount: nextAttempts,
        lastError: result.detail ?? 'ناموفق',
        ...(result.smsMessageId ? { smsMessageId: result.smsMessageId } : {}),
        ...(result.emailMessageId
          ? { emailMessageId: result.emailMessageId }
          : {}),
        ...(terminal
          ? { status: ReminderStatus.FAILED }
          : {
              status: ReminderStatus.QUEUED,
              scheduledFor: new Date(Date.now() + backoffMs),
            }),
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
    if (reminders.length === 0) {
      this.receiptCursor = null;
      return { checked: 0, delivered: 0, failed: 0, pending: 0 };
    }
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
    if (this.reconciling) return;
    this.reconciling = true;
    try {
      await this.reconcileDeliveryReceipts();
    } catch (e: any) {
      this.log.warn(`تطبیق رسید قرار شکست خورد: ${e?.message ?? e}`);
    } finally {
      this.reconciling = false;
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
    const templateKey = purposeMap[reminder.purpose] ?? 'appointment_reminder';

    const template = await this.prisma.smsTemplate
      .findUnique({ where: { key: templateKey } })
      .catch(() => null);
    const body = template?.body ?? (reminder.purpose === 'CANCELLED'
      ? 'قرار «{title}» در تاریخ {date} ساعت {time} لغو شد.'
      : 'قرار «{title}» در تاریخ {date} ساعت {time}.');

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

    const guest = appointment.guests?.find((g: any) => channel === 'EMAIL'
      ? g.email && g.email === this.primaryGuestEmail(appointment) : /^09\d{9}$/.test(normalizePhone(g.phone) ?? ''));
    const customerFullName = appointment.customer
      ? [appointment.customer.firstName, appointment.customer.lastName]
          .filter(Boolean)
          .join(' ')
      : '';
    const customer =
      guest?.name ??
      (customerFullName || appointment.crmLead?.contactName || '');

    const shop = await this.prisma.shopSettings?.findUnique({
      where: { id: 'singleton' }, select: { name: true },
    });
    const rendered = renderTemplate(body, {
      customer,
      title: appointment.title,
      date,
      time,
      shop: shop?.name || 'کاردو',
    });
    const base = process.env.WEB_PUBLIC_URL?.replace(/\/+$/, '');
    if (!guest?.id || !base || reminder.purpose === 'CANCELLED') return rendered;
    // Share only links already authorized for this recipient.
    const lines = [rendered];
    for (const [purpose, label] of Object.entries({ CONFIRM: 'تأیید', CANCEL: 'لغو', RESCHEDULE: 'تغییر زمان' })) {
      const link = appointment.bookingLinks?.find((item: any) => item.purpose === purpose &&
        (item.guestId === guest.id || (!item.guestId && appointment.guests.length === 1)));
      if (link) lines.push(label + ' ' + base + '/book/' + encodeURIComponent(link.token));
    }
    return lines.join('\n');
  }

  private resolveRecipientPhone(appointment: any): {
    phone: string | null;
    optOut?: boolean;
  } {
    // ۱. شمارهٔ مهمان بیرونی
    const guests = appointment.guests ?? [];
    for (const g of guests) {
      const phone = normalizePhone(g.phone);
      if (phone && /^09\d{9}$/.test(phone)) return { phone };
    }

    // ۲. شمارهٔ پروندهٔ مشتری (با احترام به عدم دریافت پیامک)
    if (appointment.customer) {
      if (appointment.customer.smsOptOut) {
        return { phone: null, optOut: true };
      }
      const phones = [...(appointment.customer.phones ?? [])].sort(
        (a: any, b: any) => Number(Boolean(b?.isPrimary)) - Number(Boolean(a?.isPrimary)),
      );
      for (const p of phones) {
        const phone = normalizePhone(p?.phone);
        if (phone && /^09\d{9}$/.test(phone)) return { phone };
      }
    }

    // ۳. شمارهٔ تماس سرنخ CRM
    if (appointment.crmLead?.contactPhone) {
      const phone = normalizePhone(appointment.crmLead.contactPhone);
      if (phone && /^09\d{9}$/.test(phone)) return { phone };
    }

    return { phone: null };
  }

  private primaryGuestEmail(appointment: any): string | null {
    const guests = appointment.guests ?? [];
    for (const g of guests) {
      if (g.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email)) return g.email;
    }
    return null;
  }
}
