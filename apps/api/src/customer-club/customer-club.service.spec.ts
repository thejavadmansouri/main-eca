import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { CustomerClubService, computeDormancyMetrics } from './customer-club.service';
import {
  AdjustCustomerPointsDto,
  UpdateClubSettingsDto,
  UpdateLoyaltyTierDto,
} from './dto/customer-club.dto';

describe('CustomerClubService (Bugs 33 & 34)', () => {
  const makeHarness = (initialPoints = 20) => {
    let points = initialPoints;
    const txLogs: any[] = [];
    const settingsRow = {
      id: 'singleton',
      scoringBasis: 'COMBINED',
      pointsPerRial: 0.0001,
      pointsPerSheet: 5,
      pointToRialRate: 1000,
      maxDiscountPercent: 30,
      onTimePaymentBonus: 25,
      referralPoints: 50,
      isClubActive: true,
    };

    const prisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      customerClubSettings: {
        findUnique: jest.fn().mockResolvedValue(settingsRow),
        upsert: jest.fn(async ({ create }: any) => create),
      },
      customerLoyaltyTier: {
        create: jest.fn(async ({ data }: any) => ({ id: 'tier-1', ...data })),
        update: jest.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      saleInvoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          loyaltyPoints: points,
          loyaltyTierId: null,
          loyaltyTier: null,
          totalAreaPurchased: 0,
        })),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const required = where?.loyaltyPoints?.gte ?? 0;
          if (points < required) return { count: 0 };
          if (data?.loyaltyPoints?.decrement) {
            points -= data.loyaltyPoints.decrement;
          }
          return { count: 1 };
        }),
        update: jest.fn(async ({ data }: any) => {
          if (data?.loyaltyPoints?.increment) {
            points += data.loyaltyPoints.increment;
          }
          return { id: 'cust-1', loyaltyPoints: points };
        }),
      },
      customerWalletTransaction: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `wtx-${txLogs.length + 1}`, ...data };
          txLogs.push(row);
          return row;
        }),
      },
      $transaction: jest.fn(async (arg: any) => {
        if (typeof arg === 'function') return arg(prisma);
        return Promise.all(arg);
      }),
    };

    return {
      prisma,
      txLogs,
      getPoints: () => points,
      service: new CustomerClubService(prisma),
    };
  };

  it('DTOهای باشگاه مشتریان ترتیب سطح، ضریب ریالی و فیلدهای امتیاز را اعتبارسنجی می‌کنند (باگ ۳۳)', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    await expect(
      pipe.transform(
        {
          name: 'VIP',
          color: '#f59e0b',
          minSpend: 0,
          minAreaSqM: 0,
          discountPercent: 10,
          pointsMultiplier: 1.5,
          sortOrder: 1,
        },
        { type: 'body', metatype: UpdateLoyaltyTierDto },
      ),
    ).resolves.toMatchObject({ sortOrder: 1 });

    await expect(
      pipe.transform(
        {
          name: 'بدون ترتیب',
          color: '#f59e0b',
          minSpend: 0,
          minAreaSqM: 0,
          discountPercent: 10,
          pointsMultiplier: 1.5,
        },
        { type: 'body', metatype: UpdateLoyaltyTierDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        {
          scoringBasis: 'COMBINED',
          pointsPerRial: 0.0002,
          pointsPerSheet: 5,
          pointToRialRate: 1000,
          maxDiscountPercent: 30,
          onTimePaymentBonus: 25,
          referralPoints: 50,
          isClubActive: true,
        },
        { type: 'body', metatype: UpdateClubSettingsDto },
      ),
    ).resolves.toMatchObject({ pointsPerRial: 0.0002 });

    await expect(
      pipe.transform(
        { points: -10, notes: 'کسر دستی' },
        { type: 'body', metatype: AdjustCustomerPointsDto },
      ),
    ).resolves.toEqual({ points: -10, notes: 'کسر دستی' });
  });

  it('کسر بیش از موجودی امتیاز را رد می‌کند تا تراکنش و مانده مغایرت نگیرند (باگ ۳۴)', async () => {
    const { service, txLogs, getPoints } = makeHarness(20);

    await expect(
      service.adjustCustomerPoints('cust-1', {
        points: -50,
        notes: 'کسر غیرمجاز ۵۰ امتیازی',
      }),
    ).rejects.toMatchObject({
      message: 'موجودی امتیاز کافی نیست',
    });
    expect(getPoints()).toBe(20);
    expect(txLogs).toHaveLength(0);
  });

  it('کسر هم‌زمان امتیاز وقتی موجودی هم‌زمان کم شده باشد با updateMany متوقف می‌شود و منفی نمی‌شود (باگ ۳۴)', async () => {
    const { service, prisma, txLogs, getPoints } = makeHarness(20);
    prisma.customer.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.adjustCustomerPoints('cust-1', {
        points: -15,
        notes: 'درخواست هم‌زمان',
      }),
    ).rejects.toMatchObject({
      message: 'موجودی امتیاز کافی نیست',
    });
    expect(getPoints()).toBe(20);
    expect(txLogs).toHaveLength(0);

    // کسر مجاز و افزایش مجاز هر دو تاریخچه دقیق می‌سازند
    const resDeduct = await service.adjustCustomerPoints('cust-1', {
      points: -15,
      notes: 'استفاده از امتیاز',
    });
    expect(resDeduct.newPoints).toBe(5);
    expect(txLogs[0].points).toBe(-15);

    const resAdd = await service.adjustCustomerPoints('cust-1', {
      points: 30,
      notes: 'پاداش تسویه',
    });
    expect(resAdd.newPoints).toBe(35);
    expect(txLogs[1].points).toBe(30);

    prisma.customer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.adjustCustomerPoints('missing', { points: 10, notes: 'تست' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CustomerClubService — Post-Install Enrollment & Dormancy Priority', () => {
  const baseSettings = {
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
  };

  it('پس از اتمام نصب، مشتری را به‌صورت Idempotent عضو باشگاه می‌کند و امتیاز تکراری نمی‌دهد', async () => {
    let clubStatus = 'NOT_ENROLLED';
    let clubJoinedAt: Date | null = null;
    let points = 0;
    const walletTxs: any[] = [];

    const prisma: any = {
      customerClubSettings: { findUnique: jest.fn().mockResolvedValue(baseSettings) },
      customerLoyaltyTier: { findMany: jest.fn().mockResolvedValue([]) },
      saleInvoice: { aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }) },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          clubStatus,
          clubJoinedAt,
          loyaltyPoints: points,
          loyaltyTierId: null,
          loyaltyTier: null,
          totalAreaPurchased: 0,
          smsOptOut: false,
        })),
        update: jest.fn(async ({ data }: any) => {
          if (data.clubStatus) clubStatus = data.clubStatus;
          if (data.clubJoinedAt) clubJoinedAt = data.clubJoinedAt;
          if (data.loyaltyPoints?.increment) points += data.loyaltyPoints.increment;
          return { id: 'cust-1', clubStatus, clubJoinedAt, loyaltyPoints: points };
        }),
      },
      customerWalletTransaction: {
        findFirst: jest.fn(async ({ where }: any) =>
          walletTxs.find((t) => t.type === where.type && t.orderId === where.orderId) ?? null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `wtx-${walletTxs.length + 1}`, ...data };
          walletTxs.push(row);
          return row;
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };

    const service = new CustomerClubService(prisma);

    const first = await service.enrollCustomerAfterInstallation('cust-1', {
      installationOrderId: 'inst-1',
      orderNumber: 'INST-1405-0001',
    });
    expect(first.enrolled).toBe(true);
    expect(first.pointsAwarded).toBe(30);
    expect(clubStatus).toBe('ACTIVE');
    expect(points).toBe(30);
    expect(walletTxs).toHaveLength(1);

    // فراخوانی مجدد برای همان نصب نباید امتیاز تکراری بدهد
    const second = await service.enrollCustomerAfterInstallation('cust-1', {
      installationOrderId: 'inst-1',
      orderNumber: 'INST-1405-0001',
    });
    expect(second.pointsAwarded).toBe(0);
    expect(points).toBe(30);
    expect(walletTxs).toHaveLength(1);
  });

  it('آستانه‌های رکود همکار و خرده را درست تفکیک می‌کند و مشتریان راکد باارزش را در اولویت بالاتری قرار می‌دهد', () => {
    const now = new Date('2026-12-17T09:00:00Z');
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
    const settings = {
      dormantWarningDaysWholesale: 45,
      dormantCriticalDaysWholesale: 90,
      dormantWarningDaysRetail: 90,
      dormantCriticalDaysRetail: 180,
      reactivationCooldownDays: 30,
    };

    // همکار با ۱۱۰ روز بی‌خبری -> DORMANT
    const dormantWholesale = computeDormancyMetrics({
      isWholesale: true,
      isEnrolled: true,
      lastActivityAt: daysAgo(110),
      totalSpend: 1_500_000_000,
      orderCount: 6,
      tierSortOrder: 3,
      lastSatisfactionScore: 5,
      openTicketCount: 0,
      lastFollowUpAt: null,
      dormancyMutedUntil: null,
      settings,
      now,
    });

    // مصرف‌کننده با ۱۱۰ روز بی‌خبری -> AT_RISK (آستانه بحرانی خرده ۱۸۰ روز است)
    const atRiskRetail = computeDormancyMetrics({
      isWholesale: false,
      isEnrolled: true,
      lastActivityAt: daysAgo(110),
      totalSpend: 100_000_000,
      orderCount: 1,
      tierSortOrder: 1,
      lastSatisfactionScore: 4,
      openTicketCount: 0,
      lastFollowUpAt: null,
      dormancyMutedUntil: null,
      settings,
      now,
    });

    // مشتری فعال ۱۰ روزه
    const activeCustomer = computeDormancyMetrics({
      isWholesale: false,
      isEnrolled: true,
      lastActivityAt: daysAgo(10),
      totalSpend: 2_000_000_000,
      orderCount: 8,
      tierSortOrder: 4,
      lastSatisfactionScore: 5,
      openTicketCount: 0,
      lastFollowUpAt: null,
      dormancyMutedUntil: null,
      settings,
      now,
    });

    // مشتری در دوره تنفس
    const cooledDown = computeDormancyMetrics({
      isWholesale: true,
      isEnrolled: true,
      lastActivityAt: daysAgo(110),
      totalSpend: 1_500_000_000,
      orderCount: 6,
      tierSortOrder: 3,
      lastSatisfactionScore: 5,
      openTicketCount: 1,
      lastFollowUpAt: daysAgo(5),
      dormancyMutedUntil: new Date(now.getTime() + 20 * 86_400_000),
      settings,
      now,
    });

    expect(dormantWholesale.dormancyState).toBe('DORMANT');
    expect(atRiskRetail.dormancyState).toBe('AT_RISK');
    expect(activeCustomer.dormancyState).toBe('ACTIVE');
    expect(dormantWholesale.priorityScore).toBeGreaterThan(atRiskRetail.priorityScore);
    expect(atRiskRetail.priorityScore).toBeGreaterThan(activeCustomer.priorityScore);
    expect(cooledDown.inCooldown).toBe(true);
    expect(cooledDown.needsIssueResolutionFirst).toBe(true);
    expect(dormantWholesale.priorityScore).toBeGreaterThan(cooledDown.priorityScore);
  });

  it('اعطای هدیه احیای باشگاه تراکنش REACTIVATION_BONUS ثبت کرده و دوره تنفس را فعال می‌کند', async () => {
    let points = 10;
    let mutedUntil: Date | null = null;
    const txs: any[] = [];

    const prisma: any = {
      customerClubSettings: { findUnique: jest.fn().mockResolvedValue(baseSettings) },
      customerLoyaltyTier: { findMany: jest.fn().mockResolvedValue([]) },
      saleInvoice: { aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }) },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          clubStatus: 'DORMANT',
          clubJoinedAt: new Date('2026-01-01'),
          loyaltyPoints: points,
          loyaltyTierId: null,
          loyaltyTier: null,
          totalAreaPurchased: 0,
          smsOptOut: false,
        })),
        update: jest.fn(async ({ data }: any) => {
          if (data.loyaltyPoints?.increment) points += data.loyaltyPoints.increment;
          if (data.dormancyMutedUntil) mutedUntil = data.dormancyMutedUntil;
          return { id: 'cust-1', loyaltyPoints: points };
        }),
      },
      customerWalletTransaction: {
        create: jest.fn(async ({ data }: any) => {
          txs.push(data);
          return { id: 'wtx-1', ...data };
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };

    const service = new CustomerClubService(prisma);
    const res = await service.grantReactivationBonus('cust-1', { points: 50 });

    expect(res.pointsAwarded).toBe(50);
    expect(res.newPoints).toBe(60);
    expect(txs[0].type).toBe('REACTIVATION_BONUS');
    expect(mutedUntil).toBeInstanceOf(Date);
  });
});
