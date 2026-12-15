import { BadRequestException } from '@nestjs/common';
import { NotificationsService } from './notifications/notifications.service';

describe('Stage 5B Stabilization — Chat Groups, WS Events & Inactive Members (Red → Green)', () => {
  it('STAB-55: updateChatGroup succeeds when an existing member or creator is inactive, while rejecting newly added inactive users', async () => {
    const events: any = { sendToUsers: jest.fn(), broadcast: jest.fn() };
    const prisma: any = {
      chatGroup: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'grp-order-1',
          createdById: 'u-inactive-creator',
          productionOrderId: 'ord-1',
        }),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 'grp-order-1',
          name: data.name ?? 'گروه سفارش ۱',
          description: null,
          icon: '🔨',
          createdById: 'u-inactive-creator',
          productionOrderId: 'ord-1',
          createdAt: new Date(),
          updatedAt: new Date(),
          createdBy: { id: 'u-inactive-creator', fullName: 'سازنده سابق' },
          productionOrder: { id: 'ord-1', code: 'W-1', projectTitle: 'پروژه', status: 'IN_PROGRESS', currentStage: 'CUTTING', progressPercent: 20 },
          members: [
            { user: { id: 'u-inactive-creator', fullName: 'سازنده سابق', username: 'old', role: 'STAFF', avatarAssetId: null } },
            { user: { id: 'u-mgr', fullName: 'مدیر فعال', username: 'mgr', role: 'MANAGER', avatarAssetId: null } },
            { user: { id: 'u-inactive-member', fullName: 'کارگر سابق', username: 'ex', role: 'STAFF', avatarAssetId: null } },
          ],
        })),
      },
      chatGroupMember: {
        findUnique: jest.fn().mockResolvedValue({ groupId: 'grp-order-1' }),
        findMany: jest.fn().mockResolvedValue([
          { userId: 'u-inactive-creator' },
          { userId: 'u-mgr' },
          { userId: 'u-inactive-member' },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      user: {
        findMany: jest.fn().mockImplementation(async ({ where }: any) => {
          const allUsers = [
            { id: 'u-inactive-creator', isActive: false },
            { id: 'u-mgr', isActive: true },
            { id: 'u-inactive-member', isActive: false },
            { id: 'u-new-inactive', isActive: false },
          ];
          const ids: string[] = where?.id?.in ?? [];
          return allUsers
            .filter((u) => ids.includes(u.id) && (where?.isActive === undefined || u.isActive === where.isActive))
            .map((u) => ({ id: u.id }));
        }),
      },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    const service = new NotificationsService(prisma, events);

    // الف) ویرایش نام و حفظ اعضای فعلی حتی با سازنده و عضو قدیمی غیرفعال نباید ۴۰۰ بدهد
    const updated = await service.updateChatGroup(
      'u-mgr',
      'grp-order-1',
      { name: 'گروه سفارش ۱ — ویرایش‌شده', memberIds: ['u-mgr', 'u-inactive-member'] },
      'MANAGER',
    );
    expect(updated.name).toBe('گروه سفارش ۱ — ویرایش‌شده');

    // ب) افزودن کاربر غیرفعالِ جدید همچنان باید ۴۰۰ بدهد
    await expect(
      service.updateChatGroup(
        'u-mgr',
        'grp-order-1',
        { memberIds: ['u-mgr', 'u-new-inactive'] },
        'MANAGER',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('STAB-57: createChatGroup and deleteChatGroup emit WebSocket chat.message to members and invalidate sidebar cache', async () => {
    const events: any = { sendToUsers: jest.fn(), broadcast: jest.fn() };
    const prisma: any = {
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'u-creator' }, { id: 'u-worker' }]),
      },
      chatGroup: {
        create: jest.fn().mockResolvedValue({
          id: 'grp-new-1',
          name: 'تیم برش',
          description: null,
          icon: '🔨',
          createdById: 'u-creator',
          productionOrderId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          createdBy: { id: 'u-creator', fullName: 'مدیر' },
          productionOrder: null,
          members: [
            { user: { id: 'u-creator', fullName: 'مدیر', username: 'mgr', role: 'MANAGER', avatarAssetId: null } },
            { user: { id: 'u-worker', fullName: 'علی', username: 'ali', role: 'STAFF', avatarAssetId: null } },
          ],
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'grp-new-1',
          createdById: 'u-creator',
          productionOrderId: null,
          members: [{ userId: 'u-creator' }, { userId: 'u-worker' }],
        }),
        delete: jest.fn().mockResolvedValue({ id: 'grp-new-1' }),
      },
      chatGroupMember: {
        findMany: jest.fn().mockResolvedValue([{ userId: 'u-creator' }, { userId: 'u-worker' }]),
      },
      internalMessage: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      chatReadState: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    const service = new NotificationsService(prisma, events);
    const cacheSpy = jest.spyOn(service, 'invalidateSidebarCache');

    await service.createChatGroup('u-creator', {
      name: 'تیم برش',
      memberIds: ['u-worker'],
    });

    expect(events.sendToUsers).toHaveBeenCalledWith(
      expect.arrayContaining(['u-creator', 'u-worker']),
      expect.objectContaining({ type: 'chat.message', channelId: 'group:grp-new-1' }),
    );
    expect(cacheSpy).toHaveBeenCalled();

    events.sendToUsers.mockClear();
    cacheSpy.mockClear();

    await service.deleteChatGroup('u-creator', 'grp-new-1', 'MANAGER');

    expect(events.sendToUsers).toHaveBeenCalledWith(
      expect.arrayContaining(['u-creator', 'u-worker']),
      expect.objectContaining({ type: 'chat.message', channelId: 'group:grp-new-1' }),
    );
    expect(cacheSpy).toHaveBeenCalled();
  });
});
