import { BadRequestException, ConflictException } from '@nestjs/common';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';

function makePurchaseLine(over: Record<string, unknown> = {}) {
  return {
    id: 'line-1',
    productId: 'sheet-1',
    locationId: 'staging',
    quantity: 10,
    ...over,
  };
}

function makeTx(over: Record<string, any> = {}) {
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([
      {
        id: 'purchase-1',
        number: 12,
        status: 'CONFIRMED',
        warehouseId: 'wh-1',
      },
    ]),
    auditLog: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    inventoryLog: {
      findMany: jest.fn().mockResolvedValue([makePurchaseLine()]),
    },
    productionOrder: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'order-1',
          code: 'WO-1',
          bomId: 'bom-1',
          targetQuantity: 2,
          warehouseId: 'wh-1',
        },
      ]),
    },
  };
  return Object.assign(tx, over);
}

function build(tx: any, prismaOver: Record<string, any> = {}) {
  const stock = { execute: jest.fn().mockResolvedValue({}) };
  const systemLocations = {
    workshop: jest.fn().mockResolvedValue('workshop-location'),
  };
  const wood = { syncOrderShortages: jest.fn().mockResolvedValue({}) };
  const events = { broadcast: jest.fn() };
  const prisma = {
    $transaction: jest.fn((callback: any) => callback(tx)),
    ...prismaOver,
  };
  const service = new WorkshopSheetDeliveriesService(
    prisma as any,
    stock as any,
    systemLocations as any,
    wood as any,
    events as any,
  );
  return { service, stock, systemLocations, wood, events, prisma };
}

const request = {
  deliveryRef: 'delivery-123',
  note: 'ورق سفید',
  lines: [{ purchaseLineId: 'line-1', quantity: 4 }],
};

