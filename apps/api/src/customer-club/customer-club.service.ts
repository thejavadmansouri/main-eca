import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import {
  UpdateLoyaltyTierDto,
  UpdateClubSettingsDto,
  AdjustCustomerPointsDto,
  EnrollCustomerDto,
  GrantReactivationBonusDto,
} from './dto/customer-club.dto';

const WHOLESALE_KEYWORDS = ['عمده', 'همکار', 'VIP', 'سازندگان', 'B2B'] as const;
const WHOLESALE_CREDIT_THRESHOLD = 500_000_000;
const MS_PER_DAY = 86_400_000;

export type DormancyState = 'ACTIVE' | 'AT_RISK' | 'DORMANT' | 'LONG_DORMANT';

export interface DormancyThresholdSettings {
  dormantWarningDaysWholesale: number;
  dormantCriticalDaysWholesale: number;
  dormantWarningDaysRetail: number;
  dormantCriticalDaysRetail: number;
  reactivationCooldownDays: number;
}

export interface ComputeDormancyInput {
  isWholesale: boolean;
  isEnrolled: boolean;
  lastActivityAt: Date;
  totalSpend: number;
  orderCount: number;
  tierSortOrder: number;
  lastSatisfactionScore: number | null;
  openTicketCount: number;
  lastFollowUpAt: Date | null;
  dormancyMutedUntil: Date | null;
  settings: DormancyThresholdSettings;
  now?: Date;
}

export interface DormancyMetricsResult {
  daysSinceLastActivity: number;
  dormancyState: DormancyState;
  clubStatusDerived: 'ACTIVE' | 'AT_RISK' | 'DORMANT';
  priorityScore: number;
  warningThresholdDays: number;
  criticalThresholdDays: number;
  inCooldown: boolean;
  needsIssueResolutionFirst: boolean;
}

export function isWholesaleCustomerSegment(c: {
  creditLimit?: number | null;
  category?: { name: string } | null;
}): boolean {
  const catName = (c.category?.name ?? '').toLowerCase();
  return (
    WHOLESALE_KEYWORDS.some((kw) => catName.includes(kw.toLowerCase())) ||
    (c.creditLimit ?? 0) >= WHOLESALE_CREDIT_THRESHOLD
  );
}

/**
 * محاسبهٔ وضعیت رکود و امتیاز اولویت بازگشت (۰ تا ۱۰۰).
 * مشتریان ارزشمند و راکد با رضایت قبلی خوب در صدر صف قرار می‌گیرند و
 * مشتریان تازه‌پیگیری‌شده در دوره تنفس موقتاً پایین‌تر می‌آیند.
 */
