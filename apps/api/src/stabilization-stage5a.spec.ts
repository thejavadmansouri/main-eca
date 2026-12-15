import { BadRequestException } from '@nestjs/common';
import { NotificationsService } from './notifications/notifications.service';
import { OfficeAutomationService } from './office-automation/office-automation.service';

function withPrismaDefaults<T extends Record<string, any>>(overrides: T): any {
  const defaultDelegate = () => ({
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    groupBy: jest.fn().mockResolvedValue([]),
    aggregate: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({}),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    upsert: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  });
  return new Proxy(overrides, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (typeof prop !== 'string') return undefined;
      const d = defaultDelegate();
      (target as any)[prop] = d;
      return d;
    },
  });
}

describe('Stage 5A Stabilization — Notifications, Bulletins & Office ROLE/PERMISSION WS (Red → Green)', () => {
  it('STAB-46: getUnreadCount and getSidebarSummary include unread / pending-ack published bulletins without double-counting systemCount', async () => {
    const prisma: any = withPrismaDefaults({
      staffNotification: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      notificationBulletinRecipient: {
        findMany: jest.fn().mockResolvedValue([
          {
            bulletinId: 'bul-1',
            readVersion: 0,
            acknowledgedVersion: 0,
            dismissedAt: null,
            bulletin: {
              id: 'bul-1',
              title: 'ابلاغ تغییر شیفت برش',
              message: 'شروع شیفت صبح ساعت ۷:۳۰ است.',
              type: 'ANNOUNCEMENT',
              currentVersion: 1,
              requiresAck: true,
              isPinned: false,
              updatedAt: new Date('2026-12-15T06:00:00Z'),
              createdAt: new Date('2026-12-15T06:00:00Z'),
            },
          },
        ]),
      },
      userNotificationPreference: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      chatReadState: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      systemAlertState: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      internalMessage: {
        count: jest.fn().mockResolvedValue(0),
      },
      chatGroupMember: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      chatChannelMember: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      adminRequestStep: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      correspondenceReferral: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    });

    const service = new NotificationsService(prisma);

    const unread = await service.getUnreadCount('u-worker');
    expect(unread.count).toBe(1);

    const summary = await service.getSidebarSummary({
      userId: 'u-worker',
      role: 'STAFF',
      permissions: [],
    });
    const notifRoute = summary.routes['/admin/notifications'];
    expect(notifRoute).toBeDefined();
    expect(notifRoute.count).toBe(1);
    expect(notifRoute.systemCount).toBe(0);
    expect(notifRoute.items.some((i: any) => i.id === 'bulletin:bul-1' && i.source === 'staff')).toBe(
      true,
    );
  });

  it('STAB-48: submitRequest and decideRequest for ROLE/PERMISSION steps broadcast WS office.changed, invalidate sidebarCache, and getSidebarSummary matches approverPermission', async () => {
    const events: any = {
      sendToUsers: jest.fn(),
      broadcast: jest.fn(),
    };
    const notificationsMock: any = {
      invalidateSidebarCache: jest.fn(),
    };

    const officePrisma: any = {
      $transaction: jest.fn(async (fn: any) => fn(officePrisma)),
      employee: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'emp-req',
          departmentId: 'dep-1',
          department: { id: 'dep-1', name: 'تولید' },
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-req',
          role: 'STAFF',
          employee: { id: 'emp-req', departmentId: 'dep-1', department: { id: 'dep-1', name: 'تولید' } },
        }),
      },
      workflowTemplate: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tpl-perm',
          name: 'درخواست مالی کارگاهی',
          category: 'FINANCIAL',
          isActive: true,
          fieldSchema: null,
          steps: [
            {
              id: 'ts-1',
              stepOrder: 1,
              title: 'تأیید حسابداری',
              approverType: 'PERMISSION',
              approverUserId: null,
              approverRole: null,
              approverPermission: 'hr:payroll',
              slaHours: 24,
              allowDelegate: true,
            },
          ],
        }),
      },
      adminRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 'req-perm-1',
          requestNumber: data.requestNumber,
          category: data.category,
          confidentiality: data.confidentiality,
          sourceType: null,
          sourceId: null,
          requesterUserId: data.requesterUserId,
          steps: [
            {
              id: 'step-1',
              stepOrder: 1,
              title: 'تأیید حسابداری',
              approverType: 'PERMISSION',
              approverUserId: null,
              approverRole: null,
              approverPermission: 'hr:payroll',
              delegatedToUserId: null,
              status: 'PENDING',
            },
          ],
        })),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    const officeService = new OfficeAutomationService(
      officePrisma,
      events,
      notificationsMock,
    );

    await officeService.createRequest(
      { userId: 'u-req', role: 'STAFF', permissions: [] },
      { templateId: 'tpl-perm', title: 'تأیید فاکتور کارگاه' },
    );

    expect(events.broadcast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'office.changed', requestId: 'req-perm-1' }),
    );
    expect(notificationsMock.invalidateSidebarCache).toHaveBeenCalled();

    // همچنین در NotificationsService.getSidebarSummary مراحل مبتنی بر مجوز (approverPermission) باید شمرده شوند
    const stepFindMany = jest.fn().mockResolvedValue([
      {
        id: 'step-1',
        stepOrder: 1,
        approverUserId: null,
        approverRole: null,
        approverPermission: 'hr:payroll',
        delegatedToUserId: null,
        createdAt: new Date('2026-12-15T07:00:00Z'),
        request: {
          id: 'req-perm-1',
          requestNumber: 'REQ-1405-0001',
          title: 'تأیید فاکتور کارگاه',
          priority: 'HIGH',
          currentStepOrder: 1,
          createdAt: new Date('2026-12-15T07:00:00Z'),
        },
      },
    ]);
    const notifPrisma: any = withPrismaDefaults({
      staffNotification: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      notificationBulletinRecipient: { findMany: jest.fn().mockResolvedValue([]) },
      userNotificationPreference: { findUnique: jest.fn().mockResolvedValue(null) },
      chatReadState: { findMany: jest.fn().mockResolvedValue([]) },
      systemAlertState: { findMany: jest.fn().mockResolvedValue([]) },
      internalMessage: { count: jest.fn().mockResolvedValue(0) },
      chatGroupMember: { findMany: jest.fn().mockResolvedValue([]) },
      chatChannelMember: { findMany: jest.fn().mockResolvedValue([]) },
      adminRequestStep: { findMany: stepFindMany },
      correspondenceReferral: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const notifService = new NotificationsService(notifPrisma);
    await notifService.getSidebarSummary({
      userId: 'u-payroll',
      role: 'STAFF',
      permissions: ['hr:payroll'],
    });
    const whereArg = stepFindMany.mock.calls[0][0].where;
    expect(JSON.stringify(whereArg)).toContain('approverPermission');
  });

  it('STAB-59: listBulletins counts ALL PUBLISHED unread & pendingAck globally across pagination and excludes RETRACTED bulletins', async () => {
    const prisma: any = {
      notificationBulletin: {
        findMany: jest.fn().mockResolvedValue([
          // صفحهٔ فعلی با limit=1 یک ابلاغ RETRACTED برمی‌گرداند که قبلاً نیاز به ack داشته است
          {
            id: 'bul-retracted',
            title: 'ابلاغ لغوشده',
            message: 'لغو',
            status: 'RETRACTED',
            currentVersion: 2,
            requiresAck: true,
            isPinned: false,
            updatedAt: new Date(),
            recipients: [
              { userId: 'u-1', isActive: true, readVersion: 0, acknowledgedVersion: 0, dismissedAt: null },
            ],
            _count: { comments: 0, revisions: 2 },
          },
        ]),
        count: jest.fn().mockResolvedValue(3),
      },
      notificationBulletinRecipient: {
        findMany: jest.fn().mockImplementation(async (args: any) => {
          // اگر کوئری برای وضعیت retractedIds باشد
          if (args?.where?.bulletin?.status === 'RETRACTED') {
            return [{ bulletinId: 'bul-retracted' }];
          }
          // همهٔ ابلاغ‌های PUBLISHED کاربر (حتی بیرون از limit=1 فعلی)
          return [
            {
              bulletinId: 'bul-pub-1',
              isActive: true,
              readVersion: 0,
              acknowledgedVersion: 0,
              dismissedAt: null,
              bulletin: { status: 'PUBLISHED', currentVersion: 1, requiresAck: true },
            },
            {
              bulletinId: 'bul-pub-2',
              isActive: true,
              readVersion: 0,
              acknowledgedVersion: 0,
              dismissedAt: null,
              bulletin: { status: 'PUBLISHED', currentVersion: 2, requiresAck: true },
            },
          ];
        }),
      },
    };

    const service = new NotificationsService(prisma);
    const res = await service.listBulletins(
      { userId: 'u-1', role: 'MANAGER', permissions: ['notifications:manage'] },
      { limit: 1, includeRetracted: true },
    );

    expect(res.pendingAckCount).toBe(2);
    expect(res.unreadCount).toBe(2);
  });

  it('STAB-60: updateBulletinAudience throws 400 BadRequest on RETRACTED bulletin without sending WS notifications', async () => {
    const events: any = { sendToUsers: jest.fn() };
    const prisma: any = {
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'u-1' }, { id: 'u-2' }]),
      },
      notificationBulletin: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'bul-ret',
          title: 'ابلاغ پس‌گرفته‌شده',
          message: 'متن',
          type: 'ANNOUNCEMENT',
          linkUrl: null,
          status: 'RETRACTED',
          currentVersion: 2,
          recipients: [{ userId: 'u-1', isActive: true }],
        }),
        update: jest.fn().mockResolvedValue({ id: 'bul-ret', status: 'RETRACTED', currentVersion: 3 }),
      },
      notificationBulletinRevision: { create: jest.fn().mockResolvedValue({}) },
      notificationBulletinRecipient: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new NotificationsService(prisma, events);

    await expect(
      service.updateBulletinAudience(
        { userId: 'mgr-1', role: 'MANAGER', permissions: ['notifications:manage'] },
        'bul-ret',
        { audienceScope: 'ALL' },
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.notificationBulletin.update).not.toHaveBeenCalled();
    expect(events.sendToUsers).not.toHaveBeenCalled();
  });
});