describe('WorkshopSheetDeliveriesService', () => {
  it('moves the requested quantity directly to workshop stock and reconciles affected open orders', async () => {
    const tx = makeTx();
    const { service, stock, systemLocations, wood, events } = build(tx);

    const result = await service.deliver('purchase-1', request, 'user-1');

    expect(systemLocations.workshop).toHaveBeenCalledWith(tx, 'wh-1');
    expect(stock.execute).toHaveBeenCalledTimes(1);
    expect(stock.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'TRANSFER',
        productId: 'sheet-1',
        locationId: 'staging',
        toLocationId: 'workshop-location',
        quantity: 4,
        source: 'WORKSHOP_DELIVERY:delivery-123',
        userId: 'user-1',
      }),
      tx,
    );
    expect(wood.syncOrderShortages).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'order-1', code: 'WO-1' }),
    );
    expect(tx.productionOrder.findMany.mock.calls[0][0].where).toMatchObject({
      status: { in: ['DRAFT', 'PLANNED', 'IN_PROGRESS', 'QUALITY_CHECK'] },
      OR: [{ warehouseId: 'wh-1' }, { warehouseId: null }],
      bom: { items: { some: { materialId: { in: ['sheet-1'] } } } },
    });
    expect(result).toMatchObject({
      id: 'audit-1',
      purchaseId: 'purchase-1',
      deliveryRef: 'delivery-123',
      replayed: false,
      reconciledOrderCodes: ['WO-1'],
    });
    expect(result.lines).toEqual([
      expect.objectContaining({
        purchaseLineId: 'line-1',
        quantity: 4,
        deliveredQuantity: 4,
        remainingQuantity: 6,
        moved: true,
      }),
    ]);
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'WORKSHOP_SHEET_DELIVERY:delivery-123',
          entity: 'PurchaseInvoice',
          entityId: 'purchase-1',
        }),
      }),
    );
    expect(events.broadcast).toHaveBeenCalledWith({ type: 'stock.changed' });
    expect(events.broadcast).toHaveBeenCalledWith({ type: 'workshop.changed' });
  });

  it('replays the same reference and payload without moving stock again', async () => {
    const tx = makeTx({
      auditLog: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'audit-existing',
          newData: {
            deliveryRef: 'delivery-123',
            request: {
              deliveryRef: 'delivery-123',
              note: 'ورق سفید',
              lines: [
                { purchaseLineId: 'line-1', productId: 'sheet-1', quantity: 4 },
              ],
            },
            lines: [],
          },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    });
    const { service, stock, wood } = build(tx);

    const result = await service.deliver('purchase-1', request);

    expect(result).toMatchObject({
      id: 'audit-existing',
      purchaseId: 'purchase-1',
      deliveryRef: 'delivery-123',
      replayed: true,
    });
    expect(stock.execute).not.toHaveBeenCalled();
    expect(wood.syncOrderShortages).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects the same reference with a different payload', async () => {
    const tx = makeTx({
      auditLog: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'audit-existing',
          newData: {
            deliveryRef: 'delivery-123',
            request: {
              deliveryRef: 'delivery-123',
              note: 'ورق سفید',
              lines: [
                { purchaseLineId: 'line-1', productId: 'sheet-1', quantity: 3 },
              ],
            },
          },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    });
    const { service, stock } = build(tx);

    const error = await service
      .deliver('purchase-1', request)
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse().error).toBe('DELIVERY_REF_CONFLICT');
    expect(stock.execute).not.toHaveBeenCalled();
  });

  it('rejects delivery above the purchased quantity of a line', async () => {
    const tx = makeTx({
      auditLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          {
            newData: {
              lines: [
                {
                  purchaseLineId: 'line-1',
                  productId: 'sheet-1',
                  quantity: 8,
                },
              ],
            },
          },
        ]),
        create: jest.fn(),
      },
    });
    const { service, stock } = build(tx);

    const error = await service
      .deliver('purchase-1', request)
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({
      error: 'OVER_DELIVERY',
      purchasedQuantity: 10,
      deliveredQuantity: 8,
      requestedQuantity: 4,
      remainingQuantity: 2,
    });
    expect(stock.execute).not.toHaveBeenCalled();
  });

  it('skips the stock move when the purchased line is already in workshop stock', async () => {
    const tx = makeTx({
      inventoryLog: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            makePurchaseLine({ locationId: 'workshop-location' }),
          ]),
      },
    });
    const { service, stock, wood } = build(tx);

    const result = await service.deliver('purchase-1', request);

    expect(stock.execute).not.toHaveBeenCalled();
    expect(wood.syncOrderShortages).toHaveBeenCalledTimes(1);
    expect(result.lines?.[0]).toMatchObject({
      purchaseLineId: 'line-1',
      moved: false,
      deliveredQuantity: 4,
      remainingQuantity: 6,
    });
  });

  it('rejects a cancelled purchase', async () => {
    const tx = makeTx({
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'purchase-1',
          number: 12,
          status: 'CANCELLED',
          warehouseId: 'wh-1',
        },
      ]),
    });
    const { service, stock } = build(tx);

    const error = await service
      .deliver('purchase-1', request)
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse().error).toBe('PURCHASE_CANCELLED');
    expect(stock.execute).not.toHaveBeenCalled();
  });

  it('rejects a request without delivery lines', async () => {
    const tx = makeTx();
    const { service } = build(tx);

    const error = await service
      .deliver('purchase-1', { deliveryRef: 'delivery-123', lines: [] })
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse().error).toBe('DELIVERY_LINES_REQUIRED');
  });

  it('summarises purchased, delivered and remaining quantities per line', async () => {
    const prisma = {
      purchaseInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'purchase-1',
          number: 12,
          status: 'CONFIRMED',
          warehouseId: 'wh-1',
        }),
      },
      inventoryLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            ...makePurchaseLine(),
            product: {
              id: 'sheet-1',
              name: 'MDF سفید',
              sku: 'MDF-1',
              unit: 'ورق',
            },
            location: { id: 'staging', name: 'انبار موقت' },
          },
        ]),
      },
      auditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            newData: {
              lines: [
                {
                  purchaseLineId: 'line-1',
                  productId: 'sheet-1',
                  quantity: 3,
                },
              ],
            },
          },
        ]),
      },
    };
    const { service } = build(makeTx(), prisma);

    const result = await service.summary('purchase-1');

    expect(result.lines).toEqual([
      expect.objectContaining({
        purchaseLineId: 'line-1',
        purchasedQuantity: 10,
        deliveredQuantity: 3,
        remainingQuantity: 7,
        alreadyInWorkshop: false,
      }),
    ]);
  });
});
