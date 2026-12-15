import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { StorefrontCatalogService } from './storefront-catalog.service';

describe('StorefrontCatalogService vehicle queries (#69)', () => {
  let service: StorefrontCatalogService;
  const prisma = {
    shopSettings: { upsert: jest.fn() },
    product: { findMany: jest.fn(), findFirst: jest.fn() },
    onlineOrderLine: { groupBy: jest.fn() },
    productReview: { groupBy: jest.fn() },
    vehicleModel: { findMany: jest.fn() },
  };

  const onlineShop = {
    id: 'singleton',
    onlineEnabled: true,
    name: 's',
    phone: null,
    address: null,
    cardNumber: null,
    cardHolder: null,
    footer: null,
    shippingFee: 0,
    freeShipOver: null,
    siteUnit: 'TOMAN',
    storedUnit: 'TOMAN',
    showUnpriced: true,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.shopSettings.upsert.mockResolvedValue(onlineShop);
    prisma.onlineOrderLine.groupBy.mockResolvedValue([]);
    prisma.productReview.groupBy.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorefrontCatalogService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(StorefrontCatalogService);
  });

  it('list() filters on both Product.vehicleModelId and ProductVehicle', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]);
    await service.list({ vehicleModelId: 'vm-1' });

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { vehicleModelId: 'vm-1' },
            { vehicles: { some: { vehicleModelId: 'vm-1' } } },
          ],
        }),
      }),
    );
  });

  it('detail() merges Product.vehicleModel and ProductVehicle without duplicates', async () => {
    prisma.product.findFirst.mockResolvedValueOnce({
      id: 'p-1',
      name: 'لنت',
      sku: '1',
      unit: 'عدد',
      partNumber: null,
      description: null,
      weight: null,
      brand: null,
      category: null,
      vehicleModel: { id: 'vm-1', name: 'پراید' },
      vehicles: [
        { vehicleModel: { id: 'vm-1', name: 'پراید' } },
        { vehicleModel: { id: 'vm-2', name: 'تیبا' } },
      ],
      prices: [{ salePrice: 100000, compareAtPrice: null }],
      inventories: [{ quantity: 3 }],
      assets: [],
    });

    const detail = await service.detail('p-1');
    expect(detail.vehicles).toEqual(['پراید', 'تیبا']);
  });

  it('facets() counts vehicles from both Product.vehicleModelId and ProductVehicle', async () => {
    prisma.product.findMany
      .mockResolvedValueOnce([]) // categories/brands query
      .mockResolvedValueOnce([
        {
          id: 'p-1',
          vehicleModelId: 'vm-1',
          vehicles: [{ vehicleModelId: 'vm-1' }, { vehicleModelId: 'vm-2' }],
        },
        {
          id: 'p-2',
          vehicleModelId: 'vm-1',
          vehicles: [],
        },
      ]);
    prisma.vehicleModel.findMany.mockResolvedValueOnce([
      { id: 'vm-1', name: 'پراید', startYear: null, endYear: null },
      { id: 'vm-2', name: 'تیبا', startYear: null, endYear: null },
    ]);

    const res = await service.facets();
    expect(res.vehicles).toEqual([
      expect.objectContaining({ id: 'vm-1', name: 'پراید', count: 2 }),
      expect.objectContaining({ id: 'vm-2', name: 'تیبا', count: 1 }),
    ]);
  });
});
