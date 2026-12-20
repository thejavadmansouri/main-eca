import { BadRequestException } from '@nestjs/common';
import { WorkshopVeneerService } from './workshop-veneer.service';

describe('WorkshopVeneerService (Phase 4 Membrane & Veneer Warehouse)', () => {
  const createService = (prismaOverrides: any = {}) => {
    const prisma: any = {
      veneerStockItem: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
      veneerConsumptionLog: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      cuttingListItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      productionStageUpdate: {
        create: jest.fn().mockResolvedValue({}),
      },
      productionOrder: {
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      ...prismaOverrides,
    };
    return {
      service: new WorkshopVeneerService(prisma),
      prisma,
    };
  };

  it('packs 1400mm PVC membrane doors across roll width with vacuum overhang and gap', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-1',
      barcode: 'VNR-2612-1001',
      name: 'ممبران سوپرمات سفید',
      stockKind: 'PVC_MEMBRANE_ROLL',
      colorCode: 'SM-101',
      widthMm: 1400,
      remainingLengthMm: 30000,
      grainDirection: 'NONE',
      unitPricePerSqM: 320000,
    });

    // ۴ درب ۵۰۰×۷۰۰ -> با اورهنگ ۳۰ از هر طرف می‌شود ۵۶۰×۷۶۰؛
    // روی عرض مفید ۱۳۷۰mm دو قطعه در کنار هم جا می‌گیرند (۵۶۰ + ۵۰ گپ + ۵۶۰ = ۱۱۷۰ <= ۱۳۷۰)!
    // پس دو ردیف ۷۶۰ + ۵۰ + ۷۶۰ = ۱۵۷۰mm (۱.۵۷ متر) مصرف رول داریم
    const plan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-1',
      parts: [{ partName: 'درب کابینت', lengthMm: 700, widthMm: 500, quantity: 4 }],
    });

    expect(plan.placedPiecesCount).toBe(4);
    expect(plan.unplacedParts).toHaveLength(0);
    expect(plan.requiredLengthMm).toBe(1570);
    expect(plan.requiredMeters).toBe(1.57);
    expect(plan.isEnoughInRoll).toBe(true);
    expect(plan.bedsCount).toBe(1);
    expect(plan.estimatedCostRials).toBeGreaterThan(0);
  });

  it('respects grain direction lock and allows 90-degree rotation only when grain is unlocked', async () => {
    const { service } = createService();

    // قطعه ۱۵۰۰×۶۰۰ روی رول به عرض ۱۲۵۰mm (عرض مفید ۱۲۲۰mm):
    // وقتی رگه قفل است (LENGTHWISE در رول و قطعه) و فقط چرخش غیرمجاز است:
    // نرمال: ۶۰۰+۳۰=۶۳۰mm <= ۱۲۲۰mm پس جا می‌شود! ولی اگر قطعه ۱۳۰۰×۶۰۰ باشد و رگه قفل باشد? نه، اگر بخواهد عرض ۱۳۰۰ باشد:
    // تست: قطعه ۶۰۰×۱۳۰۰ با رگه LENGTHWISE قفل است -> ۱۳۰۰ در عرض ۱۲۲۰ جا نمی‌شود!
    const lockedPlan = await service.planVeneerRollLayout({
      rollWidthMm: 1250,
      remainingLengthMm: 20000,
      stockKind: 'FLEECE_VENEER_ROLL',
      grainDirection: 'LENGTHWISE',
      parts: [
        {
          partName: 'پنل راه‌رگ',
          lengthMm: 600,
          widthMm: 1300,
          quantity: 1,
          grainDirection: 'LENGTHWISE',
        },
      ],
    });
    expect(lockedPlan.placedPiecesCount).toBe(0);
    expect(lockedPlan.unplacedParts).toHaveLength(1);

    // همان قطعه اگر رگه آزاد (`allowGrainRotation: true`) باشد به راحتی چرخیده و چیده می‌شود:
    const rotatedPlan = await service.planVeneerRollLayout({
      rollWidthMm: 1250,
      remainingLengthMm: 20000,
      stockKind: 'FLEECE_VENEER_ROLL',
      grainDirection: 'LENGTHWISE',
      allowGrainRotation: true,
      parts: [
        {
          partName: 'پنل بدون رگه',
          lengthMm: 600,
          widthMm: 1300,
          quantity: 1,
          grainDirection: 'LENGTHWISE',
        },
      ],
    });
    expect(rotatedPlan.placedPiecesCount).toBe(1);
    expect(rotatedPlan.beds[0]!.placements[0]!.rotated).toBe(true);
  });

  it('splits tall jobs across multiple vacuum press beds (maxBedLengthMm)', async () => {
    const { service } = createService();

    const plan = await service.planVeneerRollLayout({
      rollWidthMm: 1400,
      remainingLengthMm: 50000,
      stockKind: 'PVC_MEMBRANE_ROLL',
      maxBedLengthMm: 2000,
      parts: [{ partName: 'درب کمد قدی', lengthMm: 1800, widthMm: 600, quantity: 3 }],
    });

    expect(plan.placedPiecesCount).toBe(3);
    expect(plan.bedsCount).toBe(2);
    expect(plan.beds[0]!.usedLengthMm).toBeLessThanOrEqual(2000);
  });

  it('flags roll shortage and recommends other available rolls of the same colorCode', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-short',
      barcode: 'VNR-SHORT',
      name: 'ممبران طوسی مات',
      stockKind: 'PVC_MEMBRANE_ROLL',
      colorCode: 'GR-7035',
      widthMm: 1400,
      remainingLengthMm: 500,
      grainDirection: 'NONE',
    });
    prisma.veneerStockItem.findMany.mockResolvedValue([
      { id: 'roll-alt-1', barcode: 'VNR-ALT-1', remainingLengthMm: 28000, colorCode: 'GR-7035' },
    ]);

    const plan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-short',
      parts: [{ partName: 'درب کابینت', lengthMm: 900, widthMm: 500, quantity: 4 }],
    });

    expect(plan.isEnoughInRoll).toBe(false);
    expect(plan.shortageMm).toBeGreaterThan(0);
    expect(plan.sameColorAlternatives).toHaveLength(1);
    expect(plan.sameColorAlternatives[0]!.barcode).toBe('VNR-ALT-1');
  });

  it('deducts usedLengthMm atomically, updates status to LOW/DEPLETED, and respects requestId idempotency', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-1',
      barcode: 'VNR-1',
      name: 'ممبران سفید',
      widthMm: 1400,
      remainingLengthMm: 7000,
      lowStockThresholdMm: 5000,
      unitPricePerSqM: 300000,
      remainingLeaves: null,
    });
    prisma.veneerStockItem.update.mockResolvedValue({
      id: 'roll-1',
      remainingLengthMm: 3500,
      status: 'LOW',
    });
    prisma.veneerConsumptionLog.create.mockResolvedValue({
      id: 'vlog-1',
      usedLengthMm: 3500,
      remainingAfterMm: 3500,
      costAmount: 1470000,
    });

    const res = await service.consumeVeneer(
      {
        requestId: 'req-v-1',
        veneerStockId: 'roll-1',
        productionOrderId: 'ord-1',
        usedLengthMm: 3500,
        partsCount: 6,
        netPiecesAreaSqM: 3.8,
      },
      { userId: 'u-1', fullName: 'کیانی' },
    );

    expect(res.veneerStock.status).toBe('LOW');
    expect(prisma.veneerStockItem.update).toHaveBeenCalledWith({
      where: { id: 'roll-1' },
      data: {
        remainingLengthMm: 3500,
        remainingLeaves: null,
        status: 'LOW',
      },
    });
    expect(prisma.productionOrder.update).toHaveBeenCalledWith({
      where: { id: 'ord-1' },
      data: {
        totalMaterialCost: { increment: 1470000 },
        totalCost: { increment: 1470000 },
      },
    });

    // Idempotent retry
    prisma.veneerConsumptionLog.findUnique.mockResolvedValueOnce({ id: 'vlog-1' });
    await service.consumeVeneer({
      requestId: 'req-v-1',
      veneerStockId: 'roll-1',
      usedLengthMm: 3500,
    });
    expect(prisma.veneerStockItem.update).toHaveBeenCalledTimes(1);

    // Reject consuming more than remaining length
    prisma.veneerStockItem.findUnique.mockResolvedValueOnce({
      id: 'roll-1',
      name: 'ممبران سفید',
      remainingLengthMm: 500,
      lowStockThresholdMm: 5000,
    });
    await expect(
      service.consumeVeneer({ veneerStockId: 'roll-1', usedLengthMm: 1200 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('aggregates color & stock summary accurately across rolls and consumption logs', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findMany.mockResolvedValue([
      {
        id: 'r1',
        colorCode: 'SM-WHITE',
        colorName: 'سفید سوپرمات',
        stockKind: 'PVC_MEMBRANE_ROLL',
        initialLengthMm: 50000,
        remainingLengthMm: 42000,
        status: 'AVAILABLE',
      },
      {
        id: 'r2',
        colorCode: 'SM-WHITE',
        colorName: 'سفید سوپرمات',
        stockKind: 'PVC_MEMBRANE_ROLL',
        initialLengthMm: 50000,
        remainingLengthMm: 3000,
        status: 'LOW',
      },
    ]);
    prisma.veneerConsumptionLog.findMany.mockResolvedValue([
      {
        usedLengthMm: 8000,
        grossConsumedAreaSqM: 11.2,
        costAmount: 3500000,
        veneerStock: {
          colorCode: 'SM-WHITE',
          colorName: 'سفید سوپرمات',
          stockKind: 'PVC_MEMBRANE_ROLL',
        },
      },
    ]);

    const summary = await service.getColorAndStockSummary();
    expect(summary.totals.totalRolls).toBe(2);
    expect(summary.totals.lowStockRolls).toBe(1);
    expect(summary.totals.totalRemainingMeters).toBe(45);
    expect(summary.totals.totalConsumedMeters).toBe(8);
    expect(summary.byColor[0]).toMatchObject({
      colorCode: 'SM-WHITE',
      rollsCount: 2,
      totalRemainingMeters: 45,
      totalConsumedMeters: 8,
    });
  });

  it('auto-prints meters-only VENEER_ROLL label on consumeVeneer and stays non-fatal on printer error', async () => {
    const labelsService = {
      printWorkshopLabelDirect: jest.fn().mockResolvedValue({ printed: true }),
    };
    const prisma: any = {
      veneerStockItem: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'roll-1',
          barcode: 'VNR-2612-2001',
          name: 'ممبران سفید',
          widthMm: 1400,
          remainingLengthMm: 50000,
          lowStockThresholdMm: 5000,
          unitPricePerSqM: 300000,
          remainingLeaves: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'roll-1',
          barcode: 'VNR-2612-2001',
          name: 'ممبران سفید',
          widthMm: 1400,
          remainingLengthMm: 46600,
          status: 'AVAILABLE',
        }),
      },
      veneerConsumptionLog: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'vlog-auto-1',
          usedLengthMm: 3400,
          remainingAfterMm: 46600,
        }),
      },
      productionStageUpdate: { create: jest.fn().mockResolvedValue({}) },
      productionOrder: { update: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const service = new WorkshopVeneerService(prisma, labelsService as any);
    const res = await service.consumeVeneer(
      {
        veneerStockId: 'roll-1',
        usedLengthMm: 3400,
      },
      { userId: 'u-1', fullName: 'اپراتور وکیوم' },
    );

    expect(res.autoLabelPrinted).toBe(true);
    expect(res.labelPrintError).toBeNull();
    expect(labelsService.printWorkshopLabelDirect).toHaveBeenCalledWith(
      {
        kind: 'VENEER_ROLL',
        veneerRollId: 'roll-1',
        subtitle: 'عرض 1400mm • مصرف: 3.4م • مانده: 46.6 متر',
      },
      { userId: 'u-1', fullName: 'اپراتور وکیوم' },
    );

    // Non-fatal if printer offline
    labelsService.printWorkshopLabelDirect.mockRejectedValueOnce(
      new Error('PRINTER_OFFLINE'),
    );
    const offlineRes = await service.consumeVeneer({
      veneerStockId: 'roll-1',
      usedLengthMm: 3400,
    });
    expect(offlineRes.autoLabelPrinted).toBe(false);
    expect(offlineRes.labelPrintError).toBe('PRINTER_OFFLINE');

    // Skips label print when autoPrintLabel is false
    labelsService.printWorkshopLabelDirect.mockClear();
    const skippedRes = await service.consumeVeneer({
      veneerStockId: 'roll-1',
      usedLengthMm: 3400,
      autoPrintLabel: false,
    });
    expect(skippedRes.autoLabelPrinted).toBe(false);
    expect(skippedRes.labelPrintError).toBeNull();
    expect(labelsService.printWorkshopLabelDirect).not.toHaveBeenCalled();
  });

  it('filters order cuttingListItems by target station (VACUUM vs VENEER_PRESS) and excludes carcass/paint parts', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-pvc',
      barcode: 'VNR-PVC-1',
      name: 'ممبران سفید',
      stockKind: 'PVC_MEMBRANE_ROLL',
      colorCode: 'SM-101',
      colorName: 'سفید سوپرمات',
      widthMm: 1400,
      remainingLengthMm: 30000,
      grainDirection: 'NONE',
      unitPricePerSqM: 320000,
    });

    prisma.cuttingListItem.findMany.mockResolvedValue([
      {
        id: 'p-vac',
        partName: 'درب ممبران کلاسیک',
        materialType: 'MDF خام ۱۸',
        lengthMm: 700,
        widthMm: 500,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'ASSM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE', realSampleCode: 'SM-101' },
        },
        productionOrder: { customRoute: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'GLUE', 'VACUUM', 'PAINT', 'ASSM', 'QC_PACK'] },
      },
      {
        id: 'p-body',
        partName: 'دیواره بدنه',
        materialType: 'MDF خام ۱۶',
        lengthMm: 720,
        widthMm: 560,
        thicknessMm: 16,
        quantity: 4,
        grainDirection: 'NONE',
        edgeL1: '2mm',
        designSnapshot: {
          route: { stations: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'] },
        },
        productionOrder: { customRoute: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'GLUE', 'VACUUM', 'PAINT', 'ASSM', 'QC_PACK'] },
      },
      {
        id: 'p-veneer',
        partName: 'پنل روکش چوب',
        materialType: 'روکش بلوط',
        lengthMm: 800,
        widthMm: 450,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'LENGTHWISE',
        designSnapshot: {
          route: { stations: ['SAW', 'VENEER_PRESS', 'SANDING', 'ASSM', 'QC_PACK'] },
          material: { coatingType: 'WOOD_VENEER' },
        },
        productionOrder: { customRoute: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'GLUE', 'VACUUM', 'PAINT', 'ASSM', 'QC_PACK'] },
      },
      {
        id: 'p-paint',
        partName: 'درب رنگ پلی‌اورتان',
        materialType: 'MDF خام ۱۸',
        lengthMm: 700,
        widthMm: 400,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK'] },
        },
        productionOrder: { customRoute: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'GLUE', 'VACUUM', 'PAINT', 'ASSM', 'QC_PACK'] },
      },
    ]);

    const vacuumPlan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-pvc',
      productionOrderId: 'ord-mixed-1',
    });

    expect(vacuumPlan.placedPiecesCount).toBe(2);
    expect(vacuumPlan.totalPiecesRequested).toBe(2);
    expect(vacuumPlan.filteringSummary).toMatchObject({
      targetStation: 'VACUUM',
      totalOrderRows: 4,
      includedRows: 1,
      excludedByStationCount: 3,
      excludedByColorCount: 0,
    });

    // Now test FLEECE_VENEER_ROLL -> automatically targets VENEER_PRESS and includes only p-veneer
    prisma.veneerStockItem.findUnique.mockResolvedValueOnce({
      id: 'roll-fleece',
      barcode: 'VNR-FLC-1',
      name: 'فلیس بلوط',
      stockKind: 'FLEECE_VENEER_ROLL',
      colorCode: 'OAK-01',
      widthMm: 1250,
      remainingLengthMm: 30000,
      grainDirection: 'LENGTHWISE',
    });

    const pressPlan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-fleece',
      productionOrderId: 'ord-mixed-1',
      filterByColor: false,
    });

    expect(pressPlan.placedPiecesCount).toBe(2);
    expect(pressPlan.filteringSummary).toMatchObject({
      targetStation: 'VENEER_PRESS',
      includedRows: 1,
      excludedByStationCount: 3,
    });
  });

  it('filters order parts by roll colorCode while preserving untagged raw MDF parts and returning zero-meter plan on full mismatch', async () => {
    const { service, prisma } = createService();
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-sm101',
      barcode: 'VNR-SM101',
      name: 'ممبران سفید سوپرمات',
      stockKind: 'PVC_MEMBRANE_ROLL',
      colorCode: 'SM-101',
      colorName: 'سفید سوپرمات',
      widthMm: 1400,
      remainingLengthMm: 40000,
      grainDirection: 'NONE',
    });

    prisma.cuttingListItem.findMany.mockResolvedValue([
      {
        id: 'p-match',
        partName: 'درب سفید',
        materialType: 'MDF خام ۱۸',
        lengthMm: 700,
        widthMm: 500,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE', realSampleCode: 'sm 101' },
        },
        productionOrder: { customRoute: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
      },
      {
        id: 'p-untagged',
        partName: 'تاج خام بدون کد رنگ',
        materialType: 'MDF خام ۱۸ میل',
        lengthMm: 1200,
        widthMm: 120,
        thicknessMm: 18,
        quantity: 1,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE' },
        },
        productionOrder: { customRoute: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
      },
      {
        id: 'p-other-color',
        partName: 'درب طوسی بتنی',
        materialType: 'ممبران GR-7035',
        lengthMm: 700,
        widthMm: 500,
        thicknessMm: 18,
        quantity: 3,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE', realSampleCode: 'GR-7035' },
        },
        productionOrder: { customRoute: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
      },
    ]);

    const filteredPlan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-sm101',
      productionOrderId: 'ord-color-1',
    });

    expect(filteredPlan.placedPiecesCount).toBe(3);
    expect(filteredPlan.filteringSummary).toMatchObject({
      targetColorCode: 'SM-101',
      includedRows: 2,
      excludedByColorCount: 1,
      untaggedColorRows: 1,
    });

    // When filtering by a third color that matches none of the tagged parts and there are no untagged parts:
    prisma.cuttingListItem.findMany.mockResolvedValueOnce([
      {
        id: 'p-other-only',
        partName: 'درب طوسی بتنی',
        materialType: 'ممبران GR-7035',
        lengthMm: 700,
        widthMm: 500,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE', realSampleCode: 'GR-7035' },
        },
        productionOrder: { customRoute: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
      },
    ]);

    const zeroPlan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-sm101',
      productionOrderId: 'ord-color-2',
    });

    expect(zeroPlan.placedPiecesCount).toBe(0);
    expect(zeroPlan.requiredLengthMm).toBe(0);
    expect(zeroPlan.requiredMeters).toBe(0);
    expect(zeroPlan.beds).toHaveLength(0);
    expect(zeroPlan.filteringSummary?.excludedByColorCount).toBe(1);

    // Override filterByColor: false includes the mismatched color part
    prisma.cuttingListItem.findMany.mockResolvedValueOnce([
      {
        id: 'p-other-only',
        partName: 'درب طوسی بتنی',
        materialType: 'ممبران GR-7035',
        lengthMm: 700,
        widthMm: 500,
        thicknessMm: 18,
        quantity: 2,
        grainDirection: 'NONE',
        designSnapshot: {
          route: { stations: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
          material: { coatingType: 'PVC_MEMBRANE', realSampleCode: 'GR-7035' },
        },
        productionOrder: { customRoute: ['SAW', 'CNC', 'GLUE', 'VACUUM', 'QC_PACK'] },
      },
    ]);

    const overridePlan = await service.planVeneerRollLayout({
      veneerStockId: 'roll-sm101',
      productionOrderId: 'ord-color-2',
      filterByColor: false,
    });

    expect(overridePlan.placedPiecesCount).toBe(2);
    expect(overridePlan.requiredLengthMm).toBeGreaterThan(0);
  });

  it('throws ConflictException when concurrent consumeVeneer leaves insufficient remainingLengthMm', async () => {
    const { service, prisma } = createService();
    prisma.$queryRaw = jest.fn().mockResolvedValue([{ id: 'roll-1' }]);
    prisma.veneerStockItem.findUnique.mockResolvedValue({
      id: 'roll-1',
      barcode: 'VNR-2612-1001',
      name: 'ممبران سفید',
      stockKind: 'PVC_MEMBRANE_ROLL',
      widthMm: 1400,
      lengthMm: 10000,
      remainingLengthMm: 2000,
      leafCount: 1,
      remainingLeaves: 1,
      status: 'AVAILABLE',
      unitPricePerSqM: 300000,
    });
    prisma.veneerStockItem.updateMany = jest.fn().mockResolvedValue({ count: 0 });

    await expect(
      service.consumeVeneer({
        veneerStockId: 'roll-1',
        usedLengthMm: 1500,
      } as any),
    ).rejects.toThrow(/هم‌زمان|کافی/);
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });
});
