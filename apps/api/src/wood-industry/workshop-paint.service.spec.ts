import { BadRequestException } from '@nestjs/common';
import * as net from 'node:net';
import { WorkshopPaintService } from './workshop-paint.service';

describe('WorkshopPaintService (Phase 3 Paint Scale & Stock)', () => {
  const createService = (prismaOverrides: any = {}, invOverrides: any = {}) => {
    const prisma: any = {
      paintMixingBatch: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ord-1', code: 'WO-100' }),
        update: jest.fn().mockResolvedValue({}),
      },
      inventoryLot: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
      productPrice: {
        findFirst: jest.fn().mockResolvedValue({ purchasePrice: 500 }),
      },
      productionStageUpdate: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      ...prismaOverrides,
    };
    const inventoryOperation: any = {
      execute: jest.fn().mockResolvedValue({ inventoryLogId: 'log-1' }),
      ...invOverrides,
    };
    return {
      service: new WorkshopPaintService(prisma, inventoryOperation),
      prisma,
      inventoryOperation,
    };
  };

  it('parses stable ASCII, unstable ASCII, kg units, Persian digits, and JSON scale frames', () => {
    const { service } = createService();

    expect(service.parseScaleFrame('ST,GS,+  1245.5 g')).toEqual({
      weightGrams: 1245.5,
      stable: true,
      unit: 'g',
      raw: 'ST,GS,+  1245.5 g',
    });

    expect(service.parseScaleFrame('US,NT, 840 g')).toEqual({
      weightGrams: 840,
      stable: false,
      unit: 'g',
      raw: 'US,NT, 840 g',
    });

    expect(service.parseScaleFrame('+0.750 kg')).toEqual({
      weightGrams: 750,
      stable: true,
      unit: 'kg',
      raw: '+0.750 kg',
    });

    expect(service.parseScaleFrame('۱۲۵۰.۵')).toEqual({
      weightGrams: 1250.5,
      stable: true,
      unit: 'g',
      raw: '1250.5',
    });

    expect(
      service.parseScaleFrame('{"weight": 0.64, "unit": "kg", "stable": false}'),
    ).toEqual({
      weightGrams: 640,
      stable: false,
      unit: 'kg',
      raw: '{"weight": 0.64, "unit": "kg", "stable": false}',
    });

    expect(() => service.parseScaleFrame('ERR---NO_LOAD')).toThrow(
      BadRequestException,
    );
  });

  it('reads weight directly from a networked TCP digital scale endpoint', async () => {
    const { service } = createService();

    const server = net.createServer((socket) => {
      socket.write('ST,GS,+  1680.0 g\r\n');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address() as net.AddressInfo;
      const reading = await service.readNetworkScale({
        endpoint: `127.0.0.1:${addr.port}`,
        timeoutMs: 2000,
      });
      expect(reading.weightGrams).toBe(1680);
      expect(reading.stable).toBe(true);
      expect(reading.source).toBe('NETWORK_TCP');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('recalculates hardener and thinner proportionally when actual base paint is over-poured', () => {
    const { service } = createService();

    // ۵ مترمربع × ۲ دست پلی‌اورتان -> تئوریک پایه ۱۱۰۰ گرم
    // استادکار ۱۲۰۰ گرم ریخته -> هاردنر ۶۰۰ و تینر ۳۰۰ گرم اصلاح می‌شود
    const res = service.calculateAndAdjustRecipe({
      coatingType: 'POLYURETHANE',
      surfaceAreaSqM: 5,
      coatsCount: 2,
      actualBaseGrams: 1200,
    });

    expect(res.baseWeightGrams).toBe(1100);
    expect(res.adjustedBaseGrams).toBe(1200);
    expect(res.adjustedHardenerGrams).toBe(600);
    expect(res.adjustedThinnerGrams).toBe(300);
    expect(res.adjustedTotalGrams).toBe(2100);
    expect(res.isAdjusted).toBe(true);
  });

  it('deducts integer grams via InventoryOperationService, updates FEFO lot, and honors requestId idempotency', async () => {
    const { service, prisma, inventoryOperation } = createService();
    const fefoLot = {
      id: 'lot-early',
      lotNumber: 'LOT-01',
      quantity: 5000,
      unitPrice: 400,
    };
    prisma.inventoryLot.findFirst.mockResolvedValue(fefoLot);
    prisma.paintMixingBatch.create.mockResolvedValue({
      id: 'pb-new',
      batchNumber: 'PNT-2612-1234',
      materialCostRials: 700000,
    });

    const created = await service.createPaintBatchWithStock(
      {
        requestId: 'req-paint-1',
        productionOrderId: 'ord-1',
        coatingType: 'POLYURETHANE',
        colorCode: 'RAL 7035',
        surfaceAreaSqM: 5,
        coatsCount: 2,
        baseWeightGrams: 1100,
        hardenerWeightGrams: 550,
        thinnerWeightGrams: 275,
        actualBaseGrams: 1150.4,
        actualHardenerGrams: 575.2,
        baseProductId: 'prod-base',
        baseLocationId: 'loc-paint-1',
        hardenerProductId: 'prod-hard',
        hardenerLocationId: 'loc-paint-1',
        scaleSource: 'NETWORK_TCP',
      },
      { userId: 'u-painter', fullName: 'مرادی' },
    );

    expect(created.id).toBe('pb-new');
    expect(inventoryOperation.execute).toHaveBeenCalledTimes(2);
    expect(inventoryOperation.execute.mock.calls[0][0]).toMatchObject({
      type: 'OUT',
      productId: 'prod-base',
      locationId: 'loc-paint-1',
      quantity: 1150,
    });
    expect(inventoryOperation.execute.mock.calls[1][0]).toMatchObject({
      type: 'OUT',
      productId: 'prod-hard',
      locationId: 'loc-paint-1',
      quantity: 575,
    });
    expect(prisma.inventoryLot.update).toHaveBeenCalledTimes(2);
    expect(prisma.productionOrder.update).toHaveBeenCalledWith({
      where: { id: 'ord-1' },
      data: {
        totalMaterialCost: { increment: (1150 + 575) * 400 },
        totalCost: { increment: (1150 + 575) * 400 },
      },
    });

    // Idempotent retry returns cached row without deducting stock again
    prisma.paintMixingBatch.findUnique.mockResolvedValueOnce({
      id: 'pb-new',
      batchNumber: 'PNT-2612-1234',
    });
    const retryRes = await service.createPaintBatchWithStock({
      requestId: 'req-paint-1',
      productionOrderId: 'ord-1',
      coatingType: 'POLYURETHANE',
      colorCode: 'RAL 7035',
      surfaceAreaSqM: 5,
      baseWeightGrams: 1100,
      hardenerWeightGrams: 550,
      thinnerWeightGrams: 275,
    });
    expect(retryRes.id).toBe('pb-new');
    expect(inventoryOperation.execute).toHaveBeenCalledTimes(2);
  });

  it('auto-prints PAINT_BATCH label after creation, stays non-fatal on printer failure, and respects autoPrintLabel=false', async () => {
    const labelsService = {
      printWorkshopLabelDirect: jest.fn().mockResolvedValue({ printed: true }),
    };
    const prisma: any = {
      paintMixingBatch: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'pb-auto-1',
          batchNumber: 'PNT-2612-9001',
          colorCode: 'RAL 9010',
          actualWeightGrams: 1750,
          curingMinutes: 240,
        }),
      },
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ord-1', code: 'WO-100' }),
        update: jest.fn().mockResolvedValue({}),
      },
      productionStageUpdate: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const inventoryOperation = { execute: jest.fn() };
    const service = new WorkshopPaintService(
      prisma,
      inventoryOperation as any,
      labelsService as any,
    );

    const dto = {
      productionOrderId: 'ord-1',
      coatingType: 'POLYURETHANE',
      colorCode: 'RAL 9010',
      surfaceAreaSqM: 5,
      baseWeightGrams: 1000,
      hardenerWeightGrams: 500,
      thinnerWeightGrams: 250,
    };

    const res = await service.createPaintBatchWithStock(dto, {
      userId: 'u-painter',
      fullName: 'مرادی',
    });
    expect(res.autoLabelPrinted).toBe(true);
    expect(res.labelPrintError).toBeNull();
    expect(labelsService.printWorkshopLabelDirect).toHaveBeenCalledWith(
      { kind: 'PAINT_BATCH', paintBatchId: 'pb-auto-1' },
      { userId: 'u-painter', fullName: 'مرادی' },
    );

    labelsService.printWorkshopLabelDirect.mockRejectedValueOnce(
      new Error('PRINTER_NOT_CONFIGURED'),
    );
    const offlineRes = await service.createPaintBatchWithStock(dto);
    expect(offlineRes.id).toBe('pb-auto-1');
    expect(offlineRes.autoLabelPrinted).toBe(false);
    expect(offlineRes.labelPrintError).toBe('PRINTER_NOT_CONFIGURED');

    labelsService.printWorkshopLabelDirect.mockClear();
    const skippedRes = await service.createPaintBatchWithStock({
      ...dto,
      autoPrintLabel: false,
    });
    expect(skippedRes.autoLabelPrinted).toBe(false);
    expect(skippedRes.labelPrintError).toBeNull();
    expect(labelsService.printWorkshopLabelDirect).not.toHaveBeenCalled();
  });

  it('تبدیل واحد رنگ: برای کالای کیلویی مضرب دقیق ۱۰۰۰ گرم را به کیلوگرم کسر می‌کند و گرم غیرصحیح را رد می‌کند', async () => {
    const { service, prisma, inventoryOperation } = createService();
    prisma.product = {
      findUnique: jest.fn(async ({ where }: any) =>
        where.id === 'prod-kg'
          ? { id: 'prod-kg', name: 'رنگ پلی‌اورتان', unit: 'کیلوگرم' }
          : null,
      ),
    };
    prisma.inventoryLot.findFirst.mockResolvedValue({
      id: 'lot-kg',
      lotNumber: 'LOT-KG',
      quantity: 20,
      unitPrice: 1_500_000,
    });
    prisma.paintMixingBatch.create.mockResolvedValue({
      id: 'pb-kg-1',
      batchNumber: 'PNT-KG-1',
    });

    await service.createPaintBatchWithStock({
      requestId: 'req-kg-exact',
      productionOrderId: 'ord-1',
      coatingType: 'POLYURETHANE',
      colorCode: 'RAL 9010',
      surfaceAreaSqM: 5,
      baseWeightGrams: 2000,
      hardenerWeightGrams: 1000,
      thinnerWeightGrams: 500,
      actualBaseGrams: 2000,
      baseProductId: 'prod-kg',
      baseLocationId: 'loc-paint-1',
    });

    expect(inventoryOperation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUT',
        productId: 'prod-kg',
        quantity: 2,
      }),
      prisma,
    );
    expect(prisma.productionOrder.update).toHaveBeenCalledWith({
      where: { id: 'ord-1' },
      data: {
        totalMaterialCost: { increment: 2 * 1_500_000 },
        totalCost: { increment: 2 * 1_500_000 },
      },
    });

    await expect(
      service.createPaintBatchWithStock({
        requestId: 'req-kg-frac',
        productionOrderId: 'ord-1',
        coatingType: 'POLYURETHANE',
        colorCode: 'RAL 9010',
        surfaceAreaSqM: 5,
        baseWeightGrams: 1150,
        hardenerWeightGrams: 500,
        thinnerWeightGrams: 250,
        actualBaseGrams: 1150,
        baseProductId: 'prod-kg',
        baseLocationId: 'loc-paint-1',
      }),
    ).rejects.toThrow(/کیلوگرم|لیتر|صحیح/);
  });
});