export function computeDormancyMetrics(
  input: ComputeDormancyInput,
): DormancyMetricsResult {
  const now = input.now ?? new Date();
  const warningDays = input.isWholesale
    ? input.settings.dormantWarningDaysWholesale
    : input.settings.dormantWarningDaysRetail;
  const criticalDays = input.isWholesale
    ? input.settings.dormantCriticalDaysWholesale
    : input.settings.dormantCriticalDaysRetail;

  const diffMs = Math.max(0, now.getTime() - input.lastActivityAt.getTime());
  const daysSinceLastActivity = Math.floor(diffMs / MS_PER_DAY);

  let dormancyState: DormancyState = 'ACTIVE';
  if (daysSinceLastActivity > 365 && daysSinceLastActivity >= criticalDays) {
    dormancyState = 'LONG_DORMANT';
  } else if (daysSinceLastActivity >= criticalDays) {
    dormancyState = 'DORMANT';
  } else if (daysSinceLastActivity >= warningDays) {
    dormancyState = 'AT_RISK';
  }

  const clubStatusDerived: 'ACTIVE' | 'AT_RISK' | 'DORMANT' =
    dormancyState === 'ACTIVE'
      ? 'ACTIVE'
      : dormancyState === 'AT_RISK'
        ? 'AT_RISK'
        : 'DORMANT';

  // ۱) امتیاز بی‌خبری (۰ تا ۴۵)
  let inactivityScore = 0;
  if (daysSinceLastActivity >= criticalDays) {
    const overCritical = Math.min(180, daysSinceLastActivity - criticalDays);
    inactivityScore = 30 + Math.round((overCritical / 180) * 15);
  } else if (daysSinceLastActivity >= warningDays) {
    const span = Math.max(1, criticalDays - warningDays);
    const ratio = (daysSinceLastActivity - warningDays) / span;
    inactivityScore = 15 + Math.round(ratio * 15);
  } else {
    inactivityScore = Math.round(
      (daysSinceLastActivity / Math.max(1, warningDays)) * 10,
    );
  }

  // ۲) ارزش تاریخی و رده وفاداری (۰ تا ۳۰)
  let valueScore = 0;
  if (input.totalSpend >= 2_000_000_000) valueScore += 18;
  else if (input.totalSpend >= 500_000_000) valueScore += 14;
  else if (input.totalSpend >= 150_000_000) valueScore += 10;
  else if (input.totalSpend > 0) valueScore += 5;

  if (input.orderCount >= 5) valueScore += 6;
  else if (input.orderCount >= 2) valueScore += 4;
  else if (input.orderCount >= 1) valueScore += 2;

  valueScore += Math.min(6, Math.max(0, input.tierSortOrder) * 1.5);
  valueScore = Math.min(30, Math.round(valueScore));

  // ۳) عضویت باشگاه و سابقه رضایت (۰ تا ۱۵)
  let clubScore = input.isEnrolled ? 8 : 0;
  if (input.lastSatisfactionScore !== null) {
    if (input.lastSatisfactionScore >= 4) {
      clubScore += 7;
    } else if (input.lastSatisfactionScore <= 3) {
      // مشتری ناراضی راکد نیازمند بازیابی است ولی پرچم اول رفع مشکل می‌خورد
      clubScore += 5;
    }
  }

  // ۴) دوره تنفس پس از تماس اخیر
  const cooldownMs = input.settings.reactivationCooldownDays * MS_PER_DAY;
  const mutedActive =
    input.dormancyMutedUntil !== null &&
    input.dormancyMutedUntil.getTime() > now.getTime();
  const contactedRecently =
    input.lastFollowUpAt !== null &&
    now.getTime() - input.lastFollowUpAt.getTime() < cooldownMs;
  const inCooldown = mutedActive || contactedRecently;

  let rawScore = inactivityScore + valueScore + clubScore;
  if (input.isWholesale && dormancyState !== 'ACTIVE') {
    rawScore += 5;
  }
  if (inCooldown) {
    rawScore -= 35;
  }

  // مشتری فعال هنوز وارد فاز هشدار/رکود نشده؛ نباید از مشتریان در آستانه رکود بالاتر برود
  if (dormancyState === 'ACTIVE') {
    rawScore = Math.min(25, rawScore);
  }

  const priorityScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    daysSinceLastActivity,
    dormancyState,
    clubStatusDerived,
    priorityScore,
    warningThresholdDays: warningDays,
    criticalThresholdDays: criticalDays,
    inCooldown,
    needsIssueResolutionFirst: input.openTicketCount > 0,
  };
}

export interface ClubMembersFilter {
  dormancy?: string;
  search?: string;
  onlyClubMembers?: boolean;
  sortBy?: 'priority' | 'inactivity' | 'points' | 'spend';
  page?: number;
  pageSize?: number;
}

@Injectable()
export class CustomerClubService {
  private readonly logger = new Logger(CustomerClubService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly smsService?: SmsService,
  ) {}

