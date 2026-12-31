import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { resolveSidebarRoute } from './sidebar-notifications';

describe('NotificationsService', () => {
  const makeService = () => {
    const prisma = {
      user: { findMany: jest.fn(), findUnique: jest.fn() },
      staffNotification: {
        createMany: jest.fn(),
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      chatReadState: {
        findMany: jest.fn(),
        upsert: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        deleteMany: jest.fn(),
      },
      chatGroupMember: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      chatGroup: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      chatAttachment: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      chatMessageReaction: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        delete: jest.fn(),
      },
      chatMessagePin: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        delete: jest.fn(),
      },
      chatMessageBookmark: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        delete: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      internalMessage: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        groupBy: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      userNotificationPreference: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
      },
      productionOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      onlineOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      crmLead: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      customer: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    prisma.chatGroupMember.findMany.mockResolvedValue([]);
    return { prisma, service: new NotificationsService(prisma as any) };
  };

  describe('editMessage', () => {
    const message = { id: 'm1', senderId: 'me', channelId: 'general', content: 'old', editedAt: null };

    it.each(['ADMIN', 'MANAGER'])('allows %s to edit only the content of their own sent message', async (role) => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findUnique.mockResolvedValue(message);
      prisma.internalMessage.updateMany.mockResolvedValue({ count: 1 });
      const edited = await service.editMessage('me', 'm1', '  new  ', { role });
      expect(edited).toEqual({ id: 'm1', content: 'new', editedAt: expect.any(Date) });
      expect(prisma.internalMessage.updateMany).toHaveBeenCalledWith({
        where: { id: 'm1', senderId: 'me', editedAt: null },
        data: { content: 'new', editedAt: edited.editedAt },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'me', entityId: 'm1', action: 'CHAT_MESSAGE_EDITED' }),
      });
    });

    it('rejects staff, another sender, non-members and empty text-only edits', async () => {
      const { prisma, service } = makeService();
      const actor = { role: 'ADMIN' };
      prisma.internalMessage.findUnique.mockResolvedValue(message);
      await expect(service.editMessage('me', 'm1', 'new', { role: 'STAFF' })).rejects.toThrow(ForbiddenException);
      await expect(service.editMessage('other', 'm1', 'new', actor)).rejects.toThrow(ForbiddenException);
      await expect(service.editMessage('me', 'm1', '  ', actor)).rejects.toThrow(BadRequestException);
      prisma.internalMessage.findUnique.mockResolvedValue({ ...message, channelId: 'group:g1' });
      prisma.chatGroupMember.findUnique.mockResolvedValue(null);
      await expect(service.editMessage('me', 'm1', 'new', actor)).rejects.toThrow(ForbiddenException);
      expect(prisma.internalMessage.updateMany).not.toHaveBeenCalled();
    });

    it('allows clearing a DM caption, skips unchanged edits and detects competing writes', async () => {
      const { prisma, service } = makeService();
      const actor = { role: 'MANAGER' };
      prisma.internalMessage.findUnique.mockResolvedValue({ ...message, recipientId: 'peer', attachments: [{ type: 'file' }] });
      await service.editMessage('me', 'm1', 'old', actor);
      expect(prisma.internalMessage.updateMany).not.toHaveBeenCalled();
      prisma.internalMessage.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
      expect((await service.editMessage('me', 'm1', ' ', actor)).content).toBe('');
      await expect(service.editMessage('me', 'm1', 'new', actor)).rejects.toThrow(ConflictException);
    });
  });

  describe('sendNotification', () => {
    it('ارسال همگانی برای همهٔ پرسنل فعال یک ردیف می‌سازد', async () => {
      const { prisma, service } = makeService();
      prisma.user.findMany.mockResolvedValue([{ id: 'u1' }, { id: 'u2' }]);
      prisma.staffNotification.createMany.mockResolvedValue({ count: 2 });

      const result = await service.sendNotification('admin-1', {
        recipientId: 'ALL',
        title: 'اطلاعیه',
        message: 'متن',
        type: 'ANNOUNCEMENT',
      });

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        select: { id: true },
      });
      const data = prisma.staffNotification.createMany.mock.calls[0][0].data;
      expect(data).toHaveLength(2);
      expect(data[0]).toMatchObject({
        recipientId: 'u1',
        senderId: 'admin-1',
        title: 'اطلاعیه',
        type: 'ANNOUNCEMENT',
      });
      expect(result).toEqual({ count: 2, broadcast: true });
    });

    it('گیرندهٔ ناموجود خطای ۴۰۴ فارسی می‌دهد', async () => {
      const { prisma, service } = makeService();
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.sendNotification('admin-1', {
          recipientId: 'ghost',
          title: 'عنوان',
          message: 'متن',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.staffNotification.create).not.toHaveBeenCalled();
    });
  });

  describe('sendMessage', () => {
    it('پیام بدون متن و بدون پیوست رد می‌شود', async () => {
      const { prisma, service } = makeService();
      await expect(service.sendMessage('u1', { channelId: 'general', content: '   ' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.internalMessage.create).not.toHaveBeenCalled();
    });

    it('پیام مستقیم به خود کاربر رد می‌شود', async () => {
      const { service } = makeService();
      await expect(service.sendMessage('u1', { recipientId: 'u1', content: 'سلام' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('گیرندهٔ غیرفعال یا ناموجود خطای ۴۰۴ می‌دهد', async () => {
      const { prisma, service } = makeService();
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: false });

      await expect(service.sendMessage('u1', { recipientId: 'u2', content: 'سلام' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.internalMessage.create).not.toHaveBeenCalled();
    });

    it('پیام مستقیم معتبر با متنِ trim‌شده و پیوست آپلودشده ذخیره می‌شود', async () => {
      const { prisma, service } = makeService();
      const attId = '11111111-1111-4111-8111-111111111111';
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: true });
      prisma.chatAttachment.findMany.mockResolvedValue([
        { id: attId, kind: 'image', fileName: 'p.png', bytes: 2048 },
      ]);
      prisma.internalMessage.create.mockResolvedValue({ id: 'm1' });

      await service.sendMessage('u1', {
        recipientId: 'u2',
        content: '  سلام کارگاه  ',
        attachments: [{ type: 'image', url: `/notifications/messages/attachments/${attId}`, name: 'p.png' }],
      });

      const args = prisma.internalMessage.create.mock.calls[0][0];
      expect(args.data).toMatchObject({
        senderId: 'u1',
        recipientId: 'u2',
        channelId: null,
        content: 'سلام کارگاه',
      });
      expect(args.data.attachments).toEqual([
        {
          type: 'image',
          url: `/notifications/messages/attachments/${attId}`,
          name: 'p.png',
          size: '2.0 KB',
        },
      ]);
    });

    it('ارسال پیوست با data: یا blob: یا javascript: به‌طور کامل رد می‌شود', async () => {
      const { prisma, service } = makeService();
      for (const badUrl of [
        'data:image/png;base64,xx',
        'blob:http://localhost:3001/abc',
        'javascript:alert(1)',
      ]) {
        await expect(
          service.sendMessage('u1', {
            channelId: 'workshop',
            content: 'تست',
            attachments: [{ type: 'image', url: badUrl }],
          }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(prisma.internalMessage.create).not.toHaveBeenCalled();
    });

    it('ارسال تکراری با clientMessageId یکسان (مثلاً عکس+ویس پس از قطع و وصل شبکه) پیام تکراری نمی‌سازد', async () => {
      const { prisma, service } = makeService();
      const existingMsg = {
        id: 'm-existing',
        senderId: 'u1',
        channelId: 'workshop',
        recipientId: null,
        content: 'عکس و ویس سفارش',
        clientMessageId: 'cid-photo-voice-1',
        attachments: [
          { type: 'image', url: '/notifications/messages/attachments/11111111-1111-4111-8111-111111111111' },
          { type: 'audio', url: '/notifications/messages/attachments/22222222-2222-4222-8222-222222222222' },
        ],
      };
      prisma.internalMessage.findUnique.mockResolvedValueOnce(existingMsg);

      const res = await service.sendMessage('u1', {
        channelId: 'workshop',
        content: 'عکس و ویس سفارش',
        clientMessageId: 'cid-photo-voice-1',
      });

      expect(res.id).toBe('m-existing');
      expect(prisma.internalMessage.create).not.toHaveBeenCalled();

      // استفاده از clientMessageId متعلق به کاربر دیگر باید Conflict بدهد
      prisma.internalMessage.findUnique.mockResolvedValueOnce({ ...existingMsg, senderId: 'u-other' });
      await expect(
        service.sendMessage('u1', {
          channelId: 'workshop',
          content: 'تلاش تکراری',
          clientMessageId: 'cid-photo-voice-1',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('پاسخ ساختاری (replyToId) فقط به پیام همان گفتگو مجاز است', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findUnique.mockResolvedValueOnce({
        id: 'm-target',
        senderId: 'u2',
        recipientId: null,
        channelId: 'sales',
      });

      await expect(
        service.sendMessage('u1', {
          channelId: 'workshop',
          content: 'پاسخ خارج از کانال',
          replyToId: 'm-target',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      prisma.internalMessage.findUnique.mockResolvedValueOnce({
        id: 'm-target-ok',
        senderId: 'u2',
        recipientId: null,
        channelId: 'workshop',
      });
      prisma.internalMessage.create.mockResolvedValueOnce({
        id: 'm-reply',
        senderId: 'u1',
        channelId: 'workshop',
        replyToId: 'm-target-ok',
      });

      const ok = await service.sendMessage('u1', {
        channelId: 'workshop',
        content: 'پاسخ درست',
        replyToId: 'm-target-ok',
      });
      expect(ok.id).toBe('m-reply');
      expect(prisma.internalMessage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ replyToId: 'm-target-ok' }),
        }),
      );
    });

    it('پیام کانال بدون گیرنده با channelId پیش‌فرض ذخیره می‌شود', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.create.mockResolvedValue({ id: 'm2' });

      await service.sendMessage('u1', { channelId: 'workshop', content: 'شروع برش' });

      const args = prisma.internalMessage.create.mock.calls[0][0];
      expect(args.data).toMatchObject({ recipientId: null, channelId: 'workshop', content: 'شروع برش' });
      expect(args.data.attachments).toBeUndefined();
    });
  });

  describe('getMyNotificationsPaged', () => {
    it('فیلتر خوانده‌نشده و صفحه‌بندی را اعمال و شمارِ کل را برمی‌گرداند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.findMany.mockResolvedValue([{ id: 'n1' }]);
      prisma.staffNotification.count
        .mockResolvedValueOnce(7) // total با فیلتر
        .mockResolvedValueOnce(3) // unread کل
        .mockResolvedValueOnce(12); // totalAll کل

      const result = await service.getMyNotificationsPaged('u1', {
        limit: 5,
        offset: 10,
        unreadOnly: true,
      });

      expect(prisma.staffNotification.findMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', isRead: false },
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 5,
        include: {
          sender: { select: { id: true, fullName: true, username: true } },
        },
      });
      expect(result).toMatchObject({ total: 7, unread: 3, totalAll: 12, limit: 5, offset: 10 });
      expect(result.items).toHaveLength(1);
    });

    it('فیلتر نوع، وضعیت خوانده‌شده و جستجو در عنوان/متن را اعمال می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.findMany.mockResolvedValue([]);
      prisma.staffNotification.count.mockResolvedValue(0);

      await service.getMyNotificationsPaged('u1', {
        status: 'read',
        type: 'URGENT',
        search: 'کسری',
      });

      expect(prisma.staffNotification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            recipientId: 'u1',
            isRead: true,
            type: 'URGENT',
            OR: [
              { title: { contains: 'کسری', mode: 'insensitive' } },
              { message: { contains: 'کسری', mode: 'insensitive' } },
            ],
          },
        }),
      );
    });

    it('limit خارج از بازه محدود می‌شود', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.findMany.mockResolvedValue([]);
      prisma.staffNotification.count.mockResolvedValue(0);

      const big = await service.getMyNotificationsPaged('u1', { limit: 9999 });
      expect(big.limit).toBe(100);

      const zero = await service.getMyNotificationsPaged('u1', { limit: 0, offset: -5 });
      expect(zero.limit).toBe(20);
      expect(zero.offset).toBe(0);
    });
  });

  describe('getChannelMessages / getDirectMessages (صفحه‌بندی)', () => {
    it('پیام‌های کانال به‌صورت جدیدترین‌ها خوانده و صعودی برگردانده می‌شوند', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findMany.mockResolvedValue([
        { id: 'm3' },
        { id: 'm2' },
        { id: 'm1' },
      ]);

      const result = await service.getChannelMessages('u1', 'general');

      const args = prisma.internalMessage.findMany.mock.calls[0][0];
      expect(args.where).toMatchObject({ channelId: 'general', recipientId: null });
      expect(args.orderBy).toEqual({ createdAt: 'desc' });
      expect(args.take).toBe(100);
      expect(result.map((m: any) => m.id)).toEqual(['m1', 'm2', 'm3']);
    });

    it('before و limit برای بارگذاری پیام‌های قدیمی‌تر اعمال می‌شوند', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findMany.mockResolvedValue([]);
      const before = '2026-12-08T10:00:00.000Z';

      await service.getChannelMessages('u1', 'workshop', { limit: 20, before });

      const args = prisma.internalMessage.findMany.mock.calls[0][0];
      expect(args.take).toBe(20);
      expect(args.where.createdAt).toEqual({ lte: new Date(before) });
    });

    it('گفتگوی مستقیم فقط پیام‌های دو طرف را می‌خواند', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findMany.mockResolvedValue([{ id: 'd1' }]);

      const result = await service.getDirectMessages('u1', 'u2', { limit: 10 });

      const args = prisma.internalMessage.findMany.mock.calls[0][0];
      expect(args.where.OR).toEqual([
        { senderId: 'u1', recipientId: 'u2' },
        { senderId: 'u2', recipientId: 'u1' },
      ]);
      expect(args.take).toBe(10);
      expect(result).toHaveLength(1);
    });

    it('limit خارج از بازه به ۱۰۰ و ۱ محدود می‌شود', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findMany.mockResolvedValue([]);

      await service.getChannelMessages('u1', 'general', { limit: 5000 });
      expect(prisma.internalMessage.findMany.mock.calls[0][0].take).toBe(100);

      await service.getChannelMessages('u1', 'general', { limit: 0 });
      expect(prisma.internalMessage.findMany.mock.calls[1][0].take).toBe(100);
    });
  });

  describe('وضعیت خوانده‌شدن', () => {
    it('خواندن کانال، کرسر کاربر را upsert می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.chatReadState.upsert.mockResolvedValue({});

      const result = await service.markChannelRead('u1', 'workshop');

      const args = prisma.chatReadState.upsert.mock.calls[0][0];
      expect(args.where).toEqual({ userId_channelId: { userId: 'u1', channelId: 'workshop' } });
      expect(args.create).toMatchObject({ userId: 'u1', channelId: 'workshop' });
      expect(args.update.lastReadAt).toBeInstanceOf(Date);
      expect(result.success).toBe(true);
    });

    it('خواندن گفتگوی مستقیم فقط پیام‌های ارسالی طرف مقابل به کاربر را علامت می‌زند', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.updateMany.mockResolvedValue({ count: 3 });

      const result = await service.markDirectRead('me', 'peer');

      expect(prisma.internalMessage.updateMany).toHaveBeenCalledWith({
        where: { senderId: 'peer', recipientId: 'me', isRead: false },
        data: { isRead: true, readAt: expect.any(Date) },
      });
      expect(result).toMatchObject({ success: true, read: 3, readAt: expect.any(Date) });
    });

    it('خواندن گفتگوی مستقیم با خود کاربر رد می‌شود', async () => {
      const { service } = makeService();
      await expect(service.markDirectRead('u1', 'u1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getChatUnreadSummary', () => {
    it('خوانده‌نشده‌های کانال و پیام مستقیم را جدا و درست می‌شمارد', async () => {
      const { prisma, service } = makeService();
      prisma.user.findUnique.mockResolvedValue({ createdAt: new Date('2026-01-01T00:00:00Z') });
      prisma.chatReadState.findMany.mockResolvedValue([
        { channelId: 'general', lastReadAt: new Date('2026-12-08T09:00:00Z') },
      ]);
      prisma.internalMessage.findFirst.mockImplementation(({ where }: any) => {
        if (where.channelId === 'general') {
          return Promise.resolve({
            id: 'm2',
            channelId: 'general',
            content: 'آخرین',
            attachments: null,
            createdAt: new Date('2026-12-08T09:30:00Z'),
            senderId: 'other',
            sender: { id: 'other', fullName: 'رضا' },
          });
        }
        if (where.channelId === 'workshop') {
          return Promise.resolve({
            id: 'm3',
            channelId: 'workshop',
            content: 'خودم',
            attachments: null,
            createdAt: new Date('2026-12-08T09:40:00Z'),
            senderId: 'me',
            sender: { id: 'me', fullName: 'من' },
          });
        }
        return Promise.resolve(null);
      });
      prisma.internalMessage.count.mockImplementation(({ where }: any) =>
        Promise.resolve(where.channelId === 'general' ? 2 : 0),
      );
      prisma.internalMessage.groupBy.mockResolvedValue([
        { senderId: 'peer', _count: { _all: 4 } },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'peer', fullName: 'سارا', username: 'sara', role: 'STAFF' },
      ]);

      const result = await service.getChatUnreadSummary('me');

      expect(result.totalUnread).toBe(6);
      const general = result.channels.find((c) => c.channelId === 'general');
      expect(general).toMatchObject({ unread: 2, lastMessage: { id: 'm2', senderName: 'رضا' } });
      expect(result.direct[0]).toMatchObject({
        userId: 'peer',
        fullName: 'سارا',
        unread: 4,
      });
      // پیام‌های خود کاربر هرگز خوانده‌نشده حساب نمی‌شوند
      expect(prisma.internalMessage.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ senderId: { not: 'me' } }),
        }),
      );
    });

    it('کاربر بدون کرسر، پیام‌های بعد از ساخت حساب را خوانده‌نشده می‌بیند', async () => {
      const { prisma, service } = makeService();
      const createdAt = new Date('2026-11-01T00:00:00Z');
      prisma.user.findUnique.mockResolvedValue({ createdAt });
      prisma.chatReadState.findMany.mockResolvedValue([]);
      prisma.internalMessage.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.channelId === 'general'
            ? {
                id: 'm1',
                channelId: 'general',
                content: 'سلام',
                attachments: null,
                createdAt: new Date('2026-11-02T00:00:00Z'),
                senderId: 'other',
                sender: { id: 'other', fullName: 'رضا' },
              }
            : null,
        ),
      );
      prisma.internalMessage.count.mockResolvedValue(1);
      prisma.internalMessage.groupBy.mockResolvedValue([]);

      const result = await service.getChatUnreadSummary('new-user');

      const countArgs = prisma.internalMessage.count.mock.calls[0][0];
      expect(countArgs.where.createdAt).toEqual({ gt: createdAt });
      expect(result.totalUnread).toBe(1);
      expect(result.direct).toEqual([]);
    });

    it('کانال‌های خلوت با پیام‌های قدیمی‌تر از سقف ۳۰۰ تایی همچنان آخرین پیام و unread را برمی‌گردانند', async () => {
      const { prisma, service } = makeService();
      prisma.user.findUnique.mockResolvedValue({ createdAt: new Date('2026-01-01T00:00:00Z') });
      prisma.chatReadState.findMany.mockResolvedValue([]);
      prisma.internalMessage.findFirst.mockImplementation(({ where }: any) => {
        if (where.channelId === 'design') {
          return Promise.resolve({
            id: 'quiet-msg',
            channelId: 'design',
            content: 'طرح جدید',
            attachments: null,
            createdAt: new Date('2026-02-01T00:00:00Z'),
            senderId: 'designer',
            sender: { id: 'designer', fullName: 'طراح' },
          });
        }
        return Promise.resolve(null);
      });
      prisma.internalMessage.count.mockImplementation(({ where }: any) =>
        Promise.resolve(where.channelId === 'design' ? 3 : 0),
      );
      prisma.internalMessage.groupBy.mockResolvedValue([]);

      const result = await service.getChatUnreadSummary('me');
      const design = result.channels.find((c) => c.channelId === 'design');
      expect(design).toMatchObject({
        unread: 3,
        lastMessage: { id: 'quiet-msg', content: 'طرح جدید' },
      });
      expect(result.totalUnread).toBe(3);
      expect(prisma.internalMessage.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getChatAttachmentFile (کنترل دسترسی پیوست)', () => {
    const baseAttachment = {
      id: 'att-1',
      uploaderId: 'uploader-1',
      fileName: 'plan.pdf',
      mimeType: 'application/pdf',
      kind: 'file',
      storagePath: 'storage/chat/att-1.pdf',
      bytes: 1024,
    };

    it('پیوست ناموجود ۴۰۴ برمی‌گرداند', async () => {
      const { prisma, service } = makeService();
      prisma.chatAttachment.findUnique.mockResolvedValue(null);
      await expect(service.getChatAttachmentFile('u1', 'missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('آپلودکننده همیشه به پیوست خودش دسترسی دارد', async () => {
      const { prisma, service } = makeService();
      prisma.chatAttachment.findUnique.mockResolvedValue(baseAttachment);

      const file = await service.getChatAttachmentFile('uploader-1', 'att-1');
      expect(file.fileName).toBe('plan.pdf');
      expect(prisma.internalMessage.findMany).not.toHaveBeenCalled();
    });

    it('گیرنده پیام مستقیم اجازه دانلود دارد اما کاربر ثالث ۴۰۳ می‌گیرد', async () => {
      const { prisma, service } = makeService();
      prisma.chatAttachment.findUnique.mockResolvedValue(baseAttachment);
      prisma.internalMessage.findMany.mockResolvedValue([
        { senderId: 'uploader-1', recipientId: 'peer-1', channelId: null },
      ]);

      const ok = await service.getChatAttachmentFile('peer-1', 'att-1');
      expect(ok.fileName).toBe('plan.pdf');

      await expect(service.getChatAttachmentFile('intruder', 'att-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('پیوست کانال پیش‌فرض برای پرسنل مجاز است', async () => {
      const { prisma, service } = makeService();
      prisma.chatAttachment.findUnique.mockResolvedValue(baseAttachment);
      prisma.internalMessage.findMany.mockResolvedValue([
        { senderId: 'uploader-1', recipientId: null, channelId: 'general' },
      ]);

      const file = await service.getChatAttachmentFile('staff-2', 'att-1');
      expect(file.fileName).toBe('plan.pdf');
    });

    it('پیوست گروه خصوصی فقط برای اعضای گروه مجاز است و غیرعضو ۴۰۳ می‌گیرد', async () => {
      const { prisma, service } = makeService();
      prisma.chatAttachment.findUnique.mockResolvedValue(baseAttachment);
      prisma.internalMessage.findMany.mockResolvedValue([
        { senderId: 'uploader-1', recipientId: null, channelId: 'group:grp-1' },
      ]);
      prisma.chatGroupMember.findFirst
        .mockResolvedValueOnce({ groupId: 'grp-1' })
        .mockResolvedValueOnce(null);

      const ok = await service.getChatAttachmentFile('member-2', 'att-1');
      expect(ok.fileName).toBe('plan.pdf');

      await expect(service.getChatAttachmentFile('outsider', 'att-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('notification preferences', () => {
    it('تنظیمات پیش‌فرض را هنگام نبود رکورد ایجاد و برمی‌گرداند', async () => {
      const { prisma, service } = makeService();
      prisma.userNotificationPreference.findUnique.mockResolvedValue(null);
      prisma.userNotificationPreference.create.mockResolvedValue({
        id: 'pref-1',
        userId: 'u1',
        inAppEnabled: true,
        soundEnabled: true,
        browserPushEnabled: false,
        smsAlertsEnabled: false,
        mutedTypes: [],
      });

      const prefs = await service.getPreferences('u1');

      expect(prisma.userNotificationPreference.create).toHaveBeenCalledWith({
        data: {
          userId: 'u1',
          inAppEnabled: true,
          soundEnabled: true,
          browserPushEnabled: false,
          smsAlertsEnabled: false,
          mutedTypes: [],
        },
      });
      expect(prefs.soundEnabled).toBe(true);
      expect(prefs.mutedTypes).toEqual([]);
    });

    it('به‌روزرسانی تنظیمات اعلان را upsert و انواع تکراری را یکتا می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.userNotificationPreference.upsert.mockResolvedValue({
        id: 'pref-1',
        userId: 'u1',
        inAppEnabled: true,
        soundEnabled: false,
        browserPushEnabled: true,
        smsAlertsEnabled: true,
        mutedTypes: ['INFO', 'ANNOUNCEMENT'],
      });

      const updated = await service.updatePreferences('u1', {
        soundEnabled: false,
        browserPushEnabled: true,
        smsAlertsEnabled: true,
        mutedTypes: ['INFO', 'ANNOUNCEMENT', 'INFO'],
      });

      expect(prisma.userNotificationPreference.upsert).toHaveBeenCalledWith({
        where: { userId: 'u1' },
        create: {
          userId: 'u1',
          inAppEnabled: true,
          soundEnabled: false,
          browserPushEnabled: true,
          smsAlertsEnabled: true,
          mutedTypes: ['INFO', 'ANNOUNCEMENT'],
        },
        update: {
          soundEnabled: false,
          browserPushEnabled: true,
          smsAlertsEnabled: true,
          mutedTypes: ['INFO', 'ANNOUNCEMENT'],
        },
      });
      expect(updated.mutedTypes).toEqual(['INFO', 'ANNOUNCEMENT']);
    });
  });

  describe('notification management (delete / bulk / unread / clear)', () => {
    it('markAsUnread فقط اعلان کاربر جاری را خوانده‌نشده می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 1 });

      await service.markAsUnread('u1', 'n1');

      expect(prisma.staffNotification.updateMany).toHaveBeenCalledWith({
        where: { id: 'n1', recipientId: 'u1' },
        data: { isRead: false, readAt: null },
      });
    });

    it('bulkUpdateReadState شناسه‌های تکراری را یکتا کرده و وضعیت را تغییر می‌دهد', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 2 });

      const res = await service.bulkUpdateReadState('u1', {
        ids: ['n1', 'n2', 'n1'],
        isRead: true,
      });

      expect(prisma.staffNotification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', id: { in: ['n1', 'n2'] } },
        data: { isRead: true, readAt: expect.any(Date) },
      });
      expect(res).toEqual({ updated: 2 });
    });

    it('deleteNotification فقط اعلان متعلق به کاربر جاری را حذف می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.deleteMany.mockResolvedValue({ count: 1 });

      const res = await service.deleteNotification('u1', 'n1');

      expect(prisma.staffNotification.deleteMany).toHaveBeenCalledWith({
        where: { id: 'n1', recipientId: 'u1' },
      });
      expect(res).toEqual({ deleted: 1 });
    });

    it('bulkDeleteNotifications اعلان‌های انتخاب‌شده را به صورت محدود به کاربر حذف می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.deleteMany.mockResolvedValue({ count: 3 });

      const res = await service.bulkDeleteNotifications('u1', {
        ids: ['n1', 'n2', 'n3', 'n2'],
      });

      expect(prisma.staffNotification.deleteMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', id: { in: ['n1', 'n2', 'n3'] } },
      });
      expect(res).toEqual({ deleted: 3 });
    });

    it('clearNotifications همه یا فقط خوانده‌شده‌های کاربر را پاک می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.deleteMany.mockResolvedValueOnce({ count: 10 });
      prisma.staffNotification.deleteMany.mockResolvedValueOnce({ count: 4 });

      const allRes = await service.clearNotifications('u1');
      expect(prisma.staffNotification.deleteMany).toHaveBeenNthCalledWith(1, {
        where: { recipientId: 'u1' },
      });
      expect(allRes).toEqual({ deleted: 10 });

      const readRes = await service.clearNotifications('u1', { readOnly: true, type: 'INFO' });
      expect(prisma.staffNotification.deleteMany).toHaveBeenNthCalledWith(2, {
        where: { recipientId: 'u1', isRead: true, type: 'INFO' },
      });
      expect(readRes).toEqual({ deleted: 4 });
    });
  });

  describe('resolveSidebarRoute', () => {
    it('پیوندهای مختلف، تب‌ها، زیرمسیرها و نام‌های جایگزین را درست به مسیر سایدبار نگاشت می‌کند', () => {
      expect(resolveSidebarRoute(null)).toBe('/admin/inbox');
      expect(resolveSidebarRoute('')).toBe('/admin/inbox');
      expect(resolveSidebarRoute('/admin')).toBe('/admin');
      expect(resolveSidebarRoute('/admin/crm')).toBe('/admin/crm');
      expect(resolveSidebarRoute('/admin/wood-industry?tab=tools')).toBe('/admin/wood-industry?tab=tools');
      expect(resolveSidebarRoute('/admin/wood-industry?tab=dispatch')).toBe('/admin/wood-industry?tab=dispatch');
      expect(resolveSidebarRoute('/admin/wood-industry/tools/tool-1')).toBe('/admin/wood-industry?tab=tools');
      expect(resolveSidebarRoute('/worker/production')).toBe('/admin/wood-industry/station');
      expect(resolveSidebarRoute('/admin/machines/m1')).toBe('/admin/machines');
      expect(resolveSidebarRoute('/admin/hr?tab=leaves')).toBe('/admin/hr?tab=leaves');
      expect(resolveSidebarRoute('/admin/hr?tab=payroll')).toBe('/admin/hr?tab=payroll');
      expect(resolveSidebarRoute('/admin/shortages')).toBe('/admin/inventory');
      expect(resolveSidebarRoute('/admin/online-orders')).toBe('/admin/documents');
      expect(resolveSidebarRoute('/admin/review')).toBe('/admin/inbox');
      expect(resolveSidebarRoute('https://erp.local/admin/customers/c1')).toBe('/admin/customers');
      expect(resolveSidebarRoute('/unknown/route')).toBe('/admin/inbox');
    });
  });

  describe('getSidebarSummary', () => {
    const makeSidebarService = (ledgerAlertsResult?: any) => {
      const { prisma } = makeService();
      const fullPrisma: any = {
        ...prisma,
        workTask: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        inboundReceipt: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        pendingOperation: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        productCreationRequest: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        crmLead: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        customerTicket: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        appointment: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        productionOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        installationOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        workshopTool: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        toolMaintenance: { findMany: jest.fn().mockResolvedValue([]) },
        machine: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        machineWorkOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        machineServicePlan: { findMany: jest.fn().mockResolvedValue([]) },
        productShortage: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        inventoryLot: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        product: { findMany: jest.fn().mockResolvedValue([]) },
        inventory: { groupBy: jest.fn().mockResolvedValue([]) },
        inventoryCount: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        printJob: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        onlineOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        quotation: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        cheque: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        hrOnboardingRequest: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        employeeLeave: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        salaryAdvance: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        backupRun: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        webhookLog: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      };
      fullPrisma.userNotificationPreference.findUnique.mockResolvedValue({
        inAppEnabled: true,
        mutedTypes: [],
      });
      fullPrisma.staffNotification.findMany.mockResolvedValue([]);
      fullPrisma.user.findUnique.mockResolvedValue({ createdAt: new Date('2026-01-01T00:00:00Z') });
      fullPrisma.chatReadState.findMany.mockResolvedValue([]);
      fullPrisma.internalMessage.findFirst.mockResolvedValue(null);
      fullPrisma.internalMessage.count.mockResolvedValue(0);
      fullPrisma.internalMessage.groupBy.mockResolvedValue([]);

      const ledger = ledgerAlertsResult
        ? { alerts: jest.fn().mockResolvedValue(ledgerAlertsResult) }
        : undefined;
      return {
        prisma: fullPrisma,
        ledger,
        service: new NotificationsService(fullPrisma, undefined, ledger as any),
      };
    };

    it('اعلان‌های پرسنلی، پیام‌رسان و هشدارهای دامنه را روی مسیرهای درست و همراه با علت برمی‌گرداند', async () => {
      const { prisma, service } = makeSidebarService({
        overdue: {
          customerCount: 10,
          amount: 5_000_000,
          top: [{ id: 'cust-1', fullName: 'مشتری نمونه', amount: 1_200_000 }],
        },
        cheques: { count: 0, withinDays: 7, items: [] },
      });

      prisma.staffNotification.findMany.mockResolvedValue([
        {
          id: 'n-crm',
          title: 'تیکت جدید مشتری',
          message: 'مشتری درخواست بررسی رگلاژ ثبت کرد.',
          type: 'TASK',
          linkUrl: '/admin/crm',
          createdAt: new Date('2026-12-10T09:00:00Z'),
          sender: { id: 's1', fullName: 'پشتیبان' },
        },
        {
          id: 'n-machine',
          title: 'سررسید سرویس دستگاه',
          message: 'زمان روغن‌کاری دستگاه CNC فرارسید.',
          type: 'WARNING',
          linkUrl: '/admin/machines/m-1',
          createdAt: new Date('2026-12-10T08:00:00Z'),
          sender: null,
        },
      ]);

      // شبیه‌سازی اعلان تکراری نگهداری دستگاه که قبلاً در StaffNotification آمده تا دوباره شمرده نشود
      prisma.machineServicePlan.findMany.mockResolvedValue([
        {
          id: 'plan-1',
          title: 'روغن‌کاری',
          intervalType: 'USAGE',
          intervalAmount: 100,
          lastDoneUsage: 0,
          lastDoneAt: null,
          machine: { id: 'm-1', code: 'MCH-01', name: 'سی‌ان‌سی ۱', currentUsage: 150 },
        },
      ]);

      prisma.crmLead.count.mockResolvedValueOnce(4).mockResolvedValueOnce(1);
      prisma.crmLead.findMany.mockResolvedValue([
        {
          id: 'l-1',
          title: 'پروژه نیاوران',
          contactName: 'آقای احمدی',
          priority: 'URGENT',
          nextFollowUp: new Date('2026-12-09T10:00:00Z'),
          createdAt: new Date('2026-12-01T10:00:00Z'),
        },
      ]);

      prisma.cheque.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      prisma.cheque.findMany.mockResolvedValue([
        {
          id: 'chq-1',
          number: '12345',
          holderName: 'فروشگاه البرز',
          dueDate: new Date('2026-12-13T00:00:00Z'),
          amount: 2_000_000,
          status: 'BOUNCED',
        },
      ]);

      prisma.employeeLeave.count.mockResolvedValue(2);
      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'lv-1',
          days: 1,
          createdAt: new Date('2026-12-10T07:00:00Z'),
          employee: { firstName: 'رضا', lastName: 'کریمی' },
        },
      ]);

      prisma.product.findMany.mockResolvedValue([
        { id: 'p-1', name: 'ورق ام‌دی‌اف سفید', sku: 'MDF-1', minStock: 10 },
      ]);
      prisma.inventory.groupBy.mockResolvedValue([{ productId: 'p-1', _sum: { quantity: 3 } }]);

      prisma.internalMessage.groupBy.mockResolvedValue([
        { senderId: 'u-peer', _count: { _all: 3 } },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'u-peer', fullName: 'سارا', username: 'sara', role: 'STAFF' },
      ]);

      const summary = await service.getSidebarSummary({ userId: 'admin-1', role: 'ADMIN' });

      expect(summary.routes['/admin/crm']?.count).toBe(5);
      expect(summary.routes['/admin/crm']?.urgentCount).toBe(1);
      expect(summary.routes['/admin/crm']?.items[0].reason).toContain('پروژه نیاوران');

      expect(summary.routes['/admin/customers']?.count).toBe(10);
      expect(summary.routes['/admin/customers']?.items[0].reason).toContain('۱٬۲۰۰٬۰۰۰');

      expect(summary.routes['/admin/treasury']?.count).toBe(2);
      expect(summary.routes['/admin/treasury']?.urgentCount).toBe(1);
      expect(summary.routes['/admin/treasury']?.items[0].reason).toContain('برگشت خورده');

      expect(summary.routes['/admin/hr?tab=leaves']?.count).toBe(2);
      expect(summary.routes['/admin/hr?tab=leaves']?.items[0].reason).toContain('رضا کریمی');

      expect(summary.routes['/admin/inventory']?.count).toBe(1);
      expect(summary.routes['/admin/inventory']?.items[0].reason).toContain('کمتر از حداقل مجاز');

      expect(summary.routes['/admin/chat']?.count).toBe(3);

      // نگهداری دستگاه فقط یک‌بار (از StaffNotification) شمارش شده است
      expect(summary.routes['/admin/machines']?.count).toBe(1);
      expect(summary.routes['/admin/machines']?.items[0].notificationId).toBe('n-machine');
    });

    it('در صورت غیرفعال بودن اعلان درون‌برنامه، StaffNotificationها لحاظ نمی‌شوند و نقش SALES بخش‌های مدیریتی را نمی‌خواند', async () => {
      const { prisma, service } = makeSidebarService();
      prisma.userNotificationPreference.findUnique.mockResolvedValue({
        inAppEnabled: false,
        mutedTypes: [],
      });

      await service.getSidebarSummary({ userId: 'sales-1', role: 'SALES' });

      expect(prisma.staffNotification.findMany).not.toHaveBeenCalled();
      expect(prisma.machine.count).not.toHaveBeenCalled();
      expect(prisma.backupRun.count).not.toHaveBeenCalled();
      expect(prisma.employeeLeave.count).not.toHaveBeenCalled();
      expect(prisma.crmLead.count).toHaveBeenCalled();
    });

    it('هشدارهای پاک‌شده از طریق sysalert را فیلتر می‌کند و dismissedCount و systemCount را برمی‌گرداند', async () => {
      const { prisma, service } = makeSidebarService();
      const cutoff = new Date('2026-12-12T10:00:00Z');
      prisma.chatReadState.findMany.mockResolvedValue([
        { channelId: 'sysalert:route:/admin/inventory-count', lastReadAt: cutoff },
        { channelId: 'sysalert:id:inv-count:ic-1', lastReadAt: cutoff },
      ]);
      prisma.inventoryCount.count.mockResolvedValue(2);
      prisma.inventoryCount.findMany.mockResolvedValue([
        {
          id: 'ic-2',
          createdAt: new Date('2026-12-12T11:00:00Z'),
          location: { name: 'قفسه A2', code: 'A2' },
        },
      ]);

      const summary = await service.getSidebarSummary({ userId: 'u1', role: 'ADMIN' });

      expect(prisma.inventoryCount.count).toHaveBeenCalledWith({
        where: {
          status: 'OPEN',
          createdAt: { gt: cutoff },
          id: { notIn: ['ic-1'] },
        },
      });
      expect(summary.dismissedCount).toBe(2);
      expect(summary.routes['/admin/inventory-count']?.count).toBe(2);
      expect(summary.routes['/admin/inventory-count']?.systemCount).toBe(2);
    });

    it('در صورت صفر بودن شمارش، کوئری‌های findMany اجرا نمی‌شوند و کش کوتاه‌مدت هنگام پاک‌سازی باطل می‌شود', async () => {
      const { prisma, service } = makeSidebarService();

      const first = await service.getSidebarSummary({ userId: 'u1', role: 'ADMIN' });
      expect(first.totalCount).toBe(0);
      expect(prisma.workTask.count).toHaveBeenCalledTimes(1);
      expect(prisma.workTask.findMany).not.toHaveBeenCalled();
      expect(prisma.inventoryCount.findMany).not.toHaveBeenCalled();

      // فراخوانی دوم داخل بازه TTL از کش برمی‌گردد و دوباره کوئری نمی‌زند
      await service.getSidebarSummary({ userId: 'u1', role: 'ADMIN' });
      expect(prisma.workTask.count).toHaveBeenCalledTimes(1);

      // پاک‌کردن اعلان کش را باطل می‌کند
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 0 });
      prisma.chatReadState.upsert.mockResolvedValue({});
      await service.dismissSidebarAlerts('u1', { all: true });

      await service.getSidebarSummary({ userId: 'u1', role: 'ADMIN' });
      expect(prisma.workTask.count).toHaveBeenCalledTimes(2);
    });
  });

  describe('dismissSidebarAlerts & restoreSidebarAlerts', () => {
    it('پاک‌کردن هشدارهای یک بخش، رکورد sysalert:route را ثبت و اعلان‌های پرسنلی آن بخش را خوانده‌شده می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.findMany.mockResolvedValue([
        { id: 'n-1', linkUrl: '/admin/inventory-count' },
        { id: 'n-2', linkUrl: '/admin/crm' },
      ]);
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 1 });
      prisma.chatReadState.upsert.mockResolvedValue({});

      const res = await service.dismissSidebarAlerts('u1', { route: '/admin/inventory-count' });

      expect(res).toEqual({
        dismissed: true,
        scope: 'route',
        route: '/admin/inventory-count',
      });
      expect(prisma.staffNotification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', id: { in: ['n-1'] } },
        data: { isRead: true, readAt: expect.any(Date) },
      });
      expect(prisma.chatReadState.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_channelId: {
              userId: 'u1',
              channelId: 'sysalert:route:/admin/inventory-count',
            },
          },
        }),
      );
    });

    it('پاک‌کردن موردی، هم هشدار سیستمی و هم اعلان پرسنلی را مدیریت می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.chatReadState.upsert.mockResolvedValue({});
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 1 });

      const res = await service.dismissSidebarAlerts('u1', {
        alertIds: ['inv-count:ic-26', 'staff:n-9'],
      });

      expect(res).toEqual({ dismissed: true, scope: 'items', count: 2 });
      expect(prisma.chatReadState.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_channelId: {
              userId: 'u1',
              channelId: 'sysalert:id:inv-count:ic-26',
            },
          },
        }),
      );
      expect(prisma.staffNotification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', id: { in: ['n-9'] } },
        data: { isRead: true, readAt: expect.any(Date) },
      });
    });

    it('پاک‌کردن همه و بازگردانی هشدارهای پاک‌شده به‌درستی عمل می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.staffNotification.updateMany.mockResolvedValue({ count: 3 });
      prisma.chatReadState.upsert.mockResolvedValue({});
      prisma.chatReadState.deleteMany.mockResolvedValue({ count: 4 });

      const dismissAllRes = await service.dismissSidebarAlerts('u1', { all: true });
      expect(dismissAllRes).toEqual({ dismissed: true, scope: 'all' });
      expect(prisma.staffNotification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: 'u1', isRead: false },
        data: { isRead: true, readAt: expect.any(Date) },
      });
      expect(prisma.chatReadState.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_channelId: { userId: 'u1', channelId: 'sysalert:all' } },
        }),
      );

      const restoreRes = await service.restoreSidebarAlerts('u1');
      expect(restoreRes).toEqual({ restored: 4 });
      expect(prisma.chatReadState.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1', channelId: { startsWith: 'sysalert:' } },
      });
    });
  });

  describe('searchChatReferences & reference attachments', () => {
    it('سفارش‌ها و پرونده‌ها را یکپارچه جستجو کرده و ارقام فارسی را به لاتین نرمال‌سازی می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.productionOrder.findMany.mockResolvedValue([
        {
          id: 'po-1',
          code: 'WO-105',
          orderNumber: 105,
          projectTitle: 'آشپزخانه نیاوران',
          customerName: 'مهندس کریمی',
          endClientName: null,
          status: 'IN_PROGRESS',
          currentStage: 'CNC',
          progressPercent: 60,
        },
      ]);
      prisma.onlineOrder.findMany.mockResolvedValue([
        {
          id: 'oo-1',
          number: 42,
          receiverName: 'سارا رضایی',
          receiverPhone: '09120001122',
          status: 'CONFIRMED',
        },
      ]);
      prisma.crmLead.findMany.mockResolvedValue([
        {
          id: 'lead-1',
          title: 'پرونده برج الهیه',
          contactName: 'آقای حسینی',
          contactPhone: '09123334455',
          stage: 'QUOTATION',
        },
      ]);
      prisma.customer.findMany.mockResolvedValue([
        {
          id: 'cust-1',
          firstName: 'رضا',
          lastName: 'مرادی',
          category: { name: 'همکار کابینت‌ساز' },
          phones: [{ phone: '09129998877' }],
        },
      ]);

      const allResults = await service.searchChatReferences(
        'u1',
        { q: '۱۰۵', scope: 'all' },
        { role: 'ADMIN' },
      );
      expect(prisma.productionOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: expect.arrayContaining([
              { code: { contains: '105', mode: 'insensitive' } },
              { orderNumber: 105 },
            ]),
          },
        }),
      );
      expect(allResults.map((r) => r.entityType)).toEqual([
        'production_order',
        'crm_lead',
        'online_order',
        'customer',
      ]);
      expect(allResults[0]).toMatchObject({
        type: 'reference',
        code: 'WO-105',
        name: 'آشپزخانه نیاوران',
        status: 'CNC',
        meta: 'پیشرفت 60٪',
        url: '/admin/wood-industry?search=WO-105',
      });

      const casesOnly = await service.searchChatReferences(
        'u1',
        { scope: 'cases' },
        { role: 'ADMIN' },
      );
      expect(casesOnly.every((r) => r.entityType === 'crm_lead' || r.entityType === 'customer')).toBe(
        true,
      );
    });

    it('کاربر عادی STAFF بدون مجوز فروش/CRM نمی‌تواند مشتریان، سرنخ‌ها یا سفارش آنلاین را جستجو یا ارجاع دهد', async () => {
      const { prisma, service } = makeService();
      prisma.productionOrder.findMany.mockResolvedValue([
        {
          id: 'po-2',
          code: 'WO-300',
          orderNumber: 300,
          projectTitle: 'کابینت کارگاه',
          customerName: 'آقای رضایی',
          endClientName: null,
          status: 'IN_PROGRESS',
          currentStage: 'CUTTING',
          progressPercent: 20,
        },
      ]);

      const results = await service.searchChatReferences(
        'staff-1',
        { scope: 'all' },
        { role: 'STAFF', permissions: [] },
      );

      expect(results.every((r) => r.entityType === 'production_order')).toBe(true);
      expect(prisma.customer.findMany).not.toHaveBeenCalled();
      expect(prisma.crmLead.findMany).not.toHaveBeenCalled();
      expect(prisma.onlineOrder.findMany).not.toHaveBeenCalled();

      // تلاش برای الصاق ارجاع مشتری توسط STAFF باید ۴۰۳ بدهد
      await expect(
        service.sendMessage(
          'staff-1',
          {
            channelId: 'general',
            content: 'تلاش غیرمجاز',
            attachments: [{ type: 'reference', entityType: 'customer', entityId: 'cust-1' }],
          },
          { role: 'STAFF', permissions: [] },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('نمایش کارت ارجاع غیرمجاز در پیام‌های خوانده‌شده برای STAFF سانسور می‌شود (دسترسی جدید نمی‌دهد)', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findMany.mockResolvedValue([
        {
          id: 'm-secret-ref',
          senderId: 'sales-1',
          channelId: 'general',
          recipientId: null,
          content: 'پیگیری مشتری',
          attachments: [
            {
              type: 'reference',
              entityType: 'customer',
              entityId: 'cust-9',
              code: 'پرونده',
              name: 'مشتری ویژه',
              meta: '09121112233',
              url: '/admin/customers/cust-9',
            },
          ],
        },
      ]);

      const msgs = await service.getChannelMessages(
        'staff-1',
        'general',
        {},
        { role: 'STAFF', permissions: [] },
      );
      expect(msgs[0].attachments[0]).toMatchObject({
        type: 'reference',
        entityType: 'customer',
        canOpen: false,
        redacted: true,
        url: '',
      });
      expect(msgs[0].attachments[0].meta).toBeUndefined();
    });

    it('ارسال پیام با پیوست ارجاع، رکورد را از دیتابیس اعتبارسنجی و ذخیره می‌کند', async () => {
      const { prisma, service } = makeService();
      prisma.productionOrder.findUnique.mockResolvedValue({
        id: 'po-1',
        code: 'WO-202',
        projectTitle: 'کمد دیواری ونک',
        customerName: 'خانم احمدی',
        endClientName: null,
        status: 'IN_PROGRESS',
        currentStage: 'ASSEMBLY',
        progressPercent: 80,
      });
      prisma.internalMessage.create.mockResolvedValue({ id: 'm-ref-1' });

      await service.sendMessage(
        'u1',
        {
          channelId: 'workshop',
          content: 'بررسی #WO-202',
          attachments: [
            {
              type: 'reference',
              entityType: 'production_order',
              entityId: 'po-1',
              name: 'عنوان جعلی از کلاینت',
            },
          ],
        },
        { role: 'ADMIN' },
      );

      const saved = prisma.internalMessage.create.mock.calls[0][0].data;
      expect(saved.attachments).toEqual([
        {
          type: 'reference',
          entityType: 'production_order',
          entityId: 'po-1',
          code: 'WO-202',
          name: 'کمد دیواری ونک',
          subtitle: 'خانم احمدی',
          status: 'مونتاژ',
          meta: 'پیشرفت 80٪',
          url: '/admin/wood-industry?search=WO-202',
        },
      ]);
    });

    it('اگر سفارش یا پرونده ارجاع‌شده وجود نداشته باشد خطای ۴۰۰ برمی‌گرداند', async () => {
      const { prisma, service } = makeService();
      prisma.crmLead.findUnique.mockResolvedValue(null);

      await expect(
        service.sendMessage(
          'u1',
          {
            channelId: 'sales',
            content: 'بررسی پرونده',
            attachments: [
              {
                type: 'reference',
                entityType: 'crm_lead',
                entityId: 'missing-id',
              },
            ],
          },
          { role: 'ADMIN' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.internalMessage.create).not.toHaveBeenCalled();
    });
  });

  describe('Phase 2 server-backed reactions, pins, bookmarks, search & mute ACLs', () => {
    it('واکنش روی پیام گروه فقط برای عضو مجاز است و غیرعضو ۴۰۳ می‌گیرد', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findUnique.mockResolvedValue({
        id: 'm-g1',
        senderId: 'u2',
        recipientId: null,
        channelId: 'group:grp-1',
      });
      prisma.chatGroupMember.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.toggleMessageReaction('outsider', 'm-g1', '👍'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.chatGroupMember.findUnique.mockResolvedValueOnce({ groupId: 'grp-1' });
      prisma.chatMessageReaction.findUnique.mockResolvedValueOnce(null);
      prisma.chatMessageReaction.create.mockResolvedValueOnce({ id: 'r1' });
      prisma.chatMessageReaction.findMany.mockResolvedValueOnce([
        { messageId: 'm-g1', userId: 'member-1', emoji: '👍', user: { id: 'member-1', fullName: 'علی' } },
      ]);

      const res = await service.toggleMessageReaction('member-1', 'm-g1', '👍');
      expect(res.action).toBe('added');
      expect(res.reactions).toEqual([
        { emoji: '👍', count: 1, reactedByMe: true, users: [{ id: 'member-1', fullName: 'علی' }] },
      ]);
    });

    it('سنجاق پیام در سرور ثبت می‌شود و لاگ ممیزی می‌سازد', async () => {
      const { prisma, service } = makeService();
      prisma.internalMessage.findUnique.mockResolvedValue({
        id: 'm-w1',
        senderId: 'u1',
        recipientId: null,
        channelId: 'workshop',
      });
      prisma.chatMessagePin.findUnique.mockResolvedValueOnce(null);
      prisma.chatMessagePin.create.mockResolvedValueOnce({ id: 'pin-1' });

      const pinned = await service.toggleMessagePin('u1', 'm-w1');
      expect(pinned).toEqual({
        messageId: 'm-w1',
        conversationKey: 'workshop',
        isPinned: true,
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'u1',
            action: 'CHAT_MESSAGE_PINNED',
            entity: 'ChatMessagePin',
            entityId: 'm-w1',
          }),
        }),
      );
    });

    it('لغو عضویت گروه مانع از نمایش پیام ذخیره‌شدهٔ آن گروه در فهرست پیام‌های ذخیره‌شده می‌شود', async () => {
      const { prisma, service } = makeService();
      prisma.chatMessageBookmark.findMany.mockResolvedValue([
        {
          id: 'bm-public',
          messageId: 'm-pub',
          note: null,
          createdAt: new Date(),
          message: { id: 'm-pub', senderId: 'u2', recipientId: null, channelId: 'general', content: 'عمومی' },
        },
        {
          id: 'bm-revoked',
          messageId: 'm-sec',
          note: null,
          createdAt: new Date(),
          message: { id: 'm-sec', senderId: 'u2', recipientId: null, channelId: 'group:grp-revoked', content: 'محرمانه' },
        },
      ]);
      // کاربر دیگر عضو grp-revoked نیست
      prisma.chatGroupMember.findMany.mockResolvedValue([]);

      const list = await service.listBookmarkedMessages('u1');
      expect(list.map((b) => b.message.id)).toEqual(['m-pub']);
    });

    it('جستجوی سراسری پیام‌ها فقط کانال‌های عمومی، گروه‌های عضو و DMهای خود کاربر را شامل می‌شود', async () => {
      const { prisma, service } = makeService();
      prisma.chatGroupMember.findMany.mockResolvedValue([{ groupId: 'grp-mine' }]);
      prisma.internalMessage.findMany.mockResolvedValue([
        { id: 'm-hit', senderId: 'u2', recipientId: null, channelId: 'group:grp-mine', content: 'قطعه برش خورد' },
      ]);

      const res = await service.searchMessages('u1', { q: 'برش' });
      expect(res.total).toBe(1);
      expect(prisma.internalMessage.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            content: { contains: 'برش', mode: 'insensitive' },
            OR: expect.arrayContaining([
              { recipientId: null, channelId: { in: expect.arrayContaining(['general', 'group:grp-mine']) } },
            ]),
          }),
        }),
      );
    });

    it('بی‌صدا کردن گفتگو mutedUntil را ذخیره می‌کند بدون آن‌که کرسر lastReadAt را جلو ببرد', async () => {
      const { prisma, service } = makeService();
      prisma.chatReadState.upsert.mockResolvedValue({});

      const muted = await service.updateConversationMute('u1', {
        conversationKey: 'workshop',
        muted: true,
      });

      expect(muted.isMuted).toBe(true);
      expect(prisma.chatReadState.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_channelId: { userId: 'u1', channelId: 'workshop' } },
          create: expect.objectContaining({ lastReadAt: new Date(0), mutedUntil: expect.any(Date) }),
          update: { mutedUntil: expect.any(Date) },
        }),
      );
    });

    it('بازکردن گروه پروژه سفارش از کارگاه فقط برای کاربران مجاز کارگاه ممکن است', async () => {
      const { service } = makeService();
      await expect(
        service.openOrderProjectChatGroup('sales-1', 'ord-1', { role: 'SALES', permissions: [] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // فاز ۴: مدیریت مرکزی ابلاغ‌ها، نسخه‌بندی، نظرات و سیاست سراسری هشدارها
  // ══════════════════════════════════════════════════════════════════════════
  describe('Phase 4 — Central Bulletins, Revisions, Comments & Global Alert Policy', () => {
    const makePhase4Service = () => {
      const { prisma } = makeService();
      const events = {
        sendToUsers: jest.fn(),
        broadcast: jest.fn(),
      };
      const extendedPrisma: any = {
        ...prisma,
        department: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        notificationBulletin: {
          create: jest.fn(),
          findMany: jest.fn(),
          findUnique: jest.fn(),
          count: jest.fn(),
          update: jest.fn(),
        },
        notificationBulletinRevision: {
          create: jest.fn().mockResolvedValue({ id: 'rev-1' }),
        },
        notificationBulletinRecipient: {
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn(),
          update: jest.fn(),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        notificationBulletinComment: {
          create: jest.fn(),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        systemAlertState: {
          findMany: jest.fn().mockResolvedValue([]),
          upsert: jest.fn(),
        },
        productShortage: {
          count: jest.fn().mockResolvedValue(0),
          findMany: jest.fn().mockResolvedValue([]),
        },
        inventoryLot: {
          count: jest.fn().mockResolvedValue(0),
          findMany: jest.fn().mockResolvedValue([]),
        },
        product: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        workTask: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        inboundReceipt: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        pendingOperation: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        productCreationRequest: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        inventoryCount: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        printJob: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        productionOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        woodOrderDispatch: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        workshopTool: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        workshopToolMaintenancePlan: { findMany: jest.fn().mockResolvedValue([]) },
        machine: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        machineWorkOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        machineServicePlan: { findMany: jest.fn().mockResolvedValue([]) },
        onlineOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        quotation: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        cheque: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        appointment: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        employee: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        employeeLeave: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        salaryAdvance: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        crmLead: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        customerTicket: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        backupRun: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        webhookLog: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      };
      const service = new NotificationsService(extendedPrisma, events as any);
      return { prisma: extendedPrisma, events, service };
    };

    it('سناریوی معیار پذیرش: انتشار ابلاغ برای دو واحد، ویرایش نسخه ۲، کامنت، پس‌گرفتن برای همه، همگام‌سازی آفلاین، سابقه مدیر و بازیابی', async () => {
      const { prisma, events, service } = makePhase4Service();
      const manager = { userId: 'mgr-1', role: 'MANAGER', permissions: [] };
      const worker = { userId: 'u-cut', role: 'STAFF', permissions: [] };

      // ۱. انتشار برای دو واحد سازمانی (برش و مونتاژ)
      prisma.user.findMany.mockResolvedValue([{ id: 'u-cut' }, { id: 'u-asm' }]);
      prisma.notificationBulletin.create.mockResolvedValue({
        id: 'bul-1',
        title: 'برنامه شیفت هفته',
        message: 'شروع شیفت ساعت ۷:۳۰',
        type: 'ANNOUNCEMENT',
        linkUrl: '/admin/wood-industry',
        status: 'PUBLISHED',
        currentVersion: 1,
        audienceScope: 'TARGETED',
        targetDepartmentIds: ['dept-cut', 'dept-asm'],
        targetRoles: [],
        targetUserIds: [],
        requiresAck: true,
        allowComments: true,
        isPinned: true,
        createdById: 'mgr-1',
      });

      const created = await service.createBulletin(manager, {
        title: 'برنامه شیفت هفته',
        message: 'شروع شیفت ساعت ۷:۳۰',
        audienceScope: 'TARGETED',
        targetDepartmentIds: ['dept-cut', 'dept-asm'],
        requiresAck: true,
        isPinned: true,
      });

      expect(created.recipientCount).toBe(2);
      expect(prisma.notificationBulletinRevision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ bulletinId: 'bul-1', version: 1, action: 'PUBLISHED' }),
        }),
      );
      expect(prisma.notificationBulletinRecipient.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            { bulletinId: 'bul-1', userId: 'u-cut', isActive: true },
            { bulletinId: 'bul-1', userId: 'u-asm', isActive: true },
          ],
        }),
      );
      expect(events.sendToUsers).toHaveBeenCalledWith(
        expect.arrayContaining(['u-cut', 'u-asm', 'mgr-1']),
        expect.objectContaining({ type: 'notification.created', bulletinId: 'bul-1' }),
      );

      // ۲. تأیید مطالعه نسخه ۱ توسط کارگر
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        status: 'PUBLISHED',
        currentVersion: 1,
      });
      prisma.notificationBulletinRecipient.findUnique.mockResolvedValueOnce({
        id: 'rec-1',
        bulletinId: 'bul-1',
        userId: 'u-cut',
        isActive: true,
        readVersion: 0,
        acknowledgedVersion: 0,
      });
      prisma.notificationBulletinRecipient.update.mockResolvedValueOnce({});

      const ack1 = await service.acknowledgeBulletin(worker, 'bul-1');
      expect(ack1.acknowledged).toBe(true);
      expect(ack1.version).toBe(1);

      // ۳. ویرایش ابلاغ توسط مدیر -> نسخه ۲
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته',
        message: 'شروع شیفت ساعت ۷:۳۰',
        type: 'ANNOUNCEMENT',
        linkUrl: '/admin/wood-industry',
        status: 'PUBLISHED',
        currentVersion: 1,
        requiresAck: true,
        allowComments: true,
        isPinned: true,
        recipients: [{ userId: 'u-cut' }, { userId: 'u-asm' }],
      });
      prisma.notificationBulletin.update.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'شروع شیفت ساعت ۸:۰۰',
        type: 'ANNOUNCEMENT',
        linkUrl: '/admin/wood-industry',
        status: 'PUBLISHED',
        currentVersion: 2,
        requiresAck: true,
        allowComments: true,
        isPinned: true,
      });

      const edited = await service.updateBulletin(manager, 'bul-1', {
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'شروع شیفت ساعت ۸:۰۰',
        reason: 'اصلاح ساعت شروع شیفت',
      });
      expect(edited.currentVersion).toBe(2);
      expect(prisma.notificationBulletinRevision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            bulletinId: 'bul-1',
            version: 2,
            action: 'EDITED',
            reason: 'اصلاح ساعت شروع شیفت',
          }),
        }),
      );

      // ۴. ثبت نظر روی نسخه ۲
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        status: 'PUBLISHED',
        currentVersion: 2,
        allowComments: true,
        createdById: 'mgr-1',
        recipients: [{ userId: 'u-cut' }, { userId: 'u-asm' }],
      });
      prisma.notificationBulletinComment.create.mockResolvedValueOnce({
        id: 'cmt-1',
        bulletinId: 'bul-1',
        authorId: 'mgr-1',
        content: 'لطفاً حضور سر ساعت رعایت شود.',
        bulletinVersion: 2,
      });

      const comment = await service.addBulletinComment(manager, 'bul-1', {
        content: 'لطفاً حضور سر ساعت رعایت شود.',
      });
      expect(comment.bulletinVersion).toBe(2);

      // ۵. پس‌گرفتن ابلاغ برای همه -> نسخه ۳ و وضعیت RETRACTED (بدون دست‌زدن به سند مبدأ)
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'شروع شیفت ساعت ۸:۰۰',
        type: 'ANNOUNCEMENT',
        linkUrl: '/admin/wood-industry',
        status: 'PUBLISHED',
        currentVersion: 2,
        recipients: [{ userId: 'u-cut' }, { userId: 'u-asm' }],
      });
      prisma.notificationBulletin.update.mockResolvedValueOnce({
        id: 'bul-1',
        status: 'RETRACTED',
        currentVersion: 3,
        retractReason: 'لغو تغییر شیفت',
      });

      const retracted = await service.retractBulletin(manager, 'bul-1', {
        reason: 'لغو تغییر شیفت',
      });
      expect(retracted.status).toBe('RETRACTED');
      expect(retracted.currentVersion).toBe(3);
      expect(prisma.notificationBulletinRevision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            bulletinId: 'bul-1',
            version: 3,
            action: 'RETRACTED',
            reason: 'لغو تغییر شیفت',
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'BULLETIN_RETRACTED', entityId: 'bul-1' }),
        }),
      );

      // ۶. دستگاه آفلاین کارگر پس از اتصال مجدد: در لیست فعال نیست اما در retractedIds هست و در جزئیات متن فاش نمی‌شود
      prisma.notificationBulletin.findMany.mockResolvedValueOnce([]);
      prisma.notificationBulletin.count.mockResolvedValueOnce(0);
      prisma.notificationBulletinRecipient.findMany.mockResolvedValueOnce([
        { bulletinId: 'bul-1' },
      ]);
      const workerList = await service.listBulletins(worker, {});
      expect(workerList.items).toHaveLength(0);
      expect(workerList.retractedIds).toEqual(['bul-1']);

      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'متن محرمانه قبلی',
        type: 'ANNOUNCEMENT',
        status: 'RETRACTED',
        currentVersion: 3,
        retractedAt: new Date('2026-12-15T09:00:00Z'),
        requiresAck: true,
        allowComments: true,
        comments: [{ id: 'cmt-1', content: 'نظر قبلی' }],
        recipients: [{ userId: 'u-cut', isActive: true, readVersion: 1, acknowledgedVersion: 1 }],
      });
      const workerDetail = await service.getBulletinDetail(worker, 'bul-1');
      expect(workerDetail.status).toBe('RETRACTED');
      expect(workerDetail.isRetractedView).toBe(true);
      expect(workerDetail.message).not.toContain('متن محرمانه قبلی');
      expect(workerDetail.comments).toEqual([]);

      // ۷. مدیر مجاز همچنان کل سابقهٔ نسخه‌ها و گیرندگان را می‌بیند
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'شروع شیفت ساعت ۸:۰۰',
        type: 'ANNOUNCEMENT',
        status: 'RETRACTED',
        currentVersion: 3,
        requiresAck: true,
        allowComments: true,
        comments: [{ id: 'cmt-1', content: 'لطفاً حضور سر ساعت رعایت شود.' }],
        revisions: [
          { version: 3, action: 'RETRACTED', reason: 'لغو تغییر شیفت' },
          { version: 2, action: 'EDITED', reason: 'اصلاح ساعت شروع شیفت' },
          { version: 1, action: 'PUBLISHED' },
        ],
        recipients: [{ userId: 'u-cut', isActive: true, readVersion: 1, acknowledgedVersion: 1 }],
      });
      const managerDetail = await service.getBulletinDetail(manager, 'bul-1');
      expect(managerDetail.canManage).toBe(true);
      expect(managerDetail.revisions).toHaveLength(3);
      expect(managerDetail.recipients).toHaveLength(1);

      // ۸. بازیابی ابلاغ توسط مدیر -> نسخه ۴ و وضعیت PUBLISHED
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-1',
        title: 'برنامه شیفت هفته (اصلاحیه)',
        message: 'شروع شیفت ساعت ۸:۰۰',
        type: 'ANNOUNCEMENT',
        linkUrl: '/admin/wood-industry',
        status: 'RETRACTED',
        currentVersion: 3,
        recipients: [{ userId: 'u-cut' }],
      });
      prisma.notificationBulletin.update.mockResolvedValueOnce({
        id: 'bul-1',
        status: 'PUBLISHED',
        currentVersion: 4,
      });
      const restored = await service.restoreBulletin(manager, 'bul-1', { reason: 'تأیید مجدد' });
      expect(restored.status).toBe('PUBLISHED');
      expect(restored.currentVersion).toBe(4);
    });

    it('تغییر مخاطبان ابلاغ دسترسی کاربر حذف‌شده را فوری لغو می‌کند و سابقهٔ او را حفظ می‌نماید', async () => {
      const { prisma, service } = makePhase4Service();
      const manager = { userId: 'mgr-1', role: 'MANAGER', permissions: [] };
      const removedUser = { userId: 'u-old', role: 'STAFF', permissions: [] };

      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-2',
        title: 'ابلاغ واحد برش',
        message: 'متن',
        type: 'INFO',
        linkUrl: null,
        currentVersion: 1,
        audienceScope: 'TARGETED',
        targetDepartmentIds: ['dept-cut'],
        targetRoles: [],
        targetUserIds: [],
        recipients: [
          { userId: 'u-old', isActive: true },
          { userId: 'u-stay', isActive: true },
        ],
      });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u-stay' }, { id: 'u-new' }]);
      prisma.notificationBulletin.update.mockResolvedValueOnce({
        id: 'bul-2',
        currentVersion: 2,
      });

      const res = await service.updateBulletinAudience(manager, 'bul-2', {
        audienceScope: 'TARGETED',
        targetUserIds: ['u-stay', 'u-new'],
        reason: 'انتقال پرسنل به واحد دیگر',
      });

      expect(res.addedCount).toBe(1);
      expect(res.removedCount).toBe(1);
      expect(prisma.notificationBulletinRecipient.updateMany).toHaveBeenCalledWith({
        where: { bulletinId: 'bul-2', userId: { in: ['u-old'] } },
        data: { isActive: false },
      });

      // کاربر حذف‌شده دیگر مجاز به دیدن ابلاغ نیست
      prisma.notificationBulletin.findUnique.mockResolvedValueOnce({
        id: 'bul-2',
        status: 'PUBLISHED',
        currentVersion: 2,
        recipients: [{ userId: 'u-old', isActive: false, readVersion: 1, acknowledgedVersion: 1 }],
      });
      await expect(service.getBulletinDetail(removedUser, 'bul-2')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('سناریوی معیار پذیرش: پنهان‌سازی سراسری هشدار کسری کالا برای همه پایدار است ولی کسری مستقل بعدی نمایش داده می‌شود', async () => {
      const { prisma, events, service } = makePhase4Service();
      const manager = { userId: 'mgr-1', role: 'MANAGER', permissions: [] };

      // ۱. مدیر هشدار کسری s-1 را به‌صورت سراسری پنهان می‌کند (بدون تغییر سند ProductShortage)
      prisma.systemAlertState.upsert.mockResolvedValueOnce({
        id: 'sas-1',
        alertKey: 'shortage:s-1',
        scope: 'GLOBAL',
        userId: '',
        status: 'HIDDEN',
        reason: 'در حال تأمین از تأمین‌کننده',
      });

      const hidden = await service.hideSystemAlertGlobally(manager, {
        alertKey: 'shortage:s-1',
        route: '/admin/inventory',
        title: 'کسری کالا: ورق سفید',
        reason: 'در حال تأمین از تأمین‌کننده',
      });
      expect(hidden.status).toBe('HIDDEN');
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'notification.created', alertKey: 'shortage:s-1' }),
      );

      // ۲. نوسازی صفحه توسط کاربر دیگر: s-1 فیلتر می‌شود و فقط کسری مستقل جدید s-2 برمی‌گردد
      prisma.chatReadState.findMany.mockResolvedValue([]);
      prisma.staffNotification.findMany.mockResolvedValue([]);
      prisma.systemAlertState.findMany.mockResolvedValue([
        { alertKey: 'shortage:s-1', expiresAt: null },
      ]);
      prisma.productShortage.count.mockImplementation(async ({ where }: any) => {
        const excluded: string[] = where?.id?.notIn ?? [];
        const openShortages = [{ id: 's-1' }, { id: 's-2' }].filter(
          (s) => !excluded.includes(s.id),
        );
        return openShortages.length;
      });
      prisma.productShortage.findMany.mockImplementation(async ({ where }: any) => {
        const excluded: string[] = where?.id?.notIn ?? [];
        return [
          { id: 's-1', productName: 'ورق سفید', quantity: 5, createdAt: new Date('2026-12-14T10:00:00Z') },
          { id: 's-2', productName: 'لولا آرام‌بند', quantity: 20, createdAt: new Date('2026-12-15T10:00:00Z') },
        ].filter((s) => !excluded.includes(s.id));
      });

      const summary = await service.getSidebarSummary({
        userId: 'staff-other',
        role: 'STAFF',
        permissions: [],
      });

      const invItems = summary.routes['/admin/inventory']?.items ?? [];
      expect(invItems.map((it) => it.id)).toEqual(['shortage:s-2']);
      expect(summary.globallyHiddenCount).toBe(1);

      // بازگردانی فردی کاربر عادی، پنهان‌سازی سراسری مدیر را خنثی نمی‌کند
      prisma.chatReadState.deleteMany.mockResolvedValueOnce({ count: 0 });
      await service.restoreSidebarAlerts('staff-other');
      const afterPersonalRestore = await service.getSidebarSummary({
        userId: 'staff-other',
        role: 'STAFF',
        permissions: [],
      });
      expect(afterPersonalRestore.routes['/admin/inventory']?.items.map((it) => it.id)).toEqual([
        'shortage:s-2',
      ]);

      // ۳. بازگردانی سراسری توسط مدیر دوباره s-1 را فعال می‌کند
      prisma.systemAlertState.upsert.mockResolvedValueOnce({
        id: 'sas-1',
        alertKey: 'shortage:s-1',
        scope: 'GLOBAL',
        status: 'ACTIVE',
      });
      await service.restoreSystemAlertGlobally(manager, { alertKey: 'shortage:s-1' });
      prisma.systemAlertState.findMany.mockResolvedValue([]);

      const afterGlobalRestore = await service.getSidebarSummary({
        userId: 'staff-other',
        role: 'STAFF',
        permissions: [],
      });
      expect(afterGlobalRestore.routes['/admin/inventory']?.items.map((it) => it.id)).toEqual([
        'shortage:s-2',
        'shortage:s-1',
      ]);
    });

    it('مرز مجوزها: کاربر دارای notifications:manage مدیر ابلاغ است اما به گفتگوی خصوصی گروه غیرعضو دسترسی ندارد', async () => {
      const { prisma, service } = makePhase4Service();
      const notifStaff = {
        userId: 'staff-notif',
        role: 'STAFF',
        permissions: ['notifications:manage'],
      };
      const plainStaff = {
        userId: 'staff-plain',
        role: 'STAFF',
        permissions: [],
      };

      // کاربر عادی بدون notifications:manage در مدیریت ابلاغ‌ها و هشدار سراسری ۴۰۳ می‌گیرد
      await expect(
        service.createBulletin(plainStaff, { title: 'تست', message: 'متن' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.hideSystemAlertGlobally(plainStaff, { alertKey: 'shortage:s-1' }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // کاربر با notifications:manage می‌تواند گزینه‌های مخاطبان را بگیرد (بدون نیاز به hr:view)
      prisma.department.findMany.mockResolvedValueOnce([
        { id: 'd1', name: 'برش', code: 'CUT', _count: { employees: 4 } },
      ]);
      prisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', fullName: 'علی', username: 'ali', role: 'STAFF', employee: null },
      ]);
      const opts = await service.getNotificationAudienceOptions(notifStaff);
      expect(opts.departments).toHaveLength(1);

      // ولی همان کاربر با notifications:manage نمی‌تواند پیام‌های گروه خصوصی غیرعضو را بخواند (۴۰۴ ضدافشا)
      prisma.chatGroupMember.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.getChannelMessages('staff-notif', 'group:private-grp', {}, notifStaff),
      ).rejects.toBeInstanceOf(NotFoundException);

      // و به اطلاعات مشتریان/مالی (CRM و فاکتور) نیز دسترسی پیدا نمی‌کند
      const refs = await service.searchChatReferences('staff-notif', { q: 'احمد', scope: 'cases' }, notifStaff);
      expect(refs).toEqual([]);
    });

    it('STAB-46: getUnreadCount respects inAppEnabled=false / mutedTypes and markBulletinRead sends targeted user sync', async () => {
      const prisma: any = {
        userNotificationPreference: {
          findUnique: jest.fn().mockResolvedValue({ inAppEnabled: false, mutedTypes: [] }),
        },
        staffNotification: { count: jest.fn().mockResolvedValue(5) },
        notificationBulletinRecipient: {
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn().mockResolvedValue({ bulletinId: 'b-1', userId: 'u-1', isActive: true, readVersion: 0 }),
          update: jest.fn().mockResolvedValue({}),
        },
        notificationBulletin: {
          findUnique: jest.fn().mockResolvedValue({ id: 'b-1', status: 'PUBLISHED', currentVersion: 1 }),
        },
      };
      const events = { broadcast: jest.fn(), sendToUsers: jest.fn() };
      const svc = new NotificationsService(prisma, events as any);

      expect(await svc.getUnreadCount('u-1')).toEqual({ count: 0, staffCount: 0, bulletinCount: 0 });

      prisma.userNotificationPreference.findUnique.mockResolvedValue({
        inAppEnabled: true,
        mutedTypes: ['INFO'],
      });
      prisma.staffNotification.count.mockResolvedValue(2);
      const countRes = await svc.getUnreadCount('u-1');
      expect(countRes.staffCount).toBe(2);
      expect(prisma.staffNotification.count).toHaveBeenCalledWith({
        where: { recipientId: 'u-1', isRead: false, type: { notIn: ['INFO'] } },
      });
      expect(prisma.notificationBulletinRecipient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'u-1',
            bulletin: expect.objectContaining({
              status: 'PUBLISHED',
              type: { notIn: ['INFO'] },
            }),
          }),
        }),
      );

      await svc.markBulletinRead({ userId: 'u-1', role: 'STAFF' }, 'b-1');
      expect(events.sendToUsers).toHaveBeenCalledWith(
        ['u-1'],
        expect.objectContaining({ type: 'notification.created', bulletinId: 'b-1' }),
      );
    });

    it('listDefaultChatChannels و updateDefaultChatChannel فقط برای مدیران مجاز است و تغییرات را ذخیره می‌کند', async () => {
      const prisma: any = {
        customField: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'cf-1',
            values: [
              {
                entityId: 'general',
                value: JSON.stringify({
                  name: 'اطلاعیه‌های اصلی کارگاه',
                  description: 'اخبار روزانه کارخانه',
                  icon: '🏢',
                }),
              },
            ],
          }),
          upsert: jest.fn().mockResolvedValue({ id: 'cf-1' }),
        },
        customFieldValue: {
          upsert: jest.fn().mockResolvedValue({}),
        },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      const events = { broadcast: jest.fn(), sendToUsers: jest.fn() };
      const svc = new NotificationsService(prisma, events as any);

      const list = await svc.listDefaultChatChannels();
      expect(list.find((c) => c.id === 'general')).toEqual({
        id: 'general',
        name: 'اطلاعیه‌های اصلی کارگاه',
        description: 'اخبار روزانه کارخانه',
        icon: '🏢',
      });

      await expect(
        svc.updateDefaultChatChannel('u-staff', 'general', { name: 'تغییر غیرمجاز' }, 'STAFF'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        svc.updateDefaultChatChannel('mgr-1', 'unknown-channel', { name: 'نامعتبر' }, 'ADMIN'),
      ).rejects.toBeInstanceOf(NotFoundException);

      const updated = await svc.updateDefaultChatChannel(
        'mgr-1',
        'workshop',
        { name: 'تولید و CNC کارگاه', description: 'هماهنگی خطوط تولید', icon: '⚙️' },
        'ADMIN',
      );
      expect(updated).toEqual({
        id: 'workshop',
        name: 'تولید و CNC کارگاه',
        description: 'هماهنگی خطوط تولید',
        icon: '⚙️',
      });
      expect(prisma.customFieldValue.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { customFieldId_entityId: { customFieldId: 'cf-1', entityId: 'workshop' } },
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith({ type: 'chat.message', channelId: 'workshop' });
    });
  });
});
