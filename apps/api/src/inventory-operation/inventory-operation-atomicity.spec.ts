import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { InventoryOperationService } from './inventory-operation.service';
import { CreateInventoryLogDto } from '../inventory/dto/create-inventory-log.dto';
import { OutInventoryDto } from '../inventory/dto/out-inventory.dto';
import { CreateTransferDto } from '../inventory-transfer/dto/create-transfer.dto';

describe('InventoryOperationService (#40 ADJUST lock & #42 TRANSFER validation)', () => {
  it('ensures row exists via INSERT ON CONFLICT DO NOTHING and locks via SELECT FOR UPDATE before computing ADJUST diff (#40)', async () => {
    const callOrder: string[] = [];
    const logs: any[] = [];
    let currentQty = 12;

    const tx: any = {
      product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
      location: { findUnique: jest.fn().mockResolvedValue({ id: 'loc-1' }) },
      $executeRaw: jest.fn().mockImplementation(async () => {
        callOrder.push('INSERT_ON_CONFLICT');
        return 0;
      }),
      $queryRaw: jest.fn().mockImplementation(async () => {
        callOrder.push('SELECT_FOR_UPDATE');
        return [{ quantity: currentQty }];
      }),
      inventory: {
        upsert: jest.fn().mockImplementation(async ({ update }: any) => {
          callOrder.push('UPDATE_INVENTORY');
          currentQty = update.quantity;
          return { productId: 'p1', locationId: 'loc-1', quantity: currentQty };
        }),
      },
      inventoryLog: {
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          callOrder.push('CREATE_LOG');
          logs.push(data);
          return { id: 'log-1', ...data };
        }),
      },
    };

    const prisma: any = {
      $transaction: jest.fn((fn: any) => fn(tx)),
    };
    const service = new InventoryOperationService(prisma, { broadcast: jest.fn() } as any);

    const res = await service.execute({
      type: 'ADJUST',
      productId: 'p1',
      locationId: 'loc-1',
      targetQuantity: 9,
    });

    expect(callOrder).toEqual([
      'INSERT_ON_CONFLICT',
      'SELECT_FOR_UPDATE',
      'UPDATE_INVENTORY',
      'CREATE_LOG',
    ]);
    expect(res.oldQty).toBe(12);
    expect(res.newQty).toBe(9);
    expect(res.diff).toBe(-3);
    expect(logs[0].quantity).toBe(-3);
  });

  it('rejects self-transfer, missing product, and missing/inactive source or destination locations (#42)', async () => {
    const tx: any = {
      product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
      location: {
        findFirst: jest.fn().mockResolvedValue({ id: 'loc-1' }),
      },
    };
    const prisma: any = {
      $transaction: jest.fn((fn: any) => fn(tx)),
    };
    const service = new InventoryOperationService(prisma, { broadcast: jest.fn() } as any);

    await expect(
      service.execute({
        type: 'TRANSFER',
        productId: 'p1',
        locationId: 'loc-1',
        toLocationId: 'loc-1',
        quantity: 2,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    tx.product.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.execute({
        type: 'TRANSFER',
        productId: 'missing-p',
        locationId: 'loc-1',
        toLocationId: 'loc-2',
        quantity: 2,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    tx.product.findFirst.mockResolvedValueOnce({ id: 'p1' });
    tx.location.findFirst
      .mockResolvedValueOnce({ id: 'loc-1' }) // fromLoc active
      .mockResolvedValueOnce(null); // toLoc missing/inactive
    await expect(
      service.execute({
        type: 'TRANSFER',
        productId: 'p1',
        locationId: 'loc-1',
        toLocationId: 'inactive-or-missing',
        quantity: 2,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates CreateInventoryLogDto, OutInventoryDto, and CreateTransferDto via ValidationPipe (#42)', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    await expect(
      pipe.transform({ productId: '', locationId: 'l1', quantity: 0 }, { type: 'body', metatype: CreateInventoryLogDto }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform({ productId: 'p1', locationId: 'l1', quantity: -2 }, { type: 'body', metatype: OutInventoryDto }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { productId: 'p1', fromLocationId: 'l1', toLocationId: 'l2', quantity: 1.5 },
        { type: 'body', metatype: CreateTransferDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const validTransfer = await pipe.transform(
      { productId: 'p1', fromLocationId: 'l1', toLocationId: 'l2', quantity: 3 },
      { type: 'body', metatype: CreateTransferDto },
    );
    expect(validTransfer).toMatchObject({
      productId: 'p1',
      fromLocationId: 'l1',
      toLocationId: 'l2',
      quantity: 3,
    });
  });

  it('rejects null, undefined, empty/whitespace strings, and booleans on ADJUST targetQuantity instead of coercing to 0', async () => {
    const upsertSpy = jest.fn();
    const logSpy = jest.fn();
    const prisma: any = {
      $transaction: jest.fn((fn: any) =>
        fn({
          inventory: { upsert: upsertSpy },
          inventoryLog: { create: logSpy },
        }),
      ),
    };
    const service = new InventoryOperationService(prisma, { broadcast: jest.fn() } as any);

    for (const invalidTarget of [null, undefined, '', '   ', false, true, []]) {
      await expect(
        service.execute({
          type: 'ADJUST',
          productId: 'p1',
          locationId: 'loc-1',
          targetQuantity: invalidTarget,
        }),
      ).rejects.toMatchObject({
        response: { error: 'INVALID_TARGET_QUANTITY' },
      });
    }

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('atomically updates tx.inventory and creates tx.inventoryLog (IN) for direct stock entry with and without unitPrice', async () => {
    const ops: string[] = [];
    const logs: any[] = [];
    const tx: any = {
      location: { findUnique: jest.fn().mockResolvedValue({ warehouseId: 'w1' }) },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockImplementation(async ({ create }: any) => {
          ops.push('UPSERT_INVENTORY');
          return { id: 'inv-1', ...create };
        }),
      },
      inventoryLog: {
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          ops.push('CREATE_LOG');
          logs.push(data);
          return { id: 'log-1', ...data };
        }),
      },
    };
    const prisma: any = {
      $transaction: jest.fn((fn: any) => fn(tx)),
    };
    const broadcast = jest.fn();
    const service = new InventoryOperationService(prisma, { broadcast } as any);

    const withPrice = await service.execute({
      type: 'IN',
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 12,
      unitPrice: 250000,
      source: 'MANUAL',
      note: 'ورود مستقیم',
    });

    const withoutPrice = await service.execute({
      type: 'IN',
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 5,
      unitPrice: null,
      source: 'MANUAL',
    });

    expect(ops).toEqual([
      'UPSERT_INVENTORY',
      'CREATE_LOG',
      'UPSERT_INVENTORY',
      'CREATE_LOG',
    ]);
    expect(logs[0]).toMatchObject({
      action: 'IN',
      quantity: 12,
      unitPrice: 250000,
      source: 'MANUAL',
    });
    expect(logs[1]).toMatchObject({
      action: 'IN',
      quantity: 5,
      unitPrice: null,
      source: 'MANUAL',
    });
    expect(withPrice.inventoryLogId).toBe('log-1');
    expect(withoutPrice.inventoryLogId).toBe('log-1');
    expect(broadcast).toHaveBeenCalledTimes(2);
  });
});
