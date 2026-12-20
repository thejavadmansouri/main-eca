import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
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
    it('فقط روند تولید و لیست اندازه‌ها را شامل می‌شود و هیچ مبلغ مالی، شماره مشتری یا متریال مصرفی ندارد', () => {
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
      expect(msg).toContain('شیشه دودی');
      expect(msg).toContain('لولاها آرام‌بند بلوم باشد.');
      expect(msg).not.toContain('09123456789');
      expect(msg).not.toContain('09129998877');
      expect(msg).not.toContain('ورق MDF سفید: 6 ورق');
      expect(msg).not.toContain('اقلام فرمول ساخت');
      expect(msg).not.toContain('ریال');
      expect(msg).not.toContain('تومان');
      expect(msg).not.toContain('قیمت');
      expect(msg).not.toContain('فاکتور');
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

      // پیام آغازین فقط روند تولید و مشخصات فنی را دارد؛ شماره تلفن و متریال مصرفی ندارد
      expect(createdMessages).toHaveLength(1);
      expect(createdMessages[0].channelId).toBe('group:grp-proj-1');
      expect(createdMessages[0].content).toContain('پروژه آشپزخانه فرشته');
      expect(createdMessages[0].content).toContain('درب‌ها مگنتی باشد.');
      expect(createdMessages[0].content).not.toContain('09120001122');
      expect(createdMessages[0].content).not.toContain('MDF سفید: 4 ورق');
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
    const buildInfoEnv = (projectSettings: any = null) => {
      const prisma: any = {
        chatGroupMember: {
          findUnique: jest.fn().mockImplementation(async ({ where }: any) => {
            const uid = where?.groupId_userId?.userId;
            if (uid === 'u-saw' || uid === 'u-mgr') return { groupId: 'grp-1' };
            return null;
          }),
        },
        chatGroup: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'grp-1',
            name: 'پروژه تست (WD-1)',
            productionOrderId: 'ord-1',
            projectSettings,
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
              {
                user: {
                  id: 'u-mgr',
                  fullName: 'مدیر تولید',
                  username: 'mgr',
                  role: 'MANAGER',
                  avatarAssetId: null,
                  employee: { jobTitle: 'مدیر کارخانه' },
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
            deliveryAddress: 'آدرس مشتری',
            hardwareScope: 'WORKSHOP',
            requiredServices: ['CUTTING'],
            customRoute: ['SAW'],
            assignedInstaller: 'استاد نصب',
            installerPhone: '09121111111',
            notes: 'یادداشت فنی',
            product: { id: 'p1', name: 'کابینت', sku: 'CAB' },
            cuttingListItems: [
              {
                id: 'c1',
                partName: 'درب راست',
                materialType: 'MDF سفید',
                lengthMm: 720,
                widthMm: 450,
                thicknessMm: 16,
                quantity: 2,
                edgeL1: '2mm',
                edgeL2: null,
                edgeW1: null,
                edgeW2: null,
                currentStationCode: 'SAW',
                status: 'PENDING',
                designSnapshot: null,
              },
            ],
            stageUpdates: [
              {
                id: 'su-veneer',
                stationCode: 'VENEER_PRESS',
                title: 'مصرف روکش گردو (12.50 متر)',
                notes: 'رول V-1 — مانده رول: 37.50 متر • پرت چیدمان: 5%',
                photos: ['/notifications/messages/attachments/att-stage-1'],
                operatorName: 'کارگاه',
                createdAt: new Date('2026-12-15T10:00:00.000Z'),
              },
              {
                id: 'su-paint',
                stationCode: 'FINISHING',
                title: 'آماده‌سازی و ترکیب فرمول رنگ (RAL-9010)',
                notes: 'بچ رنگ #3 با وزن کل 1,250 گرم ساخته شد. خشک‌کن: 45 دقیقه.',
                photos: [],
                operatorName: 'اتاق رنگ',
                createdAt: new Date('2026-12-15T11:00:00.000Z'),
              },
              {
                id: 'su-sign',
                stationCode: 'INSTALLED',
                title: 'امضای رضایت و تحویل نهایی پروژه توسط کارفرما',
                notes: 'امضا ثبت شد.',
                photos: ['data:image/png;base64,SIGNATURE_SECRET'],
                operatorName: 'مشتری',
                createdAt: new Date('2026-12-15T12:00:00.000Z'),
              },
            ],
            posts: [
              {
                id: 'post-1',
                title: 'مونتاژ یونیت آشپزخانه',
                description: 'نصب اولیه انجام شد',
                installerName: 'رضا',
                category: 'ASSEMBLY',
                photos: ['data:image/jpeg;base64,POST_PHOTO'],
                createdAt: new Date('2026-12-15T13:00:00.000Z'),
              },
            ],
            stationCollaborators: [],
          }),
        },
        workstation: {
          findMany: jest.fn().mockResolvedValue([
            { code: 'SAW', name: 'برش ورق', assignedUserName: 'علی برشکار' },
          ]),
        },
        woodOrderProfile: { findMany: jest.fn().mockResolvedValue([]) },
        projectGroupAsset: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'asset-meas-1',
              groupId: 'grp-1',
              kind: 'MEASUREMENT',
              title: 'اندازه دیوار سینک',
              dimensions: '2400×600',
              notes: 'لوله آب در وسط',
              attachmentUrl: null,
              fileName: null,
              mimeType: null,
              createdAt: new Date('2026-12-15T09:00:00.000Z'),
              createdBy: { id: 'u-mgr', fullName: 'مدیر تولید', role: 'MANAGER' },
            },
            {
              id: 'asset-photo-1',
              groupId: 'grp-1',
              kind: 'PHOTO',
              title: 'عکس محل نصب',
              dimensions: null,
              notes: null,
              attachmentUrl: '/notifications/messages/attachments/att-photo-1',
              fileName: 'site.jpg',
              mimeType: 'image/jpeg',
              createdAt: new Date('2026-12-15T09:30:00.000Z'),
              createdBy: { id: 'u-saw', fullName: 'علی برشکار', role: 'STAFF' },
            },
          ]),
        },
      };
      return { prisma, service: new NotificationsService(prisma) };
    };

    it('شماره تلفن مشتری، متریال مصرفی و اطلاعات مالی را برای غیرمدیریت مخفی می‌کند و غیرعضو را رد می‌کند', async () => {
      const { service } = buildInfoEnv();

      const staffInfo = await service.getProjectGroupInfo('u-saw', 'grp-1', 'STAFF');
      expect(staffInfo.order.code).toBe('WD-1');
      expect(staffInfo.viewer).toEqual({ isManager: false, canManage: false, canUploadAssets: true });
      expect(staffInfo.order.customerPhone).toBeNull();
      expect(staffInfo.order.installerPhone).toBeNull();
      expect((staffInfo as any).bomMaterials).toBeUndefined();
      expect((staffInfo.cuttingList as any).materialsSummary).toBeUndefined();
      expect((staffInfo.order as any).salePrice).toBeUndefined();
      expect((staffInfo.order as any).unitCost).toBeUndefined();

      // پالایش مقادیر متریال مصرفی در گزارش مراحل و حذف عکس امضای مشتری از گالری
      const veneerUpdate = staffInfo.recentUpdates.find((u) => u.id === 'su-veneer');
      expect(veneerUpdate?.title).toBe('اجرای روکش گردو');
      expect(veneerUpdate?.notes).toBeNull();
      const paintUpdate = staffInfo.recentUpdates.find((u) => u.id === 'su-paint');
      expect(paintUpdate?.notes).not.toContain('گرم');
      expect(staffInfo.photos.map((p) => p.url)).not.toContain('data:image/png;base64,SIGNATURE_SECRET');
      expect(staffInfo.photos.some((p) => p.id === 'asset:asset-photo-1' && p.canDelete === false)).toBe(true);
      expect(staffInfo.measurements).toHaveLength(1);

      const managerInfo = await service.getProjectGroupInfo('u-mgr', 'grp-1', 'MANAGER');
      expect(managerInfo.viewer).toEqual({ isManager: true, canManage: true, canUploadAssets: true });
      expect(managerInfo.order.customerPhone).toBe('09120000000');
      expect((managerInfo as any).bomMaterials).toBeUndefined();
      expect(managerInfo.photos.some((p) => p.id === 'asset:asset-photo-1' && p.canDelete === true)).toBe(true);

      await expect(service.getProjectGroupInfo('outsider', 'grp-1', 'STAFF')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('تنظیمات مخفی‌سازی مدیر را روی خروجی getProjectGroupInfo اعمال می‌کند', async () => {
      const { service } = buildInfoEnv({
        showMeasurements: false,
        showProjectPhotos: false,
        showCustomerName: false,
        showCustomerPhoneToManagers: false,
        allowMemberUploads: false,
      });

      const info = await service.getProjectGroupInfo('u-mgr', 'grp-1', 'MANAGER');
      expect(info.order.customerName).toBeNull();
      expect(info.order.customerPhone).toBeNull();
      expect(info.cuttingList.items).toEqual([]);
      expect(info.measurements).toEqual([]);
      expect(info.photos).toEqual([]);

      const staffInfo = await service.getProjectGroupInfo('u-saw', 'grp-1', 'STAFF');
      expect(staffInfo.viewer.canUploadAssets).toBe(false);
    });
  });

  describe('Manager-only controls, project assets & reference blocking', () => {
    it('فقط مدیر سیستم می‌تواند گروه پروژه، تنظیمات و حذف آیتم‌ها را مدیریت کند (حتی اگر کارمند سازنده بوده باشد)', async () => {
      const prisma: any = {
        chatGroup: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'grp-1',
            createdById: 'u-staff',
            productionOrderId: 'ord-1',
            projectSettings: null,
            members: [{ userId: 'u-staff' }, { userId: 'u-admin' }],
          }),
          update: jest.fn().mockResolvedValue({
            id: 'grp-1',
            name: 'نام جدید',
            description: null,
            icon: '🏗️',
            createdById: 'u-staff',
            productionOrderId: 'ord-1',
            projectSettings: { showCustomerName: false },
            createdAt: new Date(),
            updatedAt: new Date(),
            members: [{ user: { id: 'u-admin', fullName: 'مدیر', username: 'admin', role: 'ADMIN' } }],
          }),
          delete: jest.fn(),
        },
        chatGroupMember: {
          findUnique: jest.fn().mockResolvedValue({ groupId: 'grp-1' }),
          findMany: jest.fn().mockResolvedValue([{ userId: 'u-staff' }, { userId: 'u-admin' }]),
        },
        projectGroupAsset: {
          findFirst: jest.fn().mockResolvedValue({ id: 'asset-1', kind: 'PHOTO', title: 'عکس' }),
          delete: jest.fn().mockResolvedValue({ id: 'asset-1' }),
        },
      };
      const service = new NotificationsService(prisma, { sendToUsers: jest.fn() } as any);

      await expect(
        service.updateChatGroup('u-staff', 'grp-1', { name: 'تغییر غیرمجاز' }, 'STAFF'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.deleteChatGroup('u-staff', 'grp-1', 'STAFF'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.updateProjectGroupSettings('u-staff', 'grp-1', { showCustomerName: false }, 'STAFF'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.deleteProjectGroupAsset('u-staff', 'grp-1', 'asset-1', 'STAFF'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const settingsRes = await service.updateProjectGroupSettings(
        'u-admin',
        'grp-1',
        { showCustomerName: false, allowMemberUploads: false },
        'ADMIN',
      );
      expect(settingsRes.settings.showCustomerName).toBe(false);
      expect(settingsRes.settings.allowMemberUploads).toBe(false);

      const deleted = await service.deleteProjectGroupAsset('u-admin', 'grp-1', 'asset-1', 'ADMIN');
      expect(deleted).toEqual({ success: true });
    });

    it('ثبت عکس و اندازه، محدودیت آپلود اعضا و دسترسی فایل پیوست پروژه را کنترل می‌کند', async () => {
      const attUuid = '11111111-1111-4111-8111-111111111111';
      const prisma: any = {
        chatGroupMember: {
          findUnique: jest.fn().mockResolvedValue({ groupId: 'grp-1' }),
          findFirst: jest.fn()
            .mockResolvedValueOnce({ groupId: 'grp-1' })
            .mockResolvedValueOnce(null),
        },
        chatGroup: {
          findUnique: jest.fn()
            .mockResolvedValueOnce({
              id: 'grp-1',
              productionOrderId: 'ord-1',
              projectSettings: { allowMemberUploads: false },
              members: [{ userId: 'u-staff' }, { userId: 'u-admin' }],
            })
            .mockResolvedValueOnce({
              id: 'grp-1',
              productionOrderId: 'ord-1',
              projectSettings: { allowMemberUploads: true },
              members: [{ userId: 'u-staff' }, { userId: 'u-admin' }],
            }),
        },
        chatAttachment: {
          findFirst: jest.fn().mockResolvedValue({
            id: attUuid,
            kind: 'image',
            fileName: 'kitchen.jpg',
            mimeType: 'image/jpeg',
          }),
          findUnique: jest.fn().mockResolvedValue({
            id: attUuid,
            uploaderId: 'u-admin',
            fileName: 'kitchen.jpg',
            mimeType: 'image/jpeg',
            kind: 'image',
            storagePath: 'storage/chat/kitchen.jpg',
            bytes: 1024,
          }),
        },
        internalMessage: { findMany: jest.fn().mockResolvedValue([]) },
        projectGroupAsset: {
          create: jest.fn().mockImplementation(async ({ data }: any) => ({
            id: 'asset-new',
            ...data,
            createdAt: new Date(),
            createdBy: { id: data.createdById, fullName: 'علی برشکار' },
          })),
          findMany: jest.fn().mockResolvedValue([{ groupId: 'grp-1' }]),
        },
      };
      const service = new NotificationsService(prisma, { sendToUsers: jest.fn() } as any);

      // وقتی allowMemberUploads=false است، کارمند نمی‌تواند عکس/اندازه ثبت کند
      await expect(
        service.createProjectGroupAsset(
          'u-staff',
          'grp-1',
          { kind: 'MEASUREMENT', title: 'اندازه جدید' },
          'STAFF',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // وقتی allowMemberUploads=true است، عضو گروه می‌تواند عکس آپلودشده ثبت کند
      const added = await service.createProjectGroupAsset(
        'u-staff',
        'grp-1',
        {
          kind: 'PHOTO',
          title: 'عکس برش',
          attachmentUrl: `/notifications/messages/attachments/${attUuid}`,
        },
        'STAFF',
      );
      expect(added.kind).toBe('PHOTO');
      expect(added.canDelete).toBe(false);

      // عضو دیگر گروه می‌تواند فایل پیوست ثبت‌شده در ProjectGroupAsset را ببیند، غیرعضو 403 می‌گیرد
      const fileAccess = await service.getChatAttachmentFile('u-staff', attUuid);
      expect(fileAccess.fileName).toBe('kitchen.jpg');
      await expect(service.getChatAttachmentFile('outsider', attUuid)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('ارسال ارجاع فاکتور مالی یا پرونده تماس مشتری در گروه پروژه را مسدود می‌کند', async () => {
      const prisma: any = {
        user: {
          findUnique: jest.fn().mockResolvedValue({ role: 'ADMIN', permissions: [], canManageSite: false }),
        },
        chatGroupMember: {
          findUnique: jest.fn().mockResolvedValue({ groupId: 'grp-1' }),
        },
        chatGroup: {
          findUnique: jest.fn().mockResolvedValue({ productionOrderId: 'ord-1' }),
        },
        saleInvoice: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inv-1',
            number: 101,
            status: 'FINALIZED',
            total: 50000000,
            customer: { firstName: 'مشتری', lastName: 'تست' },
          }),
        },
      };
      const service = new NotificationsService(prisma);

      await expect(
        service.sendMessage(
          'u-admin',
          {
            channelId: 'group:grp-1',
            content: 'فاکتور پروژه',
            attachments: [{ type: 'reference', entityType: 'sale_invoice', entityId: 'inv-1' }],
          },
          { role: 'ADMIN', permissions: [] },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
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
