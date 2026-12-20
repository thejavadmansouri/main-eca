import { ForbiddenException } from '@nestjs/common';
import { SyncAgentService } from './sync-agent.service';
import { SyncController } from './sync.controller';
import { SyncModule } from './sync.module';
import { SyncService } from './sync.service';

describe('SyncService & SyncAgentService (#69, #71)', () => {
  const prevAppRole = process.env.APP_ROLE;
  const prevSyncRole = process.env.SYNC_ROLE;

  afterEach(() => {
    if (prevAppRole === undefined) delete process.env.APP_ROLE;
    else process.env.APP_ROLE = prevAppRole;
    if (prevSyncRole === undefined) delete process.env.SYNC_ROLE;
    else process.env.SYNC_ROLE = prevSyncRole;
  });

  it('03.05-F05: blocks SyncController mounting and POST /sync/catalog execution on warehouse-only profile/node', async () => {
    process.env.APP_ROLE = 'warehouse';
    process.env.SYNC_ROLE = 'site';
    const modMeta = SyncModule.forRole();
    expect(modMeta.controllers ?? []).toHaveLength(0);

    delete process.env.APP_ROLE;
    process.env.SYNC_ROLE = 'site';
    const defaultMeta = SyncModule.forRole();
    expect(defaultMeta.controllers ?? []).toHaveLength(0);

    process.env.APP_ROLE = 'site';
    process.env.SYNC_ROLE = 'site';
    const siteMeta = SyncModule.forRole();
    expect(siteMeta.controllers).toContain(SyncController);

    const prisma = {
      location: { findFirst: jest.fn() },
      inventory: { upsert: jest.fn() },
      product: { upsert: jest.fn() },
    };
    const svc = new SyncService(prisma as any);
    const ctrl = new SyncController(svc);

    process.env.APP_ROLE = 'warehouse';
    process.env.SYNC_ROLE = 'warehouse';
    await expect(
      ctrl.catalog({ storedUnit: 'RIAL', products: [] } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.inventory.upsert).not.toHaveBeenCalled();

    process.env.APP_ROLE = 'warehouse';
    process.env.SYNC_ROLE = 'site';
    await expect(
      svc.applyCatalog({ storedUnit: 'RIAL', products: [] } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.inventory.upsert).not.toHaveBeenCalled();
  });

  it('upsertProduct syncs PRODUCT_IMAGE assets and compareAtPrice', async () => {
    process.env.APP_ROLE = 'site';
    process.env.SYNC_ROLE = 'site';
    const prisma = {
      location: { findFirst: jest.fn().mockResolvedValue({ id: 'loc-1' }) },
      brand: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      category: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      vehicleModel: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      product: { upsert: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      productPrice: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      asset: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      inventory: { upsert: jest.fn() },
      productVehicle: { deleteMany: jest.fn(), createMany: jest.fn() },
      shopSettings: { upsert: jest.fn() },
    };

    const svc = new SyncService(prisma as any);
    await svc.applyCatalog({
      storedUnit: 'RIAL',
      products: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'فیلتر هوا',
          sku: '100',
          unit: 'عدد',
          vehicles: [],
          salePrice: 120000,
          compareAtPrice: 150000,
          quantity: 4,
          images: ['/storage/products/a.webp', '/storage/products/b.webp'],
          searchTokens: ['فیلتر', 'هوا'],
        },
      ],
    });

    expect(prisma.productPrice.create).toHaveBeenCalledWith({
      data: {
        productId: '11111111-1111-4111-8111-111111111111',
        salePrice: 120000,
        compareAtPrice: 150000,
      },
    });
    expect(prisma.asset.createMany).toHaveBeenCalledWith({
      data: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          path: '/storage/products/a.webp',
          type: 'PRODUCT_IMAGE',
        },
        {
          productId: '11111111-1111-4111-8111-111111111111',
          path: '/storage/products/b.webp',
          type: 'PRODUCT_IMAGE',
        },
      ],
    });
  });

  it('pushCatalog merges Product.vehicleModel + ProductVehicle, includes compareAtPrice, and respects showUnpriced', async () => {
    const prisma = {
      shopSettings: {
        findUnique: jest.fn().mockResolvedValue({
          onlineEnabled: true,
          showUnpriced: true,
          storedUnit: 'RIAL',
          shippingFee: 0,
          freeShipOver: 0,
          name: 's',
          phone: '',
          address: '',
          cardNumber: '',
          cardHolder: '',
        }),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p-unpriced',
            name: 'کالای بی‌قیمت',
            sku: '101',
            partNumber: null,
            description: null,
            unit: 'عدد',
            weight: null,
            searchTokens: [],
            brand: null,
            category: null,
            vehicleModel: { name: 'پراید' },
            vehicles: [{ vehicleModel: { name: 'تیبا' } }],
            prices: [{ salePrice: null, compareAtPrice: null }],
            inventories: [{ quantity: 2 }],
            assets: [{ path: '/storage/products/x.webp' }],
          },
        ]),
      },
    };

    const agent = new SyncAgentService(prisma as any, {} as any, {} as any);
    const callSpy = jest
      .spyOn(agent as any, 'call')
      .mockResolvedValue({ ok: true });

    await agent.pushCatalog();

    expect(callSpy).toHaveBeenCalledWith(
      '/sync/catalog',
      expect.objectContaining({
        products: [
          expect.objectContaining({
            id: 'p-unpriced',
            vehicles: ['پراید', 'تیبا'],
            salePrice: null,
            compareAtPrice: null,
            images: ['/storage/products/x.webp'],
          }),
        ],
      }),
    );
  });

  it('invoiceOrder propagates coupon discount (converted to storedUnit) into sales.createInvoice', async () => {
    const prisma = {
      onlineOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ord-1',
          number: 42,
          discount: 10000, // 10,000 TOMAN
          couponCode: 'OFF10',
          note: null,
          receiverName: 'رضا',
          receiverPhone: '09121112233',
          siteCustomer: { firstName: 'رضا', lastName: null, phone: '09121112233' },
          lines: [{ productId: 'p1', quantity: 1, unitPrice: 100000 }],
        }),
        update: jest.fn(),
      },
      shopSettings: {
        findUnique: jest.fn().mockResolvedValue({
          storedUnit: 'RIAL',
          siteUnit: 'TOMAN',
        }),
      },
      customerPhone: {
        findUnique: jest.fn().mockResolvedValue({ customerId: 'cust-1' }),
      },
    };
    const sales = {
      createInvoice: jest.fn().mockResolvedValue({ id: 'inv-1' }),
    };

    const agent = new SyncAgentService(prisma as any, {} as any, sales as any);
    await (agent as any).invoiceOrder('ord-1', 'wh-1');

    expect(sales.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        discount: 100000, // 10,000 TOMAN → 100,000 RIAL
        lines: [{ productId: 'p1', quantity: 1, unitPrice: 1000000 }],
      }),
      undefined,
    );
  });
});
