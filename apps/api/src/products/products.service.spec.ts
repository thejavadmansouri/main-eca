import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';

describe('ProductsService (#68 showOnline & wholesalePrice)', () => {
  let service: ProductsService;
  const prisma = {
    product: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    productPrice: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    category: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    inventory: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    $queryRaw: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.product.findFirst.mockResolvedValue(null);
    prisma.category.findFirst.mockResolvedValue({ id: 'cat-general', name: 'عمومی' });
    prisma.category.create.mockResolvedValue({ id: 'cat-general-new', name: 'عمومی' });
    prisma.product.create.mockImplementation((args) =>
      Promise.resolve({ id: 'p-1', ...args.data }),
    );
    prisma.product.update.mockImplementation((args) =>
      Promise.resolve({ id: args.where.id, ...args.data }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(ProductsService);
  });

  it('persists showOnline and creates price row when only wholesalePrice is given', async () => {
    await service.create({
      name: 'لنت جلو',
      sku: '1001',
      wholesalePrice: 450000,
      showOnline: true,
    });

    expect(prisma.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          showOnline: true,
          prices: {
            create: expect.objectContaining({
              wholesalePrice: 450000,
            }),
          },
        }),
      }),
    );
  });

  it('persists showOnline in update()', async () => {
    await service.update('p-1', { showOnline: true });

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p-1' },
        data: expect.objectContaining({
          showOnline: true,
        }),
      }),
    );
  });

  it('auto-resolves or creates "عمومی" category when categoryId is omitted and persists rich attributes', async () => {
    prisma.category.findFirst.mockResolvedValueOnce(null);
    prisma.category.create.mockResolvedValueOnce({ id: 'cat-created', name: 'عمومی' });

    await service.create({
      name: 'ورق MDF مغز سبز ۶ میل',
      sku: 'MDF-6-GRN',
      dimensions: '244x122 cm',
      material: 'MDF مغز سبز ضد رطوبت',
      color: 'سبز خام',
      thicknessMm: 6,
      attributes: { core: 'green', grade: 'A' },
    });

    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'عمومی' }),
      }),
    );
    expect(prisma.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoryId: 'cat-created',
          dimensions: '244x122 cm',
          material: 'MDF مغز سبز ضد رطوبت',
          color: 'سبز خام',
          thicknessMm: 6,
          attributes: { core: 'green', grade: 'A' },
        }),
      }),
    );
  });

  it('keeps explicit categoryId and updates rich attributes cleanly', async () => {
    await service.create({
      name: 'چسب چوب',
      sku: 'GLUE-101',
      categoryId: 'cat-consumables',
      material: 'پلی‌وینیل استات',
    });

    expect(prisma.category.findFirst).not.toHaveBeenCalled();
    expect(prisma.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoryId: 'cat-consumables',
          material: 'پلی‌وینیل استات',
        }),
      }),
    );

    await service.update('p-1', {
      dimensions: '183x366 cm',
      thicknessMm: 16,
      color: 'سفید صابونی',
    });

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p-1' },
        data: expect.objectContaining({
          dimensions: '183x366 cm',
          thicknessMm: 16,
          color: 'سفید صابونی',
        }),
      }),
    );
  });

  it('returns dimensions, material, color, and thicknessMm from productStock / attachStock', async () => {
    prisma.product.findFirst.mockResolvedValueOnce({
      id: 'p-mdf',
      name: 'ورق MDF مغز سبز',
      sku: 'MDF-6',
      unit: 'ورق',
      partNumber: null,
      dimensions: '244x122 cm',
      material: 'MDF مغز سبز',
      color: 'سبز خام',
      thicknessMm: 6,
      brand: { name: 'آرین سینا' },
      vehicleModel: null,
      prices: [{ salePrice: 950000 }],
    });
    prisma.inventory.findMany.mockResolvedValueOnce([
      {
        productId: 'p-mdf',
        locationId: 'loc-1',
        quantity: 14,
        location: { name: 'قفسه A', code: 'W1-A', path: 'W1 > A', isActive: true },
      },
    ]);

    const res = await service.productStock('p-mdf');
    expect(res).toMatchObject({
      id: 'p-mdf',
      dimensions: '244x122 cm',
      material: 'MDF مغز سبز',
      color: 'سبز خام',
      thicknessMm: 6,
      totalStock: 14,
    });
  });
});
