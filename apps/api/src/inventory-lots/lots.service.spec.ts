import { LotsService } from './lots.service';

describe('LotsService', () => {
  const makeService = () => {
    const prisma: any = {
      product: {
        findUnique: jest.fn(),
      },
      inventoryLot: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    return { prisma, service: new LotsService(prisma) };
  };

  it('defaults expiring() to 30 days and excludes null expiryDate', async () => {
    const { prisma, service } = makeService();
    await service.expiring();
    const arg = prisma.inventoryLot.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({
      expiryDate: { not: null, lte: expect.any(Date) },
    });
    expect(arg.take).toBe(50);
  });

  it('supports horizons above 365 days and includeNoExpiry=true', async () => {
    const { prisma, service } = makeService();
    const before = Date.now();
    await service.expiring(730, true);
    const arg = prisma.inventoryLot.findMany.mock.calls[0][0];
    expect(arg.where.OR).toHaveLength(2);
    expect(arg.where.OR[0]).toEqual({ expiryDate: null });
    const lteDate: Date = arg.where.OR[1].expiryDate.lte;
    expect(lteDate.getTime()).toBeGreaterThan(before + 700 * 86_400_000);
    expect(arg.take).toBe(200);
  });

  it('lists recent lots with product when productId is empty in byProduct()', async () => {
    const { prisma, service } = makeService();
    await service.byProduct('');
    const arg = prisma.inventoryLot.findMany.mock.calls[0][0];
    expect(arg.where).toBeUndefined();
    expect(arg.take).toBe(200);
    expect(arg.include.product).toBeDefined();
  });
});
