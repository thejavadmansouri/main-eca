import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { InventoryAction } from '@prisma/client';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { CreateInventoryLogDto } from './dto/create-inventory-log.dto';
import { InventoryService } from './inventory.service';

describe('InventoryService (direct stock entry & category resolution)', () => {
  const makeMocks = () => {
    const prisma: any = {
      product: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      category: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      productPrice: {
        findFirst: jest.fn(),
      },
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
});
