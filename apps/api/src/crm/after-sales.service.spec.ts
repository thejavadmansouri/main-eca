import { AfterSalesService } from './after-sales.service';

describe('AfterSalesService', () => {
  const makeHarness = () => {
    const followUps: any[] = [];
    const installationOrders: any[] = [];
    const walletTxs: any[] = [];
    const notifications: any[] = [];
    let customerPoints = 30;
    let lastSatisfactionScore: number | null = null;

    const settings = {
      id: 'singleton',
      isClubActive: true,
      autoEnrollAfterInstall: true,
      sendAutoClubSms: false,
      installCompletionBonus: 30,
      surveyBonusPoints: 15,
      reactivationBonusPoints: 40,
      pointToRialRate: 1000,
      postInstallFollowUpDelayHours: 48,
      reactivationCooldownDays: 30,
      dormantWarningDaysWholesale: 45,
      dormantCriticalDaysWholesale: 90,
      dormantWarningDaysRetail: 90,
      dormantCriticalDaysRetail: 180,
    };

    const prisma: any = {
      productionOrder: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id === 'po-1') {
            return {
              id: 'po-1',
              code: 'ORD-1405-001',
              customerId: 'cust-1',
              projectTitle: 'کابینت آشپزخانه',
              currentStage: 'READY_TO_INSTALL',
              status: 'IN_PROGRESS',
              deliveryAddress: 'تهران، سعادت‌آباد',
              customerPhone: '09121112233',
              customerName: 'علی رضایی',
              assignedInstaller: 'استاد حسینی',
              installationOrders: [],
            };
          }
          return null;
        }),
        findMany: jest.fn(async ({ where }: any = {}) =>
          followUps.filter((f) => {
            if (where?.type && f.type !== where.type) return false;
            if (where?.customerId?.in && !where.customerId.in.includes(f.customerId)) {
              return false;
            }
            if (where?.OR) {
              const matchesOr = where.OR.some((cond: any) => {
                if (cond.status?.in) return cond.status.in.includes(f.status);
                if (cond.completedAt?.gte && f.completedAt) {
                  return f.completedAt >= cond.completedAt.gte;
                }
                return false;
              });
              if (!matchesOr) return false;
            }
            return true;
          }),
        ),
      },
      installationOrder: {
        count: jest.fn(async () => installationOrders.length),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `inst-${installationOrders.length + 1}`, ...data };
          installationOrders.push(row);
          return row;
        }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          firstName: 'علی',
          lastName: 'رضایی',
          address: 'تهران',
          loyaltyPoints: customerPoints,
          phones: [{ phone: '09121112233', isPrimary: true }],
        })),
        update: jest.fn(async ({ data }: any) => {
          if (data.loyaltyPoints?.increment) customerPoints += data.loyaltyPoints.increment;
          if (data.lastSatisfactionScore !== undefined) {
            lastSatisfactionScore = data.lastSatisfactionScore;
          }
          return { id: 'cust-1', loyaltyPoints: customerPoints };
        }),
      },
      customerWalletTransaction: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `wtx-${walletTxs.length + 1}`, ...data };
          walletTxs.push(row);
          return row;
        }),
      },
      afterSalesFollowUp: {
        findFirst: jest.fn(async ({ where }: any) => {
          return (
            followUps.find((f) => {
              if (where.type && f.type !== where.type) return false;
              if (where.customerId && f.customerId !== where.customerId) return false;
              if (where.productionOrderId && f.productionOrderId !== where.productionOrderId) {
                return false;
              }
              if (where.status?.in && !where.status.in.includes(f.status)) return false;
              return true;
            }) ?? null
          );
        }),
        findUnique: jest.fn(async ({ where }: any) =>
          followUps.find((f) => f.id === where.id) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any = {}) =>
          followUps.filter((f) => {
            if (where?.type && f.type !== where.type) return false;
            if (where?.customerId?.in && !where.customerId.in.includes(f.customerId)) {
              return false;
            }
            if (where?.OR) {
              const matchesOr = where.OR.some((cond: any) => {
                if (cond.status?.in) return cond.status.in.includes(f.status);
                if (cond.completedAt?.gte && f.completedAt) {
                  return f.completedAt >= cond.completedAt.gte;
                }
                return false;
              });
              if (!matchesOr) return false;
            }
            return true;
          }),
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `fu-${followUps.length + 1}`,
            surveyBonusAwarded: false,
            autoTicketId: null,
            createdAt: new Date(),
            customer: {
              id: 'cust-1',
              firstName: 'علی',
              lastName: 'رضایی',
              address: 'تهران',
              phones: [{ phone: '09121112233', isPrimary: true }],
            },
            productionOrder: {
              id: 'po-1',
              code: 'ORD-1405-001',
              projectTitle: 'کابینت آشپزخانه',
              deliveryAddress: 'تهران، سعادت‌آباد',
              customerPhone: '09121112233',
              assignedInstaller: 'استاد حسینی',
            },
            installationOrder: null,
            ...data,
          };
          followUps.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = followUps.findIndex((f) => f.id === where.id);
          followUps[idx] = { ...followUps[idx], ...data };
          return followUps[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const f of followUps) {
            if (where.type && f.type !== where.type) continue;
            if (where.status?.in && !where.status.in.includes(f.status)) continue;
            Object.assign(f, data);
            count += 1;
          }
          return { count };
        }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'mgr-1' }]),
      },
      staffNotification: {
        createMany: jest.fn(async ({ data }: any) => {
          notifications.push(...data);
          return { count: data.length };
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };

    const customerClub: any = {
      getSettings: jest.fn().mockResolvedValue(settings),
      enrollCustomerAfterInstallation: jest.fn().mockResolvedValue({
        enrolled: true,
        pointsAwarded: 30,
      }),
      evaluateCustomerTier: jest.fn().mockResolvedValue(undefined),
      grantReactivationBonus: jest.fn().mockResolvedValue({
        pointsAwarded: 40,
        smsQueued: false,
      }),
      getClubMembers: jest.fn().mockResolvedValue({ items: [], settings }),
    };

    const crmService: any = {
      createTicket: jest.fn().mockResolvedValue({
        id: 'tck-1',
        ticketNumber: 'TCK-1405-0001',
      }),
      createLead: jest.fn().mockResolvedValue({ id: 'lead-1' }),
    };

    const service = new AfterSalesService(prisma, customerClub, crmService);

    return {
      service,
      prisma,
      customerClub,
      crmService,
      followUps,
      installationOrders,
      walletTxs,
      notifications,
      getPoints: () => customerPoints,
      getLastScore: () => lastSatisfactionScore,
    };
  };

  it('برای سفارش آماده نصب فقط یک پیگیری هماهنگی زمان نصب می‌سازد و با تبدیل به حکم اعزام بسته می‌شود', async () => {
    const { service, followUps, installationOrders } = makeHarness();

    const first = await service.ensureInstallSchedulingFollowUp('po-1');
    const second = await service.ensureInstallSchedulingFollowUp('po-1');

    expect(first).not.toBeNull();
    expect(second?.id).toBe(first?.id);
    expect(followUps).toHaveLength(1);

    const scheduled = await service.recordInstallScheduling(
      first!.id,
      {
        preferredInstallDate: '2026-12-20T09:00:00Z',
        siteReadyStatus: 'READY',
        createInstallationOrder: true,
      },
      'کارشناس نصب',
    );

    expect(installationOrders).toHaveLength(1);
    expect(installationOrders[0].orderNumber).toMatch(/^INST-/);
    expect(scheduled.status).toBe('COMPLETED');
    expect(scheduled.outcome).toBe('SCHEDULED_INSTALL');
  });

  it('پس از تکمیل نصب، عضویت باشگاه را اجرا و نظرسنجی ۴۸ ساعت بعد را زمان‌بندی می‌کند', async () => {
    const { service, customerClub, followUps } = makeHarness();
    await service.ensureInstallSchedulingFollowUp('po-1');

    const res = await service.onInstallationCompleted({
      customerId: 'cust-1',
      productionOrderId: 'po-1',
      installationOrderId: 'inst-1',
      orderNumber: 'INST-1405-0001',
    });

    expect(res.handled).toBe(true);
    expect(customerClub.enrollCustomerAfterInstallation).toHaveBeenCalledWith(
      'cust-1',
      expect.objectContaining({ installationOrderId: 'inst-1' }),
    );
    const survey = followUps.find((f) => f.type === 'POST_INSTALL_SATISFACTION');
    expect(survey).toBeDefined();
    const diffHours = (new Date(survey.dueAt).getTime() - Date.now()) / 3_600_000;
    expect(diffHours).toBeGreaterThan(46);
    expect(diffHours).toBeLessThan(50);
  });

  it('امتیاز رضایت <= ۳ به‌طور خودکار تیکت گارانتی فوری باز می‌کند و امتیاز باشگاه نمی‌دهد', async () => {
    const { service, crmService, followUps, notifications, getPoints, getLastScore } = makeHarness();
    await service.onInstallationCompleted({
      customerId: 'cust-1',
      productionOrderId: 'po-1',
      installationOrderId: 'inst-1',
    });

    const surveyFu = followUps.find((f) => f.type === 'POST_INSTALL_SATISFACTION');

    const res = await service.submitSatisfaction(
      surveyFu.id,
      {
        satisfactionScore: 2,
        dissatisfactionReason: 'درب کابینت رگلاژ نیست',
      },
      'CRM_CALL',
      'پشتیبان',
    );

    expect(res.ticketCreated).toBe(true);
    expect(res.ticketNumber).toBe('TCK-1405-0001');
    expect(res.pointsAwarded).toBe(0);
    expect(crmService.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({
        priority: 'URGENT',
        category: 'INSTALLATION',
        warrantyCovered: true,
      }),
      'پشتیبان',
    );
    expect(notifications).toHaveLength(1);
    expect(getPoints()).toBe(30);
    expect(getLastScore()).toBe(2);
  });

  it('امتیاز رضایت >= ۴ امتیاز نظرسنجی واریز می‌کند و چک‌آپ دوره‌ای می‌سازد (بدون تکرار)', async () => {
    const { service, crmService, followUps, getPoints } = makeHarness();
    await service.onInstallationCompleted({
      customerId: 'cust-1',
      productionOrderId: 'po-1',
      installationOrderId: 'inst-1',
    });

    const surveyFu = followUps.find((f) => f.type === 'POST_INSTALL_SATISFACTION');
    const first = await service.submitSatisfaction(
      surveyFu.id,
      {
        satisfactionScore: 5,
        wouldRecommend: true,
        schedulePeriodicCheckInDays: 90,
      },
      'PUBLIC_TRACK',
    );

    expect(first.ticketCreated).toBe(false);
    expect(first.pointsAwarded).toBe(15);
    expect(getPoints()).toBe(45);
    expect(crmService.createTicket).not.toHaveBeenCalled();
    expect(followUps.some((f) => f.type === 'PERIODIC_CHECKIN')).toBe(true);

    // ثبت مجدد نباید امتیاز تکراری بدهد
    const second = await service.submitSatisfaction(
      surveyFu.id,
      { satisfactionScore: 5 },
      'PUBLIC_TRACK',
    );
    expect(second.pointsAwarded).toBe(0);
    expect(getPoints()).toBe(45);
  });

  it('اسکن خودکار مشتریان راکد، پیگیری تکراری و خارج از دوره تنفس نمی‌سازد', async () => {
    const { service, customerClub, followUps } = makeHarness();
    customerClub.getClubMembers.mockResolvedValue({
      settings: { reactivationCooldownDays: 30 },
      items: [
        {
          customerId: 'cust-dormant-1',
          priorityScore: 85,
          daysSinceLastActivity: 120,
          isEnrolled: true,
          loyaltyTier: { name: 'طلایی' },
          inCooldown: false,
          needsIssueResolutionFirst: false,
        },
        {
          customerId: 'cust-cooldown-2',
          priorityScore: 40,
          daysSinceLastActivity: 110,
          isEnrolled: true,
          loyaltyTier: null,
          inCooldown: true,
          needsIssueResolutionFirst: false,
        },
      ],
    });

    const firstRun = await service.scanAndGenerateAutoFollowUps();
    expect(firstRun.createdDormantReactivation).toBe(1);
    expect(followUps.filter((f) => f.type === 'DORMANT_REACTIVATION')).toHaveLength(1);

    // اجرای دوم نباید تکراری بسازد
    const secondRun = await service.scanAndGenerateAutoFollowUps();
    expect(secondRun.createdDormantReactivation).toBe(0);
  });
});
