import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { InventoryAction } from '@prisma/client';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { CreateInventoryLogDto } from './dto/create-inventory-log.dto';
import { QueryInventoryLogsDto } from './dto/query-inventory-logs.dto';
import { InventoryService } from './inventory.service';

describe('InventoryService (direct stock entry & category resolution)', () => {
  const makeMocks = () => {
    const prisma: any = {
      product: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', categoryId: 'cat-1', deletedAt: null }),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      location: {
        findUnique: jest.fn().mockResolvedValue({ id: 'loc-1', isActive: true, deletedAt: null }),
      },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      inventoryLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      category: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      productPrice: {
        findFirst: jest.fn(),
      },
      auditLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $transaction: jest.fn((fn: any) => fn(prisma)),
    };
    const operation: any = {
      execute: jest.fn().mockResolvedValue({
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 10,
        inventoryLogId: 'log-1',
      }),
    };
    const reservations: any = {
      forProduct: jest.fn().mockResolvedValue(0),
      explain: jest.fn(),
    };
    const warehouseAccess: any = {
      assertLocationAccess: jest.fn().mockResolvedValue(undefined),
      assertLocationBarcodeAccess: jest.fn().mockResolvedValue(undefined),
      resolveAllowedWarehouseIds: jest.fn().mockResolvedValue(null),
    };

    const service = new InventoryService(
      prisma,
      operation,
      reservations,
      warehouseAccess,
    );

    return { service, prisma, operation, warehouseAccess };
  };

  it('auto-assigns "عمومی" category to uncategorized product on direct stock IN without price', async () => {
    const { service, prisma, operation } = makeMocks();
    prisma.product.findUnique.mockResolvedValue({ id: 'p1', categoryId: null });
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue({ id: 'cat-general', name: 'عمومی' });

    const res = await service.create({
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 15,
      withoutPrice: true,
      note: 'ثبت موجودی مستقیم',
      userId: 'u-1',
    });

    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'عمومی' }),
      }),
    );
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { categoryId: 'cat-general' },
    });
    expect(operation.execute).toHaveBeenCalledWith({
      type: 'IN',
      unitPrice: null,
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 15,
      note: 'ثبت موجودی مستقیم',
      userId: 'u-1',
      source: 'MANUAL',
    });
    expect(res.inventoryLogId).toBe('log-1');
  });

  it('uses explicit categoryId and unitPrice when provided', async () => {
    const { service, prisma, operation } = makeMocks();
    prisma.product.findUnique.mockResolvedValue({ id: 'p2', categoryId: null });

    await service.create({
      productId: 'p2',
      locationId: 'loc-2',
      quantity: 8,
      unitPrice: 420000,
      categoryId: 'cat-mdf',
      userId: 'u-1',
    });

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { categoryId: 'cat-mdf' },
    });
    expect(operation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'IN',
        unitPrice: 420000,
        quantity: 8,
        source: 'MANUAL',
      }),
    );
  });

  it('rejects negative unitPrice on direct stock entry', async () => {
    const { service, operation } = makeMocks();

    await expect(
      service.create({
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 5,
        unitPrice: -100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(operation.execute).not.toHaveBeenCalled();

    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    await expect(
      pipe.transform(
        { productId: 'p1', locationId: 'loc-1', quantity: 5, unitPrice: -1 },
        { metatype: CreateInventoryLogDto, type: 'body' },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('creates InventoryAction.IN Kardex log via InventoryOperationService when withoutPrice=true', async () => {
    const tx: any = {
      location: { findUnique: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }) },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({ id: 'inv-1', productId: 'p1', locationId: 'loc-1', quantity: 10 }),
      },
      inventoryLog: {
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'log-kardex-1', ...data })),
      },
    };
    const opPrisma: any = {
      $transaction: jest.fn((fn: any) => fn(tx)),
    };
    const realtime: any = { broadcast: jest.fn() };
    const opService = new InventoryOperationService(opPrisma, realtime);

    const invPrisma: any = {
      product: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', categoryId: 'cat-1' }),
      },
      productPrice: { findFirst: jest.fn() },
    };
    const invService = new InventoryService(
      invPrisma,
      opService,
      { forProduct: jest.fn(), explain: jest.fn() } as any,
      { assertLocationAccess: jest.fn().mockResolvedValue(undefined) } as any,
    );

    const result = await invService.create({
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 10,
      withoutPrice: true,
      note: 'ورود مستقیم بدون قیمت',
      userId: 'u-1',
    });

    expect(tx.inventoryLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: InventoryAction.IN,
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 10,
        unitPrice: null,
        source: 'MANUAL',
      }),
    });
    expect(result.inventoryLogId).toBe('log-kardex-1');
  });

  it('includes dimensions, material, color, and thicknessMm in resolveForSale product projection', async () => {
    const { service, prisma } = makeMocks();
    prisma.product.findFirst.mockResolvedValueOnce({
      id: 'p-mdf',
      name: 'ورق MDF مغز سبز ۶ میل',
      sku: 'MDF-6',
      unit: 'ورق',
      minStock: 2,
      dimensions: '244x122 cm',
      material: 'MDF مغز سبز',
      color: 'سبز خام',
      thicknessMm: 6,
      prices: [{ salePrice: 950000 }],
    });
    prisma.inventory.findMany.mockResolvedValueOnce([
      {
        locationId: 'loc-1',
        quantity: 10,
        location: { name: 'قفسه ۱', code: 'A1', barcode: 'LOC-A1', path: 'A1', isActive: true },
      },
    ]);

    const res = await service.resolveForSale('MDF-6');
    expect(res.product).toMatchObject({
      id: 'p-mdf',
      dimensions: '244x122 cm',
      material: 'MDF مغز سبز',
      color: 'سبز خام',
      thicknessMm: 6,
      salePrice: 950000,
    });
    expect(res.onHand).toBe(10);
  });

  it('03.05-F04: out() and scanOut() execute with type "OUT" (never "SALE")', async () => {
    const { service, prisma, operation } = makeMocks();
    prisma.product.findUnique.mockResolvedValueOnce({ id: 'p-out', deletedAt: null });
    prisma.product.findFirst.mockResolvedValueOnce({ id: 'p-out' });

    await service.out(
      { productId: 'p-out', locationId: 'loc-1', quantity: 3, note: 'حواله مصرف', userId: 'u-1' },
      { userId: 'u-1', role: 'MANAGER' },
    );
    expect(operation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUT',
        productId: 'p-out',
        locationId: 'loc-1',
        quantity: 3,
      }),
    );

    operation.execute.mockClear();
    await service.scanOut(
      { barcode: 'BC-1', locationId: 'loc-1', quantity: 2, note: 'ضایعات', userId: 'u-2' },
      { userId: 'u-2', role: 'STAFF' },
    );
    expect(operation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUT',
        productId: 'p-out',
        locationId: 'loc-1',
        quantity: 2,
        source: 'BARCODE',
      }),
    );
  });

  it('03.05-F09: deduplicates identical idempotencyKey + payload and rejects different payload with 409 Conflict', async () => {
    const { service, prisma, operation } = makeMocks();
    prisma.productPrice.findFirst.mockResolvedValue({ purchasePrice: 50000 });

    const first = await service.create({
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 5,
      note: 'ورود یکتا',
      idempotencyKey: 'idem-unit-1',
      userId: 'u-1',
    });

    expect(first.inventoryLogId).toBe('log-1');
    expect(operation.execute).toHaveBeenCalledTimes(1);
    const savedAuditPayload = prisma.auditLog.create.mock.calls[0][0].data.newData;

    // Replay same key + same payload -> returns stored result without second execution
    prisma.auditLog.findFirst.mockResolvedValueOnce({
      id: 'audit-1',
      newData: savedAuditPayload,
    });
    const replay = await service.create({
      productId: 'p1',
      locationId: 'loc-1',
      quantity: 5,
      note: 'ورود یکتا',
      idempotencyKey: 'idem-unit-1',
      userId: 'u-1',
    });
    expect(replay).toEqual(first);
    expect(operation.execute).toHaveBeenCalledTimes(1);

    // Reuse same key with DIFFERENT payload -> 409 ConflictException
    prisma.auditLog.findFirst.mockResolvedValueOnce({
      id: 'audit-1',
      newData: savedAuditPayload,
    });
    await expect(
      service.create({
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 6,
        note: 'ورود یکتا',
        idempotencyKey: 'idem-unit-1',
        userId: 'u-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(operation.execute).toHaveBeenCalledTimes(1);

    // Header vs body key mismatch -> 400 BadRequestException
    await expect(
      service.create({
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 5,
        idempotencyKey: 'key-a',
        idempotencyKeyHeader: 'key-b',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('03.05-F09: rejects soft-deleted products and inactive/deleted locations across IN, OUT, ADJUST, scanOut, scanBarcode', async () => {
    const { service, prisma, operation } = makeMocks();

    // Soft-deleted product on IN
    prisma.product.findUnique.mockResolvedValueOnce({ id: 'p-del', deletedAt: new Date() });
    await expect(
      service.create({ productId: 'p-del', locationId: 'loc-1', quantity: 2 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Inactive location on OUT
    prisma.product.findUnique.mockResolvedValueOnce({ id: 'p1', deletedAt: null });
    prisma.location.findUnique.mockResolvedValueOnce({ id: 'loc-off', isActive: false, deletedAt: null });
    await expect(
      service.out({ productId: 'p1', locationId: 'loc-off', quantity: 2 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Soft-deleted location on ADJUST
    prisma.product.findUnique.mockResolvedValueOnce({ id: 'p1', deletedAt: null });
    prisma.location.findUnique.mockResolvedValueOnce({ id: 'loc-del', isActive: true, deletedAt: new Date() });
    await expect(
      service.adjust({ productId: 'p1', locationId: 'loc-del', targetQuantity: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Inactive location on scanOut
    prisma.product.findFirst.mockResolvedValueOnce({ id: 'p1' });
    prisma.location.findUnique.mockResolvedValueOnce({ id: 'loc-off', isActive: false, deletedAt: null });
    await expect(
      service.scanOut({ barcode: 'BC-1', locationId: 'loc-off', quantity: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Inactive location on scanBarcode
    prisma.product.findFirst.mockResolvedValueOnce({ id: 'p1' });
    prisma.location.findUnique.mockResolvedValueOnce({ id: 'loc-off', isActive: false, deletedAt: null });
    await expect(
      service.scanBarcode({ barcode: 'BC-1', locationBarcode: 'LOC-OFF', quantity: 1, action: 'SALE' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(operation.execute).not.toHaveBeenCalled();
  });

  it('03.05-F10: validates QueryInventoryLogsDto, getLogs dates/limits, and findByLocation bounds', async () => {
    const { service, prisma } = makeMocks();
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    // Limit > 200 rejected by DTO ValidationPipe
    await expect(
      pipe.transform({ limit: '100000' }, { metatype: QueryInventoryLogsDto, type: 'query' }),
    ).rejects.toMatchObject({ status: 400 });

    // Dead COUNT action rejected by DTO ValidationPipe
    await expect(
      pipe.transform({ action: 'COUNT' }, { metatype: QueryInventoryLogsDto, type: 'query' }),
    ).rejects.toMatchObject({ status: 400 });

    // Invalid / inverted dates rejected by getLogs
    await expect(service.getLogs({ from: 'invalid-date' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getLogs({ to: '2026-02-30' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getLogs({ from: '2026-05-12', to: '2026-05-10' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Valid Tehran date-only bounds include .999 end-of-day
    await service.getLogs({ from: '2026-05-10', to: '2026-05-10' });
    expect(prisma.inventoryLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: {
            gte: new Date('2026-05-10T00:00:00.000+03:30'),
            lte: new Date('2026-05-10T23:59:59.999+03:30'),
          },
        }),
      }),
    );

    // findByLocation returns bounded raw array and validates missing location / invalid limit
    await service.findByLocation('loc-1', undefined, { page: 2, limit: 15 });
    expect(prisma.inventoryLog.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { locationId: 'loc-1' },
        skip: 15,
        take: 15,
      }),
    );

    await expect(
      service.findByLocation('loc-1', undefined, { limit: 500 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.location.findUnique.mockResolvedValueOnce(null);
    await expect(service.findByLocation('missing-loc')).rejects.toBeInstanceOf(NotFoundException);
  });
});
