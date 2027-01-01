import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InventoryCountService } from './inventory-count.service';

describe('InventoryCountService (#39 & #50)', () => {
  function makeDeps(initialStatus = 'FINISHED') {
    let status = initialStatus;
    const countRow = {
      id: 'cnt-1',
      stockAtFinish: { 'prod-a': 0, 'prod-b': 0 },
      locationId: 'loc-1',
      status,
      location: { id: 'loc-1', warehouseId: 'wh-1' },
      items: [
        { id: 'i2', productId: 'prod-b', name: 'Product B', goodQuantity: 5 },
        { id: 'i1', productId: 'prod-a', name: 'Product A', goodQuantity: 3 },
        { id: 'i3', productId: 'prod-a', name: 'Product A', goodQuantity: 2 },
        { id: 'i4', productId: null, name: 'Unlinked', goodQuantity: 1 },
      ],
    };

    const tx = {
      inventoryCount: {
        findUnique: jest.fn().mockImplementation(async () => ({
          ...countRow,
          status,
        })),
        updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
          if (where.status?.not && status === where.status.not) {
            return { count: 0 };
          }
          if (typeof where.status === 'string' && status !== where.status) {
            return { count: 0 };
          }
          status = data.status;
          return { count: 1 };
        }),
      },
    };

    const prisma: any = {
      inventoryCount: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: any) => {
        const snapshot = status;
        try {
          return await fn(tx);
        } catch (err) {
          status = snapshot;
          throw err;
        }
      }),
    };

    const operation: any = {
      execute: jest.fn().mockResolvedValue({ oldQty: 0, newQty: 5, diff: 5 }),
    };

    const reservations: any = {
      forProducts: jest.fn().mockResolvedValue(new Map()),
    };

    const realtime: any = {
      broadcast: jest.fn(),
    };

    return {
      service: new InventoryCountService(prisma, operation, reservations, undefined, realtime),
      prisma,
      tx,
      operation,
      realtime,
      getStatus: () => status,
    };
  }

  it('throws NotFoundException in findOne when count does not exist (#50)', async () => {
    const { service } = makeDeps();
    await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('applies inside $transaction, passes tx in deterministic productId order, and blocks double/concurrent apply (#39)', async () => {
    const { service, tx, operation, realtime } = makeDeps('FINISHED');

    const res = await service.apply('cnt-1');

    expect(tx.inventoryCount.updateMany).toHaveBeenCalledWith({
      where: { id: 'cnt-1', status: 'FINISHED' },
      data: { status: 'APPLIED' },
    });
    expect(operation.execute).toHaveBeenCalledTimes(2);
    // Deterministic lock order: prod-a (merged 3+2=5) before prod-b (5)
    expect(operation.execute.mock.calls[0][0]).toMatchObject({
      type: 'ADJUST',
      productId: 'prod-a',
      locationId: 'loc-1',
      targetQuantity: 5,
    });
    expect(operation.execute.mock.calls[0][1]).toBe(tx);
    expect(operation.execute.mock.calls[1][0]).toMatchObject({
      type: 'ADJUST',
      productId: 'prod-b',
      locationId: 'loc-1',
      targetQuantity: 5,
    });
    expect(operation.execute.mock.calls[1][1]).toBe(tx);
    expect(res).toHaveLength(3);
    expect(realtime.broadcast).toHaveBeenCalledWith({ type: 'stock.changed' });

    // Second apply sees APPLIED and throws ConflictException without touching stock
    await expect(service.apply('cnt-1')).rejects.toBeInstanceOf(ConflictException);
    expect(operation.execute).toHaveBeenCalledTimes(2);
  });

  it('rolls back the whole count when the second locked balance changed', async () => {
    const { service, operation, realtime, getStatus } = makeDeps();
    operation.execute.mockResolvedValueOnce({oldQty: 0}).mockResolvedValueOnce({oldQty: 2});
    await expect(service.apply('cnt-1')).rejects.toMatchObject({response:{error:'COUNT_STALE'}});
    expect(getStatus()).toBe('FINISHED');
    expect(realtime.broadcast).not.toHaveBeenCalled();
  });

  it('rolls back status claim if operation.execute fails mid-apply (#39)', async () => {
    const { service, operation, realtime, getStatus } = makeDeps('FINISHED');
    operation.execute
      .mockResolvedValueOnce({ oldQty: 0, newQty: 5, diff: 5 })
      .mockRejectedValueOnce(new Error('DB failure'));

    await expect(service.apply('cnt-1')).rejects.toThrow('DB failure');
    expect(getStatus()).toBe('FINISHED');
    expect(realtime.broadcast).not.toHaveBeenCalled();
  });

  it('persists categoryId, brandId, vehicleModelId in addItem and resolves "عمومی" when categoryId is omitted', async () => {
    const createItem = jest.fn().mockImplementation(async ({ data }: any) => ({
      id: 'item-1',
      ...data,
    }));
    const prisma: any = {
      inventoryCount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cnt-1',
          status: 'OPEN',
          location: { warehouseId: 'wh-1' },
        }),
      },
      inventoryItem: { create: createItem },
      category: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cat-general', name: 'عمومی' }),
        create: jest.fn(),
      },
      product: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const svc = new InventoryCountService(
      prisma,
      { execute: jest.fn() } as any,
      { forProducts: jest.fn() } as any,
    );

    await svc.addItem('cnt-1', {
      name: 'ورق MDF مغز سبز',
      brandId: 'brand-1',
      vehicleModelId: 'vm-1',
      goodQuantity: 4,
      badQuantity: 0,
    });

    expect(createItem).toHaveBeenCalledWith({
      data: expect.objectContaining({
        countId: 'cnt-1',
        name: 'ورق MDF مغز سبز',
        categoryId: 'cat-general',
        brandId: 'brand-1',
        vehicleModelId: 'vm-1',
        goodQuantity: 4,
        badQuantity: 0,
      }),
    });

    await svc.addItem('cnt-1', {
      name: 'لولا آرام‌بند',
      categoryId: 'cat-hw',
      brandId: 'brand-2',
      goodQuantity: 20,
    });

    expect(createItem).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        categoryId: 'cat-hw',
        brandId: 'brand-2',
        goodQuantity: 20,
      }),
    });
  });

  it('blocks addItem on FINISHED/APPLIED counts, blocks finish on APPLIED counts, blocks apply on OPEN counts, and blocks apply with zero linked items (Bug 8)', async () => {
    const { service, tx, operation, getStatus } = makeDeps('FINISHED');

    // ۱. ثبت قلم در شمارش پایان‌یافته یا اعمال‌شده مجاز نیست
    await expect(
      service.addItem('cnt-1', { name: 'لنت', goodQuantity: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ۲. اعمال شمارش OPEN مجاز نیست
    const openDeps = makeDeps('OPEN');
    await expect(openDeps.service.apply('cnt-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(openDeps.operation.execute).not.toHaveBeenCalled();

    // ۳. شمارش APPLIED قابل بازگشت به FINISHED نیست (جلوگیری از دور زدن قفل و اعمال مجدد)
    await service.apply('cnt-1');
    expect(getStatus()).toBe('APPLIED');
    await expect(service.finish('cnt-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      service.addItem('cnt-1', { name: 'لنت جدید', goodQuantity: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ۴. شمارشی که هیچ قلم متصل به productId ندارد قابل اعمال نیست و وضعیت APPLIED برمی‌گردد
    const unlinkedDeps = makeDeps('FINISHED');
    unlinkedDeps.tx.inventoryCount.findUnique.mockResolvedValue({
      id: 'cnt-1',
      locationId: 'loc-1',
      status: 'FINISHED',
      location: { id: 'loc-1', warehouseId: 'wh-1' },
      items: [{ id: 'i4', productId: null, name: 'Unlinked', goodQuantity: 5 }],
    });
    await expect(unlinkedDeps.service.apply('cnt-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(unlinkedDeps.getStatus()).toBe('FINISHED');
    expect(operation.execute).toHaveBeenCalledTimes(2);
    expect(tx.inventoryCount.findUnique).toHaveBeenCalled();
  });
});
