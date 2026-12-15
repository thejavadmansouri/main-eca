import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { InboundReceiptsController } from './inbound-receipts.controller';
import { InboundReceiptsService } from './inbound-receipts.service';

describe('InboundReceiptsService', () => {
  const makeService = (withInventory = false) => {
    const logs: any[] = [];
    const prisma: any = {
      inboundReceipt: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      inventoryLog: {
        findMany: jest.fn(async ({ where }: any) => {
          const sources: string[] = where?.source?.in ?? [];
          return logs.filter((l) => sources.includes(l.source));
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const inventoryOperation = withInventory
      ? {
          execute: jest.fn(async (dto: any) => {
            logs.push({
              productId: dto.productId,
              locationId: dto.locationId,
              action: dto.type,
              quantity: dto.quantity,
              source: dto.source,
            });
            return { inventoryLogId: `log-${logs.length}` };
          }),
        }
      : undefined;
    const systemLocations = withInventory
      ? { workshop: jest.fn().mockResolvedValue('loc-workshop-1') }
      : undefined;
    return {
      prisma,
      logs,
      inventoryOperation,
      systemLocations,
      service: new InboundReceiptsService(
        prisma,
        inventoryOperation as any,
        systemLocations as any,
      ),
    };
  };

  it('creates an inbound receipt with monotonic Jalali GRN code (never reusing deleted numbers)', async () => {
    const { prisma, service } = makeService();
    prisma.inboundReceipt.findFirst.mockResolvedValue({
      receiptNumber: 'GRN-1405-0009',
    });
    prisma.inboundReceipt.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'grn-1', ...data }),
    );

    const created = await service.createInboundReceipt({
      supplierName: 'چوب آسیا',
      warehouseId: 'wh-1',
      items: [
        { productId: 'p-1', name: 'ام‌دی‌اف سفید', quantity: 10 },
        { productId: 'p-2', name: 'نوار پی‌وی‌سی', quantity: 5 },
      ],
    });

    expect(created.receiptNumber).toMatch(/^GRN-14\d{2}-0010$/);
    expect(created.itemCount).toBe(15);
    expect(created.status).toBe('PENDING_VERIFICATION');
  });

  it('updates fields and posts stock when transitioning to VERIFIED via updateInboundReceipt', async () => {
    const { prisma, service, inventoryOperation } = makeService(true);
    prisma.inboundReceipt.findUnique.mockResolvedValue({
      id: 'grn-1',
      receiptNumber: 'GRN-1405-0001',
      supplierName: 'قدیم',
      warehouseId: 'wh-1',
      status: 'PENDING_VERIFICATION',
      notes: null,
      itemsJson: [{ productId: 'p-1', name: 'ورق خام', quantity: 10 }],
      verifiedBy: null,
    });
    prisma.inboundReceipt.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'grn-1', ...data }),
    );

    const updated = await service.updateInboundReceipt(
      'grn-1',
      { supplierName: 'تأمین جدید', status: 'VERIFIED' },
      'مدیر تست',
      'u-1',
    );

    expect(updated.supplierName).toBe('تأمین جدید');
    expect(updated.status).toBe('VERIFIED');
    expect(updated.verifiedBy).toBe('مدیر تست');
    expect(inventoryOperation!.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'IN',
        productId: 'p-1',
        quantity: 10,
        clearNegative: false,
        source: 'GRN_ID:grn-1',
      }),
      prisma,
    );
  });

  it('adjusts item quantities by delta, syncs stock when active=true, and rejects negative', async () => {
    const { prisma, service, inventoryOperation } = makeService(true);
    prisma.inboundReceipt.findUnique.mockResolvedValue({
      id: 'grn-1',
      receiptNumber: 'GRN-1405-0001',
      supplierName: 'چوب پارس',
      warehouseId: 'wh-1',
      status: 'PENDING_VERIFICATION',
      itemCount: 10,
      itemsJson: [{ productId: 'p-1', name: 'ورق خام', quantity: 10 }],
      notes: null,
      verifiedBy: null,
    });
    prisma.inboundReceipt.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'grn-1', ...data }),
    );

    const adjusted = await service.adjustInboundReceipt(
      'grn-1',
      {
        itemIndex: 0,
        delta: -3,
        note: 'کسری تخلیه',
        active: true,
      },
      'مدیر تست',
      'u-1',
    );

    expect(adjusted.itemCount).toBe(7);
    expect((adjusted.itemsJson as any[])[0].quantity).toBe(7);
    expect(adjusted.status).toBe('VERIFIED');
    expect(adjusted.notes).toContain('کسری تخلیه');
    expect(inventoryOperation!.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'IN',
        productId: 'p-1',
        quantity: 7,
        clearNegative: false,
      }),
      prisma,
    );

    await expect(
      service.adjustInboundReceipt('grn-1', { itemIndex: 0, delta: -20 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('deletes PENDING receipt, cancels VERIFIED receipt with OUT reversal, and blocks cancellation when stock already consumed', async () => {
    const { prisma, logs, service, inventoryOperation } = makeService(true);
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce(null);
    await expect(service.deleteInboundReceipt('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-pending',
      status: 'PENDING_VERIFICATION',
    });
    const res = await service.deleteInboundReceipt('grn-pending');
    expect(prisma.inboundReceipt.delete).toHaveBeenCalledWith({
      where: { id: 'grn-pending' },
    });
    expect(res).toEqual({ deleted: true, cancelled: false, id: 'grn-pending' });

    // رسید تأییدشده حذف فیزیکی نمی‌شود بلکه ابطال می‌شود و سند معکوس OUT می‌خورد
    logs.push({
      productId: 'p-1',
      locationId: 'loc-workshop-1',
      action: 'IN',
      quantity: 100,
      source: 'GRN_ID:grn-ver',
    });
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-ver',
      receiptNumber: 'GRN-1405-0020',
      supplierName: 'تأمین',
      status: 'VERIFIED',
      notes: null,
    });
    prisma.inboundReceipt.update.mockResolvedValueOnce({
      id: 'grn-ver',
      status: 'CANCELLED',
    });

    const cancelRes = await service.deleteInboundReceipt('grn-ver', 'u-1');
    expect(cancelRes).toEqual({ deleted: false, cancelled: true, id: 'grn-ver' });
    expect(inventoryOperation!.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUT',
        productId: 'p-1',
        locationId: 'loc-workshop-1',
        quantity: 100,
        source: 'GRN_ID:grn-ver',
      }),
      prisma,
    );

    // اگر موجودی قبلاً مصرف شده باشد (مثلاً ۸۰ تا مصرف شده و فقط ۲۰ تا مانده)، ابطال متوقف می‌شود
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-ver-2',
      receiptNumber: 'GRN-1405-0021',
      supplierName: 'تأمین',
      status: 'VERIFIED',
      notes: null,
    });
    logs.push({
      productId: 'p-1',
      locationId: 'loc-workshop-1',
      action: 'IN',
      quantity: 100,
      source: 'GRN_ID:grn-ver-2',
    });
    inventoryOperation!.execute.mockRejectedValueOnce(
      new BadRequestException('موجودی کالا در این مکان کافی نیست'),
    );

    await expect(
      service.deleteInboundReceipt('grn-ver-2', 'u-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.inboundReceipt.delete).toHaveBeenCalledTimes(1);
  });

  it('rejects negative quantity on whole-receipt adjustment and keeps /wood-industry/inbound-receipts route & ADMIN/MANAGER roles', async () => {
    const { prisma, service } = makeService();
    prisma.inboundReceipt.findUnique.mockResolvedValue({
      id: 'grn-1',
      itemCount: 5,
      itemsJson: [{ name: 'ورق خام', quantity: 5 }],
      notes: null,
      verifiedBy: null,
    });

    await expect(
      service.adjustInboundReceipt('grn-1', { quantity: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.adjustInboundReceipt('grn-1', { itemIndex: 0, quantity: -2 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const routePath = Reflect.getMetadata(PATH_METADATA, InboundReceiptsController);
    expect(routePath).toBe('wood-industry/inbound-receipts');

    const reflector = new Reflector();
    const patchRoles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      InboundReceiptsController.prototype.updateInboundReceipt,
      InboundReceiptsController,
    ]);
    const deleteRoles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      InboundReceiptsController.prototype.deleteInboundReceipt,
      InboundReceiptsController,
    ]);
    const adjustRoles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      InboundReceiptsController.prototype.adjustInboundReceipt,
      InboundReceiptsController,
    ]);
    expect(patchRoles).toEqual([Role.ADMIN, Role.MANAGER]);
    expect(deleteRoles).toEqual([Role.ADMIN, Role.MANAGER]);
    expect(adjustRoles).toEqual([Role.ADMIN, Role.MANAGER]);
  });

  it('rejects verifying receipts with no items, unlinked items, or zero quantities, and posts stock once on valid verify', async () => {
    const logs: any[] = [];
    const inventoryOperation = {
      execute: jest.fn(async (dto: any) => {
        logs.push({
          productId: dto.productId,
          locationId: dto.locationId,
          action: dto.type,
          quantity: dto.quantity,
          source: dto.source,
        });
        return { inventoryLogId: 'log-1' };
      }),
    };
    const systemLocations = {
      workshop: jest.fn().mockResolvedValue('loc-workshop-1'),
    };
    const prisma: any = {
      inboundReceipt: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      inventoryLog: {
        findMany: jest.fn(async ({ where }: any) => {
          const sources: string[] = where?.source?.in ?? [];
          return logs.filter((l) => sources.includes(l.source));
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const service = new InboundReceiptsService(
      prisma,
      inventoryOperation as any,
      systemLocations as any,
    );

    // ۱. رسید بدون قلم کالا رد می‌شود
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-empty',
      receiptNumber: 'GRN-1405-0097',
      supplierName: 'پخش چوب پارس',
      warehouseId: 'wh-main',
      status: 'PENDING_VERIFICATION',
      itemsJson: [],
    });
    await expect(
      service.verifyInboundReceipt('grn-empty', { verifiedBy: 'انباردار', status: 'VERIFIED' }, 'user-1'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ۲. رسید دارای ردیف بدون productId رد می‌شود (حتی اگر بقیه ردیف‌ها متصل باشند)
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-partial-unlinked',
      receiptNumber: 'GRN-1405-0098',
      supplierName: 'پخش چوب پارس',
      warehouseId: 'wh-main',
      status: 'PENDING_VERIFICATION',
      itemsJson: [
        { productId: 'prod-mdf-16', name: 'ام‌دی‌اف ۱۶ سفید', quantity: 25 },
        { name: 'قلم بدون شناسه کالا', quantity: 4 },
      ],
    });
    await expect(
      service.verifyInboundReceipt('grn-partial-unlinked', { verifiedBy: 'انباردار', status: 'VERIFIED' }, 'user-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(inventoryOperation.execute).not.toHaveBeenCalled();

    // ۳. رسید معتبر تأیید و وارد انبار می‌شود و تکرار تأیید دوباره موجودی اضافه نمی‌کند
    const pendingReceipt = {
      id: 'grn-99',
      receiptNumber: 'GRN-1405-0099',
      supplierName: 'پخش چوب پارس',
      warehouseId: 'wh-main',
      status: 'PENDING_VERIFICATION',
      notes: null,
      itemsJson: [
        { productId: 'prod-mdf-16', name: 'ام‌دی‌اف ۱۶ سفید', quantity: 25 },
      ],
    };

    prisma.inboundReceipt.findUnique.mockResolvedValueOnce(pendingReceipt);
    prisma.inboundReceipt.update.mockImplementationOnce(({ data }: any) =>
      Promise.resolve({ ...pendingReceipt, ...data }),
    );

    const firstVerify = await service.verifyInboundReceipt(
      'grn-99',
      { verifiedBy: 'انباردار', status: 'VERIFIED' },
      'user-1',
    );

    expect(firstVerify.status).toBe('VERIFIED');
    expect(systemLocations.workshop).toHaveBeenCalledTimes(1);
    expect(inventoryOperation.execute).toHaveBeenCalledTimes(1);
    expect(inventoryOperation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'IN',
        productId: 'prod-mdf-16',
        locationId: 'loc-workshop-1',
        quantity: 25,
        clearNegative: false,
        userId: 'user-1',
        source: 'GRN_ID:grn-99',
      }),
      prisma,
    );

    // Repeat verify on already VERIFIED receipt must NOT double-credit stock
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      ...pendingReceipt,
      status: 'VERIFIED',
    });
    prisma.inboundReceipt.update.mockImplementationOnce(({ data }: any) =>
      Promise.resolve({ ...pendingReceipt, ...data }),
    );

    await service.verifyInboundReceipt(
      'grn-99',
      { verifiedBy: 'انباردار', status: 'VERIFIED', notes: 'تایید مجدد' },
      'user-1',
    );

    expect(inventoryOperation.execute).toHaveBeenCalledTimes(1);
  });

  it('ignores legacy ADJUST logs in net posting, rejects adjust without itemIndex when items exist, reverses removed item when qty=0 on VERIFIED, and maps INSUFFICIENT_STOCK cleanly', async () => {
    const { prisma, logs, service, inventoryOperation } = makeService(true);

    // ایجاد با وجود itemCount=0 اشتباه کلاینت باید همچنان از مجموع اقلام استفاده کند
    prisma.inboundReceipt.create.mockImplementationOnce(({ data }: any) =>
      Promise.resolve({ id: 'grn-zero', ...data }),
    );
    const created = await service.createInboundReceipt({
      supplierName: 'تأمین',
      warehouseId: 'wh-1',
      itemCount: 0,
      items: [{ productId: 'p-1', name: 'ورق', quantity: 12 }],
    });
    expect(created.itemCount).toBe(12);

    // ADJUST قدیمی نباید جزو موجودی وارده برای برگشت محسوب شود
    logs.push(
      { productId: 'p-1', locationId: 'loc-workshop-1', action: 'IN', quantity: 10, source: 'GRN_ID:grn-adj' },
      { productId: 'p-1', locationId: 'loc-workshop-1', action: 'ADJUST', quantity: 5, source: 'GRN_ID:grn-adj' },
    );
    prisma.inventoryLog.findMany.mockImplementationOnce(async ({ where }: any) => {
      const allowedActions: string[] = where?.action?.in ?? ['IN', 'OUT', 'ADJUST'];
      return logs.filter(
        (l) => where.source.in.includes(l.source) && allowedActions.includes(l.action),
      );
    });
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-adj',
      receiptNumber: 'GRN-1405-0030',
      supplierName: 'تأمین',
      warehouseId: 'wh-1',
      status: 'VERIFIED',
      itemCount: 10,
      itemsJson: [{ productId: 'p-1', name: 'ورق', quantity: 10 }],
    });
    prisma.inboundReceipt.update.mockResolvedValueOnce({ id: 'grn-adj', status: 'CANCELLED' });

    await service.deleteInboundReceipt('grn-adj', 'u-1');
    expect(inventoryOperation!.execute).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'OUT', quantity: 10 }),
      prisma,
    );

    // تنظیم بدون itemIndex وقتی رسید دارای اقلام است رد می‌شود
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-multi',
      receiptNumber: 'GRN-1405-0031',
      supplierName: 'تأمین',
      warehouseId: 'wh-1',
      status: 'VERIFIED',
      itemCount: 15,
      itemsJson: [
        { productId: 'p-1', name: 'الف', quantity: 10 },
        { productId: 'p-2', name: 'ب', quantity: 5 },
      ],
    });
    await expect(
      service.adjustInboundReceipt('grn-multi', { delta: -2 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // صفر کردن یک ردیف در رسید دو قلمی VERIFIED باعث حذف ردیف و خروج جبرانی همان قلم می‌شود
    logs.push(
      { productId: 'p-1', locationId: 'loc-workshop-1', action: 'IN', quantity: 10, source: 'GRN_ID:grn-multi' },
      { productId: 'p-2', locationId: 'loc-workshop-1', action: 'IN', quantity: 5, source: 'GRN_ID:grn-multi' },
    );
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-multi',
      receiptNumber: 'GRN-1405-0031',
      supplierName: 'تأمین',
      warehouseId: 'wh-1',
      status: 'VERIFIED',
      itemCount: 15,
      itemsJson: [
        { productId: 'p-1', name: 'الف', quantity: 10 },
        { productId: 'p-2', name: 'ب', quantity: 5 },
      ],
    });
    prisma.inboundReceipt.update.mockImplementationOnce(({ data }: any) =>
      Promise.resolve({ id: 'grn-multi', ...data }),
    );
    const updatedZero = await service.adjustInboundReceipt(
      'grn-multi',
      { itemIndex: 1, quantity: 0 },
      'مدیر',
      'u-1',
    );
    expect(updatedZero.itemCount).toBe(10);
    expect((updatedZero.itemsJson as any[])).toHaveLength(1);
    expect(inventoryOperation!.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'OUT', productId: 'p-2', quantity: 5 }),
      prisma,
    );

    // تبدیل خطای INSUFFICIENT_STOCK به پیام فارسی قابل فهم
    prisma.inboundReceipt.findUnique.mockResolvedValueOnce({
      id: 'grn-short',
      receiptNumber: 'GRN-1405-0032',
      supplierName: 'تأمین',
      warehouseId: 'wh-1',
      status: 'VERIFIED',
      itemCount: 5,
      itemsJson: [{ productId: 'p-1', name: 'ورق', quantity: 5 }],
    });
    logs.push({ productId: 'p-1', locationId: 'loc-workshop-1', action: 'IN', quantity: 5, source: 'GRN_ID:grn-short' });
    inventoryOperation!.execute.mockRejectedValueOnce(
      new BadRequestException({ error: 'INSUFFICIENT_STOCK', available: 1 }),
    );
    await expect(service.deleteInboundReceipt('grn-short', 'u-1')).rejects.toMatchObject({
      message: expect.stringContaining('کافی نیست'),
    });
  });
});
