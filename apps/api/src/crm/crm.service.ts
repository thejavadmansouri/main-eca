import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  jalaliYearOf,
  nextTicketNumber,
  ticketPrefix,
} from '../common/ticket-number';
import { notifyTicketAssignee } from '../common/ticket-notifications';
import {
  CRM_STAGES,
  CreateCrmLeadDto,
  UpdateCrmLeadDto,
  UpdateLeadStageDto,
  AddLeadActivityDto,
  CreateTicketDto,
  ReplyTicketDto,
} from './dto/crm.dto';

function paging({ page, pageSize }: { page?: number; pageSize?: number }): { skip?: number; take?: number } {
  if (!pageSize && !page) return {};
  const take = Math.min(100, Math.max(1, Math.floor(pageSize || 25)));
  const index = Math.min(1000000, Math.max(0, Math.floor(page || 1) - 1));
  return { skip: index * take, take };
}

export interface LeadFilters {
  page?: number;
  pageSize?: number;
  stage?: string;
  search?: string;
  customerId?: string;
  assignedUserId?: string;
  priority?: string;
  includeArchived?: boolean;
}

export interface TicketFilters {
  page?: number;
  pageSize?: number;
  customerId?: string;
  status?: string;
  priority?: string;
  category?: string;
  assignedUserId?: string;
  search?: string;
}

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly leadInclude = {
    customer: {
      select: { id: true, firstName: true, lastName: true, creditLimit: true },
    },
    assignedUser: {
      select: { id: true, fullName: true, username: true },
    },
  } satisfies Prisma.CrmLeadInclude;

  private readonly ticketInclude = {
    customer: {
      select: { id: true, firstName: true, lastName: true },
    },
    assignedUser: {
      select: { id: true, fullName: true },
    },
    messages: {
      orderBy: { createdAt: 'asc' },
    },
  } satisfies Prisma.CustomerTicketInclude;

  // ───────────────────────── پایپ‌لاین فروش و لیدها (Leads & Deals) ─────────────────────────

  async getLeads(filters: LeadFilters = {}) {
    const term = filters.search?.trim();
    const leads = await this.prisma.crmLead.findMany({
      where: {
        ...(filters.includeArchived ? {} : { archivedAt: null }),
        ...(filters.stage ? { stage: filters.stage } : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
        ...(filters.assignedUserId
          ? { assignedUserId: filters.assignedUserId }
          : {}),
        ...(filters.priority ? { priority: filters.priority } : {}),
        ...(term
          ? {
              OR: [
                { title: { contains: term, mode: 'insensitive' } },
                { contactName: { contains: term, mode: 'insensitive' } },
                { contactPhone: { contains: term } },
                { notes: { contains: term, mode: 'insensitive' } },
                { lostReason: { contains: term, mode: 'insensitive' } },
                {
                  customer: {
                    is: {
                      OR: [
                        { firstName: { contains: term, mode: 'insensitive' } },
                        { lastName: { contains: term, mode: 'insensitive' } },
                        { searchName: { contains: term, mode: 'insensitive' } },
                        {
                          phones: {
                            some: { phone: { contains: term } },
                          },
                        },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
      },
      ...paging(filters),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        ...this.leadInclude,
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        appointments: {
          orderBy: { startTime: 'asc' },
          take: 5,
          select: {
            id: true,
            title: true,
            startTime: true,
            endTime: true,
            status: true,
            type: { select: { title: true, color: true } },
          },
        },
      },
    });
    if (!leads.length) return [];
    // Keep daily completion independent of the five most recent activities.
    const actions = await this.prisma.crmLeadActivity.findMany({
      where: {
        leadId: { in: leads.map(l => l.id) },
        activityType: { in: ['AGENDA_DONE', 'AGENDA_REOPEN'] },
        createdAt: { gte: new Date(Date.now() - 48 * 3600_000) },
      },
      orderBy: { createdAt: 'desc' },
      distinct: ['leadId'],
      select: { leadId: true, activityType: true, createdAt: true },
    });
    const byLead = new Map(actions.map(a => [a.leadId, a]));
    return leads.map(l => ({ ...l, agendaAction: byLead.get(l.id) ?? null }));
  }

  async getLeadById(id: string) {
    const lead = await this.prisma.crmLead.findUnique({
      where: { id },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true, username: true } },
        activities: { orderBy: { createdAt: 'desc' } },
        appointments: {
          orderBy: { startTime: 'desc' },
          take: 20,
          select: {
            id: true,
            title: true,
            startTime: true,
            endTime: true,
            status: true,
            outcome: true,
            type: { select: { title: true, color: true } },
            responsibleUser: { select: { id: true, fullName: true } },
          },
        },
      },
    });
    if (!lead) throw new NotFoundException('سرنخ یا معامله یافت نشد.');
    return lead;
  }

  async createLead(dto: CreateCrmLeadDto, operatorName?: string) {
    const customerId = await this.resolveCustomerId(dto.customerId);
    const assignedUserId = await this.resolveAssignableUser(dto.assignedUserId);
    const sourceTranscript = dto.sourceTranscript?.trim() || null;

    return this.prisma.crmLead.create({
      data: {
        title: dto.title.trim(),
        customerId,
        contactName: dto.contactName.trim(),
        contactPhone: dto.contactPhone.trim(),
        stage: dto.stage || 'LEAD',
        estimatedValue: dto.estimatedValue || 0,
        probability: dto.probability !== undefined ? dto.probability : 50,
        nextFollowUp: this.parseDate(dto.nextFollowUp) ?? null,
        expectedCloseDate: this.parseDate(dto.expectedCloseDate) ?? null,
        assignedUserId,
        notes: dto.notes?.trim() || null,
        source: dto.source || (sourceTranscript ? 'VOICE' : null),
        sourceTranscript,
        priority: dto.priority || 'NORMAL',
        activities: {
          create: {
            activityType: 'NOTE',
            title: 'ثبت پرونده سرنخ جدید در CRM',
            description:
              dto.notes || 'پروژه جدید جهت پیگیری در قیف فروش ایجاد شد.',
            operatorName: operatorName || 'واحد فروش و CRM',
          },
        },
      },
      include: this.leadInclude,
    });
  }

  /**
   * ویرایش کامل فرصت فروش.
   *
   * تغییر مرحله/مالک/تاریخ پیگیری در تاریخچه ثبت می‌شود تا پرونده قابل
   * حسابرسی بماند. همهٔ فیلدها اختیاری‌اند و فقط کلیدهای ارسال‌شده عوض
   * می‌شوند؛ بنابراین یک فرم ناقص بقیهٔ داده را پاک نمی‌کند.
   */
  async updateLead(id: string, dto: UpdateCrmLeadDto, operatorName?: string) {
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('سرنخ یافت نشد.');

    const data: Prisma.CrmLeadUncheckedUpdateInput = {};
    const events: Prisma.CrmLeadActivityCreateWithoutLeadInput[] = [];
    const actor = operatorName || 'کارشناس فروش';

    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.contactName !== undefined)
      data.contactName = dto.contactName.trim();
    if (dto.contactPhone !== undefined)
      data.contactPhone = dto.contactPhone.trim();
    if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;
    if (dto.estimatedValue !== undefined)
      data.estimatedValue = dto.estimatedValue;
    if (dto.probability !== undefined) data.probability = dto.probability;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.source !== undefined) data.source = dto.source || null;
    if (dto.sourceTranscript !== undefined)
      data.sourceTranscript = dto.sourceTranscript?.trim() || null;

    if (dto.customerId !== undefined) {
      data.customerId = await this.resolveCustomerId(dto.customerId);
    }

    if (dto.assignedUserId !== undefined) {
      const nextOwner = await this.resolveAssignableUser(dto.assignedUserId);
      data.assignedUserId = nextOwner;
      if (nextOwner !== lead.assignedUserId) {
        const owner = nextOwner
          ? await this.prisma.user.findUnique({
              where: { id: nextOwner },
              select: { fullName: true, username: true },
            })
          : null;
        events.push({
          activityType: 'NOTE',
          title: nextOwner ? 'تخصیص مسئول پیگیری' : 'لغو تخصیص مسئول پیگیری',
          description: nextOwner
            ? `پرونده به «${owner?.fullName || owner?.username || 'کاربر'}» سپرده شد.`
            : 'مسئول پیگیری این پرونده برداشته شد.',
          operatorName: actor,
        });
      }
    }

    if (dto.nextFollowUp !== undefined) {
      data.nextFollowUp = this.parseDate(dto.nextFollowUp) ?? null;
    }

    if (dto.expectedCloseDate !== undefined) {
      data.expectedCloseDate = this.parseDate(dto.expectedCloseDate) ?? null;
    }

    if (dto.lostReason !== undefined) {
      data.lostReason = dto.lostReason?.trim() || null;
    }

    if (dto.stage !== undefined && dto.stage !== lead.stage) {
      data.stage = dto.stage;
      // دلیل باخت فقط برای معاملهٔ باخت‌خورده معنا دارد.
      if (dto.stage !== 'LOST' && dto.lostReason === undefined) {
        data.lostReason = null;
      }
      events.push({
        activityType: 'STATUS_CHANGE',
        title: `تغییر مرحله از ${lead.stage} به ${dto.stage}`,
        description: `مرحله معامله از «${lead.stage}» به «${dto.stage}» تغییر یافت.`,
        operatorName: actor,
      });
    }

    if (dto.probability !== undefined && dto.probability !== lead.probability) {
      events.push({
        activityType: 'NOTE',
        title: 'به‌روزرسانی احتمال برد',
        description: `احتمال برد از ${lead.probability}٪ به ${dto.probability}٪ تغییر کرد.`,
        operatorName: actor,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.crmLead.update({
        where: { id },
        data,
        include: this.leadInclude,
      });
      if (events.length) {
        await tx.crmLeadActivity.createMany({
          data: events.map((event) => ({ ...event, leadId: id })),
        });
      }
      return updated;
    });
  }

  async updateLeadStage(id: string, dto: UpdateLeadStageDto) {
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('سرنخ یافت نشد.');

    const oldStage = lead.stage;
    const newStage = dto.stage;

    if (oldStage === newStage) {
      return this.prisma.crmLead.findUnique({
        where: { id },
        include: this.leadInclude,
      });
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.crmLead.update({
        where: { id },
        data: {
          stage: newStage,
          ...(newStage !== 'LOST' ? { lostReason: null } : {}),
        },
        include: this.leadInclude,
      }),
      this.prisma.crmLeadActivity.create({
        data: {
          leadId: id,
          activityType: 'STATUS_CHANGE',
          title: `تغییر مرحله از ${oldStage} به ${newStage}`,
          description:
            dto.notes || `مرحله معامله به «${newStage}» انتقال یافت.`,
          operatorName: dto.operatorName || 'کارشناس فروش',
        },
      }),
    ]);

    return updated;
  }

  async addLeadActivity(leadId: string, dto: AddLeadActivityDto) {
    const lead = await this.prisma.crmLead.findUnique({
      where: { id: leadId },
    });
    if (!lead) throw new NotFoundException('سرنخ یافت نشد.');

    return this.prisma.crmLeadActivity.create({
      data: {
        leadId,
        activityType: dto.activityType,
        title: dto.title,
        description: dto.description,
        operatorName: dto.operatorName || 'کارشناس پیگیری',
      },
    });
  }

  /** بایگانی نرم — رکورد و تاریخچه‌اش حفظ می‌شود. */
  async archiveLead(id: string, operatorName?: string) {
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('سرنخ یافت نشد.');
    if (lead.archivedAt) {
      return this.prisma.crmLead.findUnique({
        where: { id },
        include: this.leadInclude,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.crmLead.update({
        where: { id },
        data: { archivedAt: new Date() },
        include: this.leadInclude,
      });
      await tx.crmLeadActivity.create({
        data: {
          leadId: id,
          activityType: 'NOTE',
          title: 'بایگانی پرونده',
          description: 'پرونده از پایپ‌لاین فعال خارج و بایگانی شد.',
          operatorName: operatorName || 'کارشناس فروش',
        },
      });
      return updated;
    });
  }

  /** بازگرداندن از بایگانی به پایپ‌لاین فعال. */
  async restoreLead(id: string, operatorName?: string) {
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('سرنخ یافت نشد.');
    if (!lead.archivedAt) {
      return this.prisma.crmLead.findUnique({
        where: { id },
        include: this.leadInclude,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.crmLead.update({
        where: { id },
        data: { archivedAt: null },
        include: this.leadInclude,
      });
      await tx.crmLeadActivity.create({
        data: {
          leadId: id,
          activityType: 'NOTE',
          title: 'بازگردانی از بایگانی',
          description: 'پرونده دوباره به پایپ‌لاین فعال برگشت.',
          operatorName: operatorName || 'کارشناس فروش',
        },
      });
      return updated;
    });
  }

  /** آمار قیف فروش، پیش‌بینی نقدینگی وزنی و پیگیری‌های سررسیدشده. */
  async getAnalytics(now = new Date()) {
    const leads = await this.prisma.crmLead.findMany({
      where: { archivedAt: null },
      select: {
        id: true,
        stage: true,
        estimatedValue: true,
        probability: true,
        nextFollowUp: true,
      },
    });

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    const totalLeads = leads.length;
    const wonLeads = leads.filter((l) => l.stage === 'WON').length;
    const lostLeads = leads.filter((l) => l.stage === 'LOST').length;
    const activeLeads = leads.filter(
      (l) => l.stage !== 'WON' && l.stage !== 'LOST',
    ).length;
    const closedCount = wonLeads + lostLeads;
    const winRatePercent =
      closedCount > 0 ? Math.round((wonLeads / closedCount) * 100) : 0;

    let totalPipelineValue = 0;
    let weightedForecastValue = 0;
    let followUpsDueToday = 0;
    let followUpsOverdue = 0;

    const stageMap = new Map<
      string,
      { count: number; totalValue: number; weightedValue: number }
    >();
    for (const s of CRM_STAGES) {
      stageMap.set(s, { count: 0, totalValue: 0, weightedValue: 0 });
    }

    for (const lead of leads) {
      const value = Number(lead.estimatedValue || 0);
      const prob = lead.probability ?? 50;
      const weighted = (value * prob) / 100;

      if (lead.stage !== 'LOST') {
        totalPipelineValue += value;
        weightedForecastValue += weighted;
      }

      if (
        lead.stage !== 'WON' &&
        lead.stage !== 'LOST' &&
        lead.nextFollowUp
      ) {
        const dueAt = new Date(lead.nextFollowUp).getTime();
        if (dueAt < startOfToday.getTime()) {
          followUpsOverdue += 1;
        } else if (dueAt <= endOfToday.getTime()) {
          followUpsDueToday += 1;
        }
      }

      const bucket = stageMap.get(lead.stage) ?? {
        count: 0,
        totalValue: 0,
        weightedValue: 0,
      };
      bucket.count += 1;
      bucket.totalValue += value;
      bucket.weightedValue += lead.stage === 'LOST' ? 0 : weighted;
      stageMap.set(lead.stage, bucket);
    }

    const nonLostTotal = Math.max(1, totalLeads - lostLeads);
    const pipelineOrder: string[] = [
      'LEAD',
      'MEASUREMENT',
      'DESIGN_3D',
      'QUOTATION',
      'NEGOTIATION',
      'WON',
    ];

    const byStage = CRM_STAGES.map((stage) => {
      const stats = stageMap.get(stage) ?? {
        count: 0,
        totalValue: 0,
        weightedValue: 0,
      };
      const idx = pipelineOrder.indexOf(stage);
      let conversionRatePercent = 0;
      if (totalLeads > 0) {
        if (stage === 'LOST') {
          conversionRatePercent = Math.round((stats.count / totalLeads) * 100);
        } else if (idx >= 0) {
          const reachedCount = pipelineOrder
            .slice(idx)
            .reduce(
              (sum, st) => sum + (stageMap.get(st)?.count ?? 0),
              0,
            );
          conversionRatePercent = Math.round((reachedCount / nonLostTotal) * 100);
        }
      }
      return {
        stage,
        count: stats.count,
        totalValue: Math.round(stats.totalValue),
        weightedValue: Math.round(stats.weightedValue),
        conversionRatePercent,
      };
    });

    return {
      totalLeads,
      activeLeads,
      wonLeads,
      lostLeads,
      winRatePercent,
      totalPipelineValue: Math.round(totalPipelineValue),
      weightedForecastValue: Math.round(weightedForecastValue),
      followUpsDueToday,
      followUpsOverdue,
      followUpsDueCount: followUpsDueToday + followUpsOverdue,
      byStage,
    };
  }

  // ───────────────────────── تیکت‌های پشتیبانی و گارانتی دیجیتال (Tickets) ─────────────────────────

  async getTickets(filters: TicketFilters = {}) {
    const term = filters.search?.trim();
    return this.prisma.customerTicket.findMany({
      where: {
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.priority ? { priority: filters.priority } : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.assignedUserId
          ? { assignedUserId: filters.assignedUserId }
          : {}),
        ...(term
          ? {
              OR: [
                { ticketNumber: { contains: term, mode: 'insensitive' } },
                { subject: { contains: term, mode: 'insensitive' } },
                {
                  customer: {
                    is: {
                      OR: [
                        { firstName: { contains: term, mode: 'insensitive' } },
                        { lastName: { contains: term, mode: 'insensitive' } },
                        { searchName: { contains: term, mode: 'insensitive' } },
                        { phones: { some: { phone: { contains: term } } } },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
      },
      ...paging(filters),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: this.ticketInclude,
    });
  }

  async createTicket(dto: CreateTicketDto, senderName = 'مشتری') {
    const initialMessage = dto.initialMessage ?? dto.message;
    if (!initialMessage?.trim()) {
      throw new BadRequestException('متن اولیهٔ تیکت را وارد کنید.');
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
      select: { id: true },
    });
    if (!customer) {
      throw new BadRequestException('مشتری انتخاب‌شده معتبر نیست.');
    }

    const assignedUserId = await this.resolveAssignableUser(dto.assignedUserId);

    const ticket = await this.createTicketWithSafeNumber({
      customerId: dto.customerId,
      orderId: dto.orderId || null,
      subject: dto.subject.trim(),
      priority: dto.priority || 'NORMAL',
      category: dto.category || null,
      status: 'OPEN',
      warrantyCovered: dto.warrantyCovered || false,
      assignedUserId,
      messages: {
        create: {
          senderType: 'CLIENT',
          senderName,
          message: initialMessage.trim(),
          photos: dto.photos || [],
          isInternal: false,
        },
      },
    });

    await notifyTicketAssignee(this.prisma, {
      recipientId: ticket.assignedUserId,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      title: 'تیکت پشتیبانی جدید',
    });

    return ticket;
  }

  async replyTicket(ticketId: string, dto: ReplyTicketDto) {
    const ticket = await this.prisma.customerTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('تیکت پشتیبانی یافت نشد.');

    const isInternal = dto.isInternal === true;
    if (!isInternal && ticket.status === 'CLOSED') {
      throw new BadRequestException(
        'این تیکت بسته شده است؛ برای ارسال پاسخ ابتدا آن را بازگشایی کنید یا تیکت جدید ثبت نمایید.',
      );
    }

    const data: Prisma.CustomerTicketUpdateInput = {};

    // یادداشت داخلی هیچ اثری روی وضعیت و SLA ندارد؛ پاسخ علنی مهر حل/بسته‌شدن قبلی را پاک می‌کند.
    if (!isInternal) {
      data.resolvedAt = null;
      data.closedAt = null;
      if (dto.senderType === 'STAFF') {
        data.status = 'WAITING_CUSTOMER';
        if (!ticket.firstResponseAt) data.firstResponseAt = new Date();
      } else if (dto.senderType === 'CLIENT') {
        data.status = 'IN_PROGRESS';
      }
    }

    const [msg] = await this.prisma.$transaction([
      this.prisma.customerTicketMessage.create({
        data: {
          ticketId,
          senderType: dto.senderType,
          senderName: dto.senderName,
          message: dto.message,
          photos: dto.photos || [],
          isInternal,
        },
      }),
      this.prisma.customerTicket.update({
        where: { id: ticketId },
        data,
      }),
    ]);

    if (!isInternal && dto.senderType === 'CLIENT') {
      await notifyTicketAssignee(this.prisma, {
        recipientId: ticket.assignedUserId,
        ticketNumber: ticket.ticketNumber,
        subject: ticket.subject,
        title: 'پاسخ جدید مشتری در تیکت',
      });
    }

    return msg;
  }

  async updateTicket(ticketId: string, dto: UpdateTicketDtoLike) {
    const ticket = await this.prisma.customerTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('تیکت پشتیبانی یافت نشد.');

    const data: Prisma.CustomerTicketUncheckedUpdateInput = {};
    if (dto.subject !== undefined) data.subject = dto.subject.trim();
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.category !== undefined) data.category = dto.category || null;
    if (dto.assignedUserId !== undefined) {
      data.assignedUserId = await this.resolveAssignableUser(
        dto.assignedUserId,
      );
    }

    return this.prisma.customerTicket.update({
      where: { id: ticketId },
      data,
      include: this.ticketInclude,
    });
  }

  async updateTicketStatus(ticketId: string, status: string) {
    const ticket = await this.prisma.customerTicket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket) throw new NotFoundException('تیکت پشتیبانی یافت نشد.');

    const now = new Date();
    const data: Prisma.CustomerTicketUncheckedUpdateInput = { status };

    if (status === 'RESOLVED') {
      data.resolvedAt = ticket.resolvedAt ?? now;
      data.closedAt = null;
    } else if (status === 'CLOSED') {
      data.closedAt = now;
      data.resolvedAt = ticket.resolvedAt ?? now;
    } else {
      // بازگشایی یا ادامهٔ کار — مهرهای پایان پاک می‌شوند.
      data.resolvedAt = null;
      data.closedAt = null;
    }

    return this.prisma.customerTicket.update({
      where: { id: ticketId },
      data,
      include: this.ticketInclude,
    });
  }

  /** کاربران قابل تخصیص به پرونده یا تیکت. */
  async listAssignees() {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: { in: ['ADMIN', 'MANAGER', 'SALES'] } },
          // کارمند عادی هم با مجوز صریح CRM قابل تخصیص است.
          { permissions: { hasSome: ['crm:view', 'crm:manage', '*'] } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        role: true,
      },
      orderBy: { fullName: 'asc' },
    });
  }

  // ───────────────────────── کمکی‌ها ─────────────────────────

  private async createTicketWithSafeNumber(
    data: Omit<Prisma.CustomerTicketUncheckedCreateInput, 'ticketNumber'>,
  ) {
    const year = jalaliYearOf();
    const prefix = ticketPrefix(year);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.prisma.customerTicket.findMany({
        where: { ticketNumber: { startsWith: prefix } },
        select: { ticketNumber: true },
      });
      const ticketNumber = nextTicketNumber(
        existing.map((row) => row.ticketNumber),
        year,
      );

      try {
        return await this.prisma.customerTicket.create({
          data: { ...data, ticketNumber },
          include: this.ticketInclude,
        });
      } catch (error) {
        if (this.isUniqueViolation(error)) continue;
        throw error;
      }
    }

    throw new ConflictException(
      'شماره‌گذاری تیکت با ترافیک هم‌زمان برخورد کرد؛ لطفاً دوباره تلاش کنید.',
    );
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  /** `""`/`null` → بدون مشتری؛ شناسهٔ نامعتبر → خطای ۴۰۰ (نه ۵۰۰). */
  private async resolveCustomerId(
    value?: string | null,
  ): Promise<string | null> {
    const id = value?.trim();
    if (!id) return null;
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!customer) {
      throw new BadRequestException('مشتری انتخاب‌شده معتبر نیست.');
    }
    return id;
  }

  /** فقط کاربر فعال قابل تخصیص است. */
  private async resolveAssignableUser(
    value?: string | null,
  ): Promise<string | null> {
    const id = value?.trim();
    if (!id) return null;
    const user = await this.prisma.user.findFirst({
      where: { id, isActive: true },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException('کاربر انتخاب‌شده معتبر یا فعال نیست.');
    }
    return id;
  }

  /** رشتهٔ تاریخ → Date؛ رشتهٔ خالی → null؛ مقدار نامعتبر → ۴۰۰. */
  private parseDate(value?: string | null): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value.trim() === '') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('تاریخ واردشده معتبر نیست.');
    }
    return date;
  }
}

/** شکل ورودی ویرایش تیکت — برای جلوگیری از وابستگی حلقه‌ای با DTO. */
export interface UpdateTicketDtoLike {
  subject?: string;
  priority?: string;
  category?: string | null;
  assignedUserId?: string | null;
}
