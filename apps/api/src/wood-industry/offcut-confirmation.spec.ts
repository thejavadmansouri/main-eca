import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { WoodIndustryService } from './wood-industry.service';

function mockPrisma() {
  const prisma: any = {
    woodOffcut: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    productionOrder: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    cuttingListItem: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: any) => Promise<unknown>) => fn(prisma));
  return prisma;
}

function offcut(overrides: Record<string, any> = {}) {
  return {
    id: 'offcut-1',
    barcode: 'OFC-1200x600-ABCD',
    materialType: 'MDF سفید صابونی ۱۶ میل',
    colorCode: 'سفید صابونی',
    coreMaterial: 'MDF',
    grainDirection: 'LENGTHWISE',
    lengthMm: 1200,
    widthMm: 600,
    thicknessMm: 16,
    areaSqM: 0.72,
    estimatedValue: 1_500_000,
    status: 'AVAILABLE',
    shelfLocation: 'P3',
    sourceOrderId: null,
    consumedInOrderId: null,
    reservedForOrderId: null,
    reservedAt: null,
    consumedAt: null,
    consumedBy: null,
    consumptionRequestId: null,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function order(overrides: Record<string, any> = {}) {
  return {
    id: 'order-1',
    code: 'WOOD-1',
    customerName: 'مشتری',
    projectTitle: 'پروژه',
    totalMaterialCost: 10_000_000,
    totalCost: 18_000_000,
    cuttingListItems: [],
    ...overrides,
  };
}

describe('offcut physical-label confirmation', () => {
  let prisma: ReturnType<typeof mockPrisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = mockPrisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
  });

  it('rejects a missing or mismatched physical barcode without claiming anything', async () => {
    prisma.woodOffcut.findUnique.mockResolvedValue(offcut());

    await expect(
      service.consumeOffcut('offcut-1', { consumedInOrderId: 'order-1' } as any),
    ).rejects.toMatchObject({ response: { error: 'OFFCUT_BARCODE_REQUIRED' } });

    await expect(
      service.consumeOffcut('offcut-1', { barcode: 'WRONG-LABEL', consumedInOrderId: 'order-1' }),
    ).rejects.toMatchObject({ response: { error: 'OFFCUT_BARCODE_MISMATCH' } });

    expect(prisma.woodOffcut.updateMany).not.toHaveBeenCalled();
    expect(prisma.productionOrder.update).not.toHaveBeenCalled();
  });

  it('atomically claims with the exact barcode and deducts material cost once', async () => {
    const available = offcut();
    const consumed = offcut({
      status: 'CONSUMED',
      consumedInOrderId: 'order-1',
      consumedAt: new Date('2026-12-04T10:00:00.000Z'),
      consumedBy: 'user-1',
      consumptionRequestId: 'request-1',
    });
    prisma.woodOffcut.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(available)
      .mockResolvedValueOnce(null);
    prisma.woodOffcut.updateMany.mockResolvedValue({ count: 1 });
    prisma.woodOffcut.findUniqueOrThrow.mockResolvedValue(consumed);
    prisma.productionOrder.findUnique.mockResolvedValue(order());
    prisma.productionOrder.update.mockResolvedValue(order());

    const result = await service.consumeOffcut(
      'offcut-1',
      {
        barcode: '  OFC-1200x600-ABCD  ',
        consumedInOrderId: 'order-1',
        requestId: 'request-1',
        notes: 'اسکن اپراتور',
      },
      'user-1',
    );

    expect(result).toMatchObject({ status: 'CONSUMED', consumedInOrderId: 'order-1' });
    expect(prisma.woodOffcut.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'offcut-1',
          barcode: 'OFC-1200x600-ABCD',
          OR: [
            { status: 'AVAILABLE' },
            { status: 'RESERVED', reservedForOrderId: 'order-1' },
          ],
        }),
        data: expect.objectContaining({
          status: 'CONSUMED',
          consumedInOrderId: 'order-1',
          consumedBy: 'user-1',
          consumptionRequestId: 'request-1',
        }),
      }),
    );
    expect(prisma.productionOrder.update).toHaveBeenCalledTimes(1);
    expect(prisma.productionOrder.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { totalMaterialCost: 8_500_000, totalCost: 16_500_000 },
    });
  });

  it('replays a retried consumption for the same order without a second deduction', async () => {
    const consumed = offcut({
      status: 'CONSUMED',
      consumedInOrderId: 'order-1',
      consumedAt: new Date(),
      consumptionRequestId: 'request-1',
    });
    prisma.woodOffcut.findUnique.mockResolvedValue(consumed);

    const result = await service.consumeOffcut('offcut-1', {
      barcode: consumed.barcode,
      consumedInOrderId: 'order-1',
      requestId: 'request-1',
    });

    expect(result.id).toBe('offcut-1');
    expect(prisma.woodOffcut.updateMany).not.toHaveBeenCalled();
    expect(prisma.productionOrder.update).not.toHaveBeenCalled();
  });

  it('rejects a reused idempotency key that points at another order', async () => {
    prisma.woodOffcut.findUnique.mockResolvedValue(
      offcut({ status: 'CONSUMED', consumedInOrderId: 'order-2', consumptionRequestId: 'request-1' }),
    );

    await expect(
      service.consumeOffcut('offcut-1', {
        barcode: 'OFC-1200x600-ABCD',
        consumedInOrderId: 'order-1',
        requestId: 'request-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a piece that does not match the order part material/core/color/grain/thickness/dimensions/clearance', async () => {
    prisma.woodOffcut.findUnique.mockResolvedValue(offcut());
    prisma.productionOrder.findUnique.mockResolvedValue(order());

    await expect(
      service.consumeOffcut('offcut-1', {
        barcode: 'OFC-1200x600-ABCD',
        consumedInOrderId: 'order-1',
        part: {
          materialType: 'MDF سفید صابونی ۱۶ میل',
          coreMaterial: 'HDF',
          colorCode: 'گردویی',
          grainDirection: 'WIDTHWISE',
          thicknessMm: 25,
          lengthMm: 1300,
          widthMm: 700,
          clearanceMm: 5,
        },
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'OFFCUT_DOES_NOT_FIT',
        failedChecks: expect.arrayContaining([
          'coreMaterial',
          'colorCode',
          'grainDirection',
          'thickness',
          'dimensions',
        ]),
      }),
    });

    expect(prisma.woodOffcut.updateMany).not.toHaveBeenCalled();
  });

  it('validates the cutting-list row belongs to the target order', async () => {
    prisma.woodOffcut.findUnique.mockResolvedValue(offcut());
    prisma.productionOrder.findUnique.mockResolvedValue(order());
    prisma.cuttingListItem.findUnique.mockResolvedValue({
      id: 'part-1',
      productionOrderId: 'another-order',
      partName: 'درب',
      materialType: 'MDF سفید صابونی ۱۶ میل',
      lengthMm: 500,
      widthMm: 400,
      thicknessMm: 16,
      grainDirection: 'NONE',
      quantity: 1,
    });

    await expect(
      service.consumeOffcut('offcut-1', {
        barcode: 'OFC-1200x600-ABCD',
        consumedInOrderId: 'order-1',
        cuttingListItemId: 'part-1',
      }),
    ).rejects.toMatchObject({ response: { error: 'OFFCUT_PART_ORDER_MISMATCH' } });
  });

  it('returns read-only suggestions and never reserves or consumes during preview', async () => {
    prisma.productionOrder.findUnique.mockResolvedValue(
      order({
        cuttingListItems: [
          {
            id: 'part-1',
            productionOrderId: 'order-1',
            partName: 'درب کابینت',
            materialType: 'MDF سفید صابونی ۱۶ میل',
            lengthMm: 500,
            widthMm: 400,
            thicknessMm: 16,
            grainDirection: 'LENGTHWISE',
            quantity: 1,
          },
        ],
      }),
    );
    prisma.woodOffcut.findMany.mockResolvedValue([
      offcut({ id: 'offcut-match', barcode: 'OFC-MATCH', lengthMm: 600, widthMm: 500 }),
      offcut({
        id: 'offcut-wrong-grain',
        barcode: 'OFC-WRONG',
        grainDirection: 'WIDTHWISE',
        lengthMm: 600,
        widthMm: 500,
      }),
    ]);

    const result = await service.suggestOffcutsForOrder('order-1', { clearanceMm: 5 });

    expect(result.readOnly).toBe(true);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      cuttingListItemId: 'part-1',
      offcut: { id: 'offcut-match', barcode: 'OFC-MATCH' },
      requiresBarcodeConfirmation: true,
    });
    expect(result.suggestions[0].checks.every((check: { ok: boolean }) => check.ok)).toBe(true);
    expect(prisma.woodOffcut.updateMany).not.toHaveBeenCalled();
    expect(prisma.woodOffcut.create).not.toHaveBeenCalled();
    expect(prisma.productionOrder.update).not.toHaveBeenCalled();
  });

  it('does not suggest an offcut that fails the clearance requirement', async () => {
    prisma.productionOrder.findUnique.mockResolvedValue(
      order({
        cuttingListItems: [
          {
            id: 'part-1',
            productionOrderId: 'order-1',
            partName: 'درب',
            materialType: 'MDF سفید صابونی ۱۶ میل',
            lengthMm: 590,
            widthMm: 490,
            thicknessMm: 16,
            grainDirection: 'NONE',
            quantity: 1,
          },
        ],
      }),
    );
    prisma.woodOffcut.findMany.mockResolvedValue([
      offcut({ lengthMm: 600, widthMm: 500, grainDirection: 'NONE' }),
    ]);

    const result = await service.suggestOffcutsForOrder('order-1', { clearanceMm: 15 });

    expect(result.suggestions).toHaveLength(0);
    expect(result.unmatched).toHaveLength(1);
  });

  it('claims atomically and preserves the existing offcut history', async () => {
    const available = offcut({ notes: 'سابقه قبلی' });
    const reserved = offcut({
      status: 'RESERVED',
      reservedForOrderId: 'order-1',
      reservedAt: new Date(),
      notes: 'سابقه قبلی | رزرو',
    });
    prisma.woodOffcut.findUnique.mockReturnValueOnce(Promise.resolve(available));
    prisma.productionOrder.findUnique.mockResolvedValue(order());
    prisma.woodOffcut.updateMany.mockResolvedValue({ count: 1 });
    prisma.woodOffcut.findUniqueOrThrow.mockResolvedValue(reserved);

    const result = await service.claimOffcut(
      'offcut-1',
      { barcode: available.barcode, consumedInOrderId: 'order-1', notes: 'رزرو برای برش' },
      'manager-1',
    );

    expect(result).toMatchObject({ status: 'RESERVED', reservedForOrderId: 'order-1' });
    expect(prisma.woodOffcut.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'RESERVED',
          reservedForOrderId: 'order-1',
          notes: expect.stringContaining('سابقه قبلی'),
        }),
      }),
    );
  });

  it('persists core material and grain direction when creating a new label', async () => {
    prisma.woodOffcut.create.mockImplementation(async ({ data }: any) => offcut(data));

    await service.createOffcut({
      materialType: 'MDF گردویی',
      colorCode: 'گردویی',
      coreMaterial: 'HDF',
      grainDirection: 'WIDTHWISE',
      lengthMm: 900,
      widthMm: 450,
      thicknessMm: 18,
    });

    expect(prisma.woodOffcut.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        coreMaterial: 'HDF',
        grainDirection: 'WIDTHWISE',
        thicknessMm: 18,
        status: 'AVAILABLE',
      }),
    });
  });
});
