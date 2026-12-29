import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from '../sms/sms-sender';
import { EventsGateway } from '../realtime/events.gateway';

/**
 * یادآور خودکار سررسید نگهداری — هر روز ساعت ۸ صبح:
 * ① برنامه‌های سرویس دوره‌ای دستگاه که سررسیدند (روغن‌کاری، بازدید، کالیبراسیون و…)
 * ② برنامه‌های نگهداری ابزار (تیغ/مته)
 *
 * برای هر مورد: اعلان درون‌برنامه‌ای به مدیران و پرسنل مسئول + پیامک به
 * پرسنل مسئول (اگر سرویس پیامک فعال باشد؛ در حالت console فقط لاگ می‌شود).
 * تکرارِ روزانه‌ی همان هشدار فیلتر می‌شود — هر رویداد در ۲۴ ساعت یک بار.
 */
@Injectable()
export class MaintenanceReminderService {
  private readonly logger = new Logger(MaintenanceReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
    private readonly events: EventsGateway,
  ) {}

  /** سررسیدِ برنامهٔ USAGE/DAYS — همان قاعدهٔ محاسبهٔ سررسید UI */
  private isDue(
    plan: {
      intervalType: string;
      intervalAmount: number;
      lastDoneAt?: Date | null;
      lastDoneUsage?: number | null;
      createdAt?: Date;
    },
    currentUsage: number,
    now: Date,
  ): boolean {
    if (plan.intervalType === 'USAGE') {
      const base = plan.lastDoneUsage ?? 0;
      return Math.max(0, currentUsage - base) >= plan.intervalAmount;
    }
    const base =
      (plan.lastDoneAt ? new Date(plan.lastDoneAt) : null)?.getTime() ??
      (plan.createdAt ? new Date(plan.createdAt) : null)?.getTime() ??
      now.getTime();
    return now.getTime() - base >= plan.intervalAmount * 86_400_000;
  }

  /** تکراری‌نبودن: همین عنوان در ۲۴ ساعت گذشته اعلان شده؟ */
  private async alreadyNotifiedToday(title: string): Promise<boolean> {
    const recent = await this.prisma.staffNotification.findFirst({
      where: { title, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
      select: { id: true },
    });
    return !!recent;
  }

  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async remindDueMaintenance() {
    return this.runReminderCycle();
  }

  /** اجرای دستی چرخهٔ یادآور (برای تست و دکمهٔ مدیر) */
  async runReminderCycle() {
    const now = new Date();
    const machineNotifications: string[] = [];
    const toolNotifications: string[] = [];
    let smsSent = 0;
    let smsSkipped = 0;

    // گیرنده‌ها: مدیران فعال
    const managers = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] as never } },
      select: { id: true },
    });

    // ① برنامه‌های سرویس دستگاه
    const machinePlans = await this.prisma.machineServicePlan.findMany({
      where: { active: true, machine: { deletedAt: null } },
      include: {
        machine: {
          select: { id: true, code: true, name: true, stationCode: true, currentUsage: true },
        },
        responsible: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            mobile: true,
            user: { select: { id: true } },
          },
        },
      },
    });

    for (const plan of machinePlans) {
      if (!this.isDue(plan, plan.machine.currentUsage, now)) continue;

      const title = `سرویس سررسید: ${plan.title} — ${plan.machine.name}`;
      if (await this.alreadyNotifiedToday(title)) continue;

      const partsArr = Array.isArray(plan.partsToReplace)
        ? (plan.partsToReplace as Array<{ name?: string; quantity?: number }>)
        : [];
      const details: string[] = [];
      if (plan.oilSpec) details.push(`روغن: ${plan.oilSpec}`);
      if (partsArr.length) {
        details.push(
          `قطعات: ${partsArr.map((p) => `${p.name ?? 'قطعه'}×${p.quantity ?? 1}`).join('، ')}`,
        );
      }
      const detailSuffix = details.length ? ` (${details.join(' | ')})` : '';
      const message = `«${plan.title}» روی دستگاه ${plan.machine.name} (${plan.machine.code}) سررسید شده است${detailSuffix}. لطفاً از پروندهٔ دستگاه اجرا کنید.`;

      const recipients = new Set<string>(managers.map((u) => u.id));
      if (plan.responsible?.user?.id) recipients.add(plan.responsible.user.id);

      await this.prisma.staffNotification.createMany({
        data: [...recipients].map((recipientId) => ({
          recipientId,
          title,
          message,
          type: 'WARNING',
          linkUrl: `/admin/machines/${plan.machine.id}`,
        })),
      });
      machineNotifications.push(`${plan.machine.code} — ${plan.title}`);

      // پیامک به پرسنل مسئول
      if (plan.responsible?.mobile) {
        const result = await this.sms.sendText(
          plan.responsible.mobile,
          `${message} — کاردو`,
        );
        if (result.ok) smsSent += 1;
        else smsSkipped += 1;
      }
    }

    // ② برنامه‌های نگهداری ابزار
    const toolPlans = await this.prisma.toolMaintenance.findMany({
      where: { active: true, tool: { deletedAt: null } },
      include: {
        tool: {
          select: { assignedEmployee: { select: { user: { select: { id: true } } } }, id: true, code: true, name: true, currentUsage: true, unit: true },
        },
      },
    });

    for (const plan of toolPlans) {
      if (!this.isDue(plan, plan.tool.currentUsage, now)) continue;

      const title = `نگهداری سررسید: ${plan.title} — ${plan.tool.name}`;
      if (await this.alreadyNotifiedToday(title)) continue;

      const message = `«${plan.title}» روی ابزار ${plan.tool.name} (${plan.tool.code}) سررسید شده است.`;

      await this.prisma.staffNotification.createMany({
        data: Array.from(new Set([...managers.map(u => u.id), ...(plan.tool.assignedEmployee?.user ? [plan.tool.assignedEmployee.user.id] : [])])).map(recipientId => ({
          recipientId,
          title,
          message,
          type: 'WARNING',
          linkUrl: `/admin/wood-industry/tools/${plan.tool.id}`,
        })),
      });
      toolNotifications.push(`${plan.tool.code} — ${plan.title}`);
    }

    // push سبک realtime تا زنگ اعلان‌ها تازه شود
    try {
      this.events.broadcast({ type: 'tool.changed' });
      if (machineNotifications.length) {
        this.events.broadcast({ type: 'machine.changed', machineId: null } as never);
      }
    } catch {
      // realtime مرگبار نیست
    }

    const summary = {
      at: now.toISOString(),
      machineReminders: machineNotifications.length,
      toolReminders: toolNotifications.length,
      smsSent,
      smsSkipped,
      machineNotifications,
      toolNotifications,
    };
    if (machineNotifications.length || toolNotifications.length) {
      this.logger.log(
        `یادآور نگهداری: ${summary.machineReminders} دستگاه، ${summary.toolReminders} ابزار — پیامک: ${smsSent}`,
      );
    } else {
      this.logger.log('یادآور نگهداری: مورد سررسیدی نبود.');
    }
    return summary;
  }
}
