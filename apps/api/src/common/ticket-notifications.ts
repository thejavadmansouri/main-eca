import type { PrismaService } from '../prisma/prisma.service';

/**
 * اعلان درون‌برنامه‌ای برای مسئول تیکت.
 *
 * - اگر تیکت مسئول نداشته باشد، هیچ کاری نمی‌کند.
 * - خطای اعلان هرگز نباید ثبت تیکت یا پاسخ را شکست دهد؛ بنابراین بلعیده می‌شود.
 */
export async function notifyTicketAssignee(
  prisma: PrismaService,
  input: {
    recipientId?: string | null;
    ticketNumber: string;
    subject: string;
    title: string;
  },
): Promise<void> {
  if (!input.recipientId) return;

  try {
    await prisma.staffNotification.create({
      data: {
        recipientId: input.recipientId,
        title: input.title,
        message: `تیکت #${input.ticketNumber} — ${input.subject}`,
        type: 'TASK',
        linkUrl: '/admin/crm',
      },
    });
  } catch {
    // اعلان «بهترین تلاش» است؛ شکست آن نباید عملیات اصلی را متوقف کند.
  }
}
