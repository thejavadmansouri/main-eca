import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CustomerClubService } from '../customer-club/customer-club.service';
import { CrmService } from './crm.service';
import { SmsService } from '../sms/sms.service';
import {
  CreateAfterSalesFollowUpDto,
  RecordInstallSchedulingDto,
  SubmitSatisfactionDto,
  RecordReactivationOutcomeDto,
} from './dto/after-sales.dto';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export interface AfterSalesFilters {
  type?: string;
  status?: string;
  priority?: string;
  assignedUserId?: string;
  customerId?: string;
  search?: string;
  includeCompleted?: boolean;
}

@Injectable()
export class AfterSalesService {
  private readonly logger = new Logger(AfterSalesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly customerClub: CustomerClubService,
    private readonly crmService: CrmService,
    @Optional() private readonly smsService?: SmsService,
  ) {}

  private readonly followUpInclude = {
    customer: {
      select: {
        id: true,
        firstName: true,
        lastName: true,
        address: true,
        clubStatus: true,
        clubJoinedAt: true,
        loyaltyPoints: true,
        lastActivityAt: true,
        lastFollowUpAt: true,
        lastSatisfactionScore: true,
        loyaltyTier: { select: { id: true, name: true, color: true } },
        category: { select: { id: true, name: true } },
        phones: {
          orderBy: [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }],
          take: 2,
          select: { phone: true, isPrimary: true },
        },
      },
    },
    productionOrder: {
      select: {
        id: true,
        code: true,
        projectTitle: true,
        currentStage: true,
        status: true,
        trackingToken: true,
        deliveryAddress: true,
        customerPhone: true,
        assignedInstaller: true,
      },
    },
    installationOrder: {
      select: {
        id: true,
        orderNumber: true,
        status: true,
        scheduledDate: true,
        actualCompletedDate: true,
        installerLead: true,
        driverName: true,
        projectAddress: true,
      },
    },
    assignedUser: {
      select: { id: true, fullName: true, username: true },
    },
    autoTicket: {
      select: { id: true, ticketNumber: true, status: true, priority: true },
    },
  };

  async listFollowUps(filters: AfterSalesFilters = {}) {
    const term = filters.search?.trim();
    const openStatuses = ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'];

    const rows = await this.prisma.afterSalesFollowUp.findMany({
      where: {
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.status
          ? { status: filters.status }
          : filters.includeCompleted
            ? {}
            : { status: { in: openStatuses } }),
        ...(filters.priority ? { priority: filters.priority } : {}),
        ...(filters.assignedUserId ? { assignedUserId: filters.assignedUserId } : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
        ...(term
          ? {
              OR: [
                { outcomeNotes: { contains: term, mode: 'insensitive' } },
                { feedbackComment: { contains: term, mode: 'insensitive' } },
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
                {
                  productionOrder: {
                    is: {
                      OR: [
                        { code: { contains: term, mode: 'insensitive' } },
                        { projectTitle: { contains: term, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: this.followUpInclude,
      orderBy: [{ priorityScore: 'desc' }, { dueAt: 'asc' }],
    });

    const priorityRank: Record<string, number> = {
      URGENT: 4,
      HIGH: 3,
      NORMAL: 2,
      LOW: 1,
    };
    const nowMs = Date.now();

    return rows.sort((a, b) => {
      const aOpen = openStatuses.includes(a.status);
      const bOpen = openStatuses.includes(b.status);
      if (aOpen !== bOpen) return aOpen ? -1 : 1;

      const aOverdue = aOpen && new Date(a.dueAt).getTime() <= nowMs;
      const bOverdue = bOpen && new Date(b.dueAt).getTime() <= nowMs;
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

      const pDiff = (priorityRank[b.priority] ?? 0) - (priorityRank[a.priority] ?? 0);
      if (pDiff !== 0) return pDiff;

      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    });
  }

  async getSummary() {
    const now = new Date();
    const openStatuses = ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'];

    const [
      pendingInstallScheduling,
      pendingSatisfaction,
      pendingReactivation,
      overdueCount,
      dissatisfiedOpenCount,
      satisfactionAgg,
      clubEnrolledCount,
      dormantPriorityCount,
    ] = await Promise.all([
      this.prisma.afterSalesFollowUp.count({
        where: { type: 'INSTALL_SCHEDULING', status: { in: openStatuses } },
      }),
      this.prisma.afterSalesFollowUp.count({
        where: { type: 'POST_INSTALL_SATISFACTION', status: { in: openStatuses } },
      }),
      this.prisma.afterSalesFollowUp.count({
        where: { type: 'DORMANT_REACTIVATION', status: { in: openStatuses } },
      }),
      this.prisma.afterSalesFollowUp.count({
        where: { status: { in: openStatuses }, dueAt: { lte: now } },
      }),
      this.prisma.afterSalesFollowUp.count({
        where: {
          satisfactionScore: { lte: 3 },
          autoTicket: {
            is: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'] } },
          },
        },
      }),
      this.prisma.afterSalesFollowUp.aggregate({
        where: { satisfactionScore: { not: null } },
        _avg: { satisfactionScore: true },
        _count: true,
      }),
      this.prisma.customer.count({
        where: { isActive: true, clubStatus: { not: 'NOT_ENROLLED' } },
      }),
      this.prisma.customer.count({
        where: { isActive: true, clubStatus: { in: ['AT_RISK', 'DORMANT'] } },
      }),
    ]);

    return {
      pendingInstallScheduling,
      pendingSatisfaction,
      pendingReactivation,
      overdueCount,
      dissatisfiedOpenCount,
      avgSatisfactionScore:
        satisfactionAgg._avg.satisfactionScore !== null
          ? Number(satisfactionAgg._avg.satisfactionScore.toFixed(2))
          : null,
      satisfactionResponseCount: satisfactionAgg._count,
      clubEnrolledCount,
      dormantPriorityCount,
    };
  }

  async createFollowUp(dto: CreateAfterSalesFollowUpDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
      select: { id: true },
    });
    if (!customer) throw new BadRequestException('مشتری انتخاب‌شده یافت نشد.');

    const priorityScoreMap: Record<string, number> = {
      URGENT: 90,
      HIGH: 75,
      NORMAL: 50,
      LOW: 25,
    };
    const priority = dto.priority || 'NORMAL';

    return this.prisma.afterSalesFollowUp.create({
      data: {
        customerId: dto.customerId,
        productionOrderId: dto.productionOrderId || null,
        installationOrderId: dto.installationOrderId || null,
        assignedUserId: dto.assignedUserId || null,
        type: dto.type,
        priority,
        priorityScore: priorityScoreMap[priority] ?? 50,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : new Date(),
        outcomeNotes: dto.outcomeNotes?.trim() || null,
      },
      include: this.followUpInclude,
    });
  }

  /**
   * قلاب خودکار مرحله آماده نصب: ساخت پیگیری هماهنگی زمان نصب بدون تکرار.
   */
  async ensureInstallSchedulingFollowUp(productionOrderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: productionOrderId },
      select: {
        id: true,
        code: true,
        customerId: true,
        currentStage: true,
        status: true,
        installationOrders: { select: { id: true, status: true } },
      },
    });
    if (!order || !order.customerId) return null;
    if (order.status === 'COMPLETED' || order.status === 'CANCELLED') return null;
    if (order.currentStage === 'INSTALLED') return null;

    // اگر از قبل حکم نصب دارد، نیازی به صف هماهنگی نیست
    if (order.installationOrders && order.installationOrders.length > 0) {
      return null;
    }

    const existing = await this.prisma.afterSalesFollowUp.findFirst({
      where: {
        productionOrderId,
        type: 'INSTALL_SCHEDULING',
        status: { in: ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'] },
      },
    });
    if (existing) return existing;

    return this.prisma.afterSalesFollowUp.create({
      data: {
        customerId: order.customerId,
        productionOrderId: order.id,
        type: 'INSTALL_SCHEDULING',
        status: 'PENDING',
        priority: 'HIGH',
        priorityScore: 80,
        dueAt: new Date(),
        outcomeNotes: `سفارش ${order.code} آماده هماهنگی زمان نصب با کارفرماست.`,
      },
      include: this.followUpInclude,
    });
  }

  /**
   * قلاب خودکار اتمام نصب:
   * ۱) بستن پیگیری هماهنگی نصب
   * ۲) عضویت خودکار در باشگاه مشتریان و پاداش تکمیل نصب
   * ۳) زمان‌بندی پیگیری رضایت‌سنجی پس از نصب (پیش‌فرض ۴۸ ساعت بعد)
   */
  async onInstallationCompleted(params: {
    customerId?: string | null;
    productionOrderId?: string | null;
    installationOrderId?: string | null;
    orderNumber?: string | null;
  }) {
    let customerId = params.customerId ?? null;

    if (!customerId && params.productionOrderId) {
      const po = await this.prisma.productionOrder.findUnique({
        where: { id: params.productionOrderId },
        select: { customerId: true },
      });
      customerId = po?.customerId ?? null;
    }

    if (!customerId && params.installationOrderId) {
      const inst = await this.prisma.installationOrder.findUnique({
        where: { id: params.installationOrderId },
        select: {
          customerId: true,
          productionOrder: { select: { customerId: true } },
        },
      });
      customerId = inst?.customerId ?? inst?.productionOrder?.customerId ?? null;
    }

    if (!customerId) {
      return { handled: false, reason: 'NO_CUSTOMER_ID' };
    }

    const now = new Date();

    // بستن پیگیری‌های باز هماهنگی نصب مربوطه
    if (params.productionOrderId || params.installationOrderId) {
      await this.prisma.afterSalesFollowUp.updateMany({
        where: {
          type: 'INSTALL_SCHEDULING',
          status: { in: ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'] },
          OR: [
            ...(params.productionOrderId
              ? [{ productionOrderId: params.productionOrderId }]
              : []),
            ...(params.installationOrderId
              ? [{ installationOrderId: params.installationOrderId }]
              : []),
          ],
        },
        data: {
          status: 'COMPLETED',
          completedAt: now,
          outcome: 'SCHEDULED_INSTALL',
          ...(params.installationOrderId
            ? { installationOrderId: params.installationOrderId }
            : {}),
        },
      });
    }

    // عضویت خودکار در باشگاه مشتریان
    const clubResult = await this.customerClub.enrollCustomerAfterInstallation(
      customerId,
      {
        productionOrderId: params.productionOrderId,
        installationOrderId: params.installationOrderId,
        orderNumber: params.orderNumber,
      },
    );

    // ساخت پیگیری رضایت‌سنجی پس از نصب بدون تکرار
    const existingSurvey = await this.prisma.afterSalesFollowUp.findFirst({
      where: {
        customerId,
        type: 'POST_INSTALL_SATISFACTION',
        ...(params.installationOrderId
          ? { installationOrderId: params.installationOrderId }
          : params.productionOrderId
            ? { productionOrderId: params.productionOrderId }
            : {}),
      },
    });

    let surveyFollowUp = existingSurvey;
    if (!existingSurvey) {
      const settings = await this.customerClub.getSettings();
      const delayHours = settings.postInstallFollowUpDelayHours ?? 48;
      const dueAt = new Date(now.getTime() + delayHours * MS_PER_HOUR);

      surveyFollowUp = await this.prisma.afterSalesFollowUp.create({
        data: {
          customerId,
          productionOrderId: params.productionOrderId || null,
          installationOrderId: params.installationOrderId || null,
          type: 'POST_INSTALL_SATISFACTION',
          status: 'PENDING',
          priority: 'HIGH',
          priorityScore: 85,
          dueAt,
          outcomeNotes: params.orderNumber
            ? `پیگیری رضایت پس از اتمام نصب (${params.orderNumber})`
            : 'پیگیری رضایت پس از اتمام نصب',
        },
      });
    }

    return {
      handled: true,
      clubResult,
      surveyFollowUpId: surveyFollowUp?.id ?? null,
    };
  }

  /**
   * ثبت نتیجه هماهنگی زمان نصب و تبدیل اختیاری به حکم اعزام نصب.
   */
  async recordInstallScheduling(
    id: string,
    dto: RecordInstallSchedulingDto,
    operatorName?: string,
  ) {
    const followUp = await this.prisma.afterSalesFollowUp.findUnique({
      where: { id },
      include: {
        customer: {
          include: {
            phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], take: 1 },
          },
        },
        productionOrder: true,
      },
    });
    if (!followUp) throw new NotFoundException('ردیف پیگیری یافت نشد.');

    const now = new Date();
    const preferredDate = dto.preferredInstallDate
      ? new Date(dto.preferredInstallDate)
      : followUp.preferredInstallDate;

    let createdInstId = followUp.installationOrderId;
    let createdOrderNumber: string | null = null;

    if (dto.createInstallationOrder) {
      if (!preferredDate) {
        throw new BadRequestException(
          'برای ثبت حکم اعزام نصب، تعیین تاریخ نصب پیشنهادی الزامی است.',
        );
      }

      const count = await this.prisma.installationOrder.count();
      const year = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
        year: 'numeric',
        timeZone: 'Asia/Tehran',
      })
        .formatToParts(now)
        .find((p) => p.type === 'year')!.value;
      const orderNumber = `INST-${year}-${String(count + 1).padStart(4, '0')}`;

      const customerFullName = `${followUp.customer.firstName} ${
        followUp.customer.lastName || ''
      }`.trim();
      const phone =
        dto.contactPhone?.trim() ||
        followUp.productionOrder?.customerPhone ||
        followUp.customer.phones[0]?.phone ||
        '-';
      const address =
        dto.projectAddress?.trim() ||
        followUp.productionOrder?.deliveryAddress ||
        followUp.customer.address ||
        'آدرس ثبت نشده';

      const inst = await this.prisma.installationOrder.create({
        data: {
          orderNumber,
          productionOrderId: followUp.productionOrderId,
          customerId: followUp.customerId,
          projectAddress: address,
          customerName: customerFullName || followUp.productionOrder?.customerName || 'مشتری',
          contactPhone: phone,
          driverName: dto.driverName?.trim() || null,
          installerLead:
            dto.installerLead?.trim() ||
            followUp.productionOrder?.assignedInstaller ||
            null,
          scheduledDate: preferredDate,
          status: 'SCHEDULED',
        },
      });

      createdInstId = inst.id;
      createdOrderNumber = inst.orderNumber;
    }

    const isCompleted = Boolean(dto.createInstallationOrder);
    const nextFollowUp = dto.nextFollowUpAt
      ? new Date(dto.nextFollowUpAt)
      : new Date(now.getTime() + 3 * MS_PER_DAY);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: followUp.customerId },
        data: { lastFollowUpAt: now },
      });

      return tx.afterSalesFollowUp.update({
        where: { id },
        data: {
          preferredInstallDate: preferredDate,
          siteReadyStatus: dto.siteReadyStatus,
          siteReadinessNotes: dto.siteReadinessNotes?.trim() || null,
          installationOrderId: createdInstId,
          status: isCompleted ? 'COMPLETED' : 'RESCHEDULED',
          completedAt: isCompleted ? now : null,
          dueAt: isCompleted ? followUp.dueAt : nextFollowUp,
          nextFollowUpAt: isCompleted ? null : nextFollowUp,
          outcome: isCompleted ? 'SCHEDULED_INSTALL' : 'POSTPONED',
          outcomeNotes: createdOrderNumber
            ? `حکم اعزام نصب ${createdOrderNumber} ثبت شد (${operatorName || 'کارشناس'}).`
            : dto.siteReadinessNotes?.trim() || followUp.outcomeNotes,
        },
        include: this.followUpInclude,
      });
    });

    return updated;
  }

  /**
   * ثبت نظرسنجی رضایت مشتری:
   * - امتیاز <= ۳ => ساخت خودکار تیکت فوری گارانتی/نصب + هشدار مدیر
   * - امتیاز >= ۴ => واریز امتیاز نظرسنجی در باشگاه + زمان‌بندی چک‌آپ دوره‌ای اختیاری
   */
  async submitSatisfaction(
    followUpId: string,
    dto: SubmitSatisfactionDto,
    via: 'CRM_CALL' | 'PUBLIC_TRACK' | 'CLIENT_PORTAL',
    operatorName?: string,
  ) {
    const followUp = await this.prisma.afterSalesFollowUp.findUnique({
      where: { id: followUpId },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true } },
        productionOrder: { select: { id: true, code: true, projectTitle: true } },
        installationOrder: { select: { id: true, orderNumber: true } },
      },
    });
    if (!followUp) throw new NotFoundException('ردیف پیگیری رضایت یافت نشد.');

    const now = new Date();
    const settings = await this.customerClub.getSettings();
    const isDissatisfied = dto.satisfactionScore <= 3;

    let autoTicketId = followUp.autoTicketId;
    let ticketNumber: string | null = null;
    let awardedPoints = 0;

    if (isDissatisfied && !autoTicketId) {
      const orderRef =
        followUp.productionOrder?.code ||
        followUp.installationOrder?.orderNumber ||
        'سفارش نصب‌شده';
      const customerName = `${followUp.customer.firstName} ${
        followUp.customer.lastName || ''
      }`.trim();

      const details = [
        `ثبت نارضایتی در پیگیری پس از نصب (${via === 'CRM_CALL' ? 'تماس کارشناس' : via === 'PUBLIC_TRACK' ? 'لینک رهگیری' : 'پرتال مشتری'}).`,
        `امتیاز کل: ${dto.satisfactionScore} از ۵`,
        dto.qualityScore ? `کیفیت ساخت: ${dto.qualityScore}/5` : null,
        dto.installerScore ? `عملکرد نصب: ${dto.installerScore}/5` : null,
        dto.timelinessScore ? `خوش‌قولی: ${dto.timelinessScore}/5` : null,
        dto.dissatisfactionReason ? `علت نارضایتی: ${dto.dissatisfactionReason}` : null,
        dto.feedbackComment ? `توضیحات مشتری: ${dto.feedbackComment}` : null,
      ]
        .filter(Boolean)
        .join('\n');

      const ticket = await this.crmService.createTicket(
        {
          customerId: followUp.customerId,
          orderId: followUp.productionOrderId ?? undefined,
          subject: `پیگیری نارضایتی پس از نصب (${orderRef}) — ${customerName}`,
          priority: dto.satisfactionScore <= 2 ? 'URGENT' : 'HIGH',
          category: 'INSTALLATION',
          warrantyCovered: true,
          initialMessage: details,
        },
        operatorName || customerName || 'سیستم خدمات پس از فروش',
      );
      autoTicketId = ticket.id;
      ticketNumber = ticket.ticketNumber;

      // اعلان فوری به مدیران
      await this.notifyManagersOfDissatisfaction(
        ticket.ticketNumber,
        customerName,
        dto.satisfactionScore,
      );
    }

    if (!isDissatisfied && !followUp.surveyBonusAwarded && settings.isClubActive) {
      const bonus = Math.max(0, settings.surveyBonusPoints ?? 0);
      if (bonus > 0) {
        await this.prisma.$transaction(async (tx) => {
          await tx.customer.update({
            where: { id: followUp.customerId },
            data: { loyaltyPoints: { increment: bonus } },
          });
          await tx.customerWalletTransaction.create({
            data: {
              customerId: followUp.customerId,
              type: 'SURVEY_BONUS',
              points: bonus,
              amountRials: bonus * settings.pointToRialRate,
              orderId: followUp.installationOrderId || followUp.productionOrderId || null,
              notes: 'پاداش ثبت نظرسنجی رضایت پس از نصب در باشگاه مشتریان',
            },
          });
        });
        awardedPoints = bonus;
        await this.customerClub.evaluateCustomerTier(followUp.customerId);
      }
    }

    // زمان‌بندی چک‌آپ دوره‌ای اختیاری برای مشتریان راضی
    if (!isDissatisfied && dto.schedulePeriodicCheckInDays && dto.schedulePeriodicCheckInDays > 0) {
      const checkInDate = new Date(
        now.getTime() + dto.schedulePeriodicCheckInDays * MS_PER_DAY,
      );
      const existingCheckIn = await this.prisma.afterSalesFollowUp.findFirst({
        where: {
          customerId: followUp.customerId,
          type: 'PERIODIC_CHECKIN',
          status: { in: ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'] },
        },
      });
      if (!existingCheckIn) {
        await this.prisma.afterSalesFollowUp.create({
          data: {
            customerId: followUp.customerId,
            productionOrderId: followUp.productionOrderId,
            installationOrderId: followUp.installationOrderId,
            type: 'PERIODIC_CHECKIN',
            status: 'PENDING',
            priority: 'NORMAL',
            priorityScore: 45,
            dueAt: checkInDate,
            outcomeNotes: 'چک‌آپ دوره‌ای رگلاژ، کیفیت پس از استفاده و دعوت به معرفی دوستان',
          },
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: followUp.customerId },
        data: {
          lastSatisfactionScore: dto.satisfactionScore,
          lastFollowUpAt: now,
        },
      });

      return tx.afterSalesFollowUp.update({
        where: { id: followUpId },
        data: {
          satisfactionScore: dto.satisfactionScore,
          qualityScore: dto.qualityScore ?? null,
          installerScore: dto.installerScore ?? null,
          timelinessScore: dto.timelinessScore ?? null,
          wouldRecommend: dto.wouldRecommend ?? null,
          feedbackComment: dto.feedbackComment?.trim() || null,
          dissatisfactionReason: dto.dissatisfactionReason?.trim() || null,
          surveySubmittedVia: via,
          surveyBonusAwarded: followUp.surveyBonusAwarded || awardedPoints > 0,
          autoTicketId,
          status: 'COMPLETED',
          completedAt: now,
          outcome: isDissatisfied ? 'TICKET_OPENED' : 'SATISFIED',
          outcomeNotes: isDissatisfied
            ? `امتیاز ${dto.satisfactionScore}/5 — تیکت فوری ${ticketNumber || ''} ثبت شد.`
            : `رضایت کامل (${dto.satisfactionScore}/5)${awardedPoints > 0 ? ` — ${awardedPoints} امتیاز باشگاه واریز شد.` : ''}`,
        },
        include: this.followUpInclude,
      });
    });

    return {
      followUp: updated,
      ticketCreated: Boolean(ticketNumber),
      ticketNumber,
      pointsAwarded: awardedPoints,
    };
  }

  /** ثبت نظرسنجی از لینک رهگیری عمومی `/track/:token` */
  async submitPublicSatisfactionByToken(token: string, dto: SubmitSatisfactionDto) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { trackingToken: token },
      select: {
        id: true,
        code: true,
        customerId: true,
        currentStage: true,
        status: true,
        installationOrders: { select: { id: true }, take: 1 },
      },
    });
    if (!order) throw new NotFoundException('لینک رهگیری نامعتبر است.');
    if (!order.customerId) {
      throw new BadRequestException('این سفارش به پرونده مشتری متصل نیست.');
    }
    if (order.currentStage !== 'INSTALLED' && order.status !== 'COMPLETED') {
      throw new BadRequestException('نظرسنجی پس از تکمیل نصب و تحویل فعال می‌شود.');
    }

    let followUp = await this.prisma.afterSalesFollowUp.findFirst({
      where: {
        customerId: order.customerId,
        productionOrderId: order.id,
        type: 'POST_INSTALL_SATISFACTION',
      },
    });

    if (!followUp) {
      followUp = await this.prisma.afterSalesFollowUp.create({
        data: {
          customerId: order.customerId,
          productionOrderId: order.id,
          installationOrderId: order.installationOrders[0]?.id || null,
          type: 'POST_INSTALL_SATISFACTION',
          status: 'PENDING',
          priority: 'HIGH',
          priorityScore: 85,
          dueAt: new Date(),
        },
      });
    }

    return this.submitSatisfaction(followUp.id, dto, 'PUBLIC_TRACK');
  }

  /** ثبت نظرسنجی از پرتال مشتری `/portal` */
  async submitPortalSatisfaction(
    customerId: string,
    productionOrderId: string,
    dto: SubmitSatisfactionDto,
  ) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: productionOrderId, customerId },
      select: {
        id: true,
        currentStage: true,
        status: true,
        installationOrders: { select: { id: true }, take: 1 },
      },
    });
    if (!order) throw new NotFoundException('سفارش مورد نظر یافت نشد.');
    if (order.currentStage !== 'INSTALLED' && order.status !== 'COMPLETED') {
      throw new BadRequestException('نظرسنجی پس از تکمیل نصب فعال می‌شود.');
    }

    let followUp = await this.prisma.afterSalesFollowUp.findFirst({
      where: {
        customerId,
        productionOrderId: order.id,
        type: 'POST_INSTALL_SATISFACTION',
      },
    });

    if (!followUp) {
      followUp = await this.prisma.afterSalesFollowUp.create({
        data: {
          customerId,
          productionOrderId: order.id,
          installationOrderId: order.installationOrders[0]?.id || null,
          type: 'POST_INSTALL_SATISFACTION',
          status: 'PENDING',
          priority: 'HIGH',
          priorityScore: 85,
          dueAt: new Date(),
        },
      });
    }

    return this.submitSatisfaction(followUp.id, dto, 'CLIENT_PORTAL');
  }

  /** ثبت نتیجه پیگیری مشتری راکد + هدیه باشگاه / ساخت سرنخ جدید در CRM */
  async recordReactivationOutcome(
    id: string,
    dto: RecordReactivationOutcomeDto,
    operatorName?: string,
  ) {
    const followUp = await this.prisma.afterSalesFollowUp.findUnique({
      where: { id },
      include: {
        customer: {
          include: {
            phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], take: 1 },
          },
        },
      },
    });
    if (!followUp) throw new NotFoundException('ردیف پیگیری یافت نشد.');

    const settings = await this.customerClub.getSettings();
    const now = new Date();
    const cooldownDays = settings.reactivationCooldownDays ?? 30;
    const mutedUntil = new Date(now.getTime() + cooldownDays * MS_PER_DAY);

    let bonusResult: any = null;
    if (dto.grantClubBonus) {
      bonusResult = await this.customerClub.grantReactivationBonus(followUp.customerId, {
        points: dto.bonusPoints,
        notes: dto.outcomeNotes?.trim() || 'هدیه احیای مشتری راکد در پیگیری خدمات پس از فروش',
        sendSms: dto.sendSms,
        cooldownDays,
      });
    }

    let createdLeadId: string | null = null;
    if (dto.createLead || dto.outcome === 'LEAD_CREATED') {
      const fullName = `${followUp.customer.firstName} ${
        followUp.customer.lastName || ''
      }`.trim();
      const phone = followUp.customer.phones[0]?.phone || '-';
      const lead = await this.crmService.createLead(
        {
          customerId: followUp.customerId,
          title: dto.leadTitle?.trim() || `پروژه جدید (احیا) — ${fullName}`,
          contactName: fullName,
          contactPhone: phone,
          stage: 'LEAD',
          estimatedValue: dto.estimatedValue ?? 0,
          source: 'REACTIVATION',
          priority: 'HIGH',
          notes: dto.outcomeNotes?.trim() || 'ایجاد شده از صف اولویت احیای مشتریان راکد',
        },
        operatorName,
      );
      createdLeadId = lead.id;
    }

    const shouldReschedule = dto.outcome === 'POSTPONED' || dto.outcome === 'NO_ANSWER';
    const nextDue = dto.nextFollowUpAt
      ? new Date(dto.nextFollowUpAt)
      : new Date(now.getTime() + 7 * MS_PER_DAY);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: followUp.customerId },
        data: {
          lastFollowUpAt: now,
          ...(dto.outcome === 'DECLINED' || !shouldReschedule
            ? { dormancyMutedUntil: mutedUntil }
            : {}),
        },
      });

      return tx.afterSalesFollowUp.update({
        where: { id },
        data: {
          status: shouldReschedule ? 'RESCHEDULED' : 'COMPLETED',
          completedAt: shouldReschedule ? null : now,
          dueAt: shouldReschedule ? nextDue : followUp.dueAt,
          nextFollowUpAt: shouldReschedule ? nextDue : null,
          outcome: dto.outcome,
          outcomeNotes:
            dto.outcomeNotes?.trim() ||
            (createdLeadId ? 'سرنخ جدید در قیف فروش ایجاد شد.' : followUp.outcomeNotes),
        },
        include: this.followUpInclude,
      });
    });

    return {
      followUp: updated,
      bonusAwarded: bonusResult?.pointsAwarded ?? 0,
      smsQueued: bonusResult?.smsQueued ?? false,
      createdLeadId,
    };
  }

  /**
   * اسکن و تولید خودکار پیگیری‌ها:
   * ۱) سفارش‌های آماده نصب بدون حکم نصب و بدون پیگیری باز
   * ۲) مشتریان راکد و در آستانه رکود خارج از دوره تنفس
   */
  async scanAndGenerateAutoFollowUps() {
    let createdInstallScheduling = 0;
    let createdDormantReactivation = 0;

    // الف) سفارش‌های آماده نصب
    const readyOrders = await this.prisma.productionOrder.findMany({
      where: {
        customerId: { not: null },
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
        currentStage: {
          in: ['QC_PACKING', 'QC_PACK', 'READY_TO_INSTALL', 'READY_FOR_DELIVERY'],
        },
      },
      select: { id: true },
    });

    for (const po of readyOrders) {
      const created = await this.ensureInstallSchedulingFollowUp(po.id);
      if (created && created.createdAt.getTime() > Date.now() - 5000) {
        createdInstallScheduling += 1;
      }
    }

    // ب) مشتریان راکد / در آستانه رکود
    const queue = await this.customerClub.getClubMembers({
      dormancy: 'PRIORITY_DORMANT',
      onlyClubMembers: false,
      sortBy: 'priority',
      page: 1,
      pageSize: 200,
    });

    const now = new Date();
    const cooldownMs = (queue.settings?.reactivationCooldownDays ?? 30) * MS_PER_DAY;
    const cooldownCutoff = new Date(now.getTime() - cooldownMs);

    const candidateIds = queue.items
      .filter((m) => !m.inCooldown)
      .map((m) => m.customerId);

    if (candidateIds.length > 0) {
      const recentOrOpenFollowUps = await this.prisma.afterSalesFollowUp.findMany({
        where: {
          customerId: { in: candidateIds },
          type: 'DORMANT_REACTIVATION',
          OR: [
            { status: { in: ['PENDING', 'IN_PROGRESS', 'RESCHEDULED'] } },
            { completedAt: { gte: cooldownCutoff } },
          ],
        },
        select: { customerId: true },
      });
      const skipIds = new Set(recentOrOpenFollowUps.map((f) => f.customerId));

      for (const m of queue.items) {
        if (m.inCooldown || skipIds.has(m.customerId)) continue;
        const priority =
          m.priorityScore >= 80
            ? 'URGENT'
            : m.priorityScore >= 60
              ? 'HIGH'
              : 'NORMAL';

        await this.prisma.afterSalesFollowUp.create({
          data: {
            customerId: m.customerId,
            type: 'DORMANT_REACTIVATION',
            status: 'PENDING',
            priority,
            priorityScore: m.priorityScore,
            dueAt: now,
            outcomeNotes: `${m.daysSinceLastActivity} روز بدون سفارش جدید${
              m.isEnrolled ? ` (عضو باشگاه${m.loyaltyTier ? ` — ${m.loyaltyTier.name}` : ''})` : ''
            }${m.needsIssueResolutionFirst ? ' | هشدار: تیکت باز دارد' : ''}`,
          },
        });
        createdDormantReactivation += 1;
      }
    }

    return { createdInstallScheduling, createdDormantReactivation };
  }

  private async notifyManagersOfDissatisfaction(
    ticketNumber: string,
    customerName: string,
    score: number,
  ) {
    try {
      const managers = await this.prisma.user.findMany({
        where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
        select: { id: true },
        take: 10,
      });
      if (managers.length === 0) return;

      await this.prisma.staffNotification.createMany({
        data: managers.map((m) => ({
          recipientId: m.id,
          title: 'هشدار نارضایتی مشتری پس از نصب',
          message: `مشتری «${customerName}» امتیاز ${score} از ۵ ثبت کرد. تیکت فوری #${ticketNumber} ایجاد شد.`,
          type: 'ALERT',
          linkUrl: '/admin/crm',
        })),
      });
    } catch (err: any) {
      this.logger.warn(`Failed to notify managers of dissatisfaction: ${err?.message || err}`);
    }
  }
}
