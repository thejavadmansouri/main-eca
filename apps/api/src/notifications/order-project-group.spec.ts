import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import {
  buildOrderChatGroupName,
  formatProjectBriefMessage,
} from './order-project-group.helper';
import { WoodIndustryService } from '../wood-industry/wood-industry.service';

describe('Order Project Chat Group', () => {
  describe('buildOrderChatGroupName', () => {
    it('نام گروه را بر اساس عنوان پروژه و کد سفارش می‌سازد و در عنوان‌های طولانی کد را حفظ می‌کند', () => {
      expect(
        buildOrderChatGroupName({
          code: 'WD-1405-0123',
          projectTitle: 'کابینت آشپزخانه نیاوران',
          customerName: 'آقای رضایی',
        }),
      ).toBe('کابینت آشپزخانه نیاوران (WD-1405-0123)');

      expect(
        buildOrderChatGroupName({
          code: 'WD-1405-0123',
          projectTitle: null,
          customerName: 'آقای رضایی',
        }),
      ).toBe('آقای رضایی (WD-1405-0123)');

      expect(
        buildOrderChatGroupName({
          code: 'WD-1405-0123',
          projectTitle: null,
          customerName: null,
          product: null,
        }),
      ).toBe('سفارش WD-1405-0123');

      const longName = buildOrderChatGroupName({
        code: 'WD-1405-0123',
        projectTitle: 'پروژه بسیار بزرگ دکوراسیون اداری و کابینت تمام‌چوب طبقه چهارم برج سپهر سعادت‌آباد تهران',
      });
      expect(longName.length).toBeLessThanOrEqual(80);
      expect(longName).toContain('(WD-1405-0123)');
    });
  });

  describe('formatProjectBriefMessage', () => {
    it('اطلاعات کامل اجرایی پروژه را شامل می‌شود و ارقام مالی محرمانه ندارد', () => {
      const msg = formatProjectBriefMessage({
        code: 'WD-1405-0456',
        projectTitle: 'کمد دیواری پروژه ونک',
        productName: 'کمد ریلی',
        targetQuantity: 2,
        priority: 2,
        customerName: 'مهندس کریمی',
        customerPhone: '09123456789',
        deliveryDestination: 'PROJECT_ADDRESS',
        deliveryAddress: 'تهران، ونک، خیابان ملاصدرا',
        hardwareScope: 'WORKSHOP',
        requiredServices: ['CUTTING', 'CNC'],
        routeNames: ['برش ورق', 'سی‌ان‌سی و ابزار', 'مونتاژ یونیت'],
        totalRows: 12,
        totalPieces: 24,
        cncCount: 4,
        edgeBandedCount: 10,
        materialTypes: ['ام‌دی‌اف سفید ۱۶ میل'],
        profiles: [{ itemType: 'GLASS', title: 'شیشه دودی', dimensions: '۴۰۰×۸۰۰', quantity: 2, unit: 'جام' }],
        bomMaterials: [{ materialName: 'ورق MDF سفید', plannedQuantity: 6, unit: 'ورق' }],
        assignedInstaller: 'استاد حسینی',
        installerPhone: '09129998877',
        notes: 'لولاها آرام‌بند بلوم باشد.',
      });

      expect(msg).toContain('WD-1405-0456');
      expect(msg).toContain('کمد دیواری پروژه ونک');
      expect(msg).toContain('برش ورق ← سی‌ان‌سی و ابزار ← مونتاژ یونیت');
      expect(msg).toContain('مهندس کریمی');
      expect(msg).toContain('تهران، ونک، خیابان ملاصدرا');
      expect(msg).toContain('شیشه دودی');
      expect(msg).toContain('ورق MDF سفید: 6 ورق');
      expect(msg).toContain('استاد حسینی');
      expect(msg).toContain('لولاها آرام‌بند بلوم باشد.');
      expect(msg).not.toContain('ریال');
      expect(msg).not.toContain('تومان');
      expect(msg).not.toContain('قیمت');
    });
  });

  describe('NotificationsService.ensureOrderProjectGroup', () => {
    const makeEnv = () => {
      const createdGroups: any[] = [];
      const createdMessages: any[] = [];
      const createdNotifications: any[] = [];
      const events = {
        sendToUsers: jest.fn(),
        broadcast: jest.fn(),
      };

      const prisma: any = {
        chatGroup: {
          findUnique: jest.fn(),
          create: jest.fn().mockImplementation(async ({ data }: any) => {
            const g = {
              id: 'grp-proj-1',
              name: data.name,
              description: data.description,
              icon: data.icon,
              createdById: data.createdById,
              productionOrderId: data.productionOrderId,
              members: data.members.create,
            };
            createdGroups.push(g);
            return g;
          }),
        },
        chatGroupMember: {
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
          findUnique: jest.fn(),
        },
        productionOrder: {
          findUnique: jest.fn().mockImplementation(async ({ select }: any) => {
            if (select?.operations) {
              return {
                id: 'ord-1',
                customRoute: ['SAW', 'CNC'],
                assignedInstaller: 'رضا نصاب',
                installerPhone: '09121112233',
                operations: [],
                stationCollaborators: [{ userId: 'u-collab' }],
                workSessions: [{ operatorUserId: 'u-session' }],
                appointments: [
                  {
                    responsibleUserId: 'u-measurer',
                    nextFollowUpOwnerId: null,
                    participants: [{ userId: 'u-appt-part', employee: null }],
                  },
                ],
              };
            }
            return {
              id: 'ord-1',
              code: 'WD-1405-0777',
              projectTitle: 'پروژه آشپزخانه فرشته',
              customerName: 'خانم محمدی',
              customerPhone: '09120001122',
              endClientName: null,
              targetQuantity: 1,
              lastPieceNumber: 8,
              status: 'IN_PROGRESS',
              currentStage: 'SAW',
              progressPercent: 0,
              priority: 1,
              startDate: new Date(),
              dueDate: null,
              estimatedCompletionDate: null,
              isDelayed: false,
              isPaused: false,
              pauseReason: null,
              customerType: 'B2C',
              deliveryDestination: 'PROJECT_ADDRESS',
              deliveryAddress: 'فرشته، پلاک ۱۲',
              hardwareScope: 'WORKSHOP',
              requiredServices: ['CUTTING', 'CNC'],
              customRoute: ['SAW', 'CNC'],
              assignedInstaller: 'رضا نصاب',
              installerPhone: '09121112233',
              notes: 'درب‌ها مگنتی باشد.',
              trackingToken: 'trk-1',
              salePrice: 500000000,
              unitCost: 200000000,
              totalCost: 200000000,
              product: { id: 'p1', name: 'کابینت مدرن', sku: 'CAB-1' },
              bom: {
                id: 'bom-1',
                quantity: 1,
                items: [
                  {
                    materialId: 'm1',
                    quantity: 4,
                    unit: 'ورق',
                    material: { id: 'm1', name: 'MDF سفید', sku: 'MDF-W', unit: 'ورق' },
                  },
                ],
              },
              cuttingListItems: [
                {
                  id: 'c1',
                  partName: 'درب',
                  materialType: 'MDF سفید',
                  lengthMm: 720,
                  widthMm: 450,
                  thicknessMm: 16,
                  quantity: 2,
                  edgeL1: '2mm',
                  edgeL2: '2mm',
                  edgeW1: null,
                  edgeW2: null,
                  currentStationCode: 'SAW',
                  status: 'PENDING',
                  designSnapshot: { cncRequired: true },
                },
              ],
              stageUpdates: [],
              stationCollaborators: [],
            };
          }),
        },
        workstation: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'ws-saw', code: 'SAW', name: 'برش ورق', assignedUserId: 'u-saw', assignedUserName: 'علی برشکار' },
            { id: 'ws-cnc', code: 'CNC', name: 'سی‌ان‌سی', assignedUserId: 'u-cnc', assignedUserName: 'حسن سی‌ان‌سی' },
          ]),
        },
        customField: { findUnique: jest.fn().mockResolvedValue(null) },
        customFieldValue: { findUnique: jest.fn().mockResolvedValue(null) },
        workTask: {
          findUnique: jest.fn().mockResolvedValue({
            requestedById: null,
            assignedToId: 'u-warehouse',
            assignees: [],
          }),
        },
        employee: {
          findMany: jest.fn().mockResolvedValue([
            { userId: 'u-installer', mobile: '09121112233' },
            { userId: 'u-unrelated-emp', mobile: '09128889900' },
          ]),
        },
        woodOrderProfile: { findMany: jest.fn().mockResolvedValue([]) },
        user: {
          findMany: jest.fn().mockImplementation(async ({ where }: any) => {
            const requested = new Set<string>(where?.id?.in ?? []);
            const allUsers = [
              { id: 'u-manager', role: 'MANAGER' },
              { id: 'u-saw', role: 'STAFF' },
              { id: 'u-cnc', role: 'STAFF' },
              { id: 'u-collab', role: 'STAFF' },
              { id: 'u-session', role: 'STAFF' },
              { id: 'u-measurer', role: 'STAFF' },
              { id: 'u-appt-part', role: 'STAFF' },
              { id: 'u-warehouse', role: 'STAFF' },
              { id: 'u-installer', role: 'STAFF' },
              { id: 'u-extra', role: 'STAFF' },
              { id: 'u-unrelated', role: 'STAFF' },
              { id: 'u-unrelated-admin', role: 'ADMIN' },
            ];
            return allUsers.filter((u) => requested.has(u.id));
          }),
          findFirst: jest.fn(),
        },
        internalMessage: {
          create: jest.fn().mockImplementation(async ({ data }: any) => {
            const msg = { id: `msg-${createdMessages.length + 1}`, ...data };
            createdMessages.push(msg);
            return msg;
          }),
        },
        staffNotification: {
          createMany: jest.fn().mockImplementation(async ({ data }: any) => {
            createdNotifications.push(...data);
            return { count: data.length };
          }),
        },
      };

      const service = new NotificationsService(prisma, events as any);
      return { prisma, service, events, createdGroups, createdMessages, createdNotifications };
    };

    it('فقط افراد درگیر پروژه را عضو گروه می‌کند، اطلاعات پروژه را درج می‌کند و افراد غیرمرتبط را حذف می‌کند', async () => {
      const { prisma, service, events, createdGroups, createdMessages, createdNotifications } = makeEnv();
      prisma.chatGroup.findUnique.mockResolvedValueOnce(null);

      const res = await service.ensureOrderProjectGroup('ord-1', {
        actorUserId: 'u-manager',
        extraMemberIds: ['u-extra'],
      });

      expect(res).toEqual({
        id: 'grp-proj-1',
        channelId: 'group:grp-proj-1',
        name: 'پروژه آشپزخانه فرشته (WD-1405-0777)',
        memberCount: 10,
        created: true,
      });

      const memberIds = createdGroups[0].members.map((m: any) => m.userId);
      expect(memberIds).toEqual(
        expect.arrayContaining([
          'u-manager',
          'u-saw',
          'u-cnc',
          'u-collab',
          'u-session',
          'u-measurer',
          'u-appt-part',
          'u-warehouse',
          'u-installer',
          'u-extra',
        ]),
      );
      expect(memberIds).not.toContain('u-unrelated');
      expect(memberIds).not.toContain('u-unrelated-admin');
      expect(memberIds).not.toContain('u-unrelated-emp');

      // پیام آغازین شامل اطلاعات و ارجاع سفارش
      expect(createdMessages).toHaveLength(1);
      expect(createdMessages[0].channelId).toBe('group:grp-proj-1');
      expect(createdMessages[0].content).toContain('پروژه آشپزخانه فرشته');
      expect(createdMessages[0].content).toContain('فرشته، پلاک ۱۲');
      expect(createdMessages[0].content).toContain('درب‌ها مگنتی باشد.');
      expect(createdMessages[0].attachments[0]).toMatchObject({
        type: 'reference',
        entityType: 'production_order',
        entityId: 'ord-1',
        code: 'WD-1405-0777',
      });

      // اعلان فقط برای اعضای گروه
      const notifiedRecipients = createdNotifications.map((n) => n.recipientId);
      expect(notifiedRecipients).toHaveLength(10);
      expect(notifiedRecipients).not.toContain('u-unrelated');
      expect(events.sendToUsers).toHaveBeenCalledWith(
        expect.not.arrayContaining(['u-unrelated', 'u-unrelated-admin']),
        expect.objectContaining({ type: 'chat.message', channelId: 'group:grp-proj-1' }),
      );
    });

    it('در فراخوانی تکراری گروه دوم نمی‌سازد و فقط اعضای جدید را همگام می‌کند', async () => {
      const { prisma, service, createdGroups, createdMessages } = makeEnv();
      prisma.chatGroup.findUnique.mockResolvedValueOnce({
        id: 'grp-proj-1',
        name: 'پروژه آشپزخانه فرشته (WD-1405-0777)',
        members: [
          { userId: 'u-manager' },
          { userId: 'u-saw' },
          { userId: 'u-cnc' },
          { userId: 'u-collab' },
          { userId: 'u-session' },
          { userId: 'u-measurer' },
          { userId: 'u-appt-part' },
          { userId: 'u-warehouse' },
          { userId: 'u-installer' },
        ],
      });

      const res = await service.ensureOrderProjectGroup('ord-1', {
        actorUserId: 'u-manager',
        extraMemberIds: ['u-extra'],
      });

      expect(res.created).toBe(false);
      expect(createdGroups).toHaveLength(0);
      expect(createdMessages).toHaveLength(0);
      expect(prisma.chatGroupMember.createMany).toHaveBeenCalledWith({
        data: [{ groupId: 'grp-proj-1', userId: 'u-extra' }],
        skipDuplicates: true,
      });
    });
  });

  describe('NotificationsService.getProjectGroupInfo', () => {
    it('اطلاعات پروژه را به عضو گروه می‌دهد و غیرعضو را رد می‌کند', async () => {
      const prisma: any = {
        chatGroupMember: {
          findUnique: jest.fn()
            .mockResolvedValueOnce({ groupId: 'grp-1' })
            .mockResolvedValueOnce(null),
        },
        chatGroup: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'grp-1',
            name: 'پروژه تست (WD-1)',
            productionOrderId: 'ord-1',
            members: [
              {
                user: {
                  id: 'u-saw',
                  fullName: 'علی برشکار',
                  username: 'ali',
                  role: 'STAFF',
                  avatarAssetId: null,
                  employee: { jobTitle: 'اپراتور برش' },
                },
              },
            ],
          }),
        },
        productionOrder: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'ord-1',
            code: 'WD-1',
            projectTitle: 'پروژه تست',
            targetQuantity: 1,
            lastPieceNumber: 2,
            status: 'IN_PROGRESS',
            currentStage: 'SAW',
            progressPercent: 10,
            priority: 1,
            startDate: null,
            dueDate: null,
            estimatedCompletionDate: null,
            isDelayed: false,
            isPaused: false,
            pauseReason: null,
            customerType: 'B2C',
            customerName: 'مشتری تست',
            customerPhone: '09120000000',
            endClientName: null,
            deliveryDestination: 'WORKSHOP',
            deliveryAddress: null,
            hardwareScope: 'WORKSHOP',
            requiredServices: ['CUTTING'],
            customRoute: ['SAW'],
            assignedInstaller: null,
            installerPhone: null,
            notes: 'یادداشت فنی',
            trackingToken: 'trk',
            product: { id: 'p1', name: 'کابینت', sku: 'CAB' },
            bom: { id: 'b1', quantity: 1, items: [] },
            cuttingListItems: [],
            stageUpdates: [],
            stationCollaborators: [],
          }),
        },
        workstation: {
          findMany: jest.fn().mockResolvedValue([
            { code: 'SAW', name: 'برش ورق', assignedUserName: 'علی برشکار' },
          ]),
        },
        woodOrderProfile: { findMany: jest.fn().mockResolvedValue([]) },
      };

      const service = new NotificationsService(prisma);
      const info = await service.getProjectGroupInfo('u-saw', 'grp-1');
      expect(info.order.code).toBe('WD-1');
      expect(info.group.members).toHaveLength(1);
      expect(info.route[0]).toMatchObject({ stationCode: 'SAW', stationName: 'برش ورق' });
      expect((info.order as any).salePrice).toBeUndefined();
      expect((info.order as any).unitCost).toBeUndefined();

      await expect(service.getProjectGroupInfo('outsider', 'grp-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('WoodIndustryService.authorizeProductionRelease integration', () => {
    it('پس از ورود سفارش به خط تولید، گروه پروژه را می‌سازد و در خروجی برمی‌گرداند', async () => {
      const order = {
        id: 'ord-rel-1',
        code: 'WD-1405-0999',
        status: 'DRAFT',
        customRoute: ['SAW'],
        projectTitle: 'پروژه سعادت‌آباد',
      };
      const tx = {
        workstation: { findMany: jest.fn().mockResolvedValue([{ code: 'SAW' }]), findFirst: jest.fn().mockResolvedValue(null) },
        productionOrder: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'IN_PROGRESS' }),
        },
        cuttingListItem: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
        productionStageUpdate: { create: jest.fn() },
        staffNotification: { create: jest.fn(), createMany: jest.fn() },
      };
      const prisma: any = {
        productionOrder: { findUnique: jest.fn().mockResolvedValue(order) },
        $transaction: jest.fn((cb: any) => cb(tx)),
      };
      const notificationsMock = {
        ensureOrderProjectGroup: jest.fn().mockResolvedValue({
          id: 'grp-999',
          channelId: 'group:grp-999',
          name: 'پروژه سعادت‌آباد (WD-1405-0999)',
          memberCount: 3,
          created: true,
        }),
      };

      const service = new WoodIndustryService(
        prisma,
        { post: jest.fn() } as any,
        { broadcast: jest.fn() } as any,
        { execute: jest.fn() } as any,
        notificationsMock as any,
      );
      jest.spyOn(service, 'reserveForStart').mockResolvedValue({
        warehouseId: 'wh-1',
        feasibilityStatus: 'READY_FOR_PRODUCTION',
        hasShortage: false,
        materials: [],
      } as any);

      const res: any = await service.authorizeProductionRelease(
        'ord-rel-1',
        { authorizedBy: 'مدیر', projectGroupMemberIds: ['u-designer'] },
        { userId: 'u-admin', role: 'ADMIN' },
      );

      expect(notificationsMock.ensureOrderProjectGroup).toHaveBeenCalledWith('ord-rel-1', {
        actorUserId: 'u-admin',
        extraMemberIds: ['u-designer'],
      });
      expect(res.projectChatGroup).toMatchObject({
        id: 'grp-999',
        channelId: 'group:grp-999',
      });
    });
  });
});