  // ───────────────────────── سطوح وفاداری (Tiers) ─────────────────────────
  async getTiers() {
    return this.prisma.customerLoyaltyTier.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: {
          select: { customers: true },
        },
      },
    });
  }

  async createTier(dto: UpdateLoyaltyTierDto) {
    return this.prisma.customerLoyaltyTier.create({
      data: dto,
    });
  }

  async updateTier(id: string, dto: UpdateLoyaltyTierDto) {
    const tier = await this.prisma.customerLoyaltyTier.findUnique({ where: { id } });
    if (!tier) throw new NotFoundException('سطح وفاداری مورد نظر یافت نشد.');

    return this.prisma.customerLoyaltyTier.update({
      where: { id },
      data: dto,
    });
  }

  async deleteTier(id: string) {
    const tier = await this.prisma.customerLoyaltyTier.findUnique({
      where: { id },
      include: { _count: { select: { customers: true } } },
    });
    if (!tier) throw new NotFoundException('سطح مورد نظر یافت نشد.');
    if (tier._count.customers > 0) {
      throw new BadRequestException(
        'امکان حذف سطحی که مشتریان به آن منتسب هستند وجود ندارد. می‌توانید آن را غیرفعال کنید.',
      );
    }
    return this.prisma.customerLoyaltyTier.delete({ where: { id } });
  }

  // ───────────────────────── تنظیمات کلان باشگاه ─────────────────────────
  async getSettings() {
    let settings = await this.prisma.customerClubSettings.findUnique({
      where: { id: 'singleton' },
    });
    if (!settings) {
      settings = await this.prisma.customerClubSettings.create({
        data: {
          id: 'singleton',
          scoringBasis: 'COMBINED',
          pointsPerRial: 0.0001,
          pointsPerSheet: 5,
          pointToRialRate: 1000,
          maxDiscountPercent: 30,
          onTimePaymentBonus: 25,
          referralPoints: 50,
          isClubActive: true,
          autoEnrollAfterInstall: true,
          sendAutoClubSms: false,
          installCompletionBonus: 30,
          surveyBonusPoints: 15,
          reactivationBonusPoints: 40,
          dormantWarningDaysWholesale: 45,
          dormantCriticalDaysWholesale: 90,
          dormantWarningDaysRetail: 90,
          dormantCriticalDaysRetail: 180,
          postInstallFollowUpDelayHours: 48,
          reactivationCooldownDays: 30,
        },
      });
    }
    return settings;
  }

  async updateSettings(dto: UpdateClubSettingsDto) {
    return this.prisma.customerClubSettings.upsert({
      where: { id: 'singleton' },
      update: dto,
      create: {
        id: 'singleton',
        ...dto,
      },
    });
  }

  // ───────────────────────── اطلاعات باشگاه و کیف پول مشتری ─────────────────────────
  async getCustomerClubProfile(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        loyaltyTier: true,
        walletTransactions: {
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    const settings = await this.getSettings();
    const walletBalanceRials = customer.loyaltyPoints * settings.pointToRialRate;

    const allTiers = await this.prisma.customerLoyaltyTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const currentOrder = customer.loyaltyTier?.sortOrder || 0;
    const nextTier = allTiers.find((t) => t.sortOrder > currentOrder) || null;

    return {
      customerId: customer.id,
      customerName: `${customer.firstName} ${customer.lastName || ''}`.trim(),
      clubStatus: customer.clubStatus,
      clubJoinedAt: customer.clubJoinedAt,
      lastActivityAt: customer.lastActivityAt,
      lastFollowUpAt: customer.lastFollowUpAt,
      lastSatisfactionScore: customer.lastSatisfactionScore,
      loyaltyTier: customer.loyaltyTier,
      loyaltyPoints: customer.loyaltyPoints,
      walletBalanceRials,
      totalAreaPurchased: customer.totalAreaPurchased,
      totalPvcPurchased: customer.totalPvcPurchased,
      nextTier,
      transactions: customer.walletTransactions,
      settings,
    };
  }

  async adjustCustomerPoints(customerId: string, dto: AdjustCustomerPointsDto) {
    if (dto.points === 0) {
      throw new BadRequestException('مقدار تغییر امتیاز نمی‌تواند صفر باشد.');
    }

    const settings = await this.getSettings();
    const amountRials = dto.points * settings.pointToRialRate;

    const { newPoints, tx } = await this.prisma.$transaction(async (txClient) => {
      if (typeof (txClient as any).$queryRaw === 'function') {
        await (txClient as any).$queryRaw`
          SELECT "id" FROM "Customer" WHERE "id" = ${customerId} FOR UPDATE
        `;
      }

      const customer = await txClient.customer.findUnique({
        where: { id: customerId },
        select: { id: true, loyaltyPoints: true },
      });
      if (!customer) throw new NotFoundException('مشتری یافت نشد.');

      if (dto.points < 0) {
        const deduct = Math.abs(dto.points);
        if (customer.loyaltyPoints < deduct) {
          throw new BadRequestException('موجودی امتیاز کافی نیست');
        }
        const guarded = await txClient.customer.updateMany({
          where: { id: customerId, loyaltyPoints: { gte: deduct } },
          data: { loyaltyPoints: { decrement: deduct } },
        });
        if (guarded.count === 0) {
          throw new BadRequestException('موجودی امتیاز کافی نیست');
        }
      } else {
        await txClient.customer.update({
          where: { id: customerId },
          data: { loyaltyPoints: { increment: dto.points } },
        });
      }

      const fresh = await txClient.customer.findUnique({
        where: { id: customerId },
        select: { loyaltyPoints: true },
      });

      const walletTx = await txClient.customerWalletTransaction.create({
        data: {
          customerId,
          type: dto.points >= 0 ? 'PROMOTION' : 'MANUAL_ADJUST',
          points: dto.points,
          amountRials,
          notes: dto.notes,
        },
      });

      return {
        newPoints: fresh?.loyaltyPoints ?? customer.loyaltyPoints + dto.points,
        tx: walletTx,
      };
    });

    await this.evaluateCustomerTier(customerId);
    const updatedCustomer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { loyaltyTier: true },
    });
    const finalPoints = updatedCustomer?.loyaltyPoints ?? newPoints;

    return {
      success: true,
      newPoints: finalPoints,
      walletBalanceRials: finalPoints * settings.pointToRialRate,
      tier: updatedCustomer?.loyaltyTier ?? null,
      transaction: tx,
    };
  }

  /** ارزیابی و ارتقای خودکار رتبه وفاداری مشتری بر مبنای تنظیمات کارفرما */
  async evaluateCustomerTier(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { loyaltyTier: true },
    });
    if (!customer) return;

    const settings = await this.getSettings();
    if (!settings.isClubActive) return;

    const invoiceAgg = await this.prisma.saleInvoice.aggregate({
      where: { customerId, status: { not: 'CANCELLED' } },
      _sum: { total: true },
    });
    const totalSpend = invoiceAgg._sum?.total || 0;

    const tiers = await this.prisma.customerLoyaltyTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'desc' },
    });

    let eligibleTier = tiers[tiers.length - 1] || null;

    for (const t of tiers) {
      let isEligible = false;
      if (settings.scoringBasis === 'FINANCIAL') {
        isEligible = totalSpend >= t.minSpend;
      } else if (settings.scoringBasis === 'VOLUME') {
        isEligible = customer.totalAreaPurchased >= t.minAreaSqM;
      } else {
        isEligible = totalSpend >= t.minSpend || customer.totalAreaPurchased >= t.minAreaSqM;
      }

      if (isEligible) {
        eligibleTier = t;
        break;
      }
    }

    if (eligibleTier && eligibleTier.id !== customer.loyaltyTierId) {
      await this.prisma.customer.update({
        where: { id: customerId },
        data: { loyaltyTierId: eligibleTier.id },
      });
    }
  }

  // ───────────────────────── عضویت خودکار پس از نصب ─────────────────────────

  async enrollCustomerAfterInstallation(
    customerId: string,
    opts: {
      productionOrderId?: string | null;
      installationOrderId?: string | null;
      orderNumber?: string | null;
      suppressSms?: boolean;
      joinedAt?: Date;
    } = {},
  ) {
    const settings = await this.getSettings();
    if (!settings.isClubActive || !settings.autoEnrollAfterInstall) {
      return { enrolled: false, skipped: true, pointsAwarded: 0 };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        clubStatus: true,
        clubJoinedAt: true,
        loyaltyPoints: true,
        smsOptOut: true,
      },
    });
    if (!customer) {
      return { enrolled: false, skipped: true, pointsAwarded: 0 };
    }

    const refOrderId = opts.installationOrderId || opts.productionOrderId || null;
    const bonusPoints = Math.max(0, settings.installCompletionBonus ?? 0);

    let alreadyAwarded = false;
    if (refOrderId && typeof (this.prisma.customerWalletTransaction as any).findFirst === 'function') {
      const existingTx = await this.prisma.customerWalletTransaction.findFirst({
        where: {
          customerId,
          type: 'INSTALL_COMPLETION',
          orderId: refOrderId,
        },
        select: { id: true },
      });
      alreadyAwarded = Boolean(existingTx);
    }

    const now = opts.joinedAt ?? new Date();
    const shouldAward = bonusPoints > 0 && !alreadyAwarded;

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          clubStatus: 'ACTIVE',
          clubJoinedAt: customer.clubJoinedAt ?? now,
          lastActivityAt: now,
          ...(shouldAward ? { loyaltyPoints: { increment: bonusPoints } } : {}),
        },
      });

      if (shouldAward) {
        await tx.customerWalletTransaction.create({
          data: {
            customerId,
            type: 'INSTALL_COMPLETION',
            points: bonusPoints,
            amountRials: bonusPoints * settings.pointToRialRate,
            orderId: refOrderId,
            notes: opts.orderNumber
              ? `پاداش تکمیل نصب و عضویت باشگاه مشتریان (${opts.orderNumber})`
              : 'پاداش تکمیل نصب و عضویت در باشگاه مشتریان',
          },
        });
      }
    });

    await this.evaluateCustomerTier(customerId);

    if (
      !opts.suppressSms &&
      settings.sendAutoClubSms &&
      !customer.smsOptOut &&
      this.smsService &&
      !alreadyAwarded
    ) {
      await this.tryQueueSms(customerId, 'club_welcome_after_install', {
        points: String(shouldAward ? bonusPoints : 0),
      });
    }

    return {
      enrolled: true,
      alreadyEnrolled: customer.clubStatus !== 'NOT_ENROLLED',
      pointsAwarded: shouldAward ? bonusPoints : 0,
    };
  }

  /** عضویت دستی مشتری در باشگاه توسط تیم فروش/مدیر */
  async manualEnrollCustomer(customerId: string, dto: EnrollCustomerDto = {}) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, clubStatus: true, clubJoinedAt: true },
    });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    const settings = await this.getSettings();
    const now = new Date();
    const welcomePoints =
      dto.awardWelcomePoints && customer.clubStatus === 'NOT_ENROLLED'
        ? Math.max(0, settings.installCompletionBonus ?? 0)
        : 0;

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          clubStatus: customer.clubStatus === 'NOT_ENROLLED' ? 'ACTIVE' : customer.clubStatus,
          clubJoinedAt: customer.clubJoinedAt ?? now,
          ...(welcomePoints > 0 ? { loyaltyPoints: { increment: welcomePoints } } : {}),
        },
      });

      if (welcomePoints > 0) {
        await tx.customerWalletTransaction.create({
          data: {
            customerId,
            type: 'PROMOTION',
            points: welcomePoints,
            amountRials: welcomePoints * settings.pointToRialRate,
            notes: dto.notes?.trim() || 'امتیاز خوش‌آمدگویی عضویت در باشگاه مشتریان',
          },
        });
      }
    });

    await this.evaluateCustomerTier(customerId);
    return this.getCustomerClubProfile(customerId);
  }

  /** همگام‌سازی یک‌باره مشتریان دارای نصب تکمیل‌شدهٔ قبلی به باشگاه مشتریان */
  async backfillCompletedInstallationsToClub() {
    const completedInstalls = await this.prisma.installationOrder.findMany({
      where: { status: 'COMPLETED' },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        productionOrderId: true,
        actualCompletedDate: true,
        scheduledDate: true,
        productionOrder: { select: { customerId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const installedProdOrders = await this.prisma.productionOrder.findMany({
      where: {
        customerId: { not: null },
        OR: [{ currentStage: 'INSTALLED' }, { status: 'COMPLETED' }],
      },
      select: {
        id: true,
        code: true,
        customerId: true,
        actualEndDate: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const customerEarliestDate = new Map<
      string,
      { date: Date; orderId: string; orderNumber: string }
    >();

    for (const inst of completedInstalls) {
      const cid = inst.customerId ?? inst.productionOrder?.customerId;
      if (!cid) continue;
      const d = inst.actualCompletedDate ?? inst.scheduledDate;
      const prev = customerEarliestDate.get(cid);
      if (!prev || d < prev.date) {
        customerEarliestDate.set(cid, {
          date: d,
          orderId: inst.id,
          orderNumber: inst.orderNumber,
        });
      }
    }

    for (const po of installedProdOrders) {
      if (!po.customerId) continue;
      const d = po.actualEndDate ?? po.updatedAt;
      const prev = customerEarliestDate.get(po.customerId);
      if (!prev || d < prev.date) {
        customerEarliestDate.set(po.customerId, {
          date: d,
          orderId: po.id,
          orderNumber: po.code,
        });
      }
    }

    if (customerEarliestDate.size === 0) {
      return { scanned: 0, newlyEnrolled: 0 };
    }

    const candidates = await this.prisma.customer.findMany({
      where: {
        id: { in: [...customerEarliestDate.keys()] },
        isActive: true,
        clubStatus: 'NOT_ENROLLED',
      },
      select: { id: true },
    });

    let newlyEnrolled = 0;
    for (const c of candidates) {
      const info = customerEarliestDate.get(c.id);
      if (!info) continue;
      await this.enrollCustomerAfterInstallation(c.id, {
        installationOrderId: info.orderId,
        orderNumber: info.orderNumber,
        suppressSms: true,
        joinedAt: info.date,
      });
      newlyEnrolled += 1;
    }

    // بروزرسانی وضعیت راکد/فعال برای اعضای همگام‌سازی‌شده
    await this.getClubMembers({ onlyClubMembers: true, page: 1, pageSize: 500 });

    return {
      scanned: customerEarliestDate.size,
      newlyEnrolled,
    };
  }

  // ───────────────────────── فهرست اعضای باشگاه و اولویت راکدها ─────────────────────────

  async getClubMembers(filters: ClubMembersFilter = {}) {
    const settings = await this.getSettings();
    const term = filters.search?.trim();
    const onlyMembers = filters.onlyClubMembers !== false;

    const customers = await this.prisma.customer.findMany({
      where: {
        isActive: true,
        ...(onlyMembers ? { clubStatus: { not: 'NOT_ENROLLED' } } : {}),
        ...(term
          ? {
              OR: [
                { firstName: { contains: term, mode: 'insensitive' } },
                { lastName: { contains: term, mode: 'insensitive' } },
                { searchName: { contains: term, mode: 'insensitive' } },
                { phones: { some: { phone: { contains: term } } } },
              ],
            }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        loyaltyTier: true,
        phones: {
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 2,
          select: { phone: true, kind: true, isPrimary: true },
        },
      },
    });

    if (customers.length === 0) {
      return {
        summary: {
          totalMembers: 0,
          activeMembers: 0,
          atRiskCount: 0,
          dormantCount: 0,
          recentlyJoined30d: 0,
          avgSatisfaction: null as number | null,
        },
        items: [],
        meta: { total: 0, page: 1, pageSize: filters.pageSize || 50, totalPages: 1 },
        settings,
      };
    }

    const customerIds = customers.map((c) => c.id);

    const [invoiceAggs, prodAggs, instRows, openTicketAggs] = await Promise.all([
      this.prisma.saleInvoice.groupBy({
        by: ['customerId'],
        where: { customerId: { in: customerIds }, status: { not: 'CANCELLED' } },
        _sum: { total: true },
        _max: { createdAt: true },
        _count: true,
      }),
      this.prisma.productionOrder.groupBy({
        by: ['customerId'],
        where: { customerId: { in: customerIds }, status: { not: 'CANCELLED' } },
        _max: { createdAt: true, actualEndDate: true },
        _count: true,
      }),
      this.prisma.installationOrder.findMany({
        where: {
          status: 'COMPLETED',
          OR: [
            { customerId: { in: customerIds } },
            { productionOrder: { customerId: { in: customerIds } } },
          ],
        },
        select: {
          customerId: true,
          actualCompletedDate: true,
          scheduledDate: true,
          productionOrder: { select: { customerId: true } },
        },
      }),
      this.prisma.customerTicket.groupBy({
        by: ['customerId'],
        where: {
          customerId: { in: customerIds },
          status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'] },
        },
        _count: true,
      }),
    ]);

    const invoiceMap = new Map(
      invoiceAggs
        .filter((r) => r.customerId)
        .map((r) => [
          r.customerId as string,
          {
            totalSpend: r._sum.total ?? 0,
            lastInvoiceAt: r._max.createdAt ?? null,
            count: r._count,
          },
        ]),
    );

    const prodMap = new Map(
      prodAggs
        .filter((r) => r.customerId)
        .map((r) => [
          r.customerId as string,
          {
            lastProdAt: r._max.actualEndDate ?? r._max.createdAt ?? null,
            count: r._count,
          },
        ]),
    );

    const instMap = new Map<string, { lastInstAt: Date; count: number }>();
    for (const row of instRows) {
      const cid = row.customerId ?? row.productionOrder?.customerId;
      if (!cid) continue;
      const dt = row.actualCompletedDate ?? row.scheduledDate;
      const prev = instMap.get(cid);
      if (!prev) {
        instMap.set(cid, { lastInstAt: dt, count: 1 });
      } else {
        instMap.set(cid, {
          lastInstAt: dt > prev.lastInstAt ? dt : prev.lastInstAt,
          count: prev.count + 1,
        });
      }
    }

    const ticketMap = new Map(openTicketAggs.map((t) => [t.customerId, t._count]));
    const now = new Date();
    const thresholdSettings: DormancyThresholdSettings = {
      dormantWarningDaysWholesale: settings.dormantWarningDaysWholesale ?? 45,
      dormantCriticalDaysWholesale: settings.dormantCriticalDaysWholesale ?? 90,
      dormantWarningDaysRetail: settings.dormantWarningDaysRetail ?? 90,
      dormantCriticalDaysRetail: settings.dormantCriticalDaysRetail ?? 180,
      reactivationCooldownDays: settings.reactivationCooldownDays ?? 30,
    };

    const statusUpdates: Array<{ id: string; clubStatus: string; lastActivityAt: Date }> = [];

    const enriched = customers.map((c) => {
      const inv = invoiceMap.get(c.id);
      const prod = prodMap.get(c.id);
      const inst = instMap.get(c.id);

      const candidateDates: Date[] = [c.createdAt];
      if (c.lastActivityAt) candidateDates.push(c.lastActivityAt);
      if (inv?.lastInvoiceAt) candidateDates.push(inv.lastInvoiceAt);
      if (prod?.lastProdAt) candidateDates.push(prod.lastProdAt);
      if (inst?.lastInstAt) candidateDates.push(inst.lastInstAt);

      const effectiveLastActivity = new Date(
        Math.max(...candidateDates.map((d) => d.getTime())),
      );

      const isWholesale = isWholesaleCustomerSegment(c);
      const isEnrolled = c.clubStatus !== 'NOT_ENROLLED';
      const totalSpend = inv?.totalSpend ?? 0;
      const orderCount = (inv?.count ?? 0) + (prod?.count ?? 0);
      const openTicketCount = ticketMap.get(c.id) ?? 0;

      const metrics = computeDormancyMetrics({
        isWholesale,
        isEnrolled,
        lastActivityAt: effectiveLastActivity,
        totalSpend,
        orderCount,
        tierSortOrder: c.loyaltyTier?.sortOrder ?? 0,
        lastSatisfactionScore: c.lastSatisfactionScore ?? null,
        openTicketCount,
        lastFollowUpAt: c.lastFollowUpAt ?? null,
        dormancyMutedUntil: c.dormancyMutedUntil ?? null,
        settings: thresholdSettings,
        now,
      });

      if (isEnrolled && c.clubStatus !== metrics.clubStatusDerived) {
        statusUpdates.push({
          id: c.id,
          clubStatus: metrics.clubStatusDerived,
          lastActivityAt: effectiveLastActivity,
        });
      }

      return {
        customerId: c.id,
        fullName: `${c.firstName} ${c.lastName ?? ''}`.trim(),
        primaryPhone: c.phones[0]?.phone ?? null,
        categoryName: c.category?.name ?? null,
        isWholesale,
        clubStatus: isEnrolled ? metrics.clubStatusDerived : 'NOT_ENROLLED',
        isEnrolled,
        clubJoinedAt: c.clubJoinedAt,
        lastActivityAt: effectiveLastActivity,
        lastFollowUpAt: c.lastFollowUpAt,
        lastSatisfactionScore: c.lastSatisfactionScore,
        dormancyMutedUntil: c.dormancyMutedUntil,
        loyaltyPoints: c.loyaltyPoints,
        walletBalanceRials: c.loyaltyPoints * settings.pointToRialRate,
        loyaltyTier: c.loyaltyTier
          ? {
              id: c.loyaltyTier.id,
              name: c.loyaltyTier.name,
              color: c.loyaltyTier.color,
              sortOrder: c.loyaltyTier.sortOrder,
              discountPercent: c.loyaltyTier.discountPercent,
            }
          : null,
        totalSpend: Math.round(totalSpend),
        totalAreaPurchased: c.totalAreaPurchased,
        completedInstallationsCount: inst?.count ?? 0,
        orderCount,
        openTicketCount,
        ...metrics,
      };
    });

    // همگام‌سازی سبک وضعیت محاسبه‌شده در دیتابیس
    if (statusUpdates.length > 0 && typeof (this.prisma.customer as any).update === 'function') {
      await Promise.allSettled(
        statusUpdates.slice(0, 50).map((u) =>
          this.prisma.customer.update({
            where: { id: u.id },
            data: { clubStatus: u.clubStatus, lastActivityAt: u.lastActivityAt },
          }),
        ),
      );
    }

    const thirtyDaysAgo = now.getTime() - 30 * MS_PER_DAY;
    const enrolledList = enriched.filter((m) => m.isEnrolled);
    const satScores = enrolledList
      .map((m) => m.lastSatisfactionScore)
      .filter((s): s is number => typeof s === 'number');

    const summary = {
      totalMembers: enrolledList.length,
      activeMembers: enrolledList.filter((m) => m.dormancyState === 'ACTIVE').length,
      atRiskCount: enrolledList.filter((m) => m.dormancyState === 'AT_RISK').length,
      dormantCount: enrolledList.filter(
        (m) => m.dormancyState === 'DORMANT' || m.dormancyState === 'LONG_DORMANT',
      ).length,
      recentlyJoined30d: enrolledList.filter(
        (m) => m.clubJoinedAt && m.clubJoinedAt.getTime() >= thirtyDaysAgo,
      ).length,
      avgSatisfaction:
        satScores.length > 0
          ? Number(
              (satScores.reduce((a, b) => a + b, 0) / satScores.length).toFixed(2),
            )
          : null,
    };

    let filtered = enriched;
    if (filters.dormancy && filters.dormancy !== 'ALL') {
      if (filters.dormancy === 'PRIORITY_DORMANT') {
        filtered = enriched.filter(
          (m) =>
            m.dormancyState === 'AT_RISK' ||
            m.dormancyState === 'DORMANT' ||
            m.dormancyState === 'LONG_DORMANT',
        );
      } else if (filters.dormancy === 'DORMANT') {
        filtered = enriched.filter(
          (m) => m.dormancyState === 'DORMANT' || m.dormancyState === 'LONG_DORMANT',
        );
      } else {
        filtered = enriched.filter((m) => m.dormancyState === filters.dormancy);
      }
    }

    const sortBy = filters.sortBy || 'priority';
    filtered.sort((a, b) => {
      if (sortBy === 'inactivity') {
        return b.daysSinceLastActivity - a.daysSinceLastActivity;
      }
      if (sortBy === 'points') {
        return b.loyaltyPoints - a.loyaltyPoints;
      }
      if (sortBy === 'spend') {
        return b.totalSpend - a.totalSpend;
      }
      // پیش‌فرض: امتیاز اولویت بالا + بی‌خبری بیشتر
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return b.daysSinceLastActivity - a.daysSinceLastActivity;
    });

    const page = filters.page || 1;
    const pageSize = filters.pageSize || 50;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      summary,
      items,
      meta: { total, page, pageSize, totalPages },
      settings,
    };
  }

  async getDormantPriorityQueue(limit = 50) {
    return this.getClubMembers({
      dormancy: 'PRIORITY_DORMANT',
      onlyClubMembers: false,
      sortBy: 'priority',
      page: 1,
      pageSize: limit,
    });
  }

  /** اعطای هدیه امتیاز بازگشت به مشتری راکد + ثبت دوره تنفس + ارسال پیامک اختیاری */
  async grantReactivationBonus(customerId: string, dto: GrantReactivationBonusDto = {}) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        clubStatus: true,
        clubJoinedAt: true,
        loyaltyPoints: true,
        smsOptOut: true,
      },
    });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    const settings = await this.getSettings();
    const bonusPoints = Math.max(1, dto.points ?? settings.reactivationBonusPoints ?? 40);
    const cooldownDays = Math.max(1, dto.cooldownDays ?? settings.reactivationCooldownDays ?? 30);
    const now = new Date();
    const mutedUntil = new Date(now.getTime() + cooldownDays * MS_PER_DAY);

    const { newPoints, tx } = await this.prisma.$transaction(async (txClient) => {
      await txClient.customer.update({
        where: { id: customerId },
        data: {
          loyaltyPoints: { increment: bonusPoints },
          clubStatus: customer.clubStatus === 'NOT_ENROLLED' ? 'ACTIVE' : customer.clubStatus,
          clubJoinedAt: customer.clubJoinedAt ?? now,
          lastFollowUpAt: now,
          dormancyMutedUntil: mutedUntil,
        },
      });

      const fresh = await txClient.customer.findUnique({
        where: { id: customerId },
        select: { loyaltyPoints: true },
      });

      const walletTx = await txClient.customerWalletTransaction.create({
        data: {
          customerId,
          type: 'REACTIVATION_BONUS',
          points: bonusPoints,
          amountRials: bonusPoints * settings.pointToRialRate,
          notes:
            dto.notes?.trim() ||
            `هدیه ویژه باشگاه مشتریان جهت احیا و دعوت به همکاری مجدد (${bonusPoints} امتیاز)`,
        },
      });

      return {
        newPoints: fresh?.loyaltyPoints ?? customer.loyaltyPoints + bonusPoints,
        tx: walletTx,
      };
    });

    await this.evaluateCustomerTier(customerId);

    let smsQueued = false;
    if (dto.sendSms && !customer.smsOptOut && this.smsService) {
      smsQueued = await this.tryQueueSms(customerId, 'dormant_club_reactivation', {
        points: String(bonusPoints),
      });
    }

    return {
      success: true,
      pointsAwarded: bonusPoints,
      newPoints,
      walletBalanceRials: newPoints * settings.pointToRialRate,
      dormancyMutedUntil: mutedUntil,
      smsQueued,
      transaction: tx,
    };
  }

  private async tryQueueSms(
    customerId: string,
    templateKey: string,
    extra: Record<string, string>,
  ): Promise<boolean> {
    if (!this.smsService) return false;
    try {
      const preview = await this.smsService.preview(customerId, templateKey, extra);
      if (!preview.isActive || preview.optedOut || !preview.phone) {
        return false;
      }
      await this.smsService.queue({
        customerId,
        templateKey,
        body: preview.body,
      });
      return true;
    } catch (err: any) {
      this.logger.warn(
        `Best-effort SMS (${templateKey}) skipped for customer ${customerId}: ${err?.message || err}`,
      );
      return false;
    }
  }
}
